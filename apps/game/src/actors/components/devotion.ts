/**
 * A person's devotion (docs/design/religion.md, R1 and R2): piety in each faith they have kept, the
 * deity they favour, when they last prayed, the gods' recent answers and what those answers still
 * give (`Boon`, below). Neglect wears piety away, a point a day after two days without
 * prayer; boons pass at their time.
 */
import { Component } from '../actor';
import type { Message } from '../../engine/messages';
import './time';
import { DAY } from '../../util';

/** A time-limited help from an answered call: checks of these skills or groups (or all) the better, until a time. */
export interface Boon {
  id: string;
  label: string;
  until: number;
  value: number;
  groups?: string[];
  skills?: string[];
  all?: boolean;
}

/** What a boon gives a check of a skill (of a group). */
export function boonValue(b: Boon, skill: string, group: string | undefined): number {
  if (!b.value) return 0;
  // Intimidation's extra with a steady heart.
  if (b.id === 'dead' && skill === 'intimidation') return 10;
  if (b.all || b.skills?.includes(skill) || (group && b.groups?.includes(group))) return b.value;
  return 0;
}

/** The days of neglect before piety wears, and how fast (a point a day). */
export const NEGLECT_DAYS = 2, NEGLECT_DAY = 1;

export interface DevotionData {
  /** Piety (0 to 100) by faith name. */
  piety: Record<string, number>;
  /** The favoured deity, by faith name. */
  deity: Record<string, string>;
  /** The game day (whole days of game time) of the last prayer that counted, and the time of the last prayer. */
  prayedDay?: number;
  prayedAt?: number;
  /** Holy places prayed at, until when their prayer counts again (once a week each). */
  holy?: Record<string, number>;
  /** When calls were made (for how lately the gods were asked). */
  calls: number[];
  boons: Boon[];
  /** The last day neglect was counted. */
  wornDay?: number;
  /** R3: the day each once-a-day deed was last counted; the holy places reached (a pilgrimage made); the day's offerings and their piety. */
  deedDay?: Record<string, number>;
  pilgrim?: string[];
  offered?: { day: number; piety: number };
  /** R4: the prayers learnt (call ids); the day the clergy last taught; the last holy day kept (game day); a pilgrimage vowed; the last great miracle. */
  prayers?: string[];
  taughtDay?: number;
  feastDay?: number;
  vow?: { site: string; lon: number; lat: number; at: number };
  miracleAt?: number;
  /** R5: where the wanderer's faith is known (settlement id: the faith known there); where they are known to have left a faith (id: the faith left); the faiths left; the days of instruction in another faith, of feigning another's worship, and of preaching. */
  known?: Record<string, string>;
  apostateIn?: Record<string, string>;
  former?: string[];
  instructedDay?: Record<string, number>;
  feignedDay?: number;
  preachedDay?: number;
}

export class Devotion extends Component {
  static readonly key = 'devotion';
  private now = 0;
  constructor(public d: DevotionData) {
    super();
  }

  static empty(): DevotionData {
    return { piety: {}, deity: {}, calls: [], boons: [] };
  }

  pietyIn(faith: string): number {
    return this.d.piety[faith] ?? 0;
  }

  /** Raises or lowers piety in a faith (kept within 0 to 100). */
  addPiety(faith: string, v: number): number {
    const was = this.pietyIn(faith);
    const now = Math.max(0, Math.min(100, Math.round((was + v) * 10) / 10));
    this.d.piety[faith] = now;
    this.touched();
    return now - was;
  }

  deityOf(faith: string): string | undefined {
    return this.d.deity[faith];
  }

  /** Whether a boon of this kind is on. */
  has(id: string, t = this.now): boolean {
    return this.d.boons.some((b) => b.id === id && b.until > t);
  }

  /** What the boons give a check (actors/checks.ts `bodyMods`). */
  mods(skill: string, group: string | undefined): { why: string; value: number }[] {
    const out: { why: string; value: number }[] = [];
    for (const b of this.d.boons) {
      if (b.until <= this.now) continue;
      const v = boonValue(b, skill, group);
      if (v) out.push({ why: b.label.toLowerCase(), value: v });
    }
    return out;
  }

  /** Calls made within the last so many hours. */
  recent(hours: number, t = this.now): number {
    return this.d.calls.filter((c) => c > t - hours * 3600).length;
  }

  setNow(t: number): void {
    this.now = Math.max(this.now, t);
  }

  onMessage(m: Message): boolean {
    if (m.type !== 'time.passed') return false;
    const now = (m as Message<'time.passed'>).payload.now;
    this.now = now;
    const before = this.d.boons.length;
    this.d.boons = this.d.boons.filter((b) => b.until > now);
    if (this.d.calls.length && this.d.calls[0] < now - 7 * DAY) this.d.calls = this.d.calls.filter((c) => c > now - 7 * DAY);
    // Neglect: a point a day in every faith after so many days without prayer.
    const day = Math.floor(now / DAY);
    if (this.d.wornDay === undefined) this.d.wornDay = day;
    if (day > this.d.wornDay) {
      // (Only the days past the grace after the last prayer.)
      const from = Math.max(this.d.wornDay, this.d.prayedAt === undefined ? this.d.wornDay : Math.floor(this.d.prayedAt / DAY) + NEGLECT_DAYS);
      if (day > from) for (const f of Object.keys(this.d.piety)) this.d.piety[f] = Math.max(0, this.d.piety[f] - NEGLECT_DAY * (day - from));
      this.d.wornDay = day;
    }
    if (this.d.boons.length !== before) this.touched();
    return false;
  }

  toJSON(): DevotionData {
    return JSON.parse(JSON.stringify(this.d));
  }

  static fromJSON(d: DevotionData): Devotion {
    return new Devotion({ ...Devotion.empty(), ...(d ?? {}) });
  }
}
