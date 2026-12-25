/**
 * People and beasts shown walking from tile to tile (game/draw/glide.ts), one keeping pace with the wanderer keeping their
 * place on the screen; and the wanderer's own people kept out of the way of a blow (game/combat/fights.ts, `own`; game/combat/foes.ts, `nextFoe`).
 */
import { Skills } from '../src/actors/components/index';
import { Glides } from '../src/game/draw/glide';
import { nextFoe } from '../src/game/combat/foes';
import { finish, flatSession, FX as CX, FY, ok, person } from './harness';

{
  const g = new Glides(130), who = {};
  g.at(who, 10, 10, 0, null);
  ok(g.left(who, 0).every((v) => v === 0), 'first seen, simply there');
  // The wanderer steps east at 1000; the companion too, drawn a little after.
  g.at(who, 11, 10, 1004, 1000);
  const screen = (t: number) => 11 - g.left(who, t)[0] + Math.max(0, 1 - (t - 1000) / 130);
  ok([1004, 1030, 1065, 1100, 1129].every((t) => Math.abs(screen(t) - 11) < 1e-9), 'keeping pace with the wanderer, they keep their place on the screen');
  g.at(who, 11, 10, 1050, 1000);
  ok(g.left(who, 1065)[0] > 0.4 && g.left(who, 1200)[0] === 0, 'drawn again on the way, they go on, and arrive');
  g.at(who, 11, 11, 5000, 1000);
  ok(g.left(who, 5000)[1] === 1, 'moving on their own, by their own clock');
  g.at(who, 30, 11, 9000, null);
  ok(g.left(who, 9000).every((v) => v === 0), 'set down far off, simply there');
}
{
  const FX = CX + 40, s = await flatSession({ at: [FX, FY], people: [person('tom', 'baker', [FX + 1, FY]), person('gil', 'smith', [FX - 1, FY]), person('rob', 'robber', [FX, FY + 2], { template: 'bandit', homeId: 'band:t' })] });
  s.player!.get(Skills)!.effective = () => 60;
  s.company.choose(s.people.person('tom')!, 'party:ask', 90);
  const g = s.game, tom = s.people.person('tom')!, gil = s.people.person('gil')!, rob = s.people.person('rob')!;
  s.people.release(rob);
  s.people.shoved(tom, { x: g.px + 1, y: g.py, z: null });
  s.people.shoved(rob, { x: g.px, y: g.py + 1, z: null });
  s.people.shoved(gil, { x: g.px - 1, y: g.py, z: null });
  s.strife.start(rob, 'kill', 'player', g.time);
  const ids = s.fights.inReach(1).map((f) => (f.kind === 'person' ? f.r.p.id : ''));
  ok(ids[0] === 'rob' && ids[ids.length - 1] === 'tom' && ids.length === 3, `the foe first, one's own last (${ids.join(', ')})`);
  ok(s.fights.shootable(10).map((f) => (f.kind === 'person' ? f.r.p.id : '')).pop() === 'tom', 'and so to shoot at');
  const list = s.fights.inReach(1), own = (f: (typeof list)[number]) => s.fights.own(f), round = [0];
  for (let i = 0; i < 4; i++) round.push(nextFoe(list, round[round.length - 1], own));
  ok(round.every((i) => !own(list[i])) && new Set(round).size === 2, 'Tab goes round the others, never to one\'s own');
  ok(nextFoe(list, 0, own, -1) === 1 && nextFoe(list.filter(own), 0, own) === 0, 'and back; with only one\'s own, it stays');
  s.dispose();
}
finish('gliding');
