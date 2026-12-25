/**
 * The party (docs/design/party.md, P1; game/party/party.ts): those for hire, their terms and pay, following and
 * waiting, coming to the wanderer's aid, leaving only where it is safe, saving; and friends who come when asked.
 */
import { Health } from '../src/actors/health';
import { Skills } from '../src/actors/components/index';
import { Inventory } from '../src/actors/items/inventory';
import { exportParts, importParts } from '../src/game/session-parts';
import type { PlaySession } from '../src/game/session';
import type { SiteInfo, SitePlace } from '../src/worker/protocol';
import { leads, mostFor, owedBy, wageOn, whyNotCome } from '../src/rules/party';
import { checkSave } from '../src/game/migrate';
import { contentOf } from '../src/game/content';
import { cheb } from '../src/util';
import { flatSession, finish, FX, FY, logText, ok, person, townAt } from './harness';

const DAY = 86400;
const inv = (s: PlaySession) => s.player!.get(Inventory)!;
const site = { id: 'c1', name: 'Onson', tier: 'town', cultureIndex: 0, places: [] } as unknown as SiteInfo;
const place = (kind: string, role?: string) => ({ id: `${kind}:${role ?? ''}`, name: 'The Hall', kind, role }) as unknown as SitePlace;
const said = logText;
const lead = (s: PlaySession, n: number) => {
  s.player!.get(Skills)!.effective = () => n;
};
/** Days going by a quarter at a time, as in play. */
const days = (s: PlaySession, n: number) => {
  for (let i = 0; i < n * 4; i++) s.advance(DAY / 4);
};

// The rules.
ok(leads(0) === 1 && leads(15) === 2 && leads(60) === 5 && mostFor(5, 0) === 2 && mostFor(5, 90) === 5 && mostFor(0, 90) === 0, 'how many one can lead, by Leadership and the world\'s option');
ok(wageOn('wage', 28) === 28 && wageOn('both', 28) === 14 && wageOn('share', 28) === 0 && owedBy(DAY * 10, DAY * 3, 10) === 70 && owedBy(0, DAY, 10) === 0, 'wages by their terms');
ok(contentOf(undefined).companions === 5 && contentOf({ companions: 99 } as never).companions === 8 && contentOf({ companions: 0 } as never).companions === 0, 'the option: five if not said, none to eight');
ok(!!whyNotCome(person('kid', 'child', [0, 0], { age: 12 }), 90) && !!whyNotCome(person('a', 'baker', [0, 0]), 20) && !whyNotCome(person('a', 'baker', [0, 0]), 45) && !whyNotCome(person('a', 'baker', [0, 0], { tie: 'sibling' }), 25), 'who will come for reasons of their own');

// Hiring, following, waiting.
{
  const s = await flatSession({ sites: [townAt(FX, FY)] }), g = s.game;
  lead(s, 45);
  const list = await s.company.recruits(site, place('guild', 'guild:adventurers')), again = await s.company.recruits(site, place('guild', 'guild:adventurers'));
  const usual = list.filter((x) => !['healer', 'scout', 'mage'].includes(x.sort)).length;
  ok(usual >= 2 && usual <= 5 && list.length - usual <= 1 && JSON.stringify(list) === JSON.stringify(again), `two to five at the hall, and one of the rarer sort at most, the same when asked again (${list.map((x) => x.sort).join(', ')})`);
  ok((await s.company.recruits(site, place('smith'))).length === 0, 'none at a smithy');
  const x = list.find((y) => y.sort === 'sellsword') ?? list[0];
  inv(s).loseAll();
  ok(!!s.company.whyNotHire(x, 'wage'), 'no coin, no hire');
  inv(s).earn(5000);
  const before = inv(s).money();
  s.company.hire(x, 'wage', 7);
  ok(s.company.has(x.p.id) && before - inv(s).money() === 3 * x.wage, `hired: three days paid in hand (${3 * x.wage})`);
  ok(!(await s.company.recruits(site, place('guild', 'guild:adventurers'))).some((y) => y.p.id === x.p.id), 'and no longer to be found at the hall');
  s.advance(1);
  const r = s.people.person(x.p.id)!;
  ok(!!r?.present && cheb(r, g.px, g.py) <= 3 && s.state.party.length === 1, 'set down beside the wanderer, and shown at the side of the map');
  const their = r.actor.get(Inventory)!, armed = (x.sort === 'porter' ? ['staff'] : x.sort === 'spear' ? ['spear', 'round_shield', 'padded_coat', 'coif'] : ['sword', 'heater_shield', 'mail_shirt', 'helm']);
  ok(armed.every((d) => their.d.items.some((i) => i.def === d && (i.loc?.at === 'hand' || i.loc?.at === 'worn'))), `armed as their sort is (${their.d.items.map((i) => `${i.def} ${i.loc?.at}`).join(', ')})`);
  g.px += 12;
  s.advance(12);
  ok(cheb(r, g.px, g.py) <= 5, `they follow (${cheb(r, g.px, g.py)} tiles off)`);
  s.advance(10);
  ok(cheb(r, g.px, g.py) <= 1, 'and come up');
  const y = list.find((z) => z !== x)!;
  s.company.hire(y, y.sort === 'sellsword' ? 'share' : 'wage', 28);
  s.advance(5);
  const r2 = s.people.person(y.p.id)!;
  ok(!!r2?.present && !(r2.x === r.x && r2.y === r.y), 'two together, each on their own tile');
  // Waiting.
  const c = s.company.of(x.p.id)!;
  s.company.order(c, 'wait');
  const at = [r.x, r.y];
  g.px += 14;
  s.advance(20);
  ok(r.x === at[0] && r.y === at[1], 'told to wait, they stay');
  s.company.order(c, 'come');
  s.advance(20);
  s.advance(10);
  ok(cheb(r, g.px, g.py) <= 2, 'and come again when called');
  // Their wounds are kept, and saved, and mend.
  const h = new Health(Health.fresh(70));
  r.actor.add(h);
  h.setNow(g.time);
  h.hurt({ kind: 'cut', sev: 3, cause: 'a test', now: g.time });
  const wounds = h.d.wounds.length;
  s.people.clear();
  s.advance(2);
  ok(s.people.person(x.p.id)?.actor.get(Health)?.d.wounds.length === wounds && wounds > 0, 'put away and set down again, they are as they were, wounds and all');
  const bad = checkSave(JSON.parse(JSON.stringify(s.snapshot())) as Record<string, unknown>);
  ok(!bad.length, `a game saved with a party can be read again (${bad.join('; ') || 'sound'})`);
  const parts = JSON.parse(JSON.stringify(exportParts(s)));
  importParts(s, parts);
  s.people.clear();
  s.advance(2);
  ok(s.company.list.length === 2 && s.people.person(x.p.id)?.actor.get(Health)?.d.wounds.length === wounds && !!s.people.person(x.p.id)?.present, 'saved and loaded');
  s.dispose();
}

// Pay, late pay, the contract's end, and nobody leaving in the wild.
{
  const s = await flatSession({ sites: [townAt(FX, FY)] }), g = s.game;
  lead(s, 45);
  inv(s).loseAll();
  inv(s).earn(5000);
  const [a, b] = (await s.company.recruits(site, place('guild', 'guild:warriors')));
  s.company.hire(a, 'wage', 28);
  s.company.hire(b, 'both', 28);
  const m0 = inv(s).money();
  inv(s).earn(300);
  days(s, 10.25);
  ok(/The company has made .*each to/.test(said(s)), 'a share of what was made, reckoned by the week');
  ok(m0 + 300 - inv(s).money() >= 7 * a.wage + 100, `and the week's wages paid (${m0 + 300 - inv(s).money()})`);
  // No coin: they grumble, then give notice; but in the wild they stay.
  inv(s).loseAll();
  const sites = s.justice.settlement.bind(s.justice);
  s.justice.settlement = () => null as never;
  days(s, 16);
  const c = s.company.of(a.p.id)!;
  ok(!!c && c.notice === 'pay' && !!c.grumbled && !!s.company.danger(), 'unpaid, they give notice, yet stay while in the wild');
  ok(s.people.opinions.of(a.p.id, g.time) < 0, 'and think the less of the wanderer');
  inv(s).earn(5000);
  // (And fed, that being the other half of it: scripts/company-keep-test.ts.)
  for (const x of s.company.list) x.hunger = 0;
  days(s, 0.25);
  ok(!s.company.of(a.p.id)?.notice, 'paid, they think again');
  days(s, 4);
  ok(s.company.has(a.p.id) && g.time > s.company.of(a.p.id)!.until!, 'their time up in the wild, they stay with it still');
  s.justice.settlement = sites;
  days(s, 0.25);
  ok(!s.company.list.length && /time is up|leaves you here/.test(said(s)), 'and take their leave in the town');
  s.dispose();
}

// A friend asked in talk; more than can be led; set on.
{
  const s = await flatSession({ sites: [townAt(FX, FY)], people: [person('tom', 'baker', [FX + 2, FY]), person('sam', 'cooper', [FX - 2, FY]), person('ann', 'weaver', [FX, FY + 3]), person('rob', 'robber', [FX + 6, FY + 2], { template: 'bandit' })] }), g = s.game;
  lead(s, 0);
  const tom = s.people.person('tom')!, sam = s.people.person('sam')!, ann = s.people.person('ann')!;
  ok(s.company.options(tom, 10).length === 0 && !!s.company.options(tom, 35)[0].why && !s.company.options(tom, 60)[0].why, 'a stranger is not asked; an acquaintance will not; a friend will');
  s.company.choose(tom, 'party:ask', 60);
  s.company.choose(sam, 'party:ask', 60);
  ok(s.company.list.length === 2 && /no more than 2/.test(s.company.options(ann, 60)[0].why ?? ''), 'no more than one can lead, and one over');
  s.advance(3);
  const rob = s.people.person('rob')!;
  s.strife.start(rob, 'kill', 'player', g.time);
  s.advance(1);
  ok(tom.fight?.foe === 'rob' && sam.fight?.foe === 'rob', 'the wanderer set on, they go at the robber');
  ok(!!s.company.danger(), 'nobody parts in the middle of a fight');
  rob.fight = null;
  tom.fight = null;
  s.people.kill(tom);
  s.advance(1);
  ok(!s.company.has('tom') && /tom Holt is dead/.test(said(s)), 'one killed is dead, and told');
  const rest = s.company.of('sam')!;
  s.people.person('sam')!.fight = null;
  s.people.kill(rob);
  s.company.order(rest, 'part');
  ok(!s.company.has('sam'), 'and one sent home goes');
  inv(s).helped = 0;
  const w = inv(s).loadInfo().comfortable;
  inv(s).helped = 25;
  ok(Math.round(inv(s).loadInfo().comfortable - w) === 25, 'a porter takes 25 kg of the load');
  s.dispose();
}
finish('party');
