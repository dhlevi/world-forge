/**
 * Harder weather (docs/design/weather-and-world.md, X5a): what the weather already gives read for
 * more, near the wanderer. The weather stays a function of place and time (core weather/weather.ts);
 * these are read from it, and what comes of them is chance.
 *
 * - **Lightning** in a thunderstorm: now and then (a strike in sight every half hour or so) it comes
 *   down near the wanderer and takes the tallest thing there: a tree (blasted, dead), or, where
 *   nothing stands taller, the wanderer, the more surely in armour, holding a long weapon, or out on
 *   the heights; their hair prickling first, a warning to get down. Struck, a grave burn, and the
 *   senses knocked out of them.
 * - **Hail** from the strongest warm storms (thunder, and the air above 4 °C: one such hour in
 *   three, the same each time): out in it without a roof, it bruises the head, a helm or a hood
 *   keeping it off.
 * - **Blizzards:** snow driven by a gale (12 m/s and more): sight cut to a few paces; a journey in it
 *   may lose its way (Survival, hard), and hours with it.
 * - **Fog** lies thicker over marsh and water: sight the shorter where the wanderer stands among them.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import type { Weather } from '@worldforge/core/weather/weather';
import { check, DC } from '../../actors/checks';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { defOf } from '../../actors/items/item';
import type { RouteStep } from '../../worker/protocol';
import type { PlaySession } from '../session';
import { chebXY } from '../../util';

/** A blizzard's wind (m/s); hail's least warmth (°C) and its share of the strongest storms' hours; lightning in sight, strikes an hour; the reach a strike takes the tallest from (tiles). */
export const BLIZZARD_WIND = 12, HAIL_C = 4, HAIL_SHARE = 3, STRIKES_H = 2, STRIKE_REACH = 4;
/** Sight in a blizzard, at most (tiles); fog's thickening over water and marsh. */
export const BLIZZARD_SIGHT = 4, FOG_WATER = 1.6;
/** The trees that stand tall (a struck one is left dead). */
const TALL_TREES = new Set(['tree_broadleaf', 'tree_conifer', 'tree_palm', 'tree_jungle', 'tree_birch', 'tree_mangrove', 'tree_dead']);
const LONG_ARMS = /spear|pike|halberd|glaive|polearm|staff|lance|bill|scythe/;

/** Whether the weather is a blizzard. */
export function isBlizzard(w: Weather): boolean {
  return (w.kind === 'snow' || w.kind === 'heavy snow') && w.windMs >= BLIZZARD_WIND;
}

/** Whether an hour's thunderstorm brings hail (the same each time for a place and hour). */
export function isHail(w: Weather, seed: string, hour: number): boolean {
  return w.thunder && w.tempC >= HAIL_C && w.rainMm > 1 && hashString(`${seed}#hail#${Math.floor(hour)}`) % HAIL_SHARE === 0;
}

export class Storms {
  /** Chance carried between turns (lightning, hail): the minutes not yet rolled for. */
  private minutes = 0;
  private warned = 0;
  private hailTold = -1;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** How much of the usual sight the storm leaves (1 none taken): a blizzard, fog over water. */
  sight(w: Weather, range: number): number {
    if (isBlizzard(w)) return Math.min(range, BLIZZARD_SIGHT);
    if (w.fog > 0.2 && this.s.state.mode === 'local' && this.nearWater()) {
      const thick = Math.min(1, w.fog * FOG_WATER), thin = w.fog;
      return Math.max(2, Math.round((range * (1 - thick * 0.85)) / Math.max(0.15, 1 - thin * 0.75)));
    }
    return range;
  }

  /** Whether marsh or water lies about the wanderer (a quarter of the ground within six paces). */
  private nearWater(): boolean {
    const g = this.g;
    if (g.z !== null) return false;
    let wet = 0, n = 0;
    for (let dy = -6; dy <= 6; dy += 2) for (let dx = -6; dx <= 6; dx += 2) {
      if (!g.map.loaded(g.px + dx, g.py + dy)) continue;
      n++;
      const gd = GROUND_TILES[g.map.groundAt(g.px + dx, g.py + dy, null)];
      if (gd?.water || /mud|marsh|bog|reed/.test(gd?.name ?? '')) wet++;
    }
    return n > 0 && wet / n >= 0.25;
  }

  /** Out under the sky (not indoors, not below the land, on the local map). */
  private outside(): boolean {
    return this.s.state.mode === 'local' && !this.s.indoors() && !this.s.belowLand();
  }

  /** Whether the wanderer stands out as the tallest thing about: in armour, holding a long weapon, or on open heights. */
  lightningRod(): number {
    const a = this.s.player, inv = a?.get(Inventory);
    let k = 1;
    if (inv?.d.items.some((i) => i.loc?.at === 'worn' && defOf(i).wear?.layer === 'armour' && (defOf(i).wear?.armour ?? 0) >= 4)) k += 1;
    if (inv?.d.items.some((i) => i.loc?.at === 'hand' && LONG_ARMS.test(i.def))) k += 1;
    if (this.onHeights()) k += 1;
    return k;
  }

  /** On open high ground: standing well above the land about (four metres above the mean of a ring eight paces out). */
  private onHeights(): boolean {
    const g = this.g;
    if (g.z !== null || !g.map.loaded(g.px, g.py)) return false;
    let sum = 0, n = 0;
    for (let i = 0; i < 16; i++) {
      const x = Math.round(g.px + Math.cos((i / 16) * Math.PI * 2) * 8), y = Math.round(g.py + Math.sin((i / 16) * Math.PI * 2) * 8);
      if (!g.map.loaded(x, y)) continue;
      sum += g.map.elev(x, y);
      n++;
    }
    return n > 0 && g.map.elev(g.px, g.py) - sum / n >= 4;
  }

  /** The turn: lightning and hail while the wanderer is out in them. */
  tick(t: number, dt: number, w: Weather): void {
    if (!this.outside() || dt <= 0 || this.s.state.dead) {
      this.minutes = 0;
      return;
    }
    this.minutes += dt / 60;
    if (this.minutes < 1) return;
    const mins = Math.min(60, Math.floor(this.minutes));
    this.minutes -= mins;
    if (w.thunder) this.lightning(mins);
    if (isHail(w, this.s.o.settings.seed, t / 3600)) this.hail(mins, t);
  }

  /** Lightning near the wanderer, so many minutes of it. */
  private lightning(mins: number): void {
    const g = this.g, rnd = () => g.dice.random();
    const rod = this.lightningRod();
    // The warning: hair on end where the wanderer is the tallest about.
    if (rod >= 2 && !this.treeWithin(g.px, g.py, STRIKE_REACH) && g.time - this.warned > 1800) {
      this.warned = g.time;
      g.say('The air prickles; your hair stands on end. Out here, you are the tallest thing about: get down, or get under cover.');
    }
    for (let m = 0; m < mins; m++) {
      if (rnd() >= STRIKES_H / 60) continue;
      const ang = rnd() * Math.PI * 2, dist = rnd() * 22;
      const x = Math.round(g.px + Math.cos(ang) * dist), y = Math.round(g.py + Math.sin(ang) * dist);
      this.strike(x, y, rod);
    }
  }

  private treeWithin(x: number, y: number, r: number): [number, number] | null {
    const g = this.g;
    let best: [number, number] | null = null, bd = Infinity;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (!g.map.loaded(x + dx, y + dy)) continue;
      if (!TALL_TREES.has(OBJECT_TILES[g.map.objectAt(x + dx, y + dy, null)]?.name ?? '')) continue;
      const d = dx * dx + dy * dy;
      if (d < bd) {
        bd = d;
        best = [x + dx, y + dy];
      }
    }
    return best;
  }

  /** A strike at a spot: it takes the tallest within reach (a tree, else the wanderer, the more surely the more they stand out). */
  strike(x: number, y: number, rod = this.lightningRod()): 'tree' | 'you' | 'ground' {
    const g = this.g;
    const near = chebXY(x, y, g.px, g.py) <= STRIKE_REACH;
    const tree = this.treeWithin(x, y, STRIKE_REACH);
    if (near && (!tree || rod >= 3) && g.dice.random() < 0.15 * rod) {
      g.effect({ kind: 'flash', x: g.px, y: g.py, color: 0xf0f0ff });
      const h = this.s.player?.get(Health);
      h?.hurt({ kind: 'burn', sev: 12 + Math.round(g.dice.random() * 10), cause: 'a lightning strike', region: 'torso', now: g.time });
      this.s.advance(10 * 60);
      g.say('A white light and a crack louder than the world: the lightning has struck you. You come to on the ground, your skin burnt in a branching pattern, your ears ringing.', undefined, 'hurt');
      return 'you';
    }
    if (tree) {
      g.effect({ kind: 'flash', x: tree[0], y: tree[1], color: 0xf0f0ff });
      // In dry weather it catches (game/weather/fires.ts); else it is left blasted and dead.
      if (this.s.fires.dryness() >= 0.25 && this.s.fires.ignite(tree[0], tree[1])) {
        if (g.isVisible(tree[0], tree[1])) g.say('Lightning strikes a tree close by with a crack like the sky breaking, and it bursts into flame!');
        return 'tree';
      }
      const dead = objectId('tree_dead');
      if (dead !== undefined && OBJECT_TILES[g.map.objectAt(tree[0], tree[1], null)]?.name !== 'tree_dead') g.map.setObjectAt(tree[0], tree[1], null, dead);
      if (g.isVisible(tree[0], tree[1])) g.say('Lightning splits a tree close by with a crack like the sky breaking: it stands blasted and smoking.');
      g.refresh();
      return 'tree';
    }
    g.effect({ kind: 'flash', x, y, color: 0xf0f0ff });
    if (g.isVisible(x, y)) g.say('Lightning strikes the ground close by; the thunder is on top of you.');
    return 'ground';
  }

  /** Hail on one out in it without a roof: bruises to the head, a helm or hood keeping them off. */
  private hail(mins: number, t: number): void {
    const g = this.g, a = this.s.player, inv = a?.get(Inventory);
    const hour = Math.floor(t / 3600);
    if (this.hailTold !== hour) {
      this.hailTold = hour;
      g.say('Hail comes down out of the storm, stones of ice the size of peas, then of cherries, rattling and bouncing on the ground.');
    }
    const head = inv?.d.items.filter((i) => i.loc?.at === 'worn' && (defOf(i).wear?.regions ?? []).includes('head')) ?? [];
    const guard = head.reduce((m, i) => Math.max(m, defOf(i).wear?.armour ?? (/hood|hat|cap/.test(i.def) ? 2 : 1)), 0);
    if (guard >= 3) return;
    for (let m = 0; m < mins; m++) {
      if (g.dice.random() >= (guard ? 0.03 : 0.06)) continue;
      a?.get(Health)?.hurt({ kind: 'bruise', sev: 1 + Math.round(g.dice.random() * 2), cause: 'hailstones', region: 'head', now: g.time });
    }
  }

  /**
   * A journey's step in a blizzard or thick fog: the way may be lost (Survival, or Cartography,
   * against a hard check in a blizzard and a routine one in fog), and the hours with it.
   */
  lostWay(st: RouteStep): number {
    const g = this.g, a = this.s.player;
    if (!a || st.way === 'road') return 0;
    const w = this.s.weather.weather(g.time / 3600);
    const bliz = isBlizzard(w), fog = w.fog >= 0.6;
    if (!bliz && !fog) return 0;
    if (g.dice.random() >= 0.2) return 0;
    const r = check(a, 'survival', { difficulty: bliz ? DC.hard : DC.routine, now: g.time });
    if (r.ok) return 0;
    const lost = (1 + Math.floor(g.dice.random() * 2)) * 3600;
    g.say(bliz ? 'In the driving snow you lose the way, and wander a long while before you find it again.' : 'In the fog you lose the way, and cast about before you find it again.');
    return lost;
  }
}
