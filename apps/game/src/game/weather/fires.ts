/**
 * Fire on the local map (docs/design/weather-and-world.md, X5b): a tile set alight burns a while by
 * its fuel and spreads to those about it by their fuel, the dryness of the last days and the wind;
 * smoke goes downwind; what burnt is kept with the map's changes (burnt ground, burnt trees, a
 * house's roof gone).
 *
 * - **Fuel:** grass and the forest's floor (a few minutes), brush and crops (some minutes), timber
 *   and furniture, doors and fences (half an hour or so, gone after), trees (most of an hour, left
 *   burnt), a house's floorboards (its roof falling in when they burn). Water, mud, stone, sand,
 *   snow and bare earth do not burn.
 * - **Dryness** (0 to 1) from the ground's wetness (game/weather/weather.ts: mud, standing water, snow), the
 *   cold, and rain falling now (which puts fires out, heavy rain the faster).
 * - **Wind** drives it downwind, sparks jumping a tile ahead in a strong one.
 * - **Started** by the wanderer with a light in hand (on anything that will burn), by lightning on a
 *   tree in dry weather (game/weather/storms.ts), by a fire-pot (game/alchemy/oils.ts), by sparks from a camp fire
 *   in dry, windy weather.
 * - **Fought:** flames in grass or brush beaten out (a minute, Athletics), any doused with water; in
 *   a town its folk come with buckets. Set alight in a town where it is seen, it is arson.
 * - **Harm:** one standing in the flames is burnt; in thick smoke they choke and see little.
 *
 * Proposed numbers, to tune in play.
 */
import { G, GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { TILE_M } from '@worldforge/core/local/chunk';
import { check, DC } from '../../actors/checks';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { Needs } from '../../actors/needs';
import type { PlaySession } from '../session';
import { cap, chebXY } from '../../util';
import { callName, healthOf } from '../../world/folk-fight';

export type Fuel = 'grass' | 'brush' | 'wood' | 'tree' | 'boards';

/** A burn on walking into the flames, and again every SCORCH_S seconds in them (severity, plus up to 2). */
export const SCORCH_SEV = 3, SCORCH_S = 5;
/** Townsfolk who come to a fire at most; the chance a minute one beside a burning tile beats it out; the watch's delay after arson (s, and up to as much again). */
export const FIREFIGHTERS = 10, HELPER_PUTS = 0.3, WATCH_AFTER_S = 120;
/** Folk and beasts run from flames within so many tiles (beasts two more). */
export const FLEE_R = 3;
/** The most minutes of a fire burnt through at once (coming back from the travel map). */
export const CATCH_UP_MIN = 240;
/** Minutes each fuel burns; its readiness to catch (a minute, from a burning neighbour, at full dryness and no wind). */
export const BURN_MIN: Record<Fuel, number> = { grass: 3, brush: 8, wood: 25, tree: 40, boards: 20 };
export const CATCH: Record<Fuel, number> = { grass: 0.25, brush: 0.3, wood: 0.18, tree: 0.1, boards: 0.22 };

const GRASS = new Set(['grass', 'grass_lush', 'grass_dry', 'forest_floor', 'needle_floor', 'moss', 'jungle_floor', 'tundra', 'lawn', 'field', 'vineyard', 'garden_bed']);
const BRUSH = new Set(['bush', 'scrub', 'tall_grass', 'ferns', 'reeds', 'flowers', 'dead_bush', 'vines', 'hedge', 'crops', 'herb_patch', 'shrub_patch', 'straw', 'brush_fence']);
const TREES = new Set(['tree_broadleaf', 'tree_conifer', 'tree_palm', 'tree_jungle', 'tree_dead', 'tree_mangrove', 'tree_birch']);
const WOOD = new Set(['door', 'door_open', 'gate', 'gate_open', 'palisade', 'fence', 'stake_fence', 'windbreak', 'lean_to', 'woodpile', 'logs', 'cart', 'wagon', 'tent', 'stall', 'barrel', 'crate', 'chest', 'table', 'chair', 'bench', 'stool', 'bed', 'bedroll', 'bookcase', 'shelf', 'sideboard', 'wardrobe', 'desk', 'counter', 'trestle', 'pew', 'rack', 'drying_rack', 'sawbench', 'workbench', 'notice_board', 'rug', 'sack', 'signpost', 'tree_trunk', 'stump', 'hatstand', 'bin', 'bucket']);
const BOARDS = new Set(['floor_boards']);

interface Burning {
  x: number;
  y: number;
  until: number;
  fuel: Fuel;
}

export interface FiresData {
  burning: [number, number, number, Fuel][];
}

export class Fires {
  private burning = new Map<string, Burning>();
  private at = 0;
  private told: { smoke: number; buckets: number; flames: number; folk?: number } = { smoke: 0, buckets: 0, flames: 0 };
  /** For the tests: dryness fixed (null: from the weather). */
  dryOverride: number | null = null;

  constructor(private readonly s: PlaySession) {}

  install(): void {
    this.s.game.fireMarks = () => this.marks();
    this.s.game.burningAt = (x, y) => this.isBurning(x, y);
  }

  private get g() {
    return this.s.game;
  }

  private key(x: number, y: number): string {
    return `${x},${y}`;
  }

  /** What a surface tile would burn as (its object first, then its ground), or null. */
  fuelAt(x: number, y: number): Fuel | null {
    const g = this.g;
    if (!g.map.loaded(x, y)) return null;
    const gd = GROUND_TILES[g.map.groundAt(x, y, null)]?.name ?? '';
    const ob = OBJECT_TILES[g.map.objectAt(x, y, null)]?.name ?? '';
    if (GROUND_TILES[g.map.groundAt(x, y, null)]?.water) return null;
    if (TREES.has(ob)) return 'tree';
    if (BRUSH.has(ob)) return 'brush';
    if (WOOD.has(ob)) return 'wood';
    if (BOARDS.has(gd)) return 'boards';
    if (ob && ob !== 'none' && !GRASS.has(gd)) return null;
    if (GRASS.has(gd) && (!ob || ob === 'none' || BRUSH.has(ob) || WOOD.has(ob))) return 'grass';
    return null;
  }

  /** Puts out the fire on a tile (magic: game/magic/magic.ts); whether there was one. */
  quench(x: number, y: number): boolean {
    return this.burning.delete(this.key(x, y));
  }

  /** A fire damped by magic (Stage M17): it burns for so much less of what it had left. Returns whether one was. */
  damp(x: number, y: number, share: number): boolean {
    const b = this.burning.get(this.key(x, y));
    if (!b) return false;
    b.until = this.g.time + Math.max(10, (b.until - this.g.time) * (1 - share));
    return true;
  }

  /** The burning tiles within r of a tile. */
  near(x: number, y: number, r: number): [number, number][] {
    return [...this.burning.values()].filter((b) => Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) <= r).map((b) => [b.x, b.y]);
  }

  isBurning(x: number, y: number): boolean {
    return this.burning.has(this.key(x, y));
  }

  count(): number {
    return this.burning.size;
  }

  /** How dry the land is now (0 soaked to 1 tinder-dry). */
  dryness(t = this.g.time): number {
    if (this.dryOverride !== null) return this.dryOverride;
    const sky = this.s.weather.sky(t), w = sky.w;
    if (w.rainMm > 0.2 || sky.snowCm > 0) return 0.05;
    let d = 1 - sky.mud * 1.3 - sky.pool;
    if (w.tempC < 2) d *= 0.3;
    else if (w.tempC > 25) d *= 1.15;
    return Math.max(0, Math.min(1, d));
  }

  /** Sets a tile alight, if it will burn and is dry enough. Returns whether it caught. */
  ignite(x: number, y: number, force = false): boolean {
    if (this.s.state.mode !== 'local' || (this.g.z !== null && !force)) return false;
    const fuel = this.fuelAt(x, y);
    if (!fuel || this.isBurning(x, y)) return false;
    if (!force && this.dryness() < 0.15) return false;
    this.burning.set(this.key(x, y), { x, y, until: this.g.time + BURN_MIN[fuel] * 60, fuel });
    return true;
  }

  /** The wind's way (downwind, a unit vector: x east, y south) and its strength (0 to 1). */
  private wind(t: number): { dx: number; dy: number; k: number } {
    const w = this.s.weather.weather(t / 3600);
    const a = (w.windFrom * Math.PI) / 180;
    return { dx: -Math.sin(a), dy: Math.cos(a), k: Math.min(1, w.windMs / 10) };
  }

  /** Smoke on a tile: how thick (0 none, 1 or more thick), from the fires upwind of it. */
  smokeAt(x: number, y: number): number {
    if (!this.burning.size) return 0;
    const wd = this.wind(this.g.time);
    let s = 0;
    for (const b of this.burning.values()) {
      const dx = x - b.x, dy = y - b.y, d = Math.max(Math.abs(dx), Math.abs(dy));
      if (d > 6) continue;
      if (d <= 1) {
        s += 0.6;
        continue;
      }
      const along = (dx * wd.dx + dy * wd.dy) / Math.hypot(dx, dy);
      if (along > 0.6) s += (0.5 * (1 + wd.k)) / d;
    }
    return s;
  }

  /**
   * For the travel map (from play, 21 December 2026): each fire burning, a mark at its middle (the
   * burning tiles gathered by nearness), with how large it has grown.
   */
  travelMarks(): { id: string; name: string; note: string; lon: number; lat: number }[] {
    if (!this.burning.size) return [];
    const groups: { x: number; y: number; n: number }[] = [];
    for (const b of this.burning.values()) {
      const gr = groups.find((q) => Math.abs(q.x / q.n - b.x) < 60 && Math.abs(q.y / q.n - b.y) < 60);
      if (gr) {
        gr.x += b.x;
        gr.y += b.y;
        gr.n++;
      } else groups.push({ x: b.x, y: b.y, n: 1 });
    }
    return groups.map((q, i) => {
      const [lon, lat] = this.s.travel.frame.toLL([(q.x / q.n + 0.5) * TILE_M, -(q.y / q.n + 0.5) * TILE_M]);
      return { id: `fire:${i}`, name: q.n > 200 ? 'A great fire' : q.n > 30 ? 'A fire, spreading' : 'A fire', note: `${q.n} tile${q.n > 1 ? 's' : ''} alight`, lon, lat };
    });
  }

  /** For the renderer: the tiles aflame, and the smoke about them. */
  marks(): { burn: [number, number][]; smoke: [number, number, number][] } {
    if (!this.burning.size) return { burn: [], smoke: [] };
    const burn: [number, number][] = [...this.burning.values()].map((b) => [b.x, b.y]);
    const wd = this.wind(this.g.time), smoke = new Map<string, [number, number, number]>();
    for (const b of this.burning.values()) for (let k = 1; k <= 4; k++) {
      const x = Math.round(b.x + wd.dx * k * (1 + wd.k)), y = Math.round(b.y + wd.dy * k * (1 + wd.k)), key = `${x},${y}`;
      const was = smoke.get(key);
      smoke.set(key, [x, y, Math.min(1, (was?.[2] ?? 0) + 0.5 / k)]);
    }
    return { burn, smoke: [...smoke.values()] };
  }

  /** The fire's minutes: spreading, burning out, put out by rain or townsfolk; the wanderer and those about harmed. */
  tick(t: number): void {
    this.scorch(t);
    if (!this.burning.size) {
      this.at = t;
      return;
    }
    // Away on the travel map, the fire goes on burning (from play, 21 December 2026: it seemed to go
    // out): its minutes are kept and burnt through on coming back, CATCH_UP_MIN of them at most.
    if (this.s.state.mode !== 'local') return;
    if (t - this.at > CATCH_UP_MIN * 60) this.at = t - CATCH_UP_MIN * 60;
    const mins = Math.min(CATCH_UP_MIN, Math.floor((t - this.at) / 60));
    if (mins < 1) return;
    this.at += mins * 60;
    const g = this.g, rnd = () => g.dice.random();
    for (let m = 0; m < mins && this.burning.size; m++) {
      const now = this.at - (mins - 1 - m) * 60;
      const dry = this.dryness(now), wd = this.wind(now), w = this.s.weather.weather(now / 3600);
      const out = w.rainMm > 3 ? 0.5 : w.rainMm > 1 ? 0.25 : 0;
      // Townsfolk come with buckets; out in the country, the farm folk and any near come with wet sacks
      // (from play, 21 December 2026: a field burnt with no one minding it).
      const town = this.townsfolk();
      const helped = this.fight(now);
      const fresh: Burning[] = [];
      for (const b of [...this.burning.values()]) {
        if ((out && rnd() < out) || (town && rnd() < 0.01) || (helped.has(this.key(b.x, b.y)) && rnd() < HELPER_PUTS)) {
          this.burning.delete(this.key(b.x, b.y));
          continue;
        }
        if (b.until <= now) {
          this.burnt(b);
          continue;
        }
        if (this.burning.size + fresh.length > 3000) continue;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          if (!dx && !dy) continue;
          const far = Math.max(Math.abs(dx), Math.abs(dy)) === 2;
          const along = (dx * wd.dx + dy * wd.dy) / Math.hypot(dx, dy);
          // Sparks jump a tile ahead only downwind in a strong wind.
          if (far && (wd.k < 0.7 || along < 0.7)) continue;
          const x = b.x + dx, y = b.y + dy;
          if (this.isBurning(x, y)) continue;
          const fuel = this.fuelAt(x, y);
          if (!fuel) continue;
          const windK = Math.max(0.2, 1 + 1.5 * wd.k * along);
          const p = CATCH[fuel] * dry * windK * (far ? 0.2 : 1) * (Math.abs(dx) + Math.abs(dy) === 2 && !far ? 0.7 : 1);
          if (rnd() < p) fresh.push({ x, y, until: now + BURN_MIN[fuel] * 60, fuel });
        }
      }
      for (const f of fresh) if (!this.isBurning(f.x, f.y)) this.burning.set(this.key(f.x, f.y), f);
      this.harm(now);
    }
    if (this.burning.size && this.fighters > 0 && g.time - this.told.buckets > 1800) {
      this.told.buckets = g.time;
      g.say(this.townsfolk() ? 'The townsfolk come running with buckets and wet sacks, crying "Fire!", to fight the flames.' : 'Folk come running from the fields and farms with wet sacks and spades, crying "Fire!", to beat out the flames.');
    }
    g.refresh();
  }

  /**
   * Townsfolk fighting the fire (from play, 18 December 2026): up to FIREFIGHTERS of those near go
   * to the flames nearest them, and each beside a burning tile beats it out a chance a minute; the
   * old, the young and the frail keep back. Returns the keys of the tiles someone stands beside.
   */
  private fight(now: number): Set<string> {
    const g = this.g, beside = new Set<string>();
    // Those who see it or smell its smoke: within thirty paces of the flames, awake, grown and able.
    const near = [...this.s.people.all()].filter((r) => r.present && r.z === null && !r.fight && (!r.plight || r.plight === 'fleeing') && r.p.template !== 'bandit' && r.where !== 'asleep' && r.p.age >= 14 && r.p.age < 65 && !this.s.magic.lycan.folk.changed(r) && !!this.nearest(r.x, r.y, 30));
    let n = 0;
    this.fighters = 0;
    for (const r of near) {
      let best: Burning | null = null, bd = 1e9;
      for (const b of this.burning.values()) {
        const d = chebXY(b.x, b.y, r.x, r.y);
        if (d < bd) { bd = d; best = b; }
      }
      if (!best || bd > 30) continue;
      if (++n > FIREFIGHTERS) break;
      this.fighters++;
      if (r.plight === 'fleeing') this.s.people.release(r);
      r.firefight = now + 90;
      r.where = 'fighting the fire';
      if (bd > 1) for (let i = 0; i < 8 && chebXY(best.x, best.y, r.x, r.y) > 1; i++) if (!this.s.people.stepToward(r, g, best)) break;
      // Beside the flames: each burning tile next to them is beaten at.
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (this.isBurning(r.x + dx, r.y + dy)) beside.add(this.key(r.x + dx, r.y + dy));
    }
    return beside;
  }

  /** Townsfolk about to fight a fire (in a settlement, three or more of its people near). */
  private townsfolk(): boolean {
    const g = this.g;
    if (!g.hud.town && !g.hud.settlement) return false;
    let n = 0;
    for (const r of this.s.people.all()) if (r.p.template !== 'bandit' && !r.fight && chebXY(r.x, r.y, g.px, g.py) <= 25 && ++n >= 3) return true;
    return false;
  }

  /** A tile burnt out: its fuel gone, the ground burnt; a tree left burnt; a house's roof fallen in. */
  private burnt(b: Burning): void {
    const g = this.g;
    this.burning.delete(this.key(b.x, b.y));
    const burnt = G('burnt_ground'), ob = OBJECT_TILES[g.map.objectAt(b.x, b.y, null)]?.name ?? '';
    if (TREES.has(ob)) {
      const ct = objectId('tree_burnt');
      if (ct !== undefined) g.map.setObjectAt(b.x, b.y, null, ct);
    } else if (BRUSH.has(ob) || WOOD.has(ob)) g.map.setObjectAt(b.x, b.y, null, 0);
    const gd = GROUND_TILES[g.map.groundAt(b.x, b.y, null)]?.name ?? '';
    if ((GRASS.has(gd) || BOARDS.has(gd))) g.map.setGroundKept(b.x, b.y, burnt);
    if (b.fuel === 'boards') for (const r of g.map.roofsIn(b.x, b.y, b.x, b.y)) {
      g.map.removeRoof(r.id);
      if (g.isVisible(b.x, b.y)) g.say('With a roar the roof falls in, and sparks fly up into the sky.');
    }
  }

  /** How many came to fight the fire in the last minute. */
  private fighters = 0;

  /** When the wanderer was last burnt by the flames they stand in (null: not in them). */
  private scorchedAt: number | null = null;

  /**
   * The wanderer in the flames (from play, 18 December 2026): burnt at once on walking in, and again
   * every SCORCH_S seconds they stay, each burn worse than a minute's in the old reckoning.
   */
  private scorch(t: number): void {
    const g = this.g, a = this.s.player, h = a?.get(Health);
    if (!h || g.z !== null || this.s.state.mode !== 'local' || !this.isBurning(g.px, g.py)) {
      this.scorchedAt = null;
      return;
    }
    const burn = () => h.hurt({ kind: 'burn', sev: SCORCH_SEV + Math.round(g.dice.random() * 2), cause: 'the flames', now: t });
    if (this.scorchedAt === null || t - this.scorchedAt > 120) {
      this.scorchedAt = t;
      burn();
      g.say('You are in the flames, and they burn you!', undefined, 'hurt');
      return;
    }
    const n = Math.min(10, Math.floor((t - this.scorchedAt) / SCORCH_S));
    if (n < 1) return;
    this.scorchedAt += n * SCORCH_S;
    for (let i = 0; i < n; i++) burn();
    if (t - this.told.flames > 20) {
      this.told.flames = t;
      g.say('The flames are about you, and you burn!', undefined, 'hurt');
    }
  }

  /** The wanderer, folk and beasts in the flames burnt; the wanderer in thick smoke choking. */
  private harm(now: number): void {
    const g = this.g, a = this.s.player;
    if (a && g.z === null) {
      // (Burns in the flames themselves come by the second: scorch.)
      if (this.isBurning(g.px, g.py)) void 0;
      else if (this.smokeAt(g.px, g.py) >= 1) {
        const n = a.get(Needs);
        if (n) n.d.fatigue = Math.min(100, n.d.fatigue + 0.5);
        if (now - this.told.smoke > 600) {
          this.told.smoke = now;
          g.say('Smoke rolls over you; you cough and your eyes stream.');
        }
      }
    }
    // Folk and beasts (from play, 21 December 2026: a herd of hares slept on as the grass burnt about
    // them): those in the flames are burnt, and wake; those in them or close to them run from the
    // nearest flames, if they can.
    for (const r of this.s.people.all()) {
      if (!r.present || r.z !== null) continue;
      const fire = this.nearest(r.x, r.y, FLEE_R);
      if (!fire) continue;
      const h = healthOf(r, now), inIt = this.isBurning(r.x, r.y);
      if (inIt && !h.dead) {
        h.hurt({ kind: 'burn', sev: SCORCH_SEV + Math.round(g.dice.random() * 2), cause: 'the flames', now });
        if (r.where === 'asleep') r.where = 'home';
        if (h.dead) {
          this.s.justice.personDied(r, g.isVisible(r.x, r.y) ? `${cap(callName(r, this.s.people.opinions))} burns to death.` : null);
          continue;
        }
        if (g.isVisible(r.x, r.y) && now - (this.told.folk ?? 0) > 60) {
          this.told.folk = now;
          g.say(`${cap(callName(r, this.s.people.opinions))} cries out, caught in the flames!`, undefined, 'hurt');
        }
      }
      // Running from the fire: not one held fast, fallen or bound, nor one already fighting it.
      // (One fighting the fire stays by it, unless in the flames themselves.)
      if (r.fight || (r.plight && r.plight !== 'fleeing') || ((r.firefight ?? 0) > now && !inIt) || (r.where === 'asleep' && !inIt) || h.senseless()) continue;
      this.s.strife.flee(r, g, false, { x: fire[0], y: fire[1] });
    }
    const lv = this.s.fauna.lv;
    if (lv !== null) return;
    const scared = new Set<object>();
    for (const b of this.s.fauna.all()) {
      if (b.servant || b.alt > 0) continue;
      const fire = this.nearest(b.x, b.y, FLEE_R + 2);
      if (!fire) continue;
      if (this.isBurning(b.x, b.y)) {
        const h = this.s.fauna.healthOf(b, now);
        if (!h.dead) h.hurt({ kind: 'burn', sev: SCORCH_SEV + Math.round(g.dice.random() * 2), cause: 'the flames', now });
      }
      // Its herd wakes and runs from the flames (a beast lying up, too), unless held fast by magic.
      if (b.spell && (b.spell.kind === 'held' || b.spell.kind === 'asleep') && b.spell.until > now) continue;
      if (scared.has(b.g)) continue;
      scared.add(b.g);
      if (b.fight) b.fight = null;
      this.s.fauna.frighten(b.g, { x: fire[0], y: fire[1], z: null }, g);
    }
  }

  /** The burning tile nearest a tile within r, or null. */
  private nearest(x: number, y: number, r: number): [number, number] | null {
    let best: [number, number] | null = null, bd = r + 1;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (!this.burning.has(this.key(x + dx, y + dy))) continue;
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      if (d < bd) [best, bd] = [[x + dx, y + dy], d];
    }
    return best;
  }

  // ---- The wanderer's doing ---------------------------------------------------------------------

  static readonly IDS = new Set(['fire:set', 'fire:beat', 'fire:douse']);

  private water(): boolean {
    return !!this.s.player?.get(Inventory)?.d.items.some((i) => i.def === 'waterskin' && (i.uses ?? 1) > 0);
  }

  actions(x: number, y: number): { id: string; label: string; why: string | null }[] {
    const g = this.g;
    if (this.s.state.mode !== 'local' || g.z !== null || chebXY(x, y, g.px, g.py) > 1) return [];
    const out: { id: string; label: string; why: string | null }[] = [];
    if (this.isBurning(x, y)) {
      const b = this.burning.get(this.key(x, y))!;
      if (b.fuel === 'grass' || b.fuel === 'brush') out.push({ id: 'fire:beat', label: 'Beat out the flames (Athletics)', why: null });
      out.push({ id: 'fire:douse', label: 'Douse the flames with water', why: this.water() ? null : 'You have no water to throw on it.' });
      return out;
    }
    const fuel = this.fuelAt(x, y);
    if (fuel && (x !== g.px || y !== g.py)) out.push({ id: 'fire:set', label: `Set the ${fuel === 'tree' ? 'tree' : fuel === 'grass' ? 'grass' : fuel === 'brush' ? 'brush' : 'wood'} alight`, why: this.s.heldLight() ? (this.dryness() < 0.15 ? 'It is too wet to catch.' : null) : 'You need a flame in hand: a torch, a lantern or a candle.' });
    return out;
  }

  act(id: string, x: number, y: number): void {
    const g = this.g, a = this.s.player;
    const why = this.actions(x, y).find((t) => t.id === id)?.why;
    if (why) return void this.s.say(why);
    if (!a) return;
    if (id === 'fire:set') {
      if (!this.ignite(x, y)) return void this.s.say('It will not catch.');
      g.refresh();
      this.s.say('You put your flame to it, and it catches.');
      this.arson(x, y);
      return;
    }
    this.s.advance(60);
    if (id === 'fire:beat') {
      const r = check(a, 'athletics', { difficulty: DC.easy, now: g.time });
      if (r.ok) {
        this.burning.delete(this.key(x, y));
        g.refresh();
        return void this.s.say('You beat the flames out.');
      }
      a.get(Health)?.hurt({ kind: 'burn', sev: 1, cause: 'beating at flames', region: 'hands', now: g.time });
      return void this.s.say('You beat at the flames, and scorch your hands; they burn on.');
    }
    if (id === 'fire:douse') {
      const skin = a.get(Inventory)?.d.items.find((i) => i.def === 'waterskin' && (i.uses ?? 1) > 0);
      if (skin) skin.uses = Math.max(0, (skin.uses ?? 1) - 1);
      this.burning.delete(this.key(x, y));
      a.changed();
      g.refresh();
      return void this.s.say('You throw water on the flames, and they hiss out.');
    }
  }

  /** A fire set in a settlement where it is seen: arson (decided 17 December 2026: a disaster and a crime). */
  arson(x: number, y: number): void {
    const g = this.g, place = this.s.justice.settlement();
    const seen = this.s.justice.seers(g.px, g.py, g.z);
    if (!seen.length) return;
    // Out in the country, no court hears of it; but those who saw it (a farmer whose field it is) cry out, and remember.
    if (!place) {
      this.s.say('"Fire!" someone cries. "Who set that?"');
      for (const r of seen) this.s.people.opinions.add(r.p.id, r.p.name, 'saw you set a fire', -30, g.time, 60, false);
      return;
    }
    this.s.say('"Fire! Fire-raiser!" someone cries. "Fetch the watch!"');
    for (const r of seen) this.s.people.opinions.add(r.p.id, r.p.name, 'saw you set a fire', -30, g.time, 60, false);
    // The watch are sent for, but the fire comes first: they are some minutes coming (from play).
    if (this.s.law.crime(place, 'arson', 'the town', seen.length, g.time)) this.s.justice.callWatch(seen[0], 3, WATCH_AFTER_S + g.dice.random() * WATCH_AFTER_S);
    void x;
    void y;
  }

  /** Sparks from a camp's fire in dry, windy weather may set the grass about it alight (once an hour, a chance). */
  sparks(): void {
    const g = this.g;
    if (this.s.state.mode !== 'local' || g.z !== null) return;
    const w = this.s.weather.weather(g.time / 3600), dry = this.dryness();
    if (dry < 0.5 || w.windMs < 6) return;
    for (const c of g.camps.list) {
      if (!c.fire.lit || (c.z ?? null) !== null || chebXY(c.x, c.y, g.px, g.py) > 40) continue;
      if (g.dice.random() >= dry * (w.windMs / 15) * 0.15) continue;
      const wd = this.wind(g.time), x = Math.round(c.x + wd.dx * 2), y = Math.round(c.y + wd.dy * 2);
      if (this.ignite(x, y) && g.isVisible(x, y)) g.say('The wind blows sparks from the fire into the dry grass, and it catches!');
    }
  }

  export(): FiresData | undefined {
    return this.burning.size ? { burning: [...this.burning.values()].map((b) => [b.x, b.y, b.until, b.fuel]) } : undefined;
  }

  import(d: FiresData | undefined): void {
    this.burning = new Map((d?.burning ?? []).map(([x, y, until, fuel]) => [this.key(x, y), { x, y, until, fuel }]));
    this.at = this.s.game.time;
  }
}
