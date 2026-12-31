/**
 * The hazards that lie on the ground in the numbered places of groves, caves, passes and the deep (backlog N46; from play, 23
 * December 2026: a place that spoke of brambles had none in it; docs/design/monsters.md, Hazards underfoot). The core lays them where
 * the key tells of them (core keys/hazards.ts); this is what each does to whoever steps on it, or drinks of it.
 *
 * - They are seen, so nobody walks into one unasked: the first step at one says what it is, and stops; a second goes in. A run or a
 *   walk to a place stops before it.
 * - **Held:** webs, a bog, vines, or limbs numbed by sap hold the wanderer where they are: each try at a step is a struggle (Athletics),
 *   easier each time, so nothing holds for ever; numbness only wears off. With no danger about, the time is passed at once.
 * - Webs, brambles and vines can be cut away with a blade.
 */
import { check, DC, type Mod } from '../../actors/checks';
import { Health } from '../../actors/health';
import { Traits } from '../../actors/components/traits';
import { Inventory } from '../../actors/items/inventory';
import { defOf } from '../../actors/items/item';
import type { TraitId } from '../../actors/data/traits';
import type { SpellState } from '../../actors/components/magic';
import type { TileAction } from '../field/fieldcraft';
import { FieldWork } from '../field/fieldwork';

/** What holds the wanderer, and until when, for limbs numbed (kept in the save: leaving the game is no way out of a web). */
export interface HeldBy {
  /** (Roots that a leshen bids, and an owlbear's hug: held by `who`, while it lives and is near: game/combat/powers.ts.) */
  by: 'web' | 'bog' | 'vines' | 'numb' | 'roots' | 'hug';
  who?: string;
  until: number;
  tries: number;
}

/** What is said on the first step at each, before going in. */
const WARN: Record<string, string> = {
  web: 'Thick webs hang across the way, enough to hold you fast.',
  numb_brambles: 'Thorn-brambles grow thick here, their thorns wet with a numbing sap.',
  snare_vines: 'Vines hang low here, and their ends stir as you come near.',
  dancing_ring: 'A ring of mushrooms, the grass within it trodden flat by dancing feet.',
  sleep_blossoms: 'Pale blossoms nod under a haze of heavy, sweet pollen.',
  russet_mold: 'Russet mold furs the floor here; it would smoke with spores at a touch.',
  blind_fungus: 'Fat glowing puffballs grow here, ripe to burst underfoot.',
  dream_spores: 'Bright spores drift about the fungi here, and the air swims.',
  quagmire: 'The ground here quakes: a bog, that would suck you down.',
  loose_scree: 'Loose scree lies here, ready to slide from under you.',
  slick_stones: 'The stones here are slick, and would take your feet from under you.',
  sleep_vent: 'A crack in the floor breathes a pale vapour, faintly sweet.',
  sharp_crystals: 'Crystals jut from the floor here, sharp enough to open a boot.',
  stale_air: 'The air in the hollow here is heavy and foul: not to be breathed for long.',
  hot_stone: 'The stone here glows dull red in its cracks, and the air shakes over it.',
};

/** What is cut away with a blade, and what is left of it in words. */
const CUT: Record<string, string> = { web: 'the webs', numb_brambles: 'the brambles', snare_vines: 'the vines' };
const CUT_S = 120;
/** How far a ward stone's weight on iron reaches (tiles), and a humming stone's nausea; how long between bouts of it (s). */
const WARD_R = 4, HUM_R = 1, HUM_EVERY = 900;
/** Things of iron and steel, by their kind (not a sword's belt, nor arms of silver or stone). */
const IRON = /^(?!.*(belt|stone|silver|lockpicks)).*(sword|axe|knife|dagger|mace|spear|halberd|hammer|pick|mail|plate|helm|iron|steel|gauntlet|greave)/;
/** What cuts. */
const EDGE = /^(?!.*belt).*(sword|axe|knife|dagger|sickle|scythe)/;

export class GroundHazards extends FieldWork {
  static readonly IDS = new Set(['cut_hazard']);
  held: HeldBy | null = null;
  private asked = '';
  private hummed = -Infinity;
  private heavy = false;
  /** Set while the hours of a dance or a sleep go by. */
  private passing = false;

  /** The chance (0 to 1) of a trait carrying the wanderer through. */
  private bears(trait: TraitId, by = 0): boolean {
    // (A ward on the mind keeps out what works on the will: a dream, a music.)
    if (trait === 'willpower' && this.s.magic.fx.mindTurned({ kind: 'self' })) return true;
    const v = this.s.player?.get(Traits)?.get(trait) ?? 10;
    return this.g.dice.random() < Math.max(0.05, Math.min(0.95, v * 0.05 + by));
  }

  private laden(): Mod[] {
    const over = this.g.loadSlow() - 1;
    return over > 0.05 ? [{ why: 'what you carry', value: -Math.min(30, Math.round(over * 25)) }] : [];
  }

  private state(kind: SpellState['kind'], seconds: number, spell: string): void {
    this.s.magic.magic()?.add({ kind, until: this.g.time + seconds, power: 2, spell, props: [], since: this.g.time });
  }

  private tire(n: number): void {
    const needs = this.s.needs();
    if (needs) needs.d.fatigue = Math.min(140, needs.d.fatigue + n);
  }

  // ---- Before the step ------------------------------------------------------------------------

  /**
   * Before a step onto a tile (game/game.ts): what to say of a hazard there not yet walked into (null: go on). `quiet`: running, or on
   * the way somewhere, which stops short of it.
   */
  warn(x: number, y: number, z: number | null, quiet = false): string | null {
    const g = this.g, o = this.objOn(x, y, z), w = WARN[o], k = `${x},${y},${z}`;
    if (!w || this.s.magic.levitating() || this.objOn(g.px, g.py, g.z) === o || (!quiet && this.asked === k)) {
      this.asked = '';
      return null;
    }
    // (A run stops without a word if it was just said.)
    if (this.asked === k) return '';
    this.asked = k;
    return `${w} Step again to go in.`;
  }

  // ---- Held -----------------------------------------------------------------------------------

  /** Whether the wanderer is held where they stand by something on the ground. */
  holding(): boolean {
    if (this.held && this.held.by === 'numb' && this.g.time >= this.held.until) {
      this.held = null;
      this.g.say('Feeling comes back into your limbs, with pins and needles.');
    }
    // Held by a monster: only while it is there to hold.
    if (this.held?.who !== undefined) {
      const a = [...this.s.fauna.all()].find((x) => x.id === this.held?.who);
      if (!a || a.health?.dead || !a.fight || Math.max(Math.abs(a.x - this.g.px), Math.abs(a.y - this.g.py)) > (this.held.by === 'hug' ? 1 : 14)) {
        this.held = null;
        this.g.say('Nothing holds you any longer.');
      }
    }
    return !!this.held;
  }

  /** Seized by a monster (game/combat/powers.ts). */
  seize(by: 'roots' | 'hug', who: string): void {
    this.held = { by, who, until: this.g.time, tries: 0 };
    this.g.stopRun = true;
  }

  /** Limbs numbed past moving: no blow struck or turned aside (game/combat/fights.ts, game/session-turn.ts). */
  numb(): boolean {
    return this.held?.by === 'numb' && this.g.time < this.held.until;
  }

  /** A try at a step while held: the struggle takes time, and may win free. */
  struggle(): void {
    const g = this.g, a = this.s.player, h = this.held;
    if (!a || !h) return;
    if (h.by === 'numb') {
      g.time += 6;
      g.say('Your limbs will not answer you.');
      return;
    }
    const blade = h.by !== 'bog' && h.by !== 'hug' && this.blade();
    const r = check(a, 'athletics', { difficulty: DC.routine, mods: [...this.laden(), { why: 'working loose', value: h.tries * 10 }, ...(blade ? [{ why: `your ${blade}`, value: 20 }] : [])], now: g.time });
    g.time += h.by === 'bog' ? 30 : 6;
    h.tries++;
    if (!r.ok) {
      this.tire(1);
      g.say(h.by === 'roots' ? 'You wrench at the roots, and they tighten.' : h.by === 'hug' ? 'You strain against its arms, and cannot break them.' : h.by === 'web' ? 'You tear at the webs, and they hold.' : h.by === 'bog' ? 'You drag at one leg, and the other goes deeper.' : 'You twist and kick, and the vines draw tighter.');
      return;
    }
    this.held = null;
    if (h.by === 'vines') {
      g.say('The vines give, and you drop to the ground.');
      this.s.health()?.fall(3, 'a fall from hanging vines', g.time);
    } else g.say(h.by === 'roots' ? 'The roots tear, and your legs are your own again.' : h.by === 'hug' ? 'You twist out of its arms.' : h.by === 'web' ? 'You tear free of the webs.' : 'You drag yourself up out of the sucking mud.');
    if (h.by === 'web' || h.by === 'vines') this.clear(g.px, g.py);
  }

  private hold(by: HeldBy['by'], seconds = 0): void {
    this.held = { by, until: this.g.time + seconds, tries: 0 };
    this.g.stopRun = true;
  }

  private clear(x: number, y: number): void {
    this.g.map.setObjectAt(x, y, this.g.z, 0);
    this.g.refresh();
  }

  /** Time gone by where the wanderer lies or dances, the world going on; stopped by danger, a wound or death. Returns the seconds gone. */
  private pass(seconds: number, asleep: boolean, until?: () => boolean): number {
    const g = this.g, t0 = g.time, h = this.s.player?.get(Health), wounds = h?.d.wounds.length ?? 0;
    this.passing = true;
    try {
      while (g.time - t0 < seconds) {
        g.time += Math.min(600, seconds - (g.time - t0));
        g.activity = asleep ? 'sleep' : 'work';
        g.updateHud();
        if (this.s.state.dead || (h?.d.wounds.length ?? 0) > wounds || (!asleep && this.s.field.danger()) || until?.()) break;
      }
    } finally {
      this.passing = false;
    }
    g.activity = 'rest';
    return g.time - t0;
  }

  private sleeps(what: string, trait: TraitId): void {
    const g = this.g;
    if (this.bears(trait)) {
      this.tire(12);
      g.say(`${what} Your head swims and your eyes droop, but you shake it off.`);
      return;
    }
    g.say(`${what} Your eyes close, and you sink down where you stand.`, undefined, 'hurt');
    const gone = this.pass(3600 * (1 + Math.floor(g.dice.random() * 3)), true);
    if (!this.s.state.dead) g.say(`You wake with a thick head, ${gone >= 5400 ? `some ${Math.round(gone / 3600)} hours` : gone >= 3000 ? 'an hour' : 'a little'} later.`);
  }

  // ---- The step ---------------------------------------------------------------------------------

  /** The wanderer has stepped onto a tile (game/game.ts, `onStep`). */
  stepped(x: number, y: number, z: number | null): void {
    const g = this.g, a = this.s.player, h = a?.get(Health);
    if (!a || !h || this.passing) return;
    this.stones(z);
    const o = this.objOn(x, y, z);
    if (!WARN[o]) return;
    g.stopRun = true;
    const now = g.time, rnd = () => g.dice.random();
    switch (o) {
      case 'web':
        if (check(a, 'athletics', { difficulty: DC.hard, mods: this.laden(), now }).ok) {
          g.say('You tear your way through the webs.');
          this.clear(x, y);
        } else {
          this.hold('web');
          g.say('The webs close on you, and hold you fast.', undefined, 'hurt');
        }
        break;
      case 'numb_brambles': {
        if (check(a, 'acrobatics', { difficulty: DC.hard, mods: this.laden(), now }).ok) {
          g.say('You pick your way between the thorns without a scratch.');
          break;
        }
        h.hurt({ kind: 'cut', sev: 1 + rnd() * 1.5, cause: 'thorn-brambles', region: ['legs', 'arms'], now });
        if (this.bears('constitution', -0.2)) {
          g.say('Thorns rake you, and a numbness creeps up from the scratches, and passes.');
          break;
        }
        g.say('Thorns rake you, and the sap goes in: your limbs go numb, and you cannot move.', undefined, 'hurt');
        this.hold('numb', 90 + rnd() * 180);
        // With nobody near who means harm, it is waited out at once.
        if (!this.s.field.danger()) {
          while (this.numb() && !this.s.field.danger() && !this.s.state.dead) {
            g.time += Math.min(20, Math.max(1, this.held!.until - g.time));
            g.updateHud();
          }
          this.holding();
        }
        break;
      }
      case 'snare_vines':
        if (check(a, 'dodge', { difficulty: DC.routine, now }).ok) g.say('The vines snatch at you, and you twist clear.');
        else {
          this.hold('vines');
          g.say('The vines close about you and haul you off your feet, up among the leaves.', undefined, 'hurt');
        }
        break;
      case 'dancing_ring': {
        if (this.bears('willpower', -0.15)) {
          g.say('A music just past hearing tugs at your feet. You set your teeth, and keep still.');
          break;
        }
        g.say('A music just past hearing takes hold of your feet, and you dance.');
        const gone = this.pass(this.untilDawn(), false, () => (g.time - now) % 1800 < 600 && this.bears('willpower', -0.4));
        this.tire(Math.min(60, gone / 400));
        if (!this.s.state.dead) g.say(gone < 3000 ? 'You tear yourself out of the dance, breathless.' : `The music lets you go. You have danced some ${Math.max(1, Math.round(gone / 3600))} hour${gone < 5400 ? '' : 's'}, and your feet are raw.`);
        break;
      }
      case 'sleep_blossoms':
        this.sleeps('Pollen puffs up about you, heavy and sweet.', 'constitution');
        break;
      case 'sleep_vent':
        this.sleeps('You breathe in the vapour.', 'constitution');
        break;
      case 'russet_mold':
        h.choke(0.2);
        this.tire(6);
        g.say('The mold smokes with spores, and you choke and cough.', undefined, 'hurt');
        break;
      case 'blind_fungus':
        this.clear(x, y);
        if (check(a, 'dodge', { difficulty: DC.hard, now }).ok) g.say('The puffball bursts; you shut your eyes against the spores in time.');
        else {
          this.state('blinded', 60 + rnd() * 120, 'The blindness of the spores');
          g.say('The puffball bursts in your face, and you can see nothing for the burning in your eyes.', undefined, 'hurt');
        }
        break;
      case 'dream_spores':
        if (this.bears('willpower')) g.say('The air swims, and shapes gather at the edge of sight. You know them for nothing.');
        else {
          this.state('phantasm', 600 + rnd() * 900, 'The waking dream');
          g.say('The walls breathe. Things that are not there turn to look at you.', undefined, 'hurt');
        }
        break;
      case 'quagmire':
        if (check(a, 'athletics', { difficulty: DC.routine, mods: this.laden(), now }).ok) g.say('The bog sucks at your boots, and you wade on.');
        else {
          this.hold('bog');
          g.say('You go in to the thighs, and the bog holds you.', undefined, 'hurt');
        }
        break;
      case 'loose_scree':
        if (check(a, 'acrobatics', { difficulty: DC.easy, mods: this.laden(), now }).ok) g.say('The scree shifts under you, and you ride it.');
        else {
          g.say('The scree goes from under you, and you go down with it.', undefined, 'hurt');
          h.fall(2, 'a slide of loose scree', now);
          g.time += 20;
        }
        break;
      case 'slick_stones':
        if (check(a, 'acrobatics', { difficulty: DC.easy, mods: this.laden(), now }).ok) g.say('You go with care over the slick stones.');
        else {
          g.say('Your feet shoot out from under you, and you come down hard.', undefined, 'hurt');
          h.hurt({ kind: 'bruise', sev: 2 + rnd() * 3, cause: 'a fall on slick stones', region: ['legs', 'arms', 'torso'], now });
          g.time += 6;
        }
        break;
      case 'sharp_crystals':
        if (check(a, 'acrobatics', { difficulty: DC.routine, mods: this.laden(), now }).ok) g.say('You set your feet between the crystals.');
        else {
          g.say('A crystal goes through your boot.', undefined, 'hurt');
          h.hurt({ kind: 'cut', sev: 2 + rnd() * 3, cause: 'sharp crystals', region: 'legs', now });
        }
        break;
      case 'stale_air':
        h.choke(0.12);
        g.say('There is no good in the air here: your chest heaves at it, and your light burns low.', undefined, 'hurt');
        break;
      case 'hot_stone': {
        const metal = (a.get(Inventory)?.d.items ?? []).some((i) => i.loc?.at === 'worn' && /mail|plate|greave/.test(defOf(i).id));
        h.hurt({ kind: 'burn', sev: 1.5 + rnd() * 2 + (metal ? 2 : 0), cause: 'scorching stone', region: 'legs', now });
        g.say(metal ? 'The heat comes up through your boots, and your armour burns where it touches you.' : 'The heat comes up through your boots and burns you.', undefined, 'hurt');
        break;
      }
    }
  }

  /** Seconds until the next dawn (six in the morning). */
  private untilDawn(): number {
    const day = ((this.g.time % 86400) + 86400) % 86400;
    return ((6 * 3600 - day + 86400) % 86400) || 86400;
  }

  /** The stones that work on whoever comes near: one that sickens, and one that weighs on iron. */
  private stones(z: number | null): void {
    const g = this.g;
    let hum = false, ward = false;
    for (let dy = -WARD_R; dy <= WARD_R; dy++) for (let dx = -WARD_R; dx <= WARD_R; dx++) {
      const o = this.objOn(g.px + dx, g.py + dy, z);
      if (o === 'ward_stone') ward = true;
      else if (o === 'humming_stone' && Math.max(Math.abs(dx), Math.abs(dy)) <= HUM_R) hum = true;
    }
    if (hum && g.time - this.hummed > HUM_EVERY) {
      this.hummed = g.time;
      if (this.bears('constitution')) g.say('The stone hums in your teeth, and your stomach turns over; you swallow, and it passes.');
      else {
        this.state('slowed', 180, 'The sickness of the stone');
        this.tire(10);
        g.say('The stone hums in your bones, and you double over, sick and reeling.', undefined, 'hurt');
      }
    }
    const kg = ward ? this.iron() : 0;
    if (kg > 0) {
      g.time += Math.min(12, 1 + kg);
      this.tire(Math.min(1.5, kg * 0.1));
      if (!this.heavy) g.say('Your iron drags at you as if it had been made of lead ten times over: there is a ward in the carved stone.');
    } else if (this.heavy) g.say('The weight goes out of your iron again.');
    this.heavy = kg > 0;
  }

  /** The iron carried (kg). */
  private iron(): number {
    return (this.inv?.d.items ?? []).reduce((n, i) => (IRON.test(i.def) ? n + defOf(i).weight * i.qty : n), 0);
  }

  // ---- Drinking of the still pool ---------------------------------------------------------------

  /** Whether the water beside is an enchanted pool's; if so it is drunk of, and the hours go by (game/wanderer/body-care.ts). */
  drinks(): boolean {
    const g = this.g;
    if (!g.nearby(1, (x, y) => (this.objOn(x, y, g.z) === 'still_pool' ? 'pool' : null))) return false;
    const n = this.s.needs();
    n?.drink(n.room().litres);
    g.say('You drink. The water is so cold and clear that you forget what it was you came for, and sit down by it to remember.');
    const gone = this.pass(3600 * (3 + Math.floor(g.dice.random() * 4)), false);
    const p = this.s.player;
    if (p && !this.s.state.dead) {
      this.s.world.bus.send('actor.moodlet', { id: 'forgot-cares', text: 'Cares forgotten', value: 6, until: g.time + 86400 }, { to: p.id });
      g.say(`You come to yourself at the water's edge, ${Math.max(1, Math.round(gone / 3600))} hours gone and no memory of them, light of heart.`);
    }
    g.refresh();
    return true;
  }

  // ---- The skill menu ---------------------------------------------------------------------------

  private blade(): string | null {
    const it = (this.inv?.d.items ?? []).find((i) => EDGE.test(i.def));
    return it ? defOf(it).name.toLowerCase() : null;
  }

  actions(x: number, y: number): TileAction[] {
    const g = this.g, what = CUT[this.objOn(x, y, g.z)];
    if (!what || this.s.state.mode !== 'local') return [];
    const blade = this.blade(), near = Math.max(Math.abs(x - g.px), Math.abs(y - g.py)) <= 1;
    return [{ id: 'cut_hazard', label: `Cut ${what} away${blade ? ` with your ${blade}` : ''}, 2 min`, why: !blade ? 'You need a blade.' : near ? null : 'Go up to them first.' }];
  }

  async act(_id: string, x: number, y: number): Promise<void> {
    const g = this.g, what = CUT[this.objOn(x, y, g.z)];
    if (!what || !this.blade() || Math.max(Math.abs(x - g.px), Math.abs(y - g.py)) > 1) return;
    if (!(await this.spend(CUT_S, `Cutting ${what} away`))) return;
    this.clear(x, y);
    g.say(`You cut ${what} away.`);
  }
}
