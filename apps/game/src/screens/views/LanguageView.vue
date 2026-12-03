<script setup lang="ts">
/**
 * A language the wanderer has some of (screens/lore.ts), as the atlas tells it (its culture
 * window) but only as far as they know it. Speaking opens its sounds, words, numbers and grammar;
 * reading opens its script. The translator puts English into it, the words they know as the
 * language has them and the rest as gaps, and writes it in the script once they read it well.
 */
import { computed } from 'vue';
import { hashString } from '@worldforge/core/gen/rng';
import { CULTURES } from '@worldforge/core/names/cultures';
import { ETHOS, TRADITIONS } from '@worldforge/core/names/traits';
import { LEXICON } from '@worldforge/core/lang/lexicon';
import { countingNotes, examples, grammarNotes, numberTable, pronounTable, soundChangeNotes, spellingNotes } from '@worldforge/core/lang/describe';
import { writable } from '@worldforge/core/lang/numbers';
import { speechOf, translateText } from '@worldforge/core/lang/translate';
import { glyphSvg, glyphsSvg, scriptOf, sigilSvg, textSvg } from '@worldforge/core/lang/script';
import { fluencyWord } from '../../actors/data/skills';
import type { LanguageScreen } from '../lore';
import { LANG_TABS } from '../lore-tabs';

const props = defineProps<{ screen: LanguageScreen }>();
const screen = props.screen;
const ui = screen.state;
const ci = screen.culture;
const c = CULTURES[ci];
const L = c?.language ?? null;
const S = screen.speak, R = screen.read;
const sc = L ? scriptOf(L) : null;

/**
 * Whether the wanderer knows a word (its English sense): the same words each time, more of them the
 * better they speak (as world/speech.ts catches words in speech).
 */
const knows = (sense: string) => S >= 95 || hashString(`${ci}#${sense}`) % 100 < S * 1.4;
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** What each part needs: speaking (S) or reading (R) so well. */
const NEED = { endonym: ['S', 10], speech: ['S', 20], spelling: ['S', 20], changes: ['S', 60], pronouns: ['S', 25], grammar: ['S', 35], examples: ['S', 50], numbers: ['S', 15], counting: ['S', 30], numerals: ['R', 20], letters: ['R', 10], punct: ['R', 25], writtenEx: ['R', 30], sigils: ['R', 45], words: ['S', 10], translate: ['S', 10], script: ['R', 25] } as const;
type Need = keyof typeof NEED;
const has = (k: Need) => (NEED[k][0] === 'S' ? S : R) >= NEED[k][1];
const lack = (k: Need) => `This comes with ${NEED[k][0] === 'S' ? 'speaking' : 'reading'} it better (${NEED[k][1]}; you have ${Math.round(NEED[k][0] === 'S' ? S : R)}).`;

const description = computed(() => {
  if (!c) return '';
  const e = ETHOS[c.ethos];
  const tr = c.traditions.map((t) => TRADITIONS[t]?.name.toLowerCase()).filter(Boolean);
  return `${c.name} is the tongue of ${c.people}.${has('endonym') ? ` In their own tongue they call themselves the ${c.endonym}.` : ''}${e ? ` Their outlook is ${e.name.toLowerCase()}.` : ''}${tr.length ? ` They are known as ${tr.slice(0, -1).join(', ')}${tr.length > 1 ? ' and ' : ''}${tr[tr.length - 1]}.` : ''}`;
});
const speechNote = computed(() => {
  if (!L) return '';
  const sp = speechOf(L);
  const qp = L.word('question:particle').spell;
  const q = sp.question === 'start' ? `A question to be answered yes or no opens with ${qp}` : sp.question === 'end' ? `A question to be answered yes or no closes with ${qp}` : sp.question === 'enclitic' ? 'A question to be answered yes or no fixes a particle to its first word' : 'A question to be answered yes or no is asked by the voice alone';
  return `${q}. A question word (who, what, where) comes first.`;
});
const spells = computed(() => (L ? spellingNotes(L) : []));
const changes = computed(() => (L ? soundChangeNotes(L) : []));
const prons = computed(() => (L ? pronounTable(L) : []));
const notes = computed(() => (L ? grammarNotes(L) : []));
const exs = computed(() => (L ? examples(L) : []));
const numbers = computed(() => (L ? numberTable(L).map((x) => ({ ...x, svg: sc && has('numerals') ? glyphsSvg(sc, sc.numeral(x.n), 26) : '' })) : []));
const counting = computed(() => (L ? countingNotes(L) : []));
const letters = computed(() => (sc ? sc.chart().map((x) => ({ label: x.label, svg: glyphSvg(sc, x.glyph, 36) })) : []));
const punct = computed(() => (sc ? sc.punctChart().map((x) => ({ label: x.label, svg: glyphSvg(sc, x.glyph, 36) })) : []));
const writtenEx = computed(() => (sc && c ? [{ en: `their own name, the ${c.endonym}`, native: c.endonym }, ...exs.value.slice(0, 4).map((e) => ({ en: e.en, native: writable(e.tokens) }))].map((r) => ({ ...r, svg: textSvg(sc, r.native, { size: 28, maxWidth: 520 }) })) : []));
const sigils = computed(() => (sc && c ? [c.endonym, c.name].map((n) => ({ name: n, svg: sigilSvg(sc, n, 110) })) : []));

/** The words they know, with a search. */
const words = computed(() => {
  if (!L) return [];
  const q = ui.query.trim().toLowerCase();
  const seen = new Set<string>();
  const rows = LEXICON.filter((x) => x.pos !== 'num' && !seen.has(x.en) && seen.add(x.en) && knows(x.en)).map((x) => ({ en: x.en, cat: x.cat, w: L.word(x.en) }));
  return q ? rows.filter((x) => x.en.includes(q) || x.w.spell.includes(q)) : rows;
});
const lexTotal = new Set(LEXICON.filter((x) => x.pos !== 'num').map((x) => x.en)).size;

/** The translator: each word they know as the language has it; the rest a gap. */
const tokens = computed(() => (L && ui.phrase.trim() ? translateText(L, ui.phrase) : []));
const sense = (gloss: string) => gloss.split(/[-.]/)[0].replace(/_/g, ' ');
const shown = computed(() => tokens.value.map((t) => ({ ...t, known: !!t.punct || !t.gloss || /^[^a-z]*[A-Z][^a-z]*$/.test(sense(t.gloss)) || knows(sense(t.gloss)) })));
const allKnown = computed(() => shown.value.every((t) => t.known));
const scriptOut = computed(() => (sc && has('script') && allKnown.value && tokens.value.length ? textSvg(sc, writable(tokens.value), { size: 30, maxWidth: 520 }) : ''));
</script>

<template>
  <div class="lore card">
    <header class="row">
      <div>
        <div class="title">{{ c?.name ?? 'A language' }}</div>
        <div class="dim">You speak it: {{ fluencyWord(S) }} ({{ Math.round(S) }}); {{ R >= 20 ? `you read it (${Math.round(R)})` : R >= 10 ? `you know some of its letters (${Math.round(R)})` : 'you cannot read it' }}.</div>
      </div>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <div class="row tabs">
      <button v-for="([t, label], i) in LANG_TABS" :key="t" :class="{ on: ui.tab === t }" @click="ui.tab = t">{{ i + 1 }}. {{ label }}</button>
    </div>

    <div class="body">
      <template v-if="!L"><p>Nothing is known of how it is spoken.</p></template>

      <template v-else-if="ui.tab === 'overview'">
        <p>{{ description }}</p>
        <p v-if="has('speech')">{{ speechNote }}</p>
        <p class="dim">You know about {{ words.length }} of its {{ lexTotal }} everyday words. Speaking it and hearing it spoken teaches more; so does living among its people.</p>
      </template>

      <template v-else-if="ui.tab === 'sounds'">
        <div class="label">Spelling and sounds</div>
        <template v-if="has('spelling')">
          <ul v-if="spells.length"><li v-for="(s, i) in spells" :key="i">{{ s }}</li></ul>
          <p v-else>It is written as it sounds, a letter for each sound.</p>
        </template>
        <p v-else class="locked">{{ lack('spelling') }}</p>
        <div class="label">How it has changed</div>
        <ul v-if="has('changes')"><li v-for="(s, i) in changes" :key="i">{{ s.note }} <span class="dim">{{ s.example }}</span></li></ul>
        <p v-else class="locked">{{ lack('changes') }}</p>
      </template>

      <template v-else-if="ui.tab === 'grammar'">
        <div class="label">Pronouns</div>
        <table v-if="has('pronouns')"><tr v-for="p in prons" :key="p.en"><td>{{ p.en }}</td><td class="native">{{ p.word }}</td><td class="dim">/{{ p.ipa }}/</td><td class="dim">{{ p.possEn }}: <span class="native">{{ p.poss }}</span></td></tr></table>
        <p v-else class="locked">{{ lack('pronouns') }}</p>
        <div class="label">Grammar</div>
        <ul v-if="has('grammar')"><li v-for="(s, i) in notes" :key="i">{{ s }}</li></ul>
        <p v-else class="locked">{{ lack('grammar') }}</p>
        <div class="label">Examples, word by word</div>
        <template v-if="has('examples')">
          <div v-for="(e, i) in exs" :key="i" class="example">
            <div>{{ e.en }}</div>
            <div class="gloss"><span v-for="(t, j) in e.tokens.filter((x) => !x.punct)" :key="j"><b class="native">{{ t.form }}</b><small>{{ t.gloss }}</small></span></div>
          </div>
        </template>
        <p v-else class="locked">{{ lack('examples') }}</p>
      </template>

      <template v-else-if="ui.tab === 'numbers'">
        <table v-if="has('numbers')"><tr v-for="n in numbers" :key="n.n"><td>{{ n.n }}</td><td class="native">{{ n.word }}</td><td class="dim">{{ n.structure }}</td><td v-if="n.svg"><span class="paper" v-html="n.svg" /></td></tr></table>
        <p v-else class="locked">{{ lack('numbers') }}</p>
        <p v-if="has('numbers') && !has('numerals')" class="locked">Its numerals: {{ lack('numerals') }}</p>
        <div class="label">Counting</div>
        <ul v-if="has('counting')"><li v-for="(s, i) in counting" :key="i">{{ s }}</li></ul>
        <p v-else class="locked">{{ lack('counting') }}</p>
      </template>

      <template v-else-if="ui.tab === 'writing'">
        <div class="label">Letters</div>
        <div v-if="has('letters')" class="glyphs"><div v-for="g in letters" :key="g.label" class="glyph"><span class="paper" v-html="g.svg" /><small>{{ g.label }}</small></div></div>
        <p v-else class="locked">{{ lack('letters') }}</p>
        <div class="label">Marks</div>
        <div v-if="has('punct')" class="glyphs"><div v-for="g in punct" :key="g.label" class="glyph"><span class="paper" v-html="g.svg" /><small>{{ g.label }}</small></div></div>
        <p v-else class="locked">{{ lack('punct') }}</p>
        <div class="label">Written</div>
        <template v-if="has('writtenEx')"><div v-for="(w, i) in writtenEx" :key="i" class="example"><div>{{ w.en }}: <span class="native">{{ w.native }}</span></div><div class="paper" v-html="w.svg" /></div></template>
        <p v-else class="locked">{{ lack('writtenEx') }}</p>
        <div class="label">Sigils</div>
        <div v-if="has('sigils')" class="glyphs"><div v-for="s in sigils" :key="s.name" class="glyph"><span class="paper" v-html="s.svg" /><small>{{ s.name }}</small></div></div>
        <p v-else class="locked">{{ lack('sigils') }}</p>
      </template>

      <template v-else-if="ui.tab === 'words'">
        <template v-if="has('words')">
          <input v-model="ui.query" placeholder="Search in English or in the language" />
          <table class="words"><tr v-for="x in words.slice(0, 400)" :key="x.en"><td>{{ x.en }}</td><td class="native">{{ x.w.spell }}</td><td class="dim">/{{ x.w.ipa }}/</td><td class="dim">{{ x.cat }}</td></tr></table>
        </template>
        <p v-else class="locked">{{ lack('words') }}</p>
      </template>

      <template v-else>
        <template v-if="has('translate')">
          <input v-model="ui.phrase" placeholder="Something to say in English" />
          <div class="example">
            <div class="gloss"><span v-for="(t, j) in shown.filter((x) => !x.punct)" :key="j"><b class="native">{{ t.known ? t.form : '…' }}</b><small>{{ t.known ? t.gloss : cap(sense(t.gloss)) + '?' }}</small></span></div>
          </div>
          <p v-if="!allKnown" class="dim">The gaps are words you do not know yet.</p>
          <div v-if="scriptOut" class="paper" v-html="scriptOut" />
          <p v-else-if="allKnown && !has('script')" class="locked">Written in its script: {{ lack('script') }}</p>
        </template>
        <p v-else class="locked">{{ lack('translate') }}</p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.lore { width: min(760px, 92vw); max-height: 86vh; overflow: auto; }
.title { font-size: 1.3em; color: var(--accent); }
.tabs { flex-wrap: wrap; }
.tabs button.on { border-color: var(--accent); color: var(--accent); }
.body { display: flex; flex-direction: column; gap: 6px; }
.body p { margin: 2px 0; }
.body ul { margin: 0; padding-left: 18px; }
.label { color: var(--dim); font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 8px; }
.locked { color: var(--dim); font-style: italic; }
.native { color: var(--accent); }
table { border-collapse: collapse; }
td { padding: 1px 10px 1px 0; vertical-align: middle; }
.glyphs { display: flex; flex-wrap: wrap; gap: 6px; }
.glyph { display: flex; flex-direction: column; align-items: center; min-width: 40px; }
.glyph small { color: var(--dim); }
.example { margin: 4px 0; }
/* The script written as on paper (its ink is dark: on the panel it could not be read). */
.paper { display: inline-block; background: #f3ead3; border-radius: 4px; padding: 3px 6px; line-height: 0; }
.gloss { display: flex; flex-wrap: wrap; gap: 4px 12px; }
.gloss span { display: flex; flex-direction: column; }
.gloss small { color: var(--dim); font-size: 0.75em; }
input { width: 100%; }
</style>
