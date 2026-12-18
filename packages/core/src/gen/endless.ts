import { hashString, mulberry32 } from './rng';
import type { Settlement } from './settlements';
import type { NameBank } from '../names/names';
import { DMath } from '../dmath';

/**
 * The endless dungeons (D5, 9 December 2026: docs/design/dungeons.md): one or two in a world (two
 * when it has sixty cities or more), each a few kilometres out from a city, far from each other and
 * from the caverns of the deep. A stair goes down into a dungeon made anew each time it is entered,
 * level by level, with no bottom (dungeons/kinds.ts, `endlessLevels`; the game: game/below/endless.ts).
 * Chosen after everything else, on a random stream of their own (so nothing else moves).
 */
const APART_KM = 2500, DEEP_KM = 30;
const NAMES = ['the Endless Deep', 'the Bottomless Stair', 'the Stair Without End', 'the Pit of {0}', 'the Well of Ages', 'the Endless Halls of {0}'];

const distKm = (a: number, b: number, c: number, d: number) => {
  const dl = ((((c - a) % 360) + 540) % 360) - 180;
  return DMath.hypot2(dl * 111.32 * DMath.cos((((b + d) / 2) * Math.PI) / 180), (d - b) * 110.57);
};

export function endlessDungeons(settlements: Settlement[], deep: { lon: number; lat: number }[], bank: NameBank, seed: string): void {
  const r = mulberry32(hashString(`${seed}#endless`));
  const cities = settlements.filter((s) => s.tier === 'city' && !s.delve && s.kind !== 'tribal');
  const want = cities.length >= 60 ? 2 : 1;
  const order = cities.map((s) => ({ s, k: r() })).sort((a, b) => a.k - b.k).map((q) => q.s);
  const chosen: Settlement[] = [];
  for (const s of order) {
    if (chosen.length >= want) break;
    if (chosen.some((c) => distKm(c.lon, c.lat, s.lon, s.lat) < APART_KM)) continue;
    if (deep.some((n) => distKm(n.lon, n.lat, s.lon, s.lat) < DEEP_KM)) continue;
    chosen.push(s);
  }
  const names = [...NAMES];
  for (const s of chosen) {
    // (Each its own name.)
    const tpl = names.splice(Math.floor(r() * names.length), 1)[0] ?? NAMES[0];
    const n = bank.named(s.culture ?? 0, tpl, [{ name: s.name ?? '', en: s.nameEn ?? s.name ?? '' }]);
    // A few kilometres out from the city, on a bearing of its own.
    const a = r() * 2 * Math.PI, km = 4 + r() * 4;
    const lat = s.lat + (DMath.sin(a) * km) / 110.57, lon = s.lon + (DMath.cos(a) * km) / (111.32 * Math.max(0.2, DMath.cos((s.lat * Math.PI) / 180)));
    s.endless = { name: n.name, en: n.en, lon, lat };
  }
}
