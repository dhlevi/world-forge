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
 *
 * **Lifting the curse** at its heart (the rites at the cursed place, game/residents.ts) lifts it
 * from the whole land, if the place is the heart (within a few kilometres of it); the land heals
 * from the heart outward, three kilometres a day, a tile at a time (`heal`), and as it heals the
 * curse's effects stop and its creatures thin out. A cursed place elsewhere in the land is
 * cleansed alone.
 */
import { CHUNK, curseHealed, curseHealedKm, type ChunkCurse } from '@worldforge/core/local/chunk';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { curseType, signText } from '@worldforge/core/nature/curses';
import { Needs } from '../actors/needs';
import { Traits, type Moodlet } from '../actors/components';
import type { ChunkData } from '../worker/protocol';
import type { PlaySession } from './session';

/** How far from the heart (km) a place may lie and still be the curse's heart, where the rites lift it. */
export const HEART_KM = 8;
/** How far (tiles) the Drowned Call reaches from the water. */
const CALL_TILES = 10;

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
   * The rites at a cursed place have gone well (game/residents.ts): if the place is the heart of
   * its land, the land's curse is lifted. Returns whether it was.
   */
  liftAt(x: number, y: number): boolean {
    const a = this.g.map.cellOf(x, y);
    const c = a?.[0].curse;
    if (!c || c.km > HEART_KM || this.lifted.has(c.heart)) return false;
    this.lifted.set(c.heart, this.g.time);
    this.g.say(`The curse on ${c.region} is broken. From here the land will heal, a little further every day.`);
    for (const ch of this.g.map.allChunks()) this.heal(ch);
    this.s.redraw();
    return true;
  }

  /** Why nothing can be foraged here, if nothing can (the Withering). */
  noForage(x: number, y: number): string | null {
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
