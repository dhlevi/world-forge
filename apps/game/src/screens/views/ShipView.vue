<script setup lang="ts">
/** One's own ships: the yard and those lying at a port's docks; or where each lies. */
import { computed } from 'vue';
import type { ShipScreen } from '../ship';
import { moneyText } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import { moodWord, WANTS } from '../../rules/crew';
import { HULLS, mendCost, soundWords } from '../../rules/own-ship';
import { cap } from '../../util';

const props = defineProps<{ screen: ShipScreen }>();
const screen = props.screen, st = screen.state, s = screen.play.session, ships = screen.ships;
const view = computed(() => {
  void st.rev;
  const port = screen.port;
  return {
    money: s.player?.get(Inventory)?.money() ?? 0,
    wanted: s.piracy.wanted(), havens: s.piracy.known().map((m) => m.name),
    marque: s.marque.d, rovers: s.rovers.known(), alarm: s.raids.alarm(), silent: (s.raids.d.word ?? []).map((w) => w.ship),
    yard: port && st.ready ? ships.yard(port).map((h) => ({ h, d: HULLS[h], why: ships.whyNotBuy(h) })) : [],
    list: ships.own.map((x) => ({
      x, d: HULLS[x.hull], here: !!port && x.at.port === port, held: ships.held(x), dues: ships.dues(x), wages: ships.crew.wages(x), hands: ships.crew.list(x).length, mood: moodWord(ships.crew.mood(x)), days: Math.floor(ships.crew.days(x)), why: ships.whyNotBoard(x, port ?? undefined), mend: mendCost(x.hull, x.sound), worth: ships.worth(x),
      lots: port ? s.cargo.at(port).reduce((t, l) => t + l.n, 0) : 0, aboard: ships.aboard() === x, words: s.cargo.words(s.cargo.at(`ship:${x.id}`)),
    })),
  };
});
</script>

<template>
  <div class="ships card">
    <header class="row">
      <h2>{{ screen.port ? `Ships at ${screen.portName}` : 'Your ships' }}</h2>
      <span class="grow" />
      <span class="dim">You have {{ moneyText(view.money) }}</span>
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <p v-if="view.alarm" class="wanted">{{ cap(view.alarm.ship.name) }} is being set on where she lies! Her crew can hold for {{ view.alarm.mins > 90 ? 'some hours' : 'an hour or so' }} yet: row out to her now, or leave it to them.</p>
    <p v-for="n in view.silent" :key="n" class="dim small">You have had no word of {{ n }} for some time.</p>
    <p v-if="!view.list.length && !view.silent.length && !screen.port" class="dim">You have no ship. There are yards at the ports, and at the towns on the greater rivers: ask at the docks.</p>
    <section v-for="v in view.list" :key="v.x.id" class="one">
      <div class="row">
        <input v-if="st.name === v.x.id" class="name" :value="v.x.name" maxlength="32" @keydown.enter="screen.rename(v.x, ($event.target as HTMLInputElement).value)" @vue:mounted="({ el }: any) => el.select()" />
        <template v-else><b>{{ cap(v.x.name) }}</b> <button class="link small" title="Give her another name" @click="st.name = v.x.id">rename</button></template>
        <span class="dim">{{ v.d.name }}; {{ soundWords(v.x.sound) }}{{ v.x.stolen ? '; not honestly come by' : '' }}; {{ v.held }} of {{ v.d.hold }} lots</span>
        <span class="grow" />
        <span class="dim">{{ v.aboard ? 'you are aboard' : v.x.due ? `on her way in to ${v.x.at.name}` : v.x.at.port ? `at ${v.x.at.name}` : `at anchor by ${v.x.at.name}` }}</span>
      </div>
      <p v-if="v.words" class="dim small">In her hold: {{ v.words }}.</p>
      <p class="dim small">{{ v.hands ? `A crew of ${v.hands}, ${v.mood}` : 'No crew' }}; stores for {{ v.days }} days.</p>
      <p v-if="v.dues || v.wages" class="dim small"><template v-if="v.dues">Owed to the harbour: {{ moneyText(v.dues) }}. </template><template v-if="v.wages">Owed to her crew: {{ moneyText(v.wages) }}.</template></p>
      <div v-if="!v.aboard" class="acts">
        <button :class="{ primary: !v.why }" :disabled="!!v.why" :title="v.why ?? ''" @click="screen.board(v.x)">{{ v.x.at.port ? 'Go aboard' : 'Row out to her' }}</button>
        <template v-if="v.here">
          <button @click="screen.hands(v.x)">Crew and stores</button>
          <button :disabled="!v.lots || v.held >= v.d.hold" @click="screen.cargo(v.x, true)">Load your cargo here ({{ v.lots }} lots)</button>
          <button :disabled="!v.held" @click="screen.cargo(v.x, false)">Land her cargo</button>
          <button :disabled="!v.mend || v.mend > view.money" @click="screen.mend(v.x)">{{ v.mend ? `Have her mended (${moneyText(v.mend)})` : 'Nothing to mend' }}</button>
          <button @click="screen.sell(v.x)">{{ st.sell === v.x.id ? `Sell her for ${moneyText(v.worth)}: are you sure?` : 'Sell her' }}</button>
        </template>
        <span v-if="v.why" class="dim small">{{ v.why }}</span>
      </div>
    </section>
    <p v-for="w in view.wanted" :key="w.realm" class="small wanted">Wanted for piracy in {{ w.name }}: {{ moneyText(w.price) }} on your head. Its ports are shut to you.</p>
    <p v-if="view.marque" class="small">You carry a letter of marque from {{ view.marque.name }}{{ view.marque.over ? ', which is at peace: it gives you leave for nothing now' : '' }}. Ships taken under it: {{ view.marque.taken }}. Owed to the crown: {{ view.marque.owed ? moneyText(view.marque.owed) : 'nothing' }}.</p>
    <p v-if="view.rovers.length" class="dim small">Pirates you know of: <span v-for="(c, i) in view.rovers" :key="c.home">{{ i ? '; ' : '' }}{{ c.name }}, in {{ c.ship }}, out of {{ c.home }} ({{ c.word }}; {{ moneyText(c.worth) }} offered)</span>.</p>
    <p v-if="view.havens.length" class="dim small">Havens you know of: {{ view.havens.join(', ') }}.</p>
    <template v-if="screen.port">
      <h3>The yard</h3>
      <p v-if="!st.ready" class="dim">You walk along the slips, asking for the shipwright...</p>
      <p v-else-if="!view.yard.length" class="dim">Nobody builds anything here bigger than a skiff.</p>
      <section v-for="v in view.yard" :key="v.h" class="one">
        <div class="row"><b>A {{ v.d.name }}</b> <span class="dim">{{ v.d.about }}</span></div>
        <p class="dim small">{{ v.d.hold }} lots in the hold; {{ v.d.river ? 'by river only' : `${v.d.kmDay} km a day` }}; wants {{ WANTS[v.h] }} hands (your own company count toward them); {{ v.d.due }} copper a day in harbour.</p>
        <div class="acts"><button :disabled="!!v.why" :title="v.why ?? ''" @click="screen.buy(v.h)">Buy her ({{ moneyText(v.d.price) }})</button></div>
      </section>
    </template>
    <footer class="msg">{{ st.message }}</footer>
  </div>
</template>

<style scoped>
.ships { width: min(680px, 94vw); max-height: 86vh; overflow: auto; }
.ships h2 { margin: 0; font-weight: 500; color: var(--accent); }
.ships h3 { margin: 12px 0 2px; font-weight: 500; }
.grow { flex: 1; }
.one { border-top: 1px solid var(--line); padding: 8px 0; }
.small { font-size: 0.9em; margin: 3px 0; }
.acts { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; margin-top: 4px; }
.acts button { padding: 3px 9px; font-size: 0.9em; }
.link { background: none; border: none; padding: 0 4px; color: var(--accent); cursor: pointer; }
.name { width: 16em; }
.wanted { color: #e09a78; }
.msg { color: var(--accent); min-height: 1.3em; margin-top: 6px; }
</style>
