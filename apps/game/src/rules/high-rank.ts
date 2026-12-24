/**
 * The spells of the fourth, fifth and sixth ranks (docs/design/magic.md, Stage M15): which spells
 * have a work of their own (`highWorkOf`) and what is added after the parts' work (`highAfterOf`),
 * as the casting (game/magic/high-rank.ts) and the spell's telling (rules/spell-words.ts) read them;
 * and the words of each.
 */
import type { SpellData } from '../actors/components';
import { compoundOf, emit, propsOf } from './magic';

/** A work of the high ranks, done in place of the parts'. */
export type HighWork =
  | 'calling' | 'snakes' | 'contagion' | 'whirlpool' | 'memory' | 'passwall' | 'moveearth' | 'lantern' | 'circle' | 'treeway'
  | 'weary' | 'blades' | 'grove' | 'eyebite' | 'way' | 'stone' | 'prison' | 'truesight' | 'beam' | 'lore';
/** What the high ranks add after the parts' work. */
export type HighAfter = 'combust' | 'unmake' | 'craters' | 'armour' | 'moon';

/** The power at which a spell of memory reaches back a day, earth is moved, a lore tells of people and places, and true seeing sees all. */
export const MEMORY_POWER = 5, EARTH_POWER = 5, LORE_POWER = 5, TRUE_POWER = 6;
/** The elements that call an elemental (with the Spirit), and the elemental each calls. */
export const ELEMENTALS: Record<string, string> = { fire: 'fire_elemental', water: 'water_elemental', wind: 'air_elemental', earth: 'earth_elemental' };
/** The power an elemental asks. */
export const ELEMENTAL_POWER = 5;

const AREA = new Set(['ground', 'aerial', 'burst', 'ball', 'cone', 'wall']);

/** A spell's own work of the high ranks, if it has one. */
export function highWorkOf(sp: SpellData, power = sp.power): HighWork | null {
  const comp = compoundOf(sp)?.id;
  const props = new Set(propsOf(sp));
  const kind = emit(sp.emit)?.kind ?? 'target', area = AREA.has(kind), timed = sp.duration !== 'instant';
  const self = kind === 'self' || kind === 'aura';
  const one = sp.elements.length === 1 ? sp.elements[0] : null;
  if (sp.focus === 'calling') return 'calling';
  if (sp.focus === 'circle') return 'circle';
  if (sp.focus === 'way') return 'way';
  if (sp.focus === 'stone') return 'stone';
  if (sp.focus === 'lore' && power >= LORE_POWER) return 'lore';
  if (sp.focus) return null;
  if (sp.effect === 'alter' && one === 'life' && !self) return 'snakes';
  // By touch (Plague Touch); a Plague sent further is the Plague of Stage M5 (game/magic/magic.ts).
  if (sp.effect === 'harm' && comp === 'plague' && kind === 'touch') return 'contagion';
  if (sp.effect === 'shape' && one === 'water' && (sp.form ?? 'flowing') === 'flowing' && area && timed) return 'whirlpool';
  if (sp.effect === 'shape' && one === 'mind' && !self && power >= MEMORY_POWER) return 'memory';
  if (sp.effect === 'shape' && (one === 'earth' || comp === 'rift') && kind === 'touch') return 'passwall';
  if (sp.effect === 'shape' && one === 'earth' && (kind === 'ground' || kind === 'ball' || kind === 'burst') && power >= EARTH_POWER) return 'moveearth';
  if (sp.effect === 'create' && comp === 'moonlight' && self && timed) return 'lantern';
  if (sp.effect === 'shape' && comp === 'treeway') return 'treeway';
  if (sp.effect === 'alter' && one === 'death' && (kind === 'cone' || kind === 'burst' || kind === 'ball')) return 'weary';
  if (sp.effect === 'create' && comp === 'blades' && area && timed) return 'blades';
  if (sp.effect === 'protect' && one === 'life' && (kind === 'ground' || kind === 'ball' || kind === 'burst' || kind === 'aerial') && timed) return 'grove';
  // At one (a Waking Nightmare over an area is the ninth rank's: rules/top-rank.ts).
  if (sp.effect === 'bind' && comp === 'nightmare' && sp.duration === 'held' && (kind === 'target' || kind === 'touch')) return 'eyebite';
  if (sp.effect === 'bind' && comp === 'illusion' && !self) return 'prison';
  if (sp.effect === 'alter' && one === 'spirit' && kind === 'self' && power >= TRUE_POWER) return 'truesight';
  // A harming spell held strikes again every few seconds (Lightning from the Sky has its own: rules/third-rank.ts).
  if (sp.effect === 'harm' && sp.duration === 'held' && comp !== 'lightning' && comp !== 'storm' && !props.has('mental')) return 'beam';
  return null;
}

/** What the high ranks add after a spell's own work. */
export function highAfterOf(sp: SpellData): HighAfter[] {
  const out: HighAfter[] = [];
  const comp = compoundOf(sp)?.id;
  const props = new Set(propsOf(sp));
  const kind = emit(sp.emit)?.kind ?? 'target';
  if ((sp.effect === 'alter' || sp.effect === 'harm') && props.has('hot') && kind !== 'self') out.push('combust');
  if (sp.effect === 'harm' && comp === 'unmaking') out.push('unmake');
  if (sp.effect === 'harm' && comp === 'starfall' && AREA.has(kind)) out.push('craters');
  if (sp.effect === 'protect' && (kind === 'self' || kind === 'aura') && (props.has('hot') || props.has('cold') || props.has('corrosive') || comp === 'lightning' || comp === 'thorns')) out.push('armour');
  if (sp.effect === 'harm' && comp === 'moonlight') out.push('moon');
  return out;
}

/** What a work of the high ranks does, in words. */
export function highWords(sp: SpellData): string | null {
  const w = highWorkOf(sp);
  const resist = 'A person may resist it by Willpower, a beast by its size.';
  const el = new Set(sp.elements);
  switch (w) {
    case 'calling': {
      const els = sp.elements.filter((e) => ELEMENTALS[e]);
      return els.length && el.has('spirit') && !el.has('life')
        ? `Calls an elemental of ${els.join(' and ')} out of nowhere to serve you for its time (power ${ELEMENTAL_POWER} at least); one called thing at a time.`
        : 'Calls a beast of a kind you know (or of one about you) out of nowhere to serve you for its time, the strongest the power allows (twice its size); one called thing at a time.';
    }
    case 'snakes': return 'Staves, poles, sticks, arrows and firewood lying at the place become serpents that serve you for its time (one for every two points of power, at most four), and wood again after.';
    case 'contagion': return `Lays a real sickness on the one touched (a cold at little power, the flux from 4, the pox from 6, the plague from 8), as any illness runs: it may spread. ${resist.replace('Willpower', 'Constitution')}`;
    case 'whirlpool': return 'A whirlpool turns in the water there for its time: every three seconds those in it are drawn a pace towards its heart, and choke there.';
    case 'memory': return `Those struck forget what you did in the last day, and may forget you altogether: what they thought of you, and any crime of yours they saw. ${resist}`;
    case 'passwall': return 'Opens a passage through the wall touched, a pace deep and one more for every three points of power, for its time; any may use it, and it pushes out whoever is in it as it closes.';
    case 'moveearth': return 'Moves the earth over the area: its heart dug into a ditch, its edge heaped into a bank of earth. Lasting, the change stays; else it settles back when its time is up.';
    case 'lantern': return 'A lantern of moonlight about you for its time: it lights the way, shows those unseen within its light, and the undead and spirits keep from it.';
    case 'circle': return sp.effect === 'create'
      ? 'Draws a circle of passage where you stand, under the open sky, for its time (lasting with an anchor): you may step to it later from anywhere.'
      : 'Steps you, and your servants beside you, to a circle you drew or to the circle of a college of which you are a member; choose the circle when you cast it.';
    case 'treeway': return `Steps you into a tree beside you and out of another in sight, up to ${10 * sp.power} paces away.`;
    case 'weary': return `Wears out those struck for its time: slowed, and their blows the weaker. ${resist}`;
    case 'blades': return 'Raises a barrier of whirling blades for its time: whoever passes through it is cut.';
    case 'grove': return 'Makes the place a grove for its time (lasting with an anchor): brambles catch your foes who come into it, and you and yours heal there.';
    case 'eyebite': return `Held, your gaze is a curse: now and every six seconds while you hold it, a foe in sight falls asleep. ${resist}`;
    case 'way': return 'Shows you the way to a known town or city: the route is laid on the travel map, and you do not lose your way while it lasts.';
    case 'stone': return sp.dir === 'grow'
      ? `Turns flesh to stone: those struck are slowed, then held, and a statue after three failures to resist, as long as the stone lasts (lasting, until undone). ${resist}`
      : 'Turns stone back to flesh: one turned to stone, or (in a ruin or below the ground) a statue that was once a traveller.';
    case 'prison': return `Shuts the mind of the one struck in a cell of its own making: held for its time, and each time they fight free of it they take a wound of the mind. ${resist}`;
    case 'truesight': return 'You see things as they are for its time: those unseen, and the hidden doors, traps and caches about you.';
    case 'beam': return 'Held, it strikes again every six seconds while you hold it, where it was sent or at the one it was sent at (right-click a place to send it there).';
    case 'lore': return 'Cast at a person, it tells you who they truly are: their people, trade, household and faith, their nature, the bonds they keep (the secret ones too), and any curse or sickness; cast at a place, what it is. On a thing carried, as any lore.';
  }
  return null;
}

/** What the high ranks add, in words (the spell's "Also" line). */
export function highAlsoWords(sp: SpellData): string | null {
  const bits = highAfterOf(sp).map((a) => ({
    combust: 'what burns on those struck catches: fire-pots, grenades and black powder they carry go off',
    unmake: 'what it kills turns to dust, its gear falling; doors, barricades and walls made by magic on its line are unmade (stone walls from power 6)',
    craters: 'the ground where it falls smoulders a while',
    armour: 'whoever strikes you takes a wound of its element in return',
    moon: 'those in another shape are called back to their own',
  })[a]);
  return bits.length ? `${bits.join('; ')}.`.replace(/^./, (c) => c.toUpperCase()) : null;
}
