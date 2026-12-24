<script setup lang="ts">
/** What can be built, or made for the house, at a spot of the homestead. */
import { ref } from 'vue';
import type { HomesteadScreen } from '../homestead';

const props = defineProps<{ screen: HomesteadScreen }>();
const screen = props.screen;
const offers = screen.what === 'manage' ? [] : screen.offers();
const built = screen.what === 'manage' ? screen.overview() : [];
const standing = screen.what === 'manage' ? screen.standing() : null;
const hamlet = screen.what === 'manage' ? screen.hamlet() : null;
const noGiveUp = screen.what === 'manage' ? screen.whyNoGiveUp() : null;
/** What is asked to be given up, until it is said again. */
const sure = ref('');
function giveUp(key: string, what: Parameters<HomesteadScreen['giveUp']>[0]): void {
  if (sure.value === key) screen.giveUp(what);
  else sure.value = key;
}
</script>

<template>
  <div class="homestead card">
    <header class="row">
      <h2>{{ screen.what === 'manage' ? 'Your homestead' : screen.what === 'build' ? 'Build something here' : 'Make something for the house' }}</h2>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <template v-if="screen.what === 'manage'">
      <p v-if="standing?.hamlet"><b>{{ standing.hamlet }}</b>, a hamlet that has grown up about you.</p>
      <p v-for="(l, i) in standing?.lines ?? []" :key="i" class="small">{{ l }}</p>
      <template v-if="standing?.neighbours.length">
        <h3>Your neighbours</h3>
        <p v-for="(l, i) in standing.neighbours" :key="`n${i}`" class="small">{{ l }}.</p>
      </template>
      <template v-if="hamlet">
        <h3>The hamlet, in common</h3>
        <p class="small">Room for {{ hamlet.room }} households. {{ hamlet.box ? `The box they put into for the place holds ${hamlet.box}.` : 'The box they put into for the place is empty.' }} <button v-if="hamlet.box" @click="screen.common('box')">Empty the box</button></p>
        <ul>
          <li v-for="w in hamlet.works" :key="w.id">
            <b v-if="w.up">{{ w.name }}</b>
            <button v-else :disabled="!!w.why" @click="screen.common(w.id)">{{ w.name }}</button>
            <div>
              <p>{{ w.about }}</p>
              <p v-if="!w.up" class="dim small">{{ w.cost }}, and some {{ w.days }} days of their work. It goes near where you opened this.</p>
              <p v-if="!w.up && w.why" class="why small">{{ w.why }}</p>
            </div>
          </li>
        </ul>
      </template>
      <h3>Your buildings</h3>
      <p v-if="!built.length" class="dim">Nothing is built or planned here yet.</p>
      <ul>
        <li v-for="b in built" :key="b.p.id">
          <b>{{ b.name }}</b>
          <div>
            <p>{{ b.about }}</p>
            <p class="dim small">{{ b.way === 'where you stand' ? 'Where you stand' : b.way }}.</p>
            <button v-if="!b.done" @click="giveUp(b.p.id, b.p)">{{ sure === b.p.id ? 'Yes, give it up' : 'Give up this building' }}</button>
          </div>
        </li>
      </ul>
      <div class="foot">
        <button @click="screen.choose('home:build')">Plan or build something...</button>
        <button :disabled="!!noGiveUp" :title="noGiveUp ?? ''" @click="giveUp('home', 'home')">{{ sure === 'home' ? 'Yes, give up the homestead (what is built stands)' : 'Give up this homestead' }}</button>
        <span v-if="noGiveUp" class="why small">{{ noGiveUp }}</span>
      </div>
    </template>
    <p v-else class="dim small">{{ screen.what === 'build' ? 'A building is staked out first, its door toward you; then bring its materials and set them down on its ground or beside it. The smaller things are made of what you carry or have beside you.' : 'Of what you carry, and what lies in the house or beside you.' }}</p>
    <ul v-if="offers.length">
      <li v-for="o in offers" :key="o.id">
        <button :disabled="!!o.why" @click="screen.choose(o.id)">{{ o.name }}</button>
        <div>
          <p>{{ o.about }}</p>
          <p class="dim small">{{ o.needs }}. {{ o.work }}.</p>
          <p v-if="o.why" class="why small">{{ o.why }}</p>
          <button v-if="o.near" @click="screen.choose(o.id, o.near)">Lay it out where it fits: {{ o.near.way }}</button>
          <p v-else-if="o.near === null" class="why small">Nowhere on your ground has room for it now: fell trees and clear a space.</p>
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
.homestead h3 { margin: 10px 0 2px; font-weight: 500; font-size: 1em; }
.foot { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding-top: 10px; }
li p { margin: 0 0 2px; }
.small { font-size: 0.85em; }
.why { color: var(--warn, #b5542e); }
@media (max-width: 520px) { li { grid-template-columns: 1fr; } }
</style>
