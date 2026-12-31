<script setup lang="ts">
/**
 * The world before play begins: a map of the whole generated world, drawn tile by tile by the
 * core's renderer in the worker (the atlas's styles), to pan and zoom, with its cities and towns
 * marked. Clicking a place chooses where to begin.
 */
import type { TraceIcon } from '../rules/traces';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { background } from '../app/errors';
import { drawPennant, drawShip } from '../game/draw/markers';
import { groveNote, keepNote } from '../game/travel/travel-ui';
import type { DeepAtlas, PlaceLayout, StartSite, ViewLayer, TravelArea, PlanImage } from '../worker/protocol';

type LL = [number, number];

const props = withDefaults(defineProps<{
  starts: StartSite[];
  chosen?: string;
  layer: ViewLayer;
  requestTile: (z: number, x: number, y: number, layer: ViewLayer) => Promise<ImageBitmap | null>;
  /** Travel map: the party, its route and destination, roads and lesser places to draw. */
  party?: LL | null;
  route?: LL[];
  dest?: LL | null;
  /** What to show first, with no party to show (a map opened: screens/chart.ts). */
  centre?: LL | null;
  area?: TravelArea | null;
  /** Fixed zoom levels, as kilometres across the view (the travel map); free zoom if absent. */
  levels?: number[];
  /** Index into `levels`. */
  level?: number;
  /** The party is at sea (water.md, W4): drawn as a ship. */
  ship?: boolean;
  /** Floods and forest fires afar, and ash land (game/weather/hazards.ts; weather-and-world.md, X5c). */
  hazards?: { fires: { lon: number; lat: number; km: number }[]; floods: { lon: number; lat: number; km: number }[]; ash: { lon: number; lat: number; km: number; green: number }[] } | null;
  /** Follow the party as it moves (while travelling). */
  follow?: boolean;
  /**
   * Fog of the undiscovered: for a point, 0 undiscovered (cloud), 1 discovered but out of sight
   * (dimmed), 2 in sight. None: everything shows.
   */
  fog?: ((lon: number, lat: number) => number) | null;
  /** Whether a point of a road can be seen (travel map): further than the land, since a road is easy to follow by eye. Falls back to `fog`. */
  roadSeen?: ((lon: number, lat: number) => boolean) | null;
  /** Changes whenever the fog does, to redraw. */
  fogVersion?: number;
  /** Whether a way down into the deep is known without being seen (travel map: heard of, or known from the life led). */
  knownWay?: ((id: string) => boolean) | null;
  /** Settlements' plans, drawn over the land (travel map, close in). */
  plans?: PlanImage[];
  /** Signs of game found (travel map; game/field/hunt.ts), and the one chosen. */
  signs?: { id: string; lon: number; lat: number; kind?: 'game' | 'trap' | 'camp' | 'magic' | 'fire' | 'left'; icon?: TraceIcon; state?: 'burning' | 'banked' | 'cold' }[];
  sign?: string;
  /** A cursor moved by the keys (travel map): drawn as cross-hairs, and kept in view. */
  cursor?: LL | null;
  /** The Underworld drawn over a darkened land (the world before play: its caverns, tunnels and cities; U7). */
  deep?: DeepAtlas | null;
}>(), { centre: null, knownWay: null, deep: null, cursor: null, signs: () => [], sign: '', chosen: '', party: null, route: () => [], dest: null, area: null, levels: () => [], level: 0, ship: false, hazards: null, follow: false, fog: null, roadSeen: null, fogVersion: 0, plans: () => [] });
const emit = defineEmits<{ sign: [id: string]; choose: [id: string]; pick: [ll: LL]; view: [box: { west: number; south: number; east: number; north: number; km: number }]; level: [i: number] }>();

const box = ref<HTMLDivElement>();
const cv = ref<HTMLCanvasElement>();
const hover = ref<StartSite | null>(null);
const TILE = 256, MIN_Z = 1;
const maxZ = () => (props.levels.length ? 14 : 9);

/** View: the centre in Web Mercator units (0 to 1) and a fractional zoom. */
let cx = 0.5, cy = 0.5, zoom = 2;
let W = 0, H = 0, dpr = 1;
const cache = new Map<string, ImageBitmap | 'pending'>();
/** Tiles kept (a quarter of a megabyte each): several screens of them. */
const TILES_KEPT = 300;
let queue: { key: string; z: number; x: number; y: number; layer: ViewLayer }[] = [];
let inFlight = 0;
let frame = 0;

const merc = (lon: number, lat: number): [number, number] => {
  const l = Math.max(-85.05, Math.min(85.05, lat)) * (Math.PI / 180);
  return [(lon + 180) / 360, (1 - Math.asinh(Math.tan(l)) / Math.PI) / 2];
};
const worldPx = () => TILE * 2 ** zoom;
const toScreen = (mx: number, my: number): [number, number] => {
  const s = worldPx();
  let dx = (mx - cx) * s;
  // The shortest way round the world.
  if (dx > s / 2) dx -= s;
  if (dx < -s / 2) dx += s;
  return [W / 2 + dx, H / 2 + (my - cy) * s];
};

function pump(): void {
  while (inFlight < 2 && queue.length) {
    const t = queue.shift()!;
    if (cache.get(t.key) !== 'pending') continue;
    inFlight++;
    // A tile that fails is forgotten (and asked for again when next in sight).
    const done = props.requestTile(t.z, t.x, t.y, t.layer)
      .then(
        (bm) => {
          if (bm) {
            cache.set(t.key, bm);
            // The tiles longest out of sight are let go: a journey passes thousands.
            for (const [k, v] of cache) {
              if (cache.size <= TILES_KEPT) break;
              if (v === 'pending') continue;
              v.close();
              cache.delete(k);
            }
          }
          else cache.delete(t.key);
        },
        () => cache.delete(t.key),
      )
      .finally(() => {
        inFlight--;
        redraw();
        pump();
      });
    background(done, 'the world map');
  }
}

function tileAt(z: number, x: number, y: number): ImageBitmap | null {
  const key = `${props.layer}/${z}/${x}/${y}`;
  const hit = cache.get(key);
  if (hit && hit !== 'pending') {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  if (!hit) {
    cache.set(key, 'pending');
    queue.push({ key, z, x, y, layer: props.layer });
  }
  return null;
}

// ---- Fog of the undiscovered: clouds over what has not been seen ---------------------------------

let cloud: HTMLCanvasElement | null = null;
/** A seamless field of soft cloud, made once. */
function cloudTexture(): HTMLCanvasElement {
  if (cloud) return cloud;
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e9e4d6';
  g.fillRect(0, 0, S, S);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) {
    const x = rnd() * S, y = rnd() * S, r = 18 + rnd() * 70, light = rnd() < 0.55;
    // Drawn at each wrap so the texture tiles without seams.
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, light ? 'rgba(255,255,255,0.55)' : 'rgba(170,165,160,0.28)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r);
    }
  }
  cloud = c;
  return c;
}

const fogCanvas = document.createElement('canvas');
const maskCanvas = document.createElement('canvas');
const dimCanvas = document.createElement('canvas');
const FOG_STEP = 4;

/** The fog state at a screen point. */
function fogAt(px: number, py: number): number {
  if (!props.fog) return 2;
  const s = worldPx();
  const mx = cx + (px - W / 2) / s, my = cy + (py - H / 2) / s;
  const lon = (((mx % 1) + 1) % 1) * 360 - 180, lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * Math.max(0, Math.min(1, my))))) * 180) / Math.PI;
  return props.fog(lon, lat);
}

function drawFog(g: CanvasRenderingContext2D): void {
  if (!props.fog) return;
  const mw = Math.ceil(W / FOG_STEP) + 1, mh = Math.ceil(H / FOG_STEP) + 1;
  for (const c of [maskCanvas, dimCanvas]) {
    if (c.width !== mw || c.height !== mh) {
      c.width = mw;
      c.height = mh;
    }
  }
  const mg = maskCanvas.getContext('2d')!, dg = dimCanvas.getContext('2d')!;
  const m = mg.createImageData(mw, mh), d = dg.createImageData(mw, mh);
  for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) {
    const st = fogAt(i * FOG_STEP, j * FOG_STEP), o = (j * mw + i) * 4;
    if (st === 0) m.data[o + 3] = 255;
    else if (st === 1) {
      d.data[o] = 24;
      d.data[o + 1] = 22;
      d.data[o + 2] = 30;
      d.data[o + 3] = 80;
    }
  }
  mg.putImageData(m, 0, 0);
  dg.putImageData(d, 0, 0);
  // Discovered but out of sight: a little darker.
  g.save();
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(dimCanvas, 0, 0, mw * FOG_STEP, mh * FOG_STEP);
  // The clouds: the texture, kept to the undiscovered by the mask (soft at its edges), fixed to
  // the world so they do not slide as the map is panned.
  if (fogCanvas.width !== c0w() || fogCanvas.height !== c0h()) {
    fogCanvas.width = c0w();
    fogCanvas.height = c0h();
  }
  const fg = fogCanvas.getContext('2d')!;
  fg.setTransform(1, 0, 0, 1, 0, 0);
  fg.globalCompositeOperation = 'source-over';
  fg.clearRect(0, 0, fogCanvas.width, fogCanvas.height);
  const pat = fg.createPattern(cloudTexture(), 'repeat')!;
  const ox = -((cx * worldPx()) % 512) + W / 2, oy = -((cy * worldPx()) % 512) + H / 2;
  fg.setTransform(dpr, 0, 0, dpr, 0, 0);
  fg.translate(ox, oy);
  fg.fillStyle = pat;
  fg.fillRect(-ox, -oy, W, H);
  fg.setTransform(dpr, 0, 0, dpr, 0, 0);
  fg.globalCompositeOperation = 'destination-in';
  fg.imageSmoothingEnabled = true;
  fg.drawImage(maskCanvas, 0, 0, mw * FOG_STEP, mh * FOG_STEP);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(fogCanvas, 0, 0);
  g.restore();
}
const c0w = () => Math.round(W * dpr), c0h = () => Math.round(H * dpr);

function draw(): void {
  const c = cv.value;
  // Hidden (another screen over it): nothing to draw into.
  if (!c || W < 1 || H < 1) return;
  const g = c.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#b6ccd0';
  g.fillRect(0, 0, W, H);
  g.imageSmoothingEnabled = true;
  const L = Math.max(MIN_Z, Math.min(maxZ(), Math.round(zoom)));
  const n = 2 ** L, size = worldPx() / n;
  // Only what is on screen is wanted now.
  // Tiles queued for another zoom or style are forgotten, so they are asked for again when wanted
  // (left marked as pending, they would never be drawn).
  queue = queue.filter((q) => {
    if (q.z === L && q.layer === props.layer) return true;
    if (cache.get(q.key) === 'pending') cache.delete(q.key);
    return false;
  });
  const x0 = Math.floor((cx - W / 2 / worldPx()) * n), x1 = Math.floor((cx + W / 2 / worldPx()) * n);
  const y0 = Math.max(0, Math.floor((cy - H / 2 / worldPx()) * n)), y1 = Math.min(n - 1, Math.floor((cy + H / 2 / worldPx()) * n));
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const wx = ((tx % n) + n) % n;
      const sx = W / 2 + (tx / n - cx) * worldPx(), sy = H / 2 + (ty / n - cy) * worldPx();
      const bm = tileAt(L, wx, ty);
      if (bm) {
        g.drawImage(bm, sx, sy, size + 0.5, size + 0.5);
        continue;
      }
      // While it is made, the coarser tile above it, enlarged.
      for (let up = 1; up <= 3 && L - up >= MIN_Z; up++) {
        const k = 2 ** up, px = Math.floor(wx / k), py = Math.floor(ty / k);
        const p = cache.get(`${props.layer}/${L - up}/${px}/${py}`);
        if (p && p !== 'pending') {
          const part = TILE / k;
          g.drawImage(p, (wx % k) * part, (ty % k) * part, part, part, sx, sy, size + 0.5, size + 0.5);
          break;
        }
      }
    }
  }
  pump();
  if (props.deep) drawDeep(g, props.deep);
  // Settlements' own plans: walls, streets, buildings, fields.
  if (zoom >= 11) {
    for (const p of props.plans) {
      const [x0, y0] = toScreen(...merc(p.west, p.north)), [x1, y1] = toScreen(...merc(p.east, p.south));
      if (x1 < 0 || y1 < 0 || x0 > W || y0 > H) continue;
      g.drawImage(p.bitmap, x0, y0, x1 - x0, y1 - y0);
    }
  }
  drawFog(g);
  // Roads and tracks (travel map), where they have been discovered.
  if (props.area) {
    for (const r of props.area.roads) {
      if (r.cls === 'track' && zoom < 10) continue;
      g.beginPath();
      let pen = false;
      // Each stretch is checked in short steps (about 150 m), so a road shows as far as it has been
      // seen, not only once both ends of a long stretch have (docs/backlog.md, W8).
      const at = (lon: number, lat: number) => {
        const [x, y] = toScreen(...merc(lon, lat));
        const shown = !props.fog || props.fog(lon, lat) > 0 || !!props.roadSeen?.(lon, lat);
        if (shown && pen) g.lineTo(x, y);
        else if (shown) g.moveTo(x, y);
        pen = shown;
      };
      r.pts.forEach((p, i) => {
        const q = i ? r.pts[i - 1] : null;
        if (q && props.fog) {
          const n = Math.min(400, Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 0.0015));
          for (let k = 1; k < n; k++) at(q[0] + ((p[0] - q[0]) * k) / n, q[1] + ((p[1] - q[1]) * k) / n);
        }
        at(p[0], p[1]);
      });
      g.setLineDash(r.cls === 'track' ? [3, 3] : []);
      g.lineWidth = r.cls === 'major' ? 2.6 : r.cls === 'minor' ? 1.8 : 1.2;
      g.strokeStyle = r.cls === 'track' ? 'rgba(110,80,50,0.75)' : 'rgba(120,70,40,0.85)';
      g.stroke();
    }
    g.setLineDash([]);
  }
  // The route ahead.
  if (props.route.length > 1) {
    g.beginPath();
    props.route.forEach((p, i) => {
      const [x, y] = toScreen(...merc(p[0], p[1]));
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.setLineDash([6, 4]);
    g.lineWidth = 2.5;
    g.strokeStyle = '#a3261b';
    g.stroke();
    g.setLineDash([]);
  }
  // Lesser places (villages, caves, ruins, groves) on the travel map.
  if (props.area && zoom >= 9) {
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    for (const p of props.area.places) {
      if (p.tier !== 'village' && p.tier !== 'lair' && p.tier !== 'grove' && p.tier !== 'pass' && p.tier !== 'stead') continue;
      if (props.fog && props.fog(p.lon, p.lat) === 0) continue;
      const [x, y] = toScreen(...merc(p.lon, p.lat));
      if (x < -40 || y < -20 || x > W + 40 || y > H + 20) continue;
      // A grove close in: its clearings, paths, water, huts and stones, drawn over the land.
      const shaped = !!p.layout && drawGrove(g, p.lon, p.lat, p.layout);
      if (!shaped) {
        g.beginPath();
        if (p.tier === 'lair') g.rect(x - 3, y - 3, 6, 6);
        else if (p.tier === 'grove') {
          // A tree: a round crown on a short trunk.
          g.moveTo(x + 4, y - 2);
          g.arc(x, y - 2, 4, 0, Math.PI * 2);
          g.rect(x - 1, y + 2, 2, 3);
        } else if (p.tier === 'stead') {
          // A house under its roof.
          g.moveTo(x - 4, y + 3);
          g.lineTo(x - 4, y - 0.5);
          g.lineTo(x, y - 4);
          g.lineTo(x + 4, y - 0.5);
          g.lineTo(x + 4, y + 3);
          g.closePath();
        } else if (p.tier === 'pass') {
          // A saddle between two peaks.
          g.moveTo(x - 6, y + 3);
          g.lineTo(x - 3, y - 4);
          g.lineTo(x, y);
          g.lineTo(x + 3, y - 4);
          g.lineTo(x + 6, y + 3);
          g.closePath();
        } else g.arc(x, y, 3, 0, Math.PI * 2);
        g.fillStyle = p.tier === 'lair' ? '#4a4038' : p.tier === 'grove' ? '#3f6a34' : p.tier === 'pass' ? '#7a6a58' : p.tier === 'stead' ? '#8a5a34' : '#5a4630';
        g.fill();
        g.lineWidth = 1;
        g.strokeStyle = '#f3ead2';
        g.stroke();
      }
      if (zoom >= 11 && p.name) {
        g.font = `11px 'Iowan Old Style', Georgia, serif`;
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(243,234,210,0.9)';
        g.strokeText(p.name, x, y - 4);
        g.fillStyle = '#2a2018';
        g.fillText(p.name, x, y - 4);
      }
    }
  }
  // The ways down into the deep (from 4 December 2026): a sinkhole or a lava tube, a dark hole
  // ringed with hatching (as the atlas draws a sinkhole); seen, or known without being seen.
  // (A delve's deep road is the delve's, drawn as its town.)
  if (props.area && zoom >= 8) {
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    for (const p of props.area.places) {
      if (p.tier !== 'way' || p.kind === 'deep road') continue;
      if (props.fog && props.fog(p.lon, p.lat) === 0 && !props.knownWay?.(p.id)) continue;
      const [x, y] = toScreen(...merc(p.lon, p.lat));
      if (x < -40 || y < -20 || x > W + 40 || y > H + 20) continue;
      const lava = p.kind === 'lava tube';
      g.beginPath();
      g.arc(x, y, 6, 0, Math.PI * 2);
      g.fillStyle = '#f3ead2';
      g.fill();
      g.lineWidth = 1.2;
      g.strokeStyle = lava ? '#8a3a1a' : '#3a2f26';
      g.stroke();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        g.beginPath();
        g.moveTo(x + Math.cos(a) * 3.2, y + Math.sin(a) * 3.2);
        g.lineTo(x + Math.cos(a) * 5.6, y + Math.sin(a) * 5.6);
        g.stroke();
      }
      g.beginPath();
      g.arc(x, y, 3, 0, Math.PI * 2);
      g.fillStyle = lava ? '#5a1a0a' : '#1a1410';
      g.fill();
      if (zoom >= 10 && p.name) {
        const label = p.name[0].toUpperCase() + p.name.slice(1);
        g.font = `italic 11px 'Iowan Old Style', Georgia, serif`;
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(243,234,210,0.9)';
        g.strokeText(label, x, y - 7);
        g.fillStyle = '#3a2f26';
        g.fillText(label, x, y - 7);
      }
    }
  }
  // Places: cities always, towns closer in; names when there is room.
  g.textAlign = 'center';
  g.textBaseline = 'bottom';
  for (const s of props.starts) {
    const city = s.tier === 'city';
    if (!city && zoom < 3.5 && s.id !== props.chosen) continue;
    if (props.fog && props.fog(s.lon, s.lat) === 0) continue;
    const [x, y] = toScreen(...merc(s.lon, s.lat));
    if (x < -40 || y < -20 || x > W + 40 || y > H + 20) continue;
    const on = s.id === props.chosen, r = on ? 5 : city ? (zoom < 3 ? 2.2 : 4.5) : 3;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = on ? '#e0b25c' : city ? '#7a2f22' : '#3f3126';
    g.fill();
    g.lineWidth = on ? 2.5 : zoom < 3 ? 0.8 : 1.2;
    g.strokeStyle = on ? '#1a1408' : '#f3ead2';
    g.stroke();
    if (on || hover.value?.id === s.id || (city && zoom >= 3) || zoom >= 5) {
      g.font = `${on ? 'bold ' : ''}${city ? 13 : 11}px 'Iowan Old Style', Georgia, serif`;
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(243,234,210,0.9)';
      g.strokeText(s.name, x, y - r - 2);
      g.fillStyle = '#2a2018';
      g.fillText(s.name, x, y - r - 2);
    }
  }
}

/** Colours of the caverns of the deep by kind (as the travel map of the deep draws them). */
const DEEP_COLOURS: Record<string, string> = {
  cavern: '#8a8494', fungal: '#5bbf9a', lake: '#4a7fb8', sea: '#3d6fa8', rift: '#d0603a', hall: '#c4ac72', ruins: '#9b8f78', chasm: '#55505e', abyss: '#3b3644',
};

/**
 * The Underworld over the land, darkened (U7): its tunnels and deep roads (the lower deep's
 * paler), its great shafts, its caverns by kind and size, and the ways in from the surface.
 */
function drawDeep(g: CanvasRenderingContext2D, a: DeepAtlas): void {
  g.fillStyle = 'rgba(12, 10, 18, 0.78)';
  g.fillRect(0, 0, W, H);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const p of a.paths) {
    g.beginPath();
    let last: [number, number] | null = null;
    for (const q of p.pts) {
      const pt = toScreen(...merc(q[0], q[1]));
      if (!last || Math.abs(pt[0] - last[0]) > W / 2) g.moveTo(pt[0], pt[1]);
      else g.lineTo(pt[0], pt[1]);
      last = pt;
    }
    g.setLineDash(p.tier === 2 ? [2, 4] : p.road ? [] : [5, 4]);
    g.strokeStyle = p.tier === 2 ? '#9a6ad0' : p.road ? '#b08a55' : p.tier === 1 ? '#4f8a9a' : '#8a8494';
    g.lineWidth = p.road ? 2.2 : 1.4;
    g.stroke();
  }
  g.setLineDash([]);
  for (const n of a.places) {
    const [x, y] = toScreen(...merc(n.lon, n.lat));
    const r = Math.max(2.5, Math.min(40, (n.r / (40075 * Math.cos((n.lat * Math.PI) / 180))) * worldPx()));
    if (x < -r || y < -r || x > W + r || y > H + r) continue;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.globalAlpha = n.tier ? 0.55 : 0.8;
    g.fillStyle = DEEP_COLOURS[n.kind] ?? '#888';
    g.fill();
    g.globalAlpha = 1;
    if (zoom >= 4.5 && !n.city) {
      g.font = "italic 11px 'Iowan Old Style', Georgia, serif";
      g.textAlign = 'center';
      g.textBaseline = 'top';
      g.fillStyle = '#cfc8b8';
      g.fillText(n.name, x, y + r + 2);
    }
  }
  for (const m of a.mouths) {
    const [x, y] = toScreen(...merc(m.lon, m.lat));
    if (x < -8 || y < -8 || x > W + 8 || y > H + 8) continue;
    g.beginPath();
    g.moveTo(x, y - 5);
    g.lineTo(x + 4, y + 3);
    g.lineTo(x - 4, y + 3);
    g.closePath();
    g.fillStyle = '#cfc6b0';
    g.fill();
  }
}

/** What an event left (game/events/traces.ts): a cart, a house or a village burnt, a grave, an empty fold, an old camp. */
function drawLeft(g: CanvasRenderingContext2D, x: number, y: number, icon: TraceIcon): void {
  const line = (w: number, ...pts: [number, number][]): void => {
    g.lineWidth = w;
    g.beginPath();
    pts.forEach(([a, b], i) => (i ? g.lineTo(x + a, y + b) : g.moveTo(x + a, y + b)));
    g.stroke();
  };
  g.strokeStyle = g.fillStyle = '#4a3018';
  if (icon === 'cart') {
    g.fillRect(x - 4.5, y - 2.5, 7.5, 3);
    line(1.2, [3, -1], [6, 1.5]);
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(x - 2, y + 2.4, 2, 0, Math.PI * 2);
    g.stroke();
  } else if (icon === 'grave') {
    g.beginPath();
    g.arc(x, y - 1.5, 2.8, Math.PI, 0);
    g.lineTo(x + 2.8, y + 3.5);
    g.lineTo(x - 2.8, y + 3.5);
    g.fill();
    line(1.4, [-4.5, 4], [4.5, 4]);
  } else if (icon === 'fold') {
    for (const dx of [-4, 0, 4]) line(1.4, [dx, -2.5], [dx + (dx === 4 ? 1.5 : 0), 3.5]);
    line(1.2, [-4.5, -0.5], [0.5, -0.5]);
    line(1.2, [-4.5, 1.8], [0.5, 1.8]);
  } else if (icon === 'camp') {
    line(1.3, [-4.5, 3.5], [0, -4], [4.5, 3.5]);
    line(1.3, [-1.5, 3.5], [0, 0.5], [1.5, 3.5]);
  } else {
    // Walls with no roof, and smoke; three of them for a village.
    g.fillStyle = '#2a2420';
    const hut = (dx: number, k: number): void => {
      g.beginPath();
      g.moveTo(x + dx - 3 * k, y + 3.5);
      for (const [a, b] of [[-3, -1.5], [-1.5, 0.5], [0, -2.5], [1.2, 0], [3, -1], [3, 3.5]]) g.lineTo(x + dx + a * k, y + (b === 3.5 ? 3.5 : 3.5 + (b - 3.5) * k));
      g.closePath();
      g.fill();
    };
    if (icon === 'village') for (const dx of [-3.8, 0, 3.8]) hut(dx, dx ? 0.65 : 0.9);
    else hut(0, 1.1);
    g.strokeStyle = 'rgba(80, 74, 70, 0.7)';
    line(1.3, [0.5, -2.5], [2, -4], [0.8, -5.5]);
  }
}

/** A sign of game: a paw print in a ring; the wanderer's traps: a noose in a ring; their camps: a flame in a ring. */
function drawSigns(g: CanvasRenderingContext2D): void {
  for (const sg of props.signs) {
    const [x, y] = toScreen(...merc(sg.lon, sg.lat));
    if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
    const on = sg.id === props.sign;
    g.beginPath();
    g.arc(x, y, on ? 10 : 8, 0, Math.PI * 2);
    g.fillStyle = 'rgba(243, 234, 210, 0.92)';
    g.fill();
    g.lineWidth = on ? 3 : 2;
    g.strokeStyle = on ? '#a3261b' : '#5a3a1a';
    g.stroke();
    g.fillStyle = '#5a3a1a';
    if (sg.kind === 'camp') {
      // A camp: a flame, bright while it burns, dull red banked, grey cold.
      g.fillStyle = sg.state === 'burning' ? '#e07a30' : sg.state === 'banked' ? '#9a3a20' : '#8a8478';
      g.beginPath();
      g.moveTo(x, y - 5.5);
      g.quadraticCurveTo(x + 4.5, y - 0.5, x + 2.5, y + 3.5);
      g.lineTo(x - 2.5, y + 3.5);
      g.quadraticCurveTo(x - 4.5, y - 0.5, x, y - 5.5);
      g.fill();
      g.fillStyle = '#5a3a1a';
      g.fillRect(x - 4, y + 3.5, 8, 1.6);
      continue;
    }
    if (sg.kind === 'fire') {
      // A fire burning (game/weather/fires.ts): tongues of flame over a smudge of smoke.
      g.fillStyle = 'rgba(90, 86, 82, 0.55)';
      g.beginPath();
      g.arc(x + 2, y - 6, 4, 0, Math.PI * 2);
      g.fill();
      for (const [dx, h, c] of [[-3, 6, '#c8501a'], [3, 7, '#e0701e'], [0, 9, '#f0a030']] as [number, number, string][]) {
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(x + dx - 2.5, y + 3);
        g.quadraticCurveTo(x + dx - 2, y + 3 - h * 0.6, x + dx, y + 3 - h);
        g.quadraticCurveTo(x + dx + 2, y + 3 - h * 0.6, x + dx + 2.5, y + 3);
        g.closePath();
        g.fill();
      }
      continue;
    }
    if (sg.kind === 'left') {
      drawLeft(g, x, y, sg.icon ?? 'cart');
      continue;
    }
    if (sg.kind === 'magic') {
      // The wanderer's magic (Stage M17): a five-pointed star.
      g.fillStyle = '#5a3a8a';
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 2.2 : 5.2, a = -Math.PI / 2 + (i * Math.PI) / 5;
        if (i) g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        else g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      g.closePath();
      g.fill();
      continue;
    }
    if (sg.kind === 'trap') {
      // A snare: a noose on its peg.
      g.strokeStyle = '#5a3a1a';
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(x, y - 1, 3.2, 0, Math.PI * 2);
      g.moveTo(x, y + 2.2);
      g.lineTo(x, y + 5.5);
      g.stroke();
      continue;
    }
    g.beginPath();
    g.ellipse(x, y + 2, 3, 2.4, 0, 0, Math.PI * 2);
    g.fill();
    for (const [dx, dy] of [[-3.4, -2.2], [-1.2, -4.2], [1.2, -4.2], [3.4, -2.2]]) {
      g.beginPath();
      g.arc(x + dx, y + dy, 1.1, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/** The sign of game under a point of the view (within 12 px), if any. */
function signAt(px: number, py: number): string | null {
  let best: string | null = null, bd = 12 * 12;
  for (const sg of props.signs) {
    const [x, y] = toScreen(...merc(sg.lon, sg.lat));
    const d = (x - px) ** 2 + (y - py) ** 2;
    if (d < bd) {
      bd = d;
      best = sg.id;
    }
  }
  return best;
}

/** The keyboard's cursor: cross-hairs in a ring, light over dark so it shows on any ground. */
function drawCursor(g: CanvasRenderingContext2D): void {
  if (!props.cursor) return;
  const [x, y] = toScreen(...merc(props.cursor[0], props.cursor[1]));
  for (const [w, c] of [[4, '#1a1408'], [2, '#fff6d8']] as [number, string][]) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    g.arc(x, y, 9, 0, Math.PI * 2);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      g.moveTo(x + dx * 5, y + dy * 5);
      g.lineTo(x + dx * 15, y + dy * 15);
    }
    g.stroke();
  }
}

/** Fires (smoke over a red glow), floods (water over the low land), ash land (grey, fading as it greens). */
function drawHazards(g: CanvasRenderingContext2D): void {
  const h = props.hazards;
  if (!h) return;
  const at = (lon: number, lat: number, km: number): [number, number, number] => {
    const [x, y] = toScreen(...merc(lon, lat)), [, y2] = toScreen(...merc(lon, lat + km / 111));
    return [x, y, Math.max(3, Math.abs(y2 - y))];
  };
  g.save();
  for (const a of h.ash) {
    const [x, y, r] = at(a.lon, a.lat, a.km);
    g.fillStyle = `rgba(70, 64, 60, ${0.35 * (1 - a.green)})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  for (const f of h.floods) {
    const [x, y, r] = at(f.lon, f.lat, f.km);
    g.fillStyle = 'rgba(70, 120, 170, 0.35)';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  for (const f of h.fires) {
    const [x, y, r] = at(f.lon, f.lat, f.km);
    const glow = g.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, 'rgba(255, 140, 40, 0.75)');
    glow.addColorStop(0.6, 'rgba(200, 50, 20, 0.45)');
    glow.addColorStop(1, 'rgba(120, 30, 10, 0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(90, 86, 82, 0.45)';
    for (let k = 1; k <= 3; k++) {
      g.beginPath();
      g.ellipse(x + r * 0.3 * k, y - r * 0.45 * k, r * (0.35 + 0.15 * k), r * 0.25, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}

function drawParty(g: CanvasRenderingContext2D): void {
  drawHazards(g);
  drawSigns(g);
  if (props.dest) {
    const [x, y] = toScreen(...merc(props.dest[0], props.dest[1]));
    g.strokeStyle = '#a3261b';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x - 6, y - 6);
    g.lineTo(x + 6, y + 6);
    g.moveTo(x + 6, y - 6);
    g.lineTo(x - 6, y + 6);
    g.stroke();
  }
  // The party: the pennant the city view draws too (game/draw/markers.ts).
  if (props.party) (props.ship ? drawShip : drawPennant)(g, ...toScreen(...merc(props.party[0], props.party[1])));
}

function redraw(): void {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    if (!cv.value) return;
    draw();
    drawParty(cv.value.getContext('2d')!);
    drawCursor(cv.value.getContext('2d')!);
    tellView();
  });
}

/** The view's box in lon/lat, for the overlays the parent fetches. */
let lastBox = '';
function tellView(): void {
  const s = worldPx();
  const toLL = (mx: number, my: number): LL => [mx * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) * 180) / Math.PI];
  const a = toLL(cx - W / 2 / s, cy + H / 2 / s), b = toLL(cx + W / 2 / s, cy - H / 2 / s);
  const lat = toLL(cx, cy)[1];
  const km = (W / s) * 40075 * Math.cos((lat * Math.PI) / 180);
  const box = { west: a[0], south: Math.max(-85, a[1]), east: b[0], north: Math.min(85, b[1]), km };
  const key = `${box.west.toFixed(3)},${box.south.toFixed(3)},${box.east.toFixed(3)},${box.north.toFixed(3)}`;
  if (key === lastBox) return;
  lastBox = key;
  emit('view', box);
}

/** The zoom showing `km` across the view at the current latitude. */
function zoomForKm(km: number): number {
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * cy))) * 180) / Math.PI;
  const worldKm = 40075 * Math.max(0.05, Math.cos((lat * Math.PI) / 180));
  return Math.log2((W * worldKm) / km / TILE);
}

function setLevel(i: number): void {
  const n = props.levels.length;
  if (!n) return;
  const k = Math.max(0, Math.min(n - 1, i));
  // Zooms about the middle of the view, wherever the player has panned it.
  zoom = Math.max(Math.log2(Math.max(W, 1) / TILE), Math.min(maxZ() + 0.5, zoomForKm(props.levels[k])));
  redraw();
}

function resize(): void {
  const b = box.value!, c = cv.value!;
  dpr = window.devicePixelRatio || 1;
  W = b.clientWidth;
  H = b.clientHeight;
  c.width = Math.round(W * dpr);
  c.height = Math.round(H * dpr);
  c.style.width = `${W}px`;
  c.style.height = `${H}px`;
  // Never zoomed out past the whole world.
  zoom = Math.max(zoom, Math.log2(Math.max(W, 1) / TILE));
  redraw();
}

/**
 * A grove's or a pass's layout (worker/place-layout.ts) at its place, once it is drawn large enough to see (its
 * width over 28 pixels): the clearings in pale grass, the paths, the water, and its huts, shrines,
 * altar, well, stones, camp and great tree. Returns whether it was drawn (else a marker is).
 */
function drawGrove(g: CanvasRenderingContext2D, lon: number, lat: number, s: PlaceLayout): boolean {
  const cos = Math.cos((lat * Math.PI) / 180);
  const pt = (q: [number, number]) => toScreen(...merc(lon + q[0] / (111320 * cos), lat + q[1] / 110540));
  const [x0] = pt([-s.w / 2, 0]), [x1] = pt([s.w / 2, 0]);
  const px = x1 - x0;
  if (px < 28) return false;
  const k = px / s.w;
  const line = (l: [number, number][], close: boolean) => {
    l.forEach((q, i) => {
      const [x, y] = pt(q);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    if (close) g.closePath();
  };
  g.beginPath();
  for (const l of s.clearings) line(l, true);
  g.fillStyle = s.pass || s.pools ? 'rgba(196, 188, 170, 0.9)' : 'rgba(176, 196, 120, 0.85)';
  g.fill('evenodd');
  g.lineWidth = 1;
  g.strokeStyle = s.pass ? '#6a6050' : '#3f6a34';
  g.stroke();
  g.beginPath();
  for (const l of s.water) line(l, true);
  g.fillStyle = 'rgba(96, 140, 170, 0.85)';
  g.fill();
  for (const p of s.pools ?? []) {
    g.beginPath();
    for (const l of p.loops) line(l, true);
    g.fillStyle = p.colour;
    g.fill('evenodd');
  }
  g.beginPath();
  for (const l of s.paths) line(l, false);
  g.lineWidth = Math.max(1, 1.4 * k);
  g.strokeStyle = '#a58a5c';
  g.stroke();
  for (const t of s.things) {
    const [x, y] = pt(t.at);
    const w = Math.max(3, t.w * k), h = Math.max(3, t.h * k);
    g.beginPath();
    if (t.kind === 'hut') {
      g.rect(x - w / 2, y - h / 2, w, h);
      g.fillStyle = '#7a5a3a';
    } else if (t.kind === 'tree') {
      g.arc(x, y, Math.max(3, w / 2), 0, Math.PI * 2);
      g.fillStyle = '#2f5a2a';
    } else if (t.kind === 'stone') {
      g.arc(x, y, Math.max(1.5, w * 0.6), 0, Math.PI * 2);
      g.fillStyle = '#9a968a';
    } else if (t.kind === 'camp') {
      g.arc(x, y, 2.5, 0, Math.PI * 2);
      g.fillStyle = '#c8602a';
    } else if (t.kind === 'bridge') {
      g.rect(x - w / 2, y - 1.5, w, 3);
      g.fillStyle = '#8a6a42';
    } else {
      g.rect(x - 2.5, y - 2.5, 5, 5);
      g.fillStyle = t.kind === 'well' ? '#5a7a9a' : '#d9c07a';
    }
    g.fill();
    g.lineWidth = 0.8;
    g.strokeStyle = '#2a2018';
    g.stroke();
  }
  return true;
}

function nearest(px: number, py: number): StartSite | null {
  let best: StartSite | null = null, bd = 14 * 14;
  const lesser = props.area && zoom >= 8 ? props.area.places.filter((p) => (zoom >= 9 && (p.tier === 'village' || p.tier === 'lair' || p.tier === 'grove' || p.tier === 'pass' || p.tier === 'stead')) || (p.tier === 'way' && p.kind !== 'deep road')).map((p) => ({ ...p, population: 0 }) as StartSite) : [];
  for (const s of [...props.starts, ...lesser]) {
    if (props.fog && props.fog(s.lon, s.lat) === 0 && !(s.tier === 'way' && props.knownWay?.(s.id))) continue;
    if (s.tier !== 'city' && zoom < 3.5) continue;
    const [x, y] = toScreen(...merc(s.lon, s.lat));
    const d = (x - px) ** 2 + (y - py) ** 2;
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

// ---- Pointer: drag to pan, wheel to zoom, click to choose ----------------------------------------

let drag: { x: number; y: number; moved: boolean } | null = null;
function down(e: PointerEvent): void {
  drag = { x: e.clientX, y: e.clientY, moved: false };
  cv.value!.setPointerCapture(e.pointerId);
}
function move(e: PointerEvent): void {
  const r = cv.value!.getBoundingClientRect();
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    if (drag.moved) {
      cx = (((cx - dx / worldPx()) % 1) + 1) % 1;
      cy = Math.max(0, Math.min(1, cy - dy / worldPx()));
      drag.x = e.clientX;
      drag.y = e.clientY;
      redraw();
    }
    return;
  }
  const h = nearest(e.clientX - r.left, e.clientY - r.top);
  if (h?.id !== hover.value?.id) {
    hover.value = h;
    redraw();
  }
}
function up(e: PointerEvent): void {
  const r = cv.value!.getBoundingClientRect();
  if (drag && !drag.moved) {
    const px = e.clientX - r.left, py = e.clientY - r.top;
    const sg = signAt(px, py);
    const s = sg ? null : nearest(px, py);
    if (sg) emit('sign', sg);
    else if (s) {
      emit('choose', s.id);
      emit('pick', [s.lon, s.lat]);
    } else {
      const sw = worldPx();
      const mx = cx + (px - W / 2) / sw, my = cy + (py - H / 2) / sw;
      emit('pick', [(((mx % 1) + 1) % 1) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) * 180) / Math.PI]);
    }
  }
  drag = null;
}
function zoomAt(f: number, px = W / 2, py = H / 2): void {
  if (props.levels.length) {
    emit('level', Math.max(0, Math.min(props.levels.length - 1, props.level + (f > 0 ? -1 : 1))));
    return;
  }
  const before = [cx + (px - W / 2) / worldPx(), cy + (py - H / 2) / worldPx()];
  zoom = Math.max(Math.max(MIN_Z, Math.log2(W / TILE)), Math.min(maxZ() + 0.5, zoom + f));
  cx = before[0] - (px - W / 2) / worldPx();
  cy = Math.max(0, Math.min(1, before[1] - (py - H / 2) / worldPx()));
  redraw();
}
function wheel(e: WheelEvent): void {
  e.preventDefault();
  const r = cv.value!.getBoundingClientRect();
  zoomAt(-Math.sign(e.deltaY) * 0.5, e.clientX - r.left, e.clientY - r.top);
}

/** Brings a place into view (when chosen from the list). */
function show(id: string): void {
  const s = props.starts.find((x) => x.id === id);
  if (!s) return;
  const [x, y] = toScreen(...merc(s.lon, s.lat));
  if (x > 60 && y > 60 && x < W - 60 && y < H - 60) return;
  [cx, cy] = merc(s.lon, s.lat);
  zoom = Math.max(zoom, 4);
  redraw();
}

watch(() => props.chosen, (id) => {
  show(id);
  redraw();
});
watch(() => [props.layer, props.deep, props.starts], () => redraw());
watch(() => props.level, (i) => setLevel(i));
watch(() => [props.route, props.dest, props.area, props.fogVersion, props.plans, props.signs, props.sign, props.hazards], () => redraw());
// While travelling, the view follows the party when it walks near the edge; otherwise the view
// stays where the player has panned it.
watch(() => props.party, (p, old) => {
  const moved = !!p && (!old || p[0] !== old[0] || p[1] !== old[1]);
  if (p && moved && props.follow && props.levels.length) {
    const [x, y] = toScreen(...merc(p[0], p[1]));
    if (x < W * 0.2 || y < H * 0.2 || x > W * 0.8 || y > H * 0.8) [cx, cy] = merc(p[0], p[1]);
  }
  redraw();
});

// The keyboard's cursor: kept within the view (the view moves when it nears an edge), and what is
// under it shown as hovering would.
watch(() => props.cursor, (c) => {
  if (c) {
    const [x, y] = toScreen(...merc(c[0], c[1]));
    const mx = W * 0.12, my = H * 0.12;
    if (x < mx || y < my || x > W - mx || y > H - my) {
      const s = worldPx();
      if (x < mx) cx -= (mx - x) / s;
      if (x > W - mx) cx += (x - (W - mx)) / s;
      if (y < my) cy -= (my - y) / s;
      if (y > H - my) cy += (y - (H - my)) / s;
      cx = ((cx % 1) + 1) % 1;
      cy = Math.max(0, Math.min(1, cy));
    }
    const [sx, sy] = toScreen(...merc(c[0], c[1]));
    hover.value = signAt(sx, sy) ? null : nearest(sx, sy);
  } else hover.value = null;
  redraw();
});

/** A point so many screen pixels from another (for moving the keyboard's cursor). */
function offsetLL(ll: LL, dx: number, dy: number): LL {
  const s = worldPx(), [mx, my] = merc(ll[0], ll[1]);
  const x = mx + dx / s, y = Math.max(0.001, Math.min(0.999, my + dy / s));
  return [(((x % 1) + 1) % 1) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI];
}

/** What is under a point, as a click there would find it: a sign (its id), or a place. */
function whatAt(ll: LL): { sign: string | null; site: StartSite | null } {
  const [x, y] = toScreen(...merc(ll[0], ll[1]));
  const sign = signAt(x, y);
  return { sign, site: sign ? null : nearest(x, y) };
}

/** Brings a point into the view (a place chosen from a list), if it is not already well inside it. */
function showLL(ll: LL): void {
  const [x, y] = toScreen(...merc(ll[0], ll[1]));
  if (x > W * 0.15 && y > H * 0.15 && x < W * 0.85 && y < H * 0.85) return;
  [cx, cy] = merc(ll[0], ll[1]);
  redraw();
}

/** Brings the party back to the middle of the view. */
function centreOnParty(): void {
  if (!props.party) return;
  [cx, cy] = merc(props.party[0], props.party[1]);
  redraw();
}

const ro = new ResizeObserver(resize);
onMounted(() => {
  ro.observe(box.value!);
  resize();
  const first = props.party ?? props.centre;
  if (first && props.levels.length) {
    [cx, cy] = merc(first[0], first[1]);
    setLevel(props.level);
    return;
  }
  // The whole world first, turned so the proposed starting place is in the middle.
  const s = props.starts.find((x) => x.id === props.chosen);
  if (s) cx = merc(s.lon, s.lat)[0];
  cy = 0.5;
  zoom = Math.max(MIN_Z, Math.log2(Math.max(W, 1) / TILE));
  redraw();
});
onBeforeUnmount(() => {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  ro.disconnect();
  for (const v of cache.values()) if (v !== 'pending') v.close();
});

defineExpose({ zoomIn: () => zoomAt(1), zoomOut: () => zoomAt(-1), centreOnParty, offsetLL, whatAt, showLL });
</script>

<template>
  <div ref="box" class="worldview">
    <canvas ref="cv" @pointerdown="down" @pointermove="move" @pointerup="up" @wheel="wheel" />
    <div v-if="hover" class="tip">
      <b>{{ hover.name }}</b>, {{ hover.tier === 'lair' ? 'a place of ill repute' : hover.tier === 'grove' ? groveNote((hover as { kind?: string }).kind) : hover.tier === 'pass' ? 'a pass over the mountains' : hover.tier === 'stead' ? 'a homestead' : hover.tier === 'way' ? 'a way down into the deep' : keepNote(hover.id, (hover as { kind?: string }).kind) ?? `a ${hover.tier}` }}<template v-if="hover.population"> of {{ hover.population.toLocaleString() }}</template>
      <span v-if="hover.realm"><br />{{ hover.realm }}</span>
    </div>
    <div class="zoom">
      <button @click="zoomAt(1)">+</button>
      <button @click="zoomAt(-1)">-</button>
    </div>
  </div>
</template>
