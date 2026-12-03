<script setup lang="ts">
import { armsImage } from '../../app/heraldry';
/**
 * What the wanderer knows of a realm's history or law, a faith, or a land's nature (screens/
 * lore.ts; worker/lore.ts), as the atlas tells it, but only as far as their knowledge reaches:
 * each part opens at its own level, and those beyond it are named as still to learn. A chronicle
 * shows more of its years the more is known.
 */
import { computed } from 'vue';
import { KNOWLEDGE } from '../../actors/data/skills';
import { harshness } from '../../world/law';
import type { LoreSection } from '../../worker/protocol';
import type { LoreScreen } from '../lore';

const props = defineProps<{ screen: LoreScreen }>();
const screen = props.screen;
const ui = screen.state;
const level = screen.level;

/** The law's punishments, by how harsh its ruling people's law is (world/law.ts). */
function punishments(culture: number | undefined): LoreSection {
  const h = harshness(culture);
  const word = h >= 1.25 ? 'harsh' : h >= 1.05 ? 'stern' : h <= 0.9 ? 'lenient' : 'the usual';
  return {
    title: 'Crimes and their punishments', need: 10,
    paras: [`Its law is ${word}${h >= 1.05 ? ': fines run high, and the cells are long' : h <= 0.9 ? ': fines are light, and mercy is shown' : ''}.`],
    rows: [
      ['Assault', 'A fine to the one struck; days in the cells for what cannot be paid. The stocks for one who brawls again and again.'],
      ['Theft', 'A fine of three times what was taken. A thief taken again is branded on the hand.'],
      ['Killing a beast of another', 'Its worth paid to its owner, and a fine.'],
      ['Resisting arrest', 'Days in the cells, on top of the rest.'],
      ['Debt unpaid', 'The creditor may go to the law; then the law collects, with the cells for what cannot be paid.'],
      ['Murder', 'The rope.'],
    ],
  };
}

const sections = computed(() => {
  const d = ui.doc;
  if (!d) return [];
  const all = d.kind === 'law' ? [...d.sections, punishments(d.culture)] : d.sections;
  return [...all].sort((a, b) => a.need - b.need);
});
/** How many years of a chronicle are known: more with knowledge. */
const chronicleRows = (s: LoreSection) => (s.rows ?? []).slice(0, Math.max(3, Math.floor(level / 4)));
const known = computed(() => sections.value.filter((s) => s.need <= level).length);
</script>

<template>
  <div class="lore card">
    <header class="row">
      <div>
        <div class="title">{{ ui.doc?.title ?? screen.of }}</div>
        <div class="dim">{{ KNOWLEDGE[screen.kind].name }}: {{ Math.round(level) }}<span v-if="ui.doc">; you know {{ known }} of the {{ sections.length }} parts told here.</span></div>
      </div>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <div class="body">
      <p v-if="ui.loading" class="dim">Remembering…</p>
      <p v-else-if="ui.missing" class="dim">You know nothing more of {{ screen.of }} than its name.</p>
      <template v-for="s in sections" :key="s.title">
        <div class="label">{{ s.title }}</div>
        <div v-if="s.need <= level" class="sec">
          <img v-if="s.arms" class="arms" :src="armsImage(s.arms, 96, `lore:${screen.of}:${s.title}`)" :alt="`The arms of ${screen.of}`" />
          <p v-for="(p, i) in s.paras ?? []" :key="'p' + i">{{ p }}</p>
          <table v-if="s.rows"><tr v-for="(r, i) in s.chronicle ? chronicleRows(s) : s.rows" :key="'r' + i"><td class="name">{{ r[0] }}</td><td>{{ r[1] }}</td></tr></table>
          <p v-if="s.chronicle && (s.rows?.length ?? 0) > chronicleRows(s).length" class="locked">Of earlier years you know nothing yet.</p>
          <ul v-if="s.list"><li v-for="(x, i) in s.list" :key="'l' + i">{{ x }}</li></ul>
        </div>
        <p v-else class="locked">You know too little of this yet (it needs {{ s.need }}; you have {{ Math.round(level) }}).</p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.arms { float: right; width: 96px; margin: 0 0 8px 12px; filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.5)); }
.lore { width: min(760px, 92vw); max-height: 86vh; overflow: auto; }
.title { font-size: 1.3em; color: var(--accent); }
.body { display: flex; flex-direction: column; gap: 4px; }
.body p { margin: 2px 0; }
/* A section's own block, so that the arms float beside its text. */
.sec { display: flow-root; }
.body ul { margin: 0; padding-left: 18px; }
.label { color: var(--dim); font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 8px; }
.locked { color: var(--dim); font-style: italic; }
table { border-collapse: collapse; }
td { padding: 2px 12px 2px 0; vertical-align: top; }
td.name { color: var(--accent); white-space: nowrap; }
</style>
