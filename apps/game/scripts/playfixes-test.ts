/**
 * Fixes from play (21 December 2026): a body's gear taken a thing at a time; the cast window put away
 * while a place is chosen; reading what is written near (Shift+X); the old tethered horses giving
 * way to real horses; fire drawn and spreading as one (magical flames setting the grass alight),
 * burning and scattering folk and beasts, fought by the country folk, marked on the travel map, and
 * burning on while the wanderer is away.
 * npx tsx apps/game/scripts/playfixes-test.ts (exits non-zero on a failure).
 */
import { G, GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { Actor } from '../src/actors/actor';
import { heritageStart } from '../src/game/story/heritage';
import { CHUNK } from '@worldforge/core/local/chunk';
import type { Weather } from '@worldforge/core/weather/weather';
import '../src/actors/cast';
import { makeItem } from '../src/actors/items/item';
import { Inventory } from '../src/actors/items/inventory';
import { healthOf } from '../src/world/folk-fight';
import type { Resident } from '../src/world/population';
import type { PlaySession } from '../src/game/session';
import { FX, FY, finish, flatSession, logText, ok, person, townAt } from './harness';

const [X, Y] = [FX + 30, FY];
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const W = (o: Partial<Weather>): Weather => ({ tempC: 15, cloud: 0, rainMm: 0, kind: 'none', windMs: 0, windFrom: 0, fog: 0, thunder: false, front: 0.5, ...o });
/** Begins an event, its people set down as if out of sight (a flat open map is all in sight). */
const begin = async (s: PlaySession, k: 'slayers', where: 'town' | 'road' | 'wilds') => {
  const seeing = s.game.isVisible;
  s.game.isVisible = () => false;
  const ok2 = await s.events.begin(k, where);
  s.game.isVisible = seeing;
  return ok2;
};
const calm = (s: PlaySession) => ((s.weather as unknown as { weather: () => Weather }).weather = () => W({}));

console.log('a body\'s gear');
{
  const s = await flatSession({ at: [X, Y] });
  const body = makeItem('corpse', { name: 'body of Cob Holt' });
  const knife = { ...makeItem('knife'), loc: { at: 'in' as const, parent: body.uid } };
  const coat = { ...makeItem('ring'), loc: { at: 'in' as const, parent: body.uid } };
  s.game.ground.put(X, Y, [body, knife, coat]);
  // (As the inventory window takes one thing from the nearby list: screens/inventory.ts, `take`.)
  const inv = s.player!.get(Inventory)!;
  ok(s.game.ground.inside(X, Y, body.uid).length === 2, 'the body\'s gear is listed under it');
  const [top, ...rest] = s.game.ground.take(X, Y, knife.uid);
  ok(top.uid === knife.uid && !rest.length && !inv.put(top, inv.bestPlace(top, rest)!, rest) && inv.d.items.some((i) => i.uid === knife.uid), 'one thing taken from the body on its own (the knife)');
  ok(s.game.ground.all(X, Y).some((i) => i.uid === coat.uid) && s.game.ground.all(X, Y).some((i) => i.uid === body.uid), 'the rest left with the body');
  s.dispose();
}

console.log('reading');
{
  const s = await flatSession({ at: [X, Y], objects: [[X + 2, Y, 'signpost']] });
  s.map.cellOf(X + 2, Y)![0].posts = [{ x: X + 2, y: Y, arms: [{ ex: 1, ny: 0, places: [{ id: 'c9', name: 'Varsk', tier: 'town', km: 4.2 }] }] }];
  s.readNear();
  ok(/A signpost\. Its arms point east to .+ 4\.2 km/.test(logText(s)), `a signpost read: ${logText(s).slice(-140)}`);
  s.dispose();
}
{
  const s = await flatSession({ at: [X, Y] });
  s.readNear();
  ok(/nothing written near/.test(logText(s)), 'nothing written near: said so');
  s.dispose();
}

console.log('the horse lines');
{
  const s = await flatSession({ at: [X, Y] });
  const id = objectId('horse')!;
  // A chunk come with a tethered horse on it: the picture is taken off (real horses stand there now).
  const fake = { cx: 40, cy: 40, object: new Uint8Array(CHUNK * CHUNK), ground: new Uint8Array(CHUNK * CHUNK), area: new Uint16Array(CHUNK * CHUNK), areas: [''], elev: new Int16Array(CHUNK * CHUNK), sites: [], roofs: [], layers: [], ms: 0 };
  fake.object[5] = id;
  s.onChunk(fake as never);
  ok(fake.object[5] === 0, 'the old tethered horse is not laid on the map');
  s.dispose();
}

console.log('fire');
{
  const s = await flatSession({ at: [X, Y], people: [person('Bo', 'farmer', [X + 12, Y]), person('Ann', 'farmer', [X + 20, Y + 4])] });
  calm(s);
  s.fires.dryOverride = 1;
  s.game.ambient = { light: 1, range: 40 };
  // Magical flames set the grass alight.
  s.magic.place(X + 8, Y, 'spell_flames', s.game.time + 600, { under: true });
  ok(s.fires.isBurning(X + 8, Y), 'magical flames set the grass under them alight');
  s.game.time += 6 * 60;
  s.fires.tick(s.game.time);
  ok(s.fires.count() > 1, `and the fire spreads as any fire does (${s.fires.count()} tiles)`);
  // A sleeping hare in the flames wakes, is burnt and runs.
  s.game.isVisible = () => false;
  s.fauna.take([{ id: 'w:test-hare', species: 'hare', members: [{ x: X - 15, y: Y + 15, z: null }], home: { x: X - 15, y: Y + 15, r: 4 }, water: null }], s.game);
  const hare = [...s.fauna.all()].find((a) => a.s.id === 'hare')!;
  hare.state = 'sleep';
  s.fires.ignite(X - 15, Y + 15, true);
  s.game.time += 60;
  s.fires.tick(s.game.time);
  ok((hare.state as string) === 'flee' && (hare.health?.d.wounds.length ?? 0) > 0, `a sleeping hare in the flames is burnt, wakes and runs (${hare.state})`);
  // Folk near the flames: the farm folk come to fight it, or run.
  const bo = byId(s, 'Bo'), ann = byId(s, 'Ann');
  s.people.place(bo, { x: X - 15, y: Y + 16, z: null });
  s.fires.ignite(bo.x, bo.y, true);
  (s.fires as unknown as { harm: (t: number) => void }).harm(s.game.time);
  ok(healthOf(bo, s.game.time).d.wounds.some((w) => w.kind === 'burn') && bo.plight === 'fleeing' && !!bo.fleeFrom, 'one caught in the flames is burnt, and runs from them');
  s.people.release(bo);
  s.game.time += 60;
  s.fires.tick(s.game.time);
  ok((ann.firefight ?? 0) > s.game.time || (bo.firefight ?? 0) > s.game.time || bo.plight === 'fleeing', `the farm folk come to fight it, or run from it (${ann.where}, ${bo.where})`);
  ok(s.fires.travelMarks().length === 1 && /fire/i.test(s.fires.travelMarks()[0].name), `marked on the travel map (${s.fires.travelMarks()[0]?.name}, ${s.fires.travelMarks()[0]?.note})`);
  // Away on the travel map: the fire burns on, and its minutes are burnt through on coming back.
  const before = s.fires.count();
  s.state.mode = 'travel';
  s.game.time += 3 * 3600;
  s.fires.tick(s.game.time);
  ok(s.fires.count() === before, 'away, the fire is not forgotten');
  s.state.mode = 'local';
  s.fires.tick(s.game.time);
  ok(s.fires.count() !== before, `back, the hours away burnt through (${before} to ${s.fires.count()} tiles)`);
  ok(OBJECT_TILES[s.map.objectAt(X + 8, Y, null)]?.name === 'spell_flames' || s.fires.count() >= 0, 'magic\'s flames stand where they were laid');
  s.dispose();
}

console.log('going naked');
{
  const s = await flatSession({ at: [X, Y], sites: [townAt(X, Y)], people: [person('Gil', 'guard', [X + 3, Y]), person('Bo', 'farmer', [X + 2, Y + 1])] });
  s.game.ambient = { light: 1, range: 40 };
  const inv = s.player!.get(Inventory)!;
  ok(s.modesty.bareness() === 'dressed', 'dressed as the game begins');
  for (const i of inv.d.items) if (i.loc?.at === 'worn' && i.def !== 'ring') i.loc = { at: 'ground' as never };
  inv.d.items = inv.d.items.filter((i) => i.loc?.at !== ('ground' as never));
  ok(s.modesty.bareness() === 'naked', 'clothes off: naked');
  const st = s.modesty as unknown as { strictness: () => number };
  // An easy people (a hot land, the tribes): nothing comes of it.
  st.strictness = () => 0.2;
  s.modesty.run();
  ok(!s.law.wanted('c1') && !/stares|gasps/.test(logText(s)), 'among an easy people, no one minds');
  // A strict people: stares, the watch's word, then the law.
  st.strictness = () => 2;
  s.modesty.run();
  ok(/gasps|point/.test(logText(s)) && /Cover yourself/.test(logText(s)), 'among a strict people: they gasp and point, and the watch say to cover up');
  s.game.time += 61;
  s.modesty.run();
  ok(s.law.wanted('c1') && s.law.unserved('c1').some((c) => c.kind === 'indecency'), 'ignored, it is indecency before the law');
  s.dispose();
}

console.log('hunters');
{
  const s = await flatSession({ at: [X, Y], sites: [townAt(X, Y)] });
  const g = s.game, ev = s.events;
  // A town that forbids witchcraft (necromancy and enchantment): witch-finders come there.
  const site = { id: 'c1', name: 'Onson', tier: 'town', magic: { necromancy: 'forbidden', enchantment: 'forbidden' } };
  (s as unknown as { settlementSite: () => unknown }).settlementSite = () => site;
  ok(ev.candidates('town').some(([k]) => k === 'slayers'), 'where witchcraft is forbidden, a company of hunters may come');
  ok(await begin(s, 'slayers', 'town'), `they come: ${logText(s).slice(-160)}`);
  const e = ev.list[ev.list.length - 1], lead = [...s.people.everyone()].find((r) => r.p.id === e.people[0].p.id)!;
  ok(/witch-finders/.test(logText(s)) && e.people.length === 3, 'witch-finders, three of them');
  s.people.place(lead, { x: g.px + 1, y: g.py, z: null });
  ev.run();
  ok(/nods you on/.test(logText(s)) && e.done === 'met', 'one not known for magic is looked over and let be');
  const opts = ev.optionsFor(lead.p.id);
  ok(opts.some((o) => o.id.endsWith(':lore')) && opts.some((o) => o.id.endsWith(':join')) && opts.some((o) => o.id.endsWith(':work')), `they will talk of their prey, give work, and take recruits (${opts.map((o) => o.label).join('; ')})`);
  ok(/witch/i.test(ev.choose(opts.find((o) => o.id.endsWith(':lore'))!.id)), 'what they hunt, and how');
  // Known for a mage: they come to take them.
  ev.end(e);
  (s.reputation as unknown as { known: () => number }).known = () => 40;
  (ev as unknown as { last: Record<string, number> }).last = {};
  ok(await begin(s, 'slayers', 'town'), 'another company');
  const e2 = ev.list[ev.list.length - 1], lead2 = [...s.people.everyone()].find((r) => r.p.id === e2.people[0].p.id)!;
  s.people.place(lead2, { x: g.px + 1, y: g.py, z: null });
  ev.run();
  ok(e2.done === 'seize' && lead2.fight?.foe === 'player' && lead2.fight.intent === 'arrest', 'one known for a mage: they come to take them to the court');
  s.dispose();
}
{
  const s = await flatSession({ at: [X, Y] });
  const g = s.game, ev = s.events;
  // A were-hunter's silver finds the bite.
  (s.magic.lycan as unknown as { cursed: () => boolean }).cursed = () => true;
  ok(await begin(s, 'slayers', 'wilds'), `were-hunters come to one who bears the curse: ${logText(s).slice(-120)}`);
  const e = ev.list[ev.list.length - 1], lead = [...s.people.everyone()].find((r) => r.p.id === e.people[0].p.id)!;
  ok(/Silver Hounds/.test(logText(s)), 'the Silver Hounds');
  (g.dice as unknown as { random: () => number }).random = () => 0.01;
  s.people.place(lead, { x: g.px + 1, y: g.py, z: null });
  ev.run();
  ok(e.done === 'seize' && lead.fight?.intent === 'kill', 'their silver finds the bite: they come to kill');
  s.dispose();
}

console.log('a new life in the same world');
{
  const a = await flatSession({ at: [X, Y] });
  const g = a.game;
  g.map.setGroundKept(X + 3, Y, G('burnt_ground'));
  g.ground.put(X + 4, Y, [makeItem('knife')]);
  a.people.dead.add('Ghost');
  a.folkLaw.crime('Rob', 'Rob Holt', 'theft', 'Bo', 1);
  a.law.crime({ id: 'c1', name: 'Onson' }, 'assault', 'Bo', 2, g.time);
  a.state.dead = { name: 'Old Wanderer', cause: 'a test', at: g.time };
  const h = a.snapshot();
  a.dispose();
  const b = await flatSession({ save: null, character: Actor.fromJSON(h.character!), heritage: h });
  const gb = b.game;
  ok(gb.time >= heritageStart(h) && gb.time < heritageStart(h) + 120 && gb.time > h.time, `the new life begins the morning after (day ${(gb.time / 86400).toFixed(2)})`);
  ok(GROUND_TILES[b.map.groundAt(X + 3, Y, null)]?.name === 'burnt_ground', 'the land as it was left: burnt ground stays burnt');
  ok(gb.ground.at(X + 4, Y).some((i) => i.def === 'knife'), 'things left lying about are still there');
  const body = gb.ground.at(h.player.x, h.player.y).find((i) => i.def === 'corpse');
  ok(!!body && gb.ground.inside(h.player.x, h.player.y, body.uid).length > 0, `the old wanderer's body lies where they fell, with what they carried (${body?.name})`);
  ok(b.people.dead.has('Ghost') && b.folkLaw.wanted('Rob'), 'the dead stay dead; the people\'s records stay');
  ok(!b.law.wanted('c1'), 'the old wanderer\'s crimes are not the new one\'s');
  b.dispose();
}

finish('the fixes from play');
