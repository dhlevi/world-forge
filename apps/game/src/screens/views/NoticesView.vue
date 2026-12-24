<script setup lang="ts">
/** A notice board (screens/notices.ts): the notices as written, what is read of them, and taking one up. */
import { computed } from 'vue';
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
const STATE: Record<string, string> = { active: 'You have taken this up.', done: 'You have done this.', failed: 'You gave this up.', expired: 'The time for this ran out.', overtaken: 'This is no more.', waived: 'This is settled.' };
</script>

<template>
  <div class="notices card">
    <header class="row">
      <div class="name">The notice board, {{ screen.site.name }}</div>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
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
.gossip { border-style: dashed; }
.poster .face { gap: 8px; align-items: flex-start; }
.poster.self { border-color: var(--bad, #a33); }
</style>
