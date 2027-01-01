<script setup lang="ts">
/** The party: each companion, their health and terms, what is owed, and what can be asked of them. */
import { computed } from 'vue';
import type { PartyScreen } from '../party';
import { moneyText } from '../../actors/components';
import { opinionWords } from '../../world/opinions';
import { CARES } from '../../rules/party-mind';
import { changedWords } from '../../rules/values';
import { SKILL } from '../../actors/data/skills';
import { ORDERS, SORTS, type HireSort, type Order } from '../../rules/party';

const props = defineProps<{ screen: PartyScreen }>();
const screen = props.screen, st = screen.state, s = screen.play.session, party = s.company;
const days = (t: number) => {
  const d = Math.max(0, Math.ceil((t - s.game.time) / 86400));
  return `${d} day${d === 1 ? '' : 's'}`;
};
const view = computed(() => {
  void st.rev;
  return {
    former: party.mind.former.slice(0, 8).map((f) => ({ f, road: party.mind.home(f) ? 0 : Math.max(1, Math.ceil(((f.back ?? 0) - s.game.time) / 86400)), free: party.mind.free(f), ago: Math.floor((s.game.time - f.t) / 86400), what: f.sort in SORTS ? SORTS[f.sort as HireSort].name : f.sort })), fallen: party.mind.fallen,
    ...party.most(), share: party.keep.share, stock: party.keep.stock(), lend: st.gear ? party.gear.toLend() : [],
    goods: st.goods ? party.goods() : [],
    list: party.list.map((c) => ({
      c, health: party.health(c), orders: party.orders(c), owed: party.owes(c), doing: party.fight.doing(c), thinks: opinionWords(s.people.opinions.of(c.p.id, s.game.time)),
      late: (c.wage > 0 && s.game.time - c.paidTo > 8 * 86400) || (!!c.due && s.game.time - (c.dueAt ?? 0) > 86400),
      mood: party.mind.mood(c), why: party.mind.reasons(c).slice(0, 5), bonds: party.mind.bondsOf(c), cares: party.mind.known(c).map((id) => CARES[id].name), changed: changedWords(c.drift),
      knows: party.keep.knows(c).slice(0, 4).map((k) => `${SKILL.get(k.id)?.name ?? k.id} ${k.n}`).join(', '), gear: st.gear === c.p.id ? party.gear.of(c) : [],
      wish: party.cause.trusts(c) ? 'There is something they would ask of you: talk to them.' : c.wish?.state === 'asked' ? `You have given your word: ${s.quests.list.find((q) => q.id === c.wish!.id)?.title ?? 'what they asked'}.` : '',
      what: c.sort in SORTS ? SORTS[c.sort as HireSort].name : c.sort === 'kin' ? (c.p.tie ?? 'kin') : c.sort === 'debt' ? 'paying a debt' : c.sort === 'cause' ? 'here for a cause' : c.sort === 'spouse' ? (c.p.female ? 'your wife' : 'your husband') : c.sort === 'crew' ? `your ship's ${c.p.trade.replace(/^ship's /, '')}` : 'friend',
      terms: c.sworn ? `sworn to you${c.terms === 'own' ? '' : ', for an equal share'}` : c.sort === 'debt' ? 'with you till the debt is paid' : c.sort === 'cause' ? 'with you till it is done' : c.sort === 'crew' ? 'on the ship\'s wages' : c.terms === 'own' ? 'with you for reasons of their own' : `${c.wage ? `${moneyText(c.wage)} a day` : ''}${c.terms === 'both' ? ' and ' : ''}${c.terms !== 'wage' ? 'an equal share' : ''}`,
    })),
  };
});
const orders = Object.entries(ORDERS) as [Order, (typeof ORDERS)[Order]][];
</script>

<template>
  <div class="party card">
    <header class="row">
      <h2>Your company</h2>
      <span class="dim">{{ view.list.length }} with you; you can lead {{ view.well }} well, and {{ view.most }} at most</span>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <p v-if="!view.list.length" class="dim">You travel alone. Swords are for hire at an adventurers' or a warriors' hall, and now and then at an inn; porters at a market; healers, scouts and hedge mages are rarer. Friends and kin may come if you ask them, and so may one who owes you.</p>
    <div v-if="view.list.length && s.state.mode === 'local'" class="acts orders">
      <button v-for="[id, o] in orders" :key="id" :title="o.about" @click="screen.give(id)">{{ o.label }} ({{ o.key.toUpperCase() }})</button>
      <span class="dim small">to {{ st.pick ? view.list.find((v) => v.c.p.id === st.pick)?.c.p.given : 'all' }}<template v-if="view.list.length > 1"> (1 to {{ view.list.length }} picks one)</template></span>
    </div>
    <label v-if="view.list.length" class="small dim share"><input type="checkbox" :checked="view.share" @change="screen.share(($event.target as HTMLInputElement).checked)" /> Share your food with them: you carry {{ view.stock.days < 0.5 ? 'less than a day\'s' : `about ${Math.round(view.stock.days)} day${Math.round(view.stock.days) === 1 ? '\'s' : 's\''}` }} for you all (a day's is kept for you; each has some of their own)</label>
    <section v-for="(v, i) in view.list" :key="v.c.p.id" class="one" :class="{ picked: st.pick === v.c.p.id }">
      <div class="row">
        <span v-if="view.list.length > 1" class="dim pickable" @click="st.pick = st.pick === v.c.p.id ? null : v.c.p.id">{{ i + 1 }}</span>
        <b>{{ v.c.p.name }}</b> <span class="dim">{{ v.what }}, {{ v.c.p.age }}<template v-if="v.c.mode === 'wait'">; waiting</template><template v-else-if="v.doing">; {{ v.doing }}</template></span>
        <span class="grow" />
        <span class="mood" :class="v.mood">{{ v.mood }}</span>
        <span class="hb" :title="v.health.word"><span :style="{ width: `${Math.round(v.health.bar * 100)}%` }" :class="{ bad: v.health.bar < 0.35, warn: v.health.bar < 0.6 }" /></span>
        <span class="dim">{{ v.health.word }}</span>
      </div>
      <p class="dim small">
        {{ v.terms[0].toUpperCase() + v.terms.slice(1) }}<template v-if="v.c.until !== undefined">; {{ days(v.c.until) }} left</template>.
        <span v-if="v.owed" :class="{ owed: v.late }">Owed {{ moneyText(v.owed) }}{{ v.late ? ', and late' : ' so far' }}.</span>
        <template v-if="v.knows">Knows: {{ v.knows }}. </template>
        Toward you: {{ v.thinks.replace(' toward you', '') }}.
        <template v-if="v.cares.length">Cares for {{ v.cares.join(', ') }}. </template>
        <template v-if="v.changed.length">Is {{ v.changed.join(', ') }} than when you met. </template>
        <template v-if="v.bonds.length">{{ v.bonds.join('; ').replace(/^./, (x) => x.toUpperCase()) }}. </template>
        <span v-if="v.wish">{{ v.wish }} </span>
        <span v-if="v.c.notice" class="owed">Means to leave you at the next settlement.</span>
      </p>
      <p v-if="v.why.length" class="small whys"><span v-for="w in v.why" :key="w.why" :class="w.value > 0 ? 'up' : 'down'">{{ w.value > 0 ? '+' : '−' }} {{ w.why }}</span></p>
      <div class="acts">
        <button v-for="o in v.orders" :key="o.id" :disabled="!!o.why" :title="o.why ?? ''" @click="screen.act(v.c, o.id)">{{ o.label }}</button>
        <button v-if="v.owed" :class="{ on: st.goods === v.c.p.id }" @click="st.goods = st.goods === v.c.p.id ? null : v.c.p.id">Pay in goods</button>
        <button v-if="v.c.mode === 'follow'" :class="{ on: st.gear === v.c.p.id }" @click="((st.gear = st.gear === v.c.p.id ? null : v.c.p.id), (st.ask = null))">Gear</button>
      </div>
      <div v-if="st.goods === v.c.p.id && v.owed" class="acts goods">
        <span v-if="!view.goods.length" class="dim small">You carry nothing loose of any worth.</span>
        <button v-for="x in view.goods" :key="x.item.uid" @click="screen.hand(v.c, x.item.uid)">{{ x.name }} <span class="dim">({{ moneyText(x.worth) }})</span></button>
      </div>
      <div v-if="st.gear === v.c.p.id" class="goods">
        <div class="dim small">They have:</div>
        <div v-for="x in v.gear" :key="x.item.uid" class="row small">
          <span>{{ x.name }} <span class="dim">({{ x.where }}{{ x.lent ? ', lent by you' : '' }})</span></span>
          <template v-if="x.lent">
            <button @click="screen.gear(v.c, 'back', x.item.uid)">Take back</button>
            <button @click="screen.gear(v.c, 'give', x.item.uid)">Give for good</button>
          </template>
        </div>
        <div class="dim small">{{ view.lend.length ? 'Lend them, from your packs:' : 'You carry no arms, armour or clothes to lend.' }}</div>
        <div class="acts">
          <template v-for="x in view.lend" :key="x.item.uid">
            <button @click="screen.gear(v.c, 'lend', x.item.uid)">{{ x.name }}</button>
            <button v-if="st.ask === x.item.uid" class="primary" @click="screen.gear(v.c, 'ask', x.item.uid)">Ask them to use it all the same</button>
          </template>
        </div>
      </div>
    </section>
    <details v-if="view.former.length || view.fallen.length" class="small dim">
      <summary>Those who have travelled with you</summary>
      <div v-for="x in view.former" :key="x.f.p.id">{{ x.f.p.name }}, {{ x.what }}: {{ x.f.days }} day{{ x.f.days === 1 ? '' : 's' }} with you; {{ x.f.why }}, {{ x.ago ? `${x.ago} day${x.ago === 1 ? '' : 's'} ago` : 'today' }}. {{ x.f.site && !(x.f.sort in SORTS) ? (x.road ? `On the road home${x.f.site.name === 'home' ? '' : ` to ${x.f.site.name}`}, ${x.road} day${x.road === 1 ? '' : 's'} yet.` : x.f.site.name === 'home' ? 'At home.' : `At home in ${x.f.site.name}.`) : x.f.site ? `${x.road ? `On the road (${x.road} day${x.road === 1 ? '' : 's'} yet), to be found` : 'To be found'} ${x.f.site.placeName ? `at ${x.f.site.placeName}, ` : ''}in ${x.f.site.name}${x.free || x.road ? '' : ' (away at other work this week)'}.` : 'Gone home.' }}</div>
      <div v-for="x in view.fallen" :key="x.name + x.t">{{ x.name }} fell {{ x.where }}.</div>
    </details>
    <footer class="msg">{{ st.message }}</footer>
  </div>
</template>

<style scoped>
.party { width: min(720px, 94vw); max-height: 86vh; overflow: auto; }
.party h2 { margin: 0; font-weight: 500; color: var(--accent); }
.grow { flex: 1; }
.one { border-top: 1px solid var(--line); padding: 8px 0; }
.small { font-size: 0.9em; margin: 4px 0; }
.hb { display: inline-block; width: 90px; height: 7px; background: #2a2f3e; border-radius: 4px; overflow: hidden; }
.hb span { display: block; height: 100%; background: #6aa36a; }
.hb .warn { background: #d9a441; }
.hb .bad { background: #c84a3a; }
.mood { font-size: 0.9em; margin-right: 8px; }
.content { color: #8fc98f; }
.uneasy { color: #d9a441; }
.sour, .leaving { color: #d9705a; }
.whys { display: flex; flex-wrap: wrap; gap: 2px 14px; }
.up { color: #8fb98f; }
.down { color: #c98a78; }
.orders { padding: 6px 0 10px; align-items: center; }
.goods { margin-top: 6px; padding-left: 12px; border-left: 2px solid var(--line); }
.goods .row { gap: 6px; }
.goods .row button { padding: 1px 7px; font-size: 0.9em; }
.share { display: flex; flex-direction: row; align-items: center; gap: 6px; }
.share input { width: auto; flex: none; }
.pickable { cursor: pointer; border: 1px solid var(--line); border-radius: 4px; padding: 0 6px; margin-right: 4px; }
.picked .pickable { color: var(--accent); border-color: var(--accent); }
.owed { color: #d98a6a; }
.acts { display: flex; flex-wrap: wrap; gap: 5px; }
.acts button { padding: 3px 9px; font-size: 0.9em; }
.msg { color: var(--accent); min-height: 1.3em; margin-top: 6px; }
</style>
