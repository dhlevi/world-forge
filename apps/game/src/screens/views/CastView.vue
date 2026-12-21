<script setup lang="ts">
/** The cast window: the spells known and carried, a target, and casting. */
import { computed } from 'vue';
import type { CastScreen } from '../cast';
import SigilFigure from './SigilFigure.vue';

const props = defineProps<{ screen: CastScreen }>();
const screen = props.screen;
const st = screen.state;

const rows = computed(() => {
  void st.version;
  return screen.rows();
});
const aims = computed(() => {
  void st.version;
  return screen.aims();
});
const servants = computed(() => {
  void st.version;
  return screen.servants();
});
const curses = computed(() => {
  void st.version;
  return screen.curses();
});
const art = computed(() => {
  void [st.spell, st.version];
  return screen.art();
});
const chosen = computed(() => rows.value[st.spell] ?? null);
</script>

<template>
  <!-- Choosing a place (from play, 21 December 2026): the window is put away, so that any tile under it
       may be clicked; a slim bar says how, and the place chosen. -->
  <div v-if="st.picking" class="picking card">
    <b>Choose a place for {{ chosen?.name ?? 'the spell' }}:</b>
    <span>click a tile, or move with the arrows.</span>
    <span class="dim">{{ aims[st.aim]?.label ?? '' }}</span>
    <span class="grow" />
    <button class="primary" :disabled="!!chosen?.why" @click="screen.cast()">Cast here (Enter)</button>
    <button @click="screen.stopPicking()">Back (Esc)</button>
  </div>
  <div v-else class="cast card">
    <header class="row">
      <h2>Cast a spell</h2>
      <span class="grow" />
      <button @click="screen.sigils()">Sigils</button>
      <button @click="screen.imbue()">Imbue</button>
      <button @click="screen.spellcraft()">Spellcraft</button>
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <p v-for="c in curses" :key="c" class="cursed small">Cursed: {{ c }}.</p>
    <p v-if="servants.length" class="small dim">Serving you: {{ servants.join('; ') }}. (Right-click one to command it.)</p>
    <p v-if="!rows.length" class="dim">You know no spells. Magic is learnt from a master or a book of spells.</p>
    <div v-else class="cols">
      <div class="list">
        <button v-for="(r, i) in rows" :key="r.name" class="spell" :class="{ on: st.spell === i, off: !!r.why }" :title="r.why ?? ''" @click="screen.choose(i)">
          <b>{{ r.name }}</b> <span class="dim">({{ r.school }}{{ r.from === 'book' ? ', from your book' : r.from === 'item' ? ', laid in it' : '' }})</span>
        </button>
        <span class="dim small">(Up, Down)</span>
      </div>
      <div v-if="chosen" class="detail">
        <div class="row head"><SigilFigure v-if="art" :art="art" :size="96" class="fig" /><div><b>{{ chosen.name }}</b>: {{ chosen.parts }}.</div></div>
        <dl class="about small">
          <template v-for="l in chosen.about" :key="l.label"><dt>{{ l.label }}</dt><dd>{{ l.text }}</dd></template>
        </dl>
        <div v-if="chosen.item" class="small">Cast through your {{ chosen.item.name }}: no cost to you and no roll; {{ chosen.cost }}; {{ chosen.seconds }} seconds.</div>
        <div v-else class="small">{{ chosen.school }}, complexity {{ chosen.complexity }} (you can hold {{ chosen.max }}); {{ chosen.chance }} in 100; costs {{ chosen.cost }}; {{ chosen.seconds }} seconds to cast.</div>
        <div v-if="chosen.reagents" class="reagents small">
          <div class="cc-label">Cast over (I, Shift+I; or click to change)</div>
          <button v-for="(r, i) in chosen.reagents" :key="r.element" :disabled="r.choices < 2" @click="screen.cyclePick(i)">{{ r.element }}: {{ r.label }}</button>
          <div v-if="chosen.guess" class="dim">The cost is shown as if the guess is wrong; it will be less if it is right. What you cast over is used up either way.</div>
        </div>
        <div v-if="chosen.why" class="why small">{{ chosen.why }}</div>
        <div class="cc-label">Cast at (Tab; P or the button to choose a place on the map)</div>
        <div class="aims">
          <button v-for="(a, i) in aims" :key="i" :class="{ on: st.aim === i }" @click="screen.aimAt(i)">{{ a.label }}</button>
          <button @click="screen.startPicking()">Choose a place on the map (P)</button>
        </div>
        <div class="row acts">
          <button class="primary" :disabled="!!chosen.why" @click="screen.cast()">Cast (Enter)</button>
          <button v-if="chosen.from === 'book' && !chosen.decode" @click="screen.study()">Learn it by heart</button>
          <button v-if="chosen.decode" :disabled="!!chosen.decode.why" :title="chosen.decode.why ?? ''" @click="screen.decode()">Decode it (a day)</button>
        </div>
        <div v-if="chosen.decode" class="small dim">Its parts are strange to you. Decoding them takes {{ chosen.decode.total }} hours ({{ chosen.decode.done }} done), a day at a time; {{ chosen.decode.chance }} in 100 that a day goes well.</div>
      </div>
    </div>
    <footer class="msg">{{ st.message }}</footer>
  </div>
</template>

<style scoped>
.picking { position: fixed; top: 10px; left: 50%; transform: translateX(-50%); width: min(820px, 94vw); display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 6px 10px; }
.cast { width: min(820px, 94vw); max-height: 80vh; overflow: auto; display: flex; flex-direction: column; gap: 8px; }
.cast h2 { margin: 0; font-weight: 500; color: var(--accent); }
.cols { display: grid; grid-template-columns: 1fr 1.4fr; gap: 16px; }
.list { display: flex; flex-direction: column; gap: 3px; }
.spell { text-align: left; }
.spell.on { outline: 1px solid var(--accent); }
.spell.off { opacity: 0.6; }
.reagents { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; }
.aims { display: flex; flex-wrap: wrap; gap: 4px; }
.aims button.on { outline: 1px solid var(--accent); }
.acts { gap: 6px; margin-top: 8px; }
.why { color: #c9a26a; }
.cc-label { color: var(--dim); font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 10px; }
.small { font-size: 0.85em; }
.msg { color: var(--accent); min-height: 1.2em; font-size: 0.92em; }
@media (max-width: 640px) { .cols { grid-template-columns: 1fr; } }
.cursed { color: #d08a8a; margin: 0; }
.fig { flex: none; margin-right: 6px; }
.about { display: grid; grid-template-columns: auto 1fr; gap: 2px 8px; margin: 6px 0; }
.about dt { color: var(--dim); }
.about dd { margin: 0; }
.head { align-items: center; }
</style>
