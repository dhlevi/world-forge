<script setup lang="ts">
/**
 * The time and the wanderer's needs, for the views that cover the map's own panel (the city view;
 * from play, 8 December 2026): the clock, and health, hunger, thirst, sleep and the rest, as bars
 * with their words, as the side panel shows them.
 */
import type { PlaySession } from '../game/session';

const props = defineProps<{ session: PlaySession }>();
const st = props.session.state;
const hud = props.session.hud;
</script>

<template>
  <div class="needs-panel">
    <div class="clock">{{ hud.clock }}</div>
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
</style>
