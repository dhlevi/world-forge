/**
 * The arenas of the great cities (D4, 9 December 2026: docs/design/dungeons.md; core gen/arenas.ts,
 * towns/city.ts), in play. Part of the session (game/session.ts); the school beside the sand is the
 * place whose scene offers them (screens/place-scene.ts), and the games are watched and bet on over
 * it (screens/arena.ts).
 *
 * - **The gladiators:** twelve to an arena, named and of a style (sword and shield, spear, axe, two
 *   blades, net and spear), each with a rating and a record of wins, losses and kills. By rating
 *   they are tyros, fighters and veterans; the best of them is the arena's champion. The dead are
 *   replaced by new tyros, and those who win grow better.
 * - **Fight days:** once a week, a day of the arena's own; every fourth is the grand games. A day's
 *   card is three bouts, an hour apart from one in the afternoon; the grand games five, a fight with
 *   a beast, and a named bout to the death. Bouts are fought until one yields or falls (now and then
 *   one dies of it); in a bout to the death the crowd spares the beaten one time in three. The games
 *   the wanderer does not see are fought all the same, and the records change.
 * - **Betting:** on a bout not yet fought, on either side, at odds by the fighters' ratings (the
 *   house keeping a tenth). Watching a bout takes half an hour.
 * - **Fighting:** on a fight day, in the afternoon, once a day: the master of the games sets the
 *   wanderer against one of their rank, a tyro to begin with, and the bout is fought on the sand of
 *   the local map (world/strife.ts, intent `bout`): won when the other yields or falls, lost when the
 *   wanderer yields or falls, or leaves the sand. A win pays the prize of the rank and is spoken of;
 *   two wins make the wanderer a fighter, five a veteran, and a veteran may challenge the champion.
 *   On a grand games day a fighter or better may fight the bout to the death: it pays dearly, the
 *   other does not yield, and the beaten one is finished by the attendants unless the crowd spares
 *   them (the wanderer, yielding, is spared if they fought well; else they must fight on). The kill
 *   in such a bout is no crime.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { givenName } from '@worldforge/core/lore/names';
import { CULTURES } from '@worldforge/core/names/cultures';
import { Inventory } from '../../actors/items/inventory';
import type { Resident } from '../../world/population';
import { healthOf } from '../../world/folk-fight';
import type { PlacedPerson, SiteInfo, Spot } from '../../worker/protocol';
import { lookFor } from '../../worker/people';
import { moneyWords } from '../quests/words';
import type { PlaySession } from '../session';
import { cheb } from '../../util';

export type Style = 'sword' | 'spear' | 'axe' | 'blades' | 'net';
const STYLES: Style[] = ['sword', 'sword', 'spear', 'axe', 'blades', 'net'];
/** A style in words, and how its blows are told. */
const STYLE: Record<Style, { what: string; hit: string[]; epithet: string[] }> = {
  sword: { what: 'sword and shield', hit: ['cuts at', 'drives a shield into', 'feints and slashes at'], epithet: ['the Wall', 'Iron-Hand', 'the Bull', 'the Shield'] },
  spear: { what: 'the spear', hit: ['thrusts at', 'keeps the point at', 'sweeps the legs of'], epithet: ['the Long', 'the Heron', 'Swift-Spear', 'the Pike'] },
  axe: { what: 'the axe', hit: ['hews at', 'hooks the shield of', 'chops at'], epithet: ['the Butcher', 'the Woodman', 'Red-Axe', 'the Ox'] },
  blades: { what: 'two blades', hit: ['darts in at', 'cuts high and low at', 'spins away from'], epithet: ['the Viper', 'the Wasp', 'Quick-Knife', 'the Dancer'] },
  net: { what: 'net and spear', hit: ['casts the net at', 'jabs at', 'tangles the legs of'], epithet: ['the Fisher', 'the Spider', 'the Weaver', 'the Eel'] },
};
const RANKS = ['tyro', 'fighter', 'veteran', 'champion'] as const;
export type Rank = (typeof RANKS)[number];
/** What a win pays the wanderer, by the rank of the bout; and the bout to the death. */
export const PRIZE: Record<Rank, number> = { tyro: 30, fighter: 80, veteran: 200, champion: 600 };
export const DEATH_PRIZE = 1500;
/** The stakes offered at the games (copper). */
export const STAKES = [10, 50, 200];
/** Wins that make the wanderer a fighter, and a veteran (who may then challenge the champion). */
const TO_FIGHTER = 2, TO_VETERAN = 5;
const DAY = 86400, GAMES_EVERY = 7, GRAND_EVERY = 4, BOUTS = 3, GRAND_BOUTS = 5;
/** When the first bout is fought, the time between bouts, and how long watching one takes (seconds). */
export const FIRST_BOUT = 13 * 3600, BOUT_GAP = 3600, WATCH_S = 1800;
/** The afternoon the wanderer may fight in (seconds of the day). */
const FIGHT_FROM = 12 * 3600, FIGHT_TO = 19 * 3600;
const ROSTER = 12;
/** The beasts of the beast fight: by name, and how they fight (a rating). */
const BEASTS: [string, string, number][] = [['bear', 'a bear', 58], ['boar', 'a great boar', 44], ['wolves', 'a pack of wolves', 50], ['bull', 'a wild bull', 52]];
/** How far (tiles) from the middle of the sand the wanderer may go before they have left the bout. */
const SAND_R = 30;

export interface Gladiator {
  id: string;
  name: string;
  female: boolean;
  style: Style;
  rating: number;
  wins: number;
  losses: number;
  kills: number;
  /** When they died, if they have. */
  dead?: number;
}
export interface BoutResult {
  winner: 'a' | 'b';
  how: 'yield' | 'fall' | 'death' | 'spared';
  lines: string[];
}
/** A bout on a day's card: two gladiators (or a gladiator and a beast, "beast:bear"), when, and how it went. */
export interface Bout {
  a: string;
  b: string;
  at: number;
  death?: boolean;
  result?: BoutResult;
}
interface ArenaState {
  glads: Gladiator[];
  /** The last fight day whose card was fought. */
  day: number;
  card?: { day: number; bouts: Bout[] };
  me: { wins: number; losses: number; rank: number; fought?: number; kills?: number };
  next: number;
}
export interface Bet {
  site: string;
  day: number;
  bout: number;
  on: 'a' | 'b';
  stake: number;
  mult: number;
}
/** A bout the wanderer is fighting on the sand. */
interface Fight {
  site: string;
  info: SiteInfo;
  name: string;
  glad: string;
  person: string;
  rank: Rank;
  death: boolean;
  prize: number;
  sand: Spot;
  start: number;
  /** In a bout to the death: the wanderer has been spared once, or condemned to fight on. */
  pleaded?: boolean;
}
export interface ArenaData {
  arenas?: Record<string, ArenaState>;
  bets?: Bet[];
  /** A bout the wanderer was fighting. */
  fight?: Fight;
}

/** The chance the first of two wins, by their ratings. */
export const pWin = (a: number, b: number) => 1 / (1 + Math.exp(-(a - b) / 8));
/** The odds the house gives on a side that wins so often (keeping a tenth). */
export const oddsFor = (p: number) => Math.max(1.05, Math.round((0.9 / Math.max(0.05, p)) * 10) / 10);

/** Known so well as a fighter, the wanderer may challenge the champion with fewer wins. */
const RENOWNED = 60;

export class Arenas {
  private states = new Map<string, ArenaState>();
  private bets: Bet[] = [];
  private fight: Fight | null = null;
  /** Gladiators fighting to the death on the sand now (their kill is no crime). */
  private sanctionedIds = new Set<string>();
  /** Bringing an arena up to the day (its record is not to be caught up again meanwhile). */
  private catching = false;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** The day (from the start of the game's calendar) a time falls on. */
  static dayOf(t: number): number {
    return Math.floor(t / DAY);
  }

  private offset(site: string): number {
    return hashString(`arena#${site}`) % GAMES_EVERY;
  }

  /** Whether a day is a fight day at an arena, and whether it is the grand games. */
  gamesOn(site: string, day: number): { games: boolean; grand: boolean } {
    const k = day + this.offset(site);
    const games = k % GAMES_EVERY === 0;
    return { games, grand: games && Math.floor(k / GAMES_EVERY) % GRAND_EVERY === 0 };
  }

  /** Days until the next fight day (0 if today is one). */
  daysToGames(site: string, day = Arenas.dayOf(this.g.time)): number {
    for (let n = 0; n < GAMES_EVERY * 2; n++) if (this.gamesOn(site, day + n).games) return n;
    return GAMES_EVERY;
  }

  /** An arena's record (made the first time it is asked for, and brought up to the day). */
  state(site: SiteInfo): ArenaState {
    let st = this.states.get(site.id);
    if (!st) {
      st = this.founded(site);
      this.states.set(site.id, st);
    }
    if (!this.catching) this.catchUp(site, st);
    return st;
  }

  /** An arena's first roster: twelve gladiators of every rank, with the records they have won. */
  private founded(site: SiteInfo): ArenaState {
    const r = mulberry32(hashString(`${this.s.o.settings.seed}#arena#${site.id}`));
    const st: ArenaState = { glads: [], day: Arenas.dayOf(this.g.time) - 1, me: { wins: 0, losses: 0, rank: 0 }, next: 0 };
    for (let k = 0; k < ROSTER; k++) st.glads.push(this.recruit(site, st, r, 30 + (k * 40) / (ROSTER - 1) + (r() - 0.5) * 6, true));
    return st;
  }

  /** A new gladiator: named, of a style, with a record to match their rating if they have fought before. */
  private recruit(site: SiteInfo, st: ArenaState, r: () => number, rating: number, seasoned: boolean): Gladiator {
    const ci = site.cultureIndex ?? 0, female = r() < 0.25, style = STYLES[Math.floor(r() * STYLES.length)];
    const ep = STYLE[style].epithet;
    const name = `${givenName(ci, female, r)} ${ep[Math.floor(r() * ep.length)]}`;
    const wins = seasoned ? Math.round(rating / 6 + r() * 4) : 0, losses = seasoned ? Math.round((80 - rating) / 12 + r() * 3) : 0;
    return { id: `${site.id}#g${st.next++}`, name, female, style, rating: Math.round(rating * 10) / 10, wins, losses, kills: seasoned ? Math.floor(r() * (rating / 20)) : 0 };
  }

  private glad(st: ArenaState, id: string): Gladiator | undefined {
    return st.glads.find((x) => x.id === id);
  }

  /** The living gladiators of an arena, best first. */
  roster(site: SiteInfo): Gladiator[] {
    return this.state(site).glads.filter((x) => !x.dead).sort((a, b) => b.rating - a.rating);
  }

  /** A gladiator's rank: the best living is the champion; then by rating. */
  rankOf(site: SiteInfo, x: Gladiator): Rank {
    const top = this.roster(site)[0];
    if (top && top.id === x.id) return 'champion';
    return x.rating >= 55 ? 'veteran' : x.rating >= 42 ? 'fighter' : 'tyro';
  }

  /** The wanderer's rank at an arena, and their record there. */
  mine(site: SiteInfo): { rank: Rank; wins: number; losses: number; kills: number } {
    const me = this.state(site).me;
    return { rank: RANKS[me.rank], wins: me.wins, losses: me.losses, kills: me.kills ?? 0 };
  }

  /** A side of a bout in words: a gladiator's name, or a beast. */
  sideName(site: SiteInfo, id: string): string {
    if (id.startsWith('beast:')) return BEASTS.find((b) => b[0] === id.slice(6))?.[1] ?? 'a beast';
    if (id === 'you') return 'you';
    return this.state(site).glads.find((x) => x.id === id)?.name ?? 'someone';
  }

  /** A side's rating (a beast's is its own). */
  private ratingOf(st: ArenaState, id: string): number {
    if (id.startsWith('beast:')) return BEASTS.find((b) => b[0] === id.slice(6))?.[2] ?? 50;
    return this.glad(st, id)?.rating ?? 40;
  }

  /** Those dead replaced by new tyros, so that the roster is full. Returns the living. */
  private topUp(site: SiteInfo, st: ArenaState, r: () => number): Gladiator[] {
    const living = st.glads.filter((x) => !x.dead);
    while (living.length < ROSTER) {
      const n = this.recruit(site, st, r, 28 + r() * 8, false);
      st.glads.push(n);
      living.push(n);
    }
    // (The long dead forgotten, but for the last few.)
    const dead = st.glads.filter((x) => x.dead);
    if (dead.length > 12) st.glads = st.glads.filter((x) => !x.dead || dead.slice(-12).includes(x));
    return living;
  }

  /** A fight day's card: its bouts, paired from the living roster by rating (and the grand games' beast fight and bout to the death). */
  private cardFor(site: SiteInfo, st: ArenaState, day: number): Bout[] {
    const { grand } = this.gamesOn(site.id, day);
    const r = mulberry32(hashString(`${this.s.o.settings.seed}#card#${site.id}#${day}`));
    const living = this.topUp(site, st, r);
    const order = living.map((x) => ({ x, k: x.rating + (r() - 0.5) * 14 })).sort((a, b) => b.k - a.k).map((q) => q.x);
    const bouts: Bout[] = [];
    let at = FIRST_BOUT;
    const used = new Set<string>();
    // The bout to the death: the two best below the champion.
    if (grand) {
      const [, a, b] = [...living].sort((p, q) => q.rating - p.rating);
      if (a && b) {
        bouts.push({ a: a.id, b: b.id, at: FIRST_BOUT + (GRAND_BOUTS + 1) * BOUT_GAP, death: true });
        used.add(a.id).add(b.id);
      }
    }
    const want = grand ? GRAND_BOUTS : BOUTS;
    const free = order.filter((x) => !used.has(x.id));
    for (let k = 0; k + 1 < free.length && bouts.filter((b) => !b.death).length < want; k += 2) {
      bouts.push({ a: free[k].id, b: free[k + 1].id, at });
      at += BOUT_GAP;
    }
    // The beast fight: one of the stronger against a beast.
    if (grand && free.length) {
      const beast = BEASTS[Math.floor(r() * BEASTS.length)];
      bouts.push({ a: free[Math.floor(r() * Math.min(4, free.length))].id, b: `beast:${beast[0]}`, at });
    }
    return bouts.sort((p, q) => p.at - q.at);
  }

  /** Today's card at an arena (none on other days), its bouts past fought. */
  card(site: SiteInfo): Bout[] {
    const st = this.state(site), day = Arenas.dayOf(this.g.time);
    if (!this.gamesOn(site.id, day).games) return [];
    if (st.card?.day !== day) st.card = { day, bouts: this.cardFor(site, st, day) };
    const tod = this.g.time - day * DAY;
    st.card.bouts.forEach((b, i) => {
      if (!b.result && tod >= b.at + WATCH_S) this.resolve(site, st, i);
    });
    return st.card.bouts;
  }

  /** The fight days past fought, their records changed (at most the last half-year of them). */
  private catchUp(site: SiteInfo, st: ArenaState): void {
    const today = Arenas.dayOf(this.g.time);
    const from = Math.max(st.day + 1, today - 26 * GAMES_EVERY);
    if (from >= today) return;
    this.catching = true;
    try {
      for (let d = from; d < today; d++) {
        if (!this.gamesOn(site.id, d).games) continue;
        if (st.card?.day !== d) st.card = { day: d, bouts: this.cardFor(site, st, d) };
        st.card.bouts.forEach((b, i) => {
          if (!b.result) this.resolve(site, st, i, false);
        });
      }
    } finally {
      this.catching = false;
    }
    st.day = Math.max(st.day, today - 1);
    this.topUp(site, st, mulberry32(hashString(`${this.s.o.settings.seed}#recruits#${site.id}#${today}`)));
  }

  /** A bout fought: who won and how, the telling, the records, and the bets on it. */
  private resolve(site: SiteInfo, st: ArenaState, i: number, told = true): BoutResult {
    const b = st.card!.bouts[i];
    if (b.result) return b.result;
    const r = mulberry32(hashString(`${this.s.o.settings.seed}#bout#${site.id}#${st.card!.day}#${i}`));
    const ra = this.ratingOf(st, b.a), rb = this.ratingOf(st, b.b);
    const winner: 'a' | 'b' = r() < pWin(ra, rb) ? 'a' : 'b';
    const W = winner === 'a' ? b.a : b.b, L = winner === 'a' ? b.b : b.a;
    const wn = this.sideName(site, W), ln = this.sideName(site, L);
    const beastL = L.startsWith('beast:'), beastW = W.startsWith('beast:');
    const roll = r();
    let how: BoutResult['how'] = b.death ? (roll < 0.33 ? 'spared' : 'death') : beastL || beastW ? (roll < 0.5 ? 'death' : 'fall') : roll < 0.85 ? 'yield' : roll < 0.97 ? 'fall' : 'death';
    if (beastW && how === 'yield') how = 'fall';
    const lines: string[] = [];
    const glA = this.glad(st, b.a), glB = this.glad(st, b.b);
    const blow = (x: Gladiator | undefined, name: string, foe: string) => (x ? `${name} ${STYLE[x.style].hit[Math.floor(r() * 3)]} ${foe}.` : `${name.charAt(0).toUpperCase()}${name.slice(1)} rushes at ${foe}.`);
    lines.push(b.death ? `To the death: ${this.sideName(site, b.a)} against ${this.sideName(site, b.b)}. The crowd is on its feet.` : `${this.sideName(site, b.a)} against ${this.sideName(site, b.b)}.`);
    for (let k = 0; k < 2 + Math.floor(r() * 2); k++) lines.push(k % 2 ? blow(glB, this.sideName(site, b.b), this.sideName(site, b.a)) : blow(glA, this.sideName(site, b.a), this.sideName(site, b.b)));
    const pron = (x: string) => (this.glad(st, x)?.female ? 'her' : 'his');
    lines.push(
      beastL ? (how === 'death' ? `${wn} kills ${ln}, and the crowd roars.` : `${wn} drives ${ln} back into its pen, bleeding.`)
        : beastW ? (how === 'death' ? `${ln} goes down under ${wn}, and does not get up again.` : `${ln} is dragged out from under ${wn} by the attendants, badly hurt.`)
          : how === 'yield' ? `${ln} throws down ${pron(L)} weapon and yields. ${wn} has the bout.`
            : how === 'fall' ? `${ln} goes down and does not get up; the attendants carry ${pron(L) === 'her' ? 'her' : 'him'} off. ${wn} has the bout.`
              : how === 'spared' ? `${ln} lies beaten at the feet of ${wn}. The crowd calls for mercy, and the master of the games spares ${pron(L) === 'her' ? 'her' : 'him'}.`
                : b.death ? `${ln} lies beaten at the feet of ${wn}. The crowd turns its thumbs down, and ${wn} gives the death blow.` : `${ln} takes a blow that ${pron(L) === 'her' ? 'she' : 'he'} does not get up from. ${ln} is dead.`,
    );
    b.result = { winner, how, lines };
    // The records.
    const w = this.glad(st, W), l = this.glad(st, L);
    if (w) {
      w.wins++;
      w.rating = Math.min(80, w.rating + (b.death ? 3 : 1.5));
      if (how === 'death' && l) w.kills++;
    }
    if (l) {
      l.losses++;
      l.rating = Math.max(20, l.rating - 0.5);
      if (how === 'death') l.dead = this.g.time;
    }
    // The bets on it.
    for (const bet of this.bets.filter((x) => x.site === site.id && x.day === st.card!.day && x.bout === i)) {
      if (bet.on === winner) {
        const pay = Math.round(bet.stake * bet.mult);
        this.s.player?.get(Inventory)?.earn(pay);
        if (told) lines.push(`Your bet pays: ${moneyWords(pay)}.`);
      } else if (told) lines.push(`Your bet of ${moneyWords(bet.stake)} is lost.`);
    }
    this.bets = this.bets.filter((x) => !(x.site === site.id && x.day === st.card!.day && x.bout === i));
    return b.result;
  }

  /** The odds on each side of a bout (what a copper staked pays back, with it). */
  odds(site: SiteInfo, b: Bout): { a: number; b: number } {
    const st = this.state(site), p = pWin(this.ratingOf(st, b.a), this.ratingOf(st, b.b));
    return { a: oddsFor(p), b: oddsFor(1 - p) };
  }

  /** The next bout of today's card not yet fought, if any (its index). */
  nextBout(site: SiteInfo): number {
    return this.card(site).findIndex((b) => !b.result);
  }

  /** The bets the wanderer has on today's card at an arena. */
  betsOn(site: SiteInfo): Bet[] {
    const day = Arenas.dayOf(this.g.time);
    return this.bets.filter((x) => x.site === site.id && x.day === day);
  }

  /** Puts a stake on a side of a bout not yet begun. Returns why not, or null. */
  bet(site: SiteInfo, i: number, on: 'a' | 'b', stake: number): string | null {
    const bouts = this.card(site), b = bouts[i], day = Arenas.dayOf(this.g.time);
    if (!b || b.result) return 'That bout has been fought.';
    if (this.g.time - day * DAY >= b.at) return 'That bout has begun.';
    const inv = this.s.player?.get(Inventory);
    if (!inv?.pay(stake)) return `You have not ${moneyWords(stake)}.`;
    const o = this.odds(site, b);
    this.bets.push({ site: site.id, day, bout: i, on, stake, mult: on === 'a' ? o.a : o.b });
    return null;
  }

  /** Watches the next bout: the time comes round to it and half an hour passes. Returns its telling. */
  watch(site: SiteInfo): string[] {
    const st = this.state(site), i = this.nextBout(site);
    if (i < 0) return ['The games are over for the day.'];
    const b = this.card(site)[i], day = Arenas.dayOf(this.g.time), tod = this.g.time - day * DAY;
    this.s.advance(Math.max(0, b.at - tod) + WATCH_S);
    return this.resolve(site, st, i).lines;
  }

  // ---- The wanderer on the sand ------------------------------------------------------------------------

  /** Who the master of the games would set the wanderer against today, and for what; or why not. */
  offer(site: SiteInfo, death = false): { foe: Gladiator; rank: Rank; prize: number } | { why: string } {
    const st = this.state(site), day = Arenas.dayOf(this.g.time), tod = this.g.time - day * DAY, on = this.gamesOn(site.id, day);
    if (!site.arena) return { why: 'There is no sand here to fight on.' };
    if (!on.games) {
      const n = this.daysToGames(site.id);
      return { why: `The next games are in ${n} day${n === 1 ? '' : 's'}.` };
    }
    if (tod < FIGHT_FROM) return { why: 'The games begin in the afternoon.' };
    if (tod >= FIGHT_TO) return { why: 'The games are over for the day.' };
    if (st.me.fought === day) return { why: 'You have fought today already.' };
    if (this.fight) return { why: 'You are fighting now.' };
    const h = this.s.health();
    if (h && (h.pain() > 0.3 || h.bleeding() > 20)) return { why: 'The master of the games will not send you out hurt.' };
    const living = this.roster(site);
    if (death) {
      if (!on.grand) return { why: 'Bouts to the death are fought only at the grand games.' };
      if (st.me.rank < 1) return { why: 'Only a fighter or better is matched to the death.' };
      const foe = living.find((x) => this.rankOf(site, x) === 'veteran') ?? living[1];
      return foe ? { foe, rank: 'veteran', prize: this.purse(site, DEATH_PRIZE) } : { why: 'There is no one to match you against.' };
    }
    const mine = RANKS[st.me.rank];
    // A veteran with enough wins may challenge the champion (sooner, with a name as a fighter: game/law/reputation.ts).
    const renowned = this.s.reputation.known('warrior', this.s.reputation.scopeOf(site.id)) >= RENOWNED;
    const want: Rank = mine === 'veteran' && st.me.wins >= TO_VETERAN + (renowned ? 0 : 2) ? 'champion' : mine === 'champion' ? 'veteran' : mine;
    const foe = want === 'champion' ? living[0] : [...living].reverse().find((x) => this.rankOf(site, x) === want) ?? living[living.length - 1];
    return foe ? { foe, rank: want, prize: this.purse(site, PRIZE[want]) } : { why: 'There is no one to match you against.' };
  }

  /** A prize raised by the wanderer's name as a fighter here (from review, 10 December 2026): up to half again, for the crowd it draws. */
  purse(site: SiteInfo, base: number): number {
    return Math.round(base * (1 + 0.5 * this.s.reputation.known('warrior', this.s.reputation.scopeOf(site.id)) / 100));
  }

  /** Whether a person may be killed without it being a crime (a gladiator fighting to the death). */
  sanctioned(r: Resident): boolean {
    return this.sanctionedIds.has(r.p.id);
  }

  /** The bout the wanderer is fighting, if any. */
  get fighting(): boolean {
    return !!this.fight;
  }

  /**
   * The wanderer goes out onto the sand: the local map at the arena, the other set down across the
   * sand from them, armed, and the bout begun. Returns whether it began.
   */
  async goOut(site: SiteInfo, death = false, o2: { here?: boolean } = {}): Promise<boolean> {
    const o = this.offer(site, death);
    if ('why' in o || !site.arena) return false;
    const s = this.s, g = this.g, st = this.state(site);
    // (`here`: the wanderer stands on the sand already.)
    if (!o2.here) {
      s.toLocalAt(site.arena.lon, site.arena.lat);
      await s.loadAround(16);
    }
    const sand: Spot = { x: g.px, y: g.py, z: g.z };
    const r = mulberry32(hashString(`${s.o.settings.seed}#gladiator#${o.foe.id}#${Arenas.dayOf(g.time)}`));
    const p = this.person(site, o.foe, death, r);
    const foe = s.people.summon(p, g, { x: g.px, y: g.py, z: g.z }, 4, 7, () => r());
    if (!foe) {
      g.say('The master of the games cannot find the other fighter; there will be no bout today.');
      return false;
    }
    foe.path = null;
    s.strife.start(foe, 'bout', 'player', g.time);
    foe.fight!.began = true;
    foe.nextAt = g.time + 3;
    healthOf(foe, g.time);
    if (death) this.sanctionedIds.add(p.id);
    st.me.fought = Arenas.dayOf(g.time);
    this.fight = { site: site.id, info: site, name: site.arena.name, glad: o.foe.id, person: p.id, rank: o.rank, death, prize: o.prize, sand, start: g.time };
    const rank = this.rankOf(site, o.foe);
    g.say(`You walk out onto the sand of ${site.arena.name}, and the crowd roars. Across from you, ${o.foe.name}, a ${rank} of ${STYLE[o.foe.style].what} (${o.foe.wins} won, ${o.foe.losses} lost)${death ? ', who will not yield: this bout is to the death' : ''}. The horn sounds.`);
    return true;
  }

  /** A gladiator as a person of the local map. */
  private person(site: SiteInfo, x: Gladiator, death: boolean, r: () => number): PlacedPerson {
    const seed = this.s.o.settings.seed, ci = site.cultureIndex ?? 0, id = `arena:${x.id}:${Math.floor(this.g.time)}`;
    const here: Spot = { x: this.g.px, y: this.g.py, z: this.g.z };
    return {
      id, name: x.name, given: x.name.split(' ')[0], female: x.female, age: 22 + Math.floor(r() * 14), culture: ci, people: CULTURES[ci]?.people ?? 'the folk',
      skill: Math.round(x.rating), ...(death ? { toDeath: true } : {}), trade: `gladiator (${x.style})`, role: 'head', traits: [], means: 'poor',
      household: `the school of ${site.arena?.name ?? 'the arena'}`, homeId: `arena:${site.id}`, ties: [], template: 'craft', day: 0,
      plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: here }], home: here, at: here, facing: 's',
      look: lookFor(seed, ci, { female: x.female, age: 28 }, 'rough', mulberry32(hashString(`${seed}#looks#${x.id}`))),
    };
  }

  /** Each turn on the local map: how the bout goes, and its end. */
  run(): void {
    const f = this.fight, s = this.s, g = this.g;
    if (!f) return;
    const foe = [...s.people.everyone()].find((r) => r.p.id === f.person);
    const site = f.info;
    const h = s.health();
    const dead = s.people.dead.has(f.person);
    // The other beaten: yielded, fallen, or dead.
    if (dead || !foe || foe.plight === 'yielded' || foe.plight === 'down') {
      if (f.death && foe && !dead) {
        foe.harmedBy = undefined;
        s.justice.personDied(foe, 'The master of the games gives the sign, and the attendants finish the beaten one where they lie.');
      }
      this.end(true, foe ?? null, site);
      return;
    }
    // The wanderer beaten: yielded, or fallen.
    if (s.state.yielded || h?.senseless()) {
      if (f.death && !f.pleaded && s.state.yielded) {
        f.pleaded = true;
        const fought = healthOf(foe, g.time).pain();
        if (fought > 0.25 || g.dice.random() < 0.35) {
          g.say('You throw down your arms. The crowd, who liked how you fought, calls for mercy, and the master of the games spares you.');
          this.end(false, foe, site);
        } else {
          g.say('You throw down your arms. The crowd turns its thumbs down. Fight on, or die.');
          s.state.yielded = false;
          s.strife.start(foe, 'bout', 'player', g.time);
          foe.fight!.began = true;
        }
        return;
      }
      this.end(false, foe, site);
      return;
    }
    // Left the sand.
    if (g.z !== f.sand.z || cheb(f.sand, g.px, g.py) > SAND_R) {
      g.say('You have left the sand: the crowd jeers, and the bout is given to the other.');
      this.end(false, foe, site);
    }
  }

  /** A bout ended: the records, the prize, and what is said of it. */
  private end(won: boolean, foe: Resident | null, site: SiteInfo | null): void {
    const f = this.fight!, s = this.s, g = this.g;
    this.fight = null;
    this.sanctionedIds.delete(f.person);
    s.state.yielded = false;
    if (foe && !s.people.dead.has(foe.p.id)) {
      s.people.release(foe);
      foe.plight = 'yielded';
      foe.plightAt = g.time;
    }
    const st = this.states.get(f.site), x = st ? this.glad(st, f.glad) : undefined;
    if (!st || !x) return;
    if (won) {
      st.me.wins++;
      x.losses++;
      x.rating = Math.max(20, x.rating - 1);
      if (s.people.dead.has(f.person)) {
        x.dead = g.time;
        st.me.kills = (st.me.kills ?? 0) + 1;
      }
      s.player?.get(Inventory)?.earn(f.prize);
      const before = st.me.rank;
      if (f.rank === 'champion') st.me.rank = 3;
      else if (st.me.rank < 2 && st.me.wins >= TO_VETERAN) st.me.rank = 2;
      else if (st.me.rank < 1 && st.me.wins >= TO_FIGHTER) st.me.rank = 1;
      const place = site ? { id: site.id, name: site.name } : null;
      s.law.deed(place, f.death ? `won a bout to the death in ${f.name}` : f.rank === 'champion' ? `beat the champion of ${f.name}` : `won a bout in ${f.name}`, f.death || f.rank === 'champion' ? 10 : 2, g.time);
      // Before the crowd (docs/design/reputation.md): a name as a fighter.
      s.reputation.deed('warrior', f.death || f.rank === 'champion' ? 8 : 2, 8, s.reputation.scopeOf(site?.id), undefined, f.death ? `won a bout to the death in ${f.name}` : f.rank === 'champion' ? `beat the champion of ${f.name}` : undefined);
      g.say(`${f.death ? 'The bout to the death is yours.' : `${x.name} is beaten, and the bout is yours.`} The crowd roars your name, and the master of the games pays the prize: ${moneyWords(f.prize)}.${st.me.rank > before ? ` You are ${st.me.rank === 3 ? `the champion of ${f.name}` : `a ${RANKS[st.me.rank]} of ${f.name} now`}.` : ''}`);
    } else {
      st.me.losses++;
      x.wins++;
      x.rating = Math.min(80, x.rating + 1);
      if (st.me.rank === 3) st.me.rank = 2;
      g.say(`${x.name} has the bout. The crowd's cheers are not for you today; the attendants help you off the sand.`);
    }
  }

  export(): ArenaData {
    return { arenas: Object.fromEntries(this.states), bets: this.bets, ...(this.fight && this.s.state.mode === 'local' ? { fight: { ...this.fight } } : {}) };
  }

  import(d: ArenaData | undefined): void {
    this.states = new Map(Object.entries(d?.arenas ?? {}));
    this.bets = d?.bets ?? [];
    // (A bout is taken up where it was, the gladiator on the sand: game/scene.ts.)
    this.fight = d?.fight ?? null;
  }
}
