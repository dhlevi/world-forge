/**
 * Those with a cause or a debt, and what a companion would ask (docs/design/party.md, P5).
 *
 * - **A debt:** one the wanderer has brought back from death, spared, tended or freed may come for a time to pay it, without
 *   wages, though they may not be a friend. Paid, they go home, and nothing is owed.
 * - **A cause:** one whose quest the wanderer has taken up may come to see it done, until it is, one way or the other.
 * - **A wish:** a companion who trusts the wanderer says, in time, that there is something they would ask; asked, they tell it. It is a
 *   quest like any other (game/quests/tpl-company.ts), in the journal and on the map. Done, they are sworn to the wanderer: they ask
 *   no more wages, and do not sour over small things.
 */
import { background } from '../../app/errors';
import { hashString } from '@worldforge/core/gen/rng';
import { DEBTS, SORTS, WISH_DAYS, WISH_REGARD } from '../../rules/party';
import type { Resident } from '../../world/population';
import type { Quest, RoleRef } from '../quests/model';
import { TEMPLATE_BY_ID } from '../quests/templates';
import { COMPANY_JOBS } from '../quests/tpl-company';
import type { Companion, Party } from './party';
import type { PlaySession } from '../session';
import { DAY } from '../../util';

export class PartyCause {
  /** What each has told of their wish, not yet promised. */
  private told = new Map<string, Quest>();

  constructor(private readonly s: PlaySession, private readonly party: Party) {}

  // ---- Those who would come -------------------------------------------------------------------------

  /** Whether one owes the wanderer more than thanks: what for, or null. */
  owes(r: Resident): string | null {
    const c = this.s.people.opinions.causes(r.p.id, this.s.game.time).find((x) => x.value >= 5 && x.why in DEBTS);
    return c && !this.party.paidUp.has(r.p.id) ? DEBTS[c.why] : null;
  }
  /** The quest one has given, that they would see done with their own eyes, if they are of that mind. */
  causeOf(r: Resident): Quest | null {
    const q = this.s.quests.active().find((x) => x.giver.kind === 'person' && x.giver.id === r.p.id && !x.escort && !TEMPLATE_BY_ID.get(x.template)?.preconditions.includes('obligation'));
    if (!q) return null;
    const bold = r.p.traits.some((t) => ['Brave', 'Wrathful', 'Just', 'Ambitious'].includes(t));
    return bold || hashString(`${q.id}#comes`) % 100 < 40 ? q : null;
  }

  // ---- What they would ask --------------------------------------------------------------------------

  /** Whether one trusts the wanderer enough to ask something of them. */
  trusts(c: Companion): boolean {
    const now = this.s.game.time;
    return !c.wish && !c.sworn && c.sort !== 'debt' && c.sort !== 'cause' && now - c.since >= WISH_DAYS * DAY && this.s.people.opinions.of(c.p.id, now) >= WISH_REGARD && !c.notice;
  }

  options(c: Companion): { id: string; label: string; why: string | null }[] {
    const t = this.told.get(c.p.id);
    if (t) return [{ id: 'party:vow', label: 'You have my word: I will see it done.', why: null }, { id: 'party:novow', label: 'That is not a promise I can make.', why: null }];
    if (!this.trusts(c)) return [];
    // (The country about is looked over for it beforehand.)
    this.lookAbout();
    return [{ id: 'party:wish', label: 'Is there something you would ask of me?', why: null }];
  }
  private lookAbout(): void {
    const asking = this.s.quests.prepareHere();
    if (asking) background(asking, 'the country about');
  }

  choose(c: Companion, id: string): string {
    const s = this.s, now = s.game.time;
    if (id === 'party:novow') {
      this.told.delete(c.p.id);
      c.wish = { id: '', state: 'refused', t: now };
      return 'No. Well. I had to ask.';
    }
    if (id === 'party:vow') {
      const q = this.told.get(c.p.id);
      this.told.delete(c.p.id);
      if (!q) return 'It will keep.';
      c.wish = { id: q.id, state: 'asked', t: now };
      const text = s.quests.take(q);
      s.game.say(text);
      s.people.opinions.add(c.p.id, c.p.name, 'gave me your word on something that matters', 8, now, 30);
      return 'I will hold you to it. And thank you.';
    }
    const q = this.make(c);
    if (!q) return 'There is. But not here, and not today. Ask me again when we are somewhere I know.';
    this.told.set(c.p.id, q);
    return q.text.replace(/^"|"$/g, '');
  }

  /** The wish itself, from the country about: the first of theirs that can be made here. */
  private make(c: Companion): Quest | null {
    const s = this.s, h = s.quests.hereKey();
    this.lookAbout();
    const country = s.quests.countryOf(h.key), seed = hashString(`${c.p.id}#wish#${h.key}`), [lon, lat] = s.travel.party();
    const giver: RoleRef = { kind: 'person', id: c.p.id, name: c.p.trade.toLowerCase(), given: c.p.given, means: c.p.means, siteId: null, siteName: 'your company', lon, lat };
    for (const t of COMPANY_JOBS.map((x) => ({ x, k: hashString(`${c.p.id}#${x.id}`) })).sort((a, b) => a.k - b.k).map((x) => x.x)) {
      const q = s.quests.make(t, giver, country, seed, { lon, lat });
      if (q) return q;
    }
    return null;
  }

  // ---- As time passes -------------------------------------------------------------------------------

  hour(now: number): void {
    const s = this.s, g = s.game;
    for (const c of [...this.party.list]) {
      if (this.trusts(c) && !c.hinted) {
        c.hinted = true;
        g.say(`${c.p.given} walks beside you a while, and seems about to speak, and does not. (There is something ${c.p.female ? 'she' : 'he'} would ask of you: talk to ${c.p.female ? 'her' : 'him'}.)`);
      }
      if (c.wish?.state === 'asked') {
        const q = s.quests.list.find((x) => x.id === c.wish!.id);
        if (q?.state === 'done') this.fulfilled(c, now);
        else if (!q || q.state !== 'active') {
          c.wish.state = 'failed';
          s.people.opinions.add(c.p.id, c.p.name, 'broke your word to me', -25, now, 60);
          s.did('betrayal', 0.5);
          g.say(`${c.p.given} says nothing about it. That is how you know.`);
        }
      }
      // A cause seen through, or lost: they have seen what they came to see.
      if (c.sort === 'cause' && c.until === undefined) {
        const q = s.quests.list.find((x) => x.id === c.cause);
        if (!q || q.state !== 'active') {
          c.until = now;
          if (q?.state === 'done') s.people.opinions.add(c.p.id, c.p.name, 'saw it through with me', 25, now, 90);
          g.say(`${c.p.given}: "${q?.state === 'done' ? 'I have seen it done. I can go home now.' : 'Then it is over. I should go home.'}"`);
        }
      }
    }
  }

  private fulfilled(c: Companion, now: number): void {
    const s = this.s;
    c.wish = { ...c.wish!, state: 'done' };
    c.sworn = true;
    s.people.opinions.add(c.p.id, c.p.name, 'kept your word, when it mattered', 35, now, 365);
    s.did('kept');
    // What it woke in them.
    c.p.skill = Math.min(80, (c.p.skill ?? 15) + 6);
    if (c.sort in SORTS) {
      c.until = undefined;
      if (c.wage) c.paidTo = Math.max(c.paidTo, now);
      c.wage = 0;
      c.terms = c.terms === 'wage' ? 'own' : 'share';
    }
    s.game.say(`${c.p.given} takes your hand in both of ${c.p.female ? 'hers' : 'his'}. "You did not have to do that. I am with you now, wherever it goes. ${c.sort in SORTS ? 'And put your purse away." ' : '"'}`.trim());
  }

  /** One has gone: what they asked goes with them. */
  gone(c: Companion): void {
    this.told.delete(c.p.id);
    const q = c.wish?.state === 'asked' ? this.s.quests.active().find((x) => x.id === c.wish!.id) : undefined;
    if (q) this.s.quests.close(q, 'overtaken', `${c.p.given} has gone their own way`);
    if (c.sort === 'debt') this.party.paidUp.add(c.p.id);
  }
}
