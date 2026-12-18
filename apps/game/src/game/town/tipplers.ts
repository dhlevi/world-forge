/**
 * Townsfolk in drink (docs/design/alchemy.md, Toxicity, drink and poison; from play, 17 December
 * 2026: ale, wine and spirits made the wanderer drunk, but no one else). Of an evening some of a
 * town's grown folk have been drinking: tipsy from the eighth hour of the evening, and drunk later
 * on, until two in the morning. Which of them is the same all evening (by the person and the day).
 *
 * - **It shows** when they are looked over (game/town/person-card.ts).
 * - **Easier to talk round** (game/town/conversation.ts): Persuasion and Deception with them come easier,
 *   the drunker the more; but a drunk is harder to bargain with sensibly (Trading a little worse).
 *
 * Those on duty (the watch, guards, priests) and children do not drink. Proposed numbers.
 */
import { hashString } from '@worldforge/core/gen/rng';
import type { Mod } from '../../actors/checks';
import type { Resident } from '../../world/population';

/** The share of grown folk who have been drinking of an evening, and of them those well gone by late. */
const TIPPLE = 0.22, GONE = 0.45;
/** Who does not drink while on duty, or at all. */
const SOBER = /watch|guard|soldier|sergeant|captain|priest|priestess|monk|nun|acolyte|friar/i;

export type InDrink = 'tipsy' | 'drunk' | null;

/** How far in drink a person is now (game time). */
export function inDrink(r: Pick<Resident, 'p'>, t: number): InDrink {
  const p = r.p;
  if (p.age < 16 || SOBER.test(p.trade)) return null;
  const h = (t % 86400) / 3600;
  const late = h >= 22 || h < 2, evening = h >= 20 || h < 2;
  if (!evening) return null;
  // (The evening counted from its own day: past midnight, the evening before.)
  const day = Math.floor((t - 2 * 3600) / 86400);
  const roll = (hashString(`${p.id}#tipple#${day}`) % 10000) / 10000;
  if (roll >= TIPPLE) return null;
  return late && roll < TIPPLE * GONE ? 'drunk' : 'tipsy';
}

/** How it looks, for the card. */
export function drinkLooks(d: InDrink, female: boolean): string | null {
  if (d === 'tipsy') return 'Flushed and loud: they have been drinking.';
  if (d === 'drunk') return `Swaying where ${female ? 'she stands' : 'he stands'}, and smelling of ale: drunk.`;
  return null;
}

/** What drink does to a check with them (talked round more easily; a bargain less sensible). */
export function drinkMods(d: InDrink, skill: string): Mod[] {
  if (!d) return [];
  if (skill === 'persuasion' || skill === 'deception') return [{ why: d === 'drunk' ? 'they are drunk' : 'they have been drinking', value: d === 'drunk' ? 12 : 6 }];
  if (skill === 'trading') return [{ why: 'they are in drink, and contrary with it', value: d === 'drunk' ? -6 : 0 }].filter((m) => m.value);
  return [];
}
