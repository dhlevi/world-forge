<script setup lang="ts">
/**
 * The games at an arena (screens/arena.ts): today's card with the fighters' records and the odds,
 * the bets laid, the next bout to stake on and watch, what was seen, and the board of gladiators.
 */
import { computed } from 'vue';
import { moneyText } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import { Arenas, STAKES } from '../../game/below/arena';
import type { ArenaScreen } from '../arena';

const props = defineProps<{ screen: ArenaScreen }>();
const screen = props.screen;
const ui = screen.state;
const a = screen.session.arenas;
const site = screen.site;
const v = computed(() => ui.version);
const day = computed(() => (void v.value, Arenas.dayOf(screen.session.game.time)));
const on = computed(() => (void v.value, a.gamesOn(site.id, day.value)));
const card = computed(() => (void v.value, a.card(site)));
const next = computed(() => (void v.value, a.nextBout(site)));
const bets = computed(() => (void v.value, a.betsOn(site)));
const roster = computed(() => (void v.value, a.roster(site)));
const mine = computed(() => (void v.value, a.mine(site)));
const purse = computed(() => (void v.value, screen.session.player?.get(Inventory)?.money() ?? 0));
const lines = computed(() => (void v.value, ui.lines.slice(-10)));
const when = (at: number) => `${Math.floor(at / 3600) % 12 || 12} o'clock`;
const side = (id: string) => {
  if (id.startsWith('beast:') || id === 'you') return a.sideName(site, id);
  const g = roster.value.find((x) => x.id === id) ?? a.roster(site).find((x) => x.id === id);
  return g ? `${g.name} (${a.rankOf(site, g)}, ${g.wins}-${g.losses})` : a.sideName(site, id);
};
</script>

<template>
  <div class="arena card">
    <header class="row">
      <div>
        <div class="name">The games at {{ site.arena?.name ?? site.name }}</div>
        <div class="dim">
          <template v-if="on.games">{{ on.grand ? 'The grand games today' : 'A fight day' }}: bouts from one o'clock, an hour apart.</template>
          <template v-else>No games today; the next in {{ a.daysToGames(site.id) }} days.</template>
        </div>
      </div>
      <span class="grow" />
      <div class="purse">
        <div>You have {{ moneyText(purse) }}</div>
        <div class="dim">You: {{ mine.rank }}, {{ mine.wins }} won, {{ mine.losses }} lost</div>
      </div>
      <button @click="screen.close()">Leave <kbd>Esc</kbd></button>
    </header>
    <div v-if="card.length" class="bouts">
      <div v-for="(b, i) in card" :key="i" class="bout" :class="{ next: i === next, done: !!b.result }">
        <span class="dim when">{{ when(b.at) }}</span>
        <span v-if="b.death" class="death">To the death</span>
        <span :class="{ won: b.result?.winner === 'a' }">{{ side(b.a) }}</span>
        <span class="dim">against</span>
        <span :class="{ won: b.result?.winner === 'b' }">{{ side(b.b) }}</span>
        <span v-if="!b.result" class="dim odds">odds {{ a.odds(site, b).a }} : {{ a.odds(site, b).b }}</span>
        <span v-for="(bt, k) in bets.filter((x) => x.bout === i)" :key="k" class="bet">your {{ moneyText(bt.stake) }} on {{ bt.on.toUpperCase() }}</span>
      </div>
    </div>
    <div v-if="next >= 0" class="acts row">
      <span class="dim">Back</span>
      <button :class="{ on: ui.side === 'a' }" @click="screen.side('a')"><kbd>A</kbd> {{ a.sideName(site, card[next].a) }}</button>
      <button :class="{ on: ui.side === 'b' }" @click="screen.side('b')"><kbd>B</kbd> {{ a.sideName(site, card[next].b) }}</button>
      <button v-for="(n, k) in STAKES" :key="n" :disabled="purse < n" @click="screen.stake(n)"><kbd>{{ k + 1 }}</kbd> {{ moneyText(n) }}</button>
      <span class="grow" />
      <button @click="screen.watch()"><kbd>W</kbd> Watch the bout</button>
    </div>
    <div class="said">
      <p v-for="(l, i) in lines" :key="i" :class="{ last: i === lines.length - 1 }">{{ l }}</p>
    </div>
    <details>
      <summary>The board of gladiators</summary>
      <table>
        <tr v-for="g in roster" :key="g.id">
          <td>{{ g.name }}</td><td class="dim">{{ a.rankOf(site, g) }}</td><td class="dim">{{ g.style }}</td><td>{{ g.wins }}-{{ g.losses }}</td><td class="dim">{{ g.kills }} killed</td>
        </tr>
      </table>
    </details>
  </div>
</template>

<style scoped>
.arena { width: min(720px, 94vw); max-height: 90vh; display: flex; flex-direction: column; gap: 10px; overflow: auto; }
.name { font-size: 1.25em; color: var(--accent); }
.grow { flex: 1; }
.row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.purse { text-align: right; }
.bouts { display: flex; flex-direction: column; gap: 3px; }
.bout { display: flex; gap: 6px; flex-wrap: wrap; align-items: baseline; padding: 2px 4px; border-radius: 4px; }
.bout.next { border: 1px solid var(--accent); }
.bout.done { opacity: 0.75; }
.when { width: 6em; }
.won { color: var(--accent); }
.death { color: #c0504a; }
.bet { color: var(--accent); font-size: 0.9em; }
.odds { font-size: 0.9em; }
.acts button.on { border-color: var(--accent); }
.acts kbd { font: inherit; font-size: 0.8em; color: var(--dim); background: var(--bg); border: 1px solid var(--line); border-radius: 4px; padding: 0 6px; margin-right: 4px; }
.said { max-height: 22vh; overflow: auto; }
.said p { margin: 3px 0; }
.said p.last { color: var(--accent); }
table { width: 100%; border-collapse: collapse; }
td { padding: 1px 6px; }
</style>
