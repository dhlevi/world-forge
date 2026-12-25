/**
 * Focused senses (backlog N42; game/wanderer/focus.ts, rules/focus.ts): attending, what is made out by which sense,
 * the wind and walls, the doubt about what is not seen, what ends it, and what stays hidden.
 * npx tsx apps/game/scripts/focus-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { G, O } from '@worldforge/core/local/tiles';
import { Skills, Traits } from '../src/actors/components';
import { makeItem } from '../src/actors/items/item';
import { FOCUS_S, itemSmell, smellDoubt, smellLevel, soundDoubt, tracksPicked } from '../src/rules/focus';
import type { PlaySession } from '../src/game/session';
import { FX, FY, finish, flatSession, logText, ok } from './harness';

const lay = (s: PlaySession, x: number, y: number, id: string, o = {}) => s.game.ground.put(x, y, [makeItem(id, o)]);
const signs = (s: PlaySession) => s.focus.shown()?.signs ?? [];
const again = (s: PlaySession) => {
  if (s.focus.on) s.focus.toggle();
  s.focus.toggle();
};
/** A wall across the map east of the wanderer, so that what is beyond is not seen. */
const wall = (dx: number): [number, number, string][] => Array.from({ length: 81 }, (_, i) => [FX + dx, FY - 40 + i, 'wall_stone'] as [number, number, string]);

console.log('the rules');
{
  const sm = (o: Partial<Parameters<typeof smellLevel>[0]>) => smellLevel({ reach: 10, d: 10, smell: 10, along: 0, windMs: 0, walls: 0, ...o });
  ok(Math.abs(sm({}) - 1) < 0.01, 'on still air a smell is just caught at its reach');
  ok(sm({ along: 1, windMs: 8 }) > 1.8 && sm({ along: -1, windMs: 8 }) < 0.2, 'down the wind it carries near twice as far, against it hardly at all');
  ok(sm({ smell: 18 }) > sm({}) && sm({ walls: 2 }) < 0.5, 'a keener nose catches it farther; walls hold it back');
  ok(soundDoubt(20, 30, 16) < soundDoubt(20, 5, 10) && soundDoubt(20, 5, 10) < soundDoubt(20, 5, 5), 'the plainer the sound and the keener the ears, the surer where it is');
  ok(smellDoubt(20, 2, 10) > soundDoubt(20, 10, 10), 'the nose is less sure than the ears');
  ok(itemSmell(makeItem('sword')) === null && itemSmell(makeItem('corpse'))?.tone === 'rot' && itemSmell({ ...makeItem('raw_meat'), aged: 9 })?.what === 'something rotten', 'a sword smells of nothing; the dead do, and old meat of rot');
}

console.log('attending');
{
  const s = await flatSession({ objects: [...wall(6), ...wall(-6), [FX - 12, FY, 'campfire'], [FX + 12, FY - 2, 'oven'], [FX + 14, FY + 3, 'millwheel'], [FX - 3, FY, 'herb_patch']] }), g = s.game;
  const t0 = g.time;
  ok(s.focus.shown() === null, 'nothing is picked out until the senses are gathered');
  s.focus.toggle();
  ok(s.focus.on && s.state.focused && g.time - t0 >= FOCUS_S, 'it takes a moment');
  const mill = signs(s).find((x) => /millwheel/.test(x.what)), smoke = signs(s).find((x) => x.what === 'woodsmoke');
  ok(!!mill && mill.kind === 'sound' && mill.r > 0, `a millwheel behind a wall is heard, somewhere within ${mill?.r} tiles`);
  ok(!!mill && Math.hypot(mill.x - (FX + 14), mill.y - (FY + 3)) <= mill.r, 'and its true place is within that ring');
  ok(s.focus.shown()!.wind.x > 0.9 && !!smoke && smoke.kind === 'smell' && smoke.x < FX, 'a fire to windward behind a wall is smelt');
  ok(!signs(s).some((x) => x.what === 'an oven'), 'an oven as far off to leeward is not');
  ok(/You hold still and attend\. You hear .*millwheel.*You smell .*woodsmoke/.test(logText(s)), 'and the log tells both');
  const before = JSON.stringify([mill?.x, mill?.y]);
  again(s);
  const m2 = signs(s).find((x) => /millwheel/.test(x.what));
  ok(JSON.stringify([m2?.x, m2?.y]) === before, 'attending again from the same spot places it no better');
  ok(s.focus.shown()!.notable(FX - 3, FY) === 'notable' && !s.focus.shown()!.notable(FX - 4, FY), 'a herb patch in sight stands out, bare grass does not');
  ok(g.describe(Math.round(m2!.x), Math.round(m2!.y)).some((l) => /You hear a millwheel/.test(l)), 'looking there tells what is heard');
  g.wait();
  g.refresh();
  ok(s.focus.on, 'waiting goes on listening');
  g.move(-1, 0);
  g.refresh();
  ok(!s.focus.on && s.focus.shown() === null && !s.state.focused, 'a step ends it');
  s.focus.toggle();
  s.health()!.d.wounds.push({ ...JSON.parse(JSON.stringify(s.health()!.d.wounds[0] ?? {})), id: 9999, part: 'torso', kind: 'cut', severity: 1, start: 1, cause: 'a test' } as never);
  s.focus.run();
  ok(!s.focus.on && /blow breaks your attention/.test(logText(s)), 'a blow ends it');
  s.dispose();
}

console.log('the keener sense');
{
  const s = await flatSession({ objects: [...wall(6), [FX + 28, FY, 'fountain']] });
  const heard = () => {
    again(s);
    return signs(s).some((x) => x.what === 'a fountain');
  };
  const t = s.player!.need(Traits), was = t.get('hearing');
  const set = (v: number) => {
    const d = (t as unknown as { d: Record<string, number> }).d;
    const box = (typeof d.hearing === 'number' ? d : Object.values(d).find((k) => typeof k === 'object' && k && 'hearing' in (k as object))) as Record<string, number>;
    box.hearing = v;
  };
  set(18);
  const keen = heard();
  set(3);
  const dull = heard();
  set(was);
  ok(keen && !dull, 'a far fountain is heard by keen ears and not by dull ones');
  s.dispose();
}

console.log('things, tracks and what is hidden');
{
  const s = await flatSession({ objects: [...wall(-6), [FX + 2, FY + 2, 'chest']] }), g = s.game, sk = s.player!.need(Skills);
  lay(s, FX - 10, FY, 'carcass');
  lay(s, FX + 2, FY + 2, 'sword');
  for (const it of g.ground.at(FX - 10, FY)) it.aged = 20;
  const tr = (x: number, o: object) => s.people.tracks.add(x, FY, null, { t: g.time - 60, by: 'x', kind: 'animal:wolf', dir: 'w', ...o });
  tr(FX + 1, {});
  s.people.tracks.add(FX + 1, FY + 1, null, { t: g.time - 60, by: 'x', kind: 'animal:wolf', dir: 'w', faint: true });
  tr(FX - 1, { blood: true });
  tr(FX - 9, {});
  s.focus.toggle();
  ok(signs(s).some((x) => x.what === 'a rotting carcass' && x.r > 0), 'a carcass long dead beyond the wall is smelt');
  const v = s.focus.shown()!;
  ok(v.trackAt(FX + 1, FY)?.beast === true && v.trackAt(FX - 1, FY)?.blood === true, 'a beast\'s print and blood stand out');
  ok(v.trackAt(FX + 1, FY + 1) === null && v.trackAt(FX + 1, FY)?.dir === null, 'to one with no Tracking the faint signs do not, nor which way it went');
  sk.effective = () => 40;
  again(s);
  ok(!!s.focus.shown()!.trackAt(FX + 1, FY + 1) && s.focus.shown()!.trackAt(FX + 1, FY)?.dir === 'w', 'to a tracker they do');
  ok(v.trackAt(FX - 9, FY) === null, 'none are seen beyond the wall');
  ok(tracksPicked(60) > tracksPicked(10), 'a tracker picks them out farther off');
  ok(!v.notable(FX + 2, FY + 2), 'a chest is no more than a chest');
  ok(O('door_secret') > 0 && G('grass') > 0 && (() => {
    g.map.setObject(FX - 2, FY, O('door_secret'));
    again(s);
    return !s.focus.shown()!.notable(FX - 2, FY);
  })(), 'a secret door is not given away');
  s.dispose();
}

finish('focused senses');
