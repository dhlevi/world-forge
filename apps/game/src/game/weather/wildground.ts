/**
 * Special ground in play (backlog R1, local-map version 15; docs/design/navigation.md, Special
 * ground). The land itself is laid by core local/chunk.ts from the world's special ground
 * (gen/special.ts); here is what it does to the wanderer.
 *
 * - **Molten lava** blocks the way (it is not ground to stand on) and lights the land about it
 *   (game/game.ts, `GROUND_LIGHTS`). Its **thin crust** beside it can be crossed, but each step
 *   may break it: a burnt foot.
 * - **Hidden crevasses** lie under the snow on a glacier, in line with the open ones. A step onto
 *   one may break through: a quick hand (Survival) throws the wanderer back to safety; otherwise a
 *   fall of some metres, and a climb out. Either way the crevasse is open from then on. A rope
 *   carried softens the fall.
 * - **Geysers** throw up boiling water now and then (each to its own time, every forty to eighty
 *   minutes, for two): anyone standing beside one then is scalded.
 * - **Glowing fungus** in the mushroom forests gives a little light (game/game.ts, `LIGHTS`).
 * - The first step onto each kind of special ground, now and then, says what it is like.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { check, DC } from '../../actors/checks';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import type { PlaySession } from '../session';
import { cheb } from '../../util';

/** The chance that a step on a thin lava crust breaks it. */
export const CRUST_BREAKS = 0.07;
/** The chance that a step on a hidden crevasse's snow breaks through. */
export const BRIDGE_BREAKS = 0.35;
/** A geyser's eruption lasts so long (s), once in a while of this many seconds and up to as many again. */
export const GEYSER_S = 120, GEYSER_EVERY_S = 2400;
/** How far (tiles) an eruption is seen and heard. */
const GEYSER_SEEN = 10;

/** What each kind of special ground is like, told on coming onto it (at most once in some hours). */
const GROUND_WORDS: Record<string, string> = {
  ash: 'Grey ash lies thick here, and rises in a fine cloud with every step. Nothing much grows.',
  volcanic_soil: 'The earth here is black with cinders, and rich: the plants grow thick on it.',
  lava_rock: 'You come out onto a field of black lava rock, sharp and folded and cracked. It is warm underfoot.',
  lava_crust: 'The black crust here is thin and hot, and red light shows in its cracks. It may not bear you.',
  sinter: 'A pale crust of mineral covers the ground, and steam drifts over it. The air smells of rotten eggs.',
  hot_spring: 'The water is hot, near too hot to bear, and it steams.',
  pool_blue: 'The water here is a deep, bright blue, and all but boiling.',
  pool_green: 'The water is green as glass, and hot as any bath.',
  pool_yellow: 'Warm water runs over a crust as yellow as egg.',
  pool_orange: 'A film of warm water slides over ribs of orange and rust.',
  ice: 'Bare ice, blue in its cracks, and slippery.',
  mycelium: 'Pale threads of fungus mat the ground, and spores rise like dust at every step. Mushrooms stand about you as tall as trees.',
  sandstone: 'Banded red rock rises in ledges and walls about you.',
};

/** When a geyser erupts: whether it is erupting at a time, and which eruption it is. */
export function geyserAt(x: number, y: number, t: number): { erupting: boolean; n: number } {
  const h = hashString(`geyser#${x},${y}`);
  const every = GEYSER_EVERY_S + (h % GEYSER_EVERY_S), at = t + (h % every);
  return { erupting: at % every < GEYSER_S, n: Math.floor(at / every) };
}

export class WildGround {
  /** When each kind of ground was last told of (game seconds). */
  private told = new Map<string, number>();
  /** The eruption last told of or felt, by geyser. */
  private seen = new Map<string, number>();

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** A step onto a tile on the ground: what the ground there does. */
  stepped(x: number, y: number): void {
    const g = this.g, a = this.s.player;
    if (!a || g.z !== null) return;
    const gn = GROUND_TILES[g.map.ground(x, y)]?.name ?? '', on = OBJECT_TILES[g.map.object(x, y)]?.name ?? '';
    const words = GROUND_WORDS[gn];
    if (words && g.time - (this.told.get(gn) ?? -1e9) > 6 * 3600) {
      this.told.set(gn, g.time);
      g.say(words);
    }
    if (gn === 'lava_crust' && g.dice.random() < CRUST_BREAKS) {
      g.say('The crust breaks under your foot, and you snatch it back out of the glowing rock beneath, burnt.');
      a.get(Health)?.hurt({ kind: 'burn', sev: 3 + g.dice.random() * 3, cause: 'molten rock under a broken crust', region: 'feet', now: g.time });
      this.s.redraw();
    }
    if (on === 'snow_bridge' && g.dice.random() < BRIDGE_BREAKS) this.breakThrough(x, y);
  }

  /** The snow over a hidden crevasse gives way. */
  private breakThrough(x: number, y: number): void {
    const g = this.g, a = this.s.player;
    if (!a) return;
    const crevasse = objectId('crevasse') ?? 0;
    g.map.setObjectAt(x, y, null, crevasse);
    const [bx, by] = g.from;
    const back = () => {
      g.px = bx;
      g.py = by;
    };
    const r = check(a, 'survival', { difficulty: DC.routine, now: g.time });
    if (r.ok) {
      back();
      g.say('The snow drops away under your foot into a blue crevasse; you throw yourself back onto firm ice in time.');
      this.s.redraw();
      return;
    }
    const rope = !!a.get(Inventory)?.d.items.some((i) => i.def === 'rope');
    const m = Math.round(3 + g.dice.random() * 6);
    g.say(`The snow gives way under you, and you fall into a crevasse, ${m} m down onto a ledge of ice${rope ? '. Your rope, caught on the lip, breaks the worst of the fall' : ''}.`);
    a.get(Health)?.fall(rope ? m / 2 : m, 'a fall into a crevasse', g.time);
    // The climb out (game/wanderer/practice.ts): slow, and the longer for a bad climb, but always made in the end.
    const c = g.climb?.(m, true, { what: 'the wall of ice', kind: 'face' });
    g.time += Math.max(c?.seconds ?? 0, m * 40) + (c?.ok ? 0 : 600);
    back();
    g.say(c?.ok ? 'You climb back out onto the ice.' : 'It takes you a long while, slipping back again and again, to climb out onto the ice.');
    this.s.redraw();
  }

  /** After each action: the geysers about, when they erupt. */
  run(): void {
    const g = this.g, a = this.s.player;
    if (!a || g.z !== null || this.s.state.mode !== 'local') return;
    const geyser = objectId('geyser');
    for (let y = g.py - GEYSER_SEEN; y <= g.py + GEYSER_SEEN; y++) for (let x = g.px - GEYSER_SEEN; x <= g.px + GEYSER_SEEN; x++) {
      if (g.map.object(x, y) !== geyser) continue;
      const e = geyserAt(x, y, g.time);
      if (!e.erupting) continue;
      const key = `${x},${y}`;
      if (this.seen.get(key) === e.n) continue;
      const near = cheb({ x, y }, g.px, g.py) <= 1;
      if (!near && !g.isVisible(x, y)) continue;
      this.seen.set(key, e.n);
      if (near) {
        g.say('With a roar the geyser beside you throws up a column of boiling water, and it comes down on you, scalding.');
        const where = (['arms', 'torso', 'head', 'legs'] as const)[Math.floor(g.dice.random() * 4)];
        a.get(Health)?.hurt({ kind: 'burn', sev: 3 + g.dice.random() * 4, cause: 'a geyser\'s boiling water', region: where, now: g.time });
      } else g.say('Nearby a geyser throws up a roaring column of boiling water and steam, then sinks back.');
    }
  }
}
