/**
 * Sigils (docs/design/magic.md, Stage M7): a figure made from a name, after the old way (the
 * name's letters as points on three rings, joined in order); which peoples keep a hidden true name,
 * and what it is; what a sigil lets a spell do. The play is game/sigils.ts.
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
    const a = -Math.PI / 2 + (k / 8) * Math.PI * 2;
    const rr = 34 * [0.35, 0.7, 1][ring];
    return [Math.round((50 + Math.cos(a) * rr) * 10) / 10, Math.round((50 + Math.sin(a) * rr) * 10) / 10];
  };
  const pts = (letters.length > 1 ? letters : [...letters, 'n', 'a']).map(at);
  return pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
}

/** A spell's figure: its parts as a sigil in a script (the caster's people's). */
export function spellFigure(sp: SpellData, script: string): [number, number][] {
  return sigilPoints(script, `${sp.effect}${sp.elements.join('')}${sp.emit}${sp.duration}${sp.focus ?? ''}`);
}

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
