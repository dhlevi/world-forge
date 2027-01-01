<script setup lang="ts">
/** The journal (screens/journal.ts): the work in hand and done, and the story of each. */
import { computed } from 'vue';
import type { JournalScreen } from '../journal';
import type { QuestState } from '../../game/quests/model';

const props = defineProps<{ screen: JournalScreen }>();
const screen = props.screen;
const ui = screen.state;
const active = computed(() => (void ui.version, screen.inHand));
const past = computed(() => (void ui.version, screen.past));
const q = computed(() => (void ui.version, void ui.selected, screen.chosen));
/** The page of the wanderer's name, among the quests' ids (screens/journal.ts, NAME). */
const NAME = '#name';
/** The page of ingredients known (screens/journal.ts, HERBS). */
const HERBS = '#herbs';
/** The page of others in the trade. */
const TRADE = '#trade';
const FOES = '#foes';
const WARS = '#wars';
const posted = computed(() => (void ui.version, screen.posted));
const rivals = computed(() => (void ui.version, screen.rivals));
const foes = computed(() => (void ui.version, screen.foes));
const wars = computed(() => (void ui.version, screen.wars));
const herbs = computed(() => (void ui.version, screen.herbs));
const name = computed(() => (void ui.version, screen.name));
/** Every quest state (game/quests/model.ts, QuestState), so none shows without a word. */
const STATE: Record<QuestState, string> = { offered: 'Offered', active: 'In hand', done: 'Done', failed: 'Given up', expired: 'Run out of time', overtaken: 'No more', waived: 'Settled' };
/** A quest's state in words: one failed is told apart from one given up by its last fact. */
const stateWord = (x: { state: QuestState; facts: { act: string }[] }) => (x.state === 'failed' && x.facts[x.facts.length - 1]?.act !== 'gave-up' ? 'Failed' : STATE[x.state]);
const day = (t: number) => `day ${Math.floor(t / 86400) + 1}`;
const LEVEL: Record<string, string> = { task: 'a task', job: 'a job', chapter: 'a chapter of a longer matter', story: 'a story', epic: 'an epic' };
const MARK: Record<string, string> = { fast: 'quickly', clean: 'cleanly', thorough: 'thoroughly', secret: 'unseen' };
</script>

<template>
  <div class="journal card">
    <header class="row">
      <div class="name">Your journal</div>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <div class="cols">
      <div class="list">
        <button :class="{ on: ui.selected === NAME }" @click="ui.selected = NAME">Reputation and Factions</button>
        <button :class="{ on: ui.selected === TRADE }" @click="ui.selected = TRADE">Adventurers and Rivals</button>
        <button v-if="foes.length" :class="{ on: ui.selected === FOES }" @click="ui.selected = FOES">Great foes and the fey</button>
        <button v-if="wars.length" :class="{ on: ui.selected === WARS }" @click="ui.selected = WARS">The war</button>
        <button :class="{ on: ui.selected === HERBS }" @click="ui.selected = HERBS">Ingredients</button>
        <h3>Tasks, Jobs, and Quests</h3>
        <p v-if="!active.length" class="dim">Nothing. Notice boards and the people you meet may have work.</p>
        <button v-for="x in active" :key="x.id" :class="{ on: x.id === ui.selected }" @click="ui.selected = x.id">{{ x.title }}</button>
        <h3 v-if="past.length">Behind you</h3>
        <button v-for="x in past" :key="x.id" :class="{ on: x.id === ui.selected }" class="dim" @click="ui.selected = x.id">{{ x.title }}</button>
      </div>
      <div v-if="ui.selected === HERBS" class="body">
        <div class="title">Ingredients</div>
        <p class="dim">What you know of the plants, minerals and beasts' parts you have met: Herbalism tells a plant's effects, Alchemy a mineral's, and tasting one tells what it does; brewing, a teacher and a book teach more. What was not learnt by looking it over is marked with how it was learnt.</p>
        <p v-if="!herbs.length" class="dim">Nothing yet. Forage with Herbalism, or buy from an apothecary.</p>
        <p v-for="h in herbs" :key="h.name"><b>{{ h.name }}</b>: {{ h.effects.length ? h.effects.join(', ') : 'nothing known' }}<span v-if="h.effects.length < h.of" class="dim"> ({{ h.of - h.effects.length }} more not yet known)</span></p>
      </div>
      <div v-else-if="ui.selected === TRADE" class="body">
        <template v-if="posted.length">
          <div class="title">Notices of your own</div>
          <p v-for="c in posted" :key="c.id"><b>{{ c.title }}</b><br>{{ c.line }}</p>
        </template>
        <div class="title">Others in the trade</div>
        <p v-if="!rivals.length" class="dim">None that you know of yet. They read the same notice boards as you, and are talked of in the towns.</p>
        <p v-for="x in rivals" :key="x.key"><b>{{ x.name }}</b> <span class="dim">({{ x.who }})</span><br>{{ x.doing }} {{ x.word }}</p>
      </div>
      <div v-else-if="ui.selected === FOES" class="body">
        <div class="title">Great foes and the fey</div>
        <template v-for="m in foes" :key="m.id">
          <p><b>{{ m.name }}</b> <span class="dim">({{ m.who }})</span><br>{{ m.word }}</p>
          <p v-for="l in m.lines" :key="l">{{ l }}</p>
        </template>
      </div>
      <div v-else-if="ui.selected === WARS" class="body">
        <div class="title">The war</div>
        <template v-for="m in wars" :key="m.id">
          <p><b>{{ m.name }}</b> <span class="dim">({{ m.who }})</span><br>{{ m.word }}</p>
          <p v-for="l in m.lines" :key="l">{{ l }}</p>
        </template>
      </div>
      <div v-else-if="ui.selected === NAME" class="body">
        <div class="title">Your name</div>
        <p v-if="name.here">{{ name.here }}</p>
        <h3>What you are known for</h3>
        <p v-if="!name.own.length" class="dim">Nothing yet: no deed of yours has been seen and talked of.</p>
        <p v-for="f in name.own" :key="f.level + f.name"><b>{{ f.name }}</b> <span class="dim">({{ f.level.toLowerCase() }})</span>: <template v-for="(t, i) in f.types" :key="t.type"><span :title="`${t.name} ${t.value} of 100`">{{ i ? '; ' : '' }}{{ t.word }} {{ t.as }}</span></template>.</p>
        <p v-if="name.onTheWay" class="dim">Word of {{ name.onTheWay === 1 ? 'a deed' : `${name.onTheWay} deeds` }} of yours is still on its way to the wider country.</p>
        <template v-for="d in name.personas" :key="d.name">
          <h3>As {{ d.name }}<span v-if="d.worn" class="dim"> (worn now)</span></h3>
          <p v-if="!d.lines.length" class="dim">Not yet known anywhere.</p>
          <p v-for="f in d.lines" :key="f.level + f.name"><b>{{ f.name }}</b> <span class="dim">({{ f.level.toLowerCase() }})</span>: <template v-for="(t, i) in f.types" :key="t.type">{{ i ? '; ' : '' }}{{ t.word }} {{ t.as }}</template>.</p>
        </template>
        <h3>Factions</h3>
        <p v-if="!name.factions.members.length" class="dim">You belong to none.</p>
        <p v-for="m in name.factions.members" :key="m.id" class="row-f">
          <span><b>{{ m.name }}</b>: {{ m.rank }} <span class="dim">({{ m.kind }}{{ m.secret ? (m.exposed ? ', secret, but known' : ', secret') : '' }}; {{ m.standing }})</span></span>
          <button v-if="m.how !== 'born' || m.kind === 'faith' || m.kind === 'trade'" class="mini" @click="screen.leaveFaction(m.id)">{{ m.kind === 'faith' ? 'Forsake' : 'Leave' }}</button>
        </p>
        <template v-if="name.factions.offers.length">
          <h3>Asked to join</h3>
          <p v-for="o in name.factions.offers" :key="o.id" class="row-f">
            <span><b>{{ o.name }}</b><span v-if="o.secret" class="dim"> (secret)</span></span>
            <span><button class="mini" @click="screen.accept(o.id)">Join</button> <button class="mini" @click="screen.decline(o.id)">Decline</button></span>
          </p>
        </template>
        <template v-if="name.factions.standings.length">
          <h3>How others stand toward you</h3>
          <p v-for="f in name.factions.standings" :key="f.id"><b>{{ f.name }}</b> <span class="dim">({{ f.kind }})</span>: {{ f.word }} <span class="dim">({{ f.v > 0 ? '+' : '' }}{{ f.v }})</span></p>
        </template>
        <template v-if="name.wanted.length">
          <h3>Wanted</h3>
          <p v-for="w in name.wanted" :key="w.id">In {{ w.name }}, for {{ w.for || 'crimes not answered for' }}.</p>
        </template>
        <h3>What people tell of</h3>
        <p v-if="!name.told.length" class="dim">Nothing that people talk of.</p>
        <p v-for="(d, i) in name.told" :key="'t' + i" class="fact">Day {{ d.day }}, {{ d.where }}: {{ d.who }} {{ d.what }}.</p>
      </div>
      <div v-else-if="q" class="body">
        <div class="title">{{ q.title }} <span class="dim">({{ stateWord(q) }})</span></div>
        <p>{{ q.text }}</p>
        <p class="dim">{{ q.reward.copper || q.giver.kind !== 'person' ? 'For' : 'With' }} {{ q.giver.kind === 'place' ? `${q.giver.name}, in ${q.giver.siteName}` : q.giver.kind === 'person' ? `${q.giver.given}, the ${q.giver.name}, of ${q.giver.siteName ?? 'the country'}` : q.giver.name }}<template v-if="q.reward.copper">; {{ q.reward.copper }} copper</template>. It is {{ LEVEL[q.level] }}.<template v-if="q.state === 'active' && q.deadline"> Wanted by {{ day(q.deadline) }}.</template></p>
        <p v-if="screen.race(q)" class="race">{{ screen.race(q) }}</p>
        <p v-if="q.marks?.length" class="dim">Done {{ q.marks.map((m) => MARK[m]).join(', ') }}.</p>
        <template v-if="q.state === 'active'">
          <h3>{{ q.parts[q.parts.length - 1]?.title ?? 'To do' }}</h3>
          <p v-for="(l, i) in screen.todo(q)" :key="i">{{ l }}</p>
          <template v-if="screen.leads(q).length">
            <h3>Leads</h3>
            <p v-for="(l, i) in screen.leads(q)" :key="'l' + i" :class="{ dim: l.found }">{{ l.text }} ({{ l.where }}){{ l.found ? `: ${l.found}.` : '.' }}</p>
          </template>
        </template>
        <h3>What has happened</h3>
        <p v-for="(l, i) in screen.tell(q)" :key="'f' + i" class="fact">{{ l }}</p>
        <template v-if="q.state === 'active'">
          <p v-if="screen.binding(q)" class="dim">{{ screen.binding(q) }}</p>
          <button v-else @click="screen.giveUp(q)">Give it up</button>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.race { color: var(--accent); }
.journal { width: min(820px, 96vw); max-height: 88vh; display: flex; flex-direction: column; gap: 8px; }
.name { font-size: 1.3em; color: var(--accent); }
.cols { display: flex; gap: 12px; min-height: 0; overflow: auto; flex-wrap: wrap; }
.list { flex: 1 1 220px; display: flex; flex-direction: column; gap: 3px; }
.list button { text-align: left; }
.list button.on { border-color: var(--accent); }
.body { flex: 2 1 320px; }
.body p { margin: 4px 0; }
.title { font-weight: bold; }
.fact { color: var(--dim); }
.row-f { display: flex; justify-content: space-between; gap: 8px; align-items: center; }
.mini { padding: 1px 6px; font-size: 0.85em; }
h3 { margin: 8px 0 4px; }
</style>
