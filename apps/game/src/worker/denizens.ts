/**
 * Who lives in a place's numbered rooms (docs/design/monsters.md, Lairs, as built; backlog L1): the
 * creatures the key's notes name (core keys/flavour.ts), as the beasts and monsters of the game.
 * A note is read for the creature it names and how many ("three skeletons", "a pack of ghouls");
 * those that name people are the people of the place (game/below/dwellers.ts). Every note of the keys
 * names one or the other (scripts/underfoot-test.ts): nothing is told of that is not there.
 */
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import type { PlacedRoom } from '@worldforge/core/local/under';
import type { AnimalGroup, Spot } from './protocol';

/** The creatures the notes' words name, first match wins (more particular words before the general). */
const CREATURE_WORDS: [RegExp, string][] = [
  [/horror of the deep/, 'deep_horror'],
  [/deep hound/, 'deep_hound'],
  [/werewolf|wolfman/, 'werewolf'],
  [/striga/, 'striga'],
  [/wererat|\brats?\b(?!-catcher)|rat-king|rat-hydra|mole-rat/, 'giant_rat'],
  [/\bwights?\b|wight (captain|knight)/, 'barrow_wight'],
  [/banshee/, 'banshee'],
  [/wendigo/, 'wendigo'],
  [/\blesh(y|en)s?\b(?!-mark)/, 'leshen'],
  [/owlbear/, 'owlbear'],
  [/bugbear/, 'bugbear'],
  [/gr(iff[oi]n|yphon)/, 'griffon'],
  [/(bog|swamp|marsh|fen) hag/, 'bog_hag'],
  [/cockatrice/, 'cockatrice'],
  [/basilisk/, 'basilisk'],
  [/treant/, 'treant'],
  [/ghoul|ghast|corpse-fiend|rotfiend|nekker|grave hag/, 'ghoul'],
  [/drown|bog body|water hag/, 'drowned_dead'],
  [/wraith|spectre|spectral|ghost|shade\b|phantom|shadow/, 'wraith'],
  [/skeleton|skeletal|zombie|mummy|undying|tomb guardian|bone horror|bones of the walls|restless dead|plague victim|flesh-golem/, 'skeleton'],
  [/\btroll(?!-blooded)/, 'troll'],
  [/minotaur/, 'minotaur'],
  [/goblin/, 'goblin'],
  [/kobold/, 'kobold'],
  [/spider|arachas/, 'giant_spider'],
  [/leech/, 'sewer_leech'],
  [/gelatinous|\booze\b|\bslimes?\b/, 'slime'],
  [/glow beetle/, 'glow_beetle'],
  [/fire salamander/, 'fire_salamander'],
  [/centipede|beetle|scarab|crawler|grub|maggot|cricket|flesh-flies|stirge/, 'giant_centipede'],
  [/blind,? white lizard|cave lizard|salamander/, 'cave_lizard'],
  [/(ice|white|snow) bears?/, 'ice_bear'],
  [/\bbears?\b/, 'brown_bear'],
  [/wolves|\bwolf\b|hounds\b|feral dogs/, 'wolf'],
  [/\bboar\b/, 'boar'],
  [/hyena/, 'hyena'],
  [/crocodile/, 'crocodile'],
  [/great (serpent|snake)s?|giant (serpent|snake|constrictor)s?/, 'great_serpent'],
  [/pythons?|constrictors?/, 'python'],
  [/baboons?/, 'baboon'],
  [/adders?|vipers?/, 'viper'],
  [/badgers?/, 'badger'],
  [/\bstag\b/, 'red_deer'],
  [/\bowl\b/, 'owl'],
  [/katakan/, 'katakan'],
  [/cave bats?/, 'cave_bat'],
  [/stone golem/, 'stone_golem'],
  [/clay golem/, 'clay_golem'],
  [/wood golem/, 'wood_golem'],
  [/rock lurker/, 'rock_lurker'],
  [/fungal shambler/, 'fungal_shambler'],
  [/cave crab/, 'cave_crab'],
  [/umber burrower/, 'umber_burrower'],
  [/mountain lion/, 'mountain_lion'],
  [/\blynx\b/, 'lynx'],
  [/\bravens?\b/, 'raven'],
  [/\bcrows\b/, 'crow'],
  [/\bherons?\b/, 'heron'],
  [/\bhawks?\b/, 'hawk'],
];

const WORD_N: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, pair: 2, three: 3, four: 4, five: 5, six: 6, family: 3, pack: 4, swarm: 5, nest: 3, colony: 5, band: 4, herd: 4, group: 3 };

/** The creature a note names (a species id), if the game has it. */
export function creatureOf(text: string): string | null {
  const t = text.toLowerCase();
  for (const [re, id] of CREATURE_WORDS) if (re.test(t)) return SPECIES_BY_ID.has(id) ? id : null;
  return null;
}

/** How many a note names ("three", "a pack of"), within the species' usual numbers. */
export function countOf(text: string, species: string): number {
  const s = SPECIES_BY_ID.get(species);
  const m = /^\s*(?:a |an )?(a|an|one|two|pair|three|four|five|six|family|pack|swarm|nest|colony|band|herd|group)\b/i.exec(text.toLowerCase().replace(/^(a|an) (pair|family|pack|swarm|nest|colony|band|herd|group)/, '$2'));
  const n = m ? WORD_N[m[1]] ?? 1 : s?.group[0] ?? 1;
  return Math.max(1, Math.min(s ? Math.max(s.group[1], 2) : 3, n));
}

/** A note that tells of creatures (its label), as the keys write it. */
const isCreature = (label: string) => label === 'Creature' || label === 'Who is here';

/**
 * The groups living in a place's numbered rooms: one for each creature note that names a beast or
 * monster the game has, placed on open tiles of its room. `open` says whether a tile can be stood on.
 */
export function roomGroups(placeId: string, z: number | null, rooms: readonly PlacedRoom[], week: number, open: (x: number, y: number) => boolean): AnimalGroup[] {
  const out: AnimalGroup[] = [];
  for (const r of rooms) {
    for (const [i, note] of r.notes.entries()) {
      if (!isCreature(note.label)) continue;
      const sp = creatureOf(note.text);
      if (!sp) continue;
      const tiles: Spot[] = [];
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (open(x, y)) tiles.push({ x, y, z });
      if (!tiles.length) continue;
      const n = countOf(note.text, sp);
      // Spread from the room's middle outward, the same each time.
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      tiles.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy) || a.x - b.x || a.y - b.y);
      const members = tiles.filter((_, k) => k % 2 === 0).slice(0, n);
      out.push({ id: `r:${placeId}:${z ?? 'g'}:${r.n}:${i}:${week}`, species: sp, members, home: { x: Math.round(cx), y: Math.round(cy), r: Math.max(6, Math.max(r.w, r.h)) }, water: null });
    }
  }
  return out;
}
