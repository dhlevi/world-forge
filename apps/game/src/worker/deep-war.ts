/**
 * The politics of the deep on the local map (docs/design/underworld.md, U6): in a city of the deep
 * whose realm is at war, its gates doubled (more wardens about its streets) and refugees from the
 * fighting; and in the tunnels' stopping places, the realms' patrols, raiders and war bands, met
 * now and then (the same in a week), by the strife on the tunnel (core gen/deep-politics.ts).
 */
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { CHUNK, TILE_M, type LocalWorld } from '@worldforge/core/local/chunk';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { CULTURES } from '@worldforge/core/names/cultures';
import { personName } from '@worldforge/core/lore/names';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { MONTH_S, foesOf, tunnelStrife } from '@worldforge/core/gen/deep-politics';
import { waypoints } from '@worldforge/core/gen/deep-ways';
import { lookFor } from './people';
import type { PlacedPerson, Spot } from './protocol';

/** Whether one can stand on a tile at a level (a floor, a cavern's floor, a street). */
function standAt(local: LocalWorld, x: number, y: number, z: number): boolean {
  const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK);
  const c = local.chunk(cx, cy), k = (y - cy * CHUNK) * CHUNK + (x - cx * CHUNK);
  const L = c.layers.find((l) => l.z === z);
  if (!L || !L.ground[k]) return false;
  const g = GROUND_TILES[L.ground[k]], o = L.object[k];
  return !!g?.pass && !g.water && (!o || !!OBJECT_TILES[o]?.pass);
}

/** Open tiles about a spot at a level, nearest first (at most `n`, two apart). */
function spotsNear(local: LocalWorld, x: number, y: number, z: number, n: number, r: () => number, reach = 12): Spot[] {
  const out: Spot[] = [];
  for (let t = 0; t < n * 30 && out.length < n; t++) {
    const tx = x + Math.round((r() - 0.5) * 2 * reach), ty = y + Math.round((r() - 0.5) * 2 * reach);
    if (out.some((q) => Math.abs(q.x - tx) + Math.abs(q.y - ty) < 2)) continue;
    if (standAt(local, tx, ty, z)) out.push({ x: tx, y: ty, z });
  }
  return out;
}

/** A person of a people of the deep, standing at a spot through the day. */
function person(seed: string, id: string, ci: number, trade: string, template: string, household: string, homeName: string, at: Spot, r: () => number): PlacedPerson {
  const female = r() < 0.4, nm = personName(ci, female, r), age = 18 + Math.floor(r() * 45);
  return {
    id, name: nm.full, given: nm.given, female, age, culture: ci, people: CULTURES[ci]?.people ?? 'deep folk', trade, role: 'member', traits: [], means: 'poor',
    household, homeId: id.replace(/#\d+$/, ''), homeName, ties: [], template, day: 0, plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: 's',
    look: lookFor(seed, ci, { female, age }, template === 'guard' ? 'plain' : 'rough', r),
  };
}

/** The war in the deep about (x, y) at level z and a time: wardens and refugees in cities at war, and bands in the tunnels. */
export function deepWarFolkIn(w: GeneratedWorld, local: LocalWorld, x: number, y: number, z: number, radius: number, time: number): PlacedPerson[] {
  const u = w.raster.underworld, realms = u?.realms;
  if (!u || !realms?.length) return [];
  const seed = w.raster.seed, month = Math.floor(time / MONTH_S), week = Math.floor(time / (7 * 86400));
  const out: PlacedPerson[] = [];
  // Cities at war: their wardens doubled about the streets, and refugees by the market.
  for (const s of local.towns.deepSites()) {
    if (s.deep?.z !== z) continue;
    const [tx, ty] = local.tileAt(s.lon, s.lat);
    if (Math.max(Math.abs(tx - x), Math.abs(ty - y)) > radius + 64) continue;
    const node = u.nodes[s.deep.node], realm = node?.realm;
    if (realm === undefined || !foesOf(realms, realm, month).some((f) => f.stance === 'war')) continue;
    const r = mulberry32(hashString(`${seed}#warcity#${s.id}#${week}`)), ci = node.people ?? s.culture ?? 0, name = realms[realm].en ?? realms[realm].name;
    const spots = spotsNear(local, tx, ty, z, 10, r, Math.min(60, Math.ceil((s.radiusM * 0.6) / TILE_M)));
    spots.forEach((at, i) => {
      const guard = i < 6;
      out.push(person(seed, `war:${s.id}:${week}#${i}`, ci, guard ? 'warden of the war' : 'refugee', guard ? 'guard' : 'labour', guard ? `the war wardens of ${name}` : 'refugees of the war', guard ? `the war wardens of ${name}` : 'refugees from the fighting', at, r));
    });
  }
  // The tunnels' stopping places about: a band there this week, now and then, by the strife on the tunnel.
  const seen = new Set<string>();
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    for (const p of local.placesBelow(x + dx * CHUNK, y + dy * CHUNK)) {
      const m = /^deept(\d+)s(\d+)$/.exec(p.id);
      if (!m || seen.has(p.id) || !p.landing || p.landing.z !== z) continue;
      seen.add(p.id);
      const t = u.tunnels[Number(m[1])];
      if (!t) continue;
      // A waypoint's dwellers (core gen/deep-ways.ts): a hermit in a grotto; raiders in a camp.
      const way = waypoints(u, Number(m[1])).find((q) => q.k === Number(m[2]));
      if (way?.kind === 'grotto' || way?.kind === 'camp') {
        const wr = mulberry32(hashString(`way-folk#${p.id}#${seed}`));
        const ends = [u.nodes[t.a]?.realm, u.nodes[t.b]?.realm].filter((q): q is number => q !== undefined);
        const slaver = ends.find((q) => /shadowelf|greydwarf/.test(realms[q]?.template ?? '')) ?? ends[0];
        const ci = way.kind === 'camp' && slaver !== undefined ? realms[slaver].culture : ends.length ? realms[ends[Math.floor(wr() * ends.length) % ends.length]].culture : (u.peoples?.[0] ?? 0);
        const camp = way.kind === 'camp';
        // In the chamber off the passage (planDeepStop): about the landing, a little way to the side.
        const spots = spotsNear(local, p.landing.x, p.landing.y, z, camp ? 4 + Math.floor(wr() * 3) : 1, wr, 16);
        spots.forEach((at, i) => out.push(person(seed, `way:${p.id}#${i}`, ci, camp ? (i === 0 ? 'slaver chief' : 'slaver') : 'hermit', camp ? 'bandit' : 'elder',
          camp ? 'the slavers of the camp' : 'a hermit of the deep', camp ? 'a slavers\' camp in the tunnels' : 'a hermit\'s grotto', at, wr)));
      }
      const st = tunnelStrife(realms, u.nodes[t.a]?.realm, t.b >= 0 ? u.nodes[t.b]?.realm : undefined, month);
      const p0 = st.strife === 'war' ? 0.5 : st.strife === 'raids' ? 0.4 : st.strife === 'patrolled' ? 0.25 : 0;
      const r = mulberry32(hashString(`${week}#tunnelband#${p.id}#${seed}`));
      // (The first draws of close seeds are alike: past them.)
      r();
      r();
      if (st.by === undefined || r() >= p0) continue;
      const side = st.strife === 'war' && st.against !== undefined && r() < 0.5 ? st.against : st.by;
      const rm = realms[side], ci = rm.culture, what = st.strife === 'war' ? 'war band' : st.strife === 'raids' ? 'raiders' : 'patrol';
      const spots = spotsNear(local, p.landing.x, p.landing.y, z, 3 + Math.floor(r() * 3), r, 20);
      spots.forEach((at, i) => out.push(person(seed, `band:${p.id}:${week}:r${side}#${i}`, ci, what === 'patrol' ? 'warden' : what === 'raiders' ? 'raider' : 'warrior',
        what === 'raiders' ? 'bandit' : 'guard', `a ${what} of ${rm.en ?? rm.name}`, `a ${what} of ${rm.en ?? rm.name}`, at, r)));
    }
  }
  return out.filter((q) => q.at && Math.max(Math.abs(q.at.x - x), Math.abs(q.at.y - y)) <= radius + 24);
}
