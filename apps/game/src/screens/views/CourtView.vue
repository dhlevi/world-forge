<script setup lang="ts">
/** The arrest and the court: who holds the wanderer, the charges, the sentence, and the choices. */
import { computed } from 'vue';
import type { CourtScreen } from '../court';
import { moneyWords } from '../../game/quests/words';

const props = defineProps<{ screen: CourtScreen }>();
const screen = props.screen;
const view = computed(() => screen.shown());
</script>

<template>
  <div v-if="view" class="court card">
    <header><h2>{{ view.title }}</h2></header>
    <p v-for="(l, i) in view.lines" :key="i">{{ l }}</p>
    <p v-if="view.charges && view.stage !== 'done'" class="dim">Charged with {{ view.charges }}.<template v-if="view.fine"> Fine {{ moneyWords(view.fine) }}; your purse holds {{ moneyWords(view.purse) }}.</template></p>
    <div class="acts">
      <button v-for="(o, i) in view.options" :key="o.id" :disabled="!!o.why" :title="o.why ?? ''" @click="screen.choose(o.id)">{{ i + 1 }}. {{ o.label }}</button>
    </div>
    <p class="dim small">Breaking free or fighting is resisting arrest, and is added to the charges.</p>
  </div>
</template>

<style scoped>
.court { width: min(520px, 92vw); }
.court h2 { margin: 0 0 6px; font-weight: 500; color: var(--accent); }
.court p { margin: 4px 0; }
.acts { display: flex; flex-direction: column; gap: 4px; margin: 10px 0 6px; }
.acts button { text-align: left; }
.small { font-size: 0.85em; }
</style>
