/**
 * Focused senses (backlog N42; docs/design/npcs.md, Focused senses): how far smells carry, how surely a
 * sound or a smell is placed, and what smells of what. Numbers and words only; what is about the
 * wanderer is gathered in game/wanderer/focus.ts, and drawn by game/draw/focus.ts.
 *
 * Proposed numbers, to tune in play.
 */
import { itemDef } from '../actors/items/defs';
import type { Item } from '../actors/items/item';
import { spoilStage } from '../actors/items/spoil';

/** Seconds of holding still before the senses are gathered; and how long a passing sound is kept in mind. */
export const FOCUS_S = 6, SOUND_S = 25;
/** How much fainter a sound is caught while attending to it. */
export const ATTEND_DB = 6;
/** A tracker's level for faint signs, attending (25 in passing). */
export const FAINT_FROM = 15;

/** How far a thing lying in sight is picked out (tiles), by Eyesight and what use there is of the eyes. */
export const pickedOut = (eyesight: number, use = 1): number => Math.round((8 + eyesight * 1.6) * use);
/** How far tracks are picked out (tiles), by Tracking. */
export const tracksPicked = (tracking: number): number => 8 + Math.round(tracking / 5);

/** What gives off a smell: how far it carries on still air to a common nose (tiles), and the words for it. */
export interface Smell {
  reach: number;
  what: string;
  tone: SmellTone;
}
export type SmellTone = 'smoke' | 'rot' | 'food' | 'beast' | 'sweet' | 'sulphur' | 'blood';

/** Objects of the map that smell. */
const OBJECTS: Record<string, Smell> = {
  campfire: { reach: 24, what: 'woodsmoke', tone: 'smoke' }, hearth: { reach: 12, what: 'woodsmoke', tone: 'smoke' }, oven: { reach: 13, what: 'an oven', tone: 'food' },
  forge: { reach: 16, what: 'charcoal and hot iron', tone: 'smoke' }, furnace: { reach: 16, what: 'charcoal and hot iron', tone: 'smoke' }, fire_out: { reach: 4, what: 'cold ashes', tone: 'smoke' },
  privy: { reach: 9, what: 'a privy', tone: 'rot' }, fumarole: { reach: 24, what: 'sulphur', tone: 'sulphur' }, geyser: { reach: 18, what: 'sulphur', tone: 'sulphur' },
  acid_pool: { reach: 10, what: 'something sour and burning', tone: 'sulphur' }, miasma: { reach: 14, what: 'foul air', tone: 'rot' },
};
/** A fire burning where it should not. */
export const BLAZE: Smell = { reach: 45, what: 'burning', tone: 'smoke' };

/** Objects seen that are easily overlooked, picked out with the rest (never what is still hidden). */
export const NOTABLE = new Set(['herb_patch', 'shrub_patch', 'fungus_patch', 'water_patch', 'outcrop', 'trap_found', 'trap_sprung', 'web', 'numb_brambles', 'snare_vines', 'dancing_ring', 'sleep_blossoms', 'russet_mold', 'blind_fungus', 'dream_spores', 'quagmire', 'loose_scree', 'slick_stones', 'sleep_vent', 'sharp_crystals', 'humming_stone', 'ward_stone', 'still_pool', 'stale_air', 'hot_stone', 'snare', 'grate', 'bones', 'mine_entrance', 'cave_mouth', 'dungeon_entrance', 'fire_out', 'ladder_up', 'ladder_down']);

/** Objects that burn. */
export const ALIGHT = new Set(['campfire', 'hearth', 'forge', 'furnace', 'oven', 'spell_flames']);

/** Objects that are always heard at work: how loud a tile off, and what. */
export const SOUNDING: Record<string, [number, string]> = {
  millwheel: [55, 'a millwheel turning'], fountain: [42, 'a fountain'], geyser: [45, 'a geyser hissing'], fumarole: [30, 'steam hissing'], campfire: [26, 'a fire crackling'],
};
/** Running water: how loud, a tile off. */
export const RIVER_LOUD = 36;

export function objectSmell(name: string, season: string): Smell | null {
  if (name === 'flowers') return season === 'spring' || season === 'summer' ? { reach: 5, what: 'flowers', tone: 'sweet' } : null;
  if (name === 'herb_patch') return season === 'winter' ? null : { reach: 5, what: 'herbs', tone: 'sweet' };
  const s: Smell | undefined = OBJECTS[name];
  return s ?? null;
}

/** What a thing lying about smells of, if anything. */
export function itemSmell(it: Item): Smell | null {
  const id = it.def, stage = spoilStage(id, it.aged);
  if (id === 'corpse') return { reach: 12, what: 'a dead body', tone: 'rot' };
  if (stage === 'rotten') return { reach: id === 'carcass' ? 24 : 15, what: id === 'carcass' ? 'a rotting carcass' : 'something rotten', tone: 'rot' };
  if (stage === 'spoiling') return { reach: 9, what: 'something going bad', tone: 'rot' };
  if (id === 'carcass' || id === 'raw_meat' || id === 'rabbit' || id === 'fish_guts') return { reach: 8, what: 'blood and raw meat', tone: 'blood' };
  if (id.startsWith('tanning_')) return { reach: 14, what: 'hides tanning', tone: 'rot' };
  if (id === 'incense') return { reach: 7, what: 'incense', tone: 'sweet' };
  if (id !== 'fish_spear' && /^(fish|gutted|smoked_fish|salt_fish|dried_fish)/.test(id)) return { reach: 7, what: 'fish', tone: 'food' };
  if (/^(roast_|stew$|pottage$|meat_pie$|fried_eggs$|smoked_)/.test(id)) return { reach: 9, what: 'cooked food', tone: 'food' };
  if (id === 'bread' || id === 'honey_cake') return { reach: 5, what: 'bread', tone: 'food' };
  if (id === 'cheese' || id === 'fresh_cheese') return { reach: 4, what: 'cheese', tone: 'food' };
  const kind = itemDef(id).kind;
  return kind === 'drink' && id !== 'waterskin' ? { reach: 4, what: 'drink', tone: 'food' } : null;
}

/** A beast's smell by its size. */
const BEAST_REACH: Record<string, number> = { tiny: 1.5, small: 3, medium: 6, large: 9, huge: 12 };
export const beastReach = (size: string): number => BEAST_REACH[size] ?? 5;
/** A person's. */
export const PERSON_REACH = 2.5;

/**
 * How strongly a smell comes to a nose (1: just caught; less: not at all): its reach by the sense of
 * smell (10 the common run), the wind (carried nearly twice as far straight down it, hardly at all against
 * it), and walls between. `along`: how much the way from the smell to the nose goes with the wind (-1 to 1).
 */
export function smellLevel(o: { reach: number; d: number; smell: number; along: number; windMs: number; walls: number }): number {
  const wind = 1 + o.along * Math.min(1, o.windMs / 6) * 0.9;
  return (o.reach * (o.smell / 10) * wind * 0.6 ** o.walls) / Math.max(1, o.d);
}

/** How far off the true place an unseen sound may be put (tiles): by the distance, how plain it is over what can be heard, and Hearing. */
export function soundDoubt(d: number, over: number, hearing: number): number {
  return Math.round(d * Math.max(0.06, Math.min(0.5, 0.48 - over * 0.01 - (hearing - 10) * 0.025)) * 10) / 10;
}
/** The same for a smell: worse than the ears. */
export function smellDoubt(d: number, level: number, smell: number): number {
  return Math.round(d * Math.max(0.1, Math.min(0.6, 0.6 - (level - 1) * 0.08 - (smell - 10) * 0.03)) * 10) / 10;
}
