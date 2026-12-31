<script setup lang="ts">
/** A map opened (screens/chart.ts): its ground as the travel map draws it, under cloud where the map has nothing. */
import { computed, ref, shallowRef } from 'vue';
import WorldView from '../../components/WorldView.vue';
import { MAPS } from '../../actors/items/charts';
import { cap } from '../../util';
import type { TravelArea } from '../../worker/protocol';
import type { ChartScreen } from '../chart';

const props = defineProps<{ screen: ChartScreen }>();
const screen = props.screen, st = screen.state;
const map = ref<InstanceType<typeof WorldView>>();
const area = shallowRef<TravelArea | null>(null);
const chart = computed(() => (void st.version, screen.chart));
const levels = computed(() => (chart.value ? [0.6, 1.2, 2.3].map((k) => k * chart.value!.km) : []));
const level = ref(2);
let asked = 0;
/** The roads and settlements of what is in view. */
async function onView(b: { west: number; south: number; east: number; north: number; km: number }): Promise<void> {
  const mine = ++asked, a = await screen.play.app.worker.requestArea({ west: b.west, south: b.south, east: b.east, north: b.north }, b.km < 45);
  if (mine === asked) area.value = a;
}
</script>

<template>
  <div class="chart card">
    <header class="row">
      <h2>{{ cap(screen.item.name ?? 'A map') }}</h2>
      <span class="grow" />
      <button @click="map?.zoomIn()">+</button>
      <button @click="map?.zoomOut()">&minus;</button>
      <button @click="screen.close()">Put it away (Esc)</button>
    </header>
    <WorldView
      v-if="chart && st.version" ref="map" class="sheet" :starts="[]" layer="fantasy" :request-tile="screen.play.app.worker.requestTile"
      :centre="[chart.lon, chart.lat]" :area="area" :levels="levels" :level="level" :fog="(lon, lat) => screen.fog(lon, lat)" :fog-version="st.version"
      @view="onView" @level="(i: number) => (level = i)"
    />
    <p>{{ st.said || 'You unroll it.' }}</p>
    <p v-if="chart" class="dim">{{ MAPS[chart.k].km === chart.km ? `${chart.km} km about ${chart.of}` : `Some ${chart.km} km of ${chart.of}` }}{{ screen.item.maker ? `; drawn by ${screen.item.maker}` : '' }}.</p>
  </div>
</template>

<style scoped>
.chart { width: min(860px, 94vw); display: flex; flex-direction: column; gap: 8px; }
.chart h2 { margin: 0; font-weight: 500; color: var(--accent); }
.chart p { margin: 0; }
.grow { flex: 1; }
.sheet { position: relative; height: min(62vh, 620px); border: 1px solid var(--line); border-radius: 4px; overflow: hidden; }
</style>
