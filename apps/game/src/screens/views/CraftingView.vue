<script setup lang="ts">
/** The crafting window: the recipes known, by craft, with what each needs and gives, and the work. */
import { computed } from 'vue';
import ItemIcon from '../../components/ItemIcon.vue';
import type { CraftingScreen, CraftRow } from '../crafting';
import { CRAFT_NAMES } from '../../rules/crafting';

const props = defineProps<{ screen: CraftingScreen }>();
const screen = props.screen;
const st = screen.state;

/** The skills the recipes known are worked with, for the tabs (from play, 13 December 2026: the list grows long). */
const tabs = computed(() => {
  void st.version;
  const n = new Map<string, number>();
  for (const r of screen.rows()) n.set(r.skill, (n.get(r.skill) ?? 0) + (r.why ? 0 : 1));
  return [...n].sort((x, y) => x[0].localeCompare(y[0])).map(([skill, ready]) => ({ skill, ready }));
});
const groups = computed(() => {
  void st.version;
  void st.tab;
  const out: { craft: string; name: string; rows: CraftRow[] }[] = [];
  const tab = tabs.value.some((t) => t.skill === st.tab) ? st.tab : (tabs.value[0]?.skill ?? '');
  for (const r of screen.rows()) {
    if (tab && r.skill !== tab) continue;
    let g = out.find((x) => x.craft === r.craft);
    if (!g) out.push((g = { craft: r.craft, name: CRAFT_NAMES[r.craft] ?? r.craft, rows: [] }));
    g.rows.push(r);
  }
  return out;
});
const bench = computed(() => {
  void st.version;
  return screen.bench();
});
const time = (m: number) => (m >= 90 ? `${Math.round(m / 30) / 2} hours` : `${m} min`);
</script>

<template>
  <div class="craft card">
    <header class="row">
      <h2>Crafting</h2>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <p class="dim small">
      What you carry, what lies beside you, and what your cart or mule holds beside you can be worked.
      <template v-if="bench">You are at {{ bench }}.</template>
      <template v-else>A craftsman will hire you {{ screen.benchNames() }} by the hour: ask at their workshop.</template>
    </p>
    <nav v-if="tabs.length > 1" class="tabs">
      <button v-for="t in tabs" :key="t.skill" :class="{ on: (tabs.some((x) => x.skill === st.tab) ? st.tab : tabs[0].skill) === t.skill }" @click="screen.setTab(t.skill)">{{ t.skill }} <span class="dim">({{ t.ready }})</span></button>
    </nav>
    <section v-for="g in groups" :key="g.craft">
      <div class="cc-label">{{ g.name }}</div>
      <div v-for="r in g.rows" :key="r.key" class="recipe" :class="{ off: !!r.why }">
        <ItemIcon v-if="r.icon" :item="r.icon" :size="32" />
        <div class="what">
          <div><b>{{ r.name }}</b> <span class="dim">({{ r.skill }}, {{ r.chance }} in 100, {{ time(r.minutes) }})</span></div>
          <div class="small">Uses {{ r.uses }}; gives {{ r.gives }}.<template v-if="r.tools !== 'none'"> Tools: {{ r.tools }}.</template></div>
          <div v-if="r.why" class="small why">{{ r.why }}</div>
          <div v-else-if="r.about" class="small dim">{{ r.about }}</div>
        </div>
        <div class="go">
          <input v-model.number="st.times[r.key]" type="number" min="1" max="20" placeholder="1" :disabled="!!r.why" title="How many times" />
          <button v-if="r.unlearnt === 'workout'" @click="screen.workOut(r.key)">Work it out</button>
          <button v-else class="primary" :disabled="!!r.why" :title="r.why ?? ''" @click="screen.make(r.key)">Make</button>
        </div>
      </div>
    </section>
    <p v-if="!groups.length" class="dim">You know no crafts yet.</p>
    <footer class="msg">{{ st.message }}</footer>
  </div>
</template>

<style scoped>
.craft { width: min(860px, 94vw); max-height: 86vh; overflow: auto; display: flex; flex-direction: column; gap: 6px; }
.craft h2 { margin: 0; font-weight: 500; color: var(--accent); }
.recipe { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 6px 4px; border-bottom: 1px solid #1c2130; }
.recipe.off { opacity: 0.6; }
.what { flex: 1; min-width: 0; }
.go { display: flex; gap: 6px; align-items: center; flex: none; }
.go input { width: 3.5em; }
.why { color: #c9a26a; }
.cc-label { color: var(--dim); font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 10px; }
.small { font-size: 0.85em; }
.msg { color: var(--accent); min-height: 1.2em; font-size: 0.92em; }
@media (max-width: 640px) { .recipe { flex-direction: column; align-items: stretch; } }
.tabs { display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid #1c2130; padding-bottom: 6px; }
.tabs button.on { outline: 1px solid var(--accent); color: var(--accent); }
</style>
