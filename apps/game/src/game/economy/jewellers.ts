/**
 * The jewellers (docs/design/crafting.md, Jewellery, as completed): a jeweller's shop in a city's
 * rich quarter (core towns/naming.ts), and a jeweller, goldsmith or silversmith selling from their
 * own wares. What they sell each day: wire and chains of the common metals and the precious ones;
 * finished pieces, some set with a stone; cut gemstones and polished amber; and, in a port, the sea's
 * pearls and red coral (not yet gathered by the wanderer). What they buy: jewellery, stones cut and
 * uncut, wire and chains, and bars of the precious metals.
 *
 * Proposed numbers, to tune in play.
 */
import { makeItem, type Item } from '../../actors/items/item';
import { itemDef } from '../../actors/items/defs';
import { MINE_GEMS } from '../../actors/items/stuff';

/** What a jeweller buys besides jewellery. */
const BUYS = new Set(['gem', 'rough_gem', 'wire', 'chain', 'trade_silver', 'trade_gold', 'platinum_bar']);

/** Whether a jeweller buys a thing. */
export function jewellerBuys(it: Item): boolean {
  return (itemDef(it.def).kind === 'jewellery' && it.def !== 'prayer_beads') || BUYS.has(it.def);
}

/** The metals of a jeweller's pieces, by how often each is met. */
const PIECE_METALS: [string, number][] = [['copper', 2], ['bronze', 1], ['tin', 1], ['silver', 4], ['gold', 1.5], ['platinum', 0.1]];
/** The pieces made up for sale, by how often. */
const PIECES: [string, number][] = [['ring', 4], ['earrings', 2], ['bracelet', 2], ['necklace', 2], ['brooch', 2], ['anklet', 1], ['torc', 1], ['circlet', 0.4]];
/** The sea's stones, in a port. */
const SEA: [string, number][] = [['pearl', 3], ['coral', 2]];

function pick(rnd: () => number, list: [string, number][]): string {
  const total = list.reduce((t, [, w]) => t + w, 0);
  let x = rnd() * total;
  for (const [id, w] of list) if ((x -= w) < 0) return id;
  return list[0][0];
}

/** A jeweller's wares of the day, each one item (a stack's count is `left`, as the shop has it). */
export function jewellerWares(rnd: () => number, port: boolean): { item: Item; left: number }[] {
  const out: { item: Item; left: number }[] = [];
  // Wire, of the common metals always, the precious ones mostly.
  for (const [stuff, chance, left] of [['silver', 1, 20], ['copper', 1, 20], ['bronze', 0.5, 20], ['tin', 0.4, 20], ['gold', 0.6, 5], ['platinum', 0.05, 2]] as [string, number, number][]) {
    if (rnd() < chance) out.push({ item: makeItem('wire', { stuff }), left });
  }
  // Chains.
  out.push({ item: makeItem('chain', { stuff: 'silver' }), left: 2 });
  if (rnd() < 0.4) out.push({ item: makeItem('chain', { stuff: 'gold' }), left: 1 });
  // Stones for setting: cut gems of the mines, amber now and then, and the sea's in a port.
  const stones: [string, number][] = [...MINE_GEMS, ['amber', 1.5], ...(port ? SEA : [])];
  const nStones = 2 + Math.floor(rnd() * 3) + (port ? 2 : 0);
  for (let i = 0; i < nStones; i++) out.push({ item: makeItem('gem', { stuff: pick(rnd, stones), quality: rnd() < 0.25 ? 'fine' : 'common' }), left: 1 + Math.floor(rnd() * 2) });
  // Finished pieces, some set with a stone.
  const nPieces = 4 + Math.floor(rnd() * 4);
  for (let i = 0; i < nPieces; i++) {
    const it = makeItem(pick(rnd, PIECES), { stuff: pick(rnd, PIECE_METALS), quality: rnd() < 0.2 ? 'fine' : 'common' });
    if (rnd() < 0.3) it.set = { stuff: pick(rnd, stones), quality: 'common' };
    out.push({ item: it, left: 1 });
  }
  return out;
}
