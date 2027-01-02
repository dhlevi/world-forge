/**
 * The events of the road and the wilds (game/events.ts): a carter with a wheel off, a wounded
 * traveller, a shepherd's child whose flock a beast is at, a pedlar, a merchant's caravan, and a
 * pilgrim who has lost the way.
 */
import { mulberry32 } from '@worldforge/core/gen/rng';
import { check, DC } from '../../actors/checks';
import { Skills } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import { healthOf } from '../../world/folk-fight';
import { an, listAnd } from '../../util';
import { GOOD, GOODS } from '../../actors/data/goods';
import { TEMPLATE_BY_ID } from '../quests/templates';
import { moneyWords, type RoleRef } from '../quests';
import type { EventData, Events } from '../events';
import type { EventKindDef } from './kind';
import { makesFor } from './shared';

/** The beast at a shepherd child's flock, in words. */
export function beastName(ev: Events, e: EventData): string {
  void ev;
  const id = (e as EventData & { beast?: string }).beast ?? 'wolf';
  return id.replace(/_/g, ' ');
}

export const CART: EventKindDef = {
  async place(ev, e, say) {
      const x = { part: 'carter', p: await ev.folk('carter', 'carter', { template: 'carter' }) };
      e.people.push(x);
      const r = ev.setDown(e, x, 10, 20);
      if (!r) return false;
      e.left = ev.s.traces.leave('cart', { x: r.x + 2, y: r.y }, { held: true, who: `a carter called ${x.p.given}` }).id;
      say(`${ev.dir(r).replace(/^to/, 'To')}, a carter waves both arms at you: a wheel has come off their cart.`);
      return true;
  },
  options: (ev, e) => (e.done ? [] : [{ id: `ev:${e.id}:help`, label: 'Help mend the wheel (Carpentry or Strength, half an hour)' }]),
  acts: {
    help(ev, e, a) {
      const now = ev.s.game.time;
      const x = e.people[0];
        ev.s.advance(1800);
        const sk = a.get(Skills);
        const skill = (sk?.effective('carpentry') ?? 0) >= (sk?.effective('athletics') ?? 0) ? 'carpentry' : 'athletics';
        const r = check(a, skill, { difficulty: DC.routine, now });
        e.done = 'helped';
        if (r.ok || r.grade === 'near') {
          e.mended = true;
          const pay = 6 + (e.seed % 10);
          a.get(Inventory)?.earn(pay);
          ev.s.people.opinions.add(x.p.id, x.p.name, 'helped me on the road', 20, now, 30);
          a.changed();
          e.ends = Math.min(e.ends, now + 900);
          return `Between you, you get the wheel back on. ${x.p.given} thanks you, and pays you ${moneyWords(pay)}.`;
        }
        ev.s.people.opinions.add(x.p.id, x.p.name, 'tried to help', 5, now, 30);
        return `You struggle with it for half an hour, but the wheel will not go back on. ${x.p.given} thanks you for trying, and will wait for someone with the tools.`;
    },
  },
};

export const WOUNDED: EventKindDef = {
  async place(ev, e, say) {
    const now = ev.s.game.time;
      const x = { part: 'wounded', p: await ev.folk('wounded', 'traveller') };
      e.people.push(x);
      const r = ev.setDown(e, x, 8, 18);
      if (!r) return false;
      // Hurt on the road (by robbers), and down.
      healthOf(r, now).hurt({ kind: 'cut', sev: 6, cause: 'robbers on the road', region: 'legs', now });
      r.plight = 'down';
      r.plightAt = now;
      const hurt = healthOf(r, now).shows(2);
      say(`Someone lies at the side of the way ${ev.dir(r)}, and calls out weakly for help.${hurt.length ? ` ${hurt.join('; ')}.` : ''}`);
      return true;
  },
  tick(ev, e) {
    const g = ev.s.game, now = g.time;
      const x = e.people[0], r = ev.resident(x.p.id);
      if (!r || e.done) return;
      if (ev.s.people.opinions.of(x.p.id, now) >= 15) {
        e.done = 'tended';
        const pay = 5 + (e.seed % 8);
        ev.s.player?.get(Inventory)?.earn(pay);
        ev.s.player?.changed();
        g.say(`${x.p.given} grips your hand. "Bless you. Take this; it is all the robbers left me." (${moneyWords(pay)})`);
        r.plight = undefined;
        e.ends = Math.min(e.ends, now + 1800);
      }
      return;
  },
};

export const WOLFBOY: EventKindDef = {
  async place(ev, e, say) {
    const g = ev.s.game;
      const beast = (ev.s.quests.countryOf(ev.s.quests.hereKey().key)?.beasts ?? []).find((b) => /wolf|bear|lynx|fox|lion|hyena|wolverine/.test(b.id))?.id ?? 'wolf';
      const x = { part: 'boy', p: await ev.folk('boy', 'shepherd', { age: 11 + Math.floor(g.dice.random() * 4) }) };
      e.people.push(x);
      const r = ev.setDown(e, x, 8, 16, true);
      if (!r) return false;
      e.done = undefined;
      (e as EventData & { beast?: string }).beast = beast;
      say(`A shepherd's child comes running toward you ${ev.dir(r).replace('to the', 'from the')}, out of breath.`);
      return true;
  },
  tick(ev, e, near) {
    const g = ev.s.game;
      const x = e.people[0], r = makesFor(ev, e);
      if (!e.done && near(r)) {
        e.done = 'asked';
        g.say(`"There is ${an(beastName(ev, e))} at our flock, over the hill! Please, will you help us?" (Talk to ${x.p.given}.)`);
        x.p.plan[0].at = x.p.home;
      }
      return;
  },
  options: (ev, e) => (e.done === 'hunt' ? [] : [{ id: `ev:${e.id}:hunt`, label: `I will deal with the ${beastName(ev, e)}.` }]),
  acts: {
    hunt(ev, e, _a) {
      const g = ev.s.game, now = g.time;
      const x = e.people[0];
        const t = TEMPLATE_BY_ID.get('job_bounty');
        if (!t) return '';
        const giver: RoleRef = { kind: 'person', id: x.p.id, name: 'shepherd', given: x.p.given, means: 'poor', siteId: null, siteName: 'the country', lon: undefined, lat: undefined };
        const h = ev.s.quests.hereKey();
        const c = ev.s.quests.countryOf(h.key);
        let q = null;
        for (let i = 0; i < 20 && !q; i++) {
          const made = ev.s.quests.make(t, giver, c, e.seed + i, h);
          if (made && made.roles.prey?.species === beastName(ev, e).replace(/ /g, '_')) q = made;
        }
        q ??= ev.s.quests.make(t, giver, c, e.seed, h);
        if (!q) return 'There is nothing you can do here.';
        // A child's flock, today: no more to it than the beast.
        q.deep = false;
        q.flags = [];
        ev.s.quests.take(q);
        // Today, before the flock is lost.
        q.deadline = now + 86400;
        e.done = 'hunt';
        e.quest = q.id;
        e.ends = now + 86400;
        return `"Thank you! Over that way. Come back and tell me when it is done." (${q.title}, today.)`;
    },
  },
};

export const PEDLAR: EventKindDef = {
  async place(ev, e, say) {
      const x = { part: 'pedlar', p: await ev.folk('pedlar', 'pedlar', { template: 'merchant' }) };
      e.people.push(x);
      const r = ev.setDown(e, x, 8, 16);
      if (!r) return false;
      say(`A pedlar with a heavy pack sits by the way ${ev.dir(r)}, wares spread on a cloth.`);
      return true;
  },
};

export const CARAVAN: EventKindDef = {
  async place(ev, e, say) {
    const g = ev.s.game;
      const m = { part: 'merchant', p: await ev.folk('merchant', 'merchant', { template: 'merchant' }) };
      e.people.push(m);
      const r = ev.setDown(e, m, 8, 16);
      if (!r) return false;
      for (let i = 0; i < 2; i++) {
        const o = { part: 'outrider', p: await ev.folk('outrider', 'outrider', { rough: true, female: false, template: 'idle' }) };
        e.people.push(o);
        const ro = ev.s.people.summon(o.p, g, { x: r.x, y: r.y, z: null }, 1, 3, () => g.dice.random());
        if (ro) Object.assign(o.p, { home: { x: ro.x, y: ro.y, z: null }, at: { x: ro.x, y: ro.y, z: null } });
      }
      // What it carries, along the busiest trade of the road here (E3).
      const [lon, lat] = ev.s.travel.party();
      e.cargo = ev.s.markets.caravan(lon, lat, mulberry32(e.seed)) ?? undefined;
      const load = e.cargo ? `, bound from ${e.cargo.from} to ${e.cargo.to} with ${listAnd(e.cargo.goods.map((x) => GOODS[GOOD.get(x.good)!].name))}` : '';
      say(`A merchant's caravan has halted by the way ${ev.dir(r)}: a laden wagon${load}, its outriders watering the horses.`);
      return true;
  },
};

export const LOST: EventKindDef = {
  async place(ev, e, say) {
      const x = { part: 'lost', p: await ev.folk('lost', 'pilgrim', { template: 'idle' }) };
      e.people.push(x);
      const r = ev.setDown(e, x, 8, 16, true);
      if (!r) return false;
      say(`Someone ${ev.dir(r)} hails you and hurries over, looking about them: a traveller who has lost the way.`);
      return true;
  },
  options: (ev, e) => (e.done ? [] : [{ id: `ev:${e.id}:way`, label: 'Set them on the right way (Survival or Cartography)' }]),
  acts: {
    way(ev, e, a) {
      const now = ev.s.game.time;
      const x = e.people[0];
        const sk = a.get(Skills);
        const skill = (sk?.effective('cartography') ?? 0) > (sk?.effective('survival') ?? 0) ? 'cartography' : 'survival';
        const r = check(a, skill, { difficulty: DC.easy, now });
        e.done = 'helped';
        e.ends = Math.min(e.ends, now + 1200);
        if (!r.ok && r.grade !== 'near') {
          ev.s.people.opinions.add(x.p.id, x.p.name, 'sent me the wrong way', -10, now, 30);
          return `You point the way as best you can; ${x.p.given} sets off, and you are not at all sure it was right.`;
        }
        const pay = 2 + (e.seed % 6);
        a.get(Inventory)?.earn(pay);
        a.changed();
        ev.s.people.opinions.add(x.p.id, x.p.name, 'set me on my way', 20, now, 30);
        return `You show ${x.p.given} the way, with the landmarks to look for. "Bless you." (${moneyWords(pay)}) If the road frightens them, they may ask you to see them there (ask after work).`;
    },
  },
};
