<script setup lang="ts">
/** The wanderer's company, and their army (screens/warband.ts): each part of it in words, with what may be done. */
import { computed, ref } from 'vue';
import type { WarbandScreen } from '../warband';
import { moneyText } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';

const props = defineProps<{ screen: WarbandScreen }>();
const screen = props.screen, st = screen.state;
const parts = computed(() => (void st.rev, screen.sections));
const money = computed(() => (void st.rev, screen.play.session.player?.get(Inventory)?.money() ?? 0));
/** Words of the wanderer's own, for an act that asks for them. */
const words = ref('');
function say(id: string): void {
  if (!words.value.trim()) return;
  screen.act(`${id}:${words.value.trim()}`);
  words.value = '';
}
</script>

<template>
  <div class="warband card">
    <header class="row">
      <h2>{{ screen.title }}</h2>
      <span class="grow" />
      <span class="dim">You have {{ moneyText(money) }}</span>
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <p v-if="!parts.length" class="dim">You have no soldiers. They are to be had in towns, for a good deal of coin; or an army gives a company to its captains.</p>
    <section v-for="x in parts" :key="x.title">
      <h3>{{ x.title }}</h3>
      <p v-for="(l, i) in x.lines" :key="i" class="small">{{ l }}</p>
      <div v-if="x.acts.length" class="acts">
        <span v-for="a in x.acts.filter((q) => q.ask)" :key="`q:${a.id}`" class="asked"><input v-model="words" :placeholder="a.ask" maxlength="28" @keydown.stop @keydown.enter="say(a.id)" /><button :disabled="!words.trim()" @click="say(a.id)">{{ a.label }}</button></span>
        <button v-for="a in x.acts.filter((q) => !q.ask)" :key="a.id" :disabled="!!a.why" :title="a.why ?? ''" @click="screen.act(a.id, a.sure)">{{ st.sure === a.id ? `${a.label}: are you sure?` : a.label }}</button>
      </div>
      <template v-for="a in x.acts" :key="`s:${a.id}`"><p v-for="(l, i) in st.sure === a.id ? a.says ?? [] : []" :key="i" class="small says">{{ l }}</p></template>
    </section>
    <footer v-if="st.message" class="msg">{{ st.message }}</footer>
  </div>
</template>

<style scoped>
.warband { width: min(760px, 94vw); max-height: 86vh; overflow: auto; }
h2 { margin: 0; font-weight: 500; color: var(--accent); }
h3 { margin: 12px 0 2px; font-weight: 500; }
.grow { flex: 1; }
.small { font-size: 0.92em; margin: 3px 0; }
.acts { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 5px; }
.acts button { padding: 3px 9px; font-size: 0.9em; }
.asked { display: inline-flex; gap: 4px; }
.asked input { width: 190px; }
.says { color: #d9a441; }
.msg { color: var(--accent); min-height: 1.3em; margin-top: 8px; position: sticky; bottom: 0; background: var(--panel); }
</style>
