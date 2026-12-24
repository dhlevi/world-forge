/**
 * What was left of the sea (docs/design/water.md, W8): fish taken over a ship's side, and given to her cook; a day at anchor with all hands at
 * the lines, for her stores; a sailor raised to an empty post, and learning it; and her boat, left at the water's edge.
 */
import { GROUND_TILES, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Skills } from '../src/actors/components/index';
import { GOODS } from '../src/actors/data/goods';
import { FISH } from '../src/actors/data/fish';
import { itemDef } from '../src/actors/items/defs';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import { raisedTo } from '../src/rules/crew';
import { fishOf } from '../src/world/fishing';
import type { MarketNode } from '../src/worker/protocol';
import { finish, flatSession, FX as CX, FY, logText, ok } from './harness';

const FX = CX + 40, DAY = 86400, inv = (s: PlaySession) => s.player!.get(Inventory)!;
let voyages = 0;
const start = async (save?: unknown) => {
  const s = await flatSession({ at: [FX, FY], around: 3, ground: (x: number) => (x < FX - 6 ? 'water_deep' : 'grass'), ...(save ? { save: save as never, settle: null } : {}), host: { openCity: async () => {}, toTitle() {}, mercy() {}, voyage: () => void voyages++ }, world: {
    request: (async (kind: string, a: { lon: number; lat: number }) => (kind === 'landfall' ? { lon: a.lon, lat: a.lat, km: 0.6, name: '' } : null)) as never,
  } } as never);
  const [lon, lat] = s.travel.party();
  s.markets.nodes = [{ id: 'A', name: 'Onson', tier: 'city', pop: 8000, lon, lat, realm: 1, cond: 60, f: GOODS.map(() => 1), food: 1, nb: [], port: true } as unknown as MarketNode] as never;
  s.markets.at = ((id: string) => (s.markets.nodes as MarketNode[]).find((n) => n.id === id)) as never;
  s.rovers.pick = () => null;
  const sk = s.player!.get(Skills)!, was = sk.effective.bind(sk);
  sk.effective = (id: string) => (id === 'leadership' ? 60 : id === 'fishing' ? 70 : was(id));
  return s;
};

console.log('the fish of the open sea');
for (const c of ['cold', 'temperate', 'warm'] as const) ok(fishOf('sea', c).length >= 3 && fishOf('sea', c).some((f) => !f.waters.includes('shore')), `${c}: ${fishOf('sea', c).map((f) => f.name).join(', ')}`);
ok(FISH.filter((f) => f.waters.includes('sea')).every((f) => itemDef(`fish_${f.id}`) && itemDef(`roast_${f.id}`)), 'each to be gutted, and roast');

const s = await start(), g = s.game, sh = s.ships, c = sh.crew;
s.field.work = (async (sec: number, _: string, o?: { each?: (done: number) => unknown }) => {
  let spent = 0;
  while (spent < sec) {
    spent = Math.min(sec, spent + 900);
    g.time += 900;
    if (o?.each?.(spent) === false) break;
  }
  return { done: true, spent, why: null };
}) as never;
await s.voyages.chart('A');
inv(s).earn(20000);
sh.buy('cog', 'A');
const ship = sh.own[0];
sh.board(ship, 'A');
await c.makeUp(ship);
c.buyStores(ship, 10);
// (Off the land, and lying to.)
Object.assign(s.voyages.v!, { to: '', toName: 'the open sea' });

console.log('over the side');
ok(await s.deck.enter(), 'on deck');
s.advance(1);
let rail: [number, number] | null = null;
for (let r = 1; r < 25 && !rail; r++) for (let dy = -r; dy <= r && !rail; dy++) for (let dx = -r; dx <= r && !rail; dx++) if (OBJECT_TILES[g.map.objectAt(g.px + dx, g.py + dy, null)]?.name === 'ship_rail') rail = [g.px + dx, g.py + dy];
const [rx, ry] = rail!;
const menu = s.fishing.actions(rx, ry);
ok(menu.some((a) => a.id === 'fishtwo' && !a.why) && /hand-lines/.test(menu[0].label) && !menu.some((a) => /spear|set/.test(a.id)), `at the rail: ${menu.map((a) => a.label).join('; ')}`);
ok(!s.fishing.actions(g.px, g.py).some((a) => /^fish(hour|one)/.test(a.id)), 'not in the middle of the deck');
const isFish = (d: string) => /^fish_/.test(d) && d !== 'fish_guts' && d !== 'fish_spear';
const caught = () => [...inv(s).d.items, ...g.ground.at(g.px, g.py)].filter((i) => isFish(i.def)).reduce((n, i) => n + i.qty, 0);
g.time = Math.floor(g.time / DAY) * DAY + DAY + 6 * 3600;
for (let i = 0; i < 12 && !caught(); i++) {
  await s.fishing.act('fishtwo', rx, ry);
  if (s.voyages.v) s.voyages.v.event = null;
}
ok(caught() > 0 && !inv(s).d.items.some((i) => i.def === 'fishing_rod'), `${caught()} taken with the ship's own line`);
if (!c.carried()) inv(s).d.items.push(makeItem('fish_cod'));
const f0 = ship.food ?? 0, gave = c.carried();
inv(s).d.items.push(makeItem('fish_spear'));
c.toPot(ship);
ok(gave > 0 && Math.abs((ship.food ?? 0) - f0 - gave) < 1e-9 && !c.carried() && inv(s).d.items.some((i) => i.def === 'fish_spear'), `given to the cook: ${gave.toFixed(1)} days of one's food, and the spear kept`);
s.deck.leave(true);

console.log('a day at the lines');
{
  let net = 0;
  const n = c.mouths(ship);
  for (let i = 0; i < 10; i++) {
    const was = ship.food ?? 0;
    s.voyages.bide(24);
    const mid = ship.food ?? 0, said = c.lines(ship);
    if (!i) ok(/kg of fish/.test(said) && (ship.food ?? 0) > mid, said);
    net += (ship.food ?? 0) - was;
  }
  ok(!s.state.dead, 'and the wanderer eats and drinks aboard');
  ok(net > -n * 5 && net < n * 40, `ten days so, with ${n} aboard: stores ${net >= 0 ? 'up' : 'down'} by ${Math.abs(net / n).toFixed(1)} days`);
}

console.log('raised to a post');
{
  for (const h of c.list(ship)) h.mood = 80;
  const had = c.list(ship).filter((h) => h.post === 'mate');
  for (const h of had) h.post = 'hand';
  const l = c.likely(ship, 'mate');
  ok(l.length >= 3 && l[0].n >= l[1].n && raisedTo('cook', 20, 0.5) < 25, `${l.length} who might be mate, the best of them at ${l[0].n}`);
  const h = l[0].h, w = h.wage, said = c.raise(ship, 'mate');
  ok(h.post === 'mate' && h.wage > w && !!h.raised && /before them all/.test(said), said);
  ok(c.likely(ship, 'mate').length === 0 && c.whyNotRaise(ship, 'mate') !== null, 'one mate is enough');
  const n0 = h.n, t0 = g.time;
  for (let i = 0; i < 40; i++) {
    g.time += DAY;
    ship.food = 500;
    h.mood = 80;
    c.tick(g.time);
  }
  // (The crew's days alone: not the wanderer's, who would not have lived through them.)
  g.time = t0;
  ok(h.n > n0 + 2 && h.n < 60, `and has learnt by it: ${n0} to ${h.n.toFixed(0)}`);
  for (const q of c.list(ship)) if (q.post === 'cook') q.post = 'hand';
  for (const q of c.list(ship)) q.mood = 10;
  ok(/will do it for you/.test(c.whyNotRaise(ship, 'cook') ?? ''), 'not if they are sick of you');
  for (const q of c.list(ship)) q.mood = 70;
}

console.log('her boat');
{
  const own = s.ships.own[0];
  ok((await s.ships.ashore()) === null && s.state.mode === 'local' && own.boat === 'due', 'rowed ashore');
  // (The country about, laid out again by the harness: the shore loaded.)
  const shore = JSON.parse(JSON.stringify(s.snapshot()));
  s.dispose();
  const s1 = await start(shore), g = s1.game, sh = s1.ships, ship = sh.own[0];
  s1.toLocal();
  Object.assign(g, { px: FX, py: FY });
  ship.boat = 'due';
  sh.beach();
  const b = ship.boat as unknown as { x: number; y: number };
  ok(!!b && g.map.objectAt(b.x, b.y, null) === O('rowboat') && !!GROUND_TILES[g.map.groundAt(b.x, b.y, null)].water, 'her boat lies at the water\'s edge');
  ok(g.objectWords!(b.x, b.y) === `${ship.name}'s boat`, 'and is called so');
  Object.assign(g, { px: b.x + 1, py: b.y });
  const a = s1.boats.actions(b.x, b.y).find((q) => q.id === 'boat:ship');
  ok(!!a && !a.why && /she lies/.test(a.label), a?.label ?? 'no way to row out');
  // Rowed about in: it is where it was left.
  g.px = b.x;
  s1.boats.step(b.x - 1, b.y);
  ok(sh.boatOf(b.x - 1, b.y) === ship && !sh.boatOf(b.x, b.y), 'rowed about in, it is hers still');
  g.px = b.x + 1;
  const save = JSON.parse(JSON.stringify(s1.snapshot()));
  checkSave(save);
  const t = await start(save);
  ok(t.ships.boatOf(b.x - 1, b.y)?.id === ship.id, 'kept in a save');
  t.dispose();
  const was = voyages;
  await s1.boats.act('boat:ship', b.x - 1, b.y);
  ok(sh.aboard() === ship && voyages > was && ship.boat === undefined && /You row out/.test(logText(s1)), 'and rowed out to her again');
  s1.dispose();
}
finish('seafare');
