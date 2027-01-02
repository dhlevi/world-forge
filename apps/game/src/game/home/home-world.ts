/**
 * The homestead in the world (docs/design/homestead.md, H7; rules/home-world.ts for its numbers): each
 * homestead of the wanderer's becomes known, and the world comes to it.
 *
 * - **Known:** a place by a road or a town is talked of within weeks; one in the deep wild stays a secret.
 *   What stands there, those who call, and those who live by it make it better known.
 * - **Callers** (game/events/homestead.ts), when the wanderer is there: travellers who ask a bed, beggars,
 *   hawkers with their packs, and robbers where it is worth their while.
 * - **Thieves** while the wanderer is away: something left lying out is gone, or a beast. Neighbours and
 *   hired hands keep them off.
 * - **The realm's tax,** twice a year, once the place is known and a town of the realm is near. Paid, put
 *   off, bought down or refused; refused, it is a crime, and in time the realm's men come.
 * - **Settlers** (game/home/neighbours.ts): near settled lands of their own accord; elsewhere by a notice put up
 *   in a town.
 */
import { ASKED } from '../../rules/realm';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { background } from '../../app/errors';
import { Inventory } from '../../actors/items/inventory';
import { moneyText } from '../../actors/components/index';
import { defOf, itemName } from '../../actors/items/item';
import { CALL_FAME, callGap, fameDay, fameMost, fameWord, MEN_AGAIN_D, MEN_D, NOTICE_COST, NOTICE_DAYS, NOTICE_FOR, openness, RAID_AGAIN_D, RAID_FAME, SETTLE_DAYS, SETTLE_FAME, SETTLE_KM, TAX_EVERY_D, TAX_FAME, TAX_KM, TAX_LATE, TAX_MISSES, TAX_WAIT_D, taxOf, THIEF_BELL, THIEF_DAY, THIEF_GEESE, THIEF_GUARD } from '../../rules/home-world';
import { GUARDED } from '../../rules/contracts';
import { WALL } from '../../rules/village';
import { HOME_R } from '../../rules/homestead';
import { an, chebXY, DAY } from '../../util';
import type { Homeland } from '../../worker/requests';
import type { EventKind } from '../events';
import type { Homestead } from './homestead';
import type { PlaySession } from '../session';
import { STOCK } from '../../rules/husbandry';
import type { HamletState } from './hamlet';
import type { VillageState } from './village';

export interface HomeState {
  fame: number;
  /** The last day reckoned. */
  day: number;
  land?: Homeland;
  /** When someone next calls, and when robbers last did. */
  callAt?: number;
  raided?: number;
  tax?: {
    /** When the collector next comes; what is owed him; how often he has come in vain. */
    dueAt: number;
    owed?: number;
    missed: number;
    /** Refused: when, and when the realm's men come for it. */
    refused?: number;
    menAt?: number;
  };
  /** Settlers on their way, to come when the wanderer is there; a notice up for them till then. */
  coming?: boolean;
  notice?: number;
  /** What its hamlet has made in common, and what it has paid into the box (game/home/hamlet.ts). */
  hamlet?: HamletState;
  /** And how it stands as a place of its own (game/home/village.ts). */
  village?: VillageState;
  news?: string[];
}

export interface HomeWorldSave {
  world?: Record<string, HomeState>;
}

export class HomeWorld {
  private states = new Map<string, HomeState>();
  private asked = new Set<string>();

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  state(h: Homestead): HomeState {
    let st = this.states.get(h.id);
    if (!st) this.states.set(h.id, (st = { fame: 0, day: Math.floor(this.g.time / DAY) }));
    return st;
  }

  /** The homestead the wanderer is at, if any. */
  here(): Homestead | undefined {
    const g = this.g;
    return this.s.state.mode === 'local' ? this.s.homesteads.at(g.px, g.py) : undefined;
  }

  /** The town whose collector comes, if the homestead is within the realm's reach. */
  taxTown(st: HomeState): { id: string; name: string } | null {
    const l = st.land;
    return l?.realm && l.town && l.town.km <= TAX_KM ? { id: l.town.id, name: l.town.name } : null;
  }

  /** Whose the land is now: that of the nearest town. */
  private realmOf(h: Homestead): number {
    return this.s.markets.nearestTown(...this.s.homesteads.lonLat(h))?.realm ?? -1;
  }
  /** What the realm asks for a homestead now (copper), by its laws. */
  assess(h: Homestead): number {
    const s = this.s;
    return Math.round(ASKED[s.rule.laws(this.realmOf(h)).tax] * taxOf({
      buildings: s.homesteads.plans.filter((p) => p.home === h.id && p.done).length,
      beasts: s.stock.list.filter((b) => b.home === h.id && !STOCK[b.kind].carried).length,
      plots: s.farms.plotsNear(h.x, h.y, HOME_R),
      works: s.homeWorks.of(h.id).length,
    }));
  }

  // ---- As time passes -----------------------------------------------------------------------------

  /** Once an hour. */
  tick(now: number): void {
    for (const h of this.s.homesteads.list) {
      const st = this.state(h);
      this.locate(h, st);
      if (!st.land) continue;
      const today = Math.floor(now / DAY);
      // (A long absence is reckoned day by day.)
      for (; st.day < today; st.day++) this.passDay(h, st, st.day + 1);
    }
    const h = this.here();
    if (!h) return;
    const st = this.state(h);
    if (st.news?.length) {
      for (const n of st.news) this.g.say(n);
      st.news = undefined;
    }
    if (st.land) this.call(h, st, now);
  }

  /** Asks the worker about the country about a homestead, once a game. */
  private locate(h: Homestead, st: HomeState): void {
    const ask = this.s.world.request;
    if (!ask || this.asked.has(h.id)) return;
    this.asked.add(h.id);
    background(ask('homeland', { x: h.x, y: h.y }).then((l) => {
      if (l) st.land = l;
    }), 'the homestead');
  }

  private rnd(h: Homestead, what: string, day: number): () => number {
    return mulberry32(hashString(`${this.s.o.settings.seed}#home#${h.id}#${what}#${day}`));
  }

  private away(h: Homestead): boolean {
    return this.s.state.mode !== 'local' || chebXY(h.x, h.y, this.g.px, this.g.py) > 100;
  }

  private passDay(h: Homestead, st: HomeState, day: number): void {
    const s = this.s, land = st.land!, open = openness(land), near = s.neighbours.of(h.id).length, now = day * DAY;
    const built = s.homesteads.plans.filter((p) => p.home === h.id && p.done).length;
    const most = Math.min(100, fameMost(open) + near * 10);
    if (st.fame < most) st.fame = Math.min(most, st.fame + fameDay(open, built, near));
    // Thieves, while no one is there to see.
    if (this.away(h) && now > h.founded + DAY) {
      const hands = s.hands.list.some((x) => x.home === h.id && x.mode === 'stay') || s.marriage.keeps(h.id) ? 1 : 0;
      const r = this.rnd(h, 'thieves', day);
      if (r() < THIEF_DAY * (st.fame / 100) * (0.3 + open) * THIEF_GUARD ** (near + 2 * hands) * (s.stock.list.some((b) => b.home === h.id && STOCK[b.kind].watches) ? THIEF_GEESE : 1) * (s.hamlet.has(h.id, 'bell') ? THIEF_BELL : 1) * (s.contracts.guarding(h.id) ? GUARDED : 1)) this.thieved(h, st, r);
    }
    // Settlers set out: near settled lands of themselves, or having read the wanderer's notice.
    if (st.notice !== undefined && st.notice < now) st.notice = undefined;
    // (Once there are neighbours, others come by what they hear of the place: game/home/village.ts. A notice brings them all the same.)
    if (!st.coming && near < s.hamlet.room(h.id) && st.village?.doors !== 'shut' && (!near || st.notice !== undefined)) {
      const lands = land.near && land.near.km <= SETTLE_KM && st.fame >= SETTLE_FAME;
      const p = st.notice !== undefined ? 1 / NOTICE_DAYS : lands ? 1 / SETTLE_DAYS : 0;
      if (p && this.rnd(h, 'settlers', day)() < p) st.coming = true;
    }
    this.taxDay(h, st, day);
    s.hamlet.passDay(h, st);
    s.village.passDay(h, st, day);
  }

  private tell(st: HomeState, text: string): void {
    (st.news ??= []).push(text);
    st.news = st.news.slice(-6);
  }

  /** Something left lying out is gone, or a beast from the pen. */
  private thieved(h: Homestead, st: HomeState, r: () => number): void {
    const s = this.s, g = this.g, floor = g.ground.floor;
    const beasts = s.stock.list.filter((b) => b.home === h.id && !b.led);
    if (beasts.length && r() < 0.35) {
      const b = beasts[Math.floor(r() * beasts.length)];
      s.stock.remove(b);
      return this.tell(st, `Someone has been here while you were away: ${an(s.stock.name(b))} of yours is gone, led off by night, by the tracks.`);
    }
    g.ground.floor = null;
    try {
      const left: { x: number; y: number; uid: string; name: string; worth: number }[] = [];
      for (const [x, y] of g.ground.tiles(null)) {
        if (chebXY(x, y, h.x, h.y) > HOME_R || s.homesteads.within(x, y)) continue;
        for (const it of g.ground.at(x, y)) if (!it.quest && !it.owner && defOf(it).weight <= 12) left.push({ x, y, uid: it.uid, name: `${itemName(it)} ${it.qty > 1 ? 'are' : 'is'}`, worth: defOf(it).value * it.qty });
      }
      // (The best of what lies out of doors: what is within a house, its door shut, they leave.)
      const t = left.sort((a, b) => b.worth - a.worth)[Math.floor(r() * Math.min(3, left.length))];
      if (!t) return;
      g.ground.take(t.x, t.y, t.uid);
      this.tell(st, `Someone has been here while you were away: the ${t.name} gone.`);
    } finally {
      g.ground.floor = floor;
    }
  }

  // ---- The tax ------------------------------------------------------------------------------------

  private taxDay(h: Homestead, st: HomeState, day: number): void {
    const town = this.taxTown(st), now = day * DAY, law = this.s.law;
    if (!town) return;
    const r = this.rnd(h, 'tax', day), t = st.tax;
    if (!t) {
      if (st.fame >= TAX_FAME) st.tax = { dueAt: now + (4 + r() * 10) * DAY, missed: 0 };
      return;
    }
    if (t.refused !== undefined) {
      // Answered for at a court since: the slate is clean till the next.
      if (!law.wanted(town.id) && now - t.refused > DAY) this.settled(st);
      return;
    }
    // Come and gone, with no one there: he leaves word, and it grows.
    if (now > t.dueAt + TAX_WAIT_D * DAY && this.away(h)) {
      // (The wanderer's husband or wife, at home, has it out of the jar: game/home/marriage.ts.)
      const due = t.owed ?? this.assess(h);
      if (this.s.marriage.pays(h.id, due)) {
        this.settled(st);
        return this.tell(st, `The tax-collector of ${st.land!.realm!.name} has been, and was given ${moneyText(due)} out of the jar, and a chair to drink something in.`);
      }
      t.missed++;
      t.owed = Math.round((t.owed ?? this.assess(h)) * TAX_LATE);
      if (t.missed >= TAX_MISSES) {
        this.refuse(h);
        return this.tell(st, `A paper is nailed to the post, with ${st.land!.realm!.name}'s seal: the tax on this homestead has been called for three times and not paid. It is taken for a refusal.`);
      }
      t.dueAt = now + 14 * DAY;
      this.tell(st, `A paper is nailed to the post: the tax-collector of ${st.land!.realm!.name} has been, and found no one. ${moneyText(t.owed)} is owing; he will come again.`);
    }
  }

  /** What the collector asks. */
  owed(h: Homestead): number {
    const t = this.state(h).tax;
    if (!t) return 0;
    return (t.owed ??= this.assess(h));
  }

  /** Paid (or answered for): nothing more till the next. */
  settled(st: HomeState): void {
    st.tax = { dueAt: this.g.time + TAX_EVERY_D * DAY, missed: 0 };
  }

  /** The rest to be paid another day. */
  putOff(h: Homestead, owed: number, days: number): void {
    const t = this.state(h).tax;
    if (!t) return;
    t.owed = owed;
    t.dueAt = this.g.time + days * DAY;
    t.missed = Math.max(0, t.missed);
  }

  /** Refused: a crime against the realm, told to the town, and in time its men come. */
  refuse(h: Homestead): void {
    const st = this.state(h), town = this.taxTown(st), t = st.tax, now = this.g.time;
    if (!t || !town || t.refused !== undefined) return;
    const owed = this.owed(h);
    t.refused = now;
    t.menAt = now + (MEN_D[0] + this.rnd(h, 'men', Math.floor(now / DAY))() * (MEN_D[1] - MEN_D[0])) * DAY;
    this.s.law.charge(town, 'evasion', st.land!.realm!.name, now, owed);
    this.s.reputation.deed('criminal', 2, 2, { ...(st.land!.region ? { region: st.land!.region } : {}), realm: st.land!.realm! });
  }

  /** The realm's men beaten off, or come in vain: they come again. */
  menAgain(h: Homestead): void {
    const t = this.state(h).tax;
    if (t) t.menAt = this.g.time + MEN_AGAIN_D * DAY;
  }

  // ---- Callers -------------------------------------------------------------------------------------

  private call(h: Homestead, st: HomeState, now: number): void {
    const s = this.s, ev = s.events, hour = (now % DAY) / 3600;
    if (s.passing || ev.pressing() || s.state.dead || [...s.people.all()].some((r) => r.fight?.foe === 'player')) return;
    const day = hour >= 8 && hour < 18.5, send = (k: EventKind) => void ev.sendFor(k, 'wilds');
    const t = st.tax;
    if (day && t?.menAt !== undefined && now >= t.menAt) {
      t.menAt = now + 3 * DAY;
      return send('bailiffs');
    }
    if (day && t && t.refused === undefined && now >= t.dueAt && this.taxTown(st)) {
      // (Unanswered, he comes again in a couple of days.)
      t.dueAt = now + 2 * DAY;
      return send('taxman');
    }
    if (day && st.coming) return send('settlers');
    const gap = callGap(st.fame, openness(st.land!)) * DAY;
    if (st.callAt === undefined || now - st.callAt > 5 * DAY) st.callAt = now + gap * (0.3 + 0.7 * s.game.dice.random());
    if (now < st.callAt || st.fame < CALL_FAME) return;
    const raid = st.fame >= RAID_FAME && (st.raided === undefined || now - st.raided > RAID_AGAIN_D * DAY) && s.homesteads.plans.some((p) => p.home === h.id && p.done) && !((s.health()?.pain() ?? 0) > 0.3);
    const kinds: [EventKind, number][] = day ? [['guest', 3], ['beggar', 2], ['hawker', 2.5], ...(raid ? [['raiders', (s.hamlet.has(h.id, 'bell') ? 0.35 : 0.7) * (s.village.walled(h) ? WALL.raidsLess : 1) * (s.contracts.guarding(h.id) ? GUARDED : 1)] as [EventKind, number]] : [])] : raid && (hour >= 20 || hour < 4) ? [['raiders', 0.5], ['guest', 1.5]] : hour < 21 && hour >= 18 ? [['guest', 3]] : [];
    if (!kinds.length) return;
    st.callAt = now + gap * (0.6 + 0.8 * s.game.dice.random());
    let roll = s.game.dice.random() * kinds.reduce((n, [, w]) => n + w, 0);
    const k = kinds.find(([, w]) => (roll -= w) < 0)?.[0] ?? kinds[0][0];
    if (k === 'raiders') {
      st.raided = now;
      s.village.raided(h);
    }
    send(k);
  }

  /** Someone who was well used here speaks of it. */
  spokenOf(h: Homestead, by: number): void {
    const st = this.state(h);
    st.fame = Math.max(0, Math.min(100, st.fame + by));
  }

  // ---- A notice for settlers ------------------------------------------------------------------------

  /** The homestead a notice in a town would be for: the nearest of the wanderer's. */
  private wanting(): Homestead | undefined {
    const g = this.g;
    return [...this.s.homesteads.list].sort((a, b) => Math.hypot(a.x - g.px, a.y - g.py) - Math.hypot(b.x - g.px, b.y - g.py))[0];
  }

  whyNoNotice(): string | null {
    const h = this.wanting(), st = h && this.state(h);
    if (!h || !st) return 'You have no homestead.';
    if (st.notice !== undefined || st.coming) return 'You have a notice up already: give it time.';
    if (this.s.neighbours.of(h.id).length >= this.s.hamlet.room(h.id)) return 'There are households enough about your homestead.';
    return (this.s.player?.get(Inventory)?.money() ?? 0) < NOTICE_COST ? 'You have not the coin.' : null;
  }

  postNotice(): string {
    const why = this.whyNoNotice(), h = this.wanting();
    if (why || !h) return why ?? '';
    this.s.player!.need(Inventory).pay(NOTICE_COST);
    this.s.player!.changed();
    this.state(h).notice = this.g.time + NOTICE_FOR * DAY;
    this.g.time += 600;
    return 'You pay the clerk, and your notice goes up: good land for the asking by your homestead, for honest folk who will build on it. Those who read it will find their own way there. Be at home to welcome them.';
  }

  // ---- In words ------------------------------------------------------------------------------------

  /** How the homestead stands in the world, for its window. */
  lines(h: Homestead): string[] {
    const st = this.state(h), out: string[] = [], t = st.tax, town = this.taxTown(st), now = this.g.time;
    out.push(`How known: ${fameWord(st.fame)}.${st.land ? ` ${st.land.near ? `${st.land.near.name} lies ${st.land.near.km < 1 ? 'close by' : `${Math.round(st.land.near.km)} km off`}` : 'No settlement lies within a day\'s walk'}${st.land.realm ? `, in the lands of ${st.land.realm.name}` : ''}.` : ''}`);
    if (t && town) out.push(t.refused !== undefined ? `Tax: refused. ${st.land!.realm!.name} counts it a crime, and its men will come.` : t.owed ? `Tax: ${moneyText(t.owed)} owing to ${st.land!.realm!.name}.` : `Tax: nothing owing. The collector comes next in about ${Math.max(1, Math.round((t.dueAt - now) / DAY))} days.`);
    if (st.notice !== undefined) out.push('Your notice for settlers is up.');
    return out;
  }

  // ---- Saving ---------------------------------------------------------------------------------------

  export(): HomeWorldSave {
    const live = [...this.states].filter(([id]) => this.s.homesteads.list.some((h) => h.id === id));
    return live.length ? { world: Object.fromEntries(live.map(([id, st]) => [id, JSON.parse(JSON.stringify(st)) as HomeState])) } : {};
  }

  import(d: HomeWorldSave | undefined): void {
    this.states = new Map(Object.entries(d?.world ?? {}).map(([id, st]) => [id, { ...st }]));
    this.asked.clear();
  }
}
