/**
 * The army's events (from 10 December 2026; game/events.ts, game/law/desertion.ts): in a realm at war,
 * a patrol on the road and a camp by it. A deserter of that realm may be known and taken; to anyone
 * else the sergeant gives news of the war and work, and a camp takes them into service.
 */
import { Skills } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import type { Resident } from '../../world/population';
import { TEMPLATE_BY_ID } from '../quests/templates';
import { RATIONS } from '../law/desertion';
import { moneyWords, type QuestOption, type RoleRef } from '../quests';
import type { EventData, EventPerson, Events } from '../events';
import type { EventKindDef } from './kind';
import { chebXY } from '../../util';

/** A realm at war (game/economy/realms.ts): its patrols on the roads, its camps by them (weights); a deserter known by a patrol's sergeant, and by a camp's soldiers (each hour near it). */
export const WAR_W = { patrol: 3, camp: 1.5 }, KNOWN_PATROL = 0.5, KNOWN_CAMP = 0.5;
/** A month's service with the army, and its pay (copper). */
export const ENLIST_D = 30, ENLIST_PAY = 60;

/** The realm an event's soldiers serve (kept in its tie). */
export function realmOf(ev: Events, e: EventData): { id: string; name: string } {
  void ev;
  const [id, ...name] = (e.tie ?? '').split('|');
  return { id, name: name.join('|') || 'the realm' };
}

/** The soldiers of an event, as residents. */
export function soldiers(ev: Events, e: EventData): Resident[] {
  return e.people.filter((x) => x.part === 'sergeant' || x.part === 'soldier').map((x) => ev.resident(x.p.id)).filter((r): r is Resident => !!r);
}

/** A deserter known: the soldiers come to take them (world/strife.ts; taken, game/law/desertion.ts). */
export function seize(ev: Events, e: EventData, by: Resident): void {
  const g = ev.s.game;
  e.done = 'seize';
  e.ends = g.time + 3600;
  g.say(`${by.p.given} stares at you. "I know that face. You are the one who ran from the colours of ${realmOf(ev, e).name}! Take the deserter!" (Yield to go quietly.)`);
  for (const r of soldiers(ev, e)) ev.s.strife.start(r, 'arrest', 'player', g.time);
}

/** What the sergeant offers: news of the war, work, and service (or, to a deserter of the realm, the term served). */
function sergeant(ev: Events, e: EventData, x: EventPerson): QuestOption[] {
  if (x.part !== 'sergeant' || e.done === 'seize') return [];
  const out: QuestOption[] = [{ id: `ev:${e.id}:news`, label: 'Ask what news there is of the war' }];
  if (!e.quest) out.push({ id: `ev:${e.id}:dispatch`, label: 'Ask whether there is work to be had' });
  const deserter = ev.s.desertion.d?.state !== 'cleared' && ev.s.desertion.d?.realm.id === realmOf(ev, e).id;
  if (e.kind === 'camp') out.push(deserter ? { id: `ev:${e.id}:surrender`, label: `Give yourself up as a deserter, and serve out your term (${ENLIST_D} days)` } : { id: `ev:${e.id}:enlist`, label: `Take service with the army for a month (${ENLIST_D} days, ${moneyWords(ENLIST_PAY)})` });
  return out;
}

const ACTS: EventKindDef['acts'] = {
    news(ev, e, _a) {
      const x = e.people[0];
        const [lon, lat] = ev.s.travel.party();
        const lines = ev.s.realms.talk(lon, lat).slice(0, 2);
        return `${x.p.given} spits. ${lines.length ? `"${lines.join(' ')}"` : '"Marching, digging, waiting. That is all the war is, most days."'}`;
    },
    dispatch(ev, e, _a) {
      const x = e.people[0];
        const t = TEMPLATE_BY_ID.get('war_dispatch'), h = ev.s.quests.hereKey();
        const giver: RoleRef = { kind: 'person', id: x.p.id, name: 'sergeant', given: x.p.given, means: 'middling', siteId: null, siteName: realmOf(ev, e).name };
        const q = t ? ev.s.quests.make(t, giver, ev.s.quests.countryOf(h.key), e.seed, h) : null;
        if (!q) return `"Nothing for a stranger. Move along."`;
        ev.s.quests.take(q);
        e.quest = q.id;
        return `"Can you ride, or walk fast? Take this to the garrison at ${q.words.town}; they will pay you for it." (${q.title})`;
    },
    surrender(ev, e, _a) {
      const x = e.people[0];
          ev.end(e);
          return ev.s.desertion.serve(`You walk up to ${x.p.given} and give your name and your old company.`);
    },
    enlist(ev, e, a) {
        ev.end(e);
        if (!ev.s.justice.jail(ENLIST_D, RATIONS)) return '';
        a.get(Inventory)?.earn(ENLIST_PAY);
        a.get(Skills)?.gain('polearms', 2);
        a.changed();
        const realm = realmOf(ev, e);
        ev.s.reputation.deed('warrior', 3, 3, { realm });
        ev.s.factions.book.deed({ id: `realm:${realm.id}`, kind: 'realm', name: realm.name }, 'served in its army', 15, ev.s.game.time);
        return `You take the coin and serve a month with the army of ${realm.name}: drill, marches and short rations. At the end of it you are paid ${moneyWords(ENLIST_PAY)} and let go.`;
    },
};

export const PATROL: EventKindDef = {
  async place(ev, e, say) {
    const g = ev.s.game;
      const realm = ev.warHere();
      if (!realm) return false;
      e.tie = `${realm.id}|${realm.name}`;
      // (Everyone made first, then set down together: a person set down before an await may be
      // gone from the people about by the time the event is on.)
      const camp = e.kind === 'camp';
      const sgt = { part: 'sergeant', p: await ev.folk('sergeant', 'sergeant', { rough: true, template: 'guard', female: false }) };
      const men: EventPerson[] = [];
      for (let i = 0; i < (camp ? 4 : 2); i++) men.push({ part: 'soldier', p: await ev.folk('soldier', 'soldier', { rough: true, template: 'guard' }) });
      const sut = camp ? { part: 'sutler', p: await ev.folk('sutler', 'sutler', { template: 'merchant' }) } : null;
      e.people.push(sgt);
      const r = ev.setDown(e, sgt, camp ? 10 : 14, camp ? 18 : 24, !camp);
      if (!r) return false;
      for (const x of men) {
        e.people.push(x);
        const rx = ev.s.people.summon(x.p, g, { x: r.x, y: r.y, z: null }, 1, camp ? 5 : 2, () => g.dice.random());
        if (rx) Object.assign(x.p, { home: { x: rx.x, y: rx.y, z: null }, at: { x: rx.x, y: rx.y, z: null } });
        if (rx && !camp) x.p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at: { x: g.px, y: g.py, z: null } }];
      }
      if (sut) {
        e.people.push(sut);
        const rs = ev.s.people.summon(sut.p, g, { x: r.x, y: r.y, z: null }, 2, 4, () => g.dice.random());
        if (rs) Object.assign(sut.p, { home: { x: rs.x, y: rs.y, z: null }, at: { x: rs.x, y: rs.y, z: null } });
        say(`The camp of an army of ${realm.name} lies by the way ${ev.dir(r)}: tents, cookfires and soldiers at their gear, with a sutler selling to them.`);
      } else say(`A patrol of ${realm.name} comes along the road ${ev.dir(r).replace('to the', 'from the')}, spears on their shoulders: a sergeant and his men.`);
      return true;
  },
  tick(ev, e) {
    const g = ev.s.game, now = g.time;
      const x = e.people[0], r = ev.resident(x.p.id);
      if (!r || e.done === 'seize') {
        if (e.done === 'seize' && soldiers(ev, e).every((y) => !y.fight)) ev.end(e);
        return;
      }
      if (!e.done) {
        for (const y of e.people) y.p.plan[0].at = { x: g.px, y: g.py, z: null };
        if (chebXY(r.x, r.y, g.px, g.py) <= 2 && r.z === g.z) {
          const realm = realmOf(ev, e);
          if (ev.s.desertion.d?.realm.id === realm.id && ev.s.desertion.knows(r, KNOWN_PATROL)) {
            seize(ev, e, r);
            return;
          }
          e.done = 'stopped';
          e.ends = Math.min(e.ends, now + 1800);
          for (const y of e.people) y.p.plan[0].at = { x: r.x, y: r.y, z: null };
          g.say(`${x.p.given} the sergeant looks you over. "Patrol of ${realm.name}. Seen anything of the enemy on the road?" (Talk to ${x.p.given}.)`);
        }
      }
      return;
  },
  options: sergeant,
  acts: ACTS,
};

export const CAMP: EventKindDef = {
  place: PATROL.place,
  tick(ev, e) {
    const g = ev.s.game, now = g.time;
      if (e.done === 'seize') {
        if (soldiers(ev, e).every((y) => !y.fight)) ev.end(e);
        return;
      }
      const hour = Math.floor(now / 3600), near = soldiers(ev, e).find((y) => y.z === g.z && chebXY(y.x, y.y, g.px, g.py) <= 8 && g.isVisible(y.x, y.y));
      const realm = realmOf(ev, e);
      if (near && e.done !== `looked:${hour}` && ev.s.desertion.d?.realm.id === realm.id) {
        e.done = `looked:${hour}`;
        if (ev.s.desertion.knows(near, KNOWN_CAMP)) seize(ev, e, near);
      }
      return;
  },
  options: sergeant,
  acts: ACTS,
};
