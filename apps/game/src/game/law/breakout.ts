/**
 * Rescue (docs/design/justice.md, J5): someone from the wanderer's life comes to break them out.
 * Shut in a cell or the lockup for long enough, word of it goes home; the one of their people who
 * thinks best of them (a parent, a brother or sister, a love, an old friend or master), if they think
 * well enough of them, may set out. Word takes its days to reach them and they take theirs on the
 * road (by how far their town is: worker/ties.ts placed them); they come at the evening round as
 * visitors, having paid the night turnkey to leave the gate unlocked after midnight. The wanderer may
 * go with it, or send them home. Gone with, the gate is open in the small hours, and the rescuer waits
 * beyond the walls; it is an escape like any other (J4).
 *
 * Part of the prison (game/law/prison.ts), whose data it keeps (`PrisonData.rescue`). Proposed
 * numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { distKm } from '@worldforge/core/gen/grid';
import { isLost, isLove, tieKey } from '../../actors/creation/hooks';
import type { Tie } from '../../actors/components/history';
import { Inventory } from '../../actors/items/inventory';
import { makeItem } from '../../actors/items/item';
import { Mood } from '../../actors/components/index';
import type { CourtView } from './court';
import type { Prison } from './prison';
import type { PlaySession } from '../session';

/** Who may come, and how much it is in them to (their regard counted so much). */
const WILL: Record<string, number> = { parent: 1.2, sibling: 1.1, love: 1.3, friend: 0.9, master: 0.7, contact: 0.5 };
/** Below this regard for the wanderer no one comes. */
export const RESCUE_REGARD = 25;
/** Terms shorter than this are waited out at home. */
export const RESCUE_MIN_DAYS = 6;
/** The chance they come, by regard: (regard - RESCUE_FROM) / RESCUE_SPAN, between RESCUE_LEAST and RESCUE_MOST. */
export const RESCUE_FROM = 15, RESCUE_SPAN = 70, RESCUE_LEAST = 0.15, RESCUE_MOST = 0.8;
/** Word goes home at so many km a day (after a day); the rescuer rides so many km a day. */
export const WORD_KMD = 60, RIDE_KMD = 35;
/** The hour they come (the evening round), and the hour the gate is left unlocked. */
export const VISIT_HOUR = 18, OPEN_HOUR = 2;

/** One of the wanderer's people coming to break them out (saved with the prison's data). */
export interface RescueData {
  key: string;
  name: string;
  given: string;
  /** Who they are to the wanderer ("your sister"), and where from. */
  who: string;
  from: string;
  female: boolean;
  /** When they come; what came of it. */
  at: number;
  state: 'coming' | 'here' | 'tonight' | 'done';
}

export class Breakout {
  constructor(private readonly prison: Prison, private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /**
   * Shut in (a cell or the lockup): whether anyone will come, and when (once a term). Nothing if the
   * term is short, the condemned's, or there is no one who thinks well enough of them.
   */
  plan(): void {
    const d = this.prison.d, g = this.g;
    if (!d || d.rescue || d.rescueAsked || d.condemned || (d.kind !== 'cell' && d.kind !== 'lockup')) return;
    d.rescueAsked = true;
    if (d.until - g.time < RESCUE_MIN_DAYS * 86400) return;
    const ops = this.s.people.opinions, life = this.s.life, [lon, lat] = this.s.travel.party();
    let best: { t: Tie; score: number; regard: number } | null = null;
    for (const t of life.ties()) {
      if (t.alive === false || isLost(t)) continue;
      const will = WILL[isLove(t) ? 'love' : t.kind];
      if (!will || !life.people.has(tieKey(t))) continue;
      const regard = ops.of(tieKey(t), g.time);
      if (regard < RESCUE_REGARD) continue;
      if (!best || regard * will > best.score) best = { t, score: regard * will, regard };
    }
    if (!best) return;
    const rnd = mulberry32(hashString(`${this.s.o.gameId}#rescue#${d.place.id}#${Math.floor(d.until)}`));
    const chance = Math.max(RESCUE_LEAST, Math.min(RESCUE_MOST, (best.regard - RESCUE_FROM) / RESCUE_SPAN));
    if (rnd() >= chance) return;
    const p = life.people.get(tieKey(best.t))!;
    const km = distKm(lon, lat, p.lon, p.lat);
    const days = 1 + km / WORD_KMD + km / RIDE_KMD;
    // At the evening round of the day they get there.
    const day = Math.floor((g.time + days * 86400) / 86400);
    let at = day * 86400 + VISIT_HOUR * 3600;
    if (at < g.time + days * 86400) at += 86400;
    if (at > d.until - 86400) return;
    const female = best.t.who?.female ?? false;
    d.rescue = { key: p.key, name: p.name, given: p.given, who: whoTo(best.t, female), from: p.siteName, female, at, state: 'coming' };
  }

  /** Each hour of the prison's day: come at the evening round. Returns whether they came now. */
  hour(h: number): boolean {
    const d = this.prison.d, r = d?.rescue;
    if (!d || !r || r.state !== 'coming' || d.loose || h * 3600 < r.at) return false;
    r.state = 'here';
    const he = r.female ? 'she' : 'he';
    this.prison.tell([
      `At the evening round the turnkey lets a visitor in to see you: ${r.given}, ${r.who}, come all the way from ${r.from}.`,
      `"I heard what became of you," ${he} says low through the ${d.kind === 'cell' && !d.inPit ? 'bars' : 'door'}. "I have paid the night turnkey: after midnight, your ${d.kind === 'cell' ? 'cell' : 'door'} will not be locked. I will wait for you beyond the walls. Will you come?"`,
    ]);
    this.s.host.court?.();
    return true;
  }

  /** What the dialog offers while they are here. */
  ways(): CourtView['options'] {
    const r = this.prison.d?.rescue;
    if (r?.state !== 'here') return [];
    return [
      { id: 'go', label: `Go with ${r.given}'s plan`, why: null },
      { id: 'stay', label: `Send ${r.given} home: you will serve your time`, why: null },
    ];
  }

  /** Gone with: to the small hours, the door left unlocked; something to go with. */
  go(): void {
    const d = this.prison.d!, r = d.rescue!, g = this.g, inv = this.s.player?.get(Inventory);
    r.state = 'tonight';
    this.s.people.opinions.add(r.key, r.name, 'came to break me out of gaol', 10, g.time, 90);
    const brought = !!inv && !inv.d.items.some((it) => it.def === 'knife');
    if (brought) {
      inv!.stow(makeItem('knife'));
      this.s.player?.changed();
    }
    const hour = Math.floor(g.time / 3600) % 24;
    this.prison.wait((OPEN_HOUR - hour + 24) % 24 || 24);
    if (this.prison.d !== d) return;
    for (const [x, y] of [...d.doors]) this.prison.unlock(x, y, false);
    this.prison.tell([`${brought ? `${r.given} slipped you a knife before ${r.female ? 'she' : 'he'} went. ` : ''}In the small hours there is the scrape of a key, and footsteps going away: the ${d.kind === 'cell' ? 'cell' : 'door'} is unlocked. Go now, quietly, before the morning round.`]);
  }

  /** Sent home: a few coins left, and the visit remembered. */
  stay(): void {
    const d = this.prison.d!, r = d.rescue!, g = this.g, inv = this.s.player?.get(Inventory);
    r.state = 'done';
    this.s.people.opinions.add(r.key, r.name, 'came to see me in gaol', 5, g.time, 90);
    if (inv) {
      inv.d.copper += 10;
      this.s.player?.changed();
    }
    this.prison.tell([`${r.given} argues, then goes, leaving you a loaf and a few coins: ten copper. "Then I will be waiting at home," ${r.female ? 'she' : 'he'} says.`]);
  }

  /** Out with their help (an escape: game/law/prison.ts, `escaped`): the rescuer beyond the walls, and their parting. */
  parting(): string {
    const r = this.prison.d?.rescue;
    if (r?.state !== 'tonight') return '';
    r.state = 'done';
    this.s.player?.get(Mood)?.add({ id: 'rescued', text: `Broken out of gaol by ${r.given}`, value: 10, until: this.g.time + 5 * 86400 });
    this.s.people.opinions.add(r.key, r.name, 'got me out of gaol', 10, this.g.time, 365);
    return ` ${r.given} is waiting in the dark beyond the walls, as ${r.female ? 'she' : 'he'} said. You go a little way together before you part: ${r.given} back to ${r.from}, and you wherever you must.`;
  }

  /** Taken back to the cell, or moved: a rescue under way comes to nothing. */
  spoilt(): void {
    const r = this.prison.d?.rescue;
    if (r && r.state === 'tonight') r.state = 'done';
  }
}

/** What a tie is to the wanderer, in words. */
function whoTo(t: Tie, female: boolean): string {
  if (t.kind === 'parent') return female ? 'your mother' : 'your father';
  if (t.kind === 'sibling') return female ? 'your sister' : 'your brother';
  if (isLove(t)) return 'whom you love';
  if (t.kind === 'master') return 'your old master';
  if (t.kind === 'contact') return 'an old friend from your past';
  return 'your old friend';
}
