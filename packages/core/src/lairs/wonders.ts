/**
 * Places worth finding (backlog N58b; docs/design/weather-and-world.md, Places worth finding): kinds of
 * grove with a keeper or a nature of their own (a druid's, the dryads', a witch's in the swamps, a great
 * oasis), and the springs (a mound of stepped pools, a basin of geysers, a lake of many colours). Each is
 * a glade (lairs/base.ts, `LairSite`) with its kind among its tags, laid by towns/manager.ts `wonders`
 * from generator version 19 on; the groves are built by lair.ts, the springs here.
 */
import { type Rng, hashString, mulberry32 } from '../gen/rng';
import { DMath } from '../dmath';
import { fbm, Simplex3 } from '../gen/noise';
import type { KeyNote } from '../keys/flavour';
import { empty, Field, type LairMap, type LairRoom, type LairSite, lairSize, type Pt, wander } from './base';

export type Wonder = 'druid' | 'dryad' | 'witch' | 'oasis' | 'pools' | 'geysers' | 'lake';
/** The tag each goes by; and what it is, for the maps. */
export const WONDERS: Record<Wonder, { tag: string; word: string }> = {
  druid: { tag: 'druid grove', word: "a druid's grove" },
  dryad: { tag: 'dryad grove', word: "a dryads' grove" },
  witch: { tag: 'witch grove', word: "a witch's grove in the swamp" },
  oasis: { tag: 'oasis grove', word: 'a great oasis' },
  pools: { tag: 'stepped pools', word: 'hot springs in stepped pools' },
  geysers: { tag: 'geyser basin', word: 'a basin of geysers' },
  lake: { tag: 'coloured lake', word: 'a lake of many colours' },
};
export const wonderOf = (tags: readonly string[]): Wonder | null => (Object.keys(WONDERS) as Wonder[]).find((w) => tags.includes(WONDERS[w].tag)) ?? null;
export const isSpring = (w: Wonder | null): boolean => w === 'pools' || w === 'geysers' || w === 'lake';

/** The clearings of each kind of grove, the largest first (as many as it has clearings). */
export const WONDER_FEATS: Partial<Record<Wonder, string[]>> = {
  druid: ['stones', 'hut', 'spring', 'tree', 'shrine'],
  dryad: ['tree', 'pond', 'flowers', 'spring', 'clearing'],
  witch: ['pond', 'hut', 'shrine', 'clearing', 'rocks'],
  oasis: ['pond', 'flowers', 'camp', 'tree', 'spring'],
};

/** What their clearings are, where it is not as in any grove. */
export const WONDER_KEY: Partial<Record<Wonder, Partial<Record<string, [string, string[]]>>>> = {
  druid: {
    stones: ['The circle', ['A ring of standing stones, swept clean of leaves; fresh garlands hang on the tallest.', 'Menhirs stand in a wide ring about a flat stone. The turf between them is worn by bare feet.']],
    hut: ["The druid's hut", ['A round hut of wattle and turf, bundles of herbs hung under its eaves.', 'A low hut grown over with ivy; a sickle hangs by its door.']],
    spring: ['The sacred spring', ['Clear water rises into a basin of white stones; strips of cloth are tied to the bushes about it.', 'A spring wells up among ferns. Small carved figures lie on its bottom.']],
    tree: ['The elder oak', ['An oak of a thousand years, mistletoe thick in its crown.', 'The oldest tree of the wood. Its lowest boughs rest on the ground like elbows.']],
  },
  dryad: {
    tree: ['The heart tree', ['A tree vast beyond its kind; its bark lies in folds that are almost a face.', 'The great tree at the heart of the grove. Its leaves stir when there is no wind.']],
    pond: ['The mirror pool', ['A pool so still that the crowns above lie in it whole.', 'Clear water over pale sand; petals turn on it slowly, all one way.']],
    flowers: ['The blossom lawn', ['Flowers of every season stand open here together.', 'Deep grass and blossom, and a ring trodden in it by light feet.']],
    clearing: ['The quiet lawn', ['Moss as deep as a bed. The birds fall silent, then one by one begin again.', 'Slender trees stand about this lawn like people who have just stopped talking.']],
  },
  witch: {
    pond: ['The black pool', ['Still black water. Bubbles rise in it, one at a time, from a long way down.', 'A dark pool, with a plank laid out over it and a rope tied to the end.']],
    hut: ["The witch's hut", ['A crooked hut on the only dry ground, smoke seeping through its thatch; jars crowd the sill.', 'A hut of black timber and reeds, strings of bones and feathers clacking at its door.']],
    shrine: ['The figure', ['A figure of twigs, clay and hair, taller than a man. Somebody feeds it.', 'A post carved with a long face, its mouth stained dark.']],
    clearing: ['The hummock', ['A hummock of firm ground, with pale toadstools in rows. They have been planted.', 'Dry moss among dead trees; lanterns hang here, unlit.']],
  },
  oasis: {
    flowers: ['The gardens', ['Gardens under the palms, melons and herbs in beds with little channels between.', 'Pomegranates and roses grow in the shade, watered from the pool.']],
  },
};

const note = (label: string, text: string): KeyNote => ({ label, text });
/**
 * Who and what is in a grove of these kinds, in place of what any grove may hold (its hazards and treasure are kept): its keeper by the hut,
 * tame beasts, and nothing that comes to kill (but for what a witch keeps by her pool).
 */
export function wonderNotes(w: Wonder, feat: string, notes: KeyNote[] | undefined, rnd: Rng): KeyNote[] {
  const kept = (notes ?? []).filter((n) => n.label === 'Treasure' || (n.label === 'Hazard' && w === 'witch'));
  const who = (text: string) => [note('Who is here', text), ...kept];
  if (feat === 'hut') return who(w === 'witch' ? 'A hedge witch, stirring a pot, who does not look round.' : 'A druid lives here, and knows every tree by name.');
  if (w === 'druid' && feat === 'stones' && rnd() < 0.4) return who('Two druids, at their rites.');
  // (N59: the old trees' own herdsman, now and then; and a worse neighbour for a witch.)
  if ((w === 'druid' || w === 'dryad') && feat === 'tree' && rnd() < 0.35) return who('A treant stands here, as still as any tree.');
  if (w === 'witch' && feat === 'clearing' && rnd() < 0.4) return who('A bog hag squats here, plaiting reeds.');
  if (w === 'druid' && feat === 'tree') return who('A stag grazes here, unafraid.');
  if (w === 'dryad' && feat !== 'tree' && rnd() < 0.6) return who(rnd() < 0.5 ? 'A stag lies in the grass, and only lifts its head.' : 'An owl looks down, wide awake at noon.');
  if (w === 'witch' && feat === 'pond' && rnd() < 0.5) return who('A viper, coiled on the plank.');
  if (w === 'witch' && feat !== 'pond') return who('Two ravens, which follow you with their eyes.');
  if (w === 'oasis' && feat === 'camp') return who('Three travellers, resting in the shade.');
  return kept;
}

// ---- Springs -------------------------------------------------------------------------------------

/** The waters of the springs from the hottest to the coolest: their ground tile, and their colour on the maps. */
const WATERS: [string, string][] = [['pool_blue', '#2f7fb8'], ['hot_spring', '#6fb3b0'], ['pool_green', '#6fae5a'], ['pool_yellow', '#e0c04a'], ['pool_orange', '#d0782e']];
/** The stepped pools: how many steps, and how far the mound reaches (m). */
const STEPS = 6, MOUND_R = 32;

const HOOKS: Partial<Record<Wonder, string[]>> = {
  pools: ['It is said that whoever bathes in every pool from the lowest to the highest in one night will be forgiven one thing.', 'Two villages have quarrelled for generations over whose sick may bathe here first.'],
  geysers: ['The herders tell the hour by the great geyser. This year it has begun to come late.', 'An oracle once sat here and read the steam; her stool is still among the vents.'],
  lake: ['Dyers come for the orange mud at the rim, and say that it is never the same colour twice.', 'No bird will cross the lake. Nobody has seen why.'],
};

/** A site of springs: a mound of stepped pools, a basin of geysers, or a lake ringed with colours. */
export function buildSprings(site: LairSite, kind: Wonder): LairMap {
  const rnd = mulberry32(site.seed), noise = new Simplex3(mulberry32(hashString(`springs#${site.seed}`)));
  const [W, H] = lairSize(site);
  const loops = WATERS.map(() => [] as Pt[][]);
  const wob = (x: number, y: number, s: number) => fbm(noise, x / 11, y / 11, s, 2);
  /** Adds the shape where `f` is above nought to one of the waters. */
  const water = (i: number, f: (x: number, y: number) => number) => loops[i].push(...new Field(W, H, f).contours());
  const c: Pt = kind === 'pools' ? [W / 2, H * 0.36] : [W / 2, H / 2];
  const vents: Pt[] = [];
  const rooms: LairRoom[] = [];
  const room = (p: Pt, name: string, text: string, notes: KeyNote[] = []) => rooms.push({ n: rooms.length + 1, p, name, text, notes });
  let ground: (x: number, y: number) => number, rise: ((p: Pt) => number) | undefined;
  if (kind === 'pools') {
    // A mound of sinter, long in front and short behind, in steps; on each step a row of scalloped pools.
    const R = Math.min(MOUND_R, W * 0.42), band = R / STEPS, skew = rnd() * 7;
    const far = (x: number, y: number) => DMath.hypot2(x - c[0], (y - c[1]) * (y < c[1] ? 1.7 : 0.9)) + 1.6 * wob(x, y, 1.3);
    ground = (x, y) => 1 - far(x, y) / (R + 2);
    rise = (p) => Math.max(0, STEPS - Math.floor(Math.max(0, far(p[0], p[1])) / band));
    for (let s = 0; s < STEPS; s++) {
      water(Math.min(WATERS.length - 1, s), (x, y) => {
        const d = far(x, y), f = d / band - s;
        if (s === 0) return 0.72 - f;
        const n = Math.max(3, Math.round((d * 5.2) / 7.5)), a = ((DMath.atan2(y - c[1], x - c[0]) / (Math.PI * 2) + 1) * n + s * 0.5 + skew) % n, u = a - Math.floor(a);
        // (Some have run dry.)
        if (hashString(`${site.seed}#${s}#${Math.floor(a)}`) % 100 < 14) return -1;
        return Math.min(f - 0.24, 0.94 - f, (u - 0.1) * 2, (0.9 - u) * 2);
      });
    }
    room(c, 'The source', 'Water the blue of a summer dusk wells up without a sound, and spills over the lip all round.');
    room([c[0], c[1] + band * 3.4], 'The steps', 'Pool below pool, each a shade warmer in colour and cooler to the hand, with rims like lace.', rnd() < 0.5 ? [note('Who is here', 'A pilgrim, come to bathe.')] : []);
  } else if (kind === 'geysers') {
    const R = Math.min(W, H) * 0.44;
    ground = (x, y) => 1 - DMath.hypot2((x - c[0]) / 1.25, y - c[1]) / R + 0.35 * wob(x, y, 2.1);
    const n = 6 + Math.floor(rnd() * 4), at: Pt[] = [c];
    for (let t = 0; t < 200 && at.length < n; t++) {
      const p: Pt = [c[0] + (rnd() - 0.5) * R * 2.1, c[1] + (rnd() - 0.5) * R * 1.7];
      if (ground(p[0], p[1]) > 0.18 && at.every((q) => DMath.hypot2(q[0] - p[0], q[1] - p[1]) > 9)) at.push(p);
    }
    at.forEach((p, i) => {
      vents.push(p);
      // A pool by the vent, never over it; its runnel coloured.
      const a = rnd() * Math.PI * 2, r = i ? 1.8 + rnd() * 1.8 : 4, q: Pt = [p[0] + DMath.cos(a) * (r + 2.6), p[1] + DMath.sin(a) * (r + 2.6)];
      water(4, (x, y) => 1 - DMath.hypot2(x - q[0], y - q[1]) / (r + 1.3) + 0.25 * wob(x, y, 3 + i));
      water(rnd() < 0.5 ? 0 : 1, (x, y) => 1 - DMath.hypot2(x - q[0], y - q[1]) / r + 0.25 * wob(x, y, 3 + i));
    });
    room([c[0] + 3, c[1] + 3], 'The great geyser', 'A cone of pale crust as high as a man, wet from its last breath. The ground hums before it blows.');
    if (at[1]) room([at[1][0] + 2.2, at[1][1] + 2.2], 'The vents', 'Small vents mutter and spit among pools like cut stones.');
  } else {
    // A lake, ring within ring: rust and yellow at its rim, green, and the deep blue eye.
    const R = Math.min(W, H) * 0.42, asp = 1 + rnd() * 0.35;
    const far = (x: number, y: number) => DMath.hypot2((x - c[0]) / asp, y - c[1]) / R + 0.22 * wob(x, y, 4.4);
    ground = (x, y) => 1.08 - far(x, y);
    ([[4, 0.92], [3, 0.78], [2, 0.66], [1, 0.55], [0, 0.4]] as const).forEach(([i, r]) => water(i, (x, y) => r - far(x, y)));
    room([c[0], Math.min(H - 5, c[1] + R * 0.96)], 'The shore', 'The rim is rust and gold, in ripples; beyond it the water goes from yellow through green to a blue without a bottom.');
  }
  const field = new Field(W, H, ground);
  field.clean(60, 1e9);
  const side = rnd() < 0.5 ? -4 : W + 4, way = wander([c[0], Math.min(H - 6, c[1] + H * 0.4)], [side, H * (0.6 + 0.3 * rnd())], rnd, 0.15, 3);
  const pools = [4, 3, 2, 1, 0].map((i) => ({ ground: WATERS[i][0], colour: WATERS[i][1], loops: loops[i] })).filter((p) => p.loops.length);
  const m: LairMap = { ...empty(site, W, H), outlines: field.contours(), open: (p: Pt) => field.at(p) > 0, onEdge: () => false, pools, vents, ...(rise ? { rise } : {}) };
  m.levels = [m];
  m.rooms = rooms;
  m.mouths = [{ p: [Math.max(0, Math.min(W, way[way.length - 1][0])), way[way.length - 1][1]], dir: side < 0 ? 0 : Math.PI }];
  const hooks = HOOKS[kind] ?? [''];
  m.hook = hooks[Math.floor(rnd() * hooks.length)];
  return m;
}
