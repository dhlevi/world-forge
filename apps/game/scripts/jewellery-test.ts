/**
 * Jewellery (docs/design/crafting.md, Jewellery): bars drawn into wire of their metal; chains,
 * rings, earrings, bracelets, brooches, necklaces, anklets, torcs and circlets made of it at a
 * jeweller's bench; wooden and clay rings, bangles and beads anywhere; gemstones set in metal
 * pieces (named and worth their stone), and a set stone anchoring a spell in its own piece.
 * npx tsx apps/game/scripts/jewellery-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Identity, Skills } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { itemName, itemValue, makeItem, type Item } from '../src/actors/items/item';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { make, plan, RECIPE, RECIPES, settable } from '../src/rules/crafting';
import { anchorOf, takesRune } from '../src/rules/imbuing';
import type { PlacedPerson, SiteInfo, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];
void X;
void Y;

async function play(people: PlacedPerson[] = []): Promise<PlaySession> {
  const restore = readSave(fixture);
  const world: SessionWorld = {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people, radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
  };
  const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
  const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world, host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 2; cy <= cy0 + 2; cy++) for (let cx = cx0 - 2; cx <= cx0 + 2; cx++) {
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [] } as never);
  }
  s.game.z = null;
  s.state.mode = 'local';
  s.game.ambient = { light: 1, range: 30 };
  s.field.stepMs = 0;
  s.advance(1);
  for (let i = 0; i < 20 && s.people.size < people.length; i++) await new Promise((r) => setTimeout(r, 5));
  s.advance(1);
  s.game.refresh();
  // Long study is not broken off by hunger and weariness here (the needs are tested elsewhere).
  (s.field as unknown as { danger: () => string | null }).danger = () => null;
  return s;
}

/** Puts the wanderer in a settlement whose news is known (its places, and how it regards magic). */

function inTown(s: PlaySession): void {
  const site = { id: 'tw1', name: 'Onson', tier: 'city', places: [] } as unknown as SiteInfo;
  s.game.hud.settlement = { id: 'tw1', name: 'Onson', tier: 'city' };
  (s as unknown as { siteCache: Map<string, SiteInfo | null> }).siteCache.set('tw1', site);
}
const rolls = (s: PlaySession, n: number) => {
  s.player!.need(Skills).d100 = () => n;
};
const name = (it: Item) => itemName(it, true);

console.log('\nwhat pieces are made of');
{
  const ring = (stuff?: string) => makeItem('ring', stuff ? { stuff } : {});
  ok(name(ring('gold')) === 'a gold ring' && name(makeItem('earrings', { stuff: 'silver' })) === 'silver earrings' && name(makeItem('ring', { stuff: 'oak' })) === 'an oak ring', `named for their stuff (${name(ring('gold'))}, ${name(makeItem('ring', { stuff: 'oak' }))})`);
  const v = (st?: string) => itemValue(ring(st));
  ok(v('platinum') > v('gold') && v('gold') > v('silver') * 5 && v('silver') === v() && v('copper') < v('silver') && v('oak') < v('silver') / 3 && v('clay') < v('oak'), `worth by stuff: platinum ${v('platinum')}, gold ${v('gold')}, silver ${v('silver')} (as one bought, ${v()}), copper ${v('copper')}, oak ${v('oak')}, clay ${v('clay')}`);
  const wire = (st: string) => itemValue(makeItem('wire', { stuff: st }));
  ok(wire('silver') * 100 === itemValue(makeItem('trade_silver')) && wire('gold') * 20 === itemValue(makeItem('trade_gold')), `wire worth its bar (silver ${wire('silver')} × 100, gold ${wire('gold')} × 20)`);
  const set = makeItem('ring', { stuff: 'silver' });
  set.set = { stuff: 'ruby', quality: 'fine' };
  ok(name(set) === 'a silver ring set with a ruby' && itemValue(set) > itemValue(makeItem('gem', { stuff: 'ruby', quality: 'fine' })), `a stone set: ${name(set)}, ${itemValue(set)}`);
  const ear = makeItem('earrings', { stuff: 'gold' });
  ear.set = { stuff: 'amethyst', quality: 'common' };
  ok(name(ear) === 'gold earrings set with amethysts', `and a pair: ${name(ear)}`);
  ok(settable(makeItem('ring', { stuff: 'gold' })) && settable(makeItem('necklace')) && !settable(makeItem('ring', { stuff: 'oak' })) && !settable(makeItem('ring', { stuff: 'clay' })) && !settable(set) && !settable(makeItem('prayer_beads')), 'a stone set only in metal, and once');
  ok(takesRune(makeItem('ring', { stuff: 'silver' })) && !takesRune(makeItem('ring', { stuff: 'oak' })), 'a rune is cut in a metal ring, not a wooden one');
  ok(anchorOf(set)?.anchor === 'gem' && anchorOf(set)?.grade === 2 && anchorOf(makeItem('ring')) === null, 'a set stone anchors a spell as a gemstone of its quality');
}

console.log('\nat the jeweller\'s bench');
{
  const s = await play();
  const a = s.player!, inv = a.need(Inventory);
  a.need(Skills).d.levels.jewelsmith = 40;
  a.need(Skills).d.levels.carpentry = 30;
  a.need(Skills).d.levels.artistry = 30;
  rolls(s, 30);
  const st = (benches: string[], items: Item[], fire = false) => ({ items: () => items, benches, water: true, fire });
  const run = (id: string, items: Item[], benches = ['jeweller'], fire = false) => {
    const p = plan(a, RECIPE.get(id)!, st(benches, items, fire));
    return p.why ? p.why : make(a, p, s.game.time);
  };
  const jew = RECIPES.filter((r) => r.craft === 'jewellery').map((r) => r.id);
  ok(['cut_gem', 'draw_silver_wire', 'draw_gold_wire', 'draw_platinum_wire', 'draw_copper_wire', 'draw_tin_wire', 'draw_iron_wire', 'make_chain', 'make_ring', 'make_torc', 'set_gem', 'carve_wood_rings', 'clay_bangles'].every((x) => jew.includes(x)), `the jeweller's work: ${jew.length} recipes`);
  const silver = run('draw_silver_wire', [makeItem('trade_silver')]);
  ok(typeof silver !== 'string' && silver.items.reduce((t, i) => t + i.qty, 0) === 100 && silver.items.every((i) => i.def === 'wire' && i.stuff === 'silver'), `a bar of silver drawn into a hundred silver wires (${typeof silver === 'string' ? silver : silver.text})`);
  const gold = run('draw_gold_wire', [makeItem('trade_gold')]);
  ok(typeof gold !== 'string' && gold.items[0].qty === 20 && gold.items[0].stuff === 'gold', 'a small bar of gold into twenty');
  ok(typeof run('draw_silver_wire', [makeItem('trade_silver')], []) === 'string', 'only at a jeweller\'s bench');
  const sw = makeItem('wire', { stuff: 'silver', qty: 10 }), gw = makeItem('wire', { stuff: 'gold', qty: 10 });
  const ringM = run('make_ring', [gw]);
  const ring = typeof ringM === 'string' ? null : ringM.items[0];
  ok(!!ring && name(ring) === 'a gold ring' && ring.maker === a.get(Identity)?.name, `a ring of its wire's metal (${ring && name(ring)})`);
  const chainM = run('make_chain', [sw]);
  const chain = typeof chainM === 'string' ? null : chainM.items[0];
  ok(!!chain && chain.def === 'chain' && chain.stuff === 'silver', `a silver chain from three wires (${chain && name(chain)})`);
  const neck = chain ? run('make_necklace', [chain, sw]) : 'no chain';
  ok(typeof neck !== 'string' && neck.items[0].def === 'necklace' && neck.items[0].stuff === 'silver', `a chain and a clasp make a silver necklace (${typeof neck === 'string' ? neck : neck.text})`);
  const torc = run('make_torc', [gw]);
  ok(typeof torc !== 'string' && torc.items[0].def === 'torc' && itemValue(torc.items[0]) > 4 * itemValue({ ...gw, qty: 1 }), `a gold torc worth more than its four wires (${typeof torc === 'string' ? torc : itemValue(torc.items[0])})`);
  const oak = makeItem('wood_block', { stuff: 'oak' });
  const wood = run('carve_wood_rings', [oak, makeItem('knife')], []);
  ok(typeof wood !== 'string' && wood.items.reduce((t, i) => t + i.qty, 0) === 6 && wood.items[0].stuff === 'oak', `six oak rings carved from a block, anywhere (${typeof wood === 'string' ? wood : wood.text})`);
  ok(typeof run('clay_bangles', [makeItem('clay')], []) === 'string', 'clay is fired only by a fire');
  const clay = run('clay_bangles', [makeItem('clay')], [], true);
  ok(typeof clay !== 'string' && clay.items[0].def === 'bracelet' && clay.items[0].stuff === 'clay', `clay bangles fired in the embers (${typeof clay === 'string' ? clay : clay.text})`);
  void inv;
}

console.log('\nsetting a stone');
{
  const s = await play();
  inTown(s);
  const a = s.player!, inv = a.need(Inventory);
  a.need(Skills).d.levels.jewelsmith = 40;
  inv.earn(100);
  rolls(s, 30);
  const ring = makeItem('ring', { stuff: 'gold' }), oak = makeItem('ring', { stuff: 'oak' }), ruby = makeItem('gem', { stuff: 'ruby', quality: 'fine' });
  for (const it of [ring, oak, ruby]) inv.stow(it);
  const keys = () => s.crafting.options().filter((o) => o.key.startsWith('set_gem')).map((o) => o.key);
  ok(keys().includes(`set_gem:${ring.uid}`) && !keys().includes(`set_gem:${oak.uid}`), `the window offers to set a stone in the gold ring, not the oak one (${keys().length})`);
  ok(!!s.crafting.options().find((o) => o.key === `set_gem:${ring.uid}`)?.plan.why, 'not without a jeweller\'s bench');
  ok(s.crafting.hire('jeweller'), 'a jeweller\'s bench hired');
  // (The town is not about the wanderer once time passes in this harness: the bench is kept to hand.)
  s.crafting.benches = () => ['jeweller'];
  const before = itemValue(ring);
  const done = await s.crafting.make(`set_gem:${ring.uid}`);
  const after = inv.d.items.find((i) => i.uid === ring.uid);
  ok(done === 1 && !!after?.set && after.set.stuff === 'ruby' && after.set.quality === 'fine' && !inv.d.items.some((i) => i.def === 'gem'), `the ruby set in the ring, and gone from the pack (${after && name(after)})`);
  ok(!!after && itemValue(after) > before + 300, `worth its stone (${before} to ${after && itemValue(after)})`);
  const amethyst = makeItem('gem', { stuff: 'amethyst' }), plain = makeItem('ring', { stuff: 'silver' });
  inv.stow(amethyst);
  inv.stow(plain);
  rolls(s, 100);
  await s.crafting.make(`set_gem:${plain.uid}`);
  ok(!plain.set && !inv.d.items.some((i) => i.def === 'gem'), `a fumble cracks the stone (${s.hud.log.slice(-2).map((l) => l.text).join(' | ')})`);
}

console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
