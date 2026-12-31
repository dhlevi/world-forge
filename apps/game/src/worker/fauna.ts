/**
 * The animals about the wanderer (docs/design/npcs.md, Animals: Where animals come from; Stage 2):
 * - **Wild:** each chunk has a seeded population by the region's species (core local/fauna.ts,
 *   from its habitats and bestiary), thinned in and near settlements, renewed week by week (so
 *   that a hunted chunk fills again). Each group has a home range and, where there is any near,
 *   water to drink at.
 * - **Kept:** horses at stables and inns; hens, pigs and geese about farmhouses; flocks and herds
 *   of sheep, cattle and goats on the grass about villages.
 * - **Streets:** dogs and cats about the houses of towns, rats by night, pigeons at the markets.
 *
 * The same world, place and week give the same animals (no Math.random).
 */
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { CHUNK, TILE_M, curseHealedKm, type LocalWorld } from '@worldforge/core/local/chunk';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { SPECIES_BY_ID, monstersOf, wildSpecies, type Below, type Species } from '@worldforge/core/local/fauna';
import type { UnderPlan } from '@worldforge/core/local/under';
import { roomGroups } from './denizens';
import { regionAt, type Region } from '@worldforge/core/nature/habitat';
import { bestiary } from '@worldforge/core/nature/bestiary';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { branchById } from '@worldforge/core/gen/deep-branches';
import { wildEdge } from '@worldforge/core/local/deep-wild';
import type { AnimalGroup, PlaceRoom, Spot } from './protocol';
import { STALLS, openGround, tilesBeside } from './people';

/** The horse lines' tiles (a tethered horse, as the local map draws them), where real horses are tied. */
const HORSE_LINES = new Set(['horse']);

/** How far (tiles) a group ranges from its home, by size (birds farther). */
const RANGE = { tiny: 8, small: 12, medium: 20, large: 28, huge: 32 };
/** How much of the wild there is in a settlement, and near one. */
const IN_TOWN = 0.05, NEAR_TOWN = 0.4;

const regions = new Map<string, { region: Region; names: Set<string> }>();
let forWorld: GeneratedWorld | null = null;

function regionFor(w: GeneratedWorld, lon: number, lat: number): { region: Region; names: Set<string> } {
  const k = `${Math.floor(lon * 2)},${Math.floor(lat * 2)}`;
  let hit = regions.get(k);
  if (!hit) {
    const region = regionAt(w.raster, lon, lat);
    hit = { region, names: new Set(bestiary(w.raster.seed, region).map((c) => c.name)) };
    regions.set(k, hit);
  }
  return hit;
}

/** A free tile of open ground (or, for swimmers, water) near a point, by a seeded search. */
function groundNear(local: LocalWorld, x: number, y: number, r: () => number, water = false, tries = 30, spread = 6): Spot | null {
  for (let i = 0; i < tries; i++) {
    const tx = Math.round(x + (r() - 0.5) * 2 * spread), ty = Math.round(y + (r() - 0.5) * 2 * spread);
    if (water) {
      const cx = Math.floor(tx / CHUNK), cy = Math.floor(ty / CHUNK);
      const g = GROUND_TILES[local.chunk(cx, cy).ground[(ty - cy * CHUNK) * CHUNK + (tx - cx * CHUNK)]];
      if (g?.water) return { x: tx, y: ty, z: null };
    }
    if (openGround(local, tx, ty)) return { x: tx, y: ty, z: null };
  }
  return null;
}

/** Water near a place (within `d` tiles), for drinking at: the nearest found on a coarse scan. */
function waterNear(local: LocalWorld, x: number, y: number, d: number): Spot | null {
  let best: Spot | null = null, bd = Infinity;
  for (let ty = y - d; ty <= y + d; ty += 2) for (let tx = x - d; tx <= x + d; tx += 2) {
    const cx = Math.floor(tx / CHUNK), cy = Math.floor(ty / CHUNK);
    const g = GROUND_TILES[local.chunk(cx, cy).ground[(ty - cy * CHUNK) * CHUNK + (tx - cx * CHUNK)]];
    if (!g?.water) continue;
    const dd = (tx - x) * (tx - x) + (ty - y) * (ty - y);
    if (dd < bd) {
      bd = dd;
      best = { x: tx, y: ty, z: null };
    }
  }
  return best;
}

/** Whether it may be found lying in the water. */
const inWater = (s: Species): boolean => !!s.swims && !s.fly && (s.plan === 'serpent' || !!s.atWater);

/** A group of a species about a place: its members spread a little about it, its range and water. */
function group(local: LocalWorld, id: string, s: Species, at: Spot, r: () => number, range?: number): AnimalGroup | null {
  const n = s.group[0] + Math.floor(r() * (s.group[1] - s.group[0] + 1));
  const members: Spot[] = [];
  const taken = new Set<string>();
  for (let i = 0; i < n * 3 && members.length < n; i++) {
    const m = i === 0 ? at : groundNear(local, at.x, at.y, r, inWater(s), 6, 2 + Math.floor(n / 3));
    if (!m || taken.has(`${m.x},${m.y}`)) continue;
    taken.add(`${m.x},${m.y}`);
    members.push(m);
  }
  if (!members.length) return null;
  const rr = range ?? (s.fly ? 30 : RANGE[s.size]);
  return { id, species: s.id, members, home: { x: at.x, y: at.y, r: rr }, water: s.fly && s.home !== 'wild' ? null : waterNear(local, at.x, at.y, Math.min(24, rr)) };
}

/** The animals within `radius` tiles of (x, y) in the week of `time` (winter: the cold months). */
/**
 * The country about a chunk in a cursed land (backlog R2): once its curse is lifted and the healing
 * has reached it, the land as it is without the curse (no cursed creatures, the birds back).
 */
function healedRegion(w: GeneratedWorld, lon: number, lat: number): { region: Region; names: Set<string> } {
  const k = `${Math.floor(lon * 2)},${Math.floor(lat * 2)}:healed`;
  let hit = regions.get(k);
  if (!hit) {
    const r0 = regionAt(w.raster, lon, lat);
    const hab = { ...r0.hab };
    delete hab.cursed;
    const region: Region = { ...r0, hab, main: r0.main.filter((h) => h !== 'cursed') };
    hit = { region, names: new Set(bestiary(w.raster.seed, region).map((c) => c.name)) };
    regions.set(k, hit);
  }
  return hit;
}

/** Kinds of creature a curse does not drive out (the cursed, the dead, and the carrion birds). */
const CURSE_KEEPS = new Set(['crow', 'raven', 'rat']);

/** What comes with each that lies on the world: the chance of them in a chunk at its worst, and how deep in it they begin. And those of the land it does not thin. */
const WITH_IT: Record<string, { come: [string, number, number][]; stay: ReadonlySet<string> }> = {
  winter: { come: [['wolf', 0.05, 0], ['ice_bear', 0.012, 0.25], ['risen_dead', 0.02, 0.35], ['wendigo', 0.008, 0.2]], stay: new Set(['crow', 'raven', 'wolf', 'ice_bear', 'wendigo', 'snow_hare', 'arctic_fox', 'reindeer', 'owl']) },
  blight: { come: [['slime', 0.04, 0], ['fungal_shambler', 0.03, 0.1], ['giant_spider', 0.015, 0.2], ['leshen', 0.008, 0.3]], stay: new Set(['crow', 'raven', 'rat', 'leshen', 'fungal_shambler', 'slime']) },
  god: { come: [['deep_hound', 0.02, 0.1], ['striga', 0.012, 0.15], ['katakan', 0.01, 0.25], ['deep_horror', 0.003, 0.5]], stay: new Set(['crow', 'raven', 'rat', 'striga', 'katakan', 'bat', 'owl', 'wolf', 'fox', 'cat']) },
  dead: { come: [['risen_dead', 0.06, 0], ['skeleton', 0.045, 0.1], ['ghoul', 0.02, 0.15], ['wraith', 0.008, 0.3], ['banshee', 0.005, 0.35], ['barrow_wight', 0.01, 0.4]], stay: new Set(['crow', 'raven', 'rat', 'ghoul', 'banshee', 'owl', 'bat']) },
};

export function animalsIn(w: GeneratedWorld, local: LocalWorld, x: number, y: number, radius: number, time: number, winter: boolean, lifted: Record<string, number> = {}, harsh?: { of: string; deep: number }): AnimalGroup[] {
  if (forWorld !== w) {
    regions.clear();
    forWorld = w;
  }
  const seed = w.raster.seed, week = Math.floor(time / (7 * 86400));
  const out: AnimalGroup[] = [];
  const inBox = (t: Spot) => Math.abs(t.x - x) <= radius && Math.abs(t.y - y) <= radius;

  // ---- The wild, chunk by chunk.
  for (let cy = Math.floor((y - radius) / CHUNK); cy <= Math.floor((y + radius) / CHUNK); cy++) for (let cx = Math.floor((x - radius) / CHUNK); cx <= Math.floor((x + radius) / CHUNK); cx++) {
    const mx = (cx + 0.5) * CHUNK * TILE_M, my = -(cy + 0.5) * CHUNK * TILE_M;
    const [lon, lat] = local.frame.toLL([mx, my]);
    // A cursed land (backlog R2): its own creatures, few others; its dead risen where the curse is
    // the Unquiet Grave; and, once lifted and healed this far, the land as it is without the curse.
    const curse = local.chunk(cx, cy).curse;
    const healed = !!curse && curseHealedKm(lifted[String(curse.heart)], time) >= curse.km;
    const { region, names } = healed ? healedRegion(w, lon, lat) : regionFor(w, lon, lat);
    const thin = local.inSettlement(lon, lat) ? IN_TOWN : local.sitesNear(mx, my, mx, my, 150).length ? NEAR_TOWN : 1;
    if (curse && !healed && curse.type === 'restless-dead') {
      const r = mulberry32(hashString(`${seed}#risen#${cx},${cy}#${week}`));
      const s = SPECIES_BY_ID.get('risen_dead');
      const at = s && r() < 0.35 ? groundNear(local, cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2, r, false, 40, CHUNK / 2) : null;
      const g = s && at && inBox(at) ? group(local, `r:${cx},${cy}:${week}`, s, at, r) : null;
      if (g) out.push(g);
    }
    // What lies on the world (game/story/cataclysm.ts): what comes with it, the more the deeper in it.
    const own = harsh && WITH_IT[harsh.of];
    if (own) for (const [id, most, floor] of own.come) {
      const s = SPECIES_BY_ID.get(id), r = mulberry32(hashString(`${seed}#cold#${cx},${cy}#${week}#${id}`));
      if (!s || harsh.deep < floor || r() >= most * harsh.deep * thin) continue;
      const at = groundNear(local, cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2, r, false, 40, CHUNK / 2), g = at && inBox(at) ? group(local, `c:${cx},${cy}:${week}:${id}`, s, at, r) : null;
      if (g) out.push(g);
    }
    for (const { s, density } of wildSpecies(region, (n) => names.has(n), winter)) {
      const r = mulberry32(hashString(`${seed}#fauna#${cx},${cy}#${week}#${s.id}`));
      const cursedKind = s.monster?.kind === 'cursed' || s.monster?.kind === 'undead';
      // The blight drives out the beasts and the birds; any curse doubles its own creatures.
      const want = density * thin * (curse && !healed ? (cursedKind ? 2 : CURSE_KEEPS.has(s.id) ? 1 : curse.type === 'blight' ? 0.15 : 0.5) : 1) * (own && !own.stay.has(s.id) ? 1 - 0.75 * harsh.deep : 1);
      const n = Math.floor(want) + (r() < want - Math.floor(want) ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const at = groundNear(local, cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2, r, inWater(s), 40, CHUNK / 2);
        if (!at || !inBox(at)) continue;
        const g = group(local, `w:${cx},${cy}:${week}:${s.id}:${i}`, s, at, r);
        // (Those that live at the water, only within reach of it.)
        if (g && (g.water || !s.atWater)) out.push(g);
      }
    }
  }

  // ---- The groves and passes about: what their numbered places hold (the key's notes; worker/denizens.ts).
  const groves = new Map<string, UnderPlan>();
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const p of local.placesBelow(x + dx * CHUNK, y + dy * CHUNK)) if (p.kind === 'grove' || p.kind === 'pass') groves.set(p.id, p);
  for (const p of groves.values()) out.push(...roomGroups(p.id, null, p.surfaceRooms ?? [], week, (tx, ty) => openGround(local, tx, ty)).filter((g) => g.members.every(inBox)));

  // ---- The beasts of the homesteads in the wild (core local/steads.ts): the herd in its pen, hens and a dog about the yard.
  for (const st of local.steads.near(x - radius, y - radius, x + radius, y + radius)) for (const sid of st.beasts) {
    const s = SPECIES_BY_ID.get(sid), r = mulberry32(hashString(`${seed}#kept#${st.site.id}#${sid}`));
    const herd = /cattle|sheep|goat/.test(sid), about = herd && st.pen ? st.pen : st.yard[Math.floor(r() * st.yard.length)] ?? st.house.door;
    const at = s ? groundNear(local, about[0], about[1], r, false, 30, herd ? 2 : 3) : null, g = s && at && inBox(at) ? group(local, `k:${st.site.id}:${sid}`, s, at, r, herd ? 3 : 7) : null;
    // (A family's few, not a village's flock; those in the pen within its fence.)
    if (g) out.push({ ...g, members: g.members.filter((m) => !herd || !st.pen || (Math.abs(m.x - st.pen[0]) <= 4 && Math.abs(m.y - st.pen[1]) <= 3)).slice(0, herd ? 4 : sid === 'dog' ? 1 : 5) });
  }

  // ---- Kept and street animals, by the buildings of the plans.
  const R = radius;
  const buildings = local.buildingsIn(x - R, y - R, x + R, y + R);
  for (const b of buildings) {
    const p = b.f.properties, door = b.doors[0];
    if (!door) continue;
    const r = mulberry32(hashString(`${seed}#kept#${b.bid}`));
    const near = (spread: number) => groundNear(local, door[0], door[1], r, false, 30, spread);
    const add = (sid: string, at: Spot | null, range?: number) => {
      const s = SPECIES_BY_ID.get(sid);
      if (!s || !at || !inBox(at)) return;
      const g = group(local, `${s.home === 'street' ? 's' : 'k'}:${b.bid}:${sid}`, s, at, r, range);
      if (g) out.push(g);
    };
    const role = String(p.role ?? ''), ctx = String(p.ctx ?? ''), village = b.site.tier === 'village';
    if (role === 'stables') add('horse', near(5), 8);
    else if (role === 'inn') {
      add('horse', near(4), 6);
      if (r() < 0.4) add('donkey', near(4), 6);
    }
    if (ctx === 'nomad') {
      // A camp's beasts: dogs everywhere, the herds of the plains and the sands out on the grass (no fowl, and no pigs: they cannot keep up).
      if (r() < 0.3) add('dog', near(4), 14);
      const herd = p.use === 'tipi' ? 1 : r();
      if (herd < 0.16) add('horse', groundNear(local, door[0], door[1], r, false, 40, 24), 24);
      else if (herd < 0.34) add('sheep', groundNear(local, door[0], door[1], r, false, 40, 24), 24);
      else if (herd < 0.44) add('goat', groundNear(local, door[0], door[1], r, false, 40, 20), 18);
    } else if (village || ctx === 'farm' || ctx === 'farming' || ctx === 'suburb') {
      if (r() < 0.55) add('hen', near(4), 6);
      if (r() < 0.25) add('pig', near(4), 5);
      if (r() < 0.12) add('goose', near(5), 8);
      const herd = r();
      // Flocks and herds out on the grass about the village.
      if (herd < 0.18) add('sheep', groundNear(local, door[0], door[1], r, false, 40, 24), 24);
      else if (herd < 0.28) add('cattle', groundNear(local, door[0], door[1], r, false, 40, 24), 24);
      else if (herd < 0.36) add('goat', groundNear(local, door[0], door[1], r, false, 40, 20), 18);
    }
    if (!village) {
      // A town's dogs and cats about the houses.
      if (r() < 0.1) add('dog', near(3), 14);
      if (r() < 0.12) add('cat', near(3), 12);
    }
  }
  // The horse lines of a market or an inn's yard (drawn as tethered horses once: from play, 21
  // December 2026): real horses tied there, a string of them to each line.
  const lines: Spot[] = [], rh = mulberry32(hashString(`${seed}#horselines#${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}`));
  for (const t of tilesBeside(local, x - R, y - R, x + R, y + R, HORSE_LINES)) {
    if (lines.some((m) => Math.abs(m.x - t.x) < 6 && Math.abs(m.y - t.y) < 6)) continue;
    lines.push(t);
    const g = group(local, `k:horselines:${t.x},${t.y}`, SPECIES_BY_ID.get('horse')!, t, rh, 2);
    if (g) out.push(g);
  }
  // Rats about the houses of a town, and pigeons at its markets.
  const town = buildings.filter((b) => b.site.tier !== 'village');
  if (town.length) {
    const r = mulberry32(hashString(`${seed}#street#${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}#${week}`));
    for (let i = 0, n = Math.round(town.length / 12); i < n; i++) {
      const b = town[Math.floor(r() * town.length)], door = b.doors[0];
      if (!door) continue;
      const s = SPECIES_BY_ID.get('rat')!, at = groundNear(local, door[0], door[1], r, false, 20, 4);
      if (at && inBox(at)) {
        const g = group(local, `s:${b.bid}:rat:${i}`, s, at, r, 10);
        if (g) out.push(g);
      }
    }
    const stalls = tilesBeside(local, x - R, y - R, x + R, y + R, STALLS);
    const seenMarkets: Spot[] = [];
    for (const t of stalls) {
      if (seenMarkets.some((m) => Math.abs(m.x - t.x) < 20 && Math.abs(m.y - t.y) < 20)) continue;
      seenMarkets.push(t);
      const g = group(local, `s:market:${t.x},${t.y}:pigeon`, SPECIES_BY_ID.get('pigeon')!, t, r, 16);
      if (g) out.push(g);
    }
  }
  return out;
}

/**
 * The wild game a place holds (fieldcraft.md, stage 2: signs on the travel map): the region's wild
 * species that walk (not the birds, nor the tiniest), each with how many groups to a chunk, thinned
 * in and near settlements as the local map thins them.
 */
export function gameAt(w: GeneratedWorld, local: LocalWorld, lon: number, lat: number, winter: boolean): { id: string; density: number }[] {
  if (forWorld !== w) {
    regions.clear();
    forWorld = w;
  }
  const { region, names } = regionFor(w, lon, lat);
  const [mx, my] = local.frame.fromLL(lon, lat);
  const thin = local.inSettlement(lon, lat) ? IN_TOWN : local.sitesNear(mx, my, mx, my, 150).length ? NEAR_TOWN : 1;
  return wildSpecies(region, (n) => names.has(n), winter)
    .filter(({ s }) => !s.fly && s.size !== 'tiny' && s.home === 'wild')
    // Monsters are not thinned near people: they come to the edges of settlements by night.
    .map(({ s, density }) => ({ id: s.id, density: Math.round(density * (s.monster ? 1 : thin) * 1000) / 1000 }))
    .filter((x) => x.density > 0);
}

/** The kind of place below the land a plan is, for what lives there (core local/under.ts kinds). */
/** The kind of cavern each kind of branch's place counts as for its beasts (U9). */
const BRANCH_CAVERN: Record<string, string> = { crystal: 'cavern', mushroom: 'fungal', shore: 'lake', outpost: 'ruins', den: 'cavern', maze: 'cavern', dead: 'tunnel' };
const BELOW_OF: Record<string, Below> = { sewer: 'sewer', warren: 'sewer', deeps: 'cave', crypt: 'crypt', catacomb: 'crypt', ruin: 'crypt', labyrinth: 'crypt', endless: 'crypt', cave: 'cave', mine: 'cave', well: 'cave', deep: 'deep' };
/**
 * How often each kind of monster is met below, by the kind of place: vermin most in the sewers and
 * caves, the dead in the crypts and catacombs (haunted: backlog L3), beasts in the deep.
 */
const BELOW_WEIGHT: Record<Below, Record<string, number>> = {
  sewer: { vermin: 3, beast: 1, undead: 1, giant: 0.4, cursed: 0.3 },
  crypt: { undead: 3, vermin: 1, beast: 0.5, giant: 0.2, cursed: 0.5 },
  cave: { vermin: 2, beast: 2, giant: 0.6, undead: 0.3, cursed: 0.3 },
  deep: { beast: 3, vermin: 2, giant: 1, undead: 0.3, cursed: 0.3 },
};
/**
 * Open tiles below for each group of monsters that wanders there besides those the rooms hold (a
 * level of 1,200 tiles holds one), and at most so many to a level.
 */
const TILES_PER_GROUP = 1200, MOST_GROUPS = 5;
/**
 * A sewer's levels, gentlest first (from play, 4 December 2026): its top level holds only the
 * monsters of tier 1 (rats, leeches, kobolds), its cisterns tier 2 as well (goblins, the drowned), and
 * the warrens below them anything; in the warrens the small folk are met most.
 */
const SEWER_TIER = [1, 2];
/** A great cave or ruin (D2): as many levels as make one (the plan's levels below the land), and the level from which the deep's monsters are met too. */
const GREAT_LEVELS = 5, GREAT_DEEP = 3;
/** An endless dungeon's level from which the deep's monsters are met (D5). */
const ENDLESS_DEEP = 10;
const WARREN_WEIGHT: Record<string, number> = { beast: 4, vermin: 2, undead: 0.3, giant: 0.2, cursed: 0.1 };

/**
 * The monsters below the land about (x, y) at level z (docs/design/monsters.md): in the sewers
 * under the towns, the crypts and catacombs, and the caves, by the kind of place (core local/fauna.ts
 * `monstersOf`), a group for every so many open tiles of a level, seeded by the place and the week
 * (so that a cleared sewer fills again in time).
 */
export function monstersBelow(w: GeneratedWorld, local: LocalWorld, x: number, y: number, z: number, time: number): AnimalGroup[] {
  const week = Math.floor(time / (7 * 86400));
  const plans = new Map<string, UnderPlan>();
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const p of local.placesBelow(x + dx * CHUNK, y + dy * CHUNK)) plans.set(p.id, p);
  const out: AnimalGroup[] = [];
  for (const p of plans.values()) {
    for (const L of p.levels) {
      if (L.z !== z) continue;
      const where = BELOW_OF[L.kind ?? p.kind];
      if (!where) continue;
      // In the deep, by the kind of cavern (a tunnel's stop: 'tunnel'); none wander a city's cavern.
      const node = /^deep(\d+)$/.exec(p.id), dn = node ? w.raster.underworld?.nodes[Number(node[1])] : undefined;
      if (dn?.city) continue;
      // A branch's place (U9): none in a hamlet; in the others, by the kind of cavern it is laid as.
      const br = /^deepb/.test(p.id) && w.raster.underworld ? branchById(w.raster.underworld, p.id) : undefined;
      if (br?.kind === 'hamlet') continue;
      const cavern = dn ? dn.kind : br ? BRANCH_CAVERN[br.kind] : /^deept/.test(p.id) ? 'tunnel' : '';
      // A great cave or a great ruin's deeps (D2): harder the deeper; its first level gentler, and from
      // its fourth level down what lives in the deep as well, in bigger groups.
      const li = p.levels.indexOf(L), great = where === 'cave' && p.levels.length >= GREAT_LEVELS;
      // An endless dungeon (D5): harder the deeper, without end: the lesser monsters only near the
      // top, the deep's from the tenth level, and more of them, in bigger groups, the deeper.
      const depth = p.kind === 'endless' ? (p.depth0 ?? 1) + li : 0;
      const deeper = (great && li >= GREAT_DEEP) || depth >= ENDLESS_DEEP;
      // A labyrinth's first two rings hold only the lesser monsters (from play, 9 December 2026: a pack of ghouls on the first ring).
      const lab = p.kind === 'labyrinth';
      const warren = L.kind === 'warren', most = depth ? (depth <= 2 ? 1 : depth <= 5 ? 2 : 3) : where === 'sewer' && !warren ? SEWER_TIER[li] ?? 3 : (great && li === 0) || (lab && li <= 1) ? 2 : 3;
      const kinds = monstersOf(where).filter((sp) => (where !== 'deep' || !cavern || !sp.monster?.caverns || sp.monster.caverns.includes(cavern)) && (sp.monster?.tier ?? 3) <= most);
      if (deeper) for (const sp of monstersOf('deep')) if ((!sp.monster?.caverns || sp.monster.caverns.includes('tunnel')) && !kinds.includes(sp)) kinds.push(sp);
      const tileOpen = (x: number, y: number) => {
        const i = x - L.x0, j = y - L.y0;
        if (i < 0 || j < 0 || i >= L.w || j >= L.h) return false;
        const q = j * L.w + i, o = L.object[q];
        return !!L.ground[q] && !GROUND_TILES[L.ground[q]]?.water && (!o || !!OBJECT_TILES[o]?.pass);
      };
      // Those the key's notes put in its rooms; then those that wander the level.
      const inRooms = roomGroups(p.id, z, L.rooms ?? [], week, tileOpen);
      out.push(...inRooms);
      if (!kinds.length) continue;
      const weight = warren ? WARREN_WEIGHT : BELOW_WEIGHT[where];
      const open: Spot[] = [];
      for (let j = 0; j < L.h; j++) for (let i = 0; i < L.w; i++) {
        const q = j * L.w + i, o = L.object[q];
        if (L.ground[q] && (!o || OBJECT_TILES[o]?.pass)) open.push({ x: L.x0 + i, y: L.y0 + j, z });
      }
      if (open.length < 30) continue;
      const r = mulberry32(hashString(`${w.raster.seed}#below#${p.id}#${z}#${week}`));
      const n = Math.min(MOST_GROUPS + Math.floor(depth / 10), Math.max(inRooms.length ? 0 : 1, Math.round((open.length / TILES_PER_GROUP) * (1 + depth / 15))));
      const total = kinds.reduce((t, s) => t + (weight[s.monster!.kind] ?? 1), 0);
      for (let i = 0; i < n; i++) {
        let roll = r() * total, s = kinds[0];
        for (const k of kinds) if ((roll -= weight[k.monster!.kind] ?? 1) <= 0) {
          s = k;
          break;
        }
        const at = open[Math.floor(r() * open.length)];
        const near = open.filter((t) => Math.abs(t.x - at.x) <= 3 && Math.abs(t.y - at.y) <= 3);
        const count = s.group[0] + Math.floor(r() * (s.group[1] - s.group[0] + 1)) + (deeper && s.group[1] > 1 ? 1 : 0) + (s.group[1] > 1 ? Math.floor(depth / 12) : 0);
        const members: Spot[] = [at];
        for (let k = 0; k < count * 3 && members.length < count && near.length > 1; k++) {
          const m = near[Math.floor(r() * near.length)];
          if (!members.some((x2) => x2.x === m.x && x2.y === m.y)) members.push(m);
        }
        out.push({ id: `u:${p.id}:${z}:${week}:${i}`, species: s.id, members, home: { x: at.x, y: at.y, r: 16 }, water: null });
      }
    }
  }
  // The wild ground about a cavern (U10: core local/deep-wild.ts): its beasts by its kind, chunk by
  // chunk about the wanderer (none in a city's cavern).
  const wc = local.wildAt(x, y, z);
  if (wc && !wc.city) {
    const kinds = monstersOf('deep').filter((sp) => !sp.monster?.caverns || sp.monster.caverns.includes(wc.kind));
    const weight = BELOW_WEIGHT.deep, total = kinds.reduce((t, sp) => t + (weight[sp.monster!.kind] ?? 1), 0);
    const cx0 = Math.floor(x / CHUNK), cy0 = Math.floor(y / CHUNK);
    for (let dy = -1; dy <= 1 && kinds.length; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cx = cx0 + dx, cy = cy0 + dy, L = local.chunk(cx, cy).layers.find((l) => l.z === z);
      if (!L) continue;
      const open: Spot[] = [];
      for (let k = 0; k < CHUNK * CHUNK; k++) {
        const o = L.object[k], gx = cx * CHUNK + (k % CHUNK), gy = cy * CHUNK + Math.floor(k / CHUNK);
        if (L.ground[k] && !GROUND_TILES[L.ground[k]]?.water && (!o || OBJECT_TILES[o]?.pass) && wildEdge(wc, gx, gy) < 1) open.push({ x: gx, y: gy, z });
      }
      if (open.length < 200) continue;
      const r = mulberry32(hashString(`${w.raster.seed}#wild#${wc.node}#${cx},${cy}#${week}`));
      // About one group to a chunk and a half of open ground.
      const n = r() < (open.length / (CHUNK * CHUNK)) * 0.7 ? 1 : 0;
      for (let i = 0; i < n; i++) {
        let roll = r() * total, sp = kinds[0];
        for (const k2 of kinds) if ((roll -= weight[k2.monster!.kind] ?? 1) <= 0) {
          sp = k2;
          break;
        }
        const at = open[Math.floor(r() * open.length)];
        const near = open.filter((t) => Math.abs(t.x - at.x) <= 3 && Math.abs(t.y - at.y) <= 3);
        const count = sp.group[0] + Math.floor(r() * (sp.group[1] - sp.group[0] + 1));
        const members: Spot[] = [at];
        for (let k2 = 0; k2 < count * 3 && members.length < count && near.length > 1; k2++) {
          const m = near[Math.floor(r() * near.length)];
          if (!members.some((x2) => x2.x === m.x && x2.y === m.y)) members.push(m);
        }
        out.push({ id: `w:${wc.node}:${cx},${cy}:${week}:${i}`, species: sp.id, members, home: { x: at.x, y: at.y, r: 24 }, water: null });
      }
    }
  }
  return out;
}

/** The numbered places about (x, y) on level z (null: the surface, a grove's), with their places (game/below/below.ts). */
export function roomsAbout(local: LocalWorld, x: number, y: number, z: number | null): PlaceRoom[] {
  const plans = new Map<string, UnderPlan>();
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const p of local.placesBelow(x + dx * CHUNK, y + dy * CHUNK)) plans.set(p.id, p);
  const out: PlaceRoom[] = [];
  for (const p of plans.values()) {
    if (z === null) {
      for (const r of p.surfaceRooms ?? []) out.push({ place: p.id, kind: p.kind, title: p.title ?? p.id, z: null, ...r, ...(p.cursed ? { cursed: true, ...(p.curse ? { curse: p.curse } : {}), ...(p.heart !== undefined ? { heart: p.heart } : {}) } : {}) });
      continue;
    }
    for (const L of p.levels) if (L.z === z) for (const r of L.rooms ?? []) out.push({ place: p.id, kind: L.kind ?? p.kind, title: L.areas[0]?.split(',')[0] ?? p.id, z, ...r, ...(p.cursed ? { cursed: true, ...(p.curse ? { curse: p.curse } : {}), ...(p.heart !== undefined ? { heart: p.heart } : {}) } : {}) });
  }
  return out;
}
