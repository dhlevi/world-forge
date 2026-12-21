/**
 * What each property of a spell adds to what it does (docs/design/magic.md, Stage M9): one table,
 * read by the casting (game/magic/spell-effects.ts) and by the spell's telling before it is cast
 * (rules/spell-words.ts), so that the two say the same.
 *
 * - **Riders** (`HARM_RIDERS`): a harming spell's extras by property: burning, slowing, pushing and
 *   the rest. A spell takes the riders of all its properties, each once.
 * - **Lingering areas** (`ZONES`): what a harming or creating spell over an area with a timed
 *   duration leaves on the ground, by its properties, and what it does each three seconds to those
 *   standing in it.
 * - **Cells** (`CELLS`): what an effect does with a property where its own work has nothing for it,
 *   on the caster, on another, or on a place. A cell's work is a list of riders or named deeds
 *   (`Deed`), done by game/magic/spell-effects.ts.
 * - **Compounds of two** (`SIGNATURES`): each named pair's own work, told in words here.
 */
import type { SpellData } from '../actors/components';
import { compoundOf, emit, propsOf } from './magic';

/** A rider: a small extra on a creature a spell reaches. Seconds are at power 5 (`riderSeconds`). */
export type Rider =
  | { do: 'dot'; wound: 'burn' | 'bruise' | 'frostbite' | 'bite'; cause: string; ticks: number; share: number }
  | { do: 'slow'; s: number }
  | { do: 'hold'; s: number }
  | { do: 'stun' }
  | { do: 'blind'; s: number }
  | { do: 'fear' }
  | { do: 'push'; n: number }
  | { do: 'knockdown'; from: number }
  | { do: 'displace'; n: number }
  | { do: 'expose'; by: number; s: number }
  | { do: 'drain'; pool: 'mind' | 'body' }
  | { do: 'leech' }
  | { do: 'dispel' }
  | { do: 'soak' }
  // Stage M12: slipping on magical frost (a chance each time), knocked down.
  | { do: 'trip'; p: number };

/** How long a rider of so many seconds (at power 5) lasts at a power. */
export const riderSeconds = (s: number, power: number): number => Math.round(s * (0.6 + power * 0.08));

/** A rider in words, for the telling. */
export function riderWords(r: Rider): string {
  switch (r.do) {
    case 'dot': return `${r.cause === 'burning' ? 'sets them burning' : r.cause === 'rot' ? 'leaves a rot that eats on' : r.cause === 'withering' ? 'leaves a withering that lingers' : `leaves ${r.cause}`} (${r.ticks} small wounds more, three seconds apart)`;
    case 'slow': return `slows them (${r.s} seconds at power 5)`;
    case 'hold': return `holds them fast (${r.s} seconds at power 5)`;
    case 'stun': return 'stuns them for a moment';
    case 'blind': return `blinds them: they lose their foe (${r.s} seconds at power 5)`;
    case 'fear': return 'frightens them into flight';
    case 'push': return `throws them back ${r.n === 1 ? 'a pace' : `${r.n} paces`}`;
    case 'knockdown': return `from power ${r.from}, knocks them down`;
    case 'displace': return `sets them down a few paces off (up to ${r.n})`;
    case 'expose': return `leaves them open to wounds (${Math.round(r.by * 100)} in 100 more, ${r.s} seconds at power 5)`;
    case 'drain': return `drains ${r.pool === 'mind' ? 'the mind' : 'the body'}`;
    case 'leech': return 'gives a share of the life it takes to you';
    case 'dispel': return 'undoes spells on them';
    case 'soak': return 'puts out what burns on them';
    case 'trip': return 'may trip them';
  }
}

/** Harm's riders by property (on others; on the caster only what lingers). */
export const HARM_RIDERS: Record<string, Rider[]> = {
  hot: [{ do: 'dot', wound: 'burn', cause: 'burning', ticks: 2, share: 0.25 }],
  cold: [{ do: 'slow', s: 20 }],
  forceful: [{ do: 'push', n: 1 }, { do: 'knockdown', from: 6 }],
  airy: [{ do: 'push', n: 1 }],
  solid: [{ do: 'knockdown', from: 4 }],
  sonic: [{ do: 'stun' }],
  bright: [{ do: 'blind', s: 4 }],
  dark: [{ do: 'blind', s: 6 }],
  corrosive: [{ do: 'expose', by: 0.25, s: 60 }],
  temporal: [{ do: 'slow', s: 30 }],
  spatial: [{ do: 'displace', n: 3 }],
  spiritual: [{ do: 'dispel' }],
  mental: [{ do: 'fear' }],
  accursed: [{ do: 'dot', wound: 'bruise', cause: 'withering', ticks: 3, share: 0.15 }],
  dead: [{ do: 'dot', wound: 'bruise', cause: 'rot', ticks: 3, share: 0.15 }],
  living: [{ do: 'leech' }],
  liquid: [{ do: 'soak' }],
};

/** The riders a harming spell carries: its properties' (each kind once: the stronger kept). */
export function ridersOf(sp: SpellData): Rider[] {
  const props = propsOf(sp), out: Rider[] = [];
  for (const p of props) for (const r of HARM_RIDERS[p] ?? []) {
    // The mind alone frightens by its own work (game/magic/magic.ts harm); water's soaking only matters with fire about.
    if (r.do === 'fear' && props.length <= 1) continue;
    if (r.do === 'soak' && props.includes('hot')) continue;
    const i = out.findIndex((o) => o.do === r.do && (o.do !== 'dot' || (o as { cause: string }).cause === (r as { cause: string }).cause));
    if (i < 0) out.push(r);
    else if (r.do === 'knockdown' && (out[i] as { from: number }).from > r.from) out[i] = r;
  }
  return out;
}

/** A lingering area: the object it leaves, and what it does each three seconds to those in it. */
export interface ZoneDef {
  id: string;
  /** The object laid on each open tile. */
  obj: string;
  /** Its properties, in order of claim: the first a spell has decides the area. */
  props: string[];
  /** Done to each creature in it, every three seconds, at half the spell's power. */
  riders: Rider[];
  /** A wound each tick (at half the power's harm, by share), if it wounds. */
  wound?: { kind: 'burn' | 'bruise' | 'frostbite' | 'bite' | 'cut'; share: number; cause: string };
  says: string;
}

export const ZONES: ZoneDef[] = [
  { id: 'steam', obj: 'spell_fog', props: ['hot+liquid'], riders: [], wound: { kind: 'burn', share: 0.2, cause: 'scalding steam' }, says: 'leaves scalding fog that hides and burns' },
  { id: 'flames', obj: 'spell_flames', props: ['hot'], riders: [], wound: { kind: 'burn', share: 0.3, cause: 'magical flames' }, says: 'leaves flames burning on the ground' },
  { id: 'acid', obj: 'acid_pool', props: ['corrosive'], riders: [{ do: 'expose', by: 0.15, s: 10 }], wound: { kind: 'burn', share: 0.2, cause: 'acid underfoot' }, says: 'leaves pools of acid that burn and eat armour' },
  { id: 'rime', obj: 'rime', props: ['cold'], riders: [{ do: 'slow', s: 6 }, { do: 'trip', p: 0.3 }], wound: { kind: 'frostbite', share: 0.1, cause: 'bitter rime' }, says: 'leaves slick rime that slows, bites, and may trip those on it' },
  { id: 'fog', obj: 'spell_fog', props: ['liquid+airy'], riders: [], says: 'leaves a fog that hides all within and behind it' },
  { id: 'dark', obj: 'spell_dark', props: ['dark'], riders: [{ do: 'blind', s: 3 }], says: 'leaves a darkness that hides and blinds' },
  { id: 'miasma', obj: 'miasma', props: ['dead', 'accursed'], riders: [], wound: { kind: 'bruise', share: 0.15, cause: 'the miasma' }, says: 'leaves a miasma that withers those in it' },
  // A silence (Stage M13: laid by Alter with Sound over an area, never by its properties): no sound made within.
  { id: 'hush', obj: 'spell_haze', props: [], riders: [], says: 'leaves a silence in which no sound is made' },
  // A Swarm's cloud (Stage M11), before the brambles of life alone.
  { id: 'swarm', obj: 'spell_haze', props: ['living+airy'], riders: [{ do: 'displace', n: 1 }], wound: { kind: 'bite', share: 0.15, cause: 'stinging mites' }, says: 'leaves a cloud of biting mites that sting and drive those in it a pace aside' },
  { id: 'brambles', obj: 'spell_brambles', props: ['living'], riders: [{ do: 'hold', s: 3 }], says: 'leaves brambles that catch and hold' },
  // Stage M14: webbing (Bind with a Swarm), walls of sand and of wind, and an overgrowth (Plant Growth): laid by their spells' own work, never by properties.
  { id: 'web', obj: 'spell_web', props: [], riders: [{ do: 'hold', s: 4 }], says: 'leaves webbing that catches and holds (fire burns it away)' },
  { id: 'sandwall', obj: 'spell_fog', props: [], riders: [{ do: 'blind', s: 4 }], wound: { kind: 'bruise', share: 0.05, cause: 'scouring sand' }, says: 'leaves a wall of whirling sand that hides what is behind it and blinds those in it' },
  { id: 'windwall', obj: 'spell_haze', props: [], riders: [{ do: 'push', n: 1 }], says: 'leaves a wall of wind that turns missiles aside and pushes back those who walk in' },
  { id: 'overgrowth', obj: 'spell_brambles', props: [], riders: [{ do: 'slow', s: 4 }], says: 'leaves a tangle of growth that slows those in it' },
  // Stage M15: a barrier of blades (Create with Blades), laid by its spell's own work.
  { id: 'blades', obj: 'spell_blades', props: [], riders: [], wound: { kind: 'cut', share: 0.3, cause: 'whirling blades' }, says: 'leaves a barrier of whirling blades that cuts those in it' },
  // Stage M16: a prismatic wall (Create with a Prism), laid by its spell's own work.
  { id: 'prism', obj: 'spell_prism', props: [], riders: [{ do: 'blind', s: 6 }, { do: 'slow', s: 4 }, { do: 'expose', by: 0.2, s: 20 }], wound: { kind: 'burn', share: 0.4, cause: 'the split light' }, says: 'leaves a wall of split light that hides, burns, chills, eats armour and blinds' },
  { id: 'radiance', obj: 'radiance', props: ['bright'], riders: [{ do: 'blind', s: 2 }], says: 'leaves a radiance that dazzles (and sears the undead)' },
  { id: 'haze', obj: 'spell_haze', props: ['sonic', 'temporal', 'spatial', 'forceful', 'airy', 'spiritual', 'mental', 'solid', 'liquid'], riders: [], says: 'leaves a shimmering haze where the spell lingers' },
];

/** The haze's work, by the spell's first property it answers (riders at half power each tick). */
export const HAZE_RIDERS: Record<string, Rider[]> = {
  sonic: [{ do: 'stun' }], temporal: [{ do: 'slow', s: 6 }], spatial: [{ do: 'displace', n: 2 }], forceful: [{ do: 'push', n: 1 }],
  airy: [{ do: 'push', n: 1 }], spiritual: [{ do: 'dispel' }], mental: [{ do: 'fear' }], solid: [{ do: 'slow', s: 4 }], liquid: [{ do: 'soak' }],
};

/** The lingering area a spell leaves, by its properties, if any. */
export function zoneOf(props: string[]): ZoneDef | undefined {
  const has = (k: string) => k.split('+').every((p) => props.includes(p));
  return ZONES.find((z) => z.props.some(has));
}

/** Whether a spell leaves a lingering area: harm or create, over an area, for a set time. */
export function lingers(sp: SpellData): boolean {
  const k = emit(sp.emit)?.kind ?? '';
  if (['instant', 'lasting'].includes(sp.duration)) return false;
  const props = propsOf(sp);
  // Light made is motes to see by, not a radiance that dazzles (Stage M11: Dancing Lights).
  if (sp.effect === 'create' && zoneOf(props)?.id === 'radiance') return false;
  // A fire made on one place burns there for its time (Stage M11: Create Fire).
  if (sp.effect === 'create' && (k === 'target' || k === 'touch') && zoneOf(props)?.id === 'flames') return true;
  return (sp.effect === 'harm' || sp.effect === 'create') && ['burst', 'ball', 'cone', 'wall', 'ground', 'aerial', 'aura'].includes(k);
}

/** A named deed of a cell (done by game/magic/spell-effects.ts). */
export type Deed =
  | 'warm' | 'waterwalk' | 'ice-bridge' | 'rime-armour' | 'fog' | 'unseen' | 'darkness' | 'mote' | 'dissolve' | 'forget'
  | 'mend' | 'curse-turn' | 'brambles' | 'dust' | 'feign' | 'silence' | 'noise' | 'draw-out' | 'shorten' | 'wash' | 'lighten'
  | 'mark' | 'burn-out' | 'ill-luck' | 'deathsleep' | 'haste' | 'hush-magic' | 'spirit-sight' | 'phantom' | 'force-wall'
  | 'miasma' | 'warp' | 'wisp' | 'find-water' | 'weigh' | 'find-foul' | 'find-curses' | 'hear-far' | 'read-hostile'
  | 'refresh-body' | 'clear-mind' | 'ring-of-fire' | 'turn-undead' | 'spell-ward' | 'kindle' | 'douse';

export type Work = (Rider | Deed)[];

/** What an effect does with a property where its own work has nothing: on the caster, on another, on a place. */
export interface Cell {
  self?: Work;
  other?: Work;
  place?: Work;
  says: string;
}

/**
 * The cells (docs/design/magic.md, Stage M9, Filling every cell). Unbind is by property in
 * game/magic/spell-effects.ts (`unbindProp`), and Protect's wards are `PROTECTS`; their cells here say so.
 */
export const CELLS: Record<string, Record<string, Cell>> = {
  shape: {
    hot: { self: ['warm'], other: [{ do: 'dot', wound: 'burn', cause: 'burning', ticks: 3, share: 0.3 }], place: ['kindle'], says: 'draws a fire\'s heat into you, sets another burning, or lights what is laid' },
    liquid: { self: ['waterwalk'], other: [{ do: 'push', n: 2 }, { do: 'soak' }], place: ['douse'], says: 'lets you walk on water, or drags another in a current' },
    cold: { self: ['rime-armour'], other: [{ do: 'hold', s: 6 }], place: ['ice-bridge'], says: 'freezes water to ice (a bridge for its time), freezes another to the spot, or rimes you against blows' },
    airy: { self: ['unseen'], other: [{ do: 'blind', s: 8 }], place: ['fog'], says: 'gathers a fog, wraps another in mist, or hides you in it' },
    bright: { self: ['unseen'], other: [{ do: 'blind', s: 6 }], place: ['mote'], says: 'bends the light from you, or dazzles another' },
    dark: { self: ['unseen'], other: [{ do: 'blind', s: 8 }], place: ['darkness'], says: 'draws shadow about you, blinds another, or pools darkness on a place' },
    corrosive: { self: ['dissolve'], other: [{ do: 'expose', by: 0.3, s: 60 }], place: ['dissolve'], says: 'eats through a lock, rubble or a web, or another\'s armour' },
    mental: { self: ['clear-mind'], other: ['forget'], says: 'makes another forget your misdeeds of the last hour (a beast its quarrel), or settles your own mind' },
    temporal: { self: ['mend'], other: ['mend'], says: 'undoes the latest wound (of the last minute for each point of power)' },
    accursed: { self: ['curse-turn'], other: ['curse-turn'], says: 'turns a curse on you onto another (Willpower resists)' },
    living: { self: ['refresh-body'], other: [{ do: 'hold', s: 8 }], place: ['brambles'], says: 'raises brambles that hold, or renews your body\'s strength' },
    dead: { self: ['feign'], other: ['dust'], place: ['dust'], says: 'crumbles a body to dust, or lets you seem dead (foes lose interest)' },
    sonic: { self: ['silence'], other: [{ do: 'stun' }], place: ['noise'], says: 'deafens another, hushes you, or throws a voice' },
    spiritual: { self: ['draw-out'], other: ['shorten'], says: 'draws out the spells on you, or cuts short those on another' },
  },
  alter: {
    hot: { other: [{ do: 'dot', wound: 'burn', cause: 'burning', ticks: 3, share: 0.3 }], place: ['kindle'], says: 'kindles another, or what is laid' },
    liquid: { self: ['wash'], other: [{ do: 'soak' }, { do: 'slow', s: 6 }], says: 'washes you clean, or soaks another' },
    cold: { other: [{ do: 'hold', s: 10 }], says: 'freezes another in place' },
    airy: { self: ['unseen'], other: [{ do: 'stun' }, { do: 'drain', pool: 'body' }], says: 'takes another\'s breath (stunned, the body drained), or veils you in mist' },
    forceful: { self: ['lighten'], other: [{ do: 'slow', s: 30 }], says: 'makes another heavy, or lightens your burden' },
    bright: { other: ['mark'], says: 'marks another with light: seen in the dark, and open to wounds' },
    dark: { other: [{ do: 'blind', s: 20 }], says: 'blinds another' },
    corrosive: { self: ['burn-out'], other: [{ do: 'expose', by: 0.3, s: 120 }], says: 'eats another\'s armour, or burns venom and infection out of you' },
    accursed: { self: ['spell-ward'], other: ['ill-luck'], says: 'lays ill luck on another (open to wounds, and slowed), or turns ill luck from you' },
    dead: { self: ['feign'], other: ['deathsleep'], says: 'lays another in a cold sleep, or lets you seem dead' },
    spatial: { self: ['haste'], other: [{ do: 'displace', n: 4 }], says: 'shortens your way (haste), or sets another down elsewhere' },
    spiritual: { self: ['spirit-sight'], other: ['hush-magic'], says: 'hushes another\'s magic, or opens your eyes to spirits and spells' },
  },
  bind: {
    hot: { other: ['ring-of-fire'], says: 'pens them in a ring of fire' },
    liquid: { other: [{ do: 'hold', s: 10 }, { do: 'drain', pool: 'body' }], says: 'holds them in a drowning grip' },
    cold: { other: [{ do: 'hold', s: 20 }], says: 'freezes them fast' },
    airy: { other: [{ do: 'hold', s: 8 }, { do: 'blind', s: 8 }], says: 'binds them in mist' },
    bright: { other: [{ do: 'hold', s: 12 }], says: 'transfixes them with light' },
    dark: { other: [{ do: 'blind', s: 30 }], says: 'binds them in shadow: blinded' },
    temporal: { other: [{ do: 'hold', s: 40 }], says: 'holds them still in time' },
    accursed: { other: ['ill-luck'], says: 'binds ill fortune to them (open to wounds, and slowed)' },
    living: { other: [{ do: 'hold', s: 20 }], place: ['brambles'], says: 'entangles them in brambles' },
    sonic: { other: [{ do: 'stun' }, { do: 'hold', s: 6 }], says: 'stuns them with a ringing' },
    spatial: { other: [{ do: 'hold', s: 15 }], says: 'anchors them to the spot' },
    spiritual: { other: [{ do: 'dispel' }, 'turn-undead'], says: 'undoes the spells on them, and holds the undead and spirits hard' },
  },
  protect: {
    liquid: { self: ['spell-ward'], other: ['spell-ward'], says: 'wards against fire' },
    airy: { self: ['spell-ward'], other: ['spell-ward'], says: 'wards against fire' },
    bright: { self: ['spell-ward'], other: ['spell-ward'], says: 'wards against the dark\'s chill and blinding' },
    dark: { self: ['spell-ward'], other: ['spell-ward'], says: 'wards against searing light and dazzling' },
    temporal: { self: ['spell-ward'], other: ['spell-ward'], says: 'wards against slowing' },
    accursed: { self: ['spell-ward'], other: ['spell-ward'], says: 'wards against curses (a chance to turn a new one aside) and withering' },
    dead: { self: ['spell-ward'], other: ['spell-ward'], says: 'wards against withering and rot' },
    sonic: { self: ['spell-ward'], other: ['spell-ward'], says: 'wards against stunning and sound' },
    spatial: { self: ['spell-ward'], other: ['spell-ward'], says: 'wards against being displaced' },
    spiritual: { self: ['spell-ward'], other: ['spell-ward'], says: 'wards a little against every spell\'s wounds' },
  },
  create: {
    forceful: { place: ['force-wall'], self: ['force-wall'], other: ['force-wall'], says: 'raises an unseen wall of force' },
    dark: { place: ['darkness'], self: ['darkness'], other: ['darkness'], says: 'pools a darkness that hides and blinds' },
    mental: { place: ['phantom'], self: ['phantom'], other: ['phantom'], says: 'makes a phantom that draws foes to it' },
    temporal: { self: ['haste'], other: ['haste'], place: ['haste'], says: 'gains you a moment (a short haste)' },
    accursed: { place: ['miasma'], self: ['miasma'], other: ['miasma'], says: 'raises a miasma that withers' },
    dead: { place: ['miasma'], self: ['miasma'], other: ['miasma'], says: 'raises a miasma that withers' },
    spatial: { place: ['warp'], self: ['warp'], other: ['warp'], says: 'opens a warp: those who walk in are set down elsewhere' },
    spiritual: { place: ['wisp'], self: ['wisp'], other: ['wisp'], says: 'makes a wisp that shows what is hidden near' },
  },
  sense: {
    liquid: { self: ['find-water'], other: ['find-water'], place: ['find-water'], says: 'finds water near' },
    forceful: { self: ['weigh'], other: ['weigh'], place: ['weigh'], says: 'weighs a person\'s purse, or finds caches' },
    corrosive: { self: ['find-foul'], other: ['find-foul'], place: ['find-foul'], says: 'finds what is foul or poisoned in your pack' },
    accursed: { self: ['find-curses'], other: ['find-curses'], place: ['find-curses'], says: 'finds curses on you, the land and those about' },
    sonic: { self: ['hear-far'], other: ['hear-far'], place: ['hear-far'], says: 'hears beasts and people far off' },
    mental: { self: ['read-hostile'], says: 'tells who about means you harm' },
  },
};

/** The properties a Protect of these properties wards against (spell wounds and riders of them). */
export const PROTECTS: Record<string, string[]> = {
  liquid: ['hot'], airy: ['hot'], bright: ['dark'], dark: ['bright'], temporal: ['temporal'], accursed: ['accursed'],
  dead: ['dead', 'accursed'], sonic: ['sonic'], spatial: ['spatial'], spiritual: ['*'],
};

/** The compounds of two: each one's own work, in words (game/magic/spell-effects.ts does it). */
export const SIGNATURES: Record<string, { effects: string[]; says: string }> = {
  magma: { effects: ['harm', 'create'], says: 'Leaves flames burning where it strikes.' },
  storm: { effects: ['harm'], says: 'Strikes the tallest within three paces of where it is sent, half as hard again at those in metal armour, and stuns.' },
  blizzard: { effects: ['harm', 'create', 'alter'], says: 'Rimes the ground it reaches, and blinds.' },
  sandstorm: { effects: ['harm', 'alter', 'create'], says: 'Blinds, and scours (open to wounds).' },
  illusion: { effects: ['create', 'alter'], says: 'Makes a phantom that draws foes to it.' },
  dread: { effects: ['harm', 'bind', 'alter'], says: 'People yield; beasts flee.' },
  rot: { effects: ['harm'], says: 'The rot spreads to one beside the struck.' },
  withering: { effects: ['harm'], says: 'Lingers long, and passes wards.' },
  steam: { effects: ['harm', 'create'], says: 'Leaves scalding fog.' },
  lightning: { effects: ['harm'], says: 'Leaps to one more within three paces.' },
  blight: { effects: ['harm', 'alter'], says: 'Sickens a person struck, and withers the grass and crops it reaches.' },
  shadowstep: { effects: ['shape'], says: 'Steps to any shadowed place in sight, and leaves you unseen a while.' },
};

/**
 * The compounds of two whose work is their own for some effects (Stage M11), in place of the parts':
 * Vertigo staggers (Harm, Alter, Bind), a Swarm stings and drives aside (Harm, Create).
 */
export const OWN_WORK: Record<string, { effects: string[]; says: string }> = {
  vertigo: { effects: ['harm', 'alter', 'bind'], says: 'Sets the world spinning for those struck: they stagger a pace astray now and then, and their blows go wide, for a while (a person by Willpower, a beast by its size, may resist it).' },
  swarm: { effects: ['harm', 'create'], says: 'Conjures a cloud of biting mites on those struck: their stings wound and swell, and they lurch a pace aside to get out of it.' },
  // Stage M12.
  venom: { effects: ['harm'], says: 'Burns those struck with a venom that gets into the blood: a blood poison, more with more power (the body fights it off as any poison).' },
  // Stage M13.
  fury: { effects: ['bind', 'alter'], says: 'A red rage takes each person struck: they set on whoever is nearest them, friend or foe (you, if no one else), for a while. Beasts bolt. A person may resist it by Willpower.' },
  rapture: { effects: ['bind', 'alter'], says: 'Those struck stand rapt, listening, and see and hear nothing else for its time: what is done near them goes unseen by them. A person may resist it by Willpower, a beast by its size.' },
  thorns: { effects: ['harm', 'create'], says: 'Thorns tear into those struck (stabbing wounds), and brambles spring up where they stand, to catch and hold; made at a place, a thicket of thorns.' },
};

/** A compound's own work for a spell's effect (Stage M11), if it has one. */
export function ownWorkOf(sp: SpellData): string | null {
  if (sp.elements.length !== 2) return null;
  const c = compoundOf(sp)?.id;
  return c && OWN_WORK[c]?.effects.includes(sp.effect) ? c : null;
}

/** How long Vertigo's staggering lasts (seconds): a harm's moment, or an alteration's time. */
export const reelSeconds = (power: number, lasts: number): number => Math.min(600, lasts > 0 ? Math.max(30, lasts) : 6 + power * 3);

/** A compound of two's own work for this spell, if it has one. */
export function signatureOf(sp: SpellData): { id: string; says: string } | null {
  if (sp.elements.length !== 2) return null;
  const c = compoundOf(sp)?.id;
  const s = c ? SIGNATURES[c] : undefined;
  return c && s && s.effects.includes(sp.effect) ? { id: c, says: s.says } : null;
}

/** The cells for an effect and a spell's properties, in the spell's order (the first that comes to something is done). */
export function cellsOf(effect: string, props: string[]): { prop: string; cell: Cell }[] {
  const row = CELLS[effect];
  return row ? props.filter((p) => row[p]).map((p) => ({ prop: p, cell: row[p] })) : [];
}

/** The cell for an effect and a spell's properties: the first property with one, in the spell's order. */
export function cellOf(effect: string, props: string[]): { prop: string; cell: Cell } | null {
  return cellsOf(effect, props)[0] ?? null;
}
