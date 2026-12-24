/**
 * Treasure from the keys' words (backlog L1; core keys/flavour.ts, TREASURE): a note such as "A
 * leather pouch containing twelve silver groschen and a polished quartz pebble" is read for the
 * things of the game it names (coin by its count and metal, rings, gems, potions, books, blades),
 * and they are made, in what holds them (a chest, a pouch) if it names one. What it names that the
 * game has no thing for is left as words.
 */
import { coin, coinsOf } from '../../actors/items/coin';
import { makeItem, type Item } from '../../actors/items/item';
import { partName, treatisePart } from '../../rules/teaching';
import { Imbuing } from '../magic/imbuing';
import { ITEM } from '../../actors/items/defs';

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, few: 4, handful: 6, dozen: 12 };
/** Copper to a coin of each metal (game/quests/words.ts: ten copper to the silver). */
const METAL: Record<string, number> = { gold: 100, silver: 10, copper: 1 };

/** Things named by the words, with the item each makes (first match of each wins). */
const THINGS: [RegExp, string][] = [
  [/signet/, 'signet_ring'], [/\brings?\b/, 'ring'], [/necklace|torc|chain of gold/, 'necklace'], [/amulet|talisman|pendant/, 'amulet'],
  [/brooch|clasp/, 'brooch'], [/bracelet|bangle|armlet/, 'bracelet'], [/earrings?/, 'earrings'], [/circlet|crown|diadem|tiara/, 'circlet'],
  [/garnet|rub(y|ies)|emerald|sapphire|pearl|opal|amethyst|diamond|\bgems?\b|jewels?|topaz|jade/, 'gem'],
  [/potion|draught|elixir|tincture/, 'potion'], [/\bmap\b|charts?\b/, 'old_map'], [/spellbook|grimoire/, 'spell_book'], [/\bwand\b|enchanted|magic(al)? (ring|amulet|blade|sword|staff)|rune-?(blade|sword|ring)|staff of/, 'imbued'], [/\brelic|reliquary|saint's bone/, 'relic'], [/dragon('s)? bone|giant's bone|bone of a great/, 'great_bone'], [/treatise|codex/, 'treatise'], [/\bbook|tome|scroll|ledger|journal/, 'book'],
  [/prayer beads|rosary/, 'prayer_beads'], [/dagger|knife|stiletto/, 'dagger'], [/\bswords?\b|longsword|blade\b/, 'sword'], [/\baxe\b/, 'axe'], [/\bhelm/, 'helm'],
  [/mail shirt|hauberk|coat of mail/, 'mail_shirt'], [/\bshield\b/, 'round_shield'], [/\bboots\b/, 'boots'], [/\bcloak\b/, 'cloak'], [/\bkey\b/, 'key'],
  [/chalice|goblet|cup of|candlestick|figurine|idol|statuette|icon|reliquary|censer|plate\b|ewer|mirror|music box|compass|hip flask/, 'trinket'],
];

/** The first clause of a note, as a thing's own name ("silver ring set with a moonstone"). */
function nameOf(text: string): string {
  const clause = text.replace(/\.$/, '').split(/[,;:]| and | containing | holding /)[0].trim();
  return clause.replace(/^(a|an|the|some|a pair of|a pile of)\s+/i, '').toLowerCase().slice(0, 60);
}

/**
 * The things a treasure note names, top-level first: a chest or pouch holding the rest if one is
 * named. `rnd` gives the coin of a purse whose count is not said.
 */
export function treasureOf(text: string, rnd: () => number): Item[] {
  const t = text.toLowerCase();
  const found: Item[] = [];
  // Coin, by its count and metal ("80 gold pieces", "twelve silver groschen"), or a purse's worth.
  let copper = 0;
  const counts = [0, 0, 0];
  for (const m of t.matchAll(/\b(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty|forty|fifty|hundred|few|handful|dozen)\s+(?:of\s+)?(gold|silver|copper)\s+(?:pieces?|coins?|crowns?|groschen|marks?|penn(?:y|ies)|florins?|ducats?|nobles?|shillings?|sovereigns?|thalers?|talents?|bits)\b/g)) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : NUM[m[1]] ?? 1;
    copper += n * METAL[m[2]];
    counts[['copper', 'silver', 'gold'].indexOf(m[2])] += n;
  }
  const told = copper > 0;
  if (!copper && /\bcoins?\b|purse|hoard|treasury|silver pieces|gold pieces/.test(t)) copper = 20 + Math.floor(rnd() * 100);
  const things = THINGS.filter(([re]) => re.test(t)).map(([, id]) => id).filter((id, i, a) => a.indexOf(id) === i && (ITEM.has(id) || id === 'imbued'));
  for (const id of things) {
    // A thing laid with magic (docs/design/magic.md, Stage M3): what it is and holds, drawn from the words.
    if (id === 'imbued') {
      found.push(Imbuing.found(t, 0));
      continue;
    }
    const d = ITEM.get(id)!;
    const one = ['ring', 'necklace', 'amulet', 'brooch', 'bracelet', 'earrings', 'circlet', 'trinket', 'gem', 'sword', 'dagger'].includes(id) && things.length <= 2;
    const gems = id === 'gem' ? /\b(\d+|two|three|four|five|six|twelve|dozen|handful)\s+(?:\w+\s+)?(?:garnets|gems|jewels|rubies|pearls|emeralds|sapphires|opals|amethysts|diamonds)/.exec(t) : null;
    const n = gems ? (/^\d+$/.test(gems[1]) ? Number(gems[1]) : NUM[gems[1]] ?? 1) : 1;
    const it = makeItem(id, { qty: n, quality: /gold|jewel|fine|elven|dwarven|silver/.test(t) && d.kind !== 'goods' ? 'fine' : 'common', ...(one ? { name: nameOf(text) } : {}) });
    // A treatise teaches a part of magic (docs/design/magic.md, Stage M2).
    if (id === 'treatise') {
      it.part = treatisePart(it.uid);
      it.name = `treatise on ${partName(it.part.kind, it.part.id)}`;
    }
    found.push(it);
  }
  // In the metals the words name; a purse whose count is not said, as purses are.
  if (told) counts.forEach((n, k) => n && found.push(coin(k, n)));
  else if (copper) found.push(...coinsOf(copper, { how: 'purse' }));
  // What holds them: a chest or a pouch, if the words name one.
  const holder = /\bchest|coffer|strongbox|casket|box\b/.test(t) ? 'sea_chest' : /pouch|purse|bag\b|satchel/.test(t) ? 'pouch' : null;
  if (holder && found.length && ITEM.has(holder)) {
    const box = makeItem(holder);
    return [box, ...found.map((i) => ({ ...i, loc: { at: 'in' as const, parent: box.uid } }))];
  }
  return found;
}
