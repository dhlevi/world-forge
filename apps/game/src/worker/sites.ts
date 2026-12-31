/**
 * Settlements as places to arrive at and visit (docs/design/navigation.md, Cities and towns):
 * their gates (where the roads come in), their places of note (the market, inns, temples,
 * guildhalls, the keep, shops, the docks), and their plans drawn as images for the travel map
 * and the city view. Runs in the world worker.
 */
import { CULTURES } from '@worldforge/core/names/cultures';
import { deepCave } from '@worldforge/core/towns/deep-towns';
import type { Settlement } from '@worldforge/core/gen/settlements';
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { townContext } from '@worldforge/core/people/town-context';
import type { TownCtx, TownStats } from '@worldforge/core/people/town';
import { LocalFrame, type PlanFeature } from '@worldforge/core/towns/plan';
import type { TownManager } from '@worldforge/core/towns/manager';
import type { PlanImage, SiteInfo, SitePlace, PlaceKind, Gate } from './protocol';

type Pt = [number, number];
const INK = '#3f3126';

// ---- Finding a settlement ------------------------------------------------------------------------

/** Settlements seen by id (cities and towns from the world; villages as the travel map meets them). */
const known = new Map<string, Settlement>();

export function rememberSites(list: Settlement[]): void {
  for (const s of list) known.set(s.id, s);
}

export function findSite(towns: TownManager, id: string, lon?: number, lat?: number): Settlement | undefined {
  const k = known.get(id);
  if (k) return k;
  // A city of the deep (docs/design/underworld.md, U3).
  if (id.startsWith('deeptown') || /^deeph\d+s\d+$/.test(id)) {
    const d = towns.deepSites().find((x) => x.id === id);
    if (d) known.set(id, d);
    return d;
  }
  if (lon === undefined || lat === undefined) return undefined;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const v = towns.blockAt(Math.floor(lon) + dx, Math.floor(lat) + dy).villages.find((x) => x.id === id);
    if (v) {
      known.set(id, v);
      return v;
    }
  }
  return undefined;
}

export function forgetSites(): void {
  known.clear();
  plans.clear();
}

/** Plans made lately (a city's takes a moment to make), the most recent last. */
const plans = new Map<string, PlanFeature[]>();
/** What the plans kept may hold between them. */
const PLAN_FEATURES = 45_000;

/** A settlement's plan, kept for a while. */
/** A settlement's plan, as the local map lays it where the game has one (without the houses left out to open its yards: core local/pockets.ts). */
export function planOf(towns: TownManager, s: Settlement, local?: { planFeatures(s: Settlement): PlanFeature[] } | null): PlanFeature[] {
  let f = plans.get(s.id);
  if (f) {
    plans.delete(s.id);
    plans.set(s.id, f);
    return f;
  }
  f = local ? local.planFeatures(s) : towns.planOf(s);
  plans.set(s.id, f);
  // (By what they hold: a city's is as much as a hundred villages'.)
  let held = 0;
  for (const x of plans.values()) held += x.length;
  for (const [id, x] of plans) {
    if (held <= PLAN_FEATURES || plans.size <= 2) break;
    plans.delete(id);
    held -= x.length;
  }
  return f;
}

// ---- Gates ---------------------------------------------------------------------------------------

function segX(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + r[0] * t, a[1] + r[1] * t] : null;
}

const lineOf = (f: PlanFeature, fr: LocalFrame): Pt[] => (f.geometry.type === 'LineString' ? f.geometry.coordinates.map((c) => fr.fromLL(c[0], c[1]) as Pt) : []);

/**
 * Where the roads come in: each road's crossing of the outermost town wall (a gate), or, without
 * walls, where it meets the edge of the built-up core. Just outside, so the party stands clear.
 */
export function gatesOf(s: Settlement, feats: PlanFeature[]): Gate[] {
  const fr = new LocalFrame(s.lon, s.lat);
  const walls = feats.filter((f) => f.properties.kind === 'wall').map((f) => lineOf(f, fr));
  const roads = feats.filter((f) => f.properties.kind === 'road');
  const out: Gate[] = [];
  const R = Math.max(40, s.coreM ?? s.radiusM * 0.4);
  for (const rf of roads) {
    const line = lineOf(rf, fr);
    let best: Pt | null = null, bd = -1;
    for (let i = 1; i < line.length; i++) {
      for (const w of walls) for (let j = 1; j < w.length; j++) {
        const x = segX(line[i - 1], line[i], w[j - 1], w[j]);
        const d = x ? Math.hypot(x[0], x[1]) : -1;
        if (x && d > bd) {
          bd = d;
          best = x;
        }
      }
    }
    const walled = !!best;
    if (!best) {
      // The first point along the road (from outside) within the core.
      for (let i = line.length - 1; i > 0; i--) {
        const a = line[i], b = line[i - 1];
        const da = Math.hypot(a[0], a[1]), db = Math.hypot(b[0], b[1]);
        if (da >= R && db < R) {
          const t = (da - R) / (da - db);
          best = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          break;
        }
        if (da < R && db >= R) {
          const t = (R - da) / (db - da);
          best = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          break;
        }
      }
    }
    if (!best) continue;
    // Step a few metres outward.
    const d = Math.hypot(best[0], best[1]) || 1;
    const p: Pt = [best[0] * (1 + 8 / d), best[1] * (1 + 8 / d)];
    if (out.some((g) => Math.hypot(g.x - p[0], g.y - p[1]) < 40)) continue;
    const road = String(rf.properties.name ?? '');
    const name = walled ? (road ? `the ${/\bRoad\b/.test(road) ? road.replace(/\bRoad\b/, 'Gate') : `${road} Gate`}` : 'a gate') : road ? `the ${road}` : 'the edge of the settlement';
    // Two ways in under one name (a road through two walls): the outer one only.
    if (out.some((g) => g.name === name)) continue;
    const ll = fr.toLL(p);
    out.push({ name, road, lon: ll[0], lat: ll[1], x: p[0], y: p[1], walled });
  }
  if (!out.length) {
    // No roads: the south edge of the core.
    const ll = fr.toLL([0, -R - 8]);
    out.push({ name: 'the edge of the settlement', road: '', lon: ll[0], lat: ll[1], x: 0, y: -R - 8, walled: false });
  }
  return out;
}

// ---- Places of note ------------------------------------------------------------------------------

const ROLE_KIND: Record<string, PlaceKind> = {
  inn: 'inn', tavern: 'tavern', temple: 'temple', shrine: 'temple', keep: 'keep', townhall: 'civic', hall: 'civic', library: 'civic', prison: 'civic', labyrinth: 'civic', arena: 'civic', bathhouse: 'civic', hospital: 'civic',
  barracks: 'civic', university: 'civic', college: 'civic', countinghouse: 'civic', guildhall: 'guild', magetower: 'guild',
  apothecary: 'shop', butcher: 'shop', bakery: 'shop', smithy: 'shop', tailor: 'shop', pawnshop: 'shop', jeweller: 'shop', store: 'shop', stables: 'shop', foundry: 'shop', winepress: 'shop', witch: 'shop',
};

const ABOUT: Partial<Record<PlaceKind, string>> = {
  gate: 'A way in and out of the town.', market: 'Stalls, traders and the crowd.', inn: 'Rooms, meals and travellers\' news.', tavern: 'Drink, talk and company.',
  temple: 'A house of the faith.', keep: 'The seat of the lord and the garrison.', civic: 'A building of the town.', guild: 'A guild or an order of the town.',
  shop: 'A workshop or a shop.', dock: 'Piers, boats and the waterfront.', district: 'A part of the town of its own.',
};

/** What a place is, where its part says more than its kind. */
const ROLE_ABOUT: Record<string, string> = { hospital: 'Where the sick and the hurt are cared for.', bathhouse: 'Hot baths, and a barber.' };

/** The kinds of ground walked by preference (paved, or a way). */
const PAVED = new Set(['paving', 'plaza', 'square', 'bridge', 'trodden']);

/**
 * Where one can walk in a settlement, as a grid over its plan (from play, 29 November 2026; the
 * city view's walks follow it: game/travel/streets.ts): buildings blocked, ways and paved squares
 * preferred, the rest open. A town's lesser streets are the ground between its buildings, so the
 * grid finds them where the plan draws no line. Cells of 3 m (4 m for a city), out to the edge of
 * the settlement (at most 1.6 km from its middle).
 */
export function walkGridOf(s: Settlement, feats: PlanFeature[]): NonNullable<SiteInfo['walk']> {
  const fr = new LocalFrame(s.lon, s.lat);
  const R = Math.min(1600, Math.max(150, s.radiusM * 1.05));
  const cell = R > 700 ? 4 : 3;
  const w = Math.ceil((2 * R) / cell), h = w, x0 = -R, y0 = -R;
  const data = new Uint8Array(w * h);
  // A polygon filled by its cells' centres (even-odd, row by row).
  const fill = (ring: number[][], v: number, over: (old: number) => boolean) => {
    const pts = ring.map((c) => fr.fromLL(c[0], c[1]));
    let minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      minY = Math.min(minY, p[1]);
      maxY = Math.max(maxY, p[1]);
    }
    const r0 = Math.max(0, Math.floor((minY - y0) / cell)), r1 = Math.min(h - 1, Math.ceil((maxY - y0) / cell));
    for (let r = r0; r <= r1; r++) {
      const y = y0 + (r + 0.5) * cell, xs: number[] = [];
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[j];
        if ((ay > y) !== (by > y)) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil((xs[k] - x0) / cell - 0.5)), c1 = Math.min(w - 1, Math.floor((xs[k + 1] - x0) / cell - 0.5));
        for (let c = c0; c <= c1; c++) if (over(data[r * w + c])) data[r * w + c] = v;
      }
    }
  };
  for (const f of feats) {
    if (f.geometry.type !== 'Polygon') continue;
    if (PAVED.has(String(f.properties.kind))) fill(f.geometry.coordinates[0], 2, (o) => o === 0);
  }
  // The ways drawn as lines (main streets, roads, village lanes), a few metres wide.
  for (const f of feats) {
    if ((f.properties.kind !== 'street' && f.properties.kind !== 'road') || f.geometry.type !== 'LineString') continue;
    const pts = f.geometry.coordinates.map((c) => fr.fromLL(c[0], c[1]));
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (cell / 2)));
      for (let t = 0; t <= n; t++) {
        const x = ax + ((bx - ax) * t) / n, y = ay + ((by - ay) * t) / n;
        const c = Math.floor((x - x0) / cell), r = Math.floor((y - y0) / cell);
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr, cc = c + dc;
          if (rr >= 0 && rr < h && cc >= 0 && cc < w) data[rr * w + cc] = 2;
        }
      }
    }
  }
  // Buildings last: not walked through, whatever lies under them.
  for (const f of feats) if (f.properties.kind === 'building' && f.geometry.type === 'Polygon') fill(f.geometry.coordinates[0], 1, () => true);
  return { cell, w, h, x0, y0, data };
}

/** The ways below a settlement on its plan (sewer grates, catacomb stairs), one mark for each. */
export function waysDownOf(feats: PlanFeature[]): { lon: number; lat: number; kind: string; name: string }[] {
  return feats.filter((f) => f.properties.kind === 'dentry' && f.geometry.type === 'Point' && /^(sewer|catacomb)$/.test(String(f.properties.dkind))).map((f) => {
    const c = (f.geometry as { coordinates: number[] }).coordinates;
    return { lon: c[0], lat: c[1], kind: String(f.properties.dkind), name: String(f.properties.en ?? f.properties.name ?? '') };
  });
}

/** Where a settlement's notice boards stand (its plan's points; core towns/manager.ts). */
export function boardsOf(feats: PlanFeature[]): { lon: number; lat: number }[] {
  return feats.filter((f) => f.properties.kind === 'notice_board' && f.geometry.type === 'Point').map((f) => {
    const c = (f.geometry as { coordinates: number[] }).coordinates;
    return { lon: c[0], lat: c[1] };
  });
}

/** A settlement's arena (D4): its name, and the middle of its sand (where the bouts are fought). */
function arenaOf(s: Settlement, feats: PlanFeature[]): Pick<SiteInfo, 'arena'> {
  const sand = feats.find((f) => f.properties.kind === 'sand' && f.geometry.type === 'Polygon');
  if (!s.arena || !sand) return {};
  const ring = (sand.geometry as { coordinates: number[][][] }).coordinates[0].slice(0, -1);
  return { arena: { name: s.arena.en, lon: ring.reduce((t, c) => t + c[0], 0) / ring.length, lat: ring.reduce((t, c) => t + c[1], 0) / ring.length } };
}

export function siteInfo(s: Settlement, feats: PlanFeature[]): SiteInfo {
  const quarters = feats.filter((f) => f.properties.kind === 'qlabel' && f.geometry.type === 'Point').map((f) => {
    const c = (f.geometry as { coordinates: number[] }).coordinates;
    return { name: String(f.properties.name), lon: c[0], lat: c[1] };
  });
  const quarterOf = (lon: number, lat: number) => {
    let best = '', bd = Infinity;
    for (const q of quarters) {
      const d = Math.hypot(q.lon - lon, q.lat - lat);
      if (d < bd) {
        bd = d;
        best = q.name;
      }
    }
    return best;
  };
  const places: SitePlace[] = [];
  let n = 0;
  const add = (kind: PlaceKind, name: string, lon: number, lat: number, role?: string, order?: string) => {
    name = name ? name[0].toUpperCase() + name.slice(1) : name;
    if (places.some((p) => p.name === name && Math.hypot(p.lon - lon, p.lat - lat) < 0.0005)) return;
    places.push({ id: `${s.id}/p${n++}`, kind, name, lon, lat, quarter: quarterOf(lon, lat), about: (role && ROLE_ABOUT[role]) || (ABOUT[kind] ?? ''), ...(role ? { role } : {}), ...(order ? { order } : {}) });
  };
  for (const g of gatesOf(s, feats)) add('gate', g.walled ? g.name.replace(/^the /, 'The ') : `${g.name.replace(/^the /, 'The ')} (the way in)`, g.lon, g.lat);
  for (const f of feats) {
    if (f.geometry.type !== 'Point') continue;
    const [lon, lat] = f.geometry.coordinates;
    const k = f.properties.kind;
    if (k === 'dlabel') {
      const nm = String(f.properties.name);
      const kind: PlaceKind = /market/i.test(nm) ? 'market' : /keep|castle|citadel/i.test(nm) ? 'keep' : 'district';
      add(kind, nm[0].toUpperCase() + nm.slice(1), lon, lat);
    } else if (k === 'blabel') {
      const role = String(f.properties.role ?? '');
      const kind = ROLE_KIND[role] ?? (role.startsWith('guild:') || role.startsWith('order:') ? 'guild' : 'civic');
      add(kind, String(f.properties.name), lon, lat, role, typeof f.properties.order === 'string' && f.properties.order ? f.properties.order : undefined);
    }
  }
  // Buildings with a part to play but no label of their own (temples, the keep, shops).
  for (const f of feats) {
    if (f.properties.kind !== 'building' || f.geometry.type !== 'Polygon' || f.properties.label) continue;
    const role = String(f.properties.role ?? f.properties.use ?? '');
    const kind = ROLE_KIND[role];
    if (!kind || role === 'barracks') continue;
    const ring = f.geometry.coordinates[0];
    const lon = ring.reduce((a, c) => a + c[0], 0) / ring.length, lat = ring.reduce((a, c) => a + c[1], 0) / ring.length;
    const word = role === 'temple' ? 'Temple' : role === 'keep' ? 'The keep' : role[0].toUpperCase() + role.slice(1);
    add(kind, word, lon, lat, role);
  }
  // The waterfront.
  const piers = feats.filter((f) => f.properties.kind === 'pier' && f.geometry.type === 'Polygon');
  if (piers.length) {
    // At the landward end of the pier nearest the middle of the town, so that it can be walked to
    // (from play, 16 December 2026: the middle of the piers lay out over the water).
    let lon = s.lon, lat = s.lat, bd = Infinity;
    for (const p of piers) {
      for (const c of (p.geometry as { coordinates: number[][][] }).coordinates[0]) {
        const d = Math.hypot((c[0] - s.lon) * Math.cos((s.lat * Math.PI) / 180), c[1] - s.lat);
        if (d < bd) {
          bd = d;
          lon = c[0];
          lat = c[1];
        }
      }
    }
    add('dock', 'The docks', lon, lat);
  }
  return {
    id: s.id, name: s.name ?? s.id, tier: s.tier, population: s.population, lon: s.lon, lat: s.lat,
    coreM: s.coreM ?? 0, radiusM: s.radiusM, walls: !!s.walls, quarters, places, ...(s.labyrinth ? { labyrinth: s.labyrinth.en } : {}), ...(s.endless ? { endless: s.endless.en } : {}), ...arenaOf(s, feats),
  };
}

// ---- Drawing a plan ------------------------------------------------------------------------------

const FILL: Record<string, string> = {
  yard: '#d3cba6', field: '#dcd6a4', vineyard: '#d3d39c', plaza: '#f4ecd9', square: '#e2d5b4', green: '#cfd8a4', graveyard: '#c3c9a0',
  mound: '#bfca93', sand: '#e3d0a0', bridge: '#d8ccb0', ruin: '#d9cfba', trodden: '#d8caa4', garden: '#bcc68a', spoil: '#c0b9a8', pier: '#b39167',
  boat: '#8d6b47', logs: '#a57d52', mine: INK, wagon: '#9b7a52', tent: '#ece0c2', platform: '#b8956a', canopy: '#7f9a5c', trunk: '#7a5c40',
  horse: '#7a5c40', grave: '#a8a291', millwheel: '#8d6b47', pyramid: '#c9b58c',
};
const OUTLINED = new Set(['field', 'yard', 'square', 'graveyard', 'mound', 'bridge', 'pier', 'boat', 'logs', 'wagon', 'tent', 'platform', 'garden']);
const STALL = ['#d6b48a', '#c98f6b', '#b4b07a', '#9fb0bf'];
const ROLE_FILL: Record<string, string> = {
  inn: '#c9a283', tavern: '#c9a283', apothecary: '#bdb38a', witch: '#a7a07c', townhall: '#b8a689', guildhall: '#b8a689', library: '#b8a689', winepress: '#b89a8a',
  university: '#b29c86', college: '#b29c86', barracks: '#b3a38f', magetower: '#a99bb3', countinghouse: '#c2a978', foundry: '#a8978a', shrine: '#bba27c',
};
const USE_FILL: Record<string, string> = { temple: '#b6a383', keep: '#a8957a', mill: '#bfa986', witch: '#a7a07c' };
const ROAD_W: Record<string, number> = { major: 9, minor: 7, track: 4 };

const WATER = [169, 195, 204], SHORE = [143, 131, 112];

/** The sea, lakes and rivers about a settlement, laid down before its plan. */
function drawWater(g: OffscreenCanvasRenderingContext2D, towns: TownManager, fr: LocalFrame, radius: number, size: number, stepM: number): void {
  const n = Math.ceil((2 * radius) / stepM) + 1;
  const img = new ImageData(n, n);
  const S = towns.sampler;
  let any = false;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const [lon, lat] = fr.toLL([-radius + i * stepM, radius - j * stepM]);
    const hh = S.height(lon, lat, 0.004);
    let wet = hh <= 0;
    if (!wet) {
      const rb = S.riverBank(lon, lat, 60);
      wet = !!rb && rb.bankM < 0;
    }
    if (!wet && hh < 40) wet = S.isWater(lon, lat, hh);
    if (!wet) continue;
    any = true;
    const o = (j * n + i) * 4;
    img.data[o] = WATER[0];
    img.data[o + 1] = WATER[1];
    img.data[o + 2] = WATER[2];
    img.data[o + 3] = 255;
  }
  if (!any) return;
  const small = new OffscreenCanvas(n, n);
  small.getContext('2d')!.putImageData(img, 0, 0);
  const k = size / ((2 * radius) / stepM);
  g.save();
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  // A darker rim first, a little larger, for the shore.
  g.globalAlpha = 0.5;
  g.filter = `drop-shadow(0 0 ${Math.max(1, k * 0.4)}px rgb(${SHORE.join(',')}))`;
  g.drawImage(small, -k / 2, -k / 2, n * k, n * k);
  g.filter = 'none';
  g.globalAlpha = 1;
  g.drawImage(small, -k / 2, -k / 2, n * k, n * k);
  g.restore();
}

export interface DrawOpts {
  /** Metres per pixel. */
  mpp: number;
  /** Radius drawn about the centre (m). */
  radius: number;
  illustrated: boolean;
}

/** A settlement's plan drawn as an image (the game keeps it, app/worker-client.ts). */
export function planImage(s: Settlement, towns: TownManager, o: DrawOpts, local?: { planFeatures(s: Settlement): PlanFeature[] } | null): PlanImage {
  const feats = planOf(towns, s, local);
  const ill = o.illustrated ? towns.illustratedPlan(s, feats) : [];
  // (Drawn once, here: the picture is kept, not its shapes.)
  towns.forgetIllustration(s.id);
  const fr = new LocalFrame(s.lon, s.lat);
  const size = Math.min(4096, Math.ceil((2 * o.radius) / o.mpp));
  const mpp = (2 * o.radius) / size;
  const cv = new OffscreenCanvas(size, size);
  const g = cv.getContext('2d')!;
  const px = (lon: number, lat: number): Pt => {
    const p = fr.fromLL(lon, lat);
    return [(p[0] + o.radius) / mpp, (o.radius - p[1]) / mpp];
  };
  const ring = (r: number[][]) => {
    for (let i = 0; i < r.length; i++) {
      const [x, y] = px(r[i][0], r[i][1]);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.closePath();
  };
  const poly = (f: PlanFeature, fill: string, stroke?: string) => {
    if (f.geometry.type !== 'Polygon') return;
    g.beginPath();
    for (const r of f.geometry.coordinates) ring(r);
    g.fillStyle = fill;
    g.fill('evenodd');
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = Math.max(0.5, 0.5 / mpp);
      g.stroke();
    }
  };
  const line = (f: PlanFeature, colour: string, widthM: number, dash?: number[]) => {
    if (f.geometry.type !== 'LineString') return;
    g.beginPath();
    f.geometry.coordinates.forEach((c, i) => {
      const [x, y] = px(c[0], c[1]);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.strokeStyle = colour;
    g.lineWidth = Math.max(0.8, widthM / mpp);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.setLineDash(dash ? dash.map((d) => d / mpp) : []);
    g.stroke();
    g.setLineDash([]);
  };
  const dot = (f: PlanFeature, fill: string, rM: number, stroke?: string) => {
    if (f.geometry.type !== 'Point') return;
    const [x, y] = px(f.geometry.coordinates[0], f.geometry.coordinates[1]);
    g.beginPath();
    g.arc(x, y, Math.max(0.8, rM / mpp), 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
    if (stroke && rM / mpp > 1.5) {
      g.strokeStyle = stroke;
      g.lineWidth = 0.6;
      g.stroke();
    }
  };
  const by = (k: string) => feats.filter((f) => f.properties.kind === k);

  // A city of the deep (docs/design/underworld.md, U3): the rock about it, and its cavern's floor.
  const deep = !!s.deep;
  if (deep) {
    g.fillStyle = '#16131b';
    g.fillRect(0, 0, size, size);
    const inCave = deepCave(s);
    g.beginPath();
    for (let q = 0; q <= 180; q++) {
      const a = (q / 180) * Math.PI * 2;
      let r = 0;
      while (r < s.radiusM * 1.5 && inCave([Math.cos(a) * r, Math.sin(a) * r])) r += 2;
      const x = (Math.cos(a) * r + o.radius) / mpp, y = (o.radius - Math.sin(a) * r) / mpp;
      if (q) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.closePath();
    g.fillStyle = '#3b352f';
    g.fill();
  } else {
    // Water first: the sea, lakes and rivers as the local map has them (the same detail sampler,
    // local/chunk.ts), sampled on a coarse grid and smoothed as it is drawn.
    drawWater(g, towns, fr, o.radius, size, Math.max(4, Math.min(12, mpp * 3)));
  }
  // Under the rock, fields are mushroom beds, greens mycelium, and the ways dark stone.
  const fill = (k: string) => (deep && (k === 'field' || k === 'green' || k === 'garden' || k === 'vineyard') ? '#5d4f6a' : deep && k === 'yard' ? '#4a433b' : deep && (k === 'plaza' || k === 'square') ? '#6a6058' : FILL[k]);

  // Ground: paving, yards, fields, squares and the rest, then the ways.
  for (const f of by('paving')) poly(f, f.properties.surface === 'dirt' ? '#d9c9a2' : '#ddd3bb');
  for (const k of ['yard', 'field', 'vineyard', 'plaza', 'square', 'green', 'graveyard', 'mound', 'ruin', 'trodden', 'garden', 'spoil', 'sand']) {
    for (const f of by(k)) poly(f, k === 'yard' && f.properties.surface === 'garden' && !deep ? '#cfd3a2' : fill(k), OUTLINED.has(k) && !deep ? '#b9ab86' : undefined);
  }
  // (Darker in the illustrated style, as the atlas draws them there.)
  if (mpp < 2.5) for (const f of by('furrow')) line(f, o.illustrated ? '#ad9c6b' : '#c2b385', 0.4);
  for (const f of by('hedge')) line(f, '#86a064', 2.2, [1.2, 1.6]);
  for (const f of by('canal')) line(f, '#8f8370', Number(f.properties.w ?? 6) + 1.2);
  for (const f of by('canal')) line(f, '#a9c3cc', Number(f.properties.w ?? 6));
  for (const f of by('ditch')) line(f, '#a29d78', Number(f.properties.w ?? 3));
  for (const f of by('bridge')) poly(f, FILL.bridge, INK);
  const ways = feats.filter((f) => f.properties.kind === 'road' || f.properties.kind === 'street');
  const wayW = (f: PlanFeature) => (f.properties.kind === 'street' ? Number(f.properties.w ?? 6) : ROAD_W[String(f.properties.cls)] ?? 6);
  for (const f of ways) line(f, deep ? '#2b2620' : '#b9a984', wayW(f) + 2);
  for (const f of ways) line(f, deep ? '#7d7366' : '#f1e7cd', wayW(f));
  for (const k of ['pier', 'boat', 'logs', 'mine', 'platform', 'canopy', 'trunk', 'millwheel', 'pyramid']) for (const f of by(k)) poly(f, FILL[k], OUTLINED.has(k) ? INK : undefined);
  for (const f of feats) {
    const k = String(f.properties.kind);
    if (k === 'stall') poly(f, STALL[Number(f.properties.tone ?? 0) % 4], INK);
    else if (k === 'tent' || k === 'wagon') poly(f, f.properties.big ? '#c9a46e' : FILL[k], INK);
  }
  if (mpp < 3) for (const k of ['horse', 'grave']) for (const f of by(k)) poly(f, FILL[k]);

  if (ill.length) {
    // The illustrated style: shadows, the footprints, then every face in the order given.
    g.globalAlpha = 0.15;
    for (const f of ill) if (f.properties.kind === 'ills') poly(f, INK);
    g.globalAlpha = 1;
    for (const f of by('building')) poly(f, '#cdbd9c');
    for (const f of ill) if (f.properties.kind === 'ill' && !(f.properties.fig && mpp > 0.6)) poly(f, String(f.properties.c));
  } else {
    for (const f of by('building')) {
      const role = String(f.properties.role ?? ''), use = String(f.properties.use ?? '');
      poly(f, ROLE_FILL[role] ?? (f.properties.burrow ? '#a5b47a' : USE_FILL[use] ?? (role ? '#c6b08e' : '#cdbd9c')), INK);
    }
    for (const f of by('wall')) line(f, INK, Math.max(2, Number(f.properties.w ?? 1.2) * 2));
    for (const f of by('stands')) line(f, '#a8987c', Number(f.properties.w ?? 4));
    for (const f of by('tower')) dot(f, INK, Number(f.properties.r ?? 3));
    if (mpp < 4) for (const f of by('tree')) dot(f, '#97ad72', Number(f.properties.r ?? 2), INK);
  }
  for (const f of feats) if (f.properties.kind === 'well' || f.properties.kind === 'fountain') dot(f, '#9fbfcc', 1.5, INK);

  // Under the rock, the city by its own lamps: a dimming toward the cavern's walls.
  if (deep) {
    const dim = g.createRadialGradient(size / 2, size / 2, size * 0.15, size / 2, size / 2, size * 0.55);
    dim.addColorStop(0, 'rgba(10,8,16,0.15)');
    dim.addColorStop(1, 'rgba(10,8,16,0.6)');
    g.fillStyle = dim;
    g.fillRect(0, 0, size, size);
  }
  // Fade out toward the edge of the circle drawn, so the square's edge never shows (the sea
  // and the country simply give way to the map beneath).
  g.globalCompositeOperation = 'destination-in';
  const grad = g.createRadialGradient(size / 2, size / 2, size * 0.42, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = 'source-over';
  const bitmap = cv.transferToImageBitmap();
  const sw = fr.toLL([-o.radius, -o.radius]), ne = fr.toLL([o.radius, o.radius]);
  return { id: s.id, bitmap, west: sw[0], south: sw[1], east: ne[0], north: ne[1] };
}

/** The town's order, in a few words. */
const CRIME_WORDS: Record<string, string> = {
  'law-abiding': 'its people keep the law', quiet: 'it is quiet', middling: 'it has its share of thieves', lawless: 'it is lawless', 'a den of thieves': 'it is a den of thieves',
};

const GOV_WORDS: Record<string, string> = {
  feudal: 'held by its lord under the crown', 'city-state': 'a free city that rules itself', republic: 'a republic governed by its council',
  theocracy: 'ruled by its temple', thalassocracy: 'ruled by its merchant fleets', league: 'one of a league of free towns', tribal: 'ruled by its elders', colony: 'a colony ruled from over the sea',
};

/**
 * What a visitor learns of a town on arriving (docs/backlog.md, I2): what it is and how it is
 * ruled, who lives there, how it fares (its wealth, its streets, its order), what it trades in,
 * and anything plainly going on. From the town's figures (core people/town.ts, town-context.ts).
 */
export function townAccount(w: GeneratedWorld, s: Settlement): string[] {
  let ctx: TownCtx, st: TownStats;
  try {
    ({ ctx, stats: st } = townContext(w, s.id));
  } catch {
    return [];
  }
  const pct = (x: number) => `${Math.round(x * 100)} in a hundred`;
  const out: string[] = [];
  let gov = GOV_WORDS[ctx.gov] ?? 'ruled as its people see fit';
  // A city of the deep (docs/design/underworld.md, U3): its realm of the deep, and who rules it.
  const node = s.deep ? w.raster.underworld?.nodes[s.deep.node] : undefined;
  const realm = node?.realm !== undefined ? w.raster.underworld?.realms?.[node.realm] : undefined;
  if (s.deep) gov = realm ? `${node?.city?.capital ? 'the seat of' : 'held by'} ${realm.en}, ruled by ${realm.ruler}, ${realm.title}` : 'ruled as its people see fit';
  out.push(`${s.name ?? 'The town'} is a ${s.deep ? `${node?.city?.kind ?? ctx.tier} of the deep` : ctx.tier} of ${ctx.population.toLocaleString('en-GB')} souls${ctx.walls ? ', walled' : ''}, ${gov}${ctx.capital && !s.deep ? ', and the seat of its realm' : ''}.`);
  if (s.deep) out.push('No daylight ever reaches it: its streets are lit by its own lamps and glowing fungus, and the cavern\'s roof is lost in the dark above.');
  const [first, ...rest] = st.peoples.filter((p) => p.share >= 0.03);
  if (first && first.share >= 0.97) out.push(`Its folk are ${first.people}.`);
  else if (first) out.push(`Most of its folk are ${first.people} (${pct(first.share)})${rest.length ? `; there are ${rest.slice(0, 3).map((p) => p.people).join(', ')} among them too` : ''}.`);
  // A town that nomads took (core gen/nomads.ts).
  if (s.rulers !== undefined && s.culture !== undefined) out.push(`It was built by ${CULTURES[s.culture].people}, and taken by ${CULTURES[s.rulers].people}, who rule it from the saddle and leave the streets to those who made them.`);
  out.push(`It is ${st.prosperity.word}${st.prosperity.why[0] ? ` (${st.prosperity.why[0]})` : ''}; its streets are ${st.sanitation.word === 'middling' ? 'neither clean nor foul' : st.sanitation.word}, and ${CRIME_WORDS[st.crime.word] ?? `it is ${st.crime.word}`}${st.crime.why[0] ? ` (${st.crime.why[0]})` : ''}.`);
  if (st.watch.text) out.push(st.watch.text);
  if (ctx.economy?.exports.length) out.push(`Its realm sells ${ctx.economy.exports.slice(0, 3).join(', ')}, and buys ${ctx.economy.imports.slice(0, 2).join(' and ') || 'little'}.`);
  if (ctx.atWar) out.push('Its realm is at war: soldiers are about, and prices are up.');
  if (ctx.holy) out.push('It is a holy place, and pilgrims crowd its streets.');
  if (ctx.university) out.push('Scholars of its university fill the taverns.');
  out.push(...st.notes);
  return out;
}
