/**
 * The world's own illnesses (docs/design/illness.md, How bad an illness is): besides the known
 * illnesses, each world has two to four of its own, drawn from its seed.
 *
 * - **How deadly:** most are mild, few deadly (about 45, 30, 17 and 8 in a hundred mild, serious,
 *   grave and deadly). Deadliness sets how fast severity climbs against immunity, how long the
 *   immunity is kept, its worst symptoms, and how many die of it in the towns.
 * - **How it spreads:** by the breath (more in winter), by touch, by water and food (more in a
 *   filthy town, and in black and standing water), or carried by animals (rodents, birds, the
 *   herds, wild beasts, hunting beasts): their bites, their meat, butchering them, keeping close.
 * - **Its symptoms:** one it is known by, from the first, and more as it worsens (delirium at the
 *   worst of a grave one).
 * - **Its name,** as the folk of the world call it: from that symptom ("the sweating sickness",
 *   "the red cough", "the grey wasting"), or from the town it is said to have come from ("Varn
 *   fever"), once the towns are known.
 *
 * Registered with the known illnesses (actors/illness.ts), the towns' courses (game/sickness/epidemics.ts)
 * and the animals' (game/sickness/zoonoses.ts) for the world in play; the save keeps only their ids, which
 * the seed makes again.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { ILLNESSES, ILLNESS_BY_ID, type Deadliness, type IllnessDef, type Symptom } from '../../actors/illness';
import { SPONTANEOUS, TOWN_COURSE } from './epidemics';
import { ZOONOSES, type Zoonosis } from './zoonoses';
import type { TownNode } from '../../worker/protocol';

export type Way = 'breath' | 'touch' | 'water' | 'animals';

export interface WorldIllness {
  def: IllnessDef;
  way: Way;
  /** Named after a town, once the towns are known (its word: "fever", "sweat"). */
  eponym?: string;
  /** Its animals, if carried by them. */
  zoonosis?: Zoonosis;
  /** Seeded in standing and black water (the chance a drink gives it there). */
  water?: number;
  /** How it goes in a town (game/sickness/epidemics.ts). */
  course: (typeof TOWN_COURSE)[string];
}

/** The ids of the world's illnesses all begin so. */
export const WORLD_PREFIX = 'world_';

const DEADLINESS: [Deadliness, number][] = [['mild', 0.45], ['serious', 0.3], ['grave', 0.17], ['deadly', 0.08]];
/** By deadliness: immunity against severity a day, the immunity's half-life (days), and the share of the sick in a town who die. */
const COURSE: Record<Deadliness, { ratio: [number, number]; wane: [number, number]; dies: [number, number] }> = {
  mild: { ratio: [1.2, 1.5], wane: [30, 120], dies: [0, 0] },
  serious: { ratio: [0.68, 0.8], wane: [90, 365], dies: [0.01, 0.04] },
  grave: { ratio: [0.5, 0.6], wane: [365, 3650], dies: [0.07, 0.15] },
  deadly: { ratio: [0.36, 0.45], wane: [365, 1000], dies: [0.2, 0.3] },
};
/** By deadliness: the chance a day, per town, an outbreak begins of itself (of the animals': folk sickening of them together). */
const SPONT: Record<Deadliness, number> = { mild: 0.00002, serious: 0.00002, grave: 0.000006, deadly: 0.000002 };

const CARRIERS: { kinds: string[]; sign: string }[] = [
  { kinds: ['rat', 'squirrel', 'rabbit', 'hare'], sign: 'It is thin, its fur patchy, and it twitches as it goes.' },
  { kinds: ['hen', 'goose', 'duck', 'pigeon'], sign: 'Its feathers are dull and ruffled, and it stands hunched and wheezing.' },
  { kinds: ['cattle', 'sheep', 'goat', 'pig'], sign: 'It is listless and its nose runs; it stands apart from the others.' },
  { kinds: ['boar', 'roe_deer', 'red_deer', 'elk'], sign: 'It is gaunt, and it stumbles as it goes.' },
  { kinds: ['fox', 'wolf', 'dog', 'cat'], sign: 'Its eyes are dull and weeping, and it is thin under its coat.' },
];

/** The symptom an illness is known by, and the names it gives (the folk's). */
const NAMED: Record<Symptom, string[]> = {
  fever: ['the sweating sickness', 'the burning fever', 'the shaking fever', 'the summer fever', 'the hot sickness'],
  cough: ['the red cough', 'the barking cough', 'the grey cough', 'the choking sickness', 'the long cough'],
  rash: ['the speckled sickness', 'the red spots', 'the blistering', 'the scarlet rash', 'the crawling itch'],
  vomiting: ['the retching sickness', 'the bloody flux', 'the black vomit', 'the gripes'],
  weakness: ['the grey wasting', 'the wasting sickness', 'the dwindling', 'the slack sickness'],
  sleepiness: ['the sleeping sickness', 'the drowsing fever', 'the long sleep'],
  pain: ['the bone ache', 'the breaking fever', 'the joint evil', 'the gnawing'],
  dizziness: ['the reeling sickness', 'the dancing sickness', 'the staggers'],
  delirium: ['the dreaming fever', 'the raving sickness', 'the moon sickness'],
};
/** The word an illness named after a town takes, by its symptom. */
const EPONYM: Partial<Record<Symptom, string[]>> = {
  fever: ['fever', 'sweat'], cough: ['cough'], rash: ['pox', 'spots'], vomiting: ['flux'], weakness: ['wasting'], pain: ['ague', 'fever'],
};
const OTHERS: Symptom[] = ['fever', 'weakness', 'pain', 'cough', 'vomiting', 'dizziness', 'sleepiness', 'rash'];

/** The world's own illnesses, from its seed (the same each time). */
export function drawWorldIllnesses(seed: number | string): WorldIllness[] {
  const r = (k: string) => (hashString(`${seed}#worldill#${k}`) % 1e6) / 1e6;
  const pick = <T>(xs: T[], k: string): T => xs[Math.floor(r(k) * xs.length) % xs.length];
  const span = ([a, b]: [number, number], k: string) => a + (b - a) * r(k);
  const n = 2 + Math.floor(r('count') * 3);
  const out: WorldIllness[] = [], names = new Set<string>(), signs = new Set<Symptom>();
  for (let i = 0; out.length < n && i < n + 8; i++) {
    const k = (x: string) => `${i}:${x}`;
    let u = r(k('deadly')), dl: Deadliness = 'mild';
    for (const [d, w] of DEADLINESS) if ((u -= w) < 0) {
      dl = d;
      break;
    }
    // Its way of spreading; a cough goes by the breath, a flux by water.
    const way = pick<Way>(['breath', 'breath', 'touch', 'water', 'animals', 'animals'], k('way'));
    const known: Symptom[] = way === 'breath' ? ['cough', 'fever', 'rash'] : way === 'water' ? ['vomiting', 'pain', 'weakness', 'fever'] : ['fever', 'rash', 'weakness', 'pain', 'sleepiness', 'dizziness'];
    const sign = pick(known.filter((s) => !signs.has(s)).length ? known.filter((s) => !signs.has(s)) : known, k('sign'));
    signs.add(sign);
    const rest = OTHERS.filter((s) => s !== sign).sort((a, b) => r(k(a)) - r(k(b)));
    const s1: Symptom[] = [sign, ...(r(k('s1')) < 0.5 ? [rest[0]] : [])];
    const s2: Symptom[] = [...new Set<Symptom>([sign, rest[0], rest[1]])];
    const worst: Symptom[] = dl === 'grave' || dl === 'deadly' ? ['delirium'] : [];
    const s3: Symptom[] = [...new Set<Symptom>([...s2, rest[2], ...worst])];
    const c = COURSE[dl];
    const sevDay = span([0.15, 0.3], k('sev')), immDay = sevDay * span(c.ratio, k('ratio'));
    const ways: IllnessDef['spreads'] = way === 'breath' ? ['breath', ...(r(k('touch')) < 0.4 ? ['touch' as const] : [])] : way === 'touch' ? ['touch'] : way === 'water' ? ['water', 'food', 'touch'] : ['bites', 'food'];
    // Its name: from its symptom, or (for some) from a town, given when the towns are known.
    let name = pick(NAMED[sign], k('name'));
    for (let j = 0; names.has(name) && j < 5; j++) name = NAMED[sign][(NAMED[sign].indexOf(name) + 1) % NAMED[sign].length];
    if (names.has(name)) continue;
    names.add(name);
    const id = `${WORLD_PREFIX}${out.length}`;
    const def: IllnessDef = {
      id, name, deadliness: dl, sevDay, immDay, recoverDay: span([0.15, 0.4], k('rec')), stages: [s1, s2, s3],
      waneDays: Math.round(span(c.wane, k('wane'))), spreads: ways,
    };
    const w: WorldIllness = {
      def, way,
      course: {
        r0: way === 'breath' ? span([1.4, 2.4], k('r0')) : way === 'touch' ? span([1.2, 1.7], k('r0')) : way === 'water' ? span([1.1, 1.4], k('r0')) : span([0.95, 1.15], k('r0')),
        days: Math.round(span([6, 20], k('days'))), dirt: way === 'water' || undefined, roads: way === 'animals' ? 0.2 : way === 'water' ? 0.4 : 1,
        dies: span(c.dies, k('dies')),
      },
    };
    if (EPONYM[sign] && r(k('eponym')) < 0.25) w.eponym = pick(EPONYM[sign]!, k('epword'));
    if (way === 'animals') {
      const g = pick(CARRIERS, k('carriers'));
      // Few carry a deadly one; more a mild one.
      const top = { mild: 0.15, serious: 0.08, grave: 0.04, deadly: 0.02 }[dl];
      w.zoonosis = { illness: id, carriers: g.kinds, share: [top / 3, top], bite: 0.3, handle: 0.12, meat: 0.3, near: g.kinds[0] === 'cattle' || g.kinds[0] === 'hen' ? 0.0003 : undefined, sign: g.sign };
    }
    if (way === 'water') w.water = span([0.05, 0.2], k('water'));
    out.push(w);
  }
  return out;
}

/** The world in play's own illnesses (set by `registerWorldIllnesses`). */
let current: { seed: string; list: WorldIllness[] } | null = null;

/** The world's own illnesses made known to the illnesses, the towns and the animals, in place of another world's. */
export function registerWorldIllnesses(seed: number | string): WorldIllness[] {
  if (current?.seed === String(seed)) return current.list;
  // Another world's: gone.
  for (let i = ILLNESSES.length - 1; i >= 0; i--) if (ILLNESSES[i].id.startsWith(WORLD_PREFIX)) ILLNESSES.splice(i, 1);
  for (const id of [...ILLNESS_BY_ID.keys()]) if (id.startsWith(WORLD_PREFIX)) ILLNESS_BY_ID.delete(id);
  for (const id of Object.keys(TOWN_COURSE)) if (id.startsWith(WORLD_PREFIX)) delete TOWN_COURSE[id];
  for (const id of Object.keys(SPONTANEOUS)) if (id.startsWith(WORLD_PREFIX)) delete SPONTANEOUS[id];
  for (let i = ZOONOSES.length - 1; i >= 0; i--) if (ZOONOSES[i].illness.startsWith(WORLD_PREFIX)) ZOONOSES.splice(i, 1);
  const list = drawWorldIllnesses(seed);
  for (const w of list) {
    ILLNESSES.push(w.def);
    ILLNESS_BY_ID.set(w.def.id, w.def);
    TOWN_COURSE[w.def.id] = w.course;
    const p = SPONT[w.def.deadliness];
    SPONTANEOUS[w.def.id] = w.way === 'breath' ? (_t, winter) => (winter ? p * 2 : p) : w.way === 'water' ? (t) => p * 2 * Math.max(0.1, 1 - t.san / 80) : () => p;
    if (w.zoonosis) ZOONOSES.push(w.zoonosis);
  }
  current = { seed: String(seed), list };
  return list;
}

/** The world in play's own illnesses. */
export function worldIllnesses(): WorldIllness[] {
  return current?.list ?? [];
}

/** Those named after a town take its name, once the towns are known ("Varn fever"). */
export function nameAfterTowns(towns: TownNode[]): void {
  if (!current || !towns.length) return;
  const big = towns.filter((t) => t.tier === 'city' || t.tier === 'town');
  const from = big.length ? big : towns;
  const used = new Set<number>();
  for (const w of current.list) {
    if (!w.eponym) continue;
    // A town each, where there are enough.
    let i = hashString(`${current.seed}#eponym#${w.def.id}`) % from.length;
    for (let j = 0; used.has(i) && j < from.length; j++) i = (i + 1) % from.length;
    used.add(i);
    w.def.name = `${from[i].name} ${w.eponym}`;
  }
}

/** Water that may carry the world's own illness of water: one, and its chance, drawn by the drink. */
export function waterIllness(roll: number): { id: string; p: number } | null {
  const ws = worldIllnesses().filter((w) => w.water);
  if (!ws.length) return null;
  const w = ws[Math.floor(roll * ws.length) % ws.length];
  return { id: w.def.id, p: w.water! };
}
