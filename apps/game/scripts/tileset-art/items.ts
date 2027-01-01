/**
 * Things lying on the ground (backlog N41): a picture for every kind of thing there is, so that what lies
 * about is told at a glance. Shapes from item-shapes.ts; clothing, jewellery, gems and plain metal in greys,
 * dyed by the game (src/game/draw/item-looks.ts).
 *
 * `paintItem(id)` gives one, `paintItem(id, true)` several in a heap; `paintKind(kind)` what a kind of thing
 * is drawn as where it has no picture of its own (one added since the sheet was painted).
 */
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { Rng, Sprite, hashStr, hex, ramp, tone } from './paint';
import {
  BRONZE, CLAY, CLOAK, COPPER, DARKWOOD, GLASS, GOLD, GREY, HIDE, IRON, LEAF, LEATHER, LINEN, LONG, PALE, RED, ROPE, SILVER, STEEL, STONE, STRAW, TUNIC, WOOD,
  and, arrow, axe, ball, bar, basket, beast, bird, board, bone, book, bottle, bow, bowl, brick, bundle, chainOf, cheese, chest, cleaver, cloth, cluster, coil, crate, cuirass, dots, fish, folded, fruit, gem, glove, guards,
  hammer, hank, headwear, heap, helm, horn, joint, jug, kit, knife, leafy, lit, loaf, lump, neck, pack, paper, pie, pods, polearm, poly, pot, ring, rod, roll, root, round, sack, satchel, shield, shoe, skin, spade, speck, stick, still, strips, sword,
  type C, type FishShape, type Paint,
} from './item-shapes';

/** What takes its colour from what it is made of, in the game. */
const PEWTER = '#d4d4d4';

const SKEP: Paint = (s) => {
  s.ellipse(8, 9, 5.4, 5.6, ramp(STRAW)[2]);
  for (const y of [5, 7, 9, 11, 13]) for (let x = 2; x < 14; x++) if (s.alpha(x, y)) s.set(x, y, ramp(STRAW)[1]);
  s.dome(7.4, 8, 6.4, 0.35);
};

/** A coin, struck with a head no one can make out at this size. */
const coinOf = (c: C) => (s: Sprite): void => {
  s.disc(8, 8, 3.6, ramp(c)[1]);
  s.disc(7.7, 7.7, 2.9, ramp(c)[3]);
  s.disc(7.4, 7.4, 1.3, ramp(c)[4]);
};

const T: Record<string, Paint> = {
  // ---- Bags and boxes ----
  pouch: sack(LEATHER, { r: 3.4 }), satchel: satchel(LEATHER, GOLD), herb_satchel: and(satchel('#6a7a48', '#c8d8a0'), dots('#8ac850', [[5, 5], [6, 4], [9, 5], [10, 4], [11, 5]])), bag: sack('#b8a888', { r: 4.2, tie: '#7a3a34' }), sack: sack('#c0a878'), basket: basket(),
  pack_small: pack(9, 9, '#86683e'), pack: pack(11, 12, '#7a5a34'), pack_large: pack(13, 14, '#6a4e30'), sea_chest: chest('#7a4e2a', IRON), medicine_chest: chest('#e4dcc8', DARKWOOD, 12, 10, RED), box: chest(PALE, WOOD, 9, 7),
  quiver: (s) => {
    for (const [x, y, c] of [[13, 3, '#e8e4d8'], [14, 6, RED], [10, 2, '#e8e4d8']] as [number, number, C][]) {
      s.line(8, 8, x, y, hex(PALE));
      s.disc(x, y, 1.2, hex(c));
    }
    rod(s, 4, 13, 9.5, 7.5, 4.2, LEATHER);
  },
  // ---- Clothing (greys) ----
  undershirt: cloth([[5, 2], [11, 2], [13, 5], [11.5, 6.5], [12, 14], [4, 14], [4.5, 6.5], [3, 5]], (s, p) => s.rect(6, 2, 4, 2, p[0])),
  shirt: cloth(TUNIC, (s, p) => {
    neck(s, p);
    s.rect(8, 3, 1, 4, p[0]);
  }),
  tunic: cloth(TUNIC, (s, p) => {
    neck(s, p);
    s.rect(4, 10, 8, 1, p[0]);
  }),
  doublet: cloth(TUNIC, (s, p) => {
    s.rect(8, 3, 1, 11, p[0]);
    for (const y of [4, 6, 8, 10, 12]) s.set(7, y, p[4]);
  }),
  costume: cloth(TUNIC, (s, p) => {
    for (let y = 2; y < 15; y++) for (let x = 1; x < 15; x++) if (s.alpha(x, y) && ((x >> 1) + (y >> 1)) % 2) s.set(x, y, p[0]);
  }),
  jacket: cloth(TUNIC, (s, p) => {
    s.rect(7, 2, 2, 12, p[0]);
    s.rect(4, 13, 8, 1, p[4]);
  }),
  coat: cloth(LONG, (s, p) => {
    s.rect(8, 2, 1, 13, p[0]);
    for (const y of [4, 7, 10]) s.set(7, y, p[4]);
    s.rect(5, 11, 2, 1, p[0]);
    s.rect(10, 11, 2, 1, p[0]);
  }),
  dress: cloth(LONG, (s, p) => {
    s.rect(5, 6, 6, 1, p[0]);
    for (const x of [5, 8, 11]) s.line(x, 9, x + (x - 8) / 3, 14, p[1]);
  }),
  robe: cloth(LONG, (s, p) => {
    s.line(8, 1, 8, 14, p[1]);
    s.rect(5, 8, 6, 1, p[4]);
  }),
  vestments: cloth(LONG, (s, p) => {
    s.rect(6, 2, 1, 13, p[0]);
    s.rect(9, 2, 1, 13, p[0]);
    s.rect(7, 2, 2, 13, p[4]);
  }),
  scholar_gown: cloth(LONG, (s, p) => {
    s.rect(7, 1, 2, 14, p[0]);
    s.rect(3, 13, 10, 1, p[1]);
  }),
  college_robes: cloth(LONG, (s, p) => {
    s.rect(8, 1, 1, 14, p[0]);
    s.disc(5.5, 8.5, 1.2, p[4]);
    s.rect(3, 13, 10, 1, p[4]);
  }),
  apron: cloth([[5, 1.5], [11, 1.5], [11, 5], [13, 6], [13, 14], [3, 14], [3, 6], [5, 5]], (s, p) => s.frame(5, 9, 6, 3, p[1])),
  braies: cloth([[3, 4], [13, 4], [14, 11], [9, 11], [8, 8], [7, 11], [2, 11]], (s, p) => s.rect(3, 5, 10, 1, p[0])),
  trousers: cloth([[3.5, 1.5], [12.5, 1.5], [13.5, 14.5], [9.5, 14.5], [8, 6], [6.5, 14.5], [2.5, 14.5]], (s, p) => s.rect(4, 3, 8, 1, p[0])),
  hose: cloth([[5, 1.5], [11, 1.5], [11.5, 13], [14, 14.5], [9.5, 14.5], [8, 5], [7, 14.5], [2.5, 14.5], [4.5, 13]]),
  skirt: cloth([[5.5, 3], [10.5, 3], [14.5, 14], [1.5, 14]], (s, p) => {
    for (const x of [5, 8, 11]) s.line(8 + (x - 8) / 3, 4, x, 13, p[1]);
    s.rect(5, 3, 6, 1, p[0]);
  }),
  socks: shoe(3, 'sock'), shoes: shoe(0), boots: shoe(5), sandals: shoe(0, 'sandal'), cap: headwear('cap'), hood: headwear('hood'), hat: headwear('hat'), fur_hat: headwear('fur'), gloves: glove(false), mittens: glove(true),
  veil: cloth([[4, 2], [12, 2], [14, 13], [10, 12], [8, 14], [6, 12], [2, 13]], (s) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (s.alpha(x, y) && (x + y) % 2) s.set(x, y, s.get(x, y), 170);
  }),
  scarf: cloth([[1, 5], [12, 3], [14, 5.5], [8, 8], [11, 14], [7.5, 14.5], [5, 8.5], [1.5, 8.5]], (s, p) => s.line(2, 7, 11, 5, p[1])),
  cloak: cloth(CLOAK, (s, p) => {
    for (const [x, e] of [[7, 5], [8, 8], [9, 11]]) s.line(x, 4, e, 14, p[1]);
    s.disc(8, 2.6, 1, p[4]);
  }),
  silk_cloak: cloth(CLOAK, (s, p) => {
    for (const [x, e] of [[6, 3], [7, 6], [9, 10], [10, 13]]) s.line(x, 4, e, 14, p[4]);
  }),
  fur_cloak: cloth([[4, 2], [12, 2], [15, 14], [1, 14]], (s, p) => {
    s.rect(4, 1, 8, 3, p[4]);
    for (let x = 1; x < 15; x += 2) s.set(x, 14, p[4]);
    for (const [x, y] of [[6, 7], [9, 9], [5, 11], [11, 12], [8, 12]]) s.line(x, y, x, y + 1, p[1]);
  }),
  oilskin_cloak: cloth(CLOAK, (s, p) => {
    s.line(5, 5, 3, 12, p[4]);
    s.line(6, 5, 5, 13, p[4]);
    s.disc(8, 3.5, 2.4, p[1]);
  }),
  belt: coil, sword_belt: and(coil, (s) => s.thick(9, 5, 14, 1, 2.4, ramp(GREY)[1])),
  // ---- Armour ----
  padded_coat: cuirass('#a08c62', 'quilt'), leather_jerkin: cuirass(LEATHER, 'leather', false), mail_shirt: cuirass('#8a9098', 'mail'), chain_shirt: cuirass('#a4acb4', 'mail', false), scale_armour: cuirass('#9a8458', 'scale'), breastplate: cuirass(STEEL, 'plate', false), plate_armour: cuirass(STEEL, 'plate'),
  coif: helm('#a89c84', 'cloth'), helm: helm(IRON, 'open'), mail_coif: helm('#8a9098', 'mail'), great_helm: helm(STEEL, 'great'), bracers: guards(LEATHER, false), vambraces: guards(STEEL, false), greaves: guards(IRON, true),
  gauntlets: (s) => {
    const p = ramp(STEEL);
    for (const x of [0, 7]) {
      s.rect(2 + x, 3, 4, 6, p[2]);
      s.rect(1 + x, 9, 6, 5, p[1]);
      for (const y of [5, 7, 10, 12]) s.rect(2 + x, y, 4, 1, p[4]);
    }
  },
  plate_boots: (s) => {
    const p = ramp(STEEL);
    for (const x of [0, 7]) {
      s.rect(2 + x, 3, 4, 8, p[2]);
      s.ellipse(4 + x, 12, 2.6, 2.6, p[1]);
      for (const y of [4, 7, 10, 12]) s.rect(2 + x, y, 4, 1, p[4]);
    }
  },
  // ---- Jewellery ----
  earrings: (s) => {
    for (const x of [5, 11]) {
      s.ring(x, 7, 0.9, 2, ramp(PEWTER)[3]);
      s.disc(x, 10.5, 1.4, hex('#4a90c8'));
    }
  },
  circlet: (s) => {
    s.ring(8, 8, 4, 5.4, ramp(PEWTER)[2]);
    s.ring(8, 8, 4.8, 5.4, ramp(PEWTER)[4]);
    s.disc(8, 13, 1.5, hex('#d83a4a'));
  },
  necklace: chainOf(PEWTER), amulet: chainOf(PEWTER, '#58d0a0'), prayer_beads: chainOf('#8a4a2a', undefined, true), bracelet: ring(PEWTER, undefined, 4), ring: ring(PEWTER, undefined, 2.6), anklet: chainOf(PEWTER, undefined, true),
  brooch: (s) => {
    s.line(4, 12, 12, 5, ramp(SILVER)[4]);
    s.disc(8, 8.5, 3.2, ramp(PEWTER)[2]);
    s.disc(8, 8.5, 1.8, hex('#8a3ab0'));
  },
  signet_ring: and(ring(PEWTER, undefined, 2.8), (s) => {
    s.rect(6, 4, 4, 3, ramp(PEWTER)[3]);
    s.rect(7, 5, 2, 1, ramp(PEWTER)[0]);
  }),
  torc: (s) => {
    for (let a = -1.1; a < 4.3; a += 0.05) s.disc(8 + Math.cos(a) * 4.8, 8 + Math.sin(a) * 4.8, 1.2, ramp(PEWTER)[Math.floor(a * 5) % 2 ? 2 : 4]);
    for (const x of [5.6, 10.4]) s.disc(x, 3.6, 1.6, ramp(PEWTER)[3]);
  },
  // ---- Weapons ----
  knife: knife(STEEL, WOOD), dagger: and(knife(STEEL, '#4a3428', 1), (s) => s.line(5, 8, 8, 11, ramp(IRON)[1])), silver_dagger: and(knife('#eef4fa', '#3a3a5a', 1), (s) => s.line(5, 8, 8, 11, hex(SILVER))),
  sword: sword(STEEL, BRONZE, '#5a3a24'), silver_sword: sword('#eef4fa', SILVER, '#3a3a5a'), machete: cleaver(IRON, WOOD), axe: axe(WOOD, STEEL, 1), hatchet: axe(PALE, IRON), spear: polearm(WOOD, STEEL, 'point'), staff: stick(DARKWOOD, 2.2, { a: 1.5 }),
  round_shield: shield('#8a4a2a', IRON, 'round'), buckler: shield(IRON, STEEL, 'round', 4), heater_shield: shield('#34589a', SILVER, 'heater', 6, '#e8dcc0'), kite_shield: shield('#a83a30', IRON, 'kite', 6, '#e8c860'), tower_shield: shield(WOOD, IRON, 'tower'),
  wicker_shield: and(shield(STRAW, WOOD, 'round'), (s) => {
    for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) if (s.alpha(x, y) && (x + y) % 3 === 0) s.tone(x, y, -0.3);
  }),
  short_bow: bow(PALE, 5), hunting_bow: bow(WOOD, 6), long_bow: bow('#7a4a28', 7.2), bolts: arrow(IRON, '#8a5a34', true), arrows: arrow(STEEL, '#e8e4d8'),
  crossbow: (s) => {
    const p = ramp(IRON);
    s.line(5, 3, 13, 11, hex('#e8e0cc'));
    rod(s, 3, 13, 11, 5, 2.4, WOOD);
    for (let t = -1; t <= 1; t += 0.05) s.disc(11.5 + t * 4 - t * t * 2, 4.5 + t * 4 + t * t * 2, 1, p[t < 0 ? 4 : 2]);
  },
  sling: (s) => {
    for (let a = 0.4; a < 5.9; a += 0.05) s.disc(8 + Math.cos(a) * 5, 8 + Math.sin(a) * 4, 0.8, ramp(LEATHER)[2]);
    s.ellipse(8, 12, 2.6, 1.8, ramp(LEATHER)[3]);
  },
  mace: (s) => {
    const p = ramp(IRON);
    rod(s, 2.5, 13.5, 10, 6, 1.8, WOOD);
    s.disc(11.5, 4.5, 3, p[2]);
    s.dome(11.5, 4.5, 3, 0.5);
    for (const [x, y] of [[8, 3], [11, 1], [14, 2], [15, 5], [13, 8], [9, 6]]) s.set(x, y, p[4]);
  },
  warhammer: hammer(DARKWOOD, STEEL, 1), halberd: polearm(DARKWOOD, STEEL, 'halberd'), stone_knife: knife('#7a7a78', PALE), stone_spear: polearm(PALE, '#7a7a78', 'point'),
  // ---- Tools ----
  flint: lump('#4a4a50', { r: 2.8, glint: true }), hoe: spade(WOOD, IRON, 'hoe'), wooden_hoe: spade(WOOD, PALE, 'hoe'), spade: spade(WOOD, IRON, 'spade'), wooden_spade: spade(WOOD, PALE, 'spade'), shovel: spade(PALE, STEEL, 'round'),
  peg_leg: (s) => {
    rod(s, 5.5, 14, 9, 7, 2, WOOD);
    s.ellipse(10, 5, 3.4, 2.8, ramp(LEATHER)[2]);
    s.ellipse(10, 4.4, 2.2, 1.6, ramp(LEATHER)[0]);
  },
  hook_hand: (s) => {
    s.ellipse(5.5, 11, 3, 2.6, ramp(LEATHER)[2]);
    for (let a = 2.6; a > -1.7; a -= 0.06) s.disc(10 + Math.cos(a) * 3, 6 + Math.sin(a) * 3, 1, ramp(STEEL)[3]);
  },
  sickle: (s) => {
    for (let a = -2.9; a < 0.9; a += 0.06) s.disc(9 + Math.cos(a) * 4.4, 7 + Math.sin(a) * 4.4, 1.1 - (a + 2.9) * 0.1, ramp(STEEL)[a < -1 ? 4 : 2]);
    rod(s, 3.6, 13.6, 5, 9, 2, WOOD);
  },
  plough: (s) => {
    rod(s, 1, 9, 13, 8, 1.8, WOOD);
    rod(s, 9, 9, 14, 2, 1.4, WOOD);
    rod(s, 11, 9, 15, 4, 1.2, WOOD);
    rod(s, 8, 9, 5, 14, 2, PALE);
    s.line(5, 14, 2, 15, ramp(IRON)[3]);
    s.line(5, 13, 2, 14, ramp(IRON)[4]);
  },
  seed_apple: (s) => {
    rod(s, 8, 12, 8, 3, 1.2, '#6e5a44');
    rod(s, 8, 7, 11, 4, 1, '#6e5a44');
    rod(s, 8, 8, 5, 5, 1, '#6e5a44');
    for (const [x, y] of [[8, 2], [11, 3], [12, 5], [5, 4], [4, 6], [9, 5]]) s.disc(x, y, 1.3, hex('#5f8f3c'));
    s.disc(8, 13, 2.8, ramp('#a8946a')[3]);
    s.line(6, 11, 10, 11, hex('#5a4a30'));
  },
  scythe: (s) => {
    rod(s, 3, 15, 12, 3, 1.5, WOOD);
    for (let t = 0; t <= 1; t += 0.03) s.disc(12.5 - t * 11, 3 - Math.sin(t * Math.PI) * 1.2 + t * 4, 1.2 - t * 0.5, ramp(STEEL)[t < 0.5 ? 3 : 4]);
  },
  tool_roll: roll(LEATHER, '#d8c8a0'), sewing_kit: kit('#b0503e', [STEEL, '#f0e8d0', '#4a78d0', '#e8c040']), surgeon_kit: kit('#e0d8c4', [STEEL, IRON, RED, STEEL]),
  // A leather case lying open: a sheet with a coast on it, a rule, and a compass.
  mapmakers_case: (s) => {
    s.rect(1, 4, 14, 10, ramp(LEATHER)[1]);
    s.rect(1, 4, 14, 1, ramp(LEATHER)[3]);
    s.rect(3, 5, 8, 8, ramp('#e8dab4')[3]);
    s.line(4, 11, 6, 8, hex('#4a78a0'));
    s.line(6, 8, 9, 7, hex('#4a78a0'));
    s.set(8, 10, hex('#b0402e'));
    s.line(4, 2, 13, 5, hex('#d8b25a'));
    s.disc(12, 10, 2.2, hex('#c8a040'));
    s.disc(12, 10, 1.3, hex('#f4f0e4'));
    s.line(12, 9, 12, 10, hex('#b0302a'));
  },
  writing_kit: (s) => {
    s.rect(2, 7, 8, 7, ramp('#e8dab4')[3]);
    for (const y of [10, 12]) s.rect(3, y, 5, 1, hex('#5a4a3a'));
    s.disc(12, 12, 2.2, hex('#2a2a4a'));
    s.line(8, 9, 14, 2, hex('#f4f4f4'));
    s.line(9, 9, 15, 3, hex('#b8c4d0'));
  },
  lockpicks: (s) => {
    s.ring(4, 12, 1, 2.2, ramp(IRON)[2]);
    for (const k of [0, 2, 4]) {
      s.line(4 + k, 10 + k * 0.6, 9 + k, 3 + k * 1.4, ramp(STEEL)[4]);
      s.set(10 + k, 3 + k * 1.4, ramp(STEEL)[3]);
    }
  },
  disguise_kit: (s) => {
    s.ellipse(8, 8, 5, 5.6, ramp('#e4c8a4')[2]);
    lit(s);
    for (const x of [5, 9]) s.rect(x, 6, 2, 1, hex('#201814'));
    s.rect(5, 9, 6, 2, hex('#5a3a20'));
    s.rect(7, 12, 2, 1, hex(RED));
  },
  soap: brick('#e4dcc0', 8, 5),
  awl: (s) => {
    s.thick(8, 8, 12.5, 3.5, 1.2, ramp(STEEL)[4]);
    rod(s, 4.5, 11.5, 7, 9, 3, WOOD);
  },
  crowbar: (s) => {
    rod(s, 3, 13, 12, 4, 1.8, '#5e646c');
    rod(s, 12, 4, 14, 5.5, 1.6, '#5e646c');
    s.line(2, 13, 2, 11, ramp('#5e646c')[4]);
  },
  scales: (s) => {
    const p = ramp(BRONZE);
    s.rect(7, 2, 2, 11, p[3]);
    s.rect(2, 4, 12, 1, p[4]);
    s.rect(5, 13, 6, 1, p[2]);
    for (const x of [3, 12]) {
      s.line(x, 5, x, 8, p[1]);
      s.ellipse(x + 0.5, 9.5, 2.5, 1.5, p[3]);
    }
  },
  rope: hank(ROPE, 5.6),
  grappling_hook: and(hank(ROPE, 4), (s) => {
    rod(s, 9, 7, 12, 4, 1.6, IRON);
    for (const [x, y] of [[14, 1], [10, 1], [15, 6]]) s.line(12, 4, x, y, ramp(IRON)[3]);
  }),
  climbing_spikes: (s) => {
    for (const x of [2, 7, 12]) poly(s, [[x - 1, 4], [x + 2.6, 4], [x + 0.8, 14]], ramp(IRON)[x === 7 ? 4 : 3]);
  },
  net: (s) => {
    for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) if (Math.hypot(x - 7.5, y - 7.5) < 6.8 && ((x + y) % 4 === 0 || (x - y + 16) % 4 === 0)) s.set(x, y, ramp(ROPE)[(x + y) % 4 ? 2 : 4]);
  },
  snares: (s) => {
    s.ring(9.5, 6.5, 2.8, 3.9, ramp(STEEL)[3]);
    s.line(6, 9, 3, 12, ramp(STEEL)[2]);
    rod(s, 2, 11, 4.5, 14, 1.6, WOOD);
  },
  begging_bowl: bowl('#7a5a3c'),
  whistle: and((s) => rod(s, 4.5, 11, 11, 5, 2.6, PALE), dots('#4a3018', [[9, 6], [7, 8]])),
  key: (s) => {
    const p = ramp(BRONZE);
    s.ring(5, 11, 1.2, 2.9, p[3]);
    s.thick(7, 9, 13, 3, 1.2, p[3]);
    s.line(11, 5, 13, 7, p[2]);
    s.line(13, 3, 15, 5, p[2]);
  },
  blanket: roll('#8a4a44', '#e0d4b8'), fur_blanket: roll('#7a5a3c', '#3a2a1c'), tent: roll('#c8b48a', '#6a4a2a'),
  adze: (s) => {
    rod(s, 3, 13, 11, 5, 1.8, WOOD);
    poly(s, [[8, 3], [13, 3], [15.5, 9], [12.5, 7], [11, 6]], ramp(STEEL)[2]);
    s.line(13, 4, 15, 8, ramp(STEEL)[4]);
  },
  auger: (s) => {
    s.thick(7, 9, 14, 2, 1.6, ramp(STEEL)[3]);
    for (const k of [0, 2, 4]) s.line(9 + k, 5 - k, 11 + k, 7 - k, ramp(STEEL)[0]);
    rod(s, 3, 6, 10, 13, 2, WOOD);
  },
  fishing_rod: (s) => {
    s.line(1, 14, 14, 1, hex(PALE));
    rod(s, 1.5, 14, 5, 10.5, 1.5, WOOD);
    s.line(14, 2, 14, 10, hex('#f0f0f0'));
    s.line(12, 11, 14, 11, ramp(STEEL)[4]);
  },
  set_line: and(hank('#d8d0b8', 3.8), dots(STEEL, [[13, 12], [14, 9], [11, 14], [12, 14], [14, 8]])),
  fish_spear: polearm(PALE, IRON, 'fork'),
  flail: (s) => {
    rod(s, 2, 14, 9, 7, 1.7, WOOD);
    rod(s, 10.5, 5, 14, 10, 2.4, DARKWOOD);
    s.line(9, 7, 10, 5, hex('#e0c898'));
  },
  bucket: (s) => {
    const p = ramp(WOOD);
    for (let a = Math.PI; a < 6.28; a += 0.05) s.set(7.5 + Math.cos(a) * 4.6, 6 + Math.sin(a) * 4.6, ramp(IRON)[3]);
    poly(s, [[3, 6], [13, 6], [12, 14.5], [4, 14.5]], p[2]);
    for (const x of [5, 8, 11]) s.rect(x, 6, 1, 8, p[1]);
    for (let y = 8; y < 14; y += 4) for (let x = 3; x < 13; x++) if (s.alpha(x, y)) s.set(x, y, ramp(IRON)[2]);
    s.ellipse(8, 6, 5, 1.9, p[0]);
  },
  cooking_pot: pot('#4e5258', { ears: true }),
  quern: (s) => {
    const p = ramp(STONE);
    s.ellipse(8, 10, 6.4, 4.8, p[1]);
    s.ellipse(8, 8, 5.6, 4.2, p[3]);
    s.disc(8, 8, 1.2, p[0]);
    rod(s, 11, 7, 12, 3, 1.6, WOOD);
  },
  churn: (s) => {
    const p = ramp(PALE);
    rod(s, 8, 6, 8, 1, 1.6, WOOD);
    poly(s, [[5, 6], [11, 6], [12.5, 15], [3.5, 15]], p[2]);
    for (const y of [8, 12]) s.rect(4, y, 8, 1, ramp(IRON)[2]);
    s.ellipse(8, 6, 3, 1.4, p[4]);
  },
  wand: stick('#5a3a6a', 1.5, { tip: '#a8e0f8', a: 3.5 }),
  saw: (s) => {
    const b = ramp(STEEL);
    poly(s, [[5, 9], [13, 1.5], [15, 4], [8, 12.5]], b[2]);
    s.line(6, 8, 13, 2, b[4]);
    for (let k = 0; k < 4; k++) s.set(8 + k * 2, 11 - k * 2, b[0]);
    rod(s, 2.8, 13, 5.5, 10.5, 3.4, WOOD);
  },
  drawknife: (s) => {
    s.thick(4, 7, 12, 7, 2.4, ramp(STEEL)[2]);
    s.line(4, 6, 11, 6, ramp(STEEL)[4]);
    for (const x of [3, 13]) rod(s, x, 7, x, 12, 2.2, WOOD);
  },
  chisel: (s) => {
    s.thick(6, 8, 3, 11, 1.6, ramp(STEEL)[3]);
    rod(s, 6.5, 7.5, 9, 5, 2.2, WOOD);
    rod(s, 9, 14, 12, 10, 1.6, WOOD);
    s.thick(11, 8, 14, 10.5, 3.4, ramp(PALE)[2]);
  },
  shears: (s) => {
    s.thick(6, 9.5, 11, 2, 1.8, ramp(STEEL)[4]);
    s.thick(7, 10.5, 14, 6, 1.8, ramp(STEEL)[2]);
    s.ring(5, 11.5, 1.4, 3, ramp(IRON)[2]);
  },
  carding_combs: (s) => {
    for (const y of [3, 9]) {
      s.rect(2, y, 9, 4, ramp(PALE)[2]);
      for (let x = 3; x < 11; x += 2) s.rect(x, y + 1, 1, 2, ramp(STEEL)[4]);
      rod(s, 11, y + 2, 14.5, y + 2, 1.8, WOOD);
    }
  },
  spindle: (s) => {
    rod(s, 4, 13, 13, 3, 1.4, WOOD);
    s.disc(5.5, 11.5, 2.8, ramp(PALE)[2]);
    s.thick(8, 8.5, 10.5, 6, 3, ramp(LINEN)[3]);
  },
  mortar: and(bowl(STONE), (s) => rod(s, 7, 8, 12, 2, 2, '#c8c4bc')),
  stone_hammer: hammer(PALE, STONE), stone_axe: axe(PALE, STONE), hammer: hammer(WOOD, IRON),
  wedges: (s) => {
    for (const [x, y] of [[2, 9], [7, 6], [8, 12]]) {
      poly(s, [[x, y], [x + 4.5, y - 3], [x + 6, y], [x + 1, y + 2.4]], ramp(IRON)[3]);
      s.line(x + 1, y + 1, x + 4, y, ramp(IRON)[0]);
    }
  },
  pick: (s) => {
    const h = ramp(IRON);
    rod(s, 2, 14, 11, 5, 1.8, WOOD);
    for (let t = -1; t <= 1; t += 0.04) s.disc(10.6 + t * 4 + (1 - t * t) * 0.8, 5.4 + t * 4 - (1 - t * t) * 1.6, 1.5 - Math.abs(t) * 0.8, h[t < 0 ? 3 : 2]);
  },
  alembic: still(COPPER), retort: still(GLASS), calcinator: and(pot('#7a5648', { lid: true }), dots('#f0903a', [[6, 12], [8, 12], [10, 12], [7, 11], [9, 11]])),
  // ---- Lights ----
  torch: (s) => {
    rod(s, 3, 13, 9, 7, 1.8, WOOD);
    s.thick(9.5, 6.5, 12, 4, 3.8, ramp('#c8a860')[2]);
    for (const k of [0, 2]) s.line(8 + k, 5 - k, 11 + k, 8 - k, hex('#6a4a24'));
  },
  glowcap_lamp: and(bottle(GLASS, '#3aa88c', 'round'), dots('#c8fff0', [[6, 11], [9, 10], [8, 13]], 1.2)),
  lantern: (s) => {
    const p = ramp(IRON);
    s.ring(8, 3.4, 1.2, 2.4, p[1]);
    s.rect(5, 5, 6, 2, p[2]);
    s.rect(5, 7, 6, 6, hex('#f4d070'));
    s.rect(7, 8, 2, 4, hex('#fff2b8'));
    for (const x of [4, 11]) s.rect(x, 7, 1, 6, p[1]);
    s.rect(4, 13, 8, 2, p[2]);
  },
  candle: (s) => {
    const p = ramp('#f0e6cc');
    s.ellipse(8.5, 13.6, 3.6, 1.6, p[1]);
    s.rect(7, 6, 3, 8, p[2]);
    s.rect(7, 6, 1, 8, p[4]);
    s.rect(8, 4, 1, 2, hex('#3a3028'));
  },
  // ---- Drink ----
  waterskin: (s) => {
    const p = ramp(LEATHER);
    s.ellipse(7, 10, 5, 4.2, p[2]);
    s.thick(10, 7, 13, 3, 2.4, p[2]);
    s.dome(7, 9.5, 6, 0.4);
    s.disc(13.4, 2.6, 1.3, hex(PALE));
    s.line(4, 7, 11, 4, hex(ROPE));
  },
  ale: jug('#9a6a3e', '#f4e8c0'), wine: bottle('#4a6a4a', '#8a1a34', 'bottle'), spirits: bottle(GLASS, '#d8a040', 'flask'), mead: jug('#c0a060', '#f0b840'), cider: jug('#7a8a4a', '#e8c060'),
  // ---- Bread, meat and dairy ----
  mushroom_bread: loaf('#9a7e68', '#5a4438'), bread: loaf('#d08a3a', '#8a5422'), dried_caps: cluster('#a88a6a', 7, 1.7), flour: sack('#d8ccb0', { open: '#ffffff', r: 5 }), cheese: cheese('#e8c050', '#b07a2a'),
  fresh_cheese: (s) => {
    s.ellipse(8, 9, 5, 4, ramp('#f4efe0')[2]);
    s.dome(8, 8.5, 6, 0.3);
    for (const x of [5, 8, 11]) s.line(x, 6, x, 12, ramp('#e4dcc4')[1]);
  },
  dried_meat: strips('#7a3a28'), salt_meat: and(strips('#c0604e'), (s, r) => speck(s, r, '#ffffff', 10)), smoked_meat: joint('#6e3420', '#a8744a'), raw_meat: joint('#c8403a', '#f4d8d0'), roast_meat: joint('#a05a26', '#d89a54'),
  rabbit: and(beast('#a08a6a', '#e8dcc8', 0.8), (s) => {
    s.line(4, 7, 5, 3, ramp('#a08a6a')[2]);
    s.line(5, 7, 7, 3, ramp('#a08a6a')[1]);
  }),
  roast_rabbit: (s) => {
    for (const [x, y, a, b] of [[4, 8, 2, 5], [4, 10, 2, 13], [12, 8, 14, 5], [12, 10, 14, 13]]) rod(s, x, y, a, b, 1.6, '#b06a30');
    s.ellipse(8, 9, 5, 3, ramp('#a86028')[2]);
    s.dome(7.6, 8.6, 5, 0.45);
  },
  smoked_fish: fish('#7a5a24', '#c89a4a', 'whole'), dried_fish: fish('#b0a07a', '#d8ccaa', 'gutted', 'fish', 0.9), salt_fish: and(fish('#a8b0b4', '#dce4e4', 'whole'), (s, r) => speck(s, r, '#ffffff', 12)),
  shellfish: (s) => {
    for (const [x, y, c] of [[5, 7, '#6a6a80'], [11, 8, '#4a5068'], [8, 12, '#7a7288']] as [number, number, C][]) {
      s.ellipse(x, y, 2.8, 2.1, ramp(c)[2]);
      s.line(x - 1, y, x + 1, y - 1, ramp(c)[4]);
    }
  },
  porridge: bowl(WOOD, '#e8dcb8'), pottage: bowl(WOOD, '#8a8a3a', '#e08838'), stew: bowl('#8a5a3c', '#8a4a22', '#e0a048'), milk: jug('#d8d4c8', '#ffffff'), egg: fruit('#f0e4d0', 2.8, { long: 1.25 }),
  fried_eggs: (s) => {
    for (const [x, y] of [[5.5, 6.5], [10.5, 10.5]]) {
      s.ellipse(x, y, 3.9, 3.2, hex('#f8f4ea'));
      s.disc(x, y, 1.6, hex('#f0b030'));
    }
  },
  honey: pot('#d8a040', { fill: '#ffc838', r: 4 }), butter: brick('#f0dc80', 9, 6), syrup: pot('#8a5030', { fill: '#c06a1a', r: 4 }), sap: jug('#b0a890', '#dcecd0'), meat_pie: pie('#c88a42', '#6a3418'), honey_cake: and(pie('#e0a03a', null), (s, r) => speck(s, r, '#fff0b0', 8)),
  // ---- What grows ----
  apple: fruit('#c8342e', 3.6, { stalk: '#5a3a20', leaf: LEAF }), berries: cluster('#8a2a5a', 9, 1.3, LEAF), nuts: cluster('#a87040', 6, 1.7), wild_greens: leafy('#6aa03c', 4.6), roots: root('#c8a878', '#6a8a3a', 'thin'), cabbage: leafy('#9ac870', 6),
  mushrooms: (s) => {
    for (const [x, y, q] of [[5, 7, 3], [11, 9, 2.6], [7, 12, 2.2]]) {
      s.rect(x - 1, y, 2, 4, hex('#efe4cc'));
      s.ellipse(x, y, q, q * 0.7, ramp('#b88a5a')[2]);
      s.set(x - 1, y - 1, ramp('#b88a5a')[4]);
    }
  },
  maize: (s) => {
    for (let t = 0; t <= 1; t += 0.03) s.disc(4.5 + t * 8, 11.5 - t * 8, 2.7 * Math.sin(0.8 + t * 1.9), hex('#f0c840'));
    for (let y = 1; y < 15; y++) for (let x = 2; x < 15; x++) if (s.alpha(x, y) && (x + y) % 2) s.set(x, y, hex('#d8a428'));
    s.disc(4.5, 11.5, 2.4, hex('#7aa04a'));
    s.line(4, 12, 9, 11, hex('#6a9040'));
    s.line(4, 12, 5, 7, hex('#8ab058'));
  },
  beet: root('#8a2a4a', '#5a8a3a', 'round'), carrot: root('#e87a20', '#5a9a40', 'long'),
  turnip: and(root('#ece4dc', '#5a9a40', 'round'), (s) => {
    for (let x = 4; x < 12; x++) for (let y = 5; y < 9; y++) if (Math.hypot(x + 0.5 - 7.5, y + 0.5 - 9.5) < 3.8) s.blend(x, y, hex('#a84a8a'), 0.65);
  }),
  onion: fruit('#c88a3a', 3.4, { stalk: '#8a6a3a' }), garlic: fruit('#f0e8dc', 3, { stalk: '#c8b890' }), tomato: fruit('#d8402a', 3.5, { stalk: LEAF, leaf: LEAF }), grape: cluster('#5a3a8a', 12, 1.4, LEAF), peas: pods('#6ab04a', '#b8f088'), beans: pods('#4e7a34', '#e8e0b0'), kidney_beans: cluster('#8a2a2a', 9, 1.4),
  leek: (s) => {
    const g = ramp('#5a9a48');
    for (let t = 0; t <= 1; t += 0.03) s.disc(3 + t * 9, 13 - t * 9, 1.4 + t * 0.6, t < 0.45 ? hex('#f0f0e0') : g[t < 0.7 ? 3 : 2]);
    s.thick(12, 4, 15, 4, 1.4, g[2]);
    s.thick(12, 4, 12, 1, 1.4, g[1]);
  },
  potato: (s) => {
    const p = ramp('#b08a58');
    for (const [x, y] of [[6, 7.5], [10, 10.5]]) s.ellipse(x, y, 3.4, 2.6, p[2]);
    lit(s);
    for (const [x, y] of [[5, 7], [8, 8], [10, 11], [12, 10]]) s.set(x, y, p[0]);
  },
  squash: and(fruit('#e08a24', 5.4, { stalk: '#5a7a34', long: 0.8 }), (s) => {
    for (const x of [4, 6, 10, 12]) s.line(x, 7, x, 11, ramp('#e08a24')[1]);
  }),
  // ---- Medicine ----
  bandages: and(roll('#f4eee0'), dots(RED, [[9, 6], [10, 6], [9, 7], [10, 7]])), herbs: bundle('#5a9a44', '#e0c078', { short: true }),
  splint: (s) => {
    for (const k of [0, 3.5]) rod(s, 2 + k, 11 + k * 0.8, 10 + k, 3 + k * 0.8, 2, PALE);
    for (const k of [0, 4]) s.thick(4 + k, 8 - k, 8.5 + k, 12.5 - k, 1.4, hex('#f4eee0'));
  },
  potion: bottle(GLASS, '#d84a6a', 'round'), brew: bottle(GLASS, '#6a5ad8', 'flask'), vial: bottle(GLASS, '#d8ecec', 'vial'),
  // ---- Wood ----
  firewood: (s) => {
    for (const [x, y] of [[6.5, 7.5], [4, 11.5], [9, 12]]) {
      s.rect(x, y - 2, 6, 4, ramp(DARKWOOD)[2]);
      s.rect(x, y - 2, 6, 1, ramp(DARKWOOD)[4]);
      s.disc(x, y, 2.1, ramp(PALE)[3]);
      s.disc(x, y, 0.8, ramp(PALE)[1]);
    }
  },
  stick: stick('#8a6438', 1.5, { twig: true, a: 3 }), stake: stick(PALE, 2.2, { point: true, a: 3.5 }), pole: stick(PALE, 1.8, { a: 1 }), log: round(6.2, '#7a5632', 1.5), billet: bar(PEWTER, true), lumber: board(PALE, 5, 0.5), plank: board('#d8b078', 3, 1), bow_stave: board('#c08a4a', 2, 1),
  wood_block: (s) => {
    const p = ramp(PALE);
    s.rect(3, 6, 10, 8, p[2]);
    s.rect(3, 4, 10, 3, p[4]);
    s.ring(7.5, 10.5, 1.4, 2.4, p[1]);
    s.rect(12, 5, 1, 9, p[1]);
  },
  bark: (s, r) => {
    const p = ramp('#7a5634');
    poly(s, [[2, 6], [12, 2.5], [14.5, 7], [4, 13.5]], p[2]);
    for (let k = 0; k < 7; k++) s.line(4 + k * 1.3, 7 + r.int(4) - k * 0.5, 6 + k * 1.2, 7 + r.int(4) - k * 0.5, p[r.pick([0, 0, 4])]);
  },
  cup: (s) => {
    const p = ramp(WOOD);
    s.ring(11.5, 9, 1, 2.2, p[2]);
    s.ellipse(7.5, 9, 3.4, 4, p[2]);
    s.dome(7, 8.5, 4.4, 0.4);
    s.ellipse(7.5, 6.2, 2.8, 1.5, p[0]);
  },
  bowl: bowl(PALE), jug: jug(CLAY),
  spoon: (s) => {
    rod(s, 4, 12, 9, 7, 1.4, WOOD);
    s.disc(10.8, 5.2, 2.4, ramp(WOOD)[3]);
    s.disc(10.8, 5.4, 1.1, ramp(WOOD)[0]);
  },
  figurine: (s) => {
    const p = ramp(PALE);
    s.disc(8, 4.5, 2.1, p[3]);
    poly(s, [[6, 6], [10, 6], [11, 13], [5, 13]], p[2]);
    s.rect(4, 13, 8, 2, ramp(WOOD)[1]);
    s.line(6, 9, 9, 9, p[0]);
  },
  statue: (s) => {
    const p = ramp('#a8a6a0');
    s.disc(8, 3, 2.3, p[4]);
    poly(s, [[4.5, 5], [11.5, 5], [12, 12], [4, 12]], p[3]);
    s.rect(3, 12, 10, 3, p[1]);
    s.line(8, 6, 7, 11, p[1]);
  },
  raft: (s) => {
    const p = ramp('#9a7444');
    for (let k = 0; k < 5; k++) {
      s.rect(1 + k * 3, 1, 2, 14, p[2 + (k % 2)]);
      s.rect(1 + k * 3, 1, 1, 14, p[4]);
    }
    for (const y of [4, 11]) s.rect(1, y, 14, 1, hex('#e0c890'));
  },
  punt: (s) => {
    const p = ramp('#9a7040');
    poly(s, [[4, 0.5], [12, 0.5], [13.5, 4], [13.5, 12], [12, 15.5], [4, 15.5], [2.5, 12], [2.5, 4]], p[3]);
    poly(s, [[5, 3], [11, 3], [11.6, 5], [11.6, 11], [11, 13], [5, 13], [4.4, 11], [4.4, 5]], p[0]);
    for (const y of [5, 10]) s.rect(4, y, 8, 1, p[4]);
  },
  // ---- Stone, clay and metal ----
  stone: lump('#a09c94', { r: 3.2 }),
  stone_block: (s) => {
    const p = ramp('#a09c94');
    s.rect(2, 6, 12, 8, p[2]);
    s.rect(2, 3, 12, 4, p[4]);
    s.rect(13, 4, 1, 10, p[1]);
    for (const [x, y] of [[5, 9], [9, 11], [7, 5]]) s.set(x, y, p[1]);
  },
  millstone: (s) => {
    const p = ramp(STONE);
    s.disc(8, 8, 7, p[2]);
    s.dome(8, 8, 7.6, 0.35);
    for (let k = 0; k < 8; k++) s.line(8 + Math.cos(k * 0.785) * 2.4, 8 + Math.sin(k * 0.785) * 2.4, 7.5 + Math.cos(k * 0.785) * 5.4, 7.5 + Math.sin(k * 0.785) * 5.4, p[0]);
    s.disc(8, 8, 1.7, hex('#201c18'));
  },
  stone_spearhead: (s) => {
    poly(s, [[3.5, 12.5], [5.5, 7], [12.5, 3], [9.5, 10]], ramp('#7a7a78')[3]);
    s.line(5, 11, 10, 5, ramp('#7a7a78')[1]);
  },
  spearhead: (s) => {
    s.thick(3.5, 12.5, 6, 10, 2.2, ramp(PEWTER)[1]);
    poly(s, [[5, 11], [6.5, 5.5], [13.5, 2], [10.5, 9.5]], ramp(PEWTER)[3]);
    s.line(6, 10, 12, 3, ramp(PEWTER)[0]);
  },
  arrowheads: (s) => {
    poly(s, [[4.5, 11.5], [6, 7], [11.5, 4.5], [9, 10]], ramp(PEWTER)[3]);
    s.line(5, 10, 9, 6, ramp(PEWTER)[1]);
  },
  iron_ore: lump('#7a5a4a', { vein: '#c86a48' }), copper_ore: lump('#5a7a68', { vein: '#e07a34' }), tin_ore: lump('#5a5a60', { vein: '#b8bcc4' }), silver_ore: lump('#5a5a66', { vein: '#f4f8ff' }), gold_ore: lump('#8a7a60', { vein: '#ffd040' }), platinum_ore: lump('#8a8a90', { vein: '#e8f4f4' }), mithril_ore: lump('#3e4e70', { vein: '#a8e0ff' }),
  coal: lump('#2e2e34', { r: 3.6, glint: true }), rough_gem: gem(PEWTER, 3, false), gem: gem(PEWTER, 3.6), platinum_bar: bar('#d4dede', true), bronze_bar: bar(BRONZE), steel_bar: bar('#9aa4ae'), mithril_bar: bar('#80bce8'), charcoal: basket('#2a2a2e'), lime: sack('#b8b4ac', { r: 4.4, open: '#ffffff' }), clay: lump('#b8704a', { r: 4 }), mud: heap('#5e4630'),
  wet_brick: brick('#6e5238', 12, 6, STRAW), mud_brick: brick('#b89460', 12, 6, '#e8d490'), fired_brick: brick('#b84e34'),
  nails: (s) => {
    for (const [x, y, a, b] of [[3, 9, 8, 4], [4, 12, 10, 7], [8, 13, 13, 9]]) {
      s.thick(x, y, a, b, 1.1, ramp(PEWTER)[3]);
      s.line(a - 1, b - 1, a + 1, b + 1, ramp(PEWTER)[4]);
    }
  },
  wire: hank(PEWTER, 4),
  chain: (s) => {
    for (let k = 0; k < 4; k++) s.ring(3.8 + k * 2.8, 12.2 - k * 2.8, 0.9, 2.2, ramp(PEWTER)[k % 2 ? 1 : 4]);
  },
  coins: (s) => {
    for (const [x, y, c] of [[8, 6, SILVER], [11.5, 8, COPPER], [5, 9.5, COPPER], [9.5, 11.5, GOLD]] as [number, number, C][]) {
      s.disc(x, y, 2.4, ramp(c)[2]);
      s.disc(x - 0.3, y - 0.3, 1.5, ramp(c)[4]);
    }
  },
  // One coin of each metal (a stack of them: the heap of three).
  coin_copper: coinOf(COPPER), coin_silver: coinOf(SILVER), coin_gold: coinOf(GOLD), coin_platinum: coinOf('#dfe8ec'),
  money_pouch: and(sack('#7a4a2a', { r: 3.4, tie: GOLD }), (s) => s.disc(8, 10, 1.3, ramp(GOLD)[4])),
  keyring: (s) => {
    s.ring(8, 5.5, 2.2, 3.4, ramp(PEWTER)[2]);
    for (const [x, y] of [[5, 13], [8, 14], [11, 13]] as [number, number][]) {
      s.thick(8 + (x - 8) * 0.4, 8.5, x, y, 1.1, ramp(PEWTER)[3]);
      s.set(x + 1, y, ramp(PEWTER)[4]);
    }
  },
  clay_pot: pot(CLAY, { r: 4.2 }), lamp_oil: bottle('#8a7a50', '#d8b040', 'flask', '#5a3a20'), black_powder: sack('#4a4440', { r: 3.4, tie: RED }), fire_pot: and(pot('#8a4a34', { lid: true, r: 4.2 }), (s) => {
    s.line(8, 6, 10, 2, hex('#e8d8a8'));
    s.set(10, 1, hex('#f08a30'));
  }),
  grenade: (s) => {
    s.disc(7.5, 9.5, 4, ramp('#4a5058')[2]);
    s.dome(7, 9, 4.4, 0.5);
    s.line(9, 6, 12, 3, hex('#e8d8a8'));
    s.set(12, 2, hex('#ffb040'));
  },
  // ---- Beasts' parts, cloth and fibre ----
  carcass: beast('#8a6a48', '#d8c0a0'), hide: skin(HIDE, 0.95), leather: skin('#a0602e', 0.8), fur: skin('#8a6c4e', 0.8, { fur: true }), tanning_leather: skin('#c8a888', 0.9), tanning_fur: skin('#9a8a78', 0.9, { fur: true }), fat: lump('#f0e4c4', { r: 3.6 }),
  corpse: (s) => {
    const p = ramp('#cbbd9c');
    s.thick(4.5, 11.5, 11, 5, 5.2, p[2]);
    for (const k of [0, 3]) s.line(4 + k, 8 - k, 8 + k, 12 - k, p[1]);
    s.disc(12.4, 3.6, 2.4, hex('#c89878'));
    s.disc(13, 2.8, 1.7, hex('#5a3a20'));
  },
  antler: (s) => {
    const c = '#d8c298';
    rod(s, 5, 14, 9, 5, 2, c);
    for (const [a, b, d, e] of [[6, 11, 11, 10], [8, 8, 13, 5], [9, 5, 12, 1], [9, 5, 6, 1]]) rod(s, a, b, d, e, 1.3, c);
  },
  horn: horn('#6a5a48', 2.4, 4.6), tusk: horn('#f0e8d4', 1.8, 5), tooth: horn('#f8f2e4', 1.8, 2.6), claw: horn('#4a4038', 1.6, 2.8), great_bone: bone(4.6), relic: and(bone(2.6), (s) => s.thick(6.6, 6.6, 9.4, 9.4, 1.6, hex(GOLD))),
  feathers: (s) => {
    for (const [x, y, c] of [[2, 9, '#b8b0a4'], [3, 12, '#f0ece4'], [6, 14, '#8a7a68']] as [number, number, C][]) {
      s.thick(x + 2.5, y - 2, x + 7, y - 6.5, 2.4, ramp(c)[2]);
      s.line(x, y, x + 7, y - 7, ramp(c)[4]);
    }
  },
  sinew: hank('#e0c0a8', 3.8), bowstring: hank('#f0e8d0', 3),
  raw_wool: (s, r) => {
    for (let k = 0; k < 9; k++) s.disc(4.5 + r.next() * 7, 6 + r.next() * 6, 2.4, ramp('#e0d4bc')[1 + r.int(4)]);
  },
  wool: (s, r) => {
    for (let k = 0; k < 7; k++) s.disc(5.6 + r.next() * 4.8, 7 + r.next() * 4, 2, ramp('#f8f4ea')[2 + r.int(3)]);
  },
  yarn: ball('#c8584a', 4.2),
  thread: (s) => {
    const w = ramp(WOOD), p = ramp('#e4dcc8');
    s.rect(6, 6, 4, 5, p[3]);
    for (const y of [7, 9]) s.rect(6, y, 4, 1, p[1]);
    s.rect(5, 4, 6, 2, w[4]);
    s.rect(5, 11, 6, 2, w[2]);
  },
  nettle_stalks: bundle('#4a7a3a', ROPE), flax: bundle('#a8a868', ROPE, { ears: '#6a90e0' }), plant_fibre: hank('#c8c488', 4.4), cord: hank('#a88040', 3.8), cloth: folded('#d0c4a4'), raw_cotton: and(bundle('#8a7a50', ROPE, { short: true }), dots('#fdfbf4', [[11, 3], [13, 5], [9, 3], [12, 7], [14, 8]], 1.8)), reeds: bundle('#8a9a4e', ROPE, { ears: '#6a4a2a' }), straw: bundle(STRAW, '#a07a3a', { wide: 3.6 }),
  hay: (s, r) => {
    const p = ramp('#b8b04e');
    s.ellipse(8, 9.5, 6.6, 5, p[2]);
    for (let k = 0; k < 40; k++) {
      const x = 2 + r.int(12), y = 5 + r.int(9);
      if (s.alpha(x, y)) s.line(x, y, x + r.int(4) - 1, y - 1, p[r.pick([1, 3, 4])]);
    }
    for (let x = 1; x < 15; x++) if (s.alpha(x, 9)) s.set(x, 9, hex('#7a5a30'));
  },
  beeswax: brick('#e8b030', 8, 6), skep: SKEP, bee_skep: and(SKEP, (s) => {
    s.rect(7, 12, 2, 2, hex('#241a10'));
    for (const [x, y] of [[2, 4], [12, 3], [13, 10], [4, 11]]) {
      s.set(x, y, hex('#ffc020'));
      s.set(x + 1, y, hex('#201810'));
    }
  }), malt: sack('#c8b080', { r: 3.8, open: '#a8662a' }),
  // ---- Odds and ends ----
  reagents: (s) => {
    s.rect(1, 8, 14, 6, ramp(WOOD)[2]);
    for (const [x, c] of [[2, '#d84a6a'], [5, '#4ac88a'], [8, '#e8c84a'], [11, '#6a7ae0']] as [number, C][]) {
      s.rect(x, 5, 3, 6, hex(c));
      s.rect(x + 1, 3, 1, 2, hex(GLASS));
      s.set(x, 6, hex('#ffffff'));
    }
    s.rect(1, 10, 14, 1, ramp(WOOD)[4]);
  },
  trade_goods: crate('#b0503e', 'jars'), supplies: (s, r) => {
    chest(PALE, WOOD, 12, 9)(s, r);
    s.ellipse(6, 5, 2.8, 2, hex('#c88a42'));
    s.disc(10.8, 4.8, 1.9, hex('#c8342e'));
  },
  trinket: (s) => {
    s.ring(8, 4.6, 0.8, 1.8, ramp(COPPER)[3]);
    s.disc(8, 8.5, 3, ramp(COPPER)[2]);
    s.dome(8, 8.5, 3, 0.5);
    s.disc(8, 8.5, 1.2, hex('#58d0c0'));
  },
  sigil: (s) => {
    s.disc(8, 8, 5.4, ramp('#5a5a6a')[2]);
    s.ring(8, 8, 3.6, 4.4, hex('#a8b8ff'));
    for (const [a, b, c, d] of [[8, 5, 5, 10], [8, 5, 10, 10], [5, 10, 10, 10]]) s.line(a, b, c, d, hex('#a8b8ff'));
  },
  token: (s) => {
    s.disc(8, 8.5, 3.4, ramp(BRONZE)[2]);
    s.disc(8, 8.5, 2.3, ramp(BRONZE)[4]);
    s.rect(7, 7, 2, 3, ramp(BRONZE)[0]);
  },
  venom: bottle('#7a8a6a', '#8ae03a', 'vial', '#2a2a2a'),
  worms: (s) => {
    for (const [x, y, k] of [[2, 6, 0], [4, 11, 1], [8, 8, 2]]) for (let t = 0; t < 6; t += 0.2) s.disc(x + t, y + Math.sin(t * 1.4 + k) * 1.6, 0.8, ramp('#d8837a')[t % 1 < 0.5 ? 2 : 4]);
  },
  fish_guts: (s) => {
    for (let t = 0; t < 12; t += 0.1) s.disc(8 + Math.cos(t) * (1 + t * 0.3), 9 + Math.sin(t * 1.3) * (1 + t * 0.24), 1, ramp(t % 2 < 1 ? '#c85a58' : '#e8aca4')[2]);
  },
  salt: sack('#a89c84', { r: 4.2, open: '#fcfcfc' }),
  incense: (s) => {
    for (const k of [0, 2, 4]) s.line(3 + k, 13, 8 + k, 6, ramp('#8a5a3a')[k === 2 ? 4 : 2]);
    s.disc(10, 5, 1, hex('#f0903a'));
    for (const [x, y] of [[11, 3], [10, 2], [11, 1]]) s.set(x, y, hex('#e8e4e0'), 200);
  },
  ingredient: and(bundle('#4e8a4a', ROPE, { short: true, wide: 2.4 }), dots('#e078b8', [[11, 4], [13, 5], [10, 2]], 1.3)), dried_ingredient: and(bundle('#a89860', '#7a4a34', { short: true, wide: 2.4 }), dots('#a86a78', [[11, 4], [13, 5], [10, 2]], 1.2)),
  mineral: (s) => {
    for (const [x, y, h, c] of [[5, 13, 7, '#8a6ac8'], [12, 13, 6, '#7458b0'], [8.5, 14, 11, '#a88ae0']] as [number, number, number, C][]) poly(s, [[x - 2, y], [x - 1.8, y - h + 2], [x, y - h], [x + 2, y - h + 2], [x + 2, y]], ramp(c)[2]);
    s.line(8, 6, 8, 11, hex('#e8dcff'));
  },
  pack_mule: and(beast('#7a6450', '#c8b494', 1, true), (s) => {
    s.rect(7, 5, 5, 4, hex('#b89058'));
    s.line(3, 4, 2, 2, hex('#7a6450'));
    s.line(4, 4, 5, 2, hex('#7a6450'));
  }),
  riding_horse: and(beast('#7c5230', '#a87848', 1.05, true), (s) => s.rect(7, 4, 4, 3, hex('#8a2e22'))), pony: and(beast('#b0905c', '#d8c49a', 0.9, true), (s) => s.rect(7, 5, 4, 3, hex('#3e5a3a'))),
  camel: and(beast('#c49a62', '#e0c088', 1.05, true), (s) => s.rect(7, 2, 4, 4, hex('#b8482e'))), riding_reindeer: and(beast('#83725e', '#ece6d8', 0.95, true), (s) => s.rect(7, 4, 4, 3, hex('#2e5a7a'))),
  handcart: (s) => {
    for (const y of [2, 12]) s.rect(4, y, 5, 2, ramp(DARKWOOD)[2]);
    s.rect(2, 4, 9, 8, ramp(WOOD)[3]);
    s.rect(3, 5, 7, 6, ramp(WOOD)[0]);
    for (const y of [5, 10]) s.rect(11, y, 4, 1, ramp(WOOD)[4]);
  },
  sledge: (s) => {
    for (const y of [3, 11]) s.rect(1, y, 14, 2, ramp(DARKWOOD)[3]);
    for (const x of [3, 6, 9, 12]) s.rect(x, 3, 2, 10, ramp(PALE)[2 + (x % 2)]);
  },
  // ---- Books and music ----
  ledger: book('#5a6a4a', '#e8dcc0'), book: book('#7a3a34', GOLD), holy_book: book('#e4dcc8', '#c89020', 'cross'), spell_book: book('#3a2a6a', '#8ad8f8', 'star'), treatise: book('#2e4a5a', '#d8c8a0', 'disc'), herbal: book('#3e6a3a', '#b8e878', 'disc'), alchemy_book: book('#6a2a6a', '#f0c040', 'star'), physic_book: book('#c8d0d4', RED, 'cross'), husbandry: book('#8a6a34', '#8ac850'), merchant_manual: book('#7a4a2a', GOLD, 'disc'),
  old_map: paper('map'), map: paper('map'), sea_charts: paper('chart'), letter: paper('letter'),
  pipe: (s) => {
    rod(s, 2.5, 13.5, 13.5, 2.5, 2.2, PALE);
    for (const k of [0, 2, 4, 6]) s.set(5 + k, 10 - k, hex('#2a1c10'));
  },
  lute: (s) => {
    rod(s, 8, 8, 14, 2, 2, DARKWOOD);
    s.disc(6, 10, 4.6, ramp('#c88a42')[2]);
    s.dome(5.6, 9.6, 5.4, 0.4);
    s.disc(6.6, 9.4, 1.5, hex('#2a1a0c'));
    s.line(4, 12, 13, 3, hex('#f0ead8'));
  },
};

// ---- The families: fish, skins, grain, seed, spice, goods of trade, beasts led --------------------------------
const FISH: Record<string, [C, C, FishShape?, number?]> = {
  trout: ['#6a7a4a', '#e0c0a0'], grayling: ['#7a7e90', '#c8ccd4', 'fish', 0.9], salmon: ['#6a7a90', '#f0a890', 'fish', 1.12], char: ['#4a5a5a', '#e07a4a'], pike: ['#5a7a3a', '#d8d8a0', 'fish', 1.15], perch: ['#7a8a3a', '#e8b060', 'fish', 0.88], roach: ['#7a8a94', '#ece4dc', 'fish', 0.82],
  bream: ['#8a7a4a', '#d8c890'], tench: ['#4a5a2a', '#a8a050'], carp: ['#8a6a2a', '#e0c070', 'fish', 1.08], barbel: ['#8a7446', '#e8dcb8', 'fish', 1.02], eel: ['#3e4632', '#a8a070', 'eel'], catfish: ['#4a4a4e', '#c0b8a8', 'fish', 1.14], tilapia: ['#7a8894', '#c8d0d4', 'fish', 0.92], cod: ['#7a7050', '#ece8d8', 'fish', 1.12], haddock: ['#5e6470', '#e8eaec'],
  ling: ['#6a5e40', '#d8d0b8', 'eel'], halibut: ['#54503e', '#e8e4d8', 'flat'], bonito: ['#2e4a72', '#dfe8ee', 'fish', 1.06], dorado: ['#2a8a5a', '#f0d850', 'fish', 1.12], tunny: ['#2a3a5a', '#c8d4dc', 'fish', 1.2],
  herring: ['#3a5a8a', '#e4ecf4', 'fish', 0.8], mackerel: ['#2a6a7a', '#e8f0f0', 'fish', 0.94], plaice: ['#7a6440', '#e0803a', 'flat'], bass: ['#5e6e7a', '#f0f4f4', 'fish', 1.06], mullet: ['#8a8e98', '#e0e0e4', 'fish', 0.96], sea_bream: ['#b87a7a', '#f4dcd4', 'fish', 0.94], sardine: ['#34648a', '#f4f8fa', 'fish', 0.7],
  cavefish: ['#d8c8cc', '#f4ecec', 'fish', 0.78], pale_eel: ['#d0c4c4', '#f4eeee', 'eel'], cave_crayfish: ['#d8b8b0', '#f0dcd4', 'crayfish'], ghost_pike: ['#b8c4cc', '#eef4f6', 'fish', 1.15],
};
const GRAIN: Record<string, C> = { wheat: '#e0b050', rye: '#a08050', barley: '#e8d48c', oats: '#d8cca8', millet: '#e89a2a' };
const SEED: Record<string, C> = { cabbage: '#5a3a3a', beet: '#a87a5a', turnip: '#8a3a6a', carrot: '#e07a28', onion: '#1e1e22', leek: '#5a9a48', squash: '#e8a030', tomato: '#d8402a', mustard: '#e8c020', coriander: '#c89a60', cumin: '#a87a40', caraway: '#6a4a2e', saffron: '#8a4a9a', pepper: '#2e2824', flax: '#6a90e0', cotton: '#ffffff', grape: '#5a3a8a', chilli: '#c8281e' };
const SPICE: Record<string, C> = { mustard: '#e8b828', coriander: '#d0a870', cumin: '#b0803e', caraway: '#7a5636', saffron: '#e0521e', pepper: '#3a342e', chilli: '#c8281e' };
const TRADE: Record<string, [C, ('heap' | 'bars' | 'rolls' | 'jars' | 'lumps')?]> = {
  grain: ['#dcb050'], rice: ['#f4f0e0'], maize: ['#e8c040', 'lumps'], fish: ['#8aa0b0', 'bars'], salt: ['#ffffff'], timber: ['#b8884e', 'bars'], wool: ['#efe8d8', 'lumps'], furs: ['#7a5a3c', 'rolls'], iron: ['#7a828a', 'bars'], stone: ['#8f8c86', 'lumps'], marble: ['#f0ecec', 'bars'], wine: ['#7a1a30', 'jars'], olives: ['#6a7a2a', 'lumps'], spices: ['#d8621e'], sugar: ['#f8f0dc', 'lumps'], cotton: ['#fbf8f0', 'rolls'], dates: ['#6a3a1c', 'lumps'],
  incense: ['#a8743a', 'lumps'], ivory: ['#f4ead0', 'bars'], tea: ['#4a5a2a'], silk: ['#c83a78', 'rolls'], pearls: ['#f0f0f8', 'jars'], amber: ['#e8941e', 'lumps'], whale: ['#d8c890', 'jars'], honey: ['#e8a828', 'jars'], dyes: ['#3a4ab8', 'jars'], cacao: ['#5a2e16'], silver: ['#dce4ec', 'bars'], gold: ['#f0c030', 'bars'], copper: ['#d0703a', 'bars'], tin: ['#b0b8bc', 'bars'], gems: ['#3ab0a0', 'lumps'], cloth: ['#4a78a8', 'rolls'], tools: ['#6a5a4a', 'bars'],
};
const STOCK: Record<string, [C, C, number]> = { cow: ['#8a4e2e', '#e8dccc', 1.1], sheep: ['#ece6d8', '#c8beaa', 0.9], goat: ['#a89478', '#e8e0d0', 0.85], pig: ['#e0a494', '#f0c8bc', 0.95], horse: ['#7a5232', '#3a2a1e', 1.12] };
const MARKS: Record<string, 'stripes' | 'spots' | 'scales'> = { tiger: 'stripes', badger: 'stripes', hyena: 'spots', lynx: 'spots', bobcat: 'spots', python: 'scales', great_serpent: 'scales', crocodile: 'scales', cave_lizard: 'scales', fire_salamander: 'spots', rock_lurker: 'scales' };
const SKIN_SIZE: Record<string, number> = { tiny: 0.5, small: 0.62, medium: 0.8, large: 0.98, huge: 1.1 };
const toHex = (c: number[]): C => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

function family(id: string): Paint | null {
  const cut = id.indexOf('_'), of = id.slice(0, cut), what = id.slice(cut + 1);
  if (of === 'fish' || of === 'gutted' || of === 'roast') {
    const f = FISH[what];
    return f ? fish(f[0], f[1], of === 'fish' ? 'whole' : of, f[2], f[3]) : null;
  }
  if (of === 'pelt' || of === 'hide') {
    const s = SPECIES_BY_ID.get(what);
    // (Beasts alike in colour are told apart by a shade.)
    const c = toHex(tone(hex(s?.colour ?? HIDE), ((hashStr(what) % 9) - 4) * 0.025));
    return skin(c, SKIN_SIZE[s?.size ?? 'medium'] ?? 0.8, { fur: of === 'pelt', mark: MARKS[what] });
  }
  if (of === 'grain' && GRAIN[what]) return sack('#a8946a', { r: 4.6, open: GRAIN[what] });
  if (of === 'sheaf' && GRAIN[what]) return bundle(GRAIN[what], '#7a4a22', { ears: GRAIN[what], wide: what === 'oats' ? 3.8 : what === 'millet' ? 2.4 : 3.1 });
  if (of === 'seed' && SEED[what]) return sack('#e0d8c0', { r: 3.2, tie: '#4a7a3a', mark: SEED[what] });
  if (of === 'spice' && SPICE[what]) return bowl(CLAY, SPICE[what]);
  if (id === 'trade_cattle') return and(beast('#8a4e2e', '#e8dccc', 1.1, true), (s) => s.frame(12, 2, 3, 4, hex(ROPE)));
  if (of === 'trade' && TRADE[what]) return crate(TRADE[what][0], TRADE[what][1]);
  if (of === 'stock') {
    const kind = what.slice(0, -2), male = what.endsWith('_m');
    if (kind === 'hen') return bird(male ? '#8a3a1e' : '#c08a50', '#e8c090', '#e8a030', male ? '#e02a20' : undefined);
    if (kind === 'goose') return bird('#f0eee6', male ? '#d0cabc' : '#fbfaf4', '#f08a28');
    if (kind === 'duck') return bird(male ? '#3a7a5a' : '#a88a64', '#e8e4d8', '#f0a030');
    const f = STOCK[kind];
    if (!f) return null;
    // The male has horns (the boar his tusks).
    return and(beast(f[0], f[1], f[2], true), (s, r) => {
      if (kind === 'sheep') speck(s, r, '#ffffff', 14);
      if (male && kind !== 'horse') dots(kind === 'pig' ? '#ffffff' : '#f4ecd8', kind === 'pig' ? [[2, 8], [1, 8]] : [[2, 4], [1, 3], [4, 4], [5, 3]])(s, r);
    });
  }
  return null;
}

/** What a kind of thing is drawn as, where it has no picture of its own. */
const KINDS: Record<string, string> = { clothing: 'tunic', armour: 'leather_jerkin', jewellery: 'trinket', container: 'sack', weapon: 'knife', tool: 'tool_roll', food: 'bread', drink: 'jug', medicine: 'potion', light: 'torch', book: 'book', music: 'pipe' };

function extent(s: Sprite): number {
  let x0 = 16, x1 = 0, y0 = 16, y1 = 0;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (s.alpha(x, y) > 128) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return Math.max(x1 - x0, y1 - y0) + 1;
}

/**
 * A dark edge: within the shape where it is broad; about it where it is only a line or two wide (a chain,
 * a stalk, a nail), which would else be nothing but edge.
 */
function edge(s: Sprite): void {
  const near = (x: number, y: number): [number, number][] => [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
  const full = (x: number, y: number) => s.alpha(x, y) > 128, rim = new Map<number, boolean>();
  const isRim = (x: number, y: number) => near(x, y).some(([a, b]) => !full(a, b));
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (full(x, y) && isRim(x, y)) rim.set(y * 16 + x, [...near(x, y), [x - 1, y - 1], [x + 1, y - 1], [x - 1, y + 1], [x + 1, y + 1]].some(([a, b]) => full(a, b) && !isRim(a, b)));
  const about = new Set<number>();
  for (const [k, broad] of rim) {
    const x = k % 16, y = k >> 4;
    if (broad) s.tone(x, y, -0.5);
    else for (const [a, b] of near(x, y)) if (s.inside(a, b) && !s.alpha(a, b)) about.add(b * 16 + a);
  }
  for (const k of about) s.set(k % 16, k >> 4, [26, 20, 24], 165);
}

export function paintItem(id: string, many = false): Sprite | null {
  const p = Object.hasOwn(T, id) ? T[id] : family(id);
  if (!p) return null;
  const one = new Sprite();
  p(one, new Rng(hashStr(id)));
  edge(one);
  if (!many) {
    one.shadow(80);
    return one;
  }
  // Several: small things in a heap of three, the rest one upon another.
  const out = new Sprite(), n = extent(one);
  const at = n <= 9 ? [[-3, -2], [3, -1], [0, 3]] : n <= 12 ? [[-2, -2], [2, 1]] : [[-1, -1], [1, 1]];
  for (const [x, y] of at) out.draw(one, x, y);
  out.shadow(80);
  return out;
}
export const paintKind = (kind: string): Sprite => paintItem(KINDS[kind] ?? 'supplies')!;

/** The mark in a tile's corner over a thing with more beneath it. */
export function paintMore(): Sprite {
  const s = new Sprite();
  s.rect(10, 12, 5, 1, hex('#ffe08a'));
  s.rect(12, 10, 1, 5, hex('#ffe08a'));
  edge(s);
  return s;
}
