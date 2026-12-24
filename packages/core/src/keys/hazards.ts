/**
 * The hazards that keys tell of (keys/flavour.ts) and what stands on the ground for each (from play, 23 December 2026: a place that
 * spoke of brambles had none in it). A hazard is a patch of something that can be seen: its text says so, its tiles are laid in the
 * numbered place (`layHazards`), and stepping on it does what the text says (apps/game game/below/ground-hazards.ts). What cannot be
 * seen until it is too late is a trap, laid and noticed as traps are.
 */
import { G, GROUND_TILES, O, OBJECT_TILES } from '../local/tiles';
import { hashString, mulberry32 } from '../gen/rng';
import type { KeyNote } from './flavour';

export interface HazardDef {
  re: RegExp;
  /** Its object (local/tiles.ts), how many tiles of it, and the ground under it, where it has its own. */
  object: string;
  n: number;
  ground?: string;
}

export const HAZARDS: HazardDef[] = [
  { re: /webs? (hang|strung|across)/i, object: 'web', n: 7 },
  { re: /thorn-brambles/i, object: 'numb_brambles', n: 12 },
  { re: /vines hang/i, object: 'snare_vines', n: 6 },
  { re: /ring of mushrooms/i, object: 'dancing_ring', n: 1 },
  { re: /sleep-blossoms/i, object: 'sleep_blossoms', n: 9 },
  { re: /russet mold/i, object: 'russet_mold', n: 7 },
  { re: /blinding spores/i, object: 'blind_fungus', n: 6 },
  { re: /waking dreams/i, object: 'dream_spores', n: 8 },
  { re: /boggy hollow/i, object: 'quagmire', n: 12, ground: 'marsh' },
  { re: /loose scree/i, object: 'loose_scree', n: 12, ground: 'scree' },
  { re: /slick (as|with)/i, object: 'slick_stones', n: 8 },
  { re: /odourless vapour|deep sleep/i, object: 'sleep_vent', n: 3 },
  { re: /razor-sharp/i, object: 'sharp_crystals', n: 6 },
  { re: /wave of nausea/i, object: 'humming_stone', n: 1 },
  { re: /druidic ward/i, object: 'ward_stone', n: 1 },
  { re: /enchanted/i, object: 'still_pool', n: 4, ground: 'water_shallow' },
  { re: /bad air/i, object: 'stale_air', n: 9 },
  { re: /too hot to touch/i, object: 'hot_stone', n: 8 },
];

/** The hazard a text tells of, if it is one that lies on the ground. */
export const hazardOf = (text: string): HazardDef | undefined => HAZARDS.find((h) => h.re.test(text));

/** The least of a patch that is worth telling of. */
const LEAST = 0.3;
/** What is left of a note there was no room to lay. */
const NOTHING: KeyNote = { label: 'Nothing', text: '' };

interface Laid {
  /** Whether a tile is open floor that a patch may take. */
  free: (x: number, y: number) => boolean;
  lay: (x: number, y: number, object: number, ground: number) => void;
}

/**
 * Lays the hazards of a numbered place on its floor: a patch about a tile of it, the same each time. One there is no room for is taken out
 * of what is told of the place (its note is left blank, so that the others keep their places in the list).
 */
export function layHazards(id: string, z: string, r: { n: number; x: number; y: number; w: number; h: number; notes: KeyNote[] }, on: Laid): void {
  if (!r.notes.some((n) => n.label === 'Hazard')) return;
  r.notes = r.notes.map((note, i) => {
    if (note.label !== 'Hazard') return note;
    const hz = hazardOf(note.text), rnd = mulberry32(hashString(`hazard#${id}#${z}#${r.n}#${i}`));
    const spots: [number, number][] = [];
    if (hz) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (on.free(x, y)) spots.push([x, y]);
    if (!hz || !spots.length) return NOTHING;
    const patch: [number, number][] = [], seen = new Set<string>(), edge: [number, number][] = [spots[Math.floor(rnd() * spots.length)]];
    seen.add(edge[0].join());
    while (edge.length && patch.length < hz.n) {
      const [x, y] = edge.splice(Math.floor(rnd() * edge.length), 1)[0];
      patch.push([x, y]);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = x + dx, b = y + dy, k = `${a},${b}`;
        if (seen.has(k) || !on.free(a, b) || a < r.x - 2 || b < r.y - 2 || a >= r.x + r.w + 2 || b >= r.y + r.h + 2) continue;
        seen.add(k);
        edge.push([a, b]);
      }
    }
    if (patch.length < hz.n * LEAST) return NOTHING;
    for (const [x, y] of patch) on.lay(x, y, O(hz.object), hz.ground ? G(hz.ground) : 0);
    return note;
  });
}

/** Whether a floor tile is open, dry ground with nothing on it. */
export const openFloor = (ground: number, object: number): boolean => ground !== 0 && !object && !!GROUND_TILES[ground]?.pass && !GROUND_TILES[ground].water && GROUND_TILES[ground].name !== 'bridge';
/** Whether an object is a way up, down or through, which no hazard may lie hard against. */
export const isWay = (object: number): boolean => /^(ladder|stairs?|door|gate|rope|hole|cave|trapdoor)/.test(OBJECT_TILES[object]?.name ?? '');
