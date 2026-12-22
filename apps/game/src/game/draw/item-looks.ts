/**
 * How a thing lying on the ground is drawn (backlog N41): the names of its pictures in the tileset, best
 * first (several of it, one of it, then its kind's), and what they are dyed. Clothing, jewellery, gems
 * and plain metal are painted in greys and take their whole colour here: the cloth's, or what they are
 * made of; arms and tools of another metal than iron take a cast of it. The art: scripts/tileset-art/items.ts.
 */
import { WEAR_SHAPE } from '@worldforge/core/local/figures';
import { ITEM } from '../../actors/items/defs';
import { defOf, type Item } from '../../actors/items/item';
import { STUFF } from '../../actors/items/stuff';

/** The mark over a thing with more beneath it. */
export const MORE_FRAME = 'item_more';
/** Whether a stack of a thing has a picture of several (coins are several already). */
export const heaps = (id: string): boolean => (ITEM.get(id)?.stack ?? 1) > 1 && id !== 'coins';

/** Every frame name things ask for. */
export function itemFrameNames(): string[] {
  const kinds = new Set([...ITEM.values()].map((d) => d.kind));
  return [...[...ITEM.keys()].flatMap((id) => (heaps(id) ? [`item_${id}`, `item_${id}_many`] : [`item_${id}`])), ...[...kinds].map((k) => `item_kind_${k}`), MORE_FRAME];
}

/** What things are made of, in colour. (Woods and iron are as painted.) */
const STUFF_COLOUR: Record<string, number> = {
  diamond: 0xf0faff, ruby: 0xe8283c, sapphire: 0x3a68e8, emerald: 0x28b860, opal: 0xe0d8f0, topaz: 0xf0b030, garnet: 0xa02838, amethyst: 0xa058d8, quartz: 0xe4ecec, amber: 0xf09820, pearl: 0xf8f0ec, coral: 0xf07060,
  iron: 0xa4aab2, tin: 0xc4ccd0, copper: 0xe08050, bronze: 0xd09a50, steel: 0xd4dce4, mithril: 0xa0d4ff, silver: 0xf0f6ff, gold: 0xffcc40, platinum: 0xe0ecea,
  granite: 0xe0d4d0, limestone: 0xf4ecd4, sandstone: 0xf0c490, slate: 0xa8b4c8, basalt: 0x888890, marble: 0xffffff, clay: 0xc87850,
};
/** Things painted in greys, besides clothing and jewellery, with their colour where nothing says what they are of. */
const GREYS: Record<string, number> = { gem: 0x3a9ad8, rough_gem: 0x8ab8a8, wire: 0xe08050, billet: 0xa4aab2, spearhead: 0xc8d0d8, arrowheads: 0xc8d0d8, chain: 0xa4aab2, nails: 0xa4aab2 };
/** Undyed cloth, for what is worn unseen. */
const LINEN = 0xe4dcc8;

const num = (hex: string): number => parseInt(hex.slice(1), 16);
/** Part of the way from white to a colour. */
function cast(c: number, k: number): number {
  const f = (s: number) => Math.round(255 + (((c >> s) & 255) - 255) * k);
  return (f(16) << 16) | (f(8) << 8) | f(0);
}

/** The colour a thing's picture is multiplied by (0xffffff: as painted). */
export function itemTint(it: Item): number {
  const d = defOf(it), stuff = it.stuff ? STUFF_COLOUR[it.stuff] : undefined;
  if (d.kind === 'clothing') {
    const own = it.colour ?? d.colour ?? (d.figure ? WEAR_SHAPE.get(d.figure)?.colour : undefined);
    return own ? num(own) : LINEN;
  }
  if (d.id === 'prayer_beads') return 0xffffff;
  if (d.kind === 'jewellery') return stuff ?? STUFF_COLOUR.gold;
  if (d.id in GREYS) return stuff ?? GREYS[d.id];
  const of = it.stuff ? STUFF[it.stuff]?.kind : undefined;
  if (stuff === undefined || it.stuff === 'iron' || it.stuff === 'steel') return 0xffffff;
  return of === 'metal' ? cast(stuff, 0.6) : of === 'stone' ? cast(stuff, 0.7) : 0xffffff;
}

/** The names of a thing's pictures, best first. */
export function itemFrames(it: Item): string[] {
  const own = `item_${it.def}`;
  return [...(it.qty > 1 && heaps(it.def) ? [`${own}_many`] : []), own, `item_kind_${defOf(it).kind}`];
}
