/**
 * More of the road's people (game/events.ts; backlog T1, from 17 December 2026): the wardens who
 * ride the roads of a realm at peace, and a company of pilgrims on their way to a shrine.
 *
 * - **Wardens** (a warden and two men; on a road, only where the realm is not at war, which has its
 *   army's patrols instead: game/events/army.ts): they stop the wanderer to look them over and ask
 *   their business. A notorious face (game/law/reputation.ts) they know half the time, and would take
 *   to the nearest court: yield and be fined on the road (the warden's fine), or fight them (an
 *   assault on the realm's men). To anyone else: how the road is (robbers, beasts, the realm's
 *   news), and work (a bounty, a place to clear), as the boards would give.
 * - **Pilgrims** (a priest or friar and three to five of the faithful, resting by the way): bound for
 *   a shrine in a town along the road. They give the news of the way they came, ask alms (a few
 *   coppers: thanks, and their faith thinks better of the wanderer), and the priest blesses one who
 *   asks: against a curse that a blessing lifts (game/magic/cursing.ts), free to one who gave alms.
 *
 * Proposed numbers, to tune in play.
 */
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { Inventory } from '../../actors/items/inventory';
import { TEMPLATE_BY_ID } from '../quests/templates';
import { moneyWords, type QuestOption, type RoleRef } from '../quests';
import type { EventData, EventPerson, Events } from '../events';
import type { EventKindDef } from './kind';
import { chebXY } from '../../util';

/** How often (weights, on a road): wardens in a realm at peace, and pilgrims anywhere. */
export const WAYFARER_W = { wardens: 2, pilgrims: 1.5 };
/** A notorious face known by the warden; the warden's fine (copper); alms asked (copper). */
export const KNOWN_WARDEN = 0.5, WARDEN_FINE = 30, ALMS = 3;

const near = (ev: Events, e: EventData, d = 2) => {
  const g = ev.s.game, r = ev.resident(e.people[0].p.id);
  return r && r.z === g.z && chebXY(r.x, r.y, g.px, g.py) <= d ? r : null;
};

/** Sets down an event's leader, and the rest about them. */
async function company(ev: Events, e: EventData, lead: EventPerson, rest: EventPerson[], min: number, max: number, comes: boolean): Promise<boolean> {
  const g = ev.s.game;
  e.people.push(lead);
  const r = ev.setDown(e, lead, min, max, comes);
  if (!r) return false;
  for (const x of rest) {
    e.people.push(x);
    const rx = ev.s.people.summon(x.p, g, { x: r.x, y: r.y, z: null }, 1, 3, () => g.dice.random());
    if (rx) Object.assign(x.p, { home: { x: rx.x, y: rx.y, z: null }, at: { x: rx.x, y: rx.y, z: null } });
    if (rx && comes) x.p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at: { x: g.px, y: g.py, z: null } }];
  }
  return true;
}

export const WARDENS: EventKindDef = {
  async place(ev, e, say) {
    const realm = ev.s.desertion.here();
    e.tie = realm ? `${realm.id}|${realm.name}` : '';
    const lead = { part: 'warden', p: await ev.folk('warden', 'road warden', { rough: true, template: 'guard', female: false }) };
    const men: EventPerson[] = [];
    for (let i = 0; i < 2; i++) men.push({ part: 'man', p: await ev.folk('man', "warden's man", { rough: true, template: 'guard' }) });
    if (!(await company(ev, e, lead, men, 14, 24, true))) return false;
    const r = ev.resident(lead.p.id);
    say(`Riders come along the road ${r ? ev.dir(r).replace('to the', 'from the') : ''}: the wardens of the road${realm ? ` of ${realm.name}` : ''}, a warden and his men.`);
    return true;
  },
  tick(ev, e) {
    const g = ev.s.game, now = g.time;
    if (e.done === 'seize') {
      if (e.people.map((x) => ev.resident(x.p.id)).every((y) => !y?.fight)) ev.end(e);
      return;
    }
    if (e.done) return;
    for (const y of e.people) y.p.plan[0].at = { x: g.px, y: g.py, z: null };
    const r = near(ev, e);
    if (!r) return;
    e.done = 'stopped';
    e.ends = Math.min(e.ends, now + 1800);
    for (const y of e.people) y.p.plan[0].at = { x: r.x, y: r.y, z: null };
    // A notorious face, known (the same each time for this warden).
    const roll = (e.seed % 1000) / 1000;
    if (ev.s.reputation.notorious() && roll < KNOWN_WARDEN) {
      e.done = 'known';
      g.say(`${r.p.given} the warden looks hard at you. "I know that face, from the notices. You will come with us to answer for it." (Talk to ${r.p.given}: pay the fine on the road, or refuse.)`);
      return;
    }
    g.say(`${r.p.given} the warden reins in. "Wardens of the road. Your business on it?" He looks you over, and nods you on. (Talk to ${r.p.given}.)`);
  },
  options(ev, e, x): QuestOption[] {
    if (x.part !== 'warden' || e.done === 'seize') return [];
    if (e.done === 'known') {
      const money = ev.s.player?.get(Inventory)?.money() ?? 0;
      return [
        { id: `ev:${e.id}:fine`, label: `Pay the warden's fine, here on the road (${moneyWords(WARDEN_FINE)})`, why: money < WARDEN_FINE ? `It is ${moneyWords(WARDEN_FINE)}.` : null },
        { id: `ev:${e.id}:refuse`, label: 'Refuse to go with them' },
      ];
    }
    const out: QuestOption[] = [{ id: `ev:${e.id}:road`, label: 'Ask how the road is ahead' }];
    if (!e.quest) out.push({ id: `ev:${e.id}:work`, label: 'Ask whether the wardens have work for a sword' });
    return out;
  },
  acts: {
    road(ev, e) {
      const x = e.people[0];
      const [lon, lat] = ev.s.travel.party();
      const lines = ev.s.realms.talk(lon, lat).slice(0, 1);
      const beasts = (ev.s.quests.countryOf(ev.s.quests.hereKey().key)?.beasts ?? []).filter((b) => /wolf|bear|lion|boar|wyvern|troll|ogre/.test(b.id)).map((b) => SPECIES_BY_ID.get(b.id)?.plural ?? b.id.replace(/_/g, ' '));
      const robbers = ev.s.markets.banditsNear(lon, lat);
      const bits = [
        robbers ? 'Robbers are bad on the roads about this month: a band works the woods hereabouts. Go in company if you can, and by day.' : 'Quiet, of late. We keep it so.',
        beasts.length ? `Watch for ${beasts[0]} off the road.` : '',
        ...lines,
      ].filter(Boolean);
      return `${x.p.given} shrugs. "${bits.join(' ')}"`;
    },
    work(ev, e) {
      const x = e.people[0];
      const h = ev.s.quests.hereKey(), country = ev.s.quests.countryOf(h.key);
      const giver: RoleRef = { kind: 'person', id: x.p.id, name: 'road warden', given: x.p.given, means: 'middling', siteId: null, siteName: e.tie?.split('|')[1] || 'the road' };
      for (const id of ['job_clear', 'job_bounty']) {
        const t = TEMPLATE_BY_ID.get(id);
        const q = t ? ev.s.quests.make(t, giver, country, e.seed, h) : null;
        if (!q) continue;
        ev.s.quests.take(q);
        e.quest = q.id;
        return `"There is, for one who can use that." ${x.p.given} tells you of it. (${q.title})`;
      }
      return '"Nothing the wardens cannot see to. Good road to you."';
    },
    fine(ev, e, a) {
      const inv = a.get(Inventory), x = e.people[0];
      if (!inv?.pay(WARDEN_FINE)) return 'You have not the coin.';
      a.changed();
      e.done = 'fined';
      e.ends = Math.min(e.ends, ev.s.game.time + 600);
      return `You count ${moneyWords(WARDEN_FINE)} into ${x.p.given}'s hand. He writes something in a little book. "Paid. Keep out of trouble on my road."`;
    },
    refuse(ev, e) {
      const g = ev.s.game, r = ev.resident(e.people[0].p.id);
      e.done = 'seize';
      e.ends = g.time + 3600;
      for (const y of e.people) {
        const ry = ev.resident(y.p.id);
        if (ry) ev.s.strife.start(ry, 'arrest', 'player', g.time);
      }
      return `"Then we take you." ${r?.p.given ?? 'The warden'} draws, and his men with him. (Yield to go quietly.)`;
    },
  },
};

export const PILGRIMS: EventKindDef = {
  async place(ev, e, say) {
    const lead = { part: 'priest', p: await ev.folk('priest', ev.s.game.dice.random() < 0.5 ? 'friar' : 'priest', { template: 'idle' }) };
    const rest: EventPerson[] = [];
    const n = 3 + (e.seed % 3);
    for (let i = 0; i < n; i++) rest.push({ part: 'pilgrim', p: await ev.folk('pilgrim', 'pilgrim', { template: 'idle' }) });
    if (!(await company(ev, e, lead, rest, 8, 16, false))) return false;
    const [lon, lat] = ev.s.travel.party();
    const to = ev.s.markets.caravan(lon, lat, () => (e.seed % 997) / 997)?.to;
    e.tie = to ?? '';
    const r = ev.resident(lead.p.id);
    say(`A company of pilgrims rests by the way ${r ? ev.dir(r) : ''}, staffs and bundles at their feet${to ? `, bound for the shrine at ${to}` : ''}, a ${lead.p.trade} among them.`);
    return true;
  },
  options(ev, e, x): QuestOption[] {
    const out: QuestOption[] = [];
    if (x.part === 'priest') out.push({ id: `ev:${e.id}:news`, label: 'Ask where they are bound, and what news they bring' });
    if (!e.done?.includes('alms')) out.push({ id: `ev:${e.id}:alms`, label: `Give alms to the pilgrims (${moneyWords(ALMS)})`, why: (ev.s.player?.get(Inventory)?.money() ?? 0) < ALMS ? 'You have not the coin.' : null });
    if (x.part === 'priest' && ev.s.cursing.blessable().length) out.push({ id: `ev:${e.id}:bless`, label: "Ask the priest's blessing against your curse", why: ev.s.reputation.known('mage') >= 15 ? 'He knows you for a worker of magic, and will not.' : null });
    return out;
  },
  acts: {
    news(ev, e) {
      const x = e.people[0];
      const [lon, lat] = ev.s.travel.party();
      const lines = ev.s.realms.talk(lon, lat).slice(0, 2);
      return `"To ${e.tie ? `the shrine at ${e.tie}` : 'the shrine'}, to pray for the sick we left at home," ${x.p.given} says. ${lines.length ? `"On the way we heard: ${lines.join(' ')}"` : '"The roads have been kind to us, the gods be thanked."'}`;
    },
    alms(ev, e, a) {
      const inv = a.get(Inventory), x = e.people[0], now = ev.s.game.time;
      if (!inv?.pay(ALMS)) return 'You have not the coin.';
      a.changed();
      e.done = `${e.done ?? ''}alms`;
      for (const y of e.people) ev.s.people.opinions.add(y.p.id, y.p.name, 'gave us alms on the road', 12, now, 30);
      ev.s.devotion.deed('alms');
      const faith = x.p.faith;
      if (faith) ev.s.factions.book.deed({ id: `faith:${faith}`, kind: 'faith', name: faith }, 'gave alms to pilgrims', 3, now);
      return `You give ${moneyWords(ALMS)} into the common purse. "Bless you," they say, all together, and ${x.p.given} makes the sign over you.`;
    },
    bless(ev, e) {
      const x = e.people[0];
      const gave = !!e.done?.includes('alms');
      if (!gave && (ev.s.player?.get(Inventory)?.money() ?? 0) < ALMS) return `${x.p.given} hesitates: "A little for the road, friend, and I will." (Give alms first.)`;
      const cs = ev.s.cursing.blessable();
      if (!gave) ev.s.player?.get(Inventory)?.pay(ALMS);
      for (const c of cs) ev.s.cursing.liftPlayer(c, null);
      e.done = `${e.done ?? ''}alms,bless`;
      return `${x.p.given} lays a hand on your head and prays over you a long while, the pilgrims murmuring with him. When he is done, the weight of the curse is gone.`;
    },
  },
};

/**
 * Bounty hunters (docs/design/justice.md, J4): two of them, on the roads and in the wilds of a realm
 * whose gaol the wanderer broke out of, with a warrant. They come straight for the wanderer, tell
 * them so, and set on them to take them: yielded or beaten down, they cart them to the nearest
 * prison (game/law/justice.ts, `arrest`) for the term left and more.
 */
export const HUNTERS: EventKindDef = {
  async place(ev, e, say) {
    const f = ev.s.prison.fugitive;
    if (!f) return false;
    e.tie = f.prison;
    const lead = { part: 'hunter', p: await ev.folk('hunter', 'bounty hunter', { rough: true, template: 'guard', female: false }) };
    const mate = { part: 'hunter', p: await ev.folk('hunter', 'bounty hunter', { rough: true, template: 'guard' }) };
    if (!(await company(ev, e, lead, [mate], 14, 24, true))) return false;
    const r = ev.resident(lead.p.id);
    say(`Two riders come ${r ? ev.dir(r).replace('to the', 'from the') : ''} at a hard pace, hard-faced, with manacles at their saddles.`);
    return true;
  },
  tick(ev, e) {
    const g = ev.s.game;
    if (e.done === 'seize') {
      if (!ev.s.prison.fugitive || e.people.map((x) => ev.resident(x.p.id)).every((y) => !y?.fight)) ev.end(e);
      return;
    }
    for (const y of e.people) y.p.plan[0].at = { x: g.px, y: g.py, z: null };
    const r = near(ev, e, 4);
    if (!r) return;
    e.done = 'seize';
    e.ends = g.time + 3600;
    for (const y of e.people) {
      const ry = ev.resident(y.p.id);
      if (ry) ev.s.strife.start(ry, 'arrest', 'player', g.time);
    }
    g.say(`"That is the one broke out of ${e.tie || 'gaol'}," says ${r.p.given}. "There is a price on you. Come quietly, or come over a saddle." (Yield to go quietly.)`);
  },
};
