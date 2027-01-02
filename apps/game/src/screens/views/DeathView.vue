<script setup lang="ts">
/** The wanderer is dead: who, of what, and how long they lasted (combat.md, permadeath). */
import type { DeathScreen } from '../play';

const props = defineProps<{ screen: DeathScreen }>();
const screen = props.screen;
const d = screen.dead;
const days = Math.floor(d.at / 86400) + 1;
</script>

<template>
  <div class="death card">
    <h2>{{ d.name }} is dead</h2>
    <p>Died of {{ d.cause }}, on day {{ days }}, at {{ screen.place }}.</p>
    <p v-if="screen.company.length">{{ screen.company.join(' ') }}</p>
    <p v-if="screen.scars.length" class="dim">They bore {{ screen.scars.join('; ') }}.</p>
    <p class="dim">The world goes on without them. A new character may begin in it, where what happened stays: the dead stay dead, and {{ d.name }}'s body lies where they fell.</p>
    <div class="acts">
      <button v-if="screen.heir" class="primary" @click="screen.goOn()">Go on as {{ screen.heir }}</button>
      <button :class="{ primary: !screen.heir }" @click="screen.newLife()">Begin a new life in this world</button>
      <button @click="screen.toTitle()">Return to the title</button>
      <button @click="screen.close()">Look at the map one last time</button>
    </div>
  </div>
</template>

<style scoped>
.death { width: min(460px, 92vw); }
.death h2 { margin: 0; font-weight: 500; color: #c0392b; }
.death p { margin: 4px 0; }
.acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
</style>
