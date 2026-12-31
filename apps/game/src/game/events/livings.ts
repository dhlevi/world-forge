/**
 * How the wanderer has been living, as the storyteller sees it (rules/livings.ts; backlog N62): by what they have practised of late, a day's
 * practice counting for less with every day after; and those who come to them because of it.
 */
import { check, DC } from '../../actors/checks';
import { Skills } from '../../actors/components/index';
import { SKILLS } from '../../actors/data/skills';
import { Inventory } from '../../actors/items/inventory';
import { defOf, itemName, itemValue, makeItem, type Item } from '../../actors/items/item';
import { BROUGHT, CALL_W, CALLS, ENOUGH, FADES, HEEDS, livingOf, LIVES_BY, LIVINGS, type Caller, type Living } from '../../rules/livings';
import { DAY } from '../../util';
import { moneyWords, type RoleRef } from '../quests';
import { TEMPLATES } from '../quests/templates';
import type { EventData, Events } from '../events';
import type { PlaySession } from '../session';
import type { EventKindDef } from './kind';
import { makesFor } from './shared';

export interface LivingData {
  day: number;
  did: Record<string, number>;
  seen: Record<string, number>;
}
const WAYS = Object.keys(LIVINGS) as Living[];

export class Livings {
  private d: LivingData = { day: -1, did: {}, seen: {} };

  constructor(private readonly s: PlaySession) {}

  /** Each hour: what has been practised since, by the skills' own reckoning of the day. */
  tick(t: number): void {
    const d = this.d, day = Math.floor(t / DAY);
    if (day !== d.day) {
      const n = d.day < 0 ? 1 : FADES ** Math.min(200, day - d.day);
      for (const k of Object.keys(d.did)) d.did[k] *= n;
      d.day = day;
      d.seen = {};
    }
    for (const [id, x] of Object.entries(this.s.player?.get(Skills)?.d.today ?? {})) {
      if (x.day !== day) continue;
      const k = livingOf(id), more = x.xp - (d.seen[id] ?? 0);
      d.seen[id] = x.xp;
      if (k && more > 0) {
        d.did[k] = (d.did[k] ?? 0) + more;
        d.did[id] = (d.did[id] ?? 0) + more;
      }
    }
  }
  /** What share of what they do is this. */
  share(k: Living): number {
    const all = WAYS.reduce((n, x) => n + (this.d.did[x] ?? 0), 0);
    return all < ENOUGH ? 0 : (this.d.did[k] ?? 0) / all;
  }
  /** What they live by, the most first. */
  by(): Living[] {
    return WAYS.filter((k) => this.share(k) >= LIVES_BY).sort((a, b) => this.share(b) - this.share(a));
  }
  /** The skill of a way of life practised the most of late. */
  most(k: Living): string | undefined {
    return Object.entries(this.d.did).filter(([id]) => livingOf(id) === k).sort((a, b) => b[1] - a[1])[0]?.[0];
  }
  /** How much likelier a kind of event is for the way they live. */
  heed(kind: string): number {
    return WAYS.reduce((n, k) => n * (1 + ((HEEDS[k][kind] ?? 1) - 1) * Math.min(1, this.share(k) * 1.5)), 1);
  }
  /** Those who might come because of it, here. */
  calls(where: 'road' | 'wilds' | 'town'): [Caller, number][] {
    return this.by().filter((k) => CALLS[k].where.includes(where) && able(this.s, CALLS[k].kind)).map((k) => [CALLS[k].kind, CALL_W * this.share(k)]);
  }

  export(): LivingData {
    return structuredClone(this.d);
  }
  import(d: LivingData | undefined): void {
    this.d = d ? structuredClone(d) : { day: -1, did: {}, seen: {} };
  }
}

// ---- Those who come ---------------------------------------------------------------------------------------------

const PELTS = /^(hide|fur|leather|antler|horn|feathers|tusk|claw|tooth)$/;
const loose = (s: PlaySession): Item[] => (s.player?.get(Inventory)?.d.items ?? []).filter((i) => i.loc?.at !== 'worn' && i.loc?.at !== 'hand' && !i.quest && !i.stolen && !i.contraband);
const pelts = (s: PlaySession): Item[] => loose(s).filter((i) => PELTS.test(i.def));
/** What a factor would have of the wanderer: the dearest thing of a merchant's sort they carry. */
const wanted = (s: PlaySession): Item | undefined => loose(s).filter((i) => ['goods', 'jewellery', 'book', 'clothing'].includes(defOf(i).kind) && !/^(coin|corpse|carcass|handcart|sledge|pack_mule|token|letter)/.test(i.def) && !i.chart && itemValue(i) >= 8).sort((a, b) => itemValue(b) - itemValue(a))[0];
/** Whether there is anything for one of them to come about. */
function able(s: PlaySession, k: Caller): boolean {
  return k === 'furrier' ? pelts(s).length > 0 : k === 'factor' ? !!wanted(s) : k === 'customer' ? !!BROUGHT[s.living.most('craft') ?? ''] : true;
}
const effective = (s: PlaySession, skill: string): number => s.player?.get(Skills)?.effective(skill) ?? 0;

/** One who comes up to the wanderer, says why, and waits for an answer. */
const caller = (part: string, trade: string, comes: string, says: (ev: Events, e: EventData) => string, o: Partial<EventKindDef>): EventKindDef => ({
  async place(ev, e, say) {
    const x = { part, p: await ev.folk(part, trade, part === 'challenger' ? { age: 19, female: false, rough: true } : /customer|neighbour/.test(part) ? { female: false } : {}) };
    e.people.push(x);
    const r = ev.setDown(e, x, 8, 15, true);
    if (!r) return false;
    say(comes.replace('{from}', ev.dir(r).replace('to the', 'from the')));
    return true;
  },
  tick(ev, e, near) {
    const r = makesFor(ev, e);
    if (e.done || !near(r)) return;
    e.done = 'asked';
    e.people[0].p.plan[0].at = e.people[0].p.home;
    ev.s.game.say(`${says(ev, e)} (Talk to ${e.people[0].p.given}.)`);
  },
  ...o,
});
const answered = (e: EventData, now: number): void => {
  e.done = 'helped';
  e.ends = Math.min(e.ends, now + 900);
};
const pays = (ev: Events, n: number): void => {
  ev.s.player?.get(Inventory)?.earn(n);
  ev.s.player?.changed();
};
/** Sells the caller some of what is carried, at a price above the market's. */
const buys = (ev: Events, e: EventData, items: Item[], over: number): string => {
  const inv = ev.s.player!.need(Inventory), n = Math.max(1, Math.round(items.reduce((t, i) => t + itemValue(i) * i.qty, 0) * over)), what = items.length > 1 ? 'the lot' : itemName(items[0], true);
  for (const i of items) inv.drop(i.uid);
  pays(ev, n);
  ev.s.reputation.deed('trader', 1, 1);
  answered(e, ev.s.game.time);
  return `${e.people[0].p.given} pays you ${moneyWords(n)} for ${what}, and counts it twice, out loud, to have it settled.`;
};

export const CALLERS: Record<Caller, EventKindDef> = {
  factor: caller('factor', 'merchant', 'Somebody with ink on the fingers comes hurrying {from}, waving a list.', (ev, e) => `"They tell me you deal. I have a buyer who will not wait, and a ship that will not either. ${wanted(ev.s) ? `Is that ${itemName(wanted(ev.s)!, true)} for sale?` : 'What have you got?'}" ${e.people[0].p.given} looks at your bags, not at you.`, {
    options: (ev, e) => {
      const i = wanted(ev.s);
      return e.done !== 'asked' ? [] : [{ id: `ev:${e.id}:deal`, label: i ? `Sell ${itemName(i, true)} (for ${moneyWords(Math.round(itemValue(i) * i.qty * 1.25))})` : 'Sell them something', why: i ? null : 'You have nothing they want.' }];
    },
    acts: { deal: (ev, e) => (wanted(ev.s) ? buys(ev, e, [wanted(ev.s)!], 1.25) : '') },
  }),
  furrier: caller('furrier', 'furrier', 'Somebody in a very good hat turns off the way and comes {from} toward you.', () => '"I could smell them from the road, and I mean that kindly. Hides. Horn, too? The town wants them for next to nothing, and I have a town that does not."', {
    options: (ev, e) => {
      const l = pelts(ev.s), n = Math.round(l.reduce((t, i) => t + itemValue(i) * i.qty, 0) * 1.3);
      return e.done !== 'asked' ? [] : [{ id: `ev:${e.id}:deal`, label: `Sell your hides, furs and horn (for ${moneyWords(n)})`, why: l.length ? null : 'You have none.' }];
    },
    acts: { deal: (ev, e) => (pelts(ev.s).length ? buys(ev, e, pelts(ev.s), 1.3) : '') },
  }),
  customer: caller('customer', 'farmer', 'Somebody comes {from} with something wrapped in sacking, looking from face to face, and stops at yours.', (ev) => `"It is you, is it not? They said you were good with your hands." In the sacking is ${BROUGHT[ev.s.living.most('craft') ?? '']?.[0] ?? 'something broken'}.`, {
    options: (ev, e) => (e.done !== 'asked' ? [] : [{ id: `ev:${e.id}:mend`, label: `See what you can do with it (${SKILLS.find((x) => x.id === ev.s.living.most('craft'))?.name ?? 'your craft'}, an hour)` }]),
    acts: {
      mend(ev, e, a) {
        const skill = ev.s.living.most('craft') ?? 'carpentry', w = BROUGHT[skill] ?? BROUGHT.carpentry;
        ev.s.advance(3600);
        const now = ev.s.game.time, ok = check(a, skill, { difficulty: DC.routine, now }).ok, pay = ok ? 8 + Math.round(effective(ev.s, skill) / 3) + (e.seed % 6) : 3;
        ev.s.people.opinions.add(e.people[0].p.id, e.people[0].p.name, 'mended a thing for me', ok ? 25 : 5, now, 60);
        pays(ev, pay);
        answered(e, now);
        return `${ok ? w[1] : w[2]} (${moneyWords(pay)})`;
      },
    },
  }),
  farmhand: caller('neighbour', 'farmer', 'A farmer leans on a gate {from}, sees you, and comes over with a face as long as the field.', () => '"You know about growing things. Mine are not. Would you come and look at it, and tell me what I have done?"', {
    options: (_ev, e) => (e.done !== 'asked' ? [] : [{ id: `ev:${e.id}:look`, label: 'Look at the field (Agriculture, an hour)' }]),
    acts: {
      look(ev, e, a) {
        ev.s.advance(3600);
        const now = ev.s.game.time, ok = check(a, 'agriculture', { difficulty: DC.routine, now }).ok;
        ev.s.people.opinions.add(e.people[0].p.id, e.people[0].p.name, 'looked at my field', ok ? 25 : 3, now, 60);
        if (ok) {
          const it = makeItem('flour', { qty: 2 });
          if (ev.s.player!.need(Inventory).stow(it)) ev.s.game.ground.put(ev.s.game.px, ev.s.game.py, [it]);
        }
        ev.s.player!.changed();
        answered(e, now);
        return ok ? 'You put it down to the drain, and he puts his arm down the drain, and comes up with somebody\'s hat. The water goes with a noise like a cow. He will not hear of your going away with nothing. (A sack of flour.)' : 'You crumble it, and smell it, and say that it wants rest. He says that so does he.';
      },
    },
  }),
  challenger: caller('challenger', 'labourer', 'A big lad comes {from}, with four friends a careful way behind him.', () => '"You are the one who fights. I am going to be able to say I fought you. No blades, mind. My mother does not know I am here."', {
    options: (_ev, e) => (e.done !== 'asked' ? [] : [{ id: `ev:${e.id}:fight`, label: 'Put up your fists' }, { id: `ev:${e.id}:show`, label: 'Show him how to stand, instead (an hour)' }, { id: `ev:${e.id}:off`, label: 'Tell him to go home' }]),
    tick(ev, e, near) {
      const r = ev.resident(e.people[0].p.id), now = ev.s.game.time;
      if (e.done === 'fight') {
        if (r?.fight) return;
        const won = !r || r.plight === 'yielded' || r.plight === 'down';
        if (won) ev.s.reputation.deed('warrior', 3, 5, undefined, undefined, 'was fought by a lad who will never stop telling it');
        ev.s.game.say(won ? 'He sits in the road and feels his jaw, and is beaming all over what is left of his face. His friends carry him home like a bride.' : 'He helps you up. He is very nice about it. That is the worst of it.');
        return ev.end(e);
      }
      makesFor(ev, e);
      if (e.done || !near(r)) return;
      e.done = 'asked';
      ev.s.game.say(`"You are the one who fights. I am going to be able to say I fought you. No blades, mind. My mother does not know I am here." (Talk to ${e.people[0].p.given}.)`);
      e.ends = Math.max(e.ends, now + 1800);
    },
    acts: {
      fight(ev, e) {
        const r = ev.resident(e.people[0].p.id);
        if (!r) return '';
        e.done = 'fight';
        ev.s.strife.start(r, 'brawl', 'player', ev.s.game.time);
        return 'He spits on his hands, as somebody has told him one does.';
      },
      show(ev, e) {
        ev.s.advance(3600);
        ev.s.people.opinions.add(e.people[0].p.id, e.people[0].p.name, 'showed me how to stand', 30, ev.s.game.time, 90);
        ev.s.reputation.deed('warrior', 1, 5);
        answered(e, ev.s.game.time);
        return 'You move his feet, and move them again. By the end he falls over only when pushed. He goes off to show his friends, who will be sorry.';
      },
      off(ev, e) {
        answered(e, ev.s.game.time);
        return 'He goes. You can hear him telling them, all the way down the road, that you were afraid.';
      },
    },
  }),
  tip: caller('whisperer', 'cutpurse', 'Somebody you had not noticed is suddenly walking beside you, looking the other way.', () => '"Do not look round. You work quiet; I have seen you, and I only see what I am looking for. I know of something. Ten copper, and it is yours."', {
    options: (ev, e) => (e.done !== 'asked' ? [] : [{ id: `ev:${e.id}:buy`, label: `Hear it (${moneyWords(10)})`, why: (ev.s.player?.get(Inventory)?.money() ?? 0) < 10 ? 'You have not the coin.' : null }]),
    acts: {
      buy(ev, e) {
        const s = ev.s, h = s.quests.hereKey(), c = s.quests.countryOf(h.key), x = e.people[0], town = s.justice.settlement(), r = ev.resident(x.p.id);
        if (!c || !r) return '"Not now. Somebody is looking."';
        const giver: RoleRef = { ...s.quests.personRef(r, town?.id ?? null, town?.name), means: 'middling' }, list = TEMPLATES.filter((t) => t.rogue);
        for (let i = 0; i < list.length; i++) {
          const q = s.quests.make(list[(e.seed + i) % list.length], giver, c, e.seed + i, h);
          if (!q) continue;
          s.player!.need(Inventory).pay(10);
          s.player!.changed();
          s.quests.take(q);
          answered(e, s.game.time);
          return `"${q.text}" (${q.title}, in your journal.)`;
        }
        return '"It is gone. Somebody quicker. Keep your ten."';
      },
    },
  }),
  patient: caller('patient', 'weaver', 'Somebody comes {from}, holding one arm in the other as if it were somebody else\'s.', () => '"You are the one who mends people. I put it out, lifting, and I have been to the barber, and he said to come back when it had gone black."', {
    options: (_ev, e) => (e.done !== 'asked' ? [] : [{ id: `ev:${e.id}:set`, label: 'See to the arm (Medicine, half an hour)' }]),
    acts: {
      set(ev, e, a) {
        ev.s.advance(1800);
        const now = ev.s.game.time, ok = check(a, 'medicine', { difficulty: DC.routine, now }).ok, pay = ok ? 10 + (e.seed % 8) : 0;
        ev.s.people.opinions.add(e.people[0].p.id, e.people[0].p.name, ok ? 'set my arm' : 'hurt my arm', ok ? 35 : -10, now, 90);
        if (ok) ev.s.reputation.deed('hero', 2, 1);
        if (pay) pays(ev, pay);
        answered(e, now);
        return ok ? `It goes in with a sound you both hear. ${e.people[0].p.given} says a word, and begs your pardon for it, and lifts the arm, and looks at it going up. (${moneyWords(pay)})` : `${e.people[0].p.given} thanks you, rather white, and says that perhaps the barber was right.`;
      },
    },
  }),
  pupil: caller('pupil', 'student', 'Somebody very young, with a very large book, has been following you for some time, and now runs the last of it {from}.', () => '"Is it true? That you can? I have read all of it that there is, and nothing happens. Would you do some? Only a small one. I will stand well back."', {
    options: (_ev, e) => (e.done !== 'asked' ? [] : [{ id: `ev:${e.id}:show`, label: 'Show them something small (an hour)' }, { id: `ev:${e.id}:off`, label: 'Tell them to take up something safer' }]),
    acts: {
      show(ev, e, a) {
        ev.s.advance(3600);
        const now = ev.s.game.time, skill = ev.s.living.most('magic') ?? 'spell.evocation', ok = check(a, skill, { difficulty: DC.easy, now, learn: 2 }).ok;
        ev.s.people.opinions.add(e.people[0].p.id, e.people[0].p.name, 'showed me magic', 35, now, 90);
        if (ok) pays(ev, 6 + (e.seed % 7));
        ev.s.reputation.deed('academic', ok ? 2 : 1, 1);
        answered(e, now);
        return ok ? 'A light, about the size of a pea, on the end of a finger. You had forgotten that it was wonderful. They pay you with everything in one pocket, and go off holding the finger up in front of them.' : 'You explain it, which is harder than doing it; and then you try to do it, and that is harder too. "Oh," they say, writing it down, "so it is not only me."';
      },
      off(ev, e) {
        answered(e, ev.s.game.time);
        return '"That is what everybody says who can," they say, and go away with the book.';
      },
    },
  }),
};
