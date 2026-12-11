/**
 * The inventory screen's tabs, the kinds its lists can be narrowed to, and how they are sorted
 * (docs/design/reputation.md, R3): kept apart from the screen so that its view can use them.
 */
import type { ItemKind } from '../actors/items/defs';

/** The tabs of the screen. */
export type InvTab = 'body' | 'bags' | 'nearby' | 'outfits';
export const TABS: { id: InvTab; label: string; key: string }[] = [
  { id: 'body', label: 'Equipped', key: '1' }, { id: 'bags', label: 'Bags', key: '2' }, { id: 'nearby', label: 'Nearby', key: '3' }, { id: 'outfits', label: 'Outfits/Disguises', key: '4' },
];
/** The kinds a list can be narrowed to, and how it is sorted. */
export type KindFilter = 'all' | 'weapons' | 'wear' | 'food' | 'tools' | 'goods';
export type SortBy = 'packed' | 'name' | 'weight' | 'worth';
export const FILTERS: { id: KindFilter; label: string; kinds: ItemKind[] }[] = [
  { id: 'all', label: 'All', kinds: [] },
  { id: 'weapons', label: 'Weapons', kinds: ['weapon'] },
  { id: 'wear', label: 'Clothes and armour', kinds: ['clothing', 'armour', 'jewellery'] },
  { id: 'food', label: 'Food and drink', kinds: ['food', 'drink'] },
  { id: 'tools', label: 'Tools and gear', kinds: ['tool', 'light', 'medicine', 'container'] },
  { id: 'goods', label: 'Goods and books', kinds: ['goods', 'book', 'music'] },
];
export const SORTS: { id: SortBy; label: string }[] = [{ id: 'packed', label: 'As packed' }, { id: 'name', label: 'Name' }, { id: 'weight', label: 'Weight' }, { id: 'worth', label: 'Worth' }];

