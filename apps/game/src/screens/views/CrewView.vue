<script setup lang="ts">
/** The crew of one's own ship: the posts and who holds them, their humour, their pay and stores, and hands for hire. */
import { computed } from 'vue';
import type { CrewScreen } from '../crew';
import { moneyText } from '../../actors/components';
import { skillWord } from '../../actors/data/skills';
import { Inventory } from '../../actors/items/inventory';
import { BUNKS, moodWord, POST_ORDER, POSTS, WANTS } from '../../rules/crew';
import { HULLS } from '../../rules/own-ship';
import type { Hand } from '../../game/water/crew';
import { cap } from '../../util';

const props = defineProps<{ screen: CrewScreen }>();
const screen = props.screen, st = screen.state, s = screen.play.session, crew = screen.crew, ship = screen.ship;
const row = (h: Hand) => ({
  h, post: POSTS[h.post], word: skillWord(h.n), owed: crew.owed(h), out: crew.whyNotDismiss(ship, h), take: crew.whyNotTake(ship, h),
  how: h.ashore ? 'ashore with you' : (h.hurt ?? 0) > s.game.time ? `laid up, ${Math.max(1, Math.ceil((h.hurt! - s.game.time) / 86400))} days yet` : h.quits ? 'leaving at the next port' : moodWord(h.mood),
});
const view = computed(() => {
  void st.rev;
  const port = crew.portOf(ship), list = crew.list(ship), by = (a: Hand, b: Hand) => POST_ORDER.indexOf(a.post) - POST_ORDER.indexOf(b.post) || b.n - a.n;
  return {
    port, money: s.player?.get(Inventory)?.money() ?? 0, list: [...list].sort(by).map(row), n: crew.hands(ship), of: list.length,
    empty: POST_ORDER.filter((p) => p !== 'hand' && !list.some((h) => h.post === p) && !(HULLS[ship.hull].river && p !== 'helm' && p !== 'cook')).map((p) => ({ p, d: POSTS[p], by: crew.best(ship, p), raise: crew.likely(ship, p)[0], why: crew.whyNotRaise(ship, p) })), fish: crew.carried(), here: s.ships.aboard() === ship,
    mood: list.length ? moodWord(crew.mood(ship)) : '', owed: crew.wages(ship), perDay: crew.perDay(ship),
    hire: port ? crew.forHire(port).sort(by).map((h) => ({ h, post: POSTS[h.post], word: skillWord(h.n), why: crew.whyNotHire(ship, h) })) : [],
    days: Math.floor(crew.days(ship)), lots: crew.lots(ship), stores: [7, 21, 60].map((d) => ({ d, ...crew.storesFor(ship, d) })),
    drink: crew.whyNotDrink(ship), drinkCost: crew.drinkCost(ship), purse: crew.whyNotPurse(ship), purseCost: crew.purseOf(ship),
  };
});
</script>

<template>
  <div class="crew card">
    <header class="row">
      <h2>The crew of {{ ship.name }}</h2>
      <span class="grow" />
      <span class="dim">You have {{ moneyText(view.money) }}</span>
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <p class="dim small">{{ view.n }} to work her, of the {{ WANTS[ship.hull] }} she wants{{ view.n < WANTS[ship.hull] ? ': she goes the slower for it, and storms are the worse' : '' }}; {{ view.of }} of {{ BUNKS[ship.hull] }} bunks taken.{{ ' ' }}<template v-if="view.of">{{ moneyText(view.perDay) }} a day{{ view.owed ? `, and ${moneyText(view.owed)} owed` : '' }}. They are {{ view.mood }}.</template></p>
    <table v-if="view.list.length">
      <tbody>
        <tr v-for="x in view.list" :key="x.h.p.id">
          <td>{{ x.h.p.name }}</td>
          <td :title="x.post.about">{{ x.post.name }} <span class="dim">({{ x.word }})</span></td>
          <td class="dim">{{ moneyText(x.h.wage) }}</td>
          <td :class="{ bad: x.h.mood < 40 && !x.h.ashore }">{{ x.how }}</td>
          <td><div class="acts">
            <button :disabled="!!x.take" :title="x.take ?? 'One of your company, till you come back aboard'" @click="screen.said(crew.take(ship, x.h.p.id))">Take ashore</button>
            <button v-if="view.port" :disabled="!!x.out" :title="x.out ?? ''" @click="screen.dismiss(x.h.p.id)">{{ st.sure === x.h.p.id ? 'Are you sure?' : `Pay off${x.owed ? ` (${moneyText(x.owed)})` : ''}` }}</button>
          </div></td>
        </tr>
      </tbody>
    </table>
    <div v-if="view.empty.length"><p v-for="e in view.empty" :key="e.p" class="dim small">{{ cap(e.d.name) }}: {{ e.by ? `${e.by.who} stands in (${skillWord(e.by.n)})` : 'nobody' }}. <i>{{ cap(e.d.about) }}.</i>{{ ' ' }}<button v-if="e.raise" class="tiny" :disabled="!!e.why" :title="e.why ?? `A sailor given the post and its pay: ${skillWord(e.raise.n)} at it now, and learning`" @click="screen.raise(e.p)">Raise {{ e.raise.h.p.given }} ({{ skillWord(e.raise.n) }})</button></p></div>
    <div v-if="view.of" class="acts">
      <button v-if="view.port" :disabled="!!view.drink" :title="view.drink ?? ''" @click="screen.said(crew.drink(ship))">Stand them a night ashore ({{ moneyText(view.drinkCost) }})</button>
      <button :disabled="!!view.purse" :title="view.purse ?? ''" @click="screen.said(crew.purse(ship))">Share out a week's pay over their wages ({{ moneyText(view.purseCost) }})</button>
    </div>

    <h3>Stores</h3>
    <p class="small">{{ view.lots ? `For ${view.days} days under way, all aboard; they take up ${view.lots} lots of the hold.` : 'None. In harbour they eat ashore; at sea they will not eat at all.' }}</p>
    <div v-if="view.here && view.fish" class="acts"><button @click="screen.said(crew.toPot(ship))">Give the fish you carry to the stores ({{ view.fish.toFixed(1) }} days of one's food)</button></div>
    <div v-if="view.port" class="acts">
      <button v-for="x in view.stores" :key="x.d" :disabled="!x.n || x.cost > view.money" @click="screen.said(crew.buyStores(ship, x.d))">{{ x.d }} days more ({{ moneyText(x.cost) }})</button>
    </div>

    <template v-if="view.port">
      <h3>For hire on the quay</h3>
      <p v-if="!st.ready" class="dim">You let it be known that you want hands...</p>
      <p v-else-if="!view.hire.length" class="dim">Nobody more this week.</p>
      <div v-else class="acts"><button @click="screen.makeUp()">Make up the number with the best of the sailors</button></div>
      <table v-if="view.hire.length">
        <tbody>
          <tr v-for="x in view.hire" :key="x.h.p.id">
            <td>{{ x.h.p.name }}, {{ x.h.p.age }}</td>
            <td :title="x.post.about">{{ x.post.name }} <span class="dim">({{ x.word }})</span></td>
            <td class="dim">{{ moneyText(x.h.wage) }} a day</td>
            <td class="right"><button :disabled="!!x.why" :title="x.why ?? ''" @click="screen.said(crew.hire(ship, x.h.p.id))">Take on</button></td>
          </tr>
        </tbody>
      </table>
    </template>
    <footer v-if="st.message" class="msg">{{ st.message }}</footer>
  </div>
</template>

<style scoped>
.crew { width: min(760px, 94vw); max-height: 86vh; overflow: auto; }
.crew h2 { margin: 0; font-weight: 500; color: var(--accent); }
.crew h3 { margin: 12px 0 2px; font-weight: 500; }
.grow { flex: 1; }
.small { font-size: 0.9em; margin: 3px 0; }
table { width: 100%; border-collapse: collapse; margin: 6px 0; }
td { padding: 3px 8px 3px 0; border-top: 1px solid var(--line); }
.acts { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; margin-top: 4px; }
td .acts { justify-content: flex-end; margin: 0; }
.right { text-align: right; }
td button, .acts button { padding: 3px 9px; font-size: 0.9em; }
.tiny { padding: 1px 7px; font-size: 0.9em; }
.bad { color: #e09a78; }
.msg { color: var(--accent); min-height: 1.3em; margin-top: 6px; position: sticky; bottom: 0; background: var(--panel); }
</style>
