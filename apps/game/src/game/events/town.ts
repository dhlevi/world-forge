/**
 * The events of a town (game/events.ts): a thief running from a stall, a brawl, a house on fire, a
 * festival; after dark, footpads at work and a drunk spoiling for a fight; and the men of a house
 * come to collect a debt overdue to it (game/town/vice.ts).
 */
import { check, DC } from '../../actors/checks';
import { type Moodlet } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import { moneyWords } from '../quests';
import type { EventData, Events } from '../events';
import type { EventKindDef } from './kind';

/** The men of the house set on the wanderer (the debt stands). */
export function collectorsSetOn(ev: Events, e: EventData): void {
  const g = ev.s.game;
  e.done = 'beat';
  e.ends = g.time + 3600;
  for (const x of e.people) {
    const r = ev.resident(x.p.id);
    if (r) {
      ev.s.strife.start(r, 'brawl', 'player', g.time);
      if (r.fight) r.fight.began = true;
    }
  }
  g.say('The men of the house set about you.');
}

export const THIEF: EventKindDef = {
  async place(ev, e, say) {
    const g = ev.s.game;
      const victim = { part: 'victim', p: await ev.folk('victim', 'stallholder', { template: 'merchant' }) };
      const thief = { part: 'thief', p: await ev.folk('thief', 'cutpurse', { rough: true, template: 'bandit' }) };
      e.people.push(victim, thief);
      const rv = ev.setDown(e, victim, 6, 12);
      const rt = ev.setDown(e, thief, 4, 8);
      if (!rv || !rt) return false;
      ev.s.strife.flee(rt, g, false);
      say(`"Stop, thief!" A stall-holder ${ev.dir(rv)} points after someone running with a purse.`);
      return true;
  },
  tick(ev, e) {
    const g = ev.s.game, now = g.time;
      const t = e.people.find((x) => x.part === 'thief'), r = t && ev.resident(t.p.id);
      if (!r || e.done) return;
      if (r.plight === 'down' || r.plight === 'yielded' || r.plight === 'bound' || ev.s.people.dead.has(r.p.id)) {
        e.done = 'caught';
        const v = e.people.find((x) => x.part === 'victim')!;
        const pay = 8 + (e.seed % 10);
        ev.s.player?.get(Inventory)?.earn(pay);
        ev.s.people.opinions.add(v.p.id, v.p.name, 'caught the thief who robbed me', 30, now, 60);
        const town = ev.s.justice.settlement();
        if (town) ev.s.law.deed(town, 'caught a thief', 5, now);
        ev.s.reputation.deed('hero', 2, ev.s.reputation.seen() + 1, undefined, undefined, 'caught a thief in the market');
        ev.s.player?.changed();
        g.say(`${v.p.given} the stall-holder catches up, takes back the purse, and presses ${moneyWords(pay)} on you with thanks.`);
        e.ends = Math.min(e.ends, now + 1800);
      } else if (!r.present || r.gone) {
        e.done = 'escaped';
        g.say('The thief is gone among the streets.');
        ev.end(e);
      }
      return;
  },
};

export const BRAWL: EventKindDef = {
  async place(ev, e, say) {
    const g = ev.s.game, now = g.time;
      const a = { part: 'brawler', p: await ev.folk('brawler', 'labourer', { rough: true, female: false }) };
      const b = { part: 'brawler', p: await ev.folk('brawler', 'carter', { rough: true, female: false }) };
      e.people.push(a, b);
      const ra = ev.setDown(e, a, 8, 14);
      if (!ra) return false;
      const rb = ev.s.people.summon(b.p, g, { x: ra.x, y: ra.y, z: null }, 1, 2, () => g.dice.random());
      if (!rb) return false;
      ev.s.strife.start(ra, 'brawl', rb.p.id, now);
      ev.s.strife.start(rb, 'brawl', ra.p.id, now);
      say(`Shouts ${ev.dir(ra)}: two men have come to blows.`);
      return true;
  },
  tick(ev, e) {
      if (e.people.every((x) => {
        const r = ev.resident(x.p.id);
        return !r || !r.fight;
      })) ev.end(e);
      return;
  },
};

export const FIRE: EventKindDef = {
  async place(ev, e, say) {
      const x = { part: 'householder', p: await ev.folk('householder', 'cooper') };
      e.people.push(x);
      const r = ev.setDown(e, x, 8, 16);
      if (!r) return false;
      say(`Smoke rises ${ev.dir(r)}, and someone is crying "Fire!" and calling for buckets.`);
      return true;
  },
  options: (ev, e) => (e.done ? [] : [{ id: `ev:${e.id}:buckets`, label: 'Help with the buckets (Athletics, an hour)' }]),
  acts: {
    buckets(ev, e, a) {
      const now = ev.s.game.time;
      const x = e.people[0];
        ev.s.advance(3600);
        const r = check(a, 'athletics', { difficulty: DC.routine, now });
        e.done = 'helped';
        const town = ev.s.justice.settlement();
        if (town) ev.s.law.deed(town, 'helped put out a fire', r.ok ? 10 : 5, now);
        ev.s.reputation.deed('hero', r.ok ? 3 : 2, ev.s.reputation.seen() + 2, undefined, undefined, 'helped put out a fire');
        ev.s.people.opinions.add(x.p.id, x.p.name, 'helped save my house', r.ok ? 35 : 15, now, 60);
        e.ends = Math.min(e.ends, now + 900);
        return r.ok ? 'An hour of hauling water, and the fire is out; the house is blackened, but stands. The street will remember who helped.' : 'You haul water until your arms burn; the fire is put out at last, though the roof is lost.';
    },
  },
};

export const FESTIVAL: EventKindDef = {
  async place(ev, e, say) {
    const now = ev.s.game.time;
      const town = ev.s.justice.settlement();
      if (!town) return false;
      const p = ev.s.player;
      if (p) ev.s.world.bus.send('actor.moodlet', { id: 'festival', text: 'A festival in town', value: 3, until: now + 86400 } satisfies Moodlet, { to: p.id });
      say(`It is a festival day in ${town.name}: garlands over the doors, music in the square, and everyone out in their best.`);
      return true;
  },
};

export const CRY: EventKindDef = {
  async place(ev, e, say) {
    const g = ev.s.game, now = g.time;
      const v = { part: 'victim', p: await ev.folk('victim', 'clerk') };
      e.people.push(v);
      const rv = ev.setDown(e, v, 7, 13);
      if (!rv) return false;
      for (let i = 0; i < 2; i++) {
        const f = { part: 'footpad', p: await ev.folk('footpad', 'footpad', { rough: true, female: false, template: 'bandit' }) };
        f.p.homeId = `footpads:${e.id}`;
        e.people.push(f);
        const rf = ev.s.people.summon(f.p, g, { x: rv.x, y: rv.y, z: null }, 1, 2, () => g.dice.random());
        if (rf) {
          // At them with fists and cudgels; the one set upon fends them off as best they can (world/strife.ts).
          ev.s.strife.start(rf, 'brawl', rv.p.id, now);
          if (!rv.fight) ev.s.strife.start(rv, 'defend', rf.p.id, now);
        }
      }
      if (!e.people.some((x) => x.part === 'footpad' && ev.resident(x.p.id))) return false;
      say(`A cry from the dark ${ev.dir(rv)}: "Help! Thieves!" Two shapes have someone against a wall.`);
      return true;
  },
  tick(ev, e) {
    const g = ev.s.game, now = g.time;
      if (e.done) return;
      const v = e.people.find((x) => x.part === 'victim')!, rv = ev.resident(v.p.id);
      const pads = e.people.filter((x) => x.part === 'footpad').map((x) => ev.resident(x.p.id));
      const beaten = pads.every((r) => !r || !r.present || r.plight === 'down' || r.plight === 'yielded' || r.plight === 'bound' || r.plight === 'fleeing' || ev.s.people.dead.has(r.p.id));
      if (!rv || ev.s.people.dead.has(v.p.id)) {
        e.done = 'lost';
        ev.end(e);
      } else if (beaten && pads.some((r) => r && (r.plight || ev.s.people.dead.has(r.p.id)))) {
        e.done = 'saved';
        const pay = 10 + (e.seed % 12);
        ev.s.player?.get(Inventory)?.earn(pay);
        ev.s.player?.changed();
        ev.s.people.opinions.add(v.p.id, v.p.name, 'saved me from footpads', 40, now, 90);
        const town = ev.s.justice.settlement();
        if (town) ev.s.law.deed(town, 'beat off footpads in the street', 8, now);
        ev.s.reputation.deed('warrior', 3, ev.s.reputation.seen() + 1, undefined, undefined, 'beat off footpads in the street');
        ev.s.reputation.deed('hero', 2, ev.s.reputation.seen() + 1);
        g.say(`${v.p.given} clutches your arm, shaking. "They would have cut my throat. Here, take this, all I have on me." (${moneyWords(pay)})`);
        e.ends = Math.min(e.ends, now + 1200);
      } else if (beaten) {
        e.done = 'gone';
        ev.end(e);
      }
      return;
  },
};

export const DRUNK: EventKindDef = {
  async place(ev, e, say) {
      const x = { part: 'drunk', p: await ev.folk('drunk', 'labourer', { rough: true, female: false }) };
      e.people.push(x);
      const r = ev.setDown(e, x, 8, 14, true);
      if (!r) return false;
      say(`A drunk lurches out of a doorway ${ev.dir(r)}, bellowing a song, and catches sight of you.`);
      return true;
  },
  tick(ev, e, near) {
    const g = ev.s.game, now = g.time;
      const x = e.people[0], r = ev.resident(x.p.id);
      if (!r || e.done) return;
      x.p.plan[0].at = { x: g.px, y: g.py, z: null };
      if (near(r)) {
        e.done = 'swung';
        g.say(`${x.p.given} squints at you. "You! You were looking at me." He swings a fist.`);
        ev.s.strife.start(r, 'brawl', 'player', now);
        x.p.plan[0].at = x.p.home;
      }
      return;
  },
  options: (ev, e) => (e.done ? [] : [{ id: `ev:${e.id}:calm`, label: 'Talk him down (Persuasion)' }]),
  acts: {
    calm(ev, e, a) {
      const now = ev.s.game.time;
      const x = e.people[0];
        const r = check(a, 'persuasion', { difficulty: DC.easy, now });
        e.done = r.ok ? 'calmed' : 'swung';
        const rr = ev.resident(x.p.id);
        if (r.ok) {
          x.p.plan[0].at = x.p.home;
          e.ends = Math.min(e.ends, now + 900);
          return `You laugh it off and stand him a word of sense; ${x.p.given} sways, decides he likes you after all, and wanders off singing.`;
        }
        if (rr) ev.s.strife.start(rr, 'brawl', 'player', now);
        return `"Don't you tell me what to do!" ${x.p.given} swings at you.`;
    },
  },
};

export const COLLECTOR: EventKindDef = {
  async place(ev, e, say) {
      const debt = ev.collectorDebt();
      if (!debt) return false;
      e.tie = debt.placeId;
      for (let i = 0; i < 2; i++) {
        const x = { part: i ? 'heavy' : 'collector', p: await ev.folk(i ? 'heavy' : 'collector', 'labourer', { rough: true, female: false }) };
        x.p.household = debt.placeName;
        e.people.push(x);
        ev.setDown(e, x, 10, 18, true);
      }
      if (!e.people.some((x) => ev.resident(x.p.id))) return false;
      debt.chased++;
      say(`Two hard-looking men come up the street toward you, and do not look away: men of ${debt.placeName}, come about your debt.`);
      return true;
  },
  tick(ev, e, near) {
    const g = ev.s.game, now = g.time;
      const x = e.people[0], r = ev.resident(x.p.id);
      if (!r) return;
      if (!e.done) {
        for (const y of e.people) y.p.plan[0].at = { x: g.px, y: g.py, z: null };
        if (near(r)) {
          const debt = ev.s.vice.debtTo(e.tie ?? '');
          if (!debt) {
            e.done = 'paid';
            ev.end(e);
            return;
          }
          e.done = 'demanded';
          e.ends = now + 600;
          g.say(`${x.p.given} plants himself in your way. "${debt.placeName} sends us. You owe ${moneyWords(debt.owed)}. Pay it now, or we take it out of you."`);
        }
      } else if (e.done === 'beat' && e.people.every((y) => {
        const ry = ev.resident(y.p.id);
        return !ry || !ry.fight;
      })) ev.end(e);
      return;
  },
  options(ev, e) {
    if (e.done && e.done !== 'demanded') return [];
    const debt = ev.s.vice.debtTo(e.tie ?? '');
    return debt ? [{ id: `ev:${e.id}:settle`, label: `Pay what you owe (${moneyWords(debt.owed)})` }, { id: `ev:${e.id}:time`, label: 'Ask for more time (Persuasion)' }] : [];
  },
  acts: {
    settle(ev, e, a) {
      const x = e.people[0];
        const owed = ev.s.vice.debtTo(e.tie ?? '')?.owed ?? 0;
        const paid = ev.s.vice.pay(e.tie ?? '');
        a.changed();
        if (paid >= owed) {
          ev.leave(e);
          return `You count out ${moneyWords(paid)}. ${x.p.given} weighs it in his hand. "A pleasure. Come and play again."`;
        }
        ev.s.vice.extend(e.tie ?? '', 3);
        ev.leave(e);
        return paid ? `You give them all you have, ${moneyWords(paid)}. "That is a start. Three days for the rest, and then we come again."` : '"Nothing? Three days, then. Find it."';
    },
    time(ev, e, a) {
      const now = ev.s.game.time;
      const x = e.people[0];
        const rx = ev.resident(x.p.id);
        const r = check(a, 'persuasion', { difficulty: DC.hard, now, mods: rx ? ev.s.attraction.mods(rx, 'persuasion') : [] });
        if (r.ok) {
          ev.s.vice.extend(e.tie ?? '', 7);
          ev.leave(e);
          return `You talk them round. ${x.p.given} shrugs. "A week. The house is patient, once."`;
        }
        collectorsSetOn(ev, e);
        return '"We have heard that one before." They come at you.';
    },
  },
};
