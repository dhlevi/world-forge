/**
 * The realms of the land in play (docs/design/economy.md, E4): their wars and peace, and their
 * harvests, as the game goes on. The world at the start is the seed's (worker/realms.ts); from then
 * on the realms' relations move, month by month, from what the seed knows of them.
 *
 * - **Wars begin** between realms that border each other: most readily between rivals (about one
 *   chance in eight a year), rarely between neutrals, never between allies; twice as readily where one
 *   has a claim on the other, and less for a realm already at war. The claimant (or the richer) is the
 *   attacker; the defender's allies may join it.
 * - **Wars end** after half a year at the least, likelier the longer they go on (most within two or
 *   three years), in a truce; a truce becomes plain neutrality after five years.
 * - **The harvest** of each realm is reckoned from the weather at its seat (core weather/weather.ts):
 *   the rain and warmth of the growing season (the five months before harvest: late August in the
 *   north, early March in the south) against the same months the years about it. A dry or a drowned
 *   summer, or a cold one, is a poor harvest (as low as 0.45 of a usual one), a kind one a good
 *   harvest (up to 1.25). It holds until the next.
 * - **News.** What happens is told: a war begun or ended, a harvest failed or plentiful, in the realm
 *   the wanderer is in as it happens, and in talk (`news`) for the realms about.
 *
 * - **On the ground** the wars are fought by game/war/campaigns.ts: armies, sieges, and towns that change hands.
 *
 * Saved: the relations changed and the wars in play, and the news of late. The harvests are worked out
 * again from the weather, and are not saved.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { startDay } from '../weather/calendar';
import { cap, DAY } from '../../util';
import { spoken } from '../../rules/war';
import type { AnimalGroup, RealmNode, RealmsInfo } from '../../worker/protocol';
import { HARVEST_HI, HARVEST_LO, harvestDay, harvestOf } from '../../worker/trade';
import type { SessionWorld } from '../session';
import type { Game } from '../game';
import type { Markets } from './markets';

const YEAR_D = 365, MONTH_D = 30;
/** A month's chance of a war beginning between two bordering realms, by their relation. */
export const WAR_MONTH: Record<string, number> = { rival: 1 / 100, neutral: 1 / 1500, truce: 1 / 3000, friendly: 1 / 6000, alliance: 0, league: 0 };
/** War is likelier with a claim between them; less likely for a realm already at war. */
const CLAIM_X = 2, BUSY_X = 0.3;
/** A war lasts at least this many months; then its chance of ending a month (rising as it goes on). */
const WAR_LEAST_M = 6, END_BASE = 1 / 20, END_RISE = 1 / 300;
/** A truce becomes plain neutrality after so many days. */
const TRUCE_D = 5 * YEAR_D;
/** The chance an ally of the defender joins its war. */
const ALLY_JOINS = 0.5;
export { HARVEST_LO, HARVEST_HI };
/** A month at war thins a realm's coin by so much (to no less than 0.6 of its silver); a month at peace makes it good by so much; told when it falls below 0.9. */
export const DEBASE_MONTH = 0.006, RESTORE_MONTH = 0.003, FINE_LEAST = 0.6, FINE_TOLD = 0.9;
/** How a realm's coin stands: from the richest realm to the poorest, this much either way; for its harvest (at most so much down, and up), its war, its murrain. */
export const STAND_WEALTH = 0.12, STAND_HARVEST = [0.12, 0.05], STAND_HARVEST_K = 0.25, STAND_WAR = 0.08, STAND_MURRAIN = 0.03;
/** Murrain (H1): its chance a month in a realm, and from a realm about that has it; how many months it lasts; the share of the herds it kills. */
export const MURRAIN_MONTH = 1 / 300, MURRAIN_SPREAD = 0.03, MURRAIN_MONTHS = [4, 9], MURRAIN_DEAD = 0.5;
/** The herd beasts a murrain takes. */
const HERDS = new Set(['cattle', 'sheep', 'goat', 'pig']);
/** News kept, and how long (days) it is talked of. */
const NEWS_MOST = 120, NEWS_D = 120;

export interface WarState {
  id: string;
  name: string;
  a: number[];
  d: number[];
  /** When it began (game seconds; before 0 for the wars going on at the start). */
  since: number;
}

export interface RealmsData {
  month: number;
  /** Murrains on the herds (H1), by realm: when it began and when it will pass (game seconds). */
  murrain?: Record<number, { since: number; until: number }>;
  /** The fineness of the realms' coin, where it is not whole (E5: debased in war). */
  fine?: Record<number, number>;
  /** Relations changed in play, by "a|b" (a < b): the kind, and since when. */
  rel: Record<string, { kind: string; since: number }>;
  wars: WarState[];
  news: { t: number; text: string; realms: number[] }[];
}

const pairKey = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** What the realms ask of the game (docs/architecture.md): the worker's realms, the clock and the log, the market about the wanderer (for their realm), and the world's seed. */
export interface RealmsCtx {
  /** Years are going by (game/story/heirs.ts): the harvests are not asked after one by one. */
  passing?: boolean;
  world: Pick<SessionWorld, 'realms' | 'harvests'>;
  game: Pick<Game, 'time' | 'say'>;
  markets: Pick<Markets, 'near'>;
  o: { settings: { seed: string } };
}

export class Realms {
  info: RealmsInfo | null = null;
  private byId = new Map<number, RealmNode>();
  /** Relations changed in play. */
  readonly rel = new Map<string, { kind: string; since: number }>();
  wars: WarState[] = [];
  news: { t: number; text: string; realms: number[] }[] = [];
  /** Murrains on the realms' herds (H1): since when, and until when. */
  readonly murrain = new Map<number, { since: number; until: number }>();
  /** The fineness of the realms' coin (E5): silver in it against what it should hold (1 when whole). */
  readonly fine = new Map<number, number>();
  private month = -1;
  private asked = false;
  /** Harvests worked out: by realm, the game day of the harvest, and how it went. */
  private harvests = new Map<number, { day: number; h: number }>();
  /** By realm, the harvest day last seen in (for telling a new harvest as it comes in). */
  private harvestTold = new Map<number, number>();
  private nWar = 0;
  /** Whether the realms' wars were taken from the seed yet (a new game), or from a save. */
  private seeded = false;

  constructor(private readonly s: RealmsCtx) {}

  private get g() {
    return this.s.game;
  }

  private load(): void {
    if (this.asked || !this.s.world.realms) return;
    this.asked = true;
    // (Copies: a war moves borders, and may end a realm.)
    void this.s.world.realms().then((r) => this.setRealms({ ...r, realms: r.realms.map((x) => ({ ...x, nb: [...x.nb] })) })).catch(() => {});
  }

  /** The realms (from the worker), and the wars going on at the start, if no save gave them. */
  setRealms(r: RealmsInfo): void {
    this.info = r;
    this.byId = new Map(r.realms.map((x) => [x.id, x]));
    this.asked = true;
    if (!this.seeded) {
      this.seeded = true;
      this.wars = r.wars.map((w, i) => ({ id: `w0-${i}`, name: w.name, a: [...w.a], d: [...w.d], since: -(r.year - w.start) * YEAR_D * DAY }));
    }
  }

  realm(id: number): RealmNode | undefined {
    this.load();
    return this.byId.get(id);
  }

  /** Whether a murrain is on a realm's herds. */
  murrainIn(id: number): boolean {
    return this.murrain.has(id);
  }

  /** The herds about the wanderer thinned where a murrain is (the dead gone from the fields). */
  thinHerds(groups: AnimalGroup[]): AnimalGroup[] {
    const here = this.hereRealm();
    if (here < 0 || !this.murrain.has(here)) return groups;
    const out: AnimalGroup[] = [];
    for (const g of groups) {
      if (!HERDS.has(g.species)) {
        out.push(g);
        continue;
      }
      const members = g.members.filter((_, i) => (hashString(`murrain#${g.id}#${i}`) % 100) / 100 >= MURRAIN_DEAD);
      if (members.length) out.push({ ...g, members });
    }
    return out;
  }

  /** The fineness of a realm's coin (1: whole). */
  fineOf(id: number): number {
    return this.fine.get(id) ?? 1;
  }

  /**
   * How a realm's coin stands with the rest of the land, whatever silver is in it (from play, 23 December 2026): by how rich the realm
   * is, how its last harvest went, whether it is at war, and whether a murrain is on its herds. What a coin is worth against another
   * is its silver times this (`worth`). `why`: what moves it, in words.
   */
  standing(id: number): { x: number; why: string[] } {
    const r = this.realm(id), n = this.info?.realms.length ?? 0;
    if (!r || !n) return { x: 1, why: [] };
    const day = Math.floor(this.g.time / DAY), key = `${day}|${this.wars.length}|${this.murrain.size}`;
    if (key !== this.stoodAt) {
      this.stood.clear();
      this.stoodAt = key;
    }
    const had = this.stood.get(id);
    if (had) return had;
    const rank = n > 1 ? (r.wealth - 1) / (n - 1) : 0.5, h = this.harvest(id), why: string[] = [];
    let x = 1 + STAND_WEALTH * (1 - 2 * rank);
    if (rank < 0.2) why.push('a rich realm');
    else if (rank > 0.8) why.push('a poor one');
    x += Math.max(-STAND_HARVEST[0], Math.min(STAND_HARVEST[1], (h - 1) * STAND_HARVEST_K));
    if (h < 0.85) why.push('a bad harvest');
    else if (h > 1.12) why.push('a good harvest');
    if (this.atWar(id)) {
      x -= STAND_WAR;
      why.push('at war');
    }
    if (this.murrain.has(id)) {
      x -= STAND_MURRAIN;
      why.push('murrain on its herds');
    }
    const out = { x: Math.round(x * 1000) / 1000, why };
    this.stood.set(id, out);
    return out;
  }
  private stood = new Map<number, { x: number; why: string[] }>();
  private stoodAt = '';

  /** What a realm's coin is worth against the usual: the silver in it, and how it stands. */
  worthOf(id: number): number {
    return this.fineOf(id) * this.standing(id).x;
  }

  /** The relation between two realms now. */
  kind(a: number, b: number): string {
    if (a === b) return 'same';
    if (this.wars.some((w) => (w.a.includes(a) && w.d.includes(b)) || (w.a.includes(b) && w.d.includes(a)))) return 'war';
    const r = this.rel.get(pairKey(a, b));
    if (r) return r.kind;
    const seed = this.byId.get(a)?.rel[b];
    // A war of the seed's that has ended in play is a truce (kept in `rel`); one not at war is not.
    return seed === 'war' ? 'truce' : seed ?? 'neutral';
  }

  /** What brings a war's end nearer (added to the month's chance), and what its peace gives and takes, in words (game/war/campaigns.ts). */
  strain: (w: WarState) => number = () => 0;
  onPeace: (w: WarState) => string = () => '';

  /** Whether two realms are on one side of a war. */
  sideBySide(a: number, b: number): boolean {
    return this.wars.some((w) => (w.a.includes(a) && w.a.includes(b)) || (w.d.includes(a) && w.d.includes(b)));
  }
  /** A realm made in play. */
  add(r: RealmNode): RealmNode {
    this.byId.set(r.id, r);
    this.info?.realms.push(r);
    return r;
  }
  /** Two realms border each other from now. */
  border(a: number, b: number): void {
    const x = this.byId.get(a), y = this.byId.get(b);
    if (a === b || !x || !y) return;
    if (!x.nb.includes(b)) x.nb.push(b);
    if (!y.nb.includes(a)) y.nb.push(a);
  }
  /** A war begun by what has happened, not by the month's chance. */
  war(a: number, d: number, name = `the war of ${spoken(this.byId.get(a)?.name ?? 'a realm')} against ${spoken(this.byId.get(d)?.name ?? 'a realm')}`): void {
    if (this.kind(a, d) !== 'war') this.wars.push({ id: `w${++this.nWar}-${this.month}`, name, a: [a], d: [d], since: this.g.time });
  }
  /** A peace made by what has happened, between two of them. */
  settles(w: WarState, a: number, b: number): void {
    const i = this.wars.indexOf(w);
    if (i < 0) return;
    this.wars.splice(i, 1);
    this.rel.set(pairKey(a, b), { kind: 'truce', since: this.g.time });
    this.onPeace(w);
  }
  /** A realm that is no more leaves its wars; a war with nobody left on one side is over. */
  leaves(realm: number): void {
    for (const w of [...this.wars]) {
      w.a = w.a.filter((x) => x !== realm);
      w.d = w.d.filter((x) => x !== realm);
      if (!w.a.length || !w.d.length) this.wars.splice(this.wars.indexOf(w), 1);
    }
  }

  atWar(r: number): boolean {
    return this.wars.some((w) => w.a.includes(r) || w.d.includes(r));
  }

  /** The realms a realm is at war with. */
  enemies(r: number): number[] {
    const out = new Set<number>();
    for (const w of this.wars) {
      if (w.a.includes(r)) w.d.forEach((x) => out.add(x));
      if (w.d.includes(r)) w.a.forEach((x) => out.add(x));
    }
    return [...out];
  }

  private say(text: string, realms: number[], here: boolean): void {
    this.news.push({ t: this.g.time, text, realms });
    if (this.news.length > NEWS_MOST) this.news.splice(0, this.news.length - NEWS_MOST);
    if (here) this.g.say(text);
  }

  /** The realm the wanderer is in (by the nearest market's), if known. */
  hereRealm(): number {
    return this.s.markets.near()?.realm ?? -1;
  }

  private rnd(key: string): number {
    return (hashString(`${this.s.o.settings.seed}#realms#${key}`) % 1e6) / 1e6;
  }

  /** A month of the realms: wars begin and end, truces pass. */
  private monthPasses(mo: number): void {
    const info = this.info;
    if (!info) return;
    const now = this.g.time, here = this.hereRealm();
    const name = (id: number) => spoken(this.byId.get(id)?.name ?? 'a realm');
    // Wars end.
    for (const w of [...this.wars]) {
      const months = (now - w.since) / (MONTH_D * DAY);
      if (months < WAR_LEAST_M) continue;
      if (this.rnd(`end#${w.id}#${mo}`) >= END_BASE + END_RISE * months + this.strain(w)) continue;
      this.wars.splice(this.wars.indexOf(w), 1);
      for (const a of w.a) for (const d of w.d) this.rel.set(pairKey(a, d), { kind: 'truce', since: now });
      const sides = [...w.a, ...w.d], terms = this.onPeace(w);
      this.say(`Peace: ${w.name} is over. ${cap(name(w.a[0]))} and ${name(w.d[0])} have made a truce.${terms}`, sides, sides.includes(here));
    }
    // Coin: a realm at war thins its coin to pay for it; at peace, its coin is made good again, slowly (E5).
    for (const r of info.realms) {
      const f0 = this.fine.get(r.id) ?? 1;
      const f = this.atWar(r.id) ? Math.max(FINE_LEAST, f0 - DEBASE_MONTH) : Math.min(1, f0 + RESTORE_MONTH);
      if (f >= 1) this.fine.delete(r.id);
      else this.fine.set(r.id, Math.round(f * 1000) / 1000);
      if (f0 > FINE_TOLD && f <= FINE_TOLD) this.say(`${cap(r.name)} has thinned its coin to pay for its war: its ${r.coin} buy less, and are taken abroad for less.`, [r.id], r.id === here);
    }
    // Murrain on the herds (H1): it comes now and then (likelier after a poor harvest), goes to the
    // realms about, and passes after some months, the beasts that took it dead.
    for (const [id, mu] of [...this.murrain]) if (now >= mu.until) {
      this.murrain.delete(id);
      this.say(`The murrain has passed in ${this.byId.get(id)?.name ?? 'a realm'}; the herds there will be long in building up again.`, [id], id === here);
    }
    for (const r of info.realms) {
      if (this.murrain.has(r.id)) continue;
      const near = r.nb.some((b) => this.murrain.has(b));
      const p = (MURRAIN_MONTH * (this.harvest(r.id) < 0.85 ? 1.5 : 1)) + (near ? MURRAIN_SPREAD : 0);
      if (this.rnd(`murrain#${r.id}#${mo}`) >= p) continue;
      const months = MURRAIN_MONTHS[0] + Math.floor(this.rnd(`murrain-long#${r.id}#${mo}`) * (MURRAIN_MONTHS[1] - MURRAIN_MONTHS[0] + 1));
      this.murrain.set(r.id, { since: now, until: now + months * MONTH_D * DAY });
      this.say(`A murrain is on the cattle of ${r.name}: the beasts sicken and die in the fields, and meat and hides are dear.`, [r.id], r.id === here);
    }
    // Truces pass into plain neutrality.
    for (const [k, r] of [...this.rel]) if (r.kind === 'truce' && now - r.since > TRUCE_D * DAY) this.rel.set(k, { kind: 'neutral', since: now });
    // Wars begin.
    for (const a of info.realms) for (const bId of a.gone ? [] : a.nb) {
      if (bId <= a.id) continue;
      const b = this.byId.get(bId);
      if (!b || b.gone) continue;
      const k = this.kind(a.id, b.id);
      let p = WAR_MONTH[k] ?? 0;
      if (!p) continue;
      if (a.claims.includes(b.id) || b.claims.includes(a.id)) p *= CLAIM_X;
      if (this.atWar(a.id) || this.atWar(b.id)) p *= BUSY_X;
      if (this.rnd(`war#${a.id}|${b.id}#${mo}`) >= p) continue;
      // The claimant, else the richer, makes war.
      const aFirst = a.claims.includes(b.id) || (!b.claims.includes(a.id) && a.wealth <= b.wealth);
      const att = aFirst ? a : b, def = aFirst ? b : a;
      const allies = Object.entries(def.rel).filter(([, r]) => r === 'alliance' || r === 'league').map(([x]) => Number(x))
        .filter((x) => x !== att.id && this.kind(x, att.id) !== 'alliance' && !this.byId.get(x)?.gone && this.rnd(`ally#${x}#${att.id}#${mo}`) < ALLY_JOINS);
      const w: WarState = { id: `w${++this.nWar}-${mo}`, name: `the war of ${name(att.id)} against ${name(def.id)}`, a: [att.id], d: [def.id, ...allies], since: now };
      this.wars.push(w);
      const sides = [...w.a, ...w.d];
      this.say(`War! ${cap(name(att.id))} has gone to war with ${name(def.id)}${allies.length ? `, and ${allies.map(name).join(' and ')} ${allies.length > 1 ? 'stand' : 'stands'} with ${name(def.id)}` : ''}.`, sides, sides.includes(here));
    }
  }

  /** The game day of the harvest for a realm, the latest on or before a day. */
  private harvestDay(r: RealmNode, day: number): number {
    return harvestDay(r, day, startDay());
  }

  /** The day for which the worker has been asked for the realms' harvests (-1: none asked). */
  private harvestsAsked = -1;

  /**
   * How a realm's last harvest went (1 a usual one, from 0.45 to 1.25: worker/trade.ts, `harvestOf`).
   * Where there is a worker, every realm's is asked of it at once when a harvest comes in (off the
   * main thread), and the last one known holds until it answers; else it is reckoned here.
   */
  harvest(id: number): number {
    const r = this.realm(id);
    if (!r) return 1;
    const today = Math.floor(this.g.time / DAY), day = this.harvestDay(r, today);
    const had = this.harvests.get(id);
    if (had && had.day === day) return had.h;
    if (this.s.passing) return had?.h ?? 1;
    const ask = this.s.world.harvests;
    if (ask && this.info) {
      if (this.harvestsAsked !== today) {
        this.harvestsAsked = today;
        void ask(this.s.o.settings.seed, today, startDay()).then((list) => {
          for (const [rid, hd, h] of list) {
            const was = this.harvests.get(rid);
            if (!was || was.day <= hd) this.harvests.set(rid, { day: hd, h });
          }
        }).catch(() => {});
      }
      return had?.h ?? 1;
    }
    const h = this.harvestOf(r, day);
    this.harvests.set(id, { day, h });
    return h;
  }

  /** A harvest from the weather of its season, against the seasons about it. */
  harvestOf(r: RealmNode, day: number): number {
    return harvestOf(this.s.o.settings.seed, r, day, startDay());
  }

  /** The harvest in words. */
  static harvestWord(h: number): string {
    return h < 0.65 ? 'has failed' : h < 0.85 ? 'is poor' : h > 1.12 ? 'is plentiful' : 'is middling';
  }

  /** Called each turn: the months that have passed (at most two years caught up at once), and the harvests as they come. */
  run(): void {
    this.load();
    if (!this.info) return;
    const day = Math.floor(this.g.time / DAY), mo = Math.floor(day / MONTH_D);
    if (this.month < 0) this.month = mo;
    if (mo !== this.month) {
      for (let m = Math.max(this.month + 1, mo - 24); m <= mo; m++) this.monthPasses(m);
      this.month = mo;
    }
    // The harvest in the wanderer's realm, told when it comes in (once it is known: the worker may
    // answer a little after the day; a harvest already in when the realm is first known is not told).
    const here = this.hereRealm(), r = here >= 0 ? this.byId.get(here) : undefined;
    if (r) {
      const hd = this.harvestDay(r, day), h = this.harvest(here), cur = this.harvests.get(here);
      if (cur && cur.day === hd) {
        const told = this.harvestTold.get(here);
        if (told !== undefined && told !== hd && day - hd <= 1 && (h < 0.85 || h > 1.12)) this.say(`The harvest is in: in ${r.name} it ${Realms.harvestWord(h)}.${h < 0.65 ? ' Bread will be dear this year, and folk will go hungry.' : h > 1.12 ? ' Bread will be cheap.' : ''}`, [here], true);
        this.harvestTold.set(here, hd);
      } else if (!this.harvestTold.has(here) && this.harvests.get(here)) this.harvestTold.set(here, this.harvests.get(here)!.day);
    }
  }

  /** News of the realms about (the wanderer's, those it borders, and any within 1,200 km), of late, for talk. */
  talk(lon: number, lat: number): string[] {
    const now = this.g.time, here = this.hereRealm(), near = new Set([here, ...(this.byId.get(here)?.nb ?? [])]);
    const close = (id: number) => {
      const r = this.byId.get(id);
      return near.has(id) || (!!r && Math.hypot((r.lon - lon) * Math.cos((lat * Math.PI) / 180), r.lat - lat) * 111 < 1200);
    };
    const out = this.news.filter((n) => now - n.t < NEWS_D * DAY && n.realms.some(close)).map((n) => `Have you heard? ${n.text}`);
    // The wars going on about, and the harvests of the realms about.
    for (const w of this.wars) if ([...w.a, ...w.d].some(close)) out.push(`There is ${w.name} still: ${now - w.since > YEAR_D * DAY ? 'it has gone on for years now' : 'it began not long ago'}.`);
    for (const id of near) {
      const r = this.byId.get(id);
      if (!r) continue;
      if (this.murrain.has(id)) out.push(`There is a murrain on the cattle in ${r.name}. Keep your beasts away from theirs.`);
      // How its coin goes against the coin of the place.
      if (id !== here && here >= 0) {
        const v = this.worthOf(id) / this.worthOf(here), at = this.standing(id).why;
        if (v < 0.85 || v > 1.18) out.push(`The changers give ${v < 1 ? `only ${Math.round(v * 100)}` : `as much as ${Math.round(v * 100)}`} of ours for a hundred ${r.coin} of ${r.name}${at.length ? `: ${at.join(', ')}` : ''}.`);
      }
      const h = this.harvest(id);
      if (h < 0.85 || h > 1.12) out.push(`The harvest ${Realms.harvestWord(h)} in ${r.name} this year${h < 0.65 ? ': there is hunger there' : ''}.`);
    }
    return out;
  }

  export(): RealmsData {
    return { month: this.month, ...(this.murrain.size ? { murrain: Object.fromEntries(this.murrain) } : {}), ...(this.fine.size ? { fine: Object.fromEntries(this.fine) } : {}), rel: Object.fromEntries(this.rel), wars: this.wars.map((w) => ({ ...w, a: [...w.a], d: [...w.d] })), news: this.news.slice(-NEWS_MOST) };
  }

  import(d: RealmsData | undefined): void {
    this.rel.clear();
    this.wars = [];
    this.news = [];
    this.harvests.clear();
    this.fine.clear();
    this.murrain.clear();
    if (!d) return;
    for (const [k, v] of Object.entries(d.murrain ?? {})) this.murrain.set(Number(k), v);
    for (const [k, v] of Object.entries(d.fine ?? {})) this.fine.set(Number(k), v);
    this.seeded = true;
    this.month = d.month ?? -1;
    for (const [k, v] of Object.entries(d.rel ?? {})) this.rel.set(k, v);
    this.wars = d.wars ?? [];
    this.news = d.news ?? [];
    this.nWar = this.wars.length;
  }
}
