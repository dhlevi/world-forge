/**
 * Those who come to the wanderer's homestead (docs/design/homestead.md, H7; game/home-world.ts says who
 * and when): a traveller asking a bed for the night, a beggar, a hawker with a pack, robbers, the realm's
 * tax-collector, the realm's men when the tax was refused, and settlers asking leave to live close by.
 *
 * Proposed numbers, to tune in play.
 */
import { check, DC } from '../../actors/checks';
import { Inventory } from '../../actors/items/inventory';
import { defOf, itemName, type Item } from '../../actors/items/item';
import { spoilStage } from '../../actors/items/spoil';
import type { SteadWalls } from '@worldforge/core/local/steads';
import { chebXY, cap } from '../../util';
import { DAY_COPPER } from '../../world/law';
import { background } from '../../app/errors';
import { moneyWords, type QuestOption } from '../quests';
import type { EventData, EventPerson, Events } from '../events';
import type { EventKindDef } from './kind';
import type { Homestead } from '../homestead';

const DAY = 86400;
/** What a guest leaves for a night's bed (copper), and a beggar is given. */
const GUEST_LEAVES = [2, 6], ALMS = 2;
/** The collector's price to look away (a share of the tax), and how often he takes it (in 100). */
const BRIBE = 0.35, BRIBED = 60;

const home = (ev: Events): Homestead | undefined => ev.s.homeWorld.here() ?? ev.s.homesteads.list.find((h) => chebXY(h.x, h.y, ev.s.game.px, ev.s.game.py) <= 80);
const beside = (ev: Events, e: EventData, d = 2) => {
  const g = ev.s.game, r = ev.resident(e.people[0].p.id);
  return r && r.present && r.z === g.z && chebXY(r.x, r.y, g.px, g.py) <= d ? r : null;
};
/** Food carried that could be shared: ready to eat, and not turned. */
export const sharable = (inv: Inventory | undefined): Item | undefined => inv?.d.items.find((i) => (defOf(i).food?.kcal ?? 0) > 0 && !defOf(i).food?.raw && spoilStage(i.def, i.aged) !== 'rotten');
const money = (ev: Events): number => ev.s.player?.get(Inventory)?.money() ?? 0;

/** One comes to the wanderer, with others about them. */
async function comes(ev: Events, e: EventData, folk: EventPerson[], min = 14, max = 26): Promise<boolean> {
  const g = ev.s.game;
  e.people.push(folk[0]);
  // (In open country they are seen from afar: set down farther off, beyond sight.)
  let r = ev.setDown(e, folk[0], min, max, true);
  for (const [a, b] of [[max, 45], [45, 70], [70, 95]]) r ??= ev.setDown(e, folk[0], a, b, true);
  if (!r) return false;
  for (const x of folk.slice(1)) {
    e.people.push(x);
    const rx = ev.s.people.summon(x.p, g, { x: r.x, y: r.y, z: null }, 1, 3, () => g.dice.random());
    if (rx) Object.assign(x.p, { home: { x: rx.x, y: rx.y, z: null }, at: { x: rx.x, y: rx.y, z: null }, plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: { x: g.px, y: g.py, z: null } }] });
  }
  return true;
}
/** They follow the wanderer about until they have said their piece. */
function hail(ev: Events, e: EventData, says: (given: string) => string): void {
  if (e.done) return;
  const g = ev.s.game;
  for (const x of e.people) x.p.plan[0].at = { x: g.px, y: g.py, z: null };
  const r = beside(ev, e);
  if (!r) return;
  e.done = 'asked';
  for (const x of e.people) x.p.plan[0].at = { x: r.x, y: r.y, z: null };
  g.say(says(r.p.given));
}
const from = (ev: Events, e: EventData): string => {
  const r = ev.resident(e.people[0].p.id);
  return r ? ev.dir(r).replace('to the', 'from the') : '';
};
/** Well or ill used here: what they say of it afterwards, to others and of the wanderer. */
function used(ev: Events, e: EventData, why: string, regard: number, fame: number): void {
  const h = home(ev), now = ev.s.game.time;
  for (const x of e.people) ev.s.people.opinions.add(x.p.id, x.p.name, why, regard, now, 60);
  if (h) ev.s.homeWorld.spokenOf(h, fame);
}

export const GUEST: EventKindDef = {
  async place(ev, e, say) {
    const trade = ['courier', 'pilgrim', 'journeyman', 'drover', 'minstrel', 'tinker'][e.seed % 6];
    if (!(await comes(ev, e, [{ part: 'guest', p: await ev.folk('guest', trade, { template: 'idle' }) }]))) return false;
    say(`Someone comes toward your homestead ${from(ev, e)}, on foot, with a bundle on a stick.`);
    return true;
  },
  tick(ev, e) {
    hail(ev, e, (n) => `"Good day to the house. I have been on the road since first light. Would you have a corner for a traveller to sleep in?" (Talk to ${n}.)`);
    // Morning: they are up and away, with something left behind.
    if (e.done === 'stays' && ev.s.game.time >= e.ends - 1800) {
      const pay = GUEST_LEAVES[0] + (e.seed % (GUEST_LEAVES[1] - GUEST_LEAVES[0] + 1)), x = e.people[0];
      e.done = 'helped';
      ev.s.player?.get(Inventory)?.earn(pay);
      ev.s.player?.changed();
      ev.s.game.say(`${x.p.given} is up and ready for the road, and leaves ${moneyWords(pay)} for the bed. "I will tell them on the road that there is a good house here."`);
      used(ev, e, 'gave me a bed for the night', 25, 4);
    }
  },
  options(_ev, e): QuestOption[] {
    if (e.done === 'stays') return [{ id: `ev:${e.id}:news`, label: 'What news do you bring from the road?' }];
    return e.done === 'asked' ? [{ id: `ev:${e.id}:stay`, label: 'You are welcome. Stay the night.' }, { id: `ev:${e.id}:no`, label: 'There is no room here. Be on your way.' }] : [];
  },
  acts: {
    stay(ev, e) {
      const now = ev.s.game.time, h = home(ev), x = e.people[0];
      e.done = 'stays';
      // Till a little after the next sunrise.
      e.ends = (Math.floor((now - 7.5 * 3600) / DAY) + 1) * DAY + 7.5 * 3600;
      const house = h && ev.s.homesteads.plans.find((p) => p.home === h.id && p.done), at = house ? { x: house.door[0], y: house.door[1], z: null } : { x: h?.x ?? ev.s.game.px, y: h?.y ?? ev.s.game.py, z: null };
      x.p.plan[0].at = at;
      return `"Bless you for it." ${x.p.given} sets down the bundle, and sits with a sigh.`;
    },
    news(ev, e) {
      return ev.s.talking.rumours({ p: e.people[0].p }).slice(0, 2).join(' ');
    },
    no(ev, e) {
      ev.leave(e);
      used(ev, e, 'turned me from the door', -6, 1);
      return `"As you like. It is a hard road." ${e.people[0].p.given} shoulders the bundle again.`;
    },
  },
};

export const BEGGAR: EventKindDef = {
  async place(ev, e, say) {
    if (!(await comes(ev, e, [{ part: 'beggar', p: await ev.folk('beggar', 'beggar', { template: 'beggar', rough: true, age: 40 + (e.seed % 30) }) }]))) return false;
    say(`A ragged figure comes slowly toward your homestead ${from(ev, e)}.`);
    return true;
  },
  tick(ev, e) {
    hail(ev, e, (n) => `"A crust, friend, or a copper? I have not eaten since yesterday." (Talk to ${n}.)`);
  },
  options(ev, e): QuestOption[] {
    if (e.done !== 'asked') return [];
    const f = sharable(ev.s.player?.get(Inventory));
    return [
      { id: `ev:${e.id}:feed`, label: f ? `Share your food (${itemName({ ...f, qty: 1 })})` : 'Share your food', why: f ? null : 'You carry nothing ready to eat.' },
      { id: `ev:${e.id}:alms`, label: `Give ${moneyWords(ALMS)}`, why: money(ev) < ALMS ? 'You have not the coin.' : null },
      { id: `ev:${e.id}:no`, label: 'There is nothing for you here.' },
    ];
  },
  acts: {
    feed(ev, e, a) {
      const inv = a.need(Inventory), f = sharable(inv);
      if (!f) return 'You have nothing to share.';
      if (f.uses && f.uses > 1) f.uses--;
      else if (f.qty > 1) f.qty--;
      else inv.drop(f.uid);
      a.changed();
      ev.leave(e);
      used(ev, e, 'fed me when I was hungry', 20, 2);
      ev.s.devotion.deed('alms');
      return `${e.people[0].p.given} eats it standing, every crumb. "The gods see it, if no one else does."`;
    },
    alms(ev, e, a) {
      if (!a.need(Inventory).pay(ALMS)) return 'You have not the coin.';
      a.changed();
      ev.leave(e);
      used(ev, e, 'gave me alms', 12, 2);
      ev.s.devotion.deed('alms');
      return '"Bless this house, and all in it."';
    },
    no(ev, e) {
      ev.leave(e);
      used(ev, e, 'sent me away hungry', -10, 1);
      return `${e.people[0].p.given} looks at you a moment, and turns back to the road.`;
    },
  },
};

export const HAWKER: EventKindDef = {
  async place(ev, e, say) {
    // (Trade "pedlar": their wares are shown as any pedlar's are, in the talk.)
    if (!(await comes(ev, e, [{ part: 'hawker', p: await ev.folk('hawker', 'pedlar', { template: 'merchant' }) }]))) return false;
    say(`A pedlar bent under a great pack comes up to your homestead ${from(ev, e)}, calling out the wares.`);
    return true;
  },
  tick(ev, e) {
    hail(ev, e, (n) => `"Needles, knives, ribbons, salt! Everything a house wants, and news for nothing." (Talk to ${n}.)`);
    if (e.done === 'asked' && !e.quest) {
      e.quest = '-';
      used(ev, e, 'let me show my wares', 4, 2);
    }
  },
};

export const RAIDERS: EventKindDef = {
  async place(ev, e, say) {
    const n = 2 + (e.seed % 3 === 0 ? 1 : 0), folk: EventPerson[] = [];
    for (let i = 0; i < n; i++) folk.push({ part: 'raider', p: await ev.folk('raider', i ? 'robber' : 'robber chief', { rough: true, template: 'bandit', ...(i ? {} : { female: false }) }) });
    if (!(await comes(ev, e, folk, 16, 26))) return false;
    const near = home(ev), nb = near ? ev.s.neighbours.of(near.id).length : 0;
    say(`${nb ? 'A shout goes up from your neighbours: strangers' : 'Strangers'} come at a quick walk toward your homestead ${from(ev, e)}, and they are armed.`);
    return true;
  },
  tick(ev, e) {
    const g = ev.s.game;
    if (e.done === 'set on') {
      if (e.people.map((x) => ev.resident(x.p.id)).every((r) => !r?.fight)) ev.end(e);
      return;
    }
    for (const x of e.people) x.p.plan[0].at = { x: g.px, y: g.py, z: null };
    if (!beside(ev, e, 5)) return;
    e.done = 'set on';
    e.ends = g.time + 3600;
    for (const x of e.people) {
      const r = ev.resident(x.p.id);
      if (r) ev.s.strife.start(r, 'rob', 'player', g.time);
    }
    g.say('"A snug little place. Let us see what you have put by." They spread out, weapons drawn. (Yield to hand over your purse.)');
  },
};

// ---- The realm --------------------------------------------------------------------------------------

const realmOf = (ev: Events): string => {
  const h = home(ev);
  return (h && ev.s.homeWorld.state(h).land?.realm?.name) ?? 'the realm';
};

export const TAXMAN: EventKindDef = {
  async place(ev, e, say) {
    const h = home(ev);
    if (!h) return false;
    e.tie = h.id;
    const folk = [{ part: 'taxman', p: await ev.folk('taxman', 'tax-collector', { female: false, age: 35 + (e.seed % 25) }) }];
    for (let i = 0; i < 2; i++) folk.push({ part: 'taxguard', p: await ev.folk('taxguard', "collector's guard", { rough: true, template: 'guard' }) });
    if (!(await comes(ev, e, folk))) return false;
    say(`Three riders come toward your homestead ${from(ev, e)}: one with a ledger under his arm, and two with spears.`);
    return true;
  },
  tick(ev, e) {
    const h = ev.s.homesteads.list.find((x) => x.id === e.tie);
    if (!h) return ev.end(e);
    hail(ev, e, (n) => `"${cap(realmOf(ev))}'s collector of taxes. This is a homestead on the realm's land, and it owes ${moneyWords(ev.s.homeWorld.owed(h))} for the half-year." He opens the ledger. (Talk to ${n}: pay, bargain, or refuse.)`);
  },
  options(ev, e, x): QuestOption[] {
    const h = ev.s.homesteads.list.find((y) => y.id === e.tie);
    if (x.part !== 'taxman' || !h || !(e.done === 'asked' || e.done === 'argued')) return [];
    const owed = ev.s.homeWorld.owed(h), have = money(ev), bribe = Math.max(3, Math.round(owed * BRIBE));
    return [
      { id: `ev:${e.id}:pay`, label: `Pay the tax (${moneyWords(owed)})`, why: have < owed ? `You have ${moneyWords(have)}.` : null },
      { id: `ev:${e.id}:part`, label: 'Pay what you have now, and the rest in a month', why: have < 1 ? 'You have nothing to pay with.' : have >= owed ? 'You have enough to pay it all.' : null },
      { id: `ev:${e.id}:less`, label: 'Argue it down: it is a poor place (Persuasion)', why: e.done === 'argued' ? 'He has heard your case.' : null },
      { id: `ev:${e.id}:bribe`, label: `Offer him ${moneyWords(bribe)} for himself, to have found nobody here`, why: have < bribe ? 'You have not the coin.' : null },
      { id: `ev:${e.id}:refuse`, label: 'Refuse. I owe the realm nothing.' },
    ];
  },
  acts: {
    pay(ev, e, a) {
      const h = ev.s.homesteads.list.find((x) => x.id === e.tie), owed = h ? ev.s.homeWorld.owed(h) : 0;
      if (!h || !a.need(Inventory).pay(owed)) return 'You have not the coin.';
      a.changed();
      const st = ev.s.homeWorld.state(h), realm = st.land?.realm;
      ev.s.homeWorld.settled(st);
      if (realm) ev.s.factions.book.deed({ id: `realm:${realm.id}`, kind: 'realm', name: realm.name }, 'pays the tax on a homestead', 3, ev.s.game.time);
      ev.leave(e);
      return `He counts it twice, and writes you a receipt. "Paid in full. Till the next half-year, then."`;
    },
    part(ev, e, a) {
      const h = ev.s.homesteads.list.find((x) => x.id === e.tie), inv = a.need(Inventory), have = inv.money();
      if (!h || !have) return 'You have nothing to pay with.';
      const owed = ev.s.homeWorld.owed(h);
      inv.pay(have);
      a.changed();
      ev.s.homeWorld.putOff(h, owed - have, 30);
      ev.leave(e);
      return `He takes the ${moneyWords(have)}, and writes. "${moneyWords(owed - have)} still owing. I will be back for it in a month. See that you have it."`;
    },
    less(ev, e, a) {
      const h = ev.s.homesteads.list.find((x) => x.id === e.tie), rx = ev.resident(e.people[0].p.id);
      if (!h) return '';
      const r = check(a, 'persuasion', { difficulty: DC.routine + 10, now: ev.s.game.time, mods: rx ? ev.s.attraction.mods(rx, 'persuasion') : [] });
      e.done = 'argued';
      if (!r.ok) return '"They all say so. The sum stands."';
      const t = ev.s.homeWorld.state(h).tax!, owed = ev.s.homeWorld.owed(h);
      t.owed = Math.max(4, Math.round(owed * (r.grade === 'fine' ? 0.5 : 0.7)));
      return `He looks about him, and sighs, and strikes out a line. "Call it ${moneyWords(t.owed)}. Do not tell your neighbours."`;
    },
    bribe(ev, e, a) {
      const h = ev.s.homesteads.list.find((x) => x.id === e.tie);
      if (!h) return '';
      const bribe = Math.max(3, Math.round(ev.s.homeWorld.owed(h) * BRIBE));
      if ((e.seed >>> 3) % 100 >= BRIBED) {
        const t = ev.s.homeWorld.state(h).tax!;
        t.owed = Math.round(ev.s.homeWorld.owed(h) * 1.25);
        e.done = 'argued';
        return `His face closes. "I will forget you said that, for ${moneyWords(t.owed)}."`;
      }
      if (!a.need(Inventory).pay(bribe)) return 'You have not the coin.';
      a.changed();
      ev.s.homeWorld.settled(ev.s.homeWorld.state(h));
      ev.leave(e);
      return 'The coins are gone into his sleeve before you see him move. "An empty hut, and no one in it," he says to his guards. "We are wasting daylight."';
    },
    refuse(ev, e) {
      const h = ev.s.homesteads.list.find((x) => x.id === e.tie);
      if (h) ev.s.homeWorld.refuse(h);
      ev.leave(e);
      return `He shuts the ledger. "I will write that down, word for word. ${cap(realmOf(ev))} does not come alone the second time."`;
    },
  },
};

export const BAILIFFS: EventKindDef = {
  async place(ev, e, say) {
    const h = home(ev);
    if (!h) return false;
    e.tie = h.id;
    const folk = [{ part: 'bailiff', p: await ev.folk('bailiff', "realm's bailiff", { rough: true, template: 'guard', female: false }) }];
    for (let i = 0; i < 3; i++) folk.push({ part: 'bailiff', p: await ev.folk('bailiff', "bailiff's man", { rough: true, template: 'guard' }) });
    if (!(await comes(ev, e, folk, 16, 28))) return false;
    say(`Four armed riders come toward your homestead ${from(ev, e)}, under the colours of ${realmOf(ev)}.`);
    return true;
  },
  tick(ev, e) {
    const g = ev.s.game, h = ev.s.homesteads.list.find((x) => x.id === e.tie);
    if (!h) return ev.end(e);
    if (e.done === 'seize') {
      // (Beaten off, or run from: they will be back.)
      if (e.people.map((x) => ev.resident(x.p.id)).every((r) => !r?.fight)) {
        if (ev.s.homeWorld.state(h).tax?.refused !== undefined) ev.s.homeWorld.menAgain(h);
        ev.end(e);
      }
      return;
    }
    hail(ev, e, (n) => `"By order of ${realmOf(ev)}: the tax on this place, refused, and as much again for the refusing. ${moneyWords(ev.s.homeWorld.owed(h) * 2)}. Or you come with us." (Talk to ${n}.)`);
    if (e.done === 'asked') {
      e.done = 'demanded';
      e.ends = g.time + 1800;
    } else if (e.done === 'demanded' && g.time > e.ends - 900) seize(ev, e);
  },
  options(ev, e): QuestOption[] {
    const h = ev.s.homesteads.list.find((x) => x.id === e.tie);
    if (e.done !== 'demanded' || !h) return [];
    const due = ev.s.homeWorld.owed(h) * 2;
    return [{ id: `ev:${e.id}:pay`, label: `Pay what they ask (${moneyWords(due)})`, why: money(ev) < due ? `You have ${moneyWords(money(ev))}.` : null }, { id: `ev:${e.id}:refuse`, label: 'Refuse again' }];
  },
  acts: {
    pay(ev, e, a) {
      const h = ev.s.homesteads.list.find((x) => x.id === e.tie);
      if (!h || !a.need(Inventory).pay(ev.s.homeWorld.owed(h) * 2)) return 'You have not the coin.';
      a.changed();
      cleared(ev, h);
      ev.leave(e);
      return '"That is an end of it. Next time, pay the man with the book: he is cheaper."';
    },
    refuse(ev, e) {
      seize(ev, e);
      return '"Then we take you." They draw. (Yield to go quietly.)';
    },
  },
};

function seize(ev: Events, e: EventData): void {
  const g = ev.s.game;
  e.done = 'seize';
  e.ends = g.time + 3600;
  for (const x of e.people) {
    const r = ev.resident(x.p.id);
    if (r) ev.s.strife.start(r, 'arrest', 'player', g.time);
  }
}

/** The refusal answered for: the charge struck out, and nothing owing till the next. */
function cleared(ev: Events, h: Homestead): void {
  const st = ev.s.homeWorld.state(h), town = ev.s.homeWorld.taxTown(st);
  if (town) ev.s.law.pardon('evasion');
  ev.s.homeWorld.settled(st);
}

/**
 * Taken by the bailiffs (game/law/justice.ts, `arrest`): what is owed twice over out of the purse; what is
 * wanting, out of the pens; and what is still wanting, in days in the town's gaol.
 */
export function takenByBailiffs(ev: Events): string {
  const h = home(ev), inv = ev.s.player?.get(Inventory);
  if (!h || !inv) return '';
  const st = ev.s.homeWorld.state(h), town = ev.s.homeWorld.taxTown(st);
  let due = ev.s.homeWorld.owed(h) * 2;
  const coin = Math.min(due, inv.money()), said: string[] = [];
  if (coin) {
    inv.pay(coin);
    due -= coin;
    said.push(`${moneyWords(coin)} from your purse`);
  }
  const taken = new Map<string, number>();
  for (const b of ev.s.stock.list.filter((x) => x.home === h.id)) {
    if (due <= 0) break;
    due -= b.kind === 'cow' ? 80 : b.kind === 'hen' || b.kind === 'duck' ? 4 : 25;
    taken.set(ev.s.stock.name(b), (taken.get(ev.s.stock.name(b)) ?? 0) + 1);
    ev.s.stock.remove(b);
  }
  for (const [name, n] of taken) said.push(n > 1 ? `${n} of your beasts (${name})` : `a ${name}`);
  ev.s.player?.changed();
  cleared(ev, h);
  const list = said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}` : said[0];
  if (due > 0 && town) {
    const days = Math.max(1, Math.ceil(due / DAY_COPPER));
    background(ev.s.prison.commit({ place: town, days, stocks: false, deserted: false, condemned: false, charge: 'refusing the realm its tax' }), 'the bailiffs');
    return `The bailiffs bind your hands${list ? `, take ${list},` : ''} and set you on a horse for ${town.name}: ${days} day${days === 1 ? '' : 's'} in the cells for the rest.`;
  }
  return `The bailiffs hold you while they go through the place, and take ${list ?? 'what there is'}. "Paid," says the one with the paper, and they ride off with it.`;
}

// ---- Settlers ---------------------------------------------------------------------------------------

export const SETTLERS: EventKindDef = {
  async place(ev, e, say) {
    const h = home(ev);
    if (!h) return false;
    e.tie = h.id;
    const st = ev.s.homeWorld.state(h), family = household(ev, h, e);
    const folk = family.slice(0, 5).map((p, i) => ({ part: i ? 'kin' : 'settler', p: { ...p, template: 'idle' } }));
    if (!(await comes(ev, e, folk))) return false;
    st.coming = undefined;
    say(`${folk.length > 1 ? 'A family comes' : 'Someone comes'} toward your homestead ${from(ev, e)}, with all they own on their backs${folk.length > 1 ? ' and in a handcart' : ''}.`);
    return true;
  },
  tick(ev, e) {
    hail(ev, e, (n) => `"We heard there was good land by here, and a house to be neighbour to. We would build, and keep to our own ground. Have we your leave?" (Talk to ${n}.)`);
  },
  options(_ev, e, x): QuestOption[] {
    return x.part === 'settler' && e.done === 'asked' ? [{ id: `ev:${e.id}:welcome`, label: 'You are welcome here. Choose your ground.' }, { id: `ev:${e.id}:no`, label: 'No. I came here to be alone.' }] : [];
  },
  acts: {
    welcome(ev, e) {
      const h = ev.s.homesteads.list.find((x) => x.id === e.tie);
      if (!h) return '';
      const n = ev.s.neighbours.settle(h, ev.s.neighbours.propose(e.seed, walls(ev, h)).site, culture(ev, h));
      if (!n) {
        ev.leave(e);
        return `They look about, and talk together, and shake their heads. "It is all too steep and too wet about here to build on. We thank you for the offer."`;
      }
      used(ev, e, 'gave us leave to settle', 25, 3);
      // Themselves from now on (game/neighbours.ts): the event lets go of them, and they walk to their ground.
      e.people = [];
      ev.end(e);
      const name = ev.s.neighbours.hamlet(h.id);
      return `They clasp your hand, one after another. "You will not be sorry for it." They go to choose their ground.${name ? ` With so many hearths about, folk will begin to call the place ${name}.` : ''}`;
    },
    no(ev, e) {
      ev.leave(e);
      used(ev, e, 'would not have us for neighbours', -8, 0);
      return '"Well. It is your land." They take up the handcart again.';
    },
  },
};

const walls = (ev: Events, h: Homestead): SteadWalls => {
  const own = ev.s.homesteads.plans.find((p) => p.home === h.id && p.done)?.kind ?? '';
  return own.startsWith('stone') ? 'stone' : own.startsWith('mud') ? 'adobe' : 'log';
};
const culture = (ev: Events, h: Homestead): number => ev.s.homeWorld.state(h).land?.culture ?? 0;
const household = (ev: Events, h: Homestead, e: EventData) => ev.s.neighbours.propose(e.seed, walls(ev, h)).people(culture(ev, h));
