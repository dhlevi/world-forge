/**
 * Items as things in the world: one of a kind of item (actors/items/defs.ts), or a stack of
 * them, with its quality, who made it, its condition, the uses left, and where it is.
 */
import { chartWorth, countCells, MAPS, type Chart } from './charts';
import { STAGE_WORD, spoilStage } from './spoil';
import { itemDef, QUALITY_VALUE, sizeRank, type ItemDef, type ItemKind, type Quality, type Size } from './defs';
import { decorWord, DECOR, heavyFactor, STUFF, stoneWords, stuffWord, stuffWorth } from './stuff';
import type { CurseOn, SpellData } from '../components/magic';
import type { PoisonType } from '../health';

/**
 * Where a carried item is: worn, held, on the back, hanging from the belt, or inside another
 * item (a container). Items on the ground are kept by the game, by tile (game/ground.ts).
 */
export type Loc =
  | { at: 'worn' }
  | { at: 'hand'; hand: 'left' | 'right' | 'both' }
  | { at: 'back' }
  | { at: 'belt' }
  /** Tucked in the clothes: coin and keys with no pouch to go in. */
  | { at: 'about' }
  | { at: 'in'; parent: string }
  /** Strapped to the outside of a pack (a shield, a bow, a staff, a bedroll). */
  | { at: 'strap'; parent: string };

/** Inside or strapped to another item (not lying or carried on its own). */
export const isInside = (l?: Loc): boolean => l?.at === 'in' || l?.at === 'strap';

/** A brewed potion (docs/design/alchemy.md, Stage A2). */
export interface PotionData {
  effects: { id: string; str: number }[];
  base: 'water' | 'spirits' | 'oil';
  /** The kind of its poison effect (Stage A3), if it has one. */
  poison?: PoisonType;
  /** Toxicity it adds, and drink (drunkenness) it adds. */
  tox: number;
  drink: number;
  /** "strong draught of mending", and its plural. */
  name: string;
  plural: string;
  /** Its worth, each (copper). */
  value: number;
}

/**
 * An oil laid on a weapon or on missiles (docs/design/alchemy.md, Stage A3): its effects and poison,
 * and the hits left in it (a blade's three; on a missile, one).
 */
export interface CoatData {
  name: string;
  effects: { id: string; str: number }[];
  poison?: PoisonType;
  doses: number;
}

export interface Item {
  /** Unique within a game. */
  uid: string;
  def: string;
  qty: number;
  quality: Quality;
  /** The people who made it ("Varskish"), if known. */
  make?: string;
  /** 0 (ruined) to 100 (new), for things that wear. */
  condition: number;
  /** Uses or portions left, for things that have them. */
  uses?: number;
  /** Fodder begun on: how much of one of them the beasts have eaten (game/home/livestock.ts). */
  eaten?: number;
  /** A name of its own ("patron's letter"). */
  name?: string;
  /** Its cloth's colour ("#rrggbb"), where it differs from the kind's (a resident's dyed tunic). */
  colour?: string;
  /** Its own weight each (kg), where it differs from the kind's (a carcass, by its beast). */
  kg?: number;
  loc?: Loc;
  /** Clothes (backlog C4; actors/items/soil.ts): dirt that washes out, fresh blood, and stains for good (each 0 to 100). */
  dirt?: number;
  blood?: number;
  stain?: number;
  /** A carcass already skinned (world/hunting.ts). */
  skinned?: boolean;
  /** Food's age, in days at a mild 15 °C (actors/items/spoil.ts): how near it is to spoiling. */
  aged?: number;
  /** Hung on a rack to dry: hours of drying so far (game/field/preserving.ts). */
  drying?: number;
  /** An ingredient of alchemy (docs/design/alchemy.md, Stage A1; rules/alchemy.ts): its id, its name ("willow bark"), and its worth (copper, each). */
  ing?: string;
  /** An herbal: the plants of the country it was bought in (ingredient ids), and whether its lore of them (or a book of alchemy's) has been read (docs/design/alchemy.md, Stage A4d). */
  herbs?: string[];
  lore?: boolean;
  ingName?: string;
  ingValue?: number;
  /** A brewed potion (Stage A2; rules/brewing.ts): its effects and strengths, base, toxicity, drink, and its name. */
  potion?: PotionData;
  /** A person's body (Stage M16: Resurrection): who it was, when they died, and the person as the world placed them. */
  dead?: { id: string; at: number; person?: unknown };
  /** An oil laid on it (Stage A3): a blade's, or each missile's. */
  coat?: CoatData;
  /** A quest's own thing (a letter carried, game/quests.ts): the quest's id. */
  quest?: string;
  /** A key's place (game/below/locks.ts): the place below whose locks it opens. */
  opens?: string;
  /** Water carried that is foul (game/wanderer/body-care.ts): the illness it may give, and the chance a drink of it does (actors/illness.ts). */
  foul?: { id: string; p: number };
  /** Clothes and armour fitted to a body (backlog C3; actors/items/fit.ts): its height and weight; `rough`: near enough, not close. */
  fit?: { h: number; kg: number; rough?: boolean };
  /** Another's (game/town/households.ts): kept in a house, by the building's id. Taken up, it is theft. */
  owner?: string;
  /** Taken from a household (its name): stolen goods. */
  stolen?: string;
  /** The settlement it was stolen in: its merchants know it, and will not buy it (a fence will). */
  stolenAt?: string;
  /** Carried for the underworld (a smuggler's parcel: game/quests/templates.ts): the watch take it, if they find it. */
  contraband?: boolean;
  /** Made for the small folk (halflings, deep gnomes): smaller and lighter, and fitting only them (actors/items/fit.ts). */
  small?: boolean;
  /** A coin's realm (its mint, "r12": game/economy/coinage.ts); none: not told. */
  mint?: string;
  /** What it is made of (docs/design/crafting.md; actors/items/stuff.ts): the wood ("oak") or, later, the stone. */
  stuff?: string;
  /** Carved with decoration (crafting.md, Decoration): 1 roughly, 2 carved, 3 finely. */
  decorated?: number;
  /** The wood of its haft (a spear's, a halberd's), where its stuff is its head's metal: "a steel-headed oak spear" (crafting.md, The metals). */
  haft?: string;
  /** Gemstones set in it (crafting.md, Jewellery): their kind (a stuff), the least quality of them, and how many (one if not said). */
  set?: { stuff: string; quality: Quality; n?: number };
  /** A map (game/travel/survey.ts): what it shows. */
  chart?: Chart;
  /** Who made it, by name, when the wanderer did (crafting.md, Quality). */
  maker?: string;
  /** A spell book's spells (docs/design/magic.md). */
  spells?: SpellData[];
  /** A sigil's name (docs/design/magic.md, Stage M7; game/magic/sigils.ts): whose, the name drawn, and whether it is their true one (its maker may not know). */
  named?: { pid: string; name: string; truthful: boolean; culture?: number };
  /** A spell book's script: the people (an index into CULTURES) whose letters it is written in (Stage M7). */
  script?: number;
  /** A curse laid on it (docs/design/magic.md, Stage M4; game/magic/cursing.ts): on whoever carries it. */
  curse?: CurseOn;
  /** A spell laid into it (docs/design/magic.md, Stage M3; rules/imbuing.ts). */
  imbued?: ImbuedData;
  /** A treatise's part of magic (docs/design/magic.md, Stage M2). */
  part?: { kind: 'elements' | 'effects' | 'emits' | 'focuses'; id: string };
}

/** A spell laid into a thing (docs/design/magic.md, Stage M3; the rules: rules/imbuing.ts). */
export interface ImbuedData {
  spell: SpellData;
  /** How it acts: while worn or held, on a weapon's blow, used for a charge, or once when the bearer is struck. */
  mode: 'constant' | 'strike' | 'use' | 'trigger';
  /** What holds it, and the anchor's grade (0 poor to 3 masterwork; a relic 4). */
  anchor: 'gem' | 'rune' | 'relic';
  grade: number;
  /** Charges left, and the most it holds (on use and triggered). */
  charges?: number;
  max?: number;
  /** When it fades (game seconds; constant and on strike); absent, it holds for good. */
  until?: number;
  /** Who laid it, by name. */
  maker?: string;
}

/**
 * The kinds of things made to the size of those who wear or wield them, and what a small folk's
 * one weighs against a full-sized one: clothes and armour (not jewellery) a little under half,
 * weapons and tools a little over half.
 */
export const SMALL_SHARE: Partial<Record<ItemKind, number>> = { clothing: 0.45, armour: 0.45, weapon: 0.55, tool: 0.55 };

/** Whether a kind of thing comes in sizes (clothes, armour, weapons and tools). */
export function sized(it: Item): boolean {
  const d = defOf(it);
  return SMALL_SHARE[d.kind] !== undefined && !d.wear?.jewel;
}

/** Makes a thing in the small folk's size (if it comes in sizes); returns it. */
export function makeSmall(it: Item): Item {
  if (sized(it)) it.small = true;
  return it;
}

let counter = 0;
const newUid = () => `i${Date.now().toString(36)}${(counter++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

export function makeItem(id: string, o: { qty?: number; quality?: Quality; make?: string; condition?: number; name?: string; colour?: string; small?: boolean; stuff?: string; kg?: number } = {}): Item {
  const d = itemDef(id);
  const it: Item = {
    uid: newUid(), def: id, qty: Math.max(1, Math.min(d.stack ?? 1, o.qty ?? 1)), quality: o.quality ?? 'common',
    condition: d.durable === false ? 100 : o.condition ?? 100,
    ...(d.uses ? { uses: d.uses } : {}), ...(o.make ? { make: o.make } : {}), ...(o.name ? { name: o.name } : {}), ...(o.colour ? { colour: o.colour } : {}),
    ...(o.stuff ? { stuff: o.stuff } : {}), ...(o.kg ? { kg: o.kg } : {}),
  };
  return o.small ? makeSmall(it) : it;
}

/** A copy of an item with a new uid (when a stack is split). */
export function cloneItem(it: Item, qty: number): Item {
  return { ...it, uid: newUid(), qty, loc: undefined };
}

export const defOf = (it: Item): ItemDef => itemDef(it.def);

/** Its name, with the count for a stack ("20 arrows", "a cloak"). */
export function itemName(it: Item, article = false): string {
  const d = defOf(it);
  const kind = it.qty > 1 ? d.plural ?? `${d.name}s` : d.name;
  // What it is made of, and its carving ("a carved oak bowl"; crafting.md).
  // A haft of wood under a head of metal: "a steel-headed oak spear" (a bought head, of no metal told, unsaid).
  const stuffs = it.haft ? `${it.stuff ? `${stuffWord(it.stuff)}-headed ` : ''}${stuffWord(it.haft)}` : stuffWord(it.stuff);
  const made = [decorWord(it.decorated, it.haft ?? it.stuff), stuffs].filter(Boolean).join(' ');
  // An uncut gem (crafting.md, Mining): "an uncut ruby", "3 uncut rubies".
  const gemDef = it.def === 'rough_gem' && it.stuff ? STUFF[it.stuff] : undefined;
  const uncut = gemDef ? `uncut ${it.qty > 1 ? gemDef.plural ?? `${gemDef.word}s` : gemDef.word}` : '';
  // An ingredient: "a handful of yarrow", "3 bundles of dried willow bark", "a pouch of sulphur".
  const ingName = it.ingName ? `${kind} of ${it.def === 'dried_ingredient' ? 'dried ' : ''}${it.ingName}` : '';
  // A brewed potion (Stage A2): "a strong draught of mending", "3 weak tinctures of sleep".
  const potName = it.potion ? (it.qty > 1 ? it.potion.plural : it.potion.name) : '';
  // A gemstone set in it (crafting.md, Jewellery): "a silver ring set with a ruby", "gold earrings set with garnets".
  // A necklace with one stone hangs it as a pendant: "a gold necklace with a ruby pendant".
  const sn = it.set?.n ?? 1;
  const sw = it.set ? STUFF[it.set.stuff]?.word ?? it.set.stuff : '';
  const setWords = !it.set ? '' : it.def === 'necklace' && sn === 1 ? ` with ${/^[aeiou]/i.test(sw) ? 'an' : 'a'} ${sw} pendant` : ` set with ${stoneWords(it.set.stuff, sn)}`;
  // A cut (or polished) stone of a kind: "a ruby", "3 rubies", "a pearl".
  const gemDefs = it.def === 'gem' && it.stuff ? STUFF[it.stuff] : undefined;
  const stone = gemDefs ? (it.qty > 1 ? gemDefs.plural ?? `${gemDefs.word}s` : /^pieces of /.test(gemDefs.plural ?? '') ? `piece of ${gemDefs.word}` : gemDefs.word) : '';
  const named = it.name ?? (potName || ingName || uncut || stone || `${made ? `${made} ${kind}` : kind}${setWords}`);
  // Food past its best says so (actors/items/spoil.ts).
  const stage = STAGE_WORD[spoilStage(it.def, it.aged)];
  const base0 = stage ? `${stage} ${named}` : named;
  // An oil laid on it (Stage A3): "a dagger (oiled with nerve poison)".
  const base = it.coat ? `${base0} (oiled with ${it.coat.name})` : base0;
  if (it.qty > 1) return `${it.qty} ${base}`;
  if (!article || d.plural === d.name) return base;
  return `${/^[aeiou]/i.test(base) ? 'an' : 'a'} ${base}`;
}

/** Its condition in words. */
export function conditionWord(c: number): string {
  if (c >= 95) return 'new';
  if (c >= 75) return 'good';
  if (c >= 50) return 'worn';
  if (c >= 25) return 'damaged';
  if (c > 0) return 'nearly ruined';
  return 'ruined';
}

export const QUALITY_WORD: Record<Quality, string> = { poor: 'poor', common: 'common', fine: 'fine', masterwork: 'masterwork' };

/** A cell of the travel map (km²; game/discovery.ts). */
const CELL_KM2 = 0.768 ** 2;

/** What it is worth in copper (at common prices). */
export function itemValue(it: Item): number {
  if (it.chart) return chartWorth(it.chart, it.chart.cover ? (countCells(it.chart.cover) * CELL_KM2) : MAPS[it.chart.k].full);
  const d = defOf(it);
  const cond = d.durable === false ? 1 : 0.3 + 0.7 * (it.condition / 100);
  const used = d.uses && it.uses !== undefined ? it.uses / d.uses : 1;
  // Dirty clothes fetch less until washed; blood and stains for good (backlog C4).
  const soiled = (1 - (it.dirt ?? 0) * 0.003) * (1 - (it.blood ?? 0) * 0.004) * (1 - (it.stain ?? 0) * 0.006);
  const made = (d.id === 'billet' ? 1 : stuffWorth(it.stuff, d.kind === 'jewellery' || d.id === 'chain', d.id === 'wire')) * (it.decorated ? DECOR[it.decorated]?.worth ?? 1 : 1);
  // Gemstones set in it: the stones' own worth.
  const stone = it.set ? itemDef('gem').value * stuffWorth(it.set.stuff) * QUALITY_VALUE[it.set.quality] * (it.set.n ?? 1) : 0;
  // A spell laid in it (docs/design/magic.md, Stage M3): by its anchor, its power and its charges; one that holds for good, far more.
  const im = it.imbued;
  const magic = im ? (60 + im.spell.power * 40) * (1 + im.grade) * (im.until === undefined && im.mode !== 'use' && im.mode !== 'trigger' ? 3 : 1) + (im.charges ?? 0) * 15 : 0;
  // A billet is worth its metal's price (crafting.md, The metals).
  const base = d.id === 'billet' && it.stuff ? STUFF[it.stuff]?.billet ?? d.value : it.potion?.value ?? it.ingValue ?? d.value;
  // A metal tool, weapon or armour holds its metal's worth besides the work (a billet's price to the kilogram of iron it would weigh).
  const ms = it.stuff ? STUFF[it.stuff] : undefined;
  const metal = ms?.kind === 'metal' && d.kind !== 'jewellery' && !['chain', 'wire', 'billet'].includes(d.id) ? d.weight * (ms.billet ?? 0) : 0;
  return Math.max(0, Math.round((base * QUALITY_VALUE[it.quality] * cond * used * soiled * made + stone + magic + metal) * it.qty));
}

/** Its own weight (kg), without what it holds. */
export const ownWeight = (it: Item): number => {
  const d = defOf(it);
  return (it.kg ?? d.weight * (it.small ? SMALL_SHARE[d.kind] ?? 1 : 1) * heavyFactor(it.stuff)) * it.qty;
};
/** Its own room taken (litres). */
export const ownBulk = (it: Item): number => defOf(it).bulk * it.qty;
export const sizeOf = (it: Item): Size => defOf(it).size;
export const fitsSize = (it: Item, max: Size): boolean => sizeRank(sizeOf(it)) <= sizeRank(max);

/** Whether two stacks can be one (the same kind, quality and state). */
export function stacksWith(a: Item, b: Item): boolean {
  const d = defOf(a);
  return !!d.stack && a.def === b.def && a.mint === b.mint && a.quality === b.quality && a.make === b.make && a.condition === b.condition && a.uses === b.uses && a.name === b.name && a.ing === b.ing && JSON.stringify(a.potion ?? null) === JSON.stringify(b.potion ?? null) && JSON.stringify(a.coat ?? null) === JSON.stringify(b.coat ?? null) && !!a.small === !!b.small && a.stuff === b.stuff && a.decorated === b.decorated && a.haft === b.haft && JSON.stringify(a.set ?? null) === JSON.stringify(b.set ?? null) && a.maker === b.maker && a.kg === b.kg && spoilStage(a.def, a.aged) === spoilStage(b.def, b.aged);
}

/** Whether a thing lies within another (by its parent's uid), among things taken up together. */
export function liesWithin(it: Item, uid: string, all: Item[]): boolean {
  let p = it.loc && 'parent' in it.loc ? it.loc.parent : undefined;
  for (let i = 0; p && i < 20; i++) {
    if (p === uid) return true;
    const up = all.find((x) => x.uid === p);
    p = up?.loc && 'parent' in up.loc ? up.loc.parent : undefined;
  }
  return false;
}
