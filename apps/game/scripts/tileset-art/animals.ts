/**
 * The animals and monsters (core local/fauna.ts; TILESET.md, Animals), each in its own colours and in the
 * figures' manner: flat shades lit from the top-left, a dark line about it, a shadow at the feet.
 * Facing each way, standing, in two strides, and (birds) flying in three wingbeats. The small ones
 * fill a tile; the large are painted 32 pixels square and stand on their tile.
 */
import type { Facing } from '@worldforge/core/local/tiles';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { Sprite, hex, tone, type RGB } from './paint';

type Px = [number, number];
type View = 'n' | 'e' | 's';

/** Shades of a colour, lightest first (as the figures' grey levels). */
const SHADES = [0.16, 0, -0.14, -0.28, -0.44];
const INK: RGB = [24, 20, 24];
const key = (x: number, y: number) => (y + 32) * 256 + x + 32;

const box = (x0: number, y0: number, x1: number, y1: number): Px[] => {
  const out: Px[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push([x, y]);
  return out;
};
const row = (y: number, x0: number, x1: number) => box(x0, y, x1, y);
const col = (x: number, y0: number, y1: number) => box(x, y0, x, y1);
/** A box with r pixels off each corner. */
const rbox = (x0: number, y0: number, x1: number, y1: number, r = 1): Px[] =>
  box(x0, y0, x1, y1).filter(([x, y]) => Math.min(x - x0, x1 - x) + Math.min(y - y0, y1 - y) >= r);
const oval = (cx: number, cy: number, rx: number, ry: number): Px[] =>
  box(Math.floor(cx - rx), Math.floor(cy - ry), Math.ceil(cx + rx), Math.ceil(cy + ry)).filter(([x, y]) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1);
const seg = (x0: number, y0: number, x1: number, y1: number): Px[] => {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1), out: Px[] = [];
  for (let i = 0; i <= n; i++) out.push([Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n)]);
  return out;
};
/** The same pixels on the other side of a middle line between x0 and x1. */
const across = (pts: Px[], x0: number, x1: number): Px[] => pts.map(([x, y]) => [x0 + x1 - x, y]);
/** One pixel in n, scattered. */
const speck = (x: number, y: number, n: number) => ((Math.imul(x + 7, 73856093) ^ Math.imul(y + 3, 19349663)) >>> 4) % n === 0;
const spotted = (pts: Px[], big: boolean) => pts.filter(([x, y]) => speck(x, y, big ? 7 : 6));
const dappled = (pts: Px[]) => pts.filter(([x, y]) => speck(Math.floor(x / 3), y >> 1, 3));

/** A picture being painted: parts in a colour, shaded by where their edges are. */
class Art {
  readonly s: Sprite;
  private lv = new Map<number, [RGB, number]>();
  /** Painted to the edge or past it: no room for the line about it. */
  cramped = false;

  /** `big`: a large beast (thicker legs, longer tails), whatever the canvas. */
  constructor(readonly n: number, readonly big = false) {
    this.s = new Sprite(n, n);
  }

  private put(x: number, y: number, c: RGB, l: number): void {
    if (x < 1 || y < 1 || x >= this.n - 1 || y >= this.n - 1) this.cramped = true;
    if (x < 0 || y < 0 || x >= this.n || y >= this.n) return;
    l = Math.max(0, Math.min(SHADES.length - 1, l));
    this.lv.set(key(x, y), [c, l]);
    this.s.set(x, y, tone(c, SHADES[l]));
  }

  /** A part lit from the top-left: its top rim lighter, its right and bottom darker. */
  part(pts: Px[], c: RGB, l = 1): void {
    const has = new Set(pts.map(([x, y]) => key(x, y)));
    const in_ = (x: number, y: number) => has.has(key(x, y));
    for (const [x, y] of pts) this.put(x, y, c, l - (in_(x, y - 1) ? 0 : 1) + (in_(x + 1, y) ? 0 : 1) + (in_(x, y + 1) ? 0 : 1));
  }

  dot(pts: Px[], c: RGB, l = 1): void {
    for (const [x, y] of pts) this.put(x, y, c, l);
  }

  /** Recolours painted pixels, keeping their shade (markings). */
  mark(pts: Px[], c: RGB): void {
    for (const [x, y] of pts) {
      const p = this.lv.get(key(x, y));
      if (p) this.put(x, y, c, p[1]);
    }
  }

  shift(pts: Px[], d: number): void {
    for (const [x, y] of pts) {
      const p = this.lv.get(key(x, y));
      if (p) this.put(x, y, p[0], p[1] + d);
    }
  }

  eye(x: number, y: number, c: RGB = INK): void {
    if (!this.lv.has(key(x, y))) return;
    this.lv.set(key(x, y), [c, 1]);
    this.s.set(x, y, c);
  }

  private fine: [number, number, RGB][] = [];

  /** Lines too fine to take a dark line about them (antlers). */
  thin(pts: Px[], c: RGB): void {
    for (const [x, y] of pts) this.fine.push([x, y, c]);
  }

  /** A dark line about the whole, and (standing on the ground) a shadow at the feet. */
  finish(shadow = true): Sprite {
    const n = this.n, ring: [number, number, RGB][] = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (this.lv.has(key(x, y))) continue;
      const by = [[x, y + 1], [x - 1, y], [x + 1, y], [x, y - 1]].map(([a, b]) => this.lv.get(key(a, b))).find(Boolean);
      if (by) ring.push([x, y, by[0].map((v) => Math.round(v * 0.3)) as RGB]);
    }
    for (const [x, y, c] of ring) this.s.set(x, y, c);
    for (const [x, y, c] of this.fine) if (!this.lv.has(key(x, y))) this.s.set(x, y, c);
    if (shadow) {
      const feet = [...this.lv.keys()].filter((k) => (k >> 8) - 32 >= n - 4).map((k) => (k & 255) - 32);
      for (let x = Math.min(...feet) - 1; x <= Math.max(...feet) + 1; x++) if (!this.s.alpha(x, n - 1)) this.s.set(x, n - 1, [0, 0, 0], 70);
    }
    return this.s;
  }
}

// ---- Four-legged beasts (and the small ones that crouch) -----------------------------------------

type Ears = 'point' | 'prick' | 'round' | 'tall' | 'long' | 'flop' | 'tuft';
type Tail = 'stub' | 'scut' | 'low' | 'brush' | 'whip' | 'up' | 'horse' | 'cow' | 'curl' | 'flat' | 'thin' | 'over';
type Horns = 'short' | 'lyre' | 'bison' | 'goat' | 'spike' | 'antlers' | 'palm' | 'tusk';
type Mark = 'belly' | 'rump' | 'stripes' | 'spots' | 'dapple' | 'mask' | 'band' | 'cross' | 'wool' | 'beard' | 'nose';

interface Quad {
  /** Seen from the side: the body's length and depth, the legs' length (and thickness). */
  body: [number, number];
  leg: number;
  legW?: number;
  /** The body's width seen from in front (its depth and one more if left out). */
  wide?: number;
  /** The skull: how far past the chest it starts, how far its top is above the back, its length and height. */
  head: [number, number, number, number];
  /** The muzzle beyond the skull: its length and height, and how far below the skull's top it starts. */
  snout?: [number, number, number?];
  /** A neck this thick from the shoulders up to the skull. */
  neck?: number;
  ears?: Ears;
  earLen?: number;
  tail?: Tail;
  horns?: Horns;
  /** A camel's hump, or a hump this high over the shoulders. */
  hump?: 'camel' | number;
  mane?: 'horse' | 'lion' | 'ridge' | 'shag';
  marks?: Mark[];
  trunk?: boolean;
  /** Eyeless. */
  blind?: boolean;
  c: string;
  pale?: string;
  dark?: string;
  legs?: string;
  face?: string;
  muzzle?: string;
  horn?: string;
}

const QUADS: Record<string, Quad> = {
  hare: { body: [6, 4], leg: 1, head: [-1, 2, 3, 3], snout: [1, 2], ears: 'long', tail: 'scut', marks: ['belly'], c: '#9a7a52', pale: '#dccbaa' },
  rabbit: { body: [5, 4], leg: 1, head: [-1, 1, 3, 3], snout: [1, 2], ears: 'long', earLen: 2, tail: 'scut', c: '#8c7a62', pale: '#f2eee2' },
  squirrel: { body: [4, 3], leg: 1, head: [-1, 1, 2, 2], snout: [1, 1], ears: 'point', tail: 'over', marks: ['belly'], c: '#b05a2a', pale: '#ecdcc4' },
  arctic_hare: { body: [6, 5], leg: 1, head: [-1, 2, 3, 3], snout: [1, 2], ears: 'long', tail: 'scut', c: '#e4e6ea', pale: '#ffffff', dark: '#30303a' },
  monkey: { body: [5, 4], leg: 3, head: [-1, 3, 3, 3], snout: [1, 1, 1], ears: 'round', tail: 'up', marks: ['belly'], c: '#74563a', pale: '#c8a880', legs: '#5a4028', muzzle: '#e0c4a0', face: '#8a6a4a' },
  beaver: { body: [8, 4], leg: 1, head: [-1, 0, 3, 3], snout: [1, 2], ears: 'round', tail: 'flat', marks: ['nose'], c: '#6e4c2a', dark: '#34302e' },
  cat: { body: [7, 3], leg: 3, head: [0, 1, 3, 3], snout: [1, 1, 1], ears: 'point', tail: 'up', marks: ['belly'], c: '#8e887a', pale: '#d8d2c4' },
  rat: { body: [5, 2], leg: 1, head: [-1, 0, 2, 2], snout: [1, 1, 1], ears: 'round', tail: 'thin', c: '#6a5e54', pale: '#c09a90' },
  giant_rat: { body: [6, 3], leg: 2, head: [-1, 0, 3, 3], snout: [1, 2, 1], ears: 'round', tail: 'thin', marks: ['spots', 'nose'], c: '#5e5046', pale: '#c09a90', dark: '#2a2220' },
  fox: { body: [7, 3], leg: 3, head: [0, 2, 3, 3], snout: [2, 1, 1], ears: 'point', tail: 'brush', marks: ['belly', 'nose'], c: '#c8642a', pale: '#f2eada', legs: '#4a3226', dark: '#2e2420' },
  arctic_fox: { body: [7, 4], leg: 2, head: [0, 1, 3, 3], snout: [1, 1, 1], ears: 'round', tail: 'brush', marks: ['nose'], c: '#e6e8ec', pale: '#ffffff', dark: '#2a2a30' },
  fennec_fox: { body: [5, 3], leg: 2, head: [0, 1, 3, 3], snout: [1, 1, 1], ears: 'long', earLen: 4, tail: 'brush', marks: ['belly', 'nose'], c: '#e0c08a', pale: '#fbf2dc', dark: '#2e2420' },
  bobcat: { body: [8, 4], leg: 3, head: [0, 1, 3, 3], snout: [1, 2], ears: 'point', tail: 'stub', marks: ['spots', 'belly'], c: '#a87c4c', pale: '#ecdcc0', dark: '#4a3422' },
  baboon: { body: [8, 4], leg: 4, head: [0, 1, 3, 3], snout: [3, 2, 1], ears: 'round', tail: 'whip', hump: 1, marks: ['nose'], c: '#8a7c58', muzzle: '#4a4038', dark: '#2e2822' },
  badger: { body: [8, 4], leg: 2, head: [0, -1, 3, 3], snout: [1, 2], ears: 'round', tail: 'stub', marks: ['mask', 'nose'], c: '#808084', pale: '#ecece4', dark: '#26262a', legs: '#2e2e32' },
  wolverine: { body: [8, 4], leg: 2, head: [0, -1, 3, 3], snout: [1, 2], ears: 'round', tail: 'low', marks: ['band'], c: '#3e2e24', pale: '#b89a68' },
  lynx: { body: [8, 4], leg: 3, head: [0, 1, 3, 3], snout: [1, 2], ears: 'tuft', tail: 'stub', marks: ['spots', 'belly'], c: '#b09a70', pale: '#e4d8bc', dark: '#3a3028' },
  roe_deer: { body: [8, 4], leg: 5, head: [1, 4, 2, 2], snout: [2, 2], neck: 2, ears: 'tall', earLen: 1, tail: 'stub', horns: 'spike', marks: ['rump', 'belly'], c: '#a8743e', pale: '#ecdcc0', horn: '#d8c8a0' },
  red_deer: { body: [13, 6], leg: 8, head: [2, 6, 3, 3], snout: [3, 2, 1], neck: 3, ears: 'tall', tail: 'stub', horns: 'antlers', marks: ['rump', 'belly', 'nose'], c: '#9a5e34', pale: '#e2caa2', horn: '#b8a47a' },
  elk: { body: [14, 7], leg: 9, head: [1, 4, 4, 4], snout: [3, 4, 1], neck: 4, ears: 'tall', hump: 1, horns: 'palm', marks: ['beard'], c: '#5a4630', legs: '#8e7e6a', horn: '#c4b492' },
  reindeer: { body: [13, 6], leg: 6, head: [2, 3, 4, 3], snout: [2, 2, 1], neck: 4, ears: 'tall', earLen: 1, tail: 'stub', horns: 'antlers', marks: ['rump', 'beard'], c: '#83725e', pale: '#ece6d8', dark: '#e0d8c8', face: '#6e5e4c', legs: '#5a4c3e', horn: '#d0bc94' },
  ice_bear: { body: [15, 8], leg: 5, legW: 3, head: [1, 1, 4, 4], snout: [3, 2, 2], neck: 5, ears: 'round', tail: 'stub', marks: ['nose'], c: '#ece6d2', dark: '#1e1c20' },
  grizzly_bear: { body: [15, 8], leg: 4, legW: 3, head: [0, -1, 5, 5], snout: [2, 3, 2], ears: 'round', tail: 'stub', hump: 2, marks: ['nose', 'spots'], c: '#77553a', muzzle: '#b0905e', dark: '#a89478' },
  hippopotamus: { body: [17, 10], leg: 3, legW: 4, head: [-1, -1, 5, 6], snout: [4, 5, 2], ears: 'round', tail: 'stub', marks: ['belly', 'nose'], c: '#7c666c', pale: '#c49a98', muzzle: '#9a7c7e', dark: '#3a2c30' },
  wild_horse: { body: [12, 6], leg: 6, head: [3, 5, 3, 4], snout: [3, 3, 2], neck: 4, ears: 'prick', tail: 'horse', mane: 'horse', marks: ['belly'], c: '#b0905c', pale: '#d8c49a', dark: '#3a2c20', legs: '#5a4632' },
  bison: { body: [15, 8], leg: 5, head: [-1, -3, 4, 5], snout: [1, 3, 2], ears: 'round', tail: 'cow', horns: 'bison', hump: 3, mane: 'shag', marks: ['beard'], c: '#7e5836', dark: '#3e2a1c', horn: '#2a2420' },
  aurochs: { body: [15, 7], leg: 6, head: [0, -1, 4, 4], snout: [2, 3, 1], ears: 'flop', tail: 'cow', horns: 'lyre', marks: ['cross'], c: '#322a26', dark: '#b8a888', muzzle: '#c8b898', horn: '#e4dcc4' },
  camel: { body: [13, 6], leg: 9, head: [3, 7, 3, 3], snout: [2, 2, 1], neck: 3, ears: 'round', tail: 'cow', hump: 'camel', c: '#b89260' },
  mountain_goat: { body: [8, 5], leg: 3, head: [0, 2, 3, 3], snout: [1, 2], ears: 'point', tail: 'stub', horns: 'goat', marks: ['beard'], c: '#dcd6c8', dark: '#2e2a28', horn: '#2e2a28' },
  boar: { body: [9, 5], leg: 3, head: [0, -1, 3, 4], snout: [2, 2, 2], ears: 'point', tail: 'cow', horns: 'tusk', mane: 'ridge', c: '#52423a', dark: '#2a2220', horn: '#ece4d4' },
  wolf: { body: [8, 4], leg: 4, head: [0, 2, 3, 3], snout: [3, 2, 1], ears: 'prick', tail: 'low', marks: ['belly', 'nose'], c: '#8c8c88', pale: '#cfcdc4', dark: '#3a3a3e' },
  deep_hound: { body: [8, 3], leg: 5, head: [0, 1, 3, 3], snout: [3, 2, 1], ears: 'point', tail: 'whip', marks: ['stripes', 'nose'], blind: true, c: '#a39d92', dark: '#7c766c' },
  mountain_lion: { body: [9, 4], leg: 4, head: [0, 1, 3, 3], snout: [1, 2, 1], ears: 'round', tail: 'whip', marks: ['belly'], c: '#b8925a', pale: '#ead9b8' },
  brown_bear: { body: [14, 8], leg: 4, legW: 3, head: [0, -1, 4, 5], snout: [2, 3, 2], ears: 'round', tail: 'stub', hump: 1, marks: ['nose'], c: '#6a4526', muzzle: '#a88458', dark: '#2a1e18' },
  lion: { body: [13, 6], leg: 5, head: [0, 2, 4, 4], snout: [2, 3, 1], ears: 'round', tail: 'whip', mane: 'lion', marks: ['belly', 'nose'], c: '#c8a060', pale: '#e8d4a8', dark: '#7a4e26' },
  tiger: { body: [14, 6], leg: 5, head: [0, 1, 4, 4], snout: [2, 3, 1], ears: 'round', tail: 'whip', marks: ['stripes', 'belly', 'nose'], c: '#d47c2c', pale: '#f4ead8', dark: '#2a2220', muzzle: '#f4ead8' },
  // N59: a bear in feathers with an owl's flat face and ears; a lion behind an eagle's head (its wings: `wings`).
  owlbear: { body: [14, 8], leg: 4, legW: 3, head: [0, 0, 5, 6], snout: [1, 2, 3], ears: 'tuft', tail: 'stub', hump: 2, marks: ['spots', 'nose'], c: '#7a6248', pale: '#c8b48c', face: '#cdb990', muzzle: '#d8a83c', dark: '#4a3828' },
  griffon: { body: [14, 6], leg: 5, head: [1, 3, 4, 4], snout: [2, 2, 1], neck: 4, ears: 'point', tail: 'whip', marks: ['belly'], c: '#b8904e', pale: '#dcc694', face: '#f0e8d4', muzzle: '#e4b030', dark: '#5a4228' },
  hyena: { body: [8, 4], leg: 4, head: [0, 1, 3, 3], snout: [2, 2, 1], ears: 'round', tail: 'low', hump: 1, marks: ['spots'], c: '#a08e6c', dark: '#3e342c', muzzle: '#3e342c' },
  elephant: { body: [16, 12], leg: 7, legW: 4, head: [0, 2, 6, 8], tail: 'cow', trunk: true, c: '#8c8a88', horn: '#ece4d0' },
  cattle: { body: [14, 7], leg: 5, head: [0, -1, 4, 4], snout: [1, 3, 1], ears: 'flop', tail: 'cow', horns: 'short', marks: ['dapple'], c: '#8e6844', pale: '#ece4d4', muzzle: '#d8b0a8', horn: '#e4dcc4' },
  sheep: { body: [8, 5], leg: 3, head: [0, 0, 3, 3], snout: [1, 2, 1], ears: 'flop', tail: 'stub', marks: ['wool'], c: '#e4e0d2', face: '#4e443c', legs: '#4e443c' },
  goat: { body: [8, 4], leg: 4, head: [0, 2, 3, 3], snout: [1, 2, 1], ears: 'flop', tail: 'stub', horns: 'goat', marks: ['beard'], c: '#c8b89a', horn: '#8a7a66', dark: '#6a5a48' },
  pig: { body: [9, 5], leg: 2, head: [0, -1, 3, 4], snout: [1, 2, 2], ears: 'point', tail: 'curl', c: '#dca4a0', muzzle: '#c47c7c' },
  horse: { body: [13, 7], leg: 7, head: [3, 6, 3, 4], snout: [3, 3, 2], neck: 4, ears: 'prick', tail: 'horse', mane: 'horse', c: '#7c5230', dark: '#2a1e18', legs: '#3a2a20' },
  donkey: { body: [9, 4], leg: 5, head: [1, 3, 3, 3], snout: [2, 2, 1], neck: 2, ears: 'tall', earLen: 3, tail: 'cow', marks: ['cross', 'belly'], c: '#8e8474', pale: '#d8d0c0', muzzle: '#d8d0c0', dark: '#3a3430' },
  dog: { body: [8, 4], leg: 4, head: [0, 2, 3, 3], snout: [2, 2, 1], ears: 'flop', tail: 'up', marks: ['nose'], c: '#8a6238', dark: '#2e2420' },
};

/** How far a tail reaches behind the rump (small beasts, large ones). */
const TAIL_REACH: Record<Tail, [number, number]> = { stub: [1, 1], scut: [1, 1], low: [2, 3], brush: [4, 4], whip: [3, 6], up: [2, 2], horse: [2, 2], cow: [1, 1], curl: [2, 2], flat: [3, 3], thin: [4, 4], over: [2, 2] };

interface Palette {
  main: RGB;
  pale: RGB;
  dark: RGB;
  legs: RGB;
  face: RGB;
  horn: RGB;
}
const paletteOf = (q: Quad): Palette => {
  const main = hex(q.c);
  return { main, pale: q.pale ? hex(q.pale) : tone(main, 0.35), dark: q.dark ? hex(q.dark) : tone(main, -0.5), legs: hex(q.legs ?? q.c), face: hex(q.face ?? q.c), horn: hex(q.horn ?? '#d8ccb0') };
};
/** An eye that shows: dark, or pale on a dark face. */
const eyeOn = (c: RGB): RGB => (c[0] + c[1] + c[2] < 200 ? [196, 170, 110] : INK);

/** Horns from the side, from the skull's top-left corner: the horn, and its tip. */
function hornsSide(h: Horns, x: number, y: number): [Px[], Px[]] {
  switch (h) {
    case 'short': return [[[x + 1, y - 1], [x + 2, y - 2]], []];
    case 'lyre': return [[[x + 1, y - 1], [x + 2, y - 2], [x + 3, y - 3]], [[x + 4, y - 4]]];
    case 'bison': return [[[x + 1, y - 1]], [[x + 2, y - 2]]];
    case 'goat': return [[[x + 1, y - 1], [x, y - 2]], [[x - 1, y - 2]]];
    case 'spike': return [[[x + 1, y - 1], [x + 1, y - 2]], []];
    case 'antlers': return [[[x + 1, y - 1], [x, y - 2], [x, y - 3], [x - 1, y - 4], [x - 1, y - 5], [x, y - 6], [x + 1, y - 3], [x + 2, y - 4], [x + 1, y - 6], [x - 2, y - 5]], []];
    case 'palm': return [[[x + 1, y - 1], [x, y - 2], ...box(x - 3, y - 4, x + 1, y - 3), [x - 3, y - 5], [x - 1, y - 5], [x + 1, y - 5]], []];
    default: return [[], []];
  }
}

/** Horns from in front or behind, on the left of a head from x0: the horn, and its tip. */
function hornsFront(h: Horns, x0: number, y: number): [Px[], Px[]] {
  switch (h) {
    case 'short': return [[[x0 - 1, y], [x0 - 2, y - 1]], []];
    case 'lyre': return [[[x0 - 1, y], [x0 - 2, y - 1], [x0 - 3, y - 2], [x0 - 3, y - 3]], [[x0 - 2, y - 4]]];
    case 'bison': return [[[x0 - 1, y + 1], [x0 - 2, y]], [[x0 - 2, y - 1]]];
    case 'goat': return [[[x0, y - 1], [x0, y - 2]], [[x0 - 1, y - 3]]];
    case 'spike': return [[[x0, y - 1], [x0, y - 2]], []];
    case 'antlers': return [[[x0, y - 1], [x0 - 1, y - 2], [x0 - 1, y - 3], [x0 - 2, y - 4], [x0 - 2, y - 5], [x0 - 1, y - 6], [x0 - 3, y - 3], [x0, y - 4], [x0 - 3, y - 6]], []];
    case 'palm': return [[[x0 - 1, y - 1], ...box(x0 - 5, y - 3, x0 - 2, y - 2), [x0 - 5, y - 4], [x0 - 3, y - 4], [x0 - 2, y - 4]], []];
    default: return [[], []];
  }
}

function quadSide(A: Art, q: Quad, fr: number): void {
  const P = paletteOf(q), B = A.n - 2, big = A.big, marks = new Set(q.marks);
  const [len, deep] = q.body, [hx, hy, hl, hh] = q.head, [sl, sh] = q.snout ?? [0, 0], sd = q.snout?.[2] ?? hh - sh;
  const lw = q.legW ?? (big ? 2 : 1);
  const fore = Math.max(0, hx + hl + sl) + (q.trunk ? 3 : 0), rear = q.tail ? TAIL_REACH[q.tail][big ? 1 : 0] : 0;
  const xl = Math.round(A.n / 2 - 0.5 - (len - 1 + fore - rear) / 2), xr = xl + len - 1;
  const top = B - q.leg - deep + 1, bot = B - q.leg;
  const hx0 = xr + 1 + hx, hy0 = top - hy, hx1 = hx0 + hl - 1, hy1 = hy0 + hh - 1;
  const sx1 = hx1 + sl, sy0 = hy0 + sd, sy1 = sy0 + sh - 1;

  const leg = (x: number, swing: number, far: boolean) => {
    const pts: Px[] = [];
    for (let y = bot + 1; y <= B; y++) for (let i = 0; i < lw; i++) pts.push([x + i + Math.round((swing * (y - bot)) / q.leg), y]);
    A.part(pts, P.legs, far ? 2 : 1);
    A.dot(row(B, x + swing, x + swing + lw - 1), P.legs, far ? 4 : 3);
  };
  const stride = fr === 0 ? 0 : (q.leg >= 5 ? 2 : 1) * (fr === 1 ? 1 : -1);
  // The far legs show a pixel inside the near ones, and swing the other way.
  const hind = xl + 1, front = xr - lw;
  if (len >= 2 * lw + 6) {
    leg(hind + 1, stride, true);
    leg(front - 1, -stride, true);
  }

  // The tail, behind the rump.
  const t = q.tail;
  if (t === 'stub' || t === 'scut') A.part([[xl - 1, top + 1]], t === 'scut' || marks.has('rump') ? P.pale : P.main);
  else if (t === 'low') A.part(big ? [[xl - 1, top + 1], [xl - 2, top + 2], [xl - 2, top + 3], [xl - 3, top + 4], [xl - 3, top + 5]] : [[xl - 1, top + 1], [xl - 2, top + 2], [xl - 2, top + 3]], P.main, 2);
  else if (t === 'brush') {
    A.part([[xl - 1, top], [xl - 1, top + 1], [xl - 2, top + 1], [xl - 2, top + 2], [xl - 3, top + 1], [xl - 3, top + 2]], P.main);
    A.part([[xl - 4, top + 2]], P.pale);
  } else if (t === 'whip') {
    A.part(big ? [[xl - 1, top + 1], [xl - 2, top + 2], [xl - 3, top + 3], [xl - 4, top + 4], [xl - 5, top + 4]] : [[xl - 1, top + 1], [xl - 2, top + 2]], P.main);
    A.part(big ? [[xl - 6, top + 3]] : [[xl - 3, top + 2]], q.dark ? P.dark : P.main);
  } else if (t === 'up') A.part([[xl - 1, top], [xl - 2, top - 1], [xl - 2, top - 2]], P.main);
  else if (t === 'horse') A.part([...col(xl - 1, top + 1, top + deep + 2), ...col(xl - 2, top + 3, top + deep + 1)], P.dark, 2);
  else if (t === 'cow') {
    A.part(col(xl - 1, top + 1, top + deep - 1), P.main, 2);
    A.part([[xl - 1, top + deep]], P.dark, 2);
  } else if (t === 'curl') A.part([[xl - 1, top + 1], [xl - 2, top]], P.main);
  else if (t === 'flat') A.part([[xl - 1, B], [xl - 2, B], [xl - 3, B], [xl - 1, B - 1], [xl - 2, B - 1]], P.dark, 2);
  else if (t === 'thin') A.dot([[xl - 1, bot], [xl - 2, B], [xl - 3, B], [xl - 4, B]], P.pale, 2);
  else if (t === 'over') A.part([[xl - 1, top + 1], [xl - 1, top], [xl - 2, top], [xl - 2, top - 1], [xl - 1, top - 1], [xl - 2, top - 2], [xl - 1, top - 2], [xl, top - 2]], P.main, 0);

  // The body, with its humps and its wool.
  const body = rbox(xl, top, xr, bot, deep >= 7 ? 2 : deep >= 3 ? 1 : 0);
  if (q.hump === 'camel') body.push(...oval(xl + len * 0.45, top, 3, 3.2).filter(([, y]) => y < top));
  else if (q.hump) body.push(...oval(xr - len * 0.25, top, len * 0.3, q.hump + 0.2).filter(([, y]) => y < top));
  if (marks.has('wool')) for (let x = xl + 1; x < xr; x += 2) body.push([x, top - 1]);
  A.part(body, P.main);
  if (marks.has('wool')) A.shift(body.filter(([x, y]) => (x * 3 + y * 5) % 7 === 0), 1);
  if (marks.has('belly')) A.mark([...row(bot, xl + 1, xr - 1), ...(deep >= 6 ? row(bot - 1, xl + 3, xr - 2) : [])], P.pale);
  if (marks.has('rump')) A.mark([...col(xl, top + 1, bot - 1), [xl + 1, top + 2]], P.pale);
  if (marks.has('stripes')) for (let x = xl + 1, i = 0; x < xr; x += big ? 3 : 2, i++) A.mark(col(x, top, bot - 1 - (i % 2)), P.dark);
  if (marks.has('spots')) A.mark(spotted(body.filter(([, y]) => y < bot), big), P.dark);
  if (marks.has('dapple')) A.mark(dappled(body), P.pale);
  if (marks.has('band')) A.mark([...row(bot - 1, xl + 1, xr - 1), [xl + 1, bot - 2], [xr - 1, bot - 2]], P.pale);
  if (marks.has('cross')) A.mark([...row(top, xl + 1, xr - 1), ...col(xr - 2, top, top + 2)], P.dark);
  if (q.mane === 'ridge') A.part(row(top - 1 - (q.hump ? 1 : 0), q.hump ? xr - 4 : xl + 2, xr - 1), P.dark, 2);
  if (q.mane === 'shag') A.mark(body.filter(([x]) => x > xr - len * 0.45), P.dark);

  leg(hind, -stride, false);
  leg(front, stride, false);
  if (q.mane === 'shag') A.mark(box(front - 2, bot + 1, front + lw + 2, B - 2), P.dark);

  // The neck and the head.
  if (q.neck) {
    const neck = seg(xr - 1, top + 1, hx0 + 1, hy1).flatMap(([x, y]) => row(y, x - (q.neck! >> 1), x - (q.neck! >> 1) + q.neck! - 1));
    A.part(neck, P.main);
    if (q.mane === 'horse') {
      const edge = new Map<number, number>();
      for (const [x, y] of neck) edge.set(y, Math.min(x, edge.get(y) ?? 99));
      A.mark([...edge].map(([y, x]) => [x, y] as Px), P.dark);
    }
  }
  if (q.mane === 'lion') A.part(oval(hx0 + 0.5, hy0 + hh / 2, 3, hh / 2 + 2), P.dark);
  const skull = box(hx0, hy0, hx1, hy1).filter(([x, y]) => !(hl >= 3 && hh >= 3 && y === hy0 && (x === hx0 || (q.trunk && x === hx1))));
  const snout = box(hx1 + 1, sy0, sx1, sy1).filter(([x, y]) => !(sl >= 2 && sh >= 2 && x === sx1 && y === sy0));
  A.part([...skull, ...snout], P.face);
  if (q.muzzle) A.mark(snout, hex(q.muzzle));
  if (q.mane === 'shag') A.mark([...skull, ...snout], P.dark);
  if (marks.has('mask')) {
    A.mark([...skull, ...snout], P.pale);
    A.mark(row(hy0 + 1, hx0, sx1 - 1), P.dark);
  }
  if (marks.has('nose') && sl) A.dot([[sx1, sy0 + (sl >= 2 && sh >= 2 ? 1 : 0)]], P.dark, 2);
  if (marks.has('beard')) A.part([[hx1, Math.max(hy1, sy1) + 1], ...(big ? [[hx1, Math.max(hy1, sy1) + 2] as Px] : [])], q.mane === 'shag' || !q.dark ? P.face : P.dark, 2);
  if (q.trunk) {
    A.part(oval(hx0 + 1, hy0 + 4.5, 2.7, 4), tone(P.main, -0.25));
    A.part([...box(hx1 - 1, hy1 + 1, hx1, hy1 + 3), ...col(hx1, hy1 + 4, B - 2), [hx1 + 1, B - 2]], P.main);
    A.part([[hx1 + 1, hy1], [hx1 + 2, hy1 + 1], [hx1 + 3, hy1 + 1]], P.horn, 0);
    A.eye(hx1 - 1, hy0 + 2);
  } else if (!marks.has('mask') && !q.blind) A.eye(hx1, hy0 + (hh >= 3 ? 1 : 0), eyeOn(q.mane === 'shag' ? P.dark : P.face));

  // Ears and horns.
  const e = q.ears, n = q.earLen ?? (e === 'long' ? 3 : 2);
  if (e === 'point' || e === 'tuft') {
    if (hl >= 3) A.part([[hx0 + 2, hy0 - 1]], P.face, 2);
    A.part([[hx0, hy0 - 1]], P.face);
    if (e === 'tuft') A.dot([[hx0, hy0 - 2]], P.dark, 2);
  } else if (e === 'round') A.part([[hx0, hy0 - 1]], P.face);
  else if (e === 'prick') A.part([[hx0 + 1, hy0 - 1]], P.face);
  else if (e === 'tall') A.part(col(hx0, hy0 - n, hy0 - 1), P.face);
  else if (e === 'long') {
    A.part(col(hx0 + 1, hy0 - n + 1, hy0 - 1), P.face, 2);
    A.part(col(hx0, hy0 - n, hy0 - 1), P.face);
  } else if (e === 'flop') A.shift([[hx0, hy0 + 1], ...(big ? [[hx0, hy0 + 2] as Px] : [])], 2);
  if (q.horns === 'tusk') A.dot([[sx1, sy1], [sx1 + 1, sy1 - 1]], P.horn, 0);
  else if (q.horns === 'antlers') A.thin(hornsSide(q.horns, hx0, hy0)[0], P.horn);
  else if (q.horns) {
    const [horn, tip] = hornsSide(q.horns, hx0, hy0);
    A.part(horn, P.horn);
    A.part(tip, q.horns === 'lyre' ? INK : P.horn, 2);
  }
}

/** A four-legged beast from in front (facing south) or behind. */
function quadFront(A: Art, q: Quad, back: boolean, fr: number): void {
  const P = paletteOf(q), B = A.n - 2, big = A.big, marks = new Set(q.marks), mid = A.n / 2;
  const [len, deep] = q.body, [, hy, , hh] = q.head, sl = q.snout?.[0] ?? 0;
  const lw = q.legW ?? (big ? 2 : 1), wide = q.wide ?? deep + (big ? 2 : 1);
  const x0 = Math.round(mid - wide / 2), x1 = x0 + wide - 1;
  const mids = wide % 2 ? [x0 + (wide >> 1)] : [x0 + wide / 2 - 1, x0 + wide / 2];
  const bt = B - q.leg - deep + 1 - Math.round(len * 0.15) - (typeof q.hump === 'number' ? q.hump : 0), bb = B - q.leg;
  let hw = Math.max(3, hh + (hh >= 4 ? 1 : 0));
  if ((hw - wide) % 2) hw += hw < wide ? 1 : -1;
  const hx0 = Math.round(mid - hw / 2), hx1 = hx0 + hw - 1;
  const hhS = hh + (sl ? Math.max(1, Math.min(3, sl - 1)) : 0);
  const ht = bt - 1 - Math.round(hy / 2), hb = ht + hhS - 1;
  const both = (pts: Px[]) => [...pts, ...across(pts, x0, x1)];
  const midCol = (y0: number, y1: number) => mids.flatMap((x) => col(x, y0, y1));

  // What shows behind the body from in front: a raised or bushy tail.
  if (!back) {
    if (q.tail === 'over') A.part([[x1 + 1, bt + 1], [x1 + 1, bt], [x1, bt - 1], [x1 + 1, bt - 1], [x1, bt - 2]], P.main, 0);
    else if (q.tail === 'brush') {
      A.part([[x1 + 1, B - 1], [x1 + 2, B - 1], [x1 + 2, B - 2]], P.main);
      A.part([[x1 + 3, B - 2]], P.pale);
    }
  }

  const inset = wide >= 6 ? 1 : 0;
  for (const [x, lift] of [[x0 + inset, fr === 1], [x1 - inset - lw + 1, fr === 2]] as [number, boolean][]) {
    const foot = B - (lift ? 1 : 0);
    A.part(box(x, bb + 1, x + lw - 1, foot), P.legs);
    if (foot > bb) A.dot(row(foot, x, x + lw - 1), P.legs, 3);
  }

  const head = () => {
    if (q.trunk) A.part(both(oval(hx0 - 1.5, ht + 3.5, 2.6, 3.6)), tone(P.main, -0.22));
    if (q.mane === 'lion' && !back) A.part(oval(mid - 0.5, (ht + hb) / 2, hw / 2 + 1.6, hhS / 2 + 1.6), P.dark);
    A.part(rbox(hx0, ht, hx1, hb, hw >= 5 ? 1 : 0), P.face);
    const e = q.ears, n = q.earLen ?? (e === 'long' ? 3 : 2);
    if (e === 'point' || e === 'prick' || e === 'round' || e === 'tuft') A.part(both([[hx0, ht - 1]]), P.face);
    if (e === 'tuft') A.dot(both([[hx0, ht - 2]]), P.dark, 2);
    if (e === 'tall' || e === 'long') A.part(both(col(hx0, ht - n, ht - 1)), P.face);
    if (e === 'flop') A.part(both([[hx0 - 1, ht + 1], ...(big ? [[hx0 - 1, ht + 2] as Px] : [])]), P.face, 2);
    if (q.horns === 'antlers') A.thin(both(hornsFront(q.horns, hx0, ht)[0]), P.horn);
    else if (q.horns && q.horns !== 'tusk') {
      const [horn, tip] = hornsFront(q.horns, hx0, ht);
      A.part(both(horn), P.horn);
      A.part(both(tip), q.horns === 'lyre' ? INK : P.horn, 2);
    }
  };

  const body = rbox(x0, bt, x1, bb, wide >= 7 ? 2 : 1);
  if (q.hump === 'camel') body.push(...oval(mid - 0.5, bt, 2.6, 2.2).filter(([, y]) => y < bt));
  if (marks.has('wool')) {
    for (let x = x0 + 1; x < x1; x += 2) body.push([x, bt - 1]);
    for (let y = bt + 1; y < bb; y += 2) body.push([x0 - 1, y], [x1 + 1, y]);
  }
  if (back) head();
  A.part(body, P.main);
  if (marks.has('wool')) A.shift(body.filter(([x, y]) => (x * 3 + y * 5) % 7 === 0), 1);
  if (marks.has('stripes')) for (let y = bt + 1; y < bb; y += 2) A.mark(back ? row(y, x0, x1).filter(([x]) => !mids.includes(x)) : both(row(y, x0, x0 + (wide >= 6 ? 1 : 0))), P.dark);
  if (marks.has('spots')) A.mark(spotted(body, big), P.dark);
  if (marks.has('dapple')) A.mark(dappled(body), P.pale);
  if (marks.has('band')) A.mark(both(col(x0, bt + 1, bb - 1)), P.pale);
  if (q.mane === 'ridge') A.part(midCol(bt - 1, bt + (back ? 2 : 0)), P.dark, 2);
  if (q.mane === 'shag') {
    A.mark(body.filter(([, y]) => (back ? y < bt + (bb - bt) * 0.4 : y > bt + 2)), P.dark);
    if (!back) A.mark(box(x0, bb + 1, x1, B - 2), P.dark);
  }

  if (back) {
    if (marks.has('rump')) A.mark(box(mids[0] - 1, bt + 1, mids[mids.length - 1] + 1, bt + 3), P.pale);
    if (marks.has('cross')) A.mark([...midCol(bt, bb - 1), ...row(bt + 2, mids[0] - 1, mids[mids.length - 1] + 1)], P.dark);
    if (q.mane === 'horse') A.mark(midCol(ht, bt + 2), P.dark);
    if (q.mane === 'lion') A.part(oval(mid - 0.5, bt, hw / 2 + 1.6, 2.6), P.dark);
    const t = q.tail, c = mids[0];
    if (t === 'stub' || t === 'scut') A.part([[c, bt + 2]], t === 'scut' || marks.has('rump') ? P.pale : P.main, 2);
    else if (t === 'low') A.part(col(c, bt + 2, bt + (big ? 6 : 4)), P.main, 2);
    else if (t === 'brush') {
      A.part([[c, bt + 2], [c, bt + 3], [c - 1, bt + 3], [c + 1, bt + 3], [c, bt + 4]], P.main, 2);
      A.part([[c, bt + 5]], P.pale);
    } else if (t === 'whip') {
      A.part(col(c, bt + 2, bt + (big ? 6 : 4)), P.main, 2);
      A.part([[c + 1, bt + (big ? 7 : 5)]], q.dark ? P.dark : P.main, 2);
    } else if (t === 'up') A.part(col(c, bt - 3, bt), P.main);
    else if (t === 'horse') A.part(mids.length > 1 ? box(mids[0], bt + 2, mids[1], bt + deep + 4) : box(c - 1, bt + 2, c + 1, bt + deep + 4), P.dark, 2);
    else if (t === 'cow') {
      A.part(col(c, bt + 2, bt + deep), P.main, 2);
      A.part([[c, bt + deep + 1]], P.dark, 2);
    } else if (t === 'curl') A.part([[c, bt + 2], [c + 1, bt + 1]], P.main, 2);
    else if (t === 'flat') A.part(box(c - 1, B - 1, c + 1, B), P.dark, 2);
    else if (t === 'thin') A.dot(col(c, bb, B), P.pale, 2);
    else if (t === 'over') A.part(oval(mid - 0.5, bt, 1.6, 2.2), P.main, 0);
    return;
  }

  // The face.
  if (marks.has('belly') && hb < bb) A.mark(box(x0 + 1 + inset, hb + 1, x1 - 1 - inset, bb), P.pale);
  head();
  const face = box(hx0 + (hw > 3 ? 1 : 0), ht + hh, hx1 - (hw > 3 ? 1 : 0), hb);
  if (q.muzzle) A.mark(face, hex(q.muzzle));
  if (q.mane === 'shag') A.mark(rbox(hx0, ht, hx1, hb, 0), P.dark);
  if (q.mane === 'horse') A.mark(midCol(ht, ht), P.dark);
  const eyeX = hx0 + (hw >= 5 ? 1 : 0), eyeY = ht + (hh >= 3 ? 1 : 0);
  if (marks.has('mask')) {
    A.mark(box(hx0, ht, hx1, hb), P.pale);
    A.mark(both(col(eyeX, ht, hb - 1)), P.dark);
  } else if (!q.blind) for (const [x, y] of both([[eyeX, eyeY]])) A.eye(x, y, eyeOn(q.mane === 'shag' ? P.dark : P.face));
  if (marks.has('nose') && sl) A.dot(midCol(ht + hh, ht + hh), P.dark, 2);
  if (marks.has('beard')) A.part(midCol(hb + 1, hb + (big ? 2 : 1)), q.mane === 'shag' || !q.dark ? P.face : P.dark, 2);
  if (q.horns === 'tusk') A.dot(both([[hx0, hb]]), P.horn, 0);
  if (q.trunk) {
    A.part(box(mids[0] - 1, hb - 1, mids[mids.length - 1] + 1, B - 1), P.main);
    A.part(both([[mids[0] - 2, hb + 1], [mids[0] - 2, hb + 2], [mids[0] - 3, hb + 3]]), P.horn, 0);
  }
}

// ---- Birds ---------------------------------------------------------------------------------------

type BirdExtra = 'comb' | 'collar' | 'crest' | 'disc' | 'bars' | 'sheen' | 'speckle' | 'ears';

interface Bird {
  /** From the side: the body's length and height, the legs' length. */
  body: [number, number];
  leg: number;
  wide?: number;
  /** The head: how far past the breast it starts, how far its top is above the back, its length and height. */
  head: [number, number, number, number];
  neck?: boolean;
  beak: [number, string];
  /** The tail's length, and how far its tip droops (or rises, below 0). */
  tail: [number, number];
  /** A wing's length, flying. */
  span: number;
  c: string;
  wing?: string;
  pale?: string;
  face?: string;
  legs?: string;
  tailC?: string;
  /** The wingtips. */
  tip?: string;
  extra?: BirdExtra[];
}

const BIRDS: Record<string, Bird> = {
  sparrow: { body: [4, 3], leg: 1, wide: 4, head: [-1, 1, 2, 2], beak: [1, '#3a3028'], tail: [2, 0], span: 3, c: '#9a7650', wing: '#6e5038', pale: '#dcd0bc', face: '#7a5a40', extra: ['speckle'] },
  crow: { body: [6, 4], leg: 2, head: [-1, 2, 3, 3], beak: [2, '#3c3c46'], tail: [3, 1], span: 6, c: '#2c2c36', wing: '#22222a' },
  raven: { body: [7, 4], leg: 2, head: [-1, 2, 3, 3], beak: [2, '#44444e'], tail: [3, 1], span: 6, c: '#24242c', wing: '#1c1c24' },
  pheasant: { body: [6, 4], leg: 2, head: [0, 2, 2, 2], beak: [1, '#dccc94'], tail: [6, 1], span: 4, c: '#a8562c', wing: '#8a4424', face: '#2a6a4a', tailC: '#b89058', extra: ['collar', 'bars', 'speckle'] },
  duck: { body: [7, 4], leg: 1, head: [-1, 2, 3, 3], beak: [2, '#dcb440'], tail: [1, -1], span: 5, c: '#9a8a74', wing: '#6e5e4c', pale: '#d0c8b8', face: '#2a6a44', legs: '#d08030', extra: ['collar'] },
  farm_duck: { body: [7, 4], leg: 1, head: [-1, 3, 3, 3], beak: [2, '#f09a28'], tail: [2, -1], span: 5, c: '#f2efe4', wing: '#dcd6c4', pale: '#faf8f0', legs: '#e88a24' },
  heron: { body: [6, 4], leg: 5, head: [1, 5, 2, 2], neck: true, beak: [3, '#dcbc4c'], tail: [2, 1], span: 6, c: '#9a9aa4', wing: '#787886', face: '#e4e4e8', legs: '#8a8460', extra: ['crest'] },
  gull: { body: [7, 4], leg: 2, head: [-1, 2, 3, 3], beak: [2, '#e4b430'], tail: [2, 0], span: 6, c: '#ecece8', wing: '#a0a4ac', legs: '#d09040', tip: '#2a2a30' },
  owl: { body: [5, 6], leg: 1, wide: 5, head: [-5, 3, 5, 4], beak: [0, '#dcb464'], tail: [1, 2], span: 6, c: '#8a7a62', wing: '#6e604c', pale: '#dcd0b4', extra: ['disc', 'speckle'] },
  hawk: { body: [6, 4], leg: 2, head: [-1, 2, 3, 3], beak: [1, '#e4c454'], tail: [3, 1], span: 6, c: '#80603e', wing: '#5e4630', pale: '#e4d4b4', tailC: '#8e6e4c', legs: '#dcb440', extra: ['bars'] },
  hen: { body: [6, 5], leg: 2, head: [-1, 2, 2, 3], beak: [1, '#e4b444'], tail: [2, -2], span: 3, c: '#c8a070', wing: '#a88456', legs: '#dca838', extra: ['comb', 'speckle'] },
  goose: { body: [8, 5], leg: 2, head: [0, 4, 2, 2], neck: true, beak: [2, '#e48a30'], tail: [1, -1], span: 6, c: '#ecece4', wing: '#d0d0c8', legs: '#e48a30' },
  pigeon: { body: [6, 4], leg: 1, head: [-1, 2, 3, 3], beak: [1, '#4a4448'], tail: [2, 1], span: 5, c: '#9a9aa8', wing: '#7e7e90', tailC: '#5a5a68', legs: '#c46464', extra: ['sheen'] },
  // A cock gone wrong: a serpent's tail behind it, leathery wings.
  cockatrice: { body: [6, 5], leg: 3, head: [-1, 3, 3, 3], beak: [1, '#e4c040'], tail: [5, 3], span: 4, c: '#7a4a2e', wing: '#5a3a4a', legs: '#c8b040', tailC: '#6a8a3a', face: '#a8683a', extra: ['comb', 'speckle'] },
  // A bat: no beak (its colour is the nose's) and no tail.
  cave_bat: { body: [5, 3], leg: 1, head: [-1, 1, 3, 3], beak: [0, '#7a5a5e'], tail: [0, 0], span: 7, c: '#54434a', wing: '#3e3036', pale: '#74606a', face: '#5e4a52', extra: ['ears'] },
};

const RED: RGB = [200, 48, 40], WHITE: RGB = [240, 240, 232];

function birdOnGround(A: Art, b: Bird, view: View, fr: number): void {
  const B = A.n - 2, mid = A.n / 2, extra = new Set(b.extra);
  const main = hex(b.c), wing = hex(b.wing ?? b.c), face = hex(b.face ?? b.c), tailC = hex(b.tailC ?? b.wing ?? b.c), legs = hex(b.legs ?? '#3a3430'), beak = hex(b.beak[1]);
  const [len, h] = b.body, [hx, hy, hl, hh] = b.head, bl = b.beak[0], [tl, droop] = b.tail;
  const bot = B - b.leg, top = bot - h + 1, swing = fr === 1 ? 1 : fr === 2 ? -1 : 0;

  if (view === 'e') {
    const fore = Math.max(0, hx + hl + bl), xl = Math.round(mid - 0.5 - (len - 1 + fore - tl) / 2), xr = xl + len - 1;
    const hx0 = xr + 1 + hx, hy0 = top - hy, hx1 = hx0 + hl - 1, hy1 = hy0 + hh - 1;
    const tail = Array.from({ length: tl }, (_, i) => [xl - 1 - i, top + 1 + Math.round(((i + 1) * droop) / tl)] as Px);
    A.part(tail, tailC, 2);
    if (extra.has('bars')) A.shift(tail.filter((_, i) => i % 2 === 1), 2);
    const lx = xl + (len >> 1);
    for (const [x, s, far] of [[lx - 1, -swing, true], [lx + 1, swing, false]] as [number, number, boolean][]) {
      A.dot(col(x + (b.leg > 2 ? 0 : s), bot + 1, B), legs, far ? 3 : 2);
      if (b.leg > 2) A.dot([[x + s, B]], legs, far ? 3 : 2);
      A.dot([[x + s + 1, B]], legs, far ? 3 : 2);
    }
    A.part(rbox(xl, top, xr, bot, h >= 3 ? 1 : 0), main);
    const fold = xl + Math.round(len * 0.6);
    A.mark(box(xl, top, fold, bot - 1), wing);
    A.shift(row(bot - 1, xl + 1, fold), 1);
    if (b.tip) A.mark([[xl, top + 1], [xl + 1, top + 1], [xl, top + 2]], hex(b.tip));
    if (b.pale) A.mark([...row(bot, xl + 1, xr - 1), ...col(xr, top + 1, bot - 1)], hex(b.pale));
    if (extra.has('speckle')) A.shift(box(xl, top, xr, bot).filter(([x, y]) => (x * 5 + y * 3) % 7 === 0), 1);
    if (extra.has('sheen')) {
      A.mark([[xr, top], [xr - 1, top]], [74, 138, 96]);
      A.mark([[xr, top + 1]], [134, 96, 150]);
      A.shift(row(bot - 2, xl + 1, fold - 1), 2);
    }
    if (b.neck) A.part(seg(xr - 1, top, hx0, hy1 + 1), face);
    A.part(box(hx0, hy0, hx1, hy1).filter(([x, y]) => !(hl >= 3 && hh >= 3 && y === hy0 && (x === hx0 || x === hx1))), face);
    if (extra.has('collar')) A.mark([[hx0, hy1 + 1], [hx0 + 1, hy1 + 1], [xr, top]], WHITE);
    A.dot(row(hy0 + (hh >> 1), hx1 + 1, hx1 + bl), beak, 1);
    if (extra.has('disc')) {
      A.mark(box(hx0 + 1, hy0 + 1, hx1, hy1), hex(b.pale ?? b.c));
      A.dot([[hx1, hy0 + 2]], beak, 1);
      A.eye(hx1 - 2, hy0 + 1);
      A.eye(hx1, hy0 + 1);
    } else A.eye(hx1, hy0 + (hh >= 3 ? 1 : 0), eyeOn(face));
    if (extra.has('comb')) {
      A.dot(row(hy0 - 1, hx0, hx1), RED, 1);
      A.dot([[hx1, hy1 + 1]], RED, 2);
    }
    if (extra.has('crest')) A.dot([[hx0 - 1, hy0], [hx0 - 2, hy0 + 1]], INK, 1);
    if (extra.has('ears')) {
      A.part(col(hx0, hy0 - 2, hy0 - 1), face);
      A.part([[hx0 + 2, hy0 - 1]], face, 2);
    }
    return;
  }

  // From in front or behind: the body, the head over it (on its neck), the wings at the sides.
  const back = view === 'n', wide = b.wide ?? (h % 2 ? h : h + 1);
  const x0 = Math.round(mid - wide / 2), x1 = x0 + wide - 1, bt = top - 1;
  const mids = wide % 2 ? [x0 + (wide >> 1)] : [x0 + wide / 2 - 1, x0 + wide / 2];
  const hw = wide % 2 ? (hl > 3 ? 5 : 3) : 2;
  const hx0 = Math.round(mid - hw / 2), hx1 = hx0 + hw - 1, ht = Math.min(top - hy, bt - 1), hb = ht + hh - 1;
  const inset = wide >= 5 ? 1 : 0;
  for (const [x, lift] of [[x0 + inset, fr === 1], [x1 - inset, fr === 2]] as [number, boolean][]) A.dot(col(x, bot + 1, B - (lift ? 1 : 0)), legs, 2);
  if (back) A.part(mids.flatMap((x) => col(x, bot, Math.min(B, bot + tl - 1))), tailC, 2);
  const body = rbox(x0, bt, x1, bot, 1);
  A.part(body, main);
  A.mark(back ? box(x0, bt + 1, x1, bot - 1) : [...col(x0, bt + 1, bot - 1), ...col(x1, bt + 1, bot - 1)], wing);
  if (back && b.tip) A.mark(row(bot - 1, x0, x1), hex(b.tip));
  if (!back && b.pale) A.mark(box(x0 + 1, bt + 2, x1 - 1, bot), hex(b.pale));
  if (extra.has('speckle')) A.shift(body.filter(([x, y]) => (x * 5 + y * 3) % 7 === 0), 1);
  if (hb < bt) A.part(mids.flatMap((x) => col(x, hb + 1, bt)), face);
  A.part(box(hx0, ht, hx1, hb).filter(([x, y]) => !(hw >= 5 && y === ht && (x === hx0 || x === hx1))), face);
  if (extra.has('collar')) A.mark(row(hb + 1, x0, x1), WHITE);
  if (extra.has('sheen')) A.mark(row(bt, x0, x1), [74, 138, 96]);
  if (extra.has('comb')) A.dot(mids.map((x) => [x, ht - 1] as Px), RED, 1);
  if (extra.has('ears')) A.part([...col(hx0, ht - 2, ht - 1), ...col(hx1, ht - 2, ht - 1)], face);
  if (back) {
    if (extra.has('crest')) A.dot(mids.map((x) => [x, ht + 1] as Px), INK, 1);
    return;
  }
  const eyeY = ht + (hh >= 3 ? 1 : 0);
  if (extra.has('disc')) A.mark(box(hx0, ht + 1, hx1, hb), hex(b.pale ?? b.c));
  if (hw >= 3) {
    A.eye(hx0 + (hw >= 5 ? 1 : 0), eyeY, eyeOn(face));
    A.eye(hx1 - (hw >= 5 ? 1 : 0), eyeY, eyeOn(face));
  }
  A.dot(mids.map((x) => [x, hw >= 3 ? eyeY + (hh >= 3 || hw >= 5 ? 1 : 0) : hb] as Px), beak, 1);
  if (extra.has('comb')) A.dot(mids.map((x) => [x, hb + 1] as Px), RED, 2);
}

/** Things seen from straight above: along the way they face, and to their right. */
type Lay = (f: number, r: number) => Px;
const layOf = (d: View, cx: number, cy: number): Lay => (f, r) => (d === 'n' ? [cx + r, cy - f] : d === 's' ? [cx - r, cy + f] : [cx + f, cy + r]);

function birdFlying(A: Art, b: Bird, d: View, fr: number): void {
  const at = layOf(d, A.n / 2 - 1, A.n - 8);
  const main = hex(b.c), wing = hex(b.wing ?? b.c), face = hex(b.face ?? b.c), tailC = hex(b.tailC ?? b.wing ?? b.c);
  const [len, h] = b.body, tl = Math.min(3, b.tail[0]), bw = h >= 5 ? 2 : 1;
  const f1 = len >> 1, f0 = f1 - len + 1;
  const tail: Px[] = [];
  for (let i = 1; i <= tl; i++) for (let r = -Math.min(bw, i); r <= Math.min(bw, i); r++) tail.push(at(f0 - i, r));
  A.part(tail, tailC, 2);
  // The beat: wings out, half drawn, and swept back.
  const sweep = [0.35, 0.7, 1.4][fr], reach = Math.max(2, Math.round(b.span * [1, 0.85, 0.6][fr])), chord = Math.max(2, Math.round(len * 0.5));
  const feathers: Px[] = [], tips: Px[] = [];
  for (let i = 1; i <= reach; i++) {
    const c = Math.max(1, Math.round(chord * (1 - (i - 1) / (reach + 1)))), lead = f1 - 1 - Math.round(i * sweep);
    for (let j = 0; j < c; j++) for (const side of [-1, 1]) (i > reach - 2 ? tips : feathers).push(at(lead - j, side * (bw + i)));
  }
  A.part([...feathers, ...tips], wing);
  if (b.tip) A.mark(tips, hex(b.tip));
  const body: Px[] = [];
  for (let f = f0; f <= f1; f++) for (let r = -bw; r <= bw; r++) if (!((f === f0 || f === f1) && Math.abs(r) === bw && bw > 1)) body.push(at(f, r));
  A.part(body, main);
  const nl = b.neck ? 2 : 0;
  A.part([...Array.from({ length: nl }, (_, i) => at(f1 + 1 + i, 0)), at(f1 + nl + 1, 0), ...(b.head[2] >= 3 ? [at(f1 + nl + 1, -1), at(f1 + nl + 1, 1), at(f1 + nl + 2, 0)] : [])], face);
  A.dot([at(f1 + nl + (b.head[2] >= 3 ? 3 : 2), 0)], hex(b.beak[1]), 1);
}

// ---- The seal, and those that go on their bellies ------------------------------------------------

function seal(A: Art, view: View, fr: number): void {
  const main = hex('#74747c'), pale = hex('#b4b4b0'), dark = hex('#4a4a52'), up = fr === 1 ? 1 : 0;
  if (view === 'e') {
    A.part([[2, 12], [1, 11], [1, 13], [2, 13]], dark, 2);
    const body = [...row(10 - up, 5, 10), ...box(3, 11 - up, 11, 14).filter(([x, y]) => !(x < 5 && y < 12 - up) && !(x === 3 && y === 14))];
    A.part(body, main);
    A.mark([...row(14, 4, 11), ...row(13, 8, 11)], pale);
    A.part(box(10, 7 - up, 13, 10 - up).filter(([x, y]) => !(x === 10 && y === 7 - up) && !(x === 13 && y === 7 - up)), main);
    A.part([[14, 9 - up]], main);
    A.mark([[11, 10 - up], [12, 10 - up], [13, 10 - up]], pale);
    A.part([[7, 14], [8, 14], [9, 14 - (fr === 2 ? 1 : 0)]], dark, 2);
    A.shift(body.filter(([x, y]) => y < 13 && (x * 7 + y * 3) % 6 === 0), 1);
    A.eye(12, 8 - up);
    A.dot([[14, 9 - up]], INK, 1);
    return;
  }
  const back = view === 'n';
  A.part([...col(3, 12, 14 - (fr === 1 ? 1 : 0)), ...col(12, 12, 14 - (fr === 2 ? 1 : 0))], dark, 2);
  const body = rbox(4, 7 - up, 11, 14, 2);
  A.part(body, main);
  A.shift(body.filter(([x, y]) => (x * 7 + y * 3) % 6 === 0), 1);
  if (back) {
    A.part(rbox(5, 5 - up, 10, 8 - up, 1), main);
    A.part([[5, 14], [6, 14], [9, 14], [10, 14]], dark, 2);
    return;
  }
  A.mark(box(6, 10, 9, 14), pale);
  A.part(rbox(5, 5 - up, 10, 9 - up, 1), main);
  A.mark(box(6, 8 - up, 9, 9 - up), pale);
  A.eye(6, 7 - up);
  A.eye(9, 7 - up);
  A.dot([[7, 8 - up], [8, 8 - up]], INK, 1);
}

function viper(A: Art, d: View, fr: number): void {
  const at = layOf(d, A.n / 2 - 1, A.n - (d === 'e' ? 4 : 8)), main = hex('#8a8a4a'), dark = hex('#3e3a22');
  const wave = [0, 1, 1, 0, -1, -1];
  const body = Array.from({ length: 10 }, (_, i) => at(i - 5, wave[(i + fr * 2) % 6]));
  A.part(body, main);
  A.mark(body.filter((_, i) => i % 2 === 0), dark);
  const r = wave[(10 + fr * 2) % 6];
  A.part([at(5, r), at(6, r), at(5, r + (r > 0 ? -1 : 1))], main, 0);
  A.eye(...at(5, r));
}

/** A great snake from above: a heavy body in slow curves, narrowing to its tail, its head a wedge. `half`: how thick. */
function bigSnake(A: Art, d: View, fr: number, half: number, main: RGB, dark: RGB, pale: RGB): void {
  const at = layOf(d, 16, 16), bend = (f: number) => Math.round(4 * Math.sin((f + fr * 2.2) / 3.4) * Math.min(1, (14 - f) / 6));
  const body: Px[] = [], ring: Px[] = [], back: Px[] = [];
  for (let f = -13; f <= 9; f++) {
    const w = f < -10 ? 0 : f < -6 ? Math.min(1, half) : half, m = bend(f), next = bend(f + 1);
    // (The body follows its curve without gaps.)
    for (let r = Math.min(m, next) - w; r <= Math.max(m, next) + w; r++) {
      body.push(at(f, r));
      if (((f + 13) >> 1) % 3 === 0) ring.push(at(f, r));
    }
    if (((f + 13) >> 1) % 3 === 1) back.push(at(f, m));
  }
  A.part(body, main);
  A.mark(ring, dark);
  A.mark(back, pale);
  const h = bend(10), w = Math.max(1, half);
  A.part([...Array.from({ length: 2 * w + 1 }, (_, i) => at(10, h - w + i)), ...Array.from({ length: 2 * w + 1 }, (_, i) => at(11, h - w + i)), ...Array.from({ length: 2 * w - 1 }, (_, i) => at(12, h - w + 1 + i)), at(13, h)], main, 0);
  for (const side of [-1, 1]) A.eye(...at(11, h + side * w), [232, 200, 80]);
}

interface Lizard {
  /** Half its width at each place along it, from the snout (13) to the tail's tip (-14). */
  half: (f: number) => number;
  main: string;
  dark: string;
  pale: string;
  eyes?: RGB;
  /** Where its legs are along it (3 and -4 if left out), its eyes (8 along, 2 out), and its nostrils (12; null for none). */
  legs?: [number, number];
  eyeAt?: [number, number];
  nose?: number | null;
}

const CROCODILE: Lizard = { half: (f) => (f >= 13 ? 0 : f >= 10 ? 1 : f >= 4 ? 2 : f >= -4 ? 3 : f >= -8 ? 2 : f >= -12 ? 1 : 0), main: '#5c6c3a', dark: '#36421f', pale: '#a8a878', eyes: [220, 190, 80] };
const CAVE_LIZARD: Lizard = { half: (f) => (f >= 12 ? 1 : f >= 8 ? 2 : f >= 5 ? 3 : f >= -4 ? 4 : f >= -7 ? 3 : f >= -10 ? 2 : f >= -13 ? 1 : 0), main: '#d8d8cc', dark: '#b0b0a2', pale: '#f0f0e8' };
// Slim, a man's length: a coal's red with its heat showing down the spine (the marks' colour).
const BASILISK: Lizard = { half: (f) => (f >= 12 ? 1 : f >= 8 ? 3 : f >= 5 ? 3 : f >= -5 ? 5 : f >= -8 ? 3 : f >= -11 ? 2 : 1), main: '#6e7a52', dark: '#3e4830', pale: '#b0a878', eyes: [246, 240, 190], legs: [3, -4], eyeAt: [9, 2] };
const SALAMANDER: Lizard = { half: (f) => (f > 8 || f < -11 ? -1 : f >= -3 ? 1 : 0), main: '#c24a1e', dark: '#fcd050', pale: '#e8842c', eyes: [40, 20, 16], legs: [5, -2], eyeAt: [7, 1], nose: null };

function lizard(A: Art, d: View, fr: number, L: Lizard): void {
  const at = layOf(d, 16, 16), main = hex(L.main), dark = hex(L.dark), pale = hex(L.pale), half = L.half, belly = half(0);
  const sway = fr === 1 ? 1 : fr === 2 ? -1 : 0, [fore, hind] = L.legs ?? [3, -4], [eyeF, eyeR] = L.eyeAt ?? [8, 2];
  const bend = (f: number) => (f < -5 ? Math.round((sway * (-5 - f)) / 4) : 0);
  // (A basilisk has two more pairs of legs, stepping between the others.)
  if (L === BASILISK) for (const f of [1, -1]) for (const side of [-1, 1]) {
    const r = side * (belly + 1), st = f * side * sway;
    A.part([at(f - 1 + st, r), at(f - 1 + st, r + side)], main, 3);
  }
  for (const [f, side, step] of [[fore, -1, sway], [fore, 1, -sway], [hind, -1, -sway], [hind, 1, sway]]) {
    const r = side * (belly + 1);
    A.part([at(f + step, r), at(f + step, r + side), at(f + step - 1, r), at(f + step - 1, r + side), at(f + step + 1, r + 2 * side), at(f + step, r + 2 * side)], main, 2);
  }
  const body: Px[] = [], ridge: Px[] = [], flank: Px[] = [];
  for (let f = -14; f <= 13; f++) for (let r = -half(f); r <= half(f); r++) {
    body.push(at(f, r + bend(f)));
    if (f < 9 && (f & 1) === 0 && (r === 0 || Math.abs(r) === 2)) ridge.push(at(f, r + bend(f)));
    if (f > -5 && f < 4 && Math.abs(r) === belly) flank.push(at(f, r));
  }
  A.part(body, main);
  A.mark(ridge, dark);
  A.mark(flank, pale);
  if (L.eyes) for (const side of [-1, 1]) A.eye(...at(eyeF, side * eyeR), L.eyes);
  if (L.nose !== null) A.dot([at(L.nose ?? 12, -1), at(L.nose ?? 12, 1)], dark, 2);
}

/** A crab from above: a round shell, three legs a side stepping in turn, its claws before it. */
function crab(A: Art, d: View, fr: number): void {
  const at = layOf(d, A.n / 2 - 1, A.n - 5), shell = hex('#d8d0c0'), dark = hex('#a09480');
  for (const side of [-1, 1]) for (let i = -1; i <= 1; i++) if (fr === 0 || (i + fr + (side > 0 ? 1 : 0)) % 2 === 0) A.dot([at(i, side * 3)], dark, 2);
  const body = box(-1, -2, 1, 2).filter(([f, r]) => Math.abs(f) + Math.abs(r) < 3);
  A.part(body.map(([f, r]) => at(f, r)), shell);
  A.shift([at(-1, -1), at(-1, 0), at(-1, 1)], 1);
  for (const side of [-1, 1]) A.part([at(2, side * 2), at(3, side * (fr === 1 ? 2 : 1))], hex('#e8b89a'));
}

/** A beetle no bigger than a fist, its back alight (the light about it is laid on after: `halo`). */
function glowBeetle(A: Art, d: View, fr: number): void {
  const at = layOf(d, A.n / 2 - 1, A.n - 4);
  for (const side of [-1, 1]) A.dot([at(fr === 0 || (fr === 1) === side > 0 ? 0 : -1, side * 2)], hex('#3a3a2a'), 2);
  A.part([at(-1, -1), at(-1, 0), at(-1, 1), at(0, -1), at(0, 0), at(0, 1)], hex('#c8e07a'), 0);
  A.shift([at(-1, 0), at(0, 0)], 1);
  A.part([at(1, 0)], hex('#4a4a32'));
}

/** A digger as big as a cart, from above: wing-cases, six legs (the fore pair for digging), mandibles like scythes. */
function burrower(A: Art, d: View, fr: number): void {
  const at = layOf(d, 16, 16), shell = hex('#5a4430'), horn = hex('#d8c8a0'), step = fr === 1 ? 1 : fr === 2 ? -1 : 0;
  const lay = (pts: number[][]) => pts.map(([f, r]) => at(f, r));
  [[[5, 4], [8, 9]], [[0, 5], [0, 10]], [[-5, 5], [-8, 10]]].forEach(([a, b], k) => {
    for (const side of [-1, 1]) {
      const s = (k + (side > 0 ? 1 : 0)) % 2 ? step : -step;
      A.part(lay([...seg(a[0], a[1] * side, b[0] + s, b[1] * side), ...seg(a[0] - 1, a[1] * side, b[0] + s - 1, b[1] * side)]), hex('#3e2e20'));
      A.dot(lay([[b[0] + s, (b[1] + 1) * side], ...(k === 0 ? [[b[0] + s + 1, (b[1] + 1) * side]] : [])]), horn, 0);
    }
  });
  const belly = oval(-4, 0, 8, 6);
  A.part(lay(box(8, -3, 10, 3).filter(([f, r]) => !(f === 10 && Math.abs(r) === 3))), tone(shell, -0.2));
  A.part(lay(oval(5, 0, 3.5, 5)), tone(shell, 0.1));
  A.part(lay(belly), shell);
  A.shift(lay(belly.filter(([f, r]) => r === 0 || (Math.abs(r) === 3 && f < 2 && f > -10))), 2);
  A.shift(lay(belly.filter(([f, r]) => speck(f + 30, r + 30, 6))), -1);
  for (const side of [-1, 1]) A.part(lay([[11, 3 * side], [12, 3 * side], [13, 2 * side], [14, side]]), horn, 0);
}

/** A horror of the deep, from above: a mass with limbs writhing from it, mouths, and pale eyes never all open at once. */
function horror(A: Art, d: View, fr: number): void {
  const at = layOf(d, 16, 16), main = hex('#4a3c58'), lay = (pts: number[][]) => pts.map(([f, r]) => at(f, r));
  const limbs = [[[7, 3], [10, 7], [13, 10]], [[8, -3], [12, -6], [13, -5]], [[-2, 6], [-5, 10], [-9, 12]], [[-8, 1], [-12, 3], [-13, 7]], [[-6, -5], [-10, -8], [-9, -12]], [[2, -6], [5, -10], [9, -12]], [[2, 6], [3, 11], [0, 13]]];
  limbs.forEach(([a, b, c], i) => {
    const s = fr === 0 ? 0 : (i + fr) % 2 ? 1 : -1, tip = [c[0] + s, c[1] - s];
    A.part(lay([...seg(a[0], a[1], b[0], b[1]), ...seg(a[0], a[1] + 1, b[0], b[1] + 1), ...seg(b[0], b[1], tip[0], tip[1])]), tone(main, 0.12), 2);
    A.dot(lay([tip]), tone(main, 0.4), 1);
  });
  const mass = [...oval(0, 0, 9, 7.5), ...oval(5, -3, 5, 4), ...oval(-4, 4, 6, 5)];
  A.part(lay(mass), main);
  A.shift(lay(mass.filter(([f, r]) => speck(f + 30, r + 30, 4))), 1);
  for (const [f, r] of [[6, 0], [-3, 4]]) {
    A.dot(lay(box(f, r - 1, f + 1, r + 1)), MAW, 1);
    A.dot([at(f, r - 1), at(f + 1, r + 1)], FANG, 0);
  }
  [[3, -4], [1, 2], [-5, -1], [8, 3], [-2, -5], [4, 5], [-7, 5], [9, -4]].forEach(([f, r], i) => {
    if (fr === 0 ? i % 4 !== 3 : (i + fr) % 3 !== 0) A.eye(...at(f, r), [226, 220, 188]);
  });
}

/** A rock lurker: a hump of plated stone on stub feet, a mouth across its whole front. */
function lurker(A: Art, view: View, fr: number): void {
  const B = A.n - 2, mid = A.n / 2, stone = hex('#6e6860'), wide = view === 'e' ? 16 : 14, x0 = mid - wide / 2, x1 = x0 + wide - 1, top = B - 10;
  const hump = box(x0, top, x1, B - 1).filter(([x, y]) => ((x - (x0 + x1) / 2) / (wide / 2)) ** 2 + ((y - B + 0.5) / 10) ** 2 <= 1);
  for (const [x, lift] of [[x0 + 2, fr === 1], [x1 - 4, fr === 2]] as [number, boolean][]) if (!lift) A.part(row(B, x, x + 2), tone(stone, -0.25), 2);
  A.part(hump, stone);
  A.shift(hump.filter(([x, y]) => ((x - x0) % 5 === 4 && y > top) || (y === B - 5 && (x - x0) % 5 !== 4)), 2);
  A.shift(hump.filter(([x, y]) => speck(x, y, 6)), -1);
  A.mark(hump.filter(([x, y]) => speck(x + 11, y + 5, 13)), [150, 160, 110]);
  if (view === 'e') {
    A.dot(row(B - 3, x1 - 4, x1), MAW, 1);
    A.dot([[x1 - 3, B - 4], [x1 - 1, B - 4], [x1 - 2, B - 2], [x1, B - 2]], FANG, 0);
    A.eye(x1 - 3, B - 6, [220, 180, 80]);
  } else if (view === 's') {
    A.dot(box(x0 + 2, B - 4, x1 - 2, B - 3), MAW, 1);
    A.dot(box(x0 + 2, B - 4, x1 - 2, B - 3).filter(([x, y]) => (x + y) % 2 === 0), FANG, 0);
    for (const x of [x0 + 4, x1 - 4]) A.eye(x, B - 7, [220, 180, 80]);
  }
}

/** A leech, fat in the middle, looping along. */
function leech(A: Art, d: View, fr: number): void {
  const at = layOf(d, A.n / 2 - 1, A.n - (d === 'e' ? 4 : 8));
  const wave = [0, 1, 1, 0, -1, -1], r = (i: number) => wave[(i + fr * 2) % 6];
  const segs = Array.from({ length: 9 }, (_, i) => (i > 1 && i < 7 ? [at(i - 4, r(i)), at(i - 4, r(i) + 1)] : [at(i - 4, r(i))]));
  A.part(segs.flat(), hex('#3e3e2e'));
  A.mark(segs.filter((_, i) => i % 2 === 1).flat(), hex('#6a6848'));
  A.dot([at(4, r(8))], hex('#b89488'), 1);
}

function centipede(A: Art, d: View, fr: number): void {
  const at = layOf(d, A.n / 2 - 1, A.n - (d === 'e' ? 4 : 8)), main = hex('#9a522c'), dark = hex('#5e2e1a'), leg = hex('#d8a25c');
  const wave = [0, 0, 1, 1, 0, 0, -1, -1], r = (i: number) => wave[(i + fr * 3) % 8];
  // Its legs go in turn: every other pair shows in each frame.
  for (let i = 0; i < 12; i++) if ((i + fr) % 2 === 0) A.dot([at(i - 6, r(i) - 1), at(i - 6, r(i) + 1)], leg, 2);
  const body = Array.from({ length: 12 }, (_, i) => at(i - 6, r(i)));
  A.part(body, main);
  A.mark(body.filter((_, i) => i % 2 === 0), dark);
  A.part([at(6, r(11))], dark, 0);
  A.thin([at(7, r(11) - 1), at(7, r(11) + 1)], leg);
}

/** A great spider from above: eight legs bent at the knee about a small fore-body and a round belly. */
function spider(A: Art, d: View, fr: number): void {
  const at = layOf(d, 16, 16), main = hex('#3e3834'), legC = hex('#2e2a26'), step = fr === 1 ? 1 : fr === 2 ? -1 : 0;
  const base = [4, 3, 2, 1], knee = [[8, 5], [5, 8], [0, 9], [-3, 7]], foot = [[11, 9], [8, 12], [-2, 13], [-9, 11]];
  for (let k = 0; k < 4; k++) for (const side of [-1, 1]) {
    // Neighbouring legs, and the two of a pair, step in turn.
    const s = (k + (side > 0 ? 1 : 0)) % 2 ? step : -step;
    const pts = [...seg(base[k], 2, knee[k][0] + s, knee[k][1]), ...seg(knee[k][0] + s, knee[k][1], foot[k][0] + 2 * s, foot[k][1])];
    A.part(pts.map(([f, r]) => at(f, r * side)), legC, 1);
    A.dot([at(knee[k][0] + s, knee[k][1] * side)], hex('#6a5e52'), 1);
  }
  const belly = oval(-5, 0, 5.2, 4.4);
  A.part(belly.map(([f, r]) => at(f, r)), main);
  A.shift(belly.filter(([f, r]) => speck(f + 20, r + 20, 4)).map(([f, r]) => at(f, r)), 1);
  A.mark([[-4, 0], [-5, -1], [-5, 1], [-6, 0], [-7, -1], [-7, 1], [-8, 0]].map(([f, r]) => at(f, r)), hex('#9a2a22'));
  A.part(oval(3, 0, 3.2, 2.8).map(([f, r]) => at(f, r)), tone(main, 0.12));
  for (const side of [-1, 1]) {
    A.eye(...at(5, side), [214, 48, 40]);
    A.dot([at(6, side)], BONE, 0);
  }
}

// ---- Those that go on two legs: the dead, the cursed and the troll --------------------------------

type BipedExtra = 'hair' | 'gown' | 'leafhair' | 'horns' | 'goat' | 'gossamer' | 'candle' | 'beard' | 'hood' | 'claws' | 'jaw' | 'wolf' | 'fur' | 'warts' | 'nose' | 'fangs' | 'mail' | 'crown' | 'sword' | 'weed' | 'bones' | 'sockets' | 'rags' | 'loin' | 'sash' | 'roots' | 'clay' | 'reach' | 'cap' | 'faceless' | 'spear' | 'knife' | 'longears' | 'longnose' | 'bull' | 'axe' | 'rings' | 'construct' | 'blocks' | 'pebbles' | 'grain' | 'twigs' | 'bat' | 'antlers' | 'ribs' | 'skullface' | 'mossy' | 'crownleaf';

interface Biped {
  /** How tall its legs, trunk and head are, and how wide the trunk and the head from in front (even numbers). */
  legs: number;
  trunk: number;
  head: number;
  wide: number;
  headW: number;
  /** An arm's length, hand and all. */
  arm: number;
  /** A leg's thickness (2 if left out), and the gap between the legs. */
  limb?: number;
  gap?: number;
  /** How far the head hangs forward and down over the chest. */
  stoop?: number;
  c: string;
  cloth?: string;
  eye?: string;
  /** Its hair (a satyr's fleece, a faerie's wings), where it is painted. */
  hair?: string;
  extra?: BipedExtra[];
}

// A man of the figures, for scale: legs 3, trunk 5, head 5, wide 6, headW 6, arm 5.
const BIPEDS: Record<string, Biped> = {
  ghoul: { legs: 3, trunk: 5, head: 5, wide: 6, headW: 6, arm: 7, stoop: 2, c: '#7a8270', cloth: '#4e4a3c', eye: '#e8dc90', extra: ['claws', 'jaw', 'loin'] },
  werewolf: { legs: 4, trunk: 6, head: 5, wide: 8, headW: 6, arm: 8, stoop: 1, c: '#6a625a', eye: '#f0b840', extra: ['wolf', 'fur', 'claws'] },
  troll: { legs: 8, trunk: 11, head: 7, wide: 12, headW: 8, arm: 14, limb: 4, gap: 2, stoop: 1, c: '#6a7064', cloth: '#5a4630', extra: ['warts', 'nose', 'loin'] },
  // N59. The famine's own: bones under grey hide, a stag's antlers. The wood's: a skull with antlers on a trunk of bark. A crone in weed.
  wendigo: { legs: 8, trunk: 9, head: 6, wide: 8, headW: 6, arm: 14, limb: 3, gap: 2, stoop: 2, c: '#9a948a', cloth: '#4a4038', eye: '#bfe8ff', extra: ['antlers', 'ribs', 'claws', 'jaw', 'loin'] },
  leshen: { legs: 7, trunk: 11, head: 6, wide: 10, headW: 6, arm: 14, limb: 3, gap: 2, stoop: 1, c: '#5e5238', eye: '#ff9a3c', extra: ['antlers', 'skullface', 'grain', 'mossy', 'claws'] },
  bog_hag: { legs: 2, trunk: 5, head: 5, wide: 6, headW: 6, arm: 7, stoop: 2, c: '#7a8c52', cloth: '#4a4636', eye: '#f0e060', extra: ['longnose', 'weed', 'rags', 'claws'] },
  bugbear: { legs: 4, trunk: 6, head: 5, wide: 8, headW: 8, arm: 8, stoop: 1, c: '#a06a38', cloth: '#4e3a28', eye: '#f4d050', extra: ['longears', 'fur', 'fangs', 'loin', 'spear'] },
  treant: { legs: 7, trunk: 13, head: 6, wide: 12, headW: 10, arm: 15, limb: 4, gap: 2, stoop: 1, c: '#5a4a2e', eye: '#d8e86a', extra: ['construct', 'grain', 'mossy', 'crownleaf'] },
  // Not a monster: a great ape, its arms to the ground.
  gorilla: { legs: 4, trunk: 9, head: 6, wide: 12, headW: 8, arm: 11, limb: 4, gap: 2, stoop: 3, c: '#4a464c', eye: '#c89858', extra: ['fur'] },
  striga: { legs: 3, trunk: 5, head: 5, wide: 4, headW: 6, arm: 7, stoop: 2, c: '#b0a898', eye: '#d42a2a', extra: ['claws', 'fangs'] },
  // A vampire given over to the thirst: hairless and grey, long in the arm, great bat's ears, fangs past its chin.
  katakan: { legs: 4, trunk: 5, head: 5, wide: 6, headW: 6, arm: 9, stoop: 2, c: '#8c7c86', cloth: '#3c2c38', eye: '#ff4030', extra: ['bat', 'claws', 'loin'] },
  barrow_wight: { legs: 3, trunk: 5, head: 5, wide: 6, headW: 6, arm: 5, c: '#c0c6c4', cloth: '#5a6270', eye: '#8ce6ff', extra: ['mail', 'crown', 'sword'] },
  // N60, the fey. A dryad: bark for skin and a crown of leaves. The nymphs: hair to the waist, a gown of the wood's, the water's or the oasis's colours.
  dryad: { legs: 3, trunk: 5, head: 5, wide: 4, headW: 6, arm: 5, c: '#a07a50', cloth: '#5c7c38', eye: '#d8f07a', hair: '#6c9c3c', extra: ['grain', 'gown', 'leafhair'] },
  nymph_wood: { legs: 3, trunk: 5, head: 5, wide: 4, headW: 6, arm: 5, c: '#e0b48c', cloth: '#5a9a4a', hair: '#8a4a24', extra: ['gown', 'hair'] },
  nymph_water: { legs: 3, trunk: 5, head: 5, wide: 4, headW: 6, arm: 5, c: '#c4dce0', cloth: '#4a8cb4', eye: '#1c5c8c', hair: '#2c6c84', extra: ['gown', 'hair'] },
  nymph_oasis: { legs: 3, trunk: 5, head: 5, wide: 4, headW: 6, arm: 5, c: '#a8683c', cloth: '#e0b040', eye: '#8ce0d0', hair: '#281c24', extra: ['gown', 'hair'] },
  satyr: { legs: 4, trunk: 5, head: 5, wide: 6, headW: 6, arm: 5, c: '#c88c5c', hair: '#6a4228', extra: ['goat', 'horns', 'beard'] },
  brownie: { legs: 2, trunk: 4, head: 5, wide: 4, headW: 6, arm: 4, c: '#b07c4c', cloth: '#7a4c28', hair: '#5a3820', extra: ['gown', 'hood', 'beard'] },
  faerie: { legs: 4, trunk: 5, head: 5, wide: 4, headW: 6, arm: 5, c: '#f0dcd8', cloth: '#7c5cac', eye: '#6a3cc0', hair: '#f0d890', extra: ['gossamer', 'gown', 'hair'] },
  nixie: { legs: 2, trunk: 5, head: 5, wide: 4, headW: 6, arm: 6, stoop: 1, c: '#7cb494', cloth: '#2c5c4c', eye: '#f0f08c', hair: '#2c7048', extra: ['gown', 'hair', 'fangs', 'weed'] },
  boggart: { legs: 2, trunk: 4, head: 5, wide: 6, headW: 6, arm: 6, stoop: 2, c: '#5c5444', eye: '#f8d840', extra: ['fur', 'claws', 'longears', 'fangs'] },
  knocker: { legs: 2, trunk: 4, head: 5, wide: 6, headW: 6, arm: 4, c: '#a89c90', cloth: '#5c5048', hair: '#d8d4cc', extra: ['gown', 'beard', 'candle'] },
  lich: { legs: 2, trunk: 7, head: 5, wide: 7, headW: 6, arm: 6, c: '#d8ceb0', cloth: '#4a2f5a', eye: '#8cffc0', extra: ['crown', 'sockets', 'rags'] },
  drowned_dead: { legs: 3, trunk: 5, head: 5, wide: 8, headW: 6, arm: 5, stoop: 1, c: '#6a7a6a', cloth: '#3c4a44', eye: '#dce4cc', extra: ['weed', 'rags', 'reach'] },
  skeleton: { legs: 3, trunk: 5, head: 5, wide: 4, headW: 6, arm: 5, limb: 1, gap: 2, c: '#d8d0b8', cloth: '#6e5a48', extra: ['bones', 'sockets', 'loin', 'sash'] },
  risen_dead: { legs: 3, trunk: 5, head: 5, wide: 6, headW: 6, arm: 5, stoop: 1, c: '#b8b09a', cloth: '#857c68', extra: ['clay', 'roots', 'rags', 'sockets', 'reach'] },
  // A heap of fungus under a broad cap (its colour the cloth's), with no face.
  fungal_shambler: { legs: 2, trunk: 7, head: 4, wide: 8, headW: 10, arm: 6, stoop: 1, c: '#7a6a8a', cloth: '#93588a', extra: ['cap', 'warts', 'faceless'] },
  // The small folk of the sewers and caves: a dog's face and a tail (the wolf's), a sharpened stick; long ears and nose, a knife.
  kobold: { legs: 2, trunk: 4, head: 5, wide: 4, headW: 6, arm: 4, stoop: 1, c: '#96703c', cloth: '#5a4630', eye: '#f4d85a', extra: ['wolf', 'warts', 'loin', 'spear'] },
  goblin: { legs: 2, trunk: 4, head: 5, wide: 4, headW: 6, arm: 5, stoop: 1, c: '#6a8450', cloth: '#7a6248', eye: '#f0e060', extra: ['longears', 'longnose', 'rags', 'knife'] },
  // Taller than a door: a bull's head, rags of old mail (rags with their rings showing), an axe.
  minotaur: { legs: 5, trunk: 8, head: 7, wide: 10, headW: 8, arm: 9, limb: 3, gap: 2, stoop: 1, c: '#6e4c34', cloth: '#767a82', eye: '#f0b840', extra: ['bull', 'fur', 'rags', 'rings', 'axe'] },
  // Things made to walk (a brow and no mouth): stone blocks, packed earth, split logs.
  stone_golem: { legs: 6, trunk: 11, head: 5, wide: 14, headW: 6, arm: 13, limb: 4, gap: 2, stoop: 1, c: '#8c8680', eye: '#9ce0ff', extra: ['construct', 'blocks'] },
  clay_golem: { legs: 3, trunk: 6, head: 4, wide: 6, headW: 6, arm: 7, limb: 3, stoop: 1, c: '#8a6646', eye: '#f0c468', extra: ['construct', 'warts', 'roots', 'pebbles'] },
  wood_golem: { legs: 4, trunk: 5, head: 4, wide: 6, headW: 6, arm: 7, gap: 2, stoop: 1, c: '#8a6a48', eye: '#c4ec6a', extra: ['construct', 'grain', 'twigs'] },
};

type Weapon = 'sword' | 'spear' | 'knife' | 'axe';
const weaponOf = (X: Set<BipedExtra>): Weapon | null => (['sword', 'spear', 'knife', 'axe'] as Weapon[]).find((w) => X.has(w)) ?? null;
const WOOD: RGB = [208, 190, 148], HILT: RGB = [70, 52, 36], HAFT: RGB = [128, 96, 60];

const BONE: RGB = [226, 218, 196], FANG: RGB = [244, 240, 228], MAW: RGB = [64, 28, 30], STEEL: RGB = [196, 202, 210], GOLD: RGB = [200, 164, 72], IRON: RGB = [92, 96, 106];
const WEED: RGB = [46, 84, 52], CLAY: RGB = [110, 84, 56], ROOT: RGB = [86, 60, 38], GLOW: RGB = [200, 240, 255];
const MOSS: RGB = [112, 134, 72], PEBBLE: RGB = [160, 154, 144], CUT: RGB = [208, 172, 122], LEAF: RGB = [118, 156, 72];

/** What covers and marks a trunk (its pixels, from x0 to x1 and tt down to tb), the same from every side. */
function dress(A: Art, b: Biped, trunk: Px[], x0: number, x1: number, tt: number, tb: number, spine: number[]): void {
  const X = new Set(b.extra), cloth = hex(b.cloth ?? b.c);
  if (X.has('bones')) A.mark(trunk.filter(([x, y]) => (y - tt) % 2 === 1 && y < tb && !spine.includes(x)), [44, 40, 38]);
  if (X.has('fur')) A.shift(trunk.filter(([x, y]) => speck(x, y, 3)), 1);
  if (X.has('warts')) {
    A.shift(trunk.filter(([x, y]) => speck(x, y, 5)), 1);
    A.shift(trunk.filter(([x, y]) => speck(x + 3, y + 5, 9)), -1);
  }
  if (X.has('mail')) {
    A.mark(trunk, cloth);
    A.shift(trunk.filter(([x, y]) => (x + y) % 2 === 0), 1);
  }
  if (X.has('rags')) A.mark(trunk.filter(([x, y]) => !speck(x, y, 4)), cloth);
  if (X.has('rings')) A.shift(trunk.filter(([x, y]) => !speck(x, y, 4) && (x + y) % 2 === 0), 1);
  if (X.has('blocks')) {
    // Courses of blocks, their joints staggered, moss in some of them.
    const joints = trunk.filter(([x, y]) => (y - tt) % 4 === 3 || (x - x0 + (Math.floor((y - tt) / 4) % 2 ? 3 : 0)) % 6 === 5);
    A.shift(joints, 2);
    A.mark(joints.filter(([x, y]) => speck(x, y, 3)), MOSS);
  }
  if (X.has('gown')) {
    A.mark(trunk.filter(([, y]) => y > tt), cloth);
    A.part([...row(tb + 1, x0, x1), ...(b.legs > 2 ? row(tb + 2, x0 - 1, x1 + 1) : [])], cloth, 2);
  }
  if (X.has('goat')) {
    const fleece = hex(b.hair ?? b.c), low = [...trunk.filter(([, y]) => y >= tb - 1), ...row(tb + 1, x0, x1), ...row(tb + 2, x0, x1).filter(([x]) => Math.abs(x - (x0 + x1) / 2) > 0.6)];
    A.part(low, fleece, 1);
    A.shift(low.filter(([x, y]) => speck(x, y, 3)), 1);
  }
  if (X.has('ribs')) A.shift(trunk.filter(([, y]) => (y - tt) % 2 === 1 && y < tb - 2), 2);
  if (X.has('mossy')) A.mark(trunk.filter(([x, y]) => speck(x + 1, y + 6, 4)), MOSS);
  if (X.has('pebbles')) A.mark(trunk.filter(([x, y]) => speck(x + 4, y + 1, 6)), PEBBLE);
  if (X.has('grain')) A.shift(trunk.filter(([x]) => (x - x0) % 2 === 1), 1);
  if (X.has('loin')) A.mark(trunk.filter(([, y]) => y > tb - (b.trunk >= 10 ? 4 : 2)), cloth);
  if (X.has('sash')) A.mark(trunk.filter(([x, y]) => Math.abs(x - x0 - ((y - tt) * (x1 - x0)) / (tb - tt)) < 0.8), cloth);
  // A hem over the legs: whole for mail, in tatters otherwise.
  if (X.has('mail') || X.has('rags') || X.has('loin')) A.part(row(tb + 1, x0, x1).filter(([x]) => X.has('mail') || (x - x0) % 2 === 0), cloth, 2);
  if (X.has('roots')) A.mark([[x0 + 1, tt + 1], [x0 + 1, tt + 2], [x0 + 2, tt + 3], [x1 - 1, tt + 2], [x1, tt + 3]], ROOT);
  if (X.has('weed')) A.mark([...col(x0, tt, tt + 2), ...col(x1 - 1, tt + 1, tb), ...col(x0 + 2, tt + 2, tb)], WEED);
  if (X.has('cap')) A.mark(trunk.filter(([x, y]) => speck(x + 2, y + 7, 5)), cloth);
}

const SPORE: RGB = [226, 214, 200];

/** A head's skull from hx0 to hx1 and ht down to hb, with what lies on it. */
function skull(A: Art, b: Biped, hx0: number, hx1: number, ht: number, hb: number): void {
  const X = new Set(b.extra), big = b.head >= 7;
  if (X.has('cap')) {
    const cap = box(hx0, ht, hx1, hb).filter(([x, y]) => Math.min(x - hx0, hx1 - x) >= (y === ht ? 2 : y === ht + 1 ? 1 : 0));
    A.part(cap, hex(b.cloth ?? b.c));
    A.shift(row(hb, hx0 + 1, hx1 - 1), 1);
    A.mark(cap.filter(([x, y]) => y < hb && speck(x + 5, y + 9, 4)), SPORE);
    return;
  }
  const head = box(hx0, ht, hx1, hb).filter(([x, y]) => !((y === ht || (big && y === hb)) && (x === hx0 || x === hx1)));
  A.part(head, hex(b.c));
  if (X.has('fur')) A.shift(head.filter(([x, y]) => speck(x, y, 3)), 1);
  if (X.has('warts')) A.shift(head.filter(([x, y]) => speck(x, y, 5)), 1);
  if (X.has('clay')) A.mark([...row(ht, hx0, hx1), ...row(ht + 1, hx0, hx0 + 2)], CLAY);
  const mane = hex(b.hair ?? b.c);
  if (X.has('hair')) {
    A.mark(head.filter(([x, y]) => y <= ht + 1 || x === hx0 || x === hx1), mane);
    A.part([...col(hx0 - 1, ht + 1, hb + 2), ...col(hx1 + 1, ht + 1, hb + 2)], mane, 1);
  }
  if (X.has('leafhair')) {
    const leaves = [...row(ht - 1, hx0 + 1, hx1 - 1), ...row(ht, hx0 - 1, hx1 + 1), ...col(hx0 - 1, ht + 1, hb), ...col(hx1 + 1, ht + 1, hb), [hx0 - 2, ht + 1], [hx1 + 2, ht + 2], [hx0 + 2, ht - 2]] as Px[];
    A.part(leaves, mane, 0);
    A.shift(leaves.filter(([x, y]) => speck(x, y, 3)), 1);
    A.dot([[hx1 - 1, ht - 1], [hx0 - 1, ht + 2]], [236, 176, 200], 0);
  }
  if (X.has('hood')) A.mark(head.filter(([x, y]) => y <= ht + 1 || x === hx0 || x === hx1), hex(b.cloth ?? b.c));
  if (X.has('candle')) {
    A.mark([...row(ht, hx0, hx1), ...row(ht + 1, hx0, hx1)], hex(b.cloth ?? b.c));
    A.dot([[(hx0 + hx1 + 1) >> 1, ht - 1]], FANG, 0);
    A.dot([[(hx0 + hx1 + 1) >> 1, ht - 2]], [250, 190, 70], 0);
  }
  if (X.has('horns')) {
    A.mark([...row(ht, hx0, hx1), ...row(ht + 1, hx0, hx0 + 1)], mane);
    A.part([[hx0, ht - 1], [hx0 - 1, ht - 2], [hx1, ht - 1], [hx1 + 1, ht - 2]], BONE, 0);
  }
  if (X.has('crown')) {
    A.mark(row(ht, hx0, hx1), IRON);
    A.mark(row(ht + 1, hx0, hx1), GOLD);
  }
  if (X.has('weed')) A.mark([...col(hx0, ht + 1, hb), ...col(hx1 - 1, ht, ht + 2)], WEED);
  if (X.has('blocks')) A.mark([[hx0, ht + 1], [hx1 - 1, ht]], MOSS);
  if (X.has('skullface')) A.mark(head, BONE);
  // A stag's antlers, wide of the skull; a crown of leaves.
  if (X.has('antlers')) A.thin([[hx0, ht - 1], [hx0 - 1, ht - 2], [hx0 - 2, ht - 3], [hx0 - 2, ht - 4], [hx0 - 3, ht - 3], [hx0 - 1, ht - 4], [hx0 - 3, ht - 5], [hx1, ht - 1], [hx1 + 1, ht - 2], [hx1 + 2, ht - 3], [hx1 + 2, ht - 4], [hx1 + 3, ht - 3], [hx1 + 1, ht - 4], [hx1 + 3, ht - 5]], [206, 194, 160]);
  if (X.has('crownleaf')) {
    const cx = (hx0 + hx1) / 2, leaves = box(hx0 - 4, ht - 5, hx1 + 4, ht + 1).filter(([x, y]) => ((x - cx) / 8.5) ** 2 + ((y - ht + 1) / 4.6) ** 2 <= 1 && (y < ht || x < hx0 || x > hx1));
    A.part(leaves, [74, 104, 48]);
    A.shift(leaves.filter(([x, y]) => speck(x, y, 4)), -1);
    A.shift(leaves.filter(([x, y]) => speck(x + 5, y + 2, 5)), 1);
  }
  if (X.has('grain')) {
    // A log's cut end on top, its bark below.
    A.mark(row(ht, hx0 + 1, hx1 - 1), CUT);
    A.shift(head.filter(([x, y]) => y > ht && (x - hx0) % 2 === 1), 1);
  }
  if (X.has('twigs')) {
    A.thin([[hx0 + 1, ht - 1], [hx1 - 1, ht - 1], [hx1, ht - 2]], tone(hex(b.c), 0.2));
    A.thin([[hx0, ht - 2], [hx0 + 1, ht - 2], [hx1 + 1, ht - 2]], LEAF);
  }
}

/** A dragonfly's wings, spread behind the shoulders, seen from before or behind. */
function gossamer(A: Art, both: (p: Px[]) => Px[], x0: number, tt: number, fr: number): void {
  const up = fr === 1 ? 1 : 0, w = both([[x0 - 1, tt], [x0 - 2, tt - 1 - up], [x0 - 3, tt - 2 - up], [x0 - 4, tt - 3 - up], [x0 - 3, tt - 1 - up], [x0 - 4, tt - 2 - up], [x0 - 2, tt], [x0 - 3, tt], [x0 - 2, tt + 2], [x0 - 3, tt + 3], [x0 - 3, tt + 2], [x0 - 2, tt + 3]]);
  A.part(w, [176, 220, 236], 0);
  A.shift(w.filter(([x, y]) => (x + y) % 3 === 0), 1);
}

function bipedFront(A: Art, b: Biped, back: boolean, fr: number): void {
  const B = A.n - 2, mid = A.n / 2, X = new Set(b.extra), skin = hex(b.c), cloth = hex(b.cloth ?? b.c);
  const lw = b.limb ?? 2, aw = lw > 2 ? 3 : 1, gap = b.gap ?? 0, big = b.head >= 7;
  const x0 = mid - b.wide / 2, x1 = x0 + b.wide - 1, tb = B - b.legs, tt = tb - b.trunk + 1;
  const hx0 = mid - b.headW / 2, hx1 = hx0 + b.headW - 1, hb = tt - 2 + (b.stoop ?? 0), ht = hb - b.head + 1;
  const both = (pts: Px[]) => [...pts, ...across(pts, x0, x1)];

  if (X.has('gossamer') && !back) gossamer(A, both, x0, tt, fr);
  for (const [x, lift] of [[mid - gap / 2 - lw, fr === 1], [mid + gap / 2, fr === 2]] as [number, boolean][]) {
    const foot = B - (lift ? 1 : 0);
    A.part(box(x, tb + 1, x + lw - 1, foot), skin);
    A.dot(row(foot, x, x + lw - 1), skin, 3);
  }
  const weapon = weaponOf(X), armed = weapon ? (back ? -1 : 1) : 0;
  for (const [side, up] of [[-1, fr === 1], [1, fr === 2]] as [number, boolean][]) {
    const ax = side < 0 ? x0 - aw : x1 + 1, end = tt + b.arm - 1 - (up ? 1 : 0);
    A.part(box(ax, tt, ax + aw - 1, end - 1), X.has('mail') ? cloth : skin);
    A.part(row(end, ax, ax + aw - 1), skin, 2);
    if (X.has('blocks')) A.shift(row(tt + (b.arm >> 1), ax, ax + aw - 1), 2);
    // A made thing's arms hang clear of it: a shadow down the side nearest the trunk.
    if (X.has('construct') && aw > 1) A.shift(col(side < 0 ? ax + aw - 1 : ax, tt + 1, end), 1);
    if (X.has('claws')) A.dot([[ax, end + 1], ...(aw > 1 ? [[ax + aw - 1, end + 1] as Px] : [])], BONE, 0);
    if (side === armed) {
      const sx = side > 0 ? ax + aw : ax - 1;
      if (weapon === 'sword') {
        A.part(col(sx, end - 6, end - 1), STEEL, 0);
        A.dot([[sx, end]], GOLD, 2);
      } else if (weapon === 'spear') {
        A.part(col(sx, end - 6, end + 1), WOOD);
        A.dot([[sx, end - 7]], BONE, 0);
      } else if (weapon === 'axe') {
        // Upright beside it, the blade outward at the shoulder, a notch in its edge.
        A.part(col(sx, end - 10, end + 1), HAFT);
        A.part([...col(sx + side, end - 10, end - 7), ...col(sx + 2 * side, end - 10, end - 7).filter(([, y]) => y !== end - 8)], STEEL, 0);
      } else {
        A.part(col(sx, end - 2, end - 1), STEEL, 0);
        A.dot([[sx, end]], HILT, 2);
      }
    }
  }
  const trunk = rbox(x0, tt, x1, tb, b.wide >= 8 ? 1 : 0);
  A.part(trunk, skin);
  dress(A, b, trunk, x0, x1, tt, tb, [mid - 1, mid]);
  if (back && X.has('wolf')) A.part(col(mid - 1, tb - 1, tb + 2), tone(skin, -0.2), 2);
  if (back && X.has('bull')) {
    A.part(col(mid - 1, tb - 1, tb + 3), tone(skin, -0.2), 2);
    A.dot([[mid - 1, tb + 4]], INK, 1);
  }
  skull(A, b, hx0, hx1, ht, hb);
  if (X.has('wolf')) A.part(both([[hx0 + 1, ht - 1]]), skin);
  if (X.has('bull')) {
    A.part(both([[hx0 - 1, ht + 1], [hx0 - 2, ht + 1], [hx0 - 3, ht], [hx0 - 3, ht - 1]]), BONE);
    A.part(both([[hx0 - 2, ht - 2]]), BONE, 2);
  }
  const eyeY = ht + (b.head >> 1), eyeX = hx0 + (big ? 2 : 1);
  if (X.has('longears')) A.part(both([[hx0 - 1, eyeY - 1], [hx0 - 2, eyeY - 2]]), skin);
  if (X.has('bat')) {
    // Ears as tall as its head, dark within.
    A.part(both([[hx0 - 1, ht + 2], [hx0 - 1, ht + 1], [hx0 - 2, ht + 1], [hx0 - 2, ht], [hx0 - 2, ht - 1], [hx0 - 1, ht], [hx0 - 2, ht - 2]]), skin);
    if (!back) A.dot(both([[hx0 - 1, ht + 1], [hx0 - 2, ht]]), tone(MAW, 0.25), 1);
  }
  if (back && (X.has('hair') || X.has('hood'))) A.part(box(hx0, ht + 1, hx1, hb + (X.has('hair') ? 3 : 0)), hex((X.has('hair') ? b.hair : b.cloth) ?? b.c), 1);
  if (back && X.has('gossamer')) gossamer(A, both, x0, tt, fr);
  if (back || X.has('faceless')) return;

  if (X.has('bull')) {
    A.part(box(mid - 2, hb - 2, mid + 1, hb), tone(skin, 0.3), 0);
    A.dot([[mid - 2, hb - 1], [mid + 1, hb - 1]], MAW, 1);
  } else if (X.has('wolf')) {
    A.part(box(mid - 1, eyeY + 1, mid, hb), tone(skin, 0.3), 0);
    A.dot(row(hb, mid - 1, mid), INK, 1);
  } else if (X.has('bat')) {
    A.dot([[mid - 1, eyeY + 1], [mid, eyeY + 1]], MAW, 1);
    A.dot(row(hb, hx0 + 1, hx1 - 1), MAW, 1);
    A.dot(both([[hx0 + 1, hb], [hx0 + 1, hb + 1]]), FANG, 0);
  } else if (X.has('nose')) {
    A.dot(row(hb - 1, hx0 + 2, hx1 - 2), MAW, 1);
    A.dot([[hx0 + 2, hb - 2], [hx1 - 2, hb - 2]], BONE, 0);
    A.part(box(mid - 1, eyeY, mid, eyeY + 1), tone(skin, 0.15), 0);
  } else if (X.has('jaw')) {
    A.dot(row(hb, hx0 + 1, hx1 - 1), MAW, 1);
    A.part(row(hb + 1, hx0 + 1, hx1 - 1), skin, 2);
  } else if (X.has('fangs')) {
    A.dot(row(hb, mid - 1, mid), MAW, 1);
    A.dot([[mid - 2, hb], [mid + 1, hb], [mid - 2, hb + 1], [mid + 1, hb + 1]], FANG, 0);
  } else if (X.has('longnose')) {
    A.dot(row(hb, hx0 + 1, hx1 - 1), MAW, 1);
    A.dot([[hx0 + 1, hb], [hx1 - 1, hb]], BONE, 0);
    A.part(box(mid - 1, eyeY, mid, eyeY + 1), tone(skin, 0.2), 0);
  } else if (X.has('construct')) A.shift(row(eyeY - 1, hx0 + 1, hx1 - 1), 1);
  else if (X.has('sockets')) A.shift(row(hb, hx0 + 1, hx1 - 1).filter(([x]) => (x - hx0) % 2 === 1), 2);
  else A.shift(row(hb, mid - 1, mid), 2);
  if (X.has('beard')) A.part([...row(hb, hx0 + 1, hx1 - 1), ...row(hb + 1, mid - 1, mid)], hex(b.hair ?? b.c), 1);
  for (const [x, y] of both([[eyeX, eyeY]])) A.eye(x, y, b.eye ? hex(b.eye) : X.has('sockets') ? INK : eyeOn(skin));
}

function bipedSide(A: Art, b: Biped, fr: number): void {
  const B = A.n - 2, mid = A.n / 2, X = new Set(b.extra), skin = hex(b.c), sleeve = X.has('mail') ? hex(b.cloth ?? b.c) : skin;
  const lw = b.limb ?? 2, aw = Math.min(lw, 3), stoop = b.stoop ?? 0;
  const sw = Math.round(b.wide * 0.65), sx0 = Math.round(mid - sw / 2), sx1 = sx0 + sw - 1, tb = B - b.legs, tt = tb - b.trunk + 1;
  const hx0 = mid - b.headW / 2 + Math.min(stoop, 2), hx1 = hx0 + b.headW - 1, hb = tt - 2 + stoop, ht = hb - b.head + 1;

  const lx = Math.round(mid - lw / 2), step = b.legs >= 5 ? 3 : 2;
  const leg = (swing: number, far: boolean) => {
    const pts: Px[] = [];
    for (let y = tb + 1; y < B; y++) for (let i = 0; i < lw; i++) pts.push([lx + i + Math.round((swing * (y - tb)) / b.legs), y]);
    A.part(pts, skin, far ? 2 : 1);
    A.part(row(B, lx + swing, lx + swing + lw), skin, far ? 3 : 2);
  };
  if (X.has('wolf')) A.part([[sx0 - 1, tb - 1], [sx0 - 2, tb], [sx0 - 2, tb + 1], [sx0 - 3, tb + 2]], tone(skin, -0.2), 2);
  if (X.has('bull')) {
    A.part([[sx0 - 1, tb - 1], [sx0 - 2, tb], [sx0 - 2, tb + 1], [sx0 - 2, tb + 2]], tone(skin, -0.2), 2);
    A.dot([[sx0 - 2, tb + 3]], INK, 1);
  }
  if (fr === 0) leg(0, false);
  else {
    leg(fr === 1 ? -step : step, true);
    leg(fr === 1 ? step : -step, false);
  }
  if (X.has('gossamer')) A.part([[sx0 - 1, tt], [sx0 - 2, tt - 1], [sx0 - 3, tt - 2], [sx0 - 4, tt - 3 - (fr === 1 ? 1 : 0)], [sx0 - 3, tt - 1], [sx0 - 2, tt], [sx0 - 2, tt + 2], [sx0 - 3, tt + 3]], [176, 220, 236], 0);
  // The stooped lean forward from the shoulders.
  const trunk = box(sx0, tt, sx1, tb).map(([x, y]) => [x + (stoop && y < tt + 2 ? 1 : 0), y] as Px);
  A.part(trunk, skin);
  dress(A, b, trunk, sx0, sx1, tt, tb, [sx0]);

  const ax = Math.round(mid - aw / 2), end = tt + b.arm - 1, weapon = weaponOf(X);
  if (weapon) {
    // The forearm held out before it: a blade upright in the fist, a spear or an axe levelled.
    const gx = sx1 + 2, hy = tt + Math.min(3, b.arm - 2), thick = aw > 2 ? 1 : 0;
    A.part([...box(ax, tt, ax + aw - 1, hy - 1), ...box(ax, hy - thick, gx - 1, hy)], sleeve);
    A.part(col(gx, hy - thick, hy), skin, 2);
    if (weapon === 'spear') {
      A.part(row(hy, gx + 1, gx + 2), WOOD, 0);
      A.dot([[gx + 3, hy]], BONE, 0);
    } else if (weapon === 'axe') {
      A.part(row(hy, gx + 1, gx + 4), HAFT);
      A.part([...box(gx + 3, hy + 1, gx + 5, hy + 2), ...row(hy + 3, gx + 2, gx + 6).filter(([x]) => x !== gx + 4)], STEEL, 0);
    } else if (weapon === 'sword') {
      A.part(col(gx, hy - 6, hy - 2), STEEL, 0);
      A.dot([[gx - 1, hy - 1], [gx, hy - 1], [gx + 1, hy - 1]], GOLD, 2);
    } else if (weapon === 'knife') A.part(col(gx, hy - 2, hy - 1), STEEL, 0);
  } else if (X.has('reach')) {
    const y = tt + 1 + (fr === 2 ? 1 : 0);
    A.part(row(y, sx1, sx1 + b.arm - 2), skin);
    A.part([[sx1 + b.arm - 1, y + (fr === 1 ? 1 : 0)]], skin, 2);
  } else {
    const swing = fr === 0 ? 0 : (fr === 1 ? 1 : -1) * (b.arm >= 10 ? 4 : 2), pts: Px[] = [];
    for (let i = 0; i < b.arm - 1; i++) for (let j = 0; j < aw; j++) pts.push([ax + j + Math.round((swing * i) / b.arm), tt + i]);
    A.part(pts, sleeve);
    if (X.has('blocks')) A.shift(pts.filter(([, y]) => y === tt + (b.arm >> 1)), 2);
    A.part(row(end, ax + swing, ax + swing + aw - 1), skin, 2);
    if (X.has('claws')) A.dot([[ax + swing + aw - 1, end + 1]], BONE, 0);
  }

  skull(A, b, hx0, hx1, ht, hb);
  if (X.has('faceless')) {
    // Spores trailing behind it.
    A.thin([[sx0 - 2, tb], [sx0 - 3, tb - 2], [sx0 - 2, B]], SPORE);
    return;
  }
  const eyeY = ht + (b.head >> 1);
  if (X.has('hair')) A.part(box(hx0 - 1, ht + 1, hx0 + 1, hb + 3), hex(b.hair ?? b.c), 1);
  if (X.has('hood')) A.part(box(hx0, ht + 1, hx0 + 1, hb), hex(b.cloth ?? b.c), 1);
  if (X.has('beard')) A.part([[hx1 - 2, hb], [hx1 - 1, hb], [hx1, hb], [hx1 - 1, hb + 1]], hex(b.hair ?? b.c), 1);
  if (X.has('longears')) A.part([[hx0, eyeY - 1], [hx0 - 1, eyeY - 2], [hx0 - 2, eyeY - 3]], tone(skin, -0.1));
  if (X.has('bull')) {
    A.part(box(hx1 + 1, eyeY, hx1 + 2, hb - 1), tone(skin, 0.3));
    A.dot([[hx1 + 2, eyeY + 1]], MAW, 1);
    A.part([[hx0 + 3, ht - 1], [hx0 + 4, ht - 2], [hx0 + 5, ht - 2]], BONE);
    A.part([[hx0 + 6, ht - 3]], BONE, 2);
  } else if (X.has('wolf')) {
    A.part([[hx0 + 1, ht - 1]], skin);
    A.part([[hx0 + 3, ht - 1]], skin, 2);
    A.part(box(hx1 + 1, eyeY + 1, hx1 + 2, hb), skin);
    A.dot([[hx1 + 2, eyeY + 1]], INK, 1);
  } else if (X.has('nose')) {
    A.part(box(hx1 + 1, eyeY, hx1 + 2, eyeY + 2), tone(skin, 0.15));
    A.dot(row(hb - 1, hx1 - 2, hx1), MAW, 1);
    A.dot([[hx1, hb - 2]], BONE, 0);
  } else if (X.has('longnose')) {
    A.part([[hx1 + 1, eyeY], [hx1 + 1, eyeY + 1], [hx1 + 2, eyeY + 1]], tone(skin, 0.2));
    A.dot([[hx1 - 1, hb], [hx1, hb]], MAW, 1);
  } else if (X.has('bat')) {
    A.part([[hx0 + 1, ht - 1], [hx0, ht - 1], [hx0, ht - 2], [hx0 - 1, ht - 2], [hx0 - 1, ht - 3], [hx0 + 1, ht]], skin);
    A.dot([[hx0, ht - 1]], tone(MAW, 0.25), 1);
    A.part([[hx1 + 1, eyeY + 1]], skin, 2);
    A.dot(row(hb, hx1 - 2, hx1), MAW, 1);
    A.dot([[hx1, hb], [hx1, hb + 1]], FANG, 0);
  } else if (X.has('construct')) {
    A.shift(row(eyeY - 1, hx1 - 2, hx1), 1);
  } else {
    A.part([[hx1 + 1, eyeY + 1]], skin);
    if (X.has('jaw')) {
      A.dot([[hx1 - 1, hb], [hx1, hb]], MAW, 1);
      A.part(row(hb + 1, hx1 - 1, hx1 + 1), skin, 2);
    } else if (X.has('fangs')) {
      A.dot([[hx1, hb]], MAW, 1);
      A.dot([[hx1, hb + 1]], FANG, 0);
    } else if (X.has('sockets')) A.shift([[hx1, hb], [hx1 - 2, hb]], 2);
    else A.shift([[hx1, hb]], 2);
  }
  A.eye(hx1 - 1, eyeY, b.eye ? hex(b.eye) : X.has('sockets') ? INK : eyeOn(skin));
}

/** A wraith: a hooded shape that ends in wisps above the ground, cold light for eyes. */
function wraith(A: Art, view: View, fr: number): void {
  const robe = hex('#9aa8c0'), deep = hex('#3e4860'), up = fr === 1 ? 1 : 0;
  const P = (pts: Px[]): Px[] => pts.map(([x, y]) => [x + A.n / 2 - 8, y + A.n - 16 - up]);
  const wisps = (xs: number[][]) => xs[fr].map((x) => [x, 14] as Px);
  const hood = (x0: number) => box(x0, 2, x0 + 5, 6).filter(([x, y]) => !(y === 2 && (x === x0 || x === x0 + 5)));
  if (view === 'e') {
    A.part(P([...box(5, 7, 9, 11), ...row(12, 4, 9), ...row(13, 3, 8), ...wisps([[2, 4, 6], [3, 5, 7], [2, 5, 6]])]), robe);
    A.part(P([...row(8, 10, 12), ...row(9, 10, 11)]), robe);
    A.dot(P([[13, 8]]), tone(robe, 0.4), 0);
    A.part(P(hood(5)), robe);
    A.dot(P(box(9, 4, 10, 6)), deep, 2);
    A.eye(...P([[9, 5]])[0], GLOW);
    return;
  }
  A.part(P([...col(3, 8, 11), ...col(12, 8, 11)]), robe, 2);
  A.part(P([...box(4, 7, 11, 12), ...row(13, 5, 10), ...wisps([[5, 7, 10], [6, 8, 10], [5, 8, 9]])]), robe);
  A.part(P(hood(5)), robe);
  if (view === 'n') {
    A.shift(P(col(8, 3, 12)), 1);
    return;
  }
  A.dot(P(box(6, 4, 9, 6)), deep, 2);
  for (const x of [6, 9]) A.eye(...P([[x, 5]])[0], GLOW);
}

/** A banshee: grave-clothes ending in wisps, hair adrift about a white face, the mouth a black hole. */
function banshee(A: Art, view: View, fr: number): void {
  const gown = hex('#8fa8a8'), hair = hex('#3c4a56'), face = hex('#eef4ea'), up = fr === 2 ? 1 : 0;
  const P = (pts: Px[]): Px[] => pts.map(([x, y]) => [x + A.n / 2 - 8, y + A.n - 16 - up]);
  const wisps = [[4, 7, 10], [5, 8, 11], [4, 6, 9]][fr].map((x) => [x, 14] as Px), drift = fr === 1 ? 1 : 0;
  A.part(P([...box(5, 7, 10, 11), ...row(12, 4, 11), ...row(13, 5, 10), ...wisps]), gown);
  if (view === 'e') {
    A.part(P([...row(8, 10, 13), [13, 7]]), gown);
    A.part(P([...box(4, 2, 7, 5), ...row(6, 3 - drift, 5), ...row(7, 2 - drift, 4), [2 - drift, 8]]), hair);
    A.part(P(box(7, 3, 10, 6)), face, 0);
    A.dot(P([[10, 5], [10, 6]]), MAW, 2);
    A.eye(...P([[9, 4]])[0], GLOW);
    return;
  }
  A.part(P([...col(3, 7, 10), ...col(12, 7, 10)]), gown, 2);
  A.part(P([...box(5, 1, 10, 6), ...col(4, 3, 8 + drift), ...col(11, 3, 9 - drift), [3 - drift, 9], [12 + drift, 9]]), hair);
  if (view === 'n') return;
  A.part(P(box(6, 3, 9, 6)), face, 0);
  A.dot(P(box(7, 5, 8, 6)), MAW, 2);
  for (const x of [6, 9]) A.eye(...P([[x, 4]])[0], GLOW);
}

/** A pixie: hardly more than wings and a spark of colour, in the air. */
function pixie(A: Art, view: View, fr: number): void {
  const mid = A.n / 2, y = A.n - 10 - (fr === 1 ? 1 : 0), wing: RGB = [240, 214, 150], up = fr === 2 ? 1 : 0;
  const near: Px[] = [[mid - 2, y + 1], [mid - 3, y - up], [mid - 4, y - 1 - up], [mid - 3, y - 1 - up], [mid - 3, y + 2], [mid - 2, y + 2]];
  A.part(view === 'e' ? near : [...near, ...near.map(([x, z]) => [2 * mid - 1 - x, z] as Px)], wing, 0);
  A.part(box(mid - 1, y - 2, mid, y - 1), hex('#f0c8a0'), 0);
  A.mark(row(y - 2, mid - 1, mid), hex('#c0503c'));
  A.part(box(mid - 1, y, mid, y + 2), hex('#5a9a4a'), 1);
  A.dot([[mid - 1, y + 3], ...(fr ? [] : [[mid, y + 3] as Px])], hex('#f0c8a0'), 2);
}

/** A will-o'-the-wisp: a small pale flame, leaning as it goes. */
function wisp(A: Art, view: View, fr: number): void {
  const mid = A.n / 2, y = A.n - 9 - (fr === 1 ? 1 : 0), lean = view === 'e' ? -1 : 0, c = hex('#a8f0c8');
  A.part([...box(mid - 2, y, mid + 1, y + 2), ...row(y + 3, mid - 1, mid), ...row(y - 1, mid - 1 + lean, mid + lean), [mid - 1 + lean + (fr === 2 ? 1 : 0), y - 2], [mid - 1 + lean * 2 + (fr === 2 ? 1 : 0), y - 3]], c, 0);
  A.dot(box(mid - 1, y + 1, mid, y + 2), [250, 255, 246], 0);
}

/** A centaur: a horse, and a man from where its neck would be, a bow on his back. */
function centaur(A: Art, d: View, fr: number): void {
  const coat = hex('#7a5030'), skin = hex('#c08a60'), hair = hex('#33221a'), mid = A.n / 2, B = A.n - 2, bowWood = hex('#c8a064');
  if (d === 'e') {
    const x0 = mid - 8, st = fr === 1 ? 1 : fr === 2 ? -1 : 0;
    A.part([[x0 - 1, B - 10], [x0 - 2, B - 9], ...col(x0 - 3, B - 9, B - 4), ...col(x0 - 2, B - 8, B - 5)], hair, 1);
    for (const [x, k] of [[x0 + 2, -st], [x0 + 11, st]] as [number, number][]) A.part([...col(x + k, B - 5, B), ...col(x + 1 + k, B - 5, B)], coat, 3);
    for (const [x, k] of [[x0, st], [x0 + 9, -st]] as [number, number][]) {
      A.part([...box(x, B - 5, x + 1, B - 3), ...box(x + k, B - 2, x + 1 + k, B)], coat, 1);
      A.dot(row(B, x + k, x + 1 + k), INK, 1);
    }
    A.part(rbox(x0, B - 11, x0 + 13, B - 5, 1), coat);
    const tx = x0 + 10;
    A.part([[tx - 2, B - 20], [tx - 3, B - 19], ...col(tx - 4, B - 18, B - 13), [tx - 3, B - 12]], bowWood, 0);
    A.part(box(tx - 1, B - 17, tx + 2, B - 10), skin);
    A.part([...col(tx, B - 16, B - 12), [tx + 1, B - 12], [tx + 2, B - 12]], skin, 2);
    A.part(rbox(tx - 1, B - 23, tx + 4, B - 18, 1), skin);
    A.part([...row(B - 23, tx, tx + 3), ...box(tx - 1, B - 22, tx, B - 17)], hair, 1);
    A.part([[tx + 3, B - 18], [tx + 4, B - 18], [tx + 3, B - 17]], hair, 1);
    A.eye(tx + 3, B - 20, eyeOn(skin));
    return;
  }
  const back = d === 'n', lift = (k: number) => (fr === k ? 1 : 0);
  for (const [x, k] of [[mid - 4, 1], [mid + 2, 2]] as [number, number][]) {
    A.part(box(x, B - 6, x + 1, B - lift(k)), coat, 1);
    A.dot(row(B - lift(k), x, x + 1), INK, 1);
  }
  A.part(rbox(mid - 4, B - 12, mid + 3, B - 5, 1), coat);
  if (back) A.part(box(mid - 1, B - 11, mid, B - 3), hair, 1);
  A.part(box(mid - 3, B - 17, mid + 2, B - 11), skin);
  A.part([...col(mid - 4, B - 17, B - 12), ...col(mid + 3, B - 17, B - 12)], skin, 2);
  A.part(rbox(mid - 3, B - 23, mid + 2, B - 18, 1), skin);
  A.part([...row(B - 23, mid - 2, mid + 1), ...row(B - 22, mid - 3, mid + 2), ...col(mid - 3, B - 21, B - 17), ...col(mid + 2, B - 21, B - 17)], hair, 1);
  if (back) {
    A.part(box(mid - 3, B - 22, mid + 2, B - 17), hair, 1);
    A.part([[mid + 3, B - 19], [mid + 4, B - 18], ...col(mid + 5, B - 17, B - 13), [mid + 4, B - 12]], bowWood, 0);
    return;
  }
  A.part([...row(B - 18, mid - 2, mid + 1), ...row(B - 17, mid - 1, mid)], hair, 1);
  for (const x of [mid - 2, mid + 1]) A.eye(x, B - 20, eyeOn(skin));
}

/** A slime: a heap of jelly with a gleam on it and things half-eaten within, spreading and gathering as it goes. */
function slime(A: Art, view: View, fr: number): void {
  const c = hex('#7aa84a'), mid = A.n / 2, B = A.n - 2, w = fr === 1 ? 6.4 : fr === 2 ? 5 : 5.8, h = fr === 1 ? 6 : fr === 2 ? 9 : 7.5, lean = view === 'e' ? 0.6 : 0;
  const heap: Px[] = [];
  for (let y = 0; y <= h; y++) for (let x = -7; x <= 7; x++) if (((x - lean * y * 0.3) / w) ** 2 + (y / h) ** 2 <= 1) heap.push([Math.floor(mid + x), B - y]);
  A.part(heap, c);
  A.shift(heap.filter(([x, y]) => speck(x, y, 6)), 1);
  A.dot([[mid - 2, B - Math.round(h * 0.7)], [mid - 1, B - Math.round(h * 0.7)], [mid - 3, B - Math.round(h * 0.5)]], [214, 240, 170], 0);
  A.dot([[mid + 1, B - 2], [mid + 2, B - 2], [mid + 1, B - 3]], BONE, 1);
  A.dot([[mid - 3, B - 2], [mid - 2, B - 1]], [70, 96, 44], 2);
}

/** A griffon's wings: folded along its back, or spread and beating. */
function wings(A: Art, d: View, fr: number, flying: boolean): void {
  const c = hex('#7a5a34'), tip = hex('#4a3420'), mid = A.n / 2, lift = [0, -3, 3][fr];
  const both = (pts: Px[]): Px[] => [...pts, ...pts.map(([x, y]) => [A.n - 1 - x, y] as Px)];
  if (d === 'e') {
    const top = A.n - 14, fold: Px[] = [];
    if (flying) for (let i = 0; i < 9; i++) for (let j = 0; j < 4 - (i >> 2); j++) fold.push([mid - 3 - (i >> 1) + j * 2, top - i + (lift > 0 ? i * 2 : 0)], [mid - 2 - (i >> 1) + j * 2, top - i + (lift > 0 ? i * 2 : 0)]);
    else for (let i = 0; i < 10; i++) for (let j = 0; j < 4 - (i >> 2); j++) fold.push([mid + 2 - i, top + j + (i >> 2)]);
    A.part(fold, c, 0);
    A.shift(fold.filter(([x]) => x % 2 === 0), 1);
    A.mark(fold.filter(([x, y]) => (flying ? y < top - 6 || y > top + 7 : x < mid - 5)), tip);
    return;
  }
  const y0 = A.n - 15, pts: Px[] = [];
  if (flying) for (let i = 0; i < 9; i++) for (let j = 0; j < 5 - (i >> 1); j++) pts.push([mid - 5 - i, y0 + j + Math.round((lift * i) / 6)]);
  else for (let i = 0; i < 3; i++) for (let j = 0; j < 9 - i * 2; j++) pts.push([mid - 5 - i, y0 + i + j]);
  A.part(both(pts), c);
  A.mark(both(pts.filter(([x, y]) => (flying ? x < mid - 11 : y > y0 + 5))), tip);
}

/** Thins a picture to a ghost's: seen through, more so toward the ground, its eyes still bright. */
function ghostly(s: Sprite): Sprite {
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const a = s.alpha(x, y), c = s.get(x, y);
    if (a && !c.every((v, k) => v === GLOW[k])) s.set(x, y, c, Math.round(a * (y >= s.h - 4 ? 0.5 : y >= s.h - 6 ? 0.68 : 0.82)));
  }
  return s;
}

/** A soft light about a picture, on the empty pixels nearest it. */
function halo(s: Sprite, c: RGB): Sprite {
  const lit: Px[] = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (s.alpha(x, y) === 255) lit.push([x, y]);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    if (s.alpha(x, y)) continue;
    const d = Math.min(...lit.map(([a, b]) => Math.hypot(a - x, b - y)));
    if (d < 2.9) s.set(x, y, c, d < 1.5 ? 84 : d < 2.3 ? 48 : 22);
  }
  return s;
}

// ---- Every species -------------------------------------------------------------------------------

const LYING = new Set(['python', 'great_serpent', 'crocodile', 'cave_lizard', 'giant_spider', 'fire_salamander', 'umber_burrower', 'deep_horror', 'basilisk']);
/** Those that give light, and its colour. */
const GLOWS: Record<string, RGB> = { glow_beetle: [200, 232, 120], pixie: [250, 220, 140], will_o_wisp: [150, 240, 200], fire_salamander: [244, 150, 50] };

/** Whether its pictures lie centred on the tile (those seen from above) rather than standing on it. */
export const animalLies = (id: string): boolean => LYING.has(id);

function mirror(s: Sprite): Sprite {
  const out = new Sprite(s.w, s.h);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) out.set(s.w - 1 - x, y, s.get(x, y), s.alpha(x, y));
  return out;
}

/** One picture on a canvas n pixels square, or null for a species with no art here. */
function paint(id: string, d: View, fr: number, flying: boolean, n: number): Art | null {
  const size = SPECIES_BY_ID.get(id)?.size, A = new Art(n, size === 'large' || size === 'huge');
  const q = QUADS[id], b = BIRDS[id], two = BIPEDS[id];
  if (q) {
    if (d === 'e') quadSide(A, q, fr);
    else quadFront(A, q, d === 'n', fr);
    if (id === 'griffon') wings(A, d, fr, flying);
  } else if (b) {
    if (flying) birdFlying(A, b, d, fr);
    else birdOnGround(A, b, d, fr);
  } else if (two) {
    if (d === 'e') bipedSide(A, two, fr);
    else bipedFront(A, two, d === 'n', fr);
  } else if (id === 'seal') seal(A, d, fr);
  else if (id === 'viper') viper(A, d, fr);
  else if (id === 'python') bigSnake(A, d, fr, 1, hex('#a8883e'), hex('#523a1e'), hex('#dcc47c'));
  else if (id === 'great_serpent') bigSnake(A, d, fr, 2, hex('#586a36'), hex('#262e1a'), hex('#a4a45c'));
  else if (id === 'crocodile') lizard(A, d, fr, CROCODILE);
  else if (id === 'cave_lizard') lizard(A, d, fr, CAVE_LIZARD);
  else if (id === 'basilisk') lizard(A, d, fr, BASILISK);
  else if (id === 'slime') slime(A, d, fr);
  else if (id === 'banshee') banshee(A, d, fr);
  else if (id === 'pixie') pixie(A, d, fr);
  else if (id === 'will_o_wisp') wisp(A, d, fr);
  else if (id === 'centaur') centaur(A, d, fr);
  else if (id === 'fire_salamander') lizard(A, d, fr, SALAMANDER);
  else if (id === 'cave_crab') crab(A, d, fr);
  else if (id === 'glow_beetle') glowBeetle(A, d, fr);
  else if (id === 'umber_burrower') burrower(A, d, fr);
  else if (id === 'deep_horror') horror(A, d, fr);
  else if (id === 'rock_lurker') lurker(A, d, fr);
  else if (id === 'giant_spider') spider(A, d, fr);
  else if (id === 'sewer_leech') leech(A, d, fr);
  else if (id === 'giant_centipede') centipede(A, d, fr);
  else if (id === 'wraith') wraith(A, d, fr);
  else return null;
  return A;
}

const cells = new Map<string, 1 | 2>();

/** The cells across (and down) an animal's pictures take: one, or two where any of them needs the room. */
export function animalCells(id: string): 1 | 2 {
  let n = cells.get(id);
  if (!n) {
    const s = SPECIES_BY_ID.get(id);
    const all = (['n', 'e', 's'] as View[]).flatMap((d) => [0, 1, 2].flatMap((fr) => [paint(id, d, fr, false, 16), ...(s?.fly ? [paint(id, d, fr, true, 16)] : [])]));
    n = animalLies(id) || all.some((a) => a?.cramped) ? 2 : 1;
    cells.set(id, n);
  }
  return n;
}

/**
 * An animal facing a way: frame 0 standing, 1 and 2 the strides of its walk; or flying, frames 0
 * to 2 of the wingbeat. Null for a species with no art here.
 */
export function paintAnimal(id: string, d: Facing, fr: number, flying = false): Sprite | null {
  if (d === 'w') {
    const e = paintAnimal(id, 'e', fr, flying);
    return e && mirror(e);
  }
  const floats = id === 'wraith' || id === 'banshee', hangs = floats || id === 'pixie' || id === 'will_o_wisp';
  const s = paint(id, d, fr, flying, animalCells(id) * 16)?.finish(!flying && !hangs && !animalLies(id)) ?? null;
  if (s && GLOWS[id]) halo(s, GLOWS[id]);
  return s && floats ? ghostly(s) : s;
}
