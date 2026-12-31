<script setup lang="ts">
/**
 * The travel map: the world around the party at three fixed scales, with roads, places and the
 * route; choose a destination, travel with the clock running, stop, or go back on foot.
 *
 * Everything can be done from the keyboard (from play, 28 November 2026): G opens a list of places
 * to go to (the work in hand, camps, traps, signs of game, settlements and lairs; typed letters
 * filter it), X a cursor moved over the map by the arrows (Shift farther), which names what lies
 * under it; Enter sets the route there. Every control of the bar has its key, shown beside it.
 */
import type { TraceMark } from '../game/events/traces';
import type { Survey } from '../game/travel/survey';
import { background } from '../app/errors';
import { cap } from '../util';
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import WorldView from './WorldView.vue';
import CityBanner from './CityBanner.vue';
import { SPEEDS, type LL, type Travel } from '../game/travel/travel';
import { carriesWater, cursorWords, distWords, GO_KIND_WORDS, goList, journeyWords, keepNote, moveIn, type GoEntry, type GoMark } from '../game/travel/travel-ui';
import { TILE_M } from '@worldforge/core/local/chunk';
import type { PlanImage, StartSite, TravelArea, ViewLayer } from '../worker/protocol';
import type { Actor } from '../actors/actor';
import { Inventory } from '../actors/items/inventory';
import { swimChance, whyNoRaft } from '../rules/crossing';
import { Needs } from '../actors/needs';
import type { Hunting } from '../game/field/hunt';
import type { Herbs } from '../game/field/herbs';
import type { CampsAway } from '../game/camping/away';
import type { Wayfaring } from '../game/travel/wayfaring';

const props = defineProps<{
  travel: Travel;
  starts: StartSite[];
  /** The region the party is in, where its name is known (game/travel/regions.ts): the map's title. */
  region?: string | null;
  /** How dark it is (0 day to 1 night), to dim the map. */
  dark?: number;
  requestTile: (z: number, x: number, y: number, layer: ViewLayer) => Promise<ImageBitmap | null>;
  requestArea: (box: { west: number; south: number; east: number; north: number }, fine: boolean) => Promise<TravelArea>;
  survey?: Survey;
  requestPlan: (id: string, o: { mpp: number; radius: number; illustrated: boolean; lon?: number; lat?: number }) => Promise<PlanImage | null>;
  /** The wanderer (what they carry decides whether a raft can be built). */
  player?: Actor | null;
  /** Hunting: signs of game found, Hunt, taking up a trail (game/field/hunt.ts). */
  hunt?: Hunting | null;
  /** Herbs: an hour's search of the country about (game/field/herbs.ts; fieldcraft.md, Stage 7). */
  herbs?: Herbs | null;
  /** The camps left standing (game/camping/away.ts). */
  camps?: CampsAway | null;
  /** Following a road (W: game/travel/wayfaring.ts). */
  wayfaring?: Wayfaring | null;
  /** The marks of the wanderer's magic (docs/design/magic.md, Stage M17): circles, the second body, familiars on their way. */
  magicMarks?: () => { id: string; name: string; note: string; lon: number; lat: number }[];
  /** Fires burning (game/weather/fires.ts: from play, 21 December 2026). */
  /** What events have left, and villages burnt (game/events/traces.ts). */
  leftMarks?: () => TraceMark[];
  fireMarks?: () => { id: string; name: string; note: string; lon: number; lat: number }[];
  /** The places of the work in hand (game/quests.ts, destinations), for the list of places. */
  destinations?: () => { id: string; name: string; note: string; lon: number; lat: number }[];
  /** Whether a way down into the deep is known without being seen (heard of, or known from the life led: game/deep/deep.ts). */
  knownWay?: (id: string) => boolean;
  /** Whether the party is at sea on a voyage (game/water/voyages.ts). */
  atSea?: () => boolean;
  /** With a caravan by land (not a ship): no ship drawn. */
  byLand?: () => boolean;
  /** Floods and forest fires afar (game/weather/hazards.ts). */
  hazards?: () => { fires: { lon: number; lat: number; km: number }[]; floods: { lon: number; lat: number; km: number }[]; ash: { lon: number; lat: number; km: number; green: number }[] };
}>();
/** The journey (game/travel/travel.ts): the game's own object, driven from here, not data a parent view owns. */
const journey = props.travel;
const emit = defineEmits<{ zoomIn: []; camp: []; change: []; foldLog: [] }>();

/** The three scales: country, realm, world (km across the view). */
const LEVELS = [10, 200, 40000];
const LEVEL_NAMES = ['Country', 'Realm', 'World'];
const ROUTE_MODES: Travel['routeMode'][] = ['fastest', 'direct', 'roads'];
const level = ref(0);
const mapRef = ref<InstanceType<typeof WorldView> | null>(null);
const layer = ref<ViewLayer>('fantasy');
/** The map's looks, as the bar names them (the fantasy style is the plain map here). */
const LAYERS: [ViewLayer, string][] = [['fantasy', 'Map'], ['terrain', 'Terrain'], ['biomes', 'Biomes']];
const area = shallowRef<TravelArea | null>(null);
/** Settlements' plans drawn close in (Country scale), once discovered. */
const plans = shallowRef<PlanImage[]>([]);
const asked = new Set<string>();

function loadPlans(a: TravelArea): void {
  // Those of settlements no longer about are let go (asked for again if the wanderer comes back).
  const here = new Set(a.places.map((p) => p.id));
  for (const id of asked) if (!here.has(id)) asked.delete(id);
  if (plans.value.some((p) => !here.has(p.id))) plans.value = plans.value.filter((p) => here.has(p.id));
  for (const p of a.places) {
    if (!p.radiusM || p.tier === 'lair' || asked.has(p.id) || fog(p.lon, p.lat) === 0) continue;
    asked.add(p.id);
    background(props.requestPlan(p.id, { mpp: p.tier === 'village' ? 2 : 4, radius: p.radiusM * 1.05, illustrated: false, lon: p.lon, lat: p.lat }).then((img) => {
      if (img && asked.has(p.id)) plans.value = [...plans.value.filter((x) => x.id !== img.id), img];
    }), 'the travel map');
  }
}
/** Bumped whenever the journey changes, so the view recomputes. */
const tick = ref(0);
journey.onChange = () => {
  tick.value++;
  emit('change');
};

const party = computed<LL>(() => (tick.value, journey.party()));
const route = computed<LL[]>(() => (tick.value, journey.ahead()));
/** At the bank of a deep river (backlog T3), and why a raft cannot be built there, if not. */
const atRiver = computed(() => (tick.value, journey.atRiver));
/** Signs of game marked, and the one chosen (game/field/hunt.ts). */
const traps = computed(() => (tick.value, props.hunt?.trapSites() ?? []));
const campSites = computed(() => (tick.value, props.camps?.sites() ?? []));
const left = computed(() => (tick.value, props.leftMarks?.() ?? []));
const signs = computed(() => (tick.value, [
  ...(props.hunt?.live().map((x) => ({ id: x.id, lon: x.lon, lat: x.lat, kind: 'game' as const })) ?? []),
  ...traps.value.map((t) => ({ id: t.id, lon: t.lon, lat: t.lat, kind: 'trap' as const })),
  ...campSites.value.map((c) => ({ id: c.id, lon: c.lon, lat: c.lat, kind: 'camp' as const, state: c.fire })),
  ...(props.magicMarks?.() ?? []).map((m) => ({ id: m.id, lon: m.lon, lat: m.lat, kind: 'magic' as const })),
  ...left.value.map((m) => ({ id: m.id, lon: m.lon, lat: m.lat, kind: 'left' as const, icon: m.icon })),
  ...(props.fireMarks?.() ?? []).map((m) => ({ id: m.id, lon: m.lon, lat: m.lat, kind: 'fire' as const })),
]));
/** What was left of an event, chosen on the map. */
const leftSite = computed(() => left.value.find((x) => x.id === signId.value) ?? null);
function goToLeft(): void {
  const x = leftSite.value;
  signId.value = '';
  if (x) background(journey.setDest([x.lon, x.lat], x.name), 'the travel map');
}
/** The camp chosen on the map, if any. */
const campSite = computed(() => campSites.value.find((c) => c.id === signId.value) ?? null);
function goToCamp(): void {
  if (props.camps && campSite.value) props.camps.goTo(campSite.value);
  signId.value = '';
  tick.value++;
}
const signId = ref('');
const sign = computed(() => (tick.value, props.hunt?.live().find((x) => x.id === signId.value) ?? null));
/** The site of snares chosen on the map, if any. */
const trap = computed(() => traps.value.find((t) => t.id === signId.value) ?? null);
function goToTraps(): void {
  if (props.hunt && trap.value) props.hunt.goToTraps(trap.value);
  signId.value = '';
  tick.value++;
}
function searchHerbs(): void {
  if (props.herbs) background(props.herbs.searchTravel(), 'the search for herbs');
}
function search(): void {
  if (props.hunt) background(props.hunt.search(), 'the hunt');
}
function takeUp(): void {
  if (props.hunt && sign.value) props.hunt.takeUp(sign.value);
  tick.value++;
}
// Swimming a river: the chance of keeping afloat, and a second click asked for where it is poor (docs/design/water.md, W1).
const swimOdds = computed(() => {
  void tick.value;
  const a = props.player;
  if (!a) return 100;
  return swimChance(a, { load: a.get(Inventory)?.loadInfo().slow ?? 1, airC: a.get(Needs)?.d.airC ?? 15, river: true });
});
const swimAsked = ref(false);
function swim(): void {
  if (swimOdds.value < 50 && !swimAsked.value) {
    swimAsked.value = true;
    return;
  }
  swimAsked.value = false;
  journey.cross('swim');
  tick.value++;
}
const noRaft = computed(() => {
  void tick.value;
  const st = journey.steps[journey.i], a = props.player;
  return st && a ? whyNoRaft(a, st.biome) : null;
});
const dest = computed<LL | null>(() => (tick.value, journey.dest));
const status = computed(() => {
  void tick.value;
  const t = journey;
  if (t.planning) return 'Finding the way...';
  if (!t.dest) return 'Choose where to go: W to follow the road, G for a list of places, X to point on the map, or click it.';
  if (!t.steps.length) return 'No way found.';
  const o = t.outlook();
  if (!o) return `${t.destName || 'Destination'}: you are there.`;
  const w = journeyWords(o, t.game.time, water(), o.swims ? Math.round(swimOdds.value) : undefined);
  return `${t.destName || 'Destination'}: ${w.far}, ${w.when}${w.notes.length ? `; ${w.notes.join('; ')}` : ''}.`;
});
/** Water carried for the road. */
const water = () => carriesWater(props.player?.get(Inventory)?.d.items ?? []);
const running = computed(() => (tick.value, journey.running));
/** At sea on a voyage (game/water/voyages.ts): the party drawn as a ship, the view following it. */
const atSea = computed(() => (tick.value, !!props.atSea?.()));
const byLand = computed(() => (tick.value, !!props.byLand?.()));
const hazardMarks = computed(() => (tick.value, props.hazards?.() ?? null));

/** Surveying as they go (game/travel/survey.ts), and why not. */
const surveying = computed(() => (tick.value, !!props.survey?.on));
const surveyWhy = computed(() => (tick.value, props.survey?.whyNot() ?? null));

/** Clouds over what has not been discovered; dimmed what is out of sight. */
function fog(lon: number, lat: number): number {
  const g = journey.game;
  const p = journey.frame.fromLL(lon, lat);
  const tx = Math.floor(p[0] / TILE_M), ty = Math.floor(-p[1] / TILE_M);
  if (!g.discovery.known(tx, ty)) return 0;
  const dx = (tx - g.px) * TILE_M, dy = (ty - g.py) * TILE_M;
  const r = journey.sightM;
  return dx * dx + dy * dy <= r * r ? 2 : 1;
}
/**
 * A road is seen further than the land about it (docs/backlog.md, W8): within half again the
 * sight, and at least 1.5 km, of the party, even where the land is not yet discovered.
 */
function roadSeen(lon: number, lat: number): boolean {
  const g = journey.game;
  const p = journey.frame.fromLL(lon, lat);
  const dx = p[0] / TILE_M - g.px - 0.5, dy = -p[1] / TILE_M - g.py - 0.5;
  const r = Math.max(1500, journey.sightM * 1.5) / TILE_M;
  return dx * dx + dy * dy <= r * r;
}
const fogVersion = computed(() => (tick.value, journey.game.discovery.version * 100000 + journey.game.px + journey.game.py));

let areaKey = '';
async function onView(box: { west: number; south: number; east: number; north: number; km: number }): Promise<void> {
  // Ask for a little more than the view, and only when it has moved enough to matter.
  const fine = box.km <= 40;
  const pad = (box.east - box.west) * 0.25;
  const q = { west: box.west - pad, south: box.south - pad, east: box.east + pad, north: box.north + pad };
  const step = fine ? 0.02 : 0.5;
  const key = [q.west, q.south, q.east, q.north].map((v) => Math.round(v / step)).join(',') + (fine ? 'f' : '');
  if (key === areaKey || box.km > 2000) return;
  areaKey = key;
  area.value = await props.requestArea(q, fine);
  if (fine) loadPlans(area.value);
}

function pick(at: LL): void {
  props.wayfaring?.close();
  // A plain pair: the cursor's point is a reactive array, which cannot be sent to the worker.
  const ll: LL = [at[0], at[1]];
  const s = props.starts.find((x) => Math.abs(x.lon - ll[0]) < 1e-9 && Math.abs(x.lat - ll[1]) < 1e-9);
  const p = area.value?.places.find((x) => Math.abs(x.lon - ll[0]) < 1e-9 && Math.abs(x.lat - ll[1]) < 1e-9);
  // A settlement is entered by a gate; a lair, a grove or a point on the map is gone to directly.
  // (A delve's deep road is entered by the delve's gate, as the delve; a sinkhole or a lava tube directly.)
  const delve = p?.tier === 'way' && p.kind === 'deep road' ? props.starts.find((x) => Math.abs(x.lon - ll[0]) < 1e-6 && Math.abs(x.lat - ll[1]) < 1e-6) : undefined;
  if (delve) {
    background(journey.setDest(ll, delve.name, { id: delve.id, name: delve.name, tier: delve.tier, lon: delve.lon, lat: delve.lat }), 'the travel map');
    return;
  }
  const site = s ? { id: s.id, name: s.name, tier: s.tier, lon: s.lon, lat: s.lat } : p && p.tier !== 'lair' && p.tier !== 'grove' && p.tier !== 'pass' && p.tier !== 'stead' && p.tier !== 'way' ? { id: p.id, name: p.name, tier: p.tier, lon: p.lon, lat: p.lat } : undefined;
  background(journey.setDest(ll, s?.name ?? p?.name ?? '', site), 'the travel map');
}

/** The route's choices changed: find the way again. */
function replan(): void {
  tick.value++;
  background(journey.replan(), 'the travel map');
}

function go(): void {
  if (journey.running) journey.stop();
  else {
    mapRef.value?.centreOnParty();
    journey.start();
  }
}

// ---- The list of places (G) ---------------------------------------------------------------------

const goOpen = ref(false), goFilter = ref(''), goIndex = ref(0);
/** Everything that can be gone to, from every source, before the list filters it. */
function marks(): GoMark[] {
  const out: GoMark[] = [];
  for (const d of props.destinations?.() ?? []) out.push({ id: d.id, kind: 'quest', name: d.name, note: d.note, lon: d.lon, lat: d.lat });
  for (const c of campSites.value) out.push({ id: c.id, kind: 'camp', name: props.camps ? cap(props.camps.words(c)) : 'Your camp', lon: c.lon, lat: c.lat, sign: c.id });
  for (const t of traps.value) out.push({ id: t.id, kind: 'trap', name: props.hunt ? cap(props.hunt.trapWords(t)) : 'Your traps', lon: t.lon, lat: t.lat, sign: t.id });
  for (const m of props.magicMarks?.() ?? []) out.push({ id: m.id, kind: 'magic', name: m.name, note: m.note, lon: m.lon, lat: m.lat });
  for (const m of left.value) out.push({ id: m.id, kind: 'left', name: m.name, note: m.note, lon: m.lon, lat: m.lat, known: true });
  for (const m of props.fireMarks?.() ?? []) out.push({ id: m.id, kind: 'fire', name: m.name, note: m.note, lon: m.lon, lat: m.lat });
  for (const g of props.hunt?.live() ?? []) out.push({ id: g.id, kind: 'game', name: cap(props.hunt!.signWords(g)), lon: g.lon, lat: g.lat, sign: g.id });
  for (const x of props.starts) out.push({ id: x.id, kind: 'settlement', name: x.name, note: x.tier, lon: x.lon, lat: x.lat, site: { id: x.id, name: x.name, tier: x.tier, lon: x.lon, lat: x.lat } });
  for (const p of area.value?.places ?? []) {
    if (p.tier === 'lair') out.push({ id: p.id, kind: 'lair', name: p.name, note: p.kind ?? 'lair', lon: p.lon, lat: p.lat });
    else if (p.tier === 'pass') out.push({ id: p.id, kind: 'pass', name: p.name, note: p.kind ?? 'pass', lon: p.lon, lat: p.lat });
    else if (p.tier === 'stead') out.push({ id: p.id, kind: 'stead', name: p.name, note: p.kind ?? 'homestead', lon: p.lon, lat: p.lat });
    else if (p.tier === 'grove') out.push({ id: p.id, kind: 'grove', name: p.name, note: p.kind ?? 'grove', lon: p.lon, lat: p.lat });
    else if (p.tier === 'way') out.push({ id: p.id, kind: 'way', name: cap(p.name), note: `${p.kind ?? 'a way down'}, down toward ${p.to ?? 'the deep'}`, lon: p.lon, lat: p.lat, ...(props.knownWay?.(p.id) ? { known: true } : {}) });
    else out.push({ id: p.id, kind: 'settlement', name: cap(p.name), note: keepNote(p.id, p.kind) ?? p.tier, lon: p.lon, lat: p.lat, site: { id: p.id, name: p.name, tier: p.tier, lon: p.lon, lat: p.lat } });
  }
  return out;
}
const goEntries = computed<GoEntry[]>(() => (tick.value, goOpen.value ? goList(party.value, marks(), (lon, lat) => fog(lon, lat) > 0, goFilter.value) : []));
function openGo(): void {
  props.wayfaring?.close();
  cursor.value = null;
  goOpen.value = true;
  goFilter.value = '';
  goIndex.value = 0;
}
/** Goes to an entry: a sign's panel opened (camps, traps, game), or the route set (a gate for a settlement). */
function chooseGo(e: GoEntry | undefined): void {
  if (!e) return;
  goOpen.value = false;
  mapRef.value?.showLL([e.lon, e.lat]);
  if (e.sign) {
    signId.value = e.sign;
    return;
  }
  background(journey.setDest([e.lon, e.lat], e.name, e.site), 'the travel map');
}
function goKey(e: KeyboardEvent): void {
  const n = goEntries.value.length;
  if (e.code === 'Escape') goOpen.value = false;
  else if (e.code === 'ArrowDown' || e.code === 'ArrowUp') goIndex.value = moveIn(n, goIndex.value, e.code === 'ArrowDown' ? 1 : -1);
  else if (e.code === 'PageDown' || e.code === 'PageUp') goIndex.value = moveIn(n, goIndex.value, e.code === 'PageDown' ? 10 : -10);
  else if (e.code === 'Home' || e.code === 'End') goIndex.value = e.code === 'Home' ? 0 : Math.max(0, n - 1);
  else if (e.code === 'Enter') chooseGo(goEntries.value[goIndex.value]);
  else if (e.code === 'Backspace') {
    goFilter.value = goFilter.value.slice(0, -1);
    goIndex.value = 0;
  } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
    goFilter.value += e.key;
    goIndex.value = 0;
  }
}

// ---- Following a road (W) -----------------------------------------------------------------------

const wayIndex = ref(0);
/** The ways to choose among, copied as they change (the game's own list is not reactive). */
const wayChoices = computed(() => (tick.value, props.wayfaring?.choices ? [...props.wayfaring.choices] : null));
const wayTitle = computed(() => (tick.value, props.wayfaring?.title ?? ''));
function followRoad(): void {
  if (!props.wayfaring) return;
  cursor.value = null;
  background(props.wayfaring.open(), 'the travel map');
}
function chooseWay(i: number): void {
  if (!props.wayfaring || !props.wayfaring.choices?.[i]) return;
  mapRef.value?.centreOnParty();
  background(props.wayfaring.choose(i), 'the travel map');
}
watch(wayChoices, (now, was) => {
  if (now && !was) wayIndex.value = 0;
});
function wayKey(e: KeyboardEvent): void {
  const n = wayChoices.value?.length ?? 0;
  if (e.code === 'Escape' || e.code === 'KeyW') props.wayfaring?.close();
  else if (e.code === 'ArrowDown' || e.code === 'ArrowUp') wayIndex.value = moveIn(n, wayIndex.value, e.code === 'ArrowDown' ? 1 : -1);
  else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') chooseWay(wayIndex.value);
  else if (/^Digit[1-9]$/.test(e.code)) chooseWay(Number(e.code.slice(5)) - 1);
}

// ---- The cursor (X) ---------------------------------------------------------------------------

const cursor = ref<LL | null>(null);
/** Pixels a press of an arrow moves the cursor (Shift: four times as far). */
const CURSOR_PX = 24;
const cursorLine = computed(() => {
  void tick.value;
  const c = cursor.value;
  if (!c) return '';
  const at = mapRef.value?.whatAt(c);
  const sg = at?.sign ? signWordsOf(at.sign) : null;
  return cursorWords(party.value, c, at?.site ?? null, sg, fog(c[0], c[1]));
});
/** A sign on the map in words (a camp, traps, game). */
function signWordsOf(id: string): string | null {
  const c = campSites.value.find((x) => x.id === id);
  if (c) return props.camps?.words(c) ?? 'your camp';
  const t = traps.value.find((x) => x.id === id);
  if (t) return props.hunt?.trapWords(t) ?? 'your traps';
  const g = props.hunt?.live().find((x) => x.id === id);
  if (g) return props.hunt!.signWords(g);
  // A mark of the wanderer's magic (Stage M17).
  const m = left.value.find((x) => x.id === id) ?? props.magicMarks?.().find((x) => x.id === id) ?? props.fireMarks?.().find((x) => x.id === id);
  return m ? `${m.name} (${m.note})` : null;
}
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], Numpad4: [-1, 0], Numpad6: [1, 0], Numpad8: [0, -1], Numpad2: [0, 1], Numpad7: [-1, -1], Numpad9: [1, -1], Numpad1: [-1, 1], Numpad3: [1, 1] };
function cursorKey(e: KeyboardEvent): boolean {
  const d = ARROWS[e.code];
  if (d) {
    const from = cursor.value ?? party.value, f = e.shiftKey ? 4 : 1;
    cursor.value = mapRef.value?.offsetLL(from, d[0] * CURSOR_PX * f, d[1] * CURSOR_PX * f) ?? from;
    return true;
  }
  if (!cursor.value) return false;
  if (e.code === 'Escape' || e.code === 'KeyX') {
    cursor.value = null;
    return true;
  }
  if (e.code === 'Enter' || e.code === 'NumpadEnter') {
    const c = cursor.value, at = mapRef.value?.whatAt(c);
    cursor.value = null;
    if (at?.sign) signId.value = at.sign;
    else if (at?.site) pick([at.site.lon, at.site.lat]);
    else pick(c);
    return true;
  }
  return false;
}

// ---- The bar's keys ---------------------------------------------------------------------------

/** The panel of a sign chosen (a trail, a camp, traps): Enter does its first deed, Esc closes it. */
function signKey(e: KeyboardEvent): boolean {
  if (!signId.value) return false;
  if (e.code === 'Escape') signId.value = '';
  else if (e.code === 'Enter') {
    if (sign.value) takeUp();
    else if (campSite.value) goToCamp();
    else if (trap.value) goToTraps();
  } else return false;
  return true;
}

/** Whether the view takes every key (the list of places is open), so that typing filters it. */
function capturing(): boolean {
  return goOpen.value || !!wayChoices.value;
}

function onKey(e: KeyboardEvent): void {
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
  if (goOpen.value) {
    goKey(e);
    e.preventDefault();
    return;
  }
  if (wayChoices.value) {
    wayKey(e);
    e.preventDefault();
    return;
  }
  if (cursorKey(e) || signKey(e)) {
    e.preventDefault();
    return;
  }
  const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
  if (e.code === 'Space' || e.code === 'Enter') go();
  else if (e.code === 'Escape') journey.stop();
  else if (e.code === 'KeyG' && plain && !e.shiftKey) openGo();
  else if (e.code === 'KeyW' && plain && !e.shiftKey) followRoad();
  else if (e.code === 'KeyX' && plain) cursor.value = party.value;
  else if (e.code === 'KeyF' && plain) mapRef.value?.centreOnParty();
  else if (e.code === 'KeyZ' && plain && !e.shiftKey) {
    journey.stop();
    emit('zoomIn');
  } else if (/^Digit[123]$/.test(e.code) && plain) level.value = Number(e.code.slice(5)) - 1;
  else if (e.key === '+' || e.key === '=') level.value = Math.max(0, level.value - 1);
  else if (e.key === '-') level.value = Math.min(LEVELS.length - 1, level.value + 1);
  else if (e.code === 'KeyM' && plain) layer.value = LAYERS[(LAYERS.findIndex(([l]) => l === layer.value) + 1) % LAYERS.length][0];
  else if ((e.code === 'BracketLeft' || e.code === 'BracketRight') && plain) {
    journey.speed = moveIn(SPEEDS.length, journey.speed, e.code === 'BracketRight' ? 1 : -1);
    tick.value++;
  } else if (e.code === 'KeyR' && plain) {
    journey.routeMode = ROUTE_MODES[(ROUTE_MODES.indexOf(journey.routeMode) + 1) % ROUTE_MODES.length];
    replan();
  } else if (e.code === 'KeyN' && plain) {
    journey.stopAtDusk = !journey.stopAtDusk;
    tick.value++;
  } else if (e.code === 'KeyT' && plain) {
    journey.tracking = !journey.tracking;
    tick.value++;
  } else if (e.code === 'KeyY' && plain && props.survey) {
    props.survey.toggle();
    tick.value++;
  } else if (e.code === 'KeyA' && plain) {
    journey.avoidFords = !journey.avoidFords;
    replan();
  } else if (e.code === 'KeyC' && plain && !e.shiftKey && journey.dest) {
    journey.clear();
    tick.value++;
  } else if (e.code === 'KeyL' && plain) emit('foldLog');
  else if (e.code === 'KeyH' && plain && props.hunt) {
    journey.stop();
    search();
  } else if (e.code === 'KeyB' && plain && props.herbs) {
    journey.stop();
    searchHerbs();
  } else return;
  e.preventDefault();
}

// Keys come from the play screen (engine/screens.ts sends them to the top screen only).
defineExpose({ key: onKey, capturing });
onBeforeUnmount(() => {
  journey.stop();
  props.wayfaring?.close();
});
</script>

<template>
  <div class="travelview">
    <WorldView
      ref="mapRef"
      class="travel-map"
      :starts="starts"
      :layer="layer"
      :request-tile="requestTile"
      :party="party"
      :route="route"
      :dest="dest"
      :area="area"
      :levels="LEVELS"
      :road-seen="roadSeen"
      :level="level"
      :follow="running || atSea"
      :ship="atSea && !byLand"
      :hazards="hazardMarks"
      :fog="fog"
      :known-way="props.knownWay ?? null"
      :fog-version="fogVersion"
      :plans="plans"
      :signs="signs"
      :sign="signId"
      :cursor="cursor"
      @sign="(id: string) => (signId = id)"
      @pick="pick"
      @view="onView"
      @level="(i: number) => (level = i)"
    />
    <div v-if="wayChoices && !goOpen" class="golist card">
      <header class="row">
        <b>{{ wayTitle }}</b>
        <span class="grow" />
        <button @click="wayfaring?.close()">Close <kbd>Esc</kbd></button>
      </header>
      <div class="entries">
        <button v-for="(c, i) in wayChoices" :key="i" :class="{ on: i === wayIndex }" @mouseenter="wayIndex = i" @click="chooseWay(i)">
          <kbd>{{ i + 1 }}</kbd>
          <span class="nm">{{ c.label }}</span>
          <span class="grow" />
          <span class="dim">{{ c.note }}</span>
        </button>
      </div>
      <p class="dim keys">Arrows to choose, Enter or a number to go. The party goes on to the next fork, settlement or end.</p>
    </div>
    <div v-if="goOpen" class="golist card" @click.self="goOpen = false">
      <header class="row">
        <b>Go to...</b>
        <span class="filter">{{ goFilter || 'Type to filter' }}<span class="caret">|</span></span>
        <span class="grow" />
        <button @click="goOpen = false">Close <kbd>Esc</kbd></button>
      </header>
      <p v-if="!goEntries.length" class="dim">{{ goFilter ? 'Nothing known by that name.' : 'Nothing known yet: discover the country about.' }}</p>
      <div class="entries">
        <template v-for="(x, i) in goEntries" :key="x.kind + x.id">
          <div v-if="i === 0 || goEntries[i - 1].kind !== x.kind" class="kind">{{ GO_KIND_WORDS[x.kind] }}</div>
          <button :class="{ on: i === goIndex }" @mouseenter="goIndex = i" @click="chooseGo(x)">
            <span class="nm">{{ x.name }}</span>
            <span class="dim">{{ x.note ?? '' }}</span>
            <span class="grow" />
            <span class="dim">{{ x.dir === 'here' ? 'here' : `${distWords(x.km)} ${x.dir}` }}</span>
          </button>
        </template>
      </div>
      <p class="dim keys">Arrows to choose, Enter to go there, letters to filter, Esc to close.</p>
    </div>
    <CityBanner v-if="region && !goOpen" class="region-banner" :name="cap(region.replace(/^the /i, ''))" small />
    <div class="night" :style="{ opacity: Math.max(0, Math.min(0.7, ((dark ?? 0) - 0.35) * 1.1)) }" />
    <div class="travel-dock">
      <!-- What sits above the bar (the log). -->
      <slot />
      <div class="travel-bar">
        <div class="row">
          <span class="group" title="How much of the world the view shows (1, 2, 3; or + and -)">
            <button v-for="(n, i) in LEVEL_NAMES" :key="n" :class="{ on: level === i }" @click="level = i">{{ n }} <kbd>{{ i + 1 }}</kbd></button>
          </span>
          <span class="sep" />
          <span class="group looks" title="How the map is drawn (M)">
            <button v-for="[l, name] in LAYERS" :key="l" :class="{ on: layer === l }" @click="layer = l">{{ name }}</button>
            <kbd>M</kbd>
          </span>
          <span class="grow" />
          <button v-if="wayfaring" title="Along the road or track the party is on, to the next fork, settlement or end" @click="followRoad">Follow the road <kbd>W</kbd></button>
          <button title="A list of places to go to" @click="openGo">Go to... <kbd>G</kbd></button>
          <button :class="{ on: !!cursor }" title="Point at a place on the map with the arrow keys" @click="cursor ? (cursor = null) : (cursor = party)">Point <kbd>X</kbd></button>
        </div>
        <div class="status">{{ status }}</div>
        <div v-if="cursor" class="status cursor">{{ cursorLine }} <span class="dim">Arrows move (Shift farther); Enter goes there; Esc puts it away.</span></div>
        <div v-if="sign && hunt" class="row river">
          <span>{{ cap(hunt.signWords(sign)) }}, {{ (hunt.metresTo(sign) / 1000).toFixed(1) }} km off.</span>
          <button @click="takeUp">{{ hunt.metresTo(sign) <= 400 ? 'Take up the trail' : 'Go there' }} <kbd>Enter</kbd></button>
          <button @click="signId = ''">Close <kbd>Esc</kbd></button>
        </div>
        <div v-if="campSite && camps" class="row river">
          <span>{{ camps.words(campSite) }}; {{ (camps.metresTo(campSite) / 1000).toFixed(1) }} km off.</span>
          <button @click="goToCamp">{{ camps.metresTo(campSite) <= 400 ? 'Go to your camp' : 'Go there' }} <kbd>Enter</kbd></button>
          <button @click="signId = ''">Close <kbd>Esc</kbd></button>
        </div>
        <div v-if="leftSite" class="row river">
          <span>{{ leftSite.name }}: {{ leftSite.note }}.</span>
          <button @click="goToLeft">Go there</button>
          <button @click="signId = ''">Close <kbd>Esc</kbd></button>
        </div>
        <div v-if="trap && hunt" class="row river">
          <span>{{ cap(hunt.trapWords(trap)) }}, {{ (hunt.metresTo(trap) / 1000).toFixed(1) }} km off.</span>
          <button @click="goToTraps">{{ hunt.metresTo(trap) <= 400 ? 'Go to your traps' : 'Go there' }} <kbd>Enter</kbd></button>
          <button @click="signId = ''">Close <kbd>Esc</kbd></button>
        </div>
        <div v-if="atRiver" class="row river">
          <span>A deep river bars the way.<template v-if="swimAsked"> <b class="warn">You would keep afloat only {{ swimOdds }} times in a hundred: weighed down as you are, the river could drown you. Click again to swim.</b></template></span>
          <button :class="{ warn: swimOdds < 50 }" :title="`Swimming: ${swimOdds} in a hundred to keep afloat (your load, your gear's weight, armour, the cold)`" @click="swim">Swim across ({{ swimOdds }}%)</button>
          <button :disabled="!!noRaft" :title="noRaft ?? 'About two hours with an axe or hatchet; rope helps'" @click="journey.cross('raft')">Build a raft (about 2 h)</button>
        </div>
        <div class="row">
          <button class="primary" :disabled="!journey.steps.length || journey.planning" @click="go">{{ running ? 'Stop' : 'Travel' }} <kbd>Space</kbd></button>
          <button v-if="journey.dest" @click="journey.clear(); tick++">Clear <kbd>C</kbd></button>
          <span class="sep" />
          <label class="field" title="How fast the journey is shown (the game's time is the same): [ and ]">Pace
            <select v-model.number="journey.speed" @change="tick++">
              <option v-for="(s, i) in SPEEDS" :key="s.label" :value="i">{{ s.label }}</option>
            </select>
            <kbd>[ ]</kbd>
          </label>
          <label class="field" title="How the way is chosen (R)">Route
            <select v-model="journey.routeMode" @change="replan">
              <option value="fastest">Fastest</option>
              <option value="direct">Direct</option>
              <option value="roads">Keep to roads</option>
            </select>
            <kbd>R</kbd>
          </label>
          <label class="check" title="Look for tracks as you go (T): much slower, the quicker the better you track; signs of game found even by a novice, and Tracking learnt by it"><input v-model="journey.tracking" type="checkbox" @change="tick++" /> Look for tracks <kbd>T</kbd></label>
          <label v-if="survey" class="check" :title="surveyWhy ?? 'Set the country down as you go (Y): slower, the truer the better your Cartography. Maps are drawn from it after, from your mapmaker\'s case'"><input :checked="surveying" type="checkbox" :disabled="!!surveyWhy && !surveying" @change="survey.toggle(); tick++" /> Survey <kbd>Y</kbd></label>
          <label class="check" title="Stop for the night when the light fails (N)"><input v-model="journey.stopAtDusk" type="checkbox" @change="tick++" /> Stop at dusk <kbd>N</kbd></label>
          <label class="check" title="Go round rivers to be forded where there is a way, and never swim one (A)"><input v-model="journey.avoidFords" type="checkbox" @change="replan" /> Avoid rivers <kbd>A</kbd></label>
          <span class="sep" />
          <button @click="mapRef?.centreOnParty()">Find party <kbd>F</kbd></button>
          <button @click="journey.stop(); emit('camp')">Camp <kbd>Shift+C</kbd></button>
          <button v-if="hunt" title="Spend an hour searching the country about for signs of game (Tracking)" @click="journey.stop(); search()">Hunt, an hour <kbd>H</kbd></button>
          <button v-if="herbs" title="Spend an hour searching the country about for the herbs of the region in season (Herbalism)" @click="journey.stop(); searchHerbs()">Herbs, an hour <kbd>B</kbd></button>
        </div>
      </div>
    </div>
  </div>
</template>
