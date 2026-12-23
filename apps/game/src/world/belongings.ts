/**
 * What a resident wears and carries (docs/design/npcs.md, Belongings): everyday clothes by sex,
 * means and trade, in the colours of their people; a purse of coin by means; a knife and the key to
 * their home; the tools of their trade. From the same item definitions as the player's, made when
 * the person is first placed, the same every time for the same person (but for the items' uids).
 */
import { COAT_BLOWS, coatable } from '../rules/oils';
import { CULTURES } from '@worldforge/core/names/cultures';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { Inventory } from '../actors/items/inventory';
import { defOf, makeItem, makeSmall, type CoatData } from '../actors/items/item';
import { smallFolk } from '../actors/items/fit';
import { templateFolk } from '@worldforge/core/names/bundles/index';
import { ITEM, type Quality } from '../actors/items/defs';
import type { PlacedPerson } from '../worker/protocol';
import { randomImbued } from '../rules/imbuing';

/** Coin carried (copper) by means: the least and the most. */
const PURSE: Record<PlacedPerson['means'], [number, number]> = { destitute: [0, 4], poor: [3, 30], middling: [20, 120], comfortable: [80, 400], rich: [300, 2000] };
const QUALITY: Record<PlacedPerson['means'], Quality> = { destitute: 'poor', poor: 'poor', middling: 'common', comfortable: 'common', rich: 'fine' };

/** Trades that wear a robe (a priest's vestments, a scholar's gown). */
const ROBED = /priest|acolyte|monk|nun|prior|brother of|hermit|scholar|master$|librarian|copyist|archmage|mage|reader/;
/** Trades in armour, and those who lead them. */
/** The underworld's trades that oil their blades, and the oils they use (a blood poison, a nerve poison, a sleeping draught). */
const ROGUE_POISON = /cutthroat|assassin|cultist|poisoner|thug|footpad/;
const POISON_COATS: Omit<CoatData, 'doses'>[] = [
  { name: 'adder\'s blood', effects: [{ id: 'toxin', str: 3 }], poison: 'blood' },
  { name: 'nightshade', effects: [{ id: 'toxin', str: 2 }, { id: 'numb', str: 2 }], poison: 'nerve' },
  { name: 'poppy and henbane', effects: [{ id: 'sleep', str: 3 }] },
];
const ARMED = /soldier|guard|man-at-arms|woman-at-arms|sergeant|captain|turnkey|warden|bailiff|sellsword/;
const LEADS = /sergeant|captain|warden/;
/** Trades in a work apron. */
const APRON = /smith|baker|butcher|cook|tanner|founder|chandler|brewer|potter|cobbler|tavern|innkeeper|tapster|potboy|potgirl|dyer|fuller|cooper|carpenter|joiner|mason|saddler|glover|cutler/;
/** The tools of a trade (item ids), by a pattern of the trade's name. */
const TOOLS: [RegExp, string[]][] = [
  [/smith|carpenter|joiner|cooper|wheelwright|shipwright|boatwright|mason|saddler|cutler|tinker|thatcher|hedger/, ['tool_roll']],
  [/scribe|clerk|notary|scrivener|copyist|lawyer|librarian|scholar|bookbinder/, ['writing_kit']],
  [/tailor|seamstress|sail|net-mender|weaver|glover/, ['sewing_kit']],
  [/farmer|gardener|cottar|vine|ploughman|ploughwoman/, ['hoe', 'sickle']],
  [/woodcutter|charcoal|sawyer/, ['axe']],
  [/hunter/, ['hunting_bow', 'arrows']],
  [/fisher|fishwife/, ['net']],
  [/beggar|rag-picker/, ['begging_bowl']],
  [/merchant|shopkeeper|pawnbroker|banker|money-lender|reeve|factor|chandler/, ['scales']],
  [/priest|prior|monk|nun|shrine keeper|acolyte/, ['prayer_beads', 'holy_book']],
  [/physician|apothecary|midwife|leech|healer|cunning/, ['herbs', 'bandages']],
  [/locksmith/, ['lockpicks']],
  [/shepherd|drover|swineherd|pilgrim/, ['staff']],
  [/rat-catcher|snare/, ['snares']],
  [/minstrel/, ['lute']],
  [/archmage|mage/, ['spell_book']],
];

/** Trades worked out of doors (in boots). */
const OUTDOOR = /farmer|shepherd|plough|cottar|herd|hedger|thatcher|gardener|woodcutter|sawyer|charcoal|drover|vine|grape|hunter|gatherer|fisher|labourer|porter|carter|dock|stevedore|miner|sailor/;

/**
 * A resident's belongings: worn, on the belt, in hand and in the purse. They do not depend on the
 * hour (the figure leaves off the cloak indoors and dresses for bed, world/population.ts).
 */
export function belongingsOf(p: PlacedPerson, seed: string): Inventory {
  const r = mulberry32(hashString(`${seed}#belongings#${p.id}`));
  const inv = new Inventory({ copper: 0, items: [], animals: [] });
  const make = CULTURES[p.culture]?.name;
  const q = QUALITY[p.means];
  const t = p.trade.toLowerCase();
  const [body, legs, cloak] = p.look.cloth;
  const wear = (id: string, colour?: string, quality: Quality = q) => {
    if (!ITEM.has(id)) return;
    inv.put(makeItem(id, { quality, make, colour }), { at: 'worn' });
  };
  const child = p.age < 12;

  // Clothes, inside out.
  if (!child) {
    wear('undershirt');
    wear('braies');
  }
  const fine = p.means === 'rich' || (p.means === 'comfortable' && r() < 0.5);
  if (ROBED.test(t)) wear(/priest|prior/.test(t) ? 'vestments' : /scholar|master|librarian/.test(t) ? 'scholar_gown' : 'robe', body);
  else if (p.female) wear('dress', body);
  else if (fine) wear('doublet', body);
  else wear('tunic', body);
  if (!p.female && !ROBED.test(t)) wear(fine ? 'hose' : 'trousers', legs);
  if (!child && p.means !== 'destitute') wear('socks');
  if (p.means === 'destitute' || (child && r() < 0.5)) {
    if (r() < 0.4) wear('sandals');
  } else wear(OUTDOOR.test(t) || ARMED.test(t) ? 'boots' : 'shoes');
  if (!child) wear(LEADS.test(t) ? 'sword_belt' : 'belt');
  if (ARMED.test(t)) {
    wear(LEADS.test(t) ? 'mail_shirt' : 'padded_coat');
    wear(LEADS.test(t) ? 'helm' : 'coif');
  } else if (APRON.test(t) && !child) wear('apron');
  if (!child) wear('cloak', cloak, 'poor');
  const head = p.look.head;
  if (head && !ARMED.test(t) && ITEM.has(head)) wear(head, r() < 0.5 ? legs : cloak);

  // On the belt: a purse and a knife; a key to home in the purse.
  if (!child) {
    const pouch = makeItem('pouch', { make });
    inv.put(pouch, { at: 'belt' });
    inv.put(makeItem('knife', { quality: q, make }), { at: 'belt' });
    const [lo, hi] = PURSE[p.means];
    inv.d.copper = lo + Math.floor(r() * (hi - lo + 1));
    const key = makeItem('key', { make, name: `key to ${p.homeName ?? `the home of ${p.household.replace(/^the household of /, '')}`}` });
    if (inv.put(key, { at: 'in', parent: pouch.uid })) inv.stow(key);
    if (p.template === 'bandit') banditArms(inv, p, r, make);
    else if (/gladiator/.test(t)) gladiatorArms(inv, t, make);
    else if (LEADS.test(t)) inv.put(makeItem('sword', { quality: q, make }), { at: 'belt' });
    else if (ARMED.test(t)) inv.put(makeItem('spear', { quality: q, make }), { at: 'hand', hand: 'both' });
    // The tools of the trade.
    for (const [re, ids] of TOOLS) {
      if (!re.test(t)) continue;
      for (const id of ids) if (ITEM.has(id)) inv.stow(makeItem(id, { make, qty: id === 'arrows' ? 12 : 1 }));
      break;
    }
    // A mage carries a thing imbued, an archmage two (docs/design/magic.md, Stage M3).
    if (/mage/.test(t)) {
      for (let i = 0, n = /archmage/.test(t) ? 2 : r() < 0.6 ? 1 : 0; i < n; i++) {
        const made = randomImbued(r, 0, { better: /archmage/.test(t) });
        const it = makeItem(made.def, { quality: made.imbued.grade >= 2 ? 'fine' : 'common', make });
        // (No fading counted from the world's start: a mage keeps their things renewed.)
        it.imbued = { ...made.imbued };
        delete it.imbued.until;
        inv.stow(it);
      }
    }
    // Those who do a household's marketing carry a basket.
    if (p.template === 'idle' || (p.template === 'servant' && /cook|maid|scullion|steward|servant|footman/.test(t))) {
      const basket = makeItem('basket', { make });
      if (inv.put(basket, { at: 'hand', hand: 'left' })) inv.stow(basket);
    }
    if (p.means === 'rich') {
      const ring = makeItem(r() < 0.5 ? 'signet_ring' : 'ring', { quality: 'fine', make });
      if (inv.put(ring, { at: 'worn' })) inv.stow(ring);
    }
  }
  // A blade oiled with poison (docs/design/alchemy.md, from play, 17 December 2026): one robber in
  // six, and the cutthroats, assassins and cultists of the underworld more often, the knife the least.
  if (!child && (p.template === 'bandit' || ROGUE_POISON.test(t)) && r() < (p.template === 'bandit' ? 0.16 : 0.5)) {
    const blades = inv.d.items.filter((i) => i.loc?.at !== 'worn' && coatable(i, defOf(i)) === 'blade');
    const blade = blades.find((i) => i.def !== 'knife') ?? blades[0];
    if (blade) blade.coat = { ...POISON_COATS[Math.floor(r() * POISON_COATS.length) % POISON_COATS.length], doses: COAT_BLOWS };
  }
  // One of the small folk (halflings, deep gnomes): all of it made to their size.
  if (smallFolk(templateFolk(CULTURES[p.culture]?.id ?? ''))) for (const it of inv.d.items) makeSmall(it);
  return inv;
}

/**
 * A gladiator's arms (D4: game/below/arena.ts), by their style in their trade ("gladiator (spear)"): a
 * sword and a round shield, a spear, an axe, sword and dagger, or a spear and a net; a helm, greaves
 * or bracers, and a jerkin or a padded coat.
 */
function gladiatorArms(inv: Inventory, t: string, make: string | undefined): void {
  const wear = (id: string) => {
    if (ITEM.has(id)) inv.put(makeItem(id, { quality: 'common', make }), { at: 'worn' });
  };
  const style = /\((.*)\)/.exec(t)?.[1] ?? 'sword';
  if (style === 'sword') {
    inv.put(makeItem('sword', { make }), { at: 'hand', hand: 'right' });
    inv.put(makeItem('round_shield', { make }), { at: 'hand', hand: 'left' });
    wear('helm');
    wear('greaves');
  } else if (style === 'blades') {
    inv.put(makeItem('sword', { make }), { at: 'hand', hand: 'right' });
    inv.put(makeItem('dagger', { make }), { at: 'hand', hand: 'left' });
    wear('bracers');
    wear('leather_jerkin');
  } else {
    inv.put(makeItem(style === 'axe' ? 'axe' : 'spear', { make }), { at: 'hand', hand: 'both' });
    if (style === 'net' && ITEM.has('net')) inv.stow(makeItem('net', { make }));
    wear(style === 'axe' ? 'padded_coat' : 'leather_jerkin');
    wear(style === 'spear' ? 'coif' : 'bracers');
  }
}

/**
 * A robber's arms (worker/bandits.ts): the chief a sword and a jerkin, the rest an axe, a spear, a
 * hatchet or a club of a staff, and one in three a bow; most a padded coat or a jerkin; a hood to
 * hide the face. What they have stolen is in their purse.
 */
function banditArms(inv: Inventory, p: PlacedPerson, r: () => number, make: string | undefined): void {
  const chief = /chief|leader/.test(p.trade);
  const wear = (id: string) => {
    if (ITEM.has(id)) inv.put(makeItem(id, { quality: 'poor', make }), { at: 'worn' });
  };
  if (chief || r() < 0.4) wear('leather_jerkin');
  else if (r() < 0.6) wear('padded_coat');
  if (r() < 0.5) wear('hood');
  const arm = chief ? 'sword' : (['axe', 'spear', 'hatchet', 'staff', 'machete'] as const)[Math.floor(r() * 5) % 5];
  inv.put(makeItem(arm, { quality: 'poor', make }), arm === 'spear' || arm === 'staff' || arm === 'axe' ? { at: 'hand', hand: 'both' } : { at: 'belt' });
  if (!chief && r() < 0.35) {
    const bow = makeItem('short_bow', { quality: 'poor', make });
    if (inv.put(bow, { at: 'worn' })) inv.stow(bow);
    inv.put(makeItem('pack_small', { quality: 'poor', make }), { at: 'back' });
    inv.stow(makeItem('arrows', { make, qty: 8 + Math.floor(r() * 10) }));
  }
  inv.d.copper += Math.floor(r() * (chief ? 120 : 40));
}
