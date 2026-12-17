<script setup lang="ts">
/** The prayer window: the faith, piety, the patron, a prayer, and the calls that may be made (docs/design/religion.md). */
import { computed } from 'vue';
import type { PrayerScreen } from '../prayer';
import { cap } from '../../util';

const props = defineProps<{ screen: PrayerScreen }>();
const screen = props.screen;
const st = screen.state;

const view = computed(() => {
  void st.version;
  const dv = screen.dv;
  const faith = dv.faithName();
  if (!faith) return null;
  const v = dv.view(), fav = dv.favoured(), place = dv.place();
  const boons = dv.comp(false)?.d.boons ?? [];
  return {
    faith,
    v,
    piety: Math.round(dv.piety()),
    fav,
    favWords: fav ? dv.sphereWords(fav) : '',
    chose: dv.chose(),
    whyNoChoice: dv.whyNoChoice(),
    deities: dv.deities().map((d) => ({ ...d, words: dv.sphereWords(d) })),
    calls: dv.calls(),
    offerings: dv.whyNoOffering() ? [] : dv.offerings(),
    teaching: dv.teaching(),
    holy: dv.holyDay(),
    known: dv.knownHere(),
    town: screen.play.session.justice.settlement()?.name ?? null,
    whyNoPreach: dv.whyNoPreach(),
    teachable: dv.teachable(),
    vowable: dv.vowable(),
    vowed: dv.comp(false)?.d.vow ?? null,
    learnt: (dv.comp(false)?.d.prayers ?? []).map((id) => dv.calls().find((c) => c.call.id === id)?.call.label ?? id),
    place,
    boons: boons.filter((b) => b.until > screen.play.session.game.time),
  };
});

const hours = (t: number) => {
  const h = (t - screen.play.session.game.time) / 3600;
  return h >= 1.5 ? `${Math.round(h)} hours` : `${Math.max(1, Math.round(h * 60))} minutes`;
};
</script>

<template>
  <div class="prayer card">
    <header class="row">
      <h2>Prayer</h2>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <p v-if="!view" class="dim">You keep no faith to pray in.</p>
    <template v-else>
      <p>
        <b>{{ cap(view.faith) }}</b><span v-if="view.v" class="dim">, {{ view.v.kind }}</span>.
        <span v-if="view.place.at === 'holy'"> You stand at {{ view.place.name }}, a holy place of the faith.</span>
        <span v-else-if="view.place.at === 'temple'"> You are in a house of the faith.</span>
      </p>
      <p v-if="view.holy.today" class="feast">Today is {{ view.holy.today }}: prayer at a temple, shrine or holy place keeps it.</p>
      <p v-else-if="view.holy.next" class="dim small">The next holy day: {{ view.holy.next.name }}, in {{ view.holy.next.days }} day{{ view.holy.next.days === 1 ? '' : 's' }}.</p>
      <p v-if="view.vowed" class="small">You are vowed to go on pilgrimage to <b>{{ view.vowed.site }}</b>, {{ Math.max(0, Math.ceil((view.vowed.at + 120 * 86400 - screen.play.session.game.time) / 86400)) }} days left to keep it.</p>
      <p v-if="view.town" class="dim small">{{ view.known ? `In ${view.town} you are known for one of your faith.` : `In ${view.town} no one yet knows your faith: prayer or an offering seen, or preaching, would tell them.` }}</p>
      <div class="gauge" :title="`Piety ${view.piety} of 100`">
        <span>Piety</span>
        <div class="bar"><div class="fill" :style="{ width: `${view.piety}%` }" /></div>
        <b>{{ view.piety }}</b>
      </div>
      <p v-if="screen.state.loading && !view.v" class="dim">...</p>
      <template v-if="view.fav">
        <p>
          Your patron: <b>{{ view.fav.name }}</b>, {{ view.fav.domain }}<span v-if="!view.chose && view.deities.length > 1" class="dim"> (the faith's first, until you choose)</span>.
          <span class="dim">Answers prayers of {{ view.favWords }}.</span>
        </p>
        <div class="acts">
          <button class="primary" @click="screen.pray()">Pray a while (Enter)</button>
          <button v-if="view.town" :disabled="!!view.whyNoPreach" :title="view.whyNoPreach ?? ''" @click="screen.preach()">Preach in the streets (an hour)</button>
        </div>
        <template v-if="view.deities.length > 1">
          <h3>The gods and saints of the faith</h3>
          <ul class="gods">
            <li v-for="d in view.deities" :key="d.name" :class="{ on: d.name === view.fav.name }">
              <span><b>{{ d.name }}</b>, {{ d.domain }} <span class="dim">({{ d.words }})</span></span>
              <button v-if="d.name !== view.fav.name" :disabled="!!view.whyNoChoice" :title="view.whyNoChoice ?? ''" @click="screen.choose(d.name)">Choose</button>
            </li>
          </ul>
        </template>
        <template v-if="view.teachable.length">
          <h3>Prayers the priest would teach (a gift of 15 copper, an hour)</h3>
          <ul class="calls">
            <li v-for="t in view.teachable" :key="t.id">
              <div>{{ t.label }}</div>
              <button :disabled="!!t.why" :title="t.why ?? ''" @click="screen.teach(t.id)">Learn</button>
            </li>
          </ul>
        </template>
        <template v-if="view.vowable.length">
          <h3>A pilgrimage</h3>
          <ul class="calls">
            <li v-for="h in view.vowable" :key="h.name">
              <div>Vow to pray at <b>{{ h.name }}</b> <span class="dim small">({{ h.km }} km)</span></div>
              <button :disabled="!!h.why" :title="h.why ?? ''" @click="screen.vow(h.name)">Vow</button>
            </li>
          </ul>
        </template>
        <template v-if="view.offerings.length">
          <h3>Offerings</h3>
          <ul class="calls">
            <li v-for="o in view.offerings" :key="o.id">
              <div>{{ o.label }} <span v-if="o.piety" class="dim small">(piety {{ o.piety }})</span></div>
              <button :disabled="!!o.why" :title="o.why ?? ''" @click="screen.offer(o.id)">Offer</button>
            </li>
          </ul>
        </template>
        <h3>Call on the gods</h3>
        <ul class="calls">
          <li v-for="c in view.calls" :key="`${c.call.id}|${c.deity}`">
            <div>
              <b>{{ c.call.label }}</b><span class="dim"> to {{ c.deity }}</span>
              <div class="dim small">{{ c.call.gives }}</div>
              <div class="dim small">About {{ c.chance }} in 100<span v-if="c.why.length"> ({{ c.why.join('; ') }})</span>; costs {{ c.deity === view.fav.name ? c.call.cost : c.call.cost * 2 }} piety if answered.</div>
            </div>
            <button :disabled="!!c.whyNot" :title="c.whyNot ?? ''" @click="screen.call(c.call.id, c.deity)">Pray</button>
          </li>
        </ul>
        <p v-if="view.learnt.length" class="small dim">Prayers you have learnt: {{ view.learnt.join('; ') }}.</p>
        <template v-if="view.teaching.length">
          <h3>The faith's teaching</h3>
          <p v-for="t in view.teaching" :key="t.name" class="small"><b>{{ t.name }}</b>: {{ t.text }} <span class="dim">({{ t.weighs }})</span></p>
        </template>
        <template v-if="view.boons.length">
          <h3>With you still</h3>
          <p v-for="b in view.boons" :key="b.id" class="small">{{ b.label }}, for {{ hours(b.until) }} more.</p>
        </template>
      </template>
    </template>
    <p v-if="st.message" class="msg">{{ st.message }}</p>
    <p class="dim small">
      Pray each day to keep your piety; at a temple of your faith it counts for more, and at one of its holy places more again. Two days without prayer and it begins to wear away. Ask the gods too often and they grow deaf to you.
    </p>
  </div>
</template>

<style scoped>
.prayer { width: min(640px, 94vw); max-height: 88vh; overflow-y: auto; }
.prayer h2 { margin: 0; font-weight: 500; color: var(--accent); }
h3 { margin: 10px 0 4px; color: var(--dim); font-size: 0.8em; font-weight: 500; text-transform: uppercase; letter-spacing: 0.05em; }
p { margin: 4px 0; }
.gauge { display: flex; align-items: center; gap: 8px; margin: 6px 0; }
.bar { flex: 1; height: 8px; background: var(--bg); border: 1px solid var(--line); border-radius: 4px; overflow: hidden; }
.fill { height: 100%; background: var(--accent); }
.acts { display: flex; gap: 6px; margin: 6px 0; }
ul { list-style: none; margin: 0; padding: 0; }
.gods li, .calls li { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 4px 0; border-top: 1px solid var(--line); }
.gods li.on b { color: var(--accent); }
.calls button, .gods button { flex: none; padding: 3px 10px; }
.small { font-size: 0.85em; }
.msg { margin: 8px 0 4px; }
.feast { color: var(--accent); }
</style>
