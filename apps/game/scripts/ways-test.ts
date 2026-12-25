/**
 * Ways out and over (from play, 23 December 2026): homesteads of the wild rarer away from the settled lands, and none in a pit of
 * cliffs (core local/steads.ts, `steadOdds`, `APRON`); no taking to the road from where nobody could walk out (game/travel/ways-out.ts), and
 * the slow way up a rock face (game/field/climbing.ts); fences gone over (game/combat/feats.ts); and one at the wanderer's mercy dealt with
 * from a talk (game/town/conversation.ts).
 */
import { generateWorld } from '@worldforge/core/gen/world';
import { CHUNK, LocalWorld } from '@worldforge/core/local/chunk';
import { STEAD_CELL, steadOdds } from '@worldforge/core/local/steads';
import { Skills } from '../src/actors/components/index';
import { levelOf } from '../src/game/draw/levels';
import type { PlaySession } from '../src/game/session';
import { Conversation } from '../src/game/town/conversation';
import { OUT_R, shutIn } from '../src/game/travel/ways-out';
import { FX as CX, FY, finish, flatSession, logText, ok, person } from './harness';

const FX = CX + 40;
const skill = (s: PlaySession, n: number) => (s.player!.get(Skills)!.effective = () => n);

console.log('homesteads');
ok([0, 1, 4, 10, 20, 60].every((km, i, l) => !i || steadOdds(km) <= steadOdds(l[i - 1])) && steadOdds(20) < 0.02, 'rarer the farther out');
{
  const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
  let found = 0, cells = 0, seen = 0, shut = 0;
  // (Kebdulodrak's lay in one.)
  for (const town of w.settlements.filter((s) => s.tier === 'town' && (s.name === 'Kebdulodrak' || cells++ < 30))) {
    const l = new LocalWorld(w, town), sites = [];
    for (let y = -6; y < 6; y++) for (let x = -6; x < 6; x++) {
      const s = l.steads.siteIn(x, y);
      if (s) sites.push(s);
    }
    found += sites.length;
    for (const s of town.name === 'Kebdulodrak' ? sites : sites.slice(0, 1)) {
      const chunks = new Map<string, ReturnType<typeof l.chunk>>(), at = (x: number, y: number) => {
        const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK), k = `${cx},${cy}`;
        if (!chunks.has(k)) chunks.set(k, l.chunk(cx, cy));
        return { c: chunks.get(k)!, k: (y - cy * CHUNK) * CHUNK + x - cx * CHUNK };
      };
      const map = { loaded: () => true, level: (x: number, y: number) => { const { c, k } = at(x, y); return levelOf(c.elev[k]); }, objectAt: (x: number, y: number) => { const { c, k } = at(x, y); return c.object[k]; }, groundAt: (x: number, y: number) => { const { c, k } = at(x, y); return c.ground[k]; } };
      const p = l.steads.near(s.x, s.y, s.x, s.y)[0], [yx, yy] = p.yard[0];
      seen++;
      if (shutIn(map, yx, yy)) shut++;
    }
  }
  const km2 = 144 * 31 * ((STEAD_CELL * 1.5) / 1000) ** 2;
  ok(found > 10 && found / km2 < 0.03, `${found} in ${Math.round(km2)} square km of country about thirty towns`);
  ok(seen >= 10 && !shut, `${seen} walked out of: none in a pit`);
}

console.log('\nshut in');
{
  // A pit nine metres deep, twelve tiles across.
  const s = await flatSession({ at: [FX, FY], elev: (x, y) => (Math.max(Math.abs(x - FX), Math.abs(y - FY)) <= 6 ? 21 : 30) }), g = s.game;
  ok(shutIn(s.map, g.px, g.py) && OUT_R < 64, 'a pit');
  s.toTravel();
  ok(s.state.mode === 'local' && /no way out of here on foot/.test(logText(s)), 'is no place to take to the road from');
  g.px = FX + 6;
  skill(s, 20);
  const t = g.time, o = s.climbing.actions(FX + 7, FY).find((a) => a.id === 'climb_slow');
  ok(!!o && !o.why && /up the rock face slowly, 9 m/.test(o.label), `"${o?.label}"`);
  const p = s.practice, odds = [1, 1.15, 1.4, 2].map((l) => Math.round(p.climbChance(9, true, l, 'face', true)));
  ok(odds[0] > p.climbChance(9, true, 1, 'face') + 10 && odds[0] < 99, `surer than at a run (${odds[0]} in 100, against ${Math.round(p.climbChance(9, true, 1, 'face'))}), but not sure`);
  ok(odds.every((n, i) => !i || n < odds[i - 1]), `and harder the more is carried: ${odds.join(', ')}`);
  // Many climbs: some fall, and are hurt by it; the laden fall more often, and worse.
  const many = (load: number) => {
    let falls = 0, up = 0, bad = 0;
    for (let i = 0; i < 300; i++) {
      const h = s.health()!, was = structuredClone(h.d);
      s.needs()!.d.fatigue = 0;
      if (p.climb(9, true, load, { slow: true }).ok) up++;
      if (h.d.wounds.length > was.wounds.length) {
        falls++;
        bad += h.d.wounds.slice(was.wounds.length).reduce((n, w) => n + w.sev, 0);
      }
      Object.assign(h.d, was);
    }
    return { falls, up, bad: bad / Math.max(1, falls) };
  };
  const light = many(1), laden = many(1.4);
  ok(light.falls > 0 && laden.falls > light.falls && laden.up < light.up, `of 300, ${light.up} got up and ${light.falls} fell and were hurt; laden, ${laden.up} and ${laden.falls}`);
  s.needs()!.d.fatigue = 0;
  skill(s, 90);
  for (let i = 0; i < 8 && g.px !== FX + 7; i++) await s.field.act('climb_slow', FX + 7, FY);
  ok(g.px === FX + 7 && g.time - t >= 9 * 480 * 0.79, 'worked up, ledge by ledge');
  s.toTravel();
  ok((s.state.mode as string) === 'travel', 'and away');
  // And by the road, not back into it.
  g.px = FX;
  s.toLocal();
  ok(!shutIn(s.map, g.px, g.py) && Math.max(Math.abs(g.px - FX), Math.abs(g.py - FY)) === 7 && /stop at the edge/.test(logText(s)), 'coming by the road to the middle of it: set down on the edge');
  s.dispose();
}
{
  const s = await flatSession({ at: [FX, FY], objects: Array.from({ length: 25 }, (_, i) => [[FX - 3 + (i % 7), FY - 3], [FX - 3 + (i % 7), FY + 3], [FX - 3, FY - 3 + (i % 7)], [FX + 3, FY - 3 + (i % 7)]]).flat().map(([x, y]) => [x, y, x === FX && y === FY + 3 ? 'gate' : 'palisade'] as [number, number, string]) });
  ok(!shutIn(s.map, s.game.px, s.game.py), 'a palisade with a gate in it is a way out');
  s.map.setObjectAt(FX, FY + 3, null, s.map.objectAt(FX + 1, FY + 3, null));
  ok(shutIn(s.map, s.game.px, s.game.py), 'and without one is not');
  s.dispose();
}

console.log('\nover a fence');
{
  const s = await flatSession({ at: [FX, FY], objects: [[FX + 1, FY, 'fence'], [FX, FY + 1, 'hedge'], [FX, FY + 2, 'wall_stone'], [FX - 1, FY, 'stake_fence']] }), g = s.game;
  skill(s, 70);
  ok(g.move(1, 0) === false && g.px === FX && /Walk into it again/.test(logText(s)), 'walked into, and told');
  for (let i = 0; i < 12 && g.px === FX; i++) g.move(1, 0);
  ok(g.px === FX + 2, 'and walked into again, over it');
  g.px = FX;
  ok(s.feats.fenceAt(FX, FY + 1)?.why === 'There is no room to come down on the other side.' && s.feats.fenceAt(FX + 1, FY + 1) === null, 'not where there is no room beyond');
  ok(s.feats.vaultChance(0) >= s.feats.vaultChance(15) && s.feats.actions(FX - 1, FY).some((a) => a.id === 'vault'), `a picket fence, ${s.feats.vaultChance(0)} in 100; a hedge, ${s.feats.vaultChance(15)}`);
  skill(s, 5);
  ok(s.feats.vaultChance(0) > 40, `and for the clumsy, ${s.feats.vaultChance(0)}`);
  s.dispose();
}

console.log('\nat one\'s mercy');
{
  let dealt = '';
  const s = await flatSession({ at: [FX, FY], people: [person('p0', 'cooper', [FX + 1, FY])], host: { openCity: async () => {}, toTitle() {}, mercy: (r) => void (dealt = r.p.id) } }), r = s.people.person('p0')!;
  const talk = () => new Conversation(s, r);
  ok(!talk().options().some((o) => o.id === 'mercy'), 'not of one on their feet');
  r.plight = 'yielded';
  const c = talk();
  ok(c.options()[0].id === 'mercy' && c.ask('mercy')?.open === 'mercy', `the first thing in the talk: "${c.options()[0].label}"`);
  void dealt;
  s.dispose();
}
finish('ways');
