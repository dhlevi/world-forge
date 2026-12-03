/**
 * The waypoints of the deep's tunnels (docs/design/underworld.md, the deep's waypoints): places on
 * the way between caverns where a traveller finds water, and sometimes food or company, so that a
 * long road through the dark can be walked. Like the land's villages, but fewer folk: pools and
 * watering holes, fungus oases, mushroom and crystal groves, hermits' grottos, the ruins of lost
 * cities, and the camps of raiders and slavers.
 *
 * A pure function of the Underworld and a tunnel: the same tunnel always has the same waypoints,
 * at its stopping places (local/deep.ts `tunnelParts`), never more than three stops (some 24 km)
 * apart on a long tunnel.
 */
import { hashString, mulberry32 } from './rng';
import type { DeepTunnel, Underworld } from './underworld';

export type WayKind = 'pool' | 'oasis' | 'mushroom' | 'crystal' | 'grotto' | 'lost' | 'camp';

export interface Waypoint {
  /** The stopping place of the tunnel it is at (1 to parts - 1). */
  k: number;
  kind: WayKind;
  /** Its name in words ("a still pool"), and what it gives. */
  name: string;
  water: boolean;
  food: boolean;
}

/** What each kind is called, and whether it gives water and food. */
export const WAY_KINDS: Record<WayKind, { label: string; names: string[]; water: boolean; food: boolean }> = {
  pool: { label: 'Pool', names: ['a still pool', 'a watering hole', 'a dripping pool', 'a cold spring'], water: true, food: false },
  oasis: { label: 'Fungus oasis', names: ['a fungus oasis', 'a glowing oasis', 'a green hollow'], water: true, food: true },
  mushroom: { label: 'Mushroom grove', names: ['a mushroom grove', 'a stand of giant mushrooms', 'a fungus wood'], water: true, food: true },
  crystal: { label: 'Crystal grove', names: ['a crystal grove', 'a hall of crystals', 'a glittering grotto'], water: true, food: false },
  grotto: { label: 'Hermit\'s grotto', names: ['a hermit\'s grotto', 'a recluse\'s cell', 'a lonely grotto'], water: true, food: true },
  lost: { label: 'Lost city', names: ['the ruins of a lost city', 'a fallen outpost', 'an abandoned hold'], water: true, food: false },
  camp: { label: 'Raiders\' camp', names: ['a raiders\' camp', 'a slavers\' camp', 'a robbers\' den'], water: true, food: true },
};

const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length) % xs.length];

/** How many stretches a tunnel is cut into (as local/deep.ts tunnelParts: one stop every 8 km or so). */
const partsOf = (t: DeepTunnel) => Math.max(1, Math.round(t.km / 8));

/** The waypoints along a tunnel (none on a way up to the surface, or a great shaft's stair). */
export function waypoints(u: Underworld, ti: number): Waypoint[] {
  const t = u.tunnels[ti];
  if (!t || t.b < 0 || t.tier === 2) return [];
  const parts = partsOf(t), out: Waypoint[] = [];
  const a = u.nodes[t.a], b = u.nodes[t.b];
  // Raiders and slavers camp on the tunnels of the realms that take slaves, and of the lower deep.
  const slavers = [a, b].some((n) => n?.realm !== undefined && /shadowelf|greydwarf/.test(u.realms?.[n.realm]?.template ?? ''));
  const weights: [WayKind, number][] = [
    ['pool', 3], ['mushroom', 2], ['crystal', t.tier ? 1.6 : 1], ['grotto', 1], ['oasis', a?.kind === 'fungal' || b?.kind === 'fungal' ? 2 : 0.8],
    ['lost', t.tier ? 1 : 0.5], ['camp', slavers ? 1.2 : 0.25],
  ];
  const total = weights.reduce((s, [, w]) => s + w, 0);
  let last = 0;
  for (let k = 1; k < parts; k++) {
    const r = mulberry32(hashString(`way#${ti}#${t.a}#${t.b}#${k}`));
    r();
    r();
    // Not every stop; but never more than three apart.
    if (k - last < 3 && r() >= 0.3) continue;
    let x = r() * total, kind: WayKind = 'pool';
    for (const [kk, w] of weights) if ((x -= w) < 0) {
      kind = kk;
      break;
    }
    // (A camp never twice running: the next is a pool.)
    if (kind === 'camp' && out[out.length - 1]?.kind === 'camp') kind = 'pool';
    const d = WAY_KINDS[kind];
    out.push({ k, kind, name: pick(r, d.names), water: d.water, food: d.food });
    last = k;
  }
  return out;
}
