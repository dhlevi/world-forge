/**
 * Skill checks (docs/design/characters.md, Skills): a graded d100 roll from the person's own dice
 * (saved, so a game replays the same) against the chance their skill gives them at a task.
 *
 * - **The score** is the skill as it stands now (less rust), plus a little for the traits that
 *   govern it, plus modifiers (tools, quality, load, the state of the body and its wounds), each
 *   with its reason.
 * - **The chance** is 50% when the score meets the difficulty, 1.5 points per point between them,
 *   kept between 2% and 98% (nothing is certain). A skill that must be taught (`trained`) cannot
 *   be tried at all untaught.
 * - **The grade** comes from the roll against the chance: a fine success (the best fifth of the
 *   successes), a success, a narrow failure (within 10 of the chance), a failure, or a fumble (the
 *   worst rolls).
 * - **Learning:** every check teaches a little (unless told not to). Harder tasks teach more,
 *   whether they succeed or narrowly fail; easy ones almost nothing; a fumble little. The pace,
 *   the daily limit and rust are the Skills component's (actors/components/skills.ts).
 *
 * Proposed numbers, to tune in play.
 */
import { Alchemy, DRUNK, drunkWord, WITHDRAWAL_MODS } from './components/alchemy';
import { Devotion } from './components/devotion';
import { Inventory } from './items/inventory';
import { clothesLook } from './items/soil';
import { fitMods } from './items/fit';
import type { Actor } from './actor';
import { Body, Magic, Mood, Skills, Traits } from './components';
import { SKILL } from './data/skills';

/** Guidance (Stage M11): so much better at the next check, for each point of its power. */
export const GUIDE_PER = 4;
/** The skills a booming voice helps (Stage M12). */
const VOICE_SKILLS = new Set(['intimidation', 'leadership']);
import { Needs } from './needs';
import { Health } from './health';
import { Illness } from './illness';
import { clamp } from '../util';
import { glare, glareSpec } from './daylight';

/** Difficulties, as the skill level that gives an even chance. */
export const DC = { trivial: 0, easy: 20, routine: 35, hard: 50, veryHard: 65, heroic: 80 } as const;

export type Grade = 'fumble' | 'fail' | 'near' | 'success' | 'fine';
export const GRADES: Grade[] = ['fumble', 'fail', 'near', 'success', 'fine'];

export interface Mod {
  why: string;
  value: number;
}

export interface CheckOpts {
  /** The level that gives an even chance (see DC). */
  difficulty: number;
  /** Modifiers to the score, with their reasons. */
  mods?: Mod[];
  /** How much it teaches, as a share of a normal use (default 1; 0 for none). */
  learn?: number;
  /** Game time now (for learning today, and rust). */
  now: number;
  /** Leave out the body's state (hunger, cold, tiredness) from the modifiers. */
  noBody?: boolean;
}

export interface CheckResult {
  skill: string;
  grade: Grade;
  /** Succeeded (a success or a fine success). */
  ok: boolean;
  /** The chance of success (%), the roll (1 to 100) and the score that gave the chance. */
  chance: number;
  roll: number;
  score: number;
  mods: Mod[];
  /** Levels learnt from it. */
  gained: number;
}

/** Learning from one use of fair difficulty (before the pace, the day and the cap). */
export const BASE_LEARN = 0.35;
const GRADE_LEARN: Record<Grade, number> = { fumble: 0.3, fail: 0.5, near: 1.1, success: 1, fine: 1.2 };


/** The chance of success (%) for a score against a difficulty. */
export function chanceOf(score: number, difficulty: number): number {
  return clamp(Math.round(50 + 1.5 * (score - difficulty)), 2, 98);
}

/** The grade a roll makes against a chance. */
export function gradeOf(roll: number, chance: number): Grade {
  if (roll <= chance) return roll <= Math.max(1, Math.round(chance * 0.2)) ? 'fine' : 'success';
  if (roll >= Math.max(96, chance + 1 + Math.round((100 - chance) * 0.75))) return 'fumble';
  return roll <= chance + 10 ? 'near' : 'fail';
}

/**
 * How much a task teaches for its difficulty against the level: about 1.3 at a fair challenge,
 * nearly 2 well above it, falling away to almost nothing for what is long since easy.
 */
export function teachFactor(level: number, difficulty: number): number {
  return 2 / (1 + Math.exp(-(difficulty - level + 5) / 7));
}

/** The body's state as modifiers: tiredness, hunger and thirst, cold and heat, dirt, wounds and pain, and mood. */
export function bodyMods(a: Actor, skill: string): Mod[] {
  const out: Mod[] = [];
  const n = a.get(Needs);
  const physical = ['Physical', 'Crafting', 'Combat'].includes(SKILL.get(skill)?.group ?? '');
  if (n) {
    const w = n.words();
    const tired: Record<string, number> = { Tired: -3, 'Very tired': -7, Exhausted: -15, Collapsing: -25 };
    const hunger: Record<string, number> = { Ravenous: -3, Underfed: -3, Malnourished: -8, Starving: -15 };
    const thirst: Record<string, number> = { Parched: -3, Dehydrated: -8, 'Badly dehydrated': -15 };
    const heat: Record<string, number> = { Shivering: -8, Hypothermic: -20, Hot: -2, Overheating: -12 };
    const stamina: Record<string, number> = { Winded: -5, Weary: -4, Spent: -12 };
    if (tired[w.sleep]) out.push({ why: w.sleep.toLowerCase(), value: tired[w.sleep] });
    if (hunger[w.hunger]) out.push({ why: w.hunger.toLowerCase(), value: hunger[w.hunger] });
    if (thirst[w.thirst]) out.push({ why: w.thirst.toLowerCase(), value: thirst[w.thirst] });
    if (heat[w.heat]) out.push({ why: w.heat.toLowerCase(), value: physical ? heat[w.heat] : Math.round(heat[w.heat] / 2) });
    if (physical && stamina[w.stamina]) out.push({ why: w.stamina.toLowerCase(), value: stamina[w.stamina] });
    // Dirt and blood put people off.
    const dirt: Record<string, number> = { Dirty: -4, Bloodied: -8, Filthy: -10 };
    if (SKILL.get(skill)?.group === 'Social' && dirt[w.clean]) out.push({ why: w.clean.toLowerCase(), value: dirt[w.clean] });
  }
  // Drink (docs/design/alchemy.md, Stage A2): bolder and clumsier when tipsy; worse at everything drunk.
  const drunk = a.get(Alchemy)?.drunk() ?? 0;
  if (drunk >= DRUNK.tipsy) {
    const g = SKILL.get(skill)?.group ?? '';
    const v = drunk >= DRUNK.very ? -15 : drunk >= DRUNK.drunk ? (g === 'Social' ? -3 : -8) : g === 'Social' ? 2 : g === 'Crafting' || skill === 'archery' || skill === 'sleight' ? -3 : 0;
    if (v) out.push({ why: drunkWord(drunk), value: v });
  }
  // The gods' answers (docs/design/religion.md, R2: rules/devotion.ts): a call's help for its time.
  const dv = a.get(Devotion);
  if (dv) out.push(...dv.mods(skill, SKILL.get(skill)?.group));
  // Withdrawal from a habit (docs/design/alchemy.md, dependence): the shakes, and a short temper.
  const wd = a.get(Alchemy)?.withdrawn();
  if (wd) {
    const m = WITHDRAWAL_MODS[wd.level], v = physical || skill === 'archery' || skill === 'sleight' ? m.physical : m.other;
    if (v) out.push({ why: wd.level >= 3 ? 'severe withdrawal' : 'withdrawal', value: v });
  }
  // And so do dirty, bloodied or stained clothes (backlog C4).
  const look = a.get(Inventory) ? clothesLook(a.get(Inventory)!) : '';
  const CLOTHES = { dirty: -2, stained: -3, filthy: -5, bloodied: -6 } as const;
  if (look && SKILL.get(skill)?.group === 'Social') out.push({ why: `${look} clothes`, value: CLOTHES[look] });
  // How the clothes fit (backlog C3): a better impression, and moving more freely, or the opposite.
  const inv = a.get(Inventory);
  if (inv) out.push(...fitMods(a, inv, skill, SKILL.get(skill)?.group));
  // So do hair and a beard run wild.
  const kempt = a.get(Body)?.kempt();
  if (kempt && SKILL.get(skill)?.group === 'Social') out.push({ why: kempt.toLowerCase(), value: kempt === 'Ragged' ? -5 : -2 });
  // Wounds: pain, a dazed head, hurt hands or legs (actors/health.ts).
  const h = a.get(Health);
  if (h) out.push(...h.mods(SKILL.get(skill)?.group));
  // Illness: fever, dizziness, weakness, delirium (actors/illness.ts).
  const ill = a.get(Illness);
  if (ill) out.push(...ill.mods());
  // A people of the deep out in the daylight (actors/daylight.ts).
  const gl = glare(a), gs = gl > 0.05 ? glareSpec(a) : null;
  if (gs) out.push({ why: gs.words, value: -Math.round(gs.skill * gl) });
  const mood = a.get(Mood)?.value ?? 0;
  if (Math.abs(mood) >= 6) out.push({ why: mood > 0 ? 'in good heart' : 'low in spirit', value: clamp(Math.round(mood / 4), -5, 3) });
  out.push(...curseMods(a, SKILL.get(skill)?.group, physical));
  return out;
}

/** What the curses on a person (and on the things they carry) do to their checks (docs/design/magic.md, Stage M4; rules/cursing.ts). */
function curseMods(a: Actor, group: string | undefined, physical: boolean): Mod[] {
  const kinds = new Set((a.get(Magic)?.d.curses ?? []).map((c) => c.type));
  for (const it of a.get(Inventory)?.d.items ?? []) if (it.curse) kinds.add(it.curse.type);
  const out: Mod[] = [];
  if (kinds.has('ill-luck')) out.push({ why: 'the Evil Eye', value: -8 });
  if (kinds.has('corpse-stench') && group === 'Social') out.push({ why: 'the stink of the grave', value: -15 });
  if (kinds.has('wasting') && physical) out.push({ why: 'wasting', value: -6 });
  if (kinds.has('madness') && (group === 'Knowledge' || group === 'Magic')) out.push({ why: 'the whispering', value: -5 });
  return out;
}

/** What the governing traits add (or take away): 1.5 per point from 10. */
export function traitBonus(a: Actor, skill: string): number {
  const def = SKILL.get(skill);
  const t = a.get(Traits);
  return def && t ? Math.round((t.mean(def.traits) - 10) * 1.5) : 0;
}

/** What one beside a person adds to their check (the wanderer's companions: game/party/party-keep.ts), or null. */
let helpOf: ((a: Actor, skill: string) => Mod | null) | null = null;
export function setHelp(fn: ((a: Actor, skill: string) => Mod | null) | null): void {
  helpOf = fn;
}

/** The chance a person has at a task now, without rolling (for menus and the sheet). */
export function chanceFor(a: Actor, skill: string, o: Omit<CheckOpts, 'now' | 'learn'>): { chance: number; score: number; mods: Mod[] } {
  const s = a.get(Skills);
  const def = SKILL.get(skill);
  const help = helpOf?.(a, skill);
  const mods = [...(o.mods ?? []), ...(help ? [help] : []), ...(o.noBody ? [] : bodyMods(a, skill))].filter((m) => m.value);
  const level = s?.effective(skill) ?? 0;
  if (def?.trained && level <= 0) return { chance: 0, score: 0, mods };
  const score = level + traitBonus(a, skill) + mods.reduce((t, m) => t + m.value, 0);
  return { chance: chanceOf(score, o.difficulty), score, mods };
}

/** Rolls a check, and learns from it. */
export function check(a: Actor, skill: string, o: CheckOpts): CheckResult {
  const s = a.need(Skills);
  // Guidance (docs/design/magic.md, Stage M11): the next check the better, and the glimpse spent.
  const mg = a.get(Magic), guided = mg?.has('guided', o.now);
  if (guided) {
    o = { ...o, mods: [...(o.mods ?? []), { why: 'guidance', value: guided.power * GUIDE_PER }] };
    mg!.end('guided');
  }
  // A booming voice (Stage M12): heard, and hard to gainsay.
  const voice = mg?.has('voice', o.now);
  if (voice && VOICE_SKILLS.has(skill)) o = { ...o, mods: [...(o.mods ?? []), { why: 'a booming voice', value: voice.power * GUIDE_PER }] };
  const { chance, score, mods } = chanceFor(a, skill, o);
  const roll = s.d100();
  const grade: Grade = chance <= 0 ? 'fail' : gradeOf(roll, chance);
  const ok = grade === 'success' || grade === 'fine';
  let gained = 0;
  const learn = o.learn ?? 1;
  if (learn > 0 && chance > 0) {
    const raw = BASE_LEARN * learn * teachFactor(s.level(skill), o.difficulty) * GRADE_LEARN[grade];
    gained = s.practise(skill, raw, o.now);
  }
  return { skill, grade, ok, chance, roll, score, mods, gained };
}

