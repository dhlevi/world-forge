/**
 * What the wanderer knows of alchemy's ingredients, and the toxicity their body bears
 * (docs/design/alchemy.md, Stage A1; rules/alchemy.ts, game/alchemy/alchemy.ts).
 */
import { Component } from '../actor';

export interface AlchemyData {
  /** The effects known of each ingredient, by its id (effect ids, in the order the ingredient has them). */
  known: Record<string, string[]>;
  /**
   * How each effect known was learnt (Stage A4d), by ingredient and effect: seen (Herbalism or
   * Alchemy as it was looked over), tasted, brewed, cast (a spell cast over it), taught, read.
   */
  how?: Record<string, Record<string, KnownHow>>;
  /** Toxicity borne (0 to 100), and when it was last reckoned (game seconds). */
  tox: number;
  toxAt: number;
  /** Drunkenness (0 to 100; Stage A2), as last reckoned (the session keeps it up to date each turn). */
  drunk?: number;
  /** Brews made, to make again (Stage A2): the ingredients (ids), the base, and the potion's name. */
  brews?: { ins: { id: string; dried?: boolean }[]; base: 'water' | 'spirits' | 'oil'; name: string }[];
  /** Dependence on each habit-forming substance (0 to 100; 'alcohol' for now), when it was last taken (game seconds), and the withdrawal now felt (0 none to 3 severe), as last reckoned. */
  dep?: Record<string, number>;
  usedAt?: Record<string, number>;
  withdrawal?: Record<string, number>;
}

/** How an effect of an ingredient came to be known (Stage A4d). */
export type KnownHow = 'seen' | 'tasted' | 'brewed' | 'cast' | 'taught' | 'read';

/** The habit-forming substances: what the craving is called, and the thing craved (alcohol for now; drugs to come). */
export const SUBSTANCES: Record<string, { crave: string; thing: string; want: string }> = {
  alcohol: { crave: 'Craving a drink', thing: 'drink', want: 'a drink' },
  // The thirst of a vampire (Stage V1: game/magic/vampirism.ts).
  blood: { crave: 'Craving blood', thing: 'blood', want: 'blood' },
};

/** The stages of dependence (0 to 100): cravings from 15, withdrawal from 50, severe withdrawal from 80. */
export const DEPENDENCE = { craving: 15, dependent: 50, addicted: 80 } as const;

/** How dependent, in a word (or none). */
export function dependenceWord(d: number): '' | 'a taste for it' | 'dependent' | 'addicted' {
  return d >= DEPENDENCE.addicted ? 'addicted' : d >= DEPENDENCE.dependent ? 'dependent' : d >= DEPENDENCE.craving ? 'a taste for it' : '';
}

/**
 * The withdrawal felt (0 to 3) at a dependence, so many hours since the substance was last taken. It
 * comes on sooner the deeper the dependence (sixteen hours at the least, eight when addicted); the
 * worst only half a day after it begins, and then only when addicted.
 */
export function withdrawalAt(dep: number, hours: number): 0 | 1 | 2 | 3 {
  if (dep < DEPENDENCE.craving) return 0;
  const onset = 16 - 8 * Math.min(1, dep / 100);
  if (hours < onset) return 0;
  if (dep >= DEPENDENCE.addicted && hours >= onset + 12) return 3;
  return dep >= DEPENDENCE.dependent ? 2 : 1;
}

/** The skill modifiers of withdrawal: the shakes for the hands and body; a short temper for the rest. */
export const WITHDRAWAL_MODS: Record<number, { physical: number; other: number; mood: number }> = {
  1: { physical: 0, other: 0, mood: -3 },
  2: { physical: -5, other: -2, mood: -6 },
  3: { physical: -12, other: -6, mood: -10 },
};

/** The stages of drunkenness (Stage A2): tipsy, drunk, very drunk, senseless. */
export const DRUNK = { tipsy: 20, drunk: 45, very: 70, senseless: 90 } as const;

/** How drunk, in a word (or none, sober). */
export function drunkWord(d: number): '' | 'tipsy' | 'drunk' | 'very drunk' | 'senseless' {
  return d >= DRUNK.senseless ? 'senseless' : d >= DRUNK.very ? 'very drunk' : d >= DRUNK.drunk ? 'drunk' : d >= DRUNK.tipsy ? 'tipsy' : '';
}

export class Alchemy extends Component {
  static readonly key = 'alchemy';
  constructor(public d: AlchemyData) {
    super();
  }

  static empty(): AlchemyData {
    return { known: {}, tox: 0, toxAt: 0 };
  }

  /** How an effect of an ingredient came to be known (seen, for what was known before this was kept). */
  howOf(id: string, effect: string): KnownHow {
    return this.d.how?.[id]?.[effect] ?? 'seen';
  }

  /** The effects known of an ingredient. */
  knownOf(id: string): string[] {
    return this.d.known[id] ?? [];
  }

  /** Learns effects of an ingredient (kept in the ingredient's own order), and how (Stage A4d). Returns those newly learnt. */
  learn(id: string, effects: string[], order: string[], how: KnownHow = 'seen'): string[] {
    const was = new Set(this.knownOf(id));
    const fresh = effects.filter((e) => !was.has(e));
    if (!fresh.length) return [];
    const all = new Set([...was, ...fresh]);
    this.d.known[id] = order.filter((e) => all.has(e));
    const h = ((this.d.how ??= {})[id] ??= {});
    for (const e of fresh) h[e] = how;
    this.touched();
    return fresh;
  }

  /** Dependence on a substance (0 to 100). */
  dependence(sub = 'alcohol'): number {
    return this.d.dep?.[sub] ?? 0;
  }

  /** The worst withdrawal now felt, and of what (as last reckoned). */
  withdrawn(): { sub: string; level: number } | null {
    let best: { sub: string; level: number } | null = null;
    for (const [sub, level] of Object.entries(this.d.withdrawal ?? {})) if (level > 0 && (!best || level > best.level)) best = { sub, level };
    return best;
  }

  /** How drunk now (as last reckoned). */
  drunk(): number {
    return this.d.drunk ?? 0;
  }

  toJSON(): AlchemyData {
    return JSON.parse(JSON.stringify(this.d));
  }

  static fromJSON(d: AlchemyData): Alchemy {
    return new Alchemy({ ...Alchemy.empty(), ...(d ?? {}) });
  }
}
