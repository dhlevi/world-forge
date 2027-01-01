/**
 * The wanderer's own conscience (docs/design/values.md): what the character, and not the player, makes of what they do. It never stops anything. It
 * says so, once, and it weighs on the mood for a day or two; and each time it weighs less, because doing a thing is how one gets used to it. Doing
 * better mends it, more slowly. What their faith makes of it is another matter (game/faith/devotion.ts), and what others do is another again.
 */
import { History, Identity, Mood } from '../../actors/components';
import type { Deed } from '../../rules/devotion';
import * as V from '../../rules/values';
import { DAY } from '../../util';
import type { PlaySession } from '../session';

export interface ConscienceData {
  v: V.Values;
  temper: V.Temper;
  /** Those it no longer minds, and has said so. */
  quiet: V.Seen[];
}
/** Deeds that a faith's tenets have a word on, besides. */
const JUDGED = new Set<V.Seen>(['theft', 'cruelty', 'burning', 'extortion', 'betrayal']);

export class Conscience {
  private d: ConscienceData | null = null;
  private felt = new Map<V.Seen, number>();

  constructor(private readonly s: PlaySession) {}

  /** As it is now; at first, as the life before has made it. */
  get now(): ConscienceData {
    return (this.d ??= this.born());
  }
  private born(): ConscienceData {
    const a = this.s.player, h = a?.get(History)?.d, temper = h?.conscience ?? 'usual', by = V.TEMPERS.find((t) => t.id === temper)!.by, v = { ...V.OWN };
    for (const k of ['honesty', 'mercy', 'law', 'loyalty'] as const) v[k] += by;
    if (!a?.get(Identity)?.d.faith) v.faith = -10;
    for (const id of Object.keys(h?.ranks ?? {})) for (const [k, x] of Object.entries(V.BY_LIFE[id] ?? {}) as [V.Value, number][]) v[k] += x;
    for (const k of V.VALUES) v[k] = Math.max(-100, Math.min(100, v[k]));
    return { v, temper, quiet: [] };
  }

  /** The wanderer has done something. */
  did(what: V.Seen, k = 1): void {
    const s = this.s, d = this.now, t = s.game.time;
    if (!V.ON_IT.has(what)) return;
    if (JUDGED.has(what)) s.devotion.deed(what as Deed);
    // (A house emptied is one theft.)
    if (t - (this.felt.get(what) ?? -1e9) < 6 * 3600) return;
    this.felt.set(what, t);
    const f = V.feeling(d.v, what, k).v;
    this.says(what, f);
    for (const [id, by] of V.movedBy(what, k)) d.v[id] = Math.max(-80, Math.min(90, d.v[id] + by * (by > 0 ? 1 : 1.6)));
  }
  private says(what: V.Seen, f: number): void {
    const s = this.s, d = this.now, P = V.PANG, mood = s.player?.get(Mood);
    if (d.temper === 'none') return;
    if (f >= V.GLAD) {
      mood?.add({ id: 'good-deed', text: 'Did right by somebody', value: Math.min(3, Math.round(f / 2)), until: s.game.time + DAY });
      d.quiet = [];
    } else if (f <= P.faint) {
      const says = V.SAYS[what] ?? V.SAYS_ELSE;
      s.game.say(says[f <= P.sore ? 0 : f <= P.plain ? 1 : 2]);
      mood?.add({ id: 'conscience', text: f <= P.sore ? 'Ashamed of yourself' : 'Something on your conscience', value: -Math.min(P.most, Math.max(1, Math.round(-f / 2))), until: s.game.time + P.days * DAY });
    } else if (V.feeling(V.OWN, what).v <= P.faint && !d.quiet.includes(what)) {
      d.quiet.push(what);
      s.game.say(V.SAYS_NOTHING);
    } else return;
    s.player?.changed();
  }

  words(): string[] {
    return V.conscienceWords(this.now.v);
  }
  get heard(): boolean {
    return this.now.temper !== 'none';
  }
  /** Listened to, or not: it goes on changing all the same. */
  hear(on: boolean): void {
    this.now.temper = on ? 'usual' : 'none';
    if (!on) {
      const m = this.s.player?.get(Mood);
      if (m) m.moodlets = m.moodlets.filter((x) => x.id !== 'conscience');
    }
  }

  export(): ConscienceData | undefined {
    return this.d ? (JSON.parse(JSON.stringify(this.d)) as ConscienceData) : undefined;
  }
  import(d: ConscienceData | undefined): void {
    this.d = d ? (JSON.parse(JSON.stringify(d)) as ConscienceData) : null;
    this.felt.clear();
  }
}
