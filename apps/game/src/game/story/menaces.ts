/**
 * The great foes at work in the world (docs/design/quests.md, The Big Bad; rules/menace.ts, its kinds, steps and numbers): one near the
 * wanderer at most, and one far off. Each has a clock, and goes forward by it whether or not anyone lifts a hand.
 *
 * - **On paper**, as the others in the trade are (game/story/rivals.ts): what it holds, how strong it is, when its next step comes. Its steps
 *   change the country: prices, the roads, villages burnt and half empty, people on the road, what is said and posted.
 * - **On the map** where the wanderer goes: its hold and its two captains' camps stand where they are, with those who keep them, work
 *   taken up or not (the camps of game/quests/deeds.ts); and a raid on a village the wanderer is in is a raid.
 * - **What is done against it** takes from its strength and sets it back. Others try for it too. It may end without the wanderer: by
 *   one of them, by the realm, or by having its way.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { G } from '@worldforge/core/local/tiles';
import { personName } from '@worldforge/core/lore/names';
import { background } from '../../app/errors';
import { Inventory } from '../../actors/items/inventory';
import { makeItem } from '../../actors/items/item';
import { BLOWS, campMen, EMPTY_D, FAR_DAY, FAR_FROM, GONE, holdMen, KINDS, kindIn, NEAR_KM, PAST_D, POSTED_KM, quietDays, RAID_D, REACH_KM, STRENGTH, TOLD_KM, triesFor, TRY_D, WIDER_KM, WON, type Country, type Kind, type Over, type Step } from '../../rules/menace';
import { bearing, cap, cheb, compassWord, kmBetween, DAY } from '../../util';
import type { MarketNode, PlacedPerson, SiteInfo } from '../../worker/protocol';
import type { Resident } from '../../world/population';
import { fill, placeName } from '../quests/words';
import { garrison, lay, open, residentOf, someone, stand, tileOf, type Camped } from '../quests/deeds';
import type { Quest, RoleRef } from '../quests/model';
import { TEMPLATE_BY_ID, TEMPLATES } from '../quests/templates';
import type { End } from '../../rules/rivals';
import type { PlaySession } from '../session';
import type { Serve } from './service';

interface At { lon: number; lat: number; name: string }
export interface MenaceCamp extends At {
  id: 'seat' | 'c0' | 'c1';
  who: { id: string; name: string; given: string; female: boolean };
  known?: boolean;
  /** Broken: when, and whether by the wanderer. */
  broken?: number;
  mine?: boolean;
  /** On the map: laid out, and who keeps it (made afresh with each week it is left alone). */
  c: Camped;
  week?: number;
}
export interface Menace {
  id: string;
  kind: Kind;
  who: { name: string; by: string; female: boolean; ci: number };
  town: At & { id: string; tier: string };
  began: number;
  /** Its step (KINDS), or past the last of them: it has had its way. */
  step: number;
  next: number;
  strength: number;
  camps: MenaceCamp[];
  /** The villages it has burnt; when it burns the next; one under its men now, with the wanderer there. */
  burnt: (At & { id: string; t: number; scarred?: boolean })[];
  raidAt: number;
  raid?: { at: At; id: string; t: number; folk: PlacedPerson[] };
  /** When another in the trade next tries for it, and those who have. */
  tryAt: number;
  tried: string[];
  /** Whether the wanderer has heard of it, and the last step of its they were told of. */
  known?: boolean;
  heard?: number;
  over?: { t: number; how: Over; by?: string };
  /** The wanderer in its service (game/story/service.ts): the service; when they asked for work, or its notice for men was read. */
  serve?: Serve;
  asked?: number;
  read?: boolean;
  /** What came of their work: the village to be next; the town's gate sold, or a trap laid behind it; and one after it told where it sleeps. */
  want?: string;
  gate?: boolean;
  trap?: boolean;
  told?: boolean;
  /** The wanderer's own (game/story/reign.ts): it goes by no clock, and has no camps but their company's. */
  mine?: true;
}
export interface MenacesData {
  list: Menace[];
  n: number;
  day: number;
  /** The first near the wanderer has begun. */
  first?: boolean;
  /** The last day one was at work near them: the quiet is counted from it. */
  since?: number;
}

const POSTERS = ['townhall', 'keep', 'command', 'barracks', 'watchhouse', 'guildhall', 'temple', 'inn', 'market', 'tavern'];
const CAMP_NAMES: Record<string, string[]> = {
  seat: ['the hold on the ridge', 'the hold in the old woods', 'the hold above the ford'],
  c0: ['the toll camp by the old milestone', 'the toll camp at the bend of the road', 'the toll camp under the oaks'],
  c1: ['the tithe barn camp', 'the camp at the sheep-wash', 'the camp by the dry well'],
};

export class Menaces {
  d: MenacesData = { list: [], n: 0, day: -1 };

  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private get seed(): string {
    return this.s.o.settings.seed;
  }

  // ---- Who is at work ---------------------------------------------------------------------------------

  active(): Menace[] {
    return this.d.list.filter((m) => !m.over);
  }
  by(id: string): Menace | undefined {
    return this.d.list.find((m) => m.id === id);
  }
  private camp(m: Menace, id: string): MenaceCamp {
    return m.camps.find((c) => c.id === id)!;
  }
  won(m: Menace): boolean {
    return m.step >= KINDS[m.kind].steps.length;
  }
  step(m: Menace): Step {
    return KINDS[m.kind].steps[m.step] ?? WON;
  }
  words(m: Menace): Record<string, string> {
    const f = m.who.female;
    return { name: m.who.name, by: m.who.by, town: m.town.name, He: f ? 'She' : 'He', he: f ? 'she' : 'he', his: f ? 'her' : 'his', His: f ? 'Her' : 'His', him: f ? 'her' : 'him' };
  }
  private near(m: Menace, km = TOLD_KM): boolean {
    const [lon, lat] = this.s.travel.party();
    return kmBetween(lon, lat, m.town.lon, m.town.lat) <= km;
  }

  /**
   * One begins, upon a town so far from the wanderer (or on one named). Its hold and its captains' camps lie along the roads out of the
   * town, a few hours off. Null if there is no such town, or the world's towns are not yet known.
   */
  begin(range: [number, number] = NEAR_KM, on?: string, kind: Kind = 'warlord'): Menace | null {
    const nodes = this.s.markets.nodes ?? [], [lon, lat] = this.s.travel.party(), n = this.d.n + 1, r = mulberry32(hashString(`${this.seed}#menace#${n}`));
    const roads = (m: MarketNode) => m.nb.filter((x) => !x[2] && nodes[x[0]]).map((x) => nodes[x[0]]);
    const taken = new Set(this.active().map((m) => m.town.id));
    const fit = nodes.filter((m) => {
      const km = kmBetween(lon, lat, m.lon, m.lat);
      return on ? m.id === on : (m.tier === 'town' || m.tier === 'city') && !m.mine && !taken.has(m.id) && km >= range[0] && km <= range[1] && roads(m).length > 0;
    });
    // (A town the likelier than a city: there is less wall to it. And one of a warlike people.)
    const pick = fit.flatMap((m) => new Array<MarketNode>((m.tier === 'town' ? 3 : 1) * (m.warlike ? 2 : 1)).fill(m));
    const town = pick[Math.floor(r() * pick.length)];
    if (!town) return null;
    this.d.n = n;
    const id = `m${n}`, ci = this.s.townCulture() ?? 0, female = r() < 0.3, nm = personName(ci, female, r), by = KINDS[kind].by, to = roads(town), a0 = r() * 360;
    const at = (i: number, km: number): { lon: number; lat: number } => {
      // Beside the road to a neighbour, where there is one: it is dry land; else some way off, one way and another.
      const x = to[i % Math.max(1, to.length)], off = (r() - 0.5) * 0.02;
      if (x && i < to.length) {
        const f = Math.min(0.45, km / Math.max(1, kmBetween(town.lon, town.lat, x.lon, x.lat)));
        return { lon: town.lon + (x.lon - town.lon) * f + off, lat: town.lat + (x.lat - town.lat) * f + off };
      }
      const a = ((a0 + i * 120) * Math.PI) / 180;
      return { lon: town.lon + (Math.sin(a) * km) / (111.3 * Math.cos((town.lat * Math.PI) / 180)), lat: town.lat + (Math.cos(a) * km) / 110.5 };
    };
    const camps = (['seat', 'c0', 'c1'] as const).map((k, i): MenaceCamp => {
      const fem = i ? r() < 0.3 : female, cn = i ? personName(ci, fem, r) : nm;
      return { id: k, ...at(i, i ? 4 + r() * 4 : 8 + r() * 6), name: CAMP_NAMES[k][Math.floor(r() * 3)], who: { id: `bb:${id}:${k}`, name: cn.full, given: cn.given, female: fem }, c: {} };
    });
    const m: Menace = {
      id, kind, who: { name: nm.full, by: by[Math.floor(r() * by.length)], female, ci }, town: { id: town.id, name: town.name, lon: town.lon, lat: town.lat, tier: town.tier },
      began: this.now, step: 0, next: this.now + KINDS[kind].steps[0].days * DAY, strength: STRENGTH.first, camps, burnt: [], raidAt: Infinity, tryAt: Infinity, tried: [],
    };
    this.d.list.push(m);
    // The country about it: its villages (game/quests.ts).
    background(this.s.quests.prepare(town.id, town.lon, town.lat), 'the game');
    this.s.markets.stir();
    return m;
  }

  /** The wanderer's own, upon a town, at a step of it; with what was burnt before (game/story/reign.ts). */
  takes(town: string, who: Menace['who'], step: number, burnt: Menace['burnt']): Menace | null {
    const m = this.begin([0, 1e5], town);
    if (!m) return null;
    Object.assign(m, { who, mine: true, known: true, heard: step, step, next: Infinity, raidAt: Infinity, tryAt: Infinity, burnt: [...burnt], camps: m.camps.map((c) => ({ ...c, broken: this.now })) });
    return m;
  }

  // ---- As the days go ---------------------------------------------------------------------------------

  tick(now: number): void {
    const day = Math.floor(now / DAY);
    if (day !== this.d.day && this.s.markets.nodes) {
      // (Each of the days gone by, where several went at once: a voyage, a cell.)
      for (let k = this.d.day < 0 ? day : Math.max(this.d.day + 1, day - 60); k <= day; k++) this.mayBegin(k);
      this.d.day = day;
      this.d.list = this.d.list.filter((m) => !m.over || now - m.over.t < PAST_D * DAY || m.known);
    }
    this.s.service.tick(now);
    for (const m of this.active()) {
      if (m.mine) continue;
      if (now >= m.next) this.forward(m);
      if (m.over) continue;
      if (now >= m.raidAt) this.raids(m);
      if (now >= m.tryAt) this.others(m);
      this.hears(m);
    }
  }
  /** What has come of it since, told as the wanderer comes to a settlement where it is spoken of. */
  private hears(m: Menace): void {
    if (m.over || m.step <= (m.heard ?? 0) || !this.s.justice.settlement() || !this.near(m)) return;
    this.word(m, this.step(m).told);
  }

  /** The country about the wanderer: that of the nearest town of the markets. */
  private country(): Country {
    const [lon, lat] = this.s.travel.party();
    let best: MarketNode | null = null, bd = Infinity;
    for (const n of this.s.markets.nodes ?? []) {
      const d = kmBetween(lon, lat, n.lon, n.lat);
      if (d < bd) [best, bd] = [n, d];
    }
    return { warlike: !!best?.warlike, war: !!best && best.realm >= 0 && this.s.realms.atWar(best.realm) };
  }

  /** One may begin this day: near the wanderer, when the quiet after the last has run out; or far off, by a small chance. */
  private mayBegin(day: number): void {
    const on = this.active(), r = (k: string | number) => (hashString(`${this.seed}#menace#${k}`) % 1e6) / 1e6;
    if (on.some((m) => this.near(m, 180))) {
      this.d.first = true;
      this.d.since = day;
      return;
    }
    if (on.length < 2) {
      // (A save from before the quiet was kept: from the last that ended, or from now.)
      if (this.d.first && this.d.since === undefined) this.d.since = Math.floor(Math.max(0, ...this.d.list.map((m) => m.over?.t ?? 0)) / DAY) || day;
      const c = this.country();
      if (day - (this.d.first ? this.d.since! : 0) >= quietDays(c, r(`quiet#${this.d.n}`), !this.d.first) && this.nearby(kindIn(c, r(`kind#${this.d.n}`)))) {
        this.d.first = true;
        this.d.since = day;
        return;
      }
    }
    if (!on.length && this.d.first && r(`far#${day}`) < FAR_DAY) this.begin(FAR_FROM);
  }

  /** One begins near the wanderer: upon a town within reach, or the next about where there is none. */
  private nearby(kind: Kind): Menace | null {
    return this.begin(NEAR_KM, undefined, kind) ?? this.begin(WIDER_KM, undefined, kind);
  }

  /** Its next step: told where the wanderer would hear of it. The last is to take the town, if it has the strength. */
  private forward(m: Menace): void {
    const steps = KINDS[m.kind].steps;
    if (this.won(m)) return this.end(m, 'spent');
    if (m.step === steps.length - 1) {
      // The town told which night, and behind the gate with every spear it has (game/story/service.ts).
      if (m.trap) {
        m.trap = undefined;
        this.hurt(m, 'bb_gate');
        if (!m.over) this.thrownBack(m, `${m.who.by} came to an open gate at ${m.town.name}, and everyone who can hold a spear was standing behind it.`);
        return;
      }
      if (m.strength < STRENGTH.takes) return this.thrownBack(m, `${m.who.by} came to ${m.town.name}, looked at the walls, and at ${this.words(m).his} own men, and went away again. ${this.words(m).He} will be back.`);
      // A city's walls, and the realm behind it, are more than a town's.
      const r = mulberry32(hashString(`${this.seed}#${m.id}#town#${Math.floor(m.next / DAY)}`))();
      if (!m.gate && r < (m.town.tier === 'city' ? 0.5 : 0.2)) return this.end(m, 'realm');
    }
    m.step++;
    m.strength = Math.min(STRENGTH.most, m.strength + STRENGTH.step);
    m.next = this.now + this.step(m).days * DAY;
    if (m.step >= 2 && m.raidAt === Infinity) {
      m.raidAt = this.now + 1.5 * DAY;
      m.tryAt = this.now + (2 + (hashString(m.id) % 4)) * DAY;
    }
    this.s.markets.stir();
    this.word(m, this.step(m).told);
  }
  /** Turned back from the town: a step down, and time to gather again. */
  private thrownBack(m: Menace, said: string): void {
    m.step = Math.max(2, KINDS[m.kind].steps.length - 2);
    m.next = this.now + this.step(m).days * DAY;
    m.heard = Math.min(m.heard ?? 0, m.step);
    this.s.markets.stir();
    this.word(m, said);
  }
  /** Something the country is talking of: told at once in a town within its reach, and else heard when the wanderer comes to one. */
  private word(m: Menace, text: string): void {
    if (!text || !this.near(m) || !this.s.justice.settlement()) return;
    // (The first of it, where to read of it after.)
    const news = m.heard === undefined && !m.over;
    m.known = true;
    m.heard = m.step;
    this.s.game.stopRun = true;
    this.s.game.say(`${cap(fill(text, this.words(m)))}${news ? ' Nobody here talks of anything else. (Journal, Great foes.)' : ''}`);
  }

  /** What is done against it: its strength, and its clock put back. Without men, it is nothing. */
  hurt(m: Menace, what: string, share = 1): void {
    const [s, d] = BLOWS[what] ?? [5, 2];
    m.strength = Math.max(0, m.strength - s * share);
    m.next += d * share * DAY;
    if (m.strength <= 0 && !m.over && !this.won(m)) this.end(m, this.s.quests.active().some((q) => q.words.menace === m.id && q.template === 'bb_campaign') ? 'you' : 'nothing');
  }
  /** A job against it done (game/quests.ts, `end`). */
  helped(id: string, template: string): void {
    const m = this.by(id);
    if (!m || m.over || template === 'bb_campaign') return;
    this.hurt(m, template);
    if (m.over) return;
    this.s.service.against(m);
    if (template === 'bb_gate') this.thrownBack(m, `${m.who.by} has been thrown back from ${m.town.name}, with half ${this.words(m).his} men gone.`);
    else this.s.game.say(`It will be felt: ${m.who.by} will be the slower for it.`);
  }

  // ---- The villages -------------------------------------------------------------------------------------

  /** The villages about the town not yet burnt, the nearest first. */
  villages(m: Menace): (At & { id: string })[] {
    const c = this.s.quests.countryOf(m.town.id), done = new Set(m.burnt.map((b) => b.id));
    return (c?.towns ?? []).filter((t) => /village|hamlet/.test(t.tier) && t.id !== m.town.id && !done.has(t.id) && kmBetween(t.lon, t.lat, m.town.lon, m.town.lat) <= REACH_KM).map((t) => ({ id: t.id, name: t.name, lon: t.lon, lat: t.lat }));
  }
  private raids(m: Menace): void {
    const r = mulberry32(hashString(`${this.seed}#${m.id}#raid#${Math.floor(m.raidAt)}`));
    m.raidAt = this.now + (RAID_D + r() * RAID_D) * DAY;
    if (this.won(m) || m.raid) return;
    const s = this.s, [lon, lat] = s.travel.party(), list = this.villages(m);
    // Where the wanderer is, if it is one of them: they are there to see it.
    const here = !s.passing && s.state.mode === 'local' && s.game.z === null ? list.find((v) => kmBetween(lon, lat, v.lon, v.lat) <= 0.7) : undefined, v = here ?? list.find((x) => x.id === m.want) ?? list[0];
    m.want = undefined;
    if (!v) return;
    if (here && this.come(m, here)) return;
    this.burn(m, v);
  }
  private burn(m: Menace, v: At & { id: string }): void {
    m.burnt.push({ ...v, t: this.now });
    m.strength = Math.min(STRENGTH.most, m.strength + 2);
    this.word(m, `{by}'s men have burnt ${v.name}, ${this.way(m.town, v)} of {town}.`);
  }
  /** A raid on the village the wanderer is in. */
  private come(m: Menace, v: At & { id: string }): boolean {
    const s = this.s, g = s.game, e = { s }, c = tileOf(e, v), near = cheb(c, g.px, g.py) <= 60 && open(e, c.x, c.y) ? c : { x: g.px, y: g.py }, n = Math.max(3, campMen(m.strength)), key = `${m.id}:raid${Math.floor(this.now / 3600)}`, roll = () => g.dice.random();
    const got: Resident[] = [];
    for (let i = 0; i < n; i++) {
      const p = someone(e, key, 'foe', i, 'outlaw', { x: near.x + (i % 3) - 1, y: near.y + (i % 2), z: null }, { outlaw: true }), r = s.people.summon(p, g, { ...near, z: null }, 24, 36, roll);
      if (r) got.push(r);
    }
    if (!got.length) return false;
    m.known = true;
    m.raid = { at: { lon: v.lon, lat: v.lat, name: v.name }, id: v.id, t: this.now, folk: got.map((r) => r.p) };
    g.say(`A bell begins, and stops. ${cap(m.who.by)}'s men are coming into ${v.name} from the ${compassWord(bearing(got[0].x - g.px, g.py - got[0].y))}, ${got.length} of them, with torches.`);
    s.rouse('Someone is shouting.');
    return true;
  }
  private raidGoes(m: Menace): void {
    const x = m.raid!, s = this.s, v = { ...x.at, id: x.id };
    x.folk = x.folk.filter((p) => !s.people.dead.has(p.id) && !residentOf({ s }, p.id)?.plight);
    const [lon, lat] = s.travel.party(), gone = s.state.mode !== 'local' || kmBetween(lon, lat, x.at.lon, x.at.lat) > 1.2;
    if (!x.folk.length) {
      m.raid = undefined;
      s.game.say(`That was the last of them. ${x.at.name} is still standing.`);
      s.law.deed({ id: x.id, name: x.at.name }, 'stood between the village and the torches', 40, this.now);
      s.reputation.deed('hero', 8, 4, s.reputation.scopeOf(x.id), undefined, `kept ${x.at.name} from burning`);
      this.hurt(m, 'raid');
      m.burnt = m.burnt.filter((b) => b.id !== x.id);
    } else if (gone || this.now - x.t > 2400 + 1200 * Number(x.folk.some((p) => residentOf({ s }, p.id)?.fight))) {
      m.raid = undefined;
      if (!gone) s.game.say(`They have done what they came for. ${x.at.name} is burning behind them.`);
      this.burn(m, v);
    }
  }
  /** Whether someone of a burnt village is gone from it. */
  fled(id: string): boolean {
    if (!this.d.list.length || hashString(`${id}#fled`) % 100 >= GONE * 100 || id.includes(':')) return false;
    const [lon, lat] = this.s.travel.party();
    return this.d.list.some((m) => m.burnt.some((b) => this.now - b.t < EMPTY_D * DAY && kmBetween(lon, lat, b.lon, b.lat) <= 1));
  }
  /** A burnt village shows it: the ground black about its houses, the first time the wanderer comes there after. */
  private scar(b: Menace['burnt'][number]): void {
    const g = this.s.game, e = { s: this.s }, c = tileOf(e, b), burnt = G('burnt_ground');
    if (cheb(c, g.px, g.py) > 60 || !g.map.loaded(c.x, c.y)) return;
    b.scarred = true;
    const r = mulberry32(hashString(`${b.id}#${b.t}`));
    let n = 0;
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2, d = 4 + r() * 34, x0 = c.x + Math.round(Math.cos(a) * d), y0 = c.y + Math.round(Math.sin(a) * d), w = 1 + Math.floor(r() * 2);
      for (let y = y0 - w; y <= y0 + w; y++) for (let x = x0 - w; x <= x0 + w; x++) {
        if (!open(e, x, y) || !/grass|dirt|yard|field|earth|meadow|pasture|stubble|garden/.test(g.map.groundName(x, y, null))) continue;
        g.map.setGroundKept(x, y, burnt);
        n++;
      }
    }
    if (n) {
      g.say(`${b.name} has been burnt. Some of it still stands, and some of its people. Nobody comes out to ask who you are.`);
      g.refresh();
    }
  }

  // ---- Its hold and its captains -----------------------------------------------------------------------

  /** Each turn on the land: its camps stand about the wanderer, a raid goes on, a burnt village shows it. */
  turn(): void {
    const s = this.s, g = s.game;
    if (s.state.mode !== 'local' || g.z !== null || s.state.dead) {
      for (const m of this.active()) if (m.raid) this.raidGoes(m);
      return;
    }
    const e = { s }, [lon, lat] = s.travel.party();
    for (const m of this.d.list) for (const b of m.burnt) if (!b.scarred && this.now - b.t < EMPTY_D * DAY && kmBetween(lon, lat, b.lon, b.lat) < 0.2) this.scar(b);
    for (const m of this.active()) {
      if (m.mine) continue;
      if (m.raid) this.raidGoes(m);
      for (const c of m.camps) {
        if (c.broken !== undefined || m.over || kmBetween(lon, lat, c.lon, c.lat) > 0.4) continue;
        const seat = c.id === 'seat', week = Math.floor(this.now / (7 * DAY));
        c.c.spot ??= { lon: c.lon, lat: c.lat, name: c.name, set: seat ? 'hold' : c.id === 'c0' ? 'toll' : 'store' };
        const at = lay(e, c.c);
        if (!at) continue;
        // Left alone since another week, there are as many as its strength allows, those dead made up.
        if (c.week !== week && !(c.c.folk ?? []).some((p) => residentOf(e, p.id)?.present)) {
          c.c.folk = undefined;
          c.week = week;
        }
        c.c.foes = { n: seat ? holdMen(m.strength) : campMen(m.strength) };
        garrison(e, `${m.id}${c.id}w${week}`, c.c, at, { ...c.who, trade: seat ? 'outlaw chief' : 'outlaw captain', skill: seat ? 60 : 50, culture: m.who.ci }, seat ? (i) => i % 3 === 1 : undefined);
        const chief = residentOf(e, c.who.id);
        if (s.people.dead.has(c.who.id) || chief?.plight) {
          this.broken(m, c, s.people.dead.has(c.who.id) ? 'dead' : chief!.plight === 'fleeing' ? 'fled' : 'yielded');
          continue;
        }
        if (!stand(e, c.c, at).length || c.known) continue;
        if (cheb(at, g.px, g.py) <= 24) {
          c.known = m.known = true;
          g.say(seat ? `A palisade, and smoke behind it, and a great many boots. This is where ${m.who.by} lives.` : `Too many fires for hunters, and nobody hiding them. Some of ${m.who.by}'s men are camped here.`);
        }
      }
    }
  }
  /** The people of its camps and raids about the wanderer (for the population: game/session-wiring.ts). */
  people(): PlacedPerson[] {
    const g = this.s.game, out: PlacedPerson[] = [];
    if (this.s.state.mode !== 'local') return out;
    for (const m of this.active()) {
      if (m.raid) out.push(...m.raid.folk);
      for (const c of m.camps) if (c.broken === undefined && c.c.spot?.laid && cheb(c.c.spot.laid, g.px, g.py) <= 90) out.push(...(c.c.folk ?? []));
    }
    return out;
  }
  /** A captain, or it itself, dead, on their knees or run: with them goes the camp. */
  private broken(m: Menace, c: MenaceCamp, how: 'dead' | 'yielded' | 'fled'): void {
    // (Those of them who are still on their feet, to see it.)
    const left = c.id === 'seat' ? (c.c.folk ?? []).map((p) => residentOf({ s: this.s }, p.id)).filter((x): x is Resident => !!x && x.p.id !== c.who.id && x.present && !x.plight) : [];
    const g = this.s.game, x = c.who, he = x.female ? 'she' : 'he';
    c.broken = this.now;
    c.mine = true;
    m.known = true;
    const said = how === 'dead' ? `${x.name} is dead` : how === 'fled' ? `${x.name} runs, and ${he === 'she' ? 'her' : 'his'} own men watch ${he === 'she' ? 'her' : 'him'} do it` : `${x.name} is on ${he === 'she' ? 'her' : 'his'} knees, with everyone looking`;
    // What was taken, some of it.
    const seat = c.id === 'seat', at = c.c.spot?.laid ?? { x: g.px, y: g.py }, r = mulberry32(hashString(`${m.id}#${c.id}#hoard`)), purse = makeItem('pouch', { name: seat ? `strongbox of ${m.who.by}` : `toll purse of ${x.name}` });
    g.ground.put(at.x, at.y, [purse, ...(seat ? [makeItem('ring'), makeItem('trinket'), makeItem('trinket')] : [])]);
    const got = Math.round((seat ? 160 : 40) * (0.8 + r() * 0.5));
    this.s.player?.get(Inventory)?.earn(got);
    this.s.player?.changed();
    if (seat) {
      g.say(`${said}. In the tent is what they took, ${got} copper of it in coin.`);
      if (how !== 'fled' && this.s.reign.slain(m, left.length)) {
        for (const x of left) if (x.fight) this.s.people.release(x);
        return;
      }
      g.say('It is over: those who are left look at each other, and at the gate.');
      return this.end(m, 'you');
    }
    g.say(`${said}. The rest will not stay without ${he === 'she' ? 'her' : 'him'}. You find ${got} copper in a box, with the tallies.`);
    this.s.reputation.deed('warrior', 6, 3, this.s.reputation.scopeOf(m.town.id), undefined, `brought down ${x.name}, one of ${m.who.by}'s captains`);
    this.hurt(m, 'lieutenant');
    if (m.over) return;
    // Their letters say where the others are.
    const other = m.camps.find((o) => o.id !== 'seat' && o.broken === undefined && !o.known) ?? this.camp(m, 'seat');
    if (!other.known) {
      other.known = true;
      g.say(`Among them is a letter, from ${other.id === 'seat' ? m.who.by : other.who.given}, and it says where from: ${other.name}, ${this.wayHere(other)}. (It is on the travel map's list.)`);
    }
  }
  /** Whether a camp of its is broken, or the wanderer has made an end of it all. */
  down(id: string, camp: string): boolean {
    // (What is to end the world answers for itself: game/story/cataclysm.ts.)
    if (this.s.cataclysm.is(id)) return this.s.cataclysm.down(id);
    const m = this.by(id);
    return !m || m.over?.how === 'you' || m.camps.some((c) => c.id === camp && c.broken !== undefined);
  }
  nameOf(id: string, camp: string): string {
    if (this.s.cataclysm.is(id)) return this.s.cataclysm.nameOf(id);
    const m = this.by(id);
    return m ? (camp === 'seat' ? `${m.who.name}, called ${m.who.by},` : this.camp(m, camp).who.name) : 'the one they feared';
  }
  /** Told where one is (the campaign comes to it). */
  reveal(id: string, camp: string): void {
    const m = this.by(id), c = m?.camps.find((x) => x.id === camp);
    if (c) c.known = m!.known = true;
  }
  where(id: string, camp: string): string {
    if (this.s.cataclysm.is(id)) return this.s.cataclysm.where();
    const c = this.by(id)?.camps.find((x) => x.id === camp);
    return c ? `${c.name}, ${this.wayHere(c)}${camp === 'seat' ? '. (It is a hold with a palisade: its gate is to the south, and they sleep by night, but for some)' : ''}` : 'nobody can say where';
  }

  // ---- Others after it ---------------------------------------------------------------------------------

  /** Another in the trade sets out for its head. */
  private others(m: Menace): void {
    const rv = this.s.rivals, r = mulberry32(hashString(`${this.seed}#${m.id}#tries#${Math.floor(m.tryAt / DAY)}`));
    m.tryAt = this.now + (TRY_D + r() * TRY_D) * DAY;
    if (rv.d.jobs.some((j) => j.menace === m.id && j.state !== 'over')) return;
    const who = rv.about(m.town.lon, m.town.lat).find((x) => rv.able(x.key) && !rv.jobOf(x.key) && !m.tried.includes(x.key) && /blade|delver|hunter/.test(rv.one(x.key).bent));
    if (!who) return;
    m.tried.push(who.key);
    const one = rv.one(who.key), c = this.camp(m, 'seat'), start = this.now + (0.5 + r()) * DAY, x = r(), p = Math.min(0.9, triesFor(one.skill, one.band, m.strength) + (m.told ? 0.3 : 0)), q = this.s.quests.list.find((y) => y.id === `bb-${m.id}`);
    // (Those who tried before are off the books.)
    rv.d.jobs = rv.d.jobs.filter((j) => j.menace !== m.id);
    rv.d.jobs.push({
      q: `bb-${m.id}`, title: `The head of ${m.who.by}`, work: 'clear', pay: this.pays(m), site: { ...m.town }, at: { lon: c.lon, lat: c.lat, name: c.name }, who: who.key, open: true, menace: m.id,
      ...(q?.state === 'active' ? { mine: true } : {}), start, end: start + (4 + r() * 5) * DAY, how: x < p ? 'done' : x < p + (1 - p) * 0.5 ? 'lost' : 'failed', state: 'set',
    });
  }
  /** How it went for them (game/story/rivals.ts). */
  tried(id: string, key: string, how: End): void {
    const m = this.by(id);
    if (!m || m.over) return;
    if (how === 'done') return this.end(m, 'rival', key);
    this.hurt(m, 'rival');
  }

  // ---- The end ----------------------------------------------------------------------------------------

  end(m: Menace, how: Over, by?: string): void {
    const s = this.s, w = this.words(m), who = `${m.who.name}, called ${m.who.by}`;
    m.over = { t: this.now, how, ...(by ? { by: s.rivals.called(by) } : {}) };
    m.raid = undefined;
    const rank = m.serve && !m.serve.over ? s.service.rank(m) : 0;
    s.service.over(m, 'ended', `There is nobody left to serve.`);
    for (const c of m.camps) c.c.folk = undefined;
    // Others stop looking (the one who did it is told of by their own trade).
    if (how !== 'rival') for (const j of [...s.rivals.d.jobs]) if (j.menace === m.id && !(j.mine && how === 'you')) s.rivals.drop(j);
    for (const q of s.quests.active()) {
      if (q.words.menace !== m.id || (how === 'you' && q.template === 'bb_campaign')) continue;
      // Done but for the telling: that is still to be had.
      if (/^(claim|told|word)$/.test(q.beat ?? '') && !(q.template === 'bb_campaign' && q.beat === 'word')) continue;
      // (Told of by the one who was first, in a town, if they were after it together: game/story/rivals.ts.)
      if (how === 'rival' && q.template === 'bb_campaign' && s.rivals.d.jobs.some((j) => j.menace === m.id && j.mine)) continue;
      s.quests.close(q, 'overtaken', `${who}, is ${how === 'realm' || how === 'rival' ? 'dead' : 'finished'}`);
    }
    if (how === 'you') {
      s.law.deed({ id: m.town.id, name: m.town.name }, `brought down ${m.who.by}`, 80, this.now);
      s.reputation.deed('hero', 20, 6, s.reputation.scopeOf(m.town.id), undefined, `brought down ${who}`);
      s.reputation.deed('warrior', 15, 6, s.reputation.scopeOf(m.town.id));
    }
    s.markets.stir();
    this.word(m, this.ending(m, w));
    if (how === 'rival' || how === 'realm' || how === 'spent') s.reign.fell(m, rank);
  }
  private ending(m: Menace, w = this.words(m)): string {
    const who = `${m.who.name}, called ${m.who.by}`, o = m.over!;
    if (o.how === 'left') return `${who}, has gone from the roads about ${m.town.name}. Nobody knows why, and nobody is asking.`;
    if (o.how === 'crowned') return `${who}, is a crowned head now, and lives in the council house of ${m.town.name}. The tolls are called customs.`;
    if (o.how === 'taken') return `${who}, is dead, and somebody else is sitting in ${w.his} chair.`;
    return o.how === 'you' ? `${who}, is finished. You did that.`
      : o.how === 'rival' ? `${who}, is dead. ${cap(o.by ?? 'somebody')}, walked into ${m.town.name} with ${w.his} hat.`
        : o.how === 'realm' ? `${who}, came against ${m.town.name}, and found the realm's spears waiting. ${w.He} is over the north gate, and does not look well.`
          : o.how === 'nothing' ? `${who}, woke to find ${w.his} men gone home, and followed them.`
            : `${who}, is dead: some disagreement among ${w.his} own, on the stairs of the council house. ${m.town.name} is its own again, and is counting the spoons.`;
  }

  // ---- What it does to the country ---------------------------------------------------------------------

  /** What it does to a market: all of it to the town it is upon, less to those within its reach. */
  marketHit(n: MarketNode): { food: number; arms: number; cond: number; why: string } | null {
    for (const m of this.d.list) {
      if (m.over) continue;
      const own = n.id === m.town.id, near = own || (m.step >= 2 && kmBetween(n.lon, n.lat, m.town.lon, m.town.lat) <= REACH_KM * 1.5);
      if (!near) continue;
      const x = this.step(m), k = own ? 1 : 0.4;
      return { food: 1 + (x.food - 1) * k, arms: 1 + (x.arms - 1) * k, cond: x.cond * k, why: m.known ? m.who.by : 'the outlaws' };
    }
    return null;
  }
  /** Whether its men sit on a market's roads. */
  besets(n: MarketNode): boolean {
    return this.d.list.some((m) => !m.over && m.step >= 1 && (n.id === m.town.id || (m.step >= 3 && kmBetween(n.lon, n.lat, m.town.lon, m.town.lat) <= REACH_KM)));
  }
  /** Whether people are leaving their homes for it, on the roads about the wanderer. */
  flight(): Menace | null {
    return this.active().find((m) => m.step >= 2 && m.burnt.length > 0 && this.near(m, 50)) ?? null;
  }

  // ---- Told of -----------------------------------------------------------------------------------------

  /** What is said of it about here; the talk names it, and in time where it sleeps. */
  news(lon: number, lat: number): string[] {
    const out: string[] = [];
    for (const m of this.d.list) {
      const km = kmBetween(lon, lat, m.town.lon, m.town.lat);
      if (km > (m.over ? TOLD_KM : TOLD_KM * 1.5) || (m.over && this.now - m.over.t > PAST_D * DAY / 2)) continue;
      m.known = true;
      if (m.over) {
        out.push(this.ending(m).replace(/ You did that\./, ' It was a stranger did it, they say, and a quiet one.'));
        continue;
      }
      const talk = this.step(m).talk, day = Math.floor(this.now / DAY);
      out.push(cap(fill(talk[day % talk.length], this.words(m))));
      const last = m.burnt[m.burnt.length - 1];
      if (last && this.now - last.t < 20 * DAY) out.push(`${last.name} is burnt, ${this.way({ lon, lat }, last)}. ${cap(m.who.by)}'s men did it.`);
      if (m.step >= 4) {
        const c = this.camp(m, 'seat');
        c.known = true;
        out.push(`Everybody knows where ${m.who.by} is, now: ${c.name}, ${this.way({ lon, lat }, c)}. Knowing is not the difficulty.`);
      }
    }
    return out.slice(0, 3);
  }
  /** What is put up of it on a town's board, besides work. */
  board(site: SiteInfo): [string, string, string][] {
    const out: [string, string, string][] = [];
    for (const m of this.d.list) {
      if (kmBetween(site.lon, site.lat, m.town.lon, m.town.lat) > POSTED_KM) continue;
      const own = m.town.id === site.id;
      if (m.over) {
        if (own && this.now - m.over.t < 20 * DAY) out.push(['By order of the council', `There will be ale in the square, at the council's cost, on account of ${m.who.name}, called ${m.who.by}, who will not be coming. One cup each.`, 'the council']);
      } else if (this.won(m) && own) out.push(['By order', `${m.town.name} is under the protection of ${m.who.name}. The council is resting. All complaints are to be made in person.`, m.who.by]);
      else if (m.step === 4 && own) out.push(['To all the town', `Every household is to bring one cart, or one door, to the gates by tomorrow. Doors will be given back.`, 'the council']);
      else if (!m.step && (m.read = true)) out.push(['Men wanted', `Men who can hold a spear. Silver, weekly, and meat. No questions will be asked, and none answered. Ask at the well for ${m.who.by}.`, 'nobody has signed it']);
      else if (m.step >= 2) out.push(['Those from the villages', `Those who have come in from the villages will be fed once a day at the temple. Bring a bowl. If you have a dry floor, somebody needs it.`, 'the temple']);
    }
    return out;
  }
  private pays(m: Menace): number {
    return 240 + 60 * m.step;
  }
  /** The work posted against it on a town's board: its head, always; and something nearer to hand, by the week. */
  notices(site: SiteInfo): Quest[] {
    const s = this.s, out: Quest[] = [], c = s.quests.countryOf(site.id);
    if (!c) return out;
    for (const m of this.active()) {
      if (m.mine || m.step < 1 || kmBetween(site.lon, site.lat, m.town.lon, m.town.lat) > POSTED_KM) continue;
      const own = m.town.id === site.id;
      // (Nobody in a town it holds would dare.)
      if (this.won(m) && own) continue;
      const at = site.places.map((p) => ({ p, k: POSTERS.indexOf(p.role ?? p.kind) })).filter((x) => x.k >= 0).sort((a, b) => a.k - b.k)[0]?.p;
      if (!at) continue;
      m.known = true;
      const giver: RoleRef = { kind: 'place', id: at.id, placeId: at.id, name: placeName(at.name), siteId: site.id, siteName: site.name, lon: at.lon, lat: at.lat };
      const week = Math.floor(this.now / (7 * DAY)), w = this.words(m), ll = { lon: site.lon, lat: site.lat };
      const words = { menace: m.id, foe: m.who.name, by: m.who.by, foeTown: m.town.name, foeHe: w.he, foeHis: w.his, foeFirst: this.camp(m, 'c0').who.name, foeSecond: this.camp(m, 'c1').who.name };
      const make = (id: string, seed: string) => s.quests.make(TEMPLATE_BY_ID.get(id)!, giver, c, hashString(seed), ll, { words });
      const had = s.quests.list.find((q) => q.id === `bb-${m.id}`), main = had ?? make('bb_campaign', `${m.id}#campaign`);
      if (main) {
        main.id = `bb-${m.id}`;
        if (!had) main.reward.copper = this.pays(m);
        out.push(main);
      }
      const sides = TEMPLATES.filter((t) => t.menace && t.id !== 'bb_campaign' && t.id !== 'bb_gate' && m.step >= t.menace[0] && m.step <= t.menace[1]);
      const side = sides[(week + (hashString(site.id) % 7)) % Math.max(1, sides.length)], q = side && make(side.id, `${m.id}#${site.id}#${week}`);
      if (q) out.push(q);
      const gate = own && m.step === 4 ? make('bb_gate', `${m.id}#gate#${Math.floor(m.next / DAY)}`) : null;
      if (gate) out.push(gate);
    }
    return out;
  }
  private way(from: { lon: number; lat: number }, to: { lon: number; lat: number }): string {
    const km = kmBetween(from.lon, from.lat, to.lon, to.lat), dx = (to.lon - from.lon) * Math.cos((from.lat * Math.PI) / 180);
    return km < 1 ? 'close by' : `${Math.round(km)} km ${compassWord(bearing(dx, to.lat - from.lat))}`;
  }
  private wayHere(to: { lon: number; lat: number }): string {
    const [lon, lat] = this.s.travel.party();
    return this.way({ lon, lat }, to);
  }
  /** Its places the wanderer knows of (the travel map's list). */
  destinations(): { id: string; name: string; note: string; lon: number; lat: number }[] {
    return this.active().filter((m) => !m.mine).flatMap((m) => m.camps.filter((c) => c.known && c.broken === undefined).map((c) => ({ id: `${m.id}:${c.id}`, name: cap(c.name), note: c.id === 'seat' ? `${m.who.name}, called ${m.who.by}` : `${c.who.name}, for ${m.who.by}`, lon: c.lon, lat: c.lat })));
  }
  /** Those heard of, for the journal. */
  known(): { id: string; name: string; who: string; word: string; lines: string[] }[] {
    return [...this.d.list].reverse().filter((m) => m.known && !m.mine).map((m) => ({
      id: m.id, name: `${m.who.name}, called ${m.who.by}`, who: `${KINDS[m.kind].word}, about ${m.town.name}`,
      word: m.over ? this.ending(m) : `${cap(this.step(m).word)}. ${m.strength >= 80 ? 'Stronger than anything the country has to send.' : m.strength >= 55 ? 'Strong enough to do what they say.' : m.strength >= 30 ? 'Not what they were.' : 'Down to the last few who have nowhere else to go.'}`,
      lines: [
        ...this.s.service.lines(m),
        ...(m.over ? [] : m.camps.filter((c) => c.known).map((c) => `${c.id === 'seat' ? 'The hold' : c.who.name}: ${c.broken !== undefined ? 'broken.' : `${c.name}, ${this.wayHere(c)}.`}`)),
        ...(m.burnt.length ? [`Burnt: ${m.burnt.map((b) => b.name).join(', ')}.`] : []),
        ...(m.tried.length && !m.over ? [`Others have gone after ${m.who.female ? 'her' : 'him'}: ${m.tried.map((k) => this.s.rivals.one(k).name).join(', ')}.`] : []),
      ],
    }));
  }

  // ---- Saving -----------------------------------------------------------------------------------------

  export(): MenacesData | undefined {
    return this.d.n || this.d.list.length ? (JSON.parse(JSON.stringify(this.d, (_k, v: unknown) => (v === Infinity ? -1 : v))) as MenacesData) : undefined;
  }
  import(d: MenacesData | undefined): void {
    this.d = d?.list ? (JSON.parse(JSON.stringify(d)) as MenacesData) : { list: [], n: 0, day: -1 };
    for (const m of this.d.list) {
      if (m.next < 0) m.next = Infinity;
      if (m.raidAt < 0) m.raidAt = Infinity;
      if (m.tryAt < 0) m.tryAt = Infinity;
      if (!m.over) background(this.s.quests.prepare(m.town.id, m.town.lon, m.town.lat), 'the game');
    }
  }
}
