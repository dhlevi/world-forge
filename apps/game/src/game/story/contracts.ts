/**
 * Notices of the wanderer's own (docs/design/quests.md, Contracts; rules/contracts.ts): work put up on a town's board for others in the
 * trade (game/story/rivals.ts) to take. The pay is laid down with the clerk; one of them who is about, and thinks it worth the money, takes it
 * in a day or a few; and it goes as their own work goes: done, come back without, or not come back.
 *
 * - **Fetch:** logs, planks, bricks and the like, by the load, brought to the clerk's yard here, or to the wanderer's homestead.
 * - **Carry:** things out of the wanderer's pack, to the clerk of another town, or to the homestead.
 * - **Clear** a place near: whoever does it keeps what they find there.
 * - **Find** one who has not come back; or bring home what is left.
 * - **Keep** a homestead for some days, while its owner is away.
 * - **Pass on** work the wanderer has in hand: a letter, a hunt, a place to be cleared or looked at, a person to be seen somewhere. The
 *   wanderer has the thanks and the pay for it, and answers for it if it goes wrong.
 *
 * What was brought, what was sent back, and money not earned (less a tenth for the clerk) wait at the board where it was put up.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { CULTURES } from '@worldforge/core/names/cultures';
import { moneyText, Skills } from '../../actors/components/index';
import { isCoin } from '../../actors/items/coin';
import { itemDef } from '../../actors/items/defs';
import { Inventory } from '../../actors/items/inventory';
import { itemName, itemValue, makeItem, ownWeight, type Item } from '../../actors/items/item';
import { asks, CLERK, daysFor, fairFor, GUARD_DAYS, HEAVY, KEEPS, KEPT, MOST, SUITS, SUITS_WORK, takesIt, UP_D, WANTED, type Kind } from '../../rules/contracts';
import { ABOUT_KM, endOf, LIES_D, type End, type Work } from '../../rules/rivals';
import { bearing, cap, chebXY, compassWord, kmBetween, listAnd, DAY } from '../../util';
import type { PlacedPerson, SiteInfo } from '../../worker/protocol';
import { whoOf, type QTask, type Quest } from '../quests/model';
import type { PlaySession } from '../session';
import { readerWith, writes } from '../town/lettered';

type LL = { lon: number; lat: number };
type Site = LL & { id: string; name: string };

export interface Contract {
  id: string;
  kind: Kind;
  title: string;
  work: Work;
  /** Where it was put up; and where it takes one. */
  site: Site;
  at: LL & { name: string; id?: string };
  pay: number;
  fair: number;
  days: number;
  posted: number;
  /** `up` on the board; `out` with someone; `back`: over, with something to collect; `over`. */
  state: 'up' | 'out' | 'back' | 'over';
  who?: string;
  /** What is wanted; where it is to go (none: held here); the homestead kept, or for how long; the one looked for; the quest's task. */
  want?: { def: string; n: number };
  home?: string;
  lost?: string;
  quest?: string;
  task?: string;
  /** Things given into their hands, or waiting to be collected; money waiting; and what came of it. */
  goods?: Item[];
  coin?: number;
  word?: string;
}
export interface ContractsData {
  list: Contract[];
  n: number;
}
/** Something that could be asked for, with what it commonly pays. */
export interface Offer {
  kind: Kind;
  id: string;
  title: string;
  about: string;
  at: Contract['at'];
  work: Work;
  days: number;
  fair: number;
  why?: string | null;
}

export class Contracts {
  d: ContractsData = { list: [], n: 0 };

  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }
  private way(a: LL, b: LL): string {
    const km = kmBetween(a.lon, a.lat, b.lon, b.lat);
    return km < 1 ? 'close by' : `${Math.round(km)} km ${compassWord(bearing((b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat))}`;
  }

  // ---- What may be asked ------------------------------------------------------------------------------

  /** The wanderer's homesteads within reach of a town. */
  private homes(site: LL): { id: string; name: string; lon: number; lat: number }[] {
    return this.s.homesteads.list.map((h) => {
      const [lon, lat] = this.s.homesteads.lonLat(h);
      return { id: h.id, name: h.name, lon, lat };
    }).filter((h) => kmBetween(site.lon, site.lat, h.lon, h.lat) <= ABOUT_KM);
  }
  /** Where goods may be sent, or brought to. */
  places(site: SiteInfo, sending: boolean): { id: string; name: string; lon: number; lat: number; home?: boolean }[] {
    const homes = this.homes(site).map((h) => ({ ...h, id: `home:${h.id}`, name: `${h.name}, ${this.way(site, h)}`, home: true }));
    return sending ? [...homes, ...(this.s.quests.countryOf(site.id)?.towns ?? []).map((t) => ({ id: t.id, name: `the clerk of ${t.name}, ${this.way(site, t)}`, lon: t.lon, lat: t.lat }))] : [{ id: 'here', name: 'the clerk\'s yard here', lon: site.lon, lat: site.lat }, ...homes];
  }

  /** Goods wanted by the load, brought to a place. */
  fetch(site: SiteInfo, def: string, n: number, to: string): Offer | null {
    const w = WANTED.find((x) => x.def === def), p = this.places(site, false).find((x) => x.id === to);
    if (!w || !p || !(n > 0)) return null;
    const d = itemDef(def), kg = d.weight * n, km = kmBetween(site.lon, site.lat, p.lon, p.lat), days = daysFor('carry', km + 4, kg), m = this.s.markets.here();
    const goods = Math.max(1, d.value) * n * 1.4 * (m ? this.s.markets.itemFactor(d, m).factor : 1);
    return { kind: 'fetch', id: `fetch:${def}:${n}:${to}`, title: `Wanted: ${n} ${n > 1 ? d.plural ?? `${d.name}s` : d.name}`, about: `Brought to ${p.name}.`, at: { lon: p.lon, lat: p.lat, name: p.name, ...(p.home ? { id: to } : {}) }, work: 'carry', days, fair: fairFor('carry', days, goods), why: kg > HEAVY ? `That is more than one will haul (${HEAVY} kg at the most).` : n > w.most ? 'That is more than anyone will bring.' : null };
  }
  /** Things of the wanderer's sent to a place. */
  carry(site: SiteInfo, uids: string[], to: string): Offer | null {
    const p = this.places(site, true).find((x) => x.id === to), items = this.loose().filter((i) => uids.includes(i.uid));
    if (!p || !items.length) return null;
    const kg = items.reduce((t, i) => t + ownWeight(i), 0), km = kmBetween(site.lon, site.lat, p.lon, p.lat), days = daysFor('carry', km, kg);
    return { kind: 'carry', id: `carry:${to}`, title: `To be carried to ${p.name.split(',')[0]}`, about: `${cap(listAnd(items.slice(0, 4).map((i) => itemName(i))))}${items.length > 4 ? ' and more' : ''} (${Math.round(kg * 10) / 10} kg).`, at: { lon: p.lon, lat: p.lat, name: p.name, id: to }, work: 'carry', days, fair: fairFor('carry', days), why: kg > HEAVY ? `That is more than one will haul (${HEAVY} kg at the most).` : null };
  }
  /** What of the wanderer's might be sent: loose in the packs, and no quest's. */
  loose(): Item[] {
    const inv = this.inv;
    return (inv?.d.items ?? []).filter((i) => i.loc?.at !== 'worn' && i.loc?.at !== 'hand' && i.loc?.at !== 'back' && !i.quest && !inv!.children(i.uid).length && !inv!.strapped(i.uid).length && !isCoin(i));
  }

  /** The rest of what might be asked here: places to clear, the lost to look for, homesteads to keep, work in hand to pass on. */
  offers(site: SiteInfo): Offer[] {
    const s = this.s, c = s.quests.countryOf(site.id), out: Offer[] = [], up = (id: string) => (this.d.list.some((x) => x.id.startsWith(`${id}#`) && (x.state === 'up' || x.state === 'out')) ? 'It is seen to already.' : null);
    const add = (kind: Kind, id: string, title: string, about: string, at: Contract['at'], work: Work, days: number, extra = 0) => out.push({ kind, id, title, about, at, work, days, fair: fairFor(work, days, extra), why: up(id) });
    for (const q of s.quests.active()) for (const k of s.quests.current(q)?.tasks ?? []) {
      const p = this.passable(q, k);
      if (!p) continue;
      const km = kmBetween(site.lon, site.lat, p.at.lon, p.at.lat);
      add('pass', `pass:${q.id}:${k.id}`, `${k.label}`, `For "${q.title}", which you have in hand.${p.note}`, p.at, p.work, daysFor(p.work, km));
    }
    for (const [key, x] of Object.entries(s.rivals.d.by)) if (x.lost?.told && kmBetween(site.lon, site.lat, x.lost.lon, x.lost.lat) <= ABOUT_KM) {
      const days = daysFor('look', kmBetween(site.lon, site.lat, x.lost.lon, x.lost.lat));
      add('find', `find:${key}`, `To look for ${s.rivals.one(key).name}`, `Who went to ${x.lost.name}, ${this.way(site, x.lost)}, and has not come back.`, { lon: x.lost.lon, lat: x.lost.lat, name: x.lost.name }, 'look', days);
    }
    for (const h of this.homes(site)) for (const d of GUARD_DAYS) add('guard', `guard:${h.id}:${d}`, `To keep ${h.name} for ${d} days`, `${cap(this.way(site, h))}. With someone there, thieves and robbers mostly go elsewhere.`, { lon: h.lon, lat: h.lat, name: h.name, id: h.id }, 'carry', d + daysFor('carry', kmBetween(site.lon, site.lat, h.lon, h.lat)), -Math.round(d * 6));
    for (const l of (c?.lairs ?? []).slice(0, 4)) if (!l.cursed) add('clear', `clear:${l.id}`, `To clear out ${l.name}`, `${cap(this.way(site, l))}. Whoever does it keeps what they find there.`, { lon: l.lon, lat: l.lat, name: l.name, id: l.id }, 'clear', daysFor('clear', kmBetween(site.lon, site.lat, l.lon, l.lat)));
    return out;
  }

  /** Whether a task in hand can be seen to by someone else; where it is, and what it is to them. */
  private passable(q: Quest, k: QTask): { at: Contract['at']; work: Work; note: string } | null {
    if (k.done || k.optional || q.template.startsWith('sea_')) return null;
    const r = k.role ? q.roles[k.role] : null, to = k.deliverTo ? q.roles[k.deliverTo] : null, at = (p: LL & { name: string }) => ({ lon: p.lon, lat: p.lat, name: p.name });
    if (k.type === 'deliver' && r?.lon !== undefined && this.inv?.d.items.some((i) => i.uid === k.item)) return { at: at({ lon: r.lon, lat: r.lat!, name: whoOf(r) }), work: 'carry', note: ' They take what is to be carried.' };
    if (k.type === 'escort' && to?.lon !== undefined && q.escort?.mode === 'follow') return { at: at({ lon: to.lon, lat: to.lat!, name: to.name }), work: 'carry', note: ` ${cap(whoOf(r))} goes with them.` };
    if (k.type === 'explore' && !k.leads && k.lon !== undefined) return { at: at({ lon: k.lon, lat: k.lat!, name: r?.name ?? 'the place' }), work: 'look', note: '' };
    if (k.type !== 'defeat') return null;
    if (k.place && r?.lon !== undefined) return { at: { ...at({ lon: r.lon, lat: r.lat!, name: whoOf(r) }), id: k.place }, work: 'clear', note: ' They keep what they find there.' };
    if (k.near && k.near.m < 1000) return null;
    const p = k.lair ?? { lon: (q.giver.lon ?? 0) + 0.04, lat: q.giver.lat ?? 0, name: 'the country about' };
    return q.giver.lon === undefined && !k.lair ? null : { at: at({ ...p, name: p.name ?? 'its lair' }), work: k.lair ? 'clear' : 'hunt', note: '' };
  }

  // ---- Putting one up ---------------------------------------------------------------------------------

  /** Who writes a notice for the wanderer in a town's tongue: themselves, one of their company who can, or nobody (from play, 24 December 2026). */
  writer(site: SiteInfo): 'self' | PlacedPerson | null {
    return writes(this.s.player?.get(Skills), site.cultureIndex) ? 'self' : readerWith(this.s, site.cultureIndex);
  }
  /** Why nothing can be written on a town's board, if it cannot. */
  whyNotWrite(site: SiteInfo): string | null {
    if (this.writer(site)) return null;
    const tongue = site.cultureIndex !== undefined ? CULTURES[site.cultureIndex]?.name : undefined;
    return `You cannot write ${tongue ?? 'a word'}${tongue ? ' well enough' : ''}, and the clerk only takes the money. Someone with you who can would do it for you.`;
  }
  whyNot(o: Offer | null, pay: number, site?: SiteInfo): string | null {
    const mute = site && this.whyNotWrite(site);
    if (mute) return mute;
    if (!o) return 'Say what you want first.';
    if (o.why) return o.why;
    if (this.d.list.filter((c) => c.state === 'up' || c.state === 'out').length >= MOST) return `You have ${MOST} up already, and the clerk is looking at you.`;
    if (!(pay >= 1)) return 'Nobody works for nothing.';
    return (this.inv?.money() ?? 0) < Math.round(pay) + CLERK ? `The pay is laid down with the clerk, and ${moneyText(CLERK)} for ink. You have not the coin.` : null;
  }

  /** The notice put up, its pay laid down, and what is to be carried given over. */
  post(site: SiteInfo, o: Offer | null, pay0: number, uids: string[] = []): string {
    const why = this.whyNot(o, pay0, site), by = this.writer(site), inv = this.inv, pay = Math.round(pay0);
    if (why || !o || !inv) return why ?? 'Not now.';
    if (o.kind === 'carry' && !this.loose().some((i) => uids.includes(i.uid))) return 'You have nothing to send.';
    if (!inv.pay(pay + CLERK)) return 'You have not the coin.';
    const [, a, b] = o.id.split(':');
    const c: Contract = { id: `${o.id}#${++this.d.n}`, kind: o.kind, title: o.title, work: o.work, site: { id: site.id, name: site.name, lon: site.lon, lat: site.lat }, at: { ...o.at }, pay, fair: o.fair, days: o.days, posted: this.now, state: 'up' };
    if (o.kind === 'fetch') c.want = { def: a, n: Number(b) };
    if (o.kind === 'guard') c.home = a;
    if (o.kind === 'find') c.lost = o.id.slice('find:'.length);
    if (o.kind === 'pass') {
      const q = this.s.quests.active().find((x) => o.id.startsWith(`pass:${x.id}:`));
      c.quest = q?.id;
      c.task = q ? o.id.slice(`pass:${q.id}:`.length) : undefined;
    }
    if (o.kind === 'carry') c.goods = this.giveOver(uids);
    this.d.list.push(c);
    this.s.player?.changed();
    return `${by && by !== 'self' ? `${by.given} writes it out for you, and reads it back. The clerk` : 'You write it out. The clerk reads it through,'} blots it, and pins it up: "${c.title}", for ${moneyText(pay)}. Come back here for word of it.`;
  }
  private giveOver(uids: string[]): Item[] {
    const inv = this.inv!, out: Item[] = [];
    for (const i of this.loose()) if (uids.includes(i.uid)) {
      inv.drop(i.uid);
      out.push({ ...i, loc: undefined });
    }
    return out;
  }

  /** Taken down again while nobody has it: the money back, and what was to be carried. */
  takeDown(c: Contract): string {
    if (c.state !== 'up') return 'Somebody has it.';
    c.word = 'Taken down.';
    this.back(c, c.pay);
    return this.collect(c);
  }

  // ---- Taken up, and what comes of it -----------------------------------------------------------------

  /** Whether one of them would take a notice, and what they would want for it. */
  wants(c: Contract, key: string): number | null {
    const one = this.s.rivals.one(key), bent = (c.kind === 'pass' ? SUITS_WORK[c.work] : SUITS[c.kind]).includes(one.bent);
    return bent && c.lost !== key ? asks(one, c.fair, this.s.rivals.regard(key)) : null;
  }
  /** The notice of the wanderer's one of them might take, asked to their face; and whether they will. */
  forOne(key: string): Contract | undefined {
    return this.d.list.find((c) => c.state === 'up' && this.wants(c, key) !== null);
  }

  /** Taken: they set off, with what they are to carry. Whether there is still anything to do. */
  take(c: Contract, key: string): boolean {
    const s = this.s, rv = s.rivals, one = rv.one(key), r = mulberry32(hashString(`${s.o.settings.seed}#${c.id}#${key}`)), v = rv.regard(key);
    if (c.kind === 'pass' && !this.begin(c)) return false;
    let how: End = endOf(one, c.work, c.fair, r);
    // (A homestead is kept, or it is not: nobody is lost at it.)
    if (c.kind === 'guard' && how === 'lost') how = 'failed';
    const keeps = (c.kind === 'carry' || (c.kind === 'pass' && c.work === 'carry')) && one.manner === 'greedy' && v < 0 && r() < KEEPS;
    c.state = 'out';
    c.who = key;
    c.word = undefined;
    rv.d.jobs.push({ q: c.id, title: c.title, work: c.work, pay: c.pay, site: c.site, at: { lon: c.at.lon, lat: c.at.lat, name: c.at.name }, who: key, hired: true, ...(keeps ? { keeps } : {}), start: this.now, end: this.now + c.days * DAY * (0.8 + r() * 0.5), how, state: 'on' });
    rv.rec(key).heard = true;
    return true;
  }
  /** Work in hand passed on: the thing to be carried, or the person, goes with them. False if it is done or gone by now. */
  private begin(c: Contract): boolean {
    const s = this.s, t = this.task(c), inv = this.inv;
    if (!t) return false;
    if (t.k.type === 'deliver') {
      const it = inv?.d.items.find((i) => i.uid === t.k.item);
      if (!it) return false;
      inv!.drop(it.uid);
      c.goods = [{ ...it, loc: undefined }];
      s.player?.changed();
    }
    if (t.k.type === 'escort') {
      if (t.q.escort?.mode !== 'follow') return false;
      const r = s.people.person(t.q.escort.ward.id);
      // (With another on the road: neither at the wanderer's side nor due anywhere, till there is word.)
      t.q.escort.mode = 'alone';
      t.q.escort.arrives = undefined;
      if (r) {
        r.kept = undefined;
        r.gone = true;
      }
    }
    return true;
  }
  private task(c: Contract): { q: Quest; k: QTask } | null {
    const q = this.s.quests.active().find((x) => x.id === c.quest), k = q && this.s.quests.current(q)?.tasks.find((x) => x.id === c.task);
    return q && k && !k.done ? { q, k } : null;
  }

  /** Each hour: notices read, and taken; those up too long come down. */
  tick(now: number): void {
    const s = this.s, rv = s.rivals, hour = Math.floor(now / 3600);
    for (const c of this.d.list) {
      if (c.kind === 'pass' && c.state === 'up' && !this.task(c)) {
        c.word = 'It is no longer wanted.';
        this.back(c, c.pay);
        continue;
      }
      // Nobody has it who should (they died, or were taken on for something else): it goes up again.
      if (c.state === 'out' && !rv.job(c.id)) this.undone(c);
      if (c.state !== 'up') continue;
      if (now - c.posted > UP_D * DAY) {
        c.word = 'Nobody would take it.';
        this.back(c, c.pay);
        continue;
      }
      const r = mulberry32(hashString(`${s.o.settings.seed}#${c.id}#${hour}`));
      for (const { key } of rv.about(c.site.lon, c.site.lat)) {
        const want = rv.able(key) && !rv.jobOf(key) && !s.events.resident(rv.one(key).id) ? this.wants(c, key) : null;
        if (want === null || r() >= takesIt(c.pay, want) / 24 || !this.take(c, key)) continue;
        if (s.justice.settlement()?.id === c.site.id) s.game.say(`${cap(rv.called(key))}, has taken down your notice, "${c.title}", and gone.`);
        break;
      }
    }
    this.d.list = this.d.list.filter((c) => c.state !== 'over');
  }
  /** One hired is dead, or gone off with somebody: what they had to carry is lost with them, and the notice goes back up. */
  private undone(c: Contract): void {
    c.who = undefined;
    c.word = 'Whoever took it is not to be found. It is up again.';
    if (c.kind === 'carry' || (c.kind === 'pass' && c.work === 'carry')) {
      c.goods = undefined;
      c.word = 'Whoever took it is not to be found, nor what they were given.';
      this.lose(c);
      this.back(c, c.pay);
      return;
    }
    c.state = 'up';
    c.posted = this.now;
  }

  /** Their work ended (game/story/rivals.ts). */
  ended(id: string, how: End, keeps: boolean): void {
    const c = this.d.list.find((x) => x.id === id), s = this.s, rv = s.rivals;
    if (!c?.who) return;
    const key = c.who, one = rv.one(key), who = one.given, x = rv.rec(key);
    if (keeps) {
      const worth = Math.round((c.goods ?? []).reduce((t, i) => t + itemValue(i) * i.qty, 0));
      x.owes = (x.owes ?? 0) + worth + Math.round(c.pay / 2);
      c.goods = undefined;
      c.word = `${cap(rv.called(key))}, went off with it, and was seen selling it. The clerk is sorry. The clerk says there was something about the eyes.`;
      this.lose(c);
      return this.back(c, c.pay);
    }
    if (how === 'done') {
      rv.thinks(key, 'paid me fairly for honest work', c.pay >= c.fair ? 8 : 3);
      this.done(c, key, who);
      return;
    }
    if (how === 'lost') {
      c.word = `${cap(rv.called(key))}, went, and has not come back.`;
      c.goods = undefined;
      this.lose(c);
      return this.back(c, c.pay);
    }
    c.word = `${who} came back without having done it, and has not much to say.${c.goods?.length ? ' What was to be carried came back too.' : ''}`;
    this.returned(c);
    this.back(c, c.pay);
  }

  private done(c: Contract, key: string, who: string): void {
    const s = this.s, one = s.rivals.one(key);
    c.word = `${who} has seen to it, and been paid.`;
    if (c.kind === 'fetch') this.bring(c, this.load(c.want!), who);
    else if (c.kind === 'carry') this.bring(c, c.goods ?? [], who);
    else if (c.kind === 'clear') {
      s.sites.sweep(c.at.id!, this.now);
      c.word = `${who} has cleared out ${c.at.name}, and kept what was in it, and is telling everyone.`;
    } else if (c.kind === 'find') this.found(c, who);
    else if (c.kind === 'guard') c.word = `${who} kept ${c.at.name}, and has come away. ${one.female ? 'She' : 'He'} says it was quiet, and too much weather.`;
    else {
      const t = this.task(c);
      if (t) this.passed(c, t.q, t.k, who);
    }
    if (c.state === 'out') this.back(c, 0);
  }

  /** Goods come to where they were wanted: the clerk's yard, or a homestead, by its post. */
  private bring(c: Contract, items: Item[], who: string): void {
    const h = c.at.id?.startsWith('home:') ? this.s.homesteads.list.find((x) => `home:${x.id}` === c.at.id) : undefined;
    c.goods = undefined;
    if (h) {
      const g = this.s.game.ground, floor = g.floor;
      g.floor = null;
      if (items.length) g.put(h.x, h.y + 1, items);
      g.floor = floor;
      c.word = `${who} has set it down by the post of ${h.name}.`;
      return;
    }
    // (Another town's clerk has it: the notice, and what waits, are there now.)
    if (c.kind === 'carry') c.site = { id: c.at.id!, name: c.at.name.replace(/^the clerk of /, '').split(',')[0], lon: c.at.lon, lat: c.at.lat };
    c.goods = items;
    c.word = `${who} brought it. It is at the clerk's.`;
  }
  private load(w: { def: string; n: number }): Item[] {
    const out: Item[] = [];
    for (let left = w.n, stack = itemDef(w.def).stack ?? 1; left > 0; left -= stack) out.push(makeItem(w.def, { qty: Math.min(stack, left) }));
    return out;
  }
  private found(c: Contract, who: string): void {
    const rv = this.s.rivals, x = c.lost ? rv.rec(c.lost) : undefined, l = x?.lost;
    if (!l || !c.lost) return void (c.word = `${who} went, and found nobody there to find. ${who} has been paid for the walk.`);
    const one = rv.one(c.lost);
    if (this.now < l.dies + (LIES_D * DAY) / 5) {
      rv.saved(c.lost, 'sent someone to find me', 30);
      c.word = `${who} found ${one.name} alive, and carried ${one.female ? 'her' : 'him'} home on ${this.s.rivals.one(c.who!).female ? 'her' : 'his'} back, complaining all the way. Both of them.`;
    } else {
      c.goods = rv.effects(c.lost);
      c.word = `${who} found ${one.name}, and buried ${one.female ? 'her' : 'him'}, and brought back what there was.`;
      rv.dies(c.lost, l);
    }
  }
  /** Work in hand done by another: as if the wanderer had. */
  private passed(c: Contract, q: Quest, k: QTask, who: string): void {
    k.done = true;
    if (k.type === 'defeat') k.got = k.count ?? k.got;
    if (k.type === 'defeat' && k.place) this.s.sites.sweep(k.place, this.now);
    if (k.type === 'escort' && q.escort) q.escort.mode = 'arrived';
    c.goods = undefined;
    this.s.quests.fact(q, { act: 'hired', who, what: k.label });
    c.word = `${who} has seen to it: "${q.title}" is the nearer to being done.`;
  }
  /** What came back with one who failed: the thing to the wanderer's yard, the person to the wanderer's side. */
  private returned(c: Contract): void {
    const t = this.task(c);
    if (t?.k.type !== 'escort' || !t.q.escort) return;
    t.q.escort.mode = 'follow';
    t.q.escort.travelling = true;
    t.q.escort.movedAt = this.now;
    c.word += ` ${cap(whoOf(t.k.role ? t.q.roles[t.k.role] : null))} came back too, and is looking for you.`;
  }
  /** What was given into other hands is gone: the work it was for goes with it. */
  private lose(c: Contract): void {
    const t = c.kind === 'pass' ? this.task(c) : null;
    if (!t || (t.k.type !== 'deliver' && t.k.type !== 'escort')) return;
    const ward = t.k.type === 'escort' && t.k.role ? t.q.roles[t.k.role] : null;
    if (ward) this.s.people.dead.add(ward.id);
    this.s.quests.close(t.q, 'failed', ward ? `${whoOf(ward)} was lost on the road with the one you sent` : 'what you were given to carry is lost, with the one you gave it to');
  }

  /** Over, with money to come back (less the clerk's tenth, unless it was taken down) or things to be had. */
  private back(c: Contract, coin: number): void {
    const now = c.word === 'Taken down.';
    c.coin = coin ? Math.max(1, Math.round(coin * (now ? 1 : 1 - KEPT))) : undefined;
    c.state = 'back';
    c.who = undefined;
  }

  /** What waits at a town's board for the wanderer is taken: as much as can be carried. */
  collect(c: Contract): string {
    const inv = this.inv, said: string[] = [];
    if (c.state !== 'back' || !inv) return 'There is nothing to collect.';
    if (c.coin) {
      inv.earn(c.coin);
      said.push(`${moneyText(c.coin)} back`);
      c.coin = undefined;
    }
    const left: Item[] = [];
    for (const it of c.goods ?? []) {
      if (inv.stow(it)) left.push(it);
      else said.push(itemName(it));
    }
    c.goods = left.length ? left : undefined;
    if (!left.length) c.state = 'over';
    this.d.list = this.d.list.filter((x) => x.state !== 'over');
    this.s.player?.changed();
    return `${said.length ? `The clerk hands over ${listAnd(said)}.` : ''}${left.length ? ` The rest is more than you can carry: it can wait here.` : said.length ? '' : 'You sign for it, and that is that.'}`.trim();
  }

  // ---- Told of, and seen --------------------------------------------------------------------------------

  /** The wanderer's notices at a town's board; or all of them, for the journal. */
  at(siteId?: string): Contract[] {
    return this.d.list.filter((c) => c.state !== 'over' && (!siteId || c.site.id === siteId));
  }
  line(c: Contract): string {
    if (c.state === 'up') return `${c.word ? `${c.word} ` : ''}On the board at ${c.site.name}, for ${moneyText(c.pay)}.`;
    if (c.state === 'out') return `${cap(this.s.rivals.called(c.who!))}, has it.`;
    const waits = [c.coin ? moneyText(c.coin) : '', c.goods?.length ? 'goods' : ''].filter(Boolean);
    return `${c.word ?? 'Over.'}${waits.length ? ` Waiting for you at ${c.site.name}: ${listAnd(waits)}.` : ''}`;
  }
  /** Whether someone is keeping a homestead now. */
  guarding(home: string): string | null {
    return this.d.list.find((c) => c.kind === 'guard' && c.state === 'out' && c.home === home)?.who ?? null;
  }
  /** Those keeping a homestead the wanderer is near, about its post. */
  people(): PlacedPerson[] {
    const g = this.s.game, out: PlacedPerson[] = [];
    for (const h of this.s.homesteads.list) {
      const key = this.guarding(h.id);
      if (!key || chebXY(h.x, h.y, g.px, g.py) > 90) continue;
      const p = this.s.rivals.person(key), at = { x: h.x + 1, y: h.y + 1, z: null };
      p.home = at;
      p.at = at;
      p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at }];
      out.push(p);
    }
    return out;
  }

  export(): ContractsData | undefined {
    return this.d.list.length || this.d.n ? (JSON.parse(JSON.stringify(this.d)) as ContractsData) : undefined;
  }
  import(d: ContractsData | undefined): void {
    this.d = d?.list ? (JSON.parse(JSON.stringify(d)) as ContractsData) : { list: [], n: 0 };
  }
}
