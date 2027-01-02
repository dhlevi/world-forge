/**
 * Things written (from play, 27 and 30 November 2026; docs/design/quests.md, notice boards): words
 * written in a people's language and in its script (core lang/script.ts), and what the wanderer
 * makes of them, by how well they read that language:
 *
 * - **Under 10:** only the letters, drawn in the script.
 * - **10 to 24:** the letters sounded out: the words as the language spells them, and of those the
 *   wanderer knows from speaking it, what they mean.
 * - **25 to 59:** read, the words they understand in English among the rest in the language, more
 *   of them as they come to read it better (or speak it better). The English is the text as it was
 *   written, in its own order, not the words' senses taken one by one (from play, 2 December 2026:
 *   "have fox been taking from..."); and one who follows nearly all of it (nine words in ten) reads
 *   it all.
 * - **60 and over:** read in full.
 *
 * Reading teaches a little.
 */
import { CULTURES } from '@worldforge/core/names/cultures';
import { translateText, joinTokens, PROPER } from '@worldforge/core/lang/translate';
import { scriptOf, textSvg } from '@worldforge/core/lang/script';
import type { Skills } from '../../actors/components/index';
import { hashString } from '@worldforge/core/gen/rng';
import type { Token } from '@worldforge/core/lang/language';

/** Reading well enough to read it all, to read it (understanding some), and to sound out its letters. */
export const READ_FLUENT = 60, READ_SOME = 25, READ_LETTERS = 10;
/** Following so much of a text (its share of words understood), it is read in full. */
export const NEARLY_ALL = 0.85;

export interface Written {
  /** The language's name ("Varskish"), or null if it has none (then it is read as plain words). */
  tongue: string | null;
  /** The words as written (spelled in the language), and drawn in its script (SVG). */
  said: string;
  svg: string;
  /** How well the wanderer reads that language (0 to 100). */
  level: number;
  /**
   * What they make of it: all of it; some, the words they understand in English among the rest; the
   * letters sounded out (as the language spells them, with what they know from speech); or nothing.
   */
  reading: 'all' | 'some' | 'letters' | 'none';
  /** The words they read (the text, or the words they know, in English and in the language), if any. */
  read: string | null;
  /** How many of its words they understand (0 to 1). */
  understood: number;
}

/** Writing in a people's language (an index into CULTURES), and what the wanderer makes of it. */
export function written(text: string, culture: number | null | undefined, sk: Skills | undefined, o: { size?: number; maxWidth?: number; names?: readonly string[] } = {}): Written {
  const c = culture ?? null, L = c !== null ? CULTURES[c]?.language : null;
  const literate = !!sk?.literate();
  if (!L || c === null) return { tongue: null, said: text, svg: '', level: literate ? 100 : 0, reading: literate ? 'all' : 'none', read: literate ? text : null, understood: literate ? 1 : 0 };
  const tokens = translateText(L, markNames(text, o.names));
  const said = joinTokens(tokens);
  const svg = textSvg(scriptOf(L), said, { size: o.size ?? 22, maxWidth: o.maxWidth ?? 520 });
  const level = sk?.reads(c) ?? 0;
  const reading = level >= READ_FLUENT ? 'all' : level >= READ_SOME ? 'some' : level >= READ_LETTERS ? 'letters' : 'none';
  if (reading === 'all') return { tongue: CULTURES[c]?.name ?? null, said, svg, level, reading, read: text, understood: 1 };
  if (reading === 'none') return { tongue: CULTURES[c]?.name ?? null, said, svg, level, reading, read: null, understood: 0 };
  // Sounded out (letters): the words known from speech; read (some): those, or those come to by reading.
  const spoken = sk?.speaks(c) ?? 0;
  const known = reading === 'letters' ? spoken : Math.max(level, spoken);
  const mixed = mixedWords(tokens, c, known);
  if (reading === 'letters') return { tongue: CULTURES[c]?.name ?? null, said, svg, level, reading, read: mixed.text, understood: mixed.share };
  // Read: nearly all of it followed, the text itself; else the text with the words not understood left as written.
  const read = mixed.share >= NEARLY_ALL ? text : sourceMixed(text, tokens, c, known);
  return { tongue: CULTURES[c]?.name ?? null, said, svg, level, reading, read, understood: mixed.share };
}

/**
 * People's and places' names in a text marked as names (core lang/translate.ts, `PROPER`), so that
 * they are written as they are and not taken for words: "Wa", "Black Hawk", "Rose" (from play,
 * 1 December 2026: names on the boards went missing or were translated).
 */
export function markNames(text: string, names: readonly string[] | undefined): string {
  const list = [...new Set((names ?? []).map((n) => n.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!list.length) return text;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<![\\p{L}\u2039])(${list.map(esc).join('|')})(?![\\p{L}\u203A])`, 'gu');
  return text.replace(re, (m) => PROPER(m));
}

/**
 * The words of a text as the wanderer makes them out: those they understand in English (the
 * same words each time, more the better they know the language), the rest as the language has
 * them. Marks of grammar (PL, PST) are left out of the English.
 */
export function mixedWords(tokens: Token[], culture: number, known: number): { text: string; share: number } {
  const out: Token[] = [];
  let words = 0, got = 0;
  for (const t of tokens) {
    if (t.punct || !t.gloss) {
      out.push(t);
      continue;
    }
    words++;
    // (A name is itself, all of it: "Stands-in-Fire" is not "Stands".)
    const sense = t.form === t.gloss ? t.gloss : t.gloss.split(/[-.]/)[0].replace(/_/g, ' ');
    const grammar = /^[^a-z]*[A-Z][^a-z]*$/.test(sense);
    const knows = !grammar && knowsSense(culture, sense, known);
    if (knows) got++;
    out.push(knows ? { ...t, form: sense } : t);
  }
  return { text: joinTokens(out), share: words ? got / words : 0 };
}

/** Whether a word's sense is understood at a level of knowing the language (the same words each time). */
const knowsSense = (culture: number, sense: string, known: number) => known >= 95 || hashString(`${culture}#${sense}`) % 100 < known * 1.4;

/** The forms an English word may take in a gloss (its stem): "wants" "want", "taking" "take", "foxes" "fox". */
function stems(word: string): string[] {
  const w = word.toLowerCase().replace(/['\u2019]s$/, '');
  const out = new Set([w]);
  if (w.endsWith('ies')) out.add(`${w.slice(0, -3)}y`);
  if (w.endsWith('es')) out.add(w.slice(0, -2));
  if (w.endsWith('s')) out.add(w.slice(0, -1));
  if (w.endsWith('ied')) out.add(`${w.slice(0, -3)}y`);
  if (w.endsWith('ed')) {
    out.add(w.slice(0, -2));
    out.add(w.slice(0, -1));
  }
  if (w.endsWith('ing')) {
    out.add(w.slice(0, -3));
    out.add(`${w.slice(0, -3)}e`);
  }
  return [...out];
}

/**
 * A text as one who reads some of its language makes it out: the text as written, in English, with
 * each word whose sense they do not understand left as the language has it. Words the translation
 * leaves out (an article, a name) are kept as they are.
 */
export function sourceMixed(text: string, tokens: Token[], culture: number, known: number): string {
  const form = new Map<string, string>();
  const understood = new Set<string>();
  for (const t of tokens) {
    if (t.punct || !t.gloss) continue;
    const sense = t.gloss.split(/[-.]/)[0].replace(/_/g, ' ').toLowerCase();
    if (/^[^a-z]*$/.test(sense)) continue;
    if (knowsSense(culture, t.gloss.split(/[-.]/)[0].replace(/_/g, ' '), known)) understood.add(sense);
    else if (!form.has(sense)) form.set(sense, t.form);
  }
  return text.replace(/[\p{L}'\u2019]+/gu, (word) => {
    const hit = stems(word).find((x) => form.has(x) && !understood.has(x));
    return hit ? form.get(hit)! : word;
  });
}

/** Reading a thing in a language teaches a little more of it (as hearing it does for speech). */
export function readIn(sk: Skills | undefined, culture: number | null | undefined): void {
  if (!sk || culture === null || culture === undefined || !CULTURES[culture]) return;
  const cur = sk.d.languages[String(culture)];
  if (!cur || cur.read < READ_LETTERS || cur.read >= 90) return;
  sk.language(String(culture), cur.name, cur.speak, cur.read + 0.05);
}
