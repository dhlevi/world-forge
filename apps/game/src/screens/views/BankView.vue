<script setup lang="ts">
/** A counting house: what is on account, and the purse, coin by coin (screens/bank.ts). */
import { computed } from 'vue';
import { moneyText } from '../../actors/components';
import { coinWeight, coinWords } from '../../actors/items/coin';
import { cap } from '../../util';
import type { BankScreen } from '../bank';
import CoinBoard from './CoinBoard.vue';

const props = defineProps<{ screen: BankScreen }>();
const screen = props.screen, st = screen.state;
const view = computed(() => {
  void st.rev;
  void st.sum;
  void st.large;
  return { purse: screen.purse(), held: screen.accounts(), total: screen.bank.total(), weight: screen.weight(), board: screen.board(), own: screen.own() };
});
</script>

<template>
  <div class="bank card">
    <header class="row">
      <h2>{{ cap(screen.name) }}</h2>
      <span class="grow" />
      <button @click="screen.close()">Done (Esc)</button>
    </header>
    <section>
      <div class="cc-label">On account</div>
      <p v-if="!view.held.length" class="dim">Nothing yet. What you leave here you can draw at any counting house of the land; abroad, less two in a hundred for the letter.</p>
      <p v-for="a in view.held" :key="a.mint">{{ a.amount }} <span class="dim">in {{ a.name }}<template v-if="a.here !== a.n">: {{ moneyText(a.here) }} drawn here</template></span></p>
      <div v-if="view.total" class="row draw">
        <label>Draw <input v-model.number="st.sum" type="number" min="1" :max="view.total" /> <span class="dim">copper's worth of {{ view.total }}: {{ moneyText(Math.min(st.sum || 0, view.total)) }}, {{ view.weight }}</span></label>
        <label><input v-model="st.large" type="checkbox" /> in the largest coin</label>
        <button class="primary" :disabled="!(st.sum >= 1)" @click="screen.draw()">Draw it</button>
      </div>
    </section>
    <section>
      <div class="cc-label">In your purse</div>
      <p v-if="!view.purse.length" class="dim">Not a copper.</p>
      <div v-for="c in view.purse" :key="c.mint" class="coin">
        <span>{{ coinWords(c.of) || c.amount }} <span class="dim">in {{ c.name }}, {{ coinWeight(c.kg) }}</span></span>
        <span class="acts">
          <button @click="screen.deposit(c.mint, true)">Leave it all</button>
          <button title="All but a hundred copper's worth" @click="screen.deposit(c.mint, false)">Leave all but a gold's worth</button>
          <button v-if="c.fewer && c.large > 0" @click="screen.recoin(c.mint, true)">Into larger coin{{ view.total ? '' : ` (${moneyText(c.large)})` }}</button>
          <button v-if="c.of[2] || c.of[3]" @click="screen.recoin(c.mint, false)">Break the gold</button>
          <button v-if="c.change > 0" @click="screen.change(c.mint)">Into the coin of the place ({{ moneyText(c.change) }})</button>
        </span>
      </div>
      <CoinBoard :rows="view.board" :own="view.own" @buy="(m, n) => screen.buy(m, n)" />
      <p class="dim small">Foreign coin costs two in a hundred to change, either way; small coin for large, one in a hundred, and nothing to those with coin on account.</p>
    </section>
    <footer class="msg">{{ st.message }}</footer>
  </div>
</template>

<style scoped>
.bank { width: min(760px, 94vw); max-height: 86vh; overflow: auto; display: flex; flex-direction: column; gap: 10px; }
.bank h2 { margin: 0; font-weight: 500; color: var(--accent); }
.bank p { margin: 3px 0; }
.grow { flex: 1; }
.cc-label { color: var(--dim); font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 4px; }
.draw { gap: 12px; margin-top: 6px; }
.draw input[type='number'] { width: 7em; background: var(--bg); color: var(--text); border: 1px solid var(--line); padding: 3px 6px; }
.draw label { display: flex; flex-direction: row; align-items: center; gap: 6px; }
.draw input[type='checkbox'] { width: auto; margin: 0; }
.coin { display: flex; flex-direction: column; gap: 4px; padding: 5px 0; border-bottom: 1px solid var(--line); }
.acts { display: flex; flex-wrap: wrap; gap: 5px; }
.acts button { padding: 2px 8px; font-size: 0.92em; }
.small { font-size: 0.88em; }
.msg { color: var(--accent); min-height: 1.2em; font-size: 0.92em; }
</style>
