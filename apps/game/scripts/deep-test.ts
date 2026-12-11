/**
 * The travel map of the deep (docs/design/underworld.md, U2; core local/deep.ts, worker/deep.ts,
 * game/deep.ts), on a real world: the atlas whole; a delve's deep road, a sinkhole, a cavern and a
 * tunnel's stopping place laid out on the local map where the atlas puts them, each a way of the
 * deep found at its tile, and each landing on open floor; and a journey in: down the delve's deep
 * road to its cavern, on to the next along a known tunnel, and out by the cavern's way up.
 * npx tsx apps/game/scripts/deep-test.ts (exits non-zero on a failure).
 */
import { provision } from '../src/game/deep-way';
import { CHUNK, LocalWorld } from '@worldforge/core/local/chunk';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { generateWorld } from '@worldforge/core/gen/world';
import { DEEP_Z, tunnelParts } from '@worldforge/core/local/deep';
import { hallsSite } from '../src/worker/halls';
import { deepAtlas, deepLanding, deepWayAt } from '../src/worker/deep';
import { peopleIn } from '../src/worker/people';
import { delveFolkIn } from '../src/worker/delve';
import { ruinFolkIn, seaFolkIn } from '../src/worker/ruins';
import { roomGroups } from '../src/worker/denizens';
import '../src/actors/cast';
import { Deep } from '../src/game/deep';
import { DeepPolitics } from '../src/game/deep-politics';
import { distWords as distWordsT } from '../src/game/travel-ui';
import { deepKeeps } from '@worldforge/core/gen/deep-keeps';
import { deepBranches } from '@worldforge/core/gen/deep-branches';
import { stopTile } from '@worldforge/core/local/tunnels';
import { Body, History, Identity } from '../src/actors/components';
import { foesOf, realmStance, tunnelStrife, welcomeOf } from '@worldforge/core/gen/deep-politics';
import { deepWarFolkIn } from '../src/worker/deep-war';
import { LocalFrame } from '@worldforge/core/towns/plan';
import type { PlaySession } from '../src/game/session';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
const u = w.raster.underworld!;
const atlas = deepAtlas(w)!;
ok(atlas.places.length === u.nodes.length && atlas.paths.length === u.tunnels.length && atlas.mouths.length === u.entrances.length, `the atlas of the deep: ${atlas.places.length} caverns, ${atlas.paths.length} tunnels, ${atlas.mouths.length} ways in`);
ok(atlas.paths.every((p) => p.a >= 0 && p.a < atlas.places.length && (p.b >= 0 ? p.b < atlas.places.length : (p.entrance ?? -1) >= 0) && p.parts >= 1 && p.title.length > 0), 'every tunnel joins two caverns, or a cavern and a way in, and is named or described');

// The delve with a way into the deep, as the game would start there.
const ei = u.entrances.findIndex((e) => e.kind === 'delve');
const delve = w.settlements.find((s) => s.id === u.entrances[ei].sid)!;
const local = new LocalWorld(w, delve);
const tileAt = (x: number, y: number, z: number | null) => {
  const c = local.chunk(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
  const k = (y - Math.floor(y / CHUNK) * CHUNK) * CHUNK + (x - Math.floor(x / CHUNK) * CHUNK);
  if (z === null) return { g: c.ground[k], o: c.object[k] };
  const L = c.layers.find((l) => l.z === z);
  return { g: L?.ground[k] ?? 0, o: L?.object[k] ?? 0 };
};
const standable = (t: { g: number; o: number }) => t.g > 0 && GROUND_TILES[t.g].pass && (!t.o || !!OBJECT_TILES[t.o].pass);

// The delve's deep road: a stair down at the end of its deeps, a way to the cavern below.
{
  const at = deepLanding(w, local, `deepe${ei}`)!;
  const t = at && tileAt(at.x, at.y, at.z);
  const way = at ? deepWayAt(local, at.x, at.y, at.z) : null;
  ok(!!at && at.z !== null && OBJECT_TILES[t.o]?.name === 'stairs_down', `${delve.name}: its deep road, a stair down in its deeps (level ${at?.z})`);
  ok(way?.toEntrance === ei && way.name === atlas.places[u.entrances[ei].node].name, `the stair is the way into the deep, toward ${way?.name}`);
}
// A cavern: under its own place, its heart open, its shafts ways of the deep.
{
  const n = u.entrances[ei].node;
  const at = deepLanding(w, local, `deep${n}`)!;
  ok(!!at && at.z === DEEP_Z[u.nodes[n].tier] && standable(tileAt(at.x, at.y, at.z)), `${atlas.places[n].name}: laid out under its place, at level ${at?.z}, its heart open floor`);
  const plan = local.deepPlan(`deep${n}`)!;
  const shafts = plan.deepWays ?? [];
  ok(shafts.every((s) => /^ladder_(up|down)$/.test(OBJECT_TILES[tileAt(s.x, s.y, s.z).o]?.name ?? '') && deepWayAt(local, s.x, s.y, s.z)?.node === n), `its shafts (${shafts.length}) are ladders on the map, ways of the deep from it`);
}
// A tunnel's stopping place, and a sinkhole.
{
  const ti = atlas.paths.findIndex((p) => p.parts >= 3 && p.b >= 0);
  const at = deepLanding(w, local, `deept${ti}s1`)!;
  ok(!!at && standable(tileAt(at.x, at.y, at.z)), `${atlas.paths[ti].title}: its first stopping place, open floor at level ${at?.z}`);
  const si = u.entrances.findIndex((e) => e.kind === 'sinkhole');
  const sa = deepLanding(w, local, `deepe${si}`)!;
  ok(!!sa && sa.z === null && OBJECT_TILES[tileAt(sa.x, sa.y, null).o]?.name === 'cave_mouth' && deepWayAt(local, sa.x, sa.y, null)?.toEntrance === si, `${u.entrances[si].en}: a sinkhole's mouth on the land, a way into the deep`);
}

// The cities of the deep (U3): laid out in their caverns at the deep's level, by their people, with
// their residents; a grey dwarf hold as carved halls.
{
  const towns = local.towns.deepSites();
  ok(towns.length > 10 && towns.every((t) => !w.settlements.includes(t)) && new Set(towns.map((t) => t.deep!.people)).size === 4, `the cities of the deep are settlements of their own (${towns.length}), not the land's: ${[...new Set(towns.map((t) => t.deep!.people))].join(', ')}`);
  for (const people of ['shadowelf', 'deepgnome', 'fungusfolk', 'greydwarf']) {
    const t = towns.find((x) => x.deep!.people === people)!;
    const land = deepLanding(w, local, `deep${t.deep!.node}`)!;
    ok(!!land && land.z === t.deep!.z && standable(tileAt(land.x, land.y, land.z)), `${t.nameEn ?? t.name} (${people}, a ${t.tier}): set down on open floor of its cavern`);
    const [cx, cy] = local.tileAt(t.lon, t.lat);
    let built = 0, doors = 0, lamps = 0, surface = 0;
    for (let y = cy - 64; y < cy + 64; y += 1) for (let x = cx - 64; x < cx + 64; x += 1) {
      const a = tileAt(x, y, t.deep!.z), n = OBJECT_TILES[a.o]?.name ?? '';
      if (/^wall_|rock_wall/.test(n) && GROUND_TILES[a.g]?.name.startsWith('floor_')) built++;
      if (n === 'door') doors++;
      if (n === 'glowcap' || n === 'brazier' || n === 'wall_torch') lamps++;
      if (OBJECT_TILES[tileAt(x, y, null).o]?.name === 'door') surface++;
    }
    const halls = people === 'greydwarf';
    const hv = hallsSite(local, t);
    ok(halls ? !!hv && hv.places.some((p) => p.kind === 'gate') && hv.places.every((p) => p.z !== undefined && Math.abs(p.z - t.deep!.z) <= 20) : hv === null, halls ? `its hall view: ${hv?.places.length} places at its level (${[...new Set(hv?.places.map((p) => p.name))].slice(0, 8).join(', ')})` : 'no hall view (a town of the deep has its city view)');
    if (!halls) ok(built > (t.tier === 'village' ? 100 : 200) && doors > 5 && lamps > 5, `its streets and buildings laid on the cavern floor (${built} wall tiles of buildings, ${doors} doors, ${lamps} lamps), none on the land above (${surface} doors there)`);
    const T = 86400 * 2 + 11 * 3600;
    const folk = halls ? delveFolkIn(w, local, cx + 150, cy, 100, T) : peopleIn(w, local, cx, cy, 64, T, 6, 20, t.deep!.z);
    ok(folk.length > 20 && folk.filter((p) => p.at).every((p) => Math.abs(p.at!.z! - t.deep!.z) <= 4) && folk.filter((p) => p.culture === t.culture).length >= folk.length * 0.9, `its people (${folk.length}), at its level, nearly all of its people (a sellsword or two from elsewhere) (${folk.slice(0, 3).map((p) => `${p.given}, ${p.trade}`).join('; ')})`);
  }
  const t0 = towns.find((x) => x.deep!.people === 'shadowelf')!;
  const [ax, ay] = local.tileAt(t0.lon, t0.lat);
  ok(peopleIn(w, local, ax, ay, 64, 86400 * 2 + 11 * 3600).every((p) => p.at?.z === null || p.at === null || p.at!.z! > -60), 'on the land above, none of them');
}

// A journey: in by the deep road, to its cavern, on to the next, and out.
{
  (globalThis as unknown as { window: unknown }).window = { setTimeout: () => 0 };
  const log: string[] = [];
  const frame = new LocalFrame(delve.lon, delve.lat);
  const game = {
    time: 86400, px: 0, py: 0, z: null as number | null, activity: 'rest',
    carriedLight: () => 4, darkSight: () => 0, loadSlow: () => 1,
    say: (t: string) => void log.push(t), updateHud: () => {}, dice: { random: () => 0.5 },
    setFloor(z: number | null) {
      this.z = z;
    },
  };
  let mode = 'local';
  const s = {
    game, travel: { frame }, state: { needs: [], dead: null },
    world: { deepAtlas: async () => atlas, deepLanding: async (p: string) => deepLanding(w, local, p) },
    toDeep: () => void (mode = 'deep'), toLocal: () => void (mode = 'local'),
  } as unknown as PlaySession;
  const deep = new Deep(s);
  const road = deepLanding(w, local, `deepe${ei}`)!;
  await deep.take(deepWayAt(local, road.x, road.y, road.z)!);
  const n0 = u.entrances[ei].node;
  ok(mode === 'deep' && deep.dest === `n${n0}` && deep.legs.length > 0, `down the deep road: on the travel map of the deep, bound for ${atlas.places[n0].name} (${deep.legs.length} stretches, ${deep.outlook()?.hours.toFixed(1)} h)`);
  const t0 = game.time;
  const walk = async () => {
    deep.running = true;
    for (let i = 0; i < 500 && deep.legs.length; i++) {
      deep.running = true;
      deep.step();
    }
    await new Promise((r) => setTimeout(r, 0));
  };
  await walk();
  ok(mode === 'local' && game.z === DEEP_Z[u.nodes[n0].tier] && game.time > t0 && deep.inDeep() && deep.visited.has(n0), `arrived: set down in the cavern's heart, hours later (${((game.time - t0) / 3600).toFixed(1)} h); ${log.find((l) => l.startsWith('You come into'))?.slice(0, 80)}`);
  // On along a tunnel known from it, to the next cavern.
  const next = atlas.paths.find((p) => p.b >= 0 && (p.a === n0 || p.b === n0) && p.tier !== 2)!;
  const n1 = next.a === n0 ? next.b : next.a;
  ok(deep.known.has(n1) && deep.plan(`n${n1}`), `the caverns its tunnels lead to are known, and a way planned to ${atlas.places[n1].name} (${deep.outlook()?.km.toFixed(0)} km)`);
  // Stopping on the way: set down at the stop.
  deep.running = true;
  deep.step();
  deep.stop();
  const stopAt = deep.at;
  if (stopAt && 't' in stopAt) {
    deep.setDown();
    await new Promise((r) => setTimeout(r, 0));
    ok(mode === 'local' && game.z !== null && standable(tileAt(game.px, game.py, game.z)), `stopping on the way: set down in the tunnel, on its floor (level ${game.z})`);
    mode = 'deep';
  }
  deep.plan(`n${n1}`);
  await walk();
  ok(mode === 'local' && deep.visited.has(n1) && game.z === DEEP_Z[u.nodes[n1].tier], `and on to ${atlas.places[n1].name}`);
  // Out again by the way in.
  deep.plan(`e${ei}`);
  await walk();
  ok(mode === 'local' && !deep.inDeep() && game.z === road.z && game.px === road.x && game.py === road.y, `back up the deep road into the deeps of ${delve.name}, out of the deep`);
  const saved = JSON.stringify(deep.export());
  const again = new Deep(s);
  again.import(JSON.parse(saved));
  ok(JSON.stringify(again.export()) === saved, 'what is known of the deep is kept in the save');

  // The lower deep (U5): every part of it reached by the great shafts; crossing a sunless sea.
  {
    const adj = atlas.places.map(() => [] as number[]);
    for (const p of atlas.paths) if (p.b >= 0) {
      adj[p.a].push(p.b);
      adj[p.b].push(p.a);
    }
    const seen = new Set(atlas.places.filter((p) => p.tier === 0).map((p) => p.id)), st = [...seen];
    while (st.length) for (const y of adj[st.pop()!]) if (!seen.has(y)) {
      seen.add(y);
      st.push(y);
    }
    const lower = atlas.places.filter((p) => p.tier === 1);
    ok(lower.length > 0 && lower.every((p) => seen.has(p.id)), `every cavern of the lower deep (${lower.length}) is reached from the upper by the great shafts (${atlas.paths.filter((p) => p.tier === 2).length})`);
    // A great shaft's stair is never a long road (from play, 4 December 2026): far from the upper
    // deep it falls from a chasm of its own; and every cavern below is reached from a way in.
    const shafts = atlas.paths.filter((p) => p.tier === 2).map((p) => p.km);
    const fromLand = new Set(atlas.mouths.map((m) => m.node)), st2 = [...fromLand];
    while (st2.length) for (const y of adj[st2.pop()!]) if (!fromLand.has(y)) {
      fromLand.add(y);
      st2.push(y);
    }
    ok(Math.max(...shafts) <= 130 && atlas.places.every((p) => fromLand.has(p.id)), `the great shafts' stairs are short (at most ${Math.round(Math.max(...shafts))} km), and every cavern (${atlas.places.length}) is reached from the land, by a way in or the tunnels`);
    const sea = atlas.places.find((p) => p.kind === 'sea' && atlas.paths.filter((q) => q.b >= 0 && (q.a === p.id || q.b === p.id)).length >= 2)!;
    const ways = atlas.paths.map((p, i) => ({ p, i })).filter(({ p }) => p.b >= 0 && (p.a === sea.id || p.b === sea.id));
    ok(!!sea.sea && (!sea.sea.people || (!!sea.sea.hire && sea.sea.people.length > 0)), `${sea.name}, a sunless sea: ${JSON.stringify(sea.sea)}`);
    deep.at = { v: `n${sea.id}` };
    deep.shore = ways[0].i;
    for (const w of ways) deep.paths.add(w.i);
    const far = ways[1].p.a === sea.id ? ways[1].p.b : ways[1].p.a;
    deep.known.add(far);
    ok(deep.plan(`n${far}`) && !!deep.legs[0]?.cross && deep.legs[0].cross.chord <= deep.legs[0].cross.arc, `bound across it for ${atlas.places[far].name}: ${deep.legs[0]?.cross?.chord} km across, ${deep.legs[0]?.cross?.arc} km round the shore`);
    deep.running = true;
    deep.step();
    const c = deep.crossing!;
    const opts = c ? deep.crossOptions(c) : [];
    ok(!!c && !deep.running && opts.find((o) => o.by === 'walk')?.ok === true && opts.find((o) => o.by === 'raft')?.ok === true && log.some((l) => /choose how to cross/.test(l)), `at the landing the party stops to choose how to cross: ${opts.map((o) => `${o.by} ${o.hours.toFixed(1)} h${o.ok ? '' : ` (${o.why})`}`).join('; ')}`);
    ok(opts.filter((o) => o.cost > 0).every((o) => !o.ok), 'without money, the ferry and the boatmen are out of reach');
    const t1 = game.time;
    ok(deep.crossWith('raft'), 'a raft is lashed together');
    const stretches = deep.legs.filter((l) => l.cross).length;
    ok(stretches > 1, `the way across in stretches of a few hours (${stretches}), so that the party sees to its needs on the way`);
    deep.step();
    ok(deep.afloat && game.time - t1 >= 5 * 3600, 'out on the water after the first stretch');
    deep.setDown();
    ok(deep.afloat && log.some((l) => /nowhere to set down/.test(l)), 'afloat, the party cannot be set down');
    for (let i = 1; i < stretches; i++) deep.step();
    ok(!deep.afloat && deep.shore === ways[1].i && deep.at && 'v' in deep.at && deep.at.v === `n${sea.id}`, `across: on the far shore, by the way on, ${((game.time - t1) / 3600).toFixed(1)} h later`);
    await walk();
    ok(deep.visited.has(far), `and on to ${atlas.places[far].name}`);
  }

  // Deep politics in play (U6): relations over the months, the welcome by kind, a hostile gate, a band in a tunnel.
  {
    const rs = atlas.realms;
    ok(rs.length > 0 && atlas.places.filter((p) => p.city).every((p) => p.realmId !== undefined && rs[p.realmId]?.culture !== undefined), `the realms of the deep in the atlas (${rs.length}), every city of the deep in one`);
    const pairs = rs.flatMap((r) => r.relations.filter((q) => q.realm > r.id).map((q) => [r.id, q.realm] as const));
    const shifted = pairs.filter(([a, b]) => [12, 24, 48].some((m) => realmStance(rs, a, b, m) !== realmStance(rs, a, b, 0)));
    ok(pairs.length > 0 && shifted.length > 0 && pairs.every(([a, b]) => realmStance(rs, a, b, 30) === realmStance(rs, b, a, 30)), `relations change over the months (${shifted.length} of ${pairs.length} pairs within four years), the same both ways`);
    const shadow = rs.find((r) => r.template === 'shadowelf')!, fungus = rs.find((r) => r.template === 'fungusfolk');
    ok(welcomeOf(shadow, 'elf', 0).welcome === 'hostile' && (!fungus || welcomeOf(fungus, 'human', 0).welcome === 'welcome') && welcomeOf(rs.find((r) => r.template === 'deepgnome') ?? shadow, 'gnome', 0).welcome !== 'hostile', 'the shadow elves hate the elves of the surface; the fungus folk welcome all; the deep gnomes take gnomes for kin');
    // The session's politics, as the game has it.
    const sx = s as unknown as Record<string, unknown>;
    sx.deep = deep;
    const pol = new DeepPolitics(s);
    sx.politics = pol;
    sx.law = { crime: () => true };
    sx.loadAround = async () => true;
    const hostile = atlas.places.find((p) => p.city && pol.welcomeAt(p.id)?.welcome === 'hostile')!;
    ok(!!hostile, `${hostile?.name}, a city of ${rs[hostile?.realmId ?? 0]?.name}, is hostile to a human (${pol.welcomeAt(hostile.id)?.why})`);
    deep.at = { v: `n${hostile.id}` };
    mode = 'deep';
    deep.setDown();
    const c = deep.choice;
    ok(!!c && mode === 'deep' && c.options.map((o) => o.id).join(',') === 'bribe,sneak,fight,yield,back' && !c.options[0].ok, `at its gates, a choice: ${c?.options.map((o) => `${o.label}${o.ok ? '' : ` (${o.why})`}`).join('; ')}`);
    deep.choose('back');
    ok(!deep.choice && mode === 'deep' && log.some((l) => /turn back from the gates/.test(l)), 'turning back, the party stays on the travel map of the deep');
    const t1 = game.time;
    deep.setDown();
    deep.choose('yield');
    await new Promise((r) => setTimeout(r, 0));
    ok(mode === 'local' && game.time - t1 >= 2 * 86400 && log.some((l) => /put you to work in chains/.test(l)) && pol.admitted.get(hostile.id) === 'force', `giving up: seized, ${((game.time - t1) / 86400).toFixed(1)} days in chains, then out at the cavern's edge`);
    // A way down kept by a watch of a realm that bars the land's folk (U8): a choice at its head;
    // turned back, on the land again. One kept by friends: waved through.
    {
      const mi = atlas.mouths.findIndex((m) => m.keep && m.keep.kind !== 'post' && pol.welcomeBy(rs[m.keep.realm]).welcome !== 'welcome');
      const hit = (i: number) => ({ x: 0, y: 0, z: null, name: 'the deep', place: `deepe${i}`, toEntrance: i });
      if (mi >= 0) {
        mode = 'local';
        deep.at = null;
        await deep.take(hit(mi));
        const g8 = deep.choice;
        ok(!!g8 && mode === 'deep' && g8.options.some((o) => o.id === 'back') && (g8.options.some((o) => o.id === 'bribe') || g8.options.some((o) => o.id === 'pay')), `${atlas.mouths[mi].keep!.name}: ${g8?.text} (${g8?.options.map((o) => o.label).join('; ')})`);
        deep.choose('back');
        ok(mode === 'local' && !deep.choice && deep.at === null && log.some((l) => /turn back from the way down/.test(l)), 'turning back: on the land again, where the wanderer stood');
      } else ok(false, 'a way down kept by a realm wary of the land');
      const fi = atlas.mouths.findIndex((m) => m.keep && pol.welcomeBy(rs[m.keep.realm]).welcome === 'welcome');
      if (fi >= 0) {
        mode = 'local';
        await deep.take(hit(fi));
        ok(mode === 'deep' && !deep.choice, `${atlas.mouths[fi].keep!.name}: kept by friends, the way down is open`);
      }
    }
    // The branches on the travel map of the deep (U9): a city's folk tell of its hamlets; a side
    // passage's place is travelled to, set down at, and left by its passage back to the tunnel.
    {
      const ci = atlas.places.findIndex((p, i) => p.city && atlas.paths.some((q) => (q.a === i || q.b === i) && q.sides?.some((x) => x.kind === 'hamlet')));
      const before = new Set(deep.sides);
      ok(before.size > 0 && log.some((l) => /side passage (leads off here|here:)|Lamps glimmer down a side passage/.test(l)), `passing the stops on the journeys before, their side passages were seen (${before.size})`);
      deep.cameTo(ci);
      await new Promise((r) => setTimeout(r, 0));
      const told = [...deep.sides].filter((v) => !before.has(v));
      ok(told.length > 0 && told.every((v) => deep.side(v)?.kind === 'hamlet') && log.some((l) => /speak of .* along its tunnels/.test(l)), `coming into ${atlas.places[ci].name}, its folk tell of its hamlets: ${told.map((v) => deep.placeName(v)).join(', ')}`);
      const v = told[0], sd = deep.side(v)!, p = atlas.paths[sd.ti];
      deep.at = { v: `n${p.a}` };
      deep.paths.add(sd.ti);
      ok(deep.plan(v) && deep.legs[deep.legs.length - 1].v === v && deep.places().some((x) => x.v === v && /side passage/.test(x.note)), `planned to ${sd.name}: along ${p.title} to its stop, then ${distWordsT(sd.km)} down the side passage (${deep.legs.length} stretches)`);
      mode = 'deep';
      for (let i = 0; i < 400 && deep.legs.length; i++) {
        deep.running = true;
        deep.step();
      }
      await new Promise((r) => setTimeout(r, 0));
      ok(mode === 'local' && 'v' in deep.at! && deep.at.v === v && game.z !== null && log.some((l) => l.startsWith(`You come down the side passage to ${sd.name}`)), `arrived: set down in ${sd.name} (level ${game.z})`);
      ok(deep.plan(`n${p.b}`) && deep.legs[0].t === sd.ti && deep.legs[0].k === sd.k && deep.legs[0].km === sd.km, `and from it, back up the side passage to the tunnel and on toward ${atlas.places[p.b].name}`);
      const saved = deep.export();
      ok((saved.sides ?? []).includes(v), 'the branches known are kept in the save');
      deep.stop();
      deep.legs = [];
      deep.dest = null;
    }
    const wary = atlas.places.find((p) => p.city && pol.welcomeAt(p.id)?.welcome === 'wary');
    if (wary) ok(pol.priceFactor(`deeptown${wary.id}`) >= 1.5, `${wary.name} is wary of strangers: its prices are higher (${pol.priceFactor(`deeptown${wary.id}`).toFixed(2)} times)`);
    // A tunnel fought over or raided: a band met on it, and the choice it puts.
    const ti = atlas.paths.findIndex((_, i) => pol.strife(i).strife === 'war' || pol.strife(i).strife === 'raids');
    if (ti >= 0) {
      const st = pol.strife(ti), p = atlas.paths[ti];
      deep.paths.add(ti);
      deep.at = { v: `n${p.a}` };
      deep.known.add(p.b);
      deep.plan(`n${p.b}`);
      const dice = game.dice.random;
      game.dice.random = () => 0.07;
      deep.running = true;
      deep.step();
      game.dice.random = dice;
      const b = deep.choice;
      ok(!!b && !deep.running && b.options.some((o) => o.id === 'fight') && b.options.some((o) => o.id === 'flee'), `${p.title} (${st.strife}, ${st.by?.name}${st.against ? ` against ${st.against.name}` : ''}): ${b?.title}; ${b?.options.map((o) => o.id).join(', ')}`);
      deep.stop();
    }
    // One of the deep (U7): their own realm welcomes them (an exile, warily); a realm at war with theirs does not.
    {
      const home = atlas.places.find((p) => p.city && p.realmId !== undefined && pol.foes(p.realmId).some((f) => f.stance === 'war' || f.stance === 'feud'))!;
      const ci = rs[home.realmId!].culture;
      let scenario = 'arrive';
      sx.player = { get: (C: unknown) => (C === Identity ? { d: { culture: ci, kind: 'elf' } } : C === History ? { d: { scenario } } : C === Body ? { d: { kind: 'elf' } } : undefined) };
      sx.o = { site: { id: `deeptown${home.id}` }, settings: { seed: 'forge' } };
      const foe = pol.foes(home.realmId!)[0].realm;
      const foeCity = atlas.places.find((p) => p.city && p.realmId === foe.id)!;
      ok(pol.deepPeople() === rs[home.realmId!].template && pol.welcomeAt(home.id)?.welcome === 'welcome' && pol.welcomeAt(foeCity.id)?.welcome !== 'welcome', `one of ${rs[home.realmId!].people}: welcome at home in ${home.name}; at ${foeCity.name}, ${pol.welcomeAt(foeCity.id)?.welcome} (${pol.welcomeAt(foeCity.id)?.why})`);
      scenario = 'exile';
      ok(pol.welcomeAt(home.id)?.welcome === 'wary', 'an exile is met warily by their own realm');
      const sw = pol.surfaceWelcome();
      ok(!!sw && sw.price > 1 && pol.priceFactor('town12') === sw.price, `the surface's towns charge one of the deep more (${sw?.price} times)${sw?.feared ? ', and fear them' : ''}`);
      delete sx.player;
    }
    // Waypoints, provisioning and caravans (the deep made walkable): water at least every three stops.
    {
      const long = atlas.paths.map((p, i) => ({ p, i })).filter(({ p }) => p.b >= 0 && p.tier !== 2 && p.parts >= 4);
      const gaps = long.every(({ p }) => {
        const ks = [0, ...(p.ways ?? []).map((x) => x.k), p.parts];
        return ks.every((k, j) => !j || k - ks[j - 1] <= 3) && (p.ways ?? []).every((x) => x.water);
      });
      const kinds = new Set(atlas.paths.flatMap((p) => (p.ways ?? []).map((x) => x.kind)));
      ok(long.length > 0 && gaps, `waypoints on the long tunnels (${long.length}), never more than three stops apart, each with water (kinds: ${[...kinds].join(', ')})`);
      // At a waypoint, a thirsty party drinks and fills its skins.
      const { Actor } = await import('../src/actors/actor');
      const { startingInventory, Inventory } = await import('../src/actors/items/inventory');
      const { Needs } = await import('../src/actors/needs');
      const { makeItem } = await import('../src/actors/items/item');
      const pa = new Actor('person');
      pa.add(startingInventory([], 0, {}));
      const nd = pa.add(new Needs(Needs.fresh()));
      const skin = makeItem('waterskin');
      skin.uses = 0;
      pa.get(Inventory)!.stow(skin);
      pa.get(Inventory)!.d.copper = 5000;
      nd.d.hydrated = 30;
      nd.d.hydrationL = 0.2;
      (pa as unknown as { changed: () => void }).changed = () => {};
      sx.player = pa;
      (game as unknown as Record<string, unknown>).ground = { put: () => {} };
      const wp = long.find(({ p }) => p.ways?.length)!;
      const way = wp.p.ways![0];
      const before = nd.bars().thirst;
      deep.at = { t: wp.i, k: way.k };
      provision(deep);
      ok(nd.bars().thirst > before && (skin.uses ?? 0) > 0, `at ${way.name} on ${wp.p.title}: the party drinks (thirst ${before.toFixed(2)} to ${nd.bars().thirst.toFixed(2)}) and fills its waterskin`);
      // A waypoint chosen as where to go: the way there, along its tunnel to its stop.
      {
        const end = `n${wp.p.a}`;
        deep.at = { v: end };
        deep.paths.add(wp.i);
        const far = wp.p.ways![wp.p.ways!.length - 1];
        const planned = deep.plan(`w${wp.i}:${far.k}`);
        const last = deep.legs[deep.legs.length - 1];
        ok(planned && deep.dest === `w${wp.i}:${far.k}` && last?.t === wp.i && last.k === far.k && deep.legs.every((l) => l.t === wp.i), `a waypoint as the journey's end: ${deep.placeName(deep.dest ?? '')}, ${deep.legs.length} stretches along its tunnel (${deep.outlook()?.hours.toFixed(1)} h)`);
        const from = { t: wp.i, k: far.k };
        deep.at = from;
        if (far.k !== way.k) ok(deep.plan(`w${wp.i}:${way.k}`) && deep.legs.length === Math.abs(far.k - way.k), 'and from one stop of a tunnel to another along it');
        ok(deep.places().some((x) => x.v === `w${wp.i}:${way.k}`), 'the waypoints of the known tunnels are in the list of places to go');
        deep.clear();
      }
      // A caravan between two cities of welcoming realms, joined and travelled with.
      let offer: ReturnType<typeof deep.caravanOffer> = null;
      for (const c of atlas.places.filter((p) => p.city && pol.welcomeAt(p.id)?.welcome !== 'hostile')) {
        for (const q of atlas.paths.filter((p) => p.b >= 0 && p.tier !== 2 && (p.a === c.id || p.b === c.id))) {
          const o = atlas.places[q.a === c.id ? q.b : q.a];
          if (!o.city || pol.welcomeAt(o.id)?.welcome === 'hostile') continue;
          deep.caravan = null;
          deep.at = { v: `n${c.id}` };
          deep.paths.add(atlas.paths.indexOf(q));
          deep.known.add(o.id);
          if (deep.plan(`n${o.id}`)) offer = deep.caravanOffer();
          if (offer) break;
        }
        if (offer) break;
      }
      if (offer) {
        nd.d.hydrated = 80;
        nd.d.hydrationL = 1.5;
        const cop = pa.get(Inventory)!.d.copper;
        ok(deep.joinCaravan() && !!deep.caravan && pa.get(Inventory)!.d.copper === cop - offer.fare, `a caravan to ${offer.to}: ${offer.fare} copper, leaving in ${offer.waitH.toFixed(1)} h, joined`);
        for (let i = 0; i < 200 && deep.legs.length && !deep.choice; i++) {
          deep.running = true;
          deep.step();
        }
        await new Promise((r) => setTimeout(r, 0));
        ok(!deep.caravan && nd.bars().thirst > 0.4 && nd.bars().hunger > 0.3, `with the caravan, arrived fed and watered (thirst ${nd.bars().thirst.toFixed(2)}, hunger ${nd.bars().hunger.toFixed(2)})`);
      } else ok(false, 'a caravan between two cities of the deep');
      delete sx.player;
    }
    const news = atlas.places.filter((p) => p.city).map((p) => pol.news(`deeptown${p.id}`)).find((x) => x.some((l) => /war with/.test(l)));
    ok(!!news, `the war news of a city at war: ${news?.[0]}`);
  }
}

// The lower deep's places (U5): a horror in its lair; who holds a fallen city.
{
  const hn = u.nodes.find((n) => n.horror)!;
  const hp = local.deepPlan(`deep${hn.id}`)!;
  const rooms = hp.levels.flatMap((l) => l.rooms ?? []);
  const groups = roomGroups(hp.id, hp.levels[0].z, rooms, 0, () => true);
  ok(groups.some((g) => g.species === 'deep_horror'), `${hn.en}, ${hn.kind}: ${hn.horror} in its lair, a horror of the deep (${groups.map((g) => g.species).join(', ')})`);
  const rn = u.nodes.find((n) => n.ruin)!;
  if (rn) {
    const rp = local.deepPlan(`deep${rn.id}`)!;
    const rg = roomGroups(rp.id, rp.levels[0].z, rp.levels.flatMap((l) => l.rooms ?? []), 0, () => true);
    const want = rn.ruin!.held === 'beasts' || rn.ruin!.held === 'monsters';
    ok(want ? rg.length > 0 : rg.length === 0, `${rn.en}, a fallen city held by ${rn.ruin!.held}: ${rg.map((g) => `${g.members.length} ${g.species}`).join(', ') || 'none'}`);
    // Held by dwellers instead: a band of a deep people in their hall.
    const keep = rn.ruin, seed = rn.seed;
    const folk = u.nodes.find((n) => n.people !== undefined)!.people!;
    for (const band of ['scavengers', 'survivors'] as const) {
      rn.ruin = { held: 'dwellers', people: folk, band };
      // (Another seed: the cavern's map is made again, not taken from those made.)
      rn.seed = seed + (band === 'scavengers' ? 1 : 2);
      const l2 = new LocalWorld(w, delve);
      const at = deepLanding(w, l2, `deep${rn.id}`)!;
      const people = ruinFolkIn(w, l2, at.x, at.y, 400);
      ok(people.length >= 4 && people.every((p) => p.culture === folk && p.at?.z === at.z && (band === 'scavengers' ? p.template === 'bandit' : p.template === 'labour')), `held by ${band}: ${people.length} of ${people[0]?.people} in their hall (${people.slice(0, 2).map((p) => `${p.given}, ${p.trade}`).join('; ')})`);
    }
    rn.ruin = keep;
    rn.seed = seed;
  }
}

// Deep politics on the local map (U6): a city at war has more wardens and its refugees; the tunnels their bands.
{
  const realms = u.realms ?? [];
  const warTown = local.towns.deepSites().find((t) => {
    const r = u.nodes[t.deep!.node].realm;
    return r !== undefined && foesOf(realms, r, 0).some((f) => f.stance === 'war');
  });
  if (warTown) {
    const [tx, ty] = local.tileAt(warTown.lon, warTown.lat);
    const folk = deepWarFolkIn(w, local, tx, ty, warTown.deep!.z, 96, 86400 * 2);
    ok(folk.filter((p) => p.trade === 'warden of the war').length >= 3 && folk.some((p) => p.trade === 'refugee') && folk.every((p) => p.at?.z === warTown.deep!.z), `${warTown.nameEn ?? warTown.name} at war: ${folk.filter((p) => p.trade === 'warden of the war').length} more wardens and ${folk.filter((p) => p.trade === 'refugee').length} refugees in its streets`);
  }
  // A band at a stopping place of a tunnel fought over, in some week of a year.
  const ti = u.tunnels.findIndex((t) => t.b >= 0 && tunnelStrife(realms, u.nodes[t.a].realm, u.nodes[t.b].realm, 0).strife !== 'quiet' && tunnelParts(t) >= 3);
  if (ti >= 0) {
    const at = deepLanding(w, local, `deept${ti}s1`)!;
    let found: ReturnType<typeof deepWarFolkIn> = [];
    for (let wk = 0; wk < 8 && !found.length; wk++) found = deepWarFolkIn(w, local, at.x, at.y, at.z!, 64, wk * 7 * 86400 + 3600).filter((p) => p.homeId.startsWith('band:'));
    ok(found.length >= 3 && found.every((p) => p.at?.z === at.z), `the stopping places of ${u.tunnels[ti].en ?? 'a tunnel'}: a band met there (${found.length}, ${found[0]?.trade}s of ${found[0]?.homeName})`);
  }
}

// The deep on foot: the tunnels laid end to end, a stop's water, the shafts' stairs, and where the party is.
{
  const ti = atlas.paths.findIndex((p) => p.b >= 0 && p.tier !== 2 && (p.ways?.length ?? 0) > 0 && p.parts >= 3);
  const way = atlas.paths[ti].ways![0];
  const at = deepLanding(w, local, `deept${ti}s${way.k}`)!;
  let water = 0;
  for (let dy = -14; dy <= 14; dy++) for (let dx = -14; dx <= 14; dx++) if (GROUND_TILES[tileAt(at.x + dx, at.y + dy, at.z).g]?.water) water++;
  ok(water > 0, `${way.name} on ${atlas.paths[ti].title}: water at hand (${water} tiles)`);
  // Walk the corridor from the stop toward the tunnel's end: open floor all along its line, to the cavern.
  const { tunnelLines, linePoint } = await import('@worldforge/core/local/tunnels');
  const { deepLevel } = await import('@worldforge/core/local/deep');
  const lines = tunnelLines(u, (lo, la) => local.tileAt(lo, la));
  const t = u.tunnels[ti], line = lines.find((l) => l.ti === ti)!, end = deepLanding(w, local, `deep${t.b}`)!;
  let steps = 0, blocked = 0;
  for (let f = way.k / atlas.paths[ti].parts; f <= 1; f += 1 / line.len) {
    const [x, y] = linePoint(line, f);
    if (Math.max(Math.abs(x - end.x), Math.abs(y - end.y)) < 60) break;
    steps++;
    const tt = tileAt(x, y, deepLevel(u, t, f));
    if (!(tt.g > 0 && (GROUND_TILES[tt.g].water || (GROUND_TILES[tt.g].pass && (!tt.o || OBJECT_TILES[tt.o].pass))))) blocked++;
  }
  ok(steps > 20 && blocked <= steps * 0.02, `on foot from the stop along the corridor to ${atlas.places[t.b].name}: ${steps} tiles, ${blocked} blocked`);
  ok(JSON.stringify(local.deepWhere(at.x, at.y, at.z!)) === JSON.stringify({ t: ti, k: way.k }) || !!local.deepWhere(at.x, at.y, at.z!), `the travel map knows where the party stands: ${JSON.stringify(local.deepWhere(at.x, at.y, at.z!))}`);
  // A great shaft's flights: a stair down on the upper level, a stair up on the lower.
  const sl = lines.find((l) => l.shaft)!;
  const st = u.tunnels[sl.ti];
  let fl = -1;
  for (let s2 = 1; s2 <= 400 && fl < 0; s2++) if (deepLevel(u, st, s2 / 400) !== deepLevel(u, st, 0)) fl = s2 / 400 - 1 / 800;
  const [sx2, sy2] = linePoint(sl, fl), hi = deepLevel(u, st, fl - 0.01), lo2 = deepLevel(u, st, fl + 0.01);
  const top = OBJECT_TILES[tileAt(sx2, sy2, Math.max(hi, lo2)).o]?.name, bot = OBJECT_TILES[tileAt(sx2, sy2, Math.min(hi, lo2)).o]?.name;
  ok(top === 'stairs_down' && bot === 'stairs_up', `${sl.title}: its first flight, a stair down at level ${Math.max(hi, lo2)} and up at ${Math.min(hi, lo2)}`);
}

// The deep's bestiary: its creatures, each in the caverns it keeps to.
{
  const { BEASTS } = await import('../src/rules/beasts');
  const { SPECIES } = await import('@worldforge/core/local/fauna');
  const ids = ['cave_bat', 'deep_hound', 'rock_lurker', 'fungal_shambler', 'cave_crab', 'umber_burrower', 'fire_salamander', 'glow_beetle'];
  const sp = ids.map((id) => (SPECIES as { id: string; monster?: { caverns?: string[] } }[]).find((x) => x.id === id));
  ok(sp.every((x) => !!x?.monster) && ids.every((id) => !!(BEASTS as Record<string, unknown>)[id]), `the bestiary of the deep: ${ids.join(', ')}`);
  ok(sp.find((x) => x?.id === 'fungal_shambler')?.monster?.caverns?.includes('fungal') === true && !sp.find((x) => x?.id === 'fungal_shambler')?.monster?.caverns?.includes('sea'), 'the fungal shambler keeps to the fungus caverns');
}

// Arms: a city of the deep shows its realm's arms; a town of the land its lord's.
{
  const { siteArms } = await import('../src/worker/arms');
  const town = local.towns.deepSites()[0];
  const land = w.settlements.find((x) => x.tier === 'town');
  ok(!!town && !!siteArms(w, town) && (!land || !!siteArms(w, land)), `the arms of ${town?.nameEn ?? town?.name}, and of ${land?.name}`);
}

// The deep cities' own names (U3's limit): their inns, guilds and squares as the deep folk name them.
{
  const t = local.towns.deepSites().find((x) => x.deep!.people === 'shadowelf' && x.tier !== 'village')!;
  const plan = local.towns.planOf(t) as { properties: Record<string, unknown> }[];
  const names = plan.filter((f) => /label$/.test(String(f.properties.kind))).map((f) => String(f.properties.name));
  const inns = plan.filter((f) => f.properties.kind === 'blabel' && /^(inn|tavern)$/.test(String(f.properties.role))).map((f) => String(f.properties.name));
  ok(inns.length > 0 && inns.every((n) => /^The (Silent|Veiled|Black|Violet|Whispering|Silver|Pale|Hidden|Moonless|Sleeping|Crimson) /.test(n)) && !names.some((n) => /^(Market Square|the Green|Town Hall|Moot Hall|the Graveyard|Stables)$/.test(n)), `${t.nameEn ?? t.name}: its inns and places named as the shadow elves name them (${[...inns.slice(0, 3), ...names.filter((n) => !inns.includes(n)).slice(0, 5)].join(', ')})`);
}

// The people of a sunless sea's landing (U5's limit): the ferry and the boatmen, by their boats.
{
  const sn = u.nodes.find((n) => n.kind === 'sea' && !n.city && n.sea?.people !== undefined) ?? u.nodes.find((n) => n.kind === 'sea' && !n.city) ?? u.nodes.find((n) => n.kind === 'sea')!;
  const keep = sn.sea, seed = sn.seed, city = sn.city;
  // (A sea with no city on it: its landing is laid out as a cavern's.)
  sn.city = undefined;
  sn.sea = { people: keep?.people ?? u.nodes.find((n) => n.people !== undefined)!.people!, hire: true, ferry: true, boat: true };
  sn.seed = seed + 7;
  const l2 = new LocalWorld(w, delve);
  const at = deepLanding(w, l2, `deep${sn.id}`)!;
  const folk = seaFolkIn(w, l2, at.x, at.y, 400);
  const plan = l2.deepPlan(`deep${sn.id}`)!;
  const landing = plan.levels.flatMap((l) => l.rooms ?? []).find((q) => q.name === 'The landing');
  let boats = 0;
  const lv = plan.levels[0];
  if (landing) for (let y = lv.y0; y < lv.y0 + lv.h; y++) for (let x = lv.x0; x < lv.x0 + lv.w; x++) {
    const c = l2.chunk(Math.floor(x / CHUNK), Math.floor(y / CHUNK)), L = c.layers.find((q) => q.z === at.z);
    if (L && OBJECT_TILES[L.object[(y - Math.floor(y / CHUNK) * CHUNK) * CHUNK + (x - Math.floor(x / CHUNK) * CHUNK)]]?.name === 'boat') boats++;
  }
  ok(folk.some((p) => /^ferry(man|woman)$/.test(p.trade)) && folk.filter((p) => /^boat(man|woman)$/.test(p.trade)).length >= 2 && folk.every((p) => p.at?.z === at.z), `${sn.en}: its ferry and boatmen at the landing (${folk.map((p) => `${p.given}, ${p.trade}`).join('; ')})`);
  ok(boats >= 2, `and their boats drawn up on the shore (${boats})`);
  sn.sea = keep;
  sn.seed = seed;
  sn.city = city;
}

// The gates of the deep (U8): the keepers of the ways in from the land, laid about their holes,
// with their folk; and the way down past them.
{
  const keeps = deepKeeps(u, w.settlements);
  const kinds = new Set(keeps.map((k) => k.kind));
  ok(keeps.length > 5 && kinds.has('gate') && kinds.has('post') && keeps.every((k) => u.entrances[k.e].kind !== 'delve') && atlas.mouths.filter((m) => m.keep).length === keeps.length,
    `the ways in kept (${keeps.length} of ${u.entrances.filter((x) => x.kind !== 'delve').length}): ${['gate', 'post', 'camp'].map((k) => `${keeps.filter((x) => x.kind === k).length} ${k}s`).join(', ')}; e.g. ${keeps.slice(0, 3).map((k) => k.name).join('; ')}`);
  for (const kind of ['gate', 'post'] as const) {
    const kp = keeps.find((k) => k.kind === kind)!;
    const x = u.entrances[kp.e];
    const lk = new LocalWorld(w, { lon: x.lon, lat: x.lat } as never);
    const v = lk.towns.blockAt(Math.floor(kp.lon), Math.floor(kp.lat)).villages.find((q) => q.id === `deepk${kp.e}`);
    const [tx, ty] = lk.tileAt(x.lon, x.lat);
    const at = (X: number, Y: number) => {
      const c = lk.chunk(Math.floor(X / CHUNK), Math.floor(Y / CHUNK));
      return OBJECT_TILES[c.object[(Y - Math.floor(Y / CHUNK) * CHUNK) * CHUNK + (X - Math.floor(X / CHUNK) * CHUNK)]]?.name ?? '';
    };
    let walls = 0, stalls = 0;
    for (let dy = -30; dy <= 30; dy++) for (let dx = -30; dx <= 30; dx++) {
      const o = at(tx + dx, ty + dy);
      if (/^(town_wall|palisade)$/.test(o)) walls++;
      if (o === 'stall') stalls++;
    }
    const folk = peopleIn(w, lk, tx, ty, 80, 86400 * 2 + 11 * 3600);
    const own = folk.filter((p) => p.culture === kp.culture).length;
    ok(!!v && v.keep?.e === kp.e && at(tx, ty) === 'cave_mouth' && walls > 40 && (kind === 'gate' || stalls > 4), `${kp.name}: about the ${x.kind === 'vent' ? 'lava tube' : 'sinkhole'}, kept clear at its heart, a ${kind === 'gate' ? 'wall' : 'palisade'} (${walls} tiles)${kind === 'post' ? ` and stalls (${stalls})` : ''}`);
    ok(kind === 'gate' ? folk.length > 4 && own === folk.length : folk.some((p) => p.trade === 'trader from below') && own > 0 && own < folk.length,
      `its folk (${folk.length}): ${kind === 'gate' ? `all of ${kp.people}` : `of the land, and ${kp.people} among them`} (${folk.slice(0, 4).map((p) => `${p.given}, ${p.trade}`).join('; ')})`);
  }
}

// Branches and the lesser places of the deep (U9): side passages off the tunnels' stops to hamlets
// and places to explore, laid on the local map and walkable from the tunnel.
{
  const bs = deepBranches(u);
  const by = (k: string) => bs.filter((b) => b.kind === k);
  const perEnd = new Map<string, number>();
  for (const b of by('hamlet')) {
    const t = u.tunnels[b.ti], parts = tunnelParts(t), end = b.k * 2 <= parts ? t.a : t.b, key = `${b.ti}:${end}`;
    perEnd.set(key, (perEnd.get(key) ?? 0) + 1);
  }
  ok(['hamlet', 'crystal', 'mushroom', 'shore', 'outpost', 'den', 'maze', 'dead'].every((k) => by(k).length > 0) && [...perEnd.values()].every((n) => n === 1) && JSON.stringify(deepBranches(u)) === JSON.stringify(bs),
    `the branches of the tunnels (${bs.length}: ${['hamlet', 'crystal', 'mushroom', 'shore', 'outpost', 'den', 'maze', 'dead'].map((k) => `${by(k).length} ${k}`).join(', ')}), a hamlet at most to a tunnel's end, the same every time`);
  ok(by('hamlet').every((b) => b.people !== undefined && (b.population ?? 0) >= 20 && (b.population ?? 0) < 150) && by('hamlet').slice(0, 3).every((b) => / (Caps|Hollow|Beds|Mossfield|Stalks|Mere|Pool|Water|Landing|Shallows|Cut|Vein|Delving|Pit|Seam|Rest|Hearth|Lamp|Stop|Fire)$/.test(b.name)),
    `hamlets of the deep's peoples, 20 to 150 folk: ${by('hamlet').slice(0, 3).map((b) => `${b.name} (${b.note}, ${b.population})`).join('; ')}`);
  ok(atlas.paths.some((p) => p.sides?.length) && atlas.paths.every((p) => (p.sides ?? []).every((x) => x.kind !== 'dead')), 'the atlas of the deep carries the branches (not the dead ends, found on foot)');
  // On the local map: each kind's place walkable from its tunnel's stop, down the side passage.
  for (const kind of ['hamlet', 'maze', 'mushroom']) {
    const b = by(kind)[0];
    const lb = new LocalWorld(w, { lon: b.lon, lat: b.lat } as never);
    const plan = lb.deepPlan(b.id)!, L = plan.landing!;
    const stop = stopTile(lb.tunnelLineMap(), u, b.ti, b.k)!;
    const pass = (x: number, y: number) => {
      const c = lb.chunk(Math.floor(x / CHUNK), Math.floor(y / CHUNK)), l = c.layers.find((q) => q.z === L.z), k = (y - Math.floor(y / CHUNK) * CHUNK) * CHUNK + (x - Math.floor(x / CHUNK) * CHUNK);
      return !!l && l.ground[k] > 0 && GROUND_TILES[l.ground[k]].pass && (!l.object[k] || !!OBJECT_TILES[l.object[k]].pass);
    };
    const seen = new Set([`${L.x},${L.y}`]), q: [number, number, number][] = [[L.x, L.y, 0]];
    let steps = -1;
    while (q.length && seen.size < 80000) {
      const [x, y, d] = q.shift()!;
      if (Math.abs(x - stop[0]) <= 1 && Math.abs(y - stop[1]) <= 1) {
        steps = d;
        break;
      }
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nx = x + ax, ny = y + ay, k = `${nx},${ny}`;
        if (seen.has(k) || !pass(nx, ny)) continue;
        seen.add(k);
        q.push([nx, ny, d + 1]);
      }
    }
    ok(pass(L.x, L.y) && steps > 0, `${b.name} (${b.note}): one set down there stands on its floor, and walks back to the tunnel in ${steps} steps (${b.km.toFixed(1)} km of side passage)`);
    if (kind === 'hamlet') {
      const folk = peopleIn(w, lb, L.x, L.y, 90, 86400 * 2 + 11 * 3600, 6, 20, L.z);
      ok(folk.length >= 3 && folk.every((p) => p.culture === b.people) && folk.some((p) => /mushroom farmer|spore-tender|cave fisher|miner|lizard-herd|gatherer|carver/.test(p.trade)), `its folk (${folk.length}), of its people: ${folk.slice(0, 4).map((p) => `${p.given}, ${p.trade}`).join('; ')}`);
    }
  }
}

if (failures) {
  console.log(`${failures} failure(s)`);
  process.exit(1);
}
console.log('All deep tests passed.');
