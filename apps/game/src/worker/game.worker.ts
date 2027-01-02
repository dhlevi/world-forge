/**
 * Holds the generated world and makes the local map's chunks (core local/chunk.ts) on request,
 * off the main thread.
 */
import { curseTags } from '@worldforge/core/local/under';
import { generateWorld, type GeneratedWorld } from '@worldforge/core/gen/world';
import { LocalWorld, curseAtLL } from '@worldforge/core/local/chunk';
import { SP } from '@worldforge/core/gen/special';
import type { Settlement } from '@worldforge/core/gen/settlements';
import { TileRenderer } from '@worldforge/core/render/tiles';
import { STEP_M, TravelGrid, wildness } from '@worldforge/core/local/travel';
import { baronyAt } from '@worldforge/core/export/gamedata';
import { CULTURES } from '@worldforge/core/names/cultures';
import { personName, type PersonName } from '@worldforge/core/lore/names';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import type { RouteStep, FromWorker, StartSite, ToWorker, LocalSite, TravelArea } from './protocol';
import { catalogue, cultureOf, regionAt, resetCatalogue, tonguesNear } from './catalogue';
import { faithZealous, magicStances } from './magic-view';
import { bubbleAt, forgetPeople, peopleIn } from './people';
import { banditry, banditsIn } from './bandits';
import { steadCulture, steadFolkIn, steadHousehold, steadName } from './stead-folk';
import { STEAD_CELL } from '@worldforge/core/local/steads';
import { delveFolkIn } from './delve';
import { ruinFolkIn, seaFolkIn } from './ruins';
import { deepWarFolkIn } from './deep-war';
import { streetFolkIn } from './streets';
import { bandCell } from '../rules/bands';
import { animalsIn, gameAt, monstersBelow, roomsAbout } from './fauna';
import { localFlora, loreDoc } from './lore';
import { groveWord, placeLayout } from './place-layout';
import { seaOf } from './water';
import { townGraph } from './towns';
import { landfallOf, marketGraph, seaCourseOf, seaRouteOf } from './markets';
import { riverLanesOf } from './river-lanes';
import { faithOfLand, faithViewOf } from './faith-view';
import { hazardsNear } from './hazards';
import { landGives } from './land';
import { realmGraph } from './realms';
import { harvestsAt, tradeDays } from './trade';
import { deepAtlas, deepLanding, deepWayAt } from './deep';

/** Below this level, one is in the deep (its cities' people are about, not the land's). */
const DEEP_BAND = -60;
import { forgetTies, placeTies } from './ties';
import { residentBy } from './resident';
import { wallsAt } from './town-walls';
import { HALLS, hallsImage, hallsSite } from './halls';
import { siteArms } from './arms';
import { deepTowns } from '@worldforge/core/towns/deep-towns';
import { boardsOf, findSite, forgetSites, gatesOf, planImage, planOf, rememberSites, siteInfo, townAccount, walkGridOf, waysDownOf } from './sites';
import { viceOf } from './vice';
import type { Answers, Homeland } from './requests';
import { nearestPrison, prisonCells } from './prison';

let world: GeneratedWorld | null = null;
let local: LocalWorld | null = null;
let tiles: TileRenderer | null = null;
let travel: TravelGrid | null = null;

/** The realm a place lies in: the top of its barony's chain of lieges. */
function realmAt(w: GeneratedWorld, lon: number, lat: number): { name: string; id: number } | undefined {
  let u = w.politics.units[baronyAt(w, lon, lat)];
  for (let guard = 0; u && u.parent >= 0 && guard < 12; guard++) u = w.politics.units[u.parent];
  return u ? { name: u.name, id: u.id } : undefined;
}

/**
 * A place's kingdom and region for reputation (docs/design/reputation.md): the top of its chain of
 * lieges, and the duchy it lies in (its county where there is no duchy; the realm itself where
 * there is neither).
 */
function polityAt(w: GeneratedWorld, lon: number, lat: number): { realm?: { id: string; name: string }; region?: { id: string; name: string } } {
  const units = w.politics.units;
  const chain: typeof units = [];
  let u = units[baronyAt(w, lon, lat)];
  for (let guard = 0; u && guard < 12; guard++) {
    chain.push(u);
    u = u.parent >= 0 ? units[u.parent] : undefined!;
  }
  const top = chain.at(-1);
  if (!top) return {};
  const reg = chain.find((x) => x.level === 2) ?? chain.find((x) => x.level === 1) ?? top;
  return { realm: { id: `k${top.id}`, name: top.name }, region: { id: `r${reg.id}`, name: reg.name } };
}

/** The country about a homestead of the wanderer's (game/home/home-world.ts): how near folk and roads are, and whose land it is. */
function homeland(w: GeneratedWorld, l: LocalWorld, x: number, y: number): Homeland {
  const [mx, my] = l.tileCentre(x, y), [lon, lat] = l.tileLL(x, y);
  let near: Homeland['near'] = null, town: Homeland['town'] = null;
  for (const s of l.sitesNear(mx, my, mx, my, 40000)) {
    if (s.deep || s.abandoned) continue;
    const c = l.frame.fromLL(s.lon, s.lat), km = Math.max(0, (Math.hypot(c[0] - mx, c[1] - my) - s.radiusM) / 1000), it = { id: s.id, name: s.name ?? s.id, km };
    if (!near || km < near.km) near = it;
    if (s.tier !== 'village' && (!town || km < town.km)) town = it;
  }
  const roadKm = [0.2, 0.5, 1, 2, 4].find((km) => l.roadNear(lon, lat, km * 1000)) ?? null;
  return { near, town, roadKm, ...polityAt(w, lon, lat), culture: cultureOf(w, { lon, lat }) ?? 0, gives: landGives(l, x, y), faith: faithOfLand(w, lon, lat) ?? undefined };
}

/** A settlement about the wanderer, as the game gets it. */
function localSite(w: GeneratedWorld | null, l: LocalWorld, x: Settlement): LocalSite {
  const p = l.frame.fromLL(x.lon, x.lat);
  return { id: x.id, name: x.name ?? x.id, tier: x.tier, x: p[0], y: p[1], radiusM: x.radiusM, ...(x.delve ? { halls: true } : {}), ...(w ? polityAt(w, x.lon, x.lat) : {}) };
}

const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

const startOf = (s: Settlement): StartSite => {
  const realm = world ? realmAt(world, s.lon, s.lat) : undefined;
  const ci = world ? cultureOf(world, s) : s.culture;
  return {
    id: s.id, name: s.name ?? s.id, tier: s.tier, population: s.population, lon: s.lon, lat: s.lat,
    realm: realm?.name, realmId: realm?.id,
    culture: ci !== undefined ? CULTURES[ci]?.name : undefined, cultureIndex: ci,
    coastal: !!s.coastal, university: !!s.university, region: world ? regionAt(world, s.lon, s.lat) : undefined,
  };
};

/** The game wanting a world. */
function needWorld(): GeneratedWorld {
  if (!world) throw new Error('No world yet.');
  return world;
}
/** The game wanting a game started. */
function needLocal(): LocalWorld {
  if (!local) throw new Error('No game started.');
  return local;
}

/** The most cells of the country (core local/steads.ts) looked over for homesteads in one view of the travel map. */
const STEADS_SHOWN = 300;

/** The steps of a route on the travel map, cell by cell from one: what each is like and how long it takes. */
function stepsOf(from: [number, number], cells: [number, number][]): RouteStep[] {
  const CH = 64;
  let prev = from;
  // A step through a cursed land: its curse, for the Endless Maze (game/below/curses.ts).
  const cursePart = (cx: number, cy: number) => {
    const [lon, lat] = local!.tileLL(cx * CH + CH / 2, cy * CH + CH / 2);
    const cu = curseAtLL(world!.raster, lon, lat);
    return cu ? { curse: cu } : {};
  };
  return cells.map(([cx, cy]) => {
    const c = travel!.cell(cx, cy);
    const a = travel!.cell(prev[0], prev[1]);
    const run = STEP_M * (prev[0] !== cx && prev[1] !== cy ? Math.SQRT2 : 1);
    const slope = Math.round((Math.abs(c.elev - a.elev) / run) * 1000) / 1000;
    // The same river over two steps is waded, or ferried over, once (in the first).
    const st = { cx, cy, min: travel!.stepMinutes(prev[0], prev[1], cx, cy), way: c.way, ford: c.ford && !a.ford, swim: c.swim, ...(c.crossing && c.crossing !== a.crossing ? { crossing: c.crossing } : {}), biome: c.biome, sight: travel!.sightM(cx, cy), slope, banditry: banditry(world!, local!, ...bandCell(cx, cy), c.way), ...(wildness(c) ? { wild: wildness(c) } : {}), ...(c.special ? { special: c.special } : {}), ...(c.special === SP.cursed ? cursePart(cx, cy) : {}) };
    prev = [cx, cy];
    return st;
  });
}

/** The plain requests (worker/requests.ts), each answered from the world. */
const ANSWERS: Answers = {
  ways: (a) => needLocal().ways.here(a.lon, a.lat),
  followWay: (a) => {
    const f = needLocal().ways.follow(a.way, a.dir, a.from), r = f && travel ? travel.along(a.cell[0], a.cell[1], f.pts) : null;
    if (!f || !r) return null;
    const steps = stepsOf(a.cell, r.cells);
    for (const p of f.passed) {
      const k = r.km.findIndex((km) => km >= p.km);
      if (k >= 0) steps[k].note = steps[k].note ? `${steps[k].note} ${p.text}` : p.text;
    }
    return { steps, at: f.pts[f.pts.length - 1], end: f.end, last: f.last };
  },
  lore: (a) => loreDoc(needWorld(), a.kind, a.of, a.near),
  flora: (a) => (world ? localFlora(world, a.lon, a.lat) : []),
  rooms: (a) => (needWorld(), roomsAbout(needLocal(), a.x, a.y, a.z)),
  deepAtlas: () => (world ? deepAtlas(world) : null),
  deepWhere: (a) => needLocal().deepWhere(a.x, a.y, a.z),
  deepWay: (a) => deepWayAt(needLocal(), a.x, a.y, a.z),
  deepLanding: (a) => deepLanding(needWorld(), needLocal(), a.place),
  game: (a) => (world && local ? gameAt(world, local, a.lon, a.lat, a.winter) : []),
  towns: () => townGraph(needWorld()),
  markets: () => marketGraph(needWorld()),
  seaRoute: (a) => seaRouteOf(needWorld(), a.from, a.to),
  seaCourse: (a) => seaCourseOf(needWorld(), a.from, a.to),
  landfall: (a) => landfallOf(needWorld(), a.lon, a.lat, a.km),
  riverLanes: (a) => riverLanesOf(needWorld(), a.from),
  faith: (a) => faithViewOf(needWorld(), a.name),
  faithOfLand: (a) => faithOfLand(needWorld(), a.lon, a.lat),
  steadsAvoid: (a) => (needLocal().steadsBegin(a.at), true),
  homeland: (a) => homeland(needWorld(), needLocal(), a.x, a.y),
  polity: (a) => polityAt(needWorld(), a.lon, a.lat),
  hazards: (a) => hazardsNear(needWorld(), a.seed, a.lon, a.lat, a.day),
  realms: () => realmGraph(needWorld()),
  trade: (a) => tradeDays(marketGraph(needWorld()), a.snap),
  harvests: (a) => harvestsAt(a.seed, realmGraph(needWorld()).realms, a.day, a.startDoy),
  wallsAt: (a) => wallsAt(needLocal(), a.site, a.lon, a.lat),
  resident: (a) => residentBy(needWorld(), needLocal(), a.id),
  prisonCells: (a) => prisonCells(needLocal(), a.x, a.y),
  nearestPrison: (a) => nearestPrison(needWorld(), a.lon, a.lat, (lo, la) => realmAt(needWorld(), lo, la)?.id),
};

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  try {
    if (m.type === 'request') {
      post({ type: 'answer', id: m.id, value: (ANSWERS[m.kind] as (a: unknown) => unknown)(m.args) });
      return;
    }
    if (m.type === 'world') {
      const t0 = performance.now();
      local = null;
      tiles = null;
      resetCatalogue();
      forgetSites();
      forgetPeople();
      forgetTies();
      world = generateWorld(m.settings, (stage, pct) => post({ type: 'progress', stage, pct }));
      tiles = new TileRenderer(world.raster, world.rivers);
      rememberSites(world.settlements);
      const starts = world.settlements.filter((s) => s.tier !== 'village').sort((a, b) => b.population - a.population).map(startOf);
      const summary = {
        cities: starts.filter((s) => s.tier === 'city').length,
        towns: starts.filter((s) => s.tier === 'town').length,
        realms: world.politics.units.filter((u) => u.parent < 0).length,
        ms: performance.now() - t0,
      };
      // The cities of the deep, where its peoples begin (docs/design/underworld.md, U7).
      const u = world.raster.underworld, realms = u?.realms ?? [];
      const deepStarts: StartSite[] = (u ? deepTowns(u) : []).map((s) => {
        const n = u!.nodes[s.deep!.node], rm = n.realm !== undefined ? realms[n.realm] : undefined;
        return {
          ...startOf(s), region: n.en, ...(rm ? { realm: rm.en ?? rm.name } : {}), realmId: undefined,
          culture: CULTURES[s.culture ?? 0]?.name, cultureIndex: s.culture, coastal: false, deep: { node: s.deep!.node, z: s.deep!.z },
        };
      });
      post({ type: 'world', ms: summary.ms, starts, summary, cultures: world.raster.cultures, deepStarts });
    } else if (m.type === 'tile') {
      if (!tiles) {
        post({ type: 'tile', id: m.id, bitmap: null });
        return;
      }
      const px = tiles.renderTile(m.z, m.x, m.y, m.layer, 256);
      createImageBitmap(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer, px.byteOffset, px.length), 256, 256))
        .then((bitmap) => post({ type: 'tile', id: m.id, bitmap }, [bitmap]))
        .catch((err: unknown) => post({ type: 'error', id: m.id, message: err instanceof Error ? err.message : String(err) }));
    } else if (m.type === 'start') {
      if (!world) throw new Error('No world yet.');
      // (Or a city of the deep: U7.)
      const s = world.settlements.find((x) => x.id === m.id) ?? (m.id.startsWith('deeptown') && world.raster.underworld ? deepTowns(world.raster.underworld).find((x) => x.id === m.id) : undefined);
      if (!s) throw new Error(`No settlement ${m.id}.`);
      const t0 = performance.now();
      post({ type: 'progress', stage: `Laying out ${s.name ?? 'the town'}`, pct: 0.5 });
      local = new LocalWorld(world, s);
      travel = new TravelGrid(local);
      // A city of the deep: its cavern's landing (the game sets the wanderer down there, below), not the land above.
      const land = s.deep ? local.deepPlan(`deep${s.deep.node}`)?.landing : null;
      // A new life in this world (an old game's frame): set down at its own home instead.
      const home = m.home ? world.settlements.find((x) => x.id === m.home) : undefined;
      const tile: [number, number] = home ? local.startTile(local.tileAt(home.lon, home.lat)) : land ? [land.x, land.y] : local.startTile();
      // Settlements within reach of a long walk, for the location panel.
      const half = 40000;
      const sites: LocalSite[] = local.sitesNear(-half, -half, half, half, 0).map((x) => localSite(world, local!, x));
      post({ type: 'started', site: startOf(s), tile, sites, ms: performance.now() - t0, ...(home ? { home: startOf(home) } : {}) });
    } else if (m.type === 'route') {
      if (!local || !travel) throw new Error('No game started.');
      const [tx, ty] = local.tileAt(m.to[0], m.to[1]);
      const CH = 64;
      const r = travel.routeToward(m.from[0], m.from[1], Math.floor(tx / CH), Math.floor(ty / CH), 600, m.options ?? {});
      const steps = r ? stepsOf(m.from, r.cells) : null;
      post({ type: 'route', id: m.id, steps, minutes: r?.minutes ?? 0, partial: r?.partial ?? false });
    } else if (m.type === 'area') {
      if (!world || !local) throw new Error('No game started.');
      const inBox = (lon: number, lat: number) => lon >= m.west && lon <= m.east && lat >= m.south && lat <= m.north;
      const roads: { cls: string; pts: [number, number][] }[] = [];
      for (const f of world.roads.features) {
        const c = f.geometry.coordinates;
        if (!c.some((p) => inBox(p[0], p[1]))) continue;
        roads.push({ cls: f.properties.cls, pts: c.map((p) => [p[0], p[1]] as [number, number]) });
      }
      const places: TravelArea['places'] = [];
      for (const s of world.settlements) if (inBox(s.lon, s.lat)) places.push({ id: s.id, name: s.name ?? s.id, tier: s.tier, lon: s.lon, lat: s.lat, radiusM: s.radiusM });
      // The ways down into the deep (from 4 December 2026): sinkholes, lava tubes and the delves' deep roads.
      const uw = world.raster.underworld;
      uw?.entrances.forEach((e, i) => {
        if (!inBox(e.lon, e.lat)) return;
        const to = uw.nodes[e.node]?.en ?? uw.nodes[e.node]?.name;
        places.push({ id: `deepe${i}`, name: e.kind === 'delve' ? `the deep road of ${e.en}` : e.en, tier: 'way', lon: e.lon, lat: e.lat, kind: e.kind === 'delve' ? 'deep road' : e.kind === 'vent' ? 'lava tube' : 'sinkhole', ...(to ? { to } : {}) });
      });
      if (m.fine) {
        for (let by = Math.floor(m.south); by <= Math.floor(m.north); by++) for (let bx = Math.floor(m.west); bx <= Math.floor(m.east); bx++) {
          const blk = local.towns.blockAt(bx, by);
          for (const t of blk.tracks) {
            const c = t.geometry.coordinates;
            if (c.some((p) => inBox(p[0], p[1]))) roads.push({ cls: 'track', pts: c.map((p) => [p[0], p[1]] as [number, number]) });
          }
          rememberSites(blk.villages);
          for (const v of blk.villages) if (inBox(v.lon, v.lat)) places.push({ id: v.id, name: v.name ?? '', tier: 'village', lon: v.lon, lat: v.lat, kind: v.kind, radiusM: v.radiusM });
          for (const l of blk.lairs) if (inBox(l.lon, l.lat) && (l.kind === 'cave' || l.kind === 'deep')) places.push({ id: l.id, name: l.en ?? l.name, tier: 'lair', lon: l.lon, lat: l.lat, kind: l.kind });
          // Groves: walked into, not entered below; their layout drawn on the travel map close in.
          for (const l of blk.lairs) if (inBox(l.lon, l.lat) && l.kind === 'pass') places.push({ id: l.id, name: l.en ?? l.name, tier: 'pass', lon: l.lon, lat: l.lat, kind: l.tags.includes('snow') ? 'high pass' : 'mountain pass', radiusM: 0, layout: placeLayout(l) });
          for (const l of blk.lairs) if (inBox(l.lon, l.lat) && l.kind === 'glade') places.push({ id: l.id, name: l.en ?? l.name, tier: 'grove', lon: l.lon, lat: l.lat, kind: l.order ? 'sacred grove' : groveWord(l), radiusM: 0, layout: placeLayout(l) });
          for (const d of blk.dungeons) if (!d.town && inBox(d.lon, d.lat)) places.push({ id: d.id, name: d.en ?? d.name, tier: 'lair', lon: d.lon, lat: d.lat, kind: d.kind, ...(d.tags.includes('cursed') ? { ...curseTags(d.tags), ...(d.story ? { story: d.story } : {}) } : {}) });
        }
      }
      // Homesteads in the wild (core local/steads.ts), in a view close enough to show them.
      if (m.fine) {
        const [ax, ay] = local.tileAt(m.west, m.north), [bx, by] = local.tileAt(m.east, m.south);
        const x0 = Math.floor(ax / STEAD_CELL), x1 = Math.floor(bx / STEAD_CELL), y0 = Math.floor(ay / STEAD_CELL), y1 = Math.floor(by / STEAD_CELL);
        if ((x1 - x0 + 1) * (y1 - y0 + 1) <= STEADS_SHOWN) for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
          const s = local.steads.siteIn(cx, cy), plan = s ? local.steads.near(s.x, s.y, s.x, s.y).find((p) => p.site.id === s.id) : undefined;
          if (!s || !plan) continue;
          const [lon, lat] = local.tileLL(s.x, s.y);
          if (inBox(lon, lat)) places.push({ id: s.id, name: steadName(plan, steadHousehold(plan, steadCulture(world!, local, plan))[0].name), tier: 'stead', lon, lat, kind: s.kind, radiusM: 0 });
        }
      }
      post({ type: 'area', id: m.id, area: { roads, places } });
    } else if (m.type === 'people') {
      if (!world || !local) throw new Error('No game started.');
      // In the deep (docs/design/underworld.md, U3): its cities' people (and a hold's), none of the land's.
      const deep = m.z !== undefined && m.z !== null && m.z <= DEEP_BAND;
      const radius = bubbleAt(local, m.x, m.y, deep);
      const grid = travel;
      const bands = deep ? [] : banditsIn(world, local, m.x, m.y, radius, m.time, (cx, cy) => grid?.cell(cx, cy).way, m.ambush);
      const halls = [...delveFolkIn(world, local, m.x, m.y, radius, m.time), ...(deep ? [...ruinFolkIn(world, local, m.x, m.y, radius), ...seaFolkIn(world, local, m.x, m.y, radius), ...deepWarFolkIn(world, local, m.x, m.y, m.z!, radius, m.time)] : [])];
      const streets = deep ? [] : [...streetFolkIn(world, local, m.x, m.y, radius, m.time), ...steadFolkIn(world, local, m.x, m.y, radius, m.time)];
      post({ type: 'people', id: m.id, people: [...peopleIn(world, local, m.x, m.y, radius, m.time, m.rise, m.set, deep ? m.z! : null, m.appointed), ...bands, ...halls, ...streets], radius });
    } else if (m.type === 'animals') {
      if (!world || !local) throw new Error('No game started.');
      const radius = bubbleAt(local, m.x, m.y);
      post({ type: 'animals', id: m.id, groups: m.z !== undefined ? monstersBelow(world, local, m.x, m.y, m.z, m.time) : animalsIn(world, local, m.x, m.y, radius, m.time, m.winter, m.lifted, m.harsh), radius });
    } else if (m.type === 'endless') {
      if (!local) throw new Error('No game started.');
      const chunks = m.set ? local.setEndless(m.set.site, { visit: m.set.visit, from: m.set.from, to: m.set.to }, m.set.x, m.set.y) : [];
      post({ type: 'endless', id: m.id, sites: local.endlessSites(), chunks });
    } else if (m.type === 'catalogue') {
      if (!world) throw new Error('No world yet.');
      post({ type: 'catalogue', id: m.id, catalogue: catalogue(world) });
    } else if (m.type === 'names') {
      const r = mulberry32(hashString(`${m.seed}#names#${m.culture}`));
      const male: PersonName[] = [], female: PersonName[] = [];
      for (let i = 0; i < m.count; i++) {
        male.push(personName(m.culture, false, r));
        female.push(personName(m.culture, true, r));
      }
      // Each given name once, and then those drawn again: none is offered twice while there are others.
      const once = (list: PersonName[]) => {
        const first = (n: PersonName, i: number) => list.findIndex((x) => x.given === n.given) === i;
        return [...list.filter(first), ...list.filter((n, i) => !first(n, i))];
      };
      post({ type: 'names', id: m.id, male: once(male), female: once(female) });
    } else if (m.type === 'site') {
      if (!local) throw new Error('No game started.');
      // The hall view of a delve or a grey dwarf hold (U4).
      if (m.siteId.endsWith(HALLS)) {
        const h = findSite(local.towns, m.siteId.slice(0, -HALLS.length), m.lon, m.lat);
        const hs = h ? hallsSite(local, h) : null;
        const ha = h ? siteArms(world!, h) : null;
        post({ type: 'site', id: m.id, site: hs ? { ...hs, ...(ha ? { arms: ha } : {}) } : null, gates: [] });
        return;
      }
      const s = findSite(local.towns, m.siteId, m.lon, m.lat);
      if (!s) {
        post({ type: 'site', id: m.id, site: null, gates: [] });
        return;
      }
      const feats = planOf(local.towns, s, local);
      const ci = cultureOf(world!, s);
      const arms = siteArms(world!, s);
      const info = siteInfo(s, feats);
      // A mages' tower that is a college (core gen/special.ts), for its teaching (docs/design/magic.md, Stage M2).
      if (s.tower?.college) for (const p of info.places) if (p.role === 'magetower') p.college = true;
      // The seedier side (N5: worker/vice.ts), each house in its quarter.
      const vice = viceOf(world!, s, feats, info.places);
      if (vice) for (const h of vice.houses) h.quarter = info.quarters.reduce((b, q) => (!b || Math.hypot(q.lon - h.lon, q.lat - h.lat) < Math.hypot(b.lon - h.lon, b.lat - h.lat) ? q : b), null as (typeof info.quarters)[number] | null)?.name ?? '';
      post({ type: 'site', id: m.id, site: { ...info, ...(arms ? { arms } : {}), ...(vice ? { vice } : {}), culture: ci !== undefined ? CULTURES[ci]?.name : undefined, cultureIndex: ci, tongues: tonguesNear(world!, s, ci), magic: magicStances(world!, ci), ...(faithZealous(world!, ci) ? { zealous: true } : {}), boards: boardsOf(feats), account: townAccount(world!, s), walk: walkGridOf(s, feats), waysDown: waysDownOf(feats) }, gates: gatesOf(s, feats) });
    } else if (m.type === 'ties') {
      if (!local || !world) throw new Error('No game started.');
      const placed = placeTies(world, local, m.ties);
      // The houses they live in are worked out again, with them in.
      forgetPeople();
      post({ type: 'ties', id: m.id, placed });
    } else if (m.type === 'sites') {
      // The settlements about a point, for the location panel and the city view as the party travels.
      const sites: LocalSite[] = local ? local.sitesNear(m.x - m.half, m.y - m.half, m.x + m.half, m.y + m.half, 0).map((x) => localSite(world, local!, x)) : [];
      // The cities of the deep about it, at their level.
      if (local) for (const d of local.towns.deepSites()) {
        const p = local.frame.fromLL(d.lon, d.lat);
        if (Math.abs(p[0] - m.x) <= m.half && Math.abs(p[1] - m.y) <= m.half) {
          rememberSites([d]);
          // (A grey dwarf hold is carved halls, not a town with a plan: it has a hall view instead.)
          const hold = d.deep!.people === 'greydwarf' && !d.deep!.hamlet;
          // Its realm of the deep, as its kingdom and region both (for reputation).
          const node = world?.raster.underworld?.nodes[d.deep!.node], dr = node?.realm !== undefined ? world?.raster.underworld?.realms?.[node.realm] : undefined;
          const realm = dr ? { id: `u${node!.realm}`, name: dr.en } : undefined;
          sites.push({ id: d.id, name: d.nameEn ?? d.name ?? d.id, tier: hold ? 'hold' : d.tier, x: p[0], y: p[1], radiusM: d.radiusM, z: d.deep!.z, ...(hold ? { halls: true } : {}), ...(realm ? { realm, region: realm } : {}) });
        }
      }
      post({ type: 'sites', id: m.id, sites });
    } else if (m.type === 'climate') {
      if (!world) throw new Error('No world yet.');
      const r = world.raster;
      const i = ((Math.floor(((m.lon + 180) / 360) * r.W) % r.W) + r.W) % r.W, j = Math.min(r.H - 1, Math.max(0, Math.floor(((90 - m.lat) / 180) * r.H)));
      const c = j * r.W + i;
      const curse = curseAtLL(r, m.lon, m.lat);
      post({ type: 'climate', id: m.id, warm: r.tempWarm[c], cold: r.tempCold[c], precipSummer: r.precipSummer[c], precipWinter: r.precipWinter[c], windU: r.windU[c], windV: r.windV[c], ...(curse ? { curse } : {}) });
    } else if (m.type === 'plan') {
      if (!local) throw new Error('No game started.');
      if (m.siteId.endsWith(HALLS)) {
        const h = findSite(local.towns, m.siteId.slice(0, -HALLS.length), m.lon, m.lat);
        const image = h ? hallsImage(local, h, m.radius) : null;
        post({ type: 'plan', id: m.id, image }, image ? [image.bitmap] : []);
        return;
      }
      const s = findSite(local.towns, m.siteId, m.lon, m.lat);
      if (!s) {
        post({ type: 'plan', id: m.id, image: null });
        return;
      }
      const image = planImage(s, local.towns, { mpp: m.mpp, radius: m.radius, illustrated: m.illustrated }, local);
      post({ type: 'plan', id: m.id, image }, [image.bitmap]);
    } else if (m.type === 'chunk') {
      if (!local) throw new Error('No game started.');
      const c = local.chunk(m.cx, m.cy);
      // Copies: the worker keeps its own in its cache.
      const layers = c.layers.map((l) => ({ z: l.z, ground: l.ground.slice(), object: l.object.slice(), area: l.area.slice() }));
      const chunk = { ...c, ground: c.ground.slice(), object: c.object.slice(), area: c.area.slice(), elev: c.elev.slice(), layers, salt: seaOf(local, m.cx, m.cy, c.ground, c.elev) };
      post({ type: 'chunk', chunk }, [chunk.ground.buffer, chunk.object.buffer, chunk.area.buffer, chunk.elev.buffer, chunk.salt.buffer, ...layers.flatMap((l) => [l.ground.buffer, l.object.buffer, l.area.buffer])]);
    }
  } catch (err) {
    // A request's failure answers that request; anything else is news for the game.
    const id = 'id' in m && typeof m.id === 'number' && m.type !== 'start' ? m.id : undefined;
    post({ type: 'error', message: err instanceof Error ? err.message : String(err), ...(id !== undefined ? { id } : {}) });
  }
};

