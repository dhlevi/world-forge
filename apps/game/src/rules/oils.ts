/**
 * Oils and thrown things (docs/design/alchemy.md, Stage A3): the rules. The play is game/alchemy/oils.ts.
 *
 * - **Coating:** an oil's harmful effects go on an edged weapon (three wounding blows) or on a
 *   stack of up to ten arrows, bolts or throwing blades (one hit each).
 * - **What it does in a body** (any body: the wanderer's, a person's, a beast's): its poison by its
 *   type; the sickening effect a little gut poison, numbing a paralysing venom, raving a little
 *   nerve poison, sleep a drowsing (a little paralysis), blistering a burn. A thrown flask's kind
 *   effects work too (mending, staunching, drawing poison, cleansing).
 * - **Bursts:** a fire-pot's flames about where it breaks, and a black powder grenade's blast, by
 *   the distance from its heart.
 * - **Making:** black powder, the fire-pot and the grenade, with what each wants.
 *
 * The strengths are the game's own, proposed numbers, to tune in play.
 */
import type { Health, PoisonType, WoundKind } from '../actors/health';
import type { ItemDef } from '../actors/items/defs';
import type { CoatData, Item, PotionData } from '../actors/items/item';
import { ALCH_EFFECT } from './alchemy';

/** Wounding blows a coat on a blade lasts, and the most of a stack of missiles one oil coats. */
export const COAT_BLOWS = 3;

/** Missiles that can take a coat: shot ones, and thrown blades. */
const MISSILES = new Set(['arrows', 'bolts']);

/** Whether a thing can take a coat: an edged weapon, or a stack of arrows, bolts or throwing blades. */
export function coatable(it: Item, d: ItemDef): 'blade' | 'missiles' | null {
  if (MISSILES.has(it.def)) return 'missiles';
  if (d.throw && d.throw.kind !== 'bruise' && d.stack) return 'missiles';
  const m = d.melee;
  // An edge or a point (a staff's blunt end does not hold a coat).
  if (m && ((m.cut ?? 0) > 0 || (m.thrust ?? 0) > (m.bash ?? 0))) return 'blade';
  if (d.throw && d.throw.kind !== 'bruise') return 'blade';
  return null;
}

/** The harmful effects of an oil, which go on a weapon (the kind ones are rubbed on instead). */
export const harmOf = (p: PotionData): { id: string; str: number }[] => p.effects.filter((e) => ALCH_EFFECT.get(e.id)?.ill);
/** The kind effects of an oil, rubbed on the skin. */
export const kindOf = (p: PotionData): { id: string; str: number }[] => p.effects.filter((e) => !ALCH_EFFECT.get(e.id)?.ill);

/** A coat made from an oil, for a blade (three blows) or for missiles (one hit each). */
export function coatFrom(p: PotionData, on: 'blade' | 'missiles'): CoatData {
  const harm = harmOf(p);
  return { name: p.name.replace(/^(weak |strong |potent )?oil of /, ''), effects: harm, ...(p.poison ? { poison: p.poison } : {}), doses: on === 'blade' ? COAT_BLOWS : 1 };
}

/** Whether a thing carries poison, as the law sees it: a potion or oil whose harm is poison, or a coat of one. */
export const poisonous = (it: Item): boolean => !!(it.potion?.effects.some((e) => e.id === 'toxin') || it.coat?.effects.some((e) => e.id === 'toxin'));

/** How much of each effect's strength a delivery gives (a blade's wound, a flask's splash) is the caller's `share`. */
const DOSE = { toxin: 0.08, sicken: 0.04, numb: 0.12, sleep: 0.06, madness: 0.03 } as const;

/**
 * Effects delivered into a body at a share of their strength (a coated blow, a thrown flask).
 * Returns the words of what takes hold (empty: nothing did). Kind effects (a flask of mending
 * thrown at a friend) work as they do drunk, on the body alone.
 */
export function deliver(h: Health, effects: { id: string; str: number }[], poison: PoisonType | undefined, share: number, now: number): string[] {
  const out: string[] = [];
  const dose = (type: PoisonType, amount: number, word: string) => {
    if (h.poison(type, amount) > 0) out.push(word);
  };
  for (const e of effects) {
    const s = e.str * share;
    if (s <= 0.05) continue;
    switch (e.id) {
      case 'toxin': dose(poison ?? 'blood', s * DOSE.toxin, poison === 'nerve' ? 'nerve poison' : poison === 'gut' ? 'gut poison' : poison === 'paralysing' ? 'a paralysing venom' : 'blood poison'); break;
      case 'sicken': dose('gut', s * DOSE.sicken, 'a sickness of the gut'); break;
      case 'numb': dose('paralysing', s * DOSE.numb, 'a numbing that stills the limbs'); break;
      case 'sleep': dose('paralysing', s * DOSE.sleep, 'a drowsing'); break;
      case 'madness': dose('nerve', s * DOSE.madness, 'a raving'); break;
      case 'blister':
        if (h.hurt({ kind: 'burn', sev: s * 1.2, cause: 'a blistering oil', now }).length) out.push('a blistering burn');
        break;
      case 'mend': {
        const w = h.d.wounds.filter((x) => !x.ruin).sort((a, b) => b.sev - a.sev)[0];
        if (w) {
          w.sev = Math.max(0, w.sev - s * 3);
          h.d.wounds = h.d.wounds.filter((x) => x.sev > 0.2 || x.ruin);
          out.push('a wound eased');
        }
        break;
      }
      case 'staunch': {
        const open = h.d.wounds.filter((w) => ['cut', 'stab', 'bite'].includes(w.kind) && !w.ruin);
        for (const w of open) w.bandaged = Math.max(w.bandaged ?? 0, Math.min(1, s * 0.4));
        if (open.length) out.push('the bleeding slowed');
        break;
      }
      case 'antidote':
        h.drawPoison(s * 0.1);
        out.push('poison drawn');
        break;
      case 'cleanse':
        for (const w of h.d.wounds) if (w.infection) w.infection = Math.max(0, w.infection * (1 - 0.15 * s));
        break;
    }
  }
  return out;
}

// ---- Bursts -----------------------------------------------------------------------------------------

/** A fire-pot's flames: how far about it they spread, how long they burn, the burn at the burst and each second in them. */
export const FIRE_POT = { radius: 1, seconds: 20, burst: 5, perSecond: 0.6 } as const;

/** A grenade's blast: how far it reaches, how loud it is (a noise's loudness), and how far beasts flee it. */
export const GRENADE = { radius: 2, loud: 120, scares: 20 } as const;

/** The wounds of a grenade's blast at a distance from its heart (0 to its radius): blast, sherds, and fire close in. */
export function blastAt(d: number): { kind: WoundKind; sev: number; cause: string }[] {
  const k = d <= 0 ? 1 : d === 1 ? 0.55 : d === 2 ? 0.25 : 0;
  if (!k) return [];
  return [
    { kind: 'bruise', sev: 12 * k, cause: 'the blast of a grenade' },
    { kind: 'cut', sev: 8 * k, cause: 'the sherds of a grenade' },
    ...(d <= 1 ? [{ kind: 'burn' as WoundKind, sev: 4 * k, cause: 'the flash of a grenade' }] : []),
  ];
}

// ---- Making ------------------------------------------------------------------------------------------

/** What goes into one of the things made in the brewing window: an item def, or an ingredient id. */
export interface MakeIn {
  def?: string;
  /** What it must be made of (a silver ring). */
  stuff?: string;
  ing?: string;
  name: string;
}

/** A thing made in the brewing window (Stage A3): what goes in, the tool, the Alchemy it takes, the time, and what a fumble does. */
export interface MakeDef {
  id: string;
  name: string;
  makes: string;
  ins: MakeIn[];
  mortar: boolean;
  difficulty: number;
  minutes: number;
  /** On a fumble: the burn and where, and the words. */
  flare?: { sev: number; region: 'head' | 'hands'; text: string };
  /** What it is, if it is a brew (Stage L1: the wolfsbane draught). */
  potion?: PotionData;
}

/** The wolfsbane draught's name (docs/design/magic.md, Stage L1): drunk, it may cure the curse of the beast, and it is a poison. */
export const WOLFSBANE_DRAUGHT = 'wolfsbane draught';

export const MAKES: MakeDef[] = [
  {
    id: 'black_powder', name: 'Black powder', makes: 'black_powder', mortar: true, difficulty: 50, minutes: 30,
    ins: [{ ing: 'min:saltpetre', name: 'saltpetre' }, { ing: 'min:sulphur', name: 'sulphur' }, { def: 'charcoal', name: 'charcoal' }],
    flare: { sev: 4, region: 'head', text: 'A spark from the pestle catches the powder: it flares up in your face.' },
  },
  {
    id: 'fire_pot', name: 'Fire-pot', makes: 'fire_pot', mortar: false, difficulty: 15, minutes: 10,
    ins: [{ def: 'clay_pot', name: 'a small clay pot' }, { def: 'lamp_oil', name: 'a flask of lamp oil' }, { def: 'cloth', name: 'cloth for a rag' }],
  },
  {
    id: 'grenade', name: 'Black powder grenade', makes: 'grenade', mortar: false, difficulty: 35, minutes: 20,
    ins: [{ def: 'clay_pot', name: 'a small clay pot' }, { def: 'black_powder', name: 'a pouch of black powder' }, { def: 'cord', name: 'cord for a fuse' }],
    flare: { sev: 3, region: 'hands', text: 'The powder spills and catches on the lamp: it flares over your hands.' },
  },
];
// The wolfsbane draught (Stage L1): wolfsbane steeped in spirits, with silver filed into it. A cure, perhaps, and a poison surely.
MAKES.push({
  id: 'wolfsbane_draught', name: 'Wolfsbane draught', makes: 'brew', mortar: true, difficulty: 65, minutes: 120,
  ins: [{ ing: 'plant:wolfsbane', name: 'wolfsbane' }, { def: 'spirits', name: 'a flask of spirits' }, { def: 'ring', stuff: 'silver', name: 'a silver ring to file into it' }, { def: 'vial', name: 'a vial' }],
  flare: { sev: 2, region: 'hands', text: 'The wolfsbane juice gets into a cut on your hand: your fingers go numb and burn.' },
  potion: { name: WOLFSBANE_DRAUGHT, plural: 'wolfsbane draughts', base: 'spirits', effects: [{ id: 'toxin', str: 4 }], poison: 'nerve', tox: 40, drink: 1, value: 200 },
});
export const MAKE = new Map(MAKES.map((m) => [m.id, m]));
