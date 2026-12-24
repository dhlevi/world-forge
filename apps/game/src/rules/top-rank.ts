/**
 * The spells of the seventh, eighth and ninth ranks (docs/design/magic.md, Stage M16): which spells
 * have a work of their own (`topWorkOf`) and what is added after the parts' work (`topAfterOf`), as
 * the casting (game/magic/top-rank.ts) and the spell's telling (rules/spell-words.ts) read them; the
 * words of each; and the boons a wish may grant.
 */
import type { SpellData } from '../actors/components';
import { compoundOf, emit } from './magic';

/** A work of the top ranks, done in place of the parts'. */
export type TopWork = 'finger' | 'image' | 'regenerate' | 'resurrect' | 'clone' | 'feeble' | 'iron' | 'invulnerable' | 'prism' | 'timestop' | 'wail' | 'weird' | 'wish';
/** What the top ranks add after the parts' work. */
export type TopAfter = 'wilt' | 'drift';

/** The power each asks: Pointing Death, Grow Anew and Resurrection 7; Empty the Mind 8; Invulnerability, Stop Time and the Wail 9. */
export const FINGER_POWER = 7, REGROW_POWER = 7, RAISE_POWER = 7, FEEBLE_POWER = 8, TOP_POWER = 9;
/** How long one dead may lie and still be brought back (seconds), and the temple's fee for it (copper). */
export const RAISE_DAYS = 10, TEMPLE_FEE = 3000;
/** How long a second body takes to grow (seconds). */
export const CLONE_GROWS = 60 * 86400;
/** Time stopped: so many seconds of the caster's own doing, and two more for each point of power. */
export const STOP_S = 6, STOP_PER = 2;
/** A feeblemind lasts at most so long (seconds); a Willpower check each week. */
export const FEEBLE_S = 30 * 86400, FEEBLE_CHECK = 7 * 86400;

/** The boons a wish may grant (with a place, a town by its id). */
export const BOONS: Record<string, string> = {
  heal: 'every wound and illness healed',
  curses: 'every curse on you and what you carry lifted',
  limb: 'every part you have lost restored',
  coin: 'a thousand copper in your purse',
  place: 'set down at a known town',
};
/** What a wish costs: years of life (a boon, a spell), the days of weakness after, and one time in so many the power to wish is lost. */
export const WISH_YEARS = { boon: 3, spell: 1 } as const, WISH_DAYS = 7, WISH_LOST = 3;

const AREA = new Set(['ground', 'aerial', 'burst', 'ball', 'cone', 'wall']);

/** A spell's own work of the top ranks, if it has one. */
export function topWorkOf(sp: SpellData, power = sp.power): TopWork | null {
  const comp = compoundOf(sp)?.id;
  const kind = emit(sp.emit)?.kind ?? 'target', area = AREA.has(kind);
  const self = kind === 'self' || kind === 'aura';
  const one = sp.elements.length === 1 ? sp.elements[0] : null;
  if (sp.focus === 'clone') return 'clone';
  if (sp.focus === 'iron') return 'iron';
  if (sp.focus === 'wish') return 'wish';
  if (sp.focus) return null;
  if (sp.effect === 'harm' && one === 'death' && (kind === 'target' || kind === 'touch') && power >= FINGER_POWER) return 'finger';
  if (sp.effect === 'create' && comp === 'illusion' && sp.duration === 'held' && !self) return 'image';
  if (sp.effect === 'create' && one === 'life' && (kind === 'touch' || kind === 'self') && sp.duration !== 'instant' && power >= REGROW_POWER) return 'regenerate';
  if (sp.effect === 'unbind' && one === 'death' && kind === 'touch' && power >= RAISE_POWER) return 'resurrect';
  if (sp.effect === 'alter' && one === 'mind' && !self && power >= FEEBLE_POWER) return 'feeble';
  if (sp.effect === 'protect' && one === 'spirit' && kind === 'self' && sp.duration === 'held' && power >= TOP_POWER) return 'invulnerable';
  if (sp.effect === 'create' && comp === 'prism' && (area || kind === 'wall') && sp.duration !== 'instant') return 'prism';
  if (sp.effect === 'alter' && one === 'time' && kind === 'self' && power >= TOP_POWER) return 'timestop';
  if (sp.effect === 'harm' && comp === 'wail' && power >= TOP_POWER) return 'wail';
  if (sp.effect === 'bind' && comp === 'nightmare' && sp.duration === 'held' && area) return 'weird';
  return null;
}

/** What the top ranks add after a spell's own work. */
export function topAfterOf(sp: SpellData): TopAfter[] {
  const out: TopAfter[] = [];
  const comp = compoundOf(sp)?.id;
  const kind = emit(sp.emit)?.kind ?? 'target', area = AREA.has(kind);
  if (sp.effect === 'harm' && comp === 'blight' && area) out.push('wilt');
  if (sp.effect === 'create' && comp === 'firestorm' && area && sp.duration !== 'instant') out.push('drift');
  return out;
}

/** What a work of the top ranks does, in words. */
export function topWords(sp: SpellData): string | null {
  const resistCon = 'A person may resist it by Constitution, a beast by its size.';
  switch (topWorkOf(sp)) {
    case 'finger': return `Death at a touch of the finger: the one struck dies outright, or, resisting, takes a grievous withering. A person it kills rises as one of the risen dead and serves you for a day. ${resistCon}`;
    case 'image': return 'Held, an image of you stands at the place sent: foes go at it, and you see and hear from where it stands while you hold it.';
    case 'regenerate': return 'The one touched (or you) heals fast for its time, and every part they have lost grows back by its end.';
    case 'resurrect': return `Brings the dead back to life: a person whose body lies beside you, dead ${RAISE_DAYS} days at most. It uses up a gem of quality, and they rise weak, owing you their life.`;
    case 'clone': return `Grows a second body of yours where you stand (it takes ${CLONE_GROWS / 86400} days, and an anchor): if you die once it is grown, you wake in it, with nothing, wherever it lies. One at a time.`;
    case 'feeble': return `Breaks the mind of the one struck: no spells, no sensible speech or dealing, until Unbind with the Mind lifts it, or (a Willpower check each week) a month passes. ${resistCon.replace('Constitution', 'Willpower')}`;
    case 'iron': return 'Your body becomes living iron for its time: blows and fire mostly turned (a quarter gets through), no breath needed (you cannot drown), and you move slowly.';
    case 'invulnerable': return 'Held, nothing harms you: no wound of any kind lands while you hold it.';
    case 'prism': return 'Raises a wall of split light for its time: it hides what is behind it, turns three missiles in four, and burns, chills, eats armour and blinds whoever passes.';
    case 'timestop': return `The world stands still about you: for ${STOP_S} seconds and ${STOP_PER} more for each point of power of your own doing, no one and nothing else moves. Harming or touching another ends it.`;
    case 'wail': return `A wail of the dead: each one it reaches dies outright, or, resisting, takes a grievous withering. ${resistCon}`;
    case 'weird': return 'Held, each one in the area sees their worst fear: every six seconds those who have not yet shaken it off are terrified and take a wound of the mind.';
    case 'wish': return `A wish: choose a boon (${Object.values(BOONS).join('; ')}), or any spell of the eighth rank or lower, which comes to your mind to cast once whatever its parts. It costs years of your life (${WISH_YEARS.boon} for a boon, ${WISH_YEARS.spell} for a spell), a week of weakness, and one time in ${WISH_LOST} the power to wish, for ever.`;
  }
  return null;
}

/** What the top ranks add, in words. */
export function topAlsoWords(sp: SpellData): string | null {
  const bits = topAfterOf(sp).map((a) => ({
    wilt: 'the plants where it falls wither: herbs spent, and trees die',
    drift: 'the burning cloud drifts a pace away from you every six seconds',
  })[a]);
  return bits.length ? `${bits.join('; ')}.`.replace(/^./, (c) => c.toUpperCase()) : null;
}
