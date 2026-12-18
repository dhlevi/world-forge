/**
 * Reputation (docs/design/reputation.md, stage R1): how well known the wanderer (or a disguise of
 * theirs) is, by type (Warrior, Hero, Criminal, Villainy, Trader, Academic), in each city, region,
 * kingdom and the world, 0 (unknown) to 100 (legendary). A deed seen counts in full in its city, half
 * in its region, a quarter in its kingdom and a tenth in the world; a gain shrinks as a reputation
 * grows; each fades back toward nothing (by half in 120 days in a city, two years in the world).
 *
 * Pure: the session part (game/law/reputation.ts) says where a deed is done and who saw it.
 */
export const REP_TYPES = ['warrior', 'hero', 'criminal', 'villainy', 'trader', 'academic', 'mage'] as const;
export type RepType = (typeof REP_TYPES)[number];
export type RepLevel = 'city' | 'region' | 'realm' | 'global';
export const REP_LEVELS: RepLevel[] = ['city', 'region', 'realm', 'global'];

/** Words for each type, as a reputation "as a ..." and as a name. */
export const REP_WORDS: Record<RepType, { as: string; name: string }> = {
  warrior: { as: 'as a fighter', name: 'Warrior' },
  hero: { as: 'as a friend to the folk', name: 'Hero' },
  criminal: { as: 'as a rogue', name: 'Criminal' },
  villainy: { as: 'as a villain', name: 'Villainy' },
  trader: { as: 'as a trader', name: 'Trader' },
  academic: { as: 'as a scholar', name: 'Academic' },
  mage: { as: 'as a mage', name: 'Mage' },
};
/** How much of a deed counts at each level. */
export const SHARE: Record<RepLevel, number> = { city: 1, region: 0.5, realm: 0.25, global: 0.1 };
/** Days to fade by half, at each level. */
export const HALF_D: Record<RepLevel, number> = { city: 120, region: 240, realm: 365, global: 730 };
/** How much of each level's reputation is known in a place (the best of them counts). */
export const KNOWN: Record<RepLevel, number> = { city: 1, region: 0.9, realm: 0.8, global: 0.7 };
/** Days the word of a deed takes to reach each circle beyond the first. */
export const TRAVEL_D: Record<RepLevel, number> = { city: 0, region: 2, realm: 7, global: 21 };

/** Word of a deed on its way to a wider circle. */
interface Pending {
  persona: string;
  type: RepType;
  level: RepLevel;
  id: string;
  name: string;
  gain: number;
  at: number;
}

/** The wanderer's own name (a disguise's is its id). */
export const SELF = 'self';

/** Where a deed is done: its city, region and kingdom (each as far as known). */
export interface RepScope {
  city?: { id: string; name: string };
  region?: { id: string; name: string };
  realm?: { id: string; name: string };
}

/** One place's reputation for one persona: its name, the values by type, and when they were last brought up to date (game seconds). */
interface Entry {
  name: string;
  v: Partial<Record<RepType, number>>;
  t: number;
}

export interface ReputationData {
  /** By persona, then by "<level>:<id>" ("global:world" for the world). */
  who: Record<string, Record<string, Entry>>;
  /** The disguise worn, and where each persona has been seen through (game/law/outfits.ts). */
  disguise?: { wearing?: { outfit: string; quality: number }; burnt?: Record<string, string[]> };
  /** Word of deeds on its way to the wider circles. */
  pending?: Pending[];
  /** Deeds told of lately (game/law/reputation.ts): what people talk of. */
  told?: Told[];
}

/** A deed told of: by whom it was done (the persona), what, where and when, and how big. */
export interface Told {
  persona: string;
  what: string;
  city?: string;
  cityName?: string;
  region?: string;
  t: number;
  size: number;
  type: RepType;
}

/** The words for a reputation's size. */
export function repWord(v: number): string | null {
  return v >= 95 ? 'legendary' : v >= 80 ? 'famed' : v >= 60 ? 'renowned' : v >= 40 ? 'well known' : v >= 20 ? 'known' : v >= 5 ? 'heard of' : null;
}

/** How much a deed counts for the number who saw it (none: nothing). */
export function seenFactor(witnesses: number): number {
  return witnesses <= 0 ? 0 : Math.min(1.5, 0.5 + 0.25 * witnesses);
}

/** A gain added to a reputation: it shrinks as the reputation grows. */
export function grow(cur: number, gain: number): number {
  return Math.max(0, Math.min(100, cur + gain * (1 - cur / 100)));
}

export class Reputation {
  private who = new Map<string, Map<string, Entry>>();

  private key(level: RepLevel, id: string): string {
    return `${level}:${id}`;
  }

  /** The keys a scope reaches, with each one's level and name. */
  private reach(scope: RepScope): { level: RepLevel; id: string; name: string }[] {
    const out: { level: RepLevel; id: string; name: string }[] = [];
    if (scope.city) out.push({ level: 'city', ...scope.city });
    if (scope.region) out.push({ level: 'region', ...scope.region });
    if (scope.realm) out.push({ level: 'realm', ...scope.realm });
    out.push({ level: 'global', id: 'world', name: 'the world' });
    return out;
  }

  /** An entry brought up to date (faded to now). */
  private entry(persona: string, level: RepLevel, id: string, name: string, t: number, make: boolean): Entry | null {
    let m = this.who.get(persona);
    if (!m) {
      if (!make) return null;
      m = new Map();
      this.who.set(persona, m);
    }
    const k = this.key(level, id);
    let e = m.get(k);
    if (!e) {
      if (!make) return null;
      e = { name, v: {}, t };
      m.set(k, e);
    }
    if (t > e.t) {
      const f = Math.pow(0.5, (t - e.t) / (HALF_D[level] * 86400));
      for (const ty of REP_TYPES) if (e.v[ty]) e.v[ty] = e.v[ty]! * f;
      e.t = t;
    }
    return e;
  }

  /** A deed of a type and size, seen by so many, where it was done. Returns whether it counted. */
  deed(persona: string, type: RepType, size: number, witnesses: number, scope: RepScope, t: number): boolean {
    const f = seenFactor(witnesses);
    if (!f || size <= 0) return false;
    this.settle(t);
    // Known at once where it was done; the word takes its time to reach the wider circles (rumour:
    // from review, 10 December 2026).
    this.reach(scope).forEach((r, i) => {
      const gain = size * f * SHARE[r.level];
      if (i === 0) {
        const e = this.entry(persona, r.level, r.id, r.name, t, true)!;
        e.v[type] = grow(e.v[type] ?? 0, gain);
      } else this.pending.push({ persona, type, level: r.level, id: r.id, name: r.name, gain, at: t + TRAVEL_D[r.level] * 86400 });
    });
    return true;
  }

  /** Word of deeds on its way to the wider circles: what reaches each, and when. */
  private pending: Pending[] = [];

  /** The word that has arrived by now is known there (faded from when it arrived). */
  private settle(t: number): void {
    if (!this.pending.length) return;
    const left: Pending[] = [];
    for (const p of this.pending) {
      if (p.at > t) {
        left.push(p);
        continue;
      }
      const e = this.entry(p.persona, p.level, p.id, p.name, t, true)!;
      e.v[p.type] = grow(e.v[p.type] ?? 0, p.gain * Math.pow(0.5, (t - p.at) / (HALF_D[p.level] * 86400)));
    }
    this.pending = left;
  }

  /** Word still on its way, for a persona (for the journal): how many deeds, and the soonest to arrive. */
  onTheWay(persona: string): number {
    return this.pending.filter((p) => p.persona === persona).length;
  }

  /** A persona's reputation of a type at one level of a place (0 if unknown there). */
  at(persona: string, type: RepType, level: RepLevel, id: string, t: number): number {
    this.settle(t);
    return this.entry(persona, level, id, '', t, false)?.v[type] ?? 0;
  }

  /** How well known a persona is for a type in a place: the best of its levels, each as far as it carries. */
  known(persona: string, type: RepType, scope: RepScope, t: number): number {
    let best = 0;
    for (const r of this.reach(scope)) best = Math.max(best, this.at(persona, type, r.level, r.id, t) * KNOWN[r.level]);
    return best;
  }

  /** Every type as known in a place. */
  knownAll(persona: string, scope: RepScope, t: number): Record<RepType, number> {
    return Object.fromEntries(REP_TYPES.map((ty) => [ty, this.known(persona, ty, scope, t)])) as Record<RepType, number>;
  }

  /**
   * A disguise seen through in a place (stage R2): its reputation there (that city, region, kingdom
   * and the world) joins the wanderer's own.
   */
  merge(from: string, into: string, scope: RepScope, t: number): void {
    this.settle(t);
    // The word of its deeds still on the way there goes as the wanderer's.
    const ids = new Set(this.reach(scope).map((r) => `${r.level}:${r.id}`));
    for (const p of this.pending) if (p.persona === from && ids.has(`${p.level}:${p.id}`)) p.persona = into;
    for (const r of this.reach(scope)) {
      const a = this.entry(from, r.level, r.id, r.name, t, false);
      if (!a) continue;
      const b = this.entry(into, r.level, r.id, r.name, t, true)!;
      for (const ty of REP_TYPES) if (a.v[ty]) b.v[ty] = grow(b.v[ty] ?? 0, a.v[ty]!);
    }
  }

  /** A persona's reputation everywhere it is known, faded to now: by level, place and type (those of 1 or more). */
  list(persona: string, t: number): { level: RepLevel; id: string; name: string; v: Partial<Record<RepType, number>> }[] {
    const out: { level: RepLevel; id: string; name: string; v: Partial<Record<RepType, number>> }[] = [];
    this.settle(t);
    for (const k of [...(this.who.get(persona)?.keys() ?? [])]) {
      const [level, ...rest] = k.split(':') as [RepLevel, ...string[]];
      const id = rest.join(':');
      const e = this.entry(persona, level, id, '', t, false)!;
      const v: Partial<Record<RepType, number>> = {};
      for (const ty of REP_TYPES) if ((e.v[ty] ?? 0) >= 1) v[ty] = e.v[ty];
      if (Object.keys(v).length) out.push({ level, id, name: e.name, v });
    }
    return out.sort((a, b) => REP_LEVELS.indexOf(b.level) - REP_LEVELS.indexOf(a.level) || a.name.localeCompare(b.name));
  }

  export(): ReputationData {
    const who: ReputationData['who'] = {};
    for (const [p, m] of this.who) who[p] = Object.fromEntries([...m].map(([k, e]) => [k, { name: e.name, v: { ...e.v }, t: e.t }]));
    return { who, ...(this.pending.length ? { pending: this.pending.map((p) => ({ ...p })) } : {}) };
  }

  import(d: ReputationData | undefined): void {
    this.who = new Map(Object.entries(d?.who ?? {}).map(([p, m]) => [p, new Map(Object.entries(m).map(([k, e]) => [k, { name: e.name, v: { ...e.v }, t: e.t }]))]));
    this.pending = (d?.pending ?? []).filter((p) => p && typeof p.at === 'number' && typeof p.gain === 'number').map((p) => ({ ...p }));
  }
}
