/**
 * A settlement grown up about a homestead (docs/design/settlements.md; game/home/village.ts): what the land can feed and give work to, what is built
 * and when it is wanted, what the households pay, and what they decide. Proposed numbers, to tune in play.
 */

/** What the country about gives: shares of it (0 to 1), and what is in the stone. */
export interface Gives { field: number; graze: number; wood: number; water: number; stone: number; ore: 'iron' | 'coal' | 'copper' | 'tin' | 'silver' | null }
/** Where it has not been looked at. */
export const PLAIN: Gives = { field: 0.45, graze: 0.4, wood: 0.4, water: 0.1, stone: 0.05, ore: null };

/** So many households and it is a village; and a town; and the most that can live about one homestead, as it is laid out now. */
export const VILLAGE = 8, TOWN = 20, MOST = 40;
/** Without a well, and with one. */
export const DRY = 7;
/** How far out they build (tiles), the more of them there are. */
export const reach = (n: number): number => 80 + Math.min(70, Math.max(0, n - 6) * 8);

export type WorkId = 'store' | 'sawpit' | 'landing' | 'smithy' | 'alehouse' | 'quarry' | 'healer' | 'mine' | 'hall' | 'market' | 'temple' | 'weaver' | 'bakehouse' | 'joiner' | 'inn';
export interface WorkDef {
  id: WorkId;
  name: string;
  /** Who keeps it, by trade (none: nobody in particular). */
  trade?: string;
  /** From how many households it is wanted; what of the land it needs; copper, and days of their work. */
  from: number;
  land?: Partial<Record<'wood' | 'water' | 'stone', number>>;
  ore?: true;
  cost: number;
  days: number;
  /** Households it gives work to, or feeds; what it pays into the box in a month; how much better people like the place for it. */
  jobs?: number;
  feeds?: number;
  pays?: number;
  likes: number;
  size: [number, number];
  things: [number, number, string][];
  about: string;
}
const W = (id: WorkId, name: string, from: number, cost: number, days: number, likes: number, size: [number, number], things: [number, number, string][], about: string, o: Partial<WorkDef> = {}): WorkDef => ({ id, name, from, cost, days, likes, size, things, about, ...o });
export const WORKS: Record<WorkId, WorkDef> = Object.fromEntries([
  W('store', 'granary', 5, 90, 12, 3, [7, 5], [[1, 1, 'sack'], [2, 1, 'sack'], [3, 1, 'bin'], [5, 1, 'barrel'], [5, 2, 'crate']], 'What is over in a good year, kept for the other kind.', { feeds: 3 }),
  W('sawpit', 'sawpit', 4, 70, 9, 1, [5, 5], [[1, 1, 'sawbench'], [3, 1, 'logs'], [1, 3, 'workbench']], 'Timber, and work for those who have no land.', { trade: 'sawyer', land: { wood: 0.3 }, jobs: 3, pays: 8 }),
  W('landing', 'fishers\' house', 4, 60, 8, 1, [5, 5], [[1, 1, 'barrel'], [2, 1, 'barrel'], [3, 1, 'table']], 'Nets, and barrels, and a smell that people get used to.', { trade: 'fisher', land: { water: 0.08 }, jobs: 2, feeds: 3, pays: 5 }),
  W('smithy', 'smithy', 6, 140, 14, 4, [7, 5], [[1, 1, 'forge'], [2, 1, 'anvil'], [5, 1, 'workbench'], [5, 3, 'barrel']], 'A smith, who sells what he makes, and will let out the forge.', { trade: 'smith', jobs: 1, pays: 6 }),
  W('alehouse', 'alehouse', 7, 120, 14, 6, [7, 5], [[1, 1, 'hearth'], [3, 1, 'barrel'], [4, 1, 'barrel'], [5, 1, 'counter'], [1, 3, 'bench'], [4, 3, 'table'], [5, 3, 'stool']], 'Somewhere to go in the evening that is not home.', { trade: 'alewife', jobs: 1, pays: 12 }),
  W('quarry', 'stonecutters\' yard', 6, 110, 12, 0, [5, 5], [[1, 1, 'workbench'], [3, 1, 'stones']], 'Stone, cut square, for whoever will cart it away.', { trade: 'stonecutter', land: { stone: 0.15 }, jobs: 3, pays: 10 }),
  W('healer', 'healer\'s house', 9, 110, 12, 5, [5, 5], [[1, 1, 'bed'], [3, 1, 'shelf'], [3, 3, 'table']], 'Somebody who knows which plant it was.', { trade: 'herbalist', jobs: 1 }),
  W('mine', 'mine', 7, 320, 30, -1, [5, 5], [[2, 1, 'ore'], [3, 1, 'ore'], [1, 1, 'support'], [1, 3, 'support']], 'A hole, and what is in it. It is work for a good many, and not all of it is pleasant.', { trade: 'miner', ore: true, jobs: 6, pays: 30 }),
  W('hall', 'moot hall', 10, 200, 20, 4, [9, 7], [[4, 1, 'chair'], [3, 1, 'bench'], [5, 1, 'bench'], [2, 3, 'bench'], [4, 3, 'table'], [6, 3, 'bench'], [1, 1, 'hearth']], 'Where they meet to disagree. It was done in a field before, and was shorter.'),
  W('market', 'market house', 12, 260, 22, 6, [9, 7], [[1, 1, 'stall'], [3, 1, 'stall'], [5, 1, 'stall'], [7, 1, 'counter'], [2, 4, 'crate'], [6, 4, 'sack']], 'A roof to trade under. What the land does not give can be bought here, and what it does, sold.', { trade: 'trader', jobs: 5, feeds: 9, pays: 20 }),
  W('weaver', 'weavers\' house', 13, 170, 16, 3, [7, 5], [[1, 1, 'workbench'], [2, 1, 'workbench'], [4, 1, 'rack'], [5, 1, 'chest']], 'Cloth, and the sound of it being made.', { trade: 'weaver', jobs: 4, pays: 10 }),
  W('bakehouse', 'bakehouse', 14, 130, 12, 5, [5, 5], [[1, 1, 'oven'], [2, 1, 'table'], [3, 1, 'sack']], 'Bread for those who have no oven, and a smell for everybody.', { trade: 'baker', jobs: 2, feeds: 2, pays: 8 }),
  W('joiner', 'joiner\'s shop', 15, 160, 14, 3, [7, 5], [[1, 1, 'workbench'], [2, 1, 'sawbench'], [5, 1, 'logs'], [5, 3, 'chair']], 'Chairs, doors, and coffins, in that order.', { trade: 'joiner', land: { wood: 0.15 }, jobs: 3, pays: 9 }),
  W('inn', 'inn', 17, 300, 26, 6, [9, 7], [[1, 1, 'hearth'], [3, 1, 'barrel'], [4, 1, 'counter'], [5, 1, 'barrel'], [7, 1, 'bed'], [7, 3, 'bed'], [1, 4, 'table'], [2, 4, 'stool'], [6, 4, 'table']], 'For people who are going somewhere else.', { trade: 'innkeeper', jobs: 3, pays: 22 }),
  W('temple', 'temple', 8, 0, 40, 5, [9, 7], [[4, 1, 'altar'], [1, 1, 'candle'], [7, 1, 'candle'], [2, 3, 'pew'], [4, 3, 'pew'], [6, 3, 'pew'], [2, 4, 'pew'], [6, 4, 'pew']], 'Raised by those who asked for it, with their own hands and their own coin.'),
].map((w) => [w.id, w])) as Record<WorkId, WorkDef>;

/** What bars one here, of the land. */
export function lacks(w: WorkDef, g: Gives): string | null {
  if (w.ore && !g.ore) return 'There is nothing in the ground here.';
  for (const [k, v] of Object.entries(w.land ?? {}) as ['wood' | 'water' | 'stone', number][]) if (g[k] < v) return { wood: 'There are not the trees.', water: 'There is not the water.', stone: 'There is not the stone.' }[k];
  return null;
}
/** How many households the land can feed, and how many it and what is built can give work to. */
export const fed = (g: Gives, up: readonly WorkId[]): number => Math.round(3 + g.field * 17 + g.graze * 6 + g.water * 6 + g.wood * 2 + up.reduce((t, id) => t + (WORKS[id].feeds ?? 0), 0));
export const worked = (g: Gives, up: readonly WorkId[]): number => Math.round(4 + g.field * 11 + g.graze * 4 + up.reduce((t, id) => t + (WORKS[id].jobs ?? 0), 0));
export const landWords = (g: Gives): string => {
  const w = (v: number, many: string, some: string, few: string) => (v >= 0.5 ? many : v >= 0.2 ? some : few);
  return `The land: ${w(g.field, 'good for the plough', 'some of it good for the plough', 'hardly any of it for the plough')}; ${w(g.graze, 'plenty of grazing', 'some grazing', 'little grazing')}; ${w(g.wood, 'woods all about', 'some woods', 'few trees')}; ${g.water >= 0.08 ? 'water with fish in it' : 'no water to speak of'}${g.stone >= 0.15 ? '; stone to cut' : ''}${g.ore ? `; and ${g.ore} in the rock` : ''}.`;
};

// ---- What they pay, and how they like it ---------------------------------------------------------------------------
export type Dues = 'light' | 'fair' | 'hard';
/** Copper from each household a month; and how it is liked. */
export const DUES: Record<Dues, { each: number; likes: number }> = { light: { each: 3, likes: 8 }, fair: { each: 7, likes: 0 }, hard: { each: 13, likes: -18 } };
export const BOX = 2500;
/** How well they like living there (0 to 100): where it starts and rests; what moves it. */
export const LIKES = { rests: 50, moves: 0.05, crowded: -14, raid: -7, taken: -0.04, spoke: 4, vote: 5, refused: -8 };
export const likeWord = (v: number): string => (v >= 70 ? 'They tell their cousins about it.' : v >= 50 ? 'They are content, and complain in the ordinary way.' : v >= 30 ? 'They complain in a way that is not quite the ordinary way.' : 'Some of them have the cart out, and are looking at it.');
/** Each day: the chance that another household comes, at the most; and that one goes, where it is disliked or there is not the land for them. */
export const COMES = 0.032, GOES = 0.03, GOES_UNDER = 25;
/** What a day of the wanderer's own work saves them (days); and hours of it. */
export const LENDS = { hours: 4, days: 1.5 };

// ---- What is decided ------------------------------------------------------------------------------------------------------
/** A wall: what makes them want one, its cost and days; the days to a vote, and before it can be asked again. */
export const WALL = { raids: 2, from: 12, cost: 240, days: 35, again: 150, gap: 14, raidsLess: 0.3 };
export const VOTE_D = 5;
/** The chance one head of a household is for it. */
export const forWall = (raids: number, v: { glory: number; gain: number; loyalty: number }): number => Math.max(0.1, Math.min(0.95, 0.38 + raids * 0.14 + v.loyalty / 400 - v.gain / 300));
/** How much a word from the wanderer is worth, for or against. */
export const SPEAKS = { fine: 0.3, ok: 0.18, fail: -0.05 };
/** A priest asks for ground: each day, from so many households. */
export const PRIEST = 0.03;
/** The realm's claim: what it takes of the dues from those sworn to it; the price of being let alone, each year; and days until its men come for one who refused. */
export const CLAIM = { share: 0.33, free: (n: number): number => 60 + 14 * n, answer: 30, men: [18, 32], beaten: 2 };
/** Away so long (days), they choose somebody who is there. And before it can be asked for again. */
export const FORGOTTEN = 120, AGAIN_D = 30;

// ---- Streets ---------------------------------------------------------------------------------------------------------
/** From so many households they lay one of their own; the most there are; and how far one runs each way (tiles). */
export const STREETS = { own: 10, most: 4, half: 46, pave: 300 };
export interface Street { x: number; y: number; dir: 'ew' | 'ns'; main?: boolean; laid?: boolean; paved?: boolean }
/** A house's ground on a street (half its width and depth), and from one to the next. */
export const LOT = { half: [4, 7] as [number, number], step: 10 };
/** (Trade keeps to the main street, about its middle; houses to the others, and its ends.) */
export const TRADE_END = 24;

// ---- What it is called --------------------------------------------------------------------------------------------------
const LIKE = ['Second Try', 'Nobody\'s Fault', 'Mostly Dry', 'Here', 'The Other Place', 'Far Enough', 'Put It Down', 'Somebody\'s Cow', 'Late Supper', 'Mind the Step', 'Not Yet', 'Three Doors', 'Good Enough', 'Turn Left', 'Borrowed Ladder', 'The Pig and All'];
/** What they would call it: some after the land, one after the wanderer, and some because of something that happened. */
export function suggests(g: Gives, given: string, pick: (n: number) => number): string[] {
  const land = [...(g.wood >= 0.4 ? ['Woodend', 'Stumps', 'Oakham'] : []), ...(g.water >= 0.08 ? ['Wetfoot', 'Fishford', 'Overwater'] : []), ...(g.stone >= 0.12 ? ['Stonecross', 'Hardhill'] : []), ...(g.ore ? ['Deepdelf', 'Blackhands'] : []), ...(g.field >= 0.5 ? ['Longfurrow', 'Barleyfield'] : []), 'Newstead'];
  const out = new Set<string>([land[pick(land.length)], `${given}'s Ford`.replace('Ford', ['Cross', 'End', 'Acre'][pick(3)])]);
  while (out.size < 5) out.add(LIKE[pick(LIKE.length)]);
  return [...out];
}

// ---- Trade ---------------------------------------------------------------------------------------------------------------
/** People of the market to a household: itself, and the country that comes to it. */
export const SERVES = 45;
/** How near a town must be to be traded with (km), and how many are. */
export const WAYS = { km: 70, most: 3, road: 1.3 };
/** What the place makes of each good (0 to 1), by its land, what is built, and how many there are to do it. `food`: whatever the country eats. */
export function makes(g: Gives, up: readonly WorkId[], n: number): Record<string, number> {
  const hands = Math.min(1, n / 25), has = (id: WorkId, v: number) => (up.includes(id) ? v : 0), out: Record<string, number> = {
    food: g.field * hands, cattle: g.graze * hands * 0.8, wool: g.graze * hands * 0.7, timber: g.wood * (0.15 + has('sawpit', 0.85)) * Math.min(1, n / 12), fish: has('landing', Math.min(1, g.water * 4)), stone: has('quarry', Math.min(1, g.stone * 3)), cloth: has('weaver', 0.6 * (0.5 + g.graze / 2)), tools: has('smithy', g.ore === 'iron' || g.ore === 'coal' ? 0.5 : 0.25),
  };
  if (up.includes('mine') && g.ore) out[g.ore === 'coal' ? 'iron' : g.ore] = g.ore === 'silver' ? 0.5 : 0.9;
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v >= 0.08).map(([k, v]) => [k, Math.min(1, v)]));
}
/** What a day puts on the market, of what it likes to have by it; how much cheaper a thing is where it is made; and the coin a month's trade in it brings. */
export const OUTPUT = 0.3, CHEAPER = 0.3, BRINGS = 42;
/** What it does to a town that lived by the same things: its condition, at the most. And from how much they come to talk about it. */
export const OUTDOES = { each: 7, most: 18, talk: 7, again: 200, pact: 365, half: 0.45, push: 1.3 };
