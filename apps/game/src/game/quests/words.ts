/**
 * The words quests are written in (docs/design/quests.md, Facts kept apart from the telling):
 * numbers, money, place names, and the filling of a template's words.
 */
import { cap } from '../../util';

/** Small numbers in words ("three"), larger as figures. */
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const num = (n: number) => NUM[n] ?? String(n);

/** A title within a sentence: its first letter small, unless it starts a name. */
export const lowerFirst = (t: string) => (/^(A|An|The) /.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

/** Copper in words ("1 silver and 4 copper"). */
export function moneyWords(c: number): string {
  return c >= 10 && c % 10 === 0 ? `${c / 10} silver` : c >= 10 ? `${Math.floor(c / 10)} silver and ${c % 10} copper` : `${c} copper`;
}

/** A place's name as a poster: a plain word for its kind ("Temple") is "the temple". */
export function placeName(name: string): string {
  return /^[A-Z][a-z]+$/.test(name) ? `the ${name.toLowerCase()}` : name.replace(/^The /, 'the ');
}

/** Fills a template's words: {key}, {Key} (capitalised), and {s:third|first} by who speaks. */
export function fill(text: string, words: Record<string, string>, firstPerson = false): string {
  return text.replace(/\{s:([^|}]*)\|([^}]*)\}/g, (_m, third: string, first: string) => (firstPerson ? first : third)).replace(/\{([A-Za-z]+)\}/g, (_m, k: string) => {
    const lower = k.charAt(0).toLowerCase() + k.slice(1);
    const w = words[k] ?? words[lower];
    if (w === undefined) return k;
    return k !== lower ? cap(w) : w;
  });
}

/** An hour of the day in words. */
export const hourWords = (h: number): string => (h === 0 || h === 24 ? 'midnight' : h === 12 ? 'noon' : h < 12 ? `${h} in the morning` : h < 18 ? `${h - 12} in the afternoon` : `${h - 12} in the evening`);
