/**
 * Curses laid by magic, and placed spells' conditions (docs/design/magic.md, Stage M4): the folk
 * curses a mage can lay (core nature/curses.ts), on whom or what, what each does here, how each
 * may be lifted, and what the conditions add to a spell's complexity. The play is game/magic/cursing.ts
 * and game/magic/placed.ts.
 *
 * - **What can be laid:** on a person, the Evil Eye (every check the worse), the Stolen Voice (no
 *   spoken spells; no crying out), the Grave-Rot (shunned), the Wasting (weary, and weaker), the
 *   Whispering (low spirits, a fraying mind), the Iron Rust (metal worn or held rots) and the
 *   Sleepless Doom (sleep does not rest); on a place, the Withering (nothing grows), the Stolen
 *   Voice (no sound carries) and the Grave-Rot; on a thing, the Whispering and the Iron Rust.
 * - **Power:** a curse of a severity needs twice that in power.
 * - **Lifting:** besides by magic (Unbind with Curse at twice the severity in power), by the next
 *   full moon (cheaper), a gift to the one who laid it, a blessing at a temple, or the death of the
 *   one who laid it (dearer); or by magic alone (dearest).
 *
 * Proposed numbers, to tune in play.
 */
import { curseType } from '@worldforge/core/nature/curses';
import type { CurseLift, SpellData } from '../actors/components';

export type CurseOnKind = 'person' | 'place' | 'thing';

/** The curses a mage can lay, and on what. */
export const LAYABLE: Record<string, CurseOnKind[]> = {
  'ill-luck': ['person'],
  silence: ['person', 'place'],
  'corpse-stench': ['person', 'place'],
  wasting: ['person'],
  madness: ['person', 'thing'],
  'rust-rot': ['person', 'thing'],
  sleepless: ['person'],
  blight: ['place'],
};

/** What each does here, in a few words. */
export const CURSE_DOES: Record<string, string> = {
  'ill-luck': 'everything goes a little wrong (every check 8 the worse)',
  silence: 'no voice (no spoken spells, no crying out); in a place, no sound carries',
  'corpse-stench': 'a stink of the grave (15 the worse in dealing with people); in a place, low spirits',
  wasting: 'weariness and weakness (tiring faster, 6 the worse at bodily work)',
  madness: 'whispers (low spirits, 5 the worse at learning and magic)',
  'rust-rot': 'metal worn or held rusts day by day',
  sleepless: 'sleep that does not rest',
  blight: 'nothing grows or can be gathered',
};

/** The ways of lifting, their words, and what each adds to the complexity. */
export const LIFTS: { id: CurseLift; name: string; w: number }[] = [
  { id: 'moon', name: 'until the next full moon', w: -2 },
  { id: 'gift', name: 'by a gift to the one who laid it', w: -1 },
  { id: 'blessing', name: 'by a blessing at a temple', w: 0 },
  { id: 'death', name: 'by the death of the one who laid it', w: 1 },
  { id: 'magic', name: 'by magic alone', w: 2 },
];

/** A curse's name and severity (1 to 5). */
export function curseInfo(type: string): { name: string; severity: number } | null {
  // Lycanthropy (Stage L1) is caught, not laid, but is a curse all the same.
  // Vampirism (Stage V1) is the game's own: the world's maker does not lay it (docs/design/vampirism.md).
  if (type === 'vampirism') return { name: 'The Red Thirst', severity: 5 };
  if (!LAYABLE[type] && type !== 'lycanthropy') return null;
  try {
    const c = curseType(type);
    return c ? { name: c.name, severity: c.severity } : null;
  } catch {
    return null;
  }
}

/** Whether a spell is a curse: Bind with the Curse element. */
export const isCurse = (sp: SpellData): boolean => sp.effect === 'bind' && sp.elements.includes('curse');

/** What is wrong with a curse's or a placed spell's terms (null: they are sound). */
export function termsFault(sp: SpellData, placed: boolean, lastingOk = placed): string | null {
  if (placed) {
    if (!sp.when) return 'a placed spell needs a condition (when it goes off)';
    if (sp.duration === 'instant' || sp.duration === 'held') return 'a placed spell must last a while';
  } else if (sp.when || sp.who) return 'only a placed spell has a condition';
  if (isCurse(sp)) {
    if (!sp.curse) return 'a curse needs its kind and how it may be lifted';
    const c = curseInfo(sp.curse.type);
    if (!c) return `no curse "${sp.curse.type}" that a mage can lay`;
    if (!LIFTS.some((l) => l.id === sp.curse!.lift)) return `no lifting "${sp.curse.lift}"`;
    if (sp.power < c.severity * 2) return `${c.name} needs a power of ${c.severity * 2}`;
  } else if (sp.curse) return 'only Bind with Curse lays a curse';
  if (sp.duration === 'lasting' && !lastingOk) return 'only a placed spell, Permafrost, the raised dead, a golem, a spell with an ending, a calling, a circle, stone, a grove and earth moved are lasting (a curse lasts until it is lifted)';
  return null;
}

/** What the terms add to a spell's complexity: the condition, and a curse's severity and lifting. */
export function termsWeight(sp: SpellData): number {
  let w = 0;
  if (sp.when) w += sp.when === 'cross' || sp.when === 'open' ? 2 : 1;
  if (sp.who === 'others') w += 1;
  if (sp.curse) {
    const c = curseInfo(sp.curse.type);
    w += (c?.severity ?? 1) * 2 + (LIFTS.find((l) => l.id === sp.curse!.lift)?.w ?? 0);
  }
  return w;
}

/** The conditions, in words. */
export const WHEN_WORDS: Record<NonNullable<SpellData['when']>, string> = {
  cross: 'when someone crosses it', open: 'when what is there is opened or taken', dusk: 'at dusk', dawn: 'at dawn',
};
