/**
 * Serving in a realm's army (docs/design/armies.md, stage A4; game/war/soldiering.ts): the ranks and what earns them, the pay, the orders and
 * what each is worth, and how long one may be gone. Proposed numbers, to tune in play.
 */
import { winter } from './war';

export interface Rank {
  name: string;
  /** What it takes: deeds, the officers' opinion, and Leadership. */
  merit: number;
  regard: number;
  lead: number;
  /** Copper a week; men given for an order. */
  pay: number;
  men: number;
  told: string;
}
export const RANKS: Rank[] = [
  { name: 'soldier', merit: 0, regard: -100, lead: 0, pay: 14, men: 0, told: '' },
  { name: 'corporal', merit: 20, regard: 5, lead: 0, pay: 19, men: 0, told: 'You are a corporal: a file of nine is yours to get out of bed, and they know it before you do.' },
  { name: 'sergeant', merit: 50, regard: 12, lead: 20, pay: 30, men: 2, told: 'You are a sergeant. There are men you may take with you on an order, and a stick that goes with it.' },
  { name: 'ensign', merit: 95, regard: 20, lead: 32, pay: 50, men: 3, told: 'You are an ensign, and eat with the officers. The food is the same, and there are plates.' },
  { name: 'captain', merit: 160, regard: 30, lead: 45, pay: 90, men: 5, told: 'You are a captain. The marshal knows your name, and has begun to ask you what you think, which is worse.' },
];
/** The highest rank that what one has done, and is thought, and can do, will bear; and the next, with what is wanting for it. */
export function rankFor(merit: number, regard: number, lead: number, now = 0): number {
  let k = now;
  while (k + 1 < RANKS.length && merit >= RANKS[k + 1].merit && regard >= RANKS[k + 1].regard && lead >= RANKS[k + 1].lead) k++;
  return k;
}
export function wanting(rank: number, merit: number, regard: number, lead: number): string | null {
  const n = RANKS[rank + 1];
  if (!n) return null;
  const out = [...(merit < n.merit ? [merit > n.merit * 0.7 ? 'a little more done' : 'more done'] : []), ...(regard < n.regard ? ['to be better thought of by your officers'] : []), ...(lead < n.lead ? [`more Leadership (${n.lead})`] : [])];
  return out.length ? `To be ${/^e/.test(n.name) ? 'an' : 'a'} ${n.name} you want ${out.join(', and ')}.` : null;
}
/** Where one begins: by birth, or by the soldier's trade one had before (the rank reached in it). */
export function startRank(standing: string | undefined, before: number | undefined): number {
  return Math.max(standing === 'noble' ? 3 : standing === 'minor' ? 2 : 0, before === undefined ? 0 : before >= 3 ? 3 : before >= 2 ? 2 : before >= 1 ? 1 : 0);
}

/** A season's service: till the winter, or so many days at the most; and at the least. */
export const SEASON = { most: 150, least: 45 };
export function seasonDays(doy: number, lat: number): number {
  for (let d = SEASON.least; d < SEASON.most; d++) if (winter(doy + d, lat)) return d;
  return SEASON.most;
}
/** A hired soldier's terms: the days that may be asked for, what is added to the week's pay for the longer, and the pay by skill at arms. */
export const HIRE: { days: number; more: number }[] = [{ days: 14, more: 1 }, { days: 30, more: 1.12 }, { days: 60, more: 1.25 }];
export const hirePay = (skill: number, more: number): number => Math.round((26 + skill * 0.6) * more);
/** What an order brings in coin, against the same work done for anyone: for a soldier, by rank, who has pay as well; for the hired; and for one job alone. */
export const ORDER_PAY = { soldier: 0.35, rank: 0.1, hired: 0.6, job: 1.5 };
/** What is owed is kept for so many weeks at most. */
export const OWED_WEEKS = 10;

export interface Order {
  rank: number;
  merit: number;
  regard: number;
  /** Given only while the army sits before a town, or not then. */
  siege?: boolean;
}
export const ORDERS: Record<string, Order> = {
  ar_picket: { rank: 0, merit: 8, regard: 3 },
  ar_dispatch: { rank: 0, merit: 6, regard: 2 },
  ar_forage: { rank: 0, merit: 7, regard: 3 },
  ar_scout: { rank: 0, merit: 9, regard: 3 },
  ar_store: { rank: 1, merit: 12, regard: 4 },
  ar_runaway: { rank: 1, merit: 9, regard: 3 },
  ar_rescue: { rank: 2, merit: 16, regard: 6 },
};
/** An order let go or botched, or lied about and found out. */
export const ILL = { failed: [-3, -5], botched: [0, -2], caught: [-4, -12] } as const;

/** Leave: some days after each order, and a longer one for the asking, so often. */
export const LEAVE = { after: 4, long: 8, every: 24 };
/** One belongs within so far of the army (km); gone longer than this, one is looked for; and then is a deserter (days). */
export const NEAR_KM = 15, OVERDUE_D = 2, DESERTS_D = 7;
/** Days to come up with the army, for one taken on in a town. */
export const REPORT_D = 12;
/** What a discharge costs to buy (copper). */
export const BUYOUT = 90;

/** In a battle with the army: what comes of it by how it goes with one (deeds, and the wound). */
export const FOUGHT: Record<'fine' | 'success' | 'near' | 'fail' | 'fumble', { merit: number; sev: number; told: string }> = {
  fine: { merit: 15, sev: 0, told: 'You remember a good deal of it, and none of it touched you. Somebody important saw.' },
  success: { merit: 10, sev: 2, told: 'You stood where you were put, and were still standing there at the end of it.' },
  near: { merit: 6, sev: 5, told: 'You held your place, mostly, and are bleeding somewhere.' },
  fail: { merit: 3, sev: 9, told: 'Someone went over you, and then a great many people did. You got up when it was quiet.' },
  fumble: { merit: 0, sev: 14, told: 'You do not know how long you lay there. You were taken for one of the dead, and nearly agreed.' },
};
export const battleDc = (won: boolean): number => (won ? 38 : 52);
