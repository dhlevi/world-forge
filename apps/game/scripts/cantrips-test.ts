/**
 * The cantrips (docs/design/magic.md, Stage M11): each sound and in its school and first spells; a
 * fire made on one place, held lights that go with the caster, fire moved, a lure that pulls,
 * Vertigo and the Swarm, a charm and its ending, guidance, mending, a message, the primer, and saving.
 */
import '../src/actors/cast';
import { Magic, Skills, type SpellData } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { check } from '../src/actors/checks';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import { CANTRIPS, PRIMER, primerBook } from '../src/rules/cantrips';
import { SCHOOLS, schoolOf, spellFault } from '../src/rules/magic';
import { describeText } from '../src/rules/spell-words';
import type { PlaySession } from '../src/game/session';
import type { Resident } from '../src/world/population';
import { FX, FY, finish, flatSession, logText, ok, person } from './harness';

const [X, Y] = [FX + 20, FY];
const C = (name: string) => ({ ...CANTRIPS.find((c) => c.name === name)! });
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const objAt = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.game.map.objectAt(x, y, null)]?.name;

async function play(): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], people: [person('Bo', 'farmer', [X + 5, Y]), person('Ida', 'weaver', [X - 6, Y + 2])] });
  s.magic.ensure();
  s.game.ambient = { light: 1, range: 30 };
  s.game.refresh();
  return s;
}
/** Casts at a target through the spell's reach, as the cast window does (without the roll and the cost). */
function castAt(s: PlaySession, sp: SpellData, t: Parameters<PlaySession['magic']['reach']>[1], at: [number, number]): string {
  const r = s.magic.reach(sp, t);
  return s.magic.apply(sp, sp.power, r.struck, r.tiles, at, 'success');
}
const atBo = (s: PlaySession) => ({ kind: 'foe' as const, f: { kind: 'person' as const, r: byId(s, 'Bo') } });
const pass = (s: PlaySession, seconds: number) => {
  for (let t = 0; t < seconds; t += 3) {
    s.game.time += 3;
    s.magic.tick(s.game.time, 3);
  }
};

console.log('the fifteen');
{
  ok(CANTRIPS.length === 15 && CANTRIPS.every((c) => !spellFault(c)), 'fifteen cantrips, every one sound');
  const school = (n: string) => schoolOf(C(n));
  ok(school('Acid Spatter') === 'evocation' && school('Turn Blades') === 'abjuration' && school('Crawling Vermin') === 'conjuration' && school('Guidance') === 'divination' && school('Friendliness') === 'enchantment' && school('Disorient') === 'enchantment' && school('Touch of Cold') === 'necromancy' && school('Mending') === 'transmutation' && school('Move Fire') === 'transmutation', 'each in the school its parts give it (a Swarm is Conjuration\'s)');
  const first = SCHOOLS.flatMap((sc) => sc.spells.map((sp) => sp.name));
  ok(CANTRIPS.filter((c) => c.name !== 'Light').every((c) => first.includes(c.name)) && !first.includes('Light') && SCHOOLS.find((x) => x.id === 'evocation')!.spells.find((x) => x.name === 'Arcane Pulse')?.rank === 0, 'among the first spells of their schools (Light is the Mote of Light already)');
  ok(CANTRIPS.every((c) => !/nothing of this kind|nothing the world yet/.test(describeText(c))), 'each told as doing something');
}

console.log('fire and light');
{
  const s = await play();
  castAt(s, C('Create Fire'), { kind: 'tile', x: X + 2, y: Y }, [X + 2, Y]);
  ok(objAt(s, X + 2, Y) === 'spell_flames', 'Create Fire: a fire burns on the one place it was sent');
  castAt(s, C('Create Fire'), { kind: 'self' }, [X, Y]);
  ok(objAt(s, X, Y) !== 'spell_flames', 'never under the caster');
  // Move Fire: the flames drawn from where they burn to another place.
  const said = castAt(s, C('Move Fire'), { kind: 'tile', x: X + 2, y: Y + 3 }, [X + 2, Y + 3]);
  ok((objAt(s, X + 2, Y + 3) === 'spell_flames' || s.fires.isBurning(X + 2, Y + 3)) && objAt(s, X + 2, Y) !== 'spell_flames' && /leaps through the air/.test(said), 'Move Fire: the nearest fire leaps to the place, and is gone where it was');
  castAt(s, C('Move Fire'), { kind: 'tile', x: X + 2, y: Y + 3 }, [X + 2, Y + 3]);
  ok(objAt(s, X + 2, Y + 3) !== 'spell_flames' && !s.fires.isBurning(X + 2, Y + 3), 'sent at a fire, it puts it out');
  s.fires.ignite(X + 4, Y + 4, true);
  castAt(s, C('Move Fire'), { kind: 'tile', x: X + 6, y: Y + 4 }, [X + 6, Y + 4]);
  ok(!s.fires.isBurning(X + 4, Y + 4) && s.fires.isBurning(X + 6, Y + 4), 'a fire in the grass moved, and catching where it lands');
  ok(!/far beyond/.test(castAt(s, C('Move Fire'), { kind: 'tile', x: X - 8, y: Y - 8 }, [X - 8, Y - 8])), 'with no fire near, nothing is moved');
  // Wisp Lights: motes over a spot, no dazzling radiance; held, they go with the caster.
  castAt(s, C('Wisp Lights'), { kind: 'tile', x: X + 3, y: Y - 3 }, [X + 3, Y - 3]);
  const motes = () => s.magic.made.filter((m) => m.dance);
  ok(motes().length >= 5 && !s.magic.made.some((m) => m.zone?.id === 'radiance') && !!s.player!.need(Magic).has('lights', s.game.time), `Wisp Lights: ${motes().length} points of light, held, and no radiance to dazzle`);
  const xs = motes().map((m) => m.x).sort().join();
  pass(s, 3);
  s.game.px += 2;
  pass(s, 3);
  ok(motes().map((m) => m.x - 2).sort().join() === xs, 'the caster goes two paces east: the lights keep their places about them');
  s.player!.need(Magic).breakHeld();
  pass(s, 3);
  ok(!motes().length, 'let go, they go out');
  s.dispose();
}

console.log('a lure, Vertigo, the Swarm');
{
  const s = await play();
  const bo = byId(s, 'Bo');
  castAt(s, C('Lightning Lash'), atBo(s), [bo.x, bo.y]);
  ok(bo.x < X + 5 && bo.x > X, `Lightning Lash: Bo is drawn towards the caster (5 paces to ${bo.x - X})`);
  ok(/draws them towards you/.test(describeText(C('Lightning Lash'))), 'and it says so');
  ok(spellFault({ ...C('Touch of Cold'), toward: true }) !== null, 'only what pushes can pull');
  // Disorient (Vertigo): a person who fails to resist staggers, and their blows go wide.
  let reels = false;
  for (let i = 0; i < 6 && !reels; i++) {
    castAt(s, { ...C('Disorient'), power: 6 }, atBo(s), [bo.x, bo.y]);
    reels = s.magic.fx.reels('person', bo.p.id);
  }
  ok(reels, 'Disorient: Bo reels');
  const at0 = `${bo.x},${bo.y}`;
  let moved = false;
  for (let i = 0; i < 8 && !moved; i++) {
    pass(s, 3);
    moved = `${bo.x},${bo.y}` !== at0;
  }
  ok(moved, 'and staggers a pace astray');
  pass(s, 120);
  ok(!s.magic.fx.reels('person', bo.p.id), 'until it passes');
  // Crawling Vermin (a Swarm): stung, and lurching aside; made over a place, a cloud.
  const before = bo.actor.need(Health).d.wounds.length;
  const tile = `${bo.x},${bo.y}`;
  castAt(s, C('Crawling Vermin'), atBo(s), [bo.x, bo.y]);
  ok(bo.actor.need(Health).d.wounds.length > before && bo.actor.need(Health).d.wounds.some((w) => w.kind === 'bite') && `${bo.x},${bo.y}` !== tile, 'Crawling Vermin: Bo is stung, and lurches aside');
  castAt(s, { ...C('Crawling Vermin'), effect: 'create', duration: 'minute' }, { kind: 'tile', x: X - 2, y: Y - 2 }, [X - 2, Y - 2]);
  ok(s.magic.made.some((m) => m.zone?.id === 'swarm' && m.x === X - 2 && m.y === Y - 2), 'a Swarm made at a place hangs there as a biting cloud');
  s.dispose();
}

console.log('a charm, guidance, mending, a message');
{
  const s = await play();
  const bo = byId(s, 'Bo'), ops = s.people.opinions;
  const was = ops.of(bo.p.id, s.game.time);
  (s.game.dice as unknown as { random: () => number }).random = () => 0.5;
  castAt(s, C('Friendliness'), atBo(s), [bo.x, bo.y]);
  ok(ops.of(bo.p.id, s.game.time) >= was + 30 && s.magic.cantrips.charms.length === 1, 'Friendliness: Bo warms to the caster');
  // Saved, the charm with it.
  const s2 = await flatSession({ at: [X, Y], save: s.snapshot() });
  ok(s2.magic.cantrips.charms[0]?.id === bo.p.id, 'saved, the charm is kept');
  s2.dispose();
  // When it ends: seen through (a sure thing), and resented.
  (s.game.dice as unknown as { random: () => number }).random = () => 0;
  pass(s, 90);
  ok(!s.magic.cantrips.charms.length && ops.of(bo.p.id, s.game.time) < was && /knows now that it was magic|hard look/.test(logText(s)) || ops.causes(bo.p.id, s.game.time).some((c) => c.why === 'bewitched me'), 'its end seen through by Willpower: the warmth gone, and resented');
  // Not seen through: the warmth simply goes.
  const ida = byId(s, 'Ida');
  const wasI = ops.of(ida.p.id, s.game.time);
  (s.game.dice as unknown as { random: () => number }).random = () => 0.5;
  castAt(s, C('Friendliness'), { kind: 'foe', f: { kind: 'person', r: ida } }, [ida.x, ida.y]);
  (s.game.dice as unknown as { random: () => number }).random = () => 0.99;
  pass(s, 90);
  ok(Math.abs(ops.of(ida.p.id, s.game.time) - wasI) < 1 && !ops.causes(ida.p.id, s.game.time).some((c) => c.why === 'bewitched me'), 'not seen through: the warmth simply goes');
  (s.game.dice as unknown as { random: () => number }).random = () => 0.5;
  // Guidance: the next check the better, then spent.
  castAt(s, C('Guidance'), { kind: 'self' }, [X, Y]);
  const r = check(s.player!, 'athletics', { difficulty: 30, now: s.game.time });
  ok(r.mods.some((m) => m.why === 'guidance' && m.value === 8) && !s.player!.need(Magic).has('guided', s.game.time), 'Guidance: the next check is 8 the better, and it is spent');
  ok(!check(s.player!, 'athletics', { difficulty: 30, now: s.game.time }).mods.some((m) => m.why === 'guidance'), 'and the one after is as ever');
  // Mending: the thing chosen, or the most worn.
  const inv = s.player!.need(Inventory);
  const a = makeItem('knife', { condition: 40 }), b = makeItem('knife', { condition: 20 });
  inv.stow(a);
  inv.stow(b);
  ok(s.magic.cantrips.menders()[0]?.uid === b.uid, 'the most worn thing is first to mend');
  const sp = C('Mending');
  ok(s.magic.reach(sp, { kind: 'item', uid: a.uid }).why === null && s.magic.reach(C('Light'), { kind: 'item', uid: a.uid }).why !== null, 'a spell of mending may be cast at a thing carried (and only that spell)');
  s.magic.cantrips.item = a.uid;
  castAt(s, sp, { kind: 'item', uid: a.uid }, [X, Y]);
  ok(a.condition === 70 && b.condition === 20, 'Mending: the knife chosen is mended (40 to 70 in 100)');
  castAt(s, sp, { kind: 'self' }, [X, Y]);
  ok(b.condition === 50, 'cast on oneself, the most worn is mended');
  // Message: talking with Bo across the distance.
  const n0 = logText(s).length;
  const msg = castAt(s, C('Message'), atBo(s), [bo.x, bo.y]);
  s.magic.cantrips.afterCast();
  ok(/your words come to Bo's ear/.test(msg) && /"/.test(logText(s).slice(n0)), 'Message: a talk with Bo, five paces off');
  s.dispose();
}

console.log('the primer');
{
  const p = primerBook();
  ok(p.name === PRIMER && p.spells?.length === 15, 'the primer: a spell book of the fifteen');
  const s = await play();
  let found = false;
  for (let i = 0; i < 40 && !found; i++) {
    const book = makeItem('spell_book');
    s.magic.fill(book);
    found = book.name === PRIMER && book.spells?.length === 15;
  }
  ok(found, 'one spell book found in a few is a primer');
  void Skills;
  s.dispose();
}

finish('cantrips');
