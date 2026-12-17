<script setup lang="ts">
/** A voyage by sea: the passages from the docks, then the days at sea. */
import { computed, nextTick, ref, watch } from 'vue';
import type { VoyageScreen } from '../voyage';
import { moneyWords } from '../../game/quests/words';
import { clockWords } from '../../game/travel-ui';

const props = defineProps<{ screen: VoyageScreen }>();
const screen = props.screen;
const st = screen.state;
const s = screen.play.session;

const passages = computed(() => (void st.rev, screen.passages()));
const atSea = computed(() => (void st.rev, screen.atSea));
const v = computed(() => (void st.rev, screen.voyages.v));
const crewWhy = computed(() => (void st.rev, screen.voyages.crewWhy()));
/** Those going with the wanderer (the people escorted), whose fares are paid with theirs. */
const company = computed(() => (void st.rev, screen.voyages.company()));
const forWhom = computed(() => (company.value.length ? `, for you and ${company.value.length === 1 ? company.value[0] : `${company.value.length} more`}` : ''));

function when(t: number): string {
  const now = s.game.time, d = Math.floor(t / 86400) - Math.floor(now / 86400);
  return `${d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`} at ${clockWords(t)}`;
}
function length(hours: number): string {
  return hours < 24 ? `${hours} hours` : `${Math.round(hours / 24)} days`;
}
const days = computed(() => {
  const x = v.value;
  if (!x) return '';
  const left = Math.max(0, x.hours - x.done);
  return left <= 0 ? 'in harbour' : `${length(left)} to go`;
});
const logEl = ref<HTMLElement | null>(null);
watch(() => st.log.length, () => void nextTick(() => logEl.value?.scrollTo({ top: logEl.value.scrollHeight })));
</script>

<template>
  <div class="voyage card">
    <template v-if="!atSea">
      <header class="row">
        <h2>Passage by sea</h2>
        <span class="grow" />
        <button @click="screen.close()">Leave the docks (Esc)</button>
      </header>
      <div class="list">
      <p v-if="screen.asking()" class="dim">You ask along the quays which ships are sailing, and by what way...</p>
      <p v-else-if="!passages.length" class="dim">No ship sails from here for another port: only fishing boats work these waters.</p>
      <p v-if="company.length && !screen.asking() && passages.length" class="dim small">With you: {{ company.join(', ') }}. Their fares are paid with yours.</p>
      <div v-for="p in (screen.asking() ? [] : passages)" :key="p.to" class="passage">
        <div class="row">
          <b>{{ p.toName }}</b>
          <span class="dim">&nbsp;{{ p.km }} km, {{ p.kind === 'ferry' ? 'by the ferry' : 'by a merchant ship' }}, {{ length(p.hours) }}</span>
        </div>
        <p v-if="p.why" class="dim small">{{ p.why }}</p>
        <template v-else>
          <p class="dim small">Sails {{ when(p.sails) }}.</p>
          <div class="acts">
            <button @click="screen.book(p, 'deck')">On deck ({{ moneyWords(screen.voyages.fareFor(p, 'deck')) }}{{ forWhom }}; bring your own food)</button>
            <button @click="screen.book(p, 'cabin')">A cabin ({{ moneyWords(screen.voyages.fareFor(p, 'cabin')) }}{{ forWhom }}; a bunk and meals)</button>
            <button :disabled="!!crewWhy" :title="crewWhy ?? ''" @click="screen.book(p, 'crew')">Work your passage as a hand (fed, a little pay{{ company.length ? `; ${moneyWords(screen.voyages.fareFor(p, 'crew'))} on deck for ${company.length === 1 ? company[0] : 'the rest'}` : '' }})</button>
          </div>
        </template>
      </div>
      </div>
      <p v-if="st.message" class="msg">{{ st.message }}</p>
    </template>
    <template v-else>
      <header class="row">
        <h2>At sea for {{ v?.toName }}</h2>
        <span class="grow" />
        <span class="dim">{{ v?.cls === 'crew' ? 'as a hand' : v?.cls === 'cabin' ? 'in a cabin' : 'on deck' }}, {{ days }}</span>
      </header>
      <div ref="logEl" class="log">
        <p v-for="(l, i) in st.log" :key="i">{{ l }}</p>
      </div>
      <div v-if="st.event" class="acts">
        <button v-for="(o, i) in st.event.options" :key="o.id" @click="screen.answer(o.id)">{{ i + 1 }}. {{ o.label }}</button>
      </div>
      <div v-else class="acts">
        <button v-if="st.landed" @click="screen.ashore()">Go ashore{{ v?.leaveAt ? '' : ` at ${v?.toName}` }} <kbd>Enter</kbd></button>
        <button v-else :disabled="screen.busy" @click="screen.sailOn()">{{ screen.busy ? 'Under sail...' : v?.kind === 'ferry' ? 'Cross' : 'Sail on a day' }} <kbd>Enter</kbd></button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.voyage { width: min(560px, 94vw); max-height: 85vh; display: flex; flex-direction: column; overflow: hidden; box-sizing: border-box; }
/* The passages scroll within the window, not the page beneath it (from play, 16 December 2026). */
.list { overflow-y: auto; min-height: 0; flex: 1 1 auto; padding-right: 4px; }
.voyage h2 { margin: 0; font-weight: 500; color: var(--accent); }
.passage { margin: 8px 0; padding-top: 6px; border-top: 1px solid rgba(255, 255, 255, 0.08); }
.acts { display: flex; flex-direction: column; gap: 4px; margin: 6px 0; }
.acts button { text-align: left; }
.log { overflow-y: auto; min-height: 0; flex: 1 1 auto; margin: 8px 0; }
.log p { margin: 4px 0; }
.msg { margin: 6px 0; }
.small { font-size: 0.85em; margin: 2px 0; }
</style>
