import { hashString, mulberry32 } from './rng';
import type { Settlement } from './settlements';
import type { NameBank } from '../names/names';
import { DMath } from '../dmath';

/**
 * Labyrinths (D3, 9 December 2026: docs/design/dungeons.md): a few great cities keep a great maze
 * under their labyrinth's gatehouse, a challenge for any who pay the keeper's fee, with a guardian
 * at its heart and a prize. Rare and famous: about one city in sixty, two at the least and six at
 * the most, the larger more often, and far apart. Chosen after everything else, on a random stream
 * of its own (so nothing else moves).
 */
const PER_CITY = 1 / 60, FEWEST = 2, MOST = 6;
/** How far apart (km) two labyrinths are at the least. */
const APART_KM = 900;
const NAMES = ['the Labyrinth of {0}', 'the Labyrinth of {0}', 'the Maze of {0}', 'the Great Maze', 'the Winding Halls', 'the Labyrinth'];

const distKm = (a: number, b: number, c: number, d: number) => {
  const dl = ((((c - a) % 360) + 540) % 360) - 180;
  return DMath.hypot2(dl * 111.32 * DMath.cos((((b + d) / 2) * Math.PI) / 180), (d - b) * 110.57);
};

export function labyrinths(settlements: Settlement[], bank: NameBank, seed: string): void {
  const r = mulberry32(hashString(`${seed}#labyrinths`));
  const cities = settlements.filter((s) => s.tier === 'city' && !s.delve && s.kind !== 'tribal');
  const want = Math.max(FEWEST, Math.min(MOST, Math.round(cities.length * PER_CITY)));
  // Weighted by people, the order shuffled by the stream: the larger come first more often.
  const order = cities.map((s) => ({ s, w: -DMath.log(Math.max(1e-9, r())) / Math.sqrt(Math.max(1, s.population)) })).sort((a, b) => a.w - b.w).map((q) => q.s);
  const chosen: Settlement[] = [];
  for (const s of order) {
    if (chosen.length >= want) break;
    if (chosen.some((c) => distKm(c.lon, c.lat, s.lon, s.lat) < APART_KM)) continue;
    chosen.push(s);
  }
  for (const s of chosen) {
    const tpl = NAMES[Math.floor(r() * NAMES.length)];
    const n = bank.named(s.culture ?? 0, tpl, [{ name: s.name ?? '', en: s.nameEn ?? s.name ?? '' }]);
    s.labyrinth = { name: n.name, en: n.en };
  }
}
