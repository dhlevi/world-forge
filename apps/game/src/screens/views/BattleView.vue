<script setup lang="ts">
/** A battle, from where one stands in it (screens/battle.ts): what has happened, the order given, and what may be done. */
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import type { BattleScreen } from '../battle';

const props = defineProps<{ screen: BattleScreen }>();
const screen = props.screen;
const ui = screen.state;
const b = computed(() => (void ui.rev, screen.battles.b));
const log = computed(() => (void ui.rev, [...(screen.battles.b?.log ?? [])]));
const asks = computed(() => (void ui.rev, screen.battles.asks()));
const acts = computed(() => (void ui.rev, screen.shown));
const title = computed(() => (!b.value ? '' : b.value.side === 'field' ? `The battle by ${b.value.town.name}` : b.value.side === 'storm' ? `Under the walls of ${b.value.town.name}` : `On the walls of ${b.value.town.name}`));
const said = ref<HTMLElement | null>(null);
const last = () => nextTick(() => {
  if (said.value) said.value.scrollTop = said.value.scrollHeight;
});
watch(log, last);
onMounted(last);
</script>

<template>
  <div class="battle card">
    <svg class="art" viewBox="0 0 320 80" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="320" height="80" fill="#cdbf9a" />
      <path d="M0 52 Q80 40 160 50 T320 46 V80 H0 Z" fill="#8a7d58" />
      <path d="M0 62 Q90 54 180 62 T320 58 V80 H0 Z" fill="#6c6144" />
      <path v-if="b && b.side !== 'field'" d="M190 52 V22 h10 v6 h10 v-6 h10 v6 h10 v-6 h10 v6 h10 v-6 h10 v6 h10 v-6 h50 v34 z" fill="#a9a08c" stroke="#3f3126" stroke-width="2" />
      <path v-for="i in 14" :key="i" :d="`M${14 + i * 10} 64 L${20 + i * 10} ${30 + ((i * 7) % 9)}`" stroke="#3f3126" stroke-width="1.6" />
      <path v-for="i in 12" v-show="b?.side === 'field'" :key="`f${i}`" :d="`M${300 - i * 9} 58 L${294 - i * 9} ${30 + ((i * 5) % 8)}`" stroke="#6b3a26" stroke-width="1.4" />
      <path d="M60 62 V16 h22 l-6 7 l6 7 h-22" fill="#b8322a" stroke="#3f3126" stroke-width="1.6" />
    </svg>
    <header>
      <div class="name">{{ title }}</div>
    </header>
    <div ref="said" class="said">
      <p v-for="(l, i) in log" :key="i" :class="{ last: i === log.length - 1 && log.length > 1 }">{{ l }}</p>
    </div>
    <p v-if="asks" class="asks">{{ asks }}</p>
    <div class="acts">
      <button v-for="a in acts" :key="a.id" :disabled="!!a.why" :title="a.why ?? ''" @click="screen.answer(a.id)">
        <kbd>{{ a.key }}</kbd> {{ a.label }}<span v-if="a.why" class="why"> ({{ a.why }})</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.battle { width: min(620px, 94vw); max-height: 90vh; display: flex; flex-direction: column; gap: 10px; padding: 0 0 14px; overflow: hidden; }
.art { width: 100%; height: clamp(48px, 13vh, 110px); flex: 0 0 auto; display: block; border-bottom: 2px solid #3f3126; }
header, .said, .asks, .acts { padding: 0 16px; }
.name { font-size: 1.35em; color: var(--accent); }
.said { flex: 1 1 auto; min-height: 60px; max-height: 42vh; overflow: auto; }
.said p { margin: 4px 0; }
.said p.last { color: var(--accent); }
.asks { margin: 0; font-style: italic; }
.acts { display: flex; flex-direction: column; gap: 3px; }
.acts button { text-align: left; }
.acts kbd { font: inherit; font-size: 0.8em; color: var(--dim); background: var(--bg); border: 1px solid var(--line); border-radius: 4px; padding: 0 6px; margin-right: 4px; }
.acts .why { color: var(--dim); font-size: 0.9em; }
</style>
