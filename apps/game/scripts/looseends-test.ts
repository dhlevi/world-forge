/**
 * The loose ends of magic (docs/design/magic.md, Stage M17): Touch of Cold stopping healing, a fire
 * grown and damped, flour showing the unseen, a fall when flight ends over a pit, an iron body's fists
 * and its keeping off of poison, a phantasm and Clear Sight, the travel map's marks, a place scried,
 * a spell sent from an image, werefolk, a familiar's errands, Walk on Water on another, and crops grown.
 * npx tsx apps/game/scripts/looseends-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { Magic, Pools, Traits, type SpellData } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { armsOf } from '../src/rules/combat';
import { spellFault } from '../src/rules/magic';
import { describeText } from '../src/rules/spell-words';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { objectId } from '@worldforge/core/local/tiles';
import { healthOf, steadied } from '../src/world/folk-fight';
import type { PlaySession } from '../src/game/session';
import type { Resident } from '../src/world/population';
import type { PlacedPerson } from '../src/worker/protocol';
import { FX, FY, finish, flatSession, logText, ok, person } from './harness';

const [X, Y] = [FX + 20, FY];
// A were: an id that falls one in two hundred.
let wid = 0;
while (hashString(`were|Wolf${wid}`) % 200 !== 0) wid++;
const WERE = `Wolf${wid}`;
const S = (o: Partial<SpellData>): SpellData => ({ name: 'Test', effect: 'harm', elements: ['fire'], emit: 'target', duration: 'instant', power: 4, components: ['signs'], ...o });
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const dice = (s: PlaySession, v: number) => ((s.game.dice as unknown as { random: () => number }).random = () => v);
const scried: PlacedPerson[] = [person('Far', 'cooper', [X + 500, Y])];
async function play(o: { ground?: (x: number, y: number) => string } = {}): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], ground: o.ground, people: [person('Bo', 'farmer', [X + 5, Y]), person(WERE, 'charcoal burner', [X + 6, Y + 2])], world: { requestPeople: async (x: number) => ({ people: x > X + 100 ? scried : [person('Bo', 'farmer', [X + 5, Y]), person(WERE, 'charcoal burner', [X + 6, Y + 2])], radius: 96 }) } });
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

console.log('touch of cold, a fire, flour, a fall, an iron body');
{
  const s = await play();
  here(s, 'Bo', X + 1, Y);
  const hb = healthOf(byId(s, 'Bo'), s.game.time);
  castAt(s, S({ name: 'Touch of Cold', elements: ['death'], emit: 'touch', power: 2 }), at(s, 'Bo'), [X + 1, Y]);
  ok((hb.d.noMendUntil ?? 0) > s.game.time && /Also: .*not healed/.test(describeText(S({ elements: ['death'], emit: 'touch' }))), 'Touch of Cold: Bo cannot be healed a while');
  ok(/cold to the healing/.test(castAt(s, S({ name: 'Cure', effect: 'create', elements: ['life'], emit: 'touch' }), at(s, 'Bo'), [X + 1, Y])), 'and healing will not take');
  const grow = S({ name: 'Fan the Flames', effect: 'shape', elements: ['fire'], focus: 'flame', dir: 'grow', power: 4 });
  ok(!spellFault(grow) && !spellFault({ ...grow, dir: 'shed' }), 'the focus a fire, grown or shed');
  s.fires.ignite(X + 4, Y - 4, true);
  castAt(s, grow, tile(X + 4, Y - 4), [X + 4, Y - 4]);
  ok(s.fires.near(X + 4, Y - 4, 2).length > 1, `a fire grown spreads (${s.fires.near(X + 4, Y - 4, 2).length} burning)`);
  ok(/sink low/.test(castAt(s, { ...grow, dir: 'shed' }, tile(X + 4, Y - 4), [X + 4, Y - 4])), 'and damped, sinks low');
  const bo = byId(s, 'Bo');
  bo.unseen = s.game.time + 600;
  ok(s.magic.third.unseen(bo), 'Bo is unseen');
  s.oils.burst(makeItem('flour'), [bo.x, bo.y], null);
  ok(!s.magic.third.unseen(bo), 'flour thrown shows him');
  // A fall into a pit as flight ends.
  const mg = s.player!.need(Magic), h = s.player!.need(Health);
  mg.add({ kind: 'levitate', until: s.game.time + 6, power: 3, spell: 'Levitate' });
  pass(s, 3);
  s.game.map.setObjectAt(X, Y, null, objectId('pit')!);
  const w0 = h.d.wounds.length;
  pass(s, 9);
  ok(h.d.wounds.length > w0, 'when flight ends over a pit, the wanderer falls in');
  s.game.map.setObjectAt(X, Y, null, 0);
  // (Bo, set on, had the wanderer draw a knife: put away, for bare fists.)
  if (s.armsDrawn.drawn().length) s.armsDrawn.toggle();
  mg.add({ kind: 'ironbody', until: s.game.time + 600, power: 8, spell: 'Body of Iron' });
  const punch = armsOf(s.player!.need(Inventory)).blows.find((b) => b.id === 'punch');
  ok(punch?.kind === 'crush' && punch.sev >= 6, `Body of Iron: the fist strikes as a mace (${punch?.kind} ${punch?.sev})`);
  ok(h.poison('blood', 0.5) === 0, 'and takes no poison');
  s.dispose();
}

console.log('a phantasm, true seeing, marks, scrying, an image');
{
  const s = await play();
  const mg = s.player!.need(Magic);
  castAt(s, S({ name: 'Phantasm', effect: 'alter', elements: ['light', 'mind'], emit: 'target', power: 4 }), { kind: 'self' }, [X, Y]);
  dice(s, 0.1);
  ok(!!mg.has('phantasm', s.game.time) && s.magic.looseEnds.phantasmMiss(), 'a phantasm on the wanderer: blows go wide');
  mg.add({ kind: 'truesight', until: s.game.time + 600, power: 6, spell: 'Clear Sight' });
  ok(!s.magic.looseEnds.phantasmMiss(), 'Clear Sight is not fooled');
  dice(s, 0.99);
  s.player!.need(Inventory).d.items.push(makeItem('gem', { quality: 'fine' }));
  castAt(s, S({ name: 'Draw a Waygate', effect: 'create', elements: ['space'], emit: 'self', duration: 'day', focus: 'circle' }), { kind: 'self' }, [X, Y]);
  const marks = s.magic.looseEnds.marks();
  ok(marks.some((m) => /circle/.test(m.name)), 'the travel map marks a circle');
  // Scrying a circle far off: the people there seen.
  const c = s.magic.high.far.circles[0];
  c.lon += 0.05;
  s.magic.high.dest = `scry:${c.id}`;
  castAt(s, S({ name: 'Scry', effect: 'sense', elements: ['mind'], emit: 'self' }), { kind: 'self' }, [X, Y]);
  await new Promise((r) => setTimeout(r, 20));
  ok(/In the vision of/.test(logText(s)), `Scrying a place: the vision of it (${logText(s).slice(-90)})`);
  // A spell sent from an image.
  mg.add({ kind: 'image', until: -1, power: 7, spell: 'Send a Likeness', at: { x: X + 10, y: Y, z: null } });
  const from = (s.magic as unknown as { imageOrigin: (sp: SpellData, t: unknown) => [number, number] | null }).imageOrigin(S({}), tile(X + 12, Y));
  ok(from?.[0] === X + 10, 'a spell at a place nearer the image is sent from it');
  s.dispose();
}

console.log('werefolk, a familiar, water walk, crops');
{
  const s = await play({ ground: (x) => (x === X - 3 ? 'water_deep' : x === X - 6 ? 'field' : 'grass') });
  const w = byId(s, WERE);
  ok(s.magic.lycan.folk.isWere(w) && !s.magic.lycan.folk.isWere(byId(s, 'Bo')), 'one in two hundred of the wild is a were');
  let t = s.game.time;
  for (let i = 0; i < 24 * 40 && !s.magic.lycan.folk.moonNight(t); i++) t += 3600;
  s.game.time = t;
  ok(s.magic.lycan.folk.changed(w) && s.shapes.personForm(w.p.id)?.id !== undefined, `on a moonlit night the were is a beast (${s.shapes.personForm(w.p.id)?.name})`);
  here(s, WERE, X + 3, Y);
  // Its Willpower check failed (Stage L1): the beast in a frenzy, at the nearest living thing (Bo kept off).
  here(s, 'Bo', X + 30, Y + 10);
  dice(s, 0.99);
  pass(s, 3);
  ok(w.fight?.foe === 'player', 'and, in a frenzy, comes at the wanderer');
  ok(/silver/.test(s.magic.lycan.folk.silver(w, makeItem('dagger', { stuff: 'silver' })) ?? ''), 'silver burns it');
  s.shapes.restorePerson(w.p.id);
  ok(!s.magic.lycan.folk.changed(w), 'Moonlight calls it back to its own shape');
  // A familiar: fetching, scouting, keeping watch.
  s.servants.familiar(S({ name: 'Call a Familiar', effect: 'bind', elements: ['life', 'spirit'], emit: 'self', focus: 'familiar' }), 3, []);
  const ring = makeItem('ring');
  s.game.ground.put(X + 4, Y + 1, [ring]);
  ok(s.servants.actions(X + 4, Y + 1).some((a) => a.id === 'fam-fetch'), 'a familiar may be sent to fetch a small thing');
  await s.servants.act('fam-fetch', X + 4, Y + 1);
  pass(s, 60);
  ok(s.player!.need(Inventory).d.items.some((i) => i.uid === ring.uid), 'and brings it');
  await s.servants.act('fam-scout', X + 12, Y);
  pass(s, 90);
  ok(/comes back from scouting/.test(logText(s)), 'scouting, it tells what it saw');
  const fam = s.servants.list.find((r) => r.kind === 'familiar')!;
  const fa = s.servants.animalOf(fam)!;
  await s.servants.act('fam-watch', fa.x, fa.y);
  ok(s.servants.watching(), 'and it keeps watch');
  // Walk on Water on Bo.
  here(s, 'Bo', X - 1, Y);
  const bo = byId(s, 'Bo');
  castAt(s, S({ name: 'Walk on Water', effect: 'shape', elements: ['water'], form: 'flowing', emit: 'touch', duration: 'minutes' }), at(s, 'Bo'), [X - 1, Y]);
  ok(s.magic.looseEnds.walksWater(bo) && s.people.mapOf(s.game, bo).passableAt(X - 3, Y, null) && !s.game.map.passableAt(X - 3, Y, null), 'Walk on Water on Bo: the water is ground to him');
  // And on a beast.
  here(s, 'Bo', X + 4, Y);
  s.fauna.shoved(fa, X - 1, Y);
  const wade = () => s.fauna.canStand(fa, X - 3, Y, s.game);
  const before = wade();
  castAt(s, S({ name: 'Walk on Water', effect: 'shape', elements: ['water'], form: 'flowing', emit: 'touch', duration: 'minutes' }), { kind: 'foe', f: { kind: 'beast', a: fa } }, [X - 1, Y]);
  ok(!before && wade(), `and on a beast (${fa.s.name}): deep water it could not cross, it walks (${before}, ${wade()}, ${fa.waterwalk})`);
  const grown = castAt(s, { name: 'Green Growth', effect: 'create', elements: ['life'], emit: 'ground', duration: 'instant', power: 4, components: ['signs'] }, tile(X - 6, Y), [X - 6, Y]);
  ok(/crops/.test(grown), `Green Growth over a field: the crops bettered (${grown})`);
  s.dispose();
}

console.log('a ward on the mind');
{
  const s = await play(), rnd = mulberry32(7), mg = () => s.player!.need(Magic), P = s.player!.need(Pools).d.mentBurst;
  (s.game.dice as unknown as { random: () => number }).random = rnd;
  const ward = S({ name: 'Stout Heart', effect: 'protect', elements: ['mind'], emit: 'touch', duration: 'hour', power: 6 });
  const word = S({ name: 'Reeling Word', elements: ['mind'] }), shapes = S({ name: 'False Shapes', effect: 'alter', elements: ['light', 'mind'] });
  /** How many of a hundred get through to the wanderer. */
  const through = (sp: SpellData) => {
    let n = 0;
    for (let i = 0; i < 100; i++) {
      P.value = 50;
      mg().d.states = mg().d.states.filter((x) => x.kind !== 'phantasm');
      s.magic.castAt(sp, 3, 'the mage');
      if (P.value < 50 || mg().has('phantasm', s.game.time)) n++;
    }
    return n;
  };
  const trait = s.player!.need(Traits).d.traits, w0 = trait.willpower;
  trait.willpower = 6;
  const weak = through(word);
  trait.willpower = 18;
  const strong = through(word);
  ok(weak > 85 && strong < 65, `a mage's word at the mind: ${weak} in 100 reach a weak will, ${strong} a strong one`);
  trait.willpower = 6;
  const bare = through(shapes);
  castAt(s, ward, { kind: 'self' }, [X, Y]);
  const kept = through(shapes), reel = through(word);
  ok(bare > 85 && kept < 40 && reel < 40, `false shapes: ${bare} in 100, and with the mind warded ${kept}; the word, ${reel}`);
  const told = Array.from({ length: 20 }, () => s.magic.castAt(word, 3, 'the mage')).find((t) => /ward on your mind/i.test(t));
  ok(!!told, `and it is told: ${told}`);
  const bolt = S({ name: 'Firebolt', elements: ['fire'] });
  ok(s.magic.fx.wardShare({ kind: 'self' }, ['hot']) === 1 && /strikes|struck|burn/i.test(s.magic.castAt(bolt, 1, 'the mage')), 'fire it does not keep out');
  trait.willpower = w0;
  // On another: spells at their mind, and fear.
  const bo = byId(s, 'Bo'), n = () => {
    s.magic.castProps = ['mental'];
    return Array.from({ length: 200 }, () => s.magic.resists({ kind: 'person', r: bo }, 5)).filter(Boolean).length;
  };
  const b0 = n();
  ok(steadied(bo, s.game.time) === 1, 'Bo is as brave as he is');
  here(s, 'Bo', X + 1, Y);
  castAt(s, ward, at(s, 'Bo'), [X + 1, Y]);
  ok(n() > b0 + 60 && steadied(bo, s.game.time) < 1, `warded, Bo resists more (${b0} of 200 to ${n()}), and breaks later in a fight`);
  s.game.time += 86400;
  ok(steadied(bo, s.game.time) === 1 && s.magic.fx.wardShare({ kind: 'self' }, ['mental']) === 1, 'until it runs out');
  s.dispose();
}

finish('loose ends');
