<script setup lang="ts">
/** The imbuing window: a spell laid into a thing, held by an anchor, by the wanderer or an artificer. */
import { computed } from 'vue';
import type { ImbueScreen } from '../imbue';
import { moneyText } from '../../actors/components';

const props = defineProps<{ screen: ImbueScreen }>();
const screen = props.screen;
const st = screen.state;

const spells = computed(() => {
  void st.version;
  return screen.spells();
});
const modes = computed(() => {
  void [st.spell, st.version];
  return screen.modes();
});
const vessels = computed(() => {
  void [st.mode, st.version];
  return screen.vessels();
});
const anchors = computed(() => {
  void [st.vessel, st.version];
  return screen.anchors();
});
const plan = computed(() => {
  void [st.spell, st.mode, st.vessel, st.anchor, st.version];
  return screen.plan();
});
</script>

<template>
  <div class="imbue card">
    <header class="row">
      <h2>{{ screen.artificer ? `The artificer at ${screen.artificer.name}` : 'Imbue a thing' }}</h2>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <p v-if="!spells.length" class="dim">{{ screen.artificer ? 'The artificer has no spells to lay.' : 'You know no spells to lay in a thing.' }}</p>
    <div v-else class="grid">
      <label>Spell
        <select v-model.number="st.spell">
          <option v-for="(sp, i) in spells" :key="sp.name" :value="i">{{ sp.name }}</option>
        </select>
      </label>
      <label>How it acts
        <select v-model="st.mode">
          <option v-for="m in modes" :key="m.id" :value="m.id" :disabled="!!m.why" :title="m.why ?? ''">{{ m.label }}</option>
        </select>
      </label>
      <label>Laid in
        <select v-model="st.vessel">
          <option value="">(choose a thing you carry)</option>
          <option v-for="v in vessels" :key="v.uid" :value="v.uid">{{ v.label }}</option>
        </select>
      </label>
      <label>Held by
        <select v-model="st.anchor">
          <option value="">(choose an anchor)</option>
          <option v-for="a in anchors" :key="a.id" :value="a.id">{{ a.label }}</option>
        </select>
      </label>
    </div>
    <div v-if="plan" class="sum small">
      <div>Complexity {{ plan.complexity }}<span v-if="plan.capComplexity">; the anchor holds {{ plan.capComplexity }} and power {{ plan.power }}</span><span v-if="plan.crack > 0 && plan.crack < 1">; {{ Math.round(plan.crack * 100) }} in 100 it cracks</span>.</div>
      <div v-if="screen.artificer">The artificer's fee: {{ moneyText(plan.fee) }}; {{ plan.hours }} hours.</div>
      <div v-else>Artificing: {{ plan.chance }} in 100; {{ plan.hours }} hours at an artificer's bench; costs {{ plan.mind }} of the mind{{ plan.over ? `, worked over ${plan.over}` : '' }}.</div>
      <div v-if="plan.why" class="why">{{ plan.why }}</div>
    </div>
    <div class="row">
      <button class="primary" :disabled="!plan || !!plan.why" @click="screen.imbue()">{{ screen.artificer ? 'Have it done' : 'Imbue it' }}</button>
    </div>
    <footer class="msg">{{ st.message }}</footer>
  </div>
</template>

<style scoped>
.imbue { width: min(760px, 94vw); max-height: 86vh; overflow: auto; display: flex; flex-direction: column; gap: 8px; }
.imbue h2 { margin: 0; font-weight: 500; color: var(--accent); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px 14px; }
.grid label { display: flex; flex-direction: column; gap: 3px; font-size: 0.9em; }
.sum { border-top: 1px solid #1c2130; padding-top: 6px; }
.why { color: #c9a26a; }
.small { font-size: 0.85em; }
.msg { color: var(--accent); min-height: 1.2em; font-size: 0.92em; }
</style>
