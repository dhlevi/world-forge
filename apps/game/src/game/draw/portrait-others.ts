/**
 * The portraits of those of another shape than men: the fey (docs/design/fey.md) and the king of the dead. Most have a face of the common
 * kind (game/draw/portrait.ts) with something of their own behind it, or laid over it; a light on the marsh has none at all.
 */
import { mulberry32 } from '@worldforge/core/gen/rng';
import { CLOTH, CX, HAIR, hex, METAL, mix, N, off, SKIN, tone, type Pix, type RGB } from './portrait-pixels';
import type { PortraitSpec } from './portrait';

export interface Other {
  /** The whole picture, for one with no face. */
  whole?: (P: Pix, s: PortraitSpec) => void;
  /** What is behind the head and shoulders, and what is laid over them. */
  before?: (P: Pix, s: PortraitSpec) => void;
  after: (P: Pix, s: PortraitSpec) => void;
  /** A light of its own on the ground behind. */
  glow?: { c: RGB; x: number; y: number; r: number };
}
type Look = Pick<PortraitSpec, 'kind' | 'female' | 'type' | 'skin' | 'hair' | 'beard' | 'wear'> & Partial<PortraitSpec>;

const both = (P: Pix, pts: [number, number][], c: RGB, what: number): void => {
  for (const [d, y] of pts) for (const x of [CX - 1 - d, CX + d]) P.set(x, y, c, what);
};
const some = (s: PortraitSpec, salt: number): (() => number) => mulberry32(s.seed ^ salt);
const GOLD: RGB = [222, 180, 76], BONE: RGB = [232, 224, 200], ICE: RGB = [188, 226, 244], CANDLE: RGB = [255, 214, 120], FANG: RGB = [244, 240, 226];

/** Leaves (or weed) in the hair: light and dark, and here and there something in flower. */
function leaves(P: Pix, s: PortraitSpec, a: RGB, b: RGB, bloom: RGB | null, to = 24): void {
  const r = some(s, 0x1eaf);
  for (let y = 0; y <= to; y++) for (let x = 0; x < N; x++) {
    if (P.at(x, y) !== HAIR) continue;
    const u = r();
    if (u < 0.24) P.set(x, y, a, HAIR);
    else if (u < 0.42) P.set(x, y, b, HAIR);
    else if (bloom && u > 0.965) P.set(x, y, bloom, HAIR);
  }
}
/** A band about the brow, in one colour or several by turns. */
function circlet(P: Pix, y: number, half: number, cs: RGB[]): void {
  for (let x = 0; x < N; x++) if (off(x) < half) P.set(x, y, cs[(x - CX + 30) % cs.length], METAL);
}
/** Wings from behind the shoulders: [half-width at the row] from the top row down, a dragonfly's or a moth's. */
function wings(P: Pix, rows: [number, number, number][], c: RGB, vein: RGB, edge?: RGB): void {
  for (const [y, from, to] of rows) for (let d = from; d <= to; d++) both(P, [[d, y]], edge && (d === to || d === to - 1) ? edge : (d + y) % 4 === 0 || d === from + 2 ? vein : tone(c, (to - d) * 0.015), CLOTH);
}
const DRAGONFLY: [number, number, number][] = [[3, 12, 14], [4, 11, 15], [5, 11, 15], [6, 10, 15], [7, 10, 15], [8, 9, 15], [9, 9, 15], [10, 8, 15], [11, 8, 14], [12, 8, 14], [13, 8, 13], [14, 8, 12], [15, 8, 11], [17, 8, 12], [18, 8, 14], [19, 8, 15], [20, 8, 15], [21, 8, 15], [22, 8, 15], [23, 9, 14], [24, 10, 13]];
const MOTH: [number, number, number][] = [[4, 10, 14], [5, 9, 15], [6, 8, 15], [7, 8, 15], [8, 8, 15], [9, 8, 15], [10, 8, 15], [11, 8, 15], [12, 8, 15], [13, 8, 15], [14, 8, 14], [15, 8, 13], [16, 8, 13], [17, 8, 14], [18, 8, 15], [19, 8, 15], [20, 8, 15], [21, 8, 15], [22, 8, 14], [23, 8, 14], [24, 9, 13]];
/** A grin wider than it should be, with teeth in it. */
function grin(P: Pix, y: number, half: number, long: number[]): void {
  P.row(y, half, [44, 18, 24], SKIN);
  P.row(y + 1, half - 1, [44, 18, 24], SKIN);
  for (let d = 0; d < half; d++) if (d % 2 === 0 || long.includes(d)) both(P, long.includes(d) ? [[d, y], [d, y + 1]] : [[d, y]], FANG, SKIN);
}

export const OTHERS: Record<string, Other> = {
  dryad: {
    after: (P, s) => {
      // Bark: the grain of it down the face, a knot, and moss.
      const bark = hex(s.skin), r = some(s, 0xba2c);
      for (let y = 9; y < N; y++) for (let x = 0; x < N; x++) if (P.at(x, y) === SKIN && (x * 5 + (y >> 2)) % 7 < 2 && !(y >= 12 && y <= 14 && off(x) >= 2 && off(x) < 5)) P.shade(x, y, -0.2);
      both(P, [[5, 17], [4, 18], [5, 19]], tone(bark, 0.2), SKIN);
      P.set(CX + 3, 9, tone(bark, -0.45), SKIN);
      for (let i = 0; i < 9; i++) P.over(6 + Math.floor(r() * 20), 25 + Math.floor(r() * 7), [112, 140, 72], 0.8);
      leaves(P, s, [150, 190, 82], [70, 108, 46], [240, 180, 204]);
      // Leaves standing out from the crown.
      for (const [d, y] of [[2, 2], [5, 3], [7, 4], [9, 7], [9, 12], [10, 17]] as [number, number][]) both(P, [[d, y], [d + 1, y - 1]], (d + y) % 2 ? [150, 190, 82] : [92, 138, 56], HAIR);
    },
  },
  nymph_wood: {
    after: (P, s) => {
      const r = some(s, 0xf10e), c: RGB[] = [[250, 240, 236], [240, 170, 190], [250, 214, 110], [186, 160, 230]];
      for (let d = 0; d <= 6; d++) both(P, [[d, 7]], [92, 146, 62], HAIR);
      for (const d of [0, 2, 4, 6]) for (const x of [CX - 1 - d, CX + d]) P.set(x, 6 + (d % 4 ? 0 : 1), c[Math.floor(r() * c.length)], HAIR);
      for (const x of [CX - 4, CX + 3, CX - 3, CX + 4]) P.over(x, 16, [196, 110, 80], 0.35);
    },
  },
  nymph_water: {
    after: (P, s) => {
      // Water going down her hair and her face, and a lily behind the ear.
      const r = some(s, 0x3a7e);
      for (let y = 4; y < N; y++) for (let x = 0; x < N; x++) if (P.at(x, y) === HAIR && (x + (y >> 1)) % 4 === 0) P.shade(x, y, 0.3);
      for (let i = 0; i < 7; i++) P.over(8 + Math.floor(r() * 16), 9 + Math.floor(r() * 20), [236, 250, 255], 0.85);
      for (const [x, y] of [[CX + 6, 9], [CX + 8, 9], [CX + 7, 8], [CX + 7, 10]]) P.set(x, y, [250, 240, 246], HAIR);
      P.set(CX + 7, 9, [250, 210, 90], HAIR);
    },
  },
  nymph_oasis: {
    after: (P) => {
      circlet(P, 8, 7, [GOLD, GOLD, tone(GOLD, -0.2)]);
      for (const x of [CX - 1, CX]) P.set(x, 9, [70, 200, 190], METAL);
      P.set(CX - 1, 8, [70, 200, 190], METAL);
      both(P, [[7, 15], [7, 16], [7, 17]], GOLD, METAL);
      for (let d = 0; d < 6; d++) both(P, [[d, 26 + (d < 2 ? 1 : 0)]], d % 2 ? [70, 200, 190] : GOLD, METAL);
      // Lined eyes.
      both(P, [[5, 13], [5, 12]], [30, 24, 30], SKIN);
    },
  },
  satyr: {
    after: (P) => {
      // Horns up and back from the brow, ringed.
      for (const [d, y] of [[3, 6], [4, 6], [3, 5], [4, 5], [4, 4], [5, 4], [5, 3], [6, 3], [6, 2], [7, 2], [7, 1], [8, 1], [8, 0]] as [number, number][]) both(P, [[d, y]], tone([206, 188, 150], y % 2 ? 0.08 : -0.22), METAL);
      // The fleece of him, up the breast.
      for (let y = 28; y < N; y++) for (let x = 0; x < N; x++) if (P.at(x, y) === SKIN && off(x) < y - 25 && (x + y) % 3) P.over(x, y, [106, 66, 40], 0.6);
      P.set(CX + 2, 18, [120, 50, 46], SKIN);
      P.set(CX + 3, 17, [120, 50, 46], SKIN);
    },
  },
  centaur: {
    before: (P) => {
      // A bow over his shoulder.
      for (const [x, y] of [[25, 3], [26, 4], [27, 5], [28, 7], [28, 6], [29, 8], [29, 9], [29, 10], [30, 11], [30, 12], [30, 13], [30, 14], [30, 15], [30, 16], [29, 17], [29, 18], [29, 19], [28, 20], [28, 21], [27, 22], [27, 23], [26, 24]]) P.set(x, y, [168, 122, 66], METAL);
      for (let y = 4; y <= 23; y++) P.set(25, y, [214, 206, 186], METAL);
    },
    after: (P) => {
      for (let i = 0; i < 16; i++) for (const w of [0, 1]) P.over(8 + i + w, 25 + (i >> 1), [92, 58, 34], 0.95);
      // A long grave face, and a horse's hair down the nape.
      both(P, [[5, 15], [5, 16]], [150, 100, 70], SKIN);
      for (const y of [22, 23, 24, 25, 26]) both(P, [[7, y]], [44, 30, 24], HAIR);
    },
  },
  brownie: {
    after: (P, s) => {
      const r = some(s, 0xb20);
      for (let y = 14; y <= 20; y++) both(P, y % 3 === 0 ? [[4, y]] : [], tone(hex(s.skin), -0.24), SKIN);
      both(P, [[3, 16], [4, 16]], [196, 104, 76], SKIN);
      // A patch on the hood, and straw on his shoulder.
      for (const [x, y] of [[CX - 6, 4], [CX - 5, 4], [CX - 6, 5], [CX - 5, 5]]) P.set(x, y, [156, 116, 62], CLOTH);
      for (let i = 0; i < 5; i++) P.over(6 + Math.floor(r() * 20), 27 + Math.floor(r() * 4), [220, 190, 110], 0.9);
    },
  },
  faerie: {
    before: (P, s) => wings(P, DRAGONFLY, s.dark ? [84, 96, 140] : [170, 214, 230], s.dark ? [52, 60, 98] : [226, 246, 250]),
    after: (P, s) => {
      // A light along the cheekbones; and for a lord, a crown: of gold and flowers, or of ice and thorn.
      both(P, [[4, 15], [3, 16]], s.dark ? [214, 226, 246] : [255, 246, 236], SKIN);
      if (!s.lord) {
        circlet(P, 9, 7, s.dark ? [[70, 80, 120], [120, 134, 178]] : [[206, 214, 170], [160, 190, 120]]);
        return;
      }
      circlet(P, 6, 7, s.dark ? [ICE, [120, 160, 196]] : [GOLD, tone(GOLD, 0.3)]);
      circlet(P, 7, 7, s.dark ? [[92, 120, 160]] : [tone(GOLD, -0.25)]);
      const spikes: [number, number][] = s.dark ? [[0, 5], [0, 4], [0, 3], [0, 2], [0, 1], [3, 5], [3, 4], [3, 3], [6, 5], [6, 4], [7, 3], [7, 2]] : [[0, 5], [0, 4], [0, 3], [2, 5], [4, 5], [4, 4], [6, 5]];
      both(P, spikes, s.dark ? ICE : GOLD, METAL);
      if (!s.dark) both(P, [[0, 2], [4, 3], [6, 4], [2, 4]], [246, 170, 190], METAL);
      both(P, [[0, 6]], s.dark ? [60, 90, 200] : [220, 70, 80], METAL);
      for (let d = 2; d < 12; d++) both(P, [[d, 26 + (d >> 2)]], s.dark ? [150, 180, 214] : GOLD, METAL);
    },
  },
  nixie: {
    after: (P, s) => {
      leaves(P, s, [70, 130, 78], [24, 64, 46], null, 30);
      grin(P, 18, 4, [2]);
      // Gills, and water to the shoulder.
      both(P, [[2, 23], [3, 22]], [44, 96, 80], SKIN);
      for (let y = 28; y < N; y++) for (let x = 0; x < N; x++) if (P.at(x, y)) P.over(x, y, (x + y * 3) % 9 < 2 ? [150, 206, 200] : [34, 82, 88], 0.62);
      for (let x = 0; x < N; x++) if (!P.at(x, 30 + (x % 2))) for (let y = 29 + ((x >> 2) % 2); y < N; y++) P.set(x, y, (x + y * 3) % 9 < 2 ? [110, 170, 168] : [30, 74, 82], CLOTH);
    },
  },
  boggart: {
    after: (P, s) => {
      const fur = hex(s.skin), r = some(s, 0xb06);
      for (let y = 3; y < N; y++) for (let x = 0; x < N; x++) if (P.at(x, y) === SKIN && r() < 0.42) P.shade(x, y, r() < 0.5 ? -0.24 : 0.12);
      // Ears like a bat's, a brow, and eyes too big for it.
      for (const y of [12, 13, 14, 15, 16, 17]) both(P, [[6, y], ...(y > 13 ? [[7, y] as [number, number]] : [])], tone(fur, y % 2 ? -0.1 : 0.06), SKIN);
      for (const [y, from, to] of [[13, 6, 8], [12, 6, 10], [11, 6, 11], [10, 6, 12], [9, 7, 13], [8, 8, 13], [7, 10, 14], [6, 12, 14], [5, 13, 14]] as [number, number, number][]) for (let d = from; d <= to; d++) both(P, [[d, y]], d > from + 1 && d < to && y > 7 ? [128, 78, 72] : tone(fur, 0.05), SKIN);
      for (let d = 1; d <= 5; d++) both(P, [[d, 10]], tone(fur, -0.5), SKIN);
      for (const y of [11, 12, 13, 14]) for (let d = 2; d <= 4; d++) both(P, [[d, y]], y === 11 ? [214, 160, 30] : [250, 218, 70], SKIN);
      both(P, [[2, 12], [2, 13]], [24, 18, 16], SKIN);
      grin(P, 18, 6, [3, 5]);
      for (const [d, y] of [[1, 3], [3, 3], [5, 4], [2, 2], [4, 3]] as [number, number][]) both(P, [[d, y], [d, y + 1]], tone(fur, -0.2), HAIR);
    },
  },
  knocker: {
    glow: { c: CANDLE, x: 15.5, y: 1, r: 15 },
    after: (P, s) => {
      // The candle on his hat, stuck in its own wax; and stone dust.
      for (const x of [CX - 1, CX]) {
        P.set(x, 1, [250, 206, 90], METAL);
        for (const y of [2, 3]) P.set(x, y, [240, 232, 210], METAL);
      }
      P.set(CX - 1, 0, [255, 246, 200], METAL);
      for (const x of [CX - 2, CX + 1]) P.set(x, 4, [226, 216, 190], METAL);
      for (let x = CX - 4; x < CX + 4; x++) P.over(x, 8, [250, 210, 130], 0.4);
      const r = some(s, 0xd057);
      for (let i = 0; i < 22; i++) P.over(3 + Math.floor(r() * 26), 14 + Math.floor(r() * 18), [198, 190, 178], 0.55);
    },
  },
  pixie: {
    glow: { c: [250, 226, 150], x: 15.5, y: 15, r: 20 },
    before: (P) => wings(P, MOTH, [228, 176, 96], [250, 222, 160], [150, 84, 50]),
    after: (P, s) => {
      const r = some(s, 0x91c1);
      // An eye on each wing, feelers, freckles, and hair in every direction.
      for (const y of [8, 9, 10]) for (let d = 11; d <= 13; d++) both(P, [[d, y]], d === 12 && y === 9 ? [40, 34, 60] : [120, 170, 190], CLOTH);
      both(P, [[2, 3], [3, 2], [4, 1], [5, 1], [6, 0]], [120, 70, 50], HAIR);
      both(P, [[6, 1]], [250, 220, 130], HAIR);
      both(P, [[2, 16], [4, 15], [4, 17]], [204, 130, 90], SKIN);
      for (let i = 0; i < 6; i++) {
        const d = 2 + Math.floor(r() * 6);
        both(P, [[d, 4 - (d < 5 ? 1 : 0)], [d + 1, 5]], hex(s.hair.colour), HAIR);
      }
      // A collar of leaves.
      for (let d = 0; d < 11; d++) both(P, [[d, 25 + (d % 3)], [d, 26 + (d % 3)]], d % 2 ? [92, 146, 62] : [130, 180, 80], CLOTH);
    },
  },
  will_o_wisp: {
    glow: { c: [120, 240, 196], x: 15.5, y: 16, r: 19 },
    after: () => {},
    whole: (P, s) => {
      const r = some(s, 0x3157), lean = r() < 0.5 ? -1 : 1;
      for (let y = 5; y <= 24; y++) {
        const t = (y - 5) / 19, half = t < 0.62 ? 0.4 + 6.6 * (t / 0.62) ** 1.3 : 7 * Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.42) ** 2)), mid = CX - 0.5 + lean * Math.sin((1 - t) * 3.4) * (1 - t) * 3.2;
        for (let x = 0; x < N; x++) {
          const d = Math.abs(x - mid) / Math.max(0.6, half);
          if (d <= 1) P.set(x, y, mix([246, 255, 250], [96, 226, 178], Math.min(1, d * 0.8 + Math.abs(t - 0.66) * 0.9)), CLOTH);
        }
      }
      // (In some lights, two darker places in it.)
      for (const x of [CX - 3, CX + 2]) for (const y of [16, 17]) P.over(x, y, [44, 128, 112], 0.7);
      for (let i = 0; i < 5; i++) P.set(4 + Math.floor(r() * 24), 3 + Math.floor(r() * 8), [150, 236, 204], CLOTH);
      for (let y = 28; y < N; y++) for (let x = 0; x < N; x++) P.set(x, y, off(x) < 9 - (y - 28) * 2 && (x + y) % 3 ? [70, 150, 134] : [18, 32, 36], CLOTH);
    },
  },
  lich: {
    after: (P) => {
      // Bone, and nothing on it: the sockets with a light in each, the nose gone, the teeth.
      for (const y of [11, 12, 13, 14]) for (let d = 1; d <= 4; d++) if (!((y === 11 || y === 14) && (d === 1 || d === 4))) both(P, [[d, y]], [26, 20, 26], SKIN);
      both(P, [[2, 13], [3, 13]], [140, 255, 192], SKIN);
      both(P, [[2, 12], [3, 12]], [70, 150, 110], SKIN);
      both(P, [[0, 15], [0, 16], [1, 16]], [36, 28, 32], SKIN);
      P.row(17, 5, tone(BONE, -0.18), SKIN);
      for (const y of [18, 19]) for (let d = 0; d < 5; d++) both(P, [[d, y]], d % 2 ? [70, 58, 54] : BONE, SKIN);
      P.row(20, 4, [60, 48, 48], SKIN);
      both(P, [[5, 16], [5, 17], [4, 17], [5, 18]], tone(BONE, -0.4), SKIN);
      for (const [x, y] of [[CX + 2, 9], [CX + 3, 10], [CX + 3, 9]]) P.over(x, y, [90, 74, 66], 0.8);
      circlet(P, 6, 7, [GOLD, tone(GOLD, -0.3)]);
      circlet(P, 7, 7, [tone(GOLD, -0.45)]);
      both(P, [[0, 5], [0, 4], [0, 3], [3, 5], [3, 4], [6, 5], [6, 4], [6, 3]], tone(GOLD, -0.12), METAL);
      both(P, [[3, 6]], [120, 40, 60], METAL);
    },
    glow: { c: [60, 130, 100], x: 15.5, y: 14, r: 20 },
  },
};

const dress = (colour: string): PortraitSpec['wear'] => [{ shape: 'dress', colour }];
const none = { style: 'none' as const, colour: '#000000' };

/** What one of them looks like: the parts of a portrait that are its kind's, and those that are its own (by `seed`). */
export function lookOf(id: string, o: { female: boolean; seed: number; dark: boolean; lord: boolean }): Look | null {
  const { female, seed, dark, lord } = o, one = <T>(list: T[], salt = 0): T => list[(seed >>> salt) % list.length], of = { other: id, dark, lord };
  const her = (skin: string, hair: PortraitSpec['hair'], wear: PortraitSpec['wear'], more: Partial<PortraitSpec> = {}): Look => ({ ...of, kind: 'elf', female: true, type: 'mesomorph', skin, hair, beard: none, wear, ...more });
  switch (id) {
    case 'dryad': return her(one(['#a07a50', '#8c6e50', '#b08a5c']), { style: 'loose', colour: one(['#6c9c3c', '#5c8a3a', '#a8963a'], 3) }, dress('#5c7c38'), { eyes: '#50701c', white: '#d8f07a' });
    case 'nymph_wood': return her(one(['#e0b48c', '#d09c74', '#ecc8a4']), { style: one(['loose', 'braids', 'long'], 3), colour: one(['#8a4a24', '#b06a2c', '#5a3420', '#c8963c'], 5) }, dress(one(['#5a9a4a', '#7a9a3c', '#3c7c54'], 7)), { eyes: '#4c8c3c' });
    case 'nymph_water': return her(one(['#c4dce0', '#b8d4dc', '#d0e4e0']), { style: 'loose', colour: one(['#2c6c84', '#3c7c98', '#4a6a90'], 3) }, dress('#4a8cb4'), { eyes: '#1c5c9c', white: '#e8f8fc' });
    case 'nymph_oasis': return her(one(['#a8683c', '#8c5430', '#b87c4c']), { style: one(['long', 'braids', 'curly'], 3), colour: '#281c24' }, dress(one(['#e0b040', '#3c7cb0'], 5)), { eyes: '#3cb0a4' });
    case 'satyr': return { ...of, kind: 'elf', female: false, type: 'mesomorph', skin: one(['#c88c5c', '#b87a4c', '#d49c70']), hair: { style: 'curly', colour: one(['#6a4228', '#4a3020', '#8a5a30'], 3) }, beard: { style: one(['full', 'forked'], 5), colour: one(['#6a4228', '#4a3020', '#8a5a30'], 3) }, wear: [], eyes: '#b07c20' };
    case 'centaur': return { ...of, kind: 'human', female: false, type: 'mesomorph', skin: one(['#c08a60', '#a87048', '#d0a078']), hair: { style: 'long', colour: one(['#33221a', '#5a3a24', '#1c1818'], 3) }, beard: { style: one(['short', 'full'], 5), colour: one(['#33221a', '#5a3a24', '#1c1818'], 3) }, wear: [], eyes: '#4a3018' };
    case 'brownie': return { ...of, kind: 'gnome', female, type: 'endomorph', skin: one(['#b07c4c', '#a06c40', '#c08c5c']), hair: { style: 'short', colour: '#5a3820' }, beard: female ? none : { style: one(['short', 'full'], 3), colour: one(['#5a3820', '#7a5a3c'], 5) }, wear: [{ shape: 'tunic', colour: '#8a5a34' }, { shape: 'hood', colour: '#6e4426' }], eyes: '#201410' };
    case 'faerie': {
      const wear: PortraitSpec['wear'] = [{ shape: female ? 'dress' : 'tunic', colour: dark ? one(['#2c3a5c', '#3c2c50', '#243c44'], 7) : one(['#7c5cac', '#b0506c', '#4c8c5c'], 7) }, ...(lord ? [{ shape: 'cloak', colour: dark ? '#1c2438' : '#8c3454' }] : [])];
      return { ...of, kind: 'elf', female, type: 'ectomorph', skin: dark ? one(['#c4c8dc', '#b4bcd0', '#d4d0e0']) : one(['#f0dcd0', '#f4e4d8', '#e4c4a8']), hair: { style: one(['long', 'loose', 'braids'], 3), colour: dark ? one(['#20243c', '#e4ecf4', '#4c3c64'], 5) : one(['#f0d890', '#e8a860', '#f4ecd4'], 5) }, beard: none, wear, eyes: dark ? '#3c6cd8' : '#7c3cc0' };
    }
    case 'nixie': return her(one(['#7cb494', '#6ca48c', '#8cbc8c']), { style: 'loose', colour: '#2c7048' }, dress('#2c5c4c'), { eyes: '#182818', white: '#f0f08c' });
    case 'boggart': return { ...of, kind: 'orc', female: false, type: 'mesomorph', skin: one(['#5c5444', '#54483c', '#4c5048']), hair: { style: 'none', colour: '#3c342c' }, beard: none, wear: [] };
    case 'knocker': return { ...of, kind: 'dwarf', female: false, type: 'mesomorph', skin: one(['#a89c90', '#9c9088', '#b0a08c']), hair: { style: 'short', colour: '#d8d4cc' }, beard: { style: one(['long', 'full', 'forked'], 3), colour: one(['#d8d4cc', '#b8b0a4'], 5) }, wear: [{ shape: 'tunic', colour: '#5c5048' }, { shape: 'hat', colour: '#4c423c' }], eyes: '#302820' };
    case 'pixie': return { ...of, kind: 'elf', female, type: 'ectomorph', skin: one(['#f0c8a0', '#e0ac80', '#f4d4b8']), hair: { style: 'short', colour: one(['#c0503c', '#e08c30', '#c45c8c', '#5c9c4c'], 3) }, beard: none, wear: [{ shape: 'tunic', colour: '#5a9a4a' }], eyes: '#2c8c5c' };
    case 'will_o_wisp': return { ...of, kind: 'human', female: false, type: 'mesomorph', skin: '#a8f0c8', hair: none, beard: none, wear: [] };
    case 'lich': return { ...of, kind: 'human', female: false, type: 'ectomorph', skin: '#e0d8bc', hair: { style: 'none', colour: '#000000' }, beard: none, wear: [{ shape: 'tunic', colour: '#33203e' }, { shape: 'cloak', colour: '#4a2f5a' }] };
  }
  return null;
}
