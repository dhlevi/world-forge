/** The pixels of a portrait (game/draw/portrait.ts, portrait-others.ts): colours, and a square of them that knows what each is of. */

/** The picture is this many pixels square. */
export const PORTRAIT_PX = 32;

export type RGB = [number, number, number];
export const N = PORTRAIT_PX, CX = N / 2;
/** What a pixel of the figure is (for dirt, blood and wounds to know where they fall). */
export const SKIN = 1, HAIR = 2, CLOTH = 3, METAL = 4;

export const hex = (h: string): RGB => {
  const n = parseInt(h.replace('#', ''), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Lighter toward a warm light, darker toward a cool shadow. */
export const tone = (c: RGB, k: number): RGB => (k >= 0 ? mix(c, [255, 244, 222], k) : mix(c, [26, 18, 44], -k));
/** How far a column is from the middle (0 for the two middle columns). */
export const off = (x: number) => (x < CX ? CX - 1 - x : x - CX);

export class Pix {
  readonly px = new Uint8ClampedArray(N * N * 4);
  readonly what = new Uint8Array(N * N);

  set(x: number, y: number, c: RGB, what: number): void {
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    const i = y * N + x;
    this.px.set([c[0], c[1], c[2], 255], i * 4);
    this.what[i] = what;
  }

  at(x: number, y: number): number {
    return x < 0 || y < 0 || x >= N || y >= N ? 0 : this.what[y * N + x];
  }

  get(x: number, y: number): RGB {
    const i = (y * N + x) * 4;
    return [this.px[i], this.px[i + 1], this.px[i + 2]];
  }

  /** Paints over a pixel of the figure (never the air about it). */
  over(x: number, y: number, c: RGB, t = 1): void {
    x = Math.round(x);
    y = Math.round(y);
    const w = this.at(x, y);
    if (w) this.set(x, y, mix(this.get(x, y), c, t), w);
  }

  shade(x: number, y: number, k: number): void {
    const w = this.at(x, y);
    if (w) this.set(x, y, tone(this.get(x, y), k), w);
  }

  /** A row about the middle: the columns from `inner` to `half` away from it, on both sides. */
  row(y: number, half: number, c: RGB, what: number, inner = 0): void {
    for (let x = 0; x < N; x++) if (off(x) >= inner && off(x) < half) this.set(x, y, c, what);
  }

  /** A blotch of colour worked into the figure about a point. */
  blotch(x: number, y: number, r: number, c: RGB, t: number): void {
    for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= r) this.over(x + dx, y + dy, c, t * (d > r - 1 ? 0.6 : 1));
    }
  }
}

/** A dark line about the figure. */
export function outline(P: Pix): void {
  const rim: [number, number][] = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (P.at(x, y) && ((x > 0 && !P.at(x - 1, y)) || (x < N - 1 && !P.at(x + 1, y)) || (y > 0 && !P.at(x, y - 1)))) rim.push([x, y]);
  }
  for (const [x, y] of rim) P.shade(x, y, -0.48);
}

/** The picture, with the ground behind the figure: lit from within, if by a light of its own. */
export function framed(P: Pix, glow?: { c: RGB; x: number; y: number; r: number }): Uint8ClampedArray {
  const out = P.px;
  for (let y = 0; y < N; y++) {
    const bg = mix([44, 52, 70], [26, 31, 43], y / (N - 1));
    for (let x = 0; x < N; x++) if (!P.at(x, y)) {
      const c = glow ? mix(bg, glow.c, 0.62 * Math.max(0, 1 - Math.hypot(x - glow.x, y - glow.y) / glow.r) ** 1.4) : bg;
      out.set([c[0], c[1], c[2], 255], (y * N + x) * 4);
    }
  }
  return out;
}
