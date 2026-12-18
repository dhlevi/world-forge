/**
 * Imbuing (docs/design/magic.md, Stage M3): laying a spell into a thing, held by an anchor, to act
 * in one of four ways. The rules; the work in play is game/magic/imbuing.ts.
 *
 * - **The ways it acts:** constant (while worn or held), on strike (a weapon's blow, on the one
 *   struck), on use (charges, cast through the thing without the pools' cost), triggered (once,
 *   when the bearer is struck; then spent until recharged).
 * - **What suits each way:** constant only for wards, sight in the dark, light, warmth and the mind
 *   ward (haste, the veil and the slow healing of life only on use or triggered); on strike, harm,
 *   binding and altering another; triggered, what is laid on the bearer (a ward, healing, an
 *   altering of oneself); on use, any spell.
 * - **The anchor:** a gemstone by its quality, a rune cut into a thing of metal by the thing's
 *   quality (less), or a relic or a great beast's bone (the most, and the only ones that hold for
 *   good). Each caps the imbuing's complexity (the spell's, and three for laying it in a thing) and
 *   its power, and sets the charges; four points over the cap may be tried, each a chance in seven
 *   of cracking the anchor.
 * - **Fading:** constant and on-strike spells fade after weeks by the anchor (a relic's never).
 *
 * Proposed numbers, to tune in play.
 */
import type { SpellData, SpellState } from '../actors/components';
import type { WoundKind } from '../actors/health';
import { defOf, type ImbuedData, type Item } from '../actors/items/item';
import { STUFF } from '../actors/items/stuff';
import { QUALITIES } from '../actors/items/defs';
import { complexity, propsOf, SCHOOLS } from './magic';

export type ImbueMode = ImbuedData['mode'];
export const MODES: { id: ImbueMode; name: string; about: string }[] = [
  { id: 'constant', name: 'constant', about: 'while worn or held' },
  { id: 'strike', name: 'on strike', about: 'on the one a weapon strikes' },
  { id: 'use', name: 'on use', about: 'cast through it, a charge at a time' },
  { id: 'trigger', name: 'triggered', about: 'once, when its bearer is struck' },
];

/** What laying a spell in a thing adds to its complexity (the object emit's weight). */
export const OBJECT_WEIGHT = 3;
/** How far over an anchor's cap may be tried, and the chance each point over cracks it. */
export const OVERLOAD_MAX = 4, CRACK_EACH = 1 / 7;

/** What each anchor holds: the complexity, the power, the charges, and the days before a constant spell fades (0: never). */
export interface AnchorCap {
  complexity: number;
  power: number;
  charges: number;
  fadeDays: number;
}
const GEM: AnchorCap[] = [
  { complexity: 9, power: 2, charges: 3, fadeDays: 20 },
  { complexity: 12, power: 3, charges: 5, fadeDays: 30 },
  { complexity: 15, power: 5, charges: 8, fadeDays: 45 },
  { complexity: 19, power: 7, charges: 12, fadeDays: 60 },
];
const RUNE: AnchorCap[] = [
  { complexity: 8, power: 2, charges: 2, fadeDays: 15 },
  { complexity: 10, power: 3, charges: 3, fadeDays: 20 },
  { complexity: 12, power: 4, charges: 4, fadeDays: 30 },
  { complexity: 14, power: 5, charges: 6, fadeDays: 40 },
];
const RELIC: AnchorCap = { complexity: 23, power: 9, charges: 15, fadeDays: 0 };

export function capOf(anchor: ImbuedData['anchor'], grade: number): AnchorCap {
  if (anchor === 'relic') return RELIC;
  const t = anchor === 'gem' ? GEM : RUNE;
  return t[Math.max(0, Math.min(t.length - 1, grade))];
}

/** An anchor's words ("a fine gemstone", "a rune", "a relic"). */
export function anchorWords(anchor: ImbuedData['anchor'], grade: number): string {
  if (anchor === 'relic') return 'a relic';
  const q = QUALITIES[grade] ?? 'common';
  return anchor === 'gem' ? `a${q === 'common' ? '' : ` ${q}`} gemstone` : `a rune${q === 'common' ? '' : ` (${q} work)`}`;
}

/** The anchor a carried thing makes: a gemstone, a relic or a great beast's bone. */
export function anchorOf(it: Item): { anchor: ImbuedData['anchor']; grade: number } | null {
  if (it.def === 'gem') return { anchor: 'gem', grade: Math.max(0, QUALITIES.indexOf(it.quality)) };
  // A piece with a stone set in it (crafting.md, Jewellery): the stone anchors a spell in that piece.
  if (it.set) return { anchor: 'gem', grade: Math.max(0, QUALITIES.indexOf(it.set.quality)) };
  if (it.def === 'relic' || it.def === 'great_bone') return { anchor: 'relic', grade: 4 };
  return null;
}

/** Whether a rune can be cut into a thing: worked metal (a smith's mending, or a jewel). */
export function takesRune(it: Item): boolean {
  const d = defOf(it);
  // (A jewel of wood or clay is no worked metal: crafting.md, Jewellery.)
  return (d.kind === 'jewellery' && it.def !== 'prayer_beads' && (!it.stuff || STUFF[it.stuff]?.kind === 'metal')) || ((d.kind === 'weapon' || d.kind === 'armour') && d.mend?.skill === 'smithing');
}

/** Whether a thing can hold a spell at all, and in a way (why not, or null). */
export function vesselWhy(it: Item, mode: ImbueMode): string | null {
  const d = defOf(it);
  if (it.imbued) return 'It holds a spell already.';
  if (it.qty > 1 || d.stack) return 'A spell is laid in one thing, not a stack.';
  const worn = !!d.wear, held = d.kind === 'weapon' || it.def === 'wand' || it.def === 'staff';
  if (!worn && !held && d.kind !== 'jewellery') return 'It is not a thing a spell can be laid in (clothes, armour, jewellery, a weapon, a wand or a staff).';
  if (mode === 'strike' && !d.melee) return 'Only a weapon that strikes can carry a spell on its blows.';
  return null;
}

/** The complexity of laying a spell in a thing. */
export const imbueComplexity = (sp: SpellData): number => complexity(sp) + OBJECT_WEIGHT;

/** What a constant spell lays on the bearer, by its parts (none: it cannot be constant). */
export function constantStates(sp: SpellData, power: number, until: number): SpellState[] {
  const p = new Set(propsOf(sp)), out: SpellState[] = [], spell = sp.name;
  if (sp.effect === 'protect') {
    const wounds: WoundKind[] = [];
    if (p.has('hot')) wounds.push('burn');
    if (p.has('cold')) wounds.push('frostbite');
    if (p.has('corrosive') && !wounds.includes('burn')) wounds.push('burn');
    if (p.has('solid') || p.has('forceful')) wounds.push('bruise', 'crush', 'cut', 'stab');
    if (wounds.length) out.push({ kind: 'ward', until, power, spell, wounds });
    if (p.has('mental')) out.push({ kind: 'mindward', until, power, spell });
    if (p.has('hot') || p.has('cold')) out.push({ kind: 'warm', until, power, spell });
  }
  if (sp.effect === 'create' && p.has('bright') && !p.has('living')) out.push({ kind: 'light', until, power, spell });
  if (sp.effect === 'sense' && (p.has('dark') || p.has('bright'))) out.push({ kind: 'darksight', until, power, spell });
  if (sp.effect === 'alter' && (p.has('hot') || p.has('cold')) && !p.has('bright') && !p.has('dark') && !p.has('temporal')) out.push({ kind: 'warm', until, power, spell });
  return out;
}

/** Why a spell does not suit a way of acting (null: it does). */
export function modeWhy(sp: SpellData, mode: ImbueMode): string | null {
  const p = new Set(propsOf(sp));
  if (mode === 'constant') return constantStates(sp, sp.power, 0).length ? null : 'Only wards, sight in the dark, light and warmth can be laid to work constantly.';
  if (mode === 'strike') return ['harm', 'bind', 'alter'].includes(sp.effect) ? null : 'Only a spell that harms, binds or alters another can ride on a blow.';
  if (mode === 'trigger') return sp.effect === 'protect' || sp.effect === 'alter' || (sp.effect === 'create' && p.has('living')) ? null : 'Only a spell laid on oneself (a ward, healing, an altering) can rise when its bearer is struck.';
  return null;
}

/** The chance laying a spell this complex cracks an anchor (0 within its cap), or null where it is too much to try. */
export function crackChance(cx: number, cap: AnchorCap): number | null {
  const over = cx - cap.complexity;
  if (over > OVERLOAD_MAX) return null;
  return Math.max(0, over) * CRACK_EACH;
}

/** Hours to lay a spell in a thing. */
export const imbueHours = (sp: SpellData): number => imbueComplexity(sp);

/** A new imbuing: its charges and when it fades. */
export function imbuedOf(sp: SpellData, mode: ImbueMode, anchor: ImbuedData['anchor'], grade: number, now: number, maker?: string): ImbuedData {
  const cap = capOf(anchor, grade);
  const power = Math.min(sp.power, cap.power);
  const charged = mode === 'use' || mode === 'trigger';
  return {
    spell: { ...sp, power, elements: [...sp.elements], components: [...sp.components] }, mode, anchor, grade,
    ...(charged ? { charges: cap.charges, max: cap.charges } : {}),
    ...(!charged && cap.fadeDays ? { until: now + cap.fadeDays * 86400 } : {}),
    ...(maker ? { maker } : {}),
  };
}

/** What an imbued thing holds, said: plainly to one who knows magic, as a strangeness to others. */
export function imbuedWords(im: ImbuedData, knows: boolean, now: number): string {
  if (!knows) return 'Something about it is strange: it is warm to the touch, or hums, or catches the light oddly.';
  const way = MODES.find((m) => m.id === im.mode)!;
  const left = im.until !== undefined ? Math.max(0, Math.ceil((im.until - now) / 86400)) : null;
  const tail = im.charges !== undefined ? `, ${im.charges} of ${im.max} charges` : left !== null ? `, fading (about ${left} day${left === 1 ? '' : 's'} left)` : ', held for good';
  return `It holds ${im.spell.name} (power ${im.spell.power}), ${way.name}: ${way.about}; held by ${anchorWords(im.anchor, im.grade)}${tail}.`;
}

/** The spells a found or sold imbued thing may hold, by the way it acts (the schools' first spells that suit it). */
export function suitedSpells(mode: ImbueMode): SpellData[] {
  const out: SpellData[] = [];
  for (const sc of SCHOOLS) for (const s of sc.spells) {
    const { rank: _r, ...sp } = s;
    void _r;
    if (!modeWhy(sp, mode) && (mode !== 'use' || sp.effect !== 'sense' || sp.emit !== 'self')) out.push({ ...sp, elements: [...sp.elements], components: [...sp.components] });
  }
  return out;
}

/** The thing an imbued spell is laid in, by its way (for things found and sold). */
export const VESSELS: Record<ImbueMode, string[]> = {
  constant: ['ring', 'amulet', 'necklace', 'bracelet', 'cloak', 'circlet'],
  strike: ['sword', 'dagger', 'axe', 'spear'],
  use: ['wand', 'staff', 'wand'],
  trigger: ['ring', 'amulet', 'brooch', 'bracelet'],
};

/**
 * An imbued thing made from a random draw (treasure, a mage's belongings, an artificer's stock): a
 * way, a spell that suits it, a thing to hold it and an anchor (mostly gems; a relic one time in
 * twelve). Returns the thing's item id and what it holds.
 */
export function randomImbued(r: () => number, now: number, o: { mode?: ImbueMode; better?: boolean } = {}): { def: string; imbued: ImbuedData } {
  const modes: ImbueMode[] = ['use', 'use', 'constant', 'strike', 'trigger'];
  const mode = o.mode ?? modes[Math.floor(r() * modes.length)];
  const spells = suitedSpells(mode);
  const sp = spells[Math.floor(r() * spells.length)];
  const vs = VESSELS[mode];
  const def = vs[Math.floor(r() * vs.length)];
  const relic = r() < 1 / 12;
  const grade = relic ? 4 : Math.min(3, Math.floor(r() * 3) + (o.better ? 1 : 0));
  const im = imbuedOf(sp, mode, relic ? 'relic' : 'gem', grade, now);
  // A thing found has been used: some of its charges are gone.
  if (im.charges !== undefined) im.charges = Math.max(1, Math.round(im.charges * (0.4 + r() * 0.6)));
  return { def, imbued: im };
}
