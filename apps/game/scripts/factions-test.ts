/**
 * Factions (docs/design/factions.md, stage F1): who belongs to what, rivalries and wars, what a
 * person's factions make of the wanderer, deeds for and against them, joining (born, asked, invited,
 * through work), secret signs, and those at war coming at the wanderer.
 * npx tsx apps/game/scripts/factions-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Identity } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { Resident } from '../src/world/population';
import type { ChunkData, LocalSite, PlacedPerson, SitePlace, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

// ---- In play ------------------------------------------------------------------------------------
const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];
const person = (id: string, trade: string, dx: number, dy: number, o: Partial<PlacedPerson> = {}): PlacedPerson => {
  const at = { x: X + dx, y: Y + dy, z: null };
  return {
    id, name: `${id} Holt`, given: id, female: false, age: 30, culture: 0, people: 'the folk', trade, role: 'head', traits: [], means: 'middling',
    household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: /guard/.test(trade) ? 'guard' : 'craft', day: 0,
    plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: 's',
    look: { kind: 'human', skin: '#d8b090', hair: '#5a3a20', hairStyle: 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] }, ...o,
  };
};
function world(people: PlacedPerson[]): SessionWorld {
  return {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people, radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
  };
}
const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
const town: LocalSite = { id: 'c1', name: 'Onson', tier: 'town', x: (X + 0.5) * TILE_M, y: -(Y + 0.5) * TILE_M, radiusM: 400, region: { id: 'r1', name: 'Duchy of Tirirost' }, realm: { id: 'k1', name: 'Realm of Saeril' } };
async function play(people: PlacedPerson[]): Promise<PlaySession> {
  const restore = readSave(fixture);
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [town], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world(people), host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as ChunkData);
  }
  s.game.z = null;
  s.advance(1);
  for (let i = 0; i < 20 && s.people.size < people.length; i++) await new Promise((r) => setTimeout(r, 5));
  s.advance(1);
  (s.game as unknown as { isVisible: () => boolean }).isVisible = () => true;
  return s;
}
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const log = (s: PlaySession) => s.hud.log.map((l) => l.text).join(' / ');


const ids = (s: PlaySession, r: Resident) => s.factions.of(r).map((f) => f.id);

console.log('who belongs to what');
{
  const s = await play([
    person('Cob', 'smith', 1, 0, { faith: 'the Church of the Star' }),
    person('Gar', 'guard', 3, 0),
    person('Nim', 'cutpurse', 2, 2, { template: 'thief', means: 'poor' }),
    person('Bea', 'beggar', 4, 2, { means: 'destitute', homeId: 'street:c1' }),
    person('Ser', 'knight', 5, 1, { means: 'rich', order: { key: 'o7', name: 'the Order of the Dawn', kind: 'knights', secret: false } }),
    person('Rob', 'brigand', 6, 0, { template: 'bandit' }),
  ]);
  const cob = ids(s, byId(s, 'Cob'));
  ok(['status:common', 'trade:craftsfolk', 'guild:craftsfolk@c1', 'town:c1', 'region:r1', 'realm:k1', 'faith:the Church of the Star'].every((x) => cob.includes(x)), `a smith of Onson: ${cob.join(', ')}`);
  ok(ids(s, byId(s, 'Gar')).includes('watch:c1'), 'a guard is of the watch');
  const nim = s.factions.of(byId(s, 'Nim'));
  ok(nim.some((f) => f.id === 'thieves:c1' && f.secret), 'a cutpurse is of the thieves, secretly');
  ok(ids(s, byId(s, 'Bea')).includes('beggars:c1'), 'a beggar of the streets is of the beggars');
  ok(ids(s, byId(s, 'Ser')).includes('order:o7') && ids(s, byId(s, 'Ser')).includes('status:nobility'), 'a knight of an order, of the nobility');
  ok(ids(s, byId(s, 'Rob')).length === 1 && ids(s, byId(s, 'Rob'))[0].startsWith('outlaws:'), 'a brigand is an outlaw, and nothing more');
  const f = (id: string, kind: string, name = id) => ({ id, kind, name }) as never;
  ok(s.factions.relation(f('watch:c1', 'watch'), f('thieves:c1', 'thieves')) === 'war', 'the watch and the thieves are at war');
  ok(s.factions.relation(f('realm:k1', 'realm'), f('rebels:1', 'rebels')) === 'war' && s.factions.relation(f('realm:k2', 'realm'), f('rebels:1', 'rebels')) === 'neutral', 'a realm is at war with its own rebels, not another\'s');
  ok(s.factions.relation(f('cult:c1', 'cult'), f('faith:x', 'faith')) === 'rival', 'a cult is a rival of the faith');
  ok(s.factions.relation(f('status:nobility', 'status'), f('rebels:1', 'rebels')) === 'war', 'the nobility are at war with the rebels');
}

console.log('\nwhat they think of the wanderer');
{
  const s = await play([person('Cob', 'smith', 1, 0), person('Ann', 'smith', 2, 1), person('Gar', 'guard', 3, 0)]);
  const cob = byId(s, 'Cob'), gar = byId(s, 'Gar'), t = s.game.time;
  const a0 = s.reputation.attitude(cob);
  s.factions.forFaction({ id: 'guild:craftsfolk@c1', kind: 'guild', name: 'the guild' }, -60, 'test');
  ok(s.factions.view(cob).value < -10 && s.reputation.attitude(cob) < a0, `a faction that thinks ill of the wanderer: its people distrust them (${s.factions.view(cob).value.toFixed(1)})`);
  s.reputation.deed('hero', 60, 4);
  ok(s.factions.view(cob).value < -10, 'whatever their name in the town');
  s.factions.book.join({ id: 'trade:craftsfolk', kind: 'trade', name: 'craftsfolk' }, 'asked', t);
  ok(s.factions.view(cob).fellow.length === 1, 'a fellow of their trade is one of their own');
  // A known member of the thieves: the watch are at war with them.
  s.factions.book.join({ id: 'thieves:c1', kind: 'thieves', name: 'the thieves of Onson', secret: true }, 'invited', t);
  ok(!s.factions.view(gar).war, 'a secret membership is unknown to the watch');
  s.factions.expose('thieves');
  ok(!!s.factions.view(gar).war && /It will be known now/.test(log(s)), 'exposed, the watch know the wanderer for a thief');
  s.factions.forFaction({ id: 'watch:c1', kind: 'watch', name: 'the watch of Onson' }, -80, 'test');
  s.advance(2);
  ok(gar.fight?.foe === 'player' && gar.fight.intent === 'arrest', `hated and at war, the watch come to arrest the wanderer (${s.factions.view(gar).value.toFixed(0)})`);
}

console.log('\ndeeds');
{
  const s = await play([person('Cob', 'smith', 1, 0), person('Ann', 'baker', 2, 1), person('Gar', 'guard', 12, 0)]);
  const cob = byId(s, 'Cob');
  s.justice.crime('assault', cob);
  ok(s.factions.book.standing('guild:craftsfolk@c1', s.game.time) < 0 && s.factions.book.standing('trade:craftsfolk', s.game.time) < 0, 'an assault on a smith: the smiths\' guild and trade think the worse of the wanderer');
  ok(s.factions.book.standing('guild:victuallers@c1', s.game.time) === 0, 'the bakers do not care');
}

console.log('\njoining');
{
  const s = await play([person('Nim', 'cutpurse', 1, 0, { template: 'thief', means: 'poor' }), person('Cob', 'smith', 2, 1)]);
  const t0 = s.game.time;
  // Born into some: the home town and its standing, after a minute to find it.
  s.advance(70);
  const id = s.player!.get(Identity)!.d;
  ok(s.factions.book.born && s.factions.book.isMember(`town:${id.homeId}`) && [...s.factions.book.members.keys()].some((k) => k.startsWith('status:')), `born into: ${[...s.factions.book.members.values()].map((m) => m.name).join(', ')}`);
  // Asking at a guildhall: the craft, or the work.
  const hall = { id: 'c1/p9', kind: 'guild', name: 'The Smiths\' Hall', role: 'guild:smiths', lon: 0, lat: 0, quarter: '', about: '' } as SitePlace;
  const opt = s.factions.joinOptions(hall)[0];
  ok(!!opt && /Ask to join the smiths' guild of Onson/.test(opt.label), `a guildhall offers its guild: "${opt?.label}"`);
  ok(!!opt?.why && /know the craft/.test(opt.why), 'not without the craft, or work for it');
  for (let i = 0; i < 3; i++) s.factions.workFor(null, hall, 10);
  ok(s.factions.book.offers.has('guild:smiths@c1') && /would have you as one of their own/.test(log(s)), 'three pieces of work for it: asked to join');
  const opt2 = s.factions.joinOptions(hall)[0];
  ok(!opt2.why && opt2.fee === 0, 'and the fee is waived');
  s.factions.accept('guild:smiths@c1');
  ok(s.factions.book.isMember('guild:smiths@c1'), 'joined (the hall\'s own guild: Stage F3)');
  // Secret: the thieves ask one known as a criminal; their sign once a member.
  s.reputation.deed('criminal', 40, 4);
  const said = s.factions.meet(byId(s, 'Nim'));
  ok(!!said && /speaks low/.test(said) && s.factions.book.offers.has('thieves:c1'), 'a thief asks one known as a criminal to join, quietly');
  s.factions.accept('thieves:c1');
  ok(/makes a small sign/.test(s.factions.meet(byId(s, 'Nim')) ?? '') && s.factions.meet(byId(s, 'Nim')) === null, 'a fellow thief makes the sign, once');
  ok(!s.factions.book.known('thieves:c1'), 'and outsiders do not know');
  // A faith: forsake one before taking another.
  s.factions.book.join({ id: 'faith:Old', kind: 'faith', name: 'the Old Ways' }, 'born', t0);
  const temple = { id: 'c1/p3', kind: 'temple', name: 'Temple', role: 'temple', lon: 0, lat: 0, quarter: '', about: '' } as SitePlace;
  byId(s, 'Cob').p.faith = 'the Church of the Star';
  const tj = s.factions.joinOptions(temple)[0];
  ok(!!tj && /Take the faith of the Church of the Star/.test(tj.label) && /forsake it first/.test(tj.why ?? ''), 'a temple offers its faith, once the old one is forsaken');
  for (const [k, m] of [...s.factions.book.members]) if (m.kind === 'faith') s.factions.leave(k);
  s.player!.need(Inventory).earn(100);
  ok(/You take the faith/.test(s.factions.joinAt(temple, s.factions.joinOptions(temple)[0].id)), 'and then it may be taken');
  // Saved and read back.
  const back = JSON.parse(JSON.stringify(s.factions.export()));
  s.factions.import(back);
  ok(s.factions.book.isMember('thieves:c1') && s.factions.book.isMember('faith:the Church of the Star'), 'memberships saved and read back');
}

console.log('\nrebels');
{
  const s = await play([]);
  const rl = s.realms as unknown as { realm: (n: number) => unknown; harvest: (n: number) => number; atWar: (n: number) => boolean };
  rl.realm = (n: number) => (n === 1 ? { id: 1, name: 'Saeril', rebels: { name: 'the friends of House Ash', cause: 'to restore House Ash', unrest: 1 } } : undefined);
  rl.harvest = () => 1;
  rl.atWar = () => false;
  let rebels = 0;
  for (let i = 0; i < 400; i++) {
    const r = { p: { ...person(`P${i}`, 'labourer', 0, 0, { means: 'poor' }) } } as unknown as Resident;
    if (s.factions.of(r).some((f) => f.kind === 'rebels' && f.secret)) rebels++;
  }
  ok(rebels > 8 && rebels < 50, `in a realm in unrest, some of the poor are secretly rebels (${rebels} of 400)`);
}

console.log('\nstage F2: unrest, ranks, fences, sides, quarrels, the factions\' work');
{
  const s = await play([]);
  const rl = s.realms as unknown as { realm: (n: number) => unknown; harvest: (n: number) => number; atWar: (n: number) => boolean };
  rl.realm = (n: number) => (n === 1 ? { id: 1, name: 'Saeril' } : undefined);
  rl.harvest = () => 1;
  rl.atWar = () => false;
  ok(s.factions.unrest() === null, 'a realm at peace and fed has no rebels');
  rl.harvest = () => 0.6;
  rl.atWar = () => true;
  ok(s.factions.unrest()?.name === 'the Hungry', `a failed harvest and a war raise them: ${s.factions.unrest()?.name}, for ${s.factions.unrest()?.cause}`);
}
{
  const s = await play([person('Fen', 'pedlar', 1, 0, { note: 'secretly fences stolen goods' }), person('Cob', 'smith', 2, 0), person('Ann', 'smith', 3, 0)]);
  const t = s.game.time, inv = s.player!.need(Inventory);
  // Ranks: by work and standing.
  const guild = { id: 'guild:craftsfolk@c1', kind: 'guild', name: 'the guild of craftsfolk of Onson' } as const;
  s.factions.book.join(guild, 'asked', t);
  s.factions.forFaction(guild, 40, 'test');
  for (let i = 0; i < 3; i++) s.factions.workFor(byId(s, 'Cob'), null, 5);
  ok(s.factions.book.rank(guild.id) === 1 && /You are made a journeyman of the guild/.test(log(s)), 'three pieces of work and a good standing: a journeyman of the guild');
  const p1 = s.factions.priceFactor(byId(s, 'Cob'));
  s.factions.forFaction(guild, 30, 'test');
  for (let i = 0; i < 5; i++) s.factions.workFor(byId(s, 'Cob'), null, 5);
  ok(s.factions.book.rank(guild.id) === 2 && s.factions.priceFactor(byId(s, 'Cob')) < p1, `a master pays a fellow of the guild less again (${p1.toFixed(3)} to ${s.factions.priceFactor(byId(s, 'Cob')).toFixed(3)})`);
  // An order of arms arms its officers.
  const order = { id: 'order:o7', kind: 'order', name: 'the Order of the Dawn' } as const;
  s.factions.book.join(order, 'asked', t);
  s.factions.forFaction(order, 80, 'test');
  for (let i = 0; i < 8; i++) s.factions.book.work.set(order.id, i + 1);
  s.factions.promote(order.id);
  ok(inv.d.items.some((i) => /sword of Order of the Dawn/.test(i.name ?? '')) || s.game.ground.at(s.game.px, s.game.py).some((i) => /sword of/.test(i.name ?? '')), 'an officer of an order is given its arms');
  // A fence buys stolen goods; the town's merchants will not.
  const loot = makeItem('ring');
  loot.stolen = 'the household of Hal';
  loot.stolenAt = 'c1';
  inv.stow(loot);
  ok(s.factions.fences(byId(s, 'Fen')) && !s.factions.fences(byId(s, 'Cob')), 'one who fences stolen goods will buy them; a smith will not');
  const m0 = inv.money();
  ok(/count out \d+ copper: 40 in a hundred/.test(s.factions.fence(byId(s, 'Fen'))) && inv.money() > m0 && !inv.get(loot.uid), 'the fence pays two fifths of their worth');
  // Taking a side.
  const cob = byId(s, 'Cob'), ann = byId(s, 'Ann');
  s.strife.start(cob, 'brawl', ann.p.id, s.game.time);
  s.strife.start(ann, 'brawl', cob.p.id, s.game.time);
  const before = s.factions.book.standing('trade:craftsfolk', s.game.time);
  s.justice.struckPerson(cob);
  ok(s.factions.book.standing('trade:craftsfolk', s.game.time) !== before, 'striking one of two at blows takes the other\'s side (their factions take note)');
}
{
  // Rival guilds come to blows, in time.
  const { TRADES } = await import('../src/game/factions');
  const { hashString } = await import('@worldforge/core/gen/rng');
  const guilds = TRADES.filter((x) => x.guild);
  let pair: [string, string] | null = null;
  for (const a of guilds) for (const b of guilds) if (!pair && a.id < b.id && hashString(`rival#${[`guild:${a.id}@c1`, `guild:${b.id}@c1`].sort().join('|')}`) % 6 === 0) pair = [a.id, b.id];
  ok(!!pair, `two of Onson's guilds are rivals (${pair?.join(' and ')})`);
  const trade = (id: string) => ({ craftsfolk: 'smith', merchants: 'merchant', victuallers: 'baker', healers: 'apothecary', scholars: 'scribe', seafolk: 'sailor', players: 'minstrel' } as Record<string, string>)[id];
  const s = await play([person('A1', trade(pair![0]), 2, 0), person('B1', trade(pair![1]), 3, 0)]);
  let fought = false;
  for (let h = 0; h < 80 && !fought; h++) {
    s.advance(3600);
    fought = !!byId(s, 'A1').fight || /fall to blows: an old quarrel/.test(log(s));
  }
  ok(fought, 'rival guilds\' people fall to blows now and then');
}
{
  const { TEMPLATES } = await import('../src/game/quests/templates');
  const kinds = new Set(TEMPLATES.flatMap((t) => t.faction ?? []));
  ok(['guild', 'order', 'faith', 'cult', 'rebels'].every((k) => kinds.has(k)), `the factions' own work: ${TEMPLATES.filter((t) => t.faction).map((t) => t.id).join(', ')}`);
}

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nall passed');
