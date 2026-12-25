/**
 * The party in a fight (docs/design/party.md, P2; game/combat/threats.ts, game/party/party-fight.ts, game/combat/mishaps.ts): foes who
 * go for the most immediate threat, whoever it is; orders; arrows, and blows gone astray; falling back, the fallen
 * bound up; robbers who weigh a company; and shares that count what was found.
 */
import { Health } from '../src/actors/health';
import { Skills } from '../src/actors/components/index';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import type { PlaySession } from '../src/game/session';
import type { Companion } from '../src/game/party/party';
import { heeds } from '../src/rules/party';
import { dares, folkShot, strayChance, threatScore, type Threat } from '../src/rules/threat';
import type { Resident } from '../src/world/population';
import { finish, flatSession, FX as CX, FY, logText, ok, person, townAt } from './harness';

/** Clear of the camp the fixture stands in. */
const FX = CX + 40;

const DAY = 86400, inv = (s: PlaySession) => s.player!.get(Inventory)!;
const byId = (s: PlaySession, id: string): Resident => s.people.person(id)!;
const bandit = (id: string, at: [number, number], o = {}) => person(id, 'robber', at, { template: 'bandit', homeId: 'band:t', ...o });
/** A friend taken into the company, with their skill at arms and what they carry. */
function take(s: PlaySession, id: string, o: { skill?: number; arms?: string[]; trade?: string } = {}): Companion {
  s.player!.get(Skills)!.effective = () => 60;
  const r = byId(s, id);
  s.company.choose(r, 'party:ask', 90);
  const c = s.company.of(id)!;
  if (o.skill !== undefined) c.p.skill = o.skill;
  if (o.trade) c.p.trade = o.trade;
  r.p = c.p;
  const i = r.actor.get(Inventory)!;
  for (const a of o.arms ?? []) {
    const it = makeItem(a, a === 'arrows' ? { qty: 24 } : {});
    if (a === 'arrows') i.put(makeItem('pack_small'), { at: 'back' });
    if (a === 'arrows' || i.put(it, { at: 'hand', hand: a.includes('bow') ? 'both' : 'right' })) i.stow(it);
  }
  return c;
}
/** The robbers about let the wanderer pass, as if they had robbed them today. */
const calm = (s: PlaySession) => {
  (s.strife as unknown as { robbedBy: Map<string, number> }).robbedBy.set('band:t', s.game.time);
  for (const r of s.people.all()) if (r.p.template === 'bandit') s.people.release(r);
};
const go = (s: PlaySession, n: number, dt = 1) => {
  for (let i = 0; i < n; i++) s.advance(dt);
};

// The rules.
{
  const t = (o: Partial<Threat>): Threat => ({ dist: 3, onMe: false, struckAgo: Infinity, danger: 0.5, helpless: false, current: false, weak: false, purse: false, ...o });
  ok(threatScore(t({ dist: 1 }), 'person') > threatScore(t({ dist: 5 }), 'person'), 'the nearer, the more pressing');
  ok(threatScore(t({ struckAgo: 1, onMe: true }), 'person') > threatScore(t({ current: true }), 'person'), 'whoever has just struck them, before the one they were at');
  ok(threatScore(t({ helpless: true, dist: 1 }), 'person') < threatScore(t({ dist: 10 }), 'person'), 'the fallen last');
  ok(threatScore(t({ purse: true }), 'robber') > threatScore(t({}), 'robber') && threatScore(t({ weak: true }), 'hunter') > threatScore(t({}), 'hunter'), 'a robber looks to the purse, a hunter to the weak');
  ok(dares(3, 1) && dares(2, 2) && !dares(2, 5), 'a band dares one alone, not a strong company');
  ok(strayChance(0) > strayChance(80) && folkShot(60, 5, 20, 0) > folkShot(20, 5, 20, 0) && folkShot(40, 5, 12, 0) > folkShot(40, 18, 12, 0), 'skill strays less and shoots better; far is harder');
  ok(heeds(60, 60, 0, 0.3) < heeds(0, 0, 0.5, 0.9), 'the well led heed sooner');
}

// Everyone goes for the most immediate threat, not the wanderer alone.
{
  const s = await flatSession({ at: [FX, FY], people: [person('tom', 'baker', [FX + 1, FY + 1]), bandit('rob', [FX + 4, FY]), person('gil', 'smith', [FX - 9, FY - 9])] });
  take(s, 'tom', { skill: 5, arms: ['spear'] });
  const rob = byId(s, 'rob'), tom = byId(s, 'tom');
  s.strife.start(rob, 'kill', 'player', s.game.time);
  // The wanderer keeps off; Tom is beside him and strikes.
  rob.x = tom.x + 1;
  rob.y = tom.y;
  s.game.px -= 6;
  s.threats.hit('rob', 'tom');
  go(s, 3);
  ok(rob.fight?.foe === 'tom', `struck by a companion, a robber turns on them (${rob.fight?.foe})`);
  ok(/turns on Tom|turns on the man/i.test(logText(s)), 'and it is told');
  ok(s.pursuer() !== null, 'nobody takes to the road while one of the company is fought');
  // Out of the way, he comes for the wanderer again.
  tom.plight = 'down';
  tom.fight = null;
  tom.actor.get(Health)!.senseless = () => true;
  s.game.px = rob.x - 3;
  s.game.py = rob.y;
  go(s, 5);
  ok(rob.fight?.foe === 'player' || rob.plight !== undefined, `the companion down, he comes for the wanderer (${rob.fight?.foe})`);
  s.dispose();
}
{
  // Folk against folk: no company in it at all.
  const s = await flatSession({ at: [FX, FY], people: [person('gil', 'smith', [FX + 20, FY]), person('ned', 'smith', [FX + 22, FY]), bandit('rob', [FX + 21, FY])] });
  const [gil, ned, rob] = ['gil', 'ned', 'rob'].map((x) => byId(s, x));
  s.strife.start(rob, 'kill', 'gil', s.game.time);
  s.strife.start(gil, 'defend', 'rob', s.game.time);
  s.strife.start(ned, 'defend', 'rob', s.game.time);
  gil.x = FX + 27;
  s.threats.hit('rob', 'ned');
  s.threats.run();
  ok(rob.fight?.foe === 'ned', 'a robber set on a townsman turns on the other who strikes him: it is in everyone');
  s.dispose();
}
{
  // A brawl is between two; the watch keep to the one they came for, unless set on.
  const s = await flatSession({ at: [FX, FY], sites: [townAt(FX, FY)], people: [person('gil', 'guard', [FX + 5, FY]), bandit('rob', [FX + 6, FY]), person('tom', 'baker', [FX + 1, FY + 1])] });
  take(s, 'tom', { skill: 30 });
  const gil = byId(s, 'gil'), rob = byId(s, 'rob'), tom = byId(s, 'tom');
  calm(s);
  s.strife.start(gil, 'arrest', 'player', s.game.time);
  go(s, 2);
  ok(!tom.fight, 'the company do not fight the watch');
  s.threats.run();
  ok(gil.fight?.foe === 'player', 'and the watch keep to the one they came for');
  s.strife.start(rob, 'kill', 'gil', s.game.time);
  s.threats.hit('gil', 'rob');
  s.threats.run();
  ok(gil.fight?.foe === 'rob' && gil.fight.first === 'player', 'set on by a robber, the guard turns on him, and does not forget');
  s.dispose();
}

// Orders.
{
  const s = await flatSession({ at: [FX, FY], people: [person('tom', 'baker', [FX + 1, FY + 1]), bandit('rob', [FX + 9, FY])] }), g = s.game;
  const c = take(s, 'tom', { skill: 50, arms: ['spear'] }), tom = byId(s, 'tom'), rob = byId(s, 'rob');
  calm(s);
  s.people.release(tom);
  s.people.shoved(rob, { x: FX + 9, y: FY, z: null });
  go(s, 2);
  ok(!tom.fight, 'following, they let a robber be who lets them be');
  const at = [tom.x, tom.y];
  s.company.fight.give('hold');
  s.strife.start(rob, 'kill', 'player', g.time);
  rob.x = FX + 9;
  g.px -= 4;
  go(s, 1);
  ok(tom.x === at[0] && tom.y === at[1] && c.order === 'hold', 'told to hold, they keep to their spot');
  s.company.fight.give('stand');
  c.next = c.next ? { ...c.next, at: 0 } : undefined;
  go(s, 2);
  ok(!tom.fight, 'told to stand down, no blow');
  s.company.fight.give('attack', undefined, 'rob');
  c.next = c.next ? { ...c.next, at: 0 } : undefined;
  go(s, 2);
  ok(tom.fight?.foe === 'rob' || !!rob.plight || s.people.dead.has('rob'), 'told to attack one, they go at them');
  s.company.fight.give('back');
  c.next = c.next ? { ...c.next, at: 0 } : undefined;
  go(s, 2);
  ok(!tom.fight, 'told to fall back, they break off');
  ok(/You call to Tom/i.test(logText(s)), 'an order is told');
  s.dispose();
}
{
  const s = await flatSession({ at: [FX, FY], sites: [townAt(FX, FY)], people: [person('tom', 'baker', [FX + 1, FY + 1]), person('gil', 'cooper', [FX + 4, FY])] });
  take(s, 'tom');
  ok(!!s.company.fight.whyNot('gil') && !!s.company.fight.whyNot('tom'), 'they will not be set on one who has done nothing, nor on their own');
  const acts = s.field.actions(byId(s, 'gil').x, byId(s, 'gil').y);
  ok(acts.some((a) => a.id === 'p:seton' && !!a.why), 'nor by a right-click');
  // Changing places.
  const tom = byId(s, 'tom'), g = s.game;
  s.people.shoved(tom, { x: g.px + 1, y: g.py, z: null });
  const x = g.px;
  g.move(1, 0);
  ok(g.px === x + 1 && tom.x === x, 'walking into one of the company, they change places');
  s.dispose();
}

// Arrows.
{
  const s = await flatSession({ at: [FX, FY], people: [person('tom', 'baker', [FX + 1, FY + 1]), bandit('rob', [FX + 12, FY])] }), g = s.game;
  take(s, 'tom', { skill: 70, arms: ['hunting_bow', 'arrows'], trade: 'archer for hire' });
  const tom = byId(s, 'tom'), rob = byId(s, 'rob'), i = tom.actor.get(Inventory)!;
  s.strife.wary = () => true;
  const had = i.d.items.find((x) => x.def === 'arrows')!.qty;
  s.company.fight.give('attack', undefined, 'rob');
  go(s, 30);
  const left = i.d.items.filter((x) => x.def === 'arrows').reduce((t, x) => t + x.qty, 0);
  ok(left < had && left >= had - 16, `an archer looses arrows from afar (${had - left})`);
  ok((rob.actor.get(Health)?.d.wounds.length ?? 0) > 0 || s.people.dead.has('rob'), 'and some strike');
  void g;
  s.dispose();
}
{
  // None through their own.
  const s = await flatSession({ at: [FX, FY], people: [person('tom', 'baker', [FX - 1, FY]), bandit('rob', [FX + 8, FY])] }), g = s.game;
  take(s, 'tom', { skill: 70, arms: ['hunting_bow', 'arrows'], trade: 'archer for hire' });
  const tom = byId(s, 'tom'), rob = byId(s, 'rob');
  s.people.shoved(tom, { x: g.px - 1, y: g.py, z: null });
  s.people.shoved(rob, { x: g.px + 8, y: g.py, z: null });
  s.rescue.join(tom, 'rob');
  ok(s.mishaps.shoot(tom, { id: 'rob', x: rob.x, y: rob.y }) === null, 'an archer does not loose through the wanderer');
  s.people.shoved(tom, { x: g.px - 1, y: g.py + 3, z: null });
  ok(s.mishaps.shoot(tom, { id: 'rob', x: rob.x, y: rob.y }) !== null, 'but does with the way clear');
  s.dispose();
}

// Blows gone astray, and the wanderer's own.
{
  const s = await flatSession({ at: [FX, FY], people: [person('tom', 'baker', [FX + 1, FY + 1]), bandit('rob', [FX + 1, FY])] }), g = s.game;
  take(s, 'tom');
  const tom = byId(s, 'tom');
  s.people.shoved(tom, { x: g.px + 1, y: g.py + 1, z: null });
  let n = 0;
  for (let i = 0; i < 400; i++) {
    const was = tom.actor.get(Health)?.d.wounds.length ?? 0;
    s.mishaps.wide('player', { x: g.px, y: g.py }, { x: g.px + 1, y: g.py }, { name: 'cut', kind: 'cut', sev: 0.5 }, 20);
    if ((tom.actor.get(Health)?.d.wounds.length ?? 0) > was || /catches|glances/.test(logText(s))) n++;
  }
  ok(n > 0, 'a blow gone wide may land on one beside the foe');
  ok(s.company.has('tom') || /no companion/.test(logText(s)), 'by mischance, they let it pass (or in the end do not)');
  s.dispose();
}
{
  const s = await flatSession({ at: [FX, FY], people: [person('tom', 'baker', [FX + 1, FY])] }), g = s.game;
  take(s, 'tom');
  const tom = byId(s, 'tom');
  ok(s.strife.forgives(tom) && s.company.has('tom'), 'fire or a flask that catches one of them: they stay');
  s.people.shoved(tom, { x: g.px + 1, y: g.py, z: null });
  s.company.betrayed(tom);
  ok(!s.company.has('tom'), 'struck on purpose, they are no companion');
  s.dispose();
}

// Hurt, they fall back; down, they are bound up, and get up again.
{
  const s = await flatSession({ at: [FX, FY], people: [person('tom', 'baker', [FX + 1, FY + 1]), person('sam', 'cooper', [FX - 1, FY + 1]), bandit('rob', [FX + 3, FY])] }), g = s.game;
  take(s, 'tom', { arms: ['spear'] });
  take(s, 'sam');
  const tom = byId(s, 'tom'), rob = byId(s, 'rob');
  s.rescue.join(tom, 'rob');
  ok(s.company.fight.breaks(tom) && !tom.fight && /Falling back/.test(logText(s)), 'their courage gone, they fall back, and say so');
  ok(!s.company.fight.breaks(rob), 'which a robber does not');
  s.people.kill(rob);
  const h = tom.actor.get(Health) ?? tom.actor.add(new Health(Health.fresh(70)));
  h.setNow(g.time);
  h.hurt({ kind: 'cut', sev: 8, region: 'arms', cause: 'a test', now: g.time });
  go(s, 12, 5);
  ok(h.d.wounds.some((w) => w.bandaged !== undefined), 'the fight over, the wound is bound');
  tom.plight = 'yielded';
  go(s, 1);
  ok(!tom.plight, 'none of the company kneels');
  s.dispose();
}

// Robbers weigh the company.
{
  const s = await flatSession({ at: [FX, FY], people: [person('tom', 'baker', [FX + 1, FY + 1]), person('sam', 'cooper', [FX - 1, FY + 1]), person('ann', 'cooper', [FX - 1, FY]), bandit('rob', [FX + 7, FY]), bandit('bob', [FX + 8, FY])] });
  for (const x of ['tom', 'sam', 'ann']) take(s, x, { skill: 60, arms: ['sword'] });
  for (const x of ['rob', 'bob']) s.people.release(byId(s, x));
  go(s, 3);
  ok(!byId(s, 'rob').fight && /look over your company/.test(logText(s)), 'two robbers think better of a company of four');
  s.dispose();
}

// Shares count what was found, and may be paid in it.
{
  const s = await flatSession({ at: [FX, FY], sites: [townAt(FX, FY)] });
  s.player!.get(Skills)!.effective = () => 60;
  inv(s).loseAll();
  inv(s).earn(500);
  const site = { id: 'c1', name: 'Onson', cultureIndex: 0 } as never, hall = { id: 'g', name: 'The Hall', kind: 'guild', role: 'guild:adventurers' } as never;
  const x = (await s.company.recruits(site, hall)).find((y) => y.sort === 'sellsword');
  if (!x) ok(false, 'a sellsword at the hall');
  else {
    s.company.hire(x, 'share', 28);
    const c = s.company.of(x.p.id)!;
    inv(s).loseAll();
    // Found: a mail shirt, and the purse empty.
    const mail = makeItem('mail_shirt', { quality: 'fine' });
    inv(s).stow(mail);
    const before = s.company.owes(c);
    ok(before === 0, 'nothing owed yet');
    // (The purse lost and the mail found: count from the emptied purse.)
    (s.company as unknown as { mark: number }).mark = 0;
    const others = s.company.goods().reduce((t, y) => t + y.worth, 0);
    for (let i = 0; i < 44; i++) s.advance(DAY / 4);
    ok(s.company.owes(c) > 0 && others > 0, `the week's find is shared: ${s.company.owes(c)} owed, with no coin to pay it`);
    ok(/coin and goods/.test(logText(s)) && /does not stretch/.test(logText(s)), 'and told, with what to do about it');
    const owed = s.company.owes(c), good = s.company.goods()[0];
    s.company.handOver(c, good.item.uid);
    ok(s.company.owes(c) === Math.max(0, owed - good.worth) && !inv(s).get(good.item.uid), `paid in goods: the ${good.name} for ${good.worth} of ${owed}`);
  }
  s.dispose();
}
finish('company in a fight');
