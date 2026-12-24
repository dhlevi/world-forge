/**
 * Letters of marque (docs/design/water.md, W7; backlog N47): a realm at war gives leave, under its seal, to take the ships of the
 * realms it is at war with.
 *
 * - **Had** at a keep or town hall of a realm at war, for a bond, by whoever has a ship and no price on their head there. One at a time.
 * - **Under it** an enemy's ship is a lawful prize: her cargo is not marked, she is sold at an honest yard, nobody hangs for it, and the hands
 *   take it as wages. The enemy sees it otherwise, by half: there is still a price on the wanderer's head there, but never the rope's.
 * - **The crown's fifth** of what is taken is paid at any harbour of the realm. Kept back too long, the letter is torn up, and the realm wants it
 *   of the wanderer as it would of a pirate.
 * - **Any other ship** taken while it is held is piracy, as ever, and the end of the letter and the bond. The peace ends it too; the bond is
 *   had back, whatever is owed out of it.
 */
import { moneyText } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { BOND, CROWN, CROWN_WAITS } from '../../rules/rovers';
import { cap, listAnd } from '../../util';
import type { SitePlace } from '../../worker/protocol';
import type { PlaySession } from '../session';

const DAY = 86400, HALLS = /^(keep|castle|townhall|moot|moot hall|citadel)$/;

export interface Letter {
  realm: number;
  name: string;
  since: number;
  /** The crown's part of what has been taken and not paid; since when it has waited. */
  owed: number;
  waits?: number;
  /** Ships taken under it. */
  taken: number;
  /** The war is over: it gives no leave any more, and there is the bond to be had back. */
  over?: boolean;
}

export class Marque {
  d: Letter | null = null;
  private lastDay = -1;

  constructor(private readonly s: PlaySession) {}

  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }
  /** Whether a realm's ships are lawful prizes. */
  lawful(realm: number | undefined): boolean {
    return realm !== undefined && !!this.d && !this.d.over && this.s.realms.enemies(this.d.realm).includes(realm);
  }
  private foes(realm: number): string {
    return listAnd(this.s.realms.enemies(realm).map((r) => this.s.realms.realm(r)?.name ?? 'its enemy'));
  }

  // ---- What comes of taking one ---------------------------------------------------------------------

  /** A lawful prize: the crown's part of what she is worth written down. */
  prize(value: number): string {
    const d = this.d!, sum = Math.round(value * CROWN);
    d.taken++;
    if (sum > 0) {
      d.owed += sum;
      d.waits ??= this.s.game.time;
    }
    return ` She is a lawful prize, by the letter in your cabin${sum ? `; and a fifth of her, ${moneyText(sum)} or so, is ${d.name}'s` : ''}.`;
  }
  /** A ship taken that was nobody's enemy: the letter is so much parchment. */
  broken(): void {
    const d = this.d;
    if (!d || d.over) return;
    this.d = null;
    this.s.game.say(`This was no enemy of ${d.name}. There will be no more talk of letters there, nor of the bond you laid down for yours.`, undefined, 'hurt');
  }

  /** Each day: the peace made; the crown kept waiting. */
  run(): void {
    const d = this.d, now = this.s.game.time, day = Math.floor(now / DAY);
    if (!d || day === this.lastDay) return;
    this.lastDay = day;
    if (!d.over && !this.s.realms.atWar(d.realm)) {
      d.over = true;
      this.s.game.say(`${cap(d.name)} has made its peace, and your letter of marque with it: whoever you take now, you take on your own account. (Your bond is to be had back at any hall of theirs.)`);
    }
    if (d.owed > 0 && d.waits !== undefined && now - d.waits > CROWN_WAITS * DAY) {
      this.d = null;
      this.s.piracy.owes(d.realm, d.owed);
      this.s.game.say(`${cap(d.name)} has waited long enough for its fifth. Your letter is cancelled, your bond forfeit, and the word they are using for you now is a shorter one.`, undefined, 'hurt');
    }
  }

  // ---- At a hall, and a harbour ---------------------------------------------------------------------

  optionsAt(p: SitePlace, siteId: string): { id: string; label: string; why?: string }[] {
    const s = this.s, m = s.markets.at(siteId), d = this.d, money = this.inv?.money() ?? 0, out: { id: string; label: string; why?: string }[] = [];
    if (!m || m.realm < 0 || s.piracy.haven(siteId)) return out;
    const hall = HALLS.test(p.role ?? p.kind);
    if (d && d.realm === m.realm && d.owed && (hall || p.kind === 'dock')) out.push({ id: 'marque:pay', label: `Pay ${d.name} its fifth of your prizes (${moneyText(d.owed)})`, ...(money < d.owed ? { why: 'You have not the coin.' } : {}) });
    if (!hall) return out;
    if (d) {
      if (d.realm === m.realm) out.push({ id: 'marque:back', label: `Hand back your letter of marque, and have your bond again (${moneyText(Math.max(0, BOND - d.owed))}${d.owed ? ', what you owe taken out of it' : ''})`, ...(d.owed > BOND ? { why: 'You owe more than the bond would cover.' } : {}) });
      return out;
    }
    if (!s.realms.atWar(m.realm)) return out;
    const why = s.piracy.price(m.realm) ? 'There is a paper on that desk already, with your face on it.' : s.law.wanted(m.id) ? 'The watch here want you for something else.' : !s.ships.own.length ? 'You have no ship to do it with.' : money < BOND ? 'You have not the coin.' : undefined;
    out.push({ id: 'marque:ask', label: `Ask for a letter of marque against ${this.foes(m.realm)} (a bond of ${moneyText(BOND)})`, ...(why ? { why } : {}) });
    return out;
  }
  act(id: string, siteId: string): string {
    const s = this.s, m = s.markets.at(siteId), inv = this.inv, d = this.d;
    if (!m || !inv) return '';
    if (id === 'marque:ask') {
      if (d || !inv.pay(BOND)) return 'You have not the coin.';
      const name = s.realms.realm(m.realm)?.name ?? 'the realm';
      this.d = { realm: m.realm, name, since: s.game.time, owed: 0, taken: 0 };
      s.player?.changed();
      return `It takes an afternoon, and three clerks. At the end of it you have a sheet of parchment with a seal on it as big as a biscuit, which says that when you take a ship of ${this.foes(m.realm)} you are not a pirate, but ${name}. (A fifth of every prize is the crown's: pay it at any harbour of theirs within ${CROWN_WAITS} days.)`;
    }
    if (!d || d.realm !== m.realm) return '';
    if (id === 'marque:pay') {
      if (!inv.pay(d.owed)) return 'You have not the coin.';
      const sum = d.owed;
      d.owed = 0;
      d.waits = undefined;
      s.player?.changed();
      s.law.deed({ id: m.id, name: m.name }, 'served the realm at sea', 8, s.game.time);
      return `The prize clerk goes down the list with a dry pen, and then with a wet one: ${moneyText(sum)}. "${cap(d.name)} thanks you," he says, as if it had asked him to.`;
    }
    const back = Math.max(0, BOND - d.owed);
    this.d = null;
    inv.earn(back);
    s.player?.changed();
    return `You lay the letter on the desk. The clerk puts it in a drawer with a great many others, and counts out ${moneyText(back)}.`;
  }

  export(): Letter | undefined {
    return this.d ? { ...this.d } : undefined;
  }
  import(d: Letter | undefined): void {
    this.d = d ? { ...d } : null;
    this.lastDay = -1;
  }
}
