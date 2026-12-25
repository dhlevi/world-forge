/**
 * The ground underfoot (docs/design/survival.md, The ground and Frozen water; backlog W1 and W3):
 * how deep snow and wet ground slow going, the puddles, mud and ice the weather leaves (game/weather/wet.ts),
 * slipping on ice, and thin ice giving way. Reached through the session (`session.footing`); the
 * game's step hooks are wired to it in the session's constructor.
 */
import { ICE_SAFE, iceOn, wetAt, type GroundWet, type Wet } from '../weather/wet';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { check, DC } from '../../actors/checks';
import type { PlaySession } from '../session';

/** How long a hole broken in the ice stays open (game seconds). */
const HOLE_S = 12 * 3600;

export class Footing {
  constructor(private readonly s: PlaySession) {}

  /** When each kind of footing was last told (game time), so the log is not filled with it. */
  private footSaid = new Map<string, number>();

  /** Holes broken in the ice (tile, game time): open water until they freeze again. Not saved. */
  private holes = new Map<string, number>();

  /**
   * Puddles drunk dry (tile, the water standing in the hollows then): mud until more rain fills the
   * hollows again, or the ground dries. Not saved.
   */
  private drunk = new Map<string, number>();

  /** A puddle drunk dry: it is mud now. */
  drinkPuddle(x: number, y: number): void {
    this.drunk.set(`${x},${y}`, this.s.skyNow.pool);
  }

  /** How the ground slows going: deep snow, and a little for wet ground everywhere (the mud underfoot is game/weather/wet.ts, by the tile). */
  groundSlow(): number {
    const s = this.s.skyNow;
    return 1 + Math.min(1.2, Math.max(0, s.snowCm - 5) / 40) + s.mud * 0.08;
  }

  /** What the weather has left on the ground out of doors (none below the land). */
  wetNow(): GroundWet | null {
    const s = this.s.skyNow;
    return this.s.belowLand() ? null : { pool: s.pool, mud: s.mud, frozen: s.frozen, snowCm: s.snowCm, iceCm: s.iceCm };
  }

  /** The ice on a tile of water (cm), out of doors: by the weather and the water (game/weather/wet.ts), none where it was broken lately. */
  iceTile(x: number, y: number): number {
    const w = this.wetNow();
    if (!w || w.iceCm <= 0) return 0;
    const broken = this.holes.get(`${x},${y}`);
    if (broken !== undefined && this.s.game.time - broken < HOLE_S) return 0;
    const gd = GROUND_TILES[this.s.game.map.groundAt(x, y, null)];
    return gd?.water ? iceOn(gd.name, this.s.game.map.elev(x, y), x, y, w.iceCm) : 0;
  }

  /**
   * Stepping onto ice (backlog W3): it may be slippery (as a frozen puddle), and thin ice may give
   * way, the more likely the thinner it is and the heavier the wanderer goes. Through it, the water
   * soaks them; deep, they are swimming in it, and the hole stays open a while.
   */
  onIce(x: number, y: number, cm: number, running: boolean): boolean {
    const game = this.s.game;
    if (cm < ICE_SAFE) {
      const load = this.s.invSlow();
      const p = ((ICE_SAFE - cm) / ICE_SAFE) * 0.12 * load * (running ? 1.5 : 1) * (game.sneaking ? 0.6 : 1);
      if (game.dice.random() < p) {
        this.holes.set(`${x},${y}`, game.time);
        const n = this.s.needs();
        const deep = GROUND_TILES[game.map.ground(x, y)]?.water === 'deep';
        if (n) n.d.wet = deep ? 100 : Math.max(n.d.wet ?? 0, 45);
        game.say(deep ? 'The ice gives way beneath you, and you plunge into the freezing water!' : 'The ice cracks and gives way, and you go through into the icy shallows.');
        game.stopRun = true;
        return true;
      }
      if (cm < 6) this.said('thin-ice', 'The ice creaks under your weight.');
    }
    this.step('puddle_ice', running);
    return false;
  }

  /** Says something at most once in ten minutes of game time. */
  private said(k: string, text: string): void {
    const last = this.footSaid.get(k) ?? -Infinity;
    if (this.s.game.time - last < 600) return;
    this.footSaid.set(k, this.s.game.time);
    this.s.game.say(text);
  }

  /** The puddle, ice or mud on a tile of the ground, if any. */
  wetTile(x: number, y: number): Wet | null {
    const w = this.wetNow();
    if (!w || this.s.game.z !== null) return null;
    const gd = GROUND_TILES[this.s.game.map.groundAt(x, y, null)];
    const wet = gd && !gd.water && gd.pass ? wetAt(gd.name, x, y, w) : null;
    // A puddle drunk dry is mud, until more rain falls (or it has all dried up).
    const k = `${x},${y}`, was = this.drunk.get(k);
    if (was !== undefined) {
      if (w.pool <= 0 || w.pool > was + 0.1) this.drunk.delete(k);
      else if (wet === 'puddle') return 'mud_patch';
    }
    return wet;
  }

  /**
   * Stepping onto a puddle, ice or mud (backlog W1): mud and water splash and soil the wanderer (and
   * are said, now and then); on ice, an Acrobatics check against slipping, harder running, laden,
   * hurt or in the dark; a fall bruises and costs a few seconds.
   */
  step(wet: Wet, running: boolean): void {
    const game = this.s.game, a = this.s.player, n = this.s.needs();
    const said = (k: string, text: string) => this.said(k, text);
    if (wet === 'mud_patch') {
      n?.soil(0.6);
      said('mud', 'The mud sucks at your feet.');
    } else if (wet === 'puddle') {
      n?.soil(0.3);
      said('puddle', running ? 'You splash through a puddle.' : 'You step through a puddle.');
    } else if (a) {
      const h = this.s.health();
      const risk = (running ? 15 : 0) + (game.sneaking ? -5 : 0) + Math.round(Math.max(0, this.s.invSlow() - 1) * 20) + Math.round((1 - (h?.capacities().moving ?? 1)) * 30) + (game.ambient.light < 0.15 && !this.s.heldLight() ? 5 : 0);
      // Most steps on ice are taken safely; now and then a foot goes (more often running).
      if (game.dice.random() > (running ? 0.5 : 0.25)) return said('ice-ok', 'Ice underfoot: you go carefully.');
      const r = check(a, 'acrobatics', { difficulty: DC.trivial + risk, now: game.time });
      if (r.grade === 'fail' && game.dice.random() < 0.6) return said('ice', 'Your feet slide on the ice, but you keep them.');
      if (r.grade !== 'fail' && r.grade !== 'fumble') return said('ice-ok', 'Ice underfoot: you go carefully.');
      game.say(r.grade === 'fumble' ? 'Your feet fly out from under you on the ice, and you come down hard.' : 'You slip on the ice and fall.');
      h?.fall(r.grade === 'fumble' ? 1.2 : 0.6, 'a fall on the ice', game.time);
      game.time += r.grade === 'fumble' ? 20 : 8;
      game.stopRun = true;
    }
  }
}
