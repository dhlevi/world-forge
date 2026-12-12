<script setup lang="ts">
/** The spellcrafting window: a new spell from the parts known, worked out and written in the spell book. */
import { computed } from 'vue';
import type { SpellcraftScreen } from '../spellcraft';

const props = defineProps<{ screen: SpellcraftScreen }>();
const screen = props.screen;
const st = screen.state;

const opts = computed(() => {
  void st.version;
  void st.el1;
  void st.el2;
  void st.el3;
  return screen.options();
});
const terms = computed(() => {
  void [st.effect, st.el1, st.el2, st.emit];
  return screen.terms();
});
const sum = computed(() => {
  void [st.when, st.who, st.curse, st.lift];
  void [st.el3, st.effect, st.el1, st.el2, st.form, st.emit, st.duration, st.power, st.components.length, st.name];
  return screen.summary();
});
const proposed = computed(() => {
  void [st.el3, st.effect, st.el1, st.el2, st.form, st.emit, st.power, st.curse];
  return screen.spell().name;
});
</script>

<template>
  <div class="craft card">
    <header class="row">
      <h2>Spellcraft</h2>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <p class="dim small">A spell is made of the parts you know: what it does, the element it works through, how it is sent, how long it lasts, how it is cast and how strong it is. The more complex it is, the harder and dearer it is to cast, and it must be within your skill in its school.</p>
    <div class="grid">
      <label>Effect
        <select v-model="st.effect"><option v-for="o in opts.effects" :key="o.id" :value="o.id">{{ o.name }}</option></select>
      </label>
      <label>Element
        <select v-model="st.el1"><option v-for="o in opts.elements" :key="o.id" :value="o.id">{{ o.name }}</option></select>
      </label>
      <label>Second element
        <select v-model="st.el2"><option value="">none</option><option v-for="o in opts.elements.filter((e) => e.id !== st.el1)" :key="o.id" :value="o.id">{{ o.name }}</option></select>
      </label>
      <label v-if="st.el2">Third element (a named compound only)
        <select v-model="st.el3"><option value="">none</option><option v-for="o in opts.elements.filter((e) => e.id !== st.el1 && e.id !== st.el2)" :key="o.id" :value="o.id">{{ o.name }}</option></select>
      </label>
      <label v-if="opts.forms.length">Water's form
        <select v-model="st.form"><option v-for="o in opts.forms" :key="o.id" :value="o.id">{{ o.name }}</option></select>
      </label>
      <label>Sent
        <select v-model="st.emit"><option v-for="o in opts.emits" :key="o.id" :value="o.id">{{ o.name }}</option></select>
      </label>
      <label>Lasting
        <select v-model="st.duration"><option v-for="o in opts.durations" :key="o.id" :value="o.id">{{ o.name }}</option></select>
      </label>
      <label v-if="terms.placed">Goes off
        <select v-model="st.when"><option v-for="o in terms.whens" :key="o.id" :value="o.id">{{ o.name }}</option></select>
      </label>
      <label v-if="terms.placed">For
        <select v-model="st.who"><option value="all">anyone</option><option value="others">anyone but you</option></select>
      </label>
      <label v-if="terms.curse" class="wide">Curse
        <select v-model="st.curse"><option v-for="o in terms.curses" :key="o.id" :value="o.id">{{ o.name }}</option></select>
      </label>
      <label v-if="terms.curse">Lifted
        <select v-model="st.lift"><option v-for="o in terms.lifts" :key="o.id" :value="o.id">{{ o.name }}</option></select>
      </label>
      <label>Power ({{ st.power }})
        <input v-model.number="st.power" type="range" min="1" max="10" />
      </label>
      <div class="comps">Cast with
        <label v-for="c in opts.components" :key="c.id" class="check"><input type="checkbox" :checked="st.components.includes(c.id)" @change="screen.toggle(c.id)" /> {{ c.name }}</label>
      </div>
      <label class="wide">Name
        <input :value="st.name" :placeholder="proposed" @input="screen.rename(($event.target as HTMLInputElement).value)" />
      </label>
    </div>
    <div class="sum">
      <div>{{ sum.parts }}.</div>
      <div class="small">{{ sum.school }}, complexity {{ sum.complexity }} (you can hold {{ sum.max }}); {{ sum.chance }} in 100 to cast; costs {{ sum.cost }}; about {{ sum.hours }} hours to work out and write.</div>
      <div v-if="sum.why" class="why small">{{ sum.why }}</div>
    </div>
    <div class="row">
      <span class="grow" />
      <button class="primary" :disabled="!!sum.why" @click="screen.write()">Work it out and write it in your spell book</button>
    </div>
    <footer class="msg">{{ st.message }}</footer>
  </div>
</template>

<style scoped>
.craft { width: min(760px, 94vw); max-height: 86vh; overflow: auto; display: flex; flex-direction: column; gap: 8px; }
.craft h2 { margin: 0; font-weight: 500; color: var(--accent); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px 14px; }
.grid label { display: flex; flex-direction: column; gap: 3px; font-size: 0.9em; }
.grid .wide { grid-column: 1 / -1; }
.comps { display: flex; flex-direction: column; gap: 2px; font-size: 0.9em; }
.check { flex-direction: row !important; align-items: center; gap: 6px !important; }
.check input { width: auto; margin: 0; }
.sum { border-top: 1px solid #1c2130; padding-top: 6px; }
.why { color: #c9a26a; }
.small { font-size: 0.85em; }
.msg { color: var(--accent); min-height: 1.2em; font-size: 0.92em; }
</style>
