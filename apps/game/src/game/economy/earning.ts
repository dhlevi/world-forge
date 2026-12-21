/**
 * Earning a living (docs/design/economy.md, E6): wages for a day's work, and fees for the skills.
 *
 * - **Where:** at the places of a town (the docks, the market, a smithy, a bakery, an inn, the
 *   hospital, the counting-house...: `jobsAt`), and from the folk at their work about the country
 *   (a farmer at harvest, a fisher, a mason, a carter...: `jobsFor`), when they have no greater work
 *   to give (game/town/conversation.ts).
 * - **What it pays:** each job has a day's wage (eight hours) at the usual price of work; it is
 *   paid by the hours worked, by what work costs in the market there (game/economy/markets.ts, `labour`: the
 *   town's condition, a thinned coin), and by how well it was done: a skill check (actors/checks.ts),
 *   which also teaches the skill as the hours go by. Done badly, the pay is docked; done very badly,
 *   little is paid at all. Where coin is scarce (a village, the New World), half the pay comes in
 *   food.
 * - **Once a day** at each place or for each person. A day's work tires one as work does.
 * - **Skilled work** asks for its skill: a little of it to be taken on at all (a smith will not have
 *   one who has never held a hammer at the anvil, though anyone can work the bellows for less), and
 *   writing work asks that one can read and write.
 */
import { check, DC, type Grade } from '../../actors/checks';
import { moneyText, Skills } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { makeItem } from '../../actors/items/item';
import type { Actor } from '../../actors/actor';
import type { Game } from '../game';
import type { Markets } from './markets';
import type { Coins } from './coinage';
import type { Needs } from '../../actors/needs';

export interface Job {
  id: string;
  /** What is done ("Load and unload the ships"). */
  label: string;
  skill: string;
  /** How hard it is to do well: plain labour is easy to do well enough, skilled work harder. */
  dc: number;
  /** Copper for a day of eight hours, at the usual price of work. */
  wage: number;
  /** The skill level needed to be taken on at all (0: anyone). */
  least?: number;
  /** Needs reading and writing. */
  letters?: boolean;
  /** A meal given with the pay (an inn's or a farm's). */
  meal?: boolean;
  /** How it went, by the grade. */
  done: string;
}

const J = (id: string, label: string, skill: string, wage: number, done: string, o: Partial<Job> = {}): Job => ({ id, label, skill, dc: o.least ? DC.easy : DC.trivial, wage, done, ...o });

/** The pay by how well the work was done. */
export const GRADE_PAY: Record<Grade, number> = { fine: 1.3, success: 1.1, near: 1, fail: 0.75, fumble: 0.35 };

/** Work at a town's places, by the place's kind or its building's part in the town. */
const AT_PLACE: Record<string, Job[]> = {
  dock: [J('dock', 'Load and unload the ships', 'athletics', 10, 'You haul sacks, barrels and bales between the quays and the holds')],
  market: [
    J('porter', 'Carry for the stallholders', 'athletics', 7, 'You carry crates and sacks between the carts and the stalls'),
    J('scribe', 'Write letters for those who cannot', 'stewardship', 12, 'You set up with pen and paper at the end of a stall, and write letters, bills and petitions for a coin each', { letters: true }),
  ],
  smithy: [
    J('bellows', 'Work the bellows and fetch the coal', 'athletics', 6, 'You pump the bellows and fetch coal and water'),
    J('smith', 'Work at the anvil', 'smithing', 14, 'You work at the anvil beside the smith', { least: 10 }),
  ],
  foundry: [J('foundry', 'Work in the foundry', 'smithing', 13, 'You stoke the furnace, ram the moulds and pour', { least: 5 })],
  bakery: [J('baker', 'Knead and bake before the dawn', 'cooking', 8, 'You knead, shape and bake the morning\'s bread', { meal: true })],
  butcher: [J('butcher', 'Help at the block', 'cooking', 8, 'You joint carcasses and salt down the cuts')],
  tailor: [J('tailor', 'Sew for the tailor', 'tailoring', 10, 'You sew seams and hems by the window', { least: 5 })],
  stables: [J('groom', 'Muck out and groom the horses', 'animals', 7, 'You muck out, water and groom the horses')],
  apothecary: [J('apothecary', 'Grind and mix for the apothecary', 'herbalism', 11, 'You sort, grind and steep the herbs and mix the draughts', { least: 10 })],
  winepress: [J('press', 'Tread and press the grapes', 'agriculture', 7, 'You tread and press, and carry the must to the vats')],
  store: [J('clerk', 'Mind the shop and keep its tally', 'trading', 9, 'You serve the customers and keep the tally')],
  pawnshop: [J('clerk', 'Mind the shop and keep its tally', 'trading', 9, 'You serve the customers and keep the tally')],
  inn: [J('serve', 'Serve at the tables and wash the pots', 'persuasion', 6, 'You serve, clear and wash pots for the innkeeper', { meal: true })],
  tavern: [J('serve', 'Serve at the tables and wash the pots', 'persuasion', 6, 'You serve, clear and wash pots for the keeper', { meal: true })],
  hospital: [J('wards', 'Work a shift in the wards', 'medicine', 13, 'You dress wounds, change linen and sit with the sick', { least: 10 })],
  countinghouse: [J('tally', 'Keep the accounts', 'stewardship', 16, 'You copy and reckon the ledgers', { letters: true, least: 10 })],
  library: [J('copy', 'Copy books', 'stewardship', 12, 'You copy pages in a fair hand', { letters: true })],
  university: [J('copy', 'Copy texts for the masters', 'stewardship', 12, 'You copy texts in a fair hand', { letters: true })],
  temple: [J('sexton', 'Sweep, scrub and serve the priests', 'athletics', 4, 'You sweep and scrub, and serve at the altar', { meal: true })],
};

/** Work from the folk about the country, by their trade (the first match). */
const FOR_TRADE: [RegExp, (harvest: boolean) => Job][] = [
  [/farm|tenant|cottar|crofter|peasant|reeve|freeholder|plough|herder|shepherd|goatherd|swineherd/i, (h) => J('farm', h ? 'Help with the harvest' : 'Work in the fields', 'agriculture', h ? 10 : 6, h ? 'You reap and bind, and stook the sheaves' : 'You hoe, weed and carry in the fields', { meal: true })],
  [/fish|boatman/i, () => J('fish', 'Work the nets', 'fishing', 7, 'You row, cast and haul the nets, and gut the catch')],
  [/woodcut|forester|charcoal/i, () => J('wood', 'Fell and split timber', 'athletics', 7, 'You fell, trim and split, and stack the wood')],
  [/carter|wagoner|drover/i, () => J('haul', 'Load and drive the carts', 'animals', 8, 'You load the carts and lead the team')],
  [/mason|builder|quarry/i, () => J('mason', 'Labour on the building', 'masonry', 10, 'You carry stone and mortar, and lay where you are shown')],
  [/carpenter|joiner|wright|cooper/i, () => J('carpenter', 'Saw and plane for the carpenter', 'carpentry', 10, 'You saw, plane and fetch', { least: 5 })],
  [/miner/i, () => J('mine', 'Dig in the mine', 'mining', 12, 'You hew and haul in the dark', { least: 5 })],
  [/tanner|skinner/i, () => J('tan', 'Work the tanning pits', 'hideworking', 8, 'You scrape hides and work the stinking pits')],
];

/** The work to be had at a place of a town (its kind, and its building's part). */
export function jobsAt(kind: string, role?: string): Job[] {
  return [...(AT_PLACE[kind] ?? []), ...(role && role !== kind ? AT_PLACE[role] ?? [] : [])];
}

/** The work a person of a trade has to give (none: they have none). */
export function jobFor(trade: string, harvest: boolean): Job | null {
  return FOR_TRADE.find(([re]) => re.test(trade))?.[1](harvest) ?? null;
}

/** Why one cannot be taken on for a job (null: one can). */
export function whyNot(a: Actor, job: Job): string | null {
  const s = a.get(Skills);
  if (job.letters && !s?.literate()) return 'It needs one who can read and write.';
  if (job.least && (s?.level(job.skill) ?? 0) < job.least) return 'They want someone who knows the work.';
  return null;
}

/** What earning asks of the game (docs/architecture.md): the wanderer and their needs, the clock and the ground, the season, the market and coin about, and time passing. */
export interface EarningCtx {
  readonly player: Actor | null;
  game: Pick<Game, 'activity' | 'time' | 'ground' | 'px' | 'py'>;
  readonly skyNow: { season: string };
  markets: Pick<Markets, 'here' | 'labour'>;
  coins: Pick<Coins, 'scarce' | 'here'>;
  advance(seconds: number): void;
  needs(): Needs | undefined;
  /** Fields grown by magic (Stage M17): farm work there pays more. */
  readonly magic?: { looseEnds: { farmPay(marketId: string | undefined): number } };
}

/** The day's work as saved: the day, and where (or for whom) the wanderer worked on it. */
export interface EarningData {
  day: number;
  worked: string[];
}

export class Earning {
  /** Who or where the wanderer has worked for today (by key and day). */
  private worked = new Map<string, number>();

  constructor(private readonly s: EarningCtx) {}

  private today(): number {
    return Math.floor(this.s.game.time / 86400);
  }

  /** Whether the wanderer has worked here (or for them) today already. */
  hasWorked(key: string): boolean {
    return this.worked.get(key) === this.today();
  }

  /** The harvest season (late summer and autumn, as the land knows it). */
  harvest(): boolean {
    const season = this.s.skyNow.season;
    return season === 'autumn' || season === 'summer';
  }

  /** A day's wage for a job here, for so many hours, at the usual grade. */
  wage(job: Job, hours: number): number {
    const m = this.s.markets.here();
    // Farm work where the fields were grown by magic pays the more (docs/design/magic.md, Stage M17).
    const lab = (m ? this.s.markets.labour(m) : 1) * (job.id === 'farm' ? (this.s.magic?.looseEnds.farmPay(m?.id) ?? 1) : 1);
    return Math.max(1, Math.round((job.wage * hours * lab) / 8));
  }

  /** The job, as an offer: its label, the hours, and the pay to expect. */
  offerLabel(job: Job, hours: number): string {
    return `${job.label}: ${hours === 8 ? 'a day' : 'half a day'}, for about ${moneyText(this.wage(job, hours))}`;
  }

  /**
   * Does the work: so many hours pass (as work), a check of its skill (learned from by the hour), and
   * the pay (in coin, or half in food where coin is scarce), with a meal where one is given.
   */
  work(job: Job, hours: number, key: string, by?: string): { grade: Grade; pay: number; text: string } | null {
    const a = this.s.player, inv = a?.get(Inventory);
    if (!a || !inv || this.hasWorked(key) || whyNot(a, job)) return null;
    for (const [k, d] of this.worked) if (d !== this.today()) this.worked.delete(k);
    this.worked.set(key, this.today());
    const g = this.s.game;
    // The pay is agreed where the work is taken on (before the hours pass), in the coin of that place.
    const wage = this.wage(job, hours), scarce = this.s.coins.scarce(), mint = this.s.coins.here();
    g.activity = 'work';
    this.s.advance(hours * 3600);
    const r = check(a, job.skill, { difficulty: job.dc, now: g.time, learn: Math.max(1, hours / 2) });
    const pay = Math.max(0, Math.round(wage * GRADE_PAY[r.grade]));
    // Where coin is scarce, half the pay comes in food (E5).
    let food = 0;
    if (scarce && pay >= 2) {
      food = Math.min(6, Math.floor(pay / 2));
      for (let i = 0; i < food; i++) {
        const bread = makeItem('bread');
        if (inv.stow(bread)) g.ground.put(g.px, g.py, [bread]);
      }
    }
    inv.earn(pay - food, mint);
    if (job.meal) this.s.needs()?.eat(700, 0.5);
    a.changed();
    const how: Record<Grade, string> = {
      fine: 'and do it so well that you are paid over the odds and asked back',
      success: 'and do it well; you are paid a little over',
      near: 'and are paid what was agreed',
      fail: 'but are slow and clumsy at it, and your pay is docked',
      fumble: 'but make a mess of it, and are paid next to nothing',
    };
    const text = `${job.done} for ${hours} hours${by ? ` for ${by}` : ''}, ${how[r.grade]}: ${moneyText(pay - food)}${food ? ` and ${food} loaves of bread` : ''}${job.meal ? ', and a meal' : ''}.`;
    return { grade: r.grade, pay, text };
  }

  /** Today's work, saved so that a reload does not let the same work be done twice in a day. */
  export(): EarningData {
    const day = this.today();
    return { day, worked: [...this.worked].filter(([, d]) => d === day).map(([k]) => k) };
  }

  import(d: EarningData | undefined): void {
    this.worked.clear();
    for (const k of d?.worked ?? []) if (typeof k === 'string') this.worked.set(k, d!.day);
  }
}
