/**
 * The seedier side of the towns in play (backlog N5; docs/design/npcs.md, The seedier side): shown
 * only where the game includes it (game/content.ts, `seedy`), and all of it behind closed doors.
 *
 * - **Where:** the taverns and inns with a back room for dice or rooms upstairs, and the gaming
 *   dens and bawdy houses of their own (worker/vice.ts), added to a town's places while the game
 *   includes them (`places`).
 * - **Dice** (game/town/dice-table.ts, screens/dice.ts): Three Bones for coin. A gaming den gives
 *   credit; what is borrowed is a debt to the house, due in a week, growing when late. Men of the
 *   house come to collect it in that town (game/events.ts, `collector`), and a debt left long
 *   enough is told to the watch (world/law.ts, a debt unpaid).
 * - **Company:** an evening or a night with a companion of the house, told in a single discreet
 *   line; it lifts the spirits (more for one drawn to their company: game/town/attraction.ts) and a night
 *   is a night's sleep. There are risks: a purse lifted, a quarrel, a cold or the flux caught.
 * - **The house hears things:** asked for gossip, it knows more of where people live than a
 *   tapster, and has a piece of the town's talk.
 * - **Raids:** where dicing and such houses are against the town's laws, the watch comes now and
 *   then; one caught pays a fine (or days in the cells), unless they slip out the back (Sneak).
 * - **Luck:** the luck gauge (actors/components/traits.ts) is spent trusting to luck at the dice,
 *   and drifts back to its rest a few points a day.
 *
 * Saved with the game (`vice`): the debts, the houses that have barred the wanderer, and when luck
 * was last brought up to date. Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { check, DC } from '../../actors/checks';
import { Mood, moneyText, Traits, type Moodlet } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { Illness } from '../../actors/illness';
import { Law } from '../../world/law';
import { gossipFor } from './gossip';
import type { PlaySession } from '../session';
import type { SiteInfo, SitePlace, ViceKind } from '../../worker/protocol';
import { DAY } from '../../util';

/** A debt to a house (copper), and where and when it was run up. */
export interface Debt {
  placeId: string;
  placeName: string;
  siteId: string;
  siteName: string;
  owed: number;
  /** When first borrowed, and when due (game seconds). */
  since: number;
  due: number;
  /** Times the house has added its interest, men sent to collect, and whether it has gone to the watch. */
  grown: number;
  chased: number;
  told?: boolean;
}

export interface ViceData {
  debts: Debt[];
  /** Houses that have barred the wanderer, until when. */
  barred: Record<string, number>;
  /** When the luck gauge was last brought up to date. */
  luckAt?: number;
}

/** Days before a debt is due; what is added when it is late, and each week after; days late before the house goes to the watch. */
export const DUE_DAYS = 7, LATE_FIRST = 0.2, LATE_WEEKLY = 0.1, TOLD_DAYS = 21;
/** What a house lends at most: a low gaming den, and a fine one. */
const CREDIT = { low: 40, fine: 150 };
/** What company costs (copper), by place, before the town's wages; a night is so many times an evening. */
const COMPANY = { tavern: 8, inn: 12, low: 15, fine: 40 }, NIGHT_TIMES = 2.5;
/** Luck spent trusting to it, and won back a day. */
export const LUCK_SPENT = 6, LUCK_DAILY = 4;

export class Vice {
  private debts: Debt[] = [];
  private barred = new Map<string, number>();
  private luckAt = -1;

  constructor(private readonly s: PlaySession) {}

  /** Whether the game includes the seedier side. */
  get on(): boolean {
    return this.s.state.content.seedy;
  }

  // ---- Where ---------------------------------------------------------------------------------------

  /** A town's places, with its gaming dens and bawdy houses while the game includes them. */
  places(site: SiteInfo): SitePlace[] {
    return this.on && site.vice?.houses.length ? [...site.places, ...site.vice.houses] : site.places;
  }

  /** A town as shown: its places with its houses (the city view). */
  view(site: SiteInfo): SiteInfo {
    return this.on && site.vice?.houses.length ? { ...site, places: this.places(site) } : site;
  }

  /** What a place offers of the seedier side (none while the game leaves it out). */
  offers(site: SiteInfo, p: SitePlace): ViceKind[] {
    if (!this.on) return [];
    if (p.kind === 'den') return p.role === 'gaming' ? ['dice'] : ['company'];
    return site.vice?.at[p.id] ?? [];
  }

  /** Whether a house has barred the wanderer now, and until when. */
  barredUntil(placeId: string): number | null {
    const t = this.barred.get(placeId);
    return t !== undefined && t > this.s.game.time ? t : null;
  }

  bar(placeId: string, days: number): void {
    this.barred.set(placeId, this.s.game.time + days * DAY);
  }

  // ---- Luck ----------------------------------------------------------------------------------------

  /** The wanderer's luck now (0 to 100), drifted back toward its rest since last asked. */
  luck(): number {
    const t = this.s.player?.get(Traits), now = this.s.game.time;
    if (!t) return 50;
    if (this.luckAt >= 0 && now > this.luckAt) {
      const step = ((now - this.luckAt) / DAY) * LUCK_DAILY, d = t.d.luckRest - t.d.luck;
      t.d.luck = Math.abs(d) <= step ? t.d.luckRest : t.d.luck + Math.sign(d) * step;
    }
    this.luckAt = now;
    return t.d.luck;
  }

  /** Luck spent (or, negative, gained). */
  spendLuck(n: number): void {
    const t = this.s.player?.get(Traits);
    if (!t) return;
    this.luck();
    t.d.luck = Math.max(0, Math.min(100, t.d.luck - n));
  }

  /** The luck gauge in words, for the table. */
  luckWords(): string {
    const l = this.luck();
    return l >= 75 ? 'Fortune smiles on you' : l >= 60 ? 'Luck is with you' : l >= 40 ? 'Your luck is middling' : l >= 25 ? 'Luck is against you' : 'Your luck has run dry';
  }

  // ---- Debts ---------------------------------------------------------------------------------------

  /** What a house will still lend (0 where it gives no credit: only gaming dens do; none while a debt to it is late, or the game leaves it out). */
  credit(p: SitePlace): number {
    if (!this.on || p.kind !== 'den' || p.role !== 'gaming') return 0;
    this.grow();
    const d = this.debts.find((x) => x.placeId === p.id);
    if (d && d.due < this.s.game.time) return 0;
    return Math.max(0, (p.fine ? CREDIT.fine : CREDIT.low) - (d?.owed ?? 0));
  }

  /** Borrows from a house. */
  borrow(p: SitePlace, site: SiteInfo, n: number): void {
    const now = this.s.game.time;
    let d = this.debts.find((x) => x.placeId === p.id);
    if (!d) {
      d = { placeId: p.id, placeName: p.name, siteId: site.id, siteName: site.name, owed: 0, since: now, due: now + DUE_DAYS * DAY, grown: 0, chased: 0 };
      this.debts.push(d);
    }
    d.owed += n;
    this.s.player?.get(Inventory)?.earn(n);
  }

  /** The debts, brought up to date (late ones grown, and told to the watch when long late). */
  owed(): readonly Debt[] {
    this.grow();
    return this.debts;
  }

  /** The debt owed to a house, if any. */
  debtTo(placeId: string): Debt | undefined {
    this.grow();
    return this.debts.find((d) => d.placeId === placeId);
  }

  /** A debt overdue in a town (for the men who come to collect it), while the game includes the seedier side. */
  overdueIn(siteId: string): Debt | undefined {
    if (!this.on) return undefined;
    this.grow();
    return this.debts.find((d) => d.siteId === siteId && d.due < this.s.game.time);
  }

  /** Pays what can be paid of a debt; returns what was paid. */
  pay(placeId: string): number {
    const d = this.debtTo(placeId), inv = this.s.player?.get(Inventory);
    if (!d || !inv) return 0;
    const paid = Math.min(d.owed, inv.money());
    if (paid <= 0 || !inv.pay(paid)) return 0;
    d.owed -= paid;
    if (d.owed <= 0) this.debts = this.debts.filter((x) => x !== d);
    return paid;
  }

  /** More time to pay (the collectors talked round). */
  extend(placeId: string, days: number): void {
    const d = this.debtTo(placeId);
    if (d) d.due = Math.max(d.due, this.s.game.time) + days * DAY;
  }

  /** Late debts grow: a fifth when first late, a tenth more each week; three weeks late, the house tells the watch. */
  private grow(): void {
    const now = this.s.game.time;
    for (const d of this.debts) {
      if (now <= d.due) continue;
      const weeks = 1 + Math.floor((now - d.due) / (7 * DAY));
      while (d.grown < weeks) {
        d.owed = Math.ceil(d.owed * (1 + (d.grown === 0 ? LATE_FIRST : LATE_WEEKLY)));
        d.grown++;
      }
      if (!d.told && now - d.due >= TOLD_DAYS * DAY && this.on) {
        d.told = true;
        this.s.law.crime({ id: d.siteId, name: d.siteName }, 'debt', d.placeName, 1, now, d.owed);
      }
    }
  }

  // ---- Company -------------------------------------------------------------------------------------

  /** What company costs here (copper): an evening, or the night. */
  companyPrice(p: SitePlace, night: boolean): number {
    const base = p.kind === 'den' ? (p.fine ? COMPANY.fine : COMPANY.low) : p.kind === 'inn' ? COMPANY.inn : COMPANY.tavern;
    const m = this.s.markets.here(), lab = m ? this.s.markets.labour(m) : 1;
    return Math.max(1, Math.round(base * lab * (night ? NIGHT_TIMES : 1)));
  }

  /** Who the wanderer's company is: by their tastes where the game includes attraction (game/town/attraction.ts). */
  companion(): { word: string; talk: boolean; pull: number } {
    const at = this.s.attraction, t = at.on ? at.wandererTastes() : null;
    if (!t) return { word: 'a companion of the house', talk: false, pull: 0 };
    if (t.drawnTo === 'none') return { word: 'a companion of the house', talk: true, pull: 0 };
    const woman = t.drawnTo === 'women' || (t.drawnTo === 'both' && this.s.game.dice.random() < 0.5);
    return { word: woman ? 'a woman of the house' : 'a man of the house', talk: false, pull: 1 };
  }

  /** An evening (or a night) in company: the line told, the mood, and the risks. Returns the lines to show, or null if it could not be paid. */
  company(site: SiteInfo, p: SitePlace, night: boolean): string[] | null {
    const a = this.s.player, inv = a?.get(Inventory), g = this.s.game, now = g.time;
    if (!a || !inv || !inv.pay(this.companyPrice(p, night))) return null;
    const c = this.companion(), lines: string[] = [];
    const raided = this.raidRoll(site, p, night ? 8 : 3);
    if (raided) return [`You are shown upstairs, but have hardly sat down when there is a hammering at the door below.`, ...this.raid(site, p)];
    if (c.talk) lines.push(night ? `You pass the night in talk and wine with ${c.word}, and sleep at last in a soft bed.` : `You pass the evening in talk and wine with ${c.word}; it is pleasant company, and asks nothing more of you.`);
    else lines.push(night ? `You spend the night with ${c.word}, and sleep late in a soft bed. What passes between you stays behind the door.` : `You spend the evening with ${c.word}. What passes between you stays behind the door.`);
    if (!c.talk) this.s.marriage.strays();
    const value = (c.talk ? 2 : 3 + c.pull) + (p.fine ? 1 : 0);
    this.mood({ id: 'company', text: c.talk ? 'An evening of good company' : 'A night in company', value, until: now + (night ? 2 : 1) * DAY });
    if (night) {
      const wake = Math.floor(now / DAY) * DAY + 8 * 3600;
      this.s.body.sleep(Math.max(6, Math.round(((wake > now + 6 * 3600 ? wake : wake + DAY) - now) / 3600)), 1);
    } else this.s.advance(3 * 3600);
    lines.push(...this.risks(p));
    return lines;
  }

  /** What may go wrong in such a house: a purse lifted, a quarrel, a cold or the flux. */
  private risks(p: SitePlace): string[] {
    const a = this.s.player, inv = a?.get(Inventory), g = this.s.game, now = g.time, out: string[] = [];
    const r = mulberry32(hashString(`${this.s.o.settings.seed}#vice#${p.id}#${Math.floor(now / 600)}`));
    const low = !p.fine;
    if (inv && r() < (p.kind === 'den' ? (low ? 0.1 : 0.02) : 0.06) && inv.money() > 0) {
      const lost = Math.max(1, Math.round(inv.money() * (0.25 + r() * 0.25)));
      if (inv.pay(lost)) out.push(`Later, you find your purse lighter by ${moneyText(lost)}.`);
    }
    if (r() < 0.05) {
      this.mood({ id: 'quarrel', text: 'A quarrel in a bawdy house', value: -3, until: now + DAY });
      out.push('On the stair, a jealous patron picks a quarrel with you, and you leave in poor temper.');
    }
    const ill = a?.get(Illness);
    // Caught, it shows days later, as any illness does (actors/illness.ts).
    if (ill && !ill.expose('cold', 0.12, 'close company', now, r()) && low) ill.expose('flux', 0.04, 'a house of low repute', now, r());
    return out.filter(Boolean);
  }

  /** What the house has heard: where someone sought is to be found (better than a tapster knows it), or a piece of the town's talk. */
  gossip(site: SiteInfo, p: SitePlace): string {
    this.s.advance(20 * 60);
    const sought = this.s.whereabouts.soughtIn(site.id)[0];
    if (sought) return this.s.whereabouts.askAt(p, sought, 0.95, 'The house').said;
    const talk = gossipFor(this.s, site);
    const pick = talk.length ? talk[hashString(`${p.id}#${Math.floor(this.s.game.time / DAY)}`) % talk.length] : null;
    return pick ? `Over a cup, you are told the talk of the house: ${pick.text}` : 'The house has heard nothing of note this week.';
  }

  // ---- Raids ---------------------------------------------------------------------------------------

  /**
   * The chance of the watch coming in so many hours: by the town's watch and the harshness of its
   * law; much less where crime is high (the watch is paid to look away), more where it is low; less
   * in a tavern's back room than in a house of its own.
   */
  raidChance(site: SiteInfo, p: SitePlace, hours: number): number {
    const v = site.vice;
    if (!v || !this.on) return 0;
    const watch = Math.max(0.5, Math.min(2, v.watch / 3));
    const crime = v.crime > 70 ? 0.3 : v.crime < 35 ? 1.6 : 1;
    const where = p.kind === 'den' ? (p.fine ? 0.4 : 1) : 0.5;
    const perHour = 0.012 * watch * crime * where * this.s.justice.harshness();
    return 1 - Math.pow(1 - perHour, hours);
  }

  /** Whether the watch comes in now, in so many hours here. */
  raidRoll(site: SiteInfo, p: SitePlace, hours: number): boolean {
    return this.s.game.dice.random() < this.raidChance(site, p, hours);
  }

  /** The watch comes in: slipping out the back (Sneak), or a fine (or days in the cells for what cannot be paid). */
  raid(site: SiteInfo, p: SitePlace): string[] {
    const a = this.s.player, inv = a?.get(Inventory), g = this.s.game, now = g.time;
    if (!a || !inv) return [];
    const out = [`The watch! Men of ${site.name}'s watch come in at the door of ${p.name}.`];
    const r = check(a, 'sneak', { difficulty: DC.routine, now });
    if (r.ok) {
      out.push('You are out of the back door and away down the alley before anyone thinks to stop you.');
      this.s.advance(10 * 60);
      return out;
    }
    const place = { id: site.id, name: site.name };
    const fine = Math.round((p.kind === 'den' ? 20 : 10) * this.s.justice.harshness());
    const paid = Law.pay(fine, inv.money());
    inv.pay(paid.paid);
    this.s.law.deed(place, p.role === 'bawdy' ? 'taken by the watch in a bawdy house' : 'taken by the watch at the dice', -3, now);
    this.s.reputation.deed('criminal', 1, 3, this.s.reputation.scopeOf(site.id));
    this.mood({ id: 'raided', text: 'Taken by the watch', value: -3, until: now + 2 * DAY });
    out.push(paid.days ? `You are taken before the magistrate and fined ${fine} copper; you can pay only ${paid.paid}, and spend ${paid.days} day${paid.days === 1 ? '' : 's'} in the cells for the rest.` : `You are taken before the magistrate and fined ${fine} copper, and pay it.`);
    this.s.advance(3600);
    if (paid.days && this.s.justice.jail(paid.days)) out.push('At last you are let out, and told to keep better company.');
    return out;
  }

  private mood(m: Moodlet): void {
    this.s.player?.get(Mood)?.add(m);
  }

  // ---- Saving --------------------------------------------------------------------------------------

  export(): ViceData {
    return { debts: this.debts.map((d) => ({ ...d })), barred: Object.fromEntries(this.barred), ...(this.luckAt >= 0 ? { luckAt: this.luckAt } : {}) };
  }

  import(d: ViceData | undefined): void {
    this.debts = (d?.debts ?? []).filter((x) => x && typeof x.placeId === 'string' && Number.isFinite(x.owed)).map((x) => ({ ...x }));
    this.barred = new Map(Object.entries(d?.barred ?? {}).filter(([, t]) => Number.isFinite(t)));
    this.luckAt = d?.luckAt ?? -1;
  }
}
