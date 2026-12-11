/**
 * What a settlement's plan is given besides its streets and houses (towns/manager.ts): a
 * chapter's houses, a hold's way in and its halls, the ways underground (sewers, crypts, catacombs),
 * a prison's, a mine's and a well's ways in, its water, and its notice boards. Deterministic, as
 * the plans are.
 */
import type { TownManager } from './manager';

import { hash32, hashString, mulberry32 } from '../gen/rng';

import type { Settlement } from '../gen/settlements';

import type { Pt } from './geom';
import { LocalFrame, type PlanFeature, PlanOut } from './plan';

import { type DungeonSite, packLines, sewerScale, townUnderground } from '../dungeons/core';

import { chaptersIn } from '../lore/orders';

import { DMath } from '../dmath';

/** Zoom from which regional villages are generated, and town / village plans. */

/**
 * Chapter houses of the organisations on a city's plan: an ordinary large building near the
 * market (in a direction of each order's own), given the order's role and the house's name.
 * Chosen without the plan's random stream, so the rest of the plan keeps its shape.
 */
export function chapterHouses(tm: TownManager, s: Settlement, out: PlanOut, frame: LocalFrame): void {
  const here: { key: string; role: string; house: string }[] = chaptersIn(tm.orders(), s.id).map(({ order, chapter }) => ({ key: order.key, role: `order:${order.kind}`, house: chapter.house }));
  for (const o of tm.orders()) if (o.seat.kind === 'city' && o.seat.sid === s.id && !here.some((h) => h.key === o.key)) here.push({ key: o.key, role: `order:${o.kind}`, house: o.en });
  // A city of the wine country has a vintners' company, which buys and ships the vineyards' wine.
  const kp = tm.world.raster.koppen[tm.cell(s.lon, s.lat)];
  if (s.tier === 'city' && (kp === 7 || kp === 8)) here.push({ key: '', role: 'guild:vintners', house: 'the Vintners\' Hall' });
  if (!here.length) return;
  const ring = (f: PlanFeature) => (f.geometry.type === 'Polygon' ? f.geometry.coordinates[0].slice(0, -1).map((c) => frame.fromLL(c[0], c[1]) as Pt) : []);
  const mid = (p: Pt[]): Pt => [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];
  const area = (p: Pt[]) => Math.abs(p.reduce((a, q, k) => a + q[0] * p[(k + 1) % p.length][1] - p[(k + 1) % p.length][0] * q[1], 0)) / 2;
  const plaza = out.features.find((f) => f.properties.kind === 'plaza');
  const c0: Pt = plaza ? mid(ring(plaza)) : [0, 0];
  const cands = out.features.filter((f) => f.properties.kind === 'building' && f.geometry.type === 'Polygon' && !f.properties.role && !f.properties.use && !f.properties.label)
    .map((f) => ({ f, p: ring(f) })).map((x) => ({ ...x, c: mid(x.p), a: area(x.p) })).filter((x) => x.a >= 90);
  const used = new Set<PlanFeature>();
  for (const h of here) {
    const hk = h.key || h.role;
    const ang = (hashString(hk) % 360) * (Math.PI / 180), d = 60 + (hashString(hk) % 80);
    const t: Pt = [c0[0] + DMath.cos(ang) * d, c0[1] + DMath.sin(ang) * d];
    let best: (typeof cands)[number] | null = null, bd = Infinity;
    for (const x of cands) {
      if (used.has(x.f)) continue;
      const dd = DMath.hypot2(x.c[0] - t[0], x.c[1] - t[1]);
      if (dd < bd) {
        bd = dd;
        best = x;
      }
    }
    if (!best) break;
    used.add(best.f);
    best.f.properties.role = h.role;
    best.f.properties.label = h.house;
    if (h.key) best.f.properties.order = h.key;
    out.point('blabel', best.c, { name: h.house, role: h.role, ...(h.key ? { order: h.key } : {}) });
  }
}

/** The way into a stronghold, marked at its main block on its plan. */
export function holdEntry(tm: TownManager, s: Settlement, out: PlanOut, frame: LocalFrame, culture: number): void {
  let site: DungeonSite | undefined;
  for (const b of tm.blocks.values()) {
    site = b.dungeons.find((d) => d.village === s.id && d.kind === 'hold');
    if (site) break;
  }
  const block = out.features.find((f) => f.properties.kind === 'building' && f.properties.label === s.name);
  if (!site || !block || block.geometry.type !== 'Polygon') return;
  const ring = block.geometry.coordinates[0].slice(0, -1).map((c) => frame.fromLL(c[0], c[1]) as Pt);
  const p: Pt = [ring.reduce((a, q) => a + q[0], 0) / ring.length, ring.reduce((a, q) => a + q[1], 0) / ring.length];
  out.point('dentry', p, { did: site.id, dkind: 'hold', name: site.name, seed: site.seed, tags: site.tags.join(','), culture, sid: s.id, order: site.order ?? '' });
}

/**
 * Entrances below a town, drawn on its plan: sewer grates on the streets (near the centre under
 * a town; under a city, in each of the quarters its several sewers drain), and a catacomb stair
 * in the graveyard or beside the temple.
 */
export function underground(tm: TownManager, s: Settlement, out: PlanOut, frame: LocalFrame, water: (p: Pt) => boolean, culture: number): void {
  const under = townUnderground(s, (tpl) => tm.names.named(culture, tpl, [{ name: s.name ?? '', en: s.nameEn ?? s.name ?? '' }]));
  if (!under.length) return;
  const rnd = mulberry32(s.seed ^ 0x5e3e);
  const local = (f: PlanFeature) => (f.geometry.type === 'LineString' ? f.geometry.coordinates : f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : [f.geometry.coordinates])
    .map((c) => frame.fromLL(c[0], c[1]) as Pt);
  const streets = out.features.filter((f) => f.properties.kind === 'street').map(local);
  const centroid = (p: Pt[]): Pt => [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];
  // Main grates of the sewers placed so far: each sewer's map keeps clear of the others.
  const mains: Pt[] = [];
  // A thieves' city: the guild is always below, larger and richer than elsewhere.
  const grand = tm.themes()?.themes.get(s.id)?.theme === 'thieves';
  if (grand && !under.some((u) => u.thieves)) {
    const first = under.find((u) => u.dkind === 'sewer');
    if (first) first.thieves = true;
  }
  for (const u of under) {
    const seed = hash32(s.seed ^ (u.dkind === 'sewer' ? 0x5e3 + (u.k ?? 0) * 0x1001 : u.dkind === 'prison' ? 0x9151 : u.dkind === 'labyrinth' ? 0x1ab9 : 0xca7));
    const props = { did: u.did, dkind: u.dkind, name: u.name, ...(u.en !== u.name ? { en: u.en } : {}), seed, tags: u.tags.join(','), culture, sid: s.id, ...(u.thieves ? { thieves: grand ? 2 : 1 } : {}) };
    if (u.dkind === 'sewer') {
      // The main grate: under a town, a street vertex 25 to 45 m from the centre; under a city,
      // the street vertex nearest the middle of the sewer's quarter. On dry ground.
      let g: Pt = [0, 0], bd = Infinity;
      const want = 25 + rnd() * 20;
      const r = s.coreM * (0.45 + 0.15 * rnd());
      const target: Pt | null = u.angle === undefined ? null : [DMath.cos(u.angle) * r, DMath.sin(u.angle) * r];
      const clear = 1.4 * 100 * sewerScale(s.tier, s.population);
      for (const pass of [0, 1]) {
        for (const l of streets) {
          for (const p of l) {
            if (water(p)) continue;
            // First pass: away from the other sewers' maps; failing that, as far from them as can be.
            const apart = mains.length ? Math.min(...mains.map((m) => DMath.hypot2(p[0] - m[0], p[1] - m[1]))) : Infinity;
            if (pass === 0 && apart < clear) continue;
            const d = pass === 1 ? -apart : target ? DMath.hypot2(p[0] - target[0], p[1] - target[1]) : Math.abs(DMath.hypot2(p[0], p[1]) - want);
            if (d < bd) {
              bd = d;
              g = p;
            }
          }
        }
        if (bd < Infinity) break;
      }
      mains.push(g);
      // Streets around it (relative to the grate, clipped to the sewer map: 96 x 72 m for a small
      // town, up to 1.8 times that for each of a great city's sewers).
      const sc = sewerScale(s.tier, s.population);
      const box = (p: Pt) => Math.abs(p[0] - g[0]) < 50 * sc && Math.abs(p[1] - g[1]) < 38 * sc;
      // More grates down from the streets under larger towns, spread over the map.
      const nGrates = s.tier === 'city' ? 1 + Math.floor(sc * 1.2) : s.population >= 6000 ? 1 : 0;
      const grates: Pt[] = [];
      const cand: Pt[] = [];
      for (const l of streets) {
        for (let q = 0; q + 1 < l.length; q++) {
          const a = l[q], b = l[q + 1];
          const n = Math.max(1, Math.ceil(DMath.hypot2(b[0] - a[0], b[1] - a[1]) / 8));
          for (let t = 0; t <= n; t++) {
            const p: Pt = [a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n];
            if (Math.abs(p[0] - g[0]) < 42 * sc && Math.abs(p[1] - g[1]) < 30 * sc && !water(p)) cand.push(p);
          }
        }
      }
      for (let t = 0; t < nGrates; t++) {
        let best: Pt | null = null, bd = 22 * sc;
        for (const p of cand) {
          const d = Math.min(DMath.hypot2(p[0] - g[0], p[1] - g[1]), ...grates.map((q) => DMath.hypot2(p[0] - q[0], p[1] - q[1])));
          if (d > bd) {
            bd = d;
            best = p;
          }
        }
        if (!best) break;
        grates.push(best);
      }
      const near: number[][][] = [];
      for (const l of streets) {
        let run: number[][] = [];
        for (let k = 0; k < l.length; k++) {
          // Densify so clipping keeps the parts that cross the box.
          const a = l[k], b = l[k + 1] ?? l[k];
          const n = Math.max(1, Math.ceil(DMath.hypot2(b[0] - a[0], b[1] - a[1]) / 4));
          for (let q = 0; q < (k + 1 < l.length ? n : 1); q++) {
            const p: Pt = [a[0] + ((b[0] - a[0]) * q) / n, a[1] + ((b[1] - a[1]) * q) / n];
            if (box(p)) run.push([p[0] - g[0], p[1] - g[1]]);
            else if (run.length) {
              if (run.length > 1) near.push(run);
              run = [];
            }
          }
        }
        if (run.length > 1) near.push(run);
      }
      // The outfall: the nearest water within 150 m (further under large towns).
      let outfall = '';
      for (let r = 10; r <= 150 * sc && !outfall; r += 10) {
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          if (water([g[0] + DMath.cos(a) * r, g[1] + DMath.sin(a) * r])) {
            outfall = `${Math.round(DMath.cos(a) * r)},${Math.round(DMath.sin(a) * r)}`;
            break;
          }
        }
      }
      const more = { streets: packLines(near), outfall, scale: Math.round(sc * 100) / 100, grates: grates.map((p) => `${Math.round(p[0] - g[0])},${Math.round(p[1] - g[1])}`).join(';') };
      out.point('dentry', g, { ...props, ...more });
      // Every grate opens the same sewers.
      for (const p of grates) out.point('dentry', p, { ...props, ...more });
    } else if (u.dkind === 'labyrinth') {
      // A labyrinth (D3): entered at its gatehouse.
      const block = out.features.find((f) => f.properties.kind === 'building' && f.properties.role === 'labyrinth');
      if (block) out.point('dentry', centroid(local(block)), props);
    } else if (u.dkind === 'prison') {
      // The prison keep: entered at its prison block.
      const block = out.features.find((f) => f.properties.kind === 'building' && f.properties.role === 'prison');
      if (block) out.point('dentry', centroid(local(block)), props);
    } else if (u.dkind === 'delve') {
      // A delve: entered through the great gate in the mountainside.
      const gate = out.features.find((f) => f.properties.kind === 'building' && f.properties.role === 'delvegate');
      out.point('dentry', gate ? centroid(local(gate)) : [0, 0], props);
    } else {
      // Catacombs: under the graveyard, else beside the temple, else in the market.
      const yard = out.features.find((f) => f.properties.kind === 'graveyard');
      const temple = out.features.find((f) => f.properties.kind === 'building' && f.properties.use === 'temple');
      const plaza = out.features.find((f) => f.properties.kind === 'plaza');
      const f = yard ?? temple ?? plaza;
      out.point('dentry', f ? centroid(local(f)) : [0, 0], props);
    }
  }
}

/** The way into a prison fort's prison, marked at its prison block on the fort's plan. */
export function prisonEntry(tm: TownManager, s: Settlement, out: PlanOut, frame: LocalFrame, culture: number): void {
  let site: DungeonSite | undefined;
  for (const b of tm.blocks.values()) {
    site = b.dungeons.find((d) => d.village === s.id && d.kind === 'prison');
    if (site) break;
  }
  const block = out.features.find((f) => f.properties.kind === 'building' && f.properties.role === 'prison');
  if (!site || !block || block.geometry.type !== 'Polygon') return;
  const ring = block.geometry.coordinates[0].slice(0, -1).map((c) => frame.fromLL(c[0], c[1]) as Pt);
  const p: Pt = [ring.reduce((a, q) => a + q[0], 0) / ring.length, ring.reduce((a, q) => a + q[1], 0) / ring.length];
  out.point('dentry', p, { did: site.id, dkind: 'prison', name: site.name, ...(site.en && site.en !== site.name ? { en: site.en } : {}), seed: site.seed, tags: site.tags.join(','), culture, sid: s.id });
}

/**
 * A well for a place whose plan has none (no well, fountain or pump): on open ground as near the
 * middle as can be found, clear of the buildings, the water, and a little way off the roads.
 */
export function ensureWater(tm: TownManager, out: PlanOut, frame: LocalFrame, water: (p: Pt) => boolean): void {
  if (out.features.some((f) => /^(well|fountain|pump)$/.test(String(f.properties.kind)))) return;
  const local = (c: number[]) => frame.fromLL(c[0], c[1]) as Pt;
  const rings: Pt[][] = [], lines: Pt[][] = [];
  for (const f of out.features) {
    if (f.geometry.type === 'Polygon' && f.properties.kind !== 'field' && f.properties.kind !== 'district' && !String(f.properties.kind).endsWith('area')) rings.push(f.geometry.coordinates[0].map(local));
    else if (f.geometry.type === 'LineString' && /road|street|track|path|lane|alley/.test(String(f.properties.kind))) lines.push(f.geometry.coordinates.map(local));
  }
  const inside = (p: Pt, r: Pt[]) => {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if (r[i][1] > p[1] !== r[j][1] > p[1] && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
    }
    return c;
  };
  const nearLine = (p: Pt, l: Pt[], d: number) => {
    for (let i = 1; i < l.length; i++) {
      const [ax, ay] = l[i - 1], [bx, by] = l[i];
      const vx = bx - ax, vy = by - ay, len = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * vx + (p[1] - ay) * vy) / len));
      if (DMath.hypot(p[0] - ax - vx * t, p[1] - ay - vy * t) < d) return true;
    }
    return false;
  };
  const ok = (p: Pt) => !water(p) && !rings.some((r) => inside(p, r) || r.some((q) => DMath.hypot(q[0] - p[0], q[1] - p[1]) < 3)) && !lines.some((l) => nearLine(p, l, 4));
  for (let r = 0; r <= 90; r += 5) {
    const n = r === 0 ? 1 : Math.max(8, Math.round((2 * Math.PI * r) / 6));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r * 0.37;
      const p: Pt = [DMath.cos(a) * r, DMath.sin(a) * r];
      if (ok(p)) {
        out.point('well', p, { r: 1.4 });
        return;
      }
    }
  }
}

/**
 * Notice boards (the game's quests: docs/design/quests.md), where the people of a place gather:
 * beside the well or fountain nearest its middle, and in a town or city beside the others too
 * (its market squares), up to three; each on open ground a few metres from the water, clear of
 * the buildings, the roads and the water.
 */
export function noticeBoards(tm: TownManager, s: Settlement, out: PlanOut, frame: LocalFrame, water: (p: Pt) => boolean): void {
  const local = (c: number[]) => frame.fromLL(c[0], c[1]) as Pt;
  const springs = out.features.filter((f) => f.geometry.type === 'Point' && /^(well|fountain)$/.test(String(f.properties.kind)))
    .map((f) => ({ p: local((f.geometry as { coordinates: number[] }).coordinates), r: Number(f.properties.r ?? 1.4) }))
    .sort((a, b) => DMath.hypot(a.p[0], a.p[1]) - DMath.hypot(b.p[0], b.p[1]));
  const n = s.tier === 'village' ? 1 : 3;
  const rings: Pt[][] = [], lines: Pt[][] = [], points: Pt[] = [];
  for (const f of out.features) {
    const kind = String(f.properties.kind);
    if (f.geometry.type === 'Polygon' && /^(building|stall|wagon|pier|boat|grave|yard)$/.test(kind)) rings.push(f.geometry.coordinates[0].map(local));
    else if (f.geometry.type === 'LineString' && /road|street|track|path|lane|alley|wall|hedge|fence/.test(kind)) lines.push(f.geometry.coordinates.map(local));
    else if (f.geometry.type === 'Point' && /^(tree|well|fountain|tower|dentry|pump)$/.test(kind)) points.push(local(f.geometry.coordinates));
  }
  const inside = (p: Pt, r: Pt[]) => {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if (r[i][1] > p[1] !== r[j][1] > p[1] && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
    }
    return c;
  };
  const nearLine = (p: Pt, l: Pt[], d: number) => {
    for (let i = 1; i < l.length; i++) {
      const [ax, ay] = l[i - 1], [bx, by] = l[i];
      const vx = bx - ax, vy = by - ay, len = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * vx + (p[1] - ay) * vy) / len));
      if (DMath.hypot(p[0] - ax - vx * t, p[1] - ay - vy * t) < d) return true;
    }
    return false;
  };
  const ok = (p: Pt) => !water(p) && !rings.some((r) => inside(p, r) || r.some((q) => DMath.hypot(q[0] - p[0], q[1] - p[1]) < 2)) && !lines.some((l) => nearLine(p, l, 5)) && !points.some((q) => DMath.hypot(q[0] - p[0], q[1] - p[1]) < 1.5);
  let made = 0;
  for (const w of springs) {
    if (made >= n) break;
    let spot: Pt | null = null;
    for (let d = w.r + 2.5; d <= w.r + 7 && !spot; d += 1.5) {
      for (let i = 0; i < 8 && !spot; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.4;
        const p: Pt = [w.p[0] + DMath.cos(a) * d, w.p[1] + DMath.sin(a) * d];
        if (ok(p)) spot = p;
      }
    }
    if (!spot) continue;
    out.point('notice_board', spot, { sid: s.id });
    points.push(spot);
    made++;
  }
}

/** The way into a mining camp's mine, marked at the mouth of its first adit on the camp's plan. */
export function mineEntry(tm: TownManager, s: Settlement, out: PlanOut, frame: LocalFrame, culture: number): void {
  let site: DungeonSite | undefined;
  for (const b of tm.blocks.values()) {
    site = b.dungeons.find((d) => d.town === s.id);
    if (site) break;
  }
  if (!site) return;
  const adit = out.features.find((f) => f.properties.kind === 'mine');
  let p: Pt = [0, 0];
  if (adit && adit.geometry.type === 'Polygon') {
    const ring = adit.geometry.coordinates[0].slice(0, -1).map((c) => frame.fromLL(c[0], c[1]) as Pt);
    p = [ring.reduce((a, q) => a + q[0], 0) / ring.length, ring.reduce((a, q) => a + q[1], 0) / ring.length];
  }
  out.point('dentry', p, { did: site.id, dkind: 'mine', name: site.name, seed: site.seed, tags: site.tags.join(','), culture, sid: s.id });
}

/** The way down a village's secret well, marked at the well on its plan. */
export function wellEntry(tm: TownManager, s: Settlement, out: PlanOut, frame: LocalFrame, culture: number): void {
  let site: DungeonSite | undefined;
  for (const b of tm.blocks.values()) {
    site = b.dungeons.find((d) => d.town === s.id && d.kind === 'well');
    if (site) break;
  }
  const well = out.features.find((f) => f.properties.kind === 'well');
  if (!site || !well || well.geometry.type !== 'Point') return;
  const c = well.geometry.coordinates;
  out.point('dentry', frame.fromLL(c[0], c[1]), { did: site.id, dkind: 'well', name: site.name, ...(site.en && site.en !== site.name ? { en: site.en } : {}), seed: site.seed, tags: site.tags.join(','), culture, sid: s.id });
}
