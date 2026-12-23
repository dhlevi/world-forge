/**
 * Pictures of things for the windows (the inventory, a shop, the crafting window): the tileset's own of what
 * lies on the ground (game/draw/item-looks.ts), dyed as they are there. The sheets are read once, when a
 * window first asks; each picture is cut and dyed once, and kept.
 */
import { ref } from 'vue';
import type { Item } from '../actors/items/item';
import { itemFrameNames, itemFrames, itemTint } from '../game/draw/item-looks';
import { readTileset, type Picture } from '../game/draw/tileset-format';

/** What is needed of a thing to picture it. */
export type Pictured = Pick<Item, 'def' | 'qty'> & Partial<Pick<Item, 'colour' | 'stuff'>>;

/** Bumped when the pictures have been read, so that windows already open show them. */
export const iconsRead = ref(0);
const frames = new Map<string, Picture>(), sheets = new Map<string, HTMLImageElement>(), made = new Map<string, string>();
let asked = false;

async function read(): Promise<void> {
  const base = `${import.meta.env.BASE_URL}tileset/`, r = await fetch(`${base}tileset.json`);
  if (!r.ok) return;
  const names = new Set(itemFrameNames());
  const index = readTileset(await r.json(), (n) => (names.has(n) ? 'item' : undefined));
  for (const f of index.frames) if (f.variant === 0) frames.set(f.key.slice('item:'.length), f.pictures[0]);
  await Promise.all([...new Set([...frames.values()].map((p) => p.sheet))].map(async (s) => {
    const img = new Image();
    img.src = base + index.sheets[s];
    await img.decode();
    sheets.set(s, img);
  }));
  iconsRead.value++;
}

/** A thing's picture as an image's address, or null while there is none (not read yet, or no tileset). */
export function itemIcon(it: Pictured): string | null {
  if (!asked) {
    asked = true;
    // (With no tileset, or a broken one, the windows do without.)
    read().catch((e: unknown) => console.warn('The pictures of things could not be read.', e));
  }
  const name = itemFrames(it as Item).find((n) => frames.has(n)), p = name && frames.get(name), img = p && sheets.get(p.sheet);
  if (!p || !img) return null;
  const tint = itemTint(it as Item), key = `${name}|${tint}`;
  let url = made.get(key);
  if (!url) {
    const c = document.createElement('canvas');
    c.width = p.w;
    c.height = p.h;
    const g = c.getContext('2d')!;
    g.drawImage(img, p.x, p.y, p.w, p.h, 0, 0, p.w, p.h);
    if (tint !== 0xffffff) {
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = `#${tint.toString(16).padStart(6, '0')}`;
      g.fillRect(0, 0, p.w, p.h);
      // (Only where the picture was.)
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(img, p.x, p.y, p.w, p.h, 0, 0, p.w, p.h);
    }
    url = c.toDataURL();
    made.set(key, url);
  }
  return url;
}
