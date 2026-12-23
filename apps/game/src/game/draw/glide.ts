/**
 * People and beasts shown walking from tile to tile (from play, 22 December 2026). The map slides under the wanderer
 * for the time of a step; one drawn at once on their new tile went ahead of it and drifted back, and a companion walking
 * beside the wanderer flickered at every step. Each is shown on the way from the tile they were last drawn on, over
 * the same time and by the same clock as the wanderer's own step, so that one keeping pace keeps their place.
 */

/** Tiles at most that one is shown walking; farther (time has passed, or they were set down), they are simply there. */
const MOST = 2;

interface Was {
  x: number;
  y: number;
  /** The way being shown, and when it began. */
  dx: number;
  dy: number;
  t0: number;
}

export class Glides {
  private was = new WeakMap<object, Was>();

  constructor(private readonly ms: number) {}

  /** One drawn at a tile now; `step`: when the wanderer's own step began, if one is being shown. */
  at(who: object, x: number, y: number, now: number, step: number | null): void {
    const w = this.was.get(who);
    if (!w) {
      this.was.set(who, { x, y, dx: 0, dy: 0, t0: -Infinity });
      return;
    }
    if (w.x === x && w.y === y) return;
    const dx = x - w.x, dy = y - w.y, near = Math.max(Math.abs(dx), Math.abs(dy)) <= MOST;
    this.was.set(who, { x, y, dx: near ? dx : 0, dy: near ? dy : 0, t0: step !== null && now - step < this.ms ? step : now });
  }

  /** How much of the way is left (tiles), to be taken from where they stand; [0, 0] once there. */
  left(who: object, now: number): [number, number] {
    const w = this.was.get(who);
    if (!w || (!w.dx && !w.dy)) return [0, 0];
    const k = 1 - (now - w.t0) / this.ms;
    return k <= 0 ? [0, 0] : [w.dx * Math.min(1, k), w.dy * Math.min(1, k)];
  }
}
