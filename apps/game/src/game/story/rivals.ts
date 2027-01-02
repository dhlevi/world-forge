/**
 * Others in the trade (docs/design/quests.md, Rivals; rules/rivals.ts): what the adventurers about are at, day by day, and what has passed
 * between them and the wanderer. They are reckoned with, not walked about the world: each has a name, a job in hand, a place they are
 * gone to and a day they will be back; and they are set down as people only where the wanderer meets them (game/events/rivals.ts).
 *
 * - **The same boards.** Some of a town's notices are taken up by one of them, and some are **open to all comers**, for a quarter more,
 *   to whoever brings them in first. A notice that is not open, once the wanderer has taken it, is the wanderer's.
 * - **Their work** ends one of three ways, by their skill and what it asks: done; come back without; or not come back. One who has not
 *   come back lies hurt where they went for some days, to be found alive; after that, what is left of them.
 * - **They remember** the wanderer (world/opinions.ts), and those crossed bear a grudge.
 * - **Told of** on the boards, in talk, and in the journal ("Others in the trade").
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { CULTURES } from '@worldforge/core/names/cultures';
import { objectId } from '@worldforge/core/local/tiles';
import { background } from '../../app/errors';
import { moneyText } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { makeItem, type Item } from '../../actors/items/item';
import { ABOUT_KM, ABOUT_LEAST, ABOUT_MOST, BENTS, EMPTY_D, endOf, FAR_KM, FOUND_M, LIES_D, MANNERS, MENDS_D, OPEN, OPEN_PAYS, rivalOf, SEATS, TAKEN, TAKES_D, WAGER, type End, type Rival, type Work } from '../../rules/rivals';
import { bearing, cap, compassWord, kmBetween, DAY } from '../../util';
import { lookFor } from '../../worker/people';
import type { MarketNode, PlacedPerson, SiteInfo } from '../../worker/protocol';
import type { Quest } from '../quests/model';
import { TEMPLATE_BY_ID } from '../quests/templates';
import type { PlaySession } from '../session';

const WEEK = 7 * DAY;

interface Place {
  id?: string;
  lon: number;
  lat: number;
  name: string;
}
/** A job of the boards that one of them is after. */
export interface Job {
  q: string;
  title: string;
  work: Work;
  pay: number;
  site: Omit<Place, 'id'> & { id: string };
  at: Place;
  who: string;
  /** Open to all comers; the wanderer is after it too; and what is staked on it between them (copper). */
  open?: boolean;
  mine?: boolean;
  wager?: number;
  start: number;
  end: number;
  how: End;
  state: 'set' | 'on' | 'over';
  /** Sent off on a false trail by the wanderer: whether they have found it out. */
  misled?: boolean;
  /** Work of the wanderer's own posting (game/story/contracts.ts); and whether they mean to keep what they were given to carry. */
  hired?: boolean;
  keeps?: boolean;
  /** After a great foe (game/story/menaces.ts). */
  menace?: string;
  /** Come on at the place itself, by the wanderer. */
  seen?: boolean;
}
export interface Known {
  gen: number;
  /** The people they are of. */
  ci: number;
  met?: number;
  heard?: boolean;
  /** Laid up, or dead and not yet followed, till then. */
  until?: number;
  /** Gone and not come back: where they lie, since when, and till when they live. */
  lost?: Place & { t: number; dies: number; title: string; told?: boolean };
  grudge?: boolean;
  /** The worth of what they went off with, that was the wanderer's (copper). */
  owes?: number;
  /** Jobs they have brought in before the wanderer, and the wanderer before them. */
  won?: number;
  beaten?: number;
}
export interface RivalsData {
  by: Record<string, Known>;
  jobs: Job[];
  /** What has been done of late, to be talked of. */
  tales: { t: number; lon: number; lat: number; who: string; name: string; how: End | 'dead' | 'saved'; title: string; site: string }[];
}

const seatOf = (key: string): [string, number] => {
  const i = key.lastIndexOf('#');
  return [key.slice(0, i), Number(key.slice(i + 1))];
};
const pron = (x: Pick<Rival, 'female'>): string => (x.female ? 'she' : 'he');

export class Rivals {
  d: RivalsData = { by: {}, jobs: [], tales: [] };

  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private get seed(): string {
    return this.s.o.settings.seed;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }

  // ---- Who they are -----------------------------------------------------------------------------------

  rec(key: string): Known {
    return (this.d.by[key] ??= { gen: 0, ci: this.s.townCulture() ?? 0 });
  }
  one(key: string): Rival {
    const [home, k] = seatOf(key), x = this.rec(key);
    return rivalOf(this.seed, home, k, x.gen, x.ci);
  }
  /** By their id as a person. */
  keyOf(id: string): string | null {
    const m = /^adv:(.+):(\d+):\d+$/.exec(id);
    return m ? `${m[1]}#${m[2]}` : null;
  }
  /** "Hild, called the Kestrel". */
  called(key: string): string {
    const x = this.one(key);
    return `${x.name}, called ${x.by}`;
  }
  regard(key: string): number {
    return this.s.people.opinions.of(this.one(key).id, this.now);
  }
  thinks(key: string, why: string, v: number): void {
    const x = this.one(key);
    this.s.people.opinions.add(x.id, x.name, why, v, this.now, 60, false);
  }
  /** Those who work about a place, the nearest first (the towns' and the cities'; from farther off where there are few). */
  about(lon: number, lat: number): { key: string; km: number; home: MarketNode }[] {
    const near = (this.s.markets.nodes ?? []).filter((m) => SEATS[m.tier] && !m.mine).map((m) => ({ m, km: kmBetween(lon, lat, m.lon, m.lat) })).filter((x) => x.km <= FAR_KM).sort((a, b) => a.km - b.km);
    const out: { key: string; km: number; home: MarketNode }[] = [];
    for (const { m, km } of near) {
      if (out.length >= ABOUT_MOST || (km > ABOUT_KM && out.length >= ABOUT_LEAST)) break;
      for (let k = 0; k < SEATS[m.tier] && out.length < ABOUT_MOST; k++) out.push({ key: `${m.id}#${k}`, km, home: m });
    }
    return out;
  }
  /** Whether one is up and about: alive, well, not lost, and not of the wanderer's own company. */
  able(key: string): boolean {
    const x = this.rec(key);
    return (x.until ?? 0) <= this.now && !x.lost && !this.s.company.has(this.one(key).id);
  }
  jobOf(key: string): Job | undefined {
    return this.d.jobs.find((j) => j.who === key && j.state !== 'over');
  }
  homeOf(key: string): MarketNode | undefined {
    return this.s.markets.at(seatOf(key)[0]);
  }

  /** One of them as a person, to be met. */
  person(key: string): PlacedPerson {
    const x = this.one(key), ci = this.rec(key).ci, g = this.s.game, here = { x: g.px, y: g.py, z: null }, home = this.homeOf(key);
    return {
      id: x.id, name: x.name, given: x.given, female: x.female, age: x.age, culture: ci, people: CULTURES[ci]?.people ?? 'the folk', trade: BENTS[x.bent].trade, role: 'head', traits: ['Brave'], skill: x.skill,
      means: 'middling', household: `the company of ${x.name}`, homeId: x.id, homeName: home?.name, ties: [], template: 'craft', day: 0,
      plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: null }], home: here, at: null, facing: 's',
      look: lookFor(this.seed, ci, { female: x.female, age: x.age }, 'rough', mulberry32(hashString(`${this.seed}#looks#${x.id}`))),
    };
  }

  // ---- The boards -------------------------------------------------------------------------------------

  /** What a notice's work is to them, if it is any of theirs. */
  static workOf(q: Quest): Work | null {
    const t = TEMPLATE_BY_ID.get(q.template), k = t?.beats.find((b) => b.id === t.start)?.tasks[0];
    if (!t || !k || t.urgent || t.menace || t.faction || t.rogue) return null;
    if (k.type === 'rescue' || (k.type === 'sabotage' && k.spot)) return 'clear';
    if (k.type === 'defeat') return k.at || k.waitsAt ? 'clear' : 'hunt';
    if (k.type === 'explore' || k.type === 'investigate') return 'look';
    return k.type === 'deliver' && !/^sea_/.test(t.id) ? 'carry' : null;
  }

  /** Where a job takes one: the lair it is about, or the town it is bound for; else some way off along the road to the next town. */
  private placeOf(q: Quest, site: Place, r: () => number): Place {
    const l = Object.values(q.roles).find((x) => (x?.kind === 'lair' || x?.kind === 'site') && x.lon !== undefined && x.lat !== undefined && x.z === undefined && x.id !== site.name);
    if (l && kmBetween(site.lon, site.lat, l.lon!, l.lat!) > 0.5) return { lon: l.lon!, lat: l.lat!, name: l.name, ...(l.kind === 'lair' ? { id: l.placeId ?? l.id } : {}) };
    const to = this.s.quests.countryOf((site as Job['site']).id)?.towns[0], f = to ? Math.min(0.4, (2 + r() * 3) / Math.max(5, to.km)) : 0;
    return to ? { lon: site.lon + (to.lon - site.lon) * f, lat: site.lat + (to.lat - site.lat) * f, name: `the country toward ${to.name}` } : { lon: site.lon, lat: site.lat + 0.03, name: `the country north of ${site.name}` };
  }

  /**
   * A town's notices of the week, as they are put up: some of them go to others in the trade, and some are open to all (their pay
   * raised). Never more than half of them taken, so that there is something for the wanderer. The same each time it is asked.
   */
  post(site: SiteInfo, list: Quest[]): void {
    const now = this.now, week0 = Math.floor(now / WEEK) * WEEK, about = this.about(site.lon, site.lat);
    if (!about.length) return;
    let gone = this.d.jobs.filter((j) => j.site.id === site.id && !j.open && j.start >= week0).length;
    for (const q of list) {
      const work = Rivals.workOf(q), r = mulberry32(hashString(`${this.seed}#${q.id}#trade#${Math.floor(week0 / WEEK)}`)), roll = r();
      if (!work || q.state !== 'offered') continue;
      const open = work !== 'carry' && roll < OPEN, was = this.job(q.id);
      if (was?.open) q.reward.copper = Math.round(q.reward.copper * OPEN_PAYS);
      if (was || (!open && (roll > OPEN + TAKEN || gone >= Math.floor(list.length / 2)))) continue;
      const who = about.filter((a) => {
        if (this.d.by[a.key] === undefined) this.d.by[a.key] = { gen: 0, ci: site.cultureIndex ?? this.s.townCulture() ?? 0 };
        return this.able(a.key) && !this.jobOf(a.key) && BENTS[this.one(a.key).bent].does.includes(work);
      });
      const x = who[Math.floor(r() * Math.min(3, who.length))];
      if (!x) continue;
      // (An open one, they set out for not at once: there is a race to be had.)
      const start = Math.max(week0 + (0.5 + r() * 5) * DAY, open ? now + (0.4 + r()) * DAY : 0), at = { lon: site.lon, lat: site.lat, name: site.name, id: site.id };
      const [a, b] = TAKES_D[work], one = this.one(x.key), pay = open ? Math.round(q.reward.copper * OPEN_PAYS) : q.reward.copper;
      this.d.jobs.push({ q: q.id, title: q.title, work, pay, site: at, at: this.placeOf(q, at, r), who: x.key, ...(open ? { open } : {}), start, end: start + (a + r() * b) * DAY, how: endOf(one, work, pay, r), state: 'set' });
      if (open) q.reward.copper = pay;
      else gone++;
    }
    this.tick(now);
  }
  job(id: string): Job | undefined {
    return this.d.jobs.find((j) => j.q === id);
  }

  /** What is written under a notice by now, and whether it is still to be had. */
  board(q: Quest): { line: string; gone: boolean } | null {
    const j = this.job(q.id);
    if (!j) return null;
    const x = this.rec(j.who), who = this.called(j.who), he = pron(this.one(j.who)), ago = (t: number) => {
      const n = Math.floor((this.now - t) / DAY);
      return n < 1 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
    };
    x.heard = true;
    const open = j.menace ? 'Anyone may go after it. ' : j.open ? 'Open to all comers: it pays a quarter more, to whoever brings it in first. ' : '';
    if (j.state === 'set') return j.open ? { line: `${open}${cap(who)}, means to try for it.`, gone: false } : null;
    if (j.state === 'on') return { line: `${open}${j.open ? `${cap(who)}, set out after it ${ago(j.start)}.` : `Taken up ${ago(j.start)}, by ${who}.`}`, gone: !j.open };
    if (j.how === 'done') return { line: `Struck through: ${who}, has seen to it.`, gone: true };
    if (j.how === 'lost') {
      if (x.lost) x.lost.told = true;
      return { line: `${open}${cap(who)}, went after it ${ago(j.start)}, and has not been seen since. It is still to be had.`, gone: false };
    }
    return { line: `${open}${cap(who)}, went after it, and came back without it, and will not say why. ${cap(he)} limps. It is still to be had.`, gone: false };
  }
  /** Who else is after work in hand, as far as the wanderer knows. */
  race(q: Quest): string | null {
    const j = this.job(q.id);
    return j?.mine && q.state === 'active' ? `${j.menace ? 'Anyone may go after it' : 'Open to all comers'}: ${this.called(j.who)}, is after it too${j.wager ? `, and there is ${moneyText(j.wager)} on it between you` : ''}. Whoever brings it in first is paid.` : null;
  }
  whyNot(q: Quest): string | null {
    const b = this.board(q);
    return b?.gone ? 'Someone else has that work.' : null;
  }
  /** Taken up by the wanderer: theirs alone, or a race. */
  took(q: Quest): void {
    const j = this.job(q.id);
    if (!j || j.state === 'over') return;
    if (j.open) j.mine = true;
    else this.drop(j);
  }
  /** One of them gives a job up. */
  drop(j: Job): void {
    this.d.jobs = this.d.jobs.filter((x) => x !== j);
  }

  // ---- As the days go ---------------------------------------------------------------------------------

  tick(now: number): void {
    const s = this.s, here = s.justice.settlement(), dead = s.people.dead;
    // Killed, by whoever it was: their place is empty a while.
    for (const [key, x] of Object.entries(this.d.by)) if (!x.lost && (x.until ?? 0) <= now && dead.has(this.one(key).id)) this.dies(key, null);
    for (const j of [...this.d.jobs]) {
      if (j.state === 'over') {
        // (Told, or long past.)
        const q = j.mine ? s.quests.list.find((x) => x.id === j.q) : undefined;
        if (q?.state === 'active' && j.how === 'done' && here) this.beatenTo(j, q);
        if (now - j.end > 21 * DAY && q?.state !== 'active') this.drop(j);
        continue;
      }
      if (!this.able(j.who)) {
        this.drop(j);
        continue;
      }
      const q = j.mine ? s.quests.list.find((x) => x.id === j.q) : undefined;
      if (j.mine && q?.state !== 'active') {
        if (q?.state === 'done') this.bested(j);
        this.drop(j);
        continue;
      }
      if (j.state === 'set' && now >= j.start) {
        j.state = 'on';
        if (j.open && here?.id === j.site.id) s.game.say(`${cap(this.called(j.who))}, has set out after "${j.title}".`);
      }
      if (now < j.end) continue;
      this.ends(j);
      if (q && j.how === 'done' && here) this.beatenTo(j, q);
    }
    for (const [key, x] of Object.entries(this.d.by)) if (x.lost && now > x.lost.dies + 30 * DAY) this.dies(key, x.lost);
    this.d.tales = this.d.tales.filter((t) => now - t.t < 21 * DAY).slice(-20);
  }

  private tale(j: { site: Place; title: string }, key: string, how: RivalsData['tales'][number]['how'], t = this.now): void {
    this.d.tales.push({ t, lon: j.site.lon, lat: j.site.lat, who: key, name: this.called(key), how, title: j.title, site: j.site.name });
  }
  private ends(j: Job): void {
    const x = this.rec(j.who);
    j.state = 'over';
    this.tale(j, j.who, j.keeps ? 'failed' : j.how, j.end);
    // (A place cleared is cleared, whoever did it.)
    if (j.how === 'done' && j.work === 'clear' && j.at.id && !j.hired) this.s.sites.sweep(j.at.id, j.end);
    // (After a great foe: game/story/menaces.ts.)
    if (j.menace) this.s.menaces.tried(j.menace, j.who, j.how);
    if (j.how === 'failed') x.until = j.end + MENDS_D * DAY;
    if (j.how === 'lost') x.lost = { ...j.at, t: j.end, dies: j.end + LIES_D * DAY, title: j.title };
    if (j.hired) {
      this.drop(j);
      this.s.contracts.ended(j.q, j.how, !!j.keeps && j.how === 'done');
    }
    if (j.misled) {
      j.misled = undefined;
      this.thinks(j.who, 'sent me the wrong way', -25);
      x.grudge = this.one(j.who).manner !== 'fair' || undefined;
    }
  }
  /** Told, on coming to a town, that one of them has been before the wanderer. */
  private beatenTo(j: Job, q: Quest): void {
    const x = this.rec(j.who), he = pron(this.one(j.who));
    x.won = (x.won ?? 0) + 1;
    this.s.quests.close(q, 'overtaken', `${this.called(j.who)}, has brought it in before you`);
    if (j.wager) this.s.game.say(`${cap(he)} has your ${moneyText(j.wager)} too.`);
    j.mine = undefined;
  }
  /** The wanderer has brought in what one of them was after. */
  private bested(j: Job): void {
    const x = this.rec(j.who), one = this.one(j.who);
    x.beaten = (x.beaten ?? 0) + 1;
    this.thinks(j.who, 'was before me to it', one.manner === 'proud' ? -12 : one.manner === 'fair' ? 4 : -4);
    if (one.manner === 'grim' && (x.beaten ?? 0) >= 2) x.grudge = true;
    if (j.wager) {
      this.inv?.earn(j.wager * 2);
      this.s.game.say(`The stakes were left for you: ${moneyText(j.wager * 2)}. ${one.given} pays ${one.female ? 'her' : 'his'} debts.`);
    } else this.s.game.say(`You were before ${one.name} to it.`);
  }
  /** One dead: their place taken in time by someone else. */
  dies(key: string, l: Known['lost'] | null): void {
    const x = this.rec(key), j = this.jobOf(key);
    if (j) this.drop(j);
    const [lon, lat] = this.s.travel.party();
    this.tale(l ? { site: l, title: l.title } : { site: { lon, lat, name: '' }, title: '' }, key, 'dead');
    this.d.by[key] = { gen: x.gen + 1, ci: x.ci, until: this.now + (EMPTY_D + (hashString(`${this.seed}#${key}#${x.gen}`) % EMPTY_D)) * DAY };
  }

  // ---- Met ------------------------------------------------------------------------------------------

  /** Who is met next: one at work where the wanderer has come for the same; else one about, the likelier with a score to settle, or after the same work. */
  toMeet(seed: number): { key: string; there: boolean } | null {
    const j = this.atWorkNear();
    if (j && this.able(j.who)) return { key: j.who, there: true };
    const l = this.meetable(), r = mulberry32(seed);
    let k = r() * l.reduce((t, x) => t + x.w, 0);
    const x = l.find((q) => (k -= q.w) < 0);
    return x ? { key: x.key, there: false } : null;
  }
  meetable(): { key: string; w: number }[] {
    const [lon, lat] = this.s.travel.party();
    return this.about(lon, lat).filter((x) => x.km <= ABOUT_KM && this.able(x.key) && !this.s.contracts.d.list.some((c) => c.kind === 'guard' && c.who === x.key)).map(({ key }) => ({ key, w: (this.rec(key).grudge ? 3 : 1) * (this.jobOf(key)?.mine ? 3 : 1) }));
  }
  /** Each turn on the land: whether someone lost lies near, or someone is here before the wanderer. */
  turn(): void {
    const s = this.s, g = s.game;
    if (s.state.mode !== 'local' || g.z !== null || s.state.dead || this.now - this.looked < 60) return;
    this.looked = this.now;
    const key = this.lostNear(), l = key ? this.d.by[key].lost! : null;
    if (key && l) {
      if (this.now < l.dies) background(s.events.sendFor('comrade', 'wilds'), 'the game');
      else this.remains(key);
      return;
    }
    const j = this.atWorkNear();
    if (!j || j.seen || !this.able(j.who)) return;
    j.seen = true;
    background(s.events.sendFor('adventurer', 'wilds'), 'the game');
  }
  private looked = -1e9;

  // ---- Found -----------------------------------------------------------------------------------------

  /** One who did not come back, lying near where the wanderer is. */
  lostNear(): string | null {
    const [lon, lat] = this.s.travel.party();
    return Object.entries(this.d.by).find(([, x]) => x.lost && kmBetween(lon, lat, x.lost.lon, x.lost.lat) * 1000 <= FOUND_M)?.[0] ?? null;
  }
  /** One at work on what the wanderer is after, where the wanderer has come to do it. */
  atWorkNear(): Job | null {
    const [lon, lat] = this.s.travel.party();
    return this.d.jobs.find((j) => j.mine && j.state === 'on' && j.work !== 'carry' && kmBetween(lon, lat, j.at.lon, j.at.lat) * 1000 <= FOUND_M) ?? null;
  }
  /** What is left of one who died where they went: their bones, their things, and what they wrote. Whether there was room for it. */
  remains(key: string): boolean {
    const g = this.s.game, x = this.rec(key), l = x.lost;
    if (!l) return false;
    for (let r = 5; r <= 14; r++) for (let k = 0; k < 24; k++) {
      const a = (((k * 7 + r) % 24) / 24) * Math.PI * 2, tx = g.px + Math.round(Math.cos(a) * r), ty = g.py + Math.round(Math.sin(a) * r);
      if (!g.map.loaded(tx, ty) || !g.map.passableAt(tx, ty, null) || g.map.objectAt(tx, ty, null)) continue;
      g.map.setObjectAt(tx, ty, null, objectId('bones')!);
      g.ground.put(tx, ty, this.effects(key));
      const way = compassWord(bearing(tx - g.px, g.py - ty));
      g.say(`Something is lying to the ${way}. It is what is left of ${this.called(key)}, who came here after "${l.title}".`);
      x.lost = undefined;
      this.dies(key, l);
      this.s.redraw();
      return true;
    }
    return false;
  }
  /** What one who did not come back had with them. */
  effects(key: string): Item[] {
    const one = this.one(key), l = this.rec(key).lost;
    return [...BENTS[one.bent].gear.map((d) => makeItem(d, { quality: 'common' })), makeItem('pouch', { name: `purse of ${one.name}` }), makeItem('letter', { name: `last page of ${one.name}: "${this.lastWords(one, l?.title ?? '')}"` })];
  }
  private lastWords(x: Rival, title: string): string {
    const l = ['It was not what they said it was. Do not come alone', 'If you find this, the pay was not worth it', 'I can hear it. It has been patient', `Tell them at home I had nearly done it`, 'My leg is gone. It is a fine clear night, though'];
    return l[hashString(`${x.id}#${title}`) % l.length];
  }
  /** Found alive, and seen to: they get home, and do not forget it. */
  saved(key: string, why = 'came and found me', v = 45): void {
    const x = this.rec(key), l = x.lost;
    if (!l) return;
    x.lost = undefined;
    x.grudge = undefined;
    x.until = this.now + MENDS_D * DAY;
    this.thinks(key, why, v);
    this.tale({ site: l, title: l.title }, key, 'saved');
  }

  // ---- Told of ---------------------------------------------------------------------------------------

  /** What is said of them about here (within a couple of days' road). */
  news(lon: number, lat: number): string[] {
    const near = (p: { lon: number; lat: number }) => kmBetween(lon, lat, p.lon, p.lat) <= ABOUT_KM, out: string[] = [];
    for (const [key, x] of Object.entries(this.d.by)) if (x.lost && near(x.lost)) {
      const one = this.one(key), n = Math.floor((this.now - x.lost.t) / DAY);
      x.heard = true;
      x.lost.told = true;
      out.push(`${cap(this.called(key))}, went off after "${x.lost.title}" to ${x.lost.name}, ${this.way(lon, lat, x.lost)}, and should have been back ${n < 1 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`}. ${n < LIES_D ? `Somebody ought to go and look for ${one.female ? 'her' : 'him'}.` : 'Nobody says it, but nobody is keeping a plate warm.'}`);
    }
    for (const t of [...this.d.tales].reverse().filter((q) => q.title && near(q)).slice(0, 3)) {
      const k = this.d.by[t.who];
      if (k) k.heard = true;
      if (t.how === 'done') out.push(`${cap(t.name)}, saw to "${t.title}" for them at ${t.site}, and has been buying the drinks.`);
      else if (t.how === 'failed') out.push(`${cap(t.name)}, came back from "${t.title}" without it. I would not mention it.`);
      else if (t.how === 'dead') out.push(`They have given up on ${t.name}. ${t.title ? `It was "${t.title}" that did it.` : ''}`.trim());
      else if (t.how === 'saved') out.push(`${cap(t.name)}, is home, half dead, and says a stranger came and found them when nobody else had troubled to look.`);
    }
    const j = this.d.jobs.find((q) => q.state === 'on' && near(q.site));
    if (j) out.push(`${cap(this.called(j.who))}, is out after "${j.title}". ${cap(MANNERS[this.one(j.who).manner])}, that one.`);
    return out;
  }
  private way(lon: number, lat: number, p: Place): string {
    const dx = (p.lon - lon) * Math.cos((lat * Math.PI) / 180), km = kmBetween(lon, lat, p.lon, p.lat);
    return km < 1 ? 'close by' : `${Math.round(km)} km ${compassWord(bearing(dx, p.lat - lat))}`;
  }
  /** Those heard of or met, for the journal. */
  known(): { key: string; name: string; who: string; word: string; doing: string }[] {
    const [lon, lat] = this.s.travel.party();
    return Object.entries(this.d.by).filter(([, x]) => x.heard || x.met).map(([key, x]) => {
      const one = this.one(key), j = this.jobOf(key), v = this.regard(key), home = this.homeOf(key)?.name ?? 'the road', mate = this.s.company.has(one.id);
      const doing = mate ? 'With you.' : x.lost ? (x.lost.told ? `Went to ${x.lost.name}, ${this.way(lon, lat, x.lost)}, and has not come back.` : 'Out on a job.') : (x.until ?? 0) > this.now ? (x.met || x.heard ? 'Laid up.' : '') : j && j.state === 'on' ? `Out after "${j.title}".` : j?.open ? `Means to try for "${j.title}".` : 'Between jobs, as far as anyone knows.';
      return {
        key, name: `${one.name}, called ${one.by}`, who: `${BENTS[one.bent].word}, of ${home}${one.band > 1 ? `, with ${one.band === 2 ? 'one other' : 'two others'}` : ''}; ${MANNERS[one.manner]}`,
        word: `${x.owes ? 'Went off with what was yours. ' : ''}${x.grudge ? 'Has a score to settle with you.' : v >= 40 ? 'Would put a hand in the fire for you.' : v >= 12 ? 'Thinks well of you.' : v <= -12 ? 'Does not care for you.' : x.met ? 'Knows you by sight.' : 'Known to you only by name.'}${x.won || x.beaten ? ` Before you to it, ${x.won ?? 0}; you before ${one.female ? 'her' : 'him'}, ${x.beaten ?? 0}.` : ''}`, doing,
      };
    });
  }
  /** Those known to be lost, to go and look for (the travel map's list: game/travel/travel-ui.ts). */
  destinations(): { id: string; name: string; note: string; lon: number; lat: number }[] {
    return Object.entries(this.d.by).filter(([, x]) => x.lost?.told).map(([key, x]) => ({ id: `lost:${key}`, name: `Where ${this.one(key).name} went`, note: 'has not come back', lon: x.lost!.lon, lat: x.lost!.lat }));
  }
  /** A stake laid with one of them on who is first (the wanderer's part paid down). */
  wager(j: Job): boolean {
    if (j.wager || !this.inv?.pay(WAGER)) return false;
    j.wager = WAGER;
    return true;
  }

  // ---- Saving ----------------------------------------------------------------------------------------

  export(): RivalsData | undefined {
    return Object.keys(this.d.by).length ? (JSON.parse(JSON.stringify(this.d)) as RivalsData) : undefined;
  }
  import(d: RivalsData | undefined): void {
    this.looked = -1e9;
    this.d = d?.by ? (JSON.parse(JSON.stringify(d)) as RivalsData) : { by: {}, jobs: [], tales: [] };
    this.d.jobs ??= [];
    this.d.tales ??= [];
  }
}
