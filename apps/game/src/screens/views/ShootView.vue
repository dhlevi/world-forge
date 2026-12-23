<script setup lang="ts">
/** Shooting and throwing: the beast, what to loose, the aim, the chance and what is in the way. */
import { computed } from 'vue';
import type { ShootScreen } from '../shoot';
import { foeId, foeXY } from '../../game/foes';
import { itemName } from '../../actors/items/item';

const props = defineProps<{ screen: ShootScreen }>();
const screen = props.screen;
const st = screen.state;
const word = (c: number) => (c >= 80 ? 'very likely' : c >= 60 ? 'a good chance' : c >= 40 ? 'an even chance' : c >= 20 ? 'a poor chance' : 'hardly a chance');

/** The side of the map the card keeps to: away from the target, so that it stays in view. */
const side = computed(() => {
  void st.rev;
  const b = screen.beast, g = screen.play.session.game;
  return b && foeXY(b).x < g.px ? 'right' : 'left';
});

const view = computed(() => {
  void st.rev;
  const b = screen.beast, m = screen.missile;
  if (!b) return null;
  const shot = screen.shot();
  const g = screen.play.session.game;
  return {
    lines: screen.play.session.fights.foeLines(b),
    dist: Math.max(Math.abs(foeXY(b).x - g.px), Math.abs(foeXY(b).y - g.py)),
    shot,
    m,
    ammo: m ? (m.how === 'shoot' ? `${m.item.qty} left` : m.item.qty > 1 ? `${m.item.qty} carried` : '') : '',
    aims: screen.aims(),
    tip: shot ? shot.mods.map((x) => `${x.why} ${x.value > 0 ? '+' : ''}${x.value}`).join(', ') : '',
  };
});
</script>

<template>
  <div class="shoot card" :style="side === 'right' ? { marginLeft: 'auto' } : {}">
    <header class="row">
      <h2>Shoot or throw</h2>
      <span class="grow" />
      <button @click="screen.close()">Close (Esc)</button>
    </header>
    <div v-if="view" class="body">
      <div class="row targets">
        <button v-for="(t, i) in screen.targets.slice(0, 9)" :key="foeId(t)" :class="{ on: st.target === i, own: screen.own(t) }" @click="screen.choose(i)">{{ i + 1 }}. {{ screen.play.session.fights.foeName(t) }}<template v-if="screen.own(t)"> (your own)</template></button>
        <span v-if="screen.targets.length > 1" class="dim">(Tab, or 1 to 9: numbered on the map)</span>
      </div>
      <p class="dim">{{ view.lines.join(' ') }} {{ view.dist }} tiles off.</p>
      <p v-if="!screen.missiles.length" class="warn">You have nothing to shoot or throw: a bow wants arrows, a sling stones (M gathers them).</p>
      <div v-else class="cols">
        <div>
          <div class="cc-label">With (Left, Right)</div>
          <div class="list">
            <button v-for="(m, i) in screen.missiles" :key="i" :class="{ on: st.missile === i }" @click="st.missile = i; st.rev++">
              {{ m.name }} <span class="dim">good to {{ m.range }}, carries {{ m.max }}</span>
            </button>
          </div>
          <p v-if="view.ammo" class="dim">{{ view.ammo }}</p>
        </div>
        <div>
          <div class="cc-label">Aim (Up, Down)</div>
          <div class="list">
            <button v-for="a in view.aims" :key="a.id ?? 'any'" :class="{ on: st.aim === a.id }" @click="st.aim = a.id; st.rev++">{{ a.name }} <span class="dim">{{ a.mod || '' }}</span></button>
          </div>
        </div>
      </div>
      <template v-if="view.shot && view.m">
        <p v-if="view.shot.person" class="warn">{{ view.shot.person }} is in the way.</p>
        <p v-else-if="view.shot.blocked" class="warn">{{ view.shot.blocked[0].toUpperCase() + view.shot.blocked.slice(1) }} is in the way.</p>
        <p v-else-if="!view.shot.inRange" class="warn">Out of reach.</p>
        <p v-else class="chance" :title="view.tip">
          {{ word(Math.round(view.shot.chance * view.shot.clear)) }} to hit ({{ Math.round(view.shot.chance * view.shot.clear) }}%)
          <span v-if="view.shot.clear < 0.99" class="dim">: {{ view.shot.chance }}% for the shot, but only {{ Math.round(view.shot.clear * 100) }}% of getting past what is in the way ({{ view.shot.cover.join(', ') }})</span>
        </p>
        <p v-if="view.m.launcher && view.m.launcher.loc?.at !== 'hand'" class="note">Your {{ itemName(view.m.launcher) }} is not in hand: taking it up takes this turn.</p>
      </template>
      <div class="row acts">
        <button class="primary" :disabled="!view.shot || !view.shot.inRange || !!view.shot.person" @click="screen.fire()">{{ view.m?.how === 'throw' ? 'Throw' : 'Loose' }} (Enter)</button>
      </div>
      <p class="dim small">Beasts that do not know you are there are much easier to hit: stalk them, sneaking and downwind. A miss lands beyond the target, to be picked up.</p>
    </div>
  </div>
</template>

<style scoped>
.shoot { width: min(460px, 94vw); max-height: 70vh; overflow-y: auto; }
.shoot h2 { margin: 0; font-weight: 500; color: var(--accent); }
.cc-label { color: var(--dim); font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 6px; }
.cols { display: grid; grid-template-columns: 1.3fr 1fr; gap: 12px; }
.list { display: flex; flex-direction: column; gap: 2px; max-height: 240px; overflow-y: auto; }
.list button { text-align: left; }
.on { outline: 1px solid var(--accent); }
.own { opacity: 0.6; }
.targets { gap: 4px; flex-wrap: wrap; }
.warn { color: #c0392b; }
.note { color: var(--accent); }
.chance { margin: 8px 0 4px; }
.small { font-size: 0.85em; }
</style>
