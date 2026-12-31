/**
 * Illnesses caught from animals (docs/design/illness.md, Animals; actors/illness.ts).
 *
 * - **Which animals carry what** is drawn for each world, weighed by how deadly the illness is: a
 *   world's foxes, wolves, dogs, hyenas and cats may carry the biting madness (few of them: one or
 *   a few in a hundred), its rats rat fever (more: up to one in five), its cattle, sheep, goats
 *   and pigs herd fever. Not every kind of carrier carries it in every world. Which animals of a
 *   kind carry it is fixed for each animal (by its own id).
 * - **How it is caught:** a carrier's bite or claws that wound; butchering its carcass (blood on the
 *   hands); eating its meat raw or underdone (the meat cut from it carries it, until cooked: cooking
 *   makes a new dish, which does not); keeping close to a sick herd for long (herd fever). And the
 *   marsh's biting insects bring marsh fever, by night out in marsh and mire (not under a roof or
 *   in a tent).
 * - **Seen:** a carrier shows it to one who looks (game/session.ts, the animal's lines): a mad beast
 *   foams at the mouth and staggers; a sick rat or herd beast is thin and mangy, or listless.
 * - **The biting madness** makes a beast set on anyone near, without fear (world/fauna.ts,
 *   `rabid`).
 * - **The plague's rats** (stage 5): where the plague is (game/sickness/epidemics.ts), a third of the rats
 *   carry its fleas, which pass it to anyone close by them, or bitten, or handling them.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { Illness } from '../../actors/illness';
import type { Item } from '../../actors/items/item';
import type { Species } from '@worldforge/core/local/fauna';
import type { Animal } from '../../world/fauna';
import type { PlaySession } from '../session';
import { cheb } from '../../util';

export interface Zoonosis {
  illness: string;
  /** The kinds that may carry it, and the share of a kind that carries it (drawn for a world between these). */
  carriers: string[];
  share: [number, number];
  /** The chance it is caught by a wounding bite or claw, by butchering a carcass, by eating its meat raw. */
  bite: number;
  handle: number;
  meat: number;
  /** The chance a minute, close by a carrier (herd fever). */
  near?: number;
  /** What a carrier looks like. */
  sign: string;
}

export const ZOONOSES: Zoonosis[] = [
  { illness: 'biting_madness', carriers: ['fox', 'wolf', 'dog', 'hyena', 'cat', 'arctic_fox', 'fennec_fox', 'bobcat', 'monkey'], share: [0.008, 0.035], bite: 0.5, handle: 0.05, meat: 0.05, sign: 'It foams at the mouth, and staggers as it goes.' },
  { illness: 'rat_fever', carriers: ['rat', 'giant_rat'], share: [0.05, 0.2], bite: 0.3, handle: 0.08, meat: 0.25, sign: 'It is thin and mangy, its eyes crusted.' },
  { illness: 'cattle_fever', carriers: ['cattle', 'sheep', 'goat', 'pig'], share: [0.02, 0.1], bite: 0.02, handle: 0.12, meat: 0.3, near: 0.0003, sign: 'It is listless and thin, and holds its head low.' },
];

/** The rats of a town the plague has come to: their fleas carry it. */
const PLAGUE_RATS: Zoonosis = { illness: 'plague', carriers: ['rat', 'giant_rat'], share: [0.33, 0.33], bite: 0.4, handle: 0.25, meat: 0.3, near: 0.0006, sign: 'Its fur crawls with fleas, and it does not run from you.' };

/** Marsh fever: the chance an hour, out at night in marsh or mire, of the insects' bites giving it. */
const MARSH_HOUR = 0.03;
const MARSH = new Set(['marsh', 'mud', 'water_shallow', 'black_water']);

export class Zoonoses {
  /** For this world: by species, the illness it may carry and the share of its kind that do. */
  private carried: Map<string, { z: Zoonosis; share: number }> | null = null;
  private lastHour = -1;
  private lastT = -1;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** The world's carriers, drawn from its seed. */
  private table(): Map<string, { z: Zoonosis; share: number }> {
    if (this.carried) return this.carried;
    const seed = this.s.o.settings.seed, m = new Map<string, { z: Zoonosis; share: number }>();
    const r = (k: string) => (hashString(`${seed}#zoonosis#${k}`) % 100000) / 100000;
    for (const z of ZOONOSES) {
      const share = z.share[0] + (z.share[1] - z.share[0]) * r(z.illness);
      // Not every kind carries it in every world: three in four do, and at least the first. A kind
      // carries one illness (the known before the world's own: game/sickness/world-illnesses.ts).
      z.carriers.filter((sp) => !m.has(sp)).forEach((sp, i) => {
        if (i === 0 || r(`${z.illness}:${sp}`) < 0.75) m.set(sp, { z, share });
      });
    }
    this.carried = m;
    return m;
  }

  /** What a species may carry in this world (for its share), if anything. */
  of(s: Species): { z: Zoonosis; share: number } | undefined {
    return this.table().get(s.id);
  }

  /** What an animal (by its id) carries, if anything. */
  carries(a: Animal): Zoonosis | null {
    return this.carriesKey(a.s, a.id);
  }

  /** What a beast of a kind, known by a key (its id, a snare's catch), carries. */
  carriesKey(s: Species, key: string): Zoonosis | null {
    // Where the plague is, its rats carry its fleas before anything else.
    if (PLAGUE_RATS.carriers.includes(s.id) && this.s.epidemics.plagueIn(this.s.epidemics.hereIndex())) {
      if ((hashString(`${this.s.o.settings.seed}#plaguerat#${key}`) % 100000) / 100000 < PLAGUE_RATS.share[0]) return PLAGUE_RATS;
    }
    const c = this.of(s);
    if (!c) return null;
    return (hashString(`${this.s.o.settings.seed}#carrier#${key}`) % 100000) / 100000 < c.share ? c.z : null;
  }

  /** A mad beast (the biting madness): it sets on anyone near, without fear (world/fauna.ts). */
  rabid(a: Animal): boolean {
    return this.carries(a)?.illness === 'biting_madness';
  }

  /** How a carrier looks (a line for the animal's look), if it carries anything. */
  sign(a: Animal): string | null {
    return this.carries(a)?.sign ?? null;
  }

  /** Exposure to an illness (actors/illness.ts). */
  private expose(id: string, p: number, from: string): boolean {
    const ill = this.s.player?.get(Illness);
    return !!ill && ill.expose(id, p, from, this.g.time, this.g.dice.random());
  }

  /** A carrier's blow has wounded the wanderer (game/combat/fights.ts): its bite may pass on what it carries. */
  bitten(a: Animal): void {
    const z = this.carries(a);
    if (z) this.expose(z.illness, z.bite, `the ${a.s.name}'s bite`);
  }

  /** A carcass from an animal (game/combat/fights.ts, game/wanderer/senses.ts): marked if it carried something. */
  markCarcass(it: Item, s: Species, key: string): Item {
    const z = this.carriesKey(s, key);
    if (z) it.foul = { id: z.illness, p: z.meat };
    return it;
  }

  /** A carcass butchered (world/hunting.ts): the blood on the hands; the meat cut from it carries it. */
  butchered(carcass: Item, items: Item[]): void {
    const f = carcass.foul;
    if (!f) return;
    const z = [...ZOONOSES, PLAGUE_RATS].find((x) => x.illness === f.id);
    this.expose(f.id, z?.handle ?? 0.05, 'the carcass you butchered');
    for (const it of items) if (it.def === 'raw_meat') it.foul = { ...f };
  }

  /** Meat eaten raw (rules/tasks.ts): what its beast carried. */
  eaten(it: Item): void {
    if (it.foul) this.expose(it.foul.id, it.foul.p, 'meat eaten raw');
  }

  /** After each action: close by a sick herd; out at night in the marsh. */
  run(): void {
    const g = this.g, t = g.time;
    const dtMin = this.lastT < 0 ? 0 : Math.min(60, Math.max(0, (t - this.lastT) / 60));
    this.lastT = t;
    if (this.s.state.mode !== 'local' || !this.s.player || g.z !== null) return;
    if (dtMin) {
      for (const a of this.s.fauna.all()) {
        if (cheb(a, g.px, g.py) > (a.s.id === 'rat' || a.s.id === 'giant_rat' ? 2 : 1)) continue;
        const z = this.carries(a);
        if (z?.near) this.expose(z.illness, 1 - Math.pow(1 - z.near, dtMin), `the ${a.s.plural}`);
      }
    }
    // The marsh's insects, an hour at a time, by night and out of doors.
    const hour = Math.floor(t / 3600);
    if (hour === this.lastHour) return;
    const first = this.lastHour < 0;
    this.lastHour = hour;
    const hod = hour % 24;
    if (first || !(hod >= 20 || hod < 5) || this.s.indoors() || g.camps.at(g.px, g.py)?.shelter?.kind === 'tent') return;
    let wet = false;
    for (let dy = -2; dy <= 2 && !wet; dy++) for (let dx = -2; dx <= 2 && !wet; dx++) wet = MARSH.has(GROUND_TILES[g.map.ground(g.px + dx, g.py + dy)]?.name ?? '');
    if (!wet) return;
    if (this.expose('marsh_fever', MARSH_HOUR, 'the marsh flies')) return;
    if (g.dice.random() < 0.15) g.say('Biting flies whine about you in the dark, and the marsh smells of rot.');
  }
}
