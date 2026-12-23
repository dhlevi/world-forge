/**
 * Ships as places (docs/design/water.md, W6b): the plans of a merchant ship, a riverboat and a ferry, who is aboard each and
 * how their days go, what a ship is called, and what those aboard have to say. Data and words only; the deck itself is
 * game/water/deck.ts. Proposed numbers, to tune in play.
 */
import { mulberry32 } from '@worldforge/core/gen/rng';

export type ShipKind = 'ship' | 'river' | 'ferry' | 'carrack';

/**
 * A plan, bow to the east: "=" the rail, "." the deck, "," the boards of a cabin or below, "#" a wall, "+" a door, "M" a mast,
 * "T" the tiller, "H" the hatch (and "U" the ladder up to it), "B" a bunk, "G" the galley's hearth, "t" a table, "n" a bench,
 * "C" a chest, "b" a barrel, "c" a crate, "s" sacks, "l" a light, " " the water.
 */
export interface ShipPlan {
  deck: string[];
  below?: string[];
  /** Where one comes on deck. */
  start: [number, number];
  /** Parts of it by name, the first that holds a tile: [below, x0, y0, x1, y1, name]. */
  rooms: [boolean, number, number, number, number, string][];
}
export const PLANS: Record<ShipKind, ShipPlan> = {
  ship: {
    deck: [
      ' =========================',
      '==.......................===',
      '=..#####..b.........c......==',
      '=..#B,,+.....H..........b...=',
      '=T.#,,,#.....n...M..........=',
      '=..#t,C#................c...=',
      '=..#####..b.........b......==',
      '==.......................===',
      ' =========================',
    ],
    below: [
      '',
      '  #######################',
      '  #B,B,B#cc,s,,,cc#B,B,B#',
      '  #,,l,,+,,,,U,,,,+,,l,,#',
      '  #,,,,,#,,l,,,,,,#,,,,,#',
      '  #B,B,C#Gt,b,s,cc#B,B,B#',
      '  #######################',
    ],
    start: [9, 4],
    rooms: [[false, 3, 2, 7, 6, 'the master\'s cabin'], [true, 2, 1, 8, 6, 'the passengers\' berths'], [true, 18, 1, 24, 6, 'the forecastle'], [true, 9, 1, 17, 6, 'the hold']],
  },
  river: {
    deck: [
      ' ===================',
      '==....b..####..c...===',
      '=T.......#B,+........=',
      '=........#B,#...M....=',
      '==..c....####......===',
      ' ===================',
    ],
    start: [7, 2],
    rooms: [[false, 9, 1, 12, 4, 'the cuddy']],
  },
  ferry: {
    deck: [
      ' ================',
      '==..n..n.....n..==',
      '=T.......M.......=',
      '=................=',
      '==..n..n.....n..==',
      ' ================',
    ],
    start: [6, 2],
    rooms: [],
  },
  // (Of one's own: rules/own-ship.ts.)
  carrack: {
    deck: [
      ' ==============================',
      '==............................===',
      '=..######...b.........c......b..==',
      '=..#B,,C#.....................b..==',
      '=..#,,,,+.....H...............c...=',
      '=T.#,,t,#...M.n...M.......M.......=',
      '=..#,,,,#.....................c...=',
      '=..#B,,,#.....................b..==',
      '=..######...b.........c......b..==',
      '==............................===',
      ' ==============================',
    ],
    below: [
      '',
      '  #############################',
      '  #B,B,B#cc,s,cc,s,cc,b#B,B,B,#',
      '  #,,,,,#,,,,,,,,,,,,,,#,,,,,,#',
      '  #,,l,,+,,,,,U,,,,l,,,+,,l,,,#',
      '  #,,,,,#,,l,,,,,,,,,,,#,,,,,,#',
      '  #B,B,C#Gt,b,s,cc,cc,s#B,B,B,#',
      '  #############################',
    ],
    start: [10, 5],
    rooms: [[false, 3, 2, 8, 8, 'the master\'s cabin'], [true, 2, 1, 8, 7, 'the passengers\' berths'], [true, 23, 1, 30, 7, 'the forecastle'], [true, 9, 1, 22, 7, 'the hold']],
  },
};
export const OBJ: Record<string, string> = { '=': 'ship_rail', '#': 'wall_timber', '+': 'door', M: 'mast', T: 'tiller', H: 'ladder_down', U: 'ladder_up', B: 'bed', G: 'hearth', t: 'table', n: 'bench', C: 'chest', b: 'barrel', c: 'crate', s: 'sack', l: 'candle' };

export type Role = 'master' | 'mate' | 'helm' | 'cook' | 'hand' | 'passenger';
export const CREW: Record<Exclude<ShipKind, 'carrack'>, [Role, string][]> = {
  ship: [['master', 'ship\'s master'], ['mate', 'ship\'s mate'], ['helm', 'helmsman'], ['cook', 'ship\'s cook'], ['hand', 'boatswain'], ['hand', 'sailor'], ['hand', 'sailor'], ['hand', 'sailor'], ['hand', 'sailor']],
  river: [['master', 'boat master'], ['helm', 'boatman'], ['hand', 'boatman'], ['hand', 'boatman']],
  ferry: [['master', 'ferry master'], ['helm', 'ferryman'], ['hand', 'ferryman']],
};
/** How many take passage besides the wanderer. */
export const PASSENGERS: Record<Exclude<ShipKind, 'carrack'>, [number, number]> = { ship: [2, 5], river: [1, 3], ferry: [2, 5] };

const FIRST = ['Grey', 'White', 'Red', 'Patient', 'Merry', 'Lucky', 'Old', 'Northern', 'Silver', 'Black', 'Good', 'Weary', 'Bright', 'Salt'];
const SECOND = ['Gull', 'Heron', 'Mare', 'Widow', 'Lantern', 'Oyster', 'Sister', 'Swallow', 'Otter', 'Herring', 'Bell', 'Maid', 'Bargain', 'Tern'];
export function shipName(seed: number): string {
  const r = mulberry32(seed ^ 0x51ab);
  return `the ${FIRST[Math.floor(r() * FIRST.length)]} ${SECOND[Math.floor(r() * SECOND.length)]}`;
}

/** Those who take ship, and what takes them there. */
export const TRAVELLERS: [string, string][] = [
  ['pilgrim', 'I promised I would walk to the temple at {to}. The priest says the water counts, so long as I do not enjoy it. I am not enjoying it.'],
  ['merchant', 'Cloth. Forty bolts of it, down among the bilge, and every hour of this voyage I can smell it getting damp. If it is dry at {to}, I am a rich man. Ask me again when we land.'],
  ['pedlar', 'I have sold everything {from} will buy from me. It is time {to} had the pleasure.'],
  ['weaver', 'My sister has twins, and no husband to speak of. She wrote. So I shut up the loom, and here I am.'],
  ['scholar', 'There is one book, at {to}, that I have wanted to read since I was nineteen. I am sixty. One puts things off.'],
  ['mason', 'They are building at {to}. They are always building at {to}. It keeps falling down, and I do not say so to them.'],
  ['minstrel', 'I am leaving {from} for the good of my health. There was a song. It had a magistrate in it.'],
  ['widow', 'I have never been farther than the well. He would not have it. Well, he is dead, and I have sold his boots, and this is what they bought.'],
  ['farmer', 'I have come into some land beyond {to}. I have not seen it. My brother says it is mostly stones. My brother has always been jealous.'],
  ['apprentice', 'I am going to a new master at {to}. My old one said I had no gift for it, and then he wrote me a very kind letter. I have read it. It is not kind.'],
];
/** What the crew say, below decks. */
export const GOSSIP = [
  'The mate counts the barrels twice, and the cook counts them once, and they never come out the same. Make of that what you like.',
  'You see that knot? A passenger tied that. We leave it there as a warning.',
  'She groans like that in any sea. It is when she stops that you want to put your boots on.',
  'I was wrecked once. Everyone asks about the wave. It was the quiet after I remember.',
  'Never whistle. No, I do not know why. Would you like to be the one who finds out?',
  'The master talks to her at night, when he thinks we are asleep. She has never once answered, and he takes it well.',
  'There is a rat aboard we call the Admiral. Nobody has laid a hand on him in three years. He keeps the others down.',
  'We lost a man at {from} last spring. He met a girl. It is generally that, or drowning.',
];

/** Seconds in the water before a line comes down to one gone over the side, and what it takes to haul them in. */
export const LINE_S = 15, HAUL_S = 90;
/** What the cook asks for a bowl (copper), and what is in it (kcal). */
export const BOWL = 2, BOWL_KCAL = 750;
/** Pirates that come over the rail: at the least, and as many again at the most; their skill; and how long after it is won before their boat is cut loose (s). */
export const BOARDERS: [number, number] = [6, 4], PIRATE_SKILL: [number, number] = [32, 54], CAST_OFF_S = 240;
/** Copper from the master to one who stood and fought. */
export const RAIL_PAY: [number, number] = [8, 8];
