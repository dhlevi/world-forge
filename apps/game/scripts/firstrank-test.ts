/**
 * The spells of the first rank (docs/design/magic.md, Stage M12): every one sound; the mendings (Open
 * Door's telling, fog without a gust, food purified, frost that trips, slick ice); a spell held ready
 * for a blow that lands; Venom and Thorns; Jump; Booming Voice, Gift of Tongues, Read a Thing and
 * Conjure Food; a familiar, and seeing through its eyes; and the grimoire.
 */
import '../src/actors/cast';
import { Magic, Skills, type SpellData } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { check } from '../src/actors/checks';
import { INGREDIENTS } from '../src/rules/alchemy';
import { FIRST_RANK, GRIMOIRE, primerBook } from '../src/rules/cantrips';
import { spellFault } from '../src/rules/magic';
import { describeText } from '../src/rules/spell-words';
import type { PlaySession } from '../src/game/session';
import type { Resident } from '../src/world/population';
import { FX, FY, finish, flatSession, ok, person } from './harness';

const [X, Y] = [FX + 20, FY];
const C = (name: string): SpellData => ({ ...FIRST_RANK.find((c) => c.name === name)! });
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const dice = (s: PlaySession, v: number) => ((s.game.dice as unknown as { random: () => number }).random = () => v);

async function play(): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], people: [person('Bo', 'farmer', [X + 5, Y])] });
  s.magic.ensure();
  s.game.ambient = { light: 1, range: 30 };
  s.game.refresh();
  return s;
}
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

console.log('the forty');
{
  ok(FIRST_RANK.length === 40 && FIRST_RANK.every((c) => !spellFault(c)), 'forty spells of the first rank (Ceremony left out), every one sound');
  ok(FIRST_RANK.every((c) => !/nothing of this kind|nothing the world yet|Bends water/.test(describeText(c))), 'each told as doing what it does');
  ok(/lock/.test(describeText(C('Open Door'))) && /fog/.test(describeText(C('Raise Fog'))) && !/gust/.test(describeText(C('Raise Fog'))), 'Open Door eats a lock; Raise Fog makes fog, not a gust');
  const g = primerBook(undefined, true);
  ok(g.name === GRIMOIRE && g.spells?.length === 40, 'the journeyman\'s grimoire: a spell book of the forty');
}

console.log('the mendings');
{
  const s = await play();
  const bo = byId(s, 'Bo'), at0 = [bo.x, bo.y];
  castAt(s, { ...C('Raise Fog'), emit: 'target', duration: 'instant' }, atBo(s), [bo.x, bo.y]);
  ok(s.magic.made.some((m) => m.zone?.id === 'fog') && bo.x === at0[0] && bo.y === at0[1], 'mist made: a fog, and no one thrown back');
  // Grease: slick ice, not walls.
  castAt(s, C('Slick Ground'), { kind: 'tile', x: X - 4, y: Y + 4 }, [X - 4, Y + 4]);
  ok(!s.magic.made.some((m) => s.game.map.objectAt(m.x, m.y, null) === s.game.map.objectAt(X - 4, Y + 4, null) && /ice_wall/.test(String(m.obj))) && s.magic.made.some((m) => m.zone?.id === 'rime'), 'Grease: slick rime over the ground, no walls of ice');
  // Frost trips (one time in three or so: here, a sure thing).
  s.magic.fx.lay('rime', [[bo.x, bo.y]], 4, 60);
  dice(s, 0);
  pass(s, 3);
  ok(!!bo.spellbound && bo.spellbound.until > s.game.time, 'on magical frost, Bo slips and falls');
  dice(s, 0.5);
  // Cleanse Food and Drink.
  const inv = s.player!.need(Inventory);
  const bread = makeItem('bread');
  bread.aged = 9;
  inv.stow(bread);
  const said = castAt(s, C('Cleanse Food and Drink'), { kind: 'self' }, [X, Y]);
  ok(bread.aged === 0 && /food you carry is sound/.test(said), 'Cleanse Food and Drink: the rotten bread is sound again');
  s.dispose();
}

console.log('a blow held ready, Venom, Thorns, Jump');
{
  const s = await play();
  const bo = byId(s, 'Bo');
  s.magic.cond.hold(C('Snaring Blow'), 3);
  ok(s.magic.cond.onStrike({ kind: 'person', r: byId(s, 'Ida') ?? bo }) !== null && !s.magic.cond.held.length, 'Snaring Blow, held ready, goes off when a blow lands');
  ok(s.magic.cond.onStrike({ kind: 'person', r: bo }) === null, 'and once only');
  castAt(s, C('Breath of Poison'), atBo(s), [bo.x, bo.y]);
  ok((bo.actor.need(Health).d.cond.venom ?? 0) > 0, 'Breath of Poison (Venom): a blood poison in Bo');
  const w = bo.actor.need(Health).d.wounds.length;
  castAt(s, { ...C('Burst of Thorns'), trigger: undefined }, atBo(s), [bo.x, bo.y]);
  ok(bo.actor.need(Health).d.wounds.length > w && bo.actor.need(Health).d.wounds.some((x) => x.kind === 'stab') && s.magic.made.some((m) => m.zone?.id === 'brambles'), 'Burst of Thorns: thorns tear, and brambles spring up');
  castAt(s, C('Great Leap'), { kind: 'tile', x: X + 3, y: Y - 1 }, [X + 3, Y - 1]);
  ok(s.game.px === X + 3 && s.game.py === Y - 1, 'Jump: a leap of three paces');
  castAt(s, C('Great Leap'), { kind: 'tile', x: X + 12, y: Y - 1 }, [X + 12, Y - 1]);
  ok(s.game.px === X + 3, 'too far, no leap');
  s.dispose();
}

console.log('voice, tongues, lore, food');
{
  const s = await play();
  const a = s.player!;
  castAt(s, C('Booming Voice'), { kind: 'self' }, [X, Y]);
  ok(check(a, 'intimidation', { difficulty: 30, now: s.game.time }).mods.some((m) => m.why === 'a booming voice'), 'Booming Voice: Intimidation the better');
  ok(!check(a, 'athletics', { difficulty: 30, now: s.game.time }).mods.some((m) => m.why === 'a booming voice'), 'and not Athletics');
  const other = [3, 4, 5, 6].find((i) => !(String(i) in a.need(Skills).d.languages))!;
  ok(a.need(Skills).reads(other) < 60, 'a strange tongue, unread');
  castAt(s, C('Gift of Tongues'), { kind: 'self' }, [X, Y]);
  ok(a.need(Skills).reads(other) >= 60 && a.need(Skills).speaks(other) >= 60, 'Gift of Tongues: it is read and understood');
  pass(s, 3700);
  ok(a.need(Skills).reads(other) < 60, 'until the spell runs out');
  // Read a Thing: an ingredient's virtues learnt; a thing with a spell laid in it told.
  const inv = a.need(Inventory);
  const herb = makeItem('ingredient');
  herb.ing = INGREDIENTS[0].id;
  inv.stow(herb);
  s.magic.cantrips.item = herb.uid;
  ok(/its virtues are/.test(castAt(s, C('Read a Thing'), { kind: 'item', uid: herb.uid }, [X, Y])), 'Read a Thing: an ingredient\'s virtues');
  const ring = makeItem('ring');
  ring.imbued = { spell: { ...C('Unseen Mail') }, charges: 3 } as never;
  inv.stow(ring);
  s.magic.cantrips.item = ring.uid;
  ok(/Unseen Mail is laid in it.*3 charges/.test(castAt(s, C('Read a Thing'), { kind: 'item', uid: ring.uid }, [X, Y])), 'Read a Thing: the spell laid in a ring, and its charges');
  const loaves = () => inv.d.items.filter((i) => i.def === 'bread').reduce((n, i) => n + (i.qty ?? 1), 0);
  const n0 = loaves();
  castAt(s, C('Conjure Food'), { kind: 'self' }, [X, Y]);
  ok(loaves() === n0 + 2 && inv.d.items.filter((i) => i.def === 'bread').every((i) => (i.aged ?? 0) >= 2), 'Conjure Food: two loaves, that will not keep');
  s.dispose();
}

console.log('a familiar, and its eyes');
{
  const s = await play();
  castAt(s, C('Call a Familiar'), { kind: 'self' }, [X, Y]);
  const fam = s.servants.list.find((r) => r.kind === 'familiar');
  const beast = [...s.fauna.all()].find((x) => x.servant === fam?.id);
  ok(!!fam && fam.until === -1 && !!beast, `Call a Familiar: ${fam?.name}, at your side, until dismissed`);
  ok(/already/.test(castAt(s, C('Call a Familiar'), { kind: 'self' }, [X, Y])), 'one at a time');
  // Out of the wanderer's sight, with dim light about.
  s.fauna.shoved(beast!, X + 15, Y);
  s.game.ambient = { light: 1, range: 3 };
  s.game.refresh();
  ok(!s.game.isVisible(X + 16, Y), 'far off, beside the familiar, is out of sight');
  castAt(s, C("A Beast's Eyes"), { kind: 'foe', f: { kind: 'beast', a: beast! } }, [beast!.x, beast!.y]);
  s.game.refresh();
  ok(!!s.player!.need(Magic).has('bond', s.game.time) && s.game.isVisible(X + 16, Y), 'A Beast\'s Eyes: what the familiar sees is seen');
  const s2 = await flatSession({ at: [X, Y], save: s.snapshot() });
  ok(s2.servants.list.some((r) => r.kind === 'familiar' && r.until === -1), 'saved, the familiar stays');
  s2.dispose();
  s.dispose();
}

console.log('found');
{
  const s = await play();
  let found = false;
  for (let i = 0; i < 80 && !found; i++) {
    const book = makeItem('spell_book');
    s.magic.fill(book);
    found = book.name === GRIMOIRE && book.spells?.length === 40;
  }
  ok(found, 'one spell book found in a few is the grimoire');
  s.dispose();
}

finish('firstrank');
