/**
 * What is to end the world (docs/design/great-foes.md; rules/cataclysm.ts, its stages and numbers): one at a time, on a clock of years,
 * spreading from a heart. The world goes on under it, and gets worse until someone ends it: the wanderer, or another.
 *
 * - **What it does:** the endless winter chills the weather by how deep one is in it (`climate`), and with the weather go the snow, the ice,
 *   the fields and the herbs; food and wood grow dear (`marketHit`); people leave (`fled`); its own beasts walk (`harsh`, worker/fauna.ts).
 * - **What is found out against it:** five keys, any three of them enough, each to be had in more than one way, from people of the towns.
 * - **Its end:** a fire lit at its heart. Others try for it too, seldom with any luck, the better for being told what the wanderer knows.
 * - **After:** the land heals from the edge inward, over a year; and many years on, there may be another.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, GROUND_TILES, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { personName } from '@worldforge/core/lore/names';
import { check } from '../../actors/checks';
import { Inventory } from '../../actors/items/inventory';
import type { Item } from '../../actors/items/item';
import { CATACLYSMS, type CataclysmKind, type Key, type Way } from '../../rules/cataclysm-kinds';
import {
  BEYOND, championFor, CHILL, CHILL_COLD, depthAt, ENOUGH, FALLS, FIRST_IN, forceAt, GONE_MOST, guardsFor, HEALS_D, HEART_FROM, KEYS, LATE_IN, NEXT_IN, reachAt, STAGES, takesFor, TALKED_KM,
  TRIED_FROM, TRY_EVERY_D, WIDER_FROM,
} from '../../rules/cataclysm';
import { bearing, cap, cheb, compassWord, DAY, kmBetween } from '../../util';
import type { ChunkData, MarketNode, SiteInfo } from '../../worker/protocol';
import type { Resident } from '../../world/population';
import { placeBeasts } from '../quests/contract';
import { lay, type Camped } from '../quests/deeds';
import type { Quest } from '../quests/model';
import { TEMPLATE_BY_ID } from '../quests/templates';
import { fill, moneyWords, placeName } from '../quests/words';
import type { PlaySession } from '../session';
import type { PlaceClimate } from '../weather/calendar';
import { Masters, type Master, type MasterServe } from './masters';

type At = { lon: number; lat: number };
export interface Fallen extends At { id: string; name: string; t: number; day?: number }
export interface Cataclysm {
  id: string;
  kind: CataclysmKind;
  name: string;
  heart: At;
  town: At & { id: string; name: string };
  began: number;
  /** Its stage (from 0), and when it came to it. */
  stage: number;
  at: number;
  /** What the wanderer has found out against it; and what they have passed on to others. */
  keys: Partial<Record<Key, number>>;
  told: Key[];
  known?: boolean;
  heard?: number;
  /** Whether the wanderer has seen its heart; its stones on the map; the week its beasts were last set about them; when a fire was last tried there. */
  seen?: boolean;
  c: Camped;
  week?: number;
  lit?: number;
  /** Towns that have fallen to it, and any that never will (warned in time). */
  fallen?: Fallen[];
  spared?: string[];
  /** Whoever is behind it (game/story/masters.ts); when what he keeps his life in was broken; and the wanderer in his service. */
  king?: Master;
  broken?: number;
  serve?: MasterServe;
  /** When another next tries for it, and those who have. */
  tryAt: number;
  tried: string[];
  over?: { t: number; how: 'you' | 'other'; by: string; reach: number; force: number };
}
export interface CataclysmData {
  /** The day the next begins. */
  next?: number;
  n: number;
  day: number;
  now?: Cataclysm;
  past: Cataclysm[];
  /** Whom of the towns the wanderer has asked, for what, and when. */
  asked: Record<string, number>;
}

const SAGE = /priest|monk|nun|abbot|abbess|friar|druid|scholar|scribe|sage|librarian|teacher|physician|astrologer|wizard|mage|alchemist/, HOLY = /priest|monk|nun|abbot|abbess|friar|druid|wizard|mage/;
const WILD = /hunter|trapper|shepherd|forester|woodcutter|charcoal|drover|pedlar|peddler|carter|fisher|herder/, HIGH = /reeve|mayor|councillor|alderman|captain|steward|magistrate|castellan|knight/;
/** Days before one who had nothing to say may be asked again; how near (km) the snow the folk of the wilds must live to know it. */
const AGAIN_D = 14, NEAR_IT_KM = 120;
/** What the blight takes, by the names of its tiles (core local/tiles.ts). */
const GREEN = /^(grass|forest_floor|needle_floor|moss|jungle_floor|tundra|lawn|field|vineyard|garden_bed|mound)/, LIVE_TREE = /^tree_(broadleaf|conifer|palm|jungle|mangrove|birch)/, LIVE_PLANT = /^(bush|flowers|ferns|crops|herb_patch|shrub_patch|vines)$/;
const POSTERS = ['temple', 'townhall', 'guildhall', 'keep', 'inn', 'market', 'tavern'];

export class Cataclysms {
  static readonly IDS: ReadonlySet<string> = new Set(['ct:light']);
  d: CataclysmData = { n: 0, day: -1, past: [], asked: {} };
  /** Whoever is behind it, and those who serve him (game/story/masters.ts). */
  readonly master: Masters;

  constructor(private readonly s: PlaySession) {
    this.master = new Masters(s);
  }

  private get now(): number {
    return this.s.game.time;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }
  private rnd(k: string): () => number {
    return mulberry32(hashString(`${this.s.o.settings.seed}#cataclysm#${k}`));
  }

  // ---- Where it is, and how it lies -------------------------------------------------------------------

  /** The one at work, or the one lately ended while the land heals of it. */
  private get lies(): Cataclysm | undefined {
    const last = this.d.past[this.d.past.length - 1];
    return this.d.now ?? (last?.over && this.now - last.over.t < HEALS_D * DAY ? last : undefined);
  }
  reach(c: Cataclysm): number {
    return c.over ? c.over.reach * Math.max(0, 1 - (this.now - c.over.t) / (HEALS_D * DAY)) : reachAt(c.stage, (this.now - c.at) / DAY);
  }
  private force(c: Cataclysm): number {
    return c.over ? c.over.force : forceAt(c.stage, (this.now - c.at) / DAY);
  }
  /** How hard it lies on a place, 0 to 1. */
  depth(lon: number, lat: number): number {
    const c = this.lies;
    return c ? depthAt(kmBetween(lon, lat, c.heart.lon, c.heart.lat), this.reach(c), this.force(c)) : 0;
  }
  here(): number {
    return this.depth(...this.s.travel.party());
  }
  /** A place's climate under it: colder, by how deep in it the place lies; and snow enough to fall. (By half degrees, so that the weather is not reckoned afresh for nothing.) */
  climate<T extends Pick<PlaceClimate, 'warm' | 'cold' | 'precipSummer' | 'precipWinter'>>(lon: number, lat: number, p: T): T {
    const c = this.lies, off = c && CATACLYSMS[c.kind].chill ? Math.round(this.depth(lon, lat) * CHILL * 2) / 2 : 0;
    if (!off) return p;
    return { ...p, warm: p.warm - off, cold: p.cold - off * CHILL_COLD, precipSummer: Math.max(p.precipSummer, 350), precipWinter: Math.max(p.precipWinter, 350) };
  }
  /** How thick its own beasts are about a place, for the worker (worker/fauna.ts): nothing, where it does not lie. */
  harsh(): { of: string; deep: number } | undefined {
    const c = this.lies, deep = Math.round(this.here() * 20) / 20;
    return c && deep ? { of: c.kind, deep } : undefined;
  }
  marketHit(m: Pick<MarketNode, 'id' | 'lon' | 'lat'>): { food: number; wood: number; cond: number; why: string } | null {
    const c = this.lies;
    if (!c) return null;
    const x = this.depth(m.lon, m.lat), reach = this.reach(c), { dear, why } = CATACLYSMS[c.kind];
    if (this.fallen(m.id)) return { food: dear.food, wood: dear.wood, cond: -80, why };
    if (x > 0.02) return { food: 1 + (dear.food - 1) * x, wood: 1 + (dear.wood - 1) * x, cond: dear.cond * x, why };
    // (Beyond it too, bread is dearer: what grew there does not come to market.)
    const f = this.force(c), km = f >= 0.5 ? kmBetween(m.lon, m.lat, c.heart.lon, c.heart.lat) : Infinity;
    return km < reach * 2 ? { food: 1 + BEYOND * f * (1 - Math.max(0, km - reach) / reach), wood: 1, cond: -6 * f, why } : null;
  }

  // ---- What it does to the land, and to sleep -----------------------------------------------------------

  /** How far the blight has a patch of ground by the wanderer, 0 to 1: it comes in patches, each the same till it has it. */
  private patch(x: number, y: number): number {
    const c = this.lies;
    if (c?.kind !== 'blight') return 0;
    const deep = this.here();
    return deep > 0 && (hashString(`${c.id}#${x >> 3},${y >> 3}`) % 1000) / 1000 < deep * 1.1 ? deep : 0;
  }
  /** Whether nothing grows on it that is fit to eat. */
  rots(x: number, y: number): boolean {
    return this.patch(x, y) > 0;
  }
  /** The chance that water there gives one the sickness of it, or 0. */
  fouls(x: number, y: number): number {
    return this.patch(x, y) * 0.5;
  }
  /** Whether a crop is lost to it this day. */
  blights(lon: number, lat: number, plot: string, day: number): boolean {
    return this.lies?.kind === 'blight' && (hashString(`${plot}#${day}#blight`) % 1000) / 1000 < this.depth(lon, lat) * 0.06;
  }
  /** The land as it comes to the wanderer (game/session.ts, `onChunk`): under the blight, the woods dead and the grass grey, in patches. Not kept: it mends as the blight goes. */
  lays(ch: Pick<ChunkData, 'cx' | 'cy' | 'ground' | 'object'>): void {
    if (this.lies?.kind !== 'blight' || !this.here()) return;
    for (let cy = 0; cy < CHUNK; cy += 8) for (let cx = 0; cx < CHUNK; cx += 8) {
      if (!this.patch(ch.cx * CHUNK + cx, ch.cy * CHUNK + cy)) continue;
      const r = this.rnd(`${ch.cx},${ch.cy}#${cx},${cy}`);
      for (let y = cy; y < cy + 8; y++) for (let x = cx; x < cx + 8; x++) {
        const i = y * CHUNK + x, u = r();
        if (GREEN.test(GROUND_TILES[ch.ground[i]]?.name ?? '')) ch.ground[i] = G(u < 0.75 ? 'blighted' : 'dirt');
        const on = OBJECT_TILES[ch.object[i]]?.name ?? '';
        if (LIVE_TREE.test(on)) ch.object[i] = O(u < 0.12 ? 'mushroom_giant' : 'tree_dead');
        else if (LIVE_PLANT.test(on)) ch.object[i] = u < 0.3 ? O('mushrooms') : 0;
      }
    }
  }
  /** A night's sleep over a sleeping god: bad dreams, and worse the nearer; now and then one wakes standing up, facing it. */
  dreams(): void {
    const c = this.lies, x = this.here(), s = this.s, g = s.game;
    if (c?.kind !== 'god' || x < 0.05 || !s.player) return;
    const mood = (text: string, value: number) => s.world.bus.send('actor.moodlet', { id: 'sleeper', text, value, until: this.now + DAY }, { to: s.player!.id });
    if (this.master.serving()) return void mood('Slept with the sleeper', 3);
    mood('The dream again', -Math.round(2 + 6 * x));
    const n = s.needs();
    if (n) n.d.fatigue = Math.min(100, n.d.fatigue + 25 * x);
    if (g.dice.random() > 0.3 * x || g.z !== null || s.state.mode !== 'local') return void g.say('You dream of the breathing again. In the dream you are quite comfortable. You wake more tired than you lay down.');
    const [lon, lat] = s.travel.party(), dx = (c.heart.lon - lon) * Math.cos((lat * Math.PI) / 180), dy = -(c.heart.lat - lat), d = Math.hypot(dx, dy) || 1;
    for (let k = 45; k > 8; k -= 3) {
      const tx = Math.round(g.px + (dx / d) * k), ty = Math.round(g.py + (dy / d) * k);
      if (!g.map.loaded(tx, ty) || !g.map.passable(tx, ty) || !g.outdoors(tx, ty) || GROUND_TILES[g.map.ground(tx, ty)]?.water) continue;
      [g.px, g.py] = [tx, ty];
      g.say(`You wake standing up, out of doors, ${k} paces from where you lay down, with your face to the ${this.toward(c.heart)}. Your feet are cold. You had been walking for some time, and you had not been hurrying.`, undefined, 'hurt');
      g.refresh();
      return;
    }
  }

  // ---- Towns that fall to it --------------------------------------------------------------------------

  /** A town that has fallen, by its id. */
  fallen(id: string | null | undefined): Fallen | undefined {
    return id ? this.lies?.fallen?.find((f) => f.id === id) : undefined;
  }
  /** One falls (if it has not, and was not warned). */
  falls(c: Cataclysm, m: At & { id: string; name: string }): void {
    if (c.fallen?.some((f) => f.id === m.id) || c.spared?.includes(m.id)) return;
    (c.fallen ??= []).push({ id: m.id, name: m.name, lon: m.lon, lat: m.lat, t: this.now });
    this.s.markets.stir();
    if (c.known && this.s.justice.settlement() && kmBetween(...this.s.travel.party(), m.lon, m.lat) < TALKED_KM) this.s.game.say(fill(CATACLYSMS[c.kind].fallen.news, { fell: m.name }));
  }
  /** Every so many days in the dark years, one of the towns deep in it goes; never all of them, and never with the wanderer in it. */
  private takes(c: Cataclysm, day: number): void {
    if (c.stage < FALLS.from || day % FALLS.every) return;
    const p = this.s.travel.party(), fit = (this.s.markets.nodes ?? []).filter((m) => m.tier !== 'village' && !m.mine && !c.fallen?.some((f) => f.id === m.id) && !c.spared?.includes(m.id) && (hashString(`${c.id}#${m.id}#falls`) % 1000) / 1000 < FALLS.most && this.depth(m.lon, m.lat) >= FALLS.depth && kmBetween(...p, m.lon, m.lat) > 5);
    const m = fit[Math.floor(this.rnd(`${c.id}#falls#${day}`)() * fit.length)];
    if (m) this.falls(c, m);
  }
  /** In a fallen town: nobody, but what keeps it, about its streets. */
  private keeps(c: Cataclysm): void {
    const s = this.s, [lon, lat] = s.travel.party(), f = c.fallen?.find((x) => kmBetween(lon, lat, x.lon, x.lat) < 0.8), day = Math.floor(this.now / DAY);
    if (!f || f.day === day || !s.justice.settlement()) return;
    const r = this.rnd(`${f.id}#${day}`);
    let n = 0;
    for (const [i, sp] of CATACLYSMS[c.kind].fallen.keepers.entries()) {
      const a = r() * Math.PI * 2, d = 0.0004 + r() * 0.0002;
      if (placeBeasts(s, `fell:${f.id}:${day}:${i}`, sp, { lon: lon + Math.cos(a) * d * 1.5, lat: lat + Math.sin(a) * d }, 2)) n++;
    }
    if (!n) return;
    if (f.day === undefined) s.game.say(fill(CATACLYSMS[c.kind].fallen.seen, { fell: f.name }));
    f.day = day;
  }

  /** Whether someone of the place about the wanderer has gone from it. */
  fled(id: string): boolean {
    if (!this.lies || id.includes(':')) return false;
    if (this.lies.fallen && this.fallen(this.s.justice.settlement()?.id)) return true;
    const x = this.here();
    // (Nobody goes who has the wanderer's word for something.)
    return x > 0.1 && !this.s.quests.active().some((q) => q.giver.id === id) && (hashString(`${id}#cold`) % 1000) / 1000 < GONE_MOST * x;
  }
  /** Whether people are on the road away from it, about the wanderer. */
  flight(): Cataclysm | null {
    const c = this.d.now;
    return c && c.stage >= 1 && kmBetween(...this.s.travel.party(), c.heart.lon, c.heart.lat) < this.reach(c) + 60 ? c : null;
  }

  // ---- As the years go --------------------------------------------------------------------------------

  /** One begins: its heart by the coldest of the towns some way off from the wanderer, beside a road out of it. */
  begin(range: [number, number] = HEART_FROM, of?: CataclysmKind): Cataclysm | null {
    if (this.d.now) return null;
    // (Never the same kind twice running.)
    const last = this.d.past[this.d.past.length - 1]?.kind, kinds = (Object.keys(CATACLYSMS) as CataclysmKind[]).filter((k) => k !== last), kind = of ?? kinds[Math.floor(this.rnd(`kind#${this.d.n + 1}`)() * kinds.length)];
    const nodes = this.s.markets.nodes ?? [], [lon, lat] = this.s.travel.party(), r = this.rnd(`begins#${this.d.n + 1}`);
    const fit = nodes.filter((m) => {
      const km = kmBetween(lon, lat, m.lon, m.lat);
      return !m.mine && km >= range[0] && km <= range[1] && m.nb.some((x) => !x[2] && nodes[x[0]]);
    }).sort((a, b) => Math.abs(b.lat) - Math.abs(a.lat));
    const town = fit[Math.floor(r() * Math.min(4, fit.length))];
    if (!town) return null;
    const ways = town.nb.filter((x) => !x[2] && nodes[x[0]]).map((x) => nodes[x[0]]), to = ways[Math.floor(r() * ways.length)], f = Math.min(0.45, (10 + r() * 12) / Math.max(1, kmBetween(town.lon, town.lat, to.lon, to.lat)));
    const n = ++this.d.n, t = CATACLYSMS[kind].title;
    this.d.now = {
      id: `w${n}`, kind, name: t[Math.floor(r() * t.length)], heart: { lon: town.lon + (to.lon - town.lon) * f + (r() - 0.5) * 0.03, lat: town.lat + (to.lat - town.lat) * f + (r() - 0.5) * 0.03 },
      town: { id: town.id, name: town.name, lon: town.lon, lat: town.lat }, began: this.now, stage: 0, at: this.now, keys: {}, told: [], c: {}, tryAt: Infinity, tried: [],
    };
    return this.d.now;
  }
  /** Brought on to a stage at once, to try it out (game/testing.ts): of a kind, in place of any other at work. */
  to(stage: number, kind?: CataclysmKind): string {
    if (kind && this.d.now && this.d.now.kind !== kind) this.d.now = undefined;
    const c = this.d.now ?? this.begin(HEART_FROM, kind) ?? this.begin(WIDER_FROM, kind);
    if (!c) return 'The towns of the world are not known yet.';
    c.stage = Math.max(0, Math.min(STAGES.length - 1, stage - 1));
    c.at = this.now - 60 * DAY;
    c.tryAt = c.stage >= TRIED_FROM ? this.now + TRY_EVERY_D * DAY : Infinity;
    this.stirs();
    this.hears(c);
    return `${cap(c.name)}, by ${c.town.name}: stage ${c.stage + 1}, reaching ${Math.round(this.reach(c))} km. Its heart is ${Math.round(kmBetween(...this.s.travel.party(), c.heart.lon, c.heart.lat))} km from you.`;
  }
  private stirs(): void {
    this.s.markets.stir();
    this.s.refreshClimate();
  }

  tick(now: number): void {
    const day = Math.floor(now / DAY), d = this.d;
    if (day === d.day || !this.s.markets.nodes) return;
    d.day = day;
    if (d.next === undefined) {
      // (In a life already longer than that: before long.)
      const u = this.rnd('first')(), first = Math.round(FIRST_IN[0] + u * (FIRST_IN[1] - FIRST_IN[0]));
      d.next = day <= first ? first : day + Math.round(LATE_IN[0] + u * (LATE_IN[1] - LATE_IN[0]));
    }
    if (!d.now && day >= d.next && !this.begin() && !this.begin(WIDER_FROM)) d.next = day + 20;
    if (this.lies) this.stirs();
    // (The land mended about a fallen town, there are people in it again.)
    const l = this.lies;
    if (l?.over && l.fallen) l.fallen = l.fallen.filter((f) => this.depth(f.lon, f.lat) > 0);
    const c = d.now;
    if (!c) return;
    this.takes(c, day);
    while (now - c.at >= STAGES[c.stage].days * DAY) {
      c.at += STAGES[c.stage].days * DAY;
      c.stage++;
      if (c.stage === TRIED_FROM) c.tryAt = c.at + TRY_EVERY_D * DAY;
    }
    while (d.now && now >= c.tryAt) this.tries(c);
    if (d.now) this.hears(c);
  }
  /** Come to a place where it is spoken of, or come under it: told, once for each stage. */
  private hears(c: Cataclysm): void {
    const w = this.words(c), def = CATACLYSMS[c.kind].stages[c.stage], near = kmBetween(...this.s.travel.party(), c.heart.lon, c.heart.lat) < this.reach(c) + TALKED_KM;
    if (c.stage < 1 || (c.heard ?? 0) >= c.stage || !near || !this.s.justice.settlement()) return;
    c.heard = c.stage;
    const news = !c.known || c.stage === 1;
    c.known = true;
    this.s.game.stopRun = true;
    this.s.game.say(`${cap(fill(def.told, w))}${news ? ' (Journal, Great foes.)' : ''}`);
  }
  private words(c: Cataclysm): Record<string, string> {
    const [lon, lat] = this.s.travel.party(), km = Math.round(kmBetween(lon, lat, c.town.lon, c.town.lat));
    return { name: c.name, town: c.town.name, km: String(km), dir: `to the ${this.toward(c.town)}` };
  }
  private toward(p: At): string {
    const [lon, lat] = this.s.travel.party();
    return compassWord(bearing((p.lon - lon) * Math.cos((lat * Math.PI) / 180), p.lat - lat));
  }

  /** Another goes to end it: most do not come back. */
  private tries(c: Cataclysm): void {
    const r = this.rnd(`${c.id}#tries#${Math.floor(c.tryAt / DAY)}`), at = c.tryAt, height = c.stage === STAGES.length - 1 ? (at - c.at) / (365 * DAY) : 0;
    c.tryAt = at + (TRY_EVERY_D + r() * TRY_EVERY_D) * DAY;
    const rv = this.s.rivals, near = rv.about(c.town.lon, c.town.lat).find((x) => rv.able(x.key) && !rv.jobOf(x.key)), female = r() < 0.4;
    const who = near && r() < 0.5 ? rv.called(near.key) : `${personName(this.s.townCulture() ?? 0, female, r).full}${r() < 0.5 ? ', a priest' : ', of nowhere in particular'}`;
    if (r() < championFor(c.told.length, height)) return this.end(c, 'other', who, at);
    c.tried.push(who);
    if (c.tried.length > 6) c.tried.shift();
    if (near && who === rv.called(near.key)) rv.rec(near.key).until = at + 90 * DAY;
  }

  // ---- What is found out ------------------------------------------------------------------------------

  keys(c: Cataclysm): number {
    return KEYS.filter((k) => c.keys[k] !== undefined).length;
  }
  private found(c: Cataclysm, k: Key): void {
    if (c.keys[k] !== undefined || c.over) return;
    c.keys[k] = this.now;
    c.known = true;
    const n = this.keys(c);
    this.s.game.say(`${CATACLYSMS[c.kind].keys[k].has} (${n >= ENOUGH ? 'You know enough against it, now.' : `${n} of the ${ENOUGH} things you need.`} Journal, Great foes.)`);
  }
  /** Shown the wanderer by one who knows (game/story/masters.ts). */
  shown(c: Cataclysm, keys: Key[]): void {
    for (const k of keys) this.found(c, k);
  }
  /** Told to others who may use it: so many things more than they knew. */
  tells(c: Cataclysm, n: number): void {
    for (const k of KEYS) if (n > 0 && k !== 'ally' && !c.told.includes(k)) {
      c.told.push(k);
      n--;
    }
  }
  /** What can be asked of someone in a town about it (game/town/conversation.ts). */
  options(r: Resident): { id: string; label: string; why: string | null }[] {
    const c = this.d.now, out = this.master.options(r);
    if (!c?.known || r.p.age < 16 || r.p.template === 'bandit' || this.master.isMaster(r.p.id) || !this.s.justice.settlement()) return out;
    const def = CATACLYSMS[c.kind], trade = r.p.trade.toLowerCase(), n = this.keys(c), money = this.inv?.money() ?? 0;
    const is: Record<Way['who'], boolean> = {
      sage: SAGE.test(trade), holy: HOLY.test(trade), high: HIGH.test(trade), old: r.p.age >= 62, smith: /smith/.test(trade) && !/gold|silver|lock/.test(trade),
      wild: WILD.test(trade) && kmBetween(...this.s.travel.party(), c.heart.lon, c.heart.lat) < this.reach(c) + NEAR_IT_KM,
    };
    const add = (id: string, label: string, why: string | null = null) => {
      const t = this.d.asked[`${r.p.id}:${id}`];
      out.push({ id: `ct:${id}`, label, why: why ?? (t !== undefined && this.now - t < AGAIN_D * DAY ? 'You have asked them, and not long ago.' : null) });
    };
    if (is.sage) add('what', c.stage ? def.ask.then : def.ask.first);
    for (const w of def.ways) {
      if (!is[w.who] || c.keys[w.key] !== undefined || (w.later && !c.stage) || (w.book && this.book())) continue;
      const lacks = w.needs !== undefined && (typeof w.needs === 'number' ? n < w.needs : c.keys[w.needs] === undefined);
      add(w.id, `${w.say}${w.cost ? ` (${moneyWords(w.cost)})` : ''}`, lacks ? w.not! : w.cost && money < w.cost ? 'You have not the coin.' : null);
    }
    if ((is.high || is.holy) && KEYS.some((k) => c.keys[k] !== undefined && k !== 'ally' && !c.told.includes(k))) add('tell', 'Write down what I know of it, and send it to whoever may use it.');
    return out;
  }
  private book(): Quest | undefined {
    return this.s.quests.active().find((q) => q.template === 'ct_book');
  }
  choose(r: Resident, id: string): string {
    if (id.startsWith('dk:')) return this.master.choose(r, id);
    const o = this.options(r).find((x) => x.id === id), c = this.d.now, s = this.s;
    if (!o || o.why || !c || !s.player) return 'Not now.';
    const what = id.slice(3), def = CATACLYSMS[c.kind];
    // (Asked once: whatever they said, they will say the same tomorrow.)
    if (what !== 'tell') this.d.asked[`${r.p.id}:${what}`] = this.now;
    if (what === 'what') {
      const need = KEYS.filter((k) => c.keys[k] === undefined).slice(0, 3).map((k) => def.keys[k].hint.split(':')[0].toLowerCase());
      return fill(def.ask.says, { ...this.words(c), need: need.length ? `Find out ${need.length > 1 ? `${need.slice(0, -1).join(', ')}, ${need[need.length - 1]}` : need[0]}. Any three such things should do.` : 'You know more of it than I do.' });
    }
    if (what === 'tell') {
      c.told = KEYS.filter((k) => c.told.includes(k) || (c.keys[k] !== undefined && k !== 'ally'));
      s.reputation.deed('hero', 4, 4, undefined, undefined, `told what is known of ${c.name} to anyone who would listen`);
      return 'I will have it copied, and every rider who goes out of here will carry one. Somebody will know what to do with it. You need not have told us. I will write that down too.';
    }
    const w = def.ways.find((x) => x.id === what);
    if (!w) return 'Not now.';
    if (w.book) return this.sendsForBook(r) ?? w.no;
    if (w.check && !(w.hero && s.reputation.knownAll().hero >= w.hero) && !check(s.player, w.check[0], { difficulty: w.check[1], now: this.now }).ok) return w.no;
    if (w.cost) {
      this.inv?.pay(w.cost);
      s.player.changed();
    }
    if (w.hours) s.advance(w.hours * 3600);
    this.found(c, w.key);
    return w.yes;
  }
  /** A scholar knows of a book, in an old place not far off (game/quests/tpl-menace.ts, `ct_book`). */
  private sendsForBook(r: Resident): string | null {
    const s = this.s, [lon, lat] = s.travel.party(), town = s.justice.settlement(), c = town && s.quests.countryOf(town.id);
    const q = c && s.quests.make(TEMPLATE_BY_ID.get('ct_book')!, s.quests.personRef(r, town.id, town.name), c, hashString(`${this.d.now!.id}#book#${r.p.id}`), { lon, lat });
    if (!q) return null;
    s.game.say(s.quests.take(q));
    return q.text;
  }
  /** Work done that bears on it (game/quests.ts, `end`). */
  done(q: Quest): void {
    if (q.template === 'ct_book' && this.d.now) this.found(this.d.now, 'name');
    this.master.done(q);
  }

  // ---- At its heart -----------------------------------------------------------------------------------

  /** Each turn on the land: a fallen town and what keeps it; its heart, and what is there. */
  turn(): void {
    const c = this.d.now, s = this.s, g = s.game;
    if (s.state.mode !== 'local' || g.z !== null || s.state.dead) return;
    if (this.lies?.fallen?.length) this.keeps(this.lies);
    if (!c || c.stage < 1) return;
    const km = kmBetween(...s.travel.party(), c.heart.lon, c.heart.lat), { heart, guards } = CATACLYSMS[c.kind];
    if (km < 4 && !c.keys.way) this.found(c, 'way');
    if (km > 0.4) return;
    c.c.spot ??= { ...c.heart, name: heart.name, set: heart.set };
    const at = lay({ s }, c.c);
    if (!at) return;
    const week = Math.floor(this.now / (7 * DAY)), n = guardsFor(c.stage, c.keys);
    if (c.week !== week) {
      const by = new Map<string, number>();
      for (let i = 0; i < n; i++) by.set(guards[i % guards.length], (by.get(guards[i % guards.length]) ?? 0) + 1);
      for (const [sp, k] of by) if (placeBeasts(s, `ct:${c.id}:${week}:${sp}`, sp, c.heart, k)) c.week = week;
    }
    if (!c.seen && cheb(at, g.px, g.py) <= 24) {
      c.seen = c.known = true;
      g.say(`${heart.seen} ${c.keys.ally ? `${heart.friends} ` : ''}(What is to be done is done here: the skill menu.)`);
    }
    this.master.turn(c, at);
  }
  /** The firewood to hand: carried, or laid down among the stones (it is more than most can carry at once). */
  private woodpile(): { it: Item; x?: number; y?: number }[] {
    const g = this.s.game, at = this.d.now?.c.spot?.laid, out: { it: Item; x?: number; y?: number }[] = (this.inv?.d.items ?? []).map((it) => ({ it }));
    if (at) for (let y = at.y - 4; y <= at.y + 4; y++) for (let x = at.x - 4; x <= at.x + 4; x++) for (const it of g.ground.at(x, y)) out.push({ it, x, y });
    return out.filter((p) => p.it.def === 'firewood');
  }
  private wood(): number {
    return this.woodpile().reduce((n, p) => n + p.it.qty, 0);
  }
  /** At its heart (game/field/fieldcraft.ts). */
  actions(x: number, y: number): { id: string; label: string; why: string | null }[] {
    const c = this.d.now, at = c?.c.spot?.laid, g = this.s.game;
    if (!c || !at || c.broken !== undefined || g.z !== null || cheb(at, x, y) > 2 || cheb(at, g.px, g.py) > 3) return [];
    const n = this.keys(c), h = CATACLYSMS[c.kind].heart, m = h.hours[c.keys.name !== undefined ? 1 : 0] * 60;
    return [{
      id: 'ct:light', label: `${fill(h.act, this.words(c))} (${m < 60 ? `${m} minutes` : m === 60 ? 'an hour' : `${m / 60} hours`}; ${n >= ENOUGH ? 'you know enough' : n ? 'you do not know enough, and it may not go well' : 'you know nothing of it, and it will hardly go well'})`,
      why: this.wood() < h.wood ? `You need ${h.wood} bundles of firewood, carried, or laid down here.` : c.lit !== undefined && this.now - c.lit < DAY ? h.again : null,
    }];
  }
  async act(id: string): Promise<void> {
    const c = this.d.now, s = this.s, h = c && CATACLYSMS[c.kind].heart;
    if (id !== 'ct:light' || !c || !h || this.wood() < h.wood || !(await s.field.work(h.hours[c.keys.name !== undefined ? 1 : 0] * 3600, h.doing)).done) return;
    let n = h.wood;
    for (const { it, x, y } of h.wood ? this.woodpile() : []) {
      const take = Math.min(n, it.qty);
      n -= take;
      if (take < it.qty) it.qty -= take;
      else if (x !== undefined) s.game.ground.take(x, y!, it.uid);
      else this.inv?.drop(it.uid);
    }
    s.player?.changed();
    this.burns(c);
  }
  /** It is done: it takes, or it does not. (Whoever is behind it may have still to die of it: the king of the dead.) */
  burns(c: Cataclysm): boolean {
    const g = this.s.game, k = c.keys, h = CATACLYSMS[c.kind].heart;
    c.lit = this.now;
    if (g.dice.random() >= takesFor(this.keys(c), c.stage)) {
      g.say(h.fails);
      c.week = undefined;
      this.master.end('betrayed');
      return false;
    }
    g.say(fill(h.takes, { fire: k.fire !== undefined ? h.fire : '', called: k.name !== undefined ? h.called : '' }));
    if (this.master.roused(c)) return true;
    this.end(c, 'you', 'you');
    return true;
  }
  end(c: Cataclysm, how: 'you' | 'other', by: string, t = this.now): void {
    const s = this.s, reach = this.reach(c), force = this.force(c);
    c.over = { t, how, by, reach, force };
    this.master.end('ended');
    this.d.now = undefined;
    this.d.past.push(c);
    this.d.next = Math.floor(t / DAY) + Math.round(NEXT_IN[0] + this.rnd(`after#${c.id}`)() * (NEXT_IN[1] - NEXT_IN[0]));
    this.d.asked = {};
    this.stirs();
    if (how === 'you') {
      s.law.deed({ id: c.town.id, name: c.town.name }, `ended ${c.name}`, 100, t);
      s.reputation.deed('hero', 40, 12, s.reputation.scopeOf(c.town.id), undefined, `ended ${c.name}`);
      s.reputation.deed('hero', 30, 12);
      s.did('victory', 2);
    }
    for (const q of s.quests.active()) if (q.words.menace === c.id && how !== 'you') s.quests.close(q, 'overtaken', `${c.name} is over`);
    if (c.known && how === 'other') s.game.say(this.ending(c));
  }
  private ending(c: Cataclysm): string {
    const e = CATACLYSMS[c.kind].ends, by = c.over!.by;
    return fill(c.over!.how === 'you' ? e.you : e.other, { ...this.words(c), by: `${by}${by.includes(',') ? ',' : ''}` });
  }

  // ---- For the quests that name it (words.menace), as the great foes answer for theirs (game/story/menaces.ts) ----

  is(id: string): boolean {
    return this.d.now?.id === id || this.d.past.some((x) => x.id === id);
  }
  down(id: string): boolean {
    return this.d.now?.id !== id;
  }
  nameOf(id: string): string {
    return (this.d.now?.id === id ? this.d.now : this.d.past.find((x) => x.id === id))?.name ?? 'it';
  }
  where(): string {
    const c = this.d.now;
    if (!c) return 'nowhere now';
    const n = this.keys(c), left = KEYS.filter((k) => c.keys[k] === undefined);
    return `${c.keys.way !== undefined ? `${CATACLYSMS[c.kind].heart.name}, ${this.wayTo(c.heart)}` : `somewhere by ${c.town.name}, ${this.wayTo(c.town)}`}. ${n >= ENOUGH ? `You know enough. ${CATACLYSMS[c.kind].heart.bring}` : `You know ${n} of the ${ENOUGH} things you need. ${left.slice(0, 2).map((k) => CATACLYSMS[c.kind].keys[k].hint.replace(/\.$/, '')).join('. ')}`}`;
  }
  private wayTo(p: At): string {
    const [lon, lat] = this.s.travel.party(), km = Math.round(kmBetween(lon, lat, p.lon, p.lat));
    return km < 1 ? 'close by' : `${km} km ${this.toward(p)}`;
  }

  // ---- Told of ----------------------------------------------------------------------------------------

  /** What is said of it (game/town/talking.ts). */
  news(): string[] {
    const c = this.d.now, [lon, lat] = this.s.travel.party(), last = this.d.past[this.d.past.length - 1], day = Math.floor(this.now / DAY);
    if (!c) return last?.over && this.now - last.over.t < 2 * HEALS_D * DAY ? [last.over.how === 'you' ? fill(CATACLYSMS[last.kind].ends.talk, this.words(last)) : this.ending(last)] : [];
    if (kmBetween(lon, lat, c.heart.lon, c.heart.lat) > this.reach(c) + TALKED_KM) return [];
    const talk = CATACLYSMS[c.kind].stages[c.stage].talk;
    c.known = true;
    const fell = c.fallen?.[c.fallen.length - 1];
    return [cap(fill(talk[day % talk.length], this.words(c))), ...(fell && this.now - fell.t < 40 * DAY ? [fill(CATACLYSMS[c.kind].fallen.news, { fell: fell.name })] : []), ...(c.tried.length && day % 2 ? [`${cap(c.tried[c.tried.length - 1])}, went in to end it. That was a while ago now.`] : [])];
  }
  /** What is put up of it on a town's board. */
  board(site: SiteInfo): [string, string, string][] {
    const c = this.d.now, x = this.depth(site.lon, site.lat);
    if (!c?.stage || kmBetween(site.lon, site.lat, c.heart.lon, c.heart.lat) > this.reach(c) + 120) return [];
    const b = CATACLYSMS[c.kind].boards, [title, text, by] = x > 0.35 ? b.deep : x > 0 ? b.under : b.beyond;
    return [[title, fill(text, this.words(c)), by]];
  }
  /** The work put up against it: once it can be seen to be there (game/quests.ts). */
  notices(site: SiteInfo): Quest[] {
    const c = this.d.now, s = this.s, country = s.quests.countryOf(site.id);
    if (!c?.stage || !country || kmBetween(site.lon, site.lat, c.heart.lon, c.heart.lat) > this.reach(c) + 120) return [];
    const had = s.quests.list.find((q) => q.id === `ct-${c.id}`), at = site.places.map((p) => ({ p, k: POSTERS.indexOf(p.role ?? p.kind) })).filter((x) => x.k >= 0).sort((a, b) => a.k - b.k)[0]?.p;
    c.known = true;
    if (had || !at) return had ? [had] : [];
    const q = s.quests.make(TEMPLATE_BY_ID.get('ct_winter')!, { kind: 'place', id: at.id, placeId: at.id, name: placeName(at.name), siteId: site.id, siteName: site.name, lon: at.lon, lat: at.lat }, country, hashString(`${c.id}#end`), { lon: site.lon, lat: site.lat }, { words: { menace: c.id, cold: c.name, coldTown: c.town.name, coldEnds: CATACLYSMS[c.kind].notice } });
    if (!q) return [];
    q.id = `ct-${c.id}`;
    q.reward.copper = 400 + 200 * c.stage;
    return [q];
  }
  /** Its heart, once the way in is known (the travel map's list). */
  destinations(): { id: string; name: string; note: string; lon: number; lat: number }[] {
    const c = this.d.now;
    return c?.keys.way !== undefined ? [{ id: `ct:${c.id}`, name: cap(CATACLYSMS[c.kind].heart.name), note: `the heart of ${c.name}`, ...c.heart }] : [];
  }
  /** For the journal, as the great foes are. */
  known(): { id: string; name: string; who: string; word: string; lines: string[] }[] {
    return [...(this.d.now ? [this.d.now] : []), ...[...this.d.past].reverse()].filter((c) => c.known).map((c) => {
      const def = CATACLYSMS[c.kind], n = this.keys(c);
      return {
        id: c.id, name: cap(c.name), who: `${def.word}, from about ${c.town.name}`, word: c.over ? this.ending(c) : `${def.stages[c.stage].word}.${c.stage ? ` It reaches ${Math.round(this.reach(c) / 10) * 10} km from its heart${this.here() > 0 ? ', and lies on the country where you are' : ''}.` : ''}`,
        lines: c.over ? (this.now - c.over.t < HEALS_D * DAY ? ['The land is mending, from the edge inward. It will take about a year.'] : []) : [
          `${def.notice} ${n >= ENOUGH ? `You know enough. ${def.heart.bring}.` : `Of five things to be known against it, any three should be enough. You have ${n || 'none'}.`}`,
          ...KEYS.map((k) => (c.keys[k] !== undefined ? def.keys[k].has : def.keys[k].hint)),
          ...this.master.lines(c),
          ...(c.fallen?.length ? [`Fallen to it: ${c.fallen.map((f) => f.name).join(', ')}.`] : []),
          ...(c.told.length ? ['What you know has been sent to others, who may do better for it.'] : []),
          ...(c.tried.length ? [`Others have gone in to end it: ${c.tried.join('; ')}.`] : []),
        ],
      };
    });
  }

  // ---- Saving -----------------------------------------------------------------------------------------

  export(): CataclysmData | undefined {
    return this.d.next === undefined && !this.d.now ? undefined : (JSON.parse(JSON.stringify(this.d, (_k, v: unknown) => (v === Infinity ? -1 : v))) as CataclysmData);
  }
  import(d: CataclysmData | undefined): void {
    this.d = d?.past ? (JSON.parse(JSON.stringify(d)) as CataclysmData) : { n: 0, day: -1, past: [], asked: {} };
    if (this.d.now && this.d.now.tryAt < 0) this.d.now.tryAt = Infinity;
  }
}
