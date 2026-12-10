<script setup lang="ts">
/**
 * A place's scene (screens/scene.ts): a picture of its kind over its name, what is seen there and
 * what came of the last deed, and the deeds on offer with their keys. The pictures are drawn
 * placeholders, one for each kind of place, until painted ones are made (backlog I5).
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { SceneScreen } from '../scene';
import { KIND_NAMES } from '../places';

const props = defineProps<{ screen: SceneScreen }>();
const screen = props.screen;
const ui = screen.state;
const place = screen.scene.place;
const lines = computed(() => (void ui.version, screen.lines));
const acts = computed(() => (void ui.version, screen.shown));
/** The picture for the kind of place (its role first: a bathhouse is a shop of its own sort). */
const art = computed(() => {
  const k = place.role === 'bathhouse' ? 'bathhouse' : place.kind;
  return ART[k] ? k : 'building';
});
/** The text and the deeds, as shown: the text kept to its newest line, and whether the deeds run on below. */
const said = ref<HTMLElement | null>(null), list = ref<HTMLElement | null>(null);
const above = ref(false), below = ref(false);
function measure(): void {
  const el = list.value;
  above.value = !!el && el.scrollTop > 2;
  below.value = !!el && el.scrollTop + el.clientHeight < el.scrollHeight - 2;
}
watch([lines, acts], () => nextTick(() => {
  if (said.value) said.value.scrollTop = said.value.scrollHeight;
  measure();
}));
let seen: ResizeObserver | null = null;
onMounted(() => {
  measure();
  if (list.value && typeof ResizeObserver !== 'undefined') (seen = new ResizeObserver(measure)).observe(list.value);
});
onBeforeUnmount(() => seen?.disconnect());
const kindName = computed(() => (KIND_NAMES as Record<string, string>)[place.kind] ?? place.kind);

/** Each picture: a sky, the ground, and the place's shape in ink and wash (a 320 by 120 field). */
const ART: Record<string, { sky: string; ground: string; paths: { d: string; fill?: string; stroke?: string; w?: number }[] }> = {
  inn: { sky: '#e9d9b0', ground: '#9a8a62', paths: [
    { d: 'M70 110 V60 L130 30 L190 60 V110 Z', fill: '#c9a46a', stroke: '#3f3126', w: 2.5 },
    { d: 'M60 62 L130 24 L200 62', fill: 'none', stroke: '#6b3a26', w: 6 },
    { d: 'M115 110 V82 H145 V110', fill: '#5a3a24' }, { d: 'M84 72 h18 v14 h-18 z M158 72 h18 v14 h-18 z', fill: '#f2d27a', stroke: '#3f3126', w: 1.5 },
    { d: 'M200 64 H232 M226 64 V84 M214 84 h24 v18 h-24 z', fill: '#b8322a', stroke: '#3f3126', w: 2 },
  ] },
  tavern: { sky: '#d9c49a', ground: '#7d6e4c', paths: [
    { d: 'M110 108 V52 h70 v56 z', fill: '#c7a36b', stroke: '#3f3126', w: 3 },
    { d: 'M180 62 c22 0 22 34 0 34', fill: 'none', stroke: '#3f3126', w: 6 },
    { d: 'M106 52 c4 -16 16 -10 22 -18 c6 10 18 2 22 14 c8 -8 22 -2 24 8 z', fill: '#f3ead3', stroke: '#3f3126', w: 2 },
    { d: 'M120 62 V100 M140 62 V100 M160 62 V100', stroke: '#8a6a3a', w: 2 },
  ] },
  temple: { sky: '#dfe2e6', ground: '#8f9488', paths: [
    { d: 'M90 110 V62 H230 V110 Z', fill: '#d8d0bc', stroke: '#3f3126', w: 2.5 },
    { d: 'M140 62 V30 L160 8 L180 30 V62', fill: '#cfc6ae', stroke: '#3f3126', w: 2.5 },
    { d: 'M160 2 V16 M154 8 H166', stroke: '#b08a3a', w: 3 },
    { d: 'M150 110 V86 a10 10 0 0 1 20 0 V110', fill: '#5a4a3a' }, { d: 'M106 72 v18 M122 72 v18 M198 72 v18 M214 72 v18', stroke: '#6a6a7a', w: 6 },
  ] },
  market: { sky: '#eedcae', ground: '#a0905e', paths: [
    { d: 'M40 70 L80 54 L120 70 Z M130 74 L170 58 L210 74 Z M220 70 L260 54 L300 70 Z', fill: '#b8322a', stroke: '#3f3126', w: 2 },
    { d: 'M44 70 V104 M116 70 V104 M134 74 V104 M206 74 V104 M224 70 V104 M296 70 V104', stroke: '#3f3126', w: 3 },
    { d: 'M48 92 h64 v12 h-64 z M138 94 h64 v10 h-64 z M228 92 h64 v12 h-64 z', fill: '#c9a46a', stroke: '#3f3126', w: 1.5 },
    { d: 'M60 88 a5 5 0 1 0 0.1 0 M80 88 a5 5 0 1 0 0.1 0 M160 90 a5 5 0 1 0 0.1 0 M250 88 a5 5 0 1 0 0.1 0', fill: '#6f8a45' },
  ] },
  shop: { sky: '#e6d6ae', ground: '#94845a', paths: [
    { d: 'M90 110 V44 H230 V110 Z', fill: '#c7a36b', stroke: '#3f3126', w: 2.5 },
    { d: 'M84 46 L160 18 L236 46', fill: '#7a4a2e', stroke: '#3f3126', w: 2 },
    { d: 'M104 60 h50 v30 h-50 z', fill: '#f2d27a', stroke: '#3f3126', w: 2 }, { d: 'M176 64 h34 v46 h-34 z', fill: '#5a3a24' },
    { d: 'M100 56 c10 8 50 8 60 0', fill: 'none', stroke: '#3b5a7a', w: 4 },
  ] },
  gate: { sky: '#d8dade', ground: '#86806a', paths: [
    { d: 'M70 110 V40 H250 V110 H190 V74 a30 30 0 0 0 -60 0 V110 Z', fill: '#b8b0a0', stroke: '#3f3126', w: 2.5 },
    { d: 'M70 40 v-10 h20 v10 h20 v-10 h20 v10 h20 v-10 h20 v10 h20 v-10 h20 v10 h20 v-10 h20 v10', fill: 'none', stroke: '#3f3126', w: 2.5 },
    { d: 'M138 110 V78 M150 110 V72 M160 110 V70 M170 110 V72 M182 110 V78', stroke: '#5a4a3a', w: 2 },
  ] },
  home: { sky: '#e8dcbc', ground: '#8e8460', paths: [
    { d: 'M110 110 V66 H210 V110 Z', fill: '#d0b384', stroke: '#3f3126', w: 2.5 },
    { d: 'M100 68 L160 30 L220 68 Z', fill: '#b08a3a', stroke: '#3f3126', w: 2.5 },
    { d: 'M150 110 V86 h20 v24', fill: '#5a3a24' }, { d: 'M122 78 h18 v14 h-18 z', fill: '#f2d27a', stroke: '#3f3126', w: 1.5 },
    { d: 'M190 46 V30 h10 V54', fill: '#8a7a6a', stroke: '#3f3126', w: 2 },
  ] },
  bathhouse: { sky: '#dfe4e2', ground: '#8f948a', paths: [
    { d: 'M80 110 V58 H240 V110 Z', fill: '#d8d0bc', stroke: '#3f3126', w: 2.5 },
    { d: 'M72 60 a88 30 0 0 1 176 0', fill: '#b8b0a0', stroke: '#3f3126', w: 2.5 },
    { d: 'M110 92 c10 -6 20 6 30 0 c10 -6 20 6 30 0 c10 -6 20 6 30 0', fill: 'none', stroke: '#3b5a7a', w: 3 },
    { d: 'M130 50 c-6 -10 6 -14 0 -24 M160 48 c-6 -10 6 -14 0 -24 M190 50 c-6 -10 6 -14 0 -24', fill: 'none', stroke: '#9aa0a8', w: 2 },
  ] },
  building: { sky: '#e4d8b8', ground: '#8e8460', paths: [
    { d: 'M100 110 V56 H220 V110 Z', fill: '#c9b48a', stroke: '#3f3126', w: 2.5 },
    { d: 'M92 58 L160 26 L228 58 Z', fill: '#8a5a3a', stroke: '#3f3126', w: 2.5 },
    { d: 'M148 110 V84 h24 v26', fill: '#5a3a24' }, { d: 'M112 70 h16 v14 h-16 z M192 70 h16 v14 h-16 z', fill: '#f2d27a', stroke: '#3f3126', w: 1.5 },
  ] },
};
ART.civic = ART.building;
ART.guild = ART.shop;
ART.keep = ART.gate;
/** A gaming den or bawdy house: a narrow house, its shutters closed, a lamp by the door. */
ART.den = { sky: '#cdb894', ground: '#6e6044', paths: [
  { d: 'M120 110 V48 H200 V110 Z', fill: '#b89a6a', stroke: '#3f3126', w: 2.5 },
  { d: 'M112 50 L160 22 L208 50 Z', fill: '#6b3a26', stroke: '#3f3126', w: 2.5 },
  { d: 'M150 110 V82 h20 v28', fill: '#4a2e1e' }, { d: 'M130 60 h16 v14 h-16 z M174 60 h16 v14 h-16 z', fill: '#5a3a24', stroke: '#3f3126', w: 1.5 },
  { d: 'M176 84 v-8 M170 84 h12 v10 h-12 z', fill: '#c8502a', stroke: '#3f3126', w: 1.5 },
] };
</script>

<template>
  <div class="scene card">
    <svg class="art" viewBox="0 0 320 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="320" height="120" :fill="ART[art].sky" />
      <rect y="104" width="320" height="16" :fill="ART[art].ground" />
      <path v-for="(p, i) in ART[art].paths" :key="i" :d="p.d" :fill="p.fill ?? 'none'" :stroke="p.stroke ?? 'none'" :stroke-width="p.w ?? 0" stroke-linejoin="round" stroke-linecap="round" />
    </svg>
    <header class="row">
      <div>
        <div class="name">{{ place.name }}</div>
        <div class="dim">{{ kindName }}<template v-if="place.quarter">, {{ place.quarter }}</template></div>
      </div>
      <span class="grow" />
      <button @click="screen.close()">Close <kbd>Esc</kbd></button>
    </header>
    <div ref="said" class="said">
      <p v-for="(l, i) in lines" :key="i" :class="{ last: i === lines.length - 1 && lines.length > 2 }">{{ l }}</p>
    </div>
    <div class="acts-wrap" :class="{ above, below }">
    <div ref="list" class="acts" @scroll="measure">
      <button v-for="a in acts" :key="a.id" :disabled="!!a.disabled" :title="a.disabled ?? ''" @click="screen.act(a.id)">
        <kbd v-if="a.key">{{ a.key }}</kbd> {{ a.label }}<span v-if="a.disabled" class="why"> ({{ a.disabled }})</span>
      </button>
    </div>
    </div>
    <div v-if="below || above" class="more dim">{{ below ? 'More below' : 'The top is above' }}: scroll, or <kbd>↑</kbd> <kbd>↓</kbd> <kbd>PgUp</kbd> <kbd>PgDn</kbd></div>
  </div>
</template>

<style scoped>
.scene { width: min(620px, 94vw); max-height: 90vh; display: flex; flex-direction: column; gap: 10px; padding: 0 0 14px; overflow: hidden; }
/* The picture gives way first on a short screen; the text keeps its room, and the deeds scroll. */
.art { width: 100%; height: clamp(56px, 16vh, 150px); flex: 0 0 auto; display: block; border-bottom: 2px solid #3f3126; }
header, .said, .acts, .more { padding: 0 16px; }
header { flex: 0 0 auto; }
header { align-items: flex-start; flex-wrap: nowrap; }
.name { font-size: 1.35em; color: var(--accent); }
.grow { flex: 1; }
.said { flex: 0 0 auto; max-height: 30vh; overflow: auto; }
.said p { margin: 3px 0; }
.said p.last { color: var(--accent); }
.acts-wrap { position: relative; flex: 1 1 auto; min-height: 120px; display: flex; flex-direction: column; }
.acts { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 3px; overflow: auto; }
/* A shade at an edge where the deeds run on out of sight. */
.acts-wrap::before, .acts-wrap::after { content: ''; position: absolute; left: 0; right: 0; height: 28px; pointer-events: none; opacity: 0; transition: opacity 0.15s; }
.acts-wrap::before { top: 0; background: linear-gradient(var(--panel, #1b1e2a), transparent); }
.acts-wrap::after { bottom: 0; background: linear-gradient(transparent, var(--panel, #1b1e2a)); }
.acts-wrap.above::before, .acts-wrap.below::after { opacity: 1; }
.more { flex: 0 0 auto; font-size: 0.85em; text-align: right; }
.more kbd { font: inherit; font-size: 0.85em; border: 1px solid var(--line); border-radius: 4px; padding: 0 4px; }
.acts button { text-align: left; }
.acts kbd { font: inherit; font-size: 0.8em; color: var(--dim); background: var(--bg); border: 1px solid var(--line); border-radius: 4px; padding: 0 6px; margin-right: 4px; }
.acts .why { color: var(--dim); font-size: 0.9em; }
</style>
