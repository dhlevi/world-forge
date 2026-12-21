/**
 * The spells of the fourth, fifth and sixth ranks (docs/design/magic.md, Stage M15): every one sound
 * and told, and their books; a calling and an elemental, Sticks to Snakes, Contagion, a mass spell
 * reaching only allies, Modify Memory, Passwall, Move Earth, Tree Stride, Wave of Exhaustion, Blade
 * Barrier, a grove, Eyebite, Mental Prison, Flesh to Stone and back, Elemental Immunity and Armour,
 * a beam held, Disintegrate, Combustion, a lore of a person, a circle drawn, True Seeing, and saving.
 * npx tsx apps/game/scripts/highrank-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { Magic, type SpellData } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { FIFTH_RANK, FOLIO, FOURTH_RANK, HIGHBOOK, LIBRAM, primerBook, SIXTH_RANK } from '../src/rules/cantrips';
import { spellFault } from '../src/rules/magic';
import { describeText } from '../src/rules/spell-words';
import { GROUND_TILES, objectId, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { healthOf } from '../src/world/folk-fight';
import type { PlaySession } from '../src/game/session';
import type { Resident } from '../src/world/population';
import { FX, FY, finish, flatSession, ok, person } from './harness';

const [X, Y] = [FX + 20, FY];
const ALL = [...FOURTH_RANK, ...FIFTH_RANK, ...SIXTH_RANK];
const C = (name: string): SpellData => ({ ...ALL.find((c) => c.name === name)! });
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const dice = (s: PlaySession, v: number) => ((s.game.dice as unknown as { random: () => number }).random = () => v);
async function play(): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], people: [person('Bo', 'farmer', [X + 5, Y]), person('Ida', 'weaver', [X + 6, Y + 1])] });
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
    s.servants.tick(s.game.time);
  }
};
const sev = (h: Health) => h.d.wounds.reduce((t, w) => t + w.sev, 0);
const obj = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.game.map.objectAt(x, y, null)]?.name ?? 'none';

console.log('the spells of the high ranks');
{
  ok(ALL.length >= 40 && ALL.every((c) => !spellFault(c)), `${ALL.length} spells of the fourth to sixth ranks, every one sound (${ALL.filter((c) => spellFault(c)).map((c) => `${c.name}: ${spellFault(c)}`).join('; ')})`);
  const bare = ALL.filter((c) => /nothing of this kind|nothing the world yet|nothing comes of it/.test(describeText(c)));
  ok(!bare.length, `each told as doing what it does (${bare.map((c) => c.name).join(', ')})`);
  ok([['folio', FOLIO, FOURTH_RANK], ['libram', LIBRAM, FIFTH_RANK], ['highbook', HIGHBOOK, SIXTH_RANK]].every(([k, n, l]) => {
    const b = primerBook(undefined, k as 'folio');
    return b.name === n && b.spells?.length === (l as SpellData[]).length;
  }), 'a book of each rank');
  ok(!!spellFault({ ...C('Mass Cure Wounds'), emit: 'target' }) && !spellFault(C('Mass Cure Wounds')), 'only a spell over an area may be bidden whom to reach');
}

console.log('a calling, sticks to snakes, contagion, mass cure wounds');
{
  const s = await play();
  const t = castAt(s, C('Summon Fire Elemental'), tile(X + 2, Y), [X + 2, Y]);
  ok(s.servants.count('called') === 1 && s.servants.list.some((r) => r.species === 'fire_elemental'), `Summon Fire Elemental: a fire elemental serves (${t})`);
  ok(/already/.test(castAt(s, C('Summon Earth Elemental'), tile(X + 2, Y + 2), [X + 2, Y + 2])), 'one called thing at a time');
  s.game.ground.put(X - 2, Y, [makeItem('staff')]);
  s.game.ground.put(X - 2, Y + 1, [makeItem('stick')]);
  castAt(s, C('Sticks to Snakes'), tile(X - 2, Y), [X - 2, Y]);
  ok(s.servants.count('snake') === 1 && !s.game.ground.at(X - 2, Y).some((i) => i.def === 'staff'), 'Sticks to Snakes: the staff becomes a serpent');
  pass(s, 900, 30);
  ok(s.servants.count('snake') === 0 && [...s.game.ground.everything()].some((i) => i.def === 'staff'), 'and is wood again when its time is up');
  here(s, 'Bo', X + 1, Y);
  castAt(s, C('Contagion'), at(s, 'Bo'), [X + 1, Y]);
  ok(s.epidemics.sick.get('Bo')?.id === 'flux', 'Contagion: Bo has the flux');
  // Mass Cure Wounds: Ida, a friend, is healed; Bo, fighting the caster, is not.
  here(s, 'Ida', X, Y + 1);
  const bo = byId(s, 'Bo'), ida = byId(s, 'Ida');
  const hb = healthOf(bo, s.game.time), hi = healthOf(ida, s.game.time);
  hb.hurt({ kind: 'cut', sev: 6, part: 'torso', cause: 'test', now: s.game.time });
  hi.hurt({ kind: 'cut', sev: 6, part: 'torso', cause: 'test', now: s.game.time });
  s.strife.start(bo, 'kill', 'player', s.game.time);
  const b0 = sev(hb), i0 = sev(hi);
  castAt(s, C('Mass Cure Wounds'), { kind: 'self' }, [X, Y]);
  ok(sev(hi) < i0 && sev(hb) >= b0, `Mass Cure Wounds: Ida healed (${i0.toFixed(1)} to ${sev(hi).toFixed(1)}), Bo not (${sev(hb).toFixed(1)})`);
  s.dispose();
}

console.log('modify memory, passwall, move earth, tree stride');
{
  const s = await play();
  here(s, 'Bo', X + 2, Y);
  const bo = byId(s, 'Bo');
  s.people.opinions.add(bo.p.id, bo.p.name, 'struck them', -20, s.game.time, 14);
  dice(s, 0.95);
  castAt(s, C('Modify Memory'), at(s, 'Bo'), [bo.x, bo.y]);
  ok(s.people.opinions.of(bo.p.id, s.game.time) >= 0, 'Modify Memory: Bo forgets the blow');
  dice(s, 0.99);
  const wall = OBJECT_TILES.find((o) => o.group === 'wall' && o.name.startsWith('wall_'))!.name;
  s.game.map.setObjectAt(X - 1, Y, null, objectId(wall)!);
  castAt(s, C('Passwall'), tile(X - 1, Y), [X - 1, Y]);
  ok(obj(s, X - 1, Y) === 'none', 'Passwall: a passage through the wall');
  s.game.px = X - 1;
  pass(s, 700, 30);
  ok(obj(s, X - 1, Y) === wall && s.game.px !== X - 1, `and it closes, pushing the caster out (${obj(s, X - 1, Y)})`);
  [s.game.px, s.game.py] = [X, Y];
  castAt(s, C('Move Earth'), tile(X + 6, Y + 6), [X + 6, Y + 6]);
  ok(GROUND_TILES[s.game.map.ground(X + 6, Y + 6)]?.name === 'ditch' && s.magic.made.some((m) => m.obj === objectId('earth_wall')), 'Move Earth: a ditch dug, and a bank heaped');
  s.game.map.setObjectAt(X + 1, Y - 1, null, objectId('tree_broadleaf')!);
  s.game.map.setObjectAt(X + 12, Y - 4, null, objectId('tree_broadleaf')!);
  castAt(s, C('Tree Stride'), tile(X + 12, Y - 4), [X + 12, Y - 4]);
  ok(Math.max(Math.abs(s.game.px - X - 12), Math.abs(s.game.py - Y + 4)) <= 1, `Tree Stride: out of the far tree (${s.game.px - X}, ${s.game.py - Y})`);
  s.dispose();
}

console.log('exhaustion, blades, a grove, eyebite, a mental prison');
{
  const s = await play();
  here(s, 'Bo', X + 2, Y);
  const bo = byId(s, 'Bo');
  castAt(s, C('Wave of Exhaustion'), tile(X + 2, Y), [X + 2, Y]);
  ok(s.magic.high.weakness('person', bo.p.id) < 1, 'Wave of Exhaustion: Bo is worn out');
  castAt(s, C('Blade Barrier'), tile(X, Y - 4), [X, Y - 4]);
  ok(s.magic.made.some((m) => m.zone?.id === 'blades'), 'Blade Barrier: a barrier of blades');
  s.strife.start(bo, 'kill', 'player', s.game.time);
  castAt(s, C('Druid Grove'), tile(X + 2, Y), [X + 2, Y]);
  bo.spellbound = undefined;
  pass(s, 3);
  ok(!!bo.spellbound, 'Druid Grove: brambles catch Bo, fighting the caster, in it');
  bo.spellbound = undefined;
  s.strife.start(bo, 'kill', 'player', s.game.time);
  castAt(s, C('Eyebite'), at(s, 'Bo'), [bo.x, bo.y]);
  ok((bo.spellbound as Resident['spellbound'])?.kind === 'asleep', 'Eyebite: Bo falls asleep at the caster\'s gaze');
  s.player!.need(Magic).end('eyebite');
  bo.spellbound = undefined;
  here(s, 'Ida', X + 3, Y + 2);
  const ida = byId(s, 'Ida'), hi = healthOf(ida, s.game.time);
  castAt(s, C('Mental Prison'), at(s, 'Ida'), [ida.x, ida.y]);
  ok((ida.spellbound as Resident['spellbound'])?.kind === 'held', 'Mental Prison: Ida is held');
  const w0 = sev(hi);
  dice(s, 0.01);
  pass(s, 6, 6);
  ok(!ida.spellbound && sev(hi) > w0, 'and fighting free of it hurts her');
  s.dispose();
}

console.log('flesh to stone and back, immunity, armour');
{
  const s = await play();
  here(s, 'Bo', X + 2, Y);
  const bo = byId(s, 'Bo');
  castAt(s, C('Flesh to Stone'), at(s, 'Bo'), [bo.x, bo.y]);
  pass(s, 13, 1);
  ok(s.magic.high.far.isStone(bo) && obj(s, X + 2, Y) === 'statue' && ![...s.game.people()].includes(bo), 'Flesh to Stone: Bo is a statue');
  const saved = s.magic.export();
  s.magic.import(saved);
  ok(s.magic.high.far.isStone(bo), 'and stays so, saved');
  s.game.px = X + 1;
  castAt(s, C('Stone to Flesh'), tile(X + 2, Y), [X + 2, Y]);
  ok(!s.magic.high.far.isStone(bo) && obj(s, X + 2, Y) !== 'statue' && !bo.spellbound, 'Stone to Flesh: Bo moves again');
  s.game.px = X;
  castAt(s, C('Elemental Immunity'), { kind: 'self' }, [X, Y]);
  ok(s.player!.need(Magic).ward('burn', s.game.time) === 0, 'Elemental Immunity: fire does nothing');
  castAt(s, C('Elemental Armour'), { kind: 'self' }, [X, Y]);
  const hb = healthOf(bo, s.game.time), b0 = sev(hb);
  ok(/frost/.test(s.magic.high.biteBack({ person: bo }) ?? '') && sev(hb) > b0, 'Elemental Armour: the one who strikes is bitten by frost');
  s.dispose();
}

console.log('a beam held, disintegrate, combustion, lore, a circle, true seeing');
{
  const s = await play();
  here(s, 'Bo', X + 4, Y);
  const bo = byId(s, 'Bo'), hb = healthOf(bo, s.game.time);
  castAt(s, C('Moonbeam'), at(s, 'Bo'), [bo.x, bo.y], 2);
  const w1 = sev(hb);
  ok(w1 > 0 && !!s.player!.need(Magic).has('beam', s.game.time), 'Moonbeam: it strikes, and is held');
  if (!hb.dead) {
    pass(s, 7, 7);
    ok(sev(hb) > w1 || hb.dead, 'and strikes again while it is held');
  }
  s.player!.need(Magic).end('beam');
  s.game.map.setObjectAt(X - 4, Y, null, objectId('door')!);
  castAt(s, C('Disintegrate'), tile(X - 4, Y), [X - 4, Y]);
  ok(obj(s, X - 4, Y) === 'none', 'Disintegrate: the door on its line is unmade');
  here(s, 'Ida', X + 2, Y + 2);
  const ida = byId(s, 'Ida'), inv = ida.actor.get(Inventory) ?? ida.actor.add(new Inventory({ items: [] } as never));
  inv.d.items.push(makeItem('grenade'));
  const hi = healthOf(ida, s.game.time), i0 = sev(hi);
  castAt(s, C('Combustion'), at(s, 'Ida'), [ida.x, ida.y]);
  ok(!inv.d.items.some((i) => i.def === 'grenade') && sev(hi) > i0, 'Combustion: the grenade Ida carries goes off');
  const lore = castAt(s, C('Legend Lore'), at(s, 'Ida'), [ida.x, ida.y]);
  ok(/weaver/.test(lore) && /household/.test(lore), `Legend Lore: who Ida is (${lore})`);
  castAt(s, C('Teleportation Circle'), { kind: 'self' }, [X, Y]);
  ok(s.magic.high.far.live().length === 1, 'Teleportation Circle: a circle drawn');
  castAt(s, C('True Seeing'), { kind: 'self' }, [X, Y]);
  ok(!!s.player!.need(Magic).has('truesight', s.game.time) && s.magic.third.seesUnseen(), 'True Seeing: the caster sees the unseen');
  const saved = s.magic.export();
  s.magic.import(undefined);
  ok(!s.magic.high.far.live().length, 'without the save, no circle');
  s.magic.import(saved);
  ok(s.magic.high.far.live().length === 1, 'and the circle is saved');
  s.dispose();
}

finish('high rank');
