<script setup lang="ts">
/** Those for hire at a hall, an inn or a market: what they are, what they ask, and on what terms. */
import { computed } from 'vue';
import type { HireScreen } from '../party';
import { moneyText } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import { KNOWS } from '../../rules/party-keep';
import { SKILL } from '../../actors/data/skills';
import { CONTRACT_DAYS, IN_HAND, SORTS, wageOn, type Terms } from '../../rules/party';

const props = defineProps<{ screen: HireScreen }>();
const screen = props.screen, st = screen.state, party = screen.play.session.company;
const TERMS: Terms[] = ['wage', 'both', 'share'];
const word = (skill: number) => (skill >= 56 ? 'a veteran' : skill >= 46 ? 'skilled at arms' : skill >= 34 ? 'trained at arms' : 'no fighter');
const label = (t: Terms, wage: number) => (t === 'wage' ? `${moneyText(wage)} a day` : t === 'both' ? `${moneyText(wageOn('both', wage))} a day and a share` : 'an equal share alone');
const view = computed(() => {
  void st.rev;
  return { ...party.most(), have: party.list.length, money: screen.play.player?.get(Inventory)?.money() ?? 0, list: screen.list.map((x) => ({ x, d: SORTS[x.sort], knows: Object.entries(KNOWS[x.sort]).filter(([, n]) => n >= 25).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => (SKILL.get(id)?.name ?? id).toLowerCase()).join(', '), terms: TERMS.map((t) => ({ t, label: label(t, x.wage), why: party.whyNotHire(x, t) })) })) };
});
</script>

<template>
  <div class="hire card">
    <header class="row">
      <h2>For hire at {{ screen.place.name }}</h2>
      <span class="grow" />
      <span class="dim">You have {{ moneyText(view.money) }}</span>
      <button @click="screen.close()">Done (Esc)</button>
    </header>
    <p class="dim small">{{ IN_HAND }} days are paid in hand, the rest by the week. A share is an equal part of what the company has gained by each week's end, in coin and goods, wages paid. You have {{ view.have }} with you, can lead {{ view.well }} well, and {{ view.most }} at most.</p>
    <p v-if="st.ready && !view.list.length" class="dim">Nobody here is looking for work this week.</p>
    <section v-for="v in view.list" :key="v.x.p.id" class="one">
      <div><b>{{ v.x.p.name }}</b> <span class="dim"><template v-if="v.x.known">who has travelled with you before, and is {{ screen.play.session.people.opinions.of(v.x.p.id, screen.play.session.game.time) >= 12 ? 'glad to see you' : screen.play.session.people.opinions.of(v.x.p.id, screen.play.session.game.time) < -15 ? 'not glad to see you' : 'civil enough' }}; </template>{{ v.d.name }}, {{ v.x.p.age }}; {{ word(v.x.skill) }}; {{ v.d.about }}<template v-if="v.knows">; knows {{ v.knows }}</template></span></div>
      <div v-for="t in v.terms" :key="t.t" class="row terms">
        <span class="what" :class="{ off: !!t.why }">{{ t.label[0].toUpperCase() + t.label.slice(1) }}</span>
        <button v-for="d in CONTRACT_DAYS" :key="d" :disabled="!!t.why" :title="t.why ?? ''" @click="screen.hire(v.x, t.t, d)">{{ d }} days</button>
        <span v-if="t.why" class="dim small">{{ t.why }}</span>
      </div>
    </section>
    <footer class="msg">{{ st.message }}</footer>
  </div>
</template>

<style scoped>
.hire { width: min(720px, 94vw); max-height: 86vh; overflow: auto; }
.hire h2 { margin: 0; font-weight: 500; color: var(--accent); }
.grow { flex: 1; }
.one { border-top: 1px solid var(--line); padding: 8px 0; }
.terms { gap: 6px; margin-top: 4px; align-items: center; }
.terms button { padding: 2px 9px; font-size: 0.9em; }
.what { width: 17em; }
.off { opacity: 0.55; }
.small { font-size: 0.9em; }
.msg { color: var(--accent); min-height: 1.3em; margin-top: 6px; }
</style>
