/**
 * What each person the wanderer has met thinks of them (docs/design/npcs.md, Reputation: Personal
 * opinion; Stage 1 step 4): an opinion from −100 to +100, the sum of its causes ("spoke civilly",
 * "jostled me", "woke me"), each fading toward nothing at its own pace (a half-life in days), so
 * that every opinion drifts back to neutral in time. Kept for the people met, and saved.
 *
 * Standing with cities, regions, nations and factions comes with the second pass (Stage 3).
 */

/** A cause of an opinion: why, by how much, when, and how fast it fades. */
export interface Cause {
  why: string;
  value: number;
  /** Game seconds. */
  t: number;
  /** Days for it to fade by half. */
  half: number;
}

export interface OpinionData {
  /** Their name (for the save's sake, and the journal later). */
  name: string;
  /** When they first met the wanderer (game seconds). */
  met: number;
  /** Known of, not met: they think of the wanderer (struck by them, or saw them do wrong) but have not been introduced. */
  unmet?: boolean;
  causes: Cause[];
  /** What they have told the wanderer of themselves (from play, 27 November 2026): name, trade, traits, family, history, opinions. */
  told?: Told[];
}

/** The things a person keeps to themselves until asked, and willing to tell. */
export type Told = 'name' | 'trade' | 'traits' | 'family' | 'history' | 'opinions';

/**
 * What frightens a person of the wanderer, and for how long (game seconds; from play, 29 November
 * 2026): attacked or robbed by them, seeing them kill or strike someone, hearing a killing close by.
 * While afraid, a person keeps away: home, or out of the bubble (world/population.ts, afraid), and
 * backs off if the wanderer comes near (world/strife.ts). Read from the causes of their opinion,
 * so it outlasts the bubble and is saved.
 */
export const FEAR: readonly [string, number][] = [
  ['attacked me', 12 * 3600], ['robbed me', 12 * 3600], ['saw you commit murder', 12 * 3600],
  ['saw you commit assault', 3 * 3600], ['heard a killing', 2 * 3600],
];

/** A cause smaller than this is let go. */
const FADED = 0.25;

export class Opinions {
  private d = new Map<string, OpinionData>();
  /** Causes left out of the opinion for now, kept all the same (attraction, where the game is set to leave it out: game/town/attraction.ts). */
  muted: (why: string) => boolean = () => false;

  /**
   * Whom the wanderer is taken for (docs/design/reputation.md, R2): 'self', or a disguise's persona.
   * What people think of a disguise, and whether they have met it, is kept apart from what they
   * think of the wanderer (under "<id>~<persona>") until it is seen through (`merge`). What they have
   * told the wanderer of themselves is the wanderer's to know, whatever they wore.
   */
  who: () => string = () => 'self';
  private key(id: string, who = this.who()): string {
    return who === 'self' ? id : `${id}~${who}`;
  }

  /** Whether the wanderer (as they are taken for now, or as `who`) has met them. */
  knows(id: string, who?: string): boolean {
    const o = this.d.get(this.key(id, who));
    return !!o && !o.unmet;
  }

  get size(): number {
    return this.d.size;
  }

  /** Marks a first meeting (nothing more if they have met). */
  meet(id: string, name: string, t: number): void {
    const k = this.key(id), o = this.d.get(k);
    if (!o) this.d.set(k, { name, met: t, causes: [] });
    else if (o.unmet) {
      o.unmet = undefined;
      o.met = t;
    }
  }

  /** All who are remembered (as the wanderer's own self: not what a disguise is thought of), and the name of one. */
  ids(): string[] {
    return [...this.d.keys()].filter((k) => !k.includes('~'));
  }
  nameOf(id: string): string {
    return this.d.get(id)?.name ?? '';
  }
  /** One known by another id from now (settled in another town: game/war/aftermath.ts), of the same mind, whomever the wanderer was taken for. */
  rename(was: string, id: string): void {
    for (const [k, o] of [...this.d]) if (k === was || k.startsWith(`${was}~`)) {
      this.d.delete(k);
      this.d.set(id + k.slice(was.length), o);
    }
  }

  /** Whether they have told the wanderer a thing of themselves. */
  has(id: string, what: Told): boolean {
    return !!this.d.get(id)?.told?.includes(what);
  }

  /** They tell the wanderer things of themselves (meeting them if not met). Returns what was new. */
  learn(id: string, name: string, what: Told[], t: number): Told[] {
    this.meet(id, name, t);
    // (Kept with the wanderer's own record of them, met or not.)
    if (!this.d.has(id)) this.d.set(id, { name, met: t, unmet: true, causes: [] });
    const o = this.d.get(id)!;
    const fresh = what.filter((w) => !o.told?.includes(w));
    if (fresh.length) o.told = [...(o.told ?? []), ...fresh];
    return fresh;
  }

  /** Adds a cause (meeting them if not met; `meet` false: they think of the wanderer without having met). */
  add(id: string, name: string, why: string, value: number, t: number, half = 7, meet = true): void {
    const k = this.key(id);
    if (meet) this.meet(id, name, t);
    else if (!this.d.has(k)) this.d.set(k, { name, met: t, unmet: true, causes: [] });
    this.d.get(k)!.causes.push({ why, value, t, half });
  }

  /**
   * Forgets the ill they think of the wanderer since a time (a spell of the mind: game/magic/spell-effects.ts,
   * Stage M9): the causes against them since then are let go. Returns how many.
   */
  forget(id: string, since: number): number {
    const o = this.d.get(this.key(id));
    if (!o) return 0;
    const before = o.causes.length;
    o.causes = o.causes.filter((c) => c.value >= 0 || c.t < since);
    return before - o.causes.length;
  }

  /** Forgets the wanderer altogether (Stage M15: Unwrite Memory): as if they had never met. Returns whether there was anything to forget. */
  unmeet(id: string): boolean {
    return this.d.delete(this.key(id));
  }

  /** Lets go of every cause of one kind (a charm's warmth, when it ends: game/magic/cantrips.ts). Returns how many. */
  drop(id: string, why: string): number {
    const o = this.d.get(this.key(id));
    if (!o) return 0;
    const before = o.causes.length;
    o.causes = o.causes.filter((c) => c.why !== why);
    return before - o.causes.length;
  }

  /** The opinion now: the causes, each faded by its age (−100 to +100; 0 for strangers). */
  of(id: string, t: number): number {
    const o = this.d.get(this.key(id));
    if (!o) return 0;
    let v = 0;
    for (const c of o.causes) if (!this.muted(c.why)) v += c.value * Math.pow(0.5, Math.max(0, t - c.t) / (c.half * 86400));
    return Math.max(-100, Math.min(100, v));
  }

  /** The causes still felt, strongest first, with their weight now. */
  causes(id: string, t: number): { why: string; value: number }[] {
    const o = this.d.get(this.key(id));
    if (!o) return [];
    return o.causes.filter((c) => !this.muted(c.why)).map((c) => ({ why: c.why, value: c.value * Math.pow(0.5, Math.max(0, t - c.t) / (c.half * 86400)) }))
      .filter((c) => Math.abs(c.value) >= FADED).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  }

  /** A disguise seen through by these people: what they thought of it, and their meeting with it, become the wanderer's own. */
  merge(ids: Iterable<string>, persona: string): void {
    for (const id of ids) {
      const k = this.key(id, persona), o = this.d.get(k);
      if (!o) continue;
      const own = this.d.get(id);
      if (!own) this.d.set(id, { name: o.name, met: o.met, ...(o.unmet ? { unmet: true } : {}), causes: [...o.causes] });
      else {
        own.causes.push(...o.causes);
        if (own.unmet && !o.unmet) {
          own.unmet = undefined;
          own.met = o.met;
        }
      }
      this.d.delete(k);
    }
  }

  /** Times a cause was given within a while (seconds), e.g. how often they were jostled lately. */
  recent(id: string, why: string, t: number, within: number): number {
    return this.d.get(this.key(id))?.causes.filter((c) => c.why === why && t - c.t <= within).length ?? 0;
  }

  /** Lets faded causes go (the meeting is remembered). */
  prune(t: number): void {
    for (const o of this.d.values()) o.causes = o.causes.filter((c) => Math.abs(c.value * Math.pow(0.5, Math.max(0, t - c.t) / (c.half * 86400))) >= FADED);
  }

  export(): Record<string, OpinionData> {
    const out: Record<string, OpinionData> = {};
    for (const [k, o] of this.d) out[k] = { name: o.name, met: o.met, ...(o.unmet ? { unmet: true } : {}), causes: o.causes.map((c) => ({ ...c })), ...(o.told?.length ? { told: [...o.told] } : {}) };
    return out;
  }

  import(data: Record<string, OpinionData> | undefined): void {
    this.d.clear();
    for (const [k, o] of Object.entries(data ?? {})) {
      if (!o || typeof o.name !== 'string' || typeof o.met !== 'number' || !Array.isArray(o.causes)) continue;
      const told = Array.isArray(o.told) ? o.told.filter((x): x is Told => ['name', 'trade', 'traits', 'family', 'history', 'opinions'].includes(x)) : [];
      this.d.set(k, { name: o.name, met: o.met, ...(o.unmet ? { unmet: true } : {}), ...(told.length ? { told } : {}), causes: o.causes.filter((c) => c && typeof c.value === 'number' && typeof c.t === 'number').map((c) => ({ why: String(c.why), value: c.value, t: c.t, half: typeof c.half === 'number' && c.half > 0 ? c.half : 7 })) });
    }
  }
}

/** An opinion in words. */
export function opinionWords(v: number): string {
  if (v >= 40) return 'warmly disposed toward you';
  if (v >= 12) return 'well disposed toward you';
  if (v > -12) return 'indifferent toward you';
  if (v > -40) return 'cool toward you';
  return 'hostile toward you';
}
