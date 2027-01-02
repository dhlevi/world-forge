<script setup lang="ts">
/** Handing it on (screens/heir.ts): who to, what goes with it, the years between, and the new life. */
import { computed } from 'vue';
import type { HeirScreen } from '../heir';

const props = defineProps<{ screen: HeirScreen }>();
const screen = props.screen, st = screen.state;
const n = screen.who?.c.given ?? '', lines = screen.section?.lines ?? [];
const span = computed(() => screen.years);
const years = (k: number) => `${k} year${k === 1 ? '' : 's'}`;
</script>

<template>
  <div class="heir card">
    <template v-if="st.step === 'ask'">
      <h2>{{ screen.dead ? `After ${screen.name}` : `${screen.name} retires` }}</h2>
      <p v-for="(l, i) in lines" :key="i">{{ l }}</p>
      <template v-if="!screen.dead">
        <p>You will go on living{{ screen.play.session.homesteads.list.length ? ' at home' : '' }}, and can be talked to. You will not be the one who decides where to go.</p>
        <p class="waits">When?
          <label v-for="w in screen.waits" :key="w"><input v-model="st.wait" type="radio" :value="w" /> {{ w ? `In ${years(w + span - st.wait)}` : span - st.wait ? `When ${n} is of age` : 'Now' }}</label>
        </p>
      </template>
      <p v-else class="dim">{{ screen.name }} lies where they fell, with what they had on them.</p>
      <p v-if="span" class="dim">{{ years(span) }} will go by, with their wars and their weather. It takes a little while.</p>
      <p class="dim">There is no going back from it: the saved game becomes {{ n }}'s.</p>
      <div class="acts"><button class="primary" @click="screen.go()">Go on as {{ n }}</button><button @click="screen.cancel()">Not yet (Esc)</button></div>
    </template>
    <template v-else>
      <h2>{{ st.step === 'years' ? 'The years go by' : 'The years between' }}</h2>
      <div v-if="st.step === 'years'" class="bar"><div :style="{ width: `${Math.round((100 * st.done) / Math.max(1, st.of))}%` }" /></div>
      <div class="told"><p v-for="(l, i) in st.lines" :key="i">{{ l }}</p><p v-if="st.step === 'done' && !st.lines.length" class="dim">Nothing happened that anybody wrote down.</p></div>
      <div v-if="st.step === 'done'" class="acts"><button class="primary" @click="screen.begin()">Go on as {{ n }} (Enter)</button></div>
    </template>
  </div>
</template>

<style scoped>
.heir { width: min(620px, 94vw); max-height: 86vh; overflow: auto; }
.heir h2 { margin: 0 0 6px; font-weight: 500; color: var(--accent); }
.heir p { margin: 6px 0; line-height: 1.45; }
.waits label { margin-left: 12px; }
.told { max-height: 52vh; overflow: auto; margin-top: 8px; }
.acts { display: flex; gap: 8px; margin-top: 12px; }
</style>
