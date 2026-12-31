/**
 * The places below the land as the local map lays them (local/chunk.ts): caves, crypts, sewers,
 * dungeons and delves (local/under.ts), the endless dungeons, the tunnels, wild caverns and side
 * passages of the deep (local/tunnels.ts, deep-wild.ts) and its cities. Owned by the local world,
 * which it asks for the plans, buildings and ground about; deterministic, as the local map is.
 */
import { layGates } from './town-gates';
import type { LocalWorld, ChunkLayer } from './chunk';

import type { Settlement } from '../gen/settlements';

import { hash32, hashString } from '../gen/rng';
import { G, O } from './tiles';
import { DMath } from '../dmath';

import { deepCave } from '../towns/deep-towns';
import { planDeep, planDeepEntrance, planDeepStop, planDeepBranch, branchEntry, deepTownReach, deepLevel, DEEP_Z } from './deep';
import { branchById, deepBranches } from '../gen/deep-branches';
import { type WildCave, wildCaves, wildEdge, wildReachM } from './deep-wild';
import { type TunnelLine, lineThrough, nearestOn, stopTile, tunnelLines } from './tunnels';
import { endlessTop, planCave, planDungeon, planGrove, planPass, placeHazards, reachOf, type UnderLand, type UnderPlan } from './under';
import { dungeonSiteOf } from '../dungeons/core';
import { CHUNK, ckey, LEVEL_M, pointInPoly, ROAD_W, segDist2, TILE_M, type BuildingRaster } from './chunk-shared';
import { alongTunnel, tunnelParts } from '../gen/deep-line';

/** How far (km) a great city's sewer deeps reach for a cavern of the upper deep to lead down to (D1). */
const SEWER_DEEP_KM = 300;
/** An endless dungeon before the game has asked for it otherwise (D5): the first visit, its first five levels. */
const ENDLESS_START = { visit: 0, from: 0, to: 4 };

export class UnderWorld {
  constructor(private readonly lw: LocalWorld) {}

  /** Places below (and a tower above) the land, laid out once each (local/under.ts). */
  unders = new Map<string, UnderPlan | null>();

  underLand: UnderLand = {
    lowest: (x0, y0, x1, y1) => {
      let m = Infinity;
      for (let y = y0; y <= y1 + 5; y += 6) for (let x = x0; x <= x1 + 5; x += 6) {
        const ll = this.lw.tileLL(Math.min(x, x1) + 0.5, Math.min(y, y1) + 0.5);
        m = Math.min(m, this.lw.towns.sampler.height(ll[0], ll[1], 0.004));
      }
      return Math.floor(m / LEVEL_M);
    },
    heightAt: (x, y) => {
      const ll = this.lw.tileLL(x + 0.5, y + 0.5);
      return this.lw.towns.sampler.height(ll[0], ll[1], 0.004);
    },
    toRiver: (x, y, max) => {
      const ll = this.lw.tileLL(x + 0.5, y + 0.5), sp = this.lw.towns.sampler;
      if (sp.isWater(ll[0], ll[1])) return 0;
      const b = sp.riverBank(ll[0], ll[1], max * TILE_M);
      return b ? Math.max(0, b.bankM / TILE_M) : null;
    },
  };

  /**
   * A great city's sewer deeps (D1) or a great ruin's (D2): their way down (`entrance` -2) leads to
   * the nearest cavern of the upper deep within SEWER_DEEP_KM, or is left out if there is none.
   */
  deepOf(p: UnderPlan, lon: number, lat: number): void {
    if (!p.deepWays?.some((w) => w.entrance === -2)) return;
    let to: { id: number; name: string } | undefined, bd = SEWER_DEEP_KM;
    for (const n of this.lw.world.raster.underworld?.nodes ?? []) {
      if (n.tier !== 0) continue;
      const d = DMath.hypot2((n.lon - lon) * 111 * DMath.cos((lat * Math.PI) / 180), (n.lat - lat) * 111);
      if (d < bd) {
        bd = d;
        to = { id: n.id, name: n.city?.en ?? n.en };
      }
    }
    p.deepWays = p.deepWays.flatMap((w) => (w.entrance === -2 ? (to ? [{ x: w.x, y: w.y, z: w.z, node: to.id, name: to.name }] : []) : [w]));
  }

  /** The endless dungeons as the game has them now (D5): each one's visit, and the levels laid (from, to; from 0). */
  endless = new Map<string, { visit: number; from: number; to: number }>();

  /**
   * The endless dungeons of the world (D5): each one's id, name, the tile of its way in, and the
   * level of its first level.
   */
  endlessSites(): { id: string; name: string; x: number; y: number; z0: number; lon: number; lat: number }[] {
    const out: { id: string; name: string; x: number; y: number; z0: number; lon: number; lat: number }[] = [];
    for (const s of this.lw.world.settlements) {
      const e = s.endless;
      if (!e) continue;
      const dg = this.lw.towns.blockAt(Math.floor(e.lon), Math.floor(e.lat)).dungeons.find((d) => d.kind === 'endless');
      if (!dg) continue;
      const ent = this.lw.tileAt(dg.lon, dg.lat);
      out.push({ id: dg.id, name: dg.en ?? dg.name, x: ent[0], y: ent[1], z0: endlessTop(this.underLand, ent), lon: dg.lon, lat: dg.lat });
    }
    return out;
  }

  /**
   * An endless dungeon made anew (a new visit) or laid deeper (D5): the chunks about its way in are
   * made again. Returns those chunks (the game drops its own copies of them).
   */
  setEndless(id: string, st: { visit: number; from: number; to: number }, x: number, y: number): [number, number][] {
    this.endless.set(id, st);
    for (const k of [...this.unders.keys()]) if (k.startsWith(`${id}~`) && !k.startsWith(`${id}~v${st.visit}~${st.from}~${st.to}`)) this.unders.delete(k);
    const out: [number, number][] = [];
    const r = reachOf('endless');
    for (let cy = Math.floor((y - r) / CHUNK); cy <= Math.floor((y + r) / CHUNK); cy++) for (let cx = Math.floor((x - r) / CHUNK); cx <= Math.floor((x + r) / CHUNK); cx++) {
      this.lw.cache.delete(ckey(cx, cy));
      out.push([cx, cy]);
    }
    return out;
  }

  underPlan(id: string, make: () => UnderPlan | null): UnderPlan | null {
    if (!this.unders.has(id)) {
      const p = make();
      if (p) placeHazards(p);
      this.unders.set(id, p);
    }
    return this.unders.get(id)!;
  }

  /**
   * The places below the chunk a tile lies in (caves, dungeons, sewers), as its layers are laid:
   * for what lives in them (the game's monsters below), by kind.
   */
  placesBelow(tx: number, ty: number): UnderPlan[] {
    const tx0 = Math.floor(tx / CHUNK) * CHUNK, ty0 = Math.floor(ty / CHUNK) * CHUNK;
    const mx0 = tx0 * TILE_M, mx1 = (tx0 + CHUNK) * TILE_M, my1 = -ty0 * TILE_M, my0 = -(ty0 + CHUNK) * TILE_M;
    const llA = this.lw.frame.toLL([mx0 - 20, my0 - 20]), llB = this.lw.frame.toLL([mx1 + 20, my1 + 20]);
    const blocks: [number, number][] = [];
    for (let by = Math.floor(llA[1] - 0.02); by <= Math.floor(llB[1] + 0.02); by++) for (let bx = Math.floor(llA[0] - 0.02); bx <= Math.floor(llB[0] + 0.02); bx++) blocks.push([bx, by]);
    return this.undersNear(tx0, ty0, blocks, mx0, my0, mx1, my1);
  }

  /**
   * The caves, dungeons and delves that may reach into the chunk at tile (tx0, ty0): those of the
   * wild (in the 1° blocks given) and those under the towns near it, entered from their plans.
   */
  undersNear(tx0: number, ty0: number, blocks: [number, number][], mx0: number, my0: number, mx1: number, my1: number): UnderPlan[] {
    const out: UnderPlan[] = [];
    const near = (x: number, y: number, r: number) => x + r >= tx0 && x - r < tx0 + CHUNK && y + r >= ty0 && y - r < ty0 + CHUNK;
    for (const [bx, by] of blocks) {
      const blk = this.lw.towns.blockAt(bx, by);
      for (const l of blk.lairs) {
        if (l.kind !== 'cave' && l.kind !== 'glade' && l.kind !== 'pass') continue;
        const kind = l.kind === 'cave' ? 'cave' : l.kind === 'pass' ? 'pass' : 'grove';
        const ent = this.lw.tileAt(l.lon, l.lat);
        if (!near(ent[0], ent[1], reachOf(kind))) continue;
        // A deep cave's last stair is a way into the deep, to the cavern it names (local/deep.ts).
        const uw = this.lw.world.raster.underworld;
        const dn = kind === 'cave' && l.deepNode !== undefined ? uw?.nodes[l.deepNode] : undefined;
        const deep = dn ? { node: dn.id, name: dn.city?.en ?? dn.en } : undefined;
        const pl = this.underPlan(l.id, () => (kind === 'cave' ? planCave(l, ent, this.underLand, deep) : kind === 'pass' ? planPass(l, ent, this.underLand) : planGrove(l, ent, this.underLand)));
        if (pl) out.push(pl);
      }
      for (const dg of blk.dungeons) {
        // Prisons, strongholds and the places under towns are entered from their plans.
        if (dg.town || dg.kind === 'prison' || dg.kind === 'hold' || dg.kind === 'delve') continue;
        const ent = this.lw.tileAt(dg.lon, dg.lat);
        if (!near(ent[0], ent[1], reachOf(dg.kind))) continue;
        // An endless dungeon (D5): as it is made on this visit, as deep as the wanderer has gone.
        if (dg.kind === 'endless') {
          const st = this.endless.get(dg.id) ?? ENDLESS_START;
          const site = { ...dg, id: `${dg.id}~v${st.visit}`, seed: (hash32(dg.seed ^ Math.imul(st.visit + 1, 0x85ebca6b)) >>> 0), tags: [...dg.tags, `${st.to + 1} levels`, `from:${st.from}`] };
          const pl = this.underPlan(`${site.id}~${st.from}~${st.to}`, () => planDungeon(site, ent, false, this.underLand));
          if (pl) out.push(pl);
          continue;
        }
        // A great ruin's deeps (D2), like a great city's: to the nearest cavern of the upper deep.
        const pl = this.underPlan(dg.id, () => {
          const p = planDungeon(dg, ent, false, this.underLand);
          if (p) this.deepOf(p, dg.lon, dg.lat);
          return p;
        });
        if (pl) out.push(pl);
      }
    }
    // Under the towns: the plans' ways in ('dentry'), one place for all its ways in (a sewer's grates).
    const towns = new Map<string, Settlement>();
    for (const s of this.lw.sitesNear(mx0, my0, mx1, my1, 200)) towns.set(s.id, s);
    for (const s of this.lw.sitesNear(mx0, my0, mx1, my1, 1400)) if (s.tier !== 'village') towns.set(s.id, s);
    for (const s of [...towns.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
      const lp = this.lw.planOf(s);
      if (!lp) continue;
      const seen = new Set<string>();
      for (const it of lp.items) {
        if (it.kind !== 'dentry' || it.type !== 'Point') continue;
        const did = String(it.p.did ?? '');
        if (!did || seen.has(did)) continue;
        seen.add(did);
        const ll = this.lw.frame.toLL([it.xy[0], it.xy[1]]);
        const site = dungeonSiteOf(it.p as Record<string, unknown>, ll[0], ll[1]);
        if (!site) continue;
        const raw: [number, number] = [Math.floor(it.xy[0] / TILE_M), Math.floor(-it.xy[1] / TILE_M)];
        if (!near(raw[0], raw[1], reachOf(site.kind))) continue;
        const pl = this.underPlan(did, () => {
          const p = planDungeon(site, this.lw.wayInAt(lp, s, it.xy[0], it.xy[1]) ?? raw, true, this.underLand);
          // A delve's deep road: the way into the deep from this delve, if it has one.
          // A great city's sewer deeps (D1): to the nearest cavern of the upper deep, if one is near enough.
          if (p) this.deepOf(p, s.lon, s.lat);
          if (p?.deepWays) {
            const e = this.lw.world.raster.underworld?.entrances.findIndex((x) => x.kind === 'delve' && x.sid === s.id) ?? -1;
            const to = e >= 0 ? this.lw.world.raster.underworld!.nodes[this.lw.world.raster.underworld!.entrances[e].node] : undefined;
            p.deepWays = p.deepWays.flatMap((w) => (w.entrance === -1 ? (to ? [{ ...w, entrance: e, name: to.city?.en ?? to.en }] : []) : [w]));
          }
          return p;
        });
        if (pl) out.push(pl);
      }
    }
    // The Underworld (local/deep.ts): its caverns, its tunnels' stopping places, and the sinkholes
    // and lava tubes that lead down to it.
    for (const d of this.deepNear(tx0, ty0)) {
      const pl = this.underPlan(d.id, d.make);
      if (pl) out.push(pl);
    }
    return out;
  }

  /** The tunnels of the deep as lines of tiles (local/tunnels.ts), made once. */
  tLines: Map<number, TunnelLine> | null = null;

  tunnelLineMap(): Map<number, TunnelLine> {
    const u = this.lw.world.raster.underworld;
    this.tLines ??= new Map(u ? tunnelLines(u, (lon, lat) => this.lw.tileAt(lon, lat)).map((l) => [l.ti, l]) : []);
    return this.tLines;
  }

  /** The caverns' wild ground (U10: local/deep-wild.ts), made once. */
  wilds: WildCave[] | null = null;

  wildCaves(): WildCave[] {
    const u = this.lw.world.raster.underworld;
    this.wilds ??= u ? wildCaves(u, (lon, lat) => this.lw.tileAt(lon, lat), this.tunnelLineMap()) : [];
    return this.wilds;
  }

  /** The cavern whose wild ground a tile at a level lies in (U10), if any. */
  wildAt(x: number, y: number, z: number | null): WildCave | null {
    if (z === null) return null;
    for (const c of this.wildCaves()) if (c.z === z && Math.abs(x - c.x) <= c.R * 1.2 && Math.abs(y - c.y) <= c.R * 1.2 && wildEdge(c, x, y) < 1) return c;
    return null;
  }

  /** The side passages of the tunnels' branches as lines of tiles (U9), made once. */
  bLines: TunnelLine[] | null = null;

  branchLines(): TunnelLine[] {
    const u = this.lw.world.raster.underworld;
    if (this.bLines) return this.bLines;
    this.bLines = [];
    if (!u) return this.bLines;
    for (const b of deepBranches(u)) {
      const stop = stopTile(this.tunnelLineMap(), u, b.ti, b.k);
      if (!stop) continue;
      const at = this.lw.tileAt(b.lon, b.lat), hamlet = this.branchHamlet(b.id);
      const end = branchEntry(b, at, hamlet);
      // A gentle bend in the middle, the same every time.
      const h = hashString(b.id), sw = ((h % 1000) / 1000 - 0.5) * 0.3;
      const mx = (stop[0] + end[0]) / 2 - (end[1] - stop[1]) * sw, my = (stop[1] + end[1]) / 2 + (end[0] - stop[0]) * sw;
      const t = u.tunnels[b.ti];
      this.bLines.push(lineThrough(b.ti, [stop, [Math.round(mx), Math.round(my)], end], false, false, b.kind === 'dead' ? 'A side passage' : `A side passage to ${b.name}`, DEEP_Z[t.tier === 1 ? 1 : 0]));
    }
    return this.bLines;
  }

  /** A branch's hamlet (U9), by the branch's place id ("deepb12s3"). */
  branchHamlet(id: string): Settlement | undefined {
    const hid = id.replace(/^deepb/, 'deeph');
    return this.lw.towns.deepSites().find((s) => s.id === hid);
  }

  /**
   * Where in the deep a tile at a level is, for its travel map (one who walked there): in a cavern
   * (`v`: "n12"), or at the stopping place of a tunnel nearest along it (`t`, `k`). Null: not in the deep.
   */
  deepWhere(x: number, y: number, z: number | null): { v: string } | { t: number; k: number } | null {
    const u = this.lw.world.raster.underworld;
    if (!u || z === null || z > -25) return null;
    // A cavern (or a city's) about the tile, at its level.
    const towns = new Map(this.lw.towns.deepSites().map((t) => [t.deep!.node, t]));
    let best: { v: string } | null = null, bd = Infinity;
    for (const n of u.nodes) {
      if (DEEP_Z[n.tier] !== z) continue;
      const [nx, ny] = this.lw.tileAt(n.lon, n.lat), town = towns.get(n.id);
      // (A cavern reaches as far as its wild ground: U10.)
      const r = Math.max(town ? (town.deep!.people === 'greydwarf' ? 400 : deepTownReach(town)) : 90, Math.round(wildReachM(n.kind, n.r) / TILE_M)), d = Math.max(Math.abs(nx - x), Math.abs(ny - y));
      if (d <= r && d < bd) {
        bd = d;
        best = { v: `n${n.id}` };
      }
    }
    if (best) return best;
    // Else the nearest tunnel's line at its level, and the stop nearest along it.
    let hit: { t: number; f: number; d: number } | null = null;
    for (const l of this.tunnelLineMap().values()) {
      if (x < l.x0 - 30 || x > l.x1 + 30 || y < l.y0 - 30 || y > l.y1 + 30) continue;
      const n = nearestOn(l, x, y);
      if (n.d < 30 && (!hit || n.d < hit.d) && Math.abs(deepLevel(u, u.tunnels[l.ti], n.f) - z) <= 1) hit = { t: l.ti, f: n.f, d: n.d };
    }
    if (!hit) return null;
    const t = u.tunnels[hit.t], parts = tunnelParts(t), k = Math.round(hit.f * parts);
    if (k <= 0) return { v: `n${t.a}` };
    if (k >= parts) return { v: `n${t.b}` };
    return { t: hit.t, k };
  }

  /** The places of the Underworld by the chunks they reach into (made once). */
  deepIndex: Map<string, { id: string; make: () => UnderPlan | null }[]> | null = null;

  /** The caverns, tunnel stops and ways in of the Underworld that may reach into the chunk at tile (tx0, ty0). */
  deepNear(tx0: number, ty0: number): { id: string; make: () => UnderPlan | null }[] {
    const u = this.lw.world.raster.underworld;
    if (!u) return [];
    if (!this.deepIndex) {
      const idx = new Map<string, { id: string; make: () => UnderPlan | null }[]>();
      const add = (at: [number, number], r: number, id: string, make: () => UnderPlan | null) => {
        for (let cy = Math.floor((at[1] - r) / CHUNK); cy <= Math.floor((at[1] + r) / CHUNK); cy++) for (let cx = Math.floor((at[0] - r) / CHUNK); cx <= Math.floor((at[0] + r) / CHUNK); cx++) {
          const k = `${cx},${cy}`;
          const list = idx.get(k);
          if (list) list.push({ id, make });
          else idx.set(k, [{ id, make }]);
        }
      };
      const towns = new Map(this.lw.towns.deepSites().map((t) => [t.deep!.node, t]));
      for (const n of u.nodes) {
        const at = this.lw.tileAt(n.lon, n.lat), town = towns.get(n.id);
        // A city's cavern reaches as far as the city; a grey dwarf hold's halls run on to the east.
        const r = !town ? 90 : town.deep!.people === 'greydwarf' ? 700 : deepTownReach(town);
        add(at, r, `deep${n.id}`, () => planDeep(u, n.id, at, town));
      }
      u.tunnels.forEach((t, ti) => {
        const parts = tunnelParts(t);
        for (let k = 1; k < parts; k++) {
          // On the tunnel's line as it is laid (local/tunnels.ts), so the passage runs through it.
          const p = alongTunnel(t, k / parts), at = stopTile(this.tunnelLineMap(), u, ti, k) ?? this.lw.tileAt(p.lon, p.lat);
          add(at, 46, `deept${ti}s${k}`, () => planDeepStop(u, ti, k, at));
        }
      });
      u.entrances.forEach((e, ei) => {
        if (e.kind === 'delve') return;
        const at = this.lw.tileAt(e.lon, e.lat);
        add(at, 1, `deepe${ei}`, () => planDeepEntrance(u, ei, at));
      });
      // The places at the ends of the tunnels' branches (U9).
      for (const b of deepBranches(u)) {
        const at = this.lw.tileAt(b.lon, b.lat), hamlet = this.branchHamlet(b.id);
        add(at, hamlet ? deepTownReach(hamlet) : b.kind === 'maze' ? 32 : b.kind === 'dead' ? 8 : 90, b.id, () => planDeepBranch(u, b, at, hamlet));
      }
      this.deepIndex = idx;
    }
    return this.deepIndex.get(`${Math.floor(tx0 / CHUNK)},${Math.floor(ty0 / CHUNK)}`) ?? [];
  }

  /** The cities of the deep (laid as plans: not the grey dwarves' holds) whose caverns reach into a chunk. */
  deepTownsAt(cx: number, cy: number): Settlement[] {
    return this.lw.towns.deepSites().filter((s) => {
      if (!s.deep || (s.deep.people === 'greydwarf' && !s.deep.hamlet)) return false;
      const [x, y] = this.lw.tileAt(s.lon, s.lat), r = deepTownReach(s);
      return x + r >= cx * CHUNK && x - r < (cx + 1) * CHUNK && y + r >= cy * CHUNK && y - r < (cy + 1) * CHUNK;
    });
  }

  /**
   * Lays the plans of the cities of the deep that reach into a chunk on their level (the layer of
   * their cavern): streets and squares paved, mushroom farms where the land's towns have fields,
   * giant mushrooms for their trees, wells and fountains, stalls, walls with gates where the ways run
   * through; lamps along the ways (glowing fungus, or braziers), by the people. Returns their
   * buildings as rasters with every floor (the ground floor too) at the deep's level, for the
   * floors to be laid with the rest.
   */
  layDeepTowns(cx: number, cy: number, layerAt: (z: number) => ChunkLayer, areaOf: (s: string) => number): BuildingRaster[] {
    const out: BuildingRaster[] = [];
    const tx0 = cx * CHUNK, ty0 = cy * CHUNK, N = CHUNK * CHUNK;
    for (const s of this.deepTownsAt(cx, cy)) {
      const lp = this.lw.planOf(s);
      const list = lp?.byChunk.get(ckey(cx, cy));
      if (!lp || !list) continue;
      const z = s.deep!.z, L = layerAt(z), tpl = s.deep!.people;
      const c0 = this.lw.frame.fromLL(s.lon, s.lat), inCave = deepCave(s);
      const inside = (k: number) => inCave([(tx0 + (k % CHUNK) + 0.5) * TILE_M - c0[0], -(ty0 + Math.floor(k / CHUNK) + 0.5) * TILE_M - c0[1]]);
      const townArea = areaOf(s.nameEn ?? s.name ?? '');
      const way = new Uint8Array(N);
      const setG = (name: string, isWay = false) => {
        const id = G(name);
        return (k: number) => {
          if (!inside(k)) return;
          L.ground[k] = id;
          L.object[k] = 0;
          if (!L.area[k]) L.area[k] = townArea;
          if (isWay) way[k] = 1;
        };
      };
      const setO = (name: string, onlyOn?: number) => {
        const id = O(name);
        return (k: number) => {
          if (!inside(k) || (onlyOn !== undefined && L.ground[k] !== onlyOn)) return;
          if (!L.ground[k]) L.ground[k] = G('cave_floor');
          L.object[k] = id;
          if (!L.area[k]) L.area[k] = townArea;
        };
      };
      const fillPoly = (xy: number[], fn: (k: number) => void) => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < xy.length; i += 2) {
          x0 = Math.min(x0, xy[i]);
          x1 = Math.max(x1, xy[i]);
          y0 = Math.min(y0, xy[i + 1]);
          y1 = Math.max(y1, xy[i + 1]);
        }
        const tA = Math.max(0, Math.floor(x0 / TILE_M) - tx0), tB = Math.min(CHUNK - 1, Math.floor(x1 / TILE_M) - tx0);
        const sA = Math.max(0, Math.floor(-y1 / TILE_M) - ty0), sB = Math.min(CHUNK - 1, Math.floor(-y0 / TILE_M) - ty0);
        for (let y = sA; y <= sB; y++) for (let x = tA; x <= tB; x++) if (pointInPoly(xy, (tx0 + x + 0.5) * TILE_M, -(ty0 + y + 0.5) * TILE_M)) fn(y * CHUNK + x);
      };
      const seg = (ax: number, ay: number, bx: number, by: number, hw: number, fn: (k: number) => void) => {
        const r = Math.max(hw, 0.8);
        const tA = Math.max(0, Math.floor((Math.min(ax, bx) - r) / TILE_M) - tx0), tB = Math.min(CHUNK - 1, Math.floor((Math.max(ax, bx) + r) / TILE_M) - tx0);
        const sA = Math.max(0, Math.floor(-(Math.max(ay, by) + r) / TILE_M) - ty0), sB = Math.min(CHUNK - 1, Math.floor(-(Math.min(ay, by) - r) / TILE_M) - ty0);
        for (let y = sA; y <= sB; y++) for (let x = tA; x <= tB; x++) if (segDist2((tx0 + x + 0.5) * TILE_M, -(ty0 + y + 0.5) * TILE_M, ax, ay, bx, by) <= r * r) fn(y * CHUNK + x);
      };
      const line = (xy: number[], hw: number, fn: (k: number) => void) => {
        for (let i = 0; i + 3 < xy.length; i += 2) seg(xy[i], xy[i + 1], xy[i + 2], xy[i + 3], hw, fn);
      };
      const point = (x: number, y: number, fn: (k: number) => void) => {
        const bx = Math.floor(x / TILE_M) - tx0, by = Math.floor(-y / TILE_M) - ty0;
        if (bx >= 0 && by >= 0 && bx < CHUNK && by < CHUNK) fn(by * CHUNK + bx);
      };
      const farm = G('mycelium');
      // Ground first (squares, yards, farms), then the ways over them, then walls, then things.
      for (const pass of [0, 1, 2, 3]) for (const idx of list) {
        const it = lp.items[idx], { kind, p, xy } = it;
        if (pass === 0 && it.type === 'Polygon') {
          switch (kind) {
            case 'plaza': case 'square': fillPoly(xy, setG('flagstones', true)); break;
            case 'paving': fillPoly(xy, setG('cobbles', true)); break;
            case 'yard': fillPoly(xy, setG('dirt')); break;
            case 'green': case 'field': case 'garden': case 'vineyard': fillPoly(xy, setG('mycelium')); break;
            case 'graveyard': fillPoly(xy, setG('grave_ground')); break;
            default: break;
          }
        } else if (pass === 1 && it.type === 'LineString') {
          switch (kind) {
            case 'street': line(xy, 3, setG('cobbles', true)); break;
            case 'road': line(xy, (ROAD_W[String(p.cls ?? '')] ?? 3.5) / 2, setG('cobbles', true)); break;
            case 'trodden': line(xy, 0.8, setG('path', true)); break;
            default: break;
          }
        } else if (pass === 2) {
          if (it.type === 'LineString' && kind === 'wall') {
            const wallId = O('town_wall');
            line(xy, Number(p.w ?? 2) / 2, (k) => {
              if (!inside(k)) return;
              L.object[k] = wallId;
              if (!L.ground[k]) L.ground[k] = G('cave_floor');
            });
          } else if (it.type === 'LineString' && kind === 'furrow') line(xy, 0.3, setO('mushrooms', farm));
        } else if (pass === 3) {
          if (it.type === 'Polygon') {
            switch (kind) {
              case 'building': {
                const br = this.lw.buildingRaster(it.f, `${s.id}/${String(it.i).padStart(6, '0')}`, lp);
                if (br) out.push({ ...br, wall: O(tpl === 'deepgnome' ? 'rock_wall' : 'wall_stone'), floorM: z * LEVEL_M, roof: null, floors: [{ l: 0, kind: br.kind, obj: br.obj, room: br.room, floor: br.floor, areas: br.areas }, ...br.floors] });
                break;
              }
              case 'stall': fillPoly(xy, setO('stall')); break;
              case 'tent': fillPoly(xy, setO('tent')); break;
              case 'grave': fillPoly(xy, setO('grave')); break;
              default: break;
            }
          } else if (it.type === 'Point') {
            const x = xy[0], y = xy[1];
            switch (kind) {
              case 'tree': point(x, y, setO(tpl === 'fungusfolk' || tpl === 'deepgnome' ? 'mushroom_giant' : 'glowcap')); break;
              case 'well': point(x, y, setO('well')); break;
              case 'fountain': point(x, y, setO('fountain')); break;
              case 'notice_board': point(x, y, setO('notice_board')); break;
              case 'menhir': point(x, y, setO('menhir')); break;
              case 'totem': point(x, y, setO('totem')); break;
              case 'fire': point(x, y, setO('campfire')); break;
              case 'tower': point(x, y, setO('tower')); break;
              default: break;
            }
          }
        }
      }
      // The gates of its walls (local/town-gates.ts).
      layGates(lp.gates, tx0, ty0, L.ground, L.object, (k) => { way[k] = 0; }, inside);
      // Lamps along the ways: the shadow elves' violet fungus, the gnomes' and the fungus folk's
      // glowing caps, braziers in the squares.
      for (let k = 0; k < N; k++) {
        if (!way[k] || L.object[k]) continue;
        const tx = tx0 + (k % CHUNK), ty = ty0 + Math.floor(k / CHUNK);
        const h = hash32(((tx * 73856093) ^ (ty * 19349663)) >>> 0) % 100;
        if (L.ground[k] === G('flagstones') && h < 2) L.object[k] = O('brazier');
        else if (h < (tpl === 'fungusfolk' ? 12 : tpl === 'shadowelf' ? 5 : 3)) L.object[k] = O('glowcap');
      }
    }
    return out;
  }

  /** A place of the Underworld by its id ("deep12", "deept3s2", "deepe5"), laid out (local/deep.ts). */
  deepPlan(id: string): UnderPlan | null {
    const u = this.lw.world.raster.underworld;
    if (!u) return null;
    let m = /^deep(\d+)$/.exec(id);
    if (m) {
      const n = u.nodes[+m[1]];
      return n ? this.underPlan(id, () => planDeep(u, n.id, this.lw.tileAt(n.lon, n.lat), this.lw.towns.deepSites().find((t) => t.deep!.node === n.id))) : null;
    }
    m = /^deept(\d+)s(\d+)$/.exec(id);
    if (m) {
      const t = u.tunnels[+m[1]], k = +m[2];
      if (!t || k < 1 || k >= tunnelParts(t)) return null;
      const p = alongTunnel(t, k / tunnelParts(t)), ti = +m[1];
      return this.underPlan(id, () => planDeepStop(u, ti, k, stopTile(this.tunnelLineMap(), u, ti, k) ?? this.lw.tileAt(p.lon, p.lat)));
    }
    m = /^deepe(\d+)$/.exec(id);
    if (m) {
      const e = u.entrances[+m[1]];
      return e ? this.underPlan(id, () => planDeepEntrance(u, +m![1], this.lw.tileAt(e.lon, e.lat))) : null;
    }
    // A branch's place (U9).
    if (/^deepb\d+s\d+$/.test(id)) {
      const b = branchById(u, id);
      return b ? this.underPlan(id, () => planDeepBranch(u, b, this.lw.tileAt(b.lon, b.lat), this.branchHamlet(b.id))) : null;
    }
    return null;
  }
}
