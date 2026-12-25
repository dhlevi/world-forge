/**
 * Crafting (docs/design/crafting.md): chains of work in which each step, a **recipe**, takes things,
 * a skill, tools, a place and time, and gives other things.
 *
 * - **Recipes are data**, one JSON file per craft in `src/data/recipes/` (described by
 *   `recipe.schema.json` there), checked as they are registered; mods register more the same way.
 * - **What is at hand** (`Stock`) is what the wanderer carries, what lies about them and what their
 *   handcart or mule holds beside them, with the benches hired and whether water or a fire is near.
 * - **Tools:** one of a set is needed for each tool a recipe names; a makeshift one (a knife for a
 *   drawknife) does, but slower, harder and no better than common work. A bench gives its own tools
 *   and helps: quicker and better.
 * - **Quality** comes from the roll: a fumble wastes all the inputs, a failure the first of them (or,
 *   for simple work, gives a poor thing), a near miss a poor thing, a success a common one, a fine
 *   roll a fine one, and a master's (60 or more) fine roll with proper tools a masterwork. Poor
 *   inputs or a makeshift tool hold it to common.
 * - **What it is made of** (`stuff`) passes from the first input that has one to what is made.
 * - **Decoration** (Artistry) is a recipe of its own kind: any thing that can be decorated is carved
 *   once, roughly, plainly or finely by the roll.
 *
 * Proposed numbers, to tune in play.
 */
import type { Actor } from '../actors/actor';
import { chanceFor, check, type Grade, type Mod } from '../actors/checks';
import { Identity, Skills } from '../actors/components';
import { ITEM, ITEMS, QUALITIES, type Quality } from '../actors/items/defs';
import { STUFF, stuffWord } from '../actors/items/stuff';
import { defOf, itemName, makeItem, ownWeight, type Item } from '../actors/items/item';
import { SKILL } from '../actors/data/skills';
import wood from '../data/recipes/wood.json';
import fibre from '../data/recipes/fibre.json';
import stone from '../data/recipes/stone.json';
import hides from '../data/recipes/hides.json';
import gear from '../data/recipes/gear.json';
import metal from '../data/recipes/metal.json';
import forge from '../data/recipes/forge.json';
import jewellery from '../data/recipes/jewellery.json';
import cooking from '../data/recipes/cooking.json';
import { cropRecipes } from '../actors/data/crops';

/** An input: an item of a kind, or any of several, and how many. */
export interface Need {
  item?: string;
  any?: string[];
  /** Any item whose id matches this pattern (the hides of every beast: "^hide"), told as `name`. */
  match?: string;
  /** What a `match` is called ("a hide"), and so many of it ("hides"). */
  name?: string;
  plural?: string;
  /** Only things of these stuffs (limestone or marble for lime). */
  stuff?: string[];
  /** Only an ingredient of alchemy of this id ("min:amber"), told as `name`. */
  ing?: string;
  qty?: number;
}

/** A tool needed: any of these; or, slower and holding the work to common, a makeshift one. */
export interface ToolNeed {
  any: string[];
  makeshift?: string[];
}

/** What a recipe gives. */
export interface Output {
  item: string;
  qty?: number;
  /** On a fine roll, so many instead. */
  fine?: number;
  /** So many for each so many kilograms of the first input (a log cut into blocks). */
  perKg?: number;
  /** One thing whose weight is this share of the first input's (a log stripped to lumber). */
  kgShare?: number;
  /** Each thing's own weight (kg), where it differs from its kind's (a bowl of stone, heavier than one of wood). */
  kg?: number;
  /** Not named for what it is made of (firewood, a rod and line). */
  plain?: boolean;
  /** Made of this, whatever its inputs (a bar of silver drawn to silver wire; clay fired): crafting.md, Jewellery. */
  stuff?: string;
  /** A head on a haft: its stuff the head's metal, its `haft` the wood's (a spear, a halberd). */
  haft?: boolean;
}

export interface Recipe {
  id: string;
  name: string;
  /** The craft it belongs to, for the window's groups ("wood", "fibre", "decoration"). */
  craft: string;
  skill: string;
  /** The level that gives an even chance. */
  dc: number;
  minutes: number;
  inputs: Need[];
  tools?: ToolNeed[];
  /** A bench it can only be done at. */
  bench?: string;
  /** Other benches it can as well be done at (a furnace for a forge). */
  or?: string[];
  /** Benches that help with it (quicker and better). */
  helps?: string[];
  /** Done beside water, or a fire. */
  place?: 'water' | 'fire';
  outputs: Output[];
  /** Shown from this level of its skill (0: known to all). */
  level?: number;
  /** Simple work: a failure still gives a poor thing. */
  simple?: boolean;
  /** Decoration: carves a thing that can be decorated (it has no outputs of its own). */
  decorate?: boolean;
  /** Setting: sets its gemstone in a piece of jewellery (crafting.md, Jewellery; no outputs of its own). */
  setting?: boolean;
  /** Decoration in metal: engraves a piece of metal jewellery or a smith's weapon or armour (with `decorate`). */
  engrave?: boolean;
  about?: string;
}

/** A bench, hired at a workshop (game/crafting.ts): its name, and the tools it has. */
export interface BenchDef {
  name: string;
  tools: string[];
}

export const BENCHES: Record<string, BenchDef> = {
  carpenter: { name: "a carpenter's bench", tools: ['saw', 'drawknife', 'chisel', 'axe', 'knife'] },
  loom: { name: 'a loom', tools: ['spindle', 'carding_combs', 'shears', 'sewing_kit'] },
  mason: { name: "a mason's banker", tools: ['chisel', 'hammer', 'wedges', 'pick'] },
  artificer: { name: "an artificer's bench", tools: [] },
  // The forge and the jeweller's bench (crafting.md, Mining for metals and gems): smelting ore, cutting gems.
  forge: { name: "a smith's forge", tools: ['hammer'] },
  jeweller: { name: "a jeweller's bench", tools: [] },
  // The alchemist's bench (docs/design/alchemy.md, Stage A2): all the apparatus, fine; brewing at it is the brewing window's.
  // Millstones of one's own (docs/design/homestead.md, H4).
  mill: { name: 'the millstones', tools: ['quern'] },
  // The household's works (docs/design/homestead.md, H6), and its wheel.
  oven: { name: 'an oven', tools: [] },
  kiln: { name: 'a kiln', tools: [] },
  furnace: { name: 'a furnace', tools: [] },
  wheel: { name: 'a spinning wheel', tools: ['spindle'] },
  alchemist: { name: "an alchemist's bench", tools: ['mortar', 'alembic', 'retort', 'calcinator'] },
};

/** Benches of one's own whose tools are part of them (millstones): the rest are bare benches. */
const BUILT_IN = new Set(['mill', 'wheel']);
/** Benches that are nobody's to hire: only of one's own. */
export const OWN_ONLY = new Set(['mill', 'wheel', 'oven', 'kiln', 'furnace']);

/** What is at hand for the work. */
export interface Stock {
  /** Everything at hand, carried or beside. */
  items(): Item[];
  /** Benches at hand (hired, here). */
  benches: string[];
  /** Benches of one's own beside (a homestead's: game/home/home-pieces.ts): the place for the work, but no tools with them. */
  own?: string[];
  water: boolean;
  fire: boolean;
}

// ---- The registry --------------------------------------------------------------------------------

export const RECIPES: Recipe[] = [];
export const RECIPE = new Map<string, Recipe>();

const FIELDS = new Set(['id', 'name', 'craft', 'skill', 'dc', 'minutes', 'inputs', 'tools', 'bench', 'or', 'helps', 'place', 'outputs', 'level', 'simple', 'decorate', 'setting', 'engrave', 'about']);

/** What is wrong with one recipe as read from a file (empty when it is sound). Items must be registered first. */
export function checkRecipe(o: unknown): string[] {
  const bad: string[] = [];
  if (!o || typeof o !== 'object' || Array.isArray(o)) return ['not an object'];
  const r = o as Record<string, unknown>;
  for (const k of Object.keys(r)) if (!FIELDS.has(k)) bad.push(`unknown field "${k}"`);
  if (typeof r.id !== 'string' || !/^[a-z0-9_]+$/.test(r.id)) bad.push('id must be lower case letters, digits and _');
  for (const k of ['name', 'craft']) if (typeof r[k] !== 'string' || !r[k]) bad.push(`${k} is needed`);
  if (typeof r.skill !== 'string' || !SKILL.has(r.skill)) bad.push('skill must be a skill id');
  for (const k of ['dc', 'minutes']) if (typeof r[k] !== 'number' || !Number.isFinite(r[k]) || (r[k] as number) < 0) bad.push(`${k} must be a number of at least 0`);
  const isItem = (v: unknown) => typeof v === 'string' && ITEM.has(v);
  const needs = (k: string, list: unknown) => {
    if (!Array.isArray(list)) return void bad.push(`${k} must be a list`);
    list.forEach((n, i) => {
      if (!n || typeof n !== 'object') return void bad.push(`${k}[${i}] must be an object`);
      const x = n as Record<string, unknown>;
      if (x.item !== undefined && !isItem(x.item)) bad.push(`${k}[${i}].item "${String(x.item)}" is not an item`);
      if (x.any !== undefined && (!Array.isArray(x.any) || !x.any.length || !x.any.every(isItem))) bad.push(`${k}[${i}].any must list items`);
      if (x.match !== undefined) {
        let re: RegExp | null = null;
        try {
          re = new RegExp(String(x.match));
        } catch {
          bad.push(`${k}[${i}].match is not a pattern`);
        }
        if (re && !ITEMS.some((d) => re!.test(d.id))) bad.push(`${k}[${i}].match "${String(x.match)}" matches no item`);
        if (typeof x.name !== 'string' || !x.name) bad.push(`${k}[${i}] with a match needs a name`);
      }
      if (x.stuff !== undefined && (!Array.isArray(x.stuff) || !x.stuff.every((v) => typeof v === 'string'))) bad.push(`${k}[${i}].stuff must list stuffs`);
      if (x.ing !== undefined && (typeof x.ing !== 'string' || typeof x.name !== 'string')) bad.push(`${k}[${i}].ing must be an ingredient's id, with a name`);
      if (x.item === undefined && x.any === undefined && x.match === undefined) bad.push(`${k}[${i}] needs an item, any or a match`);
      if (x.qty !== undefined && (!Number.isInteger(x.qty) || (x.qty as number) < 1)) bad.push(`${k}[${i}].qty must be a whole number of at least 1`);
    });
  };
  needs('inputs', r.inputs);
  if (r.tools !== undefined) {
    if (!Array.isArray(r.tools)) bad.push('tools must be a list');
    else r.tools.forEach((t, i) => {
      const x = t as Record<string, unknown>;
      if (!x || !Array.isArray(x.any) || !x.any.length || !x.any.every(isItem)) bad.push(`tools[${i}].any must list items`);
      if (x?.makeshift !== undefined && (!Array.isArray(x.makeshift) || !x.makeshift.every(isItem))) bad.push(`tools[${i}].makeshift must list items`);
    });
  }
  if (r.bench !== undefined && !(String(r.bench) in BENCHES)) bad.push(`bench must be one of ${Object.keys(BENCHES).join(', ')}`);
  if (r.or !== undefined && (!Array.isArray(r.or) || !r.or.every((b) => String(b) in BENCHES))) bad.push(`or must list benches (${Object.keys(BENCHES).join(', ')})`);
  if (r.helps !== undefined && (!Array.isArray(r.helps) || !r.helps.every((b) => String(b) in BENCHES))) bad.push(`helps must list benches (${Object.keys(BENCHES).join(', ')})`);
  if (r.place !== undefined && r.place !== 'water' && r.place !== 'fire') bad.push('place must be water or fire');
  if (!Array.isArray(r.outputs) || (!r.outputs.length && !r.decorate && !r.setting)) bad.push('outputs must list what it gives');
  else r.outputs.forEach((n, i) => {
    const x = n as Record<string, unknown>;
    if (!x || !isItem(x.item)) bad.push(`outputs[${i}].item must be an item`);
    for (const k of ['qty', 'fine', 'perKg', 'kgShare', 'kg']) if (x?.[k] !== undefined && (typeof x[k] !== 'number' || (x[k] as number) <= 0)) bad.push(`outputs[${i}].${k} must be a number above 0`);
    if (x?.stuff !== undefined && !(String(x.stuff) in STUFF)) bad.push(`outputs[${i}].stuff "${String(x.stuff)}" is not a stuff`);
    if (x?.haft !== undefined && typeof x.haft !== 'boolean') bad.push(`outputs[${i}].haft must be true or false`);
  });
  if (r.level !== undefined && (typeof r.level !== 'number' || r.level < 0)) bad.push('level must be a number of at least 0');
  for (const k of ['simple', 'decorate', 'setting', 'engrave']) if (r[k] !== undefined && typeof r[k] !== 'boolean') bad.push(`${k} must be true or false`);
  return bad;
}

/** Registers a file's recipes (the game's own, or a mod's): a sound one is added, or replaces the one of its id. */
export function registerRecipes(list: unknown, source: string): string[] {
  const errors: string[] = [];
  if (!Array.isArray(list)) return [`${source}: "recipes" must be a list`];
  list.forEach((o, i) => {
    const bad = checkRecipe(o);
    const id = (o as { id?: unknown })?.id;
    if (bad.length) return void errors.push(`${source}: recipe ${typeof id === 'string' ? `"${id}"` : i + 1}: ${bad.join('; ')}`);
    const r = o as Recipe;
    const old = RECIPE.get(r.id);
    if (old) RECIPES[RECIPES.indexOf(old)] = r;
    else RECIPES.push(r);
    RECIPE.set(r.id, r);
  });
  return errors;
}

const faults = [...registerRecipes(wood.recipes, 'wood.json'), ...registerRecipes(fibre.recipes, 'fibre.json'), ...registerRecipes(stone.recipes, 'stone.json'), ...registerRecipes(hides.recipes, 'hides.json'), ...registerRecipes(gear.recipes, 'gear.json'), ...registerRecipes(metal.recipes, 'metal.json'), ...registerRecipes(forge.recipes, 'forge.json'), ...registerRecipes(jewellery.recipes, 'jewellery.json'), ...registerRecipes(cropRecipes(), 'the crops'), ...registerRecipes(cooking.recipes, 'cooking.json')];
if (faults.length) throw new Error(`The recipe data has faults:\n${faults.join('\n')}`);

// ---- At hand -------------------------------------------------------------------------------------

const ids = (n: Need): string[] => (n.item ? [n.item] : n.any ?? (n.match ? matching(n.match) : []));
const MATCHED = new Map<string, string[]>();
/** The items a pattern matches (kept once worked out). */
function matching(p: string): string[] {
  let m = MATCHED.get(p);
  if (!m) MATCHED.set(p, (m = ITEMS.filter((d) => new RegExp(p).test(d.id)).map((d) => d.id)));
  return m;
}
/** Whether a thing will do for an input. */
const fits = (n: Need, it: Item): boolean => ids(n).includes(it.def) && (!n.stuff || (!!it.stuff && n.stuff.includes(it.stuff))) && (!n.ing || it.ing === n.ing);

/** An item's name with "a" or "an", or so many of it. */
function counted(id: string, q: number): string {
  const d = ITEM.get(id)!;
  if (q > 1) return `${q} ${d.plural ?? `${d.name}s`}`;
  return d.plural === d.name ? d.name : `${/^[aeiou]/i.test(d.name) ? 'an' : 'a'} ${d.name}`;
}

/** An input said ("2 planks", "a staff or a pole"). */
export const needWords = (n: Need): string => {
  const q = n.qty ?? 1;
  const of = n.stuff ? ` of ${n.stuff.map(stuffWord).join(' or ')}` : '';
  if (n.match || (n.ing && n.name)) return `${q > 1 ? `${q} ${n.plural ?? `${n.name}s`}` : n.name}${of}`;
  return `${ids(n).map((id) => counted(id, q)).join(' or ')}${of}`;
};
const worse = (a: Quality, b: Quality): Quality => (QUALITIES.indexOf(a) < QUALITIES.indexOf(b) ? a : b);

/** The things at hand that would go to each input, or why there are not enough. */
export function inputsFor(r: Recipe, stock: Item[]): { picks: { it: Item; n: number }[][]; why: string | null } {
  const used = new Map<string, number>();
  const picks: { it: Item; n: number }[][] = [];
  for (const need of r.inputs) {
    let want = need.qty ?? 1;
    const take: { it: Item; n: number }[] = [];
    for (const it of stock) {
      if (want <= 0) break;
      if (!fits(need, it) || it.decorated) continue;
      const free = it.qty - (used.get(it.uid) ?? 0);
      if (free <= 0) continue;
      const n = Math.min(free, want);
      take.push({ it, n });
      used.set(it.uid, (used.get(it.uid) ?? 0) + n);
      want -= n;
    }
    if (want > 0) return { picks, why: `You need ${needWords(need)}.` };
    picks.push(take);
  }
  return { picks, why: null };
}

/** The tool used for each need: the best at hand (a bench's own first), whether makeshift, and why none. */
export function toolsFor(r: Recipe, stock: Item[], benches: string[]): { tools: { id: string; item?: Item; makeshift: boolean }[]; why: string | null } {
  const out: { id: string; item?: Item; makeshift: boolean }[] = [];
  const benchTools = new Set(benches.flatMap((b) => BENCHES[b]?.tools ?? []));
  for (const t of r.tools ?? []) {
    const byBench = t.any.find((id) => benchTools.has(id));
    if (byBench) {
      out.push({ id: byBench, makeshift: false });
      continue;
    }
    const best = (list: string[]) => {
      for (const id of list) {
        const it = stock.filter((i) => i.def === id).sort((a, b) => QUALITIES.indexOf(b.quality) - QUALITIES.indexOf(a.quality))[0];
        if (it) return it;
      }
      return undefined;
    };
    const proper = best(t.any);
    if (proper) {
      out.push({ id: proper.def, item: proper, makeshift: false });
      continue;
    }
    const rough = best(t.makeshift ?? []);
    if (rough) {
      out.push({ id: rough.def, item: rough, makeshift: true });
      continue;
    }
    const list = [...t.any, ...(t.makeshift ?? [])].map((id) => counted(id, 1));
    return { tools: out, why: `You need ${list.length > 1 ? `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}` : list[0]}.` };
  }
  return { tools: out, why: null };
}

/** Whether a recipe's skill is high enough to show it (a taught one must be learnt as well: rules/teaching.ts, knowsRecipe). */
export function knows(a: Actor, r: Recipe): boolean {
  return (a.get(Skills)?.effective(r.skill) ?? 0) >= (r.level ?? 0);
}

/** How the work would go: why it cannot be done, the chance, the time, the tools and what helps. */
export interface Plan {
  r: Recipe;
  why: string | null;
  chance: number;
  seconds: number;
  mods: Mod[];
  makeshift: boolean;
  bench: string | null;
  tools: { id: string; item?: Item; makeshift: boolean }[];
  picks: { it: Item; n: number }[][];
  /** For decoration: the thing carved. */
  target?: Item;
}

export function plan(a: Actor, r: Recipe, stock: Stock, target?: Item): Plan {
  const items = stock.items();
  // A stone more for a piece already set: of the same kind (crafting.md, Jewellery).
  const ins = inputsFor(r.setting && target?.set ? { ...r, inputs: r.inputs.map((n) => ({ ...n, stuff: [target.set!.stuff] })) } : r, items);
  const tl = toolsFor(r, items, [...stock.benches, ...(stock.own ?? []).filter((b) => BUILT_IN.has(b))]);
  const places = [...stock.benches, ...(stock.own ?? [])];
  const bench = r.bench ? [r.bench, ...(r.or ?? [])].find((b) => places.includes(b)) : undefined, benchHere = !!bench;
  const help = (r.helps ?? []).find((b) => places.includes(b)) ?? (bench ?? null);
  const makeshift = tl.tools.some((t) => t.makeshift);
  const mods: Mod[] = [];
  if (makeshift) mods.push({ why: 'makeshift tools', value: -10 });
  if (help) mods.push({ why: `at ${BENCHES[help].name}`, value: 10 });
  const fineTool = tl.tools.some((t) => t.item && (t.item.quality === 'fine' || t.item.quality === 'masterwork'));
  const poorTool = tl.tools.some((t) => t.item?.quality === 'poor');
  if (fineTool) mods.push({ why: 'fine tools', value: 5 });
  if (poorTool) mods.push({ why: 'poor tools', value: -5 });
  // The metal worked (crafting.md, The metals): tin and copper easy, steel hard, mithril for a master only.
  const metal = ins.picks.flat().map((x) => (x.it.stuff ? STUFF[x.it.stuff] : undefined)).find((s) => s?.kind === 'metal');
  if (metal?.work) mods.push({ why: `working ${metal.word}`, value: metal.work });
  const lacks = metal?.master && (a.get(Skills)?.effective(r.skill) ?? 0) < metal.master ? `Only a master works ${metal.word}: you need ${skillName(r.skill)} ${metal.master}.` : null;
  const why = (r.decorate && !target ? 'Choose a thing to decorate.' : null)
    ?? (r.setting && !target ? 'Choose a piece of jewellery to set the stone in.' : null)
    ?? (r.setting && target && !settable(target) ? `The ${itemName(target)} cannot take ${target.set ? 'another' : 'a'} stone.` : null)
    ?? (r.engrave && target && !engravable(target) ? `The ${itemName(target)} cannot be engraved.` : null)
    ?? (r.bench && !benchHere ? `It is done at ${[r.bench, ...(r.or ?? [])].map((b) => BENCHES[b].name).join(' or ')}: ${OWN_ONLY.has(r.bench) ? 'build one at a homestead of your own' : 'hire one at a workshop, or build your own at a homestead'}.` : null)
    ?? ins.why ?? lacks ?? tl.why
    ?? (r.place === 'water' && !stock.water ? 'It needs water: work beside a stream, a well or a lake, or carry a full waterskin.' : null)
    ?? (r.place === 'fire' && !stock.fire ? 'It needs a fire beside you.' : null);
  const { chance } = chanceFor(a, r.skill, { difficulty: r.dc, mods });
  const seconds = Math.round(r.minutes * 60 * (makeshift ? 1.5 : 1) * (help ? 0.75 : 1) * (fineTool ? 0.9 : 1));
  return { r, why, chance, seconds, mods, makeshift, bench: help, tools: tl.tools, picks: ins.picks, ...(target ? { target } : {}) };
}

/** The things a recipe uses, said ("a log and a spool of thread"). */
export function inputWords(r: Recipe): string {
  return r.inputs.map(needWords).join(', ');
}

/** What a recipe gives, said. */
export function outputWords(r: Recipe): string {
  if (r.decorate) return 'the thing, carved';
  return r.outputs.map((o) => {
    const d = ITEM.get(o.item)!;
    if (o.perKg) return `${d.plural ?? `${d.name}s`} (by its weight)`;
    const q = o.qty ?? 1;
    return q > 1 ? `${q} ${d.plural ?? `${d.name}s`}` : d.name;
  }).join(', ');
}

// ---- The work ------------------------------------------------------------------------------------

/** What one piece of work came to. */
export interface Made {
  grade: Grade;
  /** What was made (to be put away by the caller). */
  items: Item[];
  /** What was used up, by uid and how many (taken by the caller from where each lies). */
  used: { it: Item; n: number }[];
  text: string;
  quality: Quality | null;
}

const MADE_WORD: Record<Quality, string> = { poor: 'a poor', common: 'a', fine: 'a fine', masterwork: 'a masterly' };

/**
 * Does the work once (the time is the caller's to spend first): rolls the skill, and says what is
 * made and what is used up. Nothing is moved: the caller takes the used things from where they lie
 * and puts the made ones away.
 */
export function make(a: Actor, p: Plan, now: number): Made {
  const r = p.r;
  const res = check(a, r.skill, { difficulty: r.dc, now, mods: p.mods });
  const all = p.picks.flat();
  const first = p.picks[0]?.[0]?.it;
  const capped = p.makeshift || all.some((x) => x.it.quality === 'poor');
  const master = (a.get(Skills)?.effective(r.skill) ?? 0) >= 60 && !p.makeshift;
  let quality: Quality | null = ({ fumble: null, fail: r.simple ? 'poor' : null, near: 'poor', success: 'common', fine: master ? 'masterwork' : 'fine' } as Record<Grade, Quality | null>)[res.grade];
  if (quality && capped) quality = worse(quality, 'common');
  const maker = a.get(Identity)?.name;

  if (r.decorate) {
    const t = p.target!;
    const level = ({ fumble: 0, fail: 0, near: 1, success: 2, fine: 3 } as Record<Grade, number>)[res.grade];
    const tool = r.engrave ? 'graver' : 'blade', cut = r.engrave ? 'engrave' : 'carve';
    if (res.grade === 'fumble') return { grade: res.grade, items: [], used: [], quality: null, text: `Your ${tool} slips, and the ${itemName(t)} is spoilt by a deep ${r.engrave ? 'scratch' : 'gouge'}.` };
    if (!level) return { grade: res.grade, items: [], used: [], quality: null, text: `You work at the ${itemName(t)}, but the pattern will not come right, and you leave it plain.` };
    return { grade: res.grade, items: [], used: [], quality: t.quality, text: `You ${cut} ${level === 3 ? 'a fine pattern' : level === 2 ? 'a pattern' : 'a rough pattern'} into the ${itemName(t)}.` };
  }

  if (r.setting) {
    // A gemstone set in a piece (crafting.md, Jewellery): a fumble cracks the stone; a failure keeps it, unset.
    const t = p.target!, gem = all[0]?.it;
    const gw = gem ? itemName({ ...gem, qty: 1 }) : 'the stone';
    if (res.grade === 'fumble') return { grade: res.grade, items: [], used: all, quality: null, text: `The ${gw} cracks under the pusher as you close the setting, and is spoilt.` };
    if (res.grade === 'fail') return { grade: res.grade, items: [], used: [], quality: null, text: `The ${gw} will not sit true in the ${itemName(t)}; you take it out again.` };
    return { grade: res.grade, items: [], used: all, quality: t.quality, text: `You set the ${gw} in the ${itemName(t)}${res.grade === 'fine' ? ', closing the setting so neatly it hardly shows' : res.grade === 'near' ? ', a little crookedly' : ''}.` };
  }

  if (!quality) {
    // A fumble wastes all of it; a failure the first input only.
    const used = res.grade === 'fumble' ? all : p.picks[0] ?? [];
    const what = used.map((x) => itemName({ ...x.it, qty: x.n })).join(', ');
    return { grade: res.grade, items: [], used, quality: null, text: res.grade === 'fumble' ? `It goes badly wrong, and ${what} ${used.length > 1 || (used[0]?.n ?? 1) > 1 ? 'are' : 'is'} spoilt.` : `It will not come right: ${what} ${used.length > 1 || (used[0]?.n ?? 1) > 1 ? 'are' : 'is'} wasted.` };
  }
  const kg = first ? ownWeight({ ...first, qty: 1 }) : 0;
  const items: Item[] = [];
  for (const o of r.outputs) {
    const n = o.perKg ? Math.max(1, Math.round(kg / o.perKg)) : res.grade === 'fine' && o.fine ? o.fine : o.qty ?? 1;
    const d = ITEM.get(o.item)!;
    const kindOf = (x: { it: Item }) => (x.it.stuff ? STUFF[x.it.stuff]?.kind : undefined);
    const haft = o.haft ? all.find((x) => kindOf(x) === 'wood')?.it.stuff : undefined;
    const stuff = o.stuff ?? (o.haft ? all.find((x) => kindOf(x) === 'metal')?.it.stuff : o.plain ? undefined : all.find((x) => x.it.stuff)?.it.stuff);
    // Each made thing on its own where it does not stack.
    const stack = d.stack ?? 1;
    for (let left = n; left > 0; left -= stack) {
      // A gemstone's quality is the cutting's, a step better for a precious stone and worse for rock crystal (crafting.md, Mining).
      const shift = o.item === 'gem' && stuff ? STUFF[stuff]?.grade ?? 0 : 0;
      const q = shift ? QUALITIES[Math.max(0, Math.min(QUALITIES.length - 1, QUALITIES.indexOf(quality) + shift))] : quality;
      const it = makeItem(o.item, { qty: Math.min(stack, left), quality: q, ...(stuff ? { stuff } : {}), ...(o.kgShare && kg ? { kg: Math.round(kg * o.kgShare) } : o.kg ? { kg: o.kg } : {}) });
      if (haft) it.haft = haft;
      // Goods too: the guilds' work asks for things of the wanderer's own making (docs/design/factions.md, Stage F3).
      if (maker) it.maker = maker;
      items.push(it);
    }
  }
  // Like things told together ("6 oak rings", not "an oak ring, an oak ring...").
  const told = new Map<string, { it: Item; n: number }>();
  for (const i of items) {
    const k = itemName({ ...i, qty: 1 }, true), t = told.get(k);
    if (t) t.n += i.qty;
    else told.set(k, { it: i, n: i.qty });
  }
  const got = [...told.values()].map(({ it, n }) => (n > 1 ? itemName({ ...it, qty: n }) : itemName(it, true))).join(', ');
  const lead = items.length === 1 && items[0].qty === 1 && defOf(items[0]).kind !== 'goods' ? `You make ${`${MADE_WORD[quality]} ${itemName(items[0])}`.replace(/^a ([aeiou])/i, 'an $1')}.` : `You get ${got}${quality === 'poor' ? ', poorly made' : quality === 'fine' ? ', finely made' : quality === 'masterwork' ? ', a master\'s work' : ''}.`;
  return { grade: res.grade, items, used: all, quality, text: lead };
}

/**
 * How many stones each piece of jewellery holds (crafting.md, Jewellery): a ring one, a pair of
 * earrings two, a bracelet or a brooch three, a circlet five. A necklace's one is its pendant.
 */
export const STONES: Record<string, number> = { ring: 1, signet_ring: 1, earrings: 2, necklace: 1, amulet: 1, anklet: 2, bracelet: 3, brooch: 3, torc: 2, circlet: 5 };

/** Whether a piece of jewellery can take a (or another) gemstone: of metal (or bought, of no stuff told), with room for one more. */
export function settable(it: Item): boolean {
  const d = defOf(it);
  return d.kind === 'jewellery' && (it.set?.n ?? (it.set ? 1 : 0)) < (STONES[it.def] ?? 0) && (!it.stuff || STUFF[it.stuff]?.kind === 'metal');
}

/** Whether a thing can be engraved: a piece of metal jewellery, or a smith's weapon or armour, not decorated yet. */
export function engravable(it: Item): boolean {
  const d = defOf(it);
  if (it.decorated) return false;
  if (d.kind === 'jewellery') return it.def !== 'prayer_beads' && (!it.stuff || STUFF[it.stuff]?.kind === 'metal');
  return (d.kind === 'weapon' || d.kind === 'armour') && d.mend?.skill === 'smithing';
}

/** The crafts, in the window's order, and their headings. */
export const CRAFT_NAMES: Record<string, string> = {
  wood: 'Woodwork', bows: 'Bows and arrows', stone: 'Stonework', knapping: 'Knapping', hides: 'Hides and leather', fibre: 'Fibre and cloth',
  gear: 'Cord and camp gear', boats: 'Rafts and boats', burning: 'Charcoal and lime', decoration: 'Decoration', metal: 'Smelting', forge: 'Forging', bronze: 'Bronze casting', jewellery: 'Jewellery',
  pottery: 'Bricks and pottery', cooking: 'Threshing, milling and cooking',
};

/** The skill's name, for the window. */
export const skillName = (id: string): string => SKILL.get(id)?.name ?? id;
