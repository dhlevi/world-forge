/**
 * Skills at work on the map and the road (actors/checks.ts): what the wanderer does calls for
 * checks now and then, and each check teaches a little.
 *
 * - **Swimming:** every two minutes in deep water, harder with a load and in the cold. A failure
 *   costs breath and strength; a fumble more. (Skill also eases the cost of swimming, needs.ts.)
 * - **Athletics:** every hour of going laden or worn out, and at each ford. A failure tires; a
 *   fine success finds a stride. (Skill also eases the cost of a load, needs.ts.)
 * - **Climbing:** at each steep step of a journey (a failure slows the step; a fumble is a fall),
 *   and up or down a rock face on the local map (game/draw/levels.ts).
 * - **Survival:** sleeping rough (a better or worse bed of it), and searching for water.
 * - **Wear:** boots and shoes wear with the distance walked (mending them is the inventory's).
 *
 * Messages are kept few: successes pass quietly, and like failures are told at most once an hour.
 */
import type { Actor } from '../../actors/actor';
import type { MessageDispatcher } from '../../engine/messages';
import type { Climb, Game } from '../game';
import type { RouteStep } from '../../worker/protocol';
import { check, chanceFor, DC, type Mod } from '../../actors/checks';
import { SWIM_DC, swimMods } from '../../rules/crossing';
import { Skills, type Activity, type Moodlet } from '../../actors/components';
import { SP } from '@worldforge/core/gen/special';
import { Needs } from '../../actors/needs';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { conditionWord, defOf, itemName, type Item } from '../../actors/items/item';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import { TILE_M } from '@worldforge/core/local/chunk';
import { STEP_M } from '@worldforge/core/local/travel';
import { bearing, compassWord } from '../../util';

/** Seconds of swimming between checks, and of hard going. */
/** Seconds between swimming checks (docs/design/water.md, W1: every few tiles), and hard going's. */
const SWIM_EVERY = 30, HARD_EVERY = 3600;
/** A pair of boots lasts this far (m) at common quality, before mending. */
const BOOT_LIFE_M = 1_500_000;
const QUALITY_WEAR: Record<string, number> = { poor: 1.5, common: 1, fine: 0.7, masterwork: 0.5 };
/** Steps at least this steep (rise over run) call for climbing. */
export const STEEP = 0.2;

/** Rock worked up ledge by ledge: seconds a metre, how it tires, and how much surer it is. */
export const SLOWLY_S = 480;
const SLOWLY_TIRES = 0.8, SLOWLY_HELPS = 25;
/** How much a load tells against a climb: burdened (1.15) 10, heavy (1.4) 26, overloaded (2) 65. */
const LOAD_CLIMBS = 65;
/** The share of failed climbs that end in a fall. */
const fallShare = (load: number, slow: boolean): number => Math.min(0.8, (slow ? 0.15 : 0.25) + Math.max(0, load - 1) * 0.35);

export class Practice {
  private swimS = 0;
  private hardS = 0;
  /** When each kind of message was last told (game seconds). */
  private told = new Map<string, number>();

  constructor(private who: () => Actor | null, private bus: MessageDispatcher, private game: Game) {}

  private get actor() {
    return this.who();
  }
  private say(t: string): void {
    this.game.say(t);
  }
  /** Says something at most once an hour of a kind. */
  private sayOnce(kind: string, t: string): void {
    const last = this.told.get(kind);
    if (last !== undefined && this.game.time - last < 3600) return;
    this.told.set(kind, this.game.time);
    this.say(t);
  }
  private mood(m: Moodlet): void {
    const a = this.actor;
    if (a) this.bus.send('actor.moodlet', m, { to: a.id });
  }
  private loadMods(load: number): Mod[] {
    return load > 1.02 ? [{ why: 'your load', value: -Math.round((load - 1) * 40) }] : [];
  }

  /** What the skills have noticed (getting better, rust), for the log. */
  flush(): void {
    for (const n of this.actor?.get(Skills)?.takeNotes() ?? []) this.say(n.text);
  }

  /** After time passes on the local map: swimming, hard going, and wear on the feet. */
  time(dt: number, activity: Activity, load: number): void {
    const a = this.actor, n = a?.get(Needs);
    if (!a || !n || dt <= 0) return;
    const now = this.game.time;
    if (activity === 'swim') {
      this.swimS += dt;
      while (this.swimS >= SWIM_EVERY) {
        this.swimS -= SWIM_EVERY;
        // (docs/design/water.md, W1: the load, the weight of gear, armour, the cold and wounds; rules/crossing.ts.)
        const mods = swimMods(a, { load, airC: n.d.airC });
        const r = check(a, 'swimming', { difficulty: SWIM_DC, mods, now });
        const P = n.pools();
        const h = a.get(Health);
        // Swimming tires, more so weighed down.
        const drag = Math.max(0, -mods.filter((m) => m.why !== 'the cold water').reduce((t, m) => t + m.value, 0));
        if (P) P.physBurst.value = Math.max(0, P.physBurst.value - (3 + drag / 6));
        const spent = !!P && P.physBurst.value <= P.physBurst.max * 0.15;
        if (r.grade === 'fumble') {
          if (P) P.physBurst.value = Math.max(0, P.physBurst.value * 0.4);
          n.d.fatigue = Math.min(140, n.d.fatigue + 4);
          // Spent, the swimmer goes under for longer (actors/health.ts: drowning, death at its full).
          h?.choke(spent ? 0.3 : 0.15);
          this.say('You go under, and come up choking.');
        } else if (!r.ok) {
          if (P) P.physBurst.value = Math.max(0, P.physBurst.value - 15);
          if (spent) {
            h?.choke(0.12);
            this.say(drag >= 30 ? 'Your gear drags you under; you claw your way up, choking. Shed it, or get out of the water.' : 'You are spent, and the water closes over your head again and again.');
          } else this.sayOnce('swim', drag >= 30 ? 'Your load drags at you; you struggle to keep your head up.' : 'You struggle to keep your head above the water.');
        } else if (spent && r.grade !== 'fine') {
          // Spent, even a stroke that holds swallows water.
          h?.choke(0.05);
          this.sayOnce('spent', 'You are tiring badly in the water.');
        }
      }
    } else this.swimS = 0;
    if (activity === 'walk' || activity === 'travel') {
      if (activity === 'walk') this.wearFeet(dt * 1.25);
      if (load > 1.1 || n.tiredness() >= 65) {
        this.hardS += dt;
        while (this.hardS >= HARD_EVERY) {
          this.hardS -= HARD_EVERY;
          this.hardGoing(load);
        }
      }
    }
  }

  private hardGoing(load: number): void {
    const a = this.actor!, n = a.get(Needs)!;
    const r = check(a, 'athletics', { difficulty: DC.easy + Math.round((load - 1) * 60), now: this.game.time, noBody: true, mods: n.tiredness() >= 85 ? [{ why: 'worn out', value: -10 }] : [] });
    if (r.grade === 'fine') {
      n.d.fatigue = Math.max(0, n.d.fatigue - 2);
      this.sayOnce('stride', 'You find your stride.');
    } else if (r.grade === 'fumble') {
      n.d.fatigue = Math.min(140, n.d.fatigue + 6);
      this.mood({ id: 'turned-ankle', text: 'Turned an ankle', value: -2, until: this.game.time + 12 * 3600 });
      this.say('You turn your ankle on the rough going.');
      a.get(Health)?.hurt({ kind: 'bruise', sev: 2 + this.game.dice.random() * 3, region: 'feet', part: this.game.dice.random() < 0.5 ? 'foot.l' : 'foot.r', cause: 'a turned ankle', now: this.game.time });
    } else if (!r.ok) {
      n.d.fatigue = Math.min(140, n.d.fatigue + 3);
      this.sayOnce('hard', load > 1.1 ? 'The going under your load wears you down.' : 'Every step is an effort.');
    }
  }

  /** A step of a journey: fords and steep ground. Returns extra seconds it took. */
  travelStep(st: RouteStep, load: number): number {
    const a = this.actor, n = a?.get(Needs);
    if (!a || !n) return 0;
    const now = this.game.time;
    let extra = 0;
    this.wearFeet(STEP_M);
    if (st.ford) {
      const r = check(a, 'athletics', { difficulty: DC.trivial + 5, mods: this.loadMods(load), now });
      if (!r.ok && r.grade !== 'near') {
        n.d.heat = Math.max(-100, n.d.heat - 15);
        extra += r.grade === 'fumble' ? 1200 : 600;
        this.say(r.grade === 'fumble' ? 'You are swept off your feet in the ford, and drag yourself out soaked and shaken.' : 'You lose your footing in the ford and are soaked through.');
        if (r.grade === 'fumble') a.get(Health)?.hurt({ kind: 'bruise', sev: 2 + this.game.dice.random() * 4, cause: 'the stones of a ford', now });
        if (r.grade === 'fumble') this.mood({ id: 'soaked', text: 'Soaked in a river', value: -2, until: now + 6 * 3600 });
      }
    }
    if ((st.slope ?? 0) >= STEEP) {
      const r = check(a, 'climbing', { difficulty: DC.easy + Math.round(((st.slope ?? 0) - STEEP) * 150), mods: this.loadMods(load), now });
      const P = n.pools();
      if (r.grade === 'fumble') {
        extra += st.min * 60;
        n.d.fatigue = Math.min(140, n.d.fatigue + 3);
        if (P) P.physBurst.value = Math.max(0, P.physBurst.value - 25);
        this.mood({ id: 'fall', text: 'Took a fall', value: -2, until: now + 12 * 3600 });
        const torn = this.tear();
        this.say(`You slip on the steep ground and fall${torn ? `, tearing your ${torn}` : ''}.`);
        a.get(Health)?.fall(1.2, 'a fall on steep ground', now);
      } else if (!r.ok) {
        extra += st.min * 30;
        if (P) P.physBurst.value = Math.max(0, P.physBurst.value - 8);
        this.sayOnce('steep', 'The ground is steep, and you pick your way slowly.');
      }
    }
    if (st.wild) extra += this.wildStep(st, load);
    return extra;
  }

  /**
   * A step over wild mountain off the ways (core local/travel.ts, `wildness`; from play, 30
   * November 2026): scree, rock and cliff, and on high ground snow and ice. It wears one out, and
   * each step is a scramble (Climbing, harder high up and on a steep slope; climbing spikes and a
   * rope help): a slip costs time, a fall hurts, and high up a bad fall is a long one. Returns
   * extra seconds it took.
   */
  private wildStep(st: RouteStep, load: number): number {
    const a = this.actor, n = a?.get(Needs);
    if (!a || !n) return 0;
    const now = this.game.time, wild = st.wild ?? 0;
    this.sayOnce('wild', wild > 1 ? 'There is no path up here: rock, ice and old snow, and the air thin and cold.' : st.special === SP.glacier ? 'There is no path over the glacier: snow over the ice, and cracks in it, open and hidden.' : 'There is no path here: loose scree and broken rock, and every step must be chosen.');
    n.d.fatigue = Math.min(140, n.d.fatigue + 0.4 * wild);
    const tools = this.climbTools('face', (st.slope ?? 0) >= 0);
    const r = check(a, 'climbing', { difficulty: DC.easy + 8 * wild + Math.round(Math.max(0, (st.slope ?? 0) - STEEP) * 100), mods: [...this.loadMods(load), ...tools.mods], now });
    if (r.grade === 'fumble') {
      const P = n.pools();
      if (P) P.physBurst.value = Math.max(0, P.physBurst.value - 30);
      this.mood({ id: 'fall', text: 'Took a fall', value: -3, until: now + 24 * 3600 });
      const torn = this.tear();
      const m = (wild > 1 ? 3 : 1.5) + this.game.dice.random() * (wild > 1 ? 6 : 3);
      this.say(wild > 1 ? `The snow gives way under you and you fall, ${Math.round(m)} m, onto the rocks${torn ? `, tearing your ${torn}` : ''}.` : st.special === SP.glacier ? `The snow gives way over a crevasse and you fall, ${Math.round(m)} m, onto a ledge of ice${torn ? `, tearing your ${torn}` : ''}.` : `The scree slides from under you and you fall${torn ? `, tearing your ${torn}` : ''}.`);
      a.get(Health)?.fall(tools.rope ? m / 2 : m, wild > 1 ? 'a fall on the high mountain' : 'a fall on the scree', now);
      return st.min * 60;
    }
    if (!r.ok) {
      this.sayOnce('wildslow', 'You must turn back and find another way round, again and again.');
      return st.min * 30;
    }
    return 0;
  }

  /**
   * Climbing a rock face of `metres`, up or down (Climbing, harder for a higher face and a load).
   * A fine or plain success gets there; a near miss gets there slowly; a failure finds no way
   * and comes back; the worst of the failures are falls (`fallShare`): back to the foot of the face going up, or the rest of the
   * way down going down.
   */
  climb(metres: number, up: boolean, load: number, o: { what?: string; kind?: 'face' | 'tree' | 'wall'; slow?: boolean } = {}): Climb {
    const a = this.actor, n = a?.get(Needs);
    // Laden, one climbs slower, and tires by it.
    const s = Math.max(1, metres) * (o.slow ? SLOWLY_S : up ? 20 : 15) * Math.max(1, load);
    if (o.slow && n) n.d.fatigue = Math.min(140, n.d.fatigue + metres * SLOWLY_TIRES * Math.max(1, load));
    if (!a || !n) return { ok: false, seconds: 0 };
    const kind = o.kind ?? 'face', what = o.what ?? 'the rock face';
    // A tree has branches to climb by; a wall of dressed stone has few holds.
    const easier = kind === 'tree' ? 10 : kind === 'wall' ? -5 : 0;
    const tools = this.climbTools(kind, up);
    const r = check(a, 'climbing', { difficulty: DC.easy + Math.round(metres * 3) - easier, mods: [...this.climbMods(load, !!o.slow), ...tools.mods], now: this.game.time });
    const P = n.pools();
    // The worst of the failures are falls: the more so in haste, and with a load to pull one off the rock.
    const falls = !r.ok && (r.grade === 'fumble' || r.roll > 100 - fallShare(load, !!o.slow) * (100 - r.chance));
    if (r.grade === 'fine' || r.grade === 'success') {
      this.say(up ? `You climb ${what}, ${metres} m.` : `You climb down ${what}, ${metres} m.`);
      return { ok: true, seconds: Math.round(s * (r.grade === 'fine' ? 0.8 : 1)) };
    }
    if (r.grade === 'near' && !falls) {
      n.d.fatigue = Math.min(140, n.d.fatigue + 2);
      this.say(up ? `You struggle up ${what}, and haul yourself onto it.` : `You work your way down ${what}, hold by hold.`);
      return { ok: true, seconds: Math.round(s * (o.slow ? 1.2 : 1.6)) };
    }
    if (!falls) {
      n.d.fatigue = Math.min(140, n.d.fatigue + 2);
      if (P) P.physBurst.value = Math.max(0, P.physBurst.value - 10);
      this.say(up ? `You find no way up ${what}, and climb back down.` : 'You find no safe way down, and climb back up.');
      return { ok: false, seconds: Math.round(s * 0.6) };
    }
    // A fall.
    n.d.fatigue = Math.min(140, n.d.fatigue + 5);
    if (P) P.physBurst.value = Math.max(0, P.physBurst.value - 30);
    this.mood({ id: 'fall', text: 'Took a fall', value: -3, until: this.game.time + 24 * 3600 });
    const torn = this.tear();
    this.say(up ? `Your hold gives way, and you fall back to the foot of ${what}${torn ? `, tearing your ${torn}` : ''}.` : `You slip, and fall the rest of the way down${tools.rope ? ', the rope burning through your hands' : ''}${torn ? `, tearing your ${torn}` : ''}.`);
    // How far: going up, from part of the way; going down, the rest of it (actors/health.ts); a
    // rope in hand going down breaks the fall to half, and a load on the back makes it worse.
    const drop = Math.max(1, metres * (0.3 + this.game.dice.random() * 0.6) * (tools.rope ? 0.5 : 1) * (1 + Math.max(0, load - 1) * 0.6));
    a.get(Health)?.fall(drop, `a fall from ${what}, ${metres} m`, this.game.time);
    return { ok: !up, seconds: Math.round(s * 0.5) };
  }

  /** The chance (0 to 100) of a climb going well, with the tools carried (for the skill menu and the tests). */
  climbChance(metres: number, up: boolean, load: number, kind: 'face' | 'tree' | 'wall', slow = false): number {
    const a = this.actor;
    if (!a) return 0;
    const easier = kind === 'tree' ? 10 : kind === 'wall' ? -5 : 0;
    return chanceFor(a, 'climbing', { difficulty: DC.easy + Math.round(metres * 3) - easier, mods: [...this.climbMods(load, slow), ...this.climbTools(kind, up).mods] }).chance;
  }

  /** A climb's odds, for telling before it is tried: getting there, and falling (in 100). */
  climbOdds(metres: number, up: boolean, load: number, kind: 'face' | 'tree' | 'wall' = 'face', slow = false): { there: number; fall: number } {
    const c = this.climbChance(metres, up, load, kind, slow);
    return { there: Math.round(c), fall: Math.max(1, Math.round(fallShare(load, slow) * (100 - c))) };
  }

  /** A load weighs more on a rock face than on the road (from play, 23 December 2026); and it is easier for one who takes their time. */
  private climbMods(load: number, slow: boolean): Mod[] {
    return [...(load > 1.02 ? [{ why: 'your load', value: -Math.round((load - 1) * LOAD_CLIMBS) }] : []), ...(slow ? [{ why: 'taking your time', value: SLOWLY_HELPS }] : [])];
  }

  /**
   * The climbing tools carried, and what they give: spikes for a grip on bark, rock and stone; a
   * grappling hook thrown up on a rope, for walls and rock faces going up; a rope tied off going
   * down (and it softens a fall).
   */
  private climbTools(kind: 'face' | 'tree' | 'wall', up: boolean): { mods: Mod[]; rope: boolean } {
    const items = this.actor?.get(Inventory)?.d.items ?? [];
    const has = (id: string) => items.some((i) => i.def === id);
    const mods: Mod[] = [];
    if (has('climbing_spikes')) mods.push({ why: 'your climbing spikes', value: kind === 'tree' ? 15 : 10 });
    if (up && kind !== 'tree' && has('grappling_hook') && has('rope')) mods.push({ why: 'your grappling hook and rope', value: 25 });
    const rope = !up && has('rope');
    if (rope) mods.push({ why: 'your rope', value: 15 });
    return { mods, rope };
  }

  /** A fall tears the outermost thing worn on the body or legs. */
  private tear(): string {
    const inv = this.actor?.get(Inventory);
    const it = inv?.worn().filter((i) => defOf(i).durable !== false && defOf(i).wear?.regions?.some((r) => r === 'torso' || r === 'legs')).pop();
    if (!it) return '';
    it.condition = Math.max(0, it.condition - 8);
    return itemName(it);
  }

  private wearFeet(m: number): void {
    const inv = this.actor?.get(Inventory);
    for (const it of inv?.worn() ?? []) {
      const d = defOf(it);
      if (d.durable === false || !d.wear?.regions?.includes('feet') || d.wear.layer === 'under') continue;
      const before = it.condition;
      it.condition = Math.max(0, it.condition - (m / BOOT_LIFE_M) * 100 * (QUALITY_WEAR[it.quality] ?? 1));
      const w0 = conditionWord(before), w1 = conditionWord(it.condition);
      if (w0 !== w1 && (w1 === 'worn' || w1 === 'damaged' || w1 === 'nearly ruined' || w1 === 'ruined')) this.say(this.footNote(it, w1));
    }
  }
  private footNote(it: Item, w: string): string {
    const name = itemName(it);
    return w === 'worn' ? `Your ${name} are showing wear.` : w === 'damaged' ? `Your ${name} are wearing thin.` : w === 'ruined' ? `Your ${name} have worn through.` : `Your ${name} are nearly worn through.`;
  }

  /** Sleeping rough: Survival makes a better (or worse) bed of it. Returns the quality. */
  roughSleep(quality: number): number {
    const a = this.actor, n = a?.get(Needs);
    if (!a || quality >= 1) return quality;
    const cold = (n?.d.airC ?? 15) < 5 ? [{ why: 'the cold', value: -10 }] : [];
    const r = check(a, 'survival', { difficulty: DC.easy, mods: cold, now: this.game.time });
    const delta = { fine: 0.2, success: 0.1, near: 0, fail: 0, fumble: -0.1 }[r.grade];
    if (r.grade === 'fine') this.say('You find a sheltered hollow and make a good bed of it.');
    else if (r.grade === 'success') this.say('You find a fair place to lie, out of the wind.');
    else if (r.grade === 'fumble') this.say('You choose a poor spot: stones and roots all night.');
    return Math.max(0.2, Math.min(0.95, quality + delta));
  }

  /** Searching about for water (Survival): twenty minutes, and a direction if anything is found. */
  findWater(): void {
    const a = this.actor;
    if (!a) return;
    const g = this.game;
    g.time += 20 * 60;
    const r = check(a, 'survival', { difficulty: DC.easy + 5, now: g.time });
    const reach = { fine: 220, success: 140, near: 60, fail: 0, fumble: 0 }[r.grade];
    const at = reach ? this.nearestWater(reach) : null;
    if (at) {
      const dx = at[0] - g.px, dy = at[1] - g.py;
      const m = Math.round((Math.hypot(dx, dy) * TILE_M) / 10) * 10;
      // Map rows run south: north is -y.
      const dir = compassWord(bearing(dx, -dy));
      g.say(`You look for signs of water, and find ${at[2]} about ${m} m to the ${dir}.`);
    } else g.say(r.ok ? 'You search the land about, but there is no water within reach.' : 'You search about, but find no sign of water.');
    g.updateHud();
  }

  /** The nearest water in reach (tiles), searched in rings outward over what has been made of the map. */
  private nearestWater(reach: number): [number, number, string] | null {
    const g = this.game, map = g.map;
    for (let rad = 2; rad <= reach; rad++) {
      let best: [number, number, string] | null = null, bd = Infinity;
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
        const x = g.px + dx, y = g.py + dy;
        if (!map.loaded(x, y)) continue;
        const od = OBJECT_TILES[map.object(x, y)];
        const what = od?.name === 'well' ? 'a well' : od?.name === 'fountain' ? 'a fountain' : map.waterAt(x, y) === 'fresh' ? 'water' : '';
        const d = dx * dx + dy * dy;
        if (what && d < bd) {
          bd = d;
          best = [x, y, what];
        }
      }
      if (best) return best;
    }
    return null;
  }
}
