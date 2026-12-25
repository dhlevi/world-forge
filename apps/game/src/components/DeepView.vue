<script setup lang="ts">
/**
 * The travel map of the deep (game/deep/deep.ts; docs/design/underworld.md, U2): the caverns known and
 * the tunnels, deep roads and great shafts between them, drawn on the dark at three scales, with
 * the party and its route. Click a place or a waypoint (or choose it from the list, G) to plan the way there;
 * Space travels or stops; T sets the party down where it stands.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { DEEP_PACE, type CrossBy, type Deep, type LL } from '../game/deep/deep';
import { moneyWords } from '../game/quests/words';
import { clockWords, distWords, moveIn } from '../game/travel/travel-ui';
import type { DeepPath, DeepPlace } from '../worker/protocol';
import { kmPerDeg } from '../util';

const props = defineProps<{ deep: Deep }>();
const emit = defineEmits<{ setDown: []; foldLog: [] }>();
const deep = props.deep;

/** Kilometres a pixel at each scale. */
const SCALES = [0.4, 1.6, 6];
const SCALE_NAMES = ['Near', 'Region', 'Far'];
const level = ref(1);
const tick = ref(0);
deep.onChange = () => tick.value++;

const box = ref<HTMLDivElement>();
const size = ref({ w: 800, h: 600 });
let ro: ResizeObserver | null = null;
onMounted(() => {
  ro = new ResizeObserver(() => {
    if (box.value) size.value = { w: box.value.clientWidth, h: box.value.clientHeight };
  });
  if (box.value) ro.observe(box.value);
  void deep.load();
});
onBeforeUnmount(() => {
  ro?.disconnect();
  deep.stop();
  deep.onChange = () => {};
});

/** The view's middle (lon/lat), following the party unless panned; null follows it. */
const centre = ref<LL | null>(null);
const party = computed<LL | null>(() => (tick.value, deep.party()));
const mid = computed<LL>(() => centre.value ?? party.value ?? [0, 0]);

function project(ll: LL | number[]): [number, number] {
  const [lon0, lat0] = mid.value, kmpp = SCALES[level.value];
  let dl = ll[0] - lon0;
  if (dl > 180) dl -= 360;
  if (dl < -180) dl += 360;
  // (The game's one local projection: util.ts, kmPerDeg.)
  const k = kmPerDeg(lat0);
  return [size.value.w / 2 + (dl * k.lon) / kmpp, size.value.h / 2 - ((ll[1] - lat0) * k.lat) / kmpp];
}

const COLOURS: Record<string, string> = {
  cavern: '#8a8494', fungal: '#5bbf9a', lake: '#4a7fb8', sea: '#3d6fa8', rift: '#d0603a', hall: '#c4ac72', ruins: '#9b8f78', chasm: '#55505e', abyss: '#3b3644',
};

const places = computed(() => {
  void tick.value;
  const a = deep.atlas;
  if (!a) return [] as (DeepPlace & { x: number; y: number; rp: number; visited: boolean })[];
  return [...deep.known].map((i) => a.places[i]).filter(Boolean).map((n) => {
    const [x, y] = project([n.lon, n.lat]);
    return { ...n, x, y, rp: Math.max(5, Math.min(40, n.r / SCALES[level.value] / 3)), visited: deep.visited.has(n.id) };
  });
});

const paths = computed(() => {
  void tick.value;
  const a = deep.atlas;
  if (!a) return [] as { p: DeepPath; d: string; i: number }[];
  return [...deep.paths].map((i) => ({ p: a.paths[i], i })).filter((x) => x.p).map(({ p, i }) => ({ p, i, d: p.pts.map((q, k) => `${k ? 'L' : 'M'}${project(q).map((v) => v.toFixed(1)).join(' ')}`).join(' ') }));
});

/** The waypoints of the tunnels known (water, food, a hermit, a camp), where they lie along them. */
const WAY_COLOURS: Record<string, string> = { pool: '#5aa7d8', oasis: '#5bbf9a', mushroom: '#b98ad8', crystal: '#cfe8f0', grotto: '#d8b87a', lost: '#9b8f78', camp: '#d0503a' };
const ways = computed(() => {
  void tick.value;
  const a = deep.atlas;
  if (!a || level.value === 2) return [] as { key: string; x: number; y: number; kind: string; tip: string }[];
  return [...deep.paths].flatMap((i) => {
    const p = a.paths[i];
    return (p?.ways ?? []).map((w) => {
      const [x, y] = project(deep.along(p, w.k / p.parts));
      return { key: `${i}:${w.k}`, x, y, kind: w.kind, tip: `${w.name.replace(/^./, (c) => c.toUpperCase())} on ${p.title.replace(/^A /, 'a ')}${w.water ? '; water' : ''}${w.food ? ', and food' : ''}${w.kind === 'camp' ? '; beware' : ''}` };
    });
  });
});

/** The branches known (U9): hamlets and places to explore at the ends of side passages, with the passage from the tunnel. */
const SIDE_COLOURS: Record<string, string> = { hamlet: '#e8c46a', crystal: '#cfe8f0', mushroom: '#b98ad8', shore: '#5aa7d8', outpost: '#9b8f78', den: '#c0603a', maze: '#a8a29a' };
const sides = computed(() => {
  void tick.value;
  const a = deep.atlas;
  if (!a || level.value === 2) return [] as { v: string; x: number; y: number; sx: number; sy: number; kind: string; name: string; tip: string }[];
  return [...deep.sides].map((v) => {
    const sd = deep.side(v);
    if (!sd) return null;
    const [x, y] = project([sd.lon, sd.lat]), [sx, sy] = project(deep.along(a.paths[sd.ti], sd.k / a.paths[sd.ti].parts));
    return { v, x, y, sx, sy, kind: sd.kind, name: sd.name, tip: `${sd.name}: ${sd.note}, ${distWords(sd.km)} down a side passage` };
  }).filter((x): x is NonNullable<typeof x> => !!x);
});

const mouths = computed(() => {
  void tick.value;
  return deep.places().filter((x) => x.v[0] === 'e' || x.v.startsWith('c:')).map((x) => {
    const ll = deep.placeLL(x.v)!;
    const [px, py] = project(ll);
    return { ...x, x: px, y: py };
  });
});

const route = computed(() => {
  void tick.value;
  const pts = deep.ahead();
  return pts.length > 1 ? pts.map((q, k) => `${k ? 'L' : 'M'}${project(q).map((v) => v.toFixed(1)).join(' ')}`).join(' ') : '';
});

const partyXY = computed(() => (party.value ? project(party.value) : null));

const status = computed(() => {
  void tick.value;
  if (!deep.atlas) return 'The deep is being mapped...';
  if (!deep.dest) return 'Choose where to go: click a place or a waypoint, or G for a list of places known.';
  const o = deep.outlook();
  if (!o) return `${deep.placeName(deep.dest)}: you are there.`;
  const day = Math.floor(o.arrives / 86400), today = Math.floor(deep.now() / 86400);
  return `${deep.placeName(deep.dest)}: ${distWords(o.km)}, ${o.hours < 1 ? `${Math.round(o.hours * 60)} min` : `${o.hours.toFixed(1)} h`}; arriving ${day === today ? '' : day === today + 1 ? 'tomorrow ' : `on day ${day + 1} `}about ${clockWords(o.arrives)}.`;
});

/** The place under the pointer (its name and what it is). */
const hover = ref<string>('');
function words(n: DeepPlace): string {
  return `${n.name}: ${n.city ? `${n.city.kind} of the ${n.city.people}${n.realm ? `, of ${n.realm}` : ''}; ` : ''}${n.label.toLowerCase()} of the ${n.tier ? 'lower' : 'upper'} deep${deep.visited.has(n.id) ? '' : ' (heard of, not seen)'}${n.horror && deep.visited.has(n.id) ? '; a horror lairs here' : ''}`;
}

function choose(v: string): void {
  if (!deep.plan(v)) deep.say(`No known way leads to ${deep.placeName(v)} from here.`);
  centre.value = null;
}

function go(): void {
  if (deep.running) deep.stop();
  else {
    centre.value = null;
    deep.start();
  }
}

// Dragging pans the view.
let drag: { x: number; y: number; c: LL } | null = null;
function down(e: PointerEvent): void {
  if ((e.target as Element).closest('.place, .mouth, .way')) return;
  drag = { x: e.clientX, y: e.clientY, c: mid.value };
  (e.currentTarget as Element).setPointerCapture(e.pointerId);
}
function move(e: PointerEvent): void {
  if (!drag) return;
  const kmpp = SCALES[level.value], k = kmPerDeg(drag.c[1]);
  centre.value = [drag.c[0] - ((e.clientX - drag.x) * kmpp) / k.lon, drag.c[1] + ((e.clientY - drag.y) * kmpp) / k.lat];
}
function up(): void {
  drag = null;
}
function wheel(e: WheelEvent): void {
  level.value = moveIn(SCALES.length, level.value, e.deltaY > 0 ? 1 : -1);
}

// The list of places to go to (G).
const goOpen = ref(false);
const goIndex = ref(0);
const goEntries = computed(() => (tick.value, goOpen.value ? deep.places() : []));
function capturing(): boolean {
  return goOpen.value || !!crossing.value || !!choice.value;
}

// A caravan to the city the party is bound for, from the city it is in.
const caravan = computed(() => (tick.value, deep.caravanOffer()));
function joinCaravan(): void {
  if (!deep.joinCaravan()) deep.say('You cannot pay the caravan\'s fare.');
  tick.value++;
}

// A choice put to the wanderer: a hostile gate, a band in the tunnels (U6).
const choice = computed(() => (tick.value, deep.choice));
function pickChoice(id: string): void {
  if (!deep.choose(id)) deep.say('You cannot do that now.');
  tick.value++;
}

// At a sunless sea's landing: how to cross (U5).
const crossing = computed(() => (tick.value, deep.crossing));
const crossOptions = computed(() => (crossing.value ? deep.crossOptions(crossing.value) : []));
const crossName = computed(() => (crossing.value ? deep.placeName(`n${crossing.value.node}`) : ''));
const hoursWords = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1)} h`);
function cross(by: CrossBy): void {
  if (!deep.crossWith(by)) deep.say('You cannot cross that way.');
  tick.value++;
}

function onKey(e: KeyboardEvent): void {
  const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
  if (choice.value) {
    const d = /^Digit([1-9])$/.exec(e.code), o = d ? choice.value.options[Number(d[1]) - 1] : undefined;
    if (o) pickChoice(o.id);
    e.preventDefault();
    return;
  }
  if (crossing.value) {
    const d = /^Digit([1-9])$/.exec(e.code);
    if (e.code === 'Escape') {
      deep.crossing = null;
      tick.value++;
    } else if (d && crossOptions.value[Number(d[1]) - 1]) cross(crossOptions.value[Number(d[1]) - 1].by);
    e.preventDefault();
    return;
  }
  if (goOpen.value) {
    if (e.code === 'Escape') goOpen.value = false;
    else if (e.code === 'ArrowDown' || e.code === 'ArrowUp') goIndex.value = moveIn(goEntries.value.length, goIndex.value, e.code === 'ArrowDown' ? 1 : -1);
    else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && goEntries.value[goIndex.value]) {
      choose(goEntries.value[goIndex.value].v);
      goOpen.value = false;
    }
    e.preventDefault();
    return;
  }
  if (e.code === 'Space' && plain) go();
  else if (e.code === 'KeyG' && plain) {
    goOpen.value = true;
    goIndex.value = 0;
  } else if (e.code === 'KeyC' && plain && deep.dest) deep.clear();
  else if (e.code === 'KeyF' && plain) centre.value = null;
  else if (/^Digit[123]$/.test(e.code) && plain) level.value = Number(e.code.slice(5)) - 1;
  else if (e.key === '+' || e.key === '=') level.value = Math.max(0, level.value - 1);
  else if (e.key === '-') level.value = Math.min(SCALES.length - 1, level.value + 1);
  else if ((e.code === 'BracketLeft' || e.code === 'BracketRight') && plain) {
    deep.pace = moveIn(DEEP_PACE.length, deep.pace, e.code === 'BracketRight' ? 1 : -1);
    tick.value++;
  } else if (e.code === 'KeyL' && plain) emit('foldLog');
  else return;
  e.preventDefault();
}

defineExpose({ key: onKey, capturing });
</script>

<template>
  <div class="travelview deepview">
    <div ref="box" class="deep-map" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @wheel.prevent="wheel">
      <svg :width="size.w" :height="size.h">
        <path v-for="x in paths" :key="x.i" :d="x.d" class="path" :class="[x.p.tier === 2 ? 'shaft' : x.p.road ? 'road' : 'tunnel', x.p.tier === 1 ? 'lower' : '']">
          <title>{{ x.p.title }} ({{ distWords(x.p.km) }})</title>
        </path>
        <path v-if="route" :d="route" class="route" />
        <rect v-for="w in ways" :key="w.key" :x="w.x - 3.5" :y="w.y - 3.5" width="7" height="7" class="way" :class="{ dest: deep.dest === `w${w.key}` }" :fill="WAY_COLOURS[w.kind] ?? '#ccc'" :transform="`rotate(45 ${w.x} ${w.y})`" @click="choose(`w${w.key}`)" @pointerenter="hover = w.tip" @pointerleave="hover = ''" />
        <g v-for="b in sides" :key="b.v" class="side" :class="{ dest: deep.dest === b.v }" @click="choose(b.v)" @pointerenter="hover = b.tip" @pointerleave="hover = ''">
          <line :x1="b.sx" :y1="b.sy" :x2="b.x" :y2="b.y" class="side-way" />
          <circle :cx="b.x" :cy="b.y" :r="b.kind === 'hamlet' ? 4.5 : 3.5" :fill="SIDE_COLOURS[b.kind] ?? '#ccc'" />
          <text v-if="level === 0 || b.kind === 'hamlet'" :x="b.x + 7" :y="b.y + 4">{{ b.name }}</text>
        </g>
        <g v-for="n in places" :key="n.id" class="place" :class="{ seen: n.visited, dest: deep.dest === `n${n.id}` }" @click="choose(`n${n.id}`)" @pointerenter="hover = words(n)" @pointerleave="hover = ''">
          <circle :cx="n.x" :cy="n.y" :r="n.rp" :fill="COLOURS[n.kind] ?? '#888'" />
          <rect v-if="n.city" :x="n.x - 3" :y="n.y - 3" width="6" height="6" class="city" />
          <text :x="n.x + n.rp + 4" :y="n.y + 4">{{ n.name }}</text>
        </g>
        <g v-for="m in mouths" :key="m.v" class="mouth" :class="{ dest: deep.dest === m.v }" @click="choose(m.v)" @pointerenter="hover = `${m.name}: ${m.note}`" @pointerleave="hover = ''">
          <path :d="`M${m.x} ${m.y - 7} L${m.x + 6} ${m.y + 5} L${m.x - 6} ${m.y + 5} Z`" />
          <text :x="m.x + 9" :y="m.y + 4">{{ m.name }}</text>
        </g>
        <g v-if="partyXY" class="party">
          <circle :cx="partyXY[0]" :cy="partyXY[1]" r="9" class="ring" />
          <circle :cx="partyXY[0]" :cy="partyXY[1]" r="4" />
        </g>
      </svg>
      <div v-if="hover" class="tip">{{ hover }}</div>
      <div class="legend">
        <span><i class="road" /> deep road</span>
        <span><i class="tunnel" /> tunnel</span>
        <span><i class="shaft" /> great shaft</span>
        <span><i class="lower" /> lower deep</span>
        <span><b class="way-key" /> waypoint: water (and food)</span>
        <span><b class="side-key" /> side passage: a hamlet, a place to explore</span>
      </div>
    </div>
    <div v-if="goOpen" class="golist card" @click.self="goOpen = false">
      <header class="row">
        <b>Go to...</b>
        <span class="grow" />
        <button @click="goOpen = false">Close <kbd>Esc</kbd></button>
      </header>
      <p v-if="!goEntries.length" class="dim">No places of the deep are known yet.</p>
      <div class="entries">
        <button v-for="(x, i) in goEntries" :key="x.v" :class="{ on: i === goIndex }" @mouseenter="goIndex = i" @click="choose(x.v); goOpen = false">
          <span class="nm">{{ x.name }}</span>
          <span class="dim">{{ x.note }}</span>
          <span class="grow" />
          <span class="dim">{{ x.km < 0.5 ? 'here' : distWords(x.km) }}</span>
        </button>
      </div>
      <p class="dim keys">Arrows to choose, Enter to go there, Esc to close.</p>
    </div>
    <div v-if="choice" class="golist card">
      <header class="row">
        <b>{{ choice.title }}</b>
      </header>
      <p>{{ choice.text }}</p>
      <div class="entries">
        <button v-for="(o, i) in choice.options" :key="o.id" :disabled="!o.ok" @click="pickChoice(o.id)">
          <span class="nm"><kbd>{{ i + 1 }}</kbd> {{ o.label }}</span>
          <span class="grow" />
          <span class="dim">{{ o.ok ? o.note ?? '' : o.why }}</span>
        </button>
      </div>
      <p class="dim keys">1 to {{ choice.options.length }} to choose.</p>
    </div>
    <div v-else-if="crossing" class="golist card">
      <header class="row">
        <b>Across {{ crossName }}</b>
        <span class="grow" />
        <button @click="deep.crossing = null; tick++">Wait <kbd>Esc</kbd></button>
      </header>
      <p class="dim">{{ distWords(crossing.chord) }} across the water; {{ distWords(crossing.arc) }} round by the shore.</p>
      <div class="entries">
        <button v-for="(o, i) in crossOptions" :key="o.by" :disabled="!o.ok" @click="cross(o.by)">
          <span class="nm"><kbd>{{ i + 1 }}</kbd> {{ o.label }}</span>
          <span class="dim">{{ o.why ?? (o.cost ? moneyWords(o.cost) : 'no cost') }}</span>
          <span class="grow" />
          <span class="dim">{{ hoursWords(o.hours) }}</span>
        </button>
      </div>
      <p class="dim keys">1 to 5 to choose; Esc to wait here (Space asks again).</p>
    </div>
    <div class="travel-dock">
      <slot />
      <div class="travel-bar">
        <div class="row">
          <span class="group" title="How much of the deep the view shows (1, 2, 3; or + and -)">
            <button v-for="(n, i) in SCALE_NAMES" :key="n" :class="{ on: level === i }" @click="level = i">{{ n }} <kbd>{{ i + 1 }}</kbd></button>
          </span>
          <span class="grow" />
          <button title="A list of the places of the deep known" @click="goOpen = true; goIndex = 0">Go to... <kbd>G</kbd></button>
          <button @click="centre = null">Find party <kbd>F</kbd></button>
        </div>
        <div class="status">{{ status }}</div>
        <div class="row">
          <button class="primary" :disabled="!deep.legs.length" @click="go">{{ deep.running ? 'Stop' : 'Travel' }} <kbd>Space</kbd></button>
          <button v-if="deep.dest" @click="deep.clear()">Clear <kbd>C</kbd></button>
          <button v-if="caravan" :title="`A caravan to ${caravan.to}: fed and watered on the way, its guards keep off trouble`" @click="joinCaravan">With a caravan ({{ moneyWords(caravan.fare) }}{{ caravan.waitH >= 1 ? `, leaves in ${Math.round(caravan.waitH)} h` : '' }})</button>
          <span v-if="deep.caravan" class="dim">With the caravan to {{ deep.caravan.to }}</span>
          <span class="sep" />
          <label class="field" title="How fast the journey is shown (the game's time is the same): [ and ]">Pace
            <select v-model.number="deep.pace" @change="tick++">
              <option v-for="(s, i) in DEEP_PACE" :key="s.label" :value="i">{{ s.label }}</option>
            </select>
            <kbd>[ ]</kbd>
          </label>
          <span class="sep" />
          <button title="See where the party stands, on foot" @click="emit('setDown')">Set down here <kbd>T</kbd></button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.deep-map { position: absolute; inset: 0; background: radial-gradient(circle at 50% 40%, #17141d, #08070b); overflow: hidden; cursor: grab; touch-action: none; }
.deep-map:active { cursor: grabbing; }
svg { display: block; }
.path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
.path.road { stroke: #b08a55; stroke-width: 3; }
.path.tunnel { stroke: #77727f; stroke-width: 2; stroke-dasharray: 6 4; }
.path.shaft { stroke: #9a6ad0; stroke-width: 2; stroke-dasharray: 2 4; }
.path.lower { stroke: #4f8a9a; }
.route { fill: none; stroke: #ecd57e; stroke-width: 3; stroke-dasharray: 8 5; opacity: 0.9; }
.place { cursor: pointer; }
.place circle { opacity: 0.55; stroke: #0008; stroke-width: 1; }
.place.seen circle { opacity: 0.95; stroke: #e8e2d0; }
.place.dest circle, .mouth.dest path { stroke: #ecd57e; stroke-width: 3; }
.place .city { fill: #f0e6c8; }
.place text, .mouth text { fill: #d8d2c4; font-size: 12px; paint-order: stroke; stroke: #08070b; stroke-width: 3px; }
.place:not(.seen) text { fill: #8f8a80; font-style: italic; }
.mouth { cursor: pointer; }
.mouth path { fill: #cfc6b0; stroke: #08070b; }
.party circle { fill: #fff; }
.party .ring { fill: none; stroke: #fff; stroke-width: 2; opacity: 0.7; }
.tip { position: absolute; left: 12px; top: 12px; background: rgba(21, 25, 34, 0.92); border: 1px solid var(--line); border-radius: 6px; padding: 6px 10px; pointer-events: none; font-size: 0.92em; max-width: 60%; }
.legend { position: absolute; right: 12px; top: 12px; display: flex; flex-direction: column; gap: 4px; font-size: 0.82em; color: var(--dim); background: rgba(21, 25, 34, 0.8); border: 1px solid var(--line); border-radius: 6px; padding: 6px 10px; pointer-events: none; }
.legend i { display: inline-block; width: 22px; height: 0; vertical-align: middle; margin-right: 6px; border-top: 3px solid #b08a55; }
.legend i.tunnel { border-top: 2px dashed #77727f; }
.legend i.shaft { border-top: 2px dotted #9a6ad0; }
.legend i.lower { border-top: 2px dashed #4f8a9a; }
.way { stroke: #08070b; stroke-width: 1; cursor: pointer; }
.way:hover { stroke: #ecd57e; }
.way.dest { stroke: #ecd57e; stroke-width: 2.5; }
.side { cursor: pointer; }
.side circle { stroke: #08070b; stroke-width: 1; }
.side.dest circle { stroke: #f0d58a; stroke-width: 2; }
.side-way { stroke: #8a8276; stroke-width: 1.2; stroke-dasharray: 2 2; }
.side text { fill: #c9c2b2; font-size: 11px; font-style: italic; paint-order: stroke; stroke: #08070b; stroke-width: 3px; }
.legend .side-key { display: inline-block; width: 8px; height: 8px; margin: 0 10px 0 6px; background: #e8c46a; border-radius: 50%; vertical-align: middle; }
.legend .way-key { display: inline-block; width: 7px; height: 7px; margin: 0 10px 0 6px; background: #5aa7d8; transform: rotate(45deg); vertical-align: middle; }
</style>
