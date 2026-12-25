<script setup lang="ts">
/** A notice board (screens/notices.ts): the notices as written, what is read of them, and taking one up. */
import { computed, watch } from 'vue';
import { itemDef } from '../../actors/items/defs';
import { itemName } from '../../actors/items/item';
import { moneyText } from '../../actors/components/index';
import { payWord, WANTED, type Kind } from '../../rules/contracts';
import type { NoticesScreen } from '../notices';
import { whoOf } from '../../game/quests';
import { moneyWords } from '../../game/quests/words';
import Portrait from '../../components/Portrait.vue';

const props = defineProps<{ screen: NoticesScreen }>();
const screen = props.screen;
const ui = screen.state;
const notices = computed(() => (void ui.version, screen.notices));
const reading = computed(() => (void ui.version, screen.reading));
const pinned = computed(() => (void ui.version, reading.value ? [] : screen.pinned));
const wanted = computed(() => (void ui.version, reading.value ? [] : screen.wanted));
/** Notices of the wanderer's own (game/story/contracts.ts). */
const own = computed(() => (void ui.version, screen.own));
const draft = screen.draft;
const KINDS: Record<Kind, string> = { fetch: 'Goods wanted', carry: 'Something to be carried', clear: 'A place to be cleared', pass: 'Work you have in hand', find: 'Someone to be found', guard: 'A homestead to be kept' };
const kinds = computed(() => (draft.on ? screen.kinds : []));
const offer = computed(() => (void ui.version, draft.on ? screen.offer : null));
const asked = computed(() => (draft.on ? screen.asked.filter((o) => o.kind === draft.kind) : []));
const most = computed(() => WANTED.find((w) => w.def === draft.def)!);
const noPost = computed(() => (void ui.version, void draft.pay, offer.value, draft.on ? screen.whyNotPost() : null));
// The usual pay is written in as the notice changes; the wanderer may write another.
watch(() => offer.value?.fair, (f) => { if (f) draft.pay = f; });
watch(() => draft.def, () => { draft.n = Math.min(draft.n, most.value.most) || most.value.step; });
const words = (id: string): string => itemDef(id).plural ?? `${itemDef(id).name}s`;
function begin(): void {
  draft.on = true;
  screen.pick('fetch');
}
const STATE: Record<string, string> = { active: 'You have taken this up.', done: 'You have done this.', failed: 'You gave this up.', expired: 'The time for this ran out.', overtaken: 'This is no more.', waived: 'This is settled.' };
</script>

<template>
  <div class="notices card">
    <header class="row">
      <div class="name">The notice board, {{ screen.site.name }}</div>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <p v-if="screen.reader && notices.some((q) => screen.helped(q))" class="dim">{{ screen.reader }} reads it out for you, a finger under each line.</p>
    <p v-if="reading" class="dim">You look over the notices...</p>
    <p v-else-if="!notices.length" class="dim">Nothing is posted but old, torn notices.</p>
    <div v-for="(q, i) in notices" :key="q.id" class="notice">
      <div class="written" :title="screen.writing(q).text.tongue ? `Written in ${screen.writing(q).text.tongue}` : ''">
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div v-if="screen.writing(q).title.svg" class="script" v-html="screen.writing(q).title.svg" />
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div v-if="screen.writing(q).text.svg" class="script" v-html="screen.writing(q).text.svg" />
      </div>
      <template v-if="ui.shown[q.id]">
        <template v-if="screen.writing(q).text.reading === 'all'">
          <div class="title">{{ q.title }}</div>
          <p>{{ q.text }}</p>
          <div class="dim">Posted by {{ whoOf(q.giver) }}. Pays {{ q.reward.copper }} copper.</div>
        </template>
        <template v-else-if="screen.writing(q).text.reading === 'some'">
          <div class="title mixed">{{ screen.writing(q).title.read }}</div>
          <p class="mixed">{{ screen.writing(q).text.read }}</p>
          <div class="dim">You follow about {{ Math.round(screen.writing(q).text.understood * 10) }} words in 10. Posted by {{ whoOf(q.giver) }}; you can make out the sum: {{ q.reward.copper }} copper.</div>
        </template>
        <template v-else>
          <p class="sounded">{{ screen.writing(q).text.read }}</p>
          <div class="dim">You sound out the letters{{ screen.writing(q).text.understood > 0 ? `, and know ${Math.round(screen.writing(q).text.understood * 10)} words in 10 of it from hearing them spoken` : '' }}; you make out a sum: {{ q.reward.copper }} copper.</div>
        </template>
        <p v-if="screen.trade(q)" class="trade">{{ screen.trade(q) }}</p>
      </template>
      <div class="row">
        <span v-if="screen.why(q)" class="dim">{{ screen.why(q) }}</span>
        <span class="grow" />
        <button v-if="!ui.shown[q.id]" :disabled="!!screen.why(q)" @click="screen.read(q)"><kbd v-if="i < 9">{{ i + 1 }}</kbd> {{ screen.writing(q).text.reading === 'letters' ? 'Sound it out' : 'Read it' }}<template v-if="screen.writing(q).text.tongue"> ({{ screen.writing(q).text.tongue }})</template></button>
        <template v-else-if="q.state === 'offered'">
          <span v-if="screen.whyNotTake(q)" class="dim">{{ screen.whyNotTake(q) }}</span>
          <button :disabled="!!screen.whyNotTake(q)" @click="screen.take(q)"><kbd v-if="i < 9">{{ i + 1 }}</kbd> Take it up</button>
        </template>
        <span v-else class="dim">{{ STATE[q.state] }}</span>
      </div>
    </div>
    <template v-if="pinned.length">
      <div class="dim">Pinned up besides:</div>
      <div v-for="(n, j) in pinned" :key="n.id" class="notice gossip">
        <div class="written" :title="screen.writing(n).text.tongue ? `Written in ${screen.writing(n).text.tongue}` : ''">
          <!-- eslint-disable-next-line vue/no-v-html -->
          <div v-if="screen.writing(n).text.svg" class="script" v-html="screen.writing(n).text.svg" />
        </div>
        <template v-if="ui.shown[n.id]">
          <template v-if="screen.writing(n).text.reading === 'all'">
            <div class="title">{{ n.title }}</div>
            <p>{{ n.text }}</p>
          </template>
          <p v-else-if="screen.writing(n).text.reading === 'some'" class="mixed">{{ screen.writing(n).text.read }}</p>
          <p v-else class="sounded">{{ screen.writing(n).text.read }}</p>
        </template>
        <div v-else class="row">
          <span v-if="screen.why(n)" class="dim">{{ screen.why(n) }}</span>
          <span class="grow" />
          <button :disabled="!!screen.why(n)" @click="screen.read(n)"><kbd v-if="notices.length + j < 9">{{ notices.length + j + 1 }}</kbd> {{ screen.writing(n).text.reading === 'letters' ? 'Sound it out' : 'Read it' }}</button>
        </div>
      </div>
    </template>
    <template v-if="wanted.length">
      <div class="dim">Wanted:</div>
      <div v-for="(w, k) in wanted" :key="w.id" class="notice poster" :class="{ self: w.self }">
        <div class="row face">
          <Portrait :spec="w.portrait" :scale="3" />
          <div class="written grow" :title="screen.writing(w).text.tongue ? `Written in ${screen.writing(w).text.tongue}` : ''">
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div v-if="screen.writing(w).title.svg" class="script" v-html="screen.writing(w).title.svg" />
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div v-if="screen.writing(w).text.svg" class="script" v-html="screen.writing(w).text.svg" />
          </div>
        </div>
        <template v-if="ui.shown[w.id]">
          <p v-if="screen.writing(w).text.reading === 'all'">{{ w.text }}</p>
          <p v-else-if="screen.writing(w).text.reading === 'some'" class="mixed">{{ screen.writing(w).text.read }}</p>
          <p v-else class="sounded">{{ screen.writing(w).text.read }}</p>
          <div v-if="screen.writing(w).text.reading !== 'all'" class="dim">You make out a sum: {{ moneyWords(w.price) }}.</div>
        </template>
        <div v-else class="row">
          <span v-if="screen.why(w)" class="dim">{{ screen.why(w) }} A face, and a sum: {{ moneyWords(w.price) }}.</span>
          <span class="grow" />
          <button :disabled="!!screen.why(w)" @click="screen.read(w)"><kbd v-if="notices.length + pinned.length + k < 9">{{ notices.length + pinned.length + k + 1 }}</kbd> {{ screen.writing(w).text.reading === 'letters' ? 'Sound it out' : 'Read it' }}</button>
        </div>
      </div>
    </template>
    <template v-if="!reading">
      <div class="dim">Of your own:</div>
      <div v-for="{ c, line } in own" :key="c.id" class="notice own">
        <div class="title">{{ c.title }}</div>
        <p>{{ line }}</p>
        <div class="row">
          <span class="grow" />
          <button v-if="c.state !== 'out'" @click="screen.settle(c)">{{ c.state === 'up' ? 'Take it down' : c.coin || c.goods?.length ? 'Collect what is waiting' : 'Strike it off' }}</button>
        </div>
      </div>
      <button v-if="!draft.on" @click="begin()">Put up a notice of your own...</button>
      <div v-else class="notice draft">
        <div class="kinds"><button v-for="k in kinds" :key="k" :class="{ on: draft.kind === k }" @click="screen.pick(k)">{{ KINDS[k] }}</button></div>
        <template v-if="draft.kind === 'fetch'">
          <label>Wanted: <input v-model.number="draft.n" type="number" min="1" :max="most.most" :step="most.step"> <select v-model="draft.def"><option v-for="w in WANTED" :key="w.def" :value="w.def">{{ words(w.def) }}</option></select></label>
          <label>Brought to <select v-model="draft.to"><option v-for="p in screen.places(false)" :key="p.id" :value="p.id">{{ p.name }}</option></select></label>
        </template>
        <template v-else-if="draft.kind === 'carry'">
          <label>To <select v-model="draft.to"><option v-for="p in screen.places(true)" :key="p.id" :value="p.id">{{ p.name }}</option></select></label>
          <div class="things"><label v-for="i in screen.loose()" :key="i.uid"><input v-model="draft.uids" type="checkbox" :value="i.uid"> <span>{{ itemName(i) }}</span></label></div>
        </template>
        <div v-else class="things"><label v-for="o in asked" :key="o.id" :title="o.why ?? ''"><input v-model="draft.offer" type="radio" name="offer" :value="o.id" :disabled="!!o.why"> <span class="grow">{{ o.title }}. <span class="dim">{{ o.about }}</span></span></label></div>
        <template v-if="offer">
          <label>Pay <input v-model.number="draft.pay" type="number" min="1"> copper <span class="dim">({{ moneyText(Math.max(0, Math.round(draft.pay || 0))) }}; such work pays about {{ moneyText(offer.fair) }}, and takes some {{ Math.max(1, Math.round(offer.days)) }} day{{ Math.round(offer.days) > 1 ? 's' : '' }} once taken)</span></label>
          <p class="dim">{{ payWord(draft.pay || 0, offer.fair) }} The pay is laid down with the clerk now.</p>
        </template>
        <div class="row">
          <span v-if="noPost" class="dim">{{ noPost }}</span>
          <span v-else-if="screen.scribe" class="dim">{{ screen.scribe }} will write it for you.</span>
          <span class="grow" />
          <button @click="draft.on = false">Leave it</button>
          <button :disabled="!!noPost" @click="screen.post()">Pin it up</button>
        </div>
      </div>
    </template>
    <p v-if="ui.said" class="said">{{ ui.said }}</p>
  </div>
</template>

<style scoped>
.notices { width: min(600px, 94vw); max-height: 88vh; overflow: auto; display: flex; flex-direction: column; gap: 8px; }
.name { font-size: 1.2em; color: var(--accent); }
.notice { border: 1px solid var(--line); border-radius: 4px; padding: 6px 8px; }
.notice p { margin: 4px 0; }
.written { background: #e8dcc0; border-radius: 3px; padding: 6px 8px; margin-bottom: 4px; overflow-x: auto; }
.script :deep(svg) { max-width: 100%; height: auto; }
.title { font-weight: bold; }
.mixed { font-style: italic; }
.sounded { font-style: italic; color: var(--dim); }
.said { color: var(--accent); }
.trade { font-style: italic; color: var(--accent); }
.own { border-color: var(--accent); }
.draft { display: flex; flex-direction: column; gap: 6px; }
.draft input[type='number'] { width: 80px; }
.draft label { display: flex; flex-direction: row; flex-wrap: wrap; align-items: center; gap: 6px; color: inherit; }
.draft .things label { flex-wrap: nowrap; align-items: baseline; }
.draft select { width: auto; }
.draft input[type='checkbox'], .draft input[type='radio'] { width: auto; flex: none; margin: 0; }
.kinds { display: flex; flex-wrap: wrap; gap: 4px; }
.kinds .on { border-color: var(--accent); }
.things { display: flex; flex-direction: column; gap: 3px; max-height: 180px; overflow-y: auto; }
.gossip { border-style: dashed; }
.poster .face { gap: 8px; align-items: flex-start; }
.poster.self { border-color: var(--bad, #a33); }
</style>
