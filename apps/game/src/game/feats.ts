/**
 * Feats of strength and agility (from play, 4 December 2026; docs/design/combat.md, Shoving; and
 * docs/design/fieldcraft.md, Leaping):
 *
 * - **Shove:** a person or a beast beside the wanderer is shoved a tile away (Athletics, against
 *   its size and whether it is set to fight). Into open ground it staggers back; against a wall it
 *   is slammed into it; over the edge of a cliff of the land, into the open air of the deep, or into
 *   a crevasse or a pit it falls, and takes the fall (a beast thrown down into the deep is gone from
 *   the level); into deep water it goes under. A shove is a blow before the law and in a fight.
 * - **Leap:** across a gap (open air, a crevasse, a pit, water, molten lava) to firm ground two to
 *   four tiles off, in a straight line (Athletics, harder the wider the gap and the heavier the
 *   load). Fallen short, the wanderer goes into what was leapt (falls, or lands in the water).
 *
 * Part of the session (game/session.ts); the skill menu offers both (game/field/fieldcraft.ts).
 */
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { check, chanceFor, DC, type Mod } from '../actors/checks';
import { Health } from '../actors/health';
import { Needs } from '../actors/needs';
import { FieldWork } from './field/fieldwork';
import type { TileAction } from './field/fieldcraft';
import type { Foe } from './foes';
import { LEVEL_M } from './levels';
import { cap, chebXY } from '../util';

/** What lies at a tile for one thrown or leaping onto it. */
export type Beyond =
  | { kind: 'floor' }
  | { kind: 'wall'; what: string }
  | { kind: 'water' }
  | { kind: 'drop'; m: number; z: number | null; x: number; y: number }
  | { kind: 'gap'; m: number; what: string };

/** How hard a beast of a size is to shove (added to the difficulty); the huge cannot be. */
const SIZE_DC: Record<string, number> = { tiny: -15, small: -8, medium: 0, large: 15, huge: 60 };
/** How deep a crevasse and a pit are to fall into (m). */
const GAP_M: Record<string, number> = { crevasse: 12, pit: 3, pit_dug: 2.5, pit_sprung: 2.5 };
/** Seconds a shove takes, and a leap. */
const SHOVE_S = 3, LEAP_S = 4;

export class Feats extends FieldWork {
  static readonly IDS = new Set(['leap']);

  /** The open air of a level of the deep (core local/tiles.ts, U11). */
  private get air(): number {
    return GROUND_TILES.findIndex((t) => t.name === 'air');
  }

  /**
   * What is at a tile, for one coming onto it from a level (`fromZ`; the ground's level, `fromLevel`,
   * on the land): firm ground, a wall, water, a drop (to the floor or the land below: how far, and
   * where), or a crevasse or a pit.
   */
  beyond(x: number, y: number, fromZ: number | null, fromLevel: number): Beyond {
    const map = this.g.map, air = this.air;
    const on = OBJECT_TILES[map.objectAt(x, y, fromZ)];
    if (fromZ !== null) {
      const g = map.groundAt(x, y, fromZ);
      if (g === air) {
        for (let k = 1; k <= 16; k++) {
          const g2 = map.groundAt(x, y, fromZ - k);
          if (g2 && g2 !== air) return { kind: 'drop', m: k * LEVEL_M, z: fromZ - k, x, y };
        }
        return { kind: 'drop', m: 16 * LEVEL_M, z: fromZ - 16, x, y };
      }
      if (!g) return { kind: 'wall', what: 'the rock' };
      if (GROUND_TILES[g]?.water === 'deep' && !on?.name) return { kind: 'water' };
      if (map.passableAt(x, y, fromZ)) return { kind: 'floor' };
      return { kind: 'wall', what: on && on.name !== 'none' ? on.look : 'the rock' };
    }
    if (on && GAP_M[on.name] !== undefined) return { kind: 'gap', m: GAP_M[on.name], what: on.look };
    const g = GROUND_TILES[map.groundAt(x, y, null)];
    if (g?.water === 'deep' && !on?.name) return { kind: 'water' };
    const drop = (fromLevel - map.level(x, y)) * LEVEL_M;
    if (!map.passableAt(x, y, null) && !g?.water) return { kind: 'wall', what: on && on.name !== 'none' ? on.look : g?.look ?? 'the ground' };
    if (drop >= 2 * LEVEL_M) return { kind: 'drop', m: drop, z: null, x, y };
    return { kind: 'floor' };
  }

  // ---- Shoving -----------------------------------------------------------------------------------

  /** How hard a foe is to shove, and why. */
  private shoveDc(f: Foe): { dc: number; mods: Mod[] } {
    // (Against one not looking for it, a shove is easy to land; one set to fight braces for it.)
    if (f.kind === 'beast') return { dc: DC.easy - 10 + (SIZE_DC[f.a.s.size] ?? 0) + (f.a.fight ? 5 : 0), mods: [] };
    const r = f.r;
    const helpless = r.where === 'asleep' || r.plight === 'down' || r.plight === 'bound';
    return { dc: helpless ? DC.trivial - 10 : r.fight ? DC.easy : DC.trivial + 5, mods: [] };
  }

  /** The chance (0 to 100) of a shove landing. */
  shoveChance(f: Foe): number {
    const a = this.s.player;
    if (!a) return 0;
    const { dc, mods } = this.shoveDc(f);
    return Math.max(0, Math.min(100, Math.round(chanceFor(a, 'athletics', { difficulty: dc, mods }).chance)));
  }

  /** Why a foe cannot be shoved, if it cannot. */
  whyNoShove(f: Foe): string | null {
    if (f.kind === 'beast' && f.a.s.size === 'huge') return 'It is far too big to shove.';
    if (f.kind === 'beast' && f.a.alt > 0) return 'It is out of reach.';
    return null;
  }

  /** Shoves a foe beside the wanderer a tile away, and what comes of it. Returns whether time passed. */
  shove(f: Foe): boolean {
    const s = this.s, g = this.g, a = s.player;
    if (!a || s.state.dead || s.health()?.senseless()) return false;
    if (f.kind === 'person' && s.spared(f.r)) {
      g.say('You will not raise a hand to a child.');
      return false;
    }
    const at = f.kind === 'beast' ? f.a : f.r;
    const dx = Math.sign(at.x - g.px), dy = Math.sign(at.y - g.py);
    if (chebXY(at.x, at.y, g.px, g.py) !== 1) {
      g.say('You must be beside it to shove it.');
      return false;
    }
    const why = this.whyNoShove(f);
    if (why) {
      g.say(why);
      return false;
    }
    const name = s.fights.foeName(f);
    g.facing = dx > 0 ? 'e' : dx < 0 ? 'w' : dy < 0 ? 'n' : 's';
    g.time += SHOVE_S;
    g.activity = 'work';
    g.effect({ kind: 'lunge', dx, dy });
    const { dc, mods } = this.shoveDc(f);
    const r = check(a, 'athletics', { difficulty: dc, mods, now: g.time });
    if (!r.ok) {
      if (r.grade === 'fumble') {
        const n = a.get(Needs);
        if (n) n.d.fatigue = Math.min(140, n.d.fatigue + 3);
        g.say(`You throw your weight at ${name}, miss your footing, and stumble.`);
      } else g.say(r.grade === 'near' ? `You shove ${name}; ${f.kind === 'beast' ? 'it' : 'they'} rock${f.kind === 'beast' ? 's' : ''} back, but keep${f.kind === 'beast' ? 's' : ''} ${f.kind === 'beast' ? 'its' : 'their'} feet.` : `You shove at ${name}, but cannot move ${f.kind === 'beast' ? 'it' : 'them'}.`);
      this.provoke(f);
      s.practice.flush();
      g.refresh();
      return true;
    }
    const tx = at.x + dx, ty = at.y + dy;
    const z = f.kind === 'person' ? f.r.z : g.z;
    const b = this.beyond(tx, ty, z, z === null ? g.map.level(at.x, at.y) : z);
    const occupied = b.kind === 'floor' && (!!s.people.at(tx, ty, z) || !!s.fauna.at(tx, ty) || (tx === g.px && ty === g.py));
    const health = f.kind === 'beast' ? s.fauna.healthOf(f.a, g.time) : f.r.actor.get(Health);
    if (b.kind === 'floor' && !occupied) {
      this.moveFoe(f, tx, ty, z);
      g.say(`You shove ${name} back, and ${f.kind === 'beast' ? 'it staggers' : 'they stagger'}.`);
    } else if (b.kind === 'wall' || occupied) {
      health?.hurt({ kind: 'bruise', sev: 2 + Math.floor(g.dice.random() * 3), cause: 'being shoved into a wall', region: 'torso' });
      g.say(`You slam ${name} into ${occupied ? 'whoever is behind' : b.kind === 'wall' ? b.what : 'the wall'}.`);
    } else if (b.kind === 'water') {
      this.moveFoe(f, tx, ty, z);
      g.say(`You shove ${name} into the deep water.`);
    } else if (b.kind === 'drop' || b.kind === 'gap') {
      // Over the edge: the fall.
      const m = b.m;
      health?.fall(m, `being shoved ${b.kind === 'gap' ? `into ${b.what}` : `over a drop of ${m} m`}`, g.time);
      const dead = !!health?.dead;
      if (b.kind === 'drop' && b.z !== null && b.z !== z) {
        // Down to another level of the deep: out of sight below.
        if (f.kind === 'beast') {
          s.fauna.remove(f.a, true);
          g.say(`You shove ${name} over the edge. It falls ${m} m into the dark below${dead ? ', and lies still' : ''}.`);
        } else {
          s.people.shoved(f.r, { x: tx, y: ty, z: b.z });
          g.say(`You shove ${name} over the edge. ${cap(f.kind === 'person' ? 'they fall' : 'it falls')} ${m} m to the floor below${dead ? ', and lie still' : ''}.`);
          if (dead) s.justice.personDied(f.r, `${cap(name)} is dead.`);
        }
      } else if (b.kind === 'gap') {
        if (f.kind === 'beast') {
          s.fauna.remove(f.a, true);
          g.say(`You shove ${name} into ${b.what}. It falls out of sight.`);
        } else {
          f.r.plight = 'down';
          g.say(`You shove ${name} into ${b.what}; ${dead ? 'they do not come up again' : 'they fall, and crawl out battered'}.`);
          if (dead) s.justice.personDied(f.r, `${cap(name)} is dead.`);
        }
      } else {
        // Over a cliff of the land: to its foot.
        this.moveFoe(f, tx, ty, null);
        g.say(`You shove ${name} over the edge of the cliff. ${f.kind === 'beast' ? 'It falls' : 'They fall'} ${m} m${dead ? ', and lie still' : ''}.`);
        if (dead) {
          if (f.kind === 'beast') s.fights.carcass(f.a.s, tx, ty, null, f.a);
          else s.justice.personDied(f.r, `${cap(name)} is dead.`);
        }
      }
    }
    // (A shove is an attack, after it lands: the law, and the fight; not on one gone below or dead.)
    const gone = f.kind === 'beast' ? !s.fauna.at(f.a.x, f.a.y) : f.r.z !== z;
    if (!gone && !health?.dead) this.provoke(f);
    else if (f.kind === 'person') s.justice.struckPerson(f.r);
    s.practice.flush();
    g.updateHud();
    g.refresh();
    return true;
  }

  /** A foe moved by a shove. */
  private moveFoe(f: Foe, x: number, y: number, z: number | null): void {
    if (f.kind === 'beast') this.s.fauna.shoved(f.a, x, y);
    else this.s.people.shoved(f.r, { x, y, z });
  }

  /** A shove is an attack: the law, and the fight. */
  private provoke(f: Foe): void {
    const s = this.s, g = this.g;
    if (f.kind === 'person') {
      s.justice.struckPerson(f.r);
      if (!f.r.actor.get(Health)?.dead) s.strife.provoke(f.r, g, false);
    } else s.fauna.provoke(f.a, g);
  }

  // ---- Leaping -----------------------------------------------------------------------------------

  /** A leap from where the wanderer stands to a tile: the gap's tiles and its width, or why not. Null if it is no leap. */
  leapTo(x: number, y: number): { gap: number; over: string; why: string | null } | null {
    const g = this.g, dx = x - g.px, dy = y - g.py, n = Math.max(Math.abs(dx), Math.abs(dy));
    if (n < 2 || n > 4 || (dx !== 0 && dy !== 0 && Math.abs(dx) !== Math.abs(dy))) return null;
    const sx = Math.sign(dx), sy = Math.sign(dy), z = g.z, lv = g.level;
    let gap = 0, over = '';
    for (let i = 1; i < n; i++) {
      const b = this.beyond(g.px + sx * i, g.py + sy * i, z, lv);
      if (b.kind === 'wall') return null;
      if (b.kind !== 'floor') {
        gap++;
        over ||= b.kind === 'water' ? 'the water' : b.kind === 'gap' ? b.what : z !== null ? 'the drop' : 'the gap';
      }
      const gd = GROUND_TILES[g.map.groundAt(g.px + sx * i, g.py + sy * i, z)];
      if (b.kind === 'floor' && gd?.name === 'lava') {
        gap++;
        over ||= 'the molten lava';
      }
    }
    if (!gap) return null;
    const land = this.beyond(x, y, z, lv);
    if (land.kind !== 'floor') return null;
    // (No leaping up onto ground higher than a step.)
    if (z === null && g.map.level(x, y) > lv + 1) return null;
    const who = this.s.people.at(x, y, z) ?? this.s.fauna.at(x, y);
    return { gap: n - 1, over, why: who ? 'Someone is standing there.' : null };
  }

  /** How hard a leap over so many tiles is, with the load carried. */
  private leapDc(tiles: number): { dc: number; mods: Mod[] } {
    const load = this.s.invSlow();
    return { dc: DC.trivial - 25 + tiles * 15, mods: load > 1.02 ? [{ why: 'your load', value: -Math.round((load - 1) * 40) }] : [] };
  }

  leapChance(tiles: number): number {
    const a = this.s.player;
    if (!a) return 0;
    const { dc, mods } = this.leapDc(tiles);
    return Math.max(0, Math.min(100, Math.round(chanceFor(a, 'athletics', { difficulty: dc, mods }).chance)));
  }

  actions(x: number, y: number): TileAction[] {
    if (this.s.state.mode !== 'local' || this.g.aloft) return [];
    const l = this.leapTo(x, y);
    if (!l) return [];
    return [{ id: 'leap', label: `Leap across ${l.over}, ${(l.gap * 1.5).toFixed(1)} m (Athletics: ${this.leapChance(l.gap)} in 100)`, why: l.why }];
  }

  async act(what: string, x: number, y: number): Promise<void> {
    if (what === 'leap') this.leap(x, y);
  }

  /** Leaps to a tile across a gap; fallen short, into it. */
  leap(x: number, y: number): boolean {
    const s = this.s, g = this.g, a = s.player;
    const l = this.leapTo(x, y);
    if (!a || !l || s.state.dead) return false;
    if (l.why) {
      g.say(l.why);
      return false;
    }
    const { dc, mods } = this.leapDc(l.gap);
    const r = check(a, 'athletics', { difficulty: dc, mods, now: g.time });
    g.time += LEAP_S;
    g.activity = 'work';
    const sx = Math.sign(x - g.px), sy = Math.sign(y - g.py);
    g.facing = sx > 0 ? 'e' : sx < 0 ? 'w' : sy < 0 ? 'n' : 's';
    const n = a.get(Needs);
    if (n) n.d.fatigue = Math.min(140, n.d.fatigue + (r.grade === 'near' ? 3 : 1));
    if (r.ok || r.grade === 'near') {
      g.px = x;
      g.py = y;
      g.steps++;
      g.say(r.grade === 'near' ? `You leap across ${l.over} and land hard on the far side, catching yourself.` : `You leap across ${l.over}.`);
    } else if (r.grade === 'fail') {
      g.say(`You run at ${l.over}, and pull up at the edge: you do not trust the leap.`);
    } else {
      // Fallen short: into the first tile of the gap from the far side.
      let fx = x - sx, fy = y - sy;
      while ((fx !== g.px || fy !== g.py) && this.beyond(fx, fy, g.z, g.level).kind === 'floor') {
        fx -= sx;
        fy -= sy;
      }
      const b = this.beyond(fx, fy, g.z, g.level);
      const h = s.health();
      if (b.kind === 'water') {
        g.px = fx;
        g.py = fy;
        g.say(`You leap, fall short, and go into ${l.over}.`);
      } else if (b.kind === 'drop') {
        h?.fall(b.m, `falling short of a leap, ${b.m} m`, g.time);
        g.say(`You leap, fall short, and fall ${b.m} m.`);
        if (b.z !== null && b.z !== g.z) g.setFloor(b.z);
        g.px = fx;
        g.py = fy;
      } else if (b.kind === 'gap') {
        // (Falling short, one catches at the lip on the way down: half the depth.)
        h?.fall(b.m / 2, `falling into ${b.what}`, g.time);
        g.say(`You leap, fall short into ${b.what}, catch at its side, and drag yourself out again on the near side, battered.`);
      } else g.say('You leap, and stumble back onto the near side.');
    }
    s.practice.flush();
    g.updateHud();
    g.refresh();
    return true;
  }
}
