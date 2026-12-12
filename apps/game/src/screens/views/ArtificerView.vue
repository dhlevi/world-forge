<script setup lang="ts">
/** An artificer's workshop: imbued goods, renewing and recharging, imbuing to order, and the bench. */
import { computed } from 'vue';
import type { ArtificerScreen } from '../artificer';

const props = defineProps<{ screen: ArtificerScreen }>();
const screen = props.screen;
const st = screen.state;
const goods = computed(() => {
  void st.version;
  return screen.goods();
});
const services = computed(() => {
  void st.version;
  return screen.services();
});
const bench = computed(() => {
  void st.version;
  return screen.bench();
});
</script>

<template>
  <div class="art card">
    <header class="row">
      <h2>The artificer at {{ screen.place.name }}</h2>
      <span class="grow" />
      <button @click="screen.close()">Done (Esc)</button>
    </header>
    <h3>For sale</h3>
    <p v-if="!goods.length" class="dim">Nothing this week; come back another.</p>
    <div v-for="g in goods" :key="g.key" class="line">
      <div><b>{{ g.name }}</b> <span class="dim">{{ g.holds }}</span></div>
      <span class="grow" />
      <span>{{ g.price }}</span>
      <button :disabled="!!g.why" :title="g.why ?? ''" @click="screen.buy(g.key)">Buy</button>
    </div>
    <h3>Your things</h3>
    <p v-if="!services.length" class="dim">You carry nothing that needs renewing or recharging.</p>
    <div v-for="s in services" :key="s.key" class="line">
      <span>{{ s.label }}</span>
      <span class="grow" />
      <span>{{ s.fee }}</span>
      <button :disabled="!!s.why" :title="s.why ?? ''" @click="screen.serve(s.key)">Have it done</button>
    </div>
    <h3>To order</h3>
    <div class="row">
      <button @click="screen.order()">Have a spell laid in a thing of yours</button>
      <button :disabled="!!bench.why" :title="bench.why ?? ''" @click="screen.hire()">{{ bench.label }}</button>
    </div>
    <footer class="msg">{{ st.message }}</footer>
  </div>
</template>

<style scoped>
.art { width: min(820px, 94vw); max-height: 86vh; overflow: auto; display: flex; flex-direction: column; gap: 6px; }
.art h2 { margin: 0; font-weight: 500; color: var(--accent); }
.art h3 { margin: 8px 0 2px; font-weight: 500; color: var(--accent); font-size: 1em; }
.line { display: flex; align-items: center; gap: 8px; padding: 3px 4px; border-bottom: 1px solid #1c2130; font-size: 0.92em; }
.msg { color: var(--accent); min-height: 1.2em; font-size: 0.92em; }
</style>
