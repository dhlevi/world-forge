/** Traits, senses and luck. */
import { Component } from '../actor';
import { dayGrown, FELT, FULL_DAY, GROWS, mostGrown, type Grows } from '../data/growth';
import { SENSES, TRAITS, type Attribute, type SenseId, type TraitId } from '../data/traits';

// ---- Traits, senses and luck ---------------------------------------------------------------------

export interface TraitsData {
  traits: Record<TraitId, number>;
  senses: Record<SenseId, number>;
  /** The luck gauge (0 to 100) and the level it drifts back to. */
  luck: number;
  luckRest: number;
  /** How far use has moved them from where the person began (actors/data/growth.ts), what of it has been told, and the use of the day so far. */
  grown?: Partial<Record<Grows, number>>;
  told?: Partial<Record<Grows, number>>;
  use?: { day: number; by: Partial<Record<Grows, number>> };
}

export class Traits extends Component {
  static readonly key = 'traits';
  constructor(public d: TraitsData) {
    super();
  }
  /** Raised or lowered for a time by magic (Stage M13: Enhance Ability, Enlarge/Reduce; set by game/magic/magic.ts, not saved). */
  boost: Partial<Record<string, number>> = {};
  /** A trait or sense. */
  get(a: Attribute): number {
    const base = ((this.d.traits as Record<string, number>)[a] ?? (this.d.senses as Record<string, number>)[a] ?? 10) + (this.d.grown?.[a as Grows] ?? 0);
    const b = this.boost[a];
    return b ? Math.max(1, Math.min(20, base + b)) : base;
  }
  /** How far use has raised or lowered it. */
  grown(a: Attribute): number {
    return this.d.grown?.[a as Grows] ?? 0;
  }
  /** So much use of a trait today: hours of labour, or practice. */
  used(a: Attribute, n: number): void {
    if (!(GROWS as readonly string[]).includes(a) || n <= 0) return;
    const u = (this.d.use ??= { day: -1, by: {} });
    u.by[a as Grows] = (u.by[a as Grows] ?? 0) + n;
  }
  /** The days gone by reckoned up. What is felt of it. */
  days(today: number, o: { age: number; fed: boolean; wasting: boolean }): { trait: Grows; up: boolean }[] {
    const u = (this.d.use ??= { day: today, by: {} }), out: { trait: Grows; up: boolean }[] = [];
    if (u.day < 0) u.day = today;
    const n = today - u.day;
    if (n <= 0) return out;
    for (const a of GROWS) {
      const use = (u.by[a] ?? 0) / n / FULL_DAY[a], most = mostGrown(o.age, this.d.traits[a]);
      let g = this.grown(a);
      for (let k = 0; k < Math.min(n, 400); k++) g = dayGrown(g, use, most, { fed: o.fed, wasting: o.wasting, body: a !== 'intelligence' });
      if (Math.abs(g) < 0.001 && !this.d.grown?.[a]) continue;
      (this.d.grown ??= {})[a] = Math.round(g * 1e4) / 1e4;
      const told = this.d.told?.[a] ?? 0;
      if (Math.abs(g - told) < FELT) continue;
      (this.d.told ??= {})[a] = Math.round(g * 100) / 100;
      out.push({ trait: a, up: g > told });
    }
    this.d.use = { day: today, by: {} };
    return out;
  }
  /** The mean of several traits and senses. */
  mean(as: Attribute[]): number {
    return as.length ? as.reduce((s, a) => s + this.get(a), 0) / as.length : 10;
  }
  toJSON(): TraitsData {
    return { traits: { ...this.d.traits }, senses: { ...this.d.senses }, luck: this.d.luck, luckRest: this.d.luckRest, ...(this.d.grown ? { grown: { ...this.d.grown } } : {}), ...(this.d.told ? { told: { ...this.d.told } } : {}), ...(this.d.use ? { use: { day: this.d.use.day, by: { ...this.d.use.by } } } : {}) };
  }
  static fromJSON(d: TraitsData): Traits {
    return new Traits(d);
  }
  static average(): TraitsData {
    return {
      traits: Object.fromEntries(TRAITS.map((t) => [t, 10])) as Record<TraitId, number>,
      senses: Object.fromEntries(SENSES.map((s) => [s, 10])) as Record<SenseId, number>,
      luck: 50,
      luckRest: 50,
    };
  }
}
