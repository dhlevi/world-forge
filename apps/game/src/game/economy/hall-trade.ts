/**
 * The merchants of the dwarves' halls (docs/design/crafting.md, The metals, as completed; a delve's
 * or a grey dwarf hold's halls: worker/delve.ts): met at their work, they sell from their own wares.
 *
 * - **The ironmonger** (in the market hall): billets of iron, steel and bronze, nails and
 *   arrowheads, coal, and tools and arms of iron and steel; buys metal, ore and metalwork.
 * - **The gem merchant** (in the market hall and the great halls): cut and uncut stones of the
 *   mines, bars of silver and gold, wire, and pieces of the precious metals, some set; buys as a
 *   jeweller does.
 * - **The hall trader** (in the great halls): the deep's own goods (its market's), and a little of
 *   the best of the halls: steel, gems and fine metalwork.
 *
 * Any of them, a dwarf, may be one of the few who keep mithril (game/economy/mithril.ts), and show it only to
 * a friend.
 *
 * Proposed numbers, to tune in play.
 */
import { makeItem, type Item } from '../../actors/items/item';
import { itemDef } from '../../actors/items/defs';
import { MINE_GEMS } from '../../actors/items/stuff';
import { jewellerBuys, jewellerWares } from './jewellers';

/** The shop tags of the halls' merchants (their trades: game/town/conversation.ts). */
export const HALL_TAGS = new Set(['ironmonger', 'gems', 'hallfactor']);

const TOOLS = ['knife', 'hammer', 'chisel', 'wedges', 'pick', 'saw', 'axe', 'hatchet', 'shovel', 'crowbar'];
const ARMS = ['dagger', 'sword', 'axe', 'mace', 'warhammer', 'helm', 'mail_coif', 'gauntlets', 'buckler'];
const FINE = ['sword', 'axe', 'warhammer', 'helm', 'great_helm', 'breastplate', 'chain_shirt', 'mail_shirt'];

function pick<T>(rnd: () => number, xs: T[]): T {
  return xs[Math.floor(rnd() * xs.length) % xs.length];
}
function pickW(rnd: () => number, list: [string, number][]): string {
  const total = list.reduce((t, [, w]) => t + w, 0);
  let x = rnd() * total;
  for (const [id, w] of list) if ((x -= w) < 0) return id;
  return list[0][0];
}

/** A hall merchant's wares of the day, by their tag. */
export function hallWares(tag: string, rnd: () => number): { item: Item; left: number }[] {
  const out: { item: Item; left: number }[] = [];
  const add = (item: Item, left = 1) => out.push({ item, left });
  if (tag === 'ironmonger') {
    add(makeItem('billet', { stuff: 'iron' }), 10);
    add(makeItem('billet', { stuff: 'steel' }), 2 + Math.floor(rnd() * 4));
    if (rnd() < 0.5) add(makeItem('billet', { stuff: 'bronze' }), 5);
    add(makeItem('nails'), 10);
    add(makeItem('arrowheads', { stuff: rnd() < 0.5 ? 'steel' : 'iron' }), 100);
    add(makeItem('coal'), 20);
    for (let i = 0, n = 3 + Math.floor(rnd() * 3); i < n; i++) add(makeItem(pick(rnd, TOOLS), { stuff: rnd() < 0.3 ? 'steel' : 'iron', quality: rnd() < 0.3 ? 'fine' : 'common' }));
    for (let i = 0, n = 2 + Math.floor(rnd() * 3); i < n; i++) add(makeItem(pick(rnd, ARMS), { stuff: rnd() < 0.4 ? 'steel' : 'iron', quality: rnd() < 0.3 ? 'fine' : 'common' }));
  } else if (tag === 'gems') {
    for (let i = 0, n = 3 + Math.floor(rnd() * 4); i < n; i++) add(makeItem('gem', { stuff: pickW(rnd, MINE_GEMS), quality: rnd() < 0.35 ? 'fine' : 'common' }), 1 + Math.floor(rnd() * 3));
    for (let i = 0, n = 1 + Math.floor(rnd() * 3); i < n; i++) add(makeItem('rough_gem', { stuff: pickW(rnd, MINE_GEMS) }), 1 + Math.floor(rnd() * 3));
    add(makeItem('trade_silver'), 2);
    if (rnd() < 0.6) add(makeItem('trade_gold'), 1);
    // And pieces of the precious metals, as a jeweller's (but not the sea's stones, so far below it).
    for (const w of jewellerWares(rnd, false)) if (w.item.def !== 'gem' && (!w.item.stuff || ['silver', 'gold', 'platinum'].includes(w.item.stuff))) out.push(w);
  } else if (tag === 'hallfactor') {
    add(makeItem('billet', { stuff: 'steel' }), 1 + Math.floor(rnd() * 3));
    for (let i = 0, n = 1 + Math.floor(rnd() * 2); i < n; i++) add(makeItem('gem', { stuff: pickW(rnd, MINE_GEMS), quality: 'fine' }));
    if (rnd() < 0.5) add(makeItem(pick(rnd, FINE), { stuff: 'steel', quality: rnd() < 0.25 ? 'masterwork' : 'fine' }));
  }
  return out;
}

/** What a hall merchant buys. */
export function hallBuys(tag: string, it: Item): boolean {
  const d = itemDef(it.def);
  if (tag === 'gems') return jewellerBuys(it);
  if (tag === 'ironmonger') return ['billet', 'nails', 'arrowheads', 'coal', 'charcoal', 'trade_iron', 'steel_bar', 'bronze_bar', 'trade_copper', 'trade_tin'].includes(it.def) || /_ore$/.test(it.def) || ((d.kind === 'weapon' || d.kind === 'armour' || d.kind === 'tool') && d.mend?.skill === 'smithing');
  if (tag === 'hallfactor') return jewellerBuys(it) || (d.mend?.skill === 'smithing' && it.quality !== 'poor');
  return false;
}
