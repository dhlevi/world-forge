<script setup lang="ts">
/** A thing's picture beside its name (screens/item-icons.ts); its space is kept while there is none, so that names line up. */
import { computed } from 'vue';
import { iconsRead, itemIcon, type Pictured } from '../screens/item-icons';

const props = withDefaults(defineProps<{ item: Pictured; size?: number }>(), { size: 24 });
const src = computed(() => {
  void iconsRead.value;
  return itemIcon(props.item);
});
</script>

<template>
  <img v-if="src" class="item-icon" :src="src" :style="{ width: `${size}px`, height: `${size}px` }" alt="" draggable="false" />
  <span v-else class="item-icon" :style="{ width: `${size}px`, height: `${size}px` }" />
</template>

<style scoped>
.item-icon { display: inline-block; flex: none; vertical-align: middle; image-rendering: pixelated; margin: -4px 5px -1px -2px; }
/* (A faint light about it, so that dark things show on the dark rows.) */
img.item-icon { filter: drop-shadow(0 0 1px rgba(255, 255, 255, 0.45)); }
</style>
