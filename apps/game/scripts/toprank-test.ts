/**
 * The spells of the seventh, eighth and ninth ranks (docs/design/magic.md, Stage M16): every one
 * sound and told, and their books; Pointing Death and the Wail, Waiting Fire, Project
 * Image, Grow Anew, Resurrection (by the spell and at a temple), a second body, Empty the Mind and its
 * mending, Body of Iron, Invulnerability, a prismatic wall, Stop Time, a Waking Nightmare, a wish, Great Withering,
 * a drifting cloud, and saving.
 * npx tsx apps/game/scripts/toprank-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { Identity, Magic, type SpellData } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { EIGHTH_RANK, GRAND, LAST, NINTH_RANK, primerBook, SEAL, SEVENTH_RANK } from '../src/rules/cantrips';
import { spellFault, whyNotCast } from '../src/rules/magic';
import { describeText } from '../src/rules/spell-words';
import { objectId, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { healthOf } from '../src/world/folk-fight';
import type { PlaySession } from '../src/game/session';
import type { Resident } from '../src/world/population';
import { FX, FY, finish, flatSession, ok, person } from './harness';

const [X, Y] = [FX + 20, FY];
const ALL = [...SEVENTH_RANK, ...EIGHTH_RANK, ...NINTH_RANK];
const C = (name: string): SpellData => ({ ...ALL.find((c) => c.name === name)! });
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const dice = (s: PlaySession, v: number) => ((s.game.dice as unknown as { random: () => number }).random = () => v);
async function play(): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], people: [person('Bo', 'farmer', [X + 5, Y]), person('Ida', 'priest', [X + 6, Y + 1])] });
  s.magic.ensure();
  s.game.ambient = { light: 1, range: 30 };
  s.game.refresh();
  dice(s, 0.99);
  return s;
}
function castAt(s: PlaySession, sp: SpellData, t: Parameters<PlaySession['magic']['reach']>[1], at: [number, number], power = sp.power): string {
  const r = s.magic.reach(sp, t);
  return r.why ?? s.magic.apply(sp, power, r.struck, r.tiles, at, 'success');
}
const at = (s: PlaySession, id: string) => ({ kind: 'foe' as const, f: { kind: 'person' as const, r: byId(s, id) } });
const tile = (x: number, y: number) => ({ kind: 'tile' as const, x, y });
const here = (s: PlaySession, id: string, x: number, y: number) => {
  const r = byId(s, id);
  s.people.place(r, { x, y, z: null });
  r.path = null;
};
const pass = (s: PlaySession, seconds: number, step = 3) => {
  for (let t = 0; t < seconds; t += step) {
    s.game.time += step;
    s.magic.tick(s.game.time, step);
  }
};
const sev = (h: Health) => h.d.wounds.reduce((t, w) => t + w.sev, 0);
const obj = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.game.map.objectAt(x, y, null)]?.name ?? 'none';

console.log('the spells of the top ranks');
{
  ok(ALL.length >= 18 && ALL.every((c) => !spellFault(c)), `${ALL.length} spells of the seventh to ninth ranks, every one sound (${ALL.filter((c) => spellFault(c)).map((c) => `${c.name}: ${spellFault(c)}`).join('; ')})`);
  const bare = ALL.filter((c) => /nothing of this kind|nothing the world yet|nothing comes of it/.test(describeText(c)));
  ok(!bare.length, `each told as doing what it does (${bare.map((c) => c.name).join(', ')})`);
  ok([['grand', GRAND, SEVENTH_RANK], ['seal', SEAL, EIGHTH_RANK], ['last', LAST, NINTH_RANK]].every(([k, n, l]) => {
    const b = primerBook(undefined, k as 'grand');
    return b.name === n && b.spells?.length === (l as SpellData[]).length;
  }), 'a book of each rank');
}

console.log('finger of death, the wail, delayed blast, an image, regenerate');
{
  const s = await play();
  here(s, 'Bo', X + 2, Y);
  dice(s, 0.01);
  castAt(s, C('Pointing Death'), at(s, 'Bo'), [X + 2, Y]);
  ok(!healthOf(byId(s, 'Bo'), s.game.time).dead && sev(healthOf(byId(s, 'Bo'), s.game.time)) > 0, 'Pointing Death: Bo, resisting, withers but lives');
  dice(s, 0.99);
  castAt(s, C('Pointing Death'), at(s, 'Bo'), [X + 2, Y]);
  ok(s.people.dead.has('Bo'), 'and, failing, dies');
  here(s, 'Ida', X + 1, Y + 1);
  castAt(s, C('The Keening'), { kind: 'self' }, [X, Y]);
  ok(s.people.dead.has('Ida'), 'The Keening: Ida dies at it');
  s.dispose();
}
{
  const s = await play();
  here(s, 'Bo', X + 4, Y);
  const hb = healthOf(byId(s, 'Bo'), s.game.time);
  const t = s.magic.top.delay(C('Waiting Fire'), 7, tile(X + 4, Y), [X + 4, Y]);
  ok(/12 seconds/.test(t) && sev(hb) === 0, 'Waiting Fire: a bead waits');
  pass(s, 12, 1);
  ok(sev(hb) > 0, 'and goes off when its time comes');
  castAt(s, C('Send a Likeness'), tile(X - 5, Y), [X - 5, Y]);
  ok(s.magic.top.imageAt()?.[0] === X - 5 && !!s.game.eyesElsewhere?.(), 'Send a Likeness: an image to see through');
  const h = s.player!.need(Health);
  h.d.lost = ['left_hand'];
  castAt(s, C('Grow Anew'), { kind: 'self' }, [X, Y]);
  pass(s, 8 * 3600, 120);
  ok(!h.d.lost.length, 'Grow Anew: the lost hand grows back');
  s.dispose();
}

console.log('resurrection, a temple, a second body');
{
  const s = await play();
  here(s, 'Bo', X + 1, Y);
  const bo = byId(s, 'Bo');
  healthOf(bo, s.game.time).die('a test');
  s.magic.aftermath({ kind: 'person', r: bo }, false);
  ok(s.people.dead.has('Bo') && s.game.ground.at(X + 1, Y).some((i) => i.def === 'corpse' && i.dead?.id === 'Bo'), 'Bo lies dead');
  ok(/gem/.test(castAt(s, C('Resurrection'), tile(X + 1, Y), [X + 1, Y])), 'Resurrection asks a gem of quality');
  s.player!.need(Inventory).d.items.push(makeItem('gem', { quality: 'fine' }));
  castAt(s, C('Resurrection'), tile(X + 1, Y), [X + 1, Y]);
  ok(!s.people.dead.has('Bo') && [...s.people.all()].some((r) => r.p.id === 'Bo'), 'and brings Bo back');
  // At a temple: Ida, a priest, for the fee.
  here(s, 'Bo', X + 1, Y);
  const bo2 = byId(s, 'Bo');
  healthOf(bo2, s.game.time).die('a test');
  s.magic.aftermath({ kind: 'person', r: bo2 }, false);
  s.player!.need(Inventory).earn(4000);
  ok(!!s.magic.top.templeOffer(byId(s, 'Ida')), 'a priest offers to raise the dead');
  s.magic.top.templeRaise();
  ok(!s.people.dead.has('Bo'), 'and does, for the fee');
  // A second body: grown, and woken in when the wanderer dies.
  s.player!.need(Inventory).d.items.push(makeItem('gem', { quality: 'common' }));
  castAt(s, C('Second Body'), { kind: 'self' }, [X, Y]);
  ok(!!s.magic.top.clone, 'Second Body: a second body grows');
  s.game.time += 61 * 86400;
  const h = s.player!.need(Health);
  h.hurt({ kind: 'cut', sev: 20, part: 'torso', cause: 'a test', now: s.game.time });
  s.player!.need(Inventory).d.items.push(makeItem('staff'));
  ok(s.magic.top.wake() && !s.player!.need(Inventory).d.items.length && !h.d.wounds.length && !s.magic.top.clone, 'dying, the wanderer wakes in it, whole and with nothing');
  s.dispose();
}

console.log('feeblemind, iron, invulnerability, a prism, time stop, a weird');
{
  const s = await play();
  here(s, 'Bo', X + 2, Y);
  const bo = byId(s, 'Bo');
  castAt(s, C('Empty the Mind'), at(s, 'Bo'), [X + 2, Y]);
  ok(s.magic.top.feebleminded(bo) && (bo.hushed ?? 0) > s.game.time, 'Empty the Mind: Bo\'s mind is broken');
  castAt(s, { name: 'Mend', effect: 'unbind', elements: ['mind'], emit: 'target', duration: 'instant', power: 5, components: ['signs'] }, at(s, 'Bo'), [X + 2, Y]);
  ok(!s.magic.top.feebleminded(bo), 'and Unbind with the Mind mends it');
  const mg = s.player!.need(Magic);
  castAt(s, C('Body of Iron'), { kind: 'self' }, [X, Y]);
  ok(mg.ward('cut', s.game.time) === 0.25 && !!mg.has('slowed', s.game.time), 'Body of Iron: blows turned, and slow');
  castAt(s, C('Invulnerability'), { kind: 'self' }, [X, Y]);
  ok(mg.ward('frostbite', s.game.time) === 0, 'Invulnerability: nothing lands');
  castAt(s, C('Wall of Seven Colours'), tile(X, Y - 4), [X, Y - 4]);
  const pw = s.magic.made.find((m) => m.zone?.id === 'prism');
  ok(!!pw && s.magic.third.windAt(pw.x, pw.y), 'Wall of Seven Colours: a wall of split light that turns missiles');
  castAt(s, C('Stop Time'), { kind: 'self' }, [X, Y]);
  ok(s.magic.top.stopped(), 'Stop Time: the world stands still');
  s.magic.aftermath({ kind: 'person', r: bo }, true);
  ok(!s.magic.top.stopped(), 'and harming another ends it');
  here(s, 'Ida', X + 3, Y + 1);
  const hi = healthOf(byId(s, 'Ida'), s.game.time);
  dice(s, 0.99);
  castAt(s, C('Waking Nightmare'), tile(X + 3, Y + 1), [X + 3, Y + 1]);
  const w0 = sev(hi);
  pass(s, 6, 6);
  ok(w0 > 0 && sev(hi) > w0, 'Waking Nightmare: Ida is terrified, and again while it is held');
  s.dispose();
}

console.log('a wish, mass wilting, a drifting cloud');
{
  const s = await play();
  const inv = s.player!.need(Inventory), id = s.player!.need(Identity), m = s.player!.need(Magic);
  const age = id.d.age, coin = inv.money();
  s.magic.high.dest = 'boon:coin';
  castAt(s, C('Wish'), { kind: 'self' }, [X, Y]);
  ok(inv.money() === coin + 1000 && id.d.age === age + 3 && !!m.has('wishstrain', s.game.time), 'Wish: a thousand copper, at three years and a week of weakness');
  s.magic.high.dest = 'spell:Empty the Mind';
  castAt(s, C('Wish'), { kind: 'self' }, [X, Y]);
  const w = m.d.spells.find((x) => x.wished);
  ok(!!w && whyNotCast(s.player!, w) === null, 'Wish for a spell: it comes to mind, to be cast whatever its parts');
  ok(s.magic.top.wishes().some((x) => x.key === 'spell:Waking Nightmare') === false && s.magic.top.wishes().some((x) => x.key === 'spell:Body of Iron'), 'a wish copies spells of the eighth rank or lower');
  for (const [x, y] of [[X + 4, Y], [X + 5, Y + 1]]) s.game.map.setObjectAt(x, y, null, objectId('tree_broadleaf')!);
  castAt(s, C('Great Withering'), tile(X + 4, Y), [X + 4, Y]);
  ok(obj(s, X + 4, Y) === 'tree_dead' && obj(s, X + 5, Y + 1) === 'tree_dead', 'Great Withering: the trees die');
  castAt(s, C('Burning Cloud'), tile(X + 6, Y), [X + 6, Y]);
  const xs = () => s.magic.made.filter((x) => x.zone).map((x) => x.x);
  const x0 = Math.min(...xs());
  pass(s, 6, 6);
  ok(Math.min(...xs()) > x0, `Burning Cloud: it drifts away from the caster (${x0 - X} to ${Math.min(...xs()) - X})`);
  const saved = s.magic.export();
  s.magic.import(saved);
  ok(m.d.spells.some((x) => x.wished), 'and what is wished is kept');
  s.dispose();
}

finish('top rank');
