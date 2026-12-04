/**
 * The dwellers of the fallen cities of the lower deep (docs/design/underworld.md, U5): where a
 * fallen city is held by a band of a people of the deep (core gen/deep-peoples.ts, `ruin`), the band
 * lives in its hall in the ruins (core lairs/deep.ts): survivors keep to themselves; scavengers rob
 * those who come among them, as the robbers of the land do (world/strife.ts).
 */
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { CHUNK, type LocalWorld } from '@worldforge/core/local/chunk';
import type { PlacedLevel, PlacedRoom } from '@worldforge/core/local/under';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { CULTURES } from '@worldforge/core/names/cultures';
import { personName } from '@worldforge/core/lore/names';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { lookFor } from './people';
import type { PlacedPerson, PlanStop, Spot } from './protocol';

/** The band's hall in a fallen city's key. */
const HALL = /^The (survivors' hall|scavengers' camp)$/;

/** Open floor of a level at a tile. */
function openAt(l: PlacedLevel, x: number, y: number): boolean {
  const i = x - l.x0, j = y - l.y0;
  if (i < 0 || j < 0 || i >= l.w || j >= l.h) return false;
  const q = j * l.w + i, g = l.ground[q], o = l.object[q];
  return !!g && !!GROUND_TILES[g]?.pass && !GROUND_TILES[g]?.water && (!o || !!OBJECT_TILES[o]?.pass);
}

/** The bands of the fallen cities about (x, y), at their halls; the same band each time. */
export function ruinFolkIn(w: GeneratedWorld, local: LocalWorld, x: number, y: number, radius: number): PlacedPerson[] {
  const u = w.raster.underworld;
  if (!u) return [];
  const out: PlacedPerson[] = [];
  const seen = new Set<string>();
  const r0 = Math.ceil(radius / CHUNK) + 1;
  for (let dy = -r0; dy <= r0; dy++) for (let dx = -r0; dx <= r0; dx++) {
    for (const p of local.placesBelow(x + dx * CHUNK, y + dy * CHUNK)) {
      const m = /^deep(\d+)$/.exec(p.id);
      if (!m || seen.has(p.id)) continue;
      seen.add(p.id);
      const node = u.nodes[Number(m[1])], ruin = node?.ruin;
      if (!ruin || ruin.held !== 'dwellers' || ruin.people === undefined) continue;
      for (const l of p.levels) {
        const hall = (l.rooms ?? []).find((q) => HALL.test(q.name));
        if (hall) out.push(...band(w, l, hall, p.id, ruin.people, ruin.band ?? 'scavengers'));
      }
    }
  }
  return out.filter((q) => q.at && Math.max(Math.abs(q.at.x - x), Math.abs(q.at.y - y)) <= radius + 16);
}

/** A band of four to seven of a people of the deep in its hall: its head and the rest. */
function band(w: GeneratedWorld, l: PlacedLevel, hall: PlacedRoom, place: string, ci: number, kind: 'survivors' | 'scavengers'): PlacedPerson[] {
  const seed = w.raster.seed, r = mulberry32(hashString(`${seed}#ruinband#${place}`));
  // Open floor of the hall, and about it (the hall's box is where its name is written).
  const tiles: Spot[] = [];
  for (let yy = hall.y - 6; yy < hall.y + hall.h + 6; yy++) for (let xx = hall.x - 6; xx < hall.x + hall.w + 6; xx++) if (openAt(l, xx, yy)) tiles.push({ x: xx, y: yy, z: l.z });
  if (!tiles.length) return [];
  const cx = hall.x + hall.w / 2, cy = hall.y + hall.h / 2;
  tiles.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy) || a.x - b.x || a.y - b.y);
  const n = 4 + Math.floor(r() * 4), out: PlacedPerson[] = [];
  const scav = kind === 'scavengers';
  let head = '';
  for (let i = 0; i < n && i * 2 < tiles.length; i++) {
    const at = tiles[i * 2];
    const female = r() < (scav ? 0.25 : 0.5);
    const nm = personName(ci, female, r);
    if (!i) head = nm.given;
    const age = 16 + Math.floor(r() * 40);
    const plan: PlanStop[] = [
      { from: 0, to: 7, act: 'sleep', place: 'bed', at },
      { from: 7, to: 22, act: scav ? 'leisure' : 'work', place: 'out', at },
      { from: 22, to: 24, act: 'sleep', place: 'bed', at },
    ];
    const id = `ruin:${place}#${i}`;
    out.push({
      id, name: nm.full, given: nm.given, female, age, culture: ci, people: CULTURES[ci]?.people ?? 'deep folk',
      trade: scav ? (i === 0 ? 'scavenger chief' : 'scavenger') : i === 0 ? 'elder of the survivors' : 'survivor', role: i === 0 ? 'head' : 'member',
      traits: scav && r() < 0.3 ? ['Wrathful'] : [], means: 'poor', household: `the band of ${head}`, homeId: `ruin:${place}`,
      homeName: scav ? 'a scavengers\' camp in a fallen city' : 'a survivors\' hall in a fallen city', ties: [],
      // Scavengers rob those who come among them, as robbers do; survivors keep to themselves.
      template: scav ? 'bandit' : 'labour', day: 0, plan, home: at, at, facing: 's',
      look: lookFor(seed, ci, { female, age }, 'rough', r),
    });
  }
  return out;
}

/**
 * The people of a sunless sea's landing (docs/design/underworld.md, U5): where a people of its
 * shores runs a ferry, its ferryman and a hand by the landing; where they hire out boats, two or
 * three boatmen by their boats. They sleep there and work there, the same people each time; in
 * talk they take the wanderer across (game/conversation.ts).
 */
export function seaFolkIn(w: GeneratedWorld, local: LocalWorld, x: number, y: number, radius: number): PlacedPerson[] {
  const u = w.raster.underworld;
  if (!u) return [];
  const out: PlacedPerson[] = [];
  const seen = new Set<string>();
  const r0 = Math.ceil(radius / CHUNK) + 1;
  for (let dy = -r0; dy <= r0; dy++) for (let dx = -r0; dx <= r0; dx++) {
    for (const p of local.placesBelow(x + dx * CHUNK, y + dy * CHUNK)) {
      const m = /^deep(\d+)$/.exec(p.id);
      if (!m || seen.has(p.id)) continue;
      seen.add(p.id);
      const node = u.nodes[Number(m[1])], sea = node?.sea;
      if (node?.kind !== 'sea' || !sea || sea.people === undefined || (!sea.ferry && !sea.hire)) continue;
      for (const l of p.levels) {
        const landing = (l.rooms ?? []).find((q) => q.name === 'The landing');
        if (landing) out.push(...boatFolk(w, l, landing, p.id, sea.people, !!sea.ferry, !!sea.hire));
      }
    }
  }
  return out.filter((q) => q.at && Math.max(Math.abs(q.at.x - x), Math.abs(q.at.y - y)) <= radius + 16);
}

/** A landing's ferryman and hand, and its boatmen. */
function boatFolk(w: GeneratedWorld, l: PlacedLevel, landing: PlacedRoom, place: string, ci: number, ferry: boolean, hire: boolean): PlacedPerson[] {
  const seed = w.raster.seed, r = mulberry32(hashString(`${seed}#landing#${place}`));
  const tiles: Spot[] = [];
  // (The landing may lie at the cavern's edge: about the nearest point of the cavern to it.)
  const cx = Math.max(l.x0, Math.min(l.x0 + l.w - 1, landing.x + landing.w / 2)), cy = Math.max(l.y0, Math.min(l.y0 + l.h - 1, landing.y + landing.h / 2));
  for (let yy = Math.floor(cy) - 20; yy <= cy + 20; yy++) for (let xx = Math.floor(cx) - 20; xx <= cx + 20; xx++) if (openAt(l, xx, yy)) tiles.push({ x: xx, y: yy, z: l.z });
  if (!tiles.length) return [];
  tiles.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy) || a.x - b.x || a.y - b.y);
  const trades = [...(ferry ? ['ferryman', 'ferry hand'] : []), ...(hire ? Array.from({ length: 2 + Math.floor(r() * 2) }, () => 'boatman') : [])];
  const out: PlacedPerson[] = [];
  trades.forEach((trade, i) => {
    const at = tiles[Math.min(tiles.length - 1, i * 2)];
    const female = r() < 0.3, nm = personName(ci, female, r), age = 18 + Math.floor(r() * 45);
    const id = `landing:${place}#${i}`;
    const plan: PlanStop[] = [
      { from: 0, to: 6, act: 'sleep', place: 'bed', at },
      { from: 6, to: 24, act: 'work', place: 'out', at },
    ];
    out.push({
      id, name: nm.full, given: nm.given, female, age, culture: ci, people: CULTURES[ci]?.people ?? 'deep folk',
      trade: female && trade === 'ferryman' ? 'ferrywoman' : female && trade === 'boatman' ? 'boatwoman' : trade, role: i === 0 ? 'head' : 'member',
      traits: [], means: 'poor', household: ferry && i < 2 ? 'the ferry' : 'the boatmen of the landing', homeId: `landing:${place}`,
      homeName: 'the landing on the sunless sea', ties: [], template: 'labour', day: 0, plan, home: at, at, facing: 's',
      look: lookFor(seed, ci, { female, age }, 'rough', r),
    });
  });
  return out;
}
