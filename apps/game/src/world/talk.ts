/**
 * What residents say (docs/design/npcs.md, Talking and dealing; Stage 1 step 4): a greeting by
 * what they think of the wanderer and the hour, and one line from what they are about, their
 * trade, or the people in their life (their ties to the neighbours). Rumours and quests come with
 * the quest generator.
 */
import { hashString } from '@worldforge/core/gen/rng';
import type { Resident } from './population';
import { AT_WORK, CHILD, ELDER, ERRAND, GOING, GREET, HOME, LEISURE, MEAL, NIGHT_GREET, PLAIN, RAIN, RAIN_GREET, SEASON, TEMPER_GREET, TEMPLATE_GREET, temperOf } from './talk-lines';


/** One of a few lines, by a key: the same key, the same line; the next `n`, the next line, so that nobody says one thing twice running. */
export function vary(key: string, lines: string[], n = 0): string {
  return lines[(hashString(key) + n) % lines.length];
}

/**
 * A greeting, by the hour, how they regard the wanderer, whether they have met, and their temper and walk of life (world/talk-lines.ts).
 * `day` and `n` (how many times today) turn it over; `wet`: rain falling on them.
 */
export function greeting(r: Resident, opinion: number, met: boolean, hour: number, player: string, day = 0, n = 0, wet = false): string {
  const part = hour < 12 ? 'morning' : hour < 18 ? 'day' : 'evening', key = `${r.p.id}#greet#${day}`;
  const put = (lines: string[]) => vary(key, lines, n).replace(/\{part\}/g, part).replace(/\{you\}/g, player);
  if (opinion <= -40) return put(GREET.hostile);
  if (opinion <= -12) return put(GREET.cold);
  if (opinion >= 40 && met) return put(GREET.friend);
  if (opinion >= 12 && met) return put(GREET.known);
  const life = r.p.template === 'beggar' && !/beggar/.test(r.p.trade) ? undefined : TEMPLATE_GREET[r.p.template];
  if (life) return put(life);
  const odd = hashString(`${key}#odd#${n}`) % 100;
  if ((hour >= 22 || hour < 4.5) && odd < 60) return put(NIGHT_GREET);
  if (wet && odd < 40) return put(RAIN_GREET);
  if (met) return put(GREET.met);
  const temper = temperOf(r.p.traits);
  return put(temper !== 'plain' && odd >= 50 ? TEMPER_GREET[temper] : GREET.stranger);
}

/** A tie in a resident's own words, from its text ("Old friends with Aldo Venn (cooper), next door to the east."). */
export function tieLine(kind: string, text: string): string | null {
  const m = /(?:with|to|by|on) (.+?) \(([^)]+)\), ([^.]+?)(?:, over (.+))?\.$/.exec(text);
  if (!m) return null;
  const [, who, trade, where, over] = m;
  switch (kind) {
    case 'friend': return `${who}, the ${trade} ${where}, is an old friend of mine.`;
    case 'rival': return `Do not believe a word ${who} says. The ${trade}, ${where}.`;
    case 'owes': return `I owe ${who} money. Do not mention it, if you see the ${trade}.`;
    case 'owed': return `${who}, the ${trade} ${where}, still owes me money.`;
    case 'feud': return `${who}? We do not speak, not since ${over ?? 'what happened'}.`;
    case 'sweetheart': return `Have you met ${who}, the ${trade}? No reason. I only wondered.`;
    case 'kin': return `${who}, ${where}, is kin of mine by marriage.`;
    case 'partner': return `${who} and I are in business together.`;
    default: return null;
  }
}

/**
 * One line from a resident: where they are going, their work, the weather, the season, or someone in their life.
 * The same on one day for one person and one time of asking (`n`: how many times today); asked again, the next of them.
 */
export function lineOf(r: Resident, day: number, n: number, raining: boolean, season?: string): string {
  const st = r.stop, key = `${r.p.id}#talk#${day}`;
  if (r.where === 'walking' && st) return vary(key, GOING[st.place] ?? ['I must be going.'], n);
  // The lines they have, a kind at a time in turn, so that a smith does not talk of nothing but iron.
  const kinds: string[][] = [];
  if (st?.act === 'work' || st?.act === 'worship') {
    const t = r.p.trade.toLowerCase();
    const lines = AT_WORK.find(([re]) => re.test(t))?.[1];
    if (lines) kinds.push(lines);
  }
  if (st?.act === 'errand') kinds.push(ERRAND);
  if (st?.act === 'leisure' && st.place === 'tavern') kinds.push(LEISURE);
  if (st?.act === 'meal') kinds.push(MEAL);
  if (st?.act === 'home') kinds.push(HOME);
  if (r.p.template === 'child') kinds.unshift(CHILD, CHILD);
  if (r.p.template === 'elder') kinds.unshift(ELDER);
  const ties = (r.p.ties ?? []).map((tie) => tieLine(tie.kind, tie.text)).filter((x): x is string => !!x);
  if (ties.length) kinds.push(ties);
  if (raining) kinds.push(RAIN);
  if (season && SEASON[season]) kinds.push(SEASON[season]);
  if (!kinds.length || !['child', 'elder'].includes(r.p.template)) kinds.push(PLAIN);
  const k = (hashString(key) + n) % kinds.length;
  return vary(`${key}#${k}`, kinds[k], Math.floor(n / kinds.length));
}
