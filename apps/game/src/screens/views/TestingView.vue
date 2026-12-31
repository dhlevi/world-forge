<script setup lang="ts">
/** The window for trying things out (screens/testing.ts). */
import { computed } from 'vue';
import type { TestingScreen } from '../testing';

const props = defineProps<{ screen: TestingScreen }>();
const screen = props.screen, st = screen.state;
const groups = computed(() => (void st.rev, screen.groups()));
</script>

<template>
  <div class="testing card">
    <header class="row">
      <h2>Try things out</h2>
      <span class="grow" />
      <button @click="screen.close()">Done (Esc)</button>
    </header>
    <p class="dim">For testing. What you do here changes this game for good, so save a copy of it first.</p>
    <section v-for="g in groups" :key="g.name">
      <div class="cc-label">{{ g.name }}</div>
      <p>{{ g.now }}</p>
      <div class="acts">
        <button v-for="t in g.trials" :key="t.id" :disabled="!!t.why" :title="t.why ?? ''" @click="screen.run(t.id)">{{ t.label }}</button>
      </div>
    </section>
    <footer class="msg">{{ st.message }}</footer>
  </div>
</template>

<style scoped>
.testing { width: min(760px, 94vw); max-height: 86vh; overflow: auto; display: flex; flex-direction: column; gap: 10px; }
.testing h2 { margin: 0; font-weight: 500; color: var(--accent); }
.testing p { margin: 3px 0; }
.grow { flex: 1; }
.cc-label { color: var(--dim); font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 4px; }
.acts { display: flex; flex-wrap: wrap; gap: 5px; }
.acts button { padding: 3px 9px; font-size: 0.92em; }
.msg { position: sticky; bottom: 0; background: var(--panel, inherit); color: var(--accent); min-height: 1.4em; }
</style>
