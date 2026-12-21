<script setup lang="ts">
import { TRAITS } from '../../actors/data/traits';
import { WAITS } from '../../rules/conditions';
/** The spellcrafting window: a new spell from the parts known, worked out and written in the spell book. */
import { computed } from 'vue';
import type { SpellcraftScreen } from '../spellcraft';
import SigilFigure from './SigilFigure.vue';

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
const focuses = computed(() => {
  void [st.effect, st.el1, st.el2, st.el3, st.focus, st.version];
  return screen.focuses();
});
const tr = computed(() => {
  void [st.effect, st.el1, st.el2, st.el3, st.emit, st.duration, st.focus, st.trace.next, st.trace.misses, st.trace.on, st.trace.key, st.trace.drawn.length];
  return { s: screen.traceState(), art: screen.art(), n: screen.figure().length, drawn: st.trace.drawn.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ') };
});
/** The pen on the figure: where in its box of 100 the pointer is. */
function penAt(e: PointerEvent, down: boolean): void {
  const el = e.currentTarget as SVGSVGElement, r = el.getBoundingClientRect();
  if (down) el.setPointerCapture(e.pointerId);
  else if (!(e.buttons & 1)) return;
  screen.pen(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100, down);
}
const shapes = computed(() => {
  void [st.focus, st.version];
  return screen.shapes();
});
const terms = computed(() => {
  void [st.effect, st.el1, st.el2, st.emit];
  return screen.terms();
});
const sum = computed(() => {
  void [st.when, st.who, st.curse, st.lift, st.focus, st.dir, st.shape, st.trigger, st.ends, st.toward, st.trait, st.only, st.wait];
  void [st.el3, st.effect, st.el1, st.el2, st.form, st.emit, st.duration, st.power, st.components.length, st.name];
  return screen.summary();
});
const proposed = computed(() => {
  void [st.el3, st.effect, st.el1, st.el2, st.form, st.emit, st.power, st.curse, st.focus, st.shape];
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
    <nav class="tabs">
      <button :class="{ on: st.tab === 'parts' }" @click="screen.setTab('parts')">Its parts</button>
      <button :class="{ on: st.tab === 'figure' }" @click="screen.setTab('figure')">Trace its figure{{ tr.s.done ? (tr.s.bonus ? ` (+${tr.s.bonus})` : ' (traced)') : '' }}</button>
    </nav>
    <template v-if="st.tab === 'parts'">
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
      <label v-if="terms.conditions">Held ready
        <select v-model="st.trigger"><option value="">no: cast at once</option><option v-for="o in terms.triggers" :key="o.id" :value="o.id">{{ o.name }}</option></select>
      </label>
      <label v-if="terms.conditions && st.trigger === 'delay'">Waits
        <select v-model.number="st.wait"><option v-for="w in WAITS" :key="w" :value="w">{{ w }} seconds</option></select>
      </label>
      <label v-if="terms.conditions">Ends
        <select v-model="st.ends"><option value="">as it runs out</option><option v-for="o in terms.endings" :key="o.id" :value="o.id">{{ o.name }}</option></select>
      </label>
      <label v-if="terms.only">Reaches
        <select v-model="st.only"><option value="">all within it</option><option value="allies">only your allies (one more)</option><option value="foes">only your foes (one more)</option></select>
      </label>
      <label v-if="st.focus === 'trait'">Trait
        <select v-model="st.trait"><option v-for="t in TRAITS" :key="t" :value="t">{{ t }}</option></select>
      </label>
      <label v-if="screen.canToward()">Pushes
        <select v-model="st.toward"><option :value="false">away from you</option><option :value="true">towards you (one more)</option></select>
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
      <label v-if="focuses.list.length">Works on
        <select v-model="st.focus"><option value="">nothing in particular</option><option v-for="o in focuses.list" :key="o.id" :value="o.id">{{ o.name }}</option></select>
      </label>
      <label v-if="st.focus === 'form'">Form taken
        <select v-model="st.shape"><option value="">choose a form known</option><option v-for="o in shapes" :key="o.id" :value="o.id">{{ o.name }} (power {{ o.power }})</option></select>
      </label>
      <label v-if="focuses.dirs.length">Way
        <select v-model="st.dir"><option v-for="d in focuses.dirs" :key="d" :value="d">{{ d }}</option></select>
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
    </template>
    <div class="sum">
      <div>{{ sum.parts }}.</div>
      <dl v-if="st.tab === 'parts' && sum.about.length" class="about small">
        <template v-for="l in sum.about" :key="l.label"><dt>{{ l.label }}</dt><dd>{{ l.text }}</dd></template>
      </dl>
      <div class="small">{{ sum.school }}, complexity {{ sum.complexity }} (you can hold {{ sum.max }}); {{ sum.chance }} in 100 to cast; costs {{ sum.cost }}; about {{ sum.hours }} hours to work out and write.</div>
      <div v-if="sum.why" class="why small">{{ sum.why }}</div>
    </div>
    <div v-if="st.tab === 'figure'" class="trace">
      <SigilFigure :art="tr.art" :size="360" class="pad" @pointerdown.prevent="penAt($event, true)" @pointermove="penAt($event, false)">
        <path :d="tr.drawn" class="drawn" />
        <circle v-for="(p, i) in tr.s.points" :key="i" :cx="p[0]" :cy="p[1]" r="3.2" :class="{ pt: true, next: tr.s.next && tr.s.next[0] === p[0] && tr.s.next[1] === p[1], first: !tr.s.on && !tr.s.done && i === 0 }" />
      </SigilFigure>
      <div class="small">
        <p>The spell's figure, in your people's script. Tracing it helps in working the spell out: draw it with the pen held down, from its first point (marked), passing through its points in the order of its strokes. You may lift the pen and set it down again where you stopped. Passing through a point out of turn is a slip.</p>
        <p v-if="tr.s.done">Traced{{ tr.s.misses ? ` with ${tr.s.misses} slip${tr.s.misses > 1 ? 's' : ''}` : ' cleanly' }}: {{ tr.s.bonus ? `+${tr.s.bonus} to working it out` : 'no help' }}.</p>
        <p v-else-if="tr.s.on">{{ st.trace.next }} of {{ tr.n }} points; {{ tr.s.misses }} slip{{ tr.s.misses === 1 ? '' : 's' }}.</p>
        <p class="dim">Cleanly: +10. One or two slips: +5.</p>
        <button @click="screen.startTrace()">Begin again</button>
      </div>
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
.trace { display: flex; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
.trace .pad { touch-action: none; cursor: crosshair; background: #11141c; border-radius: 6px; max-width: 100%; height: auto; }
.trace .drawn { fill: none; stroke: #b8a8ff; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; opacity: 0.85; }
.trace .pt { fill: #2a2f3e; stroke: #b8a8ff; stroke-width: 0.8; }
.trace .pt.next, .trace .pt.first { fill: #b8a8ff; }
.trace .small { flex: 1; min-width: 200px; }
.tabs { display: flex; gap: 4px; border-bottom: 1px solid #1c2130; }
.tabs button.on { outline: 1px solid var(--accent); }
.about { display: grid; grid-template-columns: auto 1fr; gap: 2px 8px; margin: 6px 0; }
.about dt { color: var(--dim); }
.about dd { margin: 0; }
</style>
