<script setup lang="ts">
/**
 * A town's name over its plan in the city view, as the atlas letters its illustrated towns
 * (apps/atlas/src/components/cartouche.ts; backlog I6): the name in a blackletter hand on a framed
 * scroll, its first letter a red initial, with a vine trailing either side, and the town's arms
 * above it (app/heraldry.ts, given as an image).
 */
import { computed } from 'vue';

const props = defineProps<{ name: string; small?: boolean; arms?: string | null }>();
const first = computed(() => [...props.name][0] ?? '');
const rest = computed(() => props.name.slice(first.value.length));

// The blackletter face (UnifrakturMaguntia, SIL Open Font License; public/fonts), loaded once by the
// game's own base path, so that it is found on the web, under a Pages path and in the desktop app.
const FONT = 'UnifrakturMaguntia';
if (typeof document !== 'undefined' && document.fonts && ![...document.fonts].some((f) => f.family === FONT)) {
  try {
    const face = new FontFace(FONT, `url(${import.meta.env.BASE_URL}fonts/UnifrakturMaguntia.woff2)`, { display: 'swap' });
    document.fonts.add(face);
    void face.load().catch(() => undefined);
  } catch {
    // Without the face, the name falls back to the game's serif.
  }
}
</script>

<template>
  <div class="cb-wrap" :class="{ small }">
  <img v-if="arms" class="cb-arms" :src="arms" :alt="`The arms of ${name}`" />
  <div class="cb">
    <svg v-for="flip in [false, true]" :key="String(flip)" class="cb-vine" :class="{ flip }" viewBox="0 0 120 70" width="120" height="70" aria-hidden="true">
      <path d="M118 40 C 96 40, 88 22, 70 26 C 54 30, 58 50, 42 50 C 28 50, 26 34, 14 36 C 6 37, 4 46, 10 48" fill="none" stroke="#5c4a2e" stroke-width="2.4" stroke-linecap="round" />
      <path d="M70 26 C 66 14, 76 8, 82 12" fill="none" stroke="#5c4a2e" stroke-width="1.6" stroke-linecap="round" />
      <path d="M42 50 C 40 60, 50 64, 54 58" fill="none" stroke="#5c4a2e" stroke-width="1.6" stroke-linecap="round" />
      <g fill="#6f8a45" stroke="#3f5232" stroke-width="1">
        <path d="M96 36 c 4 -10, 14 -10, 16 -4 c -4 2, -10 8, -16 4 z" />
        <path d="M82 12 c 8 -6, 16 0, 14 6 c -6 0, -12 0, -14 -6 z" />
        <path d="M58 40 c -2 -10, 6 -16, 12 -12 c -2 6, -6 12, -12 12 z" />
        <path d="M54 58 c 8 -2, 14 6, 10 10 c -6 -2, -10 -4, -10 -10 z" />
        <path d="M26 38 c -2 -9, 6 -14, 11 -10 c -2 5, -5 10, -11 10 z" />
        <path d="M10 48 c -8 2, -10 10, -4 12 c 2 -4, 6 -8, 4 -12 z" />
      </g>
      <g fill="#b9b04a" stroke="#6f6a2a" stroke-width="0.8">
        <circle cx="74" cy="34" r="2.6" /><circle cx="78" cy="37" r="2.4" /><circle cx="73" cy="39" r="2.4" />
        <circle cx="34" cy="44" r="2.4" /><circle cx="38" cy="47" r="2.2" />
      </g>
    </svg>
    <div class="cb-scroll">
      <span class="cb-curl l" /><span class="cb-name"><span class="cb-initial">{{ first }}</span>{{ rest }}</span><span class="cb-curl r" />
    </div>
  </div>
  </div>
</template>

<style scoped>
.cb-wrap { display: flex; flex-direction: column; align-items: center; pointer-events: none; }
.cb-arms { width: 56px; margin-bottom: -4px; position: relative; z-index: 2; filter: drop-shadow(0 2px 3px rgba(43, 36, 32, 0.5)); }
.small .cb-arms { width: 40px; }
.cb { display: flex; align-items: center; pointer-events: none; filter: drop-shadow(0 2px 3px rgba(43, 36, 32, 0.45)); }
.cb-vine { flex: none; margin: 0 -14px; position: relative; z-index: 0; }
.cb-vine:first-child { order: 0; }
.cb-vine.flip { order: 2; transform: scaleX(-1); }
.cb-scroll {
  order: 1; position: relative; z-index: 1; padding: 6px 26px 7px; background: #f3ead3; border: 2px solid #3f3126;
  border-left: 11px solid #9b3b2e; border-right: 11px solid #3b5a7a; box-shadow: inset 0 0 0 3px #f3ead3, inset 0 0 0 4.5px #b08a3a;
  text-align: center; white-space: nowrap;
}
.cb-curl { position: absolute; top: -6px; bottom: -6px; width: 12px; background: #e6d9b6; border: 2px solid #3f3126; border-radius: 7px; }
.cb-curl.l { left: -22px; }
.cb-curl.r { right: -22px; }
.cb-name { font-family: 'UnifrakturMaguntia', 'IM Fell English', Georgia, serif; font-size: 34px; line-height: 1.05; color: #2b2420; }
.cb-initial { font-size: 1.4em; color: #9b3b2e; text-shadow: 1px 1px 0 #d4b062, -1px -1px 0 #d4b062; margin-right: 1px; }
.small .cb-name { font-size: 24px; }
.small .cb-vine { width: 80px; height: 47px; }
.small .cb-scroll { padding: 4px 16px 5px; }
</style>
