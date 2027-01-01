<script setup lang="ts">
import { Health } from '../../actors/health';
/** The character sheet, over the map: who they are, their life, skills and belongings. */
import { computed, ref } from 'vue';
import type { SheetScreen } from '../play';
import { Body, History, Identity, Mood, Pools, Skills, Traits, moneyText, hairText, beardText } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import { Needs } from '../../actors/needs';
import { itemName } from '../../actors/items/item';
import { TRAIT_GROUPS, TRAIT_INFO, SENSES, traitWord, type Attribute } from '../../actors/data/traits';
import { SKILLS, SKILL_GROUPS, KNOWLEDGE, skillWord, fluencyWord } from '../../actors/data/skills';
import { portraitOf } from '../../game/draw/portrait';
import { tieCards } from '../../game/town/person-card';
import Portrait from '../../components/Portrait.vue';
import PeopleList from '../../components/PeopleList.vue';

const props = defineProps<{ screen: SheetScreen }>();
const screen = props.screen;
const a = screen.actor;
const id = a.need(Identity).d;
const body = a.get(Body)?.d;
const bodyType = a.get(Body)?.type;
const beard = a.get(Body)?.beardShown() ?? 'none';
const kempt = a.get(Body)?.kempt().toLowerCase() ?? '';
/** What shows of the body's hurts: a lost hand, a limp (actors/health.ts). */
const shows = a.get(Health)?.shows(8) ?? [];
const portrait = portraitOf(a);
const traits = a.get(Traits);
/** What use has made of a trait, once it is enough to feel. */
const grownWord = (t: Attribute): string => {
  const g = traits?.grown(t) ?? 0;
  return Math.abs(g) < 0.1 ? '' : `, ${g > 0 ? '+' : ''}${g.toFixed(1)} by ${g > 0 ? 'use' : 'disuse'}`;
};
const skills = a.get(Skills);
const hist = a.get(History)?.d;
/** The people of their life, a card each, and the ties to no one by name. */
const people = tieCards(hist?.ties ?? [], id.people);
const inv = a.get(Inventory);
const pools = a.get(Pools)?.d;
const needs = a.get(Needs);
const mood = a.get(Mood);
/** The towns' regard, and where the wanderer is wanted. */
const places = screen.places();
const fame = screen.fame();
const personas = screen.personas();
const memberships = screen.memberships();
const ui = screen.state;
/** The wanderer's own conscience (game/wanderer/conscience.ts), and the wanderer's tastes (game/town/attraction.ts). */
const mind = screen.conscience, conscience = mind.words(), heard = ref(mind.heard);
function hear(on: boolean): void {
  mind.hear(on);
  heard.value = on;
}
const tastes = computed(() => screen.tastes());
const kills = computed(() => Object.entries(a.get(History)?.d.kills ?? {}).sort((x, y) => y[1] - x[1]));
const killTotal = computed(() => kills.value.reduce((t, k) => t + k[1], 0));
const age = computed(() => a.need(Identity).ageAt(screen.now()));
/** When a skill was last used, and how much more practice will teach today. */
function skillTip(id: string): string {
  const s = skills;
  if (!s) return '';
  const now = screen.now();
  const used = s.d.used?.[id];
  const ago = used === undefined ? 'not used since setting out' : now - used < 3600 ? 'used within the hour' : now - used < 86400 ? 'used today' : `last used ${Math.floor((now - used) / 86400)} days ago`;
  const fresh = s.freshness(id, now);
  return `${ago}; ${fresh > 0.9 ? 'fresh to practise' : `practice teaches ${Math.round(fresh * 100)}% today`}${s.rust(id) > 0 ? `; rust ${s.rust(id).toFixed(1)}` : ''}`;
}
/** A bar of the condition panel: how full (0 to 1), or for warmth how far from comfortable (-1 to 1). */
interface Bar { label: string; word: string; note?: string; tip?: string; tone: 'good' | 'fair' | 'poor' | 'bad'; style: Record<string, string>; centred?: boolean }
const toneOf = (good: number): Bar['tone'] => (good >= 0.7 ? 'good' : good >= 0.45 ? 'fair' : good >= 0.2 ? 'poor' : 'bad');
const COLOUR: Record<Bar['tone'], string> = { good: '#6f9f5a', fair: '#c9b04a', poor: '#d08a3a', bad: '#c0473a' };
/** A bar filled to `frac` (0 to 1), its colour by how good that is (`good`, 0 to 1). */
function bar(label: string, frac: number, good: number, word: string, note?: string, tip?: string): Bar {
  const tone = toneOf(good);
  return { label, word, note, tip, tone, style: { width: `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%`, background: COLOUR[tone] } };
}
/**
 * The condition panel: stamina, food, water, rest, warmth and cleanliness as bars, each with a word
 * for how it stands and, where it helps, a short note; the exact numbers on hover.
 */
const condition = computed((): Bar[] => {
  void screen.now();
  const out: Bar[] = [];
  if (pools) {
    const pb = pools.physBurst.value / pools.physBurst.max, pd = pools.physDay.value / pools.physDay.max;
    out.push(bar('Body', pd, Math.min(pb, pd), pd >= 0.7 ? 'fresh' : pd >= 0.4 ? 'tiring' : pd >= 0.15 ? 'weary' : 'spent', pb < 0.6 ? 'out of breath' : undefined, `Burst ${Math.round(pools.physBurst.value)}/${pools.physBurst.max}; the day ${Math.round(pools.physDay.value)}/${pools.physDay.max}`));
    const mb = pools.mentBurst.value / pools.mentBurst.max, md = pools.mentDay.value / pools.mentDay.max;
    out.push(bar('Mind', md, Math.min(mb, md), md >= 0.7 ? 'clear' : md >= 0.4 ? 'tiring' : md >= 0.15 ? 'weary' : 'spent', undefined, `Burst ${Math.round(pools.mentBurst.value)}/${pools.mentBurst.max}; the day ${Math.round(pools.mentDay.value)}/${pools.mentDay.max}`));
  }
  if (needs) {
    const d = needs.d, room = needs.room();
    const full = d.stomachKcal / Math.max(1, d.stomachKcal + room.kcal);
    out.push(bar('Food', d.nourish / 100, d.nourish / 100, d.nourish >= 90 ? (full > 0.6 ? 'full' : full > 0.1 ? 'fed' : 'peckish') : d.nourish >= 60 ? 'hungry' : d.nourish >= 30 ? 'very hungry' : 'starving', d.nourish < 100 ? (d.reserveKcal > 800 ? 'mending' : 'mends while well fed') : undefined,
      `${Math.round(d.stomachKcal)} kcal in the stomach (room for ${Math.round(room.kcal)} more), ${Math.round(d.reserveKcal)} taken up; nourishment ${Math.round(d.nourish)}/100`));
    out.push(bar('Water', d.hydrated / 100, d.hydrated / 100, d.hydrated >= 90 ? 'watered' : d.hydrated >= 60 ? 'thirsty' : d.hydrated >= 30 ? 'very thirsty' : 'parched', d.hydrated < 100 ? (d.hydrationL > 1 ? 'mending' : 'mends once you have drunk enough') : undefined,
      `${d.stomachL.toFixed(2)} L in the stomach (room for ${room.litres.toFixed(2)} more), ${d.hydrationL.toFixed(2)} L taken up; hydration ${Math.round(d.hydrated)}/100`));
    const rest = 1 - d.fatigue / 100;
    out.push(bar('Rest', rest, rest, d.fatigue < 30 ? 'rested' : d.fatigue < 55 ? 'tired' : d.fatigue < 80 ? 'very tired' : 'exhausted', d.debt >= 0.5 ? `${d.debt.toFixed(1)} h of sleep owed` : undefined, `Fatigue ${Math.round(d.fatigue)}/100`));
    const c = needs.comfort(), h = Math.max(-100, Math.min(100, d.heat));
    const off = Math.abs(h) / 100;
    const warm: Bar = bar('Warmth', 0, 1 - off * 2, h < -60 ? 'freezing' : h < -30 ? 'cold' : h < -10 ? 'cool' : h <= 10 ? 'comfortable' : h <= 30 ? 'warm' : h <= 60 ? 'hot' : 'overheating', `air ${Math.round(d.airC)}°C; dressed for ${Math.round(c.low)} to ${Math.round(c.high)}°C`, `Body heat ${Math.round(d.heat)} (0 is comfortable)`);
    warm.centred = true;
    warm.style = { left: h < 0 ? `${50 + h / 2}%` : '50%', width: `${Math.abs(h) / 2}%`, background: COLOUR[warm.tone] };
    out.push(warm);
    const dirt = (d.grime ?? 0) / 100, blood = (d.bloodied ?? 0) / 100;
    out.push(bar('Clean', 1 - Math.max(dirt, blood), 1 - Math.max(dirt, blood), dirt < 0.15 && blood < 0.05 ? 'clean' : dirt < 0.4 ? 'grubby' : dirt < 0.7 ? 'dirty' : 'filthy', [blood >= 0.05 ? 'bloodied' : '', needs.festering() > 1.001 ? 'wounds fester the more for it' : ''].filter(Boolean).join('; ') || undefined, `Dirt ${Math.round(d.grime ?? 0)}/100${blood ? `, blood ${Math.round(d.bloodied ?? 0)}/100` : ''}`));
    const slow = needs.slow();
    if (slow > 1.001) out.push(bar('Pace', 1 / slow, 1 / slow, `slowed by ${Math.round((slow - 1) * 100)}%`, undefined, 'From hunger, thirst, weariness and the cold'));
  }
  return out;
});
/** The language or knowledge picked with the arrows (Enter opens it). */
const pickId = computed(() => (ui.pick >= 0 ? screen.lore()[ui.pick]?.id ?? '' : ''));
const bySkillGroup = computed(() => SKILL_GROUPS.map((g) => ({ g, list: SKILLS.filter((s) => s.group === g && (skills?.level(s.id) ?? 0) > 0) })).filter((x) => x.list.length));
</script>

<template>
  <div class="sheet card">
    <header class="row">
      <Portrait :spec="portrait" :scale="3" />
      <div>
        <div class="sheet-name">{{ id.full }}</div>
        <div class="dim">{{ id.female ? 'Woman' : 'Man' }} of {{ id.people }} ({{ id.folk.toLowerCase() }}), {{ age }}; from {{ id.homeName }}{{ id.realm ? `, ${id.realm}` : '' }}</div>
      </div>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <div class="row tabs">
      <button :class="{ on: ui.tab === 'life' }" @click="ui.tab = 'life'">1. Life</button>
      <button :class="{ on: ui.tab === 'skills' }" @click="ui.tab = 'skills'">2. Traits and skills</button>
      <button :class="{ on: ui.tab === 'gear' }" @click="ui.tab = 'gear'">3. Belongings</button>
    </div>

    <div v-if="ui.tab === 'life'" class="sheet-body">
      <p v-if="body">{{ body.heightCm }} cm, {{ body.weightKg }} kg, {{ body.build }}<span v-if="bodyType" :title="bodyType.about"> ({{ bodyType.name.toLowerCase() }})</span>; {{ body.skin }} skin, {{ hairText(body.hair, body.hairStyle) }}<span v-if="!id.female">, {{ beardText(beard) }}</span><span v-if="kempt">; {{ kempt }}</span>.</p>
      <p v-if="bodyType" class="dim">{{ bodyType.about }}</p>
      <p v-for="(s, i) in (body?.wounds ?? []).filter((w) => w.scar)" :key="'s' + i" class="dim">You bear {{ s.scar }}.</p>
      <p v-for="(l, i) in shows" :key="'h' + i" class="dim">{{ l }}.</p>
      <p v-if="id.faith" class="dim">You keep {{ id.faith }}.</p>
      <p v-if="tastes" class="dim">{{ tastes }}</p>
      <div class="cc-label">Your story</div>
      <p v-for="(l, i) in hist?.lines ?? []" :key="i" class="line">{{ l.text }}</p>
      <div class="cc-label">People in your life</div>
      <PeopleList :cards="people.cards" @open="screen.openPerson" />
      <ul v-if="people.others.length"><li v-for="(t, i) in people.others" :key="i">{{ t.text }}</li></ul>
      <div v-if="hist?.spread.length" class="dim">The cards: {{ hist.spread.map((s) => `${s.card}${s.reversed ? ' (reversed)' : ''}`).join(', ') }}.</div>
      <template v-if="places.length">
        <div class="cc-label">Your name in the towns</div>
        <div v-for="p in places" :key="p.id" class="kv" :title="`Regard ${p.standing > 0 ? '+' : ''}${p.standing}`"><span>{{ p.name }}</span><span>{{ p.words }}<span v-if="p.wanted" class="warn">; wanted for {{ p.wanted }}</span></span></div>
      </template>
      <template v-if="fame.length">
        <div class="cc-label">Your reputation</div>
        <div v-for="f in fame" :key="f.level + f.name" class="kv"><span>{{ f.name }} <span class="dim">({{ f.level.toLowerCase() }})</span></span><span><template v-for="(t, i) in f.types" :key="t.type"><span :title="`${t.name} ${t.value} of 100`">{{ i ? '; ' : '' }}{{ t.word }} {{ t.as }}</span></template></span></div>
      </template>
      <template v-for="d in personas" :key="d.name">
        <div class="cc-label">As {{ d.name }}<span v-if="d.worn" class="dim"> (worn now)</span></div>
        <div v-for="f in d.lines" :key="f.level + f.name" class="kv"><span>{{ f.name }} <span class="dim">({{ f.level.toLowerCase() }})</span></span><span><template v-for="(t, i) in f.types" :key="t.type"><span :title="`${t.name} ${t.value} of 100`">{{ i ? '; ' : '' }}{{ t.word }} {{ t.as }}</span></template></span></div>
        <div v-if="!d.lines.length" class="dim">Not yet known anywhere.</div>
      </template>
      <template v-if="memberships.length">
        <div class="cc-label">Factions you belong to</div>
        <div v-for="m in memberships" :key="m.id" class="kv"><span>{{ m.name }}</span><span class="dim">{{ m.kind }}{{ m.secret ? ', secret' : '' }}; {{ m.standing }}</span></div>
      </template>
      <template v-if="kills.length">
        <div class="cc-label">Foes defeated ({{ killTotal }})</div>
        <div v-for="k in kills" :key="k[0]" class="kv"><span>{{ k[0].charAt(0).toUpperCase() + k[0].slice(1) }}</span><span class="dim">{{ k[1] }}</span></div>
      </template>
      <div class="cc-label">Your conscience</div>
      <p v-for="(l, i) in conscience" :key="'c' + i" class="dim">{{ l }}</p>
      <label class="dim heed"><input type="checkbox" :checked="heard" @change="hear(($event.target as HTMLInputElement).checked)" /> Hear from it</label>
      <div v-if="mood?.moodlets.length" class="cc-label">Mood</div>
      <div v-for="m in mood?.moodlets ?? []" :key="m.id" class="dim">{{ m.text }} ({{ m.value > 0 ? '+' : '' }}{{ m.value }})</div>
    </div>

    <div v-else-if="ui.tab === 'skills'" class="sheet-body cols">
      <div>
        <div v-for="g in TRAIT_GROUPS" :key="g.name">
          <div class="cc-label">{{ g.name }}</div>
          <div v-for="t in g.traits" :key="t" class="trait" :title="TRAIT_INFO[t].about"><span>{{ TRAIT_INFO[t].name }}</span><span class="num">{{ Math.round(traits?.get(t) ?? 10) }}</span><span class="dim">{{ traitWord(Math.round(traits?.get(t) ?? 10)) }}{{ grownWord(t) }}</span></div>
        </div>
        <div class="cc-label">Senses</div>
        <div v-for="s in SENSES" :key="s" class="trait" :title="TRAIT_INFO[s].about"><span>{{ TRAIT_INFO[s].name }}</span><span class="num">{{ traits?.get(s) }}</span><span class="dim">{{ traitWord(traits?.get(s) ?? 10) }}</span></div>
        <div class="cc-label">Condition</div>
        <div v-for="b in condition" :key="b.label" class="bar-row" :title="b.tip">
          <span class="bar-label">{{ b.label }}</span>
          <span class="bar" :class="{ centred: b.centred }"><span class="fill" :style="b.style" /><span v-if="b.centred" class="mid" /></span>
          <span class="bar-word" :class="b.tone">{{ b.word }}</span>
          <span v-if="b.note" class="bar-note">{{ b.note }}</span>
        </div>
      </div>
      <div>
        <div class="dim legend">Each bar runs to 100, filled to your level; the tick is as far as you can go (your cap).</div>
        <div v-for="g in bySkillGroup" :key="g.g">
          <div class="cc-label">{{ g.g }}</div>
          <div v-for="s in g.list" :key="s.id" class="skill" :title="`${skillWord(skills!.level(s.id))}, cap ${skills!.cap(s.id)}; ${skillTip(s.id)}`">
            <span class="skill-name">{{ s.name }}</span>
            <span class="skill-bar">
              <span class="skill-fill" :style="{ width: `${Math.min(100, skills!.level(s.id))}%` }" />
              <span v-if="skills!.rust(s.id) >= 0.5" class="skill-rust" :style="{ left: `${Math.min(100, skills!.effective(s.id))}%`, width: `${Math.min(100, skills!.level(s.id)) - Math.min(100, skills!.effective(s.id))}%` }" />
              <span class="skill-cap" :style="{ left: `${Math.min(100, skills!.cap(s.id))}%` }" />
            </span>
            <span class="num">{{ skills!.level(s.id).toFixed(1) }}</span>
            <span class="skill-word">{{ skillWord(skills!.level(s.id)) }}<span v-if="skills!.rust(s.id) >= 0.5" class="rust"> (rusty)</span></span>
          </div>
        </div>
        <div class="cc-label">Languages <span class="hint">(click, or the arrows and Enter, to open)</span></div>
        <div v-for="[k, l] in Object.entries(skills?.d.languages ?? {})" :key="l.name" class="kv link" :class="{ picked: pickId === `lang:${k}` }" title="Open what you know of it" @click="screen.openLanguage(Number(k), l.speak, l.read)"><span>{{ l.name }}</span><span>{{ fluencyWord(l.speak) }}{{ l.read >= 20 ? `, reads (${Math.round(l.read)})` : ', cannot read' }}</span></div>
        <div class="cc-label">Knowledge</div>
        <div v-for="k in Object.values(skills?.d.knowledge ?? {})" :key="k.kind + k.of" class="kv link" :class="{ picked: pickId === `know:${k.kind}:${k.of}` }" title="Open what you know of it" @click="screen.openLore(k.kind, k.of, k.level)"><span>{{ KNOWLEDGE[k.kind].name }}: {{ k.of }}</span><span>{{ Math.round(k.level) }}</span></div>
      </div>
    </div>

    <div v-else class="sheet-body">
      <p>{{ moneyText(inv?.money() ?? 0) }}; carrying {{ inv?.loadInfo().kg.toFixed(1) }} kg ({{ inv?.loadInfo().load }}).</p>
      <ul>
        <li v-for="i in inv?.d.items ?? []" :key="i.uid">{{ itemName(i) }} <span class="dim">{{ inv?.where(i.loc) }}</span></li>
        <li v-for="a in inv?.d.animals ?? []" :key="a">{{ a }} <span class="dim">(an animal)</span></li>
      </ul>
      <p class="dim">Press I for the inventory, to wear, hold, pack and drop things.</p>
    </div>
  </div>
</template>

<style scoped>
.heed { display: flex; flex-direction: row; align-items: center; gap: 6px; }
.heed input { width: auto; flex: none; }
.warn { color: #d9a441; }
.sheet { width: min(860px, 92vw); max-height: 86vh; overflow: auto; }
.sheet-name { font-size: 1.3em; color: var(--accent); }
.tabs button.on { border-color: var(--accent); color: var(--accent); }
.sheet-body { display: flex; flex-direction: column; gap: 4px; }
.sheet-body.cols { display: grid; grid-template-columns: 1fr 1.3fr; gap: 20px; }
.sheet-body p { margin: 2px 0; }
.sheet-body ul { margin: 0; padding-left: 18px; }
.cc-label { color: var(--dim); font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 8px; }
.rust { color: #c9935a; }
/* Traits and senses: the name, the number in a column of its own, the word after it. */
.trait { display: grid; grid-template-columns: 1fr 2.2em 6.5em; gap: 8px; font-size: 0.94em; }
.num { text-align: right; font-variant-numeric: tabular-nums; }
/* Skills: a bar to 100, filled to the level (rust shaded off its end), a tick at the cap. */
.skill { display: grid; grid-template-columns: 8.5em 1fr 2.8em 6.5em; gap: 8px; align-items: center; font-size: 0.94em; }
.skill-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.skill-bar { position: relative; height: 8px; border-radius: 4px; background: rgba(255, 255, 255, 0.08); }
.skill-fill { position: absolute; top: 0; bottom: 0; left: 0; border-radius: 4px; background: var(--accent); opacity: 0.85; }
.skill-rust { position: absolute; top: 0; bottom: 0; background: repeating-linear-gradient(45deg, #c9935a 0 3px, transparent 3px 6px); }
.skill-cap { position: absolute; top: -4px; bottom: -4px; width: 3px; margin-left: -1.5px; border-radius: 1px; background: var(--text); box-shadow: 0 0 0 1px var(--panel); }
.legend { font-size: 0.8em; }
.skill-word { color: var(--dim); font-size: 0.9em; white-space: nowrap; }
.hint { text-transform: none; letter-spacing: 0; }
.kv { display: flex; justify-content: space-between; gap: 10px; font-size: 0.94em; }
.kv.link span:first-child { color: var(--accent); cursor: pointer; text-decoration: underline dotted; }
.kv.picked { outline: 1px solid var(--accent); border-radius: 3px; }
.bar-row { display: grid; grid-template-columns: 4.5em 1fr 7.5em; align-items: center; gap: 2px 10px; font-size: 0.94em; }
.bar-label { color: var(--text); }
.bar { position: relative; height: 9px; border-radius: 5px; background: rgba(255, 255, 255, 0.08); overflow: hidden; }
.bar .fill { position: absolute; top: 0; bottom: 0; left: 0; border-radius: 5px; }
.bar.centred .mid { position: absolute; left: 50%; top: -2px; bottom: -2px; width: 1px; background: var(--dim); }
.bar-word { font-size: 0.9em; }
.bar-word.good { color: #8fbf78; } .bar-word.fair { color: #d6c165; } .bar-word.poor { color: #e0a057; } .bar-word.bad { color: #e06a5a; }
.bar-note { grid-column: 2 / 4; color: var(--dim); font-size: 0.8em; margin-top: -2px; }
</style>
