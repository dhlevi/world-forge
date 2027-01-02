/**
 * Surveying, and the drawing of maps (docs/design/navigation.md, Making maps; backlog N63; rules/maps.ts, their sorts and numbers).
 *
 * - **Surveying** as the party goes (Y on the travel map), with a mapmaker's case: slower, and what is seen by the way set down, the truer
 *   the better the hand; aboard ship and on foot as well.
 * - **Drawing** a map of what has been set down about where the wanderer is: a simple one, a traveller's, or a detailed one.
 * - **Opened,** a map shows its ground; and what was not known of it is known.
 * - **Sold** or given to the cartographers' guild, once in a town for the same ground.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { TILE_M } from '@worldforge/core/local/chunk';
import { check } from '../../actors/checks';
import { Identity, Skills } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { makeItem, type Item } from '../../actors/items/item';
import { BOUGHT, chartWorth, countCells, drawTrue, MAP_KINDS, MAPS, OLD, packCells, qualityOf, sameGround, STALE, surveyReach, surveySlow, surveyTrue, trueWords, unpackCells, type Chart, type MapKind } from '../../actors/items/charts';
import { an, cap, kmBetween } from '../../util';
import type { RouteStep, SitePlace } from '../../worker/protocol';
import { DCELL, DCELL_M, TRAVEL_SIGHT_M } from '../discovery';
import type { PlaySession } from '../session';

/** Ground surveyed (x, y, how true, by turns); and the maps a town has had of the wanderer. */
export interface SurveyData {
  cells: number[];
  had: Record<string, Pick<Chart, 'k' | 'lon' | 'lat'>[]>;
  hand?: number;
}
const CASE = 'mapmakers_case';
const CELL_KM2 = (DCELL_M / 1000) ** 2;
/** So many minutes of the way between one look at how the work goes and the next. */
const LOOK_MIN = 60;

export class Survey {
  /** Surveying as they go. */
  on = false;
  private readonly cells = new Map<string, number>();
  private had: SurveyData['had'] = {};
  /** How true the work is, by the last look at it; and the minutes since. */
  private hand = 40;
  private since = LOOK_MIN;
  private stood = '';

  constructor(private readonly s: PlaySession) {}

  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }
  private get skill(): number {
    return this.s.player?.get(Skills)?.effective('cartography') ?? 0;
  }
  private kit(): Item | undefined {
    return this.inv?.d.items.find((i) => i.def === CASE && (i.uses ?? 1) > 0);
  }
  /** Why they cannot survey, if they cannot. */
  whyNot(): string | null {
    return this.kit() ? null : 'You need a mapmaker\'s case: paper, ink, a rule and a compass. (A market has them now and then; the cartographers\' guild, always.)';
  }
  toggle(): string | null {
    const why = this.on ? null : this.whyNot();
    if (why) this.s.game.say(why);
    else this.on = !this.on;
    return why;
  }

  // ---- On the way ----------------------------------------------------------------------------------------

  /** A look at how the work goes, each hour of it. */
  private look(min: number): void {
    this.since += min;
    if (this.since < LOOK_MIN || !this.s.player) return;
    this.since = 0;
    const r = check(this.s.player, 'cartography', { difficulty: 30, now: this.s.game.time });
    this.hand = surveyTrue(this.skill, r.chance - r.roll);
  }
  private sweep(tx: number, ty: number, radiusM: number): void {
    const cx = Math.floor(tx / DCELL), cy = Math.floor(ty / DCELL), r = radiusM / DCELL_M, n = Math.ceil(r);
    for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) {
      if (dx * dx + dy * dy > r * r + 0.5) continue;
      const k = `${cx + dx},${cy + dy}`;
      this.cells.set(k, Math.max(this.cells.get(k) ?? 0, this.hand));
    }
  }
  /** A step of travel (game/session-travel.ts): the ground about it set down. Returns the seconds more it takes. */
  step(st: Pick<RouteStep, 'min' | 'sight'>): number {
    if (!this.on || this.whyNot()) {
      this.on = false;
      return 0;
    }
    const g = this.s.game;
    this.look(st.min);
    this.sweep(g.px, g.py, (st.sight ?? TRAVEL_SIGHT_M) * this.s.travel.sightFactor() * surveyReach(this.skill));
    return st.min * 60 * surveySlow(this.skill);
  }
  /** On foot, or aboard: the ground seen from there. */
  from(tx: number, ty: number, radiusM: number, min: number): void {
    if (!this.on || this.whyNot()) return;
    const at = `${Math.floor(tx / DCELL)},${Math.floor(ty / DCELL)}`;
    if (at === this.stood) return;
    this.stood = at;
    this.look(min);
    this.sweep(tx, ty, radiusM);
  }

  // ---- Drawing ----------------------------------------------------------------------------------------------

  private cellOf(lon: number, lat: number): [number, number] {
    const p = this.s.travel.frame.fromLL(lon, lat);
    return [Math.floor(p[0] / TILE_M / DCELL), Math.floor(-p[1] / TILE_M / DCELL)];
  }
  /** What has been set down within so far of where the wanderer is: how much (km²), and how true. */
  about(km: number): { km2: number; acc: number } {
    const g = this.s.game, cx = Math.floor(g.px / DCELL), cy = Math.floor(g.py / DCELL), r2 = ((km * 1000) / DCELL_M) ** 2;
    let n = 0, q = 0;
    for (const [k, v] of this.cells) {
      const [x, y] = k.split(',').map(Number);
      if ((x - cx) ** 2 + (y - cy) ** 2 > r2) continue;
      n++;
      q += v;
    }
    return { km2: n * CELL_KM2, acc: n ? q / n : 0 };
  }
  /** The maps that could be drawn here now, each with why not. */
  choices(): { k: MapKind; label: string; why: string | null }[] {
    const g = this.s.game, kit = this.kit();
    return MAP_KINDS.map((k) => {
      const m = MAPS[k], have = this.about(m.km), left = kit?.uses ?? 0;
      return {
        k, label: `Draw ${m.name}, ${m.km} km about (${m.hours} hours, ${m.sheets === 1 ? 'a sheet' : `${m.sheets} sheets`}; ${Math.round(have.km2)} km² set down)`,
        why: g.z !== null ? 'Not down here.' : this.s.state.mode !== 'local' ? 'Stop somewhere first. (Back on foot, or in a camp.)' : have.km2 < m.need ? `You have surveyed ${Math.round(have.km2)} km² of the country about; it wants ${m.need}. (Y on the travel map, as you go.)` : left < m.sheets ? 'You have not the paper left for it.' : null,
      };
    });
  }
  /** What the ground hereabouts is called: the nearest settlement. */
  private here(): string {
    const s = this.s, town = s.justice.settlement(), [lon, lat] = s.travel.party();
    const near = s.quests.countryOf(s.quests.hereKey().key)?.towns.slice().sort((a, b) => kmBetween(lon, lat, a.lon, a.lat) - kmBetween(lon, lat, b.lon, b.lat))[0];
    return town?.name ?? near?.name ?? 'nowhere in particular';
  }
  /** Draws a map of the country about: hours at it, sheets of the case, and what comes of it. */
  async draw(k: MapKind): Promise<Item | null> {
    const s = this.s, m = MAPS[k], o = this.choices().find((x) => x.k === k)!, kit = this.kit();
    if (o.why || !kit || !s.player) {
      s.game.say(o.why ?? 'Not now.');
      return null;
    }
    const w = await s.field.work(m.hours * 3600, `Drawing ${m.name}`, { key: `map:${k}` });
    if (!w.done) return null;
    kit.uses = (kit.uses ?? m.sheets) - m.sheets;
    if (kit.uses <= 0) this.inv?.drop(kit.uid);
    const r = check(s.player, 'cartography', { difficulty: m.dc, now: s.game.time, learn: 1 + m.hours / 4 }), it = this.chart(k, drawTrue(this.about(m.km).acc, this.skill, r.chance - r.roll));
    it.maker = s.player.get(Identity)?.name;
    if (this.inv?.stow(it)) s.game.ground.put(s.game.px, s.game.py, [it]);
    s.player.changed();
    s.game.say(`You have drawn ${an(it.name ?? 'map')}: ${trueWords(it.chart!.acc)}.`);
    return it;
  }
  /** The map itself, of what is set down: a traveller's has all the country known, surveyed or not. */
  private chart(k: MapKind, acc: number): Item {
    const s = this.s, g = s.game, m = MAPS[k], [lon, lat] = s.travel.party(), cx = Math.floor(g.px / DCELL), cy = Math.floor(g.py / DCELL);
    const cover = packCells((dx, dy) => this.cells.has(`${cx + dx},${cy + dy}`) || (k === 'travellers' && g.discovery.known((cx + dx) * DCELL, (cy + dy) * DCELL)), Math.round((m.km * 1000) / DCELL_M));
    return this.item({ k, lon, lat, km: m.km, acc, of: this.here(), t: g.time, cover, opened: true });
  }
  private item(c: Chart): Item {
    return { ...makeItem('map', { quality: qualityOf(c.acc), name: MAPS[c.k].title(c.of) }), chart: c };
  }

  // ---- Opened -------------------------------------------------------------------------------------------------

  /** The ground a map shows, worked out when it is first opened if it was not of the wanderer's drawing: less of it, the less true it is. */
  async compile(c: Chart): Promise<string> {
    if (c.cover) return c.cover;
    const [cx, cy] = this.cellOf(c.lon, c.lat), r = Math.round((c.km * 1000) / DCELL_M), seed = `${this.s.o.settings.seed}#map#${c.k}${Math.round(c.lon * 100)},${Math.round(c.lat * 100)}`;
    // (Gaps in blots, not specks: a valley left out, a hill nobody climbed.)
    const gap = (x: number, y: number) => (hashString(`${seed}#${x >> 2},${y >> 2}`) % 1000) / 1000 < (100 - c.acc) / 220;
    let on = (x: number, y: number) => !gap(x, y);
    if (c.k === 'travellers') {
      const dLat = c.km / 111, dLon = dLat / Math.max(0.1, Math.cos((c.lat * Math.PI) / 180)), a = await this.s.world.requestArea?.({ west: c.lon - dLon, east: c.lon + dLon, south: c.lat - dLat, north: c.lat + dLat }, false), way = new Set<string>();
      const mark = (lon: number, lat: number, n: number) => {
        const [x, y] = this.cellOf(lon, lat);
        for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) way.add(`${x + dx},${y + dy}`);
      };
      for (const p of a?.places ?? []) if (/^(village|town|city|hamlet)$/.test(p.tier)) mark(p.lon, p.lat, 2);
      for (const { pts } of a?.roads ?? []) for (let i = 1; i < pts.length; i++) {
        const n = Math.max(1, Math.ceil(kmBetween(...pts[i - 1], ...pts[i]) / 0.7));
        for (let j = 0; j <= n; j++) mark(pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * j) / n, pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * j) / n, 1);
      }
      on = (x, y) => way.has(`${x},${y}`) && !gap(x, y);
    }
    return (c.cover = packCells((dx, dy) => on(cx + dx, cy + dy), r));
  }
  /** The cells of a map, as they lie on the travel map. */
  shows(c: Chart): Set<string> {
    const [cx, cy] = this.cellOf(c.lon, c.lat);
    return new Set(unpackCells(c.cover ?? '0:').map(([x, y]) => `${cx + x},${cy + y}`));
  }
  /** Opens a map: what is on it is known from now on. Returns what it told. (An old one, found, is of somewhere not far off.) */
  async open(it: Item): Promise<string> {
    const g = this.s.game;
    if (!it.chart && it.def === 'old_map') {
      const [lon, lat] = this.s.travel.party(), r = mulberry32(hashString(`${it.uid}#old`)), a = r() * 2 * Math.PI, km = OLD.km[0] + r() * (OLD.km[1] - OLD.km[0]);
      it.chart = { k: 'simple', lon: lon + (Math.cos(a) * km) / 111 / Math.max(0.1, Math.cos((lat * Math.PI) / 180)), lat: lat + (Math.sin(a) * km) / 111, km: 14, acc: OLD.acc, of: 'somewhere not far from here', t: -1 };
    }
    const c = it.chart;
    if (!c) return 'There is nothing on it.';
    await this.compile(c);
    c.opened = true;
    const n = g.discovery.add([...this.shows(c)].map((k) => k.split(',').map(Number) as [number, number]));
    if (n) this.s.redraw();
    return n ? `${cap(MAPS[c.k].name)}, ${trueWords(c.acc)}. It shows you ${Math.round(n * CELL_KM2)} km² you did not know.` : `${cap(MAPS[c.k].name)}, ${trueWords(c.acc)}. There is nothing on it that you did not know.`;
  }
  private km2(c: Chart): number {
    return c.cover ? countCells(c.cover) * CELL_KM2 : MAPS[c.k].full;
  }

  // ---- Bought and sold -------------------------------------------------------------------------------------------

  worth(c: Chart): number {
    return chartWorth(c, this.km2(c));
  }
  /** How much of its worth a map has in a town: all, or little if they have had that ground of the wanderer already. */
  fresh(c: Chart, town: string | undefined): number {
    return town && this.had[town]?.some((x) => sameGround(x, c, kmBetween(x.lon, x.lat, c.lon, c.lat))) ? STALE : 1;
  }
  took(c: Chart, town: string | undefined): void {
    if (town && this.fresh(c, town) === 1) (this.had[town] ??= []).push({ k: c.k, lon: c.lon, lat: c.lat });
  }
  /** The maps to be bought of a place today: copies, of the country about. */
  wares(from: keyof typeof BOUGHT, r: () => number): Item[] {
    const [lon, lat] = this.s.travel.party(), of = this.here(), t = this.s.game.time;
    const kinds: MapKind[] = from === 'guild' ? MAP_KINDS : from === 'library' ? ['simple', 'travellers'] : r() < 0.5 ? ['simple'] : r() < 0.4 ? ['travellers'] : [];
    return kinds.map((k) => this.item({ k, lon, lat, km: MAPS[k].km, acc: Math.round(BOUGHT[from][0] + r() * (BOUGHT[from][1] - BOUGHT[from][0])), of, t }));
  }
  /** Maps of one's own making that a hall of the cartographers would be glad of. */
  gifts(p: SitePlace): { id: string; label: string }[] {
    if (p.role !== 'guild:cartographers') return [];
    const town = this.s.justice.settlement()?.id, me = this.s.player?.get(Identity)?.name;
    return (this.inv?.d.items ?? []).filter((i) => i.chart && i.maker === me && !i.quest && this.fresh(i.chart, town) === 1).slice(0, 4).map((i) => ({ id: `mapgift:${i.uid}`, label: `Give the guild your ${i.name}` }));
  }
  give(p: SitePlace, uid: string): string {
    const it = this.inv?.get(uid), c = it?.chart, s = this.s;
    if (!it || !c || !this.gifts(p).some((x) => x.id === `mapgift:${uid}`)) return 'They have that ground already.';
    this.inv!.drop(uid);
    this.took(c, s.justice.settlement()?.id);
    s.factions.workFor(null, p, Math.max(1, Math.round((MAPS[c.k].regard * c.acc) / 70)));
    s.reputation.deed('academic', MAPS[c.k].regard / 4, 1);
    s.player?.changed();
    return c.acc >= 65 ? 'The warden unrolls it, and says nothing for some time, and sends for two more of them to look at it. It is to be copied tonight.' : c.acc >= 35 ? 'The warden goes over it with a finger, and nods. There is a drawer for it, with your name on the card.' : 'The warden turns it one way up, and then the other. It is kindly meant, and is kindly taken.';
  }

  export(): SurveyData | undefined {
    if (!this.cells.size && !Object.keys(this.had).length) return undefined;
    return { cells: [...this.cells].flatMap(([k, q]) => [...k.split(',').map(Number), Math.round(q)]), had: structuredClone(this.had), hand: this.hand };
  }
  import(d: SurveyData | undefined): void {
    this.cells.clear();
    for (let i = 0; i + 2 < (d?.cells.length ?? 0); i += 3) this.cells.set(`${d!.cells[i]},${d!.cells[i + 1]}`, d!.cells[i + 2]);
    this.had = structuredClone(d?.had ?? {});
    this.hand = d?.hand ?? 40;
    this.on = false;
  }
  /** So much of the country about surveyed at once, for the window for trying things out. */
  trial(km: number): void {
    this.sweep(this.s.game.px, this.s.game.py, km * 1000);
  }
}
