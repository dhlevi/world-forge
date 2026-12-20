/**
 * The arrest and the court (docs/design/justice.md, J1): what follows a yield to the watch, as the
 * wanderer goes through it rather than reads of it. Where the law is harsh a wanderer the court
 * would hang may be cut down where they kneel; otherwise they are taken, and see who holds them and
 * the charges (go quietly, break free, fight on); led to the court, the minutes passing; before the
 * magistrate, the charges and the sentence (a fine paid, or refused by breaking free or fighting);
 * the brand there; the days in the cells, the stocks after them and the condemned cell are the
 * prison's (game/law/prison.ts, J2).
 *
 * The dialog is the session host's (`SessionHost.court`: screens/court.ts). Without one (the
 * tests), the wanderer goes quietly and pays what they can.
 */
import { Body } from '../../actors/components/index';
import { check, DC } from '../../actors/checks';
import { Inventory } from '../../actors/items/inventory';
import { careFor } from '../../rules/treatment';
import { callName, isWatch } from '../../world/folk-fight';
import { Law, type Sentence } from '../../world/law';
import type { Resident } from '../../world/population';
import type { SitePlace } from '../../worker/protocol';
import { cap, chebXY, kmBetween } from '../../util';
import { moneyWords } from '../quests/words';
import type { PlaySession } from '../session';

/** The share of a harsh law's chance to cut down a yielded wanderer it would hang (per point of harshness over 0.9), and the most. */
export const CUT_DOWN_PER = 0.8, CUT_DOWN_MOST = 0.6;
/** Breaking free: Athletics against this, harder for each other of the watch near. */
export const BREAK_DC = DC.routine, BREAK_PER_WATCH = 10;
/** The walk to the court: metres a second, and the minutes waiting on the magistrate (the least, and up to so many more). */
export const WALK_MS = 1.2, WAIT_MIN = 10, WAIT_MORE = 20;
/** The watch's rough care of a bleeding prisoner on the way, and the gaoler's in the cells (0 to 1). */
export const ROUGH_CARE = 0.3;
/** The places a court sits in, in order of choice. */
const COURT_ROLES = ['townhall', 'keep', 'prison', 'barracks', 'hall'];

/** Where the arrest stands, for the dialog. */
export type CourtStage = 'taken' | 'court' | 'cell' | 'cart' | 'done';

export interface CourtView {
  stage: CourtStage;
  /** Who holds the wanderer (taken), or the magistrate's court (court). */
  title: string;
  /** What is told: the arrest, the charges, the sentence, what came of it. */
  lines: string[];
  /** The charges, in words. */
  charges: string;
  /** The fine, and what the purse holds (copper). */
  fine: number;
  purse: number;
  /** What can be done now, each with why not (null: it can). */
  options: { id: CourtChoice; label: string; why: string | null }[];
}

export type CourtChoice = 'quietly' | 'break' | 'fight' | 'pay' | 'hear' | 'dawn' | 'hour' | 'day' | 'week' | 'all' | 'ride' | 'sleep' | 'slip' | 'arrive' | 'search' | 'bribe' | 'talk' | 'turnkey' | 'dig' | 'mate' | 'tunnel' | 'go' | 'stay' | 'close';

export class Court {
  /** The arrest under way (null: none). */
  private case: { by: Resident; place: { id: string; name: string }; harsh: number; stage: CourtStage; lines: string[]; sentence: Sentence | null; court: string } | null = null;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** Whether an arrest is under way (the dialog is open or wanted). */
  get busy(): boolean {
    return !!this.case && this.case.stage !== 'done';
  }

  /**
   * Yielded to the watch, where the law is harsh and the court would hang the wanderer anyway:
   * whether they are cut down where they kneel (and the watch about set on them to kill).
   */
  cutDown(by: Resident, place: { id: string; name: string }, harsh: number): boolean {
    const sen = this.s.law.sentence(place.id, harsh);
    if (!sen.hang) return false;
    const chance = Math.min(CUT_DOWN_MOST, Math.max(0, (harsh - 0.9) * CUT_DOWN_PER));
    if (this.g.dice.random() >= chance) return false;
    const g = this.g;
    this.s.state.yielded = false;
    for (const r of [by, ...this.s.people.everyone()]) {
      if (r !== by && !(isWatch(r) && r.fight?.foe === 'player')) continue;
      this.s.strife.start(r, 'kill', 'player', g.time);
    }
    g.say(`"No court for the likes of you," ${callName(by, this.s.people.opinions)} says, and raises a blade. They mean to kill you where you kneel!`, undefined, 'hurt');
    this.s.host.attacked?.('The watch mean to kill you!');
    return true;
  }

  /** Taken by the watch (game/law/justice.ts, `arrest`): the arrest's dialog, or (no host) going quietly. */
  taken(by: Resident, place: { id: string; name: string }, harsh: number): void {
    const sen = this.s.law.sentence(place.id, harsh);
    const name = cap(callName(by, this.s.people.opinions));
    this.case = { by, place, harsh, stage: 'taken', sentence: null, court: '', lines: [] };
    this.tell([`${name} takes you by the arm. You are under arrest${sen.for ? `, for ${sen.for}` : ''}.`]);
    // A wound that bleeds is bound up roughly, so that the prisoner lives to stand trial.
    const a = this.s.player, h = this.s.health();
    if (a && h && h.bleeding() > 20) {
      const done = careFor(a, this.g.time, ROUGH_CARE).done;
      if (done.length) this.tell(['They bind up your bleeding roughly, so that you live to stand trial.'], false);
    }
    this.open();
  }

  /** The cells taken to, once the sentence is given (game/law/prison.ts): resolved when there (the tests wait on it). */
  settled: Promise<void> = Promise.resolve();

  /** What the dialog shows now (null: nothing under way): the arrest and the court, else the cell. */
  view(): CourtView | null {
    const c = this.case;
    if (!c) return this.s.prison.view();
    const inv = this.s.player?.get(Inventory), sen = c.sentence ?? this.s.law.sentence(c.place.id, c.harsh);
    const options: CourtView['options'] = [];
    // Fallen or senseless, or too hurt to stand: no breaking free nor fighting.
    const h = this.s.health(), caps = h?.capacities();
    const unfit = !h ? null : h.senseless(caps) || (caps?.moving ?? 1) < 0.3 ? 'You are in no state to.' : null;
    if (c.stage === 'taken') {
      options.push({ id: 'quietly', label: 'Go quietly to the magistrate', why: null });
      options.push({ id: 'break', label: `Break free and run (Athletics: ${this.watchNear(c.by)} of the watch about)`, why: unfit });
      options.push({ id: 'fight', label: 'Fight on', why: unfit });
    } else if (c.stage === 'court') {
      const fineOnly = sen.fine > 0 && !sen.days && !sen.stocks && !sen.brand && !sen.hang;
      if (fineOnly) options.push({ id: 'pay', label: `Pay the fine (${moneyWords(sen.fine)})`, why: null });
      else if (sen.for) options.push({ id: 'hear', label: sen.hang ? 'Hear your sentence' : 'Accept the sentence', why: null });
      else options.push({ id: 'close', label: 'Go', why: null });
      if (sen.for) {
        options.push({ id: 'break', label: `Break free and run (Athletics: ${this.watchNear(c.by)} of the watch about)`, why: unfit });
        options.push({ id: 'fight', label: 'Fight your way out', why: unfit });
      }
    } else options.push({ id: 'close', label: 'Go', why: null });
    return {
      stage: c.stage,
      title: c.stage === 'taken' ? `Under arrest in ${c.place.name}` : `The magistrate of ${c.place.name}`,
      lines: [...c.lines],
      charges: sen.for,
      fine: sen.fine,
      purse: inv?.money() ?? 0,
      options,
    };
  }

  /** A choice in the dialog. Returns whether the dialog closes. */
  choose(id: CourtChoice): boolean {
    const c = this.case;
    if (!c) {
      // In the cells (game/law/prison.ts): waiting, or looking about the cell (the dialog closes).
      if (id === 'close') {
        this.s.prison.dismiss();
        return true;
      }
      this.s.prison.choose(id);
      return !this.s.prison.view() || !!this.s.state.dead;
    }
    switch (id) {
      case 'quietly': this.toCourt(); break;
      case 'break': this.breakFree(); break;
      case 'fight': this.fightOn(); break;
      case 'pay': case 'hear': this.carryOut(); break;
      case 'close': this.case = null; this.g.refresh(); return true;
      default: break;
    }
    return !this.view() || !!this.s.state.dead;
  }

  private open(): void {
    if (this.s.host.court) this.s.host.court();
    else this.headless();
  }

  /** No dialog (the tests): the wanderer goes quietly and takes the sentence. */
  private headless(): void {
    for (let i = 0; i < 4 && this.case && this.case.stage !== 'done'; i++) {
      const v = this.view();
      if (!v) return;
      this.choose(v.options[0].id);
    }
    this.case = null;
  }

  /** The watch within a few tiles of the one who holds the wanderer (besides them). */
  private watchNear(by: Resident): number {
    let n = 0;
    for (const r of this.s.people.everyone()) if (r !== by && r.present && isWatch(r) && r.z === this.g.z && chebXY(r.x, r.y, this.g.px, this.g.py) <= 3) n++;
    return n;
  }

  /** Where the court sits: the town's hall, keep, prison or barracks nearest (null: none known; the magistrate comes to them). */
  private courtPlace(): SitePlace | null {
    const site = this.s.settlementSite() ?? this.s.hereSite();
    if (!site) return null;
    const [lon, lat] = this.s.travel.party();
    for (const role of COURT_ROLES) {
      const ps = site.places.filter((p) => p.role === role && p.z === undefined);
      if (!ps.length) continue;
      return ps.reduce((b, p) => (kmBetween(lon, lat, p.lon, p.lat) < kmBetween(lon, lat, b.lon, b.lat) ? p : b));
    }
    return null;
  }

  /** Led to the court: the walk's minutes pass (held: the bubble waits), and the wanderer stands at its door. */
  private toCourt(): void {
    const c = this.case!, g = this.g;
    const where = this.courtPlace();
    const [lon, lat] = this.s.travel.party();
    const metres = where ? kmBetween(lon, lat, where.lon, where.lat) * 1000 : 0;
    const wait = (WAIT_MIN + g.dice.random() * WAIT_MORE) * 60;
    this.s.justice.held = true;
    try {
      this.s.advance(metres / WALK_MS + wait);
    } finally {
      this.s.justice.held = false;
    }
    if (where && this.s.state.mode === 'local') this.s.toLocalAt(where.lon, where.lat);
    c.court = where ? where.name : `the street, where the magistrate comes to hear it`;
    c.stage = 'court';
    c.sentence = this.s.law.sentence(c.place.id, c.harsh);
    const sen = c.sentence;
    this.tell([where ? `You are led through the streets to ${where.name}, and kept waiting until the magistrate will see you.` : 'You are held where you were taken until the magistrate comes.']);
    if (!sen.for) {
      this.tell([`Before the magistrate of ${c.place.name}, there is nothing on the record against you: you are let go.`], false);
      c.stage = 'done';
      return;
    }
    this.tell([`You are brought before the magistrate of ${c.place.name}, charged with ${sen.for}.`, `The sentence: ${this.sentenceWords(sen)}.`], false);
  }

  /** The sentence in words. */
  sentenceWords(sen: Sentence): string {
    if (sen.hang) return 'to hang at dawn';
    const parts: string[] = [];
    const purse = this.s.player?.get(Inventory)?.money() ?? 0;
    if (sen.fine) {
      const paid = Law.pay(sen.fine, purse);
      parts.push(`a fine of ${moneyWords(sen.fine)}${paid.days ? ` (you have ${moneyWords(purse)}: ${paid.days} day${paid.days === 1 ? '' : 's'} in the cells for the rest)` : ''}`);
    }
    if (sen.days) parts.push(`${sen.days} day${sen.days === 1 ? '' : 's'} in the cells, on bread and water`);
    if (sen.stocks) parts.push('a day in the stocks');
    if (sen.brand) parts.push("the brand on the hand, a thief's mark");
    return parts.join(', ') || 'nothing';
  }

  /** Breaking free of the watch: Athletics, harder for each of them about; failing, beaten and held all the same. */
  private breakFree(): void {
    const c = this.case!, g = this.g, a = this.s.player;
    if (!a) return;
    const near = this.watchNear(c.by);
    const r = check(a, 'athletics', { difficulty: BREAK_DC + BREAK_PER_WATCH * near, now: g.time });
    this.s.law.crime(c.place, 'resisting', 'the watch', 1, g.time);
    if (r.ok) {
      // Free, and the watch after them.
      this.s.state.yielded = false;
      for (const w of [c.by, ...this.s.people.everyone()]) if (w === c.by || (isWatch(w) && w.present && chebXY(w.x, w.y, g.px, g.py) <= 12)) this.s.strife.start(w, 'arrest', 'player', g.time);
      this.tell([`You twist out of ${callName(c.by, this.s.people.opinions)}'s grip and run! (Athletics: ${r.grade})`]);
      c.stage = 'done';
      this.done();
      return;
    }
    this.s.health()?.hurt({ kind: 'bruise', sev: 2 + g.dice.random() * 3, cause: 'a beating by the watch', now: g.time });
    this.tell([`You try to break free, and are beaten down for it (Athletics: ${r.grade}). Resisting arrest is added to the charges.`], false);
    if (c.stage === 'court') {
      c.sentence = this.s.law.sentence(c.place.id, c.harsh);
      this.tell([`The sentence now: ${this.sentenceWords(c.sentence)}.`], false);
    }
  }

  /** Fighting on: the yield is over, and the watch set on them. */
  private fightOn(): void {
    const c = this.case!, g = this.g;
    this.s.state.yielded = false;
    this.s.law.crime(c.place, 'resisting', 'the watch', 1, g.time);
    for (const w of [c.by, ...this.s.people.everyone()]) if (w === c.by || (isWatch(w) && w.present && chebXY(w.x, w.y, g.px, g.py) <= 12)) this.s.strife.start(w, 'arrest', 'player', g.time);
    this.tell(['You tear free and turn on them!']);
    c.stage = 'done';
    this.done();
  }

  /** The sentence carried out: the fine and the brand here; the days in the cells (and the stocks), or the condemned cell, in the prison (game/law/prison.ts). */
  private carryOut(): void {
    const c = this.case!, g = this.g, p = this.s.player, inv = p?.get(Inventory), h = this.s.health();
    const sen = c.sentence ?? this.s.law.sentence(c.place.id, c.harsh);
    if (!p || !inv) return;
    const deserted = this.s.law.charged(c.place.id, 'desertion');
    if (sen.hang) {
      this.tell(['You are found guilty, and sentenced to hang at dawn.']);
      this.case = null;
      this.settled = this.s.prison.commit({ place: c.place, days: 0, stocks: false, deserted, condemned: true, charge: sen.for });
      return;
    }
    const lines: string[] = [];
    let days = sen.days;
    if (sen.fine) {
      const paid = Law.pay(sen.fine, inv.money());
      inv.pay(paid.paid);
      days += paid.days;
      lines.push(paid.days ? `You are fined ${moneyWords(sen.fine)}, and can pay only ${moneyWords(paid.paid)}: ${paid.days} more day${paid.days === 1 ? '' : 's'} in the cells.` : `You pay the fine of ${moneyWords(sen.fine)}.`);
      p.changed();
    }
    if (sen.brand) {
      lines.push("You are branded on the hand, a thief's mark for all to see.");
      h?.hurt({ kind: 'burn', sev: 3, part: 'hand.r', cause: 'the branding iron', now: g.time });
      p.get(Body)?.d.wounds.push({ part: 'hand', kind: 'burn', severity: 3, scar: `a thief's brand on the hand, from ${c.place.name}` });
    }
    if (days || sen.stocks) {
      if (sen.stocks) lines.push('You are to stand a day in the stocks when your time is done, to be jeered at and pelted with filth.');
      lines.push(`You are taken to the cells${days ? ` for ${days} day${days === 1 ? '' : 's'}` : ''}.`);
      this.tell(lines);
      this.case = null;
      this.settled = this.s.prison.commit({ place: c.place, days, stocks: sen.stocks, deserted, condemned: false, charge: sen.for });
      return;
    }
    this.s.law.served(c.place.id);
    if (deserted) this.s.desertion.clear('sentence');
    lines.push('You are let go, and told to mind yourself.');
    this.tell(lines);
    c.stage = 'done';
    this.done();
  }

  /** The arrest over: the log has the gist, the map is drawn again. */
  private done(): void {
    this.g.refresh();
  }

  /** What the dialog tells, said in the log too (so that it can be read again there). */
  private tell(lines: string[], fresh = true): void {
    const c = this.case;
    if (!c) return;
    if (fresh) c.lines = [];
    for (const l of lines) {
      c.lines.push(l);
      this.g.say(l);
    }
  }
}
