/**
 * A game saved in the middle of things, and taken up there (game/scene.ts; from play, 23 December 2026): robbers, the beaten and the
 * bound, wolves, a caravan's fight and pirates on deck, each as it stood; and nobody made twice.
 */
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { Skills } from '../src/actors/components/index';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import type { VoyageData } from '../src/game/water/voyages';
import type { PlacedPerson } from '../src/worker/protocol';
import { finish, flatSession, FX as CX, FY, logText, ok, person } from './harness';

const FX = CX + 40, wait = () => new Promise((r) => setTimeout(r, 5));
/** Saved, and loaded in a new session; the worker sends the same people again, as it would. */
const again = async (s: PlaySession, people: PlacedPerson[] = []) => {
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  return flatSession({ save, at: [s.game.px, s.game.py], people, settle: null });
};
const bandit = (id: string, at: [number, number]) => person(id, 'robber', at, { template: 'bandit', homeId: 'band', skill: 30 } as Partial<PlacedPerson>);
const voyage = (s: PlaySession, o: Partial<VoyageData>): VoyageData => {
  const [lon, lat] = s.travel.party();
  return (s.voyages.v = { from: 'A', fromName: 'Onson', to: 'C', toName: 'Farport', kind: 'ship', cls: 'cabin', km: 420, done: 5, hours: 72, base: 72, moved: 5, hold: 0, leg: 5, a: [lon, lat], b: [lon + 5, lat], path: [[lon, lat], [lon + 5, lat]], cum: [0, 356], pay: 0, event: null, seed: 4242, stops: [], ...o });
};

// Robbers, one of them hurt, one beaten, one bound; and a friend beside.
{
  const folk = [bandit('b0', [FX + 1, FY]), bandit('b1', [FX + 4, FY]), bandit('b2', [FX + 5, FY + 1]), person('p0', 'hunter', [FX, FY + 1], { skill: 40 }), person('n0', 'weaver', [FX - 6, FY])];
  const s = await flatSession({ at: [FX, FY], people: folk });
  s.player!.get(Skills)!.effective = () => 60;
  s.company.choose(s.people.person('p0')!, 'party:ask', 90);
  s.advance(1);
  const [b0, b1, b2] = ['b0', 'b1', 'b2'].map((id) => s.people.person(id)!);
  s.strife.start(b0, 'rob', 'player', s.game.time);
  b0.fight!.warned = true;
  b0.actor.get(Health)!.hurt({ kind: 'cut', sev: 4, region: 'arms', cause: 'a test', now: s.game.time });
  b0.actor.get(Inventory)!.earn(77);
  b1.fight = b2.fight = null;
  b1.plight = 'yielded';
  b2.plight = 'bound';
  b1.plightAt = b2.plightAt = s.game.time;
  s.state.yielded = true;
  const at = { x: b0.x, y: b0.y }, wounds = b0.actor.get(Health)!.d.wounds.length, friend = s.people.person('p0')!;
  const [fx, fy] = [friend.x, friend.y];
  const t = await again(s, folk), r = (id: string) => t.people.person(id)!;
  ok(r('b0')?.present && r('b0').x === at.x && r('b0').y === at.y && r('b0').fight?.foe === 'player' && r('b0').fight?.warned === true, 'a robber at your throat is there still');
  ok(r('b0').actor.get(Health)!.d.wounds.length === wounds && r('b0').actor.get(Inventory)!.money() >= 77, 'with the same wound, and the same purse');
  ok(r('b1').plight === 'yielded' && r('b2').plight === 'bound', 'one beaten is beaten, one bound is bound');
  ok(t.state.yielded === true, 'and you have yielded, if you had');
  ok(r('p0').x === fx && r('p0').y === fy && r('p0').actor === t.company.actor('p0'), 'your friend stands where they stood');
  t.advance(0);
  await wait();
  t.advance(0);
  ok([...t.people.all()].filter((x) => x.p.id === 'b0').length === 1 && !!t.people.person('n0'), 'nobody twice, and the rest about their day');
  t.state.yielded = false;
  for (let i = 0; i < 6; i++) t.advance(2);
  ok(!!r('b0').fight || !!r('b0').plight || t.people.dead.has('b0'), 'and it goes on');
  ok(!!t.pursuer() || !r('b0').fight, 'no taking to the road from it');
  s.dispose();
  t.dispose();
}
// Wolves.
{
  const s = await flatSession({ at: [FX, FY] });
  const seeing = s.game.isVisible;
  s.game.isVisible = () => false;
  s.fauna.take([{ id: 'w:test', species: 'wolf', members: [{ x: FX + 2, y: FY, z: null }, { x: FX + 6, y: FY + 2, z: null }], home: { x: FX, y: FY, r: 20 }, water: null }], s.game);
  s.game.isVisible = seeing;
  const [a, b] = [...s.fauna.all()];
  s.fauna.fights.startFight(a, 'kill', s.game);
  s.fauna.healthOf(a, s.game.time).hurt({ kind: 'cut', sev: 3, cause: 'a test', now: s.game.time });
  const w = a.health!.d.wounds.length;
  const t = await again(s), l = [...t.fauna.all()];
  ok(l.length === 2 && l[0].id === a.id && l[0].x === a.x && l[0].fight?.intent === 'kill' && l[0].health!.d.wounds.length === w && l[1].x === b.x, `the wolf is on you still, and its fellow by (${SPECIES_BY_ID.get('wolf')!.plural})`);
  ok(!t.fauna.wounded.some((x) => x.id === a.id), 'and not lying up somewhere as well');
  t.advance(2);
  await wait();
  ok([...t.fauna.all()].some((x) => x.id === a.id), 'the world does not take it away');
  s.dispose();
  t.dispose();
}
// Pirates on deck.
{
  const friend = person('p0', 'sellsword', [FX + 1, FY + 1], { skill: 60, traits: ['Brave'] }), s = await flatSession({ at: [FX, FY], people: [friend] });
  s.player!.get(Skills)!.effective = () => 60;
  s.company.choose(s.people.person('p0')!, 'party:ask', 90);
  s.advance(1);
  const v = voyage(s, { event: { kind: 'pirates', text: '', options: [] } });
  s.voyages.answer('fight');
  await s.deck.board();
  for (let i = 0; i < 3; i++) s.advance(2);
  const foes = v.board!.foes.filter((id) => !s.people.dead.has(id)), dead = s.people.dead.size, at = new Map([...s.people.all()].map((r) => [r.p.id, `${r.x},${r.y},${r.z},${r.fight?.foe},${r.plight}`]));
  const t = await again(s), b = t.voyages.v!.board!;
  ok(t.deck.on && t.deck.boarding.fighting && b.foes.length === v.board!.foes.length, 'loaded in the middle of it: the pirates are on deck');
  ok(foes.every((id) => t.people.person(id)?.present) && t.people.dead.size === dead, `every one of the ${foes.length} still alive, and the dead dead`);
  ok([...at].every(([id, w]) => {
    const r = t.people.person(id);
    return !!r && `${r.x},${r.y},${r.z},${r.fight?.foe},${r.plight}` === w;
  }), 'each where they stood, and at whom they were at');
  ok(!!t.deck.leave() && t.deck.on, 'and there is no leaving');
  t.toTravel();
  ok(t.state.mode === 'local', 'by any way');
  let n = 0;
  for (; n < 400 && t.voyages.v?.board && !b.over && !t.state.dead; n++) t.advance(2);
  ok(!!b.over || !t.voyages.v?.board || !!t.state.dead, `it is fought to its end (${n * 2} seconds; ${/last of the pirates/.test(logText(t)) ? 'held' : 'lost'})`);
  if (!t.state.dead && t.voyages.v) {
    for (let i = 0; i < 100 && t.voyages.v.board; i++) t.advance(5);
    const on = t.voyages.v.deck!.on!;
    ok(t.map.objectAt(on.ox + 12, on.oy, null) !== 0, 'and the rail mended after');
  }
  s.dispose();
  t.dispose();
}
// A caravan's fight.
{
  const s = await flatSession({ at: [FX, FY] }), v = voyage(s, { kind: 'caravan', cls: 'crew', path: undefined, cum: undefined });
  v.b = v.a;
  s.loadAround = async () => true;
  v.battle = { kind: 'bandits', foes: [], folk: [], wagons: [], at: [0, 0], began: s.game.time };
  ok(await s.caravanFight.begin(), 'a caravan attacked');
  s.advance(1);
  const live = [...v.battle.foes, ...v.battle.folk].filter((id) => !s.people.dead.has(id));
  const t = await again(s);
  t.caravanFight.resumed();
  ok(!!t.voyages.v?.battle && t.state.mode === 'local' && live.length >= 4 && live.every((id) => t.people.person(id)?.present), `and loaded, the ${live.length} of them are there, the fight not over`);
  t.advance(2);
  await wait();
  ok(t.caravanFight.people().length >= live.length && !!t.voyages.v?.battle, 'and it goes on');
  s.dispose();
  t.dispose();
}
// Quiet: nothing to keep, and older saves without it.
{
  const s = await flatSession({ at: [FX, FY], people: [person('n0', 'weaver', [FX + 3, FY])] });
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  ok(!save.scene || !save.scene.folk.length, 'in peace there is nothing to keep');
  delete save.scene;
  checkSave(save);
  const t = await flatSession({ save, at: [FX, FY] });
  ok(!t.state.dead, 'an older save loads');
  s.dispose();
  t.dispose();
}
finish('scene');
