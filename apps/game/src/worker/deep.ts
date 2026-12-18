/**
 * The Underworld for the game (docs/design/underworld.md, U2): its caverns, tunnels and ways in as
 * the travel map of the deep shows them, the way into the deep at a tile of the local map, and
 * where one coming to a place of the deep is set down.
 */
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { CHUNK, type LocalWorld } from '@worldforge/core/local/chunk';
import { DEEP_LABEL } from '@worldforge/core/gen/underworld';
import { tunnelParts, tunnelTitle } from '@worldforge/core/local/deep';
import { waypoints } from '@worldforge/core/gen/deep-ways';
import { deepKeeps } from '@worldforge/core/gen/deep-keeps';
import { branchesOf } from '@worldforge/core/gen/deep-branches';
import type { UnderPlan } from '@worldforge/core/local/under';
import { CULTURES } from '@worldforge/core/names/cultures';
import type { DeepAtlas, DeepWayHit } from './protocol';
import { chebXY } from '../util';

/** A people of the deep by name ("Khozen"). */
const folkOf = (ci: number) => (CULTURES[ci]?.people ?? CULTURES[ci]?.name ?? 'deep folk').replace(/^the /i, '');

/** The Underworld as the travel map of the deep shows it (null: a world without one). */
export function deepAtlas(w: GeneratedWorld): DeepAtlas | null {
  const u = w.raster.underworld;
  if (!u) return null;
  const keeps = new Map(deepKeeps(u, w.settlements).map((k) => [k.e, k]));
  return {
    places: u.nodes.map((n) => {
      const people = n.people !== undefined ? CULTURES[n.people] : undefined;
      const realm = n.realm !== undefined ? u.realms?.[n.realm] : undefined;
      return {
        id: n.id, tier: n.tier, kind: n.kind, label: DEEP_LABEL[n.kind], name: n.city?.en ?? n.en, lon: n.lon, lat: n.lat, r: n.r,
        ...(n.city && people ? { city: { name: n.city.en, kind: n.city.kind, people: (people.people ?? people.name).replace(/^the /i, ''), template: people.id } } : {}),
        ...(realm ? { realm: realm.name, realmId: realm.id } : {}),
        ...(n.horror ? { horror: n.horror } : {}),
        ...(n.sea ? { sea: { ...n.sea, people: n.sea.people !== undefined ? folkOf(n.sea.people) : undefined } } : {}),
        ...(n.ruin ? { ruin: { held: n.ruin.held, ...(n.ruin.people !== undefined ? { people: folkOf(n.ruin.people), band: n.ruin.band } : {}) } } : {}),
      };
    }),
    paths: u.tunnels.map((t, ti) => ({
      a: t.a, b: t.b, ...(t.entrance !== undefined ? { entrance: t.entrance } : {}), tier: t.tier, road: t.road, km: Math.round(t.km * 10) / 10,
      title: tunnelTitle(u, t), parts: tunnelParts(t), pts: t.pts.map((p) => [p[0], p[1]] as [number, number]),
      ...((): { ways?: { k: number; kind: string; name: string; water: boolean; food: boolean }[] } => {
        const ws = waypoints(u, ti);
        return ws.length ? { ways: ws.map((x) => ({ ...x })) } : {};
      })(),
      ...((): { sides?: { k: number; kind: string; name: string; note: string; km: number; lon: number; lat: number }[] } => {
        const bs = branchesOf(u, ti).filter((b) => b.kind !== 'dead');
        return bs.length ? { sides: bs.map((b) => ({ k: b.k, kind: b.kind, name: b.name, note: b.note, km: Math.round(b.km * 10) / 10, lon: b.lon, lat: b.lat })) } : {};
      })(),
    })),
    mouths: u.entrances.map((e, i) => {
      const k = keeps.get(i);
      return { kind: e.kind, lon: e.lon, lat: e.lat, node: e.node, name: e.en, ...(k ? { keep: { kind: k.kind, realm: k.realm, name: k.name, id: `deepk${i}` } } : {}) };
    }),
    realms: (u.realms ?? []).map((r) => ({
      id: r.id, name: r.en ?? r.name, template: r.template, culture: r.culture, people: folkOf(r.culture), ruler: r.ruler, title: r.title, capital: r.capital,
      relations: r.relations.map((q) => ({ ...q })), delves: r.delves.map((d) => ({ ...d })),
    })),
  };
}

/** The places below the land about a tile (the chunks within `r` of it). */
function plansAbout(local: LocalWorld, x: number, y: number, r = 1): UnderPlan[] {
  const plans = new Map<string, UnderPlan>();
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) for (const p of local.placesBelow(x + dx * CHUNK, y + dy * CHUNK)) plans.set(p.id, p);
  return [...plans.values()];
}

/** The way into the deep on (or beside) a tile at a level, if any. */
export function deepWayAt(local: LocalWorld, x: number, y: number, z: number | null): DeepWayHit | null {
  for (const p of plansAbout(local, x, y)) {
    for (const w of p.deepWays ?? []) {
      if (w.z !== z || chebXY(w.x, w.y, x, y) > 1) continue;
      if (w.entrance !== undefined && w.entrance < 0) continue;
      const node = /^deep(\d+)$/.exec(p.id);
      return {
        x: w.x, y: w.y, z: w.z, name: w.name, place: p.id,
        ...(w.node !== undefined ? { toNode: w.node } : {}), ...(w.entrance !== undefined ? { toEntrance: w.entrance } : {}),
        ...(node ? { node: Number(node[1]) } : {}), ...(p.title ? { title: p.title } : {}),
      };
    }
  }
  return null;
}

/**
 * Where one coming by the travel map of the deep to a place of it is set down: a cavern's heart, a
 * tunnel's stopping place, a sinkhole's mouth, or a delve's deep road (the stair at the far end of
 * its deeps).
 */
export function deepLanding(w: GeneratedWorld, local: LocalWorld, place: string): { x: number; y: number; z: number | null } | null {
  const u = w.raster.underworld;
  if (!u) return null;
  const e = /^deepe(\d+)$/.exec(place);
  if (e) {
    const ei = Number(e[1]), x = u.entrances[ei];
    if (!x) return null;
    if (x.kind === 'delve') {
      const s = w.settlements.find((q) => q.id === x.sid);
      const [tx, ty] = local.tileAt(s?.lon ?? x.lon, s?.lat ?? x.lat);
      // The deeps lie some way east of the delve's gate.
      for (const p of plansAbout(local, tx, ty, 6)) for (const d of p.deepWays ?? []) if (d.entrance === ei) return { x: d.x, y: d.y, z: d.z };
      return { x: tx, y: ty, z: null };
    }
    const plan = local.deepPlan(place);
    const d = plan?.deepWays?.[0];
    return d ? { x: d.x, y: d.y, z: d.z } : null;
  }
  const plan = local.deepPlan(place);
  return plan?.landing ?? null;
}
