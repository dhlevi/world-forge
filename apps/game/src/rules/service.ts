/**
 * Serving a great foe (docs/design/great-foes.md): the ranks and what trust earns them, his work and what each piece of it is worth to him
 * and to those who take it on, and the chances of going behind his back. game/story/service.ts keeps the service itself; the jobs are
 * game/quests/tpl-service.ts. Proposed numbers, to tune in play.
 */

export interface Rank {
  /** The trust it takes. */
  at: number;
  name: string;
  /** What is said on coming to it. */
  told: string;
  /** Copper a week as a share of what the roads bring in. */
  share: number;
}
export const RANKS: Rank[] = [
  { at: 0, name: 'hired sword', told: '', share: 0 },
  { at: 30, name: 'sworn', told: 'You are sworn, now. There is a place at the fire that is yours, food when you want it, and a share of the tolls.', share: 14 },
  { at: 65, name: 'captain', told: 'You are a captain. When you go on {his} work, take men with you: they have been told.', share: 32 },
  { at: 90, name: 'right hand', told: '{by} has said it before everyone: you speak for {him}. Go to the hold, and {he} will hear what you think.', share: 60 },
];
export const rankOf = (trust: number): number => RANKS.reduce((n, r, i) => (trust >= r.at ? i : n), 0);
/** Below this, one is turned out. */
export const LEAST = -10;
/** A share is put by for so many weeks at the most. */
export const WEEKS_KEPT = 4;

export interface Work {
  /** The rank it is given to, and the steps (KINDS) it is wanted at. */
  rank: number;
  steps: [number, number];
  /** Done as told: the trust won, the strength it adds to him, and how much is seen of it. */
  trust: number;
  strength: number;
  seen: number;
}
export const WORK: Record<string, Work> = {
  sv_toll: { rank: 0, steps: [0, 5], trust: 8, strength: 3, seen: 2 },
  sv_letter: { rank: 0, steps: [0, 5], trust: 7, strength: 3, seen: 0 },
  sv_tithe: { rank: 0, steps: [1, 5], trust: 10, strength: 5, seen: 3 },
  sv_store: { rank: 0, steps: [0, 5], trust: 11, strength: 6, seen: 0 },
  sv_talker: { rank: 1, steps: [1, 4], trust: 11, strength: 4, seen: 1 },
  sv_hunter: { rank: 1, steps: [2, 4], trust: 13, strength: 3, seen: 0 },
  sv_gate: { rank: 1, steps: [4, 4], trust: 25, strength: 20, seen: 0 },
};
/** What was done instead, and nobody the wiser; and the ways of being caught at it. */
export const QUIET = /^(short|warn|skim)$/, CAUGHT = /^(lie:fail|own|skim:fail)$/, BOTCHED = /^(take|frighten|mislead|talk):fail$/;
/** Trust lost: caught at it, a job botched, a job let go or lost, and work done against him that he hears of. */
export const LOST = { caught: 20, botched: 3, failed: 8, against: 30 };
/** So much seen, and the towns about have the wanderer's name. */
export const NAMED = 6;

/** What telling the town of him brings, by rank: in coin, off his strength, and the chance it gets back to him. */
export const TELLS = {
  pay: (rank: number): number => 45 + 45 * rank,
  blow: (rank: number): number => 6 + 5 * rank,
  heard: (rank: number): number => 0.2 + 0.1 * rank,
};
/** The chance the town's spears end it, let into the hold by one of his own. */
export const opensFor = (rank: number, strength: number): number => Math.max(0.1, Math.min(0.9, 0.3 + 0.15 * rank + (60 - strength) / 200));
/** How hard it is to do it at his own table: the nearer one sits, the easier. */
export const tableDc = (rank: number): number => 75 - 10 * rank;
export const turnDc = (rank: number): number => 75 - 8 * rank;
/** What a poisoned pot takes from his strength, and the days it sets him back. */
export const POT: [number, number] = [22, 6];
/** The men who go with a captain on his work. */
export const ownMen = (strength: number): number => Math.max(4, Math.min(8, Math.round(strength / 12)));
/** Days between one piece of work and the next, one selling of him and the next, and one hearing of advice and the next; how long his men let one by who has asked for work. */
export const REST_D = 0.5, SOLD_D = 7, COUNSEL_D = 3, ASKED_D = 10;
