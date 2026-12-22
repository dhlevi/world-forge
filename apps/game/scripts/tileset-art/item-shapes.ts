/**
 * The shapes that things lying on the ground are drawn with (items.ts): a blade, a haft with a head, a
 * garment, a bottle, a fish... each given its colours. Long things lie from the lower left to the upper
 * right; small things are drawn small. Clothing is in greys, for the game to dye.
 */
import { type RGB, Rng, Sprite, hex, ramp, tone } from './paint';

export type Paint = (s: Sprite, r: Rng) => void;
export type C = string;
type Pt = [number, number];

// ---- Colours ------------------------------------------------------------------------------------------
export const WOOD = '#9a6c3c', PALE = '#c49a62', DARKWOOD = '#6e4a2a', IRON = '#8e949c', STEEL = '#c2cad2', BRONZE = '#b07a3a', GOLD = '#e0b43c', SILVER = '#d4dbe2', COPPER = '#c0683a';
export const LEATHER = '#8a5a34', HIDE = '#a87c50', LINEN = '#ddd2b8', STONE = '#8f8c86', CLAY = '#a8623e', GLASS = '#a8cdd0', STRAW = '#d8bc62', ROPE = '#bfa070', GREY = '#f2f2f2', RED = '#b03a30', LEAF = '#5f9a3e';

// ---- Strokes -------------------------------------------------------------------------------------------
/** A rod with a lit side. */
export function rod(s: Sprite, x0: number, y0: number, x1: number, y1: number, w: number, c: C): void {
  const p = ramp(c);
  s.thick(x0, y0, x1, y1, w, p[2]);
  if (w >= 1.8) s.line(x0 - 0.5, y0 - 1, x1 - 1, y1 - 0.5, p[4]);
}
export function poly(s: Sprite, pts: Pt[], c: RGB): void {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j], px = x + 0.5, py = y + 0.5;
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) s.set(x, y, c);
  }
}
/** Lit from the upper left over all that is painted. */
export const lit = (s: Sprite, k = 0.3): void => s.dome(8, 8, 9, k);
/** Specks of a colour over what is painted. */
export function speck(s: Sprite, r: Rng, c: C, n: number): void {
  for (let k = 0, t = 0; k < n && t < n * 12; t++) {
    const x = r.int(16), y = r.int(16);
    if (!s.alpha(x, y)) continue;
    s.set(x, y, hex(c));
    k++;
  }
}
/** Specks of a colour's shades within an ellipse. */
function speckIn(s: Sprite, r: Rng, c: C, cx: number, cy: number, rx: number, ry: number): void {
  const p = ramp(c, 1.2);
  for (let k = 0; k < 16; k++) {
    const a = r.next() * 6.3, d = Math.sqrt(r.next());
    s.set(Math.floor(cx + Math.cos(a) * d * rx), Math.floor(cy + Math.sin(a) * d * ry), p[r.pick([1, 3, 4])]);
  }
}
/** One shape, then something more over it. */
export const and = (a: Paint, b: Paint): Paint => (s, r) => {
  a(s, r);
  b(s, r);
};
/** Single pixels of a colour. */
export const dots = (c: C, pts: Pt[], size = 0): Paint => (s) => {
  for (const [x, y] of pts) if (size) s.disc(x, y, size, hex(c)); else s.set(x, y, hex(c));
};

// ---- Arms and tools ------------------------------------------------------------------------------------
export const sword = (blade: C, hilt: C, grip: C): Paint => (s) => {
  const b = ramp(blade), h = ramp(hilt);
  s.thick(6, 10, 13, 3, 2.2, b[2]);
  s.line(6, 9, 13, 2, b[4]);
  s.set(14, 2, b[3]);
  rod(s, 2.5, 13.5, 4.5, 11.5, 1.8, grip);
  s.line(3, 9, 7, 13, h[2]);
  s.line(3, 8, 4, 9, h[4]);
  s.disc(2.5, 13.8, 1.2, h[3]);
};
export const knife = (blade: C, grip: C, long = 0): Paint => (s) => {
  const b = ramp(blade);
  s.thick(7, 9, 11 + long, 5 - long, 1.8, b[2]);
  s.line(7, 8, 11 + long, 4 - long, b[4]);
  rod(s, 4 - long * 0.5, 12 + long * 0.5, 6, 10, 1.9, grip);
};
export const cleaver = (blade: C, grip: C): Paint => (s) => {
  const b = ramp(blade);
  poly(s, [[5, 9], [11, 2], [15, 3], [14, 7], [8, 12]], b[2]);
  s.line(6, 8, 11, 2, b[4]);
  rod(s, 2.5, 13.5, 5.5, 10.5, 2, grip);
};
export const axe = (haft: C, head: C, big = 0): Paint => (s) => {
  const h = ramp(head);
  rod(s, 3 - big, 13 + big, 12, 4, 1.8, haft);
  poly(s, [[8.5, 5.5], [11.5, 8.5], [15.5, 9], [14, 4], [12, 2.5 - big]], h[2]);
  s.line(15, 5, 15, 9, h[4]);
  s.line(9, 5, 11, 3, h[3]);
};
export const hammer = (haft: C, head: C, big = 0): Paint => (s) => {
  const h = ramp(head), b = big * 0.5;
  rod(s, 3 - big, 13 + big, 11, 5, 1.8, haft);
  s.thick(8.5 - b, 3.5 - b, 12.5 + b, 7.5 + b, 3.6 + big, h[2]);
  s.line(8, 2, 12, 2, h[4]);
};
export const polearm = (haft: C, head: C, kind: 'point' | 'halberd' | 'fork'): Paint => (s) => {
  rod(s, 1, 15, 12, 4, 1.5, haft);
  const h = ramp(head);
  if (kind === 'fork') for (const [dx, dy] of [[-2, -1], [0, 0], [1, 2]]) s.line(12 + dx, 4 + dy, 14 + dx, 2 + dy, h[3]);
  else {
    poly(s, [[11, 3.5], [15.8, 0.2], [12.5, 5]], h[3]);
    s.line(12, 3, 15, 0, h[4]);
  }
  if (kind === 'halberd') poly(s, [[9, 4], [12, 7], [15, 8], [14, 5], [11, 3]], h[2]);
};
export const spade = (haft: C, head: C, shape: 'hoe' | 'spade' | 'round'): Paint => (s) => {
  rod(s, 2, 14, 11, 5, 1.6, haft);
  const h = ramp(head);
  if (shape === 'hoe') {
    s.thick(9.5, 3, 14, 7.5, 2, h[2]);
    s.line(10, 2, 14, 6, h[4]);
  } else if (shape === 'spade') poly(s, [[9, 5], [11, 3], [14.5, 1.5], [14.5, 5], [11, 7]], h[2]);
  else s.disc(11.8, 4.2, 2.9, h[2]);
  s.dome(12, 4, 3.4, 0.4);
  if (shape !== 'hoe') s.line(1, 13, 3, 15, ramp(haft)[1]);
};
export const bow = (c: C, r: number): Paint => (s) => {
  const p = ramp(c), x = 9 - r * 0.35, y = 7 + r * 0.35, a0 = -2.36, a1 = 0.79;
  s.line(x + Math.cos(a0) * r, y + Math.sin(a0) * r, x + Math.cos(a1) * r, y + Math.sin(a1) * r, hex('#e8e0cc'));
  for (let a = a0; a <= a1; a += 0.04) s.disc(x + Math.cos(a) * r, y + Math.sin(a) * r, 0.95, p[a < -0.8 ? 4 : 2]);
};
export const shield = (c: C, rim: C, shape: 'round' | 'heater' | 'kite' | 'tower', r = 6, mark?: C): Paint => (s) => {
  const p = ramp(c), q = ramp(rim);
  if (shape === 'round') {
    s.disc(8, 8, r, q[2]);
    s.disc(8, 8, r - 1.2, p[2]);
    lit(s);
    s.disc(8, 8, 1.6, q[4]);
    return;
  }
  const pts: Pt[] = shape === 'heater' ? [[2.5, 2.5], [13.5, 2.5], [13, 8.5], [8, 14.5], [3, 8.5]] : shape === 'kite' ? [[4, 1.5], [12, 1.5], [13, 5], [8, 15.5], [3, 5]] : [[3, 1], [13, 1], [13, 15], [3, 15]];
  poly(s, pts, q[2]);
  poly(s, pts.map(([x, y]): Pt => [8 + (x - 8) * 0.78, 8 + (y - 8) * 0.78]), p[2]);
  if (mark) {
    s.rect(7, 4, 2, 7, hex(mark));
    s.rect(5, 6, 6, 2, hex(mark));
  }
  lit(s);
};
export const arrow = (head: C, tail: C, short = false): Paint => (s) => {
  const h = ramp(head), a = short ? 5 : 2, b = 15 - a;
  s.line(a, b, 12, 3, hex(PALE));
  dots(tail, [[a - 1, b - 1], [a, b - 2], [a + 1, b + 1], [a + 2, b], [a + 1, b - 2], [a + 2, b - 1]])(s, new Rng(1));
  s.set(13, 2, h[4]);
  s.set(12, 2, h[2]);
  s.set(13, 3, h[2]);
};
export const stick = (c: C, w = 1.5, o: { tip?: C; twig?: boolean; point?: boolean; a?: number } = {}): Paint => (s) => {
  const a = o.a ?? 2;
  rod(s, a, 16 - a, 16 - a, a, w, c);
  if (o.twig) s.line(9, 7, 12, 8, ramp(c)[2]);
  if (o.tip) s.disc(16 - a, a, 1.6, hex(o.tip));
  if (o.point) s.line(15 - a, a, 16 - a, a - 1, hex('#efe2c4'));
};
/** A round length of wood, its sawn end showing. */
export const round = (w: number, c: C, a: number): Paint => (s) => {
  const p = ramp(c), e = ramp(PALE);
  s.thick(a + 1, 15 - a, 15 - a, a + 1, w, p[2]);
  s.thick(a + 1 - w * 0.15, 15 - a - w * 0.25, 15 - a - w * 0.25, a + 1 - w * 0.15, w * 0.4, p[3]);
  for (let k = 0; k < 4; k++) s.line(5 + k * 2, 12 - k * 2, 6 + k * 2, 11 - k * 2, p[1]);
  s.disc(a + 1, 15 - a, w * 0.5, e[3]);
  s.disc(a + 1, 15 - a, w * 0.22, e[1]);
};
export const board = (c: C, w: number, a: number): Paint => (s) => {
  const p = ramp(c), h = w * 0.5;
  poly(s, [[a, 16 - a - w], [16 - a - w, a], [16 - a, a + w], [a + w, 16 - a]], p[2]);
  s.line(a, 16 - a - w, 16 - a - w, a, p[4]);
  s.line(a + h + 1, 15 - a - h, 15 - a - h, a + h + 1, p[1], 150);
};

// ---- What is worn: in greys, dyed in the game ---------------------------------------------------------------
export const cloth = (pts: Pt[], extra?: (s: Sprite, p: RGB[]) => void): Paint => (s) => {
  const p = ramp(GREY, 0.9);
  poly(s, pts, p[2]);
  extra?.(s, p);
  lit(s, 0.28);
};
export const TUNIC: Pt[] = [[5, 2], [11, 2], [15, 5], [13.5, 8.5], [11.5, 7.5], [12, 14], [4, 14], [4.5, 7.5], [2.5, 8.5], [1, 5]];
export const LONG: Pt[] = [[5.5, 1], [10.5, 1], [14, 4.5], [12.5, 7], [10.8, 6], [13, 15], [3, 15], [5.2, 6], [3.5, 7], [2, 4.5]];
export const CLOAK: Pt[] = [[6, 1], [10, 1], [12, 4], [15, 14], [8, 15], [1, 14], [4, 4]];
export const neck = (s: Sprite, p: RGB[]): void => {
  s.rect(7, 2, 2, 1, p[0]);
  s.line(6, 6, 6, 12, p[1]);
  s.line(10, 7, 10, 12, p[1]);
};
const pair = (one: (s: Sprite, x: number, p: RGB[]) => void): Paint => (s) => {
  const p = ramp(GREY, 0.9);
  one(s, 0, p);
  one(s, 7, p);
};
export const shoe = (h: number, how: 'shoe' | 'sandal' | 'sock' = 'shoe'): Paint => pair((s, x, p) => {
  s.ellipse(4.5 + x, 11, 2.4, 3.4, p[2]);
  if (h) s.rect(2 + x, 10 - h, 5, h, p[2]);
  s.line(3 + x, 10 - h, 3 + x, 12, p[4]);
  if (how === 'sandal') {
    s.rect(3 + x, 9, 3, 3, p[0]);
    s.rect(3 + x, 10, 3, 1, p[3]);
  } else if (how === 'sock') s.rect(2 + x, 10 - h, 5, 1, p[4]);
  else s.rect(3 + x, 9 - h, 3, 1, p[0]);
});
export const glove = (mitten: boolean): Paint => pair((s, x, p) => {
  s.rect(2 + x, 6, 4, 7, p[2]);
  s.rect(1 + x, 8, 1, 2, p[2]);
  if (mitten) s.rect(2 + x, 5, 4, 1, p[3]);
  else for (const k of [0, 1, 2, 3]) s.rect(2 + x + k, 4 - (k === 1 || k === 2 ? 1 : 0), 1, 3, p[k % 2 ? 2 : 3]);
  s.rect(2 + x, 12, 4, 1, p[4]);
});
export const headwear = (kind: 'cap' | 'hood' | 'hat' | 'fur'): Paint => (s) => {
  const p = ramp(GREY, 0.9);
  if (kind === 'hat') {
    s.ellipse(8, 9, 7, 4.4, p[2]);
    s.ellipse(8, 7.5, 3.8, 3, p[3]);
    s.line(5, 9, 10, 9, p[0]);
  } else if (kind === 'hood') {
    poly(s, [[3, 13], [3, 6], [8, 1.5], [13, 6], [13, 13]], p[2]);
    s.ellipse(8, 9.5, 2.8, 3.4, p[0]);
  } else {
    s.ellipse(8, 8.5, 5, 4.4, p[2]);
    s.rect(3, 10, 10, 2, kind === 'fur' ? p[4] : p[1]);
    if (kind === 'fur') for (let x = 3; x < 13; x += 2) s.set(x, 12, p[3]);
  }
  lit(s);
};
export const coil: Paint = (s) => {
  const p = ramp(GREY);
  s.ring(8, 8, 3.4, 5.6, p[2]);
  s.ring(8, 8, 4.8, 5.6, p[3]);
  s.thick(12, 10, 14, 13.5, 1.8, p[2]);
  s.rect(3, 9, 3, 3, hex('#ffffff'));
  s.set(4, 10, p[0]);
};
/** Body armour in its own colours: mail, scales, plate, quilting or leather. */
export const cuirass = (c: C, how: 'mail' | 'scale' | 'plate' | 'quilt' | 'leather', sleeves = true): Paint => (s) => {
  const p = ramp(c);
  poly(s, sleeves ? TUNIC : [[4, 2], [12, 2], [13.5, 6], [12, 13.5], [8, 14.5], [4, 13.5], [2.5, 6]], p[2]);
  for (let y = 2; y < 15; y++) for (let x = 1; x < 15; x++) {
    if (!s.alpha(x, y)) continue;
    if (how === 'mail' && (x + y) % 2) s.set(x, y, p[(x + y) % 4 === 1 ? 3 : 1]);
    if (how === 'scale' && y % 2 && (x + (y >> 1)) % 2) s.set(x, y, p[1]);
    if (how === 'quilt' && (x % 3 === 0 || y % 4 === 0)) s.set(x, y, p[1]);
  }
  if (how === 'plate') {
    s.line(8, 3, 8, 13, p[4]);
    s.line(5, 10, 11, 10, p[1]);
  }
  if (how === 'leather') s.line(8, 3, 8, 12, p[0]);
  s.rect(7, 2, 2, 1, p[0]);
  lit(s, how === 'plate' ? 0.5 : 0.3);
};
export const helm = (c: C, kind: 'open' | 'great' | 'mail' | 'cloth'): Paint => (s) => {
  const p = ramp(c), dark = hex('#1a1614');
  if (kind === 'great') s.rect(4, 3, 8, 10, p[2]);
  else s.ellipse(8, 8, 4.8, 5, p[2]);
  if (kind === 'mail') {
    s.rect(3, 9, 10, 5, p[2]);
    for (let y = 3; y < 14; y++) for (let x = 3; x < 13; x++) if (s.alpha(x, y) && (x + y) % 2) s.set(x, y, p[1]);
  } else if (kind === 'cloth') s.line(8, 3, 8, 6, p[0]);
  s.dome(7.5, 6.5, 6, 0.5);
  if (kind === 'mail' || kind === 'cloth') s.ellipse(8, 9.5, 2.2, 2.6, dark);
  else {
    s.rect(5, 8, 6, 1, dark);
    if (kind === 'open') s.rect(7, 7, 2, 5, p[4]);
    else for (const x of [6, 8, 10]) s.set(x, 11, dark);
  }
};
export const guards = (c: C, long: boolean): Paint => (s) => {
  const p = ramp(c), y = long ? 2 : 4, h = long ? 12 : 8;
  for (const x of [3, 9]) {
    s.rect(x, y, 4, h, p[2]);
    s.rect(x, y, 2, h, p[4]);
    s.rect(x, 6, 4, 1, p[0]);
    s.rect(x, 10, 4, 1, p[0]);
  }
};

// ---- Vessels, bags and boxes ------------------------------------------------------------------------------
export const bottle = (glass: C, fill: C, shape: 'vial' | 'bottle' | 'flask' | 'round', cork: C = PALE): Paint => (s) => {
  const g = ramp(glass), f = ramp(fill);
  const [w, h] = shape === 'vial' ? [2, 3.5] : shape === 'bottle' ? [3, 4.5] : shape === 'flask' ? [3.8, 3.6] : [4.4, 4.4], cy = 14.5 - h, top = Math.round(cy - h);
  const n = shape === 'bottle' ? 3 : 2;
  s.rect(7, top - n + 1, 2, n + 1, g[3]);
  s.ellipse(8, cy, w, h, g[3]);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const dx = (x + 0.5 - 8) / (w - 0.4), dy = (y + 0.5 - cy) / (h - 0.4);
    if (dx * dx + dy * dy <= 1 && y > cy - h * 0.4) s.set(x, y, f[2]);
  }
  s.set(8 - Math.floor(w / 2), Math.round(cy), hex('#ffffff'));
  s.rect(7, top - n, 2, 1, hex(cork));
};
export const jug = (c: C, fill?: C): Paint => (s) => {
  const p = ramp(c);
  s.ring(12, 8, 1.4, 2.6, p[1]);
  s.ellipse(7.5, 9.5, 4.4, 4.8, p[2]);
  s.rect(5, 2, 5, 4, p[2]);
  s.dome(7, 8, 6, 0.4);
  s.ellipse(7.5, 3, 2, 1.4, fill ? hex(fill) : p[0]);
};
export const pot = (c: C, o: { fill?: C; lid?: boolean; r?: number; ears?: boolean } = {}): Paint => (s) => {
  const p = ramp(c), r = o.r ?? 5.2;
  s.ellipse(8, 9, r, r * 0.92, p[2]);
  s.dome(7.5, 8.5, r + 1, 0.42);
  if (o.ears) for (const x of [8 - r - 1, 7 + r]) s.rect(x, 7, 2, 2, p[1]);
  if (o.lid) {
    s.ellipse(8, 7, r * 0.8, r * 0.45, p[3]);
    s.disc(8, 6.5, 0.9, p[0]);
  } else {
    s.ellipse(8, 7.2, r * 0.76, r * 0.5, p[0]);
    if (o.fill) s.ellipse(8, 7.6, r * 0.66, r * 0.4, hex(o.fill));
  }
};
export const bowl = (c: C, fill?: C, bits?: C): Paint => (s, r) => {
  const p = ramp(c);
  s.ellipse(8, 9, 6, 4.6, p[2]);
  s.dome(8, 9, 7, 0.35);
  s.ellipse(8, 8.2, 4.8, 3.2, fill ? hex(fill) : p[0]);
  if (bits) for (let k = 0; k < 6; k++) s.set(5 + r.int(6), 7 + r.int(3), hex(bits));
};
/** A bag tied at the neck, or standing open on what fills it. */
export const sack = (c: C, o: { r?: number; tie?: C; open?: C; mark?: C } = {}): Paint => (s) => {
  const p = ramp(c), r = o.r ?? 5.4, top = Math.round(15 - r * 2);
  s.ellipse(8, 15 - r, r, r, p[2]);
  if (!o.open) s.rect(6, top - 2, 4, 4, p[2]);
  s.dome(7, 14 - r, r + 1.6, 0.38);
  if (o.open) {
    s.ellipse(8, top + 2, r * 0.8, r * 0.5, p[1]);
    s.ellipse(8, top + 2, r * 0.62, r * 0.36, hex(o.open));
  } else s.rect(6, top, 4, 1, hex(o.tie ?? ROPE));
  if (o.mark) s.rect(7, Math.round(14.5 - r), 2, 2, hex(o.mark));
};
export const satchel = (c: C, clasp: C): Paint => (s) => {
  const p = ramp(c);
  for (let a = Math.PI; a < Math.PI * 2; a += 0.05) s.disc(8 + Math.cos(a) * 5, 7 + Math.sin(a) * 5, 0.8, p[1]);
  s.rect(3, 6, 10, 8, p[2]);
  s.rect(3, 6, 10, 4, p[3]);
  s.line(3, 10, 12, 10, p[0]);
  s.rect(7, 9, 2, 2, hex(clasp));
};
export const pack = (w: number, h: number, c: C): Paint => (s) => {
  const p = ramp(c), x = Math.round(8 - w / 2), y = Math.round(9 - h / 2);
  s.rect(x, y, w, h, p[2]);
  s.rect(x, y, w, Math.ceil(h * 0.4), p[3]);
  s.rect(x + 1, y - 1, w - 2, 2, hex('#b8a070'));
  for (const k of [2, w - 3]) s.rect(x + k, y, 1, h, p[0]);
  s.rect(x + 2, y + h - 4, w - 4, 3, p[1]);
};
export const basket = (fill?: C): Paint => (s, r) => {
  const p = ramp(STRAW);
  s.ellipse(8, 9.5, 6, 4.8, p[2]);
  for (let y = 5; y < 15; y++) for (let x = 2; x < 14; x++) if (s.alpha(x, y) && (x + y * 2) % 4 < 2) s.set(x, y, p[1]);
  s.ellipse(8, 8, 5, 2.8, fill ? hex(fill) : p[0]);
  if (fill) speckIn(s, r, fill, 8, 8, 4.4, 2.2);
  for (let a = Math.PI; a < Math.PI * 2; a += 0.05) s.disc(8 + Math.cos(a) * 5.4, 8 + Math.sin(a) * 6, 0.7, p[3]);
};
export const chest = (c: C, band: C, w = 14, h = 10, mark?: C): Paint => (s) => {
  const p = ramp(c), b = ramp(band), x = Math.round(8 - w / 2), y = Math.round(9 - h / 2), lid = Math.ceil(h * 0.42);
  s.rect(x, y, w, h, p[2]);
  s.rect(x, y, w, lid, p[3]);
  s.rect(x, y + lid, w, 1, p[0]);
  for (const k of [1, w - 2]) s.rect(x + k, y, 1, h, b[2]);
  if (mark) {
    s.rect(7, y + 2, 2, 6, hex(mark));
    s.rect(5, y + 4, 6, 2, hex(mark));
  } else s.rect(7, y + lid - 1, 2, 2, hex(GOLD));
};
/** Goods of trade: an open crate and what fills it. */
export const crate = (fill: C, o: 'heap' | 'bars' | 'rolls' | 'jars' | 'lumps' = 'heap'): Paint => (s, r) => {
  const p = ramp(PALE), f = ramp(fill, 1.1);
  s.rect(1, 3, 14, 12, p[2]);
  s.rect(3, 5, 10, 8, p[0]);
  if (o === 'heap') {
    s.rect(3, 5, 10, 8, f[2]);
    speckIn(s, r, fill, 8, 9, 5, 4);
  } else if (o === 'bars') for (let y = 5; y < 13; y += 2) s.rect(3 + (y % 4 === 1 ? 0 : 1), y, 9, 1, f[y % 4 === 1 ? 3 : 4]);
  else if (o === 'rolls') for (let x = 3; x < 12; x += 3) {
    s.rect(x, 5, 3, 8, f[2]);
    s.rect(x, 5, 1, 8, f[4]);
    s.rect(x + 2, 5, 1, 8, f[0]);
  } else if (o === 'jars') for (const [x, y] of [[5.5, 6.5], [10.5, 6.5], [5.5, 11.5], [10.5, 11.5]]) {
    s.disc(x, y, 1.9, f[2]);
    s.set(x - 1, y - 1, f[4]);
  } else for (let k = 0; k < 9; k++) {
    const x = 4 + r.int(8), y = 6 + r.int(6);
    s.disc(x + 0.5, y + 0.5, 1.4, f[1 + r.int(3)]);
    s.set(x, y, f[4]);
  }
  s.frame(1, 3, 14, 12, p[1]);
  s.rect(1, 3, 14, 1, p[4]);
};

// ---- Stuffs -----------------------------------------------------------------------------------------------
export const lump = (c: C, o: { vein?: C; r?: number; glint?: boolean } = {}): Paint => (s, r) => {
  const p = ramp(c), R = o.r ?? 4.4;
  s.ellipse(8, 9, R, R * 0.82, p[2]);
  s.disc(8 - R * 0.35, 9 - R * 0.3, R * 0.6, p[2]);
  s.disc(8 + R * 0.45, 9 + R * 0.05, R * 0.55, p[2]);
  s.dome(8, 8.6, R + 1, 0.5);
  if (o.vein) speck(s, r, o.vein, Math.round(R * 3));
  if (o.glint) s.rect(6, 7, 2, 1, hex('#e8ecf4'));
};
export const heap = (c: C, w = 5.4): Paint => (s, r) => {
  const p = ramp(c);
  poly(s, [[8 - w, 13], [8 - w * 0.5, 8.5], [8, 6], [8 + w * 0.5, 8.5], [8 + w, 13], [8, 14.4]], p[2]);
  for (let y = 5; y < 15; y++) for (let x = 1; x < 15; x++) if (s.alpha(x, y) && r.chance(0.4)) s.set(x, y, p[r.pick([1, 3, 4])]);
};
export const bar = (c: C, small = false): Paint => (s) => {
  const p = ramp(c, 1.2), k = small ? 2 : 0;
  poly(s, [[1 + k, 10], [4 + k, 5.5 + k * 0.5], [15 - k, 5.5 + k * 0.5], [12 - k, 10]], p[4]);
  poly(s, [[1 + k, 10], [12 - k, 10], [12 - k, 13.5 - k * 0.5], [1 + k, 13.5 - k * 0.5]], p[2]);
  poly(s, [[12 - k, 10], [15 - k, 5.5 + k * 0.5], [15 - k, 9], [12 - k, 13.5 - k * 0.5]], p[1]);
};
export const brick = (c: C, w = 12, h = 6, bits?: C): Paint => (s, r) => {
  const p = ramp(c), x = Math.round(8 - w / 2), y = Math.round(9 - h / 2);
  s.rect(x, y, w, h, p[2]);
  s.rect(x, y, w, 2, p[4]);
  s.rect(x, y + h - 1, w, 1, p[1]);
  if (bits) speck(s, r, bits, 7);
  for (let k = 0; k < 4; k++) s.tone(x + 1 + r.int(w - 2), 8 + r.int(3), -0.15);
};
export const gem = (c: C, w: number, cut = true): Paint => (s) => {
  const p = ramp(c, 1.4);
  poly(s, [[8 - w, 8], [8 - w * 0.5, 8 - w], [8 + w * 0.5, 8 - w], [8 + w, 8], [8, 8 + w * 1.2]], p[2]);
  if (cut) {
    s.line(8 - w + 1, 8, 7 + w - 1, 8, p[1]);
    s.set(7, 6, hex('#ffffff'));
    s.set(6, 7, p[4]);
  } else s.dome(8, 8, w + 1, 0.4);
};
/** Stalks tied about the middle; `ears`, what they bear at the head. */
export const bundle = (c: C, tie: C, o: { ears?: C; wide?: number; short?: boolean } = {}): Paint => (s, r) => {
  const p = ramp(c), w = o.wide ?? 3, a = o.short ? 3.5 : 2, n = 11;
  for (let k = 0; k < n; k++) {
    const t = (k / (n - 1) - 0.5) * 2, e = r.range(-0.8, 0.8);
    s.line(a + t * w * 0.6, 15 - a + t * w * 0.6, 14.5 - a + t * w + e, a + 0.5 + t * w + e, p[r.pick([1, 2, 3, 4])]);
    if (o.ears) s.disc(14.5 - a + t * w + e, a + 0.8 + t * w + e, 1, ramp(o.ears)[r.pick([2, 3, 4])]);
  }
  s.line(8 - w * 0.7, 8 - w * 0.7, 7.5 + w * 0.7, 7.5 + w * 0.7, hex(tie));
};
export const hank = (c: C, w = 4.6): Paint => (s) => {
  const p = ramp(c);
  for (let k = 0; k < 4 && w - k * 0.9 > 1; k++) s.ring(8, 8.5, w - 0.8 - k * 0.9, w - k * 0.9, p[[2, 4, 1, 3][k]]);
  s.thick(7 + w, 10, 9 + w, 13, 1, p[2]);
};
export const ball = (c: C, w: number): Paint => (s) => {
  const p = ramp(c);
  s.disc(8, 9, w, p[2]);
  s.dome(8, 9, w, 0.45);
  for (let k = -2; k <= 2; k++) for (let x = Math.ceil(8 - w); x < 8 + w; x++) {
    const y = Math.round(9 + k * 1.6 - (x - 8) * 0.4);
    if (s.alpha(x, y)) s.blend(x, y, p[k % 2 ? 0 : 4], 0.5);
  }
};
export const roll = (c: C, tie?: C): Paint => (s) => {
  const p = ramp(c);
  s.thick(4.5, 11.5, 11.5, 4.5, 6, p[2]);
  s.thick(3.4, 10, 10, 3.4, 1.4, p[4]);
  if (tie) for (const k of [0, 4]) s.line(5 + k, 7 - k, 9 + k, 11 - k, hex(tie));
  s.disc(4.5, 11.5, 2.8, p[1]);
  s.disc(4.5, 11.5, 1.8, p[3]);
  s.disc(4.5, 11.5, 0.8, p[0]);
};
export const folded = (c: C): Paint => (s) => {
  const p = ramp(c);
  s.rect(3, 4, 10, 9, p[2]);
  s.rect(3, 4, 10, 2, p[4]);
  for (const y of [7, 10]) s.rect(3, y, 10, 1, p[1]);
  s.rect(3, 12, 10, 1, p[0]);
};
/** A beast's skin laid flat: a fur with its tail, or a scraped hide; striped, spotted or scaled. */
export const skin = (c: C, k: number, o: { fur?: boolean; mark?: 'stripes' | 'spots' | 'scales' } = {}): Paint => (s, r) => {
  const p = ramp(c);
  const half: Pt[] = [[2, -6], [3, -4], [6, -5], [6, -3], [4, -1], [4, 2], [6, 4], [5, 6], [2, 4], [0, 5]];
  poly(s, [...half, ...half.slice(0, -1).reverse().map(([x, y]): Pt => [-x, y])].map(([x, y]): Pt => [8 + x * k, 8 + y * k]), p[2]);
  if (o.fur) {
    s.thick(8, 8 + 4 * k, 8 + k, 8 + 7 * k, 1.6 * k + 0.6, p[2]);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (s.alpha(x, y) && r.chance(0.3)) s.set(x, y, p[r.pick([1, 3])]);
    s.line(8, 8 - 4 * k, 8, 8 + 3 * k, p[1]);
  } else s.dome(8, 8, 8, 0.25);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (!s.alpha(x, y)) continue;
    if (o.mark === 'stripes' && y % 3 === 0 && Math.abs(x - 7.5) > 1) s.set(x, y, p[0]);
    if (o.mark === 'scales' && (x + (y % 2)) % 2 === 0) s.set(x, y, p[y % 2 ? 1 : 3]);
  }
  if (o.mark === 'spots') speck(s, r, '#3a2a1c', 9);
};

// ---- Food --------------------------------------------------------------------------------------------------
export const fruit = (c: C, w: number, o: { stalk?: C; leaf?: C; long?: number } = {}): Paint => (s) => {
  const p = ramp(c, 1.1), h = w * (o.long ?? 1), top = Math.round(9 - h);
  s.ellipse(8, 9, w, h, p[2]);
  s.dome(7.6, 8.6, w + 0.6, 0.5);
  s.set(8 - w * 0.4, 9 - w * 0.5, tone(p[4], 0.4));
  if (o.stalk) s.rect(8, top - 1, 1, 2, hex(o.stalk));
  if (o.leaf) dots(o.leaf, [[9, top - 1], [10, top - 2], [10, top - 1]])(s, new Rng(1));
};
export const cluster = (c: C, n: number, w: number, leaf?: C): Paint => (s, r) => {
  const p = ramp(c, 1.2);
  for (let k = 0; k < n; k++) {
    const a = k * 2.4, d = Math.sqrt(k / n) * 3.8, x = 8 + Math.cos(a) * d, y = 9 + Math.sin(a) * d * 0.9;
    s.disc(x, y, w, p[1 + r.int(3)]);
    s.set(Math.floor(x - 0.5), Math.floor(y - 0.5), p[4]);
  }
  if (leaf) for (const [x, y] of [[6, 5], [7, 4], [8, 5], [9, 5], [10, 4], [8, 3]]) s.set(x, y, hex(leaf));
};
export const root = (c: C, top: C, shape: 'long' | 'round' | 'thin'): Paint => (s) => {
  const p = ramp(c, 1.1), g = ramp(top, 1.1);
  if (shape === 'round') {
    s.disc(7.5, 9.5, 3.8, p[2]);
    s.dome(7.5, 9.5, 4, 0.45);
    s.line(4, 12, 2, 14, p[1]);
  } else {
    const w = shape === 'thin' ? 2.2 : 3.6;
    for (let t = 0; t <= 1; t += 0.04) s.disc(3 + t * 7.5, 13 - t * 7.5, Math.max(0.6, (w / 2) * (0.3 + 0.7 * t)), p[t > 0.5 ? 3 : 2]);
    for (const k of [0.4, 0.7]) s.set(3 + k * 7.5, 13.5 - k * 7.5, p[1]);
  }
  for (const [dx, dy] of [[3, -1], [2, -3], [4, -2], [1, -2], [3, -3], [0, -3]]) s.line(10, 6, 10 + dx, 6 + dy, g[2 + ((dx + 4) % 3)]);
};
export const leafy = (c: C, w: number): Paint => (s, r) => {
  const p = ramp(c, 1.2);
  for (let k = 0; k < 9; k++) {
    const a = k * 0.7 + 0.3, d = k ? w * 0.55 : 0;
    s.disc(8 + Math.cos(a) * d, 8.5 + Math.sin(a) * d, w * 0.5, p[1 + (k % 3)]);
  }
  s.disc(8, 8.5, w * 0.42, p[4]);
  for (let k = 0; k < 5; k++) s.line(8, 8.5, 8 + Math.cos(k * 1.3) * w * 0.8, 8.5 + Math.sin(k * 1.3) * w * 0.8, p[r.pick([3, 4])]);
};
export const pods = (c: C, bean: C): Paint => (s) => {
  const p = ramp(c, 1.1);
  for (const o of [0, 3]) {
    for (let t = 0; t <= 1; t += 0.05) s.disc(3 + o + t * 7, 10 + o - t * 6 - Math.sin(t * 3.1) * 0.8, 1.5 * Math.sin(0.5 + t * 2.2), p[2]);
    for (const t of [0.25, 0.5, 0.75]) s.set(3 + o + t * 7, 9.4 + o - t * 6, hex(bean));
  }
};
export const loaf = (c: C, crust: C): Paint => (s) => {
  s.ellipse(8, 9, 6, 4.3, ramp(c)[2]);
  s.dome(7.6, 8, 7, 0.45);
  for (const x of [5, 8, 11]) s.line(x - 1, 10, x + 1, 7, hex(crust));
};
export const cheese = (c: C, rind: C): Paint => (s) => {
  const p = ramp(c);
  poly(s, [[2, 9], [11, 4], [14.5, 7.5], [2.5, 12]], p[4]);
  poly(s, [[2, 9.5], [14.5, 7.5], [14.5, 11], [2.5, 13.5]], p[2]);
  s.line(12, 4, 14, 7, hex(rind));
  for (const [x, y] of [[6, 11], [10, 10], [12, 9]]) s.set(x, y, p[0]);
};
export const joint = (c: C, fat: C): Paint => (s) => {
  const p = ramp(c, 1.1);
  rod(s, 10.5, 5.5, 14, 2, 1.8, '#efe6d0');
  s.disc(14, 1.8, 1.1, hex('#f8f2e2'));
  s.disc(14.6, 3, 1, hex('#efe6d0'));
  s.ellipse(7, 9.5, 5.2, 4.4, p[2]);
  s.dome(6.6, 9, 6, 0.4);
  s.line(3, 8, 7, 6, hex(fat));
  s.line(4, 12, 9, 11, hex(fat));
};
export const strips = (c: C): Paint => (s) => {
  const p = ramp(c, 1.1);
  for (const [x, y] of [[2, 9], [4, 11], [6, 13]]) {
    s.thick(x, y, x + 7, y - 6, 2.2, p[2]);
    s.line(x, y - 1, x + 6, y - 7, p[4]);
  }
};
export type FishShape = 'fish' | 'eel' | 'flat' | 'crayfish';
/** A fish: whole, gutted (a red slit) or roasted; an eel is long, a flatfish round, a crayfish clawed. */
export const fish = (back: C, belly: C, how: 'whole' | 'gutted' | 'roast', shape: FishShape = 'fish', len = 1): Paint => (s) => {
  const roast = how === 'roast', mix = (c: C, t: C): RGB => (roast ? (hex(c).map((v, i) => Math.round(v * 0.3 + hex(t)[i] * 0.7)) as RGB) : hex(c));
  const b = mix(back, '#9a5422'), v = mix(belly, '#d08a44'), eye = hex(roast ? '#e8dcc0' : '#101010'), slit = hex(how === 'gutted' ? '#d0342c' : '#4a2a14');
  if (shape === 'crayfish') {
    s.ellipse(8, 9, 2.4, 4, b);
    s.rect(6, 12, 4, 1, v);
    s.rect(6, 14, 4, 1, v);
    for (const d of [-1, 1]) {
      s.line(8 + d * 2, 7, 8 + d * 4, 3, b);
      s.disc(8 + d * 4.4, 3, 1.5, v);
      for (const y of [8, 10]) s.line(8 + d * 2, y, 8 + d * 4, y + 1, b);
    }
    if (how !== 'whole') s.line(8, 6, 8, 11, slit);
    return;
  }
  if (shape === 'eel') {
    for (let t = 0; t <= 1; t += 0.02) s.disc(2.5 + t * 11, 9 + Math.sin(t * 7) * 3.4, 1.5 - t * 0.6, b);
    for (let t = 0.1; t <= 0.9; t += 0.02) s.set(2 + t * 11, 9 + Math.sin(t * 7) * 3.4, v);
    if (how !== 'whole') for (let t = 0.25; t < 0.65; t += 0.02) s.set(2 + t * 11, 9 + Math.sin(t * 7) * 3.4, slit);
    s.set(2, 8, eye);
    return;
  }
  if (shape === 'flat') {
    poly(s, [[11, 9], [15, 6], [15, 12]], b);
    s.ellipse(7.5, 9, 5.2, 4, b);
    for (const [x, y] of [[7, 7], [9, 10], [6, 11]]) s.set(x, y, v);
    s.set(4, 8, eye);
    s.set(5, 7, eye);
  } else {
    const L = 5.2 * len, tail = 6.4 + L;
    poly(s, [[tail - 1, 9], [Math.min(15.5, tail + 2.6), 5.8], [tail + 1.2, 9], [Math.min(15.5, tail + 2.6), 12.2]], b);
    s.ellipse(7, 9, L, 2.9 * len, b);
    for (let y = 9; y < 14; y++) for (let x = 0; x < tail - 1; x++) if (s.alpha(x, y)) s.set(x, y, v);
    s.line(6, 8.4 - 2.9 * len, 8, 8.4 - 2.9 * len, b);
    s.set(9 - L, 8, eye);
    s.line(11 - L, 7, 11 - L, 10, tone(b, -0.35));
  }
  if (how === 'gutted') s.line(6, 10, 9, 10, slit);
  if (how === 'roast') for (const x of [6, 9]) s.line(x, 7, x + 1, 10, slit);
};
export const pie = (c: C, fill: C | null): Paint => (s) => {
  const p = ramp(c);
  s.disc(8, 9, 5.6, p[2]);
  s.ring(8, 9, 4.4, 5.8, p[1]);
  s.dome(8, 9, 6, 0.3);
  if (fill) for (const [x, y] of [[8, 6], [6, 9], [9, 10]]) s.line(x, y, x + 1, y + 1, hex(fill));
};

// ---- Paper, metalwork and small things ------------------------------------------------------------------------
export const book = (c: C, mark: C, shape: 'bar' | 'cross' | 'star' | 'disc' = 'bar'): Paint => (s) => {
  const p = ramp(c), m = hex(mark);
  s.rect(3, 2, 10, 12, p[2]);
  s.rect(3, 2, 2, 12, p[0]);
  s.rect(12, 3, 1, 11, hex('#efe6cc'));
  s.rect(3, 13, 10, 1, hex('#d8ccaa'));
  s.rect(5, 2, 7, 1, p[4]);
  if (shape === 'bar') s.rect(6, 6, 5, 2, m);
  else if (shape === 'cross') {
    s.rect(8, 4, 1, 7, m);
    s.rect(6, 6, 5, 1, m);
  } else if (shape === 'star') dots(mark, [[8, 5], [8, 9], [6, 7], [10, 7], [8, 7], [7, 6], [9, 8], [7, 8], [9, 6]])(s, new Rng(1));
  else s.disc(8.5, 7.5, 2, m);
};
export const paper = (kind: 'letter' | 'map' | 'chart'): Paint => (s) => {
  const p = ramp('#e8dab4');
  if (kind === 'letter') {
    s.rect(3, 5, 10, 7, p[3]);
    s.line(3, 5, 8, 9, p[1]);
    s.line(12, 5, 8, 9, p[1]);
    s.disc(8, 9.5, 1.4, hex(RED));
    return;
  }
  s.rect(2, 3, 12, 10, p[2]);
  s.rect(2, 3, 1, 10, p[4]);
  if (kind === 'chart') {
    s.rect(3, 4, 10, 8, hex('#9cc4d4'));
    poly(s, [[3, 4], [8, 4], [6, 8], [3, 9]], p[1]);
    for (let k = 0; k < 7; k++) s.set(6 + k, 10 - (k >> 1), hex('#2a4a6a'));
    return;
  }
  for (const [a, b, d, e] of [[4, 11, 6, 8], [6, 8, 9, 9], [9, 9, 11, 6]]) s.line(a, b, d, e, hex('#7a5a34'));
  dots('#c02a20', [[11, 5], [10, 4], [12, 4], [10, 6], [12, 6]])(s, new Rng(1));
};
export const ring = (c: C, stone?: C, w = 3): Paint => (s) => {
  const p = ramp(c, 1.2);
  s.ring(8, 9, w - 1.2, w, p[2]);
  s.set(8 - w, 8, p[4]);
  s.set(7, 9 - w, p[4]);
  if (stone) {
    s.rect(7, 8 - w - 1, 2, 2, hex(stone));
    s.set(7, 8 - w - 1, hex('#ffffff'));
  }
};
export const chainOf = (c: C, pend?: C, beads = false): Paint => (s) => {
  const p = ramp(c, 1.2);
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2, x = 8 + Math.cos(a) * 4.8, y = 7 + Math.sin(a) * 4;
    s.disc(x, y, beads ? 1.2 : 0.8, p[k % 2 ? 2 : 4]);
  }
  if (pend) {
    s.disc(8, 12.5, 1.9, hex(pend));
    s.set(7, 12, hex('#ffffff'));
  }
};
export const kit = (c: C, tools: C[]): Paint => (s) => {
  const p = ramp(c);
  s.rect(2, 4, 12, 9, p[2]);
  s.rect(2, 4, 12, 1, p[4]);
  s.rect(2, 12, 12, 1, p[0]);
  tools.forEach((d, i) => s.rect(4 + i * 2, 5, 1, 6, hex(d)));
  s.rect(2, 9, 12, 1, p[1]);
};
/** A tapering curve: a horn, a tusk, a claw. */
export const horn = (c: C, w: number, len: number): Paint => (s) => {
  const p = ramp(c);
  for (let t = 0; t <= 1; t += 0.03) s.disc(8 - len + t * len * 2, 11 - Math.sin(t * 2.2) * len * 0.8 + t * 1.5, Math.max(0.6, w * (1 - t * 0.85)), p[t < 0.3 ? 1 : t < 0.7 ? 2 : 4]);
};
export const bone = (len: number): Paint => (s) => {
  const p = ramp('#e4dcc4');
  s.thick(8 - len, 8 + len, 8 + len, 8 - len, 1.9, p[3]);
  for (const k of [-1, 1]) for (const d of [-1, 1]) s.disc(8 + k * len + d, 8 - k * len + d, 1.4, p[k < 0 ? 2 : 4]);
};
/** A four-footed beast lying on its side (dead), or standing (`up`). */
export const beast = (c: C, belly: C, k = 1, up = false): Paint => (s) => {
  const p = ramp(c), hx = 8.5 - 5.4 * k, hy = up ? 6.4 : 8.4;
  for (const x of [-3, -1.4, 2, 3.6]) if (up) s.rect(8.5 + x * k, 11, 1, 4 * k, p[1]); else s.line(8.5 + x * k, 11, 7 + x * k, 11 + 3.4 * k, p[1]);
  s.ellipse(9, 9, 5 * k, 3.4 * k, p[2]);
  s.disc(hx, hy, 2 * k, p[2]);
  s.dome(8, 8, 7, 0.35);
  s.ellipse(9, 9 + 2 * k, 3.4 * k, 1.1, hex(belly));
  s.set(hx - 0.8, hy - 0.6, hex('#181008'));
};
export const bird = (c: C, belly: C, bill: C, comb?: C): Paint => (s) => {
  const p = ramp(c);
  s.ellipse(8.5, 9.5, 4, 3, p[2]);
  poly(s, [[11, 8], [14.5, 5], [13.5, 10]], p[1]);
  s.disc(4.8, 6.4, 1.9, p[2]);
  s.dome(8, 8, 7, 0.35);
  s.ellipse(8, 11, 2.6, 1.2, hex(belly));
  s.rect(2, 6, 1, 1, hex(bill));
  s.line(7, 13, 7, 14, hex(bill));
  s.line(10, 13, 10, 14, hex(bill));
  s.set(4, 6, hex('#181008'));
  if (comb) dots(comb, [[4, 4], [5, 3], [6, 4]])(s, new Rng(1));
};
export const still = (body: C): Paint => (s) => {
  const p = ramp(body);
  s.disc(6, 10, 4, p[2]);
  s.dome(5.5, 9.5, 4.6, 0.5);
  s.rect(5, 4, 3, 3, p[3]);
  for (let t = 0; t <= 1; t += 0.05) s.disc(7 + t * 7, 4 + t * t * 7, 1, p[3]);
};
