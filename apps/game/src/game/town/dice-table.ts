/**
 * A table of Three Bones (rules/dice.ts) in a tavern's back room or a gaming den (backlog N5;
 * docs/design/npcs.md, The seedier side), played round by round on its own screen (screens/dice.ts).
 *
 * A round: each player puts in the stake and throws under the cup. The wanderer sees their own
 * throw and may:
 * - **hold** on it, or **raise** (the stake again; the others call or fold by their hands and their
 *   nerve), or **fold** (losing what is in);
 * - **trust to luck** once a round: the weakest die thrown again, the luck gauge tilting it
 *   (rules/dice.ts, `luckyRethrow`), at a cost to luck;
 * - **palm a die** once a round (Sleight of hand, against how sharp the table is): unseen, the die
 *   is set as wanted; half-seen, the table grows suspicious; seen, the wanderer is caught cheating,
 *   loses the pot and is thrown out (and barred, and in a low den perhaps beaten).
 * One holding a strong hand may raise in turn: the wanderer calls or folds. Then the hands are
 * shown, and the best takes the pot.
 *
 * **Cheats at the table:** a player may cheat (more in a low den). The wanderer may see it (Sleight
 * of hand: one who knows the tricks sees them, and a sharp eye helps), and **call them out**: the
 * house throws the cheat out, and the pot is the wanderer's. Now and then the wanderer thinks they
 * see a cheat that is not there; calling out an honest player ends in a quarrel.
 *
 * **Credit:** a gaming den lends a player short of the stake (game/town/vice.ts, a debt to the house).
 * **The watch** may come in, round by round (game/town/vice.ts, raids).
 *
 * Each round takes five minutes. Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { givenName } from '@worldforge/core/lore/names';
import { check, DC } from '../../actors/checks';
import { Mood, moneyText, Traits } from '../../actors/components/index';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { bestFace, compareHands, handOf, luckyRethrow, strength, throwDice, weakestDie, type Hand, type Throw } from '../../rules/dice';
import type { SiteInfo, SitePlace } from '../../worker/protocol';
import type { PlaySession } from '../session';
import { LUCK_SPENT } from './vice';

export interface Seat {
  name: string;
  female: boolean;
  /** Nerve (calls and raises), how sharp they watch, and how ready to cheat (0 to 1). */
  bold: number;
  sharp: number;
  cheat: number;
  purse: number;
  throw: Throw;
  folded: boolean;
  /** Cheated this round (their throw bettered by a palmed die). */
  cheated: boolean;
}

export type Phase = 'stake' | 'throw' | 'answer' | 'show' | 'over';

/** What can be done at the table now. */
export type TableMove = 'hold' | 'raise' | 'fold' | 'luck' | 'palm' | 'call-out' | 'call' | 'next' | 'leave';

/** The key for each move (screens/dice.ts). */
export const MOVE_KEYS: Record<TableMove, string> = { hold: 'h', raise: 'r', luck: 'l', palm: 'p', 'call-out': 'c', call: 'a', fold: 'f', next: 'n', leave: 'Esc' };

/** A round's minutes, and the most players beside the wanderer. */
const ROUND_S = 5 * 60, SEATS = 3;

export class DiceTable {
  phase: Phase = 'stake';
  seats: Seat[] = [];
  stake = 0;
  pot = 0;
  /** What the wanderer has in this round. */
  inPot = 0;
  mine: Throw = [1, 1, 1];
  luckUsed = false;
  palmed = false;
  /** How suspicious the table is of the wanderer (0 to 100). */
  suspicion = 0;
  /** A player the wanderer saw cheat (by seat), and whether it was really so. */
  seen: { seat: number; real: boolean } | null = null;
  /** A player who raised in turn. */
  raiser: number | null = null;
  /** What has been said at the table, the latest last. */
  lines: string[] = [];
  /** Won (or, below 0, lost) at this sitting. */
  net = 0;
  rounds = 0;
  private rnd: () => number;

  constructor(private readonly s: PlaySession, readonly site: SiteInfo, readonly place: SitePlace) {
    this.rnd = mulberry32(hashString(`${s.o.settings.seed}#dice#${place.id}#${Math.floor(s.game.time)}`));
    for (let i = 0; i < SEATS; i++) this.seats.push(this.newSeat());
    this.say(`You take a stool at the table in ${place.name}. ${this.seats.map((x) => x.name).join(', ')} make room for you.`);
  }

  // ---- The table ---------------------------------------------------------------------------------

  /** A low den, a fine house, or a tavern's back room. */
  private get kind(): 'tavern' | 'low' | 'fine' {
    return this.place.kind !== 'den' ? 'tavern' : this.place.fine ? 'fine' : 'low';
  }

  /** The stakes played for here (copper). */
  stakes(): number[] {
    return { tavern: this.place.kind === 'inn' ? [1, 5] : [1, 3], low: [2, 5, 10], fine: [10, 25, 50] }[this.kind];
  }

  private newSeat(): Seat {
    const r = this.rnd, female = r() < 0.2;
    const ci = this.site.cultureIndex ?? 0;
    const rough = this.kind === 'low' ? 1 : this.kind === 'tavern' ? 0.5 : 0.3;
    const top = this.stakes()[this.stakes().length - 1];
    return {
      name: givenName(ci, female, r), female, bold: 0.2 + r() * 0.7, sharp: 0.2 + r() * 0.6 + (this.kind === 'fine' ? 0.15 : 0),
      cheat: r() < 0.35 * rough ? 0.15 + r() * 0.25 * rough : 0, purse: Math.round(top * (4 + r() * 12)),
      throw: [1, 1, 1], folded: false, cheated: false,
    };
  }

  private say(t: string): void {
    this.lines.push(t);
    if (this.lines.length > 40) this.lines.shift();
  }

  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }

  /** The wanderer's coin, and what the house will still lend. */
  purse(): number {
    return this.inv?.money() ?? 0;
  }

  credit(): number {
    return this.s.vice.credit(this.place);
  }

  /** Puts coin in the pot from the purse, borrowing what is short where the house lends. False if it cannot be found. */
  private payIn(n: number): boolean {
    const short = n - this.purse();
    if (short > 0) {
      if (short > this.credit()) return false;
      this.s.vice.borrow(this.place, this.site, short);
      this.say(`The house lends you ${moneyText(short)}, against your name.`);
    }
    if (!this.inv?.pay(n)) return false;
    this.pot += n;
    this.inPot += n;
    this.net -= n;
    return true;
  }

  /** Whether a stake can be played (from the purse, or on credit). */
  canStake(n: number): boolean {
    return this.purse() + this.credit() >= n;
  }

  /** The wanderer's hand now. */
  hand(): Hand {
    return handOf(this.mine);
  }

  /** What can be done now, each with why not where it cannot. */
  moves(): { id: TableMove; label: string; why?: string }[] {
    const out: { id: TableMove; label: string; why?: string }[] = [];
    if (this.phase === 'throw') {
      out.push({ id: 'hold', label: 'Hold on this throw' });
      out.push({ id: 'raise', label: `Raise (${moneyText(this.stake)} more)`, why: this.canStake(this.stake) ? undefined : 'You cannot cover it.' });
      out.push({ id: 'luck', label: 'Trust to luck: throw your weakest die again', why: this.luckUsed ? 'Once a round.' : undefined });
      out.push({ id: 'palm', label: 'Palm a die (Sleight of hand)', why: this.palmed ? 'Once a round.' : undefined });
      if (this.seen) out.push({ id: 'call-out', label: `Call ${this.seats[this.seen.seat].name} a cheat` });
      out.push({ id: 'fold', label: 'Fold (lose what is in)' });
    } else if (this.phase === 'answer' && this.raiser !== null) {
      out.push({ id: 'call', label: `Call ${this.seats[this.raiser].name}'s raise (${moneyText(this.stake)})`, why: this.canStake(this.stake) ? undefined : 'You cannot cover it.' });
      if (this.seen) out.push({ id: 'call-out', label: `Call ${this.seats[this.seen.seat].name} a cheat` });
      out.push({ id: 'fold', label: 'Fold (lose what is in)' });
    } else if (this.phase === 'show') {
      out.push({ id: 'next', label: 'Play another round' });
    }
    if (this.phase !== 'over') out.push({ id: 'leave', label: 'Leave the table', why: this.phase === 'throw' || this.phase === 'answer' ? 'Finish the round, or fold.' : undefined });
    return out;
  }

  // ---- A round -----------------------------------------------------------------------------------

  /** Puts in a stake and throws: a round begins. False if it could not be. */
  play(stake: number): boolean {
    if ((this.phase !== 'stake' && this.phase !== 'show') || !this.stakes().includes(stake) || !this.canStake(stake)) return false;
    this.s.advance(ROUND_S);
    this.rounds++;
    // The watch may come in.
    if (this.s.vice.raidRoll(this.site, this.place, ROUND_S / 3600)) {
      for (const l of this.s.vice.raid(this.site, this.place)) this.say(l);
      this.end();
      return true;
    }
    // Players short of the stake leave, and others sit down.
    this.seats = this.seats.filter((x) => {
      if (x.purse >= stake * 2) return true;
      this.say(`${x.name} has had enough, and leaves the table.`);
      return false;
    });
    while (this.seats.length < SEATS) {
      const x = this.newSeat();
      this.seats.push(x);
      this.say(`${x.name} sits down to play.`);
    }
    this.stake = stake;
    this.pot = 0;
    this.inPot = 0;
    this.luckUsed = this.palmed = false;
    this.seen = null;
    this.raiser = null;
    if (!this.payIn(stake)) return false;
    for (const x of this.seats) {
      x.purse -= stake;
      this.pot += stake;
      x.folded = false;
      x.cheated = false;
      x.throw = throwDice(this.rnd);
      // A cheat betters a die, now and then.
      if (x.cheat && this.rnd() < x.cheat) {
        const better = bestFace(x.throw, weakestDie(x.throw));
        if (compareHands(handOf(better), handOf(x.throw)) > 0) {
          x.throw = better;
          x.cheated = true;
        }
      }
    }
    this.mine = throwDice(this.rnd);
    this.say(`Everyone puts in ${moneyText(stake)}. You lift your cup: ${this.mine.join(', ')}, ${this.hand().words}.`);
    this.watchForCheats();
    this.phase = 'throw';
    return true;
  }

  /** Whether the wanderer sees a cheat (Sleight of hand, with a sharp eye), or thinks they do. */
  private watchForCheats(): void {
    const a = this.s.player, t = a?.get(Traits);
    if (!a) return;
    const eye = t ? Math.round((t.mean(['wisdom', 'eyesight']) - 10) * 1.5) : 0;
    const cheat = this.seats.findIndex((x) => x.cheated);
    const r = check(a, 'sleight', { difficulty: DC.routine + 5, mods: eye ? [{ why: 'a sharp eye', value: eye }] : [], now: this.s.game.time, learn: 0.5 });
    if (cheat >= 0 && r.ok) {
      this.seen = { seat: cheat, real: true };
      this.say(`You see ${this.seats[cheat].name}'s hand close over a die under the cup, and open again.`);
    } else if (cheat < 0 && r.grade === 'fumble') {
      const seat = Math.floor(this.rnd() * this.seats.length);
      this.seen = { seat, real: false };
      this.say(`You think you see ${this.seats[seat].name}'s hand close over a die under the cup.`);
    }
  }

  /** A move at the table. Returns whether it was made. */
  move(id: TableMove): boolean {
    const m = this.moves().find((x) => x.id === id);
    if (!m || m.why) return false;
    switch (id) {
      case 'hold':
        this.say('You hold.');
        this.othersPlay(false);
        return true;
      case 'raise':
        if (!this.payIn(this.stake)) return false;
        this.say(`You raise by ${moneyText(this.stake)}.`);
        this.othersPlay(true);
        return true;
      case 'fold':
        this.say('You fold.');
        this.showdown(true);
        return true;
      case 'luck':
        return this.trustLuck();
      case 'palm':
        return this.palm();
      case 'call-out':
        this.callOut();
        return true;
      case 'call':
        if (!this.payIn(this.stake)) return false;
        this.say('You call.');
        this.showdown(false);
        return true;
      case 'next':
        this.phase = 'stake';
        return true;
      case 'leave':
        this.end();
        return true;
    }
    return false;
  }

  /** Trusting to luck: the weakest die thrown again, luck tilting it; luck spent. */
  private trustLuck(): boolean {
    const luck = this.s.vice.luck();
    const i = weakestDie(this.mine), before = this.hand();
    this.mine = luckyRethrow(this.mine, i, luck, this.rnd);
    this.s.vice.spendLuck(LUCK_SPENT);
    this.luckUsed = true;
    const after = this.hand(), c = compareHands(after, before);
    this.say(`You blow on a die and throw it again: ${this.mine.join(', ')}, ${after.words}${c > 0 ? '. Luck is kind.' : c < 0 ? '. Luck is not kind.' : '.'}`);
    return true;
  }

  /** How hard it is to palm a die unseen here: the sharpest eye at the table, and its suspicion. */
  palmDifficulty(): number {
    const sharp = Math.max(...this.seats.map((x) => x.sharp));
    return DC.routine + Math.round(sharp * 25) + (this.kind === 'tavern' ? -5 : this.kind === 'fine' ? 5 : 0) + Math.round(this.suspicion / 4);
  }

  /** Palming a die (Sleight of hand): unseen, half-seen, fumbled, or caught. */
  private palm(): boolean {
    const a = this.s.player;
    if (!a) return false;
    this.palmed = true;
    const g = check(a, 'sleight', { difficulty: this.palmDifficulty(), now: this.s.game.time }).grade;
    const i = weakestDie(this.mine);
    if (g === 'fine' || g === 'success') {
      this.mine = bestFace(this.mine, i);
      this.say(`Your hand passes over the cup, and no one is the wiser: ${this.mine.join(', ')}, ${this.hand().words}.`);
    } else if (g === 'near') {
      this.mine = bestFace(this.mine, i);
      this.suspicion += 35;
      const w = this.seats.reduce((b, x) => (x.sharp > b.sharp ? x : b));
      this.say(`You palm the die, but ${w.name}'s eyes narrow: ${this.mine.join(', ')}, ${this.hand().words}.`);
      if (this.suspicion >= 70) this.caught();
    } else if (g === 'fail') {
      this.suspicion += 15;
      this.say('The die will not come to your fingers, and you let it lie.');
    } else this.caught();
    return true;
  }

  /** Caught cheating: the pot lost, thrown out and barred; in a low den, perhaps a beating. */
  private caught(): void {
    const now = this.s.game.time;
    this.say('"Cheat!" A hand closes on your wrist, and the die falls from your fingers for all to see.');
    this.say(`Your stake is forfeit, and you are thrown out of ${this.place.name}, and told not to come back.`);
    this.s.vice.bar(this.place.id, this.kind === 'tavern' ? 3 : 14);
    this.s.player?.get(Mood)?.add({ id: 'caught-cheating', text: 'Caught cheating at dice', value: -4, until: now + 3 * 86400 });
    this.s.law.deed({ id: this.site.id, name: this.site.name }, 'caught cheating at dice', -4, now);
    this.s.reputation.deed('criminal', 2, 3, this.s.reputation.scopeOf(this.site.id));
    if (this.kind !== 'fine' && this.rnd() < (this.kind === 'low' ? 0.6 : 0.25)) {
      this.s.player?.get(Health)?.hurt({ kind: 'bruise', sev: 1 + this.rnd() * 1.5, cause: 'a beating for cheating at dice', region: ['torso', 'head'], now });
      this.say('Before you are out of the door, they give you a beating to remember them by.');
    }
    this.end();
  }

  /** Calling a player a cheat: thrown out by the house and the pot the wanderer's; or, wrong, a quarrel. */
  private callOut(): void {
    const x = this.seen && this.seats[this.seen.seat];
    if (!x || !this.seen) return;
    if (this.seen.real) {
      this.say(`"${x.name} is cheating!" The house looks under the cup, and finds the trick. ${x.name} is thrown out, and the pot (${moneyText(this.pot)}) is yours.`);
      this.inv?.earn(this.pot);
      this.net += this.pot;
      this.pot = 0;
      this.seats = this.seats.filter((y) => y !== x);
      this.s.player?.get(Mood)?.add({ id: 'caught-a-cheat', text: 'Caught a cheat at dice', value: 2, until: this.s.game.time + 86400 });
      this.phase = 'show';
      this.seen = null;
      return;
    }
    this.say(`"${x.name} is cheating!" But the cup hides nothing. ${x.name} is on their feet, the table takes their part, and you are shown the door.`);
    this.s.vice.bar(this.place.id, 1);
    this.s.player?.get(Mood)?.add({ id: 'quarrel', text: 'A quarrel at the dice', value: -2, until: this.s.game.time + 86400 });
    this.end();
  }

  /** The others' turn: they call a raise or fold, and one with a strong hand may raise in turn. */
  private othersPlay(raised: boolean): void {
    for (const [i, x] of this.seats.entries()) {
      const st = strength(handOf(x.throw));
      if (raised) {
        const calls = st + x.bold * 0.3 > 0.45 + this.rnd() * 0.3;
        if (!calls || x.purse < this.stake) {
          x.folded = true;
          this.say(`${x.name} folds.`);
          continue;
        }
        x.purse -= this.stake;
        this.pot += this.stake;
        this.say(`${x.name} calls.`);
      } else if (this.raiser === null && st > 0.8 && this.rnd() < x.bold && x.purse >= this.stake) {
        x.purse -= this.stake;
        this.pot += this.stake;
        this.raiser = i;
        this.say(`${x.name} raises by ${moneyText(this.stake)}.`);
      }
    }
    if (this.raiser !== null) {
      // The others answer the raise as they would the wanderer's.
      for (const [i, x] of this.seats.entries()) {
        if (i === this.raiser || x.folded) continue;
        const st = strength(handOf(x.throw));
        if (st + x.bold * 0.3 > 0.5 + this.rnd() * 0.3 && x.purse >= this.stake) {
          x.purse -= this.stake;
          this.pot += this.stake;
        } else {
          x.folded = true;
          this.say(`${x.name} folds.`);
        }
      }
      this.phase = 'answer';
      return;
    }
    this.showdown(false);
  }

  /** The cups are lifted: the best hand of those still in takes the pot (shared between equals). */
  private showdown(folded: boolean): void {
    const inPlay = this.seats.filter((x) => !x.folded);
    const shown = inPlay.map((x) => `${x.name} ${x.throw.join('-')} (${handOf(x.throw).words})`);
    if (shown.length) this.say(`The cups come up: ${shown.join('; ')}.`);
    const hands: { who: Seat | 'me'; h: Hand }[] = inPlay.map((x) => ({ who: x, h: handOf(x.throw) }));
    if (!folded) hands.push({ who: 'me', h: this.hand() });
    if (!hands.length) {
      // All folded to the wanderer's fold: the pot goes back to the table.
      this.phase = 'show';
      return;
    }
    const best = hands.reduce((b, x) => (compareHands(x.h, b.h) > 0 ? x : b)).h;
    const winners = hands.filter((x) => compareHands(x.h, best) === 0);
    const share = Math.floor(this.pot / winners.length);
    for (const w of winners) {
      if (w.who === 'me') {
        this.inv?.earn(share);
        this.net += share;
      } else w.who.purse += share;
    }
    const me = winners.some((w) => w.who === 'me');
    const names = winners.filter((w) => w.who !== 'me').map((w) => (w.who as Seat).name);
    if (me && winners.length === 1) this.say(`Your ${best.words} takes the pot: ${moneyText(share)}.`);
    else if (me) this.say(`You share the pot with ${names.join(' and ')}: ${moneyText(share)} each.`);
    else this.say(`${names.join(' and ')} take${names.length === 1 ? 's' : ''} the pot with ${best.words}.`);
    this.pot = 0;
    this.phase = 'show';
  }

  /** Leaving the table (or thrown out): how the sitting went, in the mood. */
  private end(): void {
    if (this.phase === 'over') return;
    this.phase = 'over';
    const now = this.s.game.time, top = this.stakes()[this.stakes().length - 1];
    if (this.rounds) this.say(this.net > 0 ? `You leave the table ${moneyText(this.net)} the richer.` : this.net < 0 ? `You leave the table ${moneyText(-this.net)} the poorer.` : 'You leave the table neither richer nor poorer.');
    if (this.net >= top * 4) this.s.player?.get(Mood)?.add({ id: 'dice-won', text: 'Won at dice', value: 3, until: now + 86400 });
    else if (this.net <= -top * 4) this.s.player?.get(Mood)?.add({ id: 'dice-lost', text: 'Lost at dice', value: -3, until: now + 86400 });
  }
}
