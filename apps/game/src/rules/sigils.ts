/**
 * Sigils (docs/design/magic.md, Stage M7): a figure made from a name, after the old way (the
 * name's letters as points on three rings, joined in order); which peoples keep a hidden true name,
 * and what it is; what a sigil lets a spell do. The play is game/magic/sigils.ts.
 *
 * - **The figure:** each letter has its point on one of three rings, fixed for a seed (a people's
 *   script, or the caster's own), so names in one script share their points; repeats count once.
 * - **Hidden names:** one people in four keeps a true name hidden from strangers (by the people,
 *   the same each time); the true name is of the people's own sounds, made from the person.
 * - **Spells through a sigil** (the named emit): cursing at any distance (Bind with Curse),
 *   scrying (Sense with Mind or Spirit), calling (Bind with Spirit).
 *
 * Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import type { SpellData } from '../actors/components';

/** A figure's points, in a box 100 across, for a text in a seed's script. */
export function sigilPoints(seed: string, text: string): [number, number][] {
  const letters = text.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').split('').filter((ch, i, a) => ch !== a[i - 1]);
  const at = (ch: string): [number, number] => {
    const h = hashString(`${seed}:sigil:${ch}`);
    const ring = h % 3, k = (h >>> 3) % 9;
    // On the right half only (from play, 13 December 2026): the figure is mirrored to stand balanced (sigilArt).
    const a = -Math.PI / 2 + (k / 8) * Math.PI;
    const rr = 34 * [0.35, 0.7, 1][ring];
    return [Math.round((50 + Math.cos(a) * rr) * 10) / 10, Math.round((50 + Math.sin(a) * rr) * 10) / 10];
  };
  const raw = (letters.length > 1 ? letters : [...letters, 'n', 'a']).map(at);
  // Grown to fill the rings, so a figure of a few close points is not lost in them.
  const far = Math.max(...raw.map(([x, y]) => Math.hypot(x - 50, y - 50)));
  const k = far > 0 ? Math.min(2.6, 34 / far) : 1;
  const pts = raw.map(([x, y]) => [Math.round((50 + (x - 50) * k) * 10) / 10, Math.round((50 + (y - 50) * k) * 10) / 10] as [number, number]);
  return pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
}

/** A sigil drawn: its rings, strokes and marks, in a box 100 across (shown by screens/views/SigilFigure.vue). */
export interface SigilArt {
  /** Rings about the figure: radius and stroke width. */
  rings: { r: number; w: number }[];
  /** Strokes as SVG path data: width, and whether it is the figure's own (traced) or its mirror and ornament. */
  paths: { d: string; w: number; main?: boolean }[];
  /** Marks: filled or open circles. */
  dots: { x: number; y: number; r: number; fill?: boolean }[];
}

/**
 * A sigil drawn after the old way (as the core's sigilSvg): the figure's points joined in order,
 * some strokes bowed, from a small ring to a closing bar or ring, mirrored to stand balanced,
 * inside a double ring marked with ticks and small signs, the same each time for a seed and text.
 */
export function sigilArt(seed: string, text: string): SigilArt {
  const pts = sigilPoints(seed, text);
  if (pts.length < 2) pts.push([50, 84]);
  const rnd = mulberry32(hashString(`${seed}:art:${text}`));
  const f = (n: number) => Math.round(n * 10) / 10;
  const bows = pts.slice(1).map(() => (rnd() < 0.4 ? (rnd() < 0.5 ? -1 : 1) * (0.2 + rnd() * 0.3) : 0));
  const dot = rnd() < 0.6, bar = rnd() < 0.5;
  const path = (ps: [number, number][], flip: number) => {
    let d = `M${f(ps[0][0])},${f(ps[0][1])}`;
    for (let i = 1; i < ps.length; i++) {
      const [x0, y0] = ps[i - 1], [x1, y1] = ps[i], bw = bows[i - 1] * flip;
      d += bw ? `Q${f((x0 + x1) / 2 - (y1 - y0) * bw)},${f((y0 + y1) / 2 + (x1 - x0) * bw)} ${f(x1)},${f(y1)}` : `L${f(x1)},${f(y1)}`;
    }
    return d;
  };
  const out: SigilArt = { rings: [{ r: 47, w: 1.6 }, { r: 40, w: 0.7 }], paths: [], dots: [] };
  // The ticks and signs between the rings.
  const n = 8 + (hashString(`${seed}:ticks`) % 3) * 4;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const kind = hashString(`${seed}:tick:${i % (n / 2)}`) % 3;
    if (kind === 0) out.paths.push({ d: `M${f(50 + c * 40)},${f(50 + s * 40)}L${f(50 + c * 47)},${f(50 + s * 47)}`, w: 0.7 });
    else if (kind === 1) out.dots.push({ x: f(50 + c * 43.5), y: f(50 + s * 43.5), r: 1, fill: true });
    else out.paths.push({ d: `M${f(50 + c * 41.5 - s * 1.6)},${f(50 + s * 41.5 + c * 1.6)}L${f(50 + c * 45.5)},${f(50 + s * 45.5)}L${f(50 + c * 41.5 + s * 1.6)},${f(50 + s * 41.5 - c * 1.6)}`, w: 0.7 });
  }
  out.paths.push({ d: 'M50,8V92', w: 0.5 });
  const mirror = pts.map(([x, y]) => [100 - x, y] as [number, number]);
  for (const [ps, flip] of [[mirror, -1], [pts, 1]] as [[number, number][], number][]) {
    out.paths.push({ d: path(ps, flip), w: 2, main: flip === 1 });
    if (dot && ps.length > 2) out.dots.push({ x: ps[1][0], y: ps[1][1], r: 1.6, fill: true });
    out.dots.push({ x: ps[0][0], y: ps[0][1], r: 2.6 });
    const [ex, ey] = ps[ps.length - 1], [px, py] = ps[ps.length - 2];
    const a = Math.atan2(ey - py, ex - px) + Math.PI / 2, b = 4;
    if (bar) out.paths.push({ d: `M${f(ex + Math.cos(a) * b)},${f(ey + Math.sin(a) * b)}L${f(ex - Math.cos(a) * b)},${f(ey - Math.sin(a) * b)}`, w: 2 });
    else out.dots.push({ x: ex, y: ey, r: 2.8 });
  }
  return out;
}

/** The text a spell's figure is made from: its parts. */
const spellText = (sp: SpellData) => `${sp.effect}${sp.elements.join('')}${sp.emit}${sp.duration}${sp.focus ?? ''}`;

/** A spell's figure: its parts as a sigil in a script (the caster's people's). */
export function spellFigure(sp: SpellData, script: string): [number, number][] {
  return sigilPoints(script, spellText(sp));
}

/** A spell's figure drawn (sigilArt). */
export const spellArt = (sp: SpellData, script: string): SigilArt => sigilArt(script, spellText(sp));

/** Whether a people keeps a hidden true name (one in four, the same each time). */
export const hidesNames = (culture: number | undefined): boolean => culture !== undefined && hashString(`truename|${culture}`) % 4 === 0;

const SOUNDS = ['ae', 'an', 'ar', 'ath', 'el', 'en', 'ir', 'is', 'ol', 'or', 'ul', 'un', 'yr', 'ev', 'ith', 'ash', 'om', 'ess'];
const STARTS = ['b', 'd', 'g', 'k', 'l', 'm', 'n', 'r', 's', 't', 'v', 'th', 'h', 'f', 'w'];

/** A person's hidden true name (the same each time), of their people's sounds. */
export function trueNameOf(personId: string, culture: number | undefined): string {
  const r = mulberry32(hashString(`truename|${personId}|${culture ?? 0}`));
  const n = 2 + Math.floor(r() * 2);
  let s = '';
  for (let i = 0; i < n; i++) s += STARTS[Math.floor(r() * STARTS.length)] + SOUNDS[Math.floor(r() * SOUNDS.length)];
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** What a spell through a sigil does (null: it does nothing through one). */
export function namedUse(sp: SpellData): 'curse' | 'scry' | 'call' | null {
  if (sp.effect === 'bind' && sp.elements.includes('curse') && sp.curse) return 'curse';
  if (sp.effect === 'sense' && (sp.elements.includes('mind') || sp.elements.includes('spirit'))) return 'scry';
  if (sp.effect === 'bind' && sp.elements.includes('spirit') && !sp.elements.includes('life')) return 'call';
  return null;
}

/** The reading of a people's script it takes to make a sigil in it, and to decode a found spell written in it. */
export const SIGIL_READING = 45, DECODE_READING = 30;
