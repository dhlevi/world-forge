/**
 * What a spell will do, said before it is cast (from play, 13 December 2026: the spell book and the
 * spellcraft table told a spell's parts, but not what would come of them). The lines follow the
 * branches of `Spellcasting.apply` (game/magic/magic.ts), the magic of the body (game/magic/body-magic.ts),
 * servants (game/magic/servants.ts), curses (game/magic/cursing.ts) and sigils (game/magic/sigils.ts); a change to
 * what a spell does there should be told here too.
 *
 * The numbers are those of the spell as written; a better casting may add to its power.
 */
import { isMistSpell, thirdAlsoWords, thirdWords } from './third-rank';
import { highAlsoWords, highWords } from './high-rank';
import { topAlsoWords, topWords } from './top-rank';
import { flameWords, looseAlsoWords } from './loose-ends';
import { CURSE_DOES, curseInfo, LIFTS, WHEN_WORDS } from './cursing';
import { namedUse } from './sigils';
import { compoundOf, duration, emit, focus, propsOf } from './magic';
import { aForm, formGifts, formOf, meldOf } from './shapes';
import { ENDS_WORDS, ONLY_WORDS, TRIGGER_WORDS } from './conditions';
import { cellOf, HAZE_RIDERS, lingers, OWN_WORK, ownWorkOf, riderWords, ridersOf, signatureOf, zoneOf } from './spell-effects';
import type { SpellData } from '../actors/components';

/** One line of a spell's telling: what it is about, and what it says. */
export interface SpellLine {
  label: string;
  text: string;
}

/** The wound severity a harming spell gives at a power, before resistances (game/magic/magic.ts woundsFor). */
export const harmSev = (power: number): number => 2 + power * 1.6;

/** A wound's severity in words: a dagger's thrust is about 5. */
export function sevWords(sev: number): string {
  if (sev < 4) return 'a light wound';
  if (sev < 8) return 'a wound like a dagger thrust';
  if (sev < 12) return 'a serious wound, like a sword stroke';
  if (sev < 17) return 'a grievous wound';
  return 'a wound that may kill outright';
}

/** The wounds of a harming spell, by its properties: kind, severity and cause (as game/magic/magic.ts gives them). */
export function harmWounds(sp: SpellData, power = sp.power): { kind: string; sev: number; cause: string; note?: string }[] {
  const props = new Set(propsOf(sp));
  const sev = harmSev(power);
  const out: { kind: string; sev: number; cause: string; note?: string }[] = [];
  if (props.has('hot')) out.push({ kind: 'burn', sev, cause: 'fire', note: 'double against beasts that fear fire' });
  if (props.has('cold')) out.push({ kind: 'frostbite', sev, cause: 'frost' });
  if (props.has('corrosive')) out.push({ kind: 'burn', sev: sev * 0.9, cause: 'acid' });
  if (props.has('forceful') && !out.length) out.push({ kind: sev > 10 ? 'crushing' : 'bruise', sev, cause: 'force' });
  if (props.has('liquid') && !out.length) out.push({ kind: 'bruise', sev: sev * 0.6, cause: 'a blast of water' });
  if (props.has('sonic')) out.push({ kind: 'bruise', sev: sev * 0.5, cause: 'sound' });
  if (props.has('bright')) out.push({ kind: 'burn', sev: sev * 0.4, cause: 'light', note: 'five times as much against the undead' });
  if (props.has('dark') && !out.length) out.push({ kind: 'frostbite', sev: sev * 0.7, cause: 'the chill of the dark' });
  if (props.has('dead') || props.has('accursed') || props.has('living')) out.push({ kind: 'bruise', sev: sev * 0.9, cause: 'withering', note: props.has('dead') ? 'little against the undead' : undefined });
  if (props.has('temporal') && !out.length) out.push({ kind: 'bruise', sev: sev * 0.8, cause: 'years laid on in a moment' });
  if (props.has('spatial') && !out.length) out.push({ kind: 'cut', sev, cause: 'space torn' });
  if (props.has('spiritual') && !out.length) out.push({ kind: 'burn', sev, cause: 'spirit fire', note: 'only monsters' });
  return out;
}

const round = (n: number) => Math.round(n * 10) / 10;

/** How long a spell's work lasts, in words. */
function lastsWords(sp: SpellData, floor = 60, fallback?: string): string {
  const d = duration(sp.duration);
  if (!d) return '';
  if (d.seconds === -1) return fallback ?? 'while you hold it (it drains the mind as it is held)';
  if (d.seconds === -2) return 'for good';
  const s = Math.max(floor, d.seconds);
  if (s < 120) return `${s} seconds`;
  if (s < 7200) return `${Math.round(s / 60)} minutes`;
  if (s < 172800) return `${Math.round(s / 3600)} hours`;
  return `${Math.round(s / 86400)} days`;
}

/** Whether the spell falls on the caster (self or aura) rather than on another. */
const onSelf = (sp: SpellData) => ['self', 'aura'].includes(emit(sp.emit)?.kind ?? '');

/** The lines of `doesWords` that mean nothing came of the effect's own work (Stage M9: the table's cell is told instead). */
const NOTHING = /^(Takes, but|A ward against nothing|Touches those struck, but binds nothing|Strikes, but nothing)/;

/** What the spell does, in a sentence or two: the effect's own work, or where it has nothing for the properties, the table's cell (Stage M9). */
function doesWords(sp: SpellData): string {
  const own = ownWords(sp);
  if (!NOTHING.test(own)) return own;
  if (sp.effect === 'unbind') return `Undoes what magic of its kind made or laid there: things made and lingering areas, the spells of its kind on you or those struck, and what burns or eats at them${new Set(propsOf(sp)).has('dead') ? '; the undead are harmed, as the spell that holds them loosens' : ''}.`;
  const c = cellOf(sp.effect, propsOf(sp));
  return c ? `${c.cell.says.charAt(0).toUpperCase()}${c.cell.says.slice(1)}.` : own;
}

/** The effect's own work, in words (the branches of game/magic/magic.ts `work`). */
function ownWords(sp: SpellData): string {
  const props = new Set(propsOf(sp)), has = (p: string) => props.has(p);
  const self = onSelf(sp), comp = compoundOf(sp)?.id;
  const resist = 'A mind may resist it: a person by Willpower, a beast by its size, against the power.';
  // The high ranks' own works (Stage M15), then the third rank's (Stage M14).
  const flame = flameWords(sp);
  if (flame) return flame;
  const top = topWords(sp);
  if (top) return top;
  const hi = highWords(sp);
  if (hi) return hi;
  const t3 = thirdWords(sp);
  if (t3) return t3;
  if (isMistSpell(sp)) return 'You (or one struck, who may resist by Willpower) become a drifting mist for its time: through the cracks of doors, bars and grates; blows pass half through you and fire not at all; you go slowly, and have no hands, speech or spells. Change back at will with Shift+A; past a day, the mind may slip.';
  // A compound of two's own work (Stage M11: Vertigo, Swarm).
  const own2 = ownWorkOf(sp);
  if (own2) return OWN_WORK[own2].says;
  // The compounds of three.
  if (comp === 'firestorm' && sp.effect === 'harm') return 'Burns and batters those it strikes, and cinders may set grass, scrub and heath alight where it falls.';
  if (comp === 'tempest' && sp.effect === 'harm') return 'Strikes with lightning and thunder: those struck are stunned for a few seconds, and the lightning leaps on to two more within three paces, a little weaker.';
  if (comp === 'permafrost' && sp.effect === 'create') return `Raises a wall of ice that does not melt with the weather${sp.duration === 'lasting' ? '; lasting, it holds for good, spending an anchor stone' : ', standing ten times as long as the spell would'}.`;
  if (comp === 'plague') return 'Gives those struck the plague, and seeds it among the people of the place; beasts are withered instead. A crime wherever it is seen.';
  if (comp === 'nightmare' && (sp.effect === 'bind' || sp.effect === 'alter')) return `Fills the mind with horror: beasts bolt, people flee and will not sleep restfully that night. Cast on yourself, the horror turns on you. ${resist}`;
  // A form taken (Stage M8).
  if (sp.focus === 'form') {
    const s = formOf(sp);
    if (!s) return 'Takes the form of a beast you know: choose which.';
    const meld = meldOf(sp.power);
    const g = formGifts(s);
    const gifts = [...(g.regrows ? ['its wounds close as you watch'] : []), ...(g.warded ? ['steel bites it little'] : []), ...(g.weak.length ? [`${g.weak.join(' and ')} ${g.weak.length > 1 ? 'are' : 'is'} its bane`] : [])];
    const things = meld === 'all' ? 'all you wear and carry melds into it' : meld === 'worn' ? 'what you wear melds into it (and still guards you); what you hold and the pack fall' : 'what you wear and carry falls where you change';
    return `You (or one struck, who may resist by Willpower) take the form of ${aForm(s)}: its body, pace, senses and teeth or claws, your own mind; no hands, speech or spells. ${things[0].toUpperCase()}${things.slice(1)}.${gifts.length ? ` As a monster, ${gifts.join('; ')}.` : ''} Change back at will with Shift+A; past a day, the mind may slip.`;
  }
  // The magic of the body.
  if (sp.focus) {
    const fc = focus(sp.focus);
    const BY: Record<string, string> = {
      clean: 'Washes dirt, blood and stains from the body and the clothes worn.',
      hair: sp.dir === 'shed' ? 'The hair falls away, more with more power.' : 'The hair grows, more with more power.',
      beard: sp.dir === 'shed' ? 'The beard falls away, more with more power.' : 'The beard grows, more with more power.',
      scars: 'The marks of old wounds fade. A brand fades too, and to be found unbranded is a crime.',
      face: 'Gives a face of your making: those who know you will not, until it runs out or a sharp eye sees through it (mages more easily).',
      limb: 'A part severed or ruined begins to regrow, slowly, over days.',
      sex: 'The body becomes a man\'s or a woman\'s, for good.',
      // Stage M11: the cantrips.
      regard: `A person struck thinks well of you, as a friend would, for ${lastsWords(sp, 60, '10 minutes')}. A mind may resist it by Willpower, and feels it reach for them. When it ends they may see that it was magic (Willpower against the power), and think the worse of you.`,
      deed: `A glimpse of what is to come: the next thing you (or one you touch) try within ${lastsWords(sp, 60, 'as long as you hold it')} goes the better, by ${sp.power * 4}.`,
      wear: `Mends a thing you carry, the most worn first unless you choose one: ${sp.power * 15} in 100 of its wear turned back.`,
      words: 'Your words go to one in sight within its reach, and theirs come back to you, unheard by anyone else: you may talk with them as if you stood beside them.',
      // Stage M12.
      voice: `Your voice booms and carries, for ${lastsWords(sp, 60, 'as long as you hold it')}: ${sp.power * 4} better at Intimidation and Leadership, and heard far off.`,
      tongues: `Every tongue spoken is understood, and every script read, for ${lastsWords(sp, 60, 'as long as you hold it')} (as one who knows it well; not as one born to it).`,
      lore: 'Cast at a thing you carry: tells what it is, the spell laid in it and its charges, a curse on it and how it may be lifted, a brew\'s virtues, or an ingredient\'s (learnt for good).',
      food: `Plain bread is made in your hands: ${sp.power} loaves, a meal each, that will be stale by tomorrow.`,
      familiar: 'Calls a familiar: a small beast of the land, a spirit in its shape, that follows you and stays until you dismiss it (one at a time). It does not fight, and flees from harm.',
      // Stage M13.
      metal: `The metal those struck wear or hold heats until it burns them, every three seconds for ${lastsWords(sp, 12, '2 minutes')}; those who wear none are untouched.`,
      trait: `Raises ${sp.trait ?? 'a trait'} by ${Math.min(6, sp.power)}, on you or one you touch, for ${lastsWords(sp, 60, 'as long as you hold it')}.`,
      size: sp.dir === 'shed' ? `Shrinks you or the one struck to half their size, for ${lastsWords(sp, 60, 'as long as you hold it')}: weaker but quicker, harder to strike, and their blows the lighter. An unwilling one may resist.` : `Grows you or the one struck to half as big again, for ${lastsWords(sp, 60, 'as long as you hold it')}: stronger but clumsier, easier to strike, and their blows the heavier. An unwilling one may resist.`,
      message: 'Cast towards one of your people far off (the cast window names them): your familiar, or a small beast near, carries your word to them, as fast as it can go. Word sent answers those who wait to hear from you.',
      bond: `Cast at your familiar or a beast that serves you: you see what it sees, wherever it is on the map, for ${lastsWords(sp, 60, 'as long as you hold it')}.`,
    };
    return BY[sp.focus] ?? fc?.about ?? 'Works on the body.';
  }
  // A curse, and a spell through a sigil.
  if (sp.curse && has('accursed')) {
    const c = curseInfo(sp.curse.type);
    const lift = LIFTS.find((l) => l.id === sp.curse!.lift)?.name ?? '';
    return `Lays ${c?.name ?? 'a curse'}: ${CURSE_DOES[sp.curse.type] ?? 'ill fortune'}. It is lifted ${lift}. ${resist} Cursing is a crime.`;
  }
  // The dead raised, a beast summoned.
  if (sp.effect === 'bind' && has('dead') && !sp.curse) return `Raises the dead body nearest the spot to serve you: it follows, waits or fights at your word${sp.duration === 'lasting' ? ', for good' : `, for ${lastsWords(sp)}`}. Raising the dead is a crime where it is seen.`;
  if (sp.effect === 'bind' && has('living') && has('spiritual')) return `Summons a beast of the land to serve you, or binds the beast struck: it follows, waits or fights at your word for ${lastsWords(sp)}.`;
  switch (sp.effect) {
    case 'harm': {
      if (has('mental') && props.size <= 2) return `Strikes the mind, not the body: beasts and people reel and flee. ${resist}`;
      const w = harmWounds(sp);
      if (!w.length) return 'Strikes, but nothing in it can wound.';
      return `Wounds each one it strikes: ${w.map((x) => `${x.kind} by ${x.cause}`).join(', ')}. Warded monsters take half; those that fear fire take double from it.`;
    }
    case 'create':
      if (has('living')) return `Closes wounds: up to ${sp.power * 4} points of wound severity, the worst first, binding them and easing infection.`;
      if (comp === 'illusion') return 'An image of your making takes shape where it is sent: a figure, a beast, a noise of feet.';
      if (has('bright')) return self ? `A light gathers about you, for ${lastsWords(sp, 60, 'as long as you hold it')}.` : sp.duration === 'held' ? 'Points of light hang where they are sent, and keep their places about you as you go, as long as you hold it.' : `A point of light hangs where it is sent, for ${lastsWords(sp)}.`;
      if (has('solid') && has('cold') && !has('hot') && sp.emit !== 'wall' && (emit(sp.emit)?.area ?? 0) > 0) return `Spreads slick ice over the ground it reaches${lingers(sp) ? '' : ', for a minute at least'}: it slows, bites, and may trip those on it.`;
      if (has('liquid') && has('airy') && !has('hot') && !has('forceful')) return 'A mist gathers into a fog that hides all within and behind it.';
      if (has('solid') && has('airy') && !has('hot')) return 'A whirl of dust and grit tears across, throwing back those it strikes.';
      if (has('solid') && !has('hot')) return `Raises a wall of ${has('cold') ? 'ice' : 'earth and stone'} where there is room, for ${lastsWords(sp, 60, '10 minutes')}.`;
      if (has('liquid') && !has('airy')) return 'Clear water wells up: waterskins carried are filled and made clean, and a fire there is put out.';
      if (has('hot')) return `Flames leap up: a fire laid there catches, and those struck are burnt at half the power (${sevWords(harmSev(Math.max(1, Math.round(sp.power / 2))))}).`;
      if (has('airy')) return `A gust throws back those struck ${1 + Math.floor(sp.power / 3)} paces.`;
      if (has('sonic')) return 'A voice calls out where it is sent: people turn to it, and beasts start.';
      return 'Takes, but nothing of this kind comes of it yet.';
    case 'shape':
      if (has('forceful') && !has('solid') && self) return `You float a hand's breadth above the ground, over water, pits and traps, for ${lastsWords(sp, 30, 'as long as you hold it')} (ten minutes at most).`;
      if (has('solid') && !has('hot') && !has('airy') && !has('cold')) return 'Shapes the ground: rubble, stones or a boulder sink away, or bare earth draws back into a pit.';
      if (has('spatial')) return `You step through space to the place chosen, if there is room there${comp === 'rift' ? ' (a Rift reaches 30 paces, and through a wall close by)' : ' and you can see it'}.`;
      if (has('liquid') && has('airy') && !has('forceful') && !has('hot') && !self) return `You fold into mist and step out at the place chosen, up to ${3 + sp.power} paces off and in sight; the mist lingers where you were.`;
      if ((has('liquid') && !has('corrosive')) || has('hot')) return `Bends ${has('liquid') ? 'water' : 'flame'}: a fire there is put out${has('hot') && !has('liquid') ? `, or a laid fire is lit; sent at a place with no fire, it draws the nearest fire within ${3 + sp.power} paces of it there` : has('hot') ? ', or a laid fire is lit' : ''}.`;
      if (has('forceful') && !has('solid') && !has('airy') && !self && !['instant', 'lasting'].includes(sp.duration)) return `Lifts those struck helpless into the air, for ${lastsWords(sp, 10, '10 minutes')} (ten minutes at most). ${resist}`;
      if (sp.elements.length === 1 && sp.elements[0] === 'wind' && !self) return `Throws back those struck ${1 + Math.floor(sp.power / 3)} paces; cast at an empty place, you leap there, up to ${2 + Math.ceil(sp.power / 2)} paces, over pits, water and whatever lies between.`;
      if (has('forceful') || has('airy')) return `${sp.toward ? 'Draws those struck towards you' : 'Throws back those struck'} ${1 + Math.floor(sp.power / 3)} paces.`;
      return 'Takes, but nothing of this kind comes of it yet.';
    case 'protect': {
      const against = [...(has('hot') ? ['burns'] : []), ...(has('cold') ? ['frost'] : []), ...(has('corrosive') && !has('hot') ? ['acid'] : []), ...(has('solid') || has('forceful') ? ['blows, cuts and stabs'] : [])];
      const bits = [...(against.length ? [`a ward against ${against.join(', ')}, softening such wounds by the power`] : []), ...(has('mental') ? ['a ward on the mind against spells and fear'] : []), ...(has('living') ? ['wounds healing as time passes'] : []), ...(has('cold') || has('hot') ? ['the weather troubling you less'] : [])];
      return bits.length ? `Gives ${bits.join('; ')}.${self ? '' : ' It may be laid on another person, or on a beast (wards against wounds only).'}` : 'A ward against nothing the world yet throws.';
    }
    case 'sense': {
      const r = 10 + sp.power * 4;
      if (has('dead') && !has('living')) return 'A corpse or carcass on the spot or underfoot tells of how it died.';
      if (has('living') || has('hot')) return `Tells of every beast and person within ${r} paces, with how far and which way.`;
      if (has('solid') || has('spatial')) return `Reveals hidden things near (traps, caches, doors), more with more power.`;
      if (has('spiritual')) return `Tells of magic at work: spells on you and those about, spells set nearby (marked, within ${4 + sp.power * 2} paces), curses on you and your things, and on the land.`;
      if (has('airy')) return 'Tells of the weather to come.';
      if (has('dark') || has('bright')) return `Lets you see in the dark, for ${lastsWords(sp, 600, 'as long as you hold it')}.`;
      if (has('mental')) return 'Touches a person\'s thoughts: what they think of you.';
      if (has('temporal')) return 'Shows who passed this spot a little while ago.';
      return 'Takes, but shows nothing of this kind yet.';
    }
    case 'alter':
      if (has('living')) return `Closes wounds: up to ${sp.power * 4} points of wound severity, the worst first.`;
      if (has('airy') && self && !has('liquid') && !has('solid')) return `You fall as lightly as a feather, taking no hurt from a fall, for ${lastsWords(sp, 60, 'as long as you hold it')}.`;
      if (has('solid') && !has('cold') && !has('hot') && !has('airy')) return 'Softens stone and hard earth to mud for a time, outdoors; those caught in it are held for a few seconds (beasts slowed for a minute).';
      if (comp === 'illusion' && self) return `Your outline swims and doubles, for ${lastsWords(sp, 60, 'as long as you hold it')}: blows at you are ${10 + sp.power * 2} easier to turn.`;
      if (has('mental')) return `Puts those struck to sleep for ${lastsWords(sp, 60, '10 minutes')}; a blow wakes them. ${resist}`;
      if ((has('bright') || has('dark')) && self) return `Light slides off you: you are hard to see, for ${lastsWords(sp, 60, 'as long as you hold it')}.`;
      if (has('sonic')) return self ? `A hush about you: your steps make no sound, for ${lastsWords(sp, 60, 'as long as you hold it')}.` : (emit(sp.emit)?.area ?? 0) > 0 ? `A silence settles over the place, for ${lastsWords(sp, 30, '10 minutes')}: no cry, no spoken spell, and no sound of steps within it.` : `Takes the voice of the one struck, for ${lastsWords(sp, 30, '10 minutes')}: no cry for help, and no spoken spell. ${resist}`;
      if (has('temporal')) return self ? `You move quickly while the world slows, for ${lastsWords(sp, 60, 'as long as you hold it')}.` : `Slows those struck: beasts for ${lastsWords(sp, 60, '5 minutes')}, people held a third as long.`;
      if ((has('hot') || has('cold')) && self) return `Warmth or coolness about you: the weather troubles you less, for ${lastsWords(sp, 60, 'as long as you hold it')}.`;
      return 'Takes, but nothing of this kind comes of it yet.';
    case 'bind':
      if (has('living') && has('mental')) return `Calms a beast for ${lastsWords(sp, 30, '2 minutes')}, or stops a person fighting. ${resist}`;
      if (has('forceful') || has('solid')) {
        // A golem (Stage M10).
        const stuff = has('solid') ? 'stone (a boulder, a statue, rubble) or bare earth' : 'stone or wood (a boulder, a statue, rubble, a woodpile, a stump)';
        return `Holds those struck fast for ${lastsWords(sp, 30, '2 minutes')}. ${resist} Cast on ${stuff} with no one there, it animates a golem to serve you${sp.duration === 'lasting' ? ' until it is destroyed, spending an anchor' : ` for ${lastsWords(sp, 600, '10 minutes')}`}: a clay or wood golem wants power 4, a stone golem 6; one for each 30 of Conjuration.`;
      }
      if (has('mental')) return `Seizes those struck with terror, and they run. ${resist}`;
      return 'Touches those struck, but binds nothing of this kind.';
    case 'unbind':
      if (has('living')) return 'Cleanses: helps the body beat an illness, draws venom, and cleans infected wounds, more with more power.';
      if (has('liquid') && !has('spiritual')) return 'Makes the water you carry clean, and the food you carry sound and fresh again.';
      if (has('spiritual') && sp.duration !== 'instant' && self) return `Held ready, it undoes the next spell cast at you, for ${lastsWords(sp, 60, 'as long as you hold it')}.`;
      if (has('spiritual')) return 'Undoes magic: spells on those struck (or all of your own, cast on yourself, a borrowed face among them), things made by magic, and spells set on the spot.';
      if (has('accursed')) return 'Lifts a curse on those struck or the place, if the power is equal to it.';
      return 'Takes, but undoes nothing of this kind.';
  }
  return '';
}

/** Where the spell falls, in words. */
function reachWords(sp: SpellData): string {
  const m = emit(sp.emit);
  if (!m) return '';
  switch (m.kind) {
    case 'self': return 'On you.';
    case 'aura': return sp.effect === 'harm' || sp.effect === 'bind' ? `On those within ${m.area} pace${m.area > 1 ? 's' : ''} of you (not you), moving with you.` : `On you and those within ${m.area} pace${m.area > 1 ? 's' : ''} of you, moving with you.`;
    case 'touch': return 'On one beside you (or yourself).';
    case 'target': return compoundOf(sp)?.id === 'rift' ? 'On one creature or place, up to 30 paces.' : `On one creature or place in sight, up to ${m.reach} paces.`;
    case 'ray': return `Along a line ${m.reach} paces long, striking all on it, until a wall.`;
    case 'cone': return `In a fan ${m.reach} paces long before you, striking all in it.`;
    case 'burst': return `All within ${m.area} paces of you (not you).`;
    case 'ball':
    case 'ground':
    case 'aerial': return `All within ${m.area} paces of a spot up to ${m.reach} paces away.`;
    case 'wall': return `A line ${m.area * 2 + 1} paces across, up to ${m.reach} paces away.`;
    case 'chain': return `A creature up to ${m.reach} paces away, leaping to ${m.area - 1} more within three paces of each.`;
    case 'placed': return `Set on your spot or one beside you, going off ${sp.when ? WHEN_WORDS[sp.when] : 'when its condition is met'}${sp.who === 'others' ? ' (never on you)' : ''}.`;
    case 'named': {
      const use = namedUse(sp);
      return `On the one whose true name is on a sigil you carry, wherever they are${use === 'scry' ? ': you see where they are and what they do' : use === 'call' ? ': they come to you' : ''}.`;
    }
  }
  return m.about ?? '';
}

/** A spell told before it is cast: what it does, the harm it deals, where it falls, how long it lasts. */
export function describeSpell(sp: SpellData): SpellLine[] {
  const out: SpellLine[] = [];
  const does = doesWords(sp);
  if (does) out.push({ label: 'Does', text: does });
  const own2 = !!ownWorkOf(sp);
  if (sp.effect === 'harm' && !sp.focus && !own2 && !(compoundOf(sp)?.id === 'plague')) {
    const props = new Set(propsOf(sp));
    if (!(props.has('mental') && props.size <= 2)) {
      const w = harmWounds(sp);
      const sev = w.reduce((t, x) => t + x.sev, 0);
      if (w.length) out.push({ label: 'Harm', text: `${w.map((x) => `${x.kind} ${round(x.sev)}${x.note ? ` (${x.note})` : ''}`).join(', ')}: about ${round(sev)} in all to each one struck, ${sevWords(sev)}. Each point of power adds 1.6.` });
    }
  }
  // What its properties add (Stage M9): a harming spell's riders, a compound of two's own work, and a lingering area.
  if (sp.effect === 'harm' && !sp.focus && !own2) {
    const rs = ridersOf(sp);
    if (rs.length) out.push({ label: 'Also', text: `${rs.map((r) => (sp.toward && r.do === 'push' ? `draws them towards you ${r.n === 1 ? 'a pace' : `${r.n} paces`}` : riderWords(r))).join('; ')}.`.replace(/^./, (c) => c.toUpperCase()) });
  }
  const sig = signatureOf(sp);
  if (sig) out.push({ label: 'Compound', text: sig.says });
  // What the third rank adds (Stage M14).
  const also3 = thirdAlsoWords(sp);
  if (also3) out.push({ label: 'Also', text: also3 });
  // And what the high ranks add (Stage M15).
  const alsoHi = highAlsoWords(sp);
  if (alsoHi) out.push({ label: 'Also', text: alsoHi });
  const alsoTop = topAlsoWords(sp);
  if (alsoTop) out.push({ label: 'Also', text: alsoTop });
  const alsoLoose = looseAlsoWords(sp);
  if (alsoLoose) out.push({ label: 'Also', text: alsoLoose });
  if (lingers(sp)) {
    const z = zoneOf(propsOf(sp));
    // The haze told by what it does (Stage M10).
    const hz = z?.id === 'haze' ? (HAZE_RIDERS[propsOf(sp).find((p) => HAZE_RIDERS[p]) ?? ''] ?? []) : [];
    const says = hz.length && z ? `leaves a shimmering haze that ${hz.map(riderWords).join(' and ').replace(/ \(.*?\)/g, '')} those in it` : z?.says ?? '';
    if (z) out.push({ label: 'Lingers', text: `${sp.emit === 'aura' ? 'Clings about you, striking those beside you each turn' : `${says.charAt(0).toUpperCase()}${says.slice(1)} on each open tile it reached`}, for ${lastsWords(sp, 30, '10 minutes')} (half an hour at most): every three seconds, those in it take its work at half the power.` });
  }
  // Its conditions (Stage M10).
  if (sp.trigger === 'delay') out.push({ label: 'Waits', text: `A bead of it waits ${sp.wait ?? 12} seconds where it was sent, then goes off, the stronger for waiting (one more for every six seconds, two at most).` });
  else if (sp.trigger) out.push({ label: 'Held ready', text: `Cast now and paid for now, it waits on you for a day at most, and goes off ${TRIGGER_WORDS[sp.trigger]}, on you or the nearest foe in reach. Two at most may be held ready.` });
  if (sp.only) out.push({ label: 'Reaches', text: `${ONLY_WORDS[sp.only].replace(/^./, (c) => c.toUpperCase())}.` });
  if (sp.ends) out.push({ label: 'Ends', text: `Its work ends ${ENDS_WORDS[sp.ends]}${sp.duration === 'lasting' ? ', and lasts until then' : ', if it has not run out first'}.` });
  const r = reachWords(sp);
  if (r) out.push({ label: 'Falls', text: r });
  const d = duration(sp.duration);
  if (d && sp.effect !== 'harm' && (!sp.focus || sp.focus === 'form')) out.push({ label: 'Lasts', text: d.seconds === 0 ? 'At once; what it does is done.' : d.seconds === -1 ? 'While you hold it; holding drains the mind, and a wound breaks it.' : d.seconds === -2 ? 'For good, anchored.' : `${lastsWords(sp, 1)}.` });
  return out;
}

/** A spell told in one paragraph. */
export const describeText = (sp: SpellData): string => describeSpell(sp).map((l) => `${l.label}: ${l.text}`).join(' ');
