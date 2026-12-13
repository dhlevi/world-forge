<script setup lang="ts">
/** The sigils window: the names known, their figures, and drawing a sigil of one. */
import { computed } from 'vue';
import type { SigilsScreen } from '../sigils';
import SigilFigure from './SigilFigure.vue';

const props = defineProps<{ screen: SigilsScreen }>();
const screen = props.screen;
const st = screen.state;
const rows = computed(() => {
  void st.version;
  return screen.rows();
});
const carried = computed(() => {
  void st.version;
  return screen.carried();
});
</script>

<template>
  <div class="sig card">
    <header class="row">
      <h2>Sigils</h2>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <p class="dim small">A sigil of a person's true name, drawn in their people's script, lets a curse, a scrying or a calling reach them through it (the cast window offers "the one named").</p>
    <p v-if="carried.length" class="small">Carried: {{ carried.join(', ') }}.</p>
    <p v-if="!rows.length" class="dim">You know no one's name yet: people tell you their names as you talk with them.</p>
    <div v-for="r in rows" :key="r.id" class="line">
      <SigilFigure :art="r.art" :size="110" />
      <div class="who">
        <b>{{ r.given }}</b> <span class="dim">({{ r.people }})</span>
        <div class="small dim">{{ r.note }}</div>
      </div>
      <span class="grow" />
      <button :disabled="!!r.why" :title="r.why ?? ''" @click="screen.draw(r.id)">Draw a sigil (an hour)</button>
    </div>
    <footer class="msg">{{ st.message }}</footer>
  </div>
</template>

<style scoped>
.sig { width: min(760px, 94vw); max-height: 86vh; overflow: auto; display: flex; flex-direction: column; gap: 6px; }
.sig h2 { margin: 0; font-weight: 500; color: var(--accent); }
.line { display: flex; align-items: center; gap: 10px; padding: 4px; border-bottom: 1px solid #1c2130; }
.small { font-size: 0.85em; }
.msg { color: var(--accent); min-height: 1.2em; font-size: 0.92em; }
</style>
