/**
 * Piety and the gods' favour (docs/design/religion.md, R1 and R2): pure rules. A deity's domain (the
 * generator's free words: "god of the sea", "patron saint of healers") read into spheres; the calls
 * that each sphere answers; the chance a call is answered, and what it costs.
 *
 * Answers are felt rather than seen (religion.md, decided 17 December 2026): wounds close faster than
 * they should, a hand steadies, the wind comes round. Proposed numbers, to tune in play.
 */

export type Sphere = 'healing' | 'war' | 'sea' | 'hunt' | 'fields' | 'road' | 'hearth' | 'wisdom' | 'fate' | 'dead' | 'craft' | 'sky';
export const SPHERES: Sphere[] = ['healing', 'war', 'sea', 'hunt', 'fields', 'road', 'hearth', 'wisdom', 'fate', 'dead', 'craft', 'sky'];
export const SPHERE_WORD: Record<Sphere, string> = {
  healing: 'healing and mercy', war: 'war', sea: 'the waters', hunt: 'the hunt and the beasts', fields: 'the fields and the earth', road: 'the road and travellers',
  hearth: 'the hearth and home', wisdom: 'wisdom and learning', fate: 'fate and fortune', dead: 'the dead', craft: 'craft', sky: 'the sky and the weather',
};

/** The words of a domain that make each sphere (the first two that match; a creator, all). */
const RULES: [Sphere, RegExp][] = [
  ['healing', /heal|mercy|compassion|charity|childbearing|fertility|young children|\bpoor\b|peace|rebirth|mother of the prophet/i],
  ['war', /\bwar\b|battle|bloodshed|soldier|combat|siege|wrath|archery|the slain/i],
  ['sea', /\bsea\b|sailor|waters?\b|rivers?|wells?\b|springs\b|cenote|\bdeeps?\b|lake|dragon king|underground streams/i],
  ['hunt', /hunt|beasts|herds?\b|wild places|buffalo|wolf|llama/i],
  ['fields', /harvest|maize|rice|earth|the land|forest|fields|root|\brot\b|spore|mycelium|\brain\b|seasons|cedar|tobacco/i],
  ['road', /travel|pilgrim|passes|merchant|thieves|messenger|rainbow|bridge/i],
  ['hearth', /hearth|home|marriage|halls|weav|civic fire|wine|revels|love|beauty/i],
  ['wisdom', /wisdom|scholar|lore|memory|sage|literature|examination|jurist|revelation|learning|secrets|prophet|apostle|imam|caliph|music/i],
  ['fate', /fate|luck|lost causes|trickster|lies|dream|\bstars?\b|night|mirror|oath|grudge|\bmoon\b|gold|hoard/i],
  ['dead', /dead|death|underworld|slain|tomb|judg|venom|deep gates|dark moon/i],
  ['craft', /craft|smith|forge|stone|builder|mason|armou?r|carved/i],
  ['sky', /\bsky\b|\bsun\b|thunder|storm|lightning|heaven|winds|morning star|evening star|celestial|jade lord|thunderbird/i],
];
const ALL = /creator|one god|father of all|great spirit|in all things/i;

/** The spheres a deity's domain gives (at most two; every sphere for a creator, less surely). */
export function spheresOf(domain: string): { spheres: Sphere[]; all: boolean } {
  if (ALL.test(domain)) return { spheres: [...SPHERES], all: true };
  const out: Sphere[] = [];
  for (const [s, re] of RULES) if (re.test(domain) && !out.includes(s)) out.push(s);
  // The great bear of healing is healing, not the hunt; any two that match, in the list's order.
  return { spheres: out.length ? out.slice(0, 2) : ['fate'], all: false };
}

/** A call on the deity: what it asks, the piety it spends answered, and the sphere that answers it ('any' for every deity). */
export interface CallDef {
  id: string;
  sphere: Sphere | 'any' | 'learnt';
  label: string;
  /** Piety spent when answered (a little, `MISS_COST`, when not). */
  cost: number;
  /** Needs this much piety even to ask. */
  needs?: number;
  /** What the answer is, in the prayer window. */
  gives: string;
}

export const CALLS: CallDef[] = [
  { id: 'heal', sphere: 'healing', label: 'Pray for healing', cost: 20, gives: 'For a day your wounds mend twice as fast and resist festering, and an illness is eased.' },
  { id: 'courage', sphere: 'war', label: 'Pray for courage in the fight', cost: 15, gives: 'For an hour you fight and dodge the better (+10).' },
  { id: 'winds', sphere: 'sea', label: 'Pray for fair winds and kind waters', cost: 15, gives: 'For two days a voyage goes kindly, and you swim and sail the surer (+15).' },
  { id: 'hunt', sphere: 'hunt', label: 'Pray for a good hunt', cost: 10, gives: 'For half a day you track, trap, stalk and shoot the better (+12).' },
  { id: 'fields', sphere: 'fields', label: 'Pray for the earth\'s bounty', cost: 10, gives: 'For half a day you farm, forage and find herbs the better (+12).' },
  { id: 'road', sphere: 'road', label: 'Pray for a safe road', cost: 15, gives: 'For a day no robbers lie in wait for you, and you find the way the surer (+8).' },
  { id: 'hearth', sphere: 'hearth', label: 'Pray for rest and warmth', cost: 10, gives: 'Weariness eases, you are warmed through, and your spirits lift.' },
  { id: 'wisdom', sphere: 'wisdom', label: 'Pray for wisdom', cost: 10, gives: 'For half a day your learning and lore are the clearer (+12).' },
  { id: 'fate', sphere: 'fate', label: 'Pray for fortune', cost: 15, gives: 'For a few hours a little luck goes with everything you do (+5).' },
  { id: 'dead', sphere: 'dead', label: 'Pray for a steady heart before death', cost: 15, gives: 'For two hours you are the steadier in a fight and the harder to cow (+6, Intimidation +10).' },
  { id: 'craft', sphere: 'craft', label: 'Pray over the work of your hands', cost: 10, gives: 'For half a day your hands are surer at every craft (+12).' },
  { id: 'sky', sphere: 'sky', label: 'Pray for the weather to hold', cost: 15, gives: 'For half a day the rain and storms hold off where you are.' },
  { id: 'help', sphere: 'any', label: 'Pray for help in your need', cost: 8, gives: 'For an hour a little help goes with you (+4).' },
  { id: 'lift', sphere: 'any', label: 'Pray to be freed of a curse', cost: 35, needs: 40, gives: 'A curse on you is lifted.' },
  // Learnt only (R4): taught by the clergy or a holy book, asked of the patron.
  { id: 'vigil', sphere: 'learnt', label: 'The prayer of the vigil', cost: 10, gives: 'Weariness leaves you as if you had slept the night (fatigue eased by 40).' },
  { id: 'truth', sphere: 'learnt', label: 'The prayer for a true tongue', cost: 10, gives: 'For two hours your words carry weight (+10 to talk).' },
  // A great miracle (R4): only at a holy place, or with a relic; once a year.
  { id: 'miracle', sphere: 'any', label: 'Pray for a miracle', cost: 60, needs: 80, gives: 'Every wound, sickness, poison and curse on you is taken away, before all who see it.' },
];
export const CALL = new Map(CALLS.map((c) => [c.id, c]));

/** A time-limited help from an answered call: checks of these skills or groups (or all) the better, until a time. */
export interface Boon {
  id: string;
  label: string;
  until: number;
  value: number;
  groups?: string[];
  skills?: string[];
  all?: boolean;
}

/** The boon (if any) a call leaves, from a time. */
export function boonOf(id: string, now: number): Boon | null {
  const H = 3600;
  switch (id) {
    case 'courage': return { id, label: 'Courage in the fight', until: now + H, value: 10, groups: ['Combat'] };
    case 'winds': return { id, label: 'Fair winds', until: now + 48 * H, value: 15, skills: ['swimming', 'sailing'] };
    case 'hunt': return { id, label: 'A good hunt', until: now + 12 * H, value: 12, skills: ['tracking', 'trapping', 'sneak', 'archery', 'throwing', 'crossbow', 'sling'] };
    case 'fields': return { id, label: "The earth's bounty", until: now + 12 * H, value: 12, skills: ['agriculture', 'herbalism', 'survival'] };
    case 'road': return { id, label: 'A safe road', until: now + 24 * H, value: 8, skills: ['cartography', 'survival'] };
    case 'wisdom': return { id, label: 'Wisdom', until: now + 12 * H, value: 12, groups: ['Knowledge'] };
    case 'fate': return { id, label: 'Fortune', until: now + 4 * H, value: 5, all: true };
    case 'dead': return { id, label: 'A steady heart', until: now + 2 * H, value: 6, groups: ['Combat'], skills: ['intimidation'] };
    case 'craft': return { id, label: 'Sure hands', until: now + 12 * H, value: 12, groups: ['Crafting'] };
    case 'sky': return { id, label: 'The weather holds', until: now + 12 * H, value: 0 };
    case 'heal': return { id, label: 'Healing', until: now + 24 * H, value: 0 };
    case 'help': return { id, label: 'Help in need', until: now + H, value: 4, all: true };
    case 'truth': return { id, label: 'A true tongue', until: now + 2 * H, value: 10, groups: ['Social'] };
    default: return null;
  }
}

/** What a boon gives a check of a skill (of a group). */
export function boonValue(b: Boon, skill: string, group: string | undefined): number {
  if (!b.value) return 0;
  // Intimidation's extra with a steady heart.
  if (b.id === 'dead' && skill === 'intimidation') return 10;
  if (b.all || b.skills?.includes(skill) || (group && b.groups?.includes(group))) return b.value;
  return 0;
}

/** Piety lost by an unanswered call; the hours a call counts as recent; recent calls that anger the deity; what anger costs. */
export const MISS_COST = 3, RECENT_H = 72, ANGER_AT = 3, ANGER_COST = 10;
/** Piety from a day's prayer: anywhere, at a temple of the faith, at one of its holy places (once a week each); the days of neglect before piety wears, and how fast. */
export const PRAY_PIETY = { anywhere: 2, temple: 4, holy: 8 }, NEGLECT_DAYS = 2, NEGLECT_DAY = 1;
/** Minutes a prayer takes: anywhere, and at a temple or holy place. */
export const PRAY_MIN = { anywhere: 15, temple: 20 };

export interface CallOdds {
  chance: number;
  why: string[];
}

/**
 * The chance a call is answered (percent): by piety, Theology, the place, whose call it is (the
 * favoured deity's own sphere, a creator's, or another god or saint of the faith), and how lately
 * the gods were asked.
 */
export function callOdds(o: { piety: number; theology: number; place: 'none' | 'temple' | 'holy'; fit: 'own' | 'all' | 'other' | 'learnt'; recent: number }): CallOdds {
  const why: string[] = [];
  let c = 20 + o.piety * 0.6 + o.theology * 0.3;
  if (o.place === 'temple') {
    c += 10;
    why.push('in a house of the faith');
  } else if (o.place === 'holy') {
    c += 25;
    why.push('at a holy place');
  }
  if (o.fit === 'all') {
    c -= 10;
    why.push('asked of the creator of all');
  } else if (o.fit === 'learnt') {
    c -= LEARNT_LESS;
    why.push('a prayer learnt, not of your patron\'s own');
  } else if (o.fit === 'other') {
    c -= 20;
    why.push('not of your patron');
  }
  if (o.recent) {
    c -= 15 * o.recent;
    why.push(o.recent === 1 ? 'asked once lately' : `asked ${o.recent} times lately`);
  }
  return { chance: Math.round(Math.max(5, Math.min(95, c))), why };
}

// ---- R3: the tenets, and offerings -----------------------------------------------------------------

/** What the wanderer does that a faith's tenets judge (game/devotion.ts `deed`, from where it happens). */
export type Deed = 'murder' | 'killFoe' | 'woundPerson' | 'killBeast' | 'fellTree' | 'alms' | 'drunk' | 'tipsy' | 'filthy' | 'fineWork' | 'masterwork' | 'read' | 'pilgrimage';

/** Every faith: murder is a sin. */
export const ALL_FAITHS: Partial<Record<Deed, number>> = { murder: -5 };

/** The tenets (core lore/faiths.ts `TENETS`) that judge deeds, and by how much piety. */
export const TENET_DEEDS: Record<string, Partial<Record<Deed, number>>> = {
  pacifism: { murder: -10, killFoe: -6, woundPerson: -2 },
  // (A beast killed is judged only by a tenet against hunting or meat, which no faith yet holds: from play, 18 December 2026.)
  nature: { fellTree: -1 },
  sacredGroves: { fellTree: -4 },
  charity: { alms: 2 },
  mendicants: { alms: 1 },
  asceticism: { drunk: -3, tipsy: -1 },
  purity: { filthy: -1, drunk: -1 },
  hedonism: { tipsy: 1 },
  carnalism: { tipsy: 1 },
  craft: { fineWork: 1, masterwork: 4 },
  warriorCult: { killFoe: 2 },
  holyWar: { killFoe: 1 },
  sacredLearning: { read: 2 },
  monasticism: { read: 1 },
  pilgrimage: { pilgrimage: 5 },
};

/** Deeds counted once a day at most (the rest each time). */
export const DAILY_DEEDS = new Set<Deed>(['alms', 'drunk', 'tipsy', 'filthy', 'fineWork', 'woundPerson', 'read']);

/** The piety a deed makes in a faith of these tenets, and the tenets that judged it. */
export function deedPiety(tenets: string[], d: Deed): { value: number; by: string[] } {
  let value = ALL_FAITHS[d] ?? 0;
  const by: string[] = [];
  for (const t of tenets) {
    const v = TENET_DEEDS[t]?.[d];
    if (v) {
      value += v;
      by.push(t);
    }
  }
  return { value, by };
}

/** What casting a spell of a school costs in piety, by how the faith regards it (rules/teaching.ts `stanceFor`). */
export const CAST_PIETY: Record<string, number> = { embraced: 0, tolerated: 0, licensed: 0, feared: -2, forbidden: -5 };

/** An offering, by the faith's custom: what it takes, and the piety it makes. */
export interface OfferingDef {
  id: string;
  label: string;
  /** Copper, or an item (by def or kind) and how many. */
  copper?: number;
  item?: { defs?: string[]; kind?: string; n: number };
  piety: number;
}

export const OFFERINGS: OfferingDef[] = [
  { id: 'coin', label: 'A few coins (5 copper)', copper: 5, piety: 1 },
  { id: 'purse', label: 'A gift of silver (20 copper)', copper: 20, piety: 3 },
  { id: 'gift', label: 'A rich gift (60 copper)', copper: 60, piety: 6 },
  { id: 'food', label: 'Bread or other food', item: { kind: 'food', n: 1 }, piety: 2 },
  { id: 'candle', label: 'A candle lit', item: { defs: ['candle'], n: 1 }, piety: 2 },
  { id: 'incense', label: 'Incense burnt', item: { defs: ['incense'], n: 1 }, piety: 3 },
  { id: 'blood', label: "A beast's blood and flesh", item: { defs: ['raw_meat'], n: 1 }, piety: 3 },
];
/** The most piety offerings make in a day. */
export const OFFER_DAY = 6;

/**
 * Whether a faith takes an offering (and how much it makes): a beast's blood only where the gods are
 * fed so (not the faiths of one god, nor those who hold all life holy), twice over where they keep
 * ritual sacrifice; incense not where images and smoke are shunned (aniconism, still welcome).
 */
export function offeringFor(f: { family: string; tenets: string[] }, o: OfferingDef): { piety: number; why: string | null } {
  const t = new Set(f.tenets);
  if (o.id === 'blood') {
    if (['church', 'crescent', 'heaven', 'stars', 'mycelium'].includes(f.family) || t.has('pacifism') || t.has('nature')) return { piety: 0, why: 'Your faith does not take blood offerings.' };
    return { piety: t.has('ritualSacrifice') ? o.piety * 2 : o.piety, why: null };
  }
  if (o.id === 'food' && t.has('asceticism')) return { piety: o.piety + 1, why: null };
  return { piety: o.piety, why: null };
}

// ---- R5: other faiths, and conversion -------------------------------------------------------------

/** How folk of another faith think of an open unbeliever: so much a point of their faith's zeal (0 to 2), half where guests are sacred, half again more of its clergy. A fellow believer, and one who left their faith. */
export const UNBELIEVER = 8, FELLOW = 5, APOSTATE = 15;
/** A faith this zealous will not have an open unbeliever at its rites (and makes preaching against it a crime). */
export const ZEALOUS = 1.3;
/** Tenets that call for open witness: hiding the faith among others' rites costs twice. */
export const WITNESS_TENETS = ['holyWar', 'mendicants', 'dualism', 'endTimes'];
/** Piety lost for joining another faith's worship to pass as one of them (once a day). */
export const FEIGN_PIETY = 3;
/** Preaching: piety for it (a preaching faith's doubled), the difficulty against a town of another faith by its zeal. */
export const PREACH_PIETY = 2, PREACH_DC = 35;
/** Conversion: Theology in the new faith wanted (instruction gives so much a day), piety it starts at, the old faith's regard lost. */
export const CONVERT_THEOLOGY = 15, INSTRUCT_THEOLOGY = 5, CONVERT_PIETY = 10, APOSTASY_STANDING = -30;

/** What one of a faith thinks of the wanderer's known faith (attitude points). */
export function faithRegard(o: { theirs: string; mine: string; zeal: number; hospitality: boolean; clergy: boolean; apostate: boolean }): number {
  if (o.apostate) return -APOSTATE;
  if (o.theirs === o.mine) return FELLOW;
  return -Math.round(o.zeal * UNBELIEVER * (o.hospitality ? 0.5 : 1) * (o.clergy ? 1.5 : 1));
}

// ---- R4: prayers taught, holy days, pilgrimage and miracles ----------------------------------------

/** The prayers that may be learnt: a sphere's call (asked of the patron though it is not theirs), and those known only by teaching. */
export const LEARNABLE: string[] = [...CALLS.filter((c) => c.sphere !== 'any').map((c) => c.id)];
/** A learnt prayer of another sphere is asked of the patron at so much less than their own. */
export const LEARNT_LESS = 10;
/** What the clergy ask for teaching a prayer (copper), the piety and Theology wanted, the hours it takes. */
export const TEACH_FEE = 15, TEACH_PIETY = 20, TEACH_HOURS = 1;
/** On a holy day, prayer at a temple, shrine or holy place makes so much more piety (once), and the faith's regard. */
export const HOLY_DAY_PIETY = 6, HOLY_DAY_STANDING = 3;
/** A pilgrimage vowed: fulfilled, the piety and the faith's regard it makes; days before it lapses, and what lapsing costs. */
export const VOW_PIETY = 15, VOW_STANDING = 10, VOW_DAYS = 120, VOW_LAPSE = 5;
/** Days between great miracles. */
export const MIRACLE_DAYS = 365;

/** A day-of-year hash, the same for a faith and a name. */
function doyOf(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 365) + 1;
}

/** The holy days of a faith (day of the year, 1 to 365): a feast of each of its gods (at most six), and with Great Feasts two more. */
export function holyDays(f: { name: string; deities: { name: string }[]; tenets: string[] }): { doy: number; name: string }[] {
  const out: { doy: number; name: string }[] = [];
  const taken = new Set<number>();
  const add = (key: string, name: string) => {
    let d = doyOf(`${f.name}#${key}`);
    while (taken.has(d)) d = (d % 365) + 1;
    taken.add(d);
    out.push({ doy: d, name });
  };
  for (const g of f.deities.slice(0, 6)) add(g.name, `the feast of ${g.name}`);
  if (!f.deities.length) add('day', 'the holy day');
  if (f.tenets.includes('feastDays')) {
    add('great-spring', 'the Great Feast of the Spring');
    add('great-autumn', 'the Great Feast of the Harvest');
  }
  return out.sort((a, b) => a.doy - b.doy);
}
