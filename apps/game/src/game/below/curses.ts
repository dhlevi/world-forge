/**
 * Cursed lands in play (backlog R2; docs/design/monsters.md, Cursed lands). The world's cursed
 * woods and mires (core gen/special.ts) are laid on the local map as their curse has made them
 * (core local/chunk.ts: grey ground, dead and gallows trees, black water); each is under a curse
 * of one kind, read from its story (core nature/curses.ts, `curseOfHeart`). Here is what it does.
 *
 * - **Coming in and going out** is told: the land's name and a sign of its curse.
 * - **Every curse** weighs on the spirits while one is in it (a moodlet), and doubles its own
 *   creatures while driving out the others (worker/fauna.ts).
 * - **The Withering** (blight): nothing to forage, and few beasts or birds.
 * - **The Unquiet Grave** (the restless dead): the dead rise from the earth and walk by night
 *   (worker/fauna.ts, the risen dead).
 * - **The Drowned Call**: by night, near water, voices call from it; a strong will resists, and a
 *   weak one finds itself at the water's edge with no memory of walking there.
 * - **The Whispering**: the longer one stays, the worse the spirits, and tunes not one's own.
 * - **The Wasting**: strength drains away (tiredness grows by the hour).
 * - **The Beast Shape**: the land's beasts are not quite beasts (its creatures doubled).
 * - **The Poisoned Spring** (bitter-water): the land's water is bitter, and drinking it (or water
 *   carried from it) is likely to give bitter-water sickness (game/wanderer/body-care.ts; actors/illness.ts).
 * - **The Long Winter**: winter never ends there; the weather is that of deep winter whatever the
 *   season (`climate`), the land lies under snow and its waters are frozen (core local/chunk.ts).
 * - **The Endless Maze** (woods and deserts): the ways twist. On foot off the roads, every so many
 *   steps a Survival check keeps one's bearings, or the wanderer finds themselves somewhere else, some
 *   way off (`stepped`); on the travel map each step through the land may lead astray, and the
 *   journey stops somewhere else, to be planned again from there (`travelStep`).
 *
 * **Lifting the curse** at its heart (the rites at the cursed place, game/below/residents.ts) lifts it
 * from the whole land, if the place is the heart (within a few kilometres of it); the land heals
 * from the heart outward, three kilometres a day, a tile at a time (`heal`), and as it heals the
 * curse's effects stop and its creatures thin out. A cursed place elsewhere in the land is
 * cleansed alone.
 */
import { CHUNK, curseHealed, curseHealedKm, type ChunkCurse } from '@worldforge/core/local/chunk';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { curseType, signText } from '@worldforge/core/nature/curses';
import { Needs } from '../../actors/needs';
import { check, DC } from '../../actors/checks';
import type { PlaceClimate } from '../weather/calendar';
import type { RouteStep } from '../../worker/protocol';
import { Traits, type Moodlet } from '../../actors/components/index';
import type { ChunkData } from '../../worker/protocol';
import type { PlaySession } from '../session';

/** How far from the heart (km) a place may lie and still be the curse's heart, where the rites lift it. */
export const HEART_KM = 8;
/** How far (tiles) the Drowned Call reaches from the water. */
const CALL_TILES = 10;
/** The Endless Maze: steps off the roads between checks of one's bearings, and how far (tiles) one may stray. */
const MAZE_STEPS = 60, MAZE_TILES: [number, number] = [40, 110];
/** The Endless Maze on the travel map: the chance a step through the land is tested, and how far (chunks) a party strays. */
const MAZE_TRAVEL = 0.35, MAZE_CHUNKS: [number, number] = [15, 50];
/** Roads and tracks: the Endless Maze does not move them. */
const WAYS = new Set(['road', 'track', 'path', 'cobbles', 'flagstones', 'bridge']);

export class Curses {
  /** The cursed lands lifted (by their index among the world's: `ChunkCurse.heart`), and when (game seconds). */
  readonly lifted = new Map<number, number>();
  /** The tiles of each chunk healed so far (shown as the land without the curse). */
  private healedTiles = new WeakMap<ChunkData, Uint8Array>();
  /** The land the wanderer is in (its heart), or null. */
  private inside: number | null = null;
  /** Hours spent in a cursed land since coming in. */
  private hours = 0;
  private lastHour = -1;
  private lastDay = -1;
  /** Steps taken off the roads in the Endless Maze since the last check of one's bearings. */
  private mazeSteps = 0;
  /** When the travel map last warned of the Endless Maze (game seconds). */
  private mazeWarned = -1e9;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** How far the healing of a land has come from its heart (km; negative: its curse not lifted). */
  healedKm(heart: number): number {
    return curseHealedKm(this.lifted.get(heart), this.g.time);
  }

  /** The curse on a tile, where it still lies (null: none, or healed). */
  at(x: number, y: number): ChunkCurse | null {
    const a = this.g.map.cellOf(x, y);
    const c = a?.[0].curse;
    if (!a || !c || !c.mask[a[1]]) return null;
    return curseHealed(c, a[1], this.healedKm(c.heart)) ? null : c;
  }

  /** The lands lifted, for the worker (worker/fauna.ts): heart → when. */
  liftedRecord(): Record<string, number> {
    return Object.fromEntries([...this.lifted].map(([k, v]) => [String(k), v]));
  }

  /**
   * Heals a chunk's tiles as far as the healing has come: the land as it is without the curse.
   * Returns whether any tile changed.
   */
  heal(c: ChunkData): boolean {
    const cu = c.curse;
    if (!cu) return false;
    const km = this.healedKm(cu.heart);
    if (km < 0) return false;
    let done = this.healedTiles.get(c);
    if (!done) this.healedTiles.set(c, (done = new Uint8Array(CHUNK * CHUNK)));
    let changed = false;
    for (let k = 0; k < done.length; k++) {
      if (done[k] || !cu.mask[k] || !curseHealed(cu, k, km)) continue;
      done[k] = 1;
      c.ground[k] = cu.ground[k];
      c.object[k] = cu.object[k];
      changed = true;
    }
    return changed;
  }

  /**
   * The rites at a cursed place have gone well (game/below/residents.ts): if the place is the heart of
   * its land, the land's curse is lifted. Returns whether it was.
   */
  liftAt(x: number, y: number): boolean {
    const a = this.g.map.cellOf(x, y);
    const c = a?.[0].curse;
    if (!c || c.km > HEART_KM || this.lifted.has(c.heart)) return false;
    this.lift(c.heart, c.region);
    return true;
  }

  /** Lifts a cursed land's curse (by its heart's index): from now it heals. */
  lift(heart: number, region = 'the land'): void {
    if (this.lifted.has(heart)) return;
    this.lifted.set(heart, this.g.time);
    this.g.say(`The curse on ${region} is broken. From here the land will heal, a little further every day.`);
    for (const ch of this.g.map.allChunks()) this.heal(ch);
    this.s.refreshClimate();
    this.s.redraw();
  }

  /** Whether a land's curse still lies a distance from its heart (km). */
  private still(c: { heart: number; km: number } | undefined): boolean {
    return !!c && this.healedKm(c.heart) < c.km;
  }

  /** The climate the weather is made from (game/session.ts): in the Long Winter, deep winter all the year. */
  climate(c: PlaceClimate): PlaceClimate {
    if (c.curse?.type !== 'eternal-winter' || !this.still(c.curse)) return c;
    return { ...c, warm: Math.min(c.warm, -4), cold: Math.min(c.cold, -20), precipSummer: Math.max(c.precipSummer, 300), precipWinter: Math.max(c.precipWinter, 300) };
  }

  /** A step on the ground (game/game.ts): in the Endless Maze, off the roads, one's bearings may go. */
  stepped(x: number, y: number): void {
    const g = this.g, a = this.s.player;
    const c = this.at(x, y);
    if (!a || c?.type !== 'wandering-roads' || WAYS.has(GROUND_TILES[g.map.ground(x, y)]?.name ?? '')) return;
    if (++this.mazeSteps < MAZE_STEPS) return;
    this.mazeSteps = 0;
    const r = check(a, 'survival', { difficulty: DC.hard, now: g.time });
    if (r.ok) {
      if (r.grade === 'fine') g.say('The ways here try to turn you, but you keep your bearings by the sun and the lie of the land.');
      return;
    }
    // Somewhere else, some way off, on open ground already about.
    for (let i = 0; i < 40; i++) {
      const ang = g.dice.random() * Math.PI * 2, d = MAZE_TILES[0] + g.dice.random() * (MAZE_TILES[1] - MAZE_TILES[0]);
      const nx = Math.round(x + Math.cos(ang) * d), ny = Math.round(y + Math.sin(ang) * d);
      if (!g.map.loaded(nx, ny) || !g.map.passableAt(nx, ny, null) || GROUND_TILES[g.map.ground(nx, ny)]?.water) continue;
      g.px = nx;
      g.py = ny;
      g.time += Math.round(d * 20);
      g.say(c.region.length && g.dice.random() < 0.5 ? `The way turns under your feet. You walk on a long while, sure of your bearings, and come out somewhere you have never been: ${c.region} has led you astray.` : 'The ways twist back on themselves. When you stop to look about, nothing is where it should be: you have lost your way.');
      this.s.redraw();
      return;
    }
  }

  /** A step of a journey on the travel map (game/travel/travel.ts): the Endless Maze may lead the party astray. Returns extra seconds. */
  travelStep(st: RouteStep): number {
    const g = this.g, a = this.s.player;
    if (!a || st.curse?.type !== 'wandering-roads' || !this.still(st.curse) || st.way === 'road') return 0;
    if (g.time - this.mazeWarned > 6 * 3600) {
      this.mazeWarned = g.time;
      g.say('The way ahead runs into land under a curse, where the paths are said to twist back on themselves.');
    }
    // The way found by magic (Stage M15: Know the Way) is not lost.
    if (g.dice.random() > MAZE_TRAVEL || this.s.magic.high.far.pathFound()) return 0;
    const r = check(a, 'survival', { difficulty: DC.hard, now: g.time });
    if (r.ok) return 0;
    const ang = g.dice.random() * Math.PI * 2, d = MAZE_CHUNKS[0] + g.dice.random() * (MAZE_CHUNKS[1] - MAZE_CHUNKS[0]);
    this.s.travel.astray(Math.round(Math.cos(ang) * d), Math.round(Math.sin(ang) * d));
    g.say('Hours later you realise the land about you is not the land you were making for. The curse has turned your way: you are not where you thought, and must find the way again.');
    return Math.round(d * 0.1 * 3600);
  }

  /** Why nothing can be foraged here, if nothing can (the Withering). */
  noForage(x: number, y: number): string | null {
    // The blight that lies on the world (game/story/cataclysm.ts).
    if (this.s.cataclysm.rots(x, y)) return 'Nothing grows here that is fit to eat. It is all grey, and it comes away in your hand.';
    // The Withering laid by a mage (game/magic/cursing.ts).
    if (this.s.cursing.blightAt(x, y)) return 'Nothing grows here that is fit to eat: a curse has withered everything.';
    const c = this.at(x, y);
    return c?.type === 'blight' ? `Nothing grows in ${c.region} that is fit to eat: everything you find is grey and withered.` : null;
  }

  private mood(m: Moodlet): void {
    const a = this.s.player;
    if (a) this.s.world.bus.send('actor.moodlet', m, { to: a.id });
  }

  /** After each action: the land healing day by day; coming in and going out; the curse's hours. */
  run(): void {
    const g = this.g, t = g.time;
    // The lands lifted heal a little further each day.
    const day = Math.floor(t / 86400);
    if (day !== this.lastDay) {
      this.lastDay = day;
      let changed = false;
      if (this.lifted.size) for (const c of g.map.allChunks()) changed = this.heal(c) || changed;
      if (changed) this.s.redraw();
      if (this.lifted.size) this.s.refreshClimate();
    }
    if (this.s.state.mode !== 'local') return;
    const c = this.at(g.px, g.py);
    if ((c?.heart ?? null) !== this.inside) {
      if (c) {
        const ty = curseType(c.type), signs = signText(ty, 'land');
        const sign = signs.length ? ` ${signs[Math.floor(g.dice.random() * signs.length)].replace(/^./, (x) => x.toUpperCase())}.` : '';
        g.say(`You come into ${c.region}, where ${ty.name.replace(/^The /, 'the ')} lies on the land.${sign}`);
        this.hours = 0;
      } else if (this.inside !== null) g.say('You come out of the cursed land, and the air seems lighter.');
      this.inside = c?.heart ?? null;
    }
    const hour = Math.floor(t / 3600);
    if (!c || hour === this.lastHour) return;
    const first = this.lastHour < 0;
    this.lastHour = hour;
    if (first) return;
    this.hours++;
    this.hourIn(c, hour % 24);
  }

  /** An hour in a cursed land. */
  private hourIn(c: ChunkCurse, hod: number): void {
    const g = this.g, a = this.s.player;
    if (!a) return;
    const night = hod >= 21 || hod < 5, asleep = g.activity === 'sleep';
    const whisper = c.type === 'madness' ? Math.min(6, Math.floor(this.hours / 4)) : 0;
    this.mood({ id: 'curse', text: c.type === 'madness' ? 'Whispers at the edge of hearing' : 'Under a curse', value: -2 - whisper, until: g.time + 2 * 3600 });
    switch (c.type) {
      case 'madness':
        if (!asleep && this.hours % 3 === 0) g.say(g.dice.random() < 0.5 ? 'You catch yourself humming a tune you have never heard.' : 'Something whispers just behind you; when you turn, there is nothing there.');
        break;
      case 'wasting': {
        const n = a.get(Needs);
        if (n) n.d.fatigue = Math.min(140, n.d.fatigue + 1.5);
        if (this.hours % 4 === 1) g.say('A weariness lies on you here that rest does not lift.');
        break;
      }
      case 'restless-dead':
        if (night && !asleep && g.dice.random() < 0.3) g.say('Somewhere off among the dead trees, earth shifts, and something drags itself up out of it.');
        break;
      case 'drowning':
        if (night) this.drownedCall();
        break;
      case 'bitter-water':
        if (this.hours % 6 === 1 && !asleep) g.say('A greasy film lies on every pool here, and the water smells of sulphur.');
        break;
      case 'eternal-winter':
        if (this.hours % 6 === 1 && !asleep) g.say('The cold here is not the cold of any winter you know: it finds its way through everything.');
        break;
      case 'wandering-roads':
        if (this.hours % 6 === 1 && !asleep) g.say('The paths here fork and fork again, and none of them goes where it seems to.');
        break;
      default:
        if (this.hours % 6 === 1 && !asleep) g.say('No bird sings here, and nothing moves among the dead trees.');
    }
  }

  /** The Drowned Call: voices from the water by night, and a will that may not hold against them. */
  private drownedCall(): void {
    const g = this.g, a = this.s.player;
    if (!a) return;
    let best: [number, number] | null = null, bd = Infinity;
    for (let y = g.py - CALL_TILES; y <= g.py + CALL_TILES; y++) for (let x = g.px - CALL_TILES; x <= g.px + CALL_TILES; x++) {
      const gd = GROUND_TILES[g.map.ground(x, y)];
      if (gd?.water !== 'shallow' || !g.map.passableAt(x, y, null)) continue;
      const d = (x - g.px) ** 2 + (y - g.py) ** 2;
      if (d < bd) {
        bd = d;
        best = [x, y];
      }
    }
    if (!best) return;
    const will = a.get(Traits)?.get('willpower') ?? 10;
    const hold = Math.max(0.15, Math.min(0.9, 0.4 + (will - 10) * 0.05));
    if (g.activity === 'sleep') {
      if (g.dice.random() > hold) g.say('You dream of voices calling you down into dark water, and wake with your heart pounding.');
      return;
    }
    if (g.dice.random() < hold) {
      g.say('Voices call to you from the water in the dark, by name, in voices you know. You do not go.');
      return;
    }
    g.px = best[0];
    g.py = best[1];
    g.time += 15 * 60;
    g.say('You come to yourself standing in the black water, the cold to your knees, with no memory of walking there. The voices have stopped.');
    this.s.redraw();
  }

  export(): [number, number][] {
    return [...this.lifted];
  }

  import(d: [number, number][] | undefined): void {
    this.lifted.clear();
    for (const [k, v] of d ?? []) this.lifted.set(k, v);
  }
}
