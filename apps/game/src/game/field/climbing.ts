/**
 * Climbing as a thing to do (from play, 30 November 2026; docs/design/fieldcraft.md, Climbing): up
 * a tree or onto a wall from beside it, by the skill menu, and down again by stepping off.
 *
 * - **Trees** (core local/trees.ts): climbed to their crown (most of their height, at most 12 m).
 *   Up there the eye is that much higher (game/game.ts, `aloft`): the ground and the treetops about
 *   hide less, and looking out over the land shows the country about on the travel map. Beasts that
 *   cannot climb cannot reach one up a tree (game/fights.ts). Sleeping there without a rope to tie
 *   oneself on risks a fall (game/body-care.ts).
 * - **Walls:** a town's wall (7 m), a palisade (3 m), a ruin's broken walls (2.5 m). On top, a step
 *   along the wall walks it; a step off it is a climb down, on either side: over the wall.
 * - **A building's wall** (from play, 30 November 2026): from outside, up the wall to a window on a
 *   floor above, and in through it; from inside an upper floor, out of a window and down the wall
 *   to the ground. A level is 3 m (game/levels.ts), so a first-floor window is a 3 m climb.
 * - **A rock face** of the land, two levels or more, is climbed by walking into it (game/game.ts); or worked up or down slowly,
 *   ledge by ledge, which takes a long time and is a good deal surer, though never sure (from play, 23 December 2026).
 * - **Tools** (game/practice.ts): climbing spikes help on trees, rock and walls; a grappling hook
 *   with a rope on walls and rock faces; a rope going down, and it softens a fall.
 */
import { treeKind, treeShape } from '@worldforge/core/local/trees';
import type { Aloft } from '../game';
import type { TileAction } from './fieldcraft';
import { FieldWork } from './fieldwork';
import { SLOWLY_S } from '../practice';
import { LEVEL_M, stepBetween } from '../levels';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { cheb } from '../../util';
import { DEEP_BELOW, inTheDeep } from '../camp';

/** A window to climb to (or out of): the floor it is on, the tile to land on, and how far (m). */
interface WindowClimb {
  z: number | null;
  x: number;
  y: number;
  m: number;
}
/** How many floors up a window may be looked for above a wall. */
const FLOORS_UP = 4;

/** Walls that can be climbed, how high (m), and their words. */
const WALLS: Record<string, { m: number; what: string }> = {
  town_wall: { m: 7, what: 'the town wall' },
  palisade: { m: 3, what: 'the palisade' },
  ruin_wall: { m: 2.5, what: 'the broken wall' },
};
/** How far one sees over the land from up a tree, and from a wall (m; game/discovery.ts). */
const LOOKOUT_M = { tree: 2500, wall: 1500 };

export class Climbing extends FieldWork {
  static readonly IDS = new Set(['climb', 'lookout', 'climb_in', 'climb_out', 'climb_thru', 'climb_slow']);

  /**
   * The level the wanderer walks the streets on: the ground (null) on the land; in the deep, the
   * floor of the cavern they stand on, its buildings' upper floors above it (from play, 9 December 2026).
   */
  private street(): number | null {
    const z = this.g.z;
    return z !== null && inTheDeep(this.g) && !(GROUND_TILES[this.g.map.groundAt(this.g.px, this.g.py, z)]?.name ?? '').startsWith('floor_') ? z : null;
  }

  /** Whether an object is a building's wall (or a window in it): a wall of masonry or timber, or one cut in the rock. */
  private wallish(on: string): boolean {
    return on.startsWith('wall_') || on === 'window' || on === 'rock_wall';
  }

  /** An object's name on a floor (null: the ground). */
  private objOn(x: number, y: number, z: number | null): string {
    return OBJECT_TILES[this.g.map.objectAt(x, y, z)]?.name ?? 'none';
  }

  /**
   * A window above a building's wall (or a ground-floor window) at a tile, seen from the ground
   * outside: the lowest floor above with a window there, and the tile inside it to climb in onto.
   */
  windowAbove(x: number, y: number): WindowClimb | null {
    const g = this.g, map = g.map, st = this.street();
    if (!this.wallish(this.objOn(x, y, st))) return null;
    // On the land, the floors above the ground; in the deep, those above the cavern's floor.
    const base = st ?? map.level(g.px, g.py), from = st ?? map.level(x, y);
    for (let z = from + 1; z <= from + FLOORS_UP; z++) {
      if (!map.hasFloor(x, y, z) || this.objOn(x, y, z) !== 'window') continue;
      const land = this.landing(x, y, z);
      return land ? { z, ...land, m: (z - base) * LEVEL_M } : null;
    }
    return null;
  }

  /**
   * A window on the floor the wanderer stands on (above the ground), and the ground outside it to
   * climb down to: the tile beyond the window, away from the wanderer.
   */
  windowOut(x: number, y: number): WindowClimb | null {
    const g = this.g, map = g.map, z = g.z;
    if (z === null || this.objOn(x, y, z) !== 'window') return null;
    const sx = Math.sign(x - g.px), sy = Math.sign(y - g.py);
    for (const [lx, ly] of [[x + sx, y + sy], [x + sx, y], [x, y + sy]] as [number, number][]) {
      if ((lx === x && ly === y) || map.hasFloor(lx, ly, z)) continue;
      // In the deep: down to the first floor below with room to stand (the cavern's, as a rule).
      if (z <= DEEP_BELOW) {
        for (let d = z - 1; d >= z - FLOORS_UP; d--) {
          if (!map.hasFloor(lx, ly, d)) continue;
          if (map.passableAt(lx, ly, d)) return { z: d, x: lx, y: ly, m: (z - d) * LEVEL_M };
          break;
        }
        continue;
      }
      if (!map.passableAt(lx, ly, null)) continue;
      const m = (z - map.level(lx, ly)) * LEVEL_M;
      if (m > 0) return { z: null, x: lx, y: ly, m };
    }
    return null;
  }

  /** Whether the wanderer stands out of doors (a building's wall is climbed from outside it), on the land or a cavern's floor. */
  private outside(): boolean {
    const g = this.g;
    if (g.z !== null) return this.street() !== null;
    return !(GROUND_TILES[g.map.groundAt(g.px, g.py, null)]?.name ?? '').startsWith('floor_');
  }

  /**
   * A window beside the wanderer on the floor they stand on, and the tile across it to climb through
   * to (from play, 9 December 2026): in at a ground-floor window from the street, or out of one.
   */
  windowThrough(x: number, y: number): { x: number; y: number; inward: boolean } | null {
    const g = this.g, map = g.map, z = g.z;
    if (this.objOn(x, y, z) !== 'window' || cheb({ x, y }, g.px, g.py) !== 1) return null;
    const sx = Math.sign(x - g.px), sy = Math.sign(y - g.py);
    for (const [lx, ly] of [[x + sx, y + sy], [x + sx, y], [x, y + sy]] as [number, number][]) {
      if ((lx === x && ly === y) || cheb({ x: lx, y: ly }, g.px, g.py) < 2) continue;
      if (!map.passableAt(lx, ly, z) || (z !== null && !map.hasFloor(lx, ly, z))) continue;
      const inside = (GROUND_TILES[map.groundAt(lx, ly, z)]?.name ?? '').startsWith('floor_');
      const here = (GROUND_TILES[map.groundAt(g.px, g.py, z)]?.name ?? '').startsWith('floor_');
      return { x: lx, y: ly, inward: inside && !here };
    }
    return null;
  }

  /** The tile inside a window on a floor to climb in onto: across from the wanderer, or any beside it. */
  private landing(x: number, y: number, z: number): { x: number; y: number } | null {
    const g = this.g, map = g.map;
    const sx = Math.sign(x - g.px), sy = Math.sign(y - g.py);
    const tries: [number, number][] = [[x + sx, y + sy], [x + sx, y], [x, y + sy]];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) tries.push([x + dx, y + dy]);
    for (const [lx, ly] of tries) if (!(lx === x && ly === y) && map.passableAt(lx, ly, z)) return { x: lx, y: ly };
    return null;
  }

  /** What can be climbed at a tile, if anything: a tree, or a wall. */
  climbable(x: number, y: number): Aloft | null {
    const on = this.objName(x, y);
    const k = treeKind(on);
    if (k) {
      const sh = treeShape(k, x, y);
      return { kind: 'tree', m: Math.max(3, Math.min(12, Math.round(sh.heightM * 0.6))), what: `the ${k.name === 'broadleaf' ? 'tree' : k.name}` };
    }
    if (on === 'great_trunk') return { kind: 'tree', m: 12, what: 'the great tree' };
    const w = WALLS[on];
    return w ? { kind: 'wall', m: w.m, what: w.what } : null;
  }

  actions(x: number, y: number): TileAction[] {
    const g = this.g, out: TileAction[] = [];
    if (this.s.state.mode !== 'local') return out;
    const chance = (m: number, up: boolean) => Math.round(this.s.practice.climbChance(m, up, this.s.invSlow(), 'wall'));
    if (!g.aloft) {
      const t = this.windowThrough(x, y);
      if (t) out.push({ id: 'climb_thru', label: t.inward ? 'Climb in through the window' : 'Climb out through the window', why: this.s.people.at(t.x, t.y, g.z) ? 'Someone is on the other side.' : null });
    }
    if (g.z !== null && this.street() === null) {
      const w = this.windowOut(x, y);
      if (w) out.push({ id: 'climb_out', label: `Climb out of the window and down the wall, ${w.m} m (Climbing: ${chance(w.m, false)} in 100)`, why: this.s.people.at(w.x, w.y, w.z) ? 'Someone is below.' : null });
      return out;
    }
    if (g.aloft) {
      if (x === g.px && y === g.py) out.push({ id: 'lookout', label: g.aloft.kind === 'tree' ? 'Look out over the land' : 'Look out from the wall' });
      return out;
    }
    const rock = this.faceAt(x, y);
    const slow = rock && this.s.practice.climbOdds(rock.m, rock.up, this.s.invSlow(), 'face', true), fast = rock && this.s.practice.climbOdds(rock.m, rock.up, this.s.invSlow());
    if (rock) out.push({ id: 'climb_slow', label: `Work your way ${rock.up ? 'up' : 'down'} the rock face slowly, ${rock.m} m (Climbing: ${slow!.there} in 100, a fall ${slow!.fall}; in haste ${fast!.there}, a fall ${fast!.fall}; about ${Math.round((rock.m * SLOWLY_S * this.s.invSlow()) / 60)} minutes, and tiring)`, why: this.s.people.at(x, y, null) ? 'Someone is in the way.' : null });
    const w = this.outside() ? this.windowAbove(x, y) : null;
    if (w) out.push({ id: 'climb_in', label: `Climb the wall to the window above, ${w.m} m (Climbing: ${chance(w.m, true)} in 100)`, why: this.s.people.at(w.x, w.y, w.z) ? 'Someone is at the window.' : null });
    const c = this.climbable(x, y);
    if (c && !(x === g.px && y === g.py)) out.push({ id: 'climb', label: `Climb ${c.what}, ${c.m} m (Climbing: ${Math.round(this.s.practice.climbChance(c.m, true, this.s.invSlow(), c.kind))} in 100)`, why: this.s.people.at(x, y, null) ? 'Someone is in the way.' : null });
    return out;
  }

  /** A rock face of the land between the wanderer and a tile beside them: how high, and which way. */
  private faceAt(x: number, y: number): { m: number; up: boolean } | null {
    const g = this.g, map = g.map;
    if (g.z !== null || cheb({ x, y }, g.px, g.py) !== 1 || !map.passableAt(x, y, null) || stepBetween(map.level(g.px, g.py), map.level(x, y)) !== 'cliff') return null;
    const d = map.elev(x, y) - map.elev(g.px, g.py);
    return { m: Math.abs(d), up: d > 0 };
  }

  /** Climbs up from beside the tile (walked to by the skill menu), or looks out from where one is. */
  async act(what: string, x: number, y: number): Promise<void> {
    const g = this.g;
    if (what === 'lookout') return this.lookout();
    if (what === 'climb_in' || what === 'climb_out') return this.throughWindow(what === 'climb_in', x, y);
    if (what === 'climb_thru') return this.overSill(x, y);
    if (what === 'climb_slow') return this.slowly(x, y);
    const c = this.climbable(x, y);
    if (!c || g.aloft || cheb({ x, y }, g.px, g.py) > 1) return;
    const r = g.climb?.(c.m, true, { what: c.what, kind: c.kind }) ?? { ok: true, seconds: 30 };
    g.time += r.seconds;
    g.activity = 'work';
    if (r.ok) {
      g.px = x;
      g.py = y;
      g.aloft = c;
      g.say(c.kind === 'tree' ? `From up ${c.what} you see over the land about. Step off to climb down; look out to see further.` : `You stand on top of ${c.what}. Walk along it, or step off either side to climb down.`);
    }
    this.s.advance(0);
  }

  /** Ledge by ledge: a long time, and a better chance; but a hold can always give (game/practice.ts, climb). */
  private slowly(x: number, y: number): void {
    const g = this.g, f = this.faceAt(x, y);
    if (!f || this.s.people.at(x, y, null)) return;
    g.activity = 'work';
    g.say(f.up ? 'You go up it a ledge at a time, and rest on every one.' : 'You let yourself down it a ledge at a time, face to the rock.');
    const r = this.s.practice.climb(f.m, f.up, this.s.invSlow(), { slow: true });
    this.s.advance(r.seconds);
    if (this.s.state.dead || g.z !== null) return;
    if (r.ok) {
      g.px = x;
      g.py = y;
    }
    g.refresh();
    this.s.advance(0);
  }

  /** Up a building's wall and in at a window above, or out of a window and down to the ground. */
  private throughWindow(inward: boolean, x: number, y: number): void {
    const g = this.g;
    if (g.aloft || cheb({ x, y }, g.px, g.py) > 1) return;
    const w = inward ? this.windowAbove(x, y) : this.windowOut(x, y);
    if (!w || (inward && !this.outside())) return;
    const what = inward ? 'the wall to the window' : 'the wall from the window';
    const r = g.climb?.(w.m, inward, { what, kind: 'wall' }) ?? { ok: true, seconds: 30 };
    g.time += r.seconds;
    g.activity = 'work';
    if (r.ok) {
      g.setFloor(w.z);
      g.px = w.x;
      g.py = w.y;
      g.say(inward ? `You climb in at the window${g.floorWords() ? `, onto ${g.floorWords()}` : ''}.` : 'You stand on the ground below the window.');
      // In at a window of a house in a settlement: burglary, if seen (game/law/justice.ts).
      if (inward && g.hud.settlement) this.s.justice.burglary('climb in at a window');
    }
    g.refresh();
    this.s.advance(0);
  }

  /** Through a window on the floor the wanderer stands on: a moment over the sill, no climb to speak of. */
  private overSill(x: number, y: number): void {
    const g = this.g, t = this.windowThrough(x, y);
    if (!t || g.aloft || this.s.people.at(t.x, t.y, g.z)) return;
    g.time += 20;
    g.activity = 'work';
    g.px = t.x;
    g.py = t.y;
    g.say(t.inward ? 'You climb in over the sill.' : 'You climb out over the sill.');
    // In at a window of a house in a settlement: burglary, if seen (game/law/justice.ts).
    if (t.inward && g.hud.settlement) this.s.justice.burglary('climb in at a window');
    g.refresh();
    this.s.advance(0);
  }

  /** Looking out from up a tree or a wall: the country about seen far off (the travel map shows it). */
  private lookout(): void {
    const g = this.g, up = g.aloft;
    if (!up) return;
    g.time += 300;
    g.discovery.reveal(g.px, g.py, LOOKOUT_M[up.kind]);
    const c = this.s.quests.countryOf(this.s.quests.hereKey().key);
    const towns = (c?.towns ?? []).filter((t) => t.km * 1000 <= LOOKOUT_M[up.kind] * 3).slice(0, 3);
    g.say(`You look out from ${up.what} over the country about${towns.length ? `: ${towns.map((t) => `${t.name} lies ${Math.round(t.km)} km off`).join('; ')}` : ''}. The travel map shows what you have seen.`);
    this.s.advance(0);
  }
}
