/**
 * The families of the homesteads in the wild (docs/design/homestead.md, H7; core local/steads.ts):
 * a couple with their children on a farm, a couple or one alone on a croft, a hunter or a hermit in a
 * lodge; of the land's people, at the work of the place by day, at their table at noon and evening, and
 * abed by night. The same world and homestead always give the same people. The game makes settlers who
 * come to live by the wanderer's homestead the same way (game/home/neighbours.ts).
 */
import { TILE_M, type LocalWorld } from '@worldforge/core/local/chunk';
import type { SteadPlan } from '@worldforge/core/local/steads';
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { CULTURES } from '@worldforge/core/names/cultures';
import { personName, traits } from '@worldforge/core/lore/names';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { cultureOf } from './catalogue';
import { lookFor } from './people';
import type { PlacedPerson, PlanStop, Spot } from './protocol';
import { pickOf } from '../util';

/** What they live by, by the kind of place (head, then the grown others). */
const TRADES: Record<string, [string[], string[]]> = {
  farm: [['farmer'], ['farmer', 'dairymaid', 'farmhand']],
  croft: [['crofter', 'woodcutter', 'beekeeper', 'charcoal burner', 'shepherd'], ['crofter', 'spinner']],
  cottage: [['labourer', 'spinner', 'carter', 'cobbler', 'cooper', 'potter', 'seamstress'], ['labourer', 'spinner', 'washerwoman']],
  lodge: [['hunter', 'trapper', 'herbalist', 'hermit'], ['hunter']],
};

/** One of the household before they are placed. */
export interface SteadSoul {
  name: string;
  given: string;
  female: boolean;
  age: number;
  trade: string;
  role: string;
  traits: string[];
}

/** The household of a homestead, by its seed and the land's people. */
export function steadHousehold(plan: SteadPlan, culture: number): SteadSoul[] {
  const r = mulberry32(plan.site.seed ^ 0x3f01c), [heads, others] = TRADES[plan.site.kind];
  const woman = r() < (plan.site.kind === 'lodge' ? 0.3 : 0.15), age = 24 + Math.floor(r() * 32);
  const head = personName(culture, woman, r), family = head.full.slice(head.given.length).trim();
  const out: SteadSoul[] = [{ name: head.full, given: head.given, female: woman, age, trade: pickOf(r, heads), role: 'head', traits: traits(r).slice(0, 2) }];
  const kin = (female: boolean, a: number, role: string) => {
    const n = personName(culture, female, r);
    out.push({ name: family ? `${n.given} ${family}` : n.full, given: n.given, female, age: a, trade: a < 13 ? 'child' : pickOf(r, others), role, traits: a >= 14 ? traits(r).slice(0, 2) : [] });
  };
  // (Two to a bed: the couple, and a child to each pallet.)
  const pallets = plan.beds.length - 1;
  if (r() < (plan.site.kind === 'farm' ? 0.95 : plan.site.kind === 'croft' ? 0.7 : 0.15)) {
    kin(!woman, Math.max(18, age - 4 + Math.floor(r() * 8)), woman ? 'husband' : 'wife');
    const n = Math.min(pallets, Math.floor(r() * (pallets + 1)) + (plan.site.kind === 'farm' ? 1 : 0));
    for (let i = 0; i < n; i++) kin(r() < 0.5, Math.max(3, Math.min(20, age - 20 - Math.floor(r() * 10) - i * 2)), 'child');
  }
  return out.map((p) => (p.role === 'child' ? { ...p, role: p.female ? 'daughter' : 'son' } : p));
}

/** A homestead's name, from its head: "Arn Holt's farm". */
export function steadName(plan: SteadPlan, head: string): string {
  return `${head}'s ${plan.site.kind === 'farm' ? 'farm' : plan.site.kind}`;
}

/** The household as people of the map, each with their day about the place. */
export function steadPeople(seed: string, plan: SteadPlan, culture: number, time: number, homeName?: string): PlacedPerson[] {
  const folk = steadHousehold(plan, culture), id = plan.site.id, name = homeName ?? steadName(plan, folk[0].name);
  const hour = (time % 86400) / 3600, day = Math.floor(time / 86400);
  const spot = (t: [number, number]): Spot => ({ x: t[0], y: t[1], z: null });
  return folk.map((p, i) => {
    const r = mulberry32(hashString(`${seed}#${id}#${i}`)), pick = (xs: [number, number][], fb: [number, number]) => (xs.length ? xs[Math.floor(r() * xs.length) % xs.length] : fb);
    // The couple share the bed (the second beside it, on the map); the children have the pallets.
    const bed = spot(plan.beds[i % plan.beds.length]), seat = spot(plan.seats[i % plan.seats.length]);
    const out = spot(i % 2 && plan.site.kind !== 'lodge' ? pick(plan.yard, plan.seats[0]) : pick(plan.field.length ? plan.field : plan.yard, plan.seats[0])), about = spot(pick(plan.yard, plan.seats[0]));
    const young = p.age < 13, rise = 5.5 + r() * 0.8, bedtime = young ? 20 : 21.5 + r();
    const stops: PlanStop[] = [
      { from: 0, to: rise, act: 'sleep', place: 'bed', at: bed },
      { from: rise, to: rise + 0.8, act: 'meal', place: 'table', at: seat },
      { from: rise + 0.8, to: 12, act: young ? 'leisure' : 'work', place: 'out', at: out },
      { from: 12, to: 12.8, act: 'meal', place: 'table', at: seat },
      { from: 12.8, to: 17.5 + r(), act: young ? 'leisure' : 'work', place: 'out', at: young ? about : out },
      { from: 18.5, to: bedtime, act: 'home', place: 'home', at: seat },
      { from: bedtime, to: 24, act: 'sleep', place: 'bed', at: bed },
    ];
    stops[5].from = stops[4].to;
    return {
      id: `${id}#${i}`, name: p.name, given: p.given, female: p.female, age: p.age, culture, people: CULTURES[culture]?.people ?? 'the folk', trade: p.trade, role: p.role, traits: p.traits, ...(/^(wife|husband)$/.test(p.role) || (p.role === 'head' && folk.some((x) => /^(wife|husband)$/.test(x.role))) ? { wed: true } : {}),
      means: 'poor', household: `the household of ${folk[0].name}`, homeId: id, homeKind: 'home', homeName: name, ties: [], template: young ? 'child' : 'craft', day,
      plan: stops, home: seat, at: (stops.find((s) => hour >= s.from && hour < s.to) ?? stops[0]).at, facing: 's',
      look: lookFor(seed, culture, p, 'plain', mulberry32(hashString(`${seed}#looks#${id}#${i}`))),
    } as PlacedPerson;
  });
}

/** The people of the homesteads within `radius` tiles of (x, y). */
export function steadFolkIn(w: GeneratedWorld, local: LocalWorld, x: number, y: number, radius: number, time: number): PlacedPerson[] {
  return local.steads.near(x - radius, y - radius, x + radius, y + radius).flatMap((plan) => steadPeople(w.raster.seed, plan, steadCulture(w, local, plan), time));
}

/** The land's people about a homestead. */
export function steadCulture(w: GeneratedWorld, local: LocalWorld, plan: SteadPlan): number {
  const [lon, lat] = local.frame.toLL([(plan.site.x + 0.5) * TILE_M, -(plan.site.y + 0.5) * TILE_M]);
  return cultureOf(w, { lon, lat }) ?? 0;
}
