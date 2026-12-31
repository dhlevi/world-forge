/**
 * Monsters (docs/design/monsters.md): the species and their fights, a bane against a monster's
 * weakness (a silver blade, a burning torch) and common steel against the warded, wounds that mend
 * unless the bane has struck, the beasts below the land (the bubble holds the wanderer's level),
 * and silver weapons to be had.
 * npx tsx apps/game/scripts/monster-test.ts (exits non-zero on a failure).
 */
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { SPECIES, SPECIES_BY_ID, monstersOf } from '@worldforge/core/local/fauna';
import { mulberry32 } from '@worldforge/core/gen/rng';
import { Actor } from '../src/actors/actor';
import { Body, Mood, Pools, Skills, Traits } from '../src/actors/components';
import { startingInventory } from '../src/actors/items/inventory';
import { ITEM } from '../src/actors/items/defs';
import { makeItem } from '../src/actors/items/item';
import { Needs } from '../src/actors/needs';
import { Health } from '../src/actors/health';
import { MessageDispatcher } from '../src/engine/messages';
import { Cast } from '../src/actors/cast';
import { armsOf, readyWeapon, strikeBeast, type Target } from '../src/rules/combat';
import { BEASTS, fightOf, planOf } from '../src/rules/beasts';
import { GameMap } from '../src/game/map';
import { Fauna, regrow, type Animal, type FaunaView, type Presence } from '../src/world/fauna';
import { Tracks } from '../src/world/senses';
import type { AnimalGroup, ChunkData } from '../src/worker/protocol';
import { countOf, creatureOf, roomGroups } from '../src/worker/denizens';
import { treasureOf } from '../src/game/below/treasure';
import { failures, ok } from './harness';


function person(seed: number, levels: Record<string, number>, gear: string[] = []) {
  const cast = new Cast(new MessageDispatcher());
  const a = new Actor('person');
  const t = a.add(new Traits(Traits.average()));
  const b = a.add(new Body({ heightCm: 175, weightKg: 75, build: 'average', skin: '', skinHex: '', hair: '', hairHex: '', hairStyle: 'short', beard: 'none', wounds: [] }));
  a.add(new Pools(Pools.fromTraits(t, b)));
  a.add(new Mood([]));
  const inv = a.add(startingInventory([], 0, {}));
  for (const g of gear) inv.d.items.push(makeItem(g));
  a.add(new Needs(Needs.fresh()));
  a.add(new Skills({ ...Skills.empty(), levels, dice: seed } as never));
  a.add(new Health(Health.fresh(75)));
  cast.setPlayer(a);
  cast.setClock(0);
  return { a, inv };
}

// ---- The monsters ----
console.log('monsters');
const monsters = SPECIES.filter((s) => s.monster);
ok(monsters.length >= 8, `a handful of monsters (${monsters.map((s) => s.name).join(', ')})`);
// Golems (constructs, magic.md Stage M10) are made by mages, never found, and undone by unbinding rather than a bane.
const constructs = monsters.filter((s) => s.monster!.kind === 'construct');
ok(monsters.every((s) => (s.monster!.kind === 'construct' || s.monster!.weak.length > 0) && s.monster!.lore.length > 20 && s.monster!.signs.length > 10), 'each has a weakness (a golem its unbinding), its lore and its signs');
ok(constructs.length === 3 && constructs.every((s) => s.density === 0 && !s.habitats.length && !s.monster!.below), `the golems are never found in the wild or below (${constructs.map((s) => s.name).join(', ')})`);
ok(monsters.filter((s) => s.temper === 'aggressive').every((s) => BEASTS[s.id]?.attacks?.includes('sight') && fightOf(s).breaks <= 0.5), 'each fierce one fights as a monster: sets on what it sees, hard to break');
ok(monsters.filter((s) => s.home === 'wild' && !['construct', 'fey'].includes(s.monster!.kind)).every((s) => !!s.bestiary), 'those of the wild come only where the bestiary has them (the fey, where game/fey has them)');
ok(monsters.filter((s) => s.home === 'under' && s.id !== 'lich').every((s) => s.monster!.below?.length), 'those below say where they live (but for the king of the dead, who is only ever in his court)');
ok(['sewer', 'crypt', 'cave', 'deep'].every((w) => monstersOf(w as 'sewer').length >= 1), `the sewers (${monstersOf('sewer').map((s) => s.name).join(', ')}), crypts and caves have their monsters`);
ok(planOf(SPECIES_BY_ID.get('ghoul')!.plan) === 'humanoid', 'a ghoul has a body like a person\'s');
ok(!!ITEM.get('silver_sword')?.bane?.includes('silver') && !!ITEM.get('silver_dagger')?.bane?.includes('silver') && ITEM.get('silver_sword')!.sold!.includes('smithy'), 'silver blades are made, and sold at the smithies');

// ---- The gentler foes of the sewers (from play, 4 December 2026) ----
{
  const tier = (id: string) => SPECIES_BY_ID.get(id)?.monster?.tier ?? 3;
  const gentle = monstersOf('sewer').filter((s) => (s.monster?.tier ?? 3) <= 1).map((s) => s.id);
  ok(['giant_rat', 'kobold', 'sewer_leech'].every((id) => gentle.includes(id)) && !gentle.includes('ghoul') && !gentle.includes('drowned_dead'), `the sewers' top level holds the gentlest (${gentle.join(', ')})`);
  ok(tier('goblin') === 2 && tier('drowned_dead') === 2 && tier('ghoul') === 3, 'goblins and the drowned below them, ghouls lower still');
  const k = fightOf(SPECIES_BY_ID.get('kobold')!), g = fightOf(SPECIES_BY_ID.get('goblin')!), w = fightOf(SPECIES_BY_ID.get('wolf')!);
  const worst = (f: typeof k) => Math.max(...f.blows.map((b) => b.sev));
  ok(worst(k) < worst(g) && worst(g) < worst(w) && k.attack < g.attack && g.attack < w.attack, `a kobold is a lesser foe than a goblin, a goblin than a wolf (blows ${worst(k)}, ${worst(g)}, ${worst(w)})`);
  ok(creatureOf('A band of goblins drives two kobolds before them with whips.') === 'goblin' && creatureOf('Three kobolds keep watch here with sharpened sticks.') === 'kobold' && countOf('Three kobolds keep watch here.', 'kobold') === 3, 'the warrens\' notes name kobolds and goblins');
  const boar = SPECIES_BY_ID.get('boar')!;
  ok(worst(fightOf(boar)) <= 6 && boar.diet !== 'predator', 'a wild boar\'s tusks cut less deep, and it breaks off once it has driven one off with a blow');
}

// ---- Who lives in the rooms (worker/denizens.ts), and their treasure (game/below/treasure.ts) ----
console.log('\nlairs');
ok(creatureOf('Three skeletons in rusted mail rise as the door opens.') === 'skeleton' && countOf('Three skeletons in rusted mail rise as the door opens.', 'skeleton') === 3, 'three skeletons are three of the restless dead');
ok(creatureOf('A pack of hungry ghouls lead by a larger, scarred ghast fight over a fresh corpse.') === 'ghoul' && countOf('A pack of hungry ghouls lead by a larger, scarred ghast.', 'ghoul') === 4, 'a pack of ghouls is four');
ok(creatureOf('The weeping ghost of a young bride asks visitors whether her husband has come.') === 'wraith' && creatureOf('Giant spiders have webbed the roof; wrapped bundles hang from the strands.') === 'giant_spider' && creatureOf('A cave bear sleeps in the deepest corner.') === 'brown_bear', 'a ghost haunts as a wraith; spiders and a bear are what they are');
ok(creatureOf('A hermit druid lives here and does not want to be found.') === null && creatureOf('A cloaker hangs among the stalactites.') === null, 'a hermit, or a beast the game does not have, is only told');
{
  const room = { n: 3, x: 10, y: 10, w: 5, h: 4, name: 'Ossuary', notes: [{ label: 'Creature', text: 'Three skeletons in rusted mail rise as the door opens.' }, { label: 'Hazard', text: 'The floor is rotten.' }] };
  const gs = roomGroups('crypt1', -4, [room], 7, () => true);
  ok(gs.length === 1 && gs[0].species === 'skeleton' && gs[0].members.length === 3 && gs[0].members.every((m) => m.z === -4 && m.x >= 10 && m.x < 15 && m.y >= 10 && m.y < 14), `the skeletons stand in their room (${gs[0]?.members.map((m) => `${m.x},${m.y}`).join(' ')})`);
  ok(JSON.stringify(roomGroups('crypt1', -4, [room], 7, () => true)) === JSON.stringify(gs), 'the same each time');
}
{
  const r = mulberry32(9);
  const pouch = treasureOf('A leather pouch containing twelve silver groschen and a polished quartz pebble.', r);
  ok(pouch[0]?.def === 'pouch' && pouch.some((i) => i.def === 'coin_silver' && i.qty === 12 && i.loc?.at === 'in'), `twelve silver in a pouch (${pouch.map((i) => `${i.qty} ${i.def}`).join(', ')})`);
  const ring = treasureOf('A silver ring set with a moonstone.', r);
  ok(ring.length === 1 && ring[0].def === 'ring' && ring[0].name === 'silver ring set with a moonstone' && ring[0].quality === 'fine', `a ring, named as it is told ("${ring[0]?.name}")`);
  const chest = treasureOf('A small chest with 80 gold pieces and a deed to a farm no one remembers.', r);
  ok(chest[0]?.def === 'sea_chest' && chest.some((i) => i.def === 'coin_gold' && i.qty === 80), 'eighty gold in a chest');
  const gems = treasureOf('A small velvet bag holding three cut garnets and a tarnished silver needle.', r);
  ok(gems.some((i) => i.def === 'gem' && i.qty === 3), 'three garnets');
  ok(treasureOf('A potion of healing in a stoppered clay flask.', r).some((i) => i.def === 'potion') && treasureOf('A map, half burnt, showing a site not far from here.', r).some((i) => i.def === 'old_map'), 'a potion, a map');
}

// ---- Banes ----
console.log('\nbanes');
/** The harm done by so many blows with a weapon to a monster (severity of wounds, summed). */
function harm(gear: string[], species: string, n = 80, torch = false): number {
  const p = person(3, { longblades: 60, shortblades: 60, clubs: 50 }, gear);
  readyWeapon(p.inv);
  if (torch) {
    const t = makeItem('torch');
    t.loc = { at: 'hand', hand: 'left' };
    p.inv.d.items.push(t);
  }
  const s = SPECIES_BY_ID.get(species)!, f = fightOf(s);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const h = new Health(Health.beast(planOf(s.plan), f.kg));
    h.rng = mulberry32(100 + i);
    const t: Target = { name: `the ${s.name}`, health: h, fight: f, size: s.size, asleep: true, unaware: true, weak: s.monster?.weak, warded: !!s.monster?.warded };
    const arms = armsOf(p.inv);
    const blow = torch ? arms.blows.find((b) => b.id === 'torch')! : arms.blows[0];
    const ex = strikeBeast(p.a, t, blow, null, 'balanced', i);
    sum += ex.wounds.reduce((x, w) => x + w.start, 0);
  }
  return sum;
}
const steelGhoul = harm(['sword'], 'ghoul'), silverGhoul = harm(['silver_sword'], 'ghoul');
ok(silverGhoul > steelGhoul * 1.6, `silver bites a ghoul far deeper than steel (${silverGhoul.toFixed(0)} against ${steelGhoul.toFixed(0)})`);
const steelWolf = harm(['sword'], 'werewolf'), silverWolf = harm(['silver_sword'], 'werewolf');
ok(steelWolf > 0 && silverWolf > steelWolf * 3, `steel hardly harms a werewolf, but it is not proof against it; silver does (${silverWolf.toFixed(0)} against ${steelWolf.toFixed(0)})`);
const steelWolfBeast = harm(['sword'], 'wolf'), silverWolfBeast = harm(['silver_sword'], 'wolf');
ok(silverWolfBeast <= steelWolfBeast * 1.1, 'against a common wolf, silver is no better than steel');
{
  const p = person(4, {}, ['sword']);
  readyWeapon(p.inv);
  const t = makeItem('torch');
  t.loc = { at: 'hand', hand: 'left' };
  p.inv.d.items.push(t);
  const b = armsOf(p.inv).blows.find((x) => x.id === 'torch');
  ok(!!b && b.bane?.includes('fire') === true, `a burning torch in the other hand is fire to thrust at a foe ("${b?.name}")`);
  t.uses = 0;
  ok(!armsOf(p.inv).blows.some((x) => x.id === 'torch'), 'not when it has burned out');
}
const torchRat = harm(['sword'], 'giant_rat', 80, true), torchWolf = harm(['sword'], 'wolf', 80, true);
ok(torchRat > torchWolf * 1.5, `fire is the bane of the sewer rats (${torchRat.toFixed(0)} against a wolf's ${torchWolf.toFixed(0)})`);
{
  const s = SPECIES_BY_ID.get('ghoul')!, f = fightOf(s);
  const p = person(5, { longblades: 60 }, ['silver_sword']);
  readyWeapon(p.inv);
  let said = '';
  for (let i = 0; i < 20 && !said; i++) {
    const h = new Health(Health.beast(planOf(s.plan), f.kg));
    h.rng = mulberry32(i);
    const ex = strikeBeast(p.a, { name: 'the ghoul', health: h, fight: f, size: s.size, asleep: true, unaware: true, weak: s.monster!.weak }, armsOf(p.inv).blows[0], null, 'balanced', i);
    if (ex.baned) said = ex.text;
  }
  ok(/silver bites/.test(said), `the telling says so ("${said}")`);
}

// ---- Mending ----
console.log('\nmending');
const troll = SPECIES_BY_ID.get('troll')!;
const animal = (s = troll): Animal => {
  const h = new Health(Health.beast(planOf(s.plan), fightOf(s).kg));
  h.hurt({ kind: 'cut', sev: 12, part: 'torso', cause: 'test', now: 0 });
  return { health: h, s } as unknown as Animal;
};
{
  const a = animal(), before = a.health!.d.wounds.reduce((x, w) => x + w.sev, 0);
  regrow(a, 300, 300);
  const after = a.health!.d.wounds.reduce((x, w) => x + w.sev, 0);
  ok(after < before - 5, `a troll's wounds close as you watch (${before.toFixed(1)} to ${after.toFixed(1)} in five minutes)`);
  const b = animal();
  b.baned = 0;
  regrow(b, 300, 300);
  ok(b.health!.d.wounds.reduce((x, w) => x + w.sev, 0) >= before - 0.01, 'not after its bane has struck it, for the hour');
  regrow(b, 3600, 3900);
  ok(b.health!.d.wounds.length === 0, 'and after that, they close again');
}

// ---- The level below (world/fauna.ts) ----
console.log('\nbelow');
{
  const N = CHUNK * CHUNK;
  const map = new GameMap(() => {});
  for (let cy = -1; cy <= 1; cy++) for (let cx = -1; cx <= 1; cx++) {
    map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as ChunkData);
  }
  const asked: (number | null)[] = [];
  const surface: AnimalGroup = { id: 'w:hare', species: 'hare', members: [{ x: 20, y: 20, z: null }], home: { x: 20, y: 20, r: 4 }, water: null };
  const f = new Fauna((_x, _y, _t, _w, z) => {
    asked.push(z);
    return Promise.resolve({ groups: z === null ? [surface] : [], radius: 64 });
  }, new Tracks());
  const view: FaunaView = { px: 30, py: 30, z: null, time: 86400 * 3, map, isVisible: () => false };
  const who: Presence = { sneaking: false, sneak: 0, light: 1, wind: { x: 1, y: 0, strength: 0 }, winter: false, rise: 6, set: 18 };
  f.take([surface], view);
  ok(f.size === 1 && f.lv === null, 'on the ground, the beasts of the ground');
  f.update({ ...view, z: 7 }, who);
  ok(f.size === 0 && f.lv === 7 && asked[asked.length - 1] === 7, 'gone below, the bubble is cleared, and the beasts of that level asked for');
}

// ---- A horror of the deep keeps to its lair (docs/design/underworld.md, U5) ----
console.log('\nlair');
{
  const N = CHUNK * CHUNK;
  const map = new GameMap(() => {});
  for (let cy = -1; cy <= 2; cy++) for (let cx = -1; cx <= 2; cx++) {
    map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as ChunkData);
  }
  const lair: AnimalGroup = { id: 'r:deep1:lair', species: 'deep_horror', members: [{ x: 24, y: 20, z: null }], home: { x: 20, y: 20, r: 6 }, water: null };
  const f = new Fauna(() => Promise.resolve({ groups: [], radius: 64 }), new Tracks());
  let sees = false;
  const view: FaunaView & { px: number; py: number; time: number } = { px: 52, py: 20, z: null, time: 86400 * 3, map, isVisible: () => sees };
  const who: Presence = { sneaking: false, sneak: 0, light: 1, wind: { x: 1, y: 0, strength: 0 }, winter: false, rise: 6, set: 18 };
  const told: string[] = [];
  f.onSee = (t) => told.push(t);
  f.onStrike = () => {};
  f.take([lair], view);
  sees = true;
  const h = [...f.all()][0] as unknown as { x: number; y: number; fight: unknown; state: string };
  const run = (secs: number) => {
    for (const end = view.time + secs; view.time < end; view.time += 1) f.run(view, who);
  };
  ok(SPECIES_BY_ID.get('deep_horror')?.lair === true && !monstersOf('deep').some((s) => s.id === 'deep_horror') && creatureOf('a horror of the deep, the Hungering Dark') === 'deep_horror', 'a horror of the deep is set in its lair by the key, never met wandering');
  // Watched from outside its lair's reach, it does not stir.
  view.px = 34;
  run(30);
  ok(!h.fight && Math.hypot(h.x - 20, h.y - 20) <= 6 + 4, `seen from beyond its lair (10 tiles off), it keeps to it (at ${h.x},${h.y})`);
  // Come into its lair: it comes at the wanderer.
  view.px = 27;
  run(5);
  ok(!!h.fight, 'come into its lair, it attacks');
  // The wanderer runs far off: it follows no farther than its reach, then turns back.
  for (let k = 0; k < 40; k++) {
    view.px++;
    run(1.5);
  }
  ok(!h.fight && told.some((t) => /turns back/.test(t)) && h.x < 20 + 6 + 20 + 2, `drawn away, it gives up the chase and turns back toward its lair (${told.filter((t) => /turns back/.test(t)).length ? 'told' : 'not told'}; at ${h.x},${h.y})`);
  run(240);
  ok(Math.hypot(h.x - 20, h.y - 20) <= 6 + 3, `and goes back into its lair (at ${h.x},${h.y})`);
}

console.log(failures ? `\n${failures} failed` : '\nall ok');
process.exit(failures ? 1 : 0);
