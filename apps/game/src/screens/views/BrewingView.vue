<script setup lang="ts">
/** The brewing window (screens/brewing.ts): the ingredients carried, the base, the apparatus, the forecast, and the brews made before. */
import { computed } from 'vue';
import type { BrewingScreen } from '../brewing';

const props = defineProps<{ screen: BrewingScreen }>();
const screen = props.screen;
const ui = screen.state;
const ings = computed(() => (void ui.version, screen.ingredients));
const app = computed(() => (void ui.version, screen.apparatus));
const fc = computed(() => (void ui.version, screen.forecast));
const brews = computed(() => (void ui.version, screen.brews));
const lines = computed(() => (void ui.version, ui.lines.slice(-4)));
const makes = computed(() => (void ui.version, screen.makes));
</script>

<template>
  <div class="brewing card">
    <header class="row">
      <div class="name">Brewing</div>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <p class="dim small">Grind two to four ingredients together into a base, and pour the brew into an empty vial. What two or more of them share is drawn out and strengthened; what only one has is weakened, or lost. The apparatus and your Alchemy make it stronger and purer.</p>
    <p v-for="(l, i) in app" :key="i" class="dim">{{ l }}</p>
    <div class="cols">
      <div class="list">
        <h3>Ingredients (1 to 9)</h3>
        <p v-if="!ings.length" class="dim">You carry no ingredients. Forage with Herbalism, or buy from an apothecary.</p>
        <button v-for="(x, i) in ings" :key="x.uid" :class="{ on: ui.picked.includes(x.uid) }" :title="x.known" @click="screen.toggle(x.uid)">
          <kbd v-if="i < 9">{{ i + 1 }}</kbd> {{ x.name }}
        </button>
      </div>
      <div class="body">
        <h3>Base</h3>
        <div class="row">
          <button :class="{ on: ui.base === 'water' }" @click="screen.base('water')"><kbd>W</kbd> Water: a draught (weaker, much less toxic)</button>
          <button :class="{ on: ui.base === 'spirits' }" @click="screen.base('spirits')"><kbd>S</kbd> Spirits: a tincture (stronger, more toxic, and it goes to the head)</button>
          <button :class="{ on: ui.base === 'oil' }" @click="screen.base('oil')"><kbd>O</kbd> Lamp oil: an oil (not drunk: it coats a weapon with its harm, or is rubbed on for its good)</button>
        </div>
        <h3>What it will draw out</h3>
        <p v-if="!ui.picked.length" class="dim">Choose two ingredients or more.</p>
        <template v-else>
          <p v-if="fc.known.length">{{ fc.known.map((k) => `${k.name} (about ${k.str})`).join(', ') }}</p>
          <p v-if="fc.unknown" class="dim">And {{ fc.unknown }} effect{{ fc.unknown > 1 ? 's' : '' }} you do not know of these ingredients.</p>
          <p v-if="!fc.known.length && !fc.unknown" class="dim">Nothing: they share nothing, and none is strong enough alone.</p>
          <p v-if="fc.difficulty" class="dim">Alchemy against {{ fc.difficulty }}: {{ fc.chance }} in 100.</p>
        </template>
        <div class="row">
          <button :disabled="!!fc.why || ui.busy" :title="fc.why ?? ''" @click="screen.brew()"><kbd>Enter</kbd> Brew (an hour)</button>
          <span v-if="fc.why && ui.picked.length" class="dim">{{ fc.why }}</span>
        </div>
        <button :disabled="ui.busy" @click="screen.distil()">Distil a bottle of wine into spirits (an alembic and a fire)</button>
        <h3>Fire and powder</h3>
        <button v-for="m in makes" :key="m.id" :disabled="!!m.why || ui.busy" :title="m.why ?? ''" @click="screen.make(m.id)">{{ m.name }}: {{ m.ins }} ({{ m.chance }} in 100)<span v-if="m.why" class="dim"> {{ m.why }}</span></button>
        <template v-if="brews.length">
          <h3>Brewed before</h3>
          <button v-for="(b, i) in brews" :key="b.name + i" :disabled="!b.items" :title="b.items ? '' : 'You do not have the ingredients.'" @click="screen.again(i)">{{ b.name }} ({{ b.base }})</button>
        </template>
        <p v-for="(l, i) in lines" :key="i" class="said">{{ l }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.brewing { width: min(860px, 96vw); max-height: 90vh; overflow: auto; display: flex; flex-direction: column; gap: 8px; }
.cols { display: grid; grid-template-columns: minmax(220px, 1fr) 2fr; gap: 14px; }
.list { display: flex; flex-direction: column; gap: 3px; overflow: auto; max-height: 55vh; }
.list button, .body button { text-align: left; }
.body { display: flex; flex-direction: column; gap: 6px; }
.on { border-color: var(--accent); color: var(--accent); }
.small { font-size: 0.9em; }
.said { color: var(--accent); }
kbd { font: inherit; font-size: 0.8em; color: var(--dim); border: 1px solid var(--line); border-radius: 4px; padding: 0 5px; }
</style>
