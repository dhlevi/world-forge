<script setup lang="ts">
/**
 * The time and the wanderer's needs, for the views that cover the map's own panel (the city view;
 * from play, 8 December 2026): the sky, the clock and the weather (from play, 15 December 2026, as
 * the side panel's dial shows them), and health, hunger, thirst, sleep and the rest, as bars with
 * their words.
 */
import type { PlaySession } from '../game/session';
import SkyDial from './SkyDial.vue';

const props = defineProps<{ session: PlaySession }>();
const st = props.session.state;
const hud = props.session.hud;
</script>

<template>
  <div class="needs-panel">
    <SkyDial v-if="st.sky" :sky="st.sky" :clock="hud.clock" :words="st.weather" />
    <div v-else class="clock">{{ hud.clock }}</div>
    <div v-if="st.weather" class="weather dim">{{ st.weather.when }}. {{ st.weather.air }}.</div>
    <div v-if="st.needs.length" class="needs">
      <div v-for="n in st.needs" :key="n.id" class="need" :class="{ bad: n.bar < 0.35, warn: n.bar < 0.6 }">
        <span class="nl">{{ n.label }}</span>
        <span class="nb"><span :style="{ width: `${Math.round(n.bar * 100)}%` }" /></span>
        <span class="nw">{{ n.word }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.needs-panel { display: flex; flex-direction: column; gap: 4px; margin-bottom: 6px; }
.clock { color: var(--accent); }
.weather { font-size: 0.85em; }
</style>
