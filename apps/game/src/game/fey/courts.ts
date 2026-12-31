/**
 * The hidden villages of the faeries, and work for their courts (docs/design/fey.md, N60b; rules/fey-courts.ts, their words and numbers;
 * game/quests/tpl-fey.ts, the work).
 *
 * - **A ring of mushrooms,** a few kilometres out from about half of the settlements, each one court's. Seen by coming upon it, or told of
 *   by a court's folk to a friend.
 * - **Stepped into** at dusk, by night or at dawn (or by a friend, whenever they like), there is a village about it, and its lord or lady
 *   in the high seat. Walked away from, there is the ring, and the grass.
 * - **Time there** is not time here: whoever eats at their table or joins the dance finds, going out, how long it was.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { objectId } from '@worldforge/core/local/tiles';
import { Needs } from '../../actors/needs';
import { AWAY, BOON_AT, COURT_WORK, DANCE, HALL, REST_D, RING, TABLE, TOLD_AT, VILLAGE, WORK_AT, WORTH } from '../../rules/fey-courts';
import { COURTS, FOE, FRIEND, GIFTS, type Court, type FeyKind, type Gift } from '../../rules/fey';
import { cap, cheb, DAY, kmBetween } from '../../util';
import type { Resident } from '../../world/population';
import { needsMet, passDays } from '../meanwhile';
import { lay, open, residentOf } from '../quests/deeds';
import { dirTo } from '../quests/geo';
import type { Quest, RoleRef } from '../quests/model';
import { TEMPLATE_BY_ID } from '../quests/templates';
import type { PlaySession } from '../session';
import type { Fey, Said } from './fey';

export interface Ring {
  /** The settlement it is by, and which court's it is. */
  id: string;
  by: string;
  court: Court;
  lon: number;
  lat: number;
  laid?: { x: number; y: number };
  /** Seen, or told of; and nowhere to be found after all (no ground for it). */
  known?: boolean;
  none?: boolean;
}
export interface CourtsData {
  rings: Record<string, Ring>;
  /** The village the wanderer is in: what stood where, and the days that will have gone by. */
  in?: { ring: string; tiles: [number, number, number][]; days: number; ate?: boolean; danced?: boolean };
  /** What a court's own gift was; when it has work again, and the last it gave. */
  boon: Partial<Record<Court, Gift>>;
  free: Partial<Record<Court, number>>;
  last: Partial<Record<Court, string>>;
}
/** How near a ring must be to be looked for at all (km), and to be seen for what it is (tiles). */
const ABOUT_KM = 0.4, SEEN = 14;
const BOONS: Gift[] = ['veil', 'sight', 'water', 'luck', 'bed'];

export class Courts {
  d: CourtsData = Courts.fresh();
  static readonly IDS: ReadonlySet<string> = new Set(['fey:step', 'fey:out']);
  private spoken: Quest | null = null;
  private asked = '';
  private leaving = false;
  /** A ring being laid: the ground redrawn is a turn of its own. */
  private laying = false;

  constructor(private readonly s: PlaySession, private readonly fey: Fey) {}

  static fresh(): CourtsData {
    return { rings: {}, boon: {}, free: {}, last: {} };
  }
  private get now(): number {
    return this.s.game.time;
  }

  // ---- The rings -----------------------------------------------------------------------------------------

  /** The rings by the settlements of the country about, set once for each and kept. */
  private survey(): void {
    const key = this.s.quests.hereKey().key, towns = this.s.quests.countryOf(key)?.towns;
    if (this.asked === key || !towns || towns.length < 2) return;
    this.asked = key;
    for (const t of towns) {
      const r = mulberry32(hashString(`${this.s.o.settings.seed}#ring#${t.id}`));
      if (this.d.rings[t.id] || r() >= RING.chance) continue;
      // (On the way to the nearest other settlement, and aside from it: so that there is land there.)
      const to = towns.filter((x) => x.id !== t.id).sort((a, b) => kmBetween(t.lon, t.lat, a.lon, a.lat) - kmBetween(t.lon, t.lat, b.lon, b.lat))[0];
      const far = kmBetween(t.lon, t.lat, to.lon, to.lat), f = Math.min(0.6, (RING.km[0] + r() * (RING.km[1] - RING.km[0])) / Math.max(0.1, far)), dx = to.lon - t.lon, dy = to.lat - t.lat, off = (r() - 0.5) * 0.7 * f;
      this.d.rings[t.id] = { id: t.id, by: t.name, court: r() < 0.5 ? 'seelie' : 'unseelie', lon: t.lon + dx * f - dy * off, lat: t.lat + dy * f + dx * off };
    }
  }
  private nearest(pred: (r: Ring) => boolean): Ring | undefined {
    const [lon, lat] = this.s.travel.party(), km = (r: Ring) => kmBetween(lon, lat, r.lon, r.lat);
    return Object.values(this.d.rings).filter((r) => !r.none && pred(r)).sort((a, b) => km(a) - km(b))[0];
  }
  /** The ring whose middle a tile is within so many tiles of. */
  private at(x: number, y: number, within: number): Ring | undefined {
    return this.s.game.z === null ? Object.values(this.d.rings).find((r) => r.laid && cheb(r.laid, x, y) <= within) : undefined;
  }
  turn(): void {
    this.survey();
    const g = this.s.game, [lon, lat] = this.s.travel.party(), here = this.d.in;
    if (here) {
      const c = this.d.rings[here.ring]?.laid;
      if (!c || g.z !== null || cheb(c, g.px, g.py) > AWAY) return this.soon();
      this.folk(this.d.rings[here.ring], c);
    }
    if (g.z !== null) return;
    for (const r of Object.values(this.d.rings)) {
      if (r.none || (r.laid && r.known) || kmBetween(lon, lat, r.lon, r.lat) > ABOUT_KM) continue;
      r.laid ??= this.lays(r);
      if (r.laid && !r.known && cheb(r.laid, g.px, g.py) <= SEEN && g.isVisible(r.laid.x, r.laid.y)) {
        r.known = true;
        this.fey.d.known = true;
        g.say(RING.seen);
      }
    }
  }
  private lays(r: Ring): { x: number; y: number } | undefined {
    if (this.laying) return undefined;
    this.laying = true;
    const g = this.s.game, [mx, my] = this.s.travel.frame.fromLL(r.lon, r.lat), at = { x: Math.floor(mx / 1.5), y: Math.floor(-my / 1.5) }, got = lay({ s: this.s }, { spot: { lon: r.lon, lat: r.lat, name: RING.name, set: 'ring' } });
    this.laying = false;
    // (Near enough to have been laid, and no room for it: it is somewhere else, and nobody knows where.)
    if (!got && cheb(at, g.px, g.py) < 40 && g.map.loaded(at.x, at.y)) r.none = true;
    return got ?? undefined;
  }
  /** Told of by one of a court's folk: the nearest of theirs not yet known. */
  tells(court: Court): string {
    this.asked = '';
    this.survey();
    const r = this.nearest((x) => x.court === court && !x.known);
    if (!r) return this.nearest((x) => x.court === court) ? 'You know the way to us already. Have you forgotten? People do.' : 'Not in this country. We had one here, but somebody built a mill on it.';
    r.known = true;
    const [lon, lat] = this.s.travel.party(), km = kmBetween(lon, lat, r.lon, r.lat);
    this.s.game.say('There is a ring marked on your map.');
    return `There is a ring by ${r.by}, ${km < 1.5 ? 'hardly a step' : `${Math.round(km)} km`} to the ${dirTo({ lon, lat }, r)} of where you stand. Come at dusk, and step over it, not on it. Leave your iron at home.`;
  }
  destinations(): { id: string; name: string; note: string; lon: number; lat: number }[] {
    return Object.values(this.d.rings).filter((r) => r.known && !r.none).map((r) => ({ id: `ring:${r.id}`, name: `The ring by ${r.by}`, note: `${COURTS[r.court].name}`, lon: r.lon, lat: r.lat }));
  }

  // ---- In and out ---------------------------------------------------------------------------------------------

  private late(): boolean {
    const t = (this.now % DAY) / 3600, { rise, set } = this.s.people.sun;
    return t >= set - 1.5 || t < rise + 1;
  }
  actions(x: number, y: number): { id: string; label: string; why: string | null }[] {
    const g = this.s.game, r = this.at(x, y, 3);
    if (!r || !this.fey.here || cheb(r.laid!, g.px, g.py) > 4) return [];
    if (this.d.in) return [{ id: 'fey:out', label: 'Step out over the ring', why: null }];
    return [{ id: 'fey:step', label: 'Step into the ring', why: this.fey.iron() ? 'You have iron in your hand, and find that you do not like to.' : this.late() || this.fey.d[r.court] >= FRIEND ? null : 'It is a ring of mushrooms, and nothing happens. (At dusk, by night, or at dawn.)' }];
  }
  act(id: string): void {
    const g = this.s.game, r = this.at(g.px, g.py, 5);
    if (id === 'fey:out') this.out();
    else if (r && !this.actions(g.px, g.py).some((a) => a.why)) this.enter(r);
  }
  enter(r: Ring): void {
    const s = this.s, g = s.game, c = r.laid;
    if (!c || this.d.in) return;
    this.fey.d.known = r.known = true;
    if (this.fey.d[r.court] <= FOE) {
      this.pass(1);
      g.say(HALL.barred, undefined, 'hurt');
      return;
    }
    const tiles: [number, number, number][] = [];
    for (const [dx, dy, name] of VILLAGE[r.court]) {
      const id = objectId(name), x = c.x + dx, y = c.y + dy;
      if (!id || !open({ s }, x, y) || (x === g.px && y === g.py) || s.people.at(x, y, null)) continue;
      tiles.push([x, y, g.map.objectAt(x, y, null)]);
      g.map.setObjectAt(x, y, null, id);
    }
    this.d.in = { ring: r.id, tiles, days: 0 };
    g.say(HALL.enter[r.court]);
    this.folk(r, c);
    s.redraw();
  }
  /** Those of the village, kept about it while the wanderer is there. */
  private folk(r: Ring, c: { x: number; y: number }): void {
    HALL.folk[r.court].forEach((k: FeyKind, i) => {
      const id = this.idOf(r, k, i), a = (i * 2 * Math.PI) / HALL.folk[r.court].length;
      if (!residentOf({ s: this.s }, id)?.present) this.fey.bring(id, i ? { x: c.x + Math.round(Math.cos(a) * 5), y: c.y + Math.round(Math.sin(a) * 5), z: null } : { x: c.x, y: c.y - 7, z: null }, 0, 3);
    });
  }
  private idOf(r: Ring, k: FeyKind, i: number): string {
    return `fey:${k}:${r.court === 'seelie' ? 'S' : 'U'}-${hashString(r.id).toString(36)}-${i}`;
  }
  /** Whether one is of a village; and whether they are its lord or lady. */
  static ofVillage(id: string): boolean {
    return /^fey:[a-z_]+:[SU]-/.test(id);
  }
  static isLord(id: string): boolean {
    return /^fey:faerie:[SU]-.*-0$/.test(id);
  }
  /** Gone from the village, once the turn is over (days may go by). */
  soon(): void {
    if (this.leaving) return;
    this.leaving = true;
    setTimeout(() => this.out(), 0);
  }
  out(): void {
    const s = this.s, g = s.game, at = this.d.in;
    this.leaving = false;
    if (!at) return;
    const r = this.d.rings[at.ring];
    this.d.in = undefined;
    this.spoken = null;
    for (const [x, y, id] of at.tiles) g.map.setObjectAt(x, y, null, id);
    for (const p of [...s.people.everyone()]) if (Courts.ofVillage(p.p.id)) s.people.drop(p);
    if (at.days) this.pass(at.days);
    g.say(`${HALL.leave[r?.court ?? 'seelie']} ${at.days < 1 ? HALL.same : HALL.gone.replace('{days}', at.days === 1 ? 'a day and a night' : `${at.days} days`)}`);
    g.refresh();
    s.redraw();
  }
  /** Days gone by in the world, and none of them felt. */
  private pass(days: number): void {
    passDays(this.s, days, () => needsMet(this.s));
  }

  // ---- The lord or lady, and the folk --------------------------------------------------------------------------

  options(r: Resident, iron: string | null): Said[] {
    const id = r.p.id, court = this.fey.courtOf(id), m = this.fey.mood(r), out: Said[] = [], at = this.d.in, add = (x: string, label: string, why: string | null = null) => void out.push({ id: `fe:${x}`, label, why });
    if (!Courts.ofVillage(id)) {
      if (/faerie|pixie|satyr|nymph|dryad|nixie|boggart/.test(this.fey.kindOf(id))) add('ring', 'Where do your people live?', m < TOLD_AT ? 'It would have to like you better.' : null);
      return out;
    }
    for (const o of this.s.quests.optionsFor({ personId: id, siteId: null, handover: true })) out.push({ id: o.id, label: o.label, why: o.why ?? null });
    if (at && !at.ate) add('eat', 'Eat and drink at their table');
    if (at && !at.danced) add('dance', 'Join the dance');
    if (!Courts.isLord(id)) return out;
    if (this.spoken?.state === 'offered') add('do', 'I will do it.');
    else add('work', 'Is there anything I could do for your court?', iron ?? (this.job() ? 'You have work of theirs in hand.' : this.now < (this.d.free[court] ?? 0) ? 'There is nothing until tomorrow.' : m < WORK_AT ? 'They would have to like you better.' : null));
    if (!this.d.boon[court] && m >= BOON_AT) for (const g of this.boons()) add(`boon:${g}`, `Ask, as a friend, and for nothing: ${GIFTS[g].wish}`);
    return out;
  }
  /** What a lord or lady says of themselves, and to one who comes before them; null of anyone else. */
  lordly(id: string, what: 'greets' | 'is'): string | null {
    const court = this.fey.courtOf(id), x = HALL.lord[court];
    return !Courts.isLord(id) ? null : what === 'is' ? x.is : x.greets[this.fey.d[court] >= FRIEND ? 0 : 1];
  }
  private boons(): Gift[] {
    return BOONS.filter((g) => !this.fey.has(g)).slice(0, 4);
  }
  choose(r: Resident, what: string, arg: string | undefined): string {
    const s = this.s, court = this.fey.courtOf(r.p.id), at = this.d.in, friend = this.fey.d[court] >= FRIEND, u = mulberry32(hashString(`${at?.ring}#${Math.floor(this.now / DAY)}#${what}`));
    switch (what) {
      case 'ring': return this.tells(court);
      case 'eat':
        at!.ate = true;
        at!.days += friend ? TABLE.friend : TABLE.days[0] + Math.floor(u() * (TABLE.days[1] - TABLE.days[0] + 1));
        needsMet(s);
        this.mood('Ate at the faeries\' table', 6, 10);
        return HALL.eaten;
      case 'dance':
        at!.danced = true;
        at!.days += friend ? DANCE.friend : DANCE.days[0] + Math.floor(u() * (DANCE.days[1] - DANCE.days[0] + 1));
        s.advance(3 * 3600);
        this.fey.regards(court, DANCE.regard);
        this.mood('Danced in the ring', 10, 20);
        s.player!.need(Needs).d.fatigue = Math.min(90, s.player!.need(Needs).d.fatigue + 25);
        return HALL.danced;
      case 'work': {
        const q = this.make(r, court);
        if (!q) return 'Not today. Everything is as we would have it, which is very dull.';
        this.spoken = q;
        return q.text;
      }
      case 'do': {
        const q = this.spoken!;
        this.spoken = null;
        s.game.say(s.quests.take(q));
        return 'Good. We shall know when it is done; but come and say so. It is the saying that we like.';
      }
      case 'boon':
        this.d.boon[court] = arg as Gift;
        this.fey.gives(arg as Gift, r, court);
        return `There. ${GIFTS[arg as Gift].have} For nothing. I do not think I have ever said that before. For nothing! How odd it tastes.`;
    }
    return 'Not now.';
  }
  private mood(text: string, value: number, days: number): void {
    this.s.world.bus.send('actor.moodlet', { id: 'fey', text, value, until: this.now + days * DAY }, { to: this.s.player!.id });
  }

  // ---- Their work ---------------------------------------------------------------------------------------------

  job(): Quest | undefined {
    return this.s.quests.active().find((q) => /^f[su]_/.test(q.template));
  }
  private make(r: Resident, court: Court): Quest | null {
    const s = this.s, [lon, lat] = s.travel.party(), here = s.quests.countryOf(s.quests.hereKey().key);
    if (!here) return null;
    const n = Math.floor(this.now / DAY), roll = mulberry32(hashString(`${s.o.settings.seed}#${r.p.id}#work#${n}`));
    const list = COURT_WORK[court].map((id) => ({ id, u: roll() * (id === this.d.last[court] ? 0.2 : 1) })).sort((a, b) => b.u - a.u), to = here.towns[Math.floor(roll() * Math.min(3, here.towns.length))];
    const giver: RoleRef = { ...s.quests.personRef(r, null), lon, lat };
    for (const { id } of list) {
      const roles: Record<string, RoleRef> = to ? { to: { kind: 'site', id: to.id, name: to.name, siteId: to.id, siteName: to.name, lon: to.lon, lat: to.lat } } : {};
      const q = s.quests.make(TEMPLATE_BY_ID.get(id)!, giver, here, hashString(`${r.p.id}#${id}#${n}`), { lon, lat }, { roles });
      if (q) return q;
    }
    return null;
  }
  /** A piece of a court's work is over, and told of (game/quests.ts, `end`). */
  done(q: Quest): void {
    const court = this.ofWork(q);
    if (!court) return;
    const ways = q.parts.map((p) => p.outcome ?? ''), warned = ways.includes('warn'), any = (re: RegExp) => ways.some((x) => re.test(x));
    this.d.last[court] = q.template;
    this.d.free[court] = this.now + REST_D * DAY;
    // (Told the truth of it, or caught in the lie: they mind the one more than the other.)
    if (any(/^lie:fail$/)) this.fey.regards(court, WORTH.caught);
    else if (any(/^own$/)) this.fey.regards(court, WORTH.owned);
    else this.fey.regards(court, any(/:fail$/) ? WORTH.botched : warned ? WORTH.lied : WORTH.done);
  }
  failed(q: Quest): void {
    const court = this.ofWork(q);
    if (court) this.fey.regards(court, WORTH.failed);
  }
  private ofWork(q: Quest): Court | null {
    return q.template.startsWith('fs_') ? 'seelie' : q.template.startsWith('fu_') ? 'unseelie' : null;
  }

  // ---- For the window for trying things out ------------------------------------------------------------------------

  /** Set in a ring of a court's, wherever the wanderer is, with its village about it. */
  trial(court: Court): string {
    const s = this.s, g = s.game, ll = s.travel.frame.toLL([(g.px + 0.5) * 1.5, -(g.py + 0.5) * 1.5]), id = `trial:${court}`;
    if (this.d.in) this.out();
    const r: Ring = { id, by: 'where you stand', court, lon: ll[0], lat: ll[1] };
    r.laid = this.lays(r);
    if (!r.laid) return 'There is no open ground here for a ring.';
    this.d.rings[id] = r;
    this.enter(r);
    return `${cap(COURTS[court].name)}, about you.`;
  }
}
