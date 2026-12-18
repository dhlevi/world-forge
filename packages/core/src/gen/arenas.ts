import { hashString, mulberry32 } from './rng';
import type { Settlement } from './settlements';
import { CULTURES } from '../names/cultures';
import type { NameBank } from '../names/names';

/**
 * Arenas (D4, 9 December 2026: docs/design/dungeons.md): most great cities keep an arena, and the
 * peoples with a taste for it (a warlike outlook, or every free man bearing arms) keep them in their
 * lesser cities and larger towns as well. Fight days, bouts of gladiators, betting, and bouts for
 * the wanderer (the game: game/below/arena.ts). Chosen after everything else, on a random stream of their
 * own (so nothing else moves).
 */
/** People of a great city, and the chance it keeps an arena. */
const GREAT = 25000, GREAT_P = 0.8;
/** Among a warlike people: the chance of an arena in a lesser city, and in a town of so many people. */
const MARTIAL_CITY_P = 0.5, MARTIAL_TOWN = 6000, MARTIAL_TOWN_P = 0.2;
const NAMES = ['the Arena of {0}', 'the Arena of {0}', 'the Great Arena', 'the Circus of {0}', 'the Sands of {0}', 'the Fighting Ground of {0}'];

/** Whether a people has a taste for the arena: a warlike outlook, or a warrior's tradition. */
export function martial(culture: number | undefined): boolean {
  const c = CULTURES[culture ?? -1];
  return !!c && (c.ethos === 'bellicose' || c.traditions.includes('warriorCulture'));
}

export function arenas(settlements: Settlement[], bank: NameBank, seed: string): void {
  const r = mulberry32(hashString(`${seed}#arenas`));
  for (const s of settlements) {
    if ((s.tier !== 'city' && s.tier !== 'town') || s.delve || s.kind === 'tribal') continue;
    const x = r(), k = r();
    const m = martial(s.culture);
    const p = s.tier === 'city' ? (s.population >= GREAT ? GREAT_P : m ? MARTIAL_CITY_P : 0) : m && s.population >= MARTIAL_TOWN ? MARTIAL_TOWN_P : 0;
    if (x >= p) continue;
    const n = bank.named(s.culture ?? 0, NAMES[Math.floor(k * NAMES.length)], [{ name: s.name ?? '', en: s.nameEn ?? s.name ?? '' }]);
    s.arena = { name: n.name, en: n.en };
  }
}
