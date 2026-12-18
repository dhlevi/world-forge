<script setup lang="ts">
/**
 * A table of Three Bones (screens/dice.ts): the players about the table and their coin, the
 * wanderer's three dice, the pot and the stake, the moves with their keys, and what is said.
 */
import { computed } from 'vue';
import { moneyText } from '../../actors/components';
import { MOVE_KEYS } from '../../game/town/dice-table';
import type { DiceScreen } from '../dice';

const props = defineProps<{ screen: DiceScreen }>();
const screen = props.screen;
const ui = screen.state;
const t = screen.table;
const v = computed(() => ui.version);
const lines = computed(() => (void v.value, t.lines.slice(-12)));
const moves = computed(() => (void v.value, t.moves()));
const stakes = computed(() => (void v.value, t.stakes().map((n, i) => ({ n, key: String(i + 1), ok: t.canStake(n) }))));
const purse = computed(() => (void v.value, t.purse()));
const credit = computed(() => (void v.value, t.credit()));
const luck = computed(() => (void v.value, screen.session.vice.luckWords()));
const hand = computed(() => (void v.value, t.phase === 'throw' || t.phase === 'answer' || t.phase === 'show' ? t.hand().words : ''));
const dice = computed(() => (void v.value, t.mine));
const seats = computed(() => (void v.value, t.seats.map((s) => ({ name: s.name, purse: s.purse, folded: s.folded }))));
const choosing = computed(() => (void v.value, t.phase === 'stake' || t.phase === 'show'));

/** The pips of a die face, on a 3 by 3 grid (0 to 8). */
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
</script>

<template>
  <div class="dice card">
    <header class="row">
      <div>
        <div class="name">Three Bones at {{ t.place.name }}</div>
        <div class="dim">Three of a kind beats a run, a run beats a pair, a pair beats the pips.</div>
      </div>
      <span class="grow" />
      <button v-if="t.phase === 'over' || choosing" @click="t.phase === 'over' ? screen.close() : screen.move('leave')">Leave <kbd>Esc</kbd></button>
    </header>
    <div class="table">
      <div v-for="s in seats" :key="s.name" class="seat" :class="{ out: s.folded }">
        <div>{{ s.name }}</div>
        <div class="dim">{{ moneyText(s.purse) }}<span v-if="s.folded">, folded</span></div>
      </div>
    </div>
    <div class="mine row">
      <svg v-for="(d, i) in dice" :key="i" class="die" viewBox="0 0 30 30" aria-hidden="true">
        <rect x="1" y="1" width="28" height="28" rx="5" fill="#f3ead3" stroke="#3f3126" stroke-width="2" />
        <circle v-for="p in PIPS[d] ?? []" :key="p" :cx="7 + (p % 3) * 8" :cy="7 + Math.floor(p / 3) * 8" r="2.6" fill="#3f3126" />
      </svg>
      <div class="hand">
        <div v-if="hand">{{ hand }}</div>
        <div class="dim">Pot {{ moneyText(t.pot) }}<template v-if="t.stake">; stake {{ moneyText(t.stake) }}</template></div>
      </div>
      <span class="grow" />
      <div class="purse">
        <div>You have {{ moneyText(purse) }}</div>
        <div v-if="credit" class="dim">The house will lend {{ moneyText(credit) }}</div>
        <div class="dim">{{ luck }}</div>
      </div>
    </div>
    <div class="said">
      <p v-for="(l, i) in lines" :key="i" :class="{ last: i === lines.length - 1 }">{{ l }}</p>
    </div>
    <div v-if="choosing" class="acts row">
      <span class="dim">Play a round for</span>
      <button v-for="s in stakes" :key="s.n" :disabled="!s.ok" @click="screen.stake(s.n)"><kbd>{{ s.key }}</kbd> {{ moneyText(s.n) }}</button>
    </div>
    <div class="acts">
      <button v-for="m in moves.filter((x) => x.id !== 'leave')" :key="m.id" :disabled="!!m.why" :title="m.why ?? ''" @click="screen.move(m.id)">
        <kbd>{{ MOVE_KEYS[m.id] }}</kbd> {{ m.label }}<span v-if="m.why" class="why"> ({{ m.why }})</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.dice { width: min(640px, 94vw); max-height: 90vh; display: flex; flex-direction: column; gap: 10px; overflow: hidden; }
.name { font-size: 1.25em; color: var(--accent); }
.grow { flex: 1; }
.table { display: flex; gap: 8px; flex-wrap: wrap; }
.seat { flex: 1; min-width: 120px; border: 1px solid var(--line); border-radius: 6px; padding: 4px 8px; }
.seat.out { opacity: 0.5; }
.mine { align-items: center; gap: 8px; flex-wrap: wrap; }
.die { width: 44px; height: 44px; }
.hand { margin-left: 6px; }
.purse { text-align: right; }
.said { max-height: 24vh; overflow: auto; }
.said p { margin: 3px 0; }
.said p.last { color: var(--accent); }
.acts { display: flex; flex-direction: column; gap: 3px; }
.acts.row { flex-direction: row; align-items: center; gap: 6px; flex-wrap: wrap; }
.acts button { text-align: left; }
.acts kbd { font: inherit; font-size: 0.8em; color: var(--dim); background: var(--bg); border: 1px solid var(--line); border-radius: 4px; padding: 0 6px; margin-right: 4px; }
.acts .why { color: var(--dim); font-size: 0.9em; }
</style>
