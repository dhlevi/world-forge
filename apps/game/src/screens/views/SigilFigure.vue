<script setup lang="ts">
/** A sigil drawn (rules/sigils.ts sigilArt): its rings, strokes and marks, at a size. */
import type { SigilArt } from '../../rules/sigils';

defineProps<{ art: SigilArt; size: number; faint?: boolean }>();
</script>

<template>
  <svg viewBox="0 0 100 100" :width="size" :height="size" class="sigil" :class="{ faint }">
    <circle v-for="(r, i) in art.rings" :key="`r${i}`" cx="50" cy="50" :r="r.r" :stroke-width="r.w" class="ring" />
    <path v-for="(p, i) in art.paths" :key="`p${i}`" :d="p.d" :stroke-width="p.w" :class="p.main ? 'main' : p.w > 1.5 ? 'stroke' : 'orn'" />
    <circle v-for="(d, i) in art.dots" :key="`d${i}`" :cx="d.x" :cy="d.y" :r="d.r" :class="d.fill ? 'fill' : 'open'" />
    <slot />
  </svg>
</template>

<style scoped>
.sigil { flex: none; }
.sigil * { stroke-linecap: round; stroke-linejoin: round; }
.ring { fill: none; stroke: #8a7a52; }
.orn { fill: none; stroke: #8a7a52; }
.stroke, .main { fill: none; stroke: #d8c48a; }
.open { fill: none; stroke: #d8c48a; stroke-width: 1.4; }
.fill { fill: #d8c48a; stroke: none; }
.faint .stroke, .faint .main, .faint .open { stroke: #5a5240; }
.faint .fill { fill: #5a5240; }
</style>
