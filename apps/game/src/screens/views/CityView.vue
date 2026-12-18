<script setup lang="ts">
import { cap } from '../../util';
/**
 * The city view: the places of note by kind on the left (the arrows choose one, letters find one
 * by name, Enter goes there), and the illustrated plan to pan (drag) and zoom (wheel) filling the
 * rest, with the town's name over it, its quarters lettered, its places and ways below marked, and
 * the walk under way drawn along the streets; a bar at its foot while walking. A place's scene
 * opens over the plan on arriving (screens/scene.ts).
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import NeedsPanel from '../../components/NeedsPanel.vue';
import type { CityScreen } from '../city';
import { HALL_KIND_NAMES, KIND_NAMES, KIND_ORDER } from '../places';
import type { SitePlace } from '../../worker/protocol';
import { PACES } from '../stroll';
import { drawPennant } from '../../game/draw/markers';
import CityFrame from '../../components/CityFrame.vue';
import { armsImage } from '../../app/heraldry';
import CityBanner from '../../components/CityBanner.vue';

const props = defineProps<{ screen: CityScreen }>();
const screen = props.screen;
const ui = screen.state;
const site = screen.site;

const box = ref<HTMLDivElement>();
const cv = ref<HTMLCanvasElement>();
let W = 0, H = 0, dpr = 1;
/** View: the image point at the centre, and screen pixels per image pixel. */
let vx = 0, vy = 0, scale = 1;

// Each kind's places nearest first, by the minutes on foot (from play, 18 December 2026); sorted again
// on arriving somewhere or setting out, not on every step of the walk.
const groups = computed(() => (void ui.known, void ui.at, void ui.walking, KIND_ORDER.map((k) => ({ kind: k, name: (site.halls ? HALL_KIND_NAMES[k] : undefined) ?? KIND_NAMES[k], list: screen.allPlaces().filter((p) => p.kind === k).map((p) => ({ p, m: screen.minutesExact(p) })).sort((a, b) => a.m - b.m).map((x) => x.p) })).filter((g) => g.list.length)));
// The keys go through the list in the order it is shown.
screen.listed = () => groups.value.flatMap((g) => g.list);
const here = computed(() => screen.place(ui.at));
const goal = computed(() => screen.place(ui.walking));
const chosen = computed(() => screen.place(ui.selected));
const listEl = ref<HTMLElement | null>(null);

const COLOUR: Record<SitePlace['kind'], string> = {
  gate: '#7a2f22', market: '#c9902f', inn: '#8a5a2b', tavern: '#8a5a2b', temple: '#4f5f8a', keep: '#3f3126', civic: '#5f5040',
  guild: '#6a4a7a', shop: '#4f6a3a', dock: '#2f6a7a', district: '#806040', home: '#2f5f9a', den: '#8a3a5a',
};
const LETTER: Record<SitePlace['kind'], string> = { gate: 'G', market: 'M', inn: 'I', tavern: 'T', temple: '+', keep: 'K', civic: 'H', guild: 'g', shop: 's', dock: 'D', district: 'Q', home: 'P', den: 'd' };

function imgPt(lon: number, lat: number): [number, number] {
  const im = screen.image.value!;
  const w = im.bitmap.width, h = im.bitmap.height;
  return [((lon - im.west) / (im.east - im.west)) * w, ((im.north - lat) / (im.north - im.south)) * h];
}
const toScreen = (ix: number, iy: number): [number, number] => [W / 2 + (ix - vx) * scale, H / 2 + (iy - vy) * scale];

function fit(): void {
  const im = screen.image.value;
  if (!im) return;
  scale = Math.min(W / im.bitmap.width, H / im.bitmap.height) * 1.6;
  const at = here.value;
  [vx, vy] = at ? imgPt(at.lon, at.lat) : [im.bitmap.width / 2, im.bitmap.height / 2];
}

/**
 * The party's marker (docs/backlog.md, I3; game/draw/markers.ts, the same on the travel map): a pennant on
 * a pole over a gold token, drawn above the places and their names. Standing at a place, it stands
 * just beside the place's own mark.
 */
function drawParty(g: CanvasRenderingContext2D): void {
  const p = ui.pos ?? here.value;
  if (!p) return;
  let [x, y] = toScreen(...imgPt(p.lon, p.lat));
  if (!ui.pos) {
    x += 12;
    y += 9;
  }
  drawPennant(g, x, y);
}

/** The way being walked: a dashed line along the streets from the marker to the place. */
function drawWay(g: CanvasRenderingContext2D): void {
  const way = screen.wayAhead();
  if (!ui.pos || way.length < 2) return;
  g.setLineDash([6, 5]);
  g.lineWidth = 2.5;
  g.strokeStyle = 'rgba(42, 32, 24, 0.75)';
  g.beginPath();
  way.forEach((p, i) => {
    const [x, y] = toScreen(...imgPt(p.lon, p.lat));
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  });
  g.stroke();
  g.setLineDash([]);
}

/**
 * The quarters' names, lettered wide across the plan as the atlas letters its districts (from
 * play, 29 November 2026): spaced capitals, with a pale edge so they read over the roofs.
 */
function drawQuarters(g: CanvasRenderingContext2D): void {
  if (site.quarters.length < 2 || scale < 0.35) return;
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const size = Math.round(Math.max(13, Math.min(22, 12 + scale * 5)));
  g.font = `italic ${size}px 'IM Fell English SC', 'Iowan Old Style', Georgia, serif`;
  for (const q of site.quarters) {
    const [x, y] = toScreen(...imgPt(q.lon, q.lat));
    if (x < -200 || y < -40 || x > W + 200 || y > H + 40) continue;
    const text = q.name.toUpperCase().split('').join('\u2009');
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(243,234,210,0.85)';
    g.strokeText(text, x, y);
    g.fillStyle = 'rgba(92, 58, 38, 0.92)';
    g.fillText(text, x, y);
  }
  g.restore();
}

/** The ways below the town (sewer grates, catacomb stairs): a grate drawn small, named close in. */
function drawWaysDown(g: CanvasRenderingContext2D): void {
  for (const w of site.waysDown ?? []) {
    const [x, y] = toScreen(...imgPt(w.lon, w.lat));
    if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
    g.save();
    g.fillStyle = w.kind === 'sewer' ? '#4a4f55' : '#5a4a3a';
    g.strokeStyle = '#f3ead2';
    g.lineWidth = 1.5;
    g.fillRect(x - 6, y - 6, 12, 12);
    g.strokeRect(x - 6, y - 6, 12, 12);
    g.strokeStyle = '#c9c2b0';
    g.lineWidth = 1.2;
    g.beginPath();
    for (const d of [-3, 0, 3]) {
      g.moveTo(x + d, y - 5);
      g.lineTo(x + d, y + 5);
    }
    g.stroke();
    if (scale > 1.2) {
      g.font = `11px 'Iowan Old Style', Georgia, serif`;
      g.textAlign = 'center';
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(243,234,210,0.9)';
      const label = w.kind === 'sewer' ? 'a way down to the sewers' : 'the catacombs';
      g.strokeText(label, x, y + 16);
      g.fillStyle = '#2a2018';
      g.fillText(label, x, y + 16);
    }
    g.restore();
  }
}

function draw(): void {
  const c = cv.value, im = screen.image.value;
  if (!c) return;
  const g = c.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Below the land (a city of the deep, or halls), the rock beyond the plan is dark, not parchment.
  g.fillStyle = site.halls || site.id.startsWith('deeptown') ? '#16131b' : '#e9e0c6';
  g.fillRect(0, 0, W, H);
  if (!im) return;
  const [x0, y0] = toScreen(0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(im.bitmap, x0, y0, im.bitmap.width * scale, im.bitmap.height * scale);
  drawQuarters(g);
  drawWaysDown(g);
  drawWay(g);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // Where people known of live: a ring of doubt round what was only described.
  for (const k of screen.known()) {
    if (!k.fuzzM) continue;
    const [x, y] = toScreen(...imgPt(k.lon, k.lat));
    const edge = toScreen(...imgPt(k.lon + k.fuzzM / (111320 * Math.cos((k.lat * Math.PI) / 180)), k.lat));
    g.beginPath();
    g.setLineDash([5, 4]);
    g.arc(x, y, Math.max(8, Math.abs(edge[0] - x)), 0, Math.PI * 2);
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(47,95,154,0.85)';
    g.stroke();
    g.setLineDash([]);
  }
  for (const p of screen.allPlaces()) {
    const [x, y] = toScreen(...imgPt(p.lon, p.lat));
    if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
    const on = p.id === ui.selected, at = p.id === ui.at;
    const r = at ? 11 : on ? 10 : 8;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = COLOUR[p.kind];
    g.fill();
    g.lineWidth = at || on ? 3 : 1.5;
    g.strokeStyle = at ? '#e0b25c' : on ? '#ffffff' : '#f3ead2';
    g.stroke();
    g.fillStyle = '#f3ead2';
    g.font = `bold 11px Georgia, serif`;
    g.fillText(LETTER[p.kind], x, y + 0.5);
    if (on || at || scale > 1.4) {
      g.font = `${on || at ? 'bold ' : ''}12px 'Iowan Old Style', Georgia, serif`;
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(243,234,210,0.92)';
      g.strokeText(p.name, x, y - r - 9);
      g.fillStyle = '#2a2018';
      g.fillText(p.name, x, y - r - 9);
    }
  }
  drawParty(g);
}

let frame = 0;
const redraw = () => {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    draw();
  });
};

function resize(): void {
  const b = box.value, c = cv.value;
  if (!b || !c) return;
  dpr = window.devicePixelRatio || 1;
  W = b.clientWidth;
  H = b.clientHeight;
  c.width = Math.round(W * dpr);
  c.height = Math.round(H * dpr);
  c.style.width = `${W}px`;
  c.style.height = `${H}px`;
  redraw();
}

// Dragging pans; a click without a drag chooses the nearest place.
let drag: { x: number; y: number; moved: boolean } | null = null;
function down(e: PointerEvent): void {
  drag = { x: e.clientX, y: e.clientY, moved: false };
  cv.value?.setPointerCapture(e.pointerId);
}
function move(e: PointerEvent): void {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
  vx -= dx / scale;
  vy -= dy / scale;
  drag.x = e.clientX;
  drag.y = e.clientY;
  redraw();
}
function up(e: PointerEvent): void {
  const d = drag;
  drag = null;
  if (!d || d.moved || !screen.image.value) return;
  const r = cv.value!.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  let best: SitePlace | null = null, bd = 18 * 18;
  for (const p of site.places) {
    const [x, y] = toScreen(...imgPt(p.lon, p.lat));
    const dd = (x - mx) ** 2 + (y - my) ** 2;
    if (dd < bd) {
      bd = dd;
      best = p;
    }
  }
  if (best) screen.select(best.id);
}
function wheel(e: WheelEvent): void {
  e.preventDefault();
  scale = Math.max(0.15, Math.min(6, scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
  redraw();
}

function centreOn(p: SitePlace | undefined): void {
  if (!p || !screen.image.value) return;
  [vx, vy] = imgPt(p.lon, p.lat);
  redraw();
}
function choose(p: SitePlace): void {
  screen.select(p.id);
  centreOn(p);
}

const ro = new ResizeObserver(() => resize());
onMounted(() => {
  ro.observe(box.value!);
  resize();
  if (screen.image.value) fit();
});
onBeforeUnmount(() => {
  ro.disconnect();
  if (frame) cancelAnimationFrame(frame);
});
watch(screen.image, () => {
  fit();
  redraw();
});
watch(() => [ui.selected, ui.at, ui.known], () => redraw());
// The place chosen by the keys: kept in sight in the list, and on the plan.
watch(() => ui.selected, (id) => {
  const el = listEl.value?.querySelector(`[data-id="${CSS.escape(id)}"]`);
  (el as HTMLElement | null)?.scrollIntoView({ block: 'nearest' });
  const p = screen.place(id);
  if (p && screen.image.value) {
    const [x, y] = toScreen(...imgPt(p.lon, p.lat));
    if (x < W * 0.1 || x > W * 0.9 || y < H * 0.1 || y > H * 0.9) centreOn(p);
  }
});
// The marker on the way: kept in view as it walks.
watch(() => ui.pos, (p) => {
  if (p && screen.image.value) {
    const [x, y] = toScreen(...imgPt(p.lon, p.lat));
    if (x < W * 0.12 || x > W * 0.88 || y < H * 0.12 || y > H * 0.88) [vx, vy] = imgPt(p.lon, p.lat);
  }
  redraw();
});
</script>

<template>
  <div class="city">
    <aside class="city-panel">
      <NeedsPanel :session="screen.play.session" />
      <div class="dim">{{ site.kindName ?? cap(site.tier) }} of {{ site.population.toLocaleString() }}<span v-if="site.walls">, walled</span></div>
      <section v-if="here && !ui.walking" class="city-here">
        <div class="cc-label">You are at</div>
        <p><b>{{ here.name }}</b><span v-if="here.quarter" class="dim">, {{ here.quarter }}</span></p>
        <button class="primary" @click="screen.openScene()">What is to be had here <kbd>Enter</kbd></button>
      </section>
      <section v-if="chosen && chosen.id !== ui.at && chosen.id !== ui.walking" class="city-chosen">
        <div class="cc-label">Chosen</div>
        <p><b>{{ chosen.name }}</b><span v-if="chosen.quarter" class="dim">, {{ chosen.quarter }}</span></p>
        <p class="dim">{{ chosen.about }} About {{ screen.minutesTo(chosen) }} minutes on foot.</p>
        <div class="row"><button class="primary" @click="screen.go(chosen.id)">Go there <kbd>Enter</kbd></button><button @click="centreOn(chosen)">Show on the plan</button></div>
      </section>
      <div ref="listEl" class="city-list">
        <div v-for="g in groups" :key="g.kind">
          <div class="cc-label">{{ g.name }}</div>
          <div v-for="p in g.list" :key="p.id" :data-id="p.id" class="city-place" :class="{ on: p.id === ui.selected, at: p.id === ui.at }" @click="choose(p)" @dblclick="p.id === ui.at && !ui.walking ? screen.openScene() : screen.go(p.id)">
            <span>{{ p.name }}</span><span class="dim">{{ p.id === ui.at && !ui.walking ? 'here' : `${screen.minutesTo(p)} min` }}</span>
          </div>
        </div>
      </div>
      <p class="dim keys">Arrows choose; letters find by name<template v-if="ui.find"> ("{{ ui.find }}")</template>; Enter goes, or opens the place you are at.</p>
      <div class="row city-foot">
        <button title="Put the view aside and go on foot from where you stand" @click="screen.onFoot()">On foot from here <kbd>Esc</kbd></button>
        <button v-if="!site.id.startsWith('deeptown') && !site.id.endsWith('~halls')" title="Back to the travel map from where you stand" @click="screen.toTravelMap()">Travel map</button>
        <button title="Walk to the nearest gate and leave" @click="screen.leaveTown()">Leave {{ site.name }} by a gate</button>
      </div>
    </aside>
    <div ref="box" class="city-map">
      <canvas ref="cv" @pointerdown="down" @pointermove="move" @pointerup="up" @wheel="wheel" />
      <CityFrame :show="!ui.loading" />
      <CityBanner v-if="!ui.arrival.length" class="city-banner" :name="site.name" :arms="site.arms ? armsImage(site.arms, 112, `site:${site.id}`) : null" :small="site.tier === 'village' || site.tier === 'hamlet'" />
      <div v-if="ui.loading" class="city-wait">Drawing {{ site.name }}...</div>
      <div v-if="goal" class="city-walk">
        <span>Walking to <b>{{ goal.name }}</b>{{ screen.minutesTo(goal) >= 1 ? `, about ${screen.minutesTo(goal)} min more` : ', close by now' }}</span>
        <span class="grow" />
        <span class="dim">Pace</span>
        <button v-for="p in PACES" :key="p.id" :class="{ primary: ui.pace === p.id }" @click="screen.setPace(p.id)">{{ p.label }}</button>
        <button @click="screen.stop()">Stop <kbd>Esc</kbd></button>
        <button @click="screen.hurry()">Hurry on <kbd>Space</kbd></button>
      </div>
      <div v-if="ui.arrival.length" class="city-arrive">
        <h3>{{ site.name }}</h3>
        <p v-for="(l, i) in ui.arrival" :key="i">{{ l }}</p>
        <div class="row"><button class="primary" @click="screen.dismiss()">Go on into {{ site.name }} <kbd>Enter</kbd></button></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.city { position: fixed; inset: 0; display: grid; grid-template-columns: 320px 1fr; }
.city-map { position: relative; overflow: hidden; min-width: 0; }
.city-map canvas { display: block; cursor: grab; touch-action: none; }
.city-banner { position: absolute; top: 14px; left: 50%; transform: translateX(-50%); z-index: 2; }
.city-wait { position: absolute; left: 16px; top: 16px; background: rgba(21, 25, 34, 0.9); border: 1px solid var(--line); border-radius: 6px; padding: 6px 10px; }
.city-panel { background: var(--panel); border-right: 1px solid var(--line); padding: 14px; display: flex; flex-direction: column; gap: 8px; overflow: hidden; }
.city-panel kbd, .city-walk kbd { font: inherit; font-size: 0.78em; color: var(--dim); background: var(--bg); border: 1px solid var(--line); border-radius: 4px; padding: 0 5px; margin-left: 4px; }
.city-panel button.primary kbd { color: #1a1408; background: transparent; border-color: rgba(26, 20, 8, 0.35); }
.city-panel .keys { font-size: 0.82em; margin: 0; }
.city-walk { position: absolute; left: 12px; right: 12px; bottom: 12px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; background: rgba(21, 25, 34, 0.94); border: 1px solid var(--line); border-radius: 8px; padding: 8px 12px; z-index: 2; }
.city-walk button { padding: 3px 9px; }
.city-walk .grow { flex: 1; }
.city-panel h2 { margin: 0; font-weight: 500; color: var(--accent); }
.city-panel p { margin: 2px 0; }
.cc-label { color: var(--dim); font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 6px; }
.city-here, .city-chosen { border-top: 1px solid var(--line); padding-top: 6px; }
.city-list { flex: 1; overflow: auto; border-top: 1px solid var(--line); padding-top: 4px; min-height: 80px; }
.city-place { display: flex; justify-content: space-between; gap: 8px; padding: 3px 6px; border-radius: 4px; cursor: pointer; font-size: 0.94em; }
.city-place:hover { background: #222836; }
.city-place.on { background: #2b2618; }
.city-place.at span:first-child { color: var(--accent); }
.city-arrive { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(520px, calc(100% - 32px)); max-height: calc(100% - 32px); overflow: auto; background: rgba(21, 25, 34, 0.96); border: 1px solid var(--line); border-radius: 8px; padding: 16px 18px; box-shadow: 0 8px 30px rgba(0, 0, 0, 0.45); }
.city-arrive h3 { margin: 0 0 8px; font-weight: 500; color: var(--accent); }
.city-arrive p { margin: 4px 0; line-height: 1.4; }
.city-arrive .row { margin-top: 12px; }
.city-foot { border-top: 1px solid var(--line); padding-top: 8px; }
@media (max-width: 900px) {
  .city { grid-template-columns: 1fr; grid-template-rows: 1fr 55vh; }
  .city-panel { border-right: none; border-top: 1px solid var(--line); order: 2; }
}
</style>
