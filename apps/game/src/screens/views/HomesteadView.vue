<script setup lang="ts">
/** What can be built, or made for the house, at a spot of the homestead. */
import type { HomesteadScreen } from '../homestead';

const props = defineProps<{ screen: HomesteadScreen }>();
const screen = props.screen;
const offers = screen.offers();
</script>

<template>
  <div class="homestead card">
    <header class="row">
      <h2>{{ screen.what === 'build' ? 'Build something here' : 'Make something for the house' }}</h2>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <p class="dim small">{{ screen.what === 'build' ? 'A building is staked out first, its door toward you; then bring its materials and set them down on its ground or beside it. The smaller things are made of what you carry or have beside you.' : 'Of what you carry, and what lies in the house or beside you.' }}</p>
    <ul>
      <li v-for="o in offers" :key="o.id">
        <button :disabled="!!o.why" @click="screen.choose(o.id)">{{ o.name }}</button>
        <div>
          <p>{{ o.about }}</p>
          <p class="dim small">{{ o.needs }}. {{ o.work }}.</p>
          <p v-if="o.why" class="why small">{{ o.why }}</p>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.homestead { width: min(640px, 94vw); max-height: 86vh; overflow-y: auto; }
.homestead h2 { margin: 0; font-weight: 500; color: var(--accent); }
ul { list-style: none; margin: 8px 0 0; padding: 0; }
li { display: grid; grid-template-columns: 170px 1fr; gap: 10px; padding: 8px 0; border-top: 1px solid var(--line, #0002); align-items: start; }
li button { text-align: left; }
li p { margin: 0 0 2px; }
.small { font-size: 0.85em; }
.why { color: var(--warn, #b5542e); }
@media (max-width: 520px) { li { grid-template-columns: 1fr; } }
</style>
