/**
 * The spells of the third rank (docs/design/magic.md, Stage M14): every one sound and told; Flicker,
 * Fly, Daylight, Unravel Magic by power, Give of Life, Body of Mist, Green Growth, Call
 * Lightning, the sky turned, a Great Wave, Weather Ward and Breathe Water, walls of wind and sand,
 * Grasping Vines, Hallucinations, Web (and fire burning it), another made unseen and seen again,
 * Breaking Note breaking what is brittle, Life for Life, and what is saved.
 * npx tsx apps/game/scripts/thirdrank-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { Magic, type SpellData } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { CODEX, primerBook, SECOND_RANK, THIRD_RANK } from '../src/rules/cantrips';
import { spellFault } from '../src/rules/magic';
import { describeText } from '../src/rules/spell-words';
import { objectId, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { healthOf } from '../src/world/folk-fight';
import { armsOf } from '../src/rules/combat';
import { Inventory } from '../src/actors/items/inventory';
import type { PlaySession } from '../src/game/session';
import type { Resident } from '../src/world/population';
import { FX, FY, finish, flatSession, ok, person } from './harness';

const [X, Y] = [FX + 20, FY];
const C = (name: string): SpellData => ({ ...[...THIRD_RANK, ...SECOND_RANK].find((c) => c.name === name)! });
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const dice = (s: PlaySession, v: number) => ((s.game.dice as unknown as { random: () => number }).random = () => v);
async function play(): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], people: [person('Bo', 'farmer', [X + 5, Y]), person('Ida', 'weaver', [X + 6, Y + 1])] });
  s.magic.ensure();
  s.game.ambient = { light: 1, range: 30 };
  s.game.refresh();
  dice(s, 0.5);
  return s;
}
function castAt(s: PlaySession, sp: SpellData, t: Parameters<PlaySession['magic']['reach']>[1], at: [number, number], power = sp.power): string {
  const r = s.magic.reach(sp, t);
  return s.magic.apply(sp, power, r.struck, r.tiles, at, 'success');
}
const at = (s: PlaySession, id: string) => ({ kind: 'foe' as const, f: { kind: 'person' as const, r: byId(s, id) } });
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

console.log('the spells of the third rank');
{
  ok(THIRD_RANK.length >= 28 && THIRD_RANK.every((c) => !spellFault(c)), `${THIRD_RANK.length} spells of the third rank, every one sound`);
  const bare = THIRD_RANK.filter((c) => /nothing of this kind|nothing the world yet|nothing comes of it/.test(describeText(c)));
  ok(!bare.length, `each told as doing what it does (${bare.map((c) => c.name).join(', ')})`);
  const book = primerBook(undefined, 'codex');
  ok(book.name === CODEX && book.spells?.length === THIRD_RANK.length, 'the master\'s codex: a spell book of them');
}

console.log('blink, fly, gaseous form');
{
  const s = await play();
  castAt(s, C('Flicker'), { kind: 'self' }, [X, Y]);
  ok(s.magic.third.flickers(), 'Flicker: the caster flickers');
  dice(s, 0);
  ok(/flicker out/.test(s.magic.third.blowAside(null) ?? ''), 'and a blow at them goes to nothing');
  dice(s, 0.5);
  castAt(s, C('Fly'), { kind: 'self' }, [X, Y]);
  ok(s.shapes.flies() && s.game.flying() && s.magic.levitating(), 'Fly: the caster flies');
  pass(s, 600 + 300 * 4 + 30, 30);
  ok(!s.shapes.flies(), 'until its time is up');
  castAt(s, C('Body of Mist'), { kind: 'self' }, [X, Y]);
  ok(s.shapes.species()?.id === 'mist' && s.shapes.seeps() && s.game.seeps(), `Body of Mist: a form of mist that seeps through doors (${s.shapes.species()?.id})`);
  ok(s.shapes.share('burn') === 0 && s.shapes.share('cut') === 0.5, 'fire does nothing to it, and blows half');
  ok(armsOf(s.player!.need(Inventory)).blows.length === 0, 'it has nothing to strike with');
  s.dispose();
}

console.log('daylight, dispel magic, life transference');
{
  const s = await play();
  castAt(s, C('Darkness'), { kind: 'tile', x: X + 3, y: Y }, [X + 3, Y]);
  const dark = () => s.magic.made.filter((m) => m.zone?.id === 'dark').length;
  ok(dark() > 0, 'a darkness lies near');
  castAt(s, C('Daylight'), { kind: 'self' }, [X, Y]);
  ok(dark() === 0 && s.magic.light() >= 13, `Daylight: the darkness is put out, and the light reaches far (${s.magic.light()})`);
  // A ward of power 8 against a dispelling of power 3, then of 9.
  const mg = s.player!.need(Magic);
  mg.add({ kind: 'ward', until: s.game.time + 3600, power: 8, spell: 'Strong Ward', wounds: ['cut'] });
  dice(s, 0.99);
  const weak = castAt(s, C('Unravel Magic'), { kind: 'self' }, [X, Y], 3);
  ok(!!mg.has('ward', s.game.time) && /stronger than yours|too strong/.test(weak), `Unravel Magic of power 3 does not undo a ward of 8 (${weak})`);
  castAt(s, C('Unravel Magic'), { kind: 'self' }, [X, Y], 9);
  ok(!mg.has('ward', s.game.time), 'one of power 9 does');
  dice(s, 0.5);
  // Give of Life on Bo, wounded beside the caster.
  here(s, 'Bo', X + 1, Y);
  const hb = healthOf(byId(s, 'Bo'), s.game.time), me = s.player!.need(Health);
  hb.hurt({ kind: 'cut', sev: 10, part: 'torso', cause: 'test', now: s.game.time });
  const b0 = sev(hb), m0 = sev(me);
  castAt(s, C('Give of Life'), at(s, 'Bo'), [X + 1, Y]);
  ok(sev(hb) < b0 && sev(me) > m0 && b0 - sev(hb) >= (sev(me) - m0) * 1.5, `Give of Life: Bo healed (${b0.toFixed(1)} to ${sev(hb).toFixed(1)}), the caster wounded (${(sev(me) - m0).toFixed(1)})`);
  s.dispose();
}

console.log('plant growth, call lightning, the sky turned');
{
  const s = await play();
  castAt(s, C('Green Growth'), { kind: 'tile', x: X + 3, y: Y + 3 }, [X + 3, Y + 3]);
  ok(s.magic.made.some((m) => m.zone?.id === 'overgrowth'), 'Green Growth: an overgrowth over the place');
  const bo = byId(s, 'Bo'), hb = healthOf(bo, s.game.time);
  s.strife.start(bo, 'kill', 'player', s.game.time);
  const w0 = hb.d.wounds.length;
  const t = castAt(s, C('Lightning from the Sky'), at(s, 'Bo'), [bo.x, bo.y]);
  ok(hb.d.wounds.length > w0 && /lightning/.test(t), `Lightning from the Sky: a bolt at Bo (${t})`);
  const w1 = hb.d.wounds.length;
  if (!hb.dead) {
    s.game.time += 7;
    s.magic.tick(s.game.time, 7);
    ok(hb.d.wounds.length > w1 || hb.dead, 'and another while it is held');
  }
  // The sky: rain called.
  const hour = Math.floor(s.game.time / 3600) + 2;
  const before = s.weather.weather(hour).rainMm;
  castAt(s, C('Call Rain'), { kind: 'self' }, [X, Y]);
  const after = s.weather.weather(hour);
  ok(after.rainMm > before && after.rainMm > 0 && after.cloud >= 0.85, `the sky turned: rain where there was ${before.toFixed(1)} (now ${after.rainMm.toFixed(1)} mm)`);
  const saved = s.magic.export();
  s.magic.third.import(undefined);
  ok(s.weather.weather(hour).rainMm === before, 'without the spell, the weather as it was');
  s.magic.import(saved);
  ok(s.weather.weather(hour).rainMm === after.rainMm, 'and it is saved');
  s.dispose();
}

console.log('a wave, weather ward, walls, vines, hallucinations, web');
{
  const s = await play();
  here(s, 'Bo', X + 3, Y);
  const bo = byId(s, 'Bo');
  dice(s, 0.99);
  castAt(s, C('Great Wave'), at(s, 'Bo'), [bo.x, bo.y]);
  ok(bo.x > X + 3, `Great Wave: Bo is thrown back (to ${bo.x - X} paces)`);
  castAt(s, C('Breathe Water'), { kind: 'self' }, [X, Y]);
  const mg = s.player!.need(Magic), h = s.player!.need(Health);
  h.choke(0.6);
  ok(!!mg.has('weatherward', s.game.time) && !!mg.has('waterbreath', s.game.time) && !(h.d.cond.drowning ?? 0), 'Breathe Water: no drowning, and the weather kept off');
  castAt(s, C('Wall of Wind'), { kind: 'tile', x: X, y: Y - 4 }, [X, Y - 4]);
  const ww = s.magic.made.find((m) => m.zone?.id === 'windwall');
  ok(!!ww && s.magic.third.windAt(ww.x, ww.y), 'Wall of Wind: a wall that turns missiles');
  castAt(s, C('Wall of Sand'), { kind: 'tile', x: X - 4, y: Y }, [X - 4, Y]);
  ok(s.magic.made.some((m) => m.zone?.id === 'sandwall'), 'Wall of Sand: a wall of whirling sand');
  here(s, 'Ida', X + 4, Y + 2);
  const ida = byId(s, 'Ida');
  castAt(s, C('Grasping Vines'), at(s, 'Ida'), [ida.x, ida.y]);
  ok(Math.max(Math.abs(ida.x - X), Math.abs(ida.y - Y)) <= 1 && !!ida.spellbound, `Grasping Vines: Ida dragged to the caster's side and held (${ida.x - X}, ${ida.y - Y})`);
  castAt(s, C('Hallucinations'), at(s, 'Bo'), [bo.x, bo.y]);
  ok((bo.hallucinating ?? 0) > s.game.time, 'Hallucinations: Bo sees phantoms');
  dice(s, 0.1);
  ok(/phantom/.test(s.magic.third.blowAside(bo) ?? ''), 'and his blows go to nothing');
  dice(s, 0.99);
  castAt(s, C('Spin a Web'), { kind: 'tile', x: X + 2, y: Y - 2 }, [X + 2, Y - 2]);
  const webs = () => s.magic.made.filter((m) => m.zone?.id === 'web').length;
  ok(webs() > 0 && s.game.map.objectAt(X + 2, Y - 2, null) === objectId('spell_web'), 'Web: webbing of its own');
  castAt(s, { name: 'Fire', effect: 'harm', elements: ['fire'], emit: 'ball', duration: 'instant', power: 3, components: ['signs'] }, { kind: 'tile', x: X + 2, y: Y - 2 }, [X + 2, Y - 2]);
  ok(webs() < 5, 'fire burns the webbing away');
  s.dispose();
}

console.log('unseen, shatter, wither and bloom');
{
  const s = await play();
  here(s, 'Bo', X + 1, Y);
  const bo = byId(s, 'Bo');
  dice(s, 0.99);
  castAt(s, C('Veil Another'), at(s, 'Bo'), [bo.x, bo.y]);
  ok(s.magic.third.unseen(bo) && ![...s.game.people()].includes(bo), 'Veil Another: Bo is unseen, and not drawn');
  castAt(s, C('See the Unseen'), { kind: 'self' }, [X, Y]);
  ok(!s.magic.third.unseen(bo) && [...s.game.people()].includes(bo), 'See the Unseen shows him');
  // Breaking Note: a crate, a barrel and a statue about a place; at power 3 the statue stands.
  const g = s.game, tx = X - 3, ty = Y + 3;
  for (const [dx, dy, o] of [[0, 0, 'crate'], [1, 0, 'barrel'], [0, 1, 'statue']] as [number, number, string][]) g.map.setObjectAt(tx + dx, ty + dy, null, objectId(o)!);
  castAt(s, C('Breaking Note'), { kind: 'tile', x: tx, y: ty }, [tx, ty]);
  const name = (x: number, y: number) => OBJECT_TILES[g.map.objectAt(x, y, null)]?.name;
  ok(name(tx, ty) !== 'crate' && name(tx + 1, ty) !== 'barrel' && name(tx, ty + 1) === 'statue', `Breaking Note: the crate and the barrel break; the statue stands (${name(tx, ty)}, ${name(tx + 1, ty)}, ${name(tx, ty + 1)})`);
  castAt(s, C('Breaking Note'), { kind: 'tile', x: tx, y: ty }, [tx, ty], 6);
  ok(name(tx, ty + 1) === 'rubble', 'at power 6, the statue cracks to rubble');
  // Life for Life: the caster wounded, Bo and Ida struck.
  const me = s.player!.need(Health);
  me.hurt({ kind: 'cut', sev: 8, part: 'torso', cause: 'test', now: g.time });
  const m0 = sev(me);
  here(s, 'Bo', X + 4, Y);
  here(s, 'Ida', X + 4, Y + 1);
  castAt(s, C('Life for Life'), { kind: 'tile', x: X + 4, y: Y }, [X + 4, Y]);
  ok(sev(me) < m0, `Life for Life: what withers in them heals the caster (${m0.toFixed(1)} to ${sev(me).toFixed(1)})`);
  s.dispose();
}

finish('third rank');
