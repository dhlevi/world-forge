<script setup lang="ts">
/** A voyage by sea: the passages from the docks, then the days at sea. */
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { moodWord, WANTS } from '../../rules/crew';
import { HULLS, soundWords } from '../../rules/own-ship';
import { cap } from '../../util';
import type { VoyageScreen } from '../voyage';
import { moneyWords } from '../../game/quests/words';
import { clockWords } from '../../game/travel/travel-ui';
import { GOODS } from '../../actors/data/goods';
import { LOT_KG } from '../../game/economy/cargo';

const props = defineProps<{ screen: VoyageScreen }>();
const screen = props.screen;
const st = screen.state;
const s = screen.play.session;

const passages = computed(() => (void st.rev, screen.passages()));
const atSea = computed(() => (void st.rev, screen.atSea));
const v = computed(() => (void st.rev, screen.voyages.v));
const crewWhy = computed(() => (void st.rev, screen.voyages.crewWhy(screen.byLand)));
/** A cargo of one's own (game/economy/cargo.ts): what is to be had here by the lot, and what lies here of one's own. */
const cargoOpen = ref(false);
const offers = computed(() => (void st.rev, screen.fromId ? s.cargo.offers(screen.fromId) : []));
const mine = computed(() => (void st.rev, screen.fromId ? s.cargo.at(screen.fromId).map((l) => ({ ...l, name: GOODS[l.k].name, sell: s.cargo.fetches(screen.fromId!, l) })) : []));
/** Those going with the wanderer (the people escorted), whose fares are paid with theirs. */
const company = computed(() => (void st.rev, screen.voyages.company()));
const forWhom = computed(() => (company.value.length ? `, for you and ${company.value.length === 1 ? company.value[0] : `${company.value.length} more`}` : ''));

function when(t: number): string {
  const now = s.game.time, d = Math.floor(t / 86400) - Math.floor(now / 86400);
  return `${d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`} at ${clockWords(t)}`;
}
function length(hours: number): string {
  return hours < 24 ? `${hours} hours` : `${Math.round(hours / 24)} days`;
}
const days = computed(() => {
  const x = v.value;
  if (!x) return '';
  const left = Math.max(0, x.hours - x.done);
  return left <= 0 ? (x.kind === 'caravan' ? 'arrived' : 'in harbour') : `${length(left)} to go`;
});
/** A ship of one's own (game/water/ships.ts). */
const own = computed(() => (void st.rev, screen.own));
const port = computed(() => (void st.rev, s.ships.port()));
const crew = computed(() => {
  void st.rev;
  const x = own.value, c = s.ships.crew;
  return x ? { n: c.list(x).length, hands: c.hands(x), of: WANTS[x.hull], mood: moodWord(c.mood(x)), owed: c.wages(x), days: Math.floor(c.days(x)) } : null;
});
/** Whether her stores would last the course laid. */
const scant = computed(() => !!st.course && !!crew.value && crew.value.days * 24 < st.course.hours + 24);
const held = computed(() => (void st.rev, own.value ? s.ships.held(own.value) : 0));
const sailWhy = computed(() => (void st.rev, own.value ? s.ships.whyNotSail(own.value) : null));
/** (The map beneath is clicked while this window stands in its corner.) */
const pulse = ref(0);
const beat = setInterval(() => pulse.value++, 500);
onUnmounted(() => clearInterval(beat));
const chosen = computed(() => (void st.rev, void pulse.value, s.ships.chosen()));
const logEl = ref<HTMLElement | null>(null);
watch(() => st.log.length, () => void nextTick(() => logEl.value?.scrollTo({ top: logEl.value.scrollHeight })));
</script>

<template>
  <div class="voyage card">
    <template v-if="!atSea">
      <header class="row">
        <h2>{{ screen.byLand ? 'With a caravan' : 'Passage by sea' }}</h2>
        <span class="grow" />
        <button @click="screen.close()">{{ screen.byLand ? 'Leave the market' : 'Leave the docks' }} (Esc)</button>
      </header>
      <div class="list">
      <p v-if="screen.asking()" class="dim">{{ screen.byLand ? 'You ask among the carters and merchants which caravans are leaving, and by what roads...' : 'You ask along the quays which ships are sailing, and by what way...' }}</p>
      <p v-else-if="!passages.length" class="dim">{{ screen.byLand ? 'No caravan leaves from here: the carters come and go on their own.' : 'No ship or boat sails from here for another town: only fishing boats work these waters.' }}</p>
      <p v-if="company.length && !screen.asking() && passages.length" class="dim small">With you: {{ company.join(', ') }}. Their fares are paid with yours.</p>
      <div v-for="p in (screen.asking() ? [] : passages)" :key="p.to" class="passage">
        <div class="row">
          <b>{{ p.toName }}</b>
          <span class="dim">&nbsp;{{ p.km }} km, {{ p.kind === 'caravan' ? 'with the wagons by road' : p.kind === 'ferry' ? 'by the ferry' : p.kind === 'river' ? `by riverboat, ${p.down ? 'down' : 'up'} the river` : 'by a merchant ship' }}, {{ length(p.hours) }}</span>
        </div>
        <p v-if="p.why" class="dim small">{{ p.why }}</p>
        <template v-else>
          <p class="dim small">{{ p.kind === 'caravan' ? 'Leaves' : 'Sails' }} {{ when(p.sails) }}.</p>
          <div v-if="p.kind === 'caravan'" class="acts">
            <button @click="screen.book(p, 'deck')">Walk with the wagons ({{ moneyWords(screen.voyages.fareFor(p, 'deck')) }}{{ forWhom }}; bring your own food)</button>
            <button @click="screen.book(p, 'cabin')">Ride in a wagon ({{ moneyWords(screen.voyages.fareFor(p, 'cabin')) }}{{ forWhom }}; the caravan's meals)</button>
            <button :disabled="!!crewWhy" :title="crewWhy ?? ''" @click="screen.book(p, 'crew')">Be hired as a guard (fed, paid by the day; you must stand and fight{{ company.length ? `; ${moneyWords(screen.voyages.fareFor(p, 'crew'))} for ${company.length === 1 ? company[0] : 'the rest'}` : '' }})</button>
          </div>
          <div v-else class="acts">
            <button @click="screen.book(p, 'deck')">On deck ({{ moneyWords(screen.voyages.fareFor(p, 'deck')) }}{{ forWhom }}; bring your own food)</button>
            <button @click="screen.book(p, 'cabin')">A cabin ({{ moneyWords(screen.voyages.fareFor(p, 'cabin')) }}{{ forWhom }}; a bunk and meals)</button>
            <button :disabled="!!crewWhy" :title="crewWhy ?? ''" @click="screen.book(p, 'crew')">Work your passage as a hand (fed, a little pay{{ company.length ? `; ${moneyWords(screen.voyages.fareFor(p, 'crew'))} on deck for ${company.length === 1 ? company[0] : 'the rest'}` : '' }})</button>
          </div>
        </template>
      </div>
      </div>
      <section class="cargo">
        <button class="link" @click="cargoOpen = !cargoOpen">{{ cargoOpen ? '▾' : '▸' }} A cargo of your own{{ mine.length ? ` (${mine.reduce((t, l) => t + l.n, 0)} lots lying here)` : '' }}</button>
        <template v-if="cargoOpen">
          <p class="dim small">Goods by the lot ({{ LOT_KG }} kg), {{ screen.byLand ? 'carried with you on a wagon for a freight charge, and sold at the market where the caravan stops' : 'shipped with you for a freight charge on the passage you take, and sold at the docks where they land' }}.</p>
          <div v-for="l in mine" :key="'m' + l.k + (l.hot ? 'h' : '')" class="row small">
            <span class="grow">{{ l.n }} × {{ l.name }}{{ l.hot ? ', marked' : '' }} (paid {{ moneyWords(Math.round(l.paid / l.n)) }} a lot)</span>
            <button :disabled="l.sell === null" @click="screen.sellLot(l.k, l.hot)">{{ l.sell === null ? (l.hot ? 'Nobody honest will touch it' : 'Not dealt in here') : `Sell a lot (${moneyWords(l.sell)})` }}</button>
          </div>
          <div v-for="o in offers" :key="'o' + o.k" class="row small">
            <span class="grow">{{ o.name }}</span>
            <button @click="screen.buyLot(o.k)">Buy a lot ({{ moneyWords(o.price) }})</button>
          </div>
        </template>
      </section>
      <p v-if="st.message" class="msg">{{ st.message }}</p>
    </template>
    <template v-else>
      <header class="row">
        <h2 v-if="own">{{ cap(own.name) }}, {{ screen.lying ? (port ? 'at' : 'at anchor by') : 'for' }} {{ v?.toName }}</h2>
        <h2 v-else>{{ v?.kind === 'caravan' ? 'On the road to' : 'At sea for' }} {{ v?.toName }}</h2>
        <span class="grow" />
        <span v-if="own" class="dim">{{ soundWords(own.sound) }}{{ screen.lying ? '' : `, ${days}` }}</span>
        <span v-else class="dim">{{ v?.kind === 'caravan' ? (v?.cls === 'crew' ? 'as a guard' : v?.cls === 'cabin' ? 'in a wagon' : 'on foot') : v?.cls === 'crew' ? 'as a hand' : v?.cls === 'cabin' ? 'in a cabin' : 'on deck' }}, {{ days }}</span>
      </header>
      <div ref="logEl" class="log">
        <p v-for="(l, i) in st.log" :key="i">{{ l }}</p>
      </div>
      <div v-if="st.event" class="acts">
        <button v-for="(o, i) in st.event.options" :key="o.id" @click="screen.answer(o.id)">{{ i + 1 }}. {{ o.label }}</button>
      </div>
      <div v-else-if="own && screen.lying" class="acts">
        <p v-if="crew" class="dim small">{{ crew.n ? `A crew of ${crew.n}, ${crew.mood}${crew.owed ? ` (${moneyWords(crew.owed)} owed)` : ''}` : 'No crew' }}{{ crew.hands < crew.of ? `; she wants ${crew.of} to work her, and has ${crew.hands}` : '' }}; stores for {{ crew.days }} days; {{ held }} of {{ HULLS[own.hull].hold }} lots in the hold.</p>
        <button @click="screen.crew()">Crew and stores <kbd>C</kbd></button>
        <span v-if="st.course && sailWhy" class="msg small">{{ sailWhy }}</span>
        <span v-else-if="scant" class="msg small">Her stores will not last so far, with a day in hand.</span>
        <button v-if="st.course" class="primary" :disabled="!!sailWhy" :title="sailWhy ?? ''" @click="screen.sail()">Anchor up for {{ st.course.to.name }}: {{ Math.round(st.course.km) }} km, {{ length(st.course.hours) }} <kbd>Enter</kbd></button>
        <template v-if="!HULLS[own.hull].river">
          <button v-if="chosen" @click="screen.plot(chosen)">Lay a course for {{ chosen.name }}</button>
          <span v-else class="dim small">Click a place on the map to make for it, or choose a port:</span>
        </template>
        <div class="ports"><button v-for="p in st.places" :key="p.id" :class="{ on: st.course?.to.id === p.id }" @click="screen.plot(p)">{{ p.name }}</button></div>
        <button @click="screen.land()">{{ port ? `Go ashore at ${port.name}` : 'Row ashore' }}</button>
        <button v-if="screen.hasDeck" @click="screen.deck()">{{ screen.onDeck ? 'Back to the deck' : 'Go up on deck' }} <kbd>G</kbd></button>
        <button v-if="!screen.onDeck" @click="screen.bide()">Lie here a day</button>
        <button v-if="!screen.onDeck && !port" title="All hands at the lines: fish for the stores" @click="screen.bide(true)">Fish here a day, for the stores</button>
      </div>
      <div v-else class="acts">
        <p v-if="own && crew" class="dim small">A crew of {{ crew.n }}, {{ crew.mood }}; stores for {{ crew.days }} days.</p>
        <button v-if="own" :disabled="screen.busy" @click="screen.crew()">Crew and stores <kbd>C</kbd></button>
        <button v-if="own && !HULLS[own.hull].river" :disabled="screen.busy" @click="screen.heave()">Heave to, and lie here</button>
        <button v-if="st.landed" @click="screen.ashore()">{{ v?.kind === 'caravan' ? `Leave the caravan at ${v?.toName}` : `Go ashore${v?.leaveAt ? '' : ` at ${v?.toName}`}` }} <kbd>Enter</kbd></button>
        <button v-else :disabled="screen.busy" @click="screen.sailOn()">{{ screen.busy ? (v?.kind === 'caravan' ? 'On the road...' : 'Under sail...') : v?.kind === 'ferry' ? 'Cross' : v?.kind === 'river' ? 'On along the river a day' : v?.kind === 'caravan' ? 'On along the road a day' : 'Sail on a day' }} <kbd>Enter</kbd></button>
        <button v-if="!st.landed && screen.hasDeck" :disabled="screen.busy" @click="screen.deck()">{{ screen.onDeck ? 'Back to the deck' : 'Go up on deck' }} <kbd>G</kbd></button>
      </div>
      <p v-if="st.message" class="msg">{{ st.message }}</p>
    </template>
  </div>
</template>

<style scoped>
.voyage { width: min(560px, 94vw); max-height: 85vh; display: flex; flex-direction: column; overflow: hidden; box-sizing: border-box; }
/* The passages scroll within the window, not the page beneath it (from play, 16 December 2026). */
.list { overflow-y: auto; min-height: 0; flex: 1 1 auto; padding-right: 4px; }
.voyage h2 { margin: 0; font-weight: 500; color: var(--accent); }
.passage { margin: 8px 0; padding-top: 6px; border-top: 1px solid rgba(255, 255, 255, 0.08); }
.acts { display: flex; flex-direction: column; gap: 4px; margin: 6px 0; }
.acts button { text-align: left; }
.ports { display: flex; flex-wrap: wrap; gap: 4px; }
.ports .on { border-color: var(--accent); }
.log { overflow-y: auto; min-height: 0; flex: 1 1 auto; margin: 8px 0; }
.log p { margin: 4px 0; }
.msg { margin: 6px 0; }
.cargo { border-top: 1px solid rgba(255, 255, 255, 0.08); padding-top: 6px; }
.cargo .row { display: flex; align-items: center; gap: 8px; margin: 2px 0; }
.cargo .grow { flex: 1; }
.link { background: none; border: none; padding: 0; color: var(--accent); cursor: pointer; }
.small { font-size: 0.85em; margin: 2px 0; }
</style>
