/**
 * A town's seedier side (backlog N5; docs/design/npcs.md, The seedier side): where the dice are
 * thrown and company is to be had, worked out from the town's plan and its figures, the same every
 * time, whatever the game's content (the game shows it only where it includes the seedier side:
 * game/town/vice.ts). Nothing here changes the world or its plan.
 *
 * - **Back rooms and rooms upstairs:** some taverns keep dice in a back room, the more so where
 *   crime is high; fewer inns do. Some inns, and a few taverns, let rooms upstairs for company.
 * - **Houses of their own,** in towns of some size: gaming dens and bawdy houses, by the town's
 *   size and crime, in its poorer quarters and by the waterfront (a fine house or two in the rich
 *   quarter of a prosperous city), each in an ordinary building of the plan.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import type { Settlement } from '@worldforge/core/gen/settlements';
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { townContext } from '@worldforge/core/people/town-context';
import { LocalFrame, type PlanFeature } from '@worldforge/core/towns/plan';
import type { SitePlace, SiteVice, ViceKind } from './protocol';

/** The names of gaming dens and bawdy houses. */
const DEN_NAMES = ['The Lucky Bones', 'The Golden Die', 'The Cockpit', 'The Painted Cup', 'The Three Knuckles', 'The Wheel', 'The Gilded Cage', 'The Last Throw', 'The Crooked Crown', 'The Six and Six'];
const HOUSE_NAMES = ['The Rose House', 'The Silk Lantern', 'The Velvet Door', 'The Red Lamp', 'The House of the Blue Moon', 'The Nightingale', 'The Garden Gate', 'The Willow House', 'The Amber Room', 'The Swan'];

/** The ward kinds a low house stands in, and the one a fine house does. */
const LOW_CTX = new Set(['slum', 'harbour', 'ward', 'suburb']);

/** Settlements too small for a seedier side. */
const SMALL = new Set(['village', 'hamlet', 'lair', 'grove', 'pass', 'way']);

/** A settlement's seedier side, or undefined where it has none (a village, or no figures). */
export function viceOf(w: GeneratedWorld, s: Settlement, feats: PlanFeature[], places: SitePlace[]): SiteVice | undefined {
  if (SMALL.has(s.tier)) return undefined;
  let crime = 40, prosperity = 50, watchMen = 0;
  try {
    const { stats } = townContext(w, s.id);
    crime = stats.crime.value;
    prosperity = stats.prosperity.value;
    watchMen = stats.watch.men;
  } catch {
    // No figures for it: the middling ones.
  }
  const rnd = mulberry32(hashString(`vice#${s.id}`));
  const at: Record<string, ViceKind[]> = {};
  const add = (id: string, k: ViceKind) => (at[id] ??= []).push(k);
  const taverns = places.filter((p) => p.kind === 'tavern'), inns = places.filter((p) => p.kind === 'inn');
  for (const p of taverns) {
    if (rnd() < 0.25 + crime / 150) add(p.id, 'dice');
    if (rnd() < crime / 300) add(p.id, 'company');
  }
  for (const p of inns) {
    if (rnd() < 0.1 + crime / 300) add(p.id, 'dice');
    if (rnd() < 0.05 + crime / 250) add(p.id, 'company');
  }
  // A rough town has dice somewhere: its first tavern, if none had them.
  if (crime >= 40 && taverns.length && !taverns.some((p) => at[p.id]?.includes('dice'))) add(taverns[0].id, 'dice');

  // Houses of their own: by size and crime, in ordinary buildings of the poorer quarters.
  const houses: SitePlace[] = [];
  const n = s.population < 3000 ? 0 : Math.min(4, Math.round((s.population / 8000) * (0.5 + crime / 60)));
  if (n > 0) {
    const fr = new LocalFrame(s.lon, s.lat);
    const used = new Set(places.map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`));
    const plain = feats.filter((f) => f.properties.kind === 'building' && f.geometry.type === 'Polygon' && !f.properties.label && !f.properties.role && !f.properties.use);
    const centre = (f: PlanFeature) => {
      const ring = (f.geometry as { coordinates: number[][][] }).coordinates[0];
      return [ring.reduce((a, c) => a + c[0], 0) / ring.length, ring.reduce((a, c) => a + c[1], 0) / ring.length] as [number, number];
    };
    const low = plain.filter((f) => LOW_CTX.has(String(f.properties.ctx ?? ''))).sort((a, b) => order(a, b));
    const rich = plain.filter((f) => f.properties.ctx === 'rich').sort((a, b) => order(a, b));
    // The rougher quarters first (the slum and the waterfront), then the ordinary wards.
    const rank = (f: PlanFeature) => ({ slum: 0, harbour: 1, ward: 2, suburb: 3 } as Record<string, number>)[String(f.properties.ctx)] ?? 4;
    low.sort((a, b) => rank(a) - rank(b));
    const pool = low.slice(0, Math.max(n * 6, 12));
    const names = { gaming: [...DEN_NAMES], bawdy: [...HOUSE_NAMES] };
    const take = (from: PlanFeature[], role: 'gaming' | 'bawdy', fine: boolean) => {
      while (from.length) {
        const f = from.splice(Math.floor(rnd() * from.length), 1)[0];
        const [lon, lat] = centre(f);
        const k = `${lon.toFixed(6)},${lat.toFixed(6)}`;
        if (used.has(k)) continue;
        // Not on top of another place of note (within 30 m).
        const [x, y] = fr.fromLL(lon, lat);
        if ([...places, ...houses].some((p) => {
          const [px, py] = fr.fromLL(p.lon, p.lat);
          return Math.hypot(px - x, py - y) < 30;
        })) continue;
        used.add(k);
        const list = names[role], name = list.splice(Math.floor(rnd() * list.length), 1)[0] ?? (role === 'gaming' ? 'The Dice House' : 'The Lamp House');
        houses.push({
          id: `${s.id}/v${houses.length}`, kind: 'den', name, lon, lat, quarter: '', role, ...(fine ? { fine: true } : {}),
          about: role === 'gaming' ? (fine ? 'A gaming house for those with coin to lose.' : 'Dice, and men who play them for more than they have.') : (fine ? 'A discreet house of good name, for those who can pay for company.' : 'A house where company is to be had for a price.'),
        });
        return;
      }
    };
    for (let i = 0; i < n; i++) take(pool, i % 2 === 0 ? 'gaming' : 'bawdy', false);
    // A fine house or two in a prosperous city's rich quarter.
    if (s.population >= 15000 && prosperity >= 55 && rich.length) {
      take(rich, 'bawdy', true);
      if (s.population >= 30000) take(rich, 'gaming', true);
    }
  }
  return { crime, prosperity, watch: s.population ? Math.round((watchMen / s.population) * 1000 * 10) / 10 : 0, at, houses };
}

/** A steady order for buildings (by their place on the plan). */
function order(a: PlanFeature, b: PlanFeature): number {
  const ca = (a.geometry as { coordinates: number[][][] }).coordinates[0][0], cb = (b.geometry as { coordinates: number[][][] }).coordinates[0][0];
  return ca[0] - cb[0] || ca[1] - cb[1];
}
