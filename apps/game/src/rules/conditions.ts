/**
 * Conditions on ordinary spells (docs/design/magic.md, Stage M10): a trigger, on which a spell cast
 * and paid for now goes off later (a contingency), and an ending, on which a spell's work ends
 * sooner (and with which it may last until then). The placed spells keep their own conditions
 * (rules/cursing.ts, `WHEN_WORDS`).
 */
import type { SpellData } from '../actors/components';

export type Trigger = NonNullable<SpellData['trigger']>;
export type Ending = NonNullable<SpellData['ends']>;

/** The triggers, in words. */
export const TRIGGER_WORDS: Record<Trigger, string> = {
  hurt: 'when you are wounded', foe: 'when a foe comes near (within three paces)', dusk: 'at dusk', dawn: 'at dawn',
  // Stage M12 (Ensnaring Strike, Hail of Thorns): on the one struck.
  strike: 'when your next blow or shot lands',
  // Stage M16 (Delayed Blast Fireball): a bead waits where it was sent, growing, and bursts.
  delay: 'after a while, where it was sent (the stronger for waiting: one more for every six seconds, two at most)',
};
/** How long a spell set to go off after a while may wait (seconds), and the waits offered. */
export const WAITS = [6, 12, 30, 60];

/** The endings, in words. */
export const ENDS_WORDS: Record<Ending, string> = {
  struck: 'until the one who bears it is hurt', dawn: 'until dawn', dusk: 'until dusk', leave: 'until you leave this place',
};

/** Whom a spell over an area reaches (Stage M15: the mass spells), in words. */
export const ONLY_WORDS: Record<NonNullable<SpellData['only']>, string> = { allies: 'only your allies (you, your servants and companions, and all not fighting you)', foes: 'only your foes (those fighting you, and wild monsters)' };
/** The emits that reach more than one, on which a spell may be bidden reach only allies or only foes. */
export const ONLY_KINDS = new Set(['aura', 'burst', 'ball', 'cone', 'ground', 'aerial', 'ray', 'wall', 'chain']);

/** How long a contingency waits for its trigger, at most (game seconds). */
export const HELD_READY_S = 86400;
/** How many contingencies may be held ready at once. */
export const HELD_READY_MAX = 2;
/** How near a foe comes to set off "when a foe comes near" (tiles). */
export const FOE_NEAR = 3;
/** How long a lasting spell with an ending is taken to last, for the reckoning (a year; its ending comes first). */
export const UNTIL_ENDING_S = 365 * 86400;

/** What is wrong with a spell's trigger and ending (null: they are sound). */
export function conditionFault(sp: SpellData, kind: string): string | null {
  if (sp.trigger) {
    if (kind === 'placed' || kind === 'named') return 'a placed or named spell cannot be held ready on a trigger';
    if (sp.curse) return 'a curse cannot be held ready on a trigger';
    if (!TRIGGER_WORDS[sp.trigger]) return `no trigger "${sp.trigger}"`;
    if (sp.trigger === 'delay' && (kind === 'self' || kind === 'aura')) return 'a spell that waits is sent somewhere';
  }
  if (sp.wait !== undefined && (sp.trigger !== 'delay' || !WAITS.includes(sp.wait))) return 'only a spell that goes off after a while waits, and for 6, 12, 30 or 60 seconds';
  if (sp.only) {
    if (!ONLY_WORDS[sp.only]) return `no "${sp.only}" to reach`;
    if (!ONLY_KINDS.has(kind)) return 'only a spell that reaches more than one can be bidden whom to reach';
  }
  if (sp.ends) {
    if (!ENDS_WORDS[sp.ends]) return `no ending "${sp.ends}"`;
    if (sp.duration === 'instant') return 'an ending needs a spell that lasts a while';
    if (kind === 'placed') return 'a placed spell keeps its own condition';
  }
  return null;
}

/** What a trigger and an ending add to a spell's complexity: a trigger two (a foe near three); an ending that ends it easily one less. */
export function conditionWeight(sp: SpellData): number {
  let w = 0;
  if (sp.trigger) w += sp.trigger === 'foe' ? 3 : 2;
  if (sp.ends === 'struck' || sp.ends === 'leave') w -= 1;
  if (sp.only) w += 1;
  return w;
}
