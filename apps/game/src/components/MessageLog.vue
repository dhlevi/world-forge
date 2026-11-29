<script setup lang="ts">
/**
 * The last few lines of the log, over the map's corner (the newest last and plainest). A line said
 * more than once lately shows how many times (game/game.ts, say). It folds down to its newest line
 * (the button, or L on the travel map: components/TravelView.vue), and the choice is remembered in
 * this browser (from play, 29 November 2026).
 */
import { computed } from 'vue';

const props = defineProps<{
  log: { t: string; text: string; tip?: string; tone?: string; n?: number }[];
  /** Folded to its newest line. */
  folded?: boolean;
}>();
const emit = defineEmits<{ fold: [] }>();
const LINES = 8;
const last = computed(() => props.log.slice(props.folded ? -1 : -LINES));
</script>

<template>
  <div v-if="last.length" class="log" :class="{ folded }">
    <button class="fold" :title="folded ? 'Show more of the log' : 'Fold the log to its newest line'" @click="emit('fold')">{{ folded ? '+' : '-' }}</button>
    <div v-for="(m, i) in last" :key="i" :class="[{ tipped: !!m.tip }, m.tone ? `tone-${m.tone}` : '']" :title="m.tip ?? ''" :style="{ opacity: folded ? 1 : 0.45 + (0.55 * (i + 1)) / last.length }">
      <span class="t">{{ m.t.split(', ')[1] }}</span> {{ m.text }}<span v-if="m.n && m.n > 1" class="n"> &times;{{ m.n }}</span>
    </div>
  </div>
</template>
