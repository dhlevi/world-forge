<script setup lang="ts">
/** The changers' board: what the coin of the realms about is worth in the coin of the place, and why; and some of it bought for the road (game/economy/coinage.ts, `board`). */
defineProps<{ rows: { mint: string; name: string; at: number; why: string; how: string }[]; own: number }>();
defineEmits<{ buy: [mint: string, sum: number] }>();
const SUMS: [string, number][] = [['1 gold', 100], ['5 gold', 500], ['20 gold', 2000]];
</script>

<template>
  <div v-if="rows.length" class="board">
    <div class="cc-label">The changers' board: a hundred of each, in the coin of the place</div>
    <div v-for="r in rows" :key="r.mint" class="line">
      <b :class="r.at > 103 ? 'up' : r.at < 97 ? 'down' : ''">{{ r.at.toFixed(0) }}</b>
      <span>{{ r.name }} <span class="dim">{{ [r.how, r.why].filter(Boolean).join('; ') }}</span></span>
      <span class="acts"><span class="dim">Buy for</span> <button v-for="[l, n] in SUMS" :key="n" :disabled="own < n" @click="$emit('buy', r.mint, n)">{{ l }}</button></span>
    </div>
  </div>
</template>

<style scoped>
.board { margin-top: 8px; }
.cc-label { color: var(--dim); font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 4px; }
.line { display: grid; grid-template-columns: 2.6em 1fr auto; gap: 8px; align-items: center; padding: 3px 0; border-bottom: 1px solid var(--line); font-size: 0.94em; }
.line b { text-align: right; font-weight: 500; }
.up { color: #8fc07a; }
.down { color: #d08a5a; }
.acts { display: flex; gap: 4px; align-items: center; }
.acts button { padding: 1px 7px; font-size: 0.9em; }
</style>
