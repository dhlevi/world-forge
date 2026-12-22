/**
 * People who keep themselves to themselves (from play, 22 December 2026): whatever they think of the
 * wanderer, some will not say who they are or what they do. The distrustful and the shy more than
 * most, the open and the honest hardly ever, and those with something to hide nearly always. Always
 * the same person the same way (by their id). They can be brought round: won over by Persuasion, or
 * paid (game/town/conversation.ts).
 */
import { hashString } from '@worldforge/core/gen/rng';
import type { PlacedPerson } from '../worker/protocol';

/** In a hundred of ordinary folk, how many are guarded; and what each trait adds. */
export const GUARDED = 10;
const BY_TRAIT: Record<string, number> = { Paranoid: 50, Shy: 20, Cunning: 15, Cynical: 5, Trusting: -20, Honest: -10, Gregarious: -20, Charming: -10 };
/** Those with something to hide, by their trade or what is privately true of them. */
const HIDING = /thief|smuggl|fences? stolen|pick(s )?pocket|cutpurse|poach|informs for|assassin|\bspy\b|outlaw|robber|bandit|deserter/i;

/** How likely a person is to be guarded (in 100). */
export function guardedChance(p: Pick<PlacedPerson, 'trade' | 'traits' | 'template' | 'note' | 'age' | 'tie'>): number {
  // The watch say who they are; children have not learnt to be wary; kin and old friends have no need.
  if (p.template === 'guard' || p.age < 14 || p.tie) return 0;
  if (p.template === 'bandit' || HIDING.test(`${p.trade} ${p.note ?? ''}`)) return 85;
  return Math.max(0, p.traits.reduce((n, t) => n + (BY_TRAIT[t] ?? 0), GUARDED));
}

/** Whether a person keeps their name and trade to themselves. */
export function isGuarded(p: PlacedPerson): boolean {
  return hashString(`guarded|${p.id}`) % 100 < guardedChance(p);
}

/** How they put off being asked their name, and what they do. */
export const NAME_REFUSED = ['What is my name to you?', 'I do not give my name to strangers.', 'Folk who need my name have it already.', 'Who is asking? No, never mind. It is no matter.', 'You can call me friend, if you must call me something.'];
export const TRADE_REFUSED = ['This and that. Why do you ask?', 'I get by. That is all anyone needs to know.', 'I mind my own business. You might try it.', 'Nothing worth telling a stranger.', 'You ask a good many questions.'];
