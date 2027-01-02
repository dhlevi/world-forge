/**
 * The rules of magic (docs/design/magic.md, stage M1): the parts as data, and what a spell made of
 * them is: its properties, its school, its complexity, its cost, its chance, and whether it can be
 * cast. Casting and its effects in the world are game/magic/magic.ts.
 *
 * - **The parts** are data (`src/data/magic/parts.json`, described by `magic.schema.json`):
 *   sixteen elements with their properties (Water in three forms), eight effects, the emits, the
 *   durations, the components, the named compounds of two elements, and the nine schools with the
 *   spells a mage of each begins with. A mod may add or replace any of them (app/mods.ts).
 * - **A spell** is an effect, one or two elements (Water with its form), an emit, a duration, the
 *   components it is cast with, and a power from 1 to 10.
 * - **Its school** follows from what it does (the schools table of magic.md): wards and undoing are
 *   Abjuration, sensing Divination, the mind bound, altered or harmed Enchantment, light, sound or dark
 *   altered Illusion, death and curses Necromancy, life made whole Restoration, space Conjuration,
 *   time and force Transmutation, harm and the energies Evocation, matter made Conjuration.
 * - **Complexity** is the sum of the parts' weights and the power; it must be within the school's
 *   skill (four, and one for each three points of the skill). **The chance** is the school's skill
 *   against three times the complexity, helped by casting with all the components, hindered by
 *   gloves at the hand signs and by dropping words or signs. **The cost** comes from the mental
 *   burst pool (half from the physical one for the forceful elements), less with ingredients.
 * - **Ingredients** (docs/design/alchemy.md, Stage A4a): a spell cast with ingredients wants, for
 *   each of its elements, an ingredient of alchemy carrying one of the element's affinities (fire:
 *   warming or courage). A strong match (4 or more) costs a third less and casts a step stronger; a
 *   fair one (2 or more) a third less; a weak one, or a use of the old pouch of reagents (which
 *   serves any element), a sixth less; none, no less. What is cast over is used up, a wrong guess too.
 *
 * Proposed numbers, to tune in play.
 */
import { an } from '../util';
import { curseInfo, LIFTS, termsFault, termsWeight, WHEN_WORDS } from './cursing';
import { TRAITS } from '../actors/data/traits';
import { CANTRIPS } from './cantrips';
import { conditionFault, conditionWeight, ENDS_WORDS, TRIGGER_WORDS } from './conditions';
import { namedUse } from './sigils';
import { formFault, MIST } from './shapes';
import type { Actor } from '../actors/actor';
import { chanceFor, type Mod } from '../actors/checks';
import { Alchemy, Magic, Skills, Traits, type SpellData } from '../actors/components';
import { itemName, type Item } from '../actors/items/item';
import { DRIED_SHARE, INGREDIENT, INGREDIENT_OF_DEF, type Ingredient } from './alchemy';
import { Health } from '../actors/health';
import { Inventory } from '../actors/items/inventory';
import { SKILL } from '../actors/data/skills';
import parts from '../data/magic/parts.json';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';

export interface ElementForm {
  id: string;
  name: string;
  adj?: string;
  props: string[];
}
export interface ElementDef {
  id: string;
  name: string;
  /** As it is said before a noun in a spell's name ("burning"). */
  adj: string;
  props: string[];
  w: number;
  /** The pool it draws on: the mind's, or the body's as well (the forceful elements). */
  pool: 'mind' | 'body';
  /** The Intelligence it asks (the hardest elements). */
  int?: number;
  forms?: ElementForm[];
  /** Alchemy's effects that answer it in an ingredient (Stage A4a; a mod's own, else `AFFINITY`). */
  affinity?: string[];
  about?: string;
}
export interface EffectDef {
  id: string;
  name: string;
  w: number;
  /** The noun in a spell's name ("Bolt"). */
  noun: string;
  about?: string;
}
export interface EmitDef {
  id: string;
  name: string;
  w: number;
  kind: string;
  /** Tiles it reaches, and the radius of its area. */
  reach: number;
  area: number;
  /** The stage that brings it (1: now; 3: imbuing; 4: placed). */
  stage: number;
  about?: string;
}
export interface DurationDef {
  id: string;
  name: string;
  w: number;
  /** Seconds it lasts: 0 instant, -1 held, -2 lasting. */
  seconds: number;
  stage: number;
}
export interface ComponentDef {
  id: string;
  name: string;
  needs: 'voice' | 'hands' | 'item';
  item?: string;
  about?: string;
}
export interface CompoundDef {
  id: string;
  name: string;
  /** The two elements, an element's form after a colon ("water:frozen"). */
  of: [string, string];
  props: string[];
  w: number;
  about?: string;
}
export interface SchoolDef {
  id: string;
  name: string;
  about?: string;
  /** The spells a mage of the school begins with, by the rank they come at. */
  spells: (SpellData & { rank: number })[];
  /** The parts its teachers teach (docs/design/magic.md, Stage M2). */
  teaches?: { elements: string[]; effects: string[]; emits: string[]; focuses?: string[] };
}

/**
 * A focus (docs/design/magic.md, Stage M6): what on the target a spell works on (the hair, the face,
 * the body's sex...), for the effects and elements it serves; its weight is added to the complexity;
 * some have a direction (grow or shed).
 */
export interface FocusDef {
  id: string;
  name: string;
  effects: string[];
  elements: string[];
  w: number;
  dirs?: string[];
  about?: string;
}

export const PROPS: string[] = [];
export const ELEMENTS: ElementDef[] = [];
export const EFFECTS: EffectDef[] = [];
export const EMITS: EmitDef[] = [];
export const DURATIONS: DurationDef[] = [];
export const COMPONENTS: ComponentDef[] = [];
export const COMPOUNDS: CompoundDef[] = [];
export const SCHOOLS: SchoolDef[] = [];
export const FOCUSES: FocusDef[] = [];

const byId = <T extends { id: string }>(list: T[], id: string): T | undefined => list.find((x) => x.id === id);
export const element = (id: string) => byId(ELEMENTS, id);
export const effect = (id: string) => byId(EFFECTS, id);
export const emit = (id: string) => byId(EMITS, id);
export const duration = (id: string) => byId(DURATIONS, id);
export const component = (id: string) => byId(COMPONENTS, id);
export const school = (id: string) => byId(SCHOOLS, id);
export const focus = (id: string) => byId(FOCUSES, id);

// ---- The registry --------------------------------------------------------------------------------

type PartsFile = Partial<{ properties: string[]; elements: ElementDef[]; effects: EffectDef[]; emits: EmitDef[]; durations: DurationDef[]; components: ComponentDef[]; compounds: CompoundDef[]; focuses: FocusDef[]; schools: SchoolDef[] }>;

/** Adds or replaces each by its id. */
function merge<T extends { id: string }>(into: T[], list: T[] | undefined): void {
  for (const x of list ?? []) {
    const i = into.findIndex((y) => y.id === x.id);
    if (i >= 0) into[i] = x;
    else into.push(x);
  }
}

/** What is wrong with the parts as they stand (empty when they are sound). */
export function checkParts(): string[] {
  const bad: string[] = [];
  const isNum = (v: unknown, min = 0) => typeof v === 'number' && Number.isFinite(v) && v >= min;
  for (const e of ELEMENTS) {
    if (!e.props?.length || !e.props.every((p) => PROPS.includes(p))) bad.push(`element "${e.id}": props must list properties`);
    if (!isNum(e.w)) bad.push(`element "${e.id}": w must be a number`);
    if (e.pool !== 'mind' && e.pool !== 'body') bad.push(`element "${e.id}": pool must be mind or body`);
    for (const f of e.forms ?? []) if (!f.props.every((p) => PROPS.includes(p))) bad.push(`element "${e.id}" form "${f.id}": props must list properties`);
  }
  for (const x of [...EFFECTS, ...EMITS, ...DURATIONS]) if (!isNum(x.w)) bad.push(`"${x.id}": w must be a number`);
  for (const c of COMPOUNDS) {
    for (const of of c.of) if (!element(of.split(':')[0])) bad.push(`compound "${c.id}": no element "${of}"`);
    if (!c.props.every((p) => PROPS.includes(p))) bad.push(`compound "${c.id}": props must list properties`);
  }
  for (const s of SCHOOLS) {
    if (!SKILL.has(`spell.${s.id}`)) bad.push(`school "${s.id}": no skill spell.${s.id}`);
    for (const id of s.teaches?.elements ?? []) if (!element(id)) bad.push(`school "${s.id}": teaches no element "${id}"`);
    for (const id of s.teaches?.effects ?? []) if (!effect(id)) bad.push(`school "${s.id}": teaches no effect "${id}"`);
    for (const id of s.teaches?.emits ?? []) if (!emit(id)) bad.push(`school "${s.id}": teaches no emit "${id}"`);
    for (const id of s.teaches?.focuses ?? []) if (!focus(id)) bad.push(`school "${s.id}": teaches no focus "${id}"`);
    for (const sp of s.spells) {
      const why = spellFault(sp);
      if (why) bad.push(`school "${s.id}" spell "${sp.name}": ${why}`);
      else if (schoolOf(sp) !== s.id) bad.push(`school "${s.id}" spell "${sp.name}": it is ${schoolOf(sp)}'s`);
    }
  }
  return bad;
}

/** Registers a file of parts (the game's own, or a mod's); returns what is wrong. */
export function registerMagic(file: unknown, source: string): string[] {
  if (!file || typeof file !== 'object') return [`${source}: not an object`];
  const f = file as PartsFile;
  for (const p of f.properties ?? []) if (!PROPS.includes(p)) PROPS.push(p);
  merge(ELEMENTS, f.elements);
  merge(EFFECTS, f.effects);
  merge(EMITS, f.emits);
  merge(DURATIONS, f.durations);
  merge(COMPONENTS, f.components);
  merge(COMPOUNDS, f.compounds);
  merge(FOCUSES, f.focuses);
  merge(SCHOOLS, f.schools);
  return checkParts().map((x) => `${source}: ${x}`);
}

const faults = registerMagic(parts, 'parts.json');
if (faults.length) throw new Error(`The magic data has faults:\n${faults.join('\n')}`);

/**
 * The cantrips among the schools' first spells (Stage M11: rules/cantrips.ts): each in the school its
 * parts give it, at the rank its complexity asks (9 or less an apprentice's, 12 a journeyman's, more a
 * master's), unless the school has a first spell of the same parts already (Light: the Mote of Light).
 */
for (const c of CANTRIPS) {
  const bad = spellFault(c);
  if (bad) throw new Error(`The cantrip ${c.name}: ${bad}`);
  const sc = SCHOOLS.find((x) => x.id === schoolOf(c));
  if (!sc || sc.spells.some((x) => x.name === c.name || (x.effect === c.effect && x.emit === c.emit && x.elements.join() === c.elements.join() && x.focus === c.focus))) continue;
  const cx = complexity(c);
  sc.spells.push({ ...c, elements: [...c.elements], components: [...c.components], rank: cx <= 9 ? 0 : cx <= 12 ? 1 : 2 });
}

// ---- A spell -------------------------------------------------------------------------------------

/** What is wrong with a spell's parts (null: it is sound). */
export function spellFault(sp: SpellData): string | null {
  if (!effect(sp.effect)) return `no effect "${sp.effect}"`;
  if (!sp.elements.length || sp.elements.length > 3) return 'one to three elements';
  if (new Set(sp.elements).size !== sp.elements.length) return 'the same element twice';
  for (const e of sp.elements) if (!element(e)) return `no element "${e}"`;
  const water = sp.elements.map((e) => element(e)!).find((e) => e.forms);
  if (sp.form && !water?.forms?.some((f) => f.id === sp.form)) return `no form "${sp.form}"`;
  const m = emit(sp.emit), d = duration(sp.duration);
  if (!m) return `no emit "${sp.emit}"`;
  if (!d) return `no duration "${sp.duration}"`;
  if (m.kind === 'object') return `${m.name} is laid by imbuing, not cast`;
  if (m.kind === 'named' && !namedUse(sp)) return 'only a curse, a scrying and a calling go through a sigil';
  if (m.stage > 4) return `${m.name} comes with a later stage of magic`;
  if (d.stage > 4) return `${an(d.name)} spell comes with a later stage of magic`;
  // A focus (Stage M6): one that serves the spell's effect and one of its elements, in a direction it has.
  if (sp.focus) {
    const fc = focus(sp.focus);
    if (!fc) return `no focus "${sp.focus}"`;
    if (!fc.effects.includes(sp.effect) || !sp.elements.some((e) => fc.elements.includes(e))) return `${fc.name} is worked on by ${fc.effects.join(' or ')} with ${fc.elements.join(' or ')}`;
    if (fc.dirs ? !sp.dir || !fc.dirs.includes(sp.dir) : !!sp.dir) return fc.dirs ? `${fc.name} must be grown or shed` : `${fc.name} has no direction`;
  } else if (sp.dir) return 'only a focus has a direction';
  // A trait raised (Stage M13): only with the focus a trait, and one of the traits.
  if (sp.focus === 'trait' && sp.trait && !(TRAITS as readonly string[]).includes(sp.trait)) return `no trait "${sp.trait}"`;
  if (sp.trait && sp.focus !== 'trait') return 'only the focus a trait raises a trait';
  // Towards the caster (Stage M11): what pushes, pulls instead.
  if (sp.toward && !(towardable(sp))) return 'only Harm or Shape that pushes (force or wind), or Bind with Life (vines), can draw towards you';
  // A form taken (Stage M8): Life and Spirit, a form known, the power for it.
  const form = formFault(sp);
  if (form) return form;
  // Three elements join only as a named compound (Stage M5).
  if (sp.elements.length === 3 && !compoundOf(sp)) return 'three elements join only as a named compound (Firestorm, Tempest, Permafrost, Plague, Nightmare, Rift)';
  // Lasting: a placed spell, ice that does not melt, a servant raised from the dead.
  const comp = compoundOf(sp)?.id;
  // A golem (Stage M10: Bind with Earth or Force), and any spell with an ending (it lasts until its ending comes).
  // Stage M15: a calling, a circle and stone (by their focus), a grove (Protect with Life over an area) and earth moved (Shape with Earth over an area).
  const area = ['ground', 'ball', 'burst', 'aura', 'aerial'].includes(m.kind);
  const lastingOk = m.kind === 'placed' || (sp.effect === 'create' && comp === 'permafrost') || (sp.effect === 'bind' && sp.elements.some((e) => e === 'death' || e === 'earth' || e === 'telekinetic')) || sp.focus === 'sex' || sp.focus === 'limb' || sp.focus === 'form' || !!sp.ends
    || sp.focus === 'calling' || sp.focus === 'circle' || sp.focus === 'stone' || sp.focus === 'clone' || (area && sp.elements.length === 1 && ((sp.effect === 'protect' && sp.elements[0] === 'life') || (sp.effect === 'shape' && sp.elements[0] === 'earth')));
  const cond = conditionFault(sp, m.kind);
  if (cond) return cond;
  const terms = termsFault(sp, m.kind === 'placed', lastingOk);
  if (terms) return terms;
  if (!sp.components.length || !sp.components.every((c) => component(c))) return 'one component at least';
  if (!Number.isInteger(sp.power) || sp.power < 1 || sp.power > 10) return 'a power from 1 to 10';
  return null;
}

/** Whether a spell's pushing may be turned towards the caster (Stage M11): Harm or Shape with force or wind in it. */
export function towardable(sp: Pick<SpellData, 'effect' | 'elements' | 'form'>): boolean {
  const props = propsOf(sp as SpellData);
  // Grasping Vines (Stage M14): Bind with Life drags the struck to the caster's side.
  if (sp.effect === 'bind') return props.includes('living') && !props.includes('spiritual') && !props.includes('mental');
  if (sp.effect !== 'harm' && sp.effect !== 'shape') return false;
  return props.includes('forceful') || props.includes('airy');
}

/** The element's form a spell uses, if it has one. */
function formOf(e: ElementDef, sp: SpellData): ElementForm | undefined {
  return e.forms ? e.forms.find((f) => f.id === sp.form) ?? e.forms[0] : undefined;
}

/** The named compound of a two-element spell, if any. */
export function compoundOf(sp: SpellData): CompoundDef | undefined {
  if (sp.elements.length !== 2 && sp.elements.length !== 3) return undefined;
  const key = (id: string) => (element(id)?.forms ? `${id}:${sp.form ?? element(id)!.forms![0].id}` : id);
  const have = sp.elements.map(key);
  // A compound that names the form (a Blizzard of frozen water) before one that does not (a Storm).
  const fits = COMPOUNDS.filter((c) => c.of.length === sp.elements.length && c.of.every((o) => have.includes(o) || (!o.includes(':') && sp.elements.includes(o))));
  const formed = (c: CompoundDef) => c.of.filter((o) => o.includes(':')).length;
  return fits.sort((a, b) => formed(b) - formed(a))[0];
}

/** A spell's properties: its elements' (Water's by its form), and its compound's. */
export function propsOf(sp: SpellData): string[] {
  const out = new Set<string>();
  for (const id of sp.elements) {
    const e = element(id);
    if (!e) continue;
    for (const p of formOf(e, sp)?.props ?? e.props) out.add(p);
  }
  for (const p of compoundOf(sp)?.props ?? []) out.add(p);
  return [...out];
}

/** The school a spell belongs to, by what it does (magic.md, Schools). */
export function schoolOf(sp: SpellData): string {
  const el = new Set(sp.elements), fx = sp.effect;
  const comp = compoundOf(sp)?.id;
  // A form taken (Stage M8) is Transmutation's.
  if (sp.focus === 'form') return 'transmutation';
  // A Swarm conjured (Stage M11: Crawling Vermin) is Conjuration's, though it lives.
  if ((comp === 'swarm' || comp === 'thorns') && (fx === 'harm' || fx === 'create')) return 'conjuration';
  if (el.has('life') && ['create', 'alter', 'protect', 'unbind'].includes(fx) && !el.has('death')) return 'restoration';
  if (el.has('water') && sp.elements.length === 1 && fx === 'unbind') return 'restoration';
  if (fx === 'protect' || fx === 'unbind') return 'abjuration';
  if (fx === 'sense') return el.has('death') ? 'necromancy' : 'divination';
  if (el.has('death') || el.has('curse') || (el.has('life') && fx === 'harm')) return 'necromancy';
  if (el.has('mind') && (fx === 'bind' || fx === 'alter' || fx === 'harm')) return comp === 'illusion' ? 'illusion' : 'enchantment';
  if (comp === 'illusion' || ((el.has('light') || el.has('sound') || el.has('dark')) && fx === 'alter')) return 'illusion';
  if (el.has('space')) return 'conjuration';
  if (fx === 'bind') return 'conjuration';
  if (el.has('time') || (el.has('telekinetic') && fx !== 'harm') || fx === 'alter' || fx === 'shape') return 'transmutation';
  if (fx === 'create') return el.has('fire') || el.has('light') || el.has('sound') || el.has('dark') ? 'evocation' : 'conjuration';
  return 'evocation';
}

/** The skill a spell is cast with. */
export const schoolSkill = (sp: SpellData): string => `spell.${schoolOf(sp)}`;

/** How complex a spell is: its parts' weights, two elements' joining and compound, and its power. */
export function complexity(sp: SpellData): number {
  const els = sp.elements.reduce((t, id) => t + (element(id)?.w ?? 0), 0);
  const two = sp.elements.length === 2 ? 2 + (compoundOf(sp)?.w ?? 0) : sp.elements.length === 3 ? 4 + (compoundOf(sp)?.w ?? 0) : 0;
  return Math.max(1, (effect(sp.effect)?.w ?? 0) + els + two + (emit(sp.emit)?.w ?? 0) + (duration(sp.duration)?.w ?? 0) + sp.power + termsWeight(sp) + conditionWeight(sp) + (sp.focus ? focus(sp.focus)?.w ?? 0 : 0) + (sp.toward ? 1 : 0));
}

/** The most complex spell a skill in its school can hold. */
export const maxComplexity = (skill: number): number => 4 + Math.floor(skill / 3);

/**
 * What a spell costs to cast: from the mind's burst pool, and from the body's for the forceful
 * elements. `f` is what the ingredients take off (`spellReagents`); left out, a spell cast with
 * ingredients is reckoned at its best (a third less).
 */
export function costOf(sp: SpellData, f?: number): { mind: number; body: number } {
  const base = complexity(sp) * 3 * (sp.components.includes('ingredients') ? f ?? REAGENT_F.good : 1);
  const body = sp.elements.some((id) => element(id)?.pool === 'body');
  return body ? { mind: Math.round(base / 2), body: Math.round(base / 2) } : { mind: Math.round(base), body: 0 };
}

/** Seconds a casting takes. */
export const castSeconds = (sp: SpellData): number => Math.round((2 + complexity(sp) * 0.4) * 10) / 10;

/** What makes a casting easier or harder: the components cast with, gloves at the signs. */
export function castMods(a: Actor, sp: SpellData): Mod[] {
  const out: Mod[] = [];
  const has = (c: string) => sp.components.includes(c);
  if (has('verbal') && has('signs') && has('ingredients')) out.push({ why: 'words, signs and ingredients', value: 10 });
  else if (has('ingredients')) out.push({ why: 'ingredients', value: 5 });
  if (!has('verbal')) out.push({ why: 'cast without words', value: -10 });
  if (!has('signs')) out.push({ why: 'cast without signs', value: -10 });
  // The week of weakness after a wish (Stage M16).
  if (a.get(Magic)?.d.states.some((s) => s.kind === 'wishstrain')) out.push({ why: 'worn by a wish', value: -20 });
  const inv = a.get(Inventory);
  if (has('signs') && inv?.worn().some((i) => /gloves|gauntlets|mittens/.test(i.def))) out.push({ why: 'gloved hands', value: -10 });
  return out;
}

/** The chance of a casting now, and what moves it. */
export function castChance(a: Actor, sp: SpellData): { chance: number; mods: Mod[] } {
  const r = chanceFor(a, schoolSkill(sp), { difficulty: complexity(sp) * 3, mods: castMods(a, sp) });
  return { chance: r.chance, mods: r.mods };
}

/** Why a spell cannot be cast by this person now (null: it can); `picks`, the ingredients the caster chose. */
export function whyNotCast(a: Actor, sp: SpellData, picks: ReagentPicks = {}): string | null {
  const fault = spellFault(sp);
  if (fault) return `The spell is not sound: ${fault}.`;
  // A spell granted by a wish (Stage M16) is cast whatever its parts and difficulty.
  if (sp.wished) return null;
  const m = a.get(Magic);
  for (const id of sp.elements) if (!m?.knows('elements', id)) return `You do not know the element of ${element(id)?.name ?? id}.`;
  if (!m?.knows('effects', sp.effect)) return `You do not know how to ${effect(sp.effect)?.name.toLowerCase()} by magic.`;
  if (!m.knows('emits', sp.emit)) return `You do not know how to cast ${emit(sp.emit)?.name}.`;
  if (sp.focus && !m.knows('focuses', sp.focus)) return `You do not know how to work on ${focus(sp.focus)?.name ?? sp.focus} by magic.`;
  if (sp.shape && sp.shape !== MIST && !(m.d.forms ?? []).includes(sp.shape)) return 'You do not know that form well enough to take it: hunt, butcher, tame or study one first.';
  const skill = a.get(Skills)?.effective(schoolSkill(sp)) ?? 0;
  if (complexity(sp) > maxComplexity(skill)) return `It is beyond your ${school(schoolOf(sp))?.name} (complexity ${complexity(sp)}; you can hold ${maxComplexity(skill)}).`;
  const int = Math.max(0, ...sp.elements.map((id) => element(id)?.int ?? 0));
  if (int && (a.get(Traits)?.get('intelligence') ?? 0) < int) return `${sp.elements.map((id) => element(id)!.name).join(' and ')} asks a keener mind (Intelligence ${int}).`;
  const caps = a.get(Health)?.capacities();
  if (sp.components.includes('verbal') && (caps?.talking ?? 1) < 0.4) return 'You cannot speak the words.';
  if (sp.components.includes('verbal') && m.d.curses?.some((c) => c.type === 'silence')) return 'Your voice is stolen by a curse: you cannot speak the words.';
  if (sp.components.includes('signs') && (caps?.manipulation ?? 1) < 0.4) return 'Your hands cannot make the signs.';
  if (sp.components.includes('ingredients')) return spellReagents(a, sp, picks).why;
  return null;
}

// ---- Ingredients (docs/design/alchemy.md, Stage A4a) -----------------------------------------------

/** Alchemy's effects that answer each element in an ingredient cast over (the user, 14 December 2026). */
export const AFFINITY: Record<string, string[]> = {
  fire: ['warm', 'courage'], water: ['cool', 'purge'], wind: ['wake', 'chest'], earth: ['strength', 'staunch'],
  telekinetic: ['strength', 'wits'], light: ['nightsight', 'wake'], dark: ['sleep', 'nightsight'], acid: ['blister', 'cleanse'],
  mind: ['wits', 'calm', 'madness'], time: ['wake', 'sleep'], curse: ['hex', 'sicken'], life: ['mend', 'nourish'],
  death: ['toxin', 'numb'], sound: ['courage', 'calm'], space: ['visions', 'wits'], spirit: ['ward', 'visions'],
};

/** The alchemy effects that answer an element. */
export const affinityOf = (el: string): string[] => element(el)?.affinity ?? AFFINITY[el] ?? [];

/** How well what is cast over answers an element: strong (4 or more), good (2 or more), weak (less, or the pouch), none. */
export type ReagentTier = 'strong' | 'good' | 'weak' | 'none';
/** The share of the cost paid, by the worst answer among a spell's elements. */
export const REAGENT_F: Record<ReagentTier, number> = { strong: 0.67, good: 0.67, weak: 0.83, none: 1 };

/** What is cast over for one element of a spell. */
export interface ReagentUse {
  element: string;
  /** The ingredient carried (its item's uid and its ingredient), or the pouch of reagents. */
  uid?: string;
  ing?: string;
  pouch?: boolean;
  /** Its words ("a handful of emberbloom"). */
  name: string;
  /** The affinity it answers with, and how strongly (dried at three quarters). */
  effect?: string;
  str: number;
  /** Whether the caster knows it answers (false: a guess). */
  known: boolean;
  tier: ReagentTier;
}

/** What a casting would be cast over, the share of its cost paid, the power it adds, and why it cannot be (null: it can). */
export interface ReagentPlan {
  uses: ReagentUse[];
  costF: number;
  power: number;
  why: string | null;
}

/** The caster's own choice for an element (by its id): an ingredient's item uid, or `pouch`. */
export type ReagentPicks = Record<string, string>;

/** The ingredient an item is, if it is one. */
export function ingredientOfItem(it: Item): Ingredient | null {
  const id = it.ing ?? INGREDIENT_OF_DEF.get(it.def);
  return id ? INGREDIENT.get(id) ?? null : null;
}

/** How an ingredient answers an element (its strongest affinity, dried at three quarters). */
export function answers(it: Item, el: string): { effect: string; str: number } | null {
  const ing = ingredientOfItem(it), aff = affinityOf(el);
  if (!ing) return null;
  const f = it.def === 'dried_ingredient' ? DRIED_SHARE : 1;
  let best: { effect: string; str: number } | null = null;
  for (const e of ing.effects) if (aff.includes(e.id) && (!best || e.str * f > best.str)) best = { effect: e.id, str: e.str * f };
  return best;
}

const tierOf = (str: number): ReagentTier => (str >= 4 ? 'strong' : str >= 2 ? 'good' : str > 0 ? 'weak' : 'none');

/** The ingredients carried (with something left of them). */
const carriedIngredients = (a: Actor): Item[] => (a.get(Inventory)?.d.items ?? []).filter((i) => (i.qty ?? 1) > 0 && ingredientOfItem(i));

/** Whether the caster knows an ingredient carries an effect. */
const knowsEffect = (a: Actor, ing: string, effect: string): boolean => !!a.get(Alchemy)?.knownOf(ing).includes(effect);

/**
 * What a spell would be cast over, for each of its elements: the caster's pick, else the ingredient
 * carried that they know answers it most strongly, else a use of the pouch of reagents, else
 * nothing. `need` is whether ingredients are wanted (a spell cast with them; imbuing always).
 */
export function spellReagents(a: Actor, sp: SpellData, picks: ReagentPicks = {}, need = sp.components.includes('ingredients')): ReagentPlan {
  if (!need) return { uses: [], costF: 1, power: 0, why: null };
  const items = carriedIngredients(a);
  const pouch = a.get(Inventory)?.d.items.find((i) => i.def === 'reagents' && (i.uses ?? 1) > 0);
  const uses: ReagentUse[] = [];
  for (const el of sp.elements) {
    const pick = picks[el];
    const chosen = pick && pick !== 'pouch' ? items.find((i) => i.uid === pick) : undefined;
    if (chosen) {
      const ing = ingredientOfItem(chosen)!, m = answers(chosen, el);
      uses.push({ element: el, uid: chosen.uid, ing: ing.id, name: itemName({ ...chosen, qty: 1 }, true), ...(m ? { effect: m.effect } : {}), str: m?.str ?? 0, known: !!m && knowsEffect(a, ing.id, m.effect), tier: tierOf(m?.str ?? 0) });
      continue;
    }
    let best: { it: Item; effect: string; str: number } | null = null;
    if (pick !== 'pouch') {
      for (const it of items) {
        const m = answers(it, el);
        if (m && knowsEffect(a, ingredientOfItem(it)!.id, m.effect) && (!best || m.str > best.str)) best = { it, ...m };
      }
    }
    if (best) uses.push({ element: el, uid: best.it.uid, ing: ingredientOfItem(best.it)!.id, name: itemName({ ...best.it, qty: 1 }, true), effect: best.effect, str: best.str, known: true, tier: tierOf(best.str) });
    else if (pouch) uses.push({ element: el, pouch: true, name: 'a pinch from your pouch of reagents', str: 1, known: true, tier: 'weak' });
    else uses.push({ element: el, name: 'nothing', str: 0, known: true, tier: 'none' });
  }
  const order: ReagentTier[] = ['strong', 'good', 'weak', 'none'];
  const worst = uses.reduce<ReagentTier>((w, u) => (order.indexOf(u.tier) > order.indexOf(w) ? u.tier : w), 'strong');
  const offered = uses.some((u) => u.uid || u.pouch);
  const lacking = uses.filter((u) => !u.uid && !u.pouch).map((u) => `${element(u.element)?.name ?? u.element} asks for something ${affinityOf(u.element).map((e) => INGREDIENT_EFFECT_WORDS[e] ?? e).join(' or ')}`);
  return {
    uses,
    costF: REAGENT_F[worst],
    power: uses.length && uses.every((u) => u.tier === 'strong') ? 1 : 0,
    why: offered ? null : `You have nothing you know of to cast it over (and no pouch of reagents): ${lacking.join('; ')}.`,
  };
}

/** An affinity in words, for what an element asks for ("of warming"). */
const INGREDIENT_EFFECT_WORDS: Record<string, string> = {
  warm: 'of warming', courage: 'of courage', cool: 'of cooling', purge: 'that purges', wake: 'that wakes', chest: 'for the chest',
  strength: 'of strength', staunch: 'that staunches', wits: 'that sharpens the wits', nightsight: 'of keen sight', sleep: 'of sleep',
  blister: 'that blisters', cleanse: 'that cleanses', calm: 'that calms', madness: 'of madness', hex: 'of hexing', sicken: 'that sickens',
  mend: 'that mends', nourish: 'that nourishes', toxin: 'of poison', numb: 'that numbs', visions: 'of visions', ward: 'that wards',
};

/** A spell's parts said ("harm, fire, at a target, instant, power 3"). */
export function partsWords(sp: SpellData): string {
  const els = sp.elements.map((id) => {
    const e = element(id);
    const f = e?.forms?.find((x) => x.id === sp.form);
    return `${e?.name.toLowerCase() ?? id}${f ? ` (${f.name})` : ''}`;
  });
  const comp = compoundOf(sp);
  const fc = sp.focus ? focus(sp.focus) : undefined;
  const terms = [...(fc ? [`on ${fc.name}${sp.dir ? ` (${sp.dir})` : ''}${sp.shape ? ` (${SPECIES_BY_ID.get(sp.shape)?.name ?? sp.shape})` : ''}`] : []), ...(sp.when ? [`${WHEN_WORDS[sp.when]}${sp.who === 'others' ? ' (anyone but the caster)' : ''}`] : []), ...(sp.trigger ? [`held ready, going off ${TRIGGER_WORDS[sp.trigger]}`] : []), ...(sp.ends ? [ENDS_WORDS[sp.ends]] : []), ...(sp.toward ? ['towards you'] : []), ...(sp.curse ? [`laying ${curseInfo(sp.curse.type)?.name ?? sp.curse.type}, lifted ${LIFTS.find((l) => l.id === sp.curse!.lift)?.name ?? ''}`] : [])];
  return `${effect(sp.effect)?.name ?? sp.effect}, ${els.join(' and ')}${comp ? ` (${comp.name})` : ''}, ${emit(sp.emit)?.name ?? sp.emit}, ${duration(sp.duration)?.name ?? sp.duration}, power ${sp.power}${terms.map((t) => `, ${t}`).join('')}`;
}

/** A name for a spell, made from its parts ("Burning Bolt", "Ward of Fire"). */
export function nameFor(sp: SpellData): string {
  const comp = compoundOf(sp);
  const e = element(sp.elements[0]);
  const f = e?.forms?.find((x) => x.id === sp.form);
  const word = comp?.name ?? (f?.adj ? f.adj[0].toUpperCase() + f.adj.slice(1) : e?.name ?? '');
  const adj = comp?.name ?? (f?.adj ?? e?.adj ?? '');
  const cap = (x: string) => x.split(' ').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
  const shot: Record<string, string> = { ray: 'Ray', cone: 'Spray', burst: 'Burst', ball: 'Ball', chain: 'Chain', aura: 'Aura' };
  // The magic of the body (Stage M6), by its focus.
  if (sp.focus) {
    const shape = sp.focus === 'form' && sp.shape ? SPECIES_BY_ID.get(sp.shape)?.name : undefined;
    if (shape) return `Shape of the ${shape.split(' ').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')}`;
    const BY: Record<string, string> = { clean: 'Cleansing', hair: sp.dir === 'shed' ? 'Shearing' : 'Hair Growth', beard: sp.dir === 'shed' ? 'Smooth Chin' : 'Beard Growth', scars: 'Fading of Scars', face: 'A Borrowed Face', limb: 'Regrowing', sex: 'The Turning', regard: 'Friendliness', deed: 'Guidance', wear: 'Mending', words: 'Message', voice: 'Booming Voice', tongues: 'Gift of Tongues', lore: 'Read a Thing', food: 'Conjure Food', familiar: 'Call a Familiar', bond: "A Beast's Eyes", metal: 'Searing Metal', trait: `Enhance ${cap(sp.trait ?? 'Ability')}`, size: sp.dir === 'shed' ? 'Shrink' : 'Grow', message: 'Winged Messenger' };
    if (BY[sp.focus]) return BY[sp.focus];
  }
  // A curse by its kind; a placed spell a glyph (Stage M4).
  if (sp.curse) return curseInfo(sp.curse.type)?.name ?? 'A Curse';
  if (sp.emit === 'placed') return sp.effect === 'protect' ? `Warding Glyph of ${word}` : sp.elements.includes('sound') && sp.effect !== 'harm' ? 'Glyph of Alarm' : `Glyph of ${word}`;
  switch (sp.effect) {
    case 'harm': return cap(`${adj} ${shot[sp.emit] ?? 'Bolt'}`);
    case 'create': return sp.emit === 'wall' ? `Wall of ${word}` : `Conjured ${word}`;
    case 'shape': return `${word} Shaped`;
    case 'alter': return `${word} Shift`;
    case 'bind': return `${word} Bond`;
    case 'protect': return `Ward of ${word}`;
    case 'sense': return `${word} Sight`;
    case 'unbind': return `${word} Undone`;
    default: return cap(`${adj} ${effect(sp.effect)?.noun ?? ''}`.trim());
  }
}
