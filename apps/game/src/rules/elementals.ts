/**
 * The elementals (docs/design/magic.md, Stage M15): spirits of fire, water, wind and earth that a
 * mage calls out of nowhere to serve (Bind with the element and the Spirit, the focus a calling;
 * game/magic/high-rank.ts). None comes in the wild: no habitats, no density. They are known by id
 * wherever a species is looked up, as the form of mist is (rules/shapes.ts).
 */
import { SPECIES_BY_ID, type Species } from '@worldforge/core/local/fauna';

const E = (id: string, name: string, plural: string, step: number, colour: string, art: string, lore: string, weak: ('fire' | 'silver')[] = []): Species => ({
  id, name, plural, plan: 'biped', size: 'medium', temper: 'aggressive', diet: 'predator', group: [1, 1], active: 'any', step,
  sight: 10, hearing: 10, smell: 0, flee: 1, habitats: [], home: 'wild', density: 0, yields: [], colour, art,
  monster: { kind: 'elemental', weak, warded: true, signs: 'nothing it leaves outlasts it', lore },
}) as Species;

export const ELEMENTAL_SPECIES: Species[] = [
  E('fire_elemental', 'fire elemental', 'fire elementals', 0.8, '#e8762a', 'A man-high shape of living flame, roaring softly, the air above it shaking.', 'Fire given a will by a mage\'s calling: what it strikes burns, and water and frost hurt it.'),
  E('water_elemental', 'water elemental', 'water elementals', 1.1, '#3a86c8', 'A tall wave that walks, clear water churning in it, spray on the wind.', 'Water given a will: its blows fall like breakers, and it drags the struck under.'),
  E('air_elemental', 'air elemental', 'air elementals', 0.5, '#c8dce8', 'A whirling column of wind and grit, a man high, hard to look at.', 'Wind given a will: swift beyond any beast, its blows throw men down.'),
  E('earth_elemental', 'earth elemental', 'earth elementals', 1.6, '#7a6a52', 'A hulking shape of packed earth and stone, slow, grinding as it moves.', 'Earth given a will: slow, and steel turns on it; its fists crush.'),
];
for (const s of ELEMENTAL_SPECIES) if (!SPECIES_BY_ID.has(s.id)) SPECIES_BY_ID.set(s.id, s);
/** Whether a species is an elemental. */
export const isElemental = (id: string): boolean => ELEMENTAL_SPECIES.some((s) => s.id === id);
