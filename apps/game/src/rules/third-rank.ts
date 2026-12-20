/**
 * The spells of the third rank (docs/design/magic.md, Stage M14): which spells have a work of their
 * own, and what each adds after the parts' work, as the casting (game/magic/third-rank.ts) and the
 * spell's telling (rules/spell-words.ts) both read them; and what each says.
 */
import type { SpellData } from '../actors/components';
import { compoundOf, emit, propsOf } from './magic';
import { MIST } from './shapes';

/** A work of the third rank, done in place of the parts'. */
export type ThirdWork = 'unseen' | 'sky' | 'flicker' | 'flight' | 'transfer' | 'daylight' | 'growth' | 'renew' | 'calling' | 'vines' | 'hallucinate' | 'web' | 'sandwall' | 'windwall';
/** What the third rank adds after the parts' work. */
export type ThirdAfter = 'bloom' | 'wave' | 'shatter' | 'weather' | 'breath' | 'reveal' | 'webfire';

/** Daylight wants this power. */
export const DAY_POWER = 5;

const AREA = new Set(['ground', 'aerial', 'burst', 'ball', 'cone', 'wall']);

/** A spell's own work of the third rank, if it has one (on oneself: `self`, as the reach makes it). */
export function thirdWorkOf(sp: SpellData, power = sp.power): ThirdWork | null {
  const comp = sp.elements.length === 2 ? compoundOf(sp)?.id : undefined;
  const props = new Set(propsOf(sp));
  const kind = emit(sp.emit)?.kind ?? 'target', area = AREA.has(kind), timed = sp.duration !== 'instant';
  const self = kind === 'self' || kind === 'aura';
  if (sp.focus === 'unseen') return 'unseen';
  if (sp.focus === 'sky') return 'sky';
  if (comp === 'flicker' && (sp.effect === 'protect' || sp.effect === 'alter') && self) return 'flicker';
  if (comp === 'flight' && (sp.effect === 'shape' || sp.effect === 'alter') && self) return 'flight';
  if (comp === 'blight' && sp.effect === 'create' && !self) return 'transfer';
  if (sp.effect === 'create' && sp.elements.length === 1 && props.has('bright') && power >= DAY_POWER && timed && (kind === 'aura' || area)) return 'daylight';
  if (sp.effect === 'create' && sp.elements.length === 1 && props.has('living') && area && !sp.focus) return timed ? 'growth' : 'renew';
  if (sp.effect === 'harm' && (comp === 'lightning' || comp === 'storm') && sp.duration === 'held') return 'calling';
  if (sp.effect === 'bind' && sp.toward && props.has('living') && !props.has('spiritual') && !props.has('mental')) return 'vines';
  if (sp.effect === 'alter' && comp === 'illusion' && !self) return 'hallucinate';
  if (sp.effect === 'bind' && comp === 'swarm' && area) return 'web';
  if (sp.effect === 'create' && kind === 'wall' && comp === 'sandstorm') return 'sandwall';
  if (sp.effect === 'create' && kind === 'wall' && sp.elements.length === 1 && sp.elements[0] === 'wind') return 'windwall';
  return null;
}

/** What the third rank adds after a spell's own work. */
export function thirdAfterOf(sp: SpellData): ThirdAfter[] {
  const out: ThirdAfter[] = [];
  const comp = sp.elements.length === 2 ? compoundOf(sp)?.id : undefined;
  const props = new Set(propsOf(sp));
  const kind = emit(sp.emit)?.kind ?? 'target', area = AREA.has(kind);
  if (sp.effect === 'harm' && comp === 'blight' && area) out.push('bloom');
  if (sp.effect === 'harm' && sp.elements.length === 1 && props.has('liquid') && !props.has('airy') && !props.has('cold') && (kind === 'wall' || kind === 'cone')) out.push('wave');
  if (sp.effect === 'harm' && props.has('sonic') && area) out.push('shatter');
  if (sp.effect === 'protect' && (props.has('liquid') || props.has('airy'))) out.push('weather');
  if (sp.effect === 'protect' && props.has('liquid') && !props.has('airy') && !props.has('cold')) out.push('breath');
  if (sp.effect === 'sense' && props.has('spiritual')) out.push('reveal');
  if (props.has('hot')) out.push('webfire');
  return out;
}

/** What a work of the third rank does, in words. */
export function thirdWords(sp: SpellData): string | null {
  const w = thirdWorkOf(sp);
  const resist = 'A person may resist it by Willpower, a beast by its size.';
  switch (w) {
    case 'unseen': return 'Makes the one touched (or you) unseen for its time: a person or a beast unseen is not drawn and is struck at the harder, until See Invisibility, a Sense of the Spirit or a splash shows them.';
    case 'sky': {
      const el = new Set(sp.elements), frozen = el.has('water') && sp.form === 'frozen', up = sp.dir === 'grow';
      const bits = [...(el.has('water') && !frozen ? [up ? 'rain begun' : 'rain stopped and the clouds parted'] : []), ...(el.has('wind') ? [up ? 'the wind raised' : 'the wind calmed'] : []), ...(el.has('fire') ? [`the air ${up ? 'warmer' : 'colder'} by two degrees a point of power`] : []), ...(frozen ? [`the air ${up ? 'colder' : 'warmer'} by two degrees a point of power`] : [])];
      return `Turns the weather over the country about (six kilometres) from the next hour, for its time (a day at most): ${bits.join(', ') || 'as its elements say'}.`;
    }
    case 'flicker': return 'You flicker in and out of the world for its time: one blow in three at you goes to nothing, and you are set down a pace or two away.';
    case 'flight': return 'You fly for its time (ten minutes, and five more a point of power, at most): over hedges, fences, low walls, water, pits and traps, and across rivers on the travel map.';
    case 'transfer': return 'You give of your own life (a wound of your own, by the power), and the one touched is healed twice as much.';
    case 'daylight': return 'The light of day for its time, about you (sent as an aura: eight paces and one a point of power) or over the place: unnatural darkness in it is put out, and night-loving monsters (the undead, the cursed, trolls) are seared and flee it.';
    case 'growth': return 'Growth bursts from the ground over the area for its time, thick and tangled: those in it are slowed.';
    case 'renew': return 'The herbs and plants of the place leaf and flower again, ready to gather, whatever was picked.';
    case 'calling': return 'Held, it calls a storm: a bolt of lightning now and each six seconds while you hold it, at a foe fighting you (or the one struck); outdoors only, and half as hard again in a thunderstorm.';
    case 'vines': return `Vines drag those struck to your side and hold them fast. ${resist}`;
    case 'hallucinate': return `Those struck see phantoms for its time: half the blows they aim at you go to nothing; beasts bolt. ${resist}`;
    case 'web': return 'Strings sticky webbing over the area for its time: it catches and holds those in it, and burns away at a touch of fire.';
    case 'sandwall': return 'Raises a wall of whirling sand for its time: it hides what is behind it, and blinds and scours those who go in.';
    case 'windwall': return 'Raises a wall of roaring wind for its time: missiles shot through it are turned aside three times in four, and those who walk in are pushed back.';
  }
  return null;
}

/** What the third rank adds, in words (the spell's "Also" line). */
export function thirdAlsoWords(sp: SpellData): string | null {
  const bits = thirdAfterOf(sp).map((a) => ({
    bloom: 'what withers in those struck heals you and your servants nearby',
    wave: 'a wave throws the struck back two paces (three from deep water), knocks them down from power 4, soaks them and drowns fires',
    shatter: 'shatters what is brittle there (windows, urns, crates, barrels, ice, crystal; from power 6 statues and locks), may break fragile things carried by those struck, and strikes a golem doubly',
    weather: 'keeps rain and wind off you for its time',
    breath: 'lets you breathe water as air',
    reveal: 'shows those unseen near you',
    webfire: '',
  })[a]).filter(Boolean);
  return bits.length ? `${bits.join('; ')}.`.replace(/^./, (c) => c.toUpperCase()) : null;
}

/** Whether a form spell takes the form of mist. */
export const isMistSpell = (sp: SpellData): boolean => sp.focus === 'form' && sp.shape === MIST;
