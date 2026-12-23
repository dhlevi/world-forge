<script setup lang="ts">
/** The wanderer fell, and has been called back: what the company did meanwhile (docs/design/party.md, P5). */
import type { FateScreen } from '../fate';

const props = defineProps<{ screen: FateScreen }>();
const screen = props.screen;
</script>

<template>
  <div class="fate card">
    <h2>You were dead</h2>
    <p v-for="t in screen.story" :key="t">{{ t }}</p>
    <p class="dim">You are weak, and it will be some days before the world sits right with you.</p>
    <div class="acts"><button class="primary" @click="screen.close()">Get up (Enter)</button></div>
  </div>
</template>

<style scoped>
.fate { width: min(520px, 92vw); max-height: 86vh; overflow: auto; }
.fate h2 { margin: 0 0 6px; font-weight: 500; color: var(--accent); }
.fate p { margin: 6px 0; line-height: 1.5; }
.acts { margin-top: 12px; }
</style>
