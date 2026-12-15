/**
 * The guild halls (docs/design/factions.md, Stage F3; game/factions.ts): each hall a guild of its
 * own, joined on its craft's terms; the townsfolk of its craft its fellows; the hall's bench free to
 * members, lessons at half; the journeymen's teaching and stores; gifts toward a rank; a master's pay
 * and mark; members put out when the guild thinks too ill of them; and the halls' work, made by the
 * wanderer's own hand (the make task).
 * npx tsx apps/game/scripts/guilds-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Identity, Skills } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { GUILD_GIFT } from '../src/game/factions';
import { carriedFor } from '../src/game/quests/checks';
import { BUILT_TYPES, type QTask } from '../src/game/quests/model';
import type { Resident } from '../src/world/population';
import type { PlacedPerson, SiteInfo, SitePlace, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

const person = (id: string, trade: string, dx: number, dy: number, o: Partial<PlacedPerson> = {}): PlacedPerson => {
  const at = { x: X + dx, y: Y + dy, z: null };
  return {
    id, name: `${id} Holt`, given: id, female: false, age: 30, culture: 0, people: 'the folk', trade, role: 'head', traits: [], means: 'middling',
    household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: 'craft', day: 0,
    plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: 's',
    look: { kind: 'human', skin: '#d8b090', hair: '#5a3a20', hairStyle: 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] }, ...o,
  };
};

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

const hallOf = (id: string, h: string) => ({ id, name: `the Hall of the ${h}`, kind: 'guild', role: `guild:${h}`, lon: 0, lat: 0 }) as unknown as SitePlace;
const SMITHS = hallOf('pl-smi', 'smiths'), ALCH = hallOf('pl-alc', 'alchemists'), WEAVERS = hallOf('pl-wea', 'weavers');

/** Puts the wanderer in a city whose places are known: the halls of the smiths, the alchemists and the weavers. */
function inTown(s: PlaySession): SiteInfo {
  const site = { id: 'tw1', name: 'Onson', tier: 'city', places: [SMITHS, ALCH, WEAVERS] } as unknown as SiteInfo;
  s.game.hud.settlement = { id: 'tw1', name: 'Onson', tier: 'city' };
  (s as unknown as { siteCache: Map<string, SiteInfo | null> }).siteCache.set('tw1', site);
  return site;
}
const byId = (s: PlaySession, id: string): Resident => [...s.people.all()].find((r) => r.p.id === id)!;

console.log('\nhall guilds, and their fellows');
{
  const s = await play([person('Cob', 'blacksmith', 2, 1), person('Ned', 'cobbler', 3, 1), person('Ada', 'alchemist', 4, 1)]);
  inTown(s);
  const F = s.factions;
  const ids = (p: SitePlace) => F.placeFactions(p).map((f) => f.id);
  ok(ids(SMITHS).includes('guild:smiths@tw1') && ids(ALCH).includes('guild:alchemists@tw1'), `each hall is a guild of its own (${ids(SMITHS).join(', ')}; ${ids(ALCH).join(', ')})`);
  const cob = F.of(byId(s, 'Cob')).map((f) => f.id), ned = F.of(byId(s, 'Ned')).map((f) => f.id), ada = F.of(byId(s, 'Ada')).map((f) => f.id);
  ok(cob.includes('guild:smiths@tw1') && !cob.includes('guild:craftsfolk@tw1'), `a smith belongs to the smiths' hall (${cob.filter((x) => x.startsWith('guild')).join(', ')})`);
  ok(ned.includes('guild:craftsfolk@tw1') && !ned.some((x) => /smiths|weavers/.test(x)), 'a cobbler, whose craft has no hall here, keeps the guild of their trade');
  ok(ada.includes('guild:alchemists@tw1'), 'an alchemist, whose trade had no guild before, belongs to the alchemists\' hall');
  const sk = s.player!.need(Skills);
  sk.d.levels.alchemy = 0;
  sk.d.levels.herbalism = 0;
  const j = F.joinOptions(ALCH).find((o) => o.id.includes('alchemists'));
  ok(!!j && /alchemists' guild of Onson/.test(j.label) && !!j.why && /Alchemy/.test(j.why), `joined on the craft's terms: "${j?.label}" (${j?.why})`);
  sk.d.levels.alchemy = 25;
  ok(!F.joinOptions(ALCH).find((o) => o.id.includes('alchemists'))?.why, 'and taken with the craft');
}

console.log('\nwhat membership gives');
{
  const s = await play();
  const site = inTown(s);
  const F = s.factions, inv = s.player!.need(Inventory);
  inv.earn(10000);
  const m0 = inv.money();
  const sk = s.player!.need(Skills);
  sk.d.levels.alchemy = 25;
  sk.language('0', 'Common', 60, 50);
  const fee0 = s.crafting.benchFee('alchemist');
  const T = s.teaching;
  const price = (key: string) => T.teachables(ALCH, site).find((t) => t.key === key)?.price ?? -1;
  const mineral = T.teachables(ALCH, site).find((t) => t.kind === 'ingredient');
  const p0 = mineral ? price(mineral.key) : -1;
  const ward0 = T.teachables(ALCH, site).find((t) => t.key === 'brew:ward');
  F.book.join(F.hallGuild('alchemists', { id: 'tw1', name: 'Onson' }), 'asked', s.game.time);
  ok(fee0 > 0 && s.crafting.benchFee('alchemist') === 0 && s.crafting.benchFee('forge') > 0, `the hall's bench is free to its members (${fee0} copper before), not another hall's`);
  ok(s.crafting.hire('alchemist') && s.crafting.benches().includes('alchemist') && inv.money() === m0, 'and hired for nothing');
  const p1 = mineral ? price(mineral.key) : -1;
  ok(p0 > 1 && Math.abs(p1 - p0 / 2) <= 1, `lessons at the hall at half (${p0} → ${p1})`);
  const ward1 = T.teachables(ALCH, site).find((t) => t.key === 'brew:ward');
  ok(!ward0 || /journeymen/.test(ward0.why ?? ''), `the guild's own brews only to its journeymen (${ward0?.why ?? 'not offered with these plants'})`);
  ok(!ward1 || /journeymen/.test(ward1.why ?? ''), 'still not to an apprentice');
  // Gifts toward a rank: three, as an apprentice, make a journeyman (work 3, standing 15 + 3 × 5).
  const g = F.giftOption(ALCH);
  ok(!!g && g.cost === GUILD_GIFT[0] && !g.why, `a gift may be made: "${g?.label}"`);
  for (let i = 0; i < 3; i++) F.gift(ALCH);
  ok(inv.money() === m0 - 3 * GUILD_GIFT[0] && F.hallRank(ALCH) === 1, `three gifts make a journeyman (rank ${F.hallRank(ALCH)}, ${inv.money()} copper left)`);
  ok(F.giftOption(ALCH)?.cost === GUILD_GIFT[1], `dearer for a journeyman (${F.giftOption(ALCH)?.cost})`);
  const ward2 = T.teachables(ALCH, site).find((t) => t.key === 'brew:ward');
  ok(!ward2 || !/journeymen/.test(ward2.why ?? ''), 'a journeyman is taught the guild\'s brews');
  ok(F.giftOption(SMITHS) === null, 'no gift where not a member');
  // A master's pay and mark.
  F.book.join(F.hallGuild('smiths', { id: 'tw1', name: 'Onson' }), 'asked', s.game.time);
  const me = s.player!.get(Identity)!.name;
  const bar = makeItem('trade_iron', { qty: 2 });
  bar.maker = me;
  const bought = makeItem('trade_iron', { qty: 2 });
  ok(F.markFactor(bar) === 1 && F.payFactor(null, SMITHS) === 1, 'an apprentice has no mark, nor a master\'s pay');
  F.book.members.get('guild:smiths@tw1')!.rank = 2;
  ok(F.markFactor(bar) > 1 && F.markFactor(bought) === 1, `a master's own work sells for more (${F.markFactor(bar)}), not what they bought`);
  ok(F.payFactor(null, SMITHS) === 1.5 && F.payFactor(null, ALCH) === 1, 'a master is paid half again for the guild\'s work');
  // Put out of the guild.
  F.book.deed(F.hallGuild('smiths', { id: 'tw1', name: 'Onson' }), 'test', -80, s.game.time);
  F.expel();
  ok(!F.book.isMember('guild:smiths@tw1') && F.book.isMember('guild:alchemists@tw1'), 'a guild that thinks too ill of a member puts them out');
}

console.log('\nthe make task');
{
  const s = await play();
  inTown(s);
  const inv = s.player!.need(Inventory), me = s.player!.get(Identity)!.name;
  ok(BUILT_TYPES.has('make'), 'the make task is checked');
  const k = { id: 'x', type: 'make', label: 'cloth', match: '^cloth$', count: 2, quality: 'common', deliverTo: 'giver' } as QTask;
  const poor = makeItem('cloth', { quality: 'poor' }), mine = makeItem('cloth'), bought = makeItem('cloth');
  poor.maker = me;
  mine.maker = me;
  inv.d.items.push(poor);
  inv.d.items.push(bought);
  ok(carriedFor(inv, k, me).n === 0, 'bought cloth and poor work do not count');
  inv.d.items.push(mine);
  ok(carriedFor(inv, k, me).n === 1 && carriedFor(inv, k).n === 0, 'only things of the wanderer\'s own making, as good as asked');
  ok(carriedFor(inv, { ...k, type: 'collect' }).n >= 3, 'a collect task takes any');
  const { GUILD_JOBS } = await import('../src/game/quests/tpl-guilds');
  const makes = GUILD_JOBS.filter((t) => t.beats.some((b) => b.tasks.some((x) => x.type === 'make'))).map((t) => t.id);
  ok(['guild_potions', 'guild_dressed', 'guild_cloth', 'guild_bars', 'guild_bandages', 'guild_draughts'].every((x) => makes.includes(x)), `the halls' work asks for things of the wanderer's making (${makes.join(', ')})`);
  const { makeQuest } = await import('../src/game/quests/making');
  const q = makeQuest(s, GUILD_JOBS.find((t) => t.id === 'guild_bars')!, { kind: 'place', id: 'pl-smi', name: 'the Hall of the smiths', placeId: 'pl-smi' }, null, 5, { lon: 10, lat: 50 });
  ok(!!q && q.reward.copper > 0, `the smiths ask for iron of the wanderer's smelting (${q?.title}, ${q?.reward.copper} copper)`);
}

console.log('\nmithril from the dwarves, and the townsfolk\'s arms worn');
{
  const { keepsMithril, showsMithril, mithrilWares, MITHRIL_FRIEND, MITHRIL_GOOD } = await import('../src/game/mithril');
  const dwarf = (id: string) => person(id, 'blacksmith', 2, 1, { look: { kind: 'dwarf', skin: '#c8a080', hair: '#7a4a20', hairStyle: 'short', beard: 'full', cloth: ['#6a5a46', '#5a4a36', '#4e4a3e'] } as never });
  let n = 0;
  while (!keepsMithril({ p: { id: `D${n}`, trade: 'blacksmith', look: { kind: 'dwarf' } } } as never)) n++;
  let m = 0;
  while (keepsMithril({ p: { id: `E${m}`, trade: 'blacksmith', look: { kind: 'dwarf' } } } as never)) m++;
  const s = await play([dwarf(`D${n}`), dwarf(`E${m}`), person('Hal', 'blacksmith', 4, 1), person('Pip', 'guard', 3, 2)]);
  inTown(s);
  const keeper = byId(s, `D${n}`), other = byId(s, `E${m}`), human = byId(s, 'Hal');
  let kept = 0;
  for (let i = 0; i < 400; i++) if (keepsMithril({ p: { id: `x${i}`, trade: 'smith', look: { kind: 'dwarf' } } } as never)) kept++;
  ok(kept > 60 && kept < 140 && !keepsMithril(human) && !keepsMithril(other), `one dwarven smith in four keeps mithril (${kept} of 400), never a man (${keepsMithril(human)})`);
  ok(!showsMithril(s, keeper), 'not shown to a stranger');
  s.people.opinions.add(keeper.p.id, keeper.p.name, 'a friend', MITHRIL_GOOD + 5, s.game.time, 365);
  ok(!showsMithril(s, keeper), 'nor to a good friend whose name stands low in the town');
  s.factions.book.deed({ id: 'town:tw1', kind: 'town', name: 'Onson' }, 'test', 60, s.game.time);
  ok(showsMithril(s, keeper), 'but to a good friend well thought of in the town');
  s.factions.book.deed({ id: 'town:tw1', kind: 'town', name: 'Onson' }, 'test', -120, s.game.time);
  s.people.opinions.add(keeper.p.id, keeper.p.name, 'a close friend', MITHRIL_FRIEND, s.game.time, 365);
  ok(showsMithril(s, keeper), 'and always to a close friend');
  let k = 3;
  const rnd = () => ((k = (Math.imul(k, 1103515245) + 12345) >>> 0) / 4294967296);
  const days = Array.from({ length: 40 }, () => mithrilWares(rnd));
  const billets = days.filter((d) => d.some((w) => w.item.def === 'billet')).length, pieces = days.filter((d) => d.some((w) => w.item.def !== 'billet')).length;
  ok(billets > 10 && billets < 30 && pieces < 15 && days.flat().every((w) => w.item.stuff === 'mithril'), `a billet on about half the days, seldom a piece (${billets} and ${pieces} in forty)`);
  // The merchants of the dwarves' halls (game/hall-trade.ts).
  const { hallWares, hallBuys } = await import('../src/game/hall-trade');
  const iron = hallWares('ironmonger', rnd), gems = hallWares('gems', rnd), factor = hallWares('hallfactor', rnd);
  ok(iron.some((w) => w.item.def === 'billet' && w.item.stuff === 'steel') && iron.some((w) => w.item.stuff === 'iron' && w.item.def !== 'billet') && gems.some((w) => w.item.def === 'rough_gem') && gems.some((w) => w.item.def === 'trade_silver') && factor.every((w) => w.item.stuff === 'steel' || w.item.def === 'gem'), `an ironmonger's billets and metalwork, a gem merchant's stones and bars, a hall trader's best (${iron.length}, ${gems.length}, ${factor.length})`);
  ok(hallBuys('ironmonger', makeItem('iron_ore')) && hallBuys('ironmonger', makeItem('sword')) && !hallBuys('ironmonger', makeItem('ring')) && hallBuys('gems', makeItem('ring')) && !hallBuys('gems', makeItem('sword')), 'each buys its own goods');
  ok(keepsMithril({ p: { id: `D${n}`, trade: 'gem merchant', look: { kind: 'dwarf' } } } as never) && !keepsMithril({ p: { id: `D${n}`, trade: 'gem merchant', look: { kind: 'human' } } } as never), 'a dwarven merchant of the halls may keep mithril too, as a smith does');
  // A townsman's armour wears when struck, as the wanderer's does.
  const { folkTarget } = await import('../src/world/folk-fight');
  const { strikeBeast, armsOf } = await import('../src/rules/combat');
  const guard = byId(s, 'Pip'), ginv = guard.actor.need(Inventory);
  const helm = makeItem('helm');
  ginv.d.items.push(helm);
  helm.loc = { at: 'worn' } as never;
  const a = s.player!;
  a.need(Skills).d100 = () => 1;
  const sword = makeItem('sword');
  a.need(Inventory).stow(sword);
  sword.loc = { at: 'hand' } as never;
  const blow = armsOf(a.need(Inventory)).blows.find((b) => b.id === 'bash')!;
  for (let i = 0; i < 6; i++) strikeBeast(a, folkTarget(guard, 'brawl', s.people.opinions, s.game.time, false, false), blow, 'head', 'balanced', s.game.time);
  ok(helm.condition < 100 && sword.condition < 100, `a townsman's helm wears when struck (${helm.condition.toFixed(1)}), and the wanderer's sword in striking (${sword.condition.toFixed(1)})`);
}

console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
