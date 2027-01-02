/**
 * Ships of the wanderer's own (docs/design/water.md, W6c).
 *
 * - **Bought** at a port's yard (a riverboat where a river is sailed), sold back there, and mended. She wears at sea, and storms
 *   strain her; strained, she is slower; and at the end of it she goes down.
 * - **Sailed** with the wanderer as her master, and a crew of her own (game/water/crew.ts): a course to any port, or to any place chosen
 *   on the travel map that can be come at by water; hove to anywhere on the way. The days at sea are a voyage's
 *   (game/water/voyages.ts, `own`), with all that happens on one, and her deck is a deck like any other (game/water/deck.ts).
 * - **Lying** at a port, where dues are owed by the day; or at anchor, the wanderer rowed ashore, and back when they will. Her crew
 *   stay with her. What a port is owed it keeps her for.
 * - **Her hold** carries so many lots of cargo, with no freight to pay (game/economy/cargo.ts).
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { GROUND_TILES, objectId } from '@worldforge/core/local/tiles';
import { moneyText } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { COURSE_KM, HULLS, MEND_DAYS, mendCost, RESALE, ROW_KM, ROW_S, ROW_S_KM, soundWords, STORM, WEAR_DAY, wayOf, type Hull } from '../../rules/own-ship';
import { FENCE_SHIP } from '../../rules/piracy';
import { shipName } from '../../rules/ship';
import { an, bearing, cap, compassWord, kmBetween, DAY } from '../../util';
import type { MarketNode } from '../../worker/protocol';
import type { PlaySession } from '../session';
import { Crew, type CrewData, type Hand } from './crew';
import type { DeckData } from './deck';
import { RIVER_DOWN_KMH, RIVER_UP_KMH, type VoyageData } from './voyages';

/** How far off a haven known of is still worth a course (km). */
const HAVEN_KM = 3000;
type LL = [number, number];

export interface OwnShip {
  id: string;
  name: string;
  hull: Hull;
  /** How sound she is (1: as built; 0: gone). */
  sound: number;
  /** Where she lies: at a port, or at anchor; since when. */
  at: { lon: number; lat: number; port?: string; name: string };
  since: number;
  /** Her crew (game/water/crew.ts), and her stores (days of one's food and water). */
  crew?: CrewData;
  food?: number;
  /** On her way in under a prize crew: till when; and whether she was another's (game/water/piracy.ts). */
  due?: number;
  stolen?: boolean;
  /** What her harbour holds her for besides its dues (wages of those who have left her). */
  debt?: number;
  /** What has happened to her while the wanderer was away, told as they come aboard (game/water/raids.ts). */
  news?: string[];
  /** Her boat, where the wanderer left it on the shore (or to be put there, once the shore is on the map). */
  boat?: { x: number; y: number } | 'due';
  /** Her deck as it was left: who is aboard, and what lies about. */
  deck?: DeckData;
}
export interface ShipsData {
  own: OwnShip[];
  bought: number;
  /** Hands hired of late, not to be found on the quays again. */
  taken?: string[];
}
export interface Dest {
  id?: string;
  name: string;
  lon: number;
  lat: number;
}
export interface Course {
  to: Dest;
  pts: LL[];
  km: number;
  hours: number;
}

export class Ships {
  own: OwnShip[] = [];
  private bought = 0;
  readonly crew: Crew;

  constructor(private readonly s: PlaySession) {
    this.crew = new Crew(s, this);
  }

  private get g() {
    return this.s.game;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }

  /** The ship the wanderer is aboard of now, if she is their own. */
  aboard(v: VoyageData | null = this.s.voyages.v): OwnShip | undefined {
    return v?.own ? this.own.find((x) => x.id === v.own) : undefined;
  }
  /** Those lying at a port. */
  at(port: string): OwnShip[] {
    return this.own.filter((x) => x.at.port === port && x !== this.aboard());
  }
  /** Lots of her hold taken up: cargo, and her stores. */
  held(ship: OwnShip): number {
    return this.cargoIn(ship) + this.crew.lots(ship);
  }
  cargoIn(ship: OwnShip): number {
    return this.s.cargo.at(ship === this.aboard() ? 'aboard' : `ship:${ship.id}`).reduce((t, l) => t + l.n, 0);
  }

  // ---- At the yard ----------------------------------------------------------------------------------

  /** What a port's yard builds (rivers are asked of the worker by the docks' window first: game/water/voyages.ts, `chart`). */
  yard(portId: string): Hull[] {
    const m = this.s.markets.at(portId), v = this.s.voyages;
    if (!m || m.tier === 'village') return [];
    return (Object.keys(HULLS) as Hull[]).filter((h) => (HULLS[h].river ? v.riverPassages(portId).length > 0 : !!m.port) && (HULLS[h].yard === 'town' || m.tier === 'city'));
  }
  /** Why one cannot be had, or null. */
  whyNotBuy(h: Hull): string | null {
    return (this.inv?.money() ?? 0) < HULLS[h].price ? 'You have not the coin.' : null;
  }
  buy(h: Hull, portId: string): string {
    const why = this.whyNotBuy(h), m = this.s.markets.at(portId), inv = this.inv;
    if (why || !m || !inv?.pay(HULLS[h].price)) return why ?? 'Not here.';
    const id = `own${++this.bought}`, name = shipName(hashString(`${this.s.o.gameId}#${id}`));
    this.own.push({ id, name, hull: h, sound: 1, at: { lon: m.lon, lat: m.lat, port: m.id, name: m.name }, since: this.g.time });
    this.s.player?.changed();
    return `${cap(name)} is yours: ${an(HULLS[h].name)}, ${HULLS[h].about}. The shipwright pats her side, and has to look away.`;
  }
  rename(ship: OwnShip, name: string): void {
    const t = name.replace(/[^\p{L}\p{N}' -]/gu, '').trim().slice(0, 32);
    if (!t) return;
    ship.name = t;
    if (ship.deck) ship.deck.name = t;
    const v = this.s.voyages.v;
    if (v?.own === ship.id && v.deck) v.deck.name = t;
  }
  worth(ship: OwnShip): number {
    return Math.round(HULLS[ship.hull].price * RESALE * (0.3 + 0.7 * ship.sound) * (ship.stolen ? FENCE_SHIP : 1));
  }
  /** One taken at sea, sent in with some of the crew (game/water/piracy.ts). */
  prize(x: { name: string; hull: Hull; sound: number; lots: [number, number][]; stolen: boolean; to: MarketNode; days: number }, hands: Hand[], from: OwnShip): OwnShip {
    const now = this.g.time, due = now + x.days * DAY, ship: OwnShip = { id: `own${++this.bought}`, name: x.name, hull: x.hull, sound: x.sound, at: { lon: x.to.lon, lat: x.to.lat, port: x.to.id, name: x.to.name }, since: due, due, food: 0, ...(x.stolen ? { stolen: true } : {}) };
    this.own.push(ship);
    this.crew.send(from, ship, hands, due);
    for (const [k, n] of x.lots) if (n > 0) this.s.cargo.lots.push({ k, n, paid: 0, at: `ship:${ship.id}`, ...(x.stolen ? { hot: true } : {}) });
    return ship;
  }
  sell(ship: OwnShip): string {
    if (!ship.at.port || ship === this.aboard()) return 'She must lie at a port.';
    if (ship.due !== undefined) return 'She has not come in yet.';
    if (ship.stolen && !this.s.piracy.haven(ship.at.port)) return 'The shipwright walks round her twice, and asks where you had her from. You find that you have somewhere to be.';
    if (this.cargoIn(ship)) return 'There is cargo of yours in her hold.';
    if (this.crew.aboard(ship).length) return 'She has a crew aboard: pay them off first.';
    const due = this.dues(ship), got = this.worth(ship) - due;
    if (got <= 0) return 'She is worth less than is owed on her.';
    this.lose(ship);
    this.inv?.earn(got);
    this.s.player?.changed();
    return `You sell ${ship.name} for ${moneyText(got)}${due ? `, what was owed on her taken out of it` : ''}, and do not look back at her from the end of the quay. Not twice, at any rate.`;
  }
  /** Mended at the yard while the wanderer waits. */
  mend(ship: OwnShip): string {
    const cost = mendCost(ship.hull, ship.sound), inv = this.inv, days = Math.max(1, Math.ceil(MEND_DAYS * (1 - ship.sound)));
    if (!cost) return 'There is nothing wrong with her.';
    if (!ship.at.port || !inv) return 'She must lie at a port.';
    if (inv.money() < cost) return `It would cost ${moneyText(cost)}, and you have not got it.`;
    inv.pay(cost);
    ship.sound = 1;
    this.s.player?.changed();
    this.s.voyages.bide(days * 24);
    return `She is careened, caulked and tarred: ${days} day${days > 1 ? 's' : ''}, and ${moneyText(cost)}. She floats like a new one.`;
  }

  // ---- What is owed ---------------------------------------------------------------------------------

  dues(ship: OwnShip): number {
    return (ship.debt ?? 0) + (ship.at.port && ship !== this.aboard() ? Math.max(0, Math.floor((this.g.time - ship.since) / DAY)) * HULLS[ship.hull].due : 0);
  }
  /** One of them no longer the wanderer's: sold, sunk or taken. */
  lose(ship: OwnShip): void {
    this.crew.free(ship);
    this.own = this.own.filter((x) => x !== ship);
  }

  // ---- Going aboard, and ashore ---------------------------------------------------------------------

  /** Km from where the wanderer stands to her. */
  off(ship: OwnShip): number {
    const [lon, lat] = this.s.travel.party();
    return kmBetween(lon, lat, ship.at.lon, ship.at.lat);
  }
  /** Why the wanderer cannot go aboard her now, or null; `port`: they are at that port's docks. */
  whyNotBoard(ship: OwnShip, port?: string): string | null {
    const s = this.s;
    if (s.voyages.active) return 'You are aboard another.';
    if (s.state.dead || s.heldWhy() || s.pursuer()) return 'Not now.';
    if (port && s.campaigns.besieger(port)) return 'There is an army about the town, and a chain across the harbour.';
    if (ship.due !== undefined) return `She is on her way in to ${ship.at.name}: ${Math.max(1, Math.ceil((ship.due - this.g.time) / DAY))} days yet.`;
    if (ship.at.port) return ship.at.port !== port ? `She lies at ${ship.at.name}: go to the docks there.` : this.dues(ship) > (this.inv?.money() ?? 0) ? `The harbourmaster will not let her go till he has his ${moneyText(this.dues(ship))}.` : null;
    if (s.state.mode === 'deep' || s.belowLand()) return 'Not down here.';
    if (s.state.mode === 'local' && (this.g.z !== null || this.g.aloft)) return 'Come down to the shore first.';
    return this.off(ship) > ROW_KM ? `She lies at anchor ${Math.round(this.off(ship))} km off, by ${ship.at.name}.` : null;
  }
  /** Aboard: she lies where she is, for the wanderer to say where she goes. */
  board(ship: OwnShip, port?: string): string | null {
    const why = this.whyNotBoard(ship, port), s = this.s, g = this.g;
    if (why) return why;
    const due = this.dues(ship), row = ship.at.port ? 0 : this.off(ship);
    this.unbeach(ship);
    if (due) this.inv?.pay(due);
    ship.debt = undefined;
    s.raids.rowing(ship);
    if (!ship.at.port) s.voyages.bide((ROW_S + ROW_S_KM * row) / 3600);
    g.say(ship.at.port ? `You go aboard ${ship.name}${due ? `, the harbour's ${moneyText(due)} paid` : ''}.` : `You row out to ${ship.name}, and hands reach down to you over the side.`);
    // (Those of her crew who have been ashore with the wanderer, to their posts.)
    this.crew.tick(g.time);
    this.crew.back(ship);
    s.voyages.v = this.lying(ship, { lon: ship.at.lon, lat: ship.at.lat, name: ship.at.name, ...(ship.at.port ? { id: ship.at.port } : {}) });
    s.cargo.move(`ship:${ship.id}`, 'aboard');
    s.travel.stop();
    s.toTravelAt(ship.at.lon, ship.at.lat, { quiet: true });
    if (ship.at.port) this.crew.inPort(ship);
    for (const t of ship.news ?? []) g.say(t);
    ship.news = undefined;
    s.raids.met(ship);
    s.player?.changed();
    return null;
  }
  /** Her voyage while she lies somewhere: no way to make. */
  private lying(ship: OwnShip, d: Dest): VoyageData {
    const at: LL = [d.lon, d.lat], party = this.s.voyages.company();
    return {
      from: d.id ?? '', fromName: d.name, to: d.id ?? '', toName: d.name, kind: HULLS[ship.hull].river ? 'river' : 'ship', cls: 'cabin', km: 0, done: 0, hours: 0, base: 1, moved: 0, hold: 0, leg: 0, a: at, b: at, path: [at, at], cum: [0, 0], pay: 0, event: null, stops: [],
      seed: hashString(`${this.s.o.settings.seed}#own#${ship.id}#${Math.floor(this.g.time / DAY)}`), own: ship.id, hull: HULLS[ship.hull].plan, lying: true, ...(ship.deck ? { deck: ship.deck } : {}), ...(party.length ? { party } : {}),
    };
  }

  /** Whether she lies where there is a port to go ashore at. */
  port(v: VoyageData | null = this.s.voyages.v): MarketNode | undefined {
    return v?.lying && v.to ? this.s.markets.at(v.to) : undefined;
  }
  /** Moored at a port, her crew paid to the day and left aboard; the wanderer ashore there. */
  moor(): MarketNode | null {
    const s = this.s, v = s.voyages.v, ship = this.aboard(), m = this.port();
    if (!v || !ship || !m) return null;
    this.crew.inPort(ship);
    this.release({ lon: m.lon, lat: m.lat, port: m.id, name: m.name });
    this.g.say(`${cap(ship.name)} is made fast at ${m.name}${ship.crew ? ', and her crew left aboard, on their wages' : ''}.`);
    return m;
  }
  /** Rowed ashore from where she lies: the nearest landing the worker finds. Returns why not, or null. */
  async ashore(): Promise<string | null> {
    const s = this.s, v = s.voyages.v, ship = this.aboard();
    if (!v?.lying || !ship) return 'She is under way.';
    const [lon, lat] = s.voyages.at(), to = await s.world.request?.('landfall', { lon, lat, km: ROW_KM }).catch(() => null);
    if (!to) return `There is no land within ${ROW_KM} km to row to.`;
    if (s.voyages.v !== v) return null;
    this.release({ lon, lat, name: to.name || v.toName });
    s.voyages.bide((ROW_S + ROW_S_KM * to.km) / 3600);
    s.toLocalAt(to.lon, to.lat);
    ship.boat = 'due';
    this.g.say(`You row ashore, ${to.km < 1 ? 'a few hundred metres' : `${Math.round(to.km)} km`}, and leave the boat at the water's edge. ${cap(ship.name)} rides at her anchor behind you. (Her boat takes you back; or Shift+B, by the shore.)${s.raids.warns(ship)}`);
    return null;
  }

  // ---- Her boat on the shore ------------------------------------------------------------------------

  /** Her boat put at the water's edge by the wanderer, when they have just rowed ashore and the place is on the map. */
  beach(): void {
    const ship = this.own.find((x) => x.boat === 'due'), g = this.g;
    if (!ship) return;
    if (this.s.state.mode !== 'local' || g.z !== null) return void (ship.boat = undefined);
    const R = 40;
    if (![[-R, -R], [R, -R], [-R, R], [R, R]].every(([dx, dy]) => g.map.loaded(g.px + dx, g.py + dy))) return;
    ship.boat = undefined;
    let far = Infinity;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const x = g.px + dx, y = g.py + dy, d = Math.hypot(dx, dy);
      if (d >= far || !(dx || dy) || !GROUND_TILES[g.map.groundAt(x, y, null)]?.water || g.map.objectAt(x, y, null)) continue;
      // (Where it can be stepped into from dry ground.)
      if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => !GROUND_TILES[g.map.groundAt(x + a, y + b, null)]?.water && g.map.passableAt(x + a, y + b, null))) continue;
      [ship.boat, far] = [{ x, y }, d];
    }
    const at = ship.boat as { x: number; y: number } | undefined;
    if (at) g.map.setObjectAt(at.x, at.y, null, objectId('rowboat')!);
    g.refresh();
  }
  private unbeach(ship: OwnShip): void {
    const b = ship.boat, m = this.g.map;
    ship.boat = undefined;
    if (b && b !== 'due' && (!m.loaded(b.x, b.y) || m.objectAt(b.x, b.y, null) === objectId('rowboat'))) m.setObjectAt(b.x, b.y, null, 0);
  }
  /** The ship whose boat lies at a tile. */
  boatOf(x: number, y: number): OwnShip | undefined {
    return this.g.z === null ? this.own.find((p) => p.boat && p.boat !== 'due' && p.boat.x === x && p.boat.y === y) : undefined;
  }
  boatWords(x: number, y: number): string | null {
    const p = this.boatOf(x, y);
    return p ? `${p.name}'s boat` : null;
  }
  /** Rowed to another tile (game/water/boats.ts). */
  boatMoved(x: number, y: number, tx: number, ty: number): void {
    const p = this.boatOf(x, y);
    if (p) p.boat = { x: tx, y: ty };
  }
  /** Which way she lies from the wanderer, and how far. */
  whereOff(ship: OwnShip): string {
    const [lon, lat] = this.s.travel.party(), km = this.off(ship), dx = (ship.at.lon - lon) * Math.cos((lat * Math.PI) / 180);
    return `${km < 1 ? 'close in' : `${Math.round(km)} km off`}, ${compassWord(bearing(dx, ship.at.lat - lat))}`;
  }

  /** The wanderer aboard no more, however it came about: she lies where it is said, or where she is, her hold and deck with her. */
  release(at?: OwnShip['at']): void {
    const s = this.s, v = s.voyages.v, ship = this.aboard();
    if (!v || !ship) return;
    const [lon, lat] = s.voyages.at();
    ship.at = at ?? { lon, lat, name: v.lying ? v.toName : `the way to ${v.toName}` };
    ship.since = this.g.time;
    // (Her people are her crew's to keep.)
    ship.deck = v.deck ? { ...v.deck, on: undefined, folk: [], roles: {}, why: {} } : undefined;
    s.cargo.move('aboard', `ship:${ship.id}`);
    // (What was marked to be sailed to is no way on foot.)
    s.travel.clear();
    if (s.voyages.v === v) s.voyages.v = null;
  }

  // ---- Under way ------------------------------------------------------------------------------------

  /** Where she might be sent from here: the ports about, the nearest first; or, for a riverboat, the towns on her river. */
  async places(): Promise<Dest[]> {
    const s = this.s, ship = this.aboard(), v = s.voyages.v;
    if (!ship || !v) return [];
    const [lon, lat] = s.voyages.at();
    if (HULLS[ship.hull].river) {
      await s.voyages.chart(v.to);
      return s.voyages.riverPassages(v.to).filter((p) => !p.why).flatMap((p) => {
        const m = s.markets.at(p.to);
        return m ? [{ id: m.id, name: m.name, lon: m.lon, lat: m.lat }] : [];
      });
    }
    return (s.markets.nodes ?? []).filter((m) => m.port && m.id !== v.to).map((m) => ({ id: m.id, name: m.name, lon: m.lon, lat: m.lat, km: kmBetween(lon, lat, m.lon, m.lat) })).filter((m) => m.km <= COURSE_KM).sort((a, b) => a.km - b.km).slice(0, 10).map(({ id, name, lon: x, lat: y }) => ({ id, name, lon: x, lat: y })).filter((m) => !s.piracy.shut(m.id) && !s.piracy.d.havens.includes(m.id)).concat(s.piracy.known().filter((m) => m.id !== v.to && kmBetween(lon, lat, m.lon, m.lat) <= HAVEN_KM).map((m) => ({ id: m.id, name: `${m.name} (a haven)`, lon: m.lon, lat: m.lat })));
  }
  /** The place chosen on the travel map, if there is one to make for. */
  chosen(): Dest | null {
    const t = this.s.travel, ship = this.aboard();
    if (!t.dest || !ship || HULLS[ship.hull].river) return null;
    const m = t.destSite?.id ? this.s.markets.at(t.destSite.id) : undefined;
    return m?.port ? { id: m.id, name: m.name, lon: m.lon, lat: m.lat } : { name: t.destName || 'the place marked on the map', lon: t.dest[0], lat: t.dest[1] };
  }

  /** A course plotted from where she lies (asked of the worker): how far, and how long; or why there is none. */
  async plot(to: Dest): Promise<Course | string> {
    const s = this.s, ship = this.aboard(), v = s.voyages.v;
    if (!ship || !v) return 'You are not aboard.';
    const h = HULLS[ship.hull], from = s.voyages.at(), shut = s.piracy.shut(to.id);
    if (shut) return shut;
    if (to.id && s.epidemics.isShut(to.id)) return `${to.name} is shut against a sickness: no ship will put in there.`;
    if (h.river) {
      const l = (await s.voyages.riverWay(v.to)).find((x) => x.to === to.id);
      if (!l) return 'The river does not go there.';
      return { to, pts: l.pts, km: l.km, hours: Math.max(2, Math.ceil((l.downKm / RIVER_DOWN_KMH + (l.km - l.downKm) / RIVER_UP_KMH) / (wayOf(ship.sound) * this.crew.way(ship)))) };
    }
    const r = await s.world.request?.('seaCourse', { from, to: [to.lon, to.lat] }).catch(() => null);
    if (!r) return `There is no way to ${to.name} by water.`;
    return { to, pts: r.pts, km: r.km, hours: Math.max(1, Math.ceil((r.km / (h.kmDay * wayOf(ship.sound) * this.crew.way(ship))) * 24)) };
  }
  whyNotSail(ship: OwnShip): string | null {
    return ship.sound < 0.1 ? 'She would not get past the harbour mouth.' : this.crew.whyNotSail(ship);
  }
  /** Anchor up. */
  sail(c: Course): string | null {
    const s = this.s, ship = this.aboard(), v = s.voyages.v;
    if (!ship || !v?.lying) return 'She is under way.';
    const why = this.whyNotSail(ship);
    if (why) return why;
    if (this.port()) this.crew.inPort(ship);
    const cum = [0];
    for (let k = 1; k < c.pts.length; k++) cum.push(cum[k - 1] + kmBetween(c.pts[k - 1][0], c.pts[k - 1][1], c.pts[k][0], c.pts[k][1]));
    Object.assign(v, {
      from: v.to, fromName: v.toName, to: c.to.id ?? '', toName: c.to.name, km: Math.ceil(c.km), done: 0, hours: c.hours, base: c.hours, moved: 0, hold: 0, leg: 0, a: c.pts[0], b: c.pts[c.pts.length - 1], path: c.pts, cum, event: null, lying: undefined,
      seed: hashString(`${s.o.settings.seed}#own#${ship.id}#${Math.floor(this.g.time / 3600)}`),
    } satisfies Partial<VoyageData>);
    this.g.say(`The anchor comes up. ${cap(ship.name)} stands ${HULLS[ship.hull].river ? 'out into the stream' : 'out to sea'}, for ${c.to.name}.`);
    return null;
  }
  /** Hove to where she is, or come to where she was going: she lies there. */
  heave(): void {
    const s = this.s, v = s.voyages.v, ship = this.aboard();
    if (!v || !ship || v.lying) return;
    const there = v.done >= v.hours, [lon, lat] = there ? v.b : s.voyages.at();
    const shut = there && s.piracy.shut(v.to), d: Dest = there ? { name: shut ? `${v.toName}, out of reach of the harbour` : v.toName, lon, lat, ...(v.to && !shut ? { id: v.to } : {}) } : { name: `the way to ${v.toName}`, lon, lat };
    // (A riverboat between towns makes on for the next: there is nowhere to lie.)
    if (!there && HULLS[ship.hull].river) return;
    const deck = v.deck;
    Object.assign(v, this.lying(ship, d), { deck, seed: v.seed });
    this.g.say(there ? `${cap(ship.name)} comes to anchor ${d.id ? `at ${d.name}` : `by ${d.name}`}.` : `You have her brought up into the wind. ${cap(ship.name)} lies to.`);
    if (d.id) this.crew.inPort(ship);
  }

  /** A day gone by at sea: she wears a little. */
  day(): void {
    const ship = this.aboard();
    if (ship) ship.sound = Math.max(0.02, ship.sound - WEAR_DAY);
    this.crew.tick(this.g.time);
  }
  /** A storm come through: what it has done to her, in words. */
  storm(helped: boolean, r: () => number): string {
    const ship = this.aboard();
    if (!ship) return '';
    const c = this.crew.storm(ship, helped, r), [lo, hi] = c.helped ? STORM.helped : STORM.not, was = soundWords(ship.sound);
    ship.sound -= (lo + r() * (hi - lo)) * c.harm;
    if (ship.sound <= 0) return '';
    const now = soundWords(ship.sound);
    return c.text + (now === was ? ' She has come through it with nothing worse than wet blankets.' : ` Somebody goes below with a lantern, and comes up again slowly: she is ${now}.`);
  }
  /** Whether she is past saving, or her crew have taken her; and then the wanderer and theirs are in the boat. */
  get sinking(): boolean {
    const ship = this.aboard();
    return !!ship && (ship.sound <= 0 || this.crew.adrift === ship.id);
  }
  async founder(): Promise<string> {
    const s = this.s, ship = this.aboard();
    if (!ship) return '';
    const [lon, lat] = s.voyages.at(), to = (await s.world.request?.('landfall', { lon, lat, km: 400 }).catch(() => null)) ?? { lon: s.voyages.v!.a[0], lat: s.voyages.v!.a[1], km: 100, name: '' };
    s.deck.gone(true);
    // (Her cargo is wherever `gone` has left it.)
    s.cargo.move(`ship:${ship.id}`, 'aboard');
    s.cargo.lose(1, () => 0.999);
    const taken = this.crew.adrift === ship.id, loyal = this.crew.sides(ship).loyal.map((h) => h.p.given);
    this.crew.adrift = null;
    this.lose(ship);
    s.voyages.v = null;
    s.voyages.bide(Math.max(4, to.km / 5));
    s.toLocalAt(to.lon, to.lat);
    const r = mulberry32(hashString(ship.id)), text = taken ? `They put you over the side in the boat, with ${loyal.length ? `${loyal.length > 3 ? `${loyal.length} who would not turn` : loyal.join(' and ')}, ` : ''}a keg of water and no oars, and then, after some talk, throw down the oars. ${cap(ship.name)} makes sail. She has never looked better. It is ${to.km > 30 ? 'a long pull' : 'a short pull'} to the land${loyal.length ? ', and there they shake your hand, and go to look for another ship' : ''}.` : `${cap(ship.name)} opens along the keel, and goes down in the time it takes to say so. You get the boat away, with those who can be got into it, and row. ${to.km > 30 ? 'It is a long time.' : 'It is not far.'} ${r() < 0.5 ? 'Nobody sings.' : 'Somebody counts heads, twice.'} You come ashore with what you stand up in.`;
    this.g.say(text, undefined, 'hurt');
    return text;
  }

  // ---- Saving ---------------------------------------------------------------------------------------

  export(): ShipsData | undefined {
    return this.own.length || this.bought ? { own: this.own.map((x) => ({ ...x, at: { ...x.at }, ...(x.crew ? { crew: this.crew.export(x.crew) } : {}) })), bought: this.bought, taken: this.crew.takenNow() } : undefined;
  }
  import(d: ShipsData | undefined): void {
    this.own = (d?.own ?? []).filter((x) => x.hull in HULLS).map((x) => ({ ...x, at: { ...x.at } }));
    this.crew.begin(d?.taken);
    for (const x of this.own) if (x.crew) x.crew = this.crew.import(x, x.crew);
    this.bought = d?.bought ?? 0;
  }
}
