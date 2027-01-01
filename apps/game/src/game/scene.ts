/**
 * The scene as it stands (from play, 23 December 2026): what is going on about the wanderer on the local map, kept in a save, so
 * that a game left in the middle of a fight is taken up in the middle of it. Until now the people and beasts about were
 * made afresh on loading, and any fight was over.
 *
 * - **Kept:** everyone fighting, beaten, bound, fleeing or hurt, where they stand, with their wounds and belongings; all aboard a ship
 *   whose deck one is on (game/water/deck.ts), and of a caravan attacked (game/economy/caravan-fight.ts); where the wanderer's company
 *   stand; herds and packs with a beast fighting or hurt; who struck whom last, who has been answered, and whether the
 *   wanderer has yielded or is bound.
 * - **The rest** go about their day, and are placed by it as before.
 * - **Kept up to date:** a game is saved as a fight begins, and every few seconds while it lasts, so that nothing is to be won by
 *   closing the window on it.
 */
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import type { Facing } from '@worldforge/core/local/tiles';
import { Actor, type ActorData } from '../actors/actor';
import { figureOf } from '../actors/figure';
import { Health, type HealthData } from '../actors/health';
import { background } from '../app/errors';
import type { PlacedPerson, Spot } from '../worker/protocol';
import type { Animal, Herd } from '../world/fauna';
import type { Resident } from '../world/population';
import { admit } from '../world/people-moves';
import type { PlaySession } from './session';

export interface FolkAt {
  p: PlacedPerson;
  x: number;
  y: number;
  z: number | null;
  facing: Facing;
  where: string;
  /** Their person (not of one of the company: the party keeps theirs). */
  actor?: ActorData;
  fight?: Resident['fight'];
  plight?: Resident['plight'];
  plightAt?: number;
  harmedBy?: string;
  fleeFrom?: { x: number; y: number };
  spellbound?: Resident['spellbound'];
  hushed?: number;
  stocks?: boolean;
  /** Seconds till they next act. */
  wait?: number;
}
type BeastAt = Pick<Animal, 'id' | 'x' | 'y' | 'alt' | 'perched' | 'facing' | 'state' | 'fight' | 'lodged' | 'baned' | 'spell' | 'noticed' | 'ate' | 'cursed'> & { health?: HealthData; at?: number };
export interface HerdAt {
  id: string;
  species: string;
  home: Herd['home'];
  water: Spot | null;
  fearUntil: number;
  fearFrom: Spot | null;
  members: BeastAt[];
}
export interface SceneData {
  folk: FolkAt[];
  herds: HerdAt[];
  yielded?: boolean;
  bound?: boolean;
  struck?: [string, { by: string; t: number }][];
  robbedBy?: [string, number][];
  answered?: string[];
}

/** Real seconds between saves while a fight lasts. */
const FRAY_SAVE_MS = 15000;

export class Scene {
  /** Whether games are saved as they are played (game/session.ts, `start`). */
  saving = false;
  private on = false;
  private last = 0;

  constructor(private readonly s: PlaySession) {}

  /** Each turn on the local map: a fight begun, or going on, is saved; and over, once more. */
  run(): void {
    const s = this.s;
    if (!this.saving || s.state.dead) return;
    const on = s.deck.boarding.fighting || [...s.people.all()].some((r) => r.fight && (r.fight.foe === 'player' || s.company.has(r.fight.foe) || s.company.has(r.p.id))) || [...s.fauna.all()].some((a) => a.fight && !a.health?.dead && a.fight.intent !== 'defend');
    const now = Date.now();
    if (on === this.on && !(on && now - this.last > FRAY_SAVE_MS)) return;
    this.on = on;
    this.last = now;
    // (When the turn is done.)
    setTimeout(() => {
      if (!s.state.dead) background(s.save(true), 'the game');
    }, 0);
  }

  export(): SceneData | undefined {
    const s = this.s, g = s.game;
    if (s.state.mode !== 'local') return undefined;
    const aboard = new Set([...s.deck.people(), ...s.caravanFight.people(), ...s.battles.people()].map((p) => p.id));
    const folk = [...s.people.all()].filter((r) => r.fight || r.plight || r.harmedBy || r.spellbound || r.stocks || aboard.has(r.p.id) || s.company.has(r.p.id) || !!r.actor.get(Health)?.d.wounds.length).map((r): FolkAt => ({
      p: r.p, x: r.x, y: r.y, z: r.z, facing: r.facing, where: r.where, ...(s.company.has(r.p.id) ? {} : { actor: r.actor.toJSON() }), ...(r.fight ? { fight: { ...r.fight } } : {}), ...(r.plight ? { plight: r.plight, plightAt: r.plightAt } : {}), ...(r.harmedBy ? { harmedBy: r.harmedBy } : {}),
      ...(r.fleeFrom ? { fleeFrom: r.fleeFrom } : {}), ...(r.spellbound ? { spellbound: { ...r.spellbound } } : {}), ...(r.hushed ? { hushed: r.hushed } : {}), ...(r.stocks ? { stocks: true } : {}), ...(r.nextAt > g.time ? { wait: r.nextAt - g.time } : {}),
    }));
    // (Not the wanderer's own beasts, nor their servants, which are kept with them; nor one that is not itself.)
    const herds = g.z !== s.fauna.lv ? [] : [...s.fauna.herds.values()].filter((h) => !h.id.startsWith('own:') && !h.id.startsWith('servant:') && !h.members.some((a) => a.shaped || a.servant || a.own) && h.members.some((a) => a.fight || a.spell || !!a.health?.d.wounds.length)).map((h): HerdAt => ({
      id: h.id, species: h.s.id, home: h.home, water: h.water, fearUntil: h.fearUntil, fearFrom: h.fearFrom,
      members: h.members.filter((a) => !a.health?.dead).map((a) => ({
        id: a.id, x: a.x, y: a.y, alt: a.alt, perched: a.perched, facing: a.facing, state: a.state, noticed: a.noticed, ate: a.ate, ...(a.fight ? { fight: { ...a.fight } } : {}), ...(a.lodged?.length ? { lodged: a.lodged } : {}), ...(a.baned ? { baned: a.baned } : {}), ...(a.spell ? { spell: { ...a.spell } } : {}), ...(a.cursed ? { cursed: a.cursed } : {}),
        ...(a.health ? { health: a.health.toJSON(), at: a.health.time } : {}),
      })),
    }));
    const struck = s.threats.export(), robbedBy = s.strife.robberies(), answered = s.rescue.export();
    if (!folk.length && !herds.length && !s.state.yielded && !s.state.bound && !robbedBy.length) return undefined;
    return { folk, herds, ...(s.state.yielded ? { yielded: true } : {}), ...(s.state.bound ? { bound: true } : {}), ...(struck.length ? { struck } : {}), ...(robbedBy.length ? { robbedBy } : {}), ...(answered.length && (folk.length || herds.length) ? { answered } : {}) };
  }

  /** Set out again as it stood, before anything moves. */
  import(d: SceneData | undefined): void {
    const s = this.s, g = s.game, now = g.time;
    if (!d) return;
    for (const f of d.folk) {
      if (s.people.dead.has(f.p.id)) continue;
      const r = admit(s.people, f.p, g);
      if (f.actor) {
        r.actor = Actor.fromJSON(f.actor);
        r.actor.get(Health)?.setNow(now);
        r.figure = figureOf(r.actor);
      }
      Object.assign(r, { facing: f.facing, where: f.where, fight: f.fight ?? null, plight: f.plight, plightAt: f.plightAt, harmedBy: f.harmedBy, fleeFrom: f.fleeFrom, spellbound: f.spellbound, hushed: f.hushed, stocks: f.stocks, nextAt: now + (f.wait ?? 0) } satisfies Partial<Resident>);
      s.people.stand(r, { x: f.x, y: f.y, z: f.z });
      const c = s.company.of(f.p.id);
      if (c) {
        c.travelling = false;
        r.kept = c.mode;
      }
    }
    s.fauna.lv = g.z;
    for (const h of d.herds) {
      const sp = SPECIES_BY_ID.get(h.species);
      if (!sp) continue;
      s.fauna.stand({ id: h.id, s: sp, home: h.home, water: h.water, members: [], fearUntil: h.fearUntil, fearFrom: h.fearFrom, planAt: now, gone: false }, h.members.map((m) => {
        const { health, at, ...a } = m, body = health ? Health.fromJSON(health) : undefined;
        body?.setNow(at ?? now);
        return { ...a, ...(body ? { health: body } : {}) };
      }), now);
    }
    s.state.yielded = !!d.yielded;
    s.state.bound = !!d.bound;
    s.threats.import(d.struck);
    s.strife.robberies(d.robbedBy);
    s.rescue.import(d.answered);
  }
}
