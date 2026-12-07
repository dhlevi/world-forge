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
 * Saved: the relations changed and the wars in play, and the news of late. The harvests are worked out
 * again from the weather, and are not saved.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { weatherAt } from '@worldforge/core/weather/weather';
import { START_DAY_OF_YEAR } from './calendar';
import { cap } from '../util';
import type { AnimalGroup, RealmNode, RealmsInfo } from '../worker/protocol';
import type { PlaySession } from './session';

const DAY = 86400, YEAR_D = 365, MONTH_D = 30;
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
/** The game's day of the harvest (from the first day of the game, modulo the year): late August in the north, early March in the south. */
const HARVEST_N = (240 - START_DAY_OF_YEAR + YEAR_D) % YEAR_D, HARVEST_S = (60 - START_DAY_OF_YEAR + YEAR_D) % YEAR_D;
/** The growing season before the harvest (days), sampled every so many days. */
const GROW_D = 150, SAMPLE_D = 3;
/** How far the harvest falls from a summer too dry or too wet (by the log of its rain against the usual) or too cold. */
const RAIN_HURT = 0.9, RAIN_EASE = 0.15, COLD_HURT = 0.12, HEAT_HURT = 0.06;
export const HARVEST_LO = 0.45, HARVEST_HI = 1.25;
/** A month at war thins a realm's coin by so much (to no less than 0.6 of its silver); a month at peace makes it good by so much; told when it falls below 0.9. */
export const DEBASE_MONTH = 0.006, RESTORE_MONTH = 0.003, FINE_LEAST = 0.6, FINE_TOLD = 0.9;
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
  private nWar = 0;
  /** Whether the realms' wars were taken from the seed yet (a new game), or from a save. */
  private seeded = false;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  private load(): void {
    if (this.asked || !this.s.world.realms) return;
    this.asked = true;
    void this.s.world.realms().then((r) => this.setRealms(r)).catch(() => {});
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
    const name = (id: number) => this.byId.get(id)?.name ?? 'a realm';
    // Wars end.
    for (const w of [...this.wars]) {
      const months = (now - w.since) / (MONTH_D * DAY);
      if (months < WAR_LEAST_M) continue;
      if (this.rnd(`end#${w.id}#${mo}`) >= END_BASE + END_RISE * months) continue;
      this.wars.splice(this.wars.indexOf(w), 1);
      for (const a of w.a) for (const d of w.d) this.rel.set(pairKey(a, d), { kind: 'truce', since: now });
      const sides = [...w.a, ...w.d];
      this.say(`Peace: ${w.name} is over. ${cap(name(w.a[0]))} and ${name(w.d[0])} have made a truce.`, sides, sides.includes(here));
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
    for (const a of info.realms) for (const bId of a.nb) {
      if (bId <= a.id) continue;
      const b = this.byId.get(bId);
      if (!b) continue;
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
        .filter((x) => x !== att.id && this.kind(x, att.id) !== 'alliance' && this.rnd(`ally#${x}#${att.id}#${mo}`) < ALLY_JOINS);
      const w: WarState = { id: `w${++this.nWar}-${mo}`, name: `the war of ${att.name} against ${def.name}`, a: [att.id], d: [def.id, ...allies], since: now };
      this.wars.push(w);
      const sides = [...w.a, ...w.d];
      this.say(`War! ${cap(att.name)} has gone to war with ${def.name}${allies.length ? `, and ${allies.map(name).join(' and ')} ${allies.length > 1 ? 'stand' : 'stands'} with ${def.name}` : ''}.`, sides, sides.includes(here));
    }
  }

  /** The game day of the harvest for a realm, the latest on or before a day. */
  private harvestDay(r: RealmNode, day: number): number {
    const hd = r.lat >= 0 ? HARVEST_N : HARVEST_S;
    return day - ((((day - hd) % YEAR_D) + YEAR_D) % YEAR_D);
  }

  /** The rain (mm, summed over the samples) and mean warmth of a realm's growing season ending on a day. */
  private season(r: RealmNode, end: number): { rain: number; temp: number } {
    const seed = hashString(`weather|${this.s.o.settings.seed}`), place = { lon: r.lon, lat: r.lat, ...r.clim }, clock = { startDoy: START_DAY_OF_YEAR };
    let rain = 0, temp = 0, n = 0;
    for (let d = end - GROW_D; d < end; d += SAMPLE_D) {
      // Morning, noon and evening of the day, for its rain.
      for (const h of [6, 12, 18]) {
        const w = weatherAt(seed, place, clock, d * 24 + h);
        rain += w.rainMm;
        if (h === 12) {
          temp += w.tempC;
          n++;
        }
      }
    }
    return { rain, temp: temp / Math.max(1, n) };
  }

  /**
   * How a realm's last harvest went (1 a usual one, from 0.45 to 1.25): its growing season's rain and
   * warmth against the same months a year before and after.
   */
  harvest(id: number): number {
    const r = this.realm(id);
    if (!r) return 1;
    const day = this.harvestDay(r, Math.floor(this.g.time / DAY));
    const had = this.harvests.get(id);
    if (had && had.day === day) return had.h;
    const h = this.harvestOf(r, day);
    this.harvests.set(id, { day, h });
    return h;
  }

  /** A harvest from the weather of its season, against the seasons about it. */
  harvestOf(r: RealmNode, day: number): number {
    const now = this.season(r, day);
    const base = [this.season(r, day - YEAR_D), this.season(r, day + YEAR_D)];
    const baseRain = (base[0].rain + base[1].rain) / 2, baseTemp = (base[0].temp + base[1].temp) / 2;
    const wet = Math.log(Math.max(1, now.rain + 5) / Math.max(1, baseRain + 5)), dT = now.temp - baseTemp;
    let h = 1.08 - RAIN_HURT * Math.max(0, Math.abs(wet) - RAIN_EASE) - COLD_HURT * Math.max(0, -dT - 0.8) - HEAT_HURT * Math.max(0, dT - 2);
    if (Math.abs(wet) < 0.08 && Math.abs(dT) < 0.6) h += 0.12;
    return Math.round(Math.min(HARVEST_HI, Math.max(HARVEST_LO, h)) * 100) / 100;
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
    // The harvest in the wanderer's realm, told when it comes in.
    const here = this.hereRealm(), r = here >= 0 ? this.byId.get(here) : undefined;
    if (r) {
      const hd = this.harvestDay(r, day);
      const had = this.harvests.get(here);
      if (!had || had.day !== hd) {
        const h = this.harvest(here);
        if (had && hd === day && (h < 0.85 || h > 1.12)) this.say(`The harvest is in: in ${r.name} it ${Realms.harvestWord(h)}.${h < 0.65 ? ' Bread will be dear this year, and folk will go hungry.' : h > 1.12 ? ' Bread will be cheap.' : ''}`, [here], true);
      }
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
