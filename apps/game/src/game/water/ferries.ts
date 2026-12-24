/**
 * Ferries over the rivers (docs/design/water.md, W3; core local/crossings.ts): a landing of planks
 * on each bank, the ferry boat moored by one, and a bell on a post on the shore to call the
 * ferryman. Ringing it (beside it, by day) brings the ferry over for the fare; the wanderer is set
 * down on the far landing, the wait and the crossing gone by. On the travel map, a step that crosses
 * by a ferry pays the same fare, or (with no coin) works the ferryman's rope for the passage.
 *
 * Proposed numbers, to tune in play.
 */
import type { RouteStep } from '../../worker/protocol';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { TILE_M } from '@worldforge/core/local/chunk';
import type { TileAction } from '../field/fieldcraft';
import { FieldWork } from '../field/fieldwork';
import { cheb } from '../../util';
import { moneyWords } from '../quests/words';

/** The fare (copper), the hours the ferry crosses (from dawn to dusk), and its pace across (m a minute). */
export const FERRY_FARE = 3, FERRY_FROM_H = 5, FERRY_TO_H = 21, FERRY_M_PER_MIN = 40;
/** Farthest the far landing is looked for across the water (tiles: the widest ferry's river and more). */
const ACROSS_TILES = 240;

export class Ferries extends FieldWork {
  static readonly IDS = new Set(['ferry:ring']);

  /** Whether the ferry crosses at this hour. */
  private running(): boolean {
    const h = (this.g.time % 86400) / 3600;
    return h >= FERRY_FROM_H && h < FERRY_TO_H;
  }

  actions(x: number, y: number): TileAction[] {
    const g = this.g;
    if (this.s.state.mode !== 'local' || g.z !== null || cheb({ x, y }, g.px, g.py) > 1 || this.objName(x, y) !== 'ferry_bell' || this.s.hamlet.at(x, y)) return [];
    return [{ id: 'ferry:ring', label: `Ring the bell for the ferry (${moneyWords(FERRY_FARE)})` }];
  }

  async act(id: string, x: number, y: number): Promise<void> {
    if (id !== 'ferry:ring') return;
    const why = await this.ring(x, y);
    if (why) this.g.say(why);
  }

  /** Rings the bell at (x, y): the crossing made, or why not. */
  async ring(x: number, y: number): Promise<string | null> {
    const g = this.g, inv = this.inv;
    if (!this.running()) {
      g.time += 120;
      return 'You ring the bell, and ring again: no one answers at this hour. The ferry crosses from dawn until dusk.';
    }
    if (!inv || inv.money() < FERRY_FARE) return `The ferry's fare is ${moneyWords(FERRY_FARE)}, and you have not got it.`;
    const far = await this.farLanding(x, y);
    if (!far) return 'You ring the bell, but no ferry answers it: across the water there is no landing to be made out.';
    inv.pay(FERRY_FARE);
    const metres = Math.hypot(far.x - g.px, far.y - g.py) * TILE_M;
    const waitMin = 5 + Math.floor(g.dice.random() * 20), rideMin = Math.max(3, Math.round(metres / FERRY_M_PER_MIN));
    g.time += (waitMin + rideMin) * 60;
    g.px = far.x;
    g.py = far.y;
    g.say(`You ring the bell. After ${waitMin} minutes the ferry comes over; you pay the ferryman ${moneyWords(FERRY_FARE)}, and ${rideMin} minutes later he sets you down on the far landing.`);
    this.s.player?.changed();
    g.refresh();
    this.s.advance(0);
    return null;
  }

  /**
   * The far landing of the ferry whose bell is at (x, y): the near landing's planks lie between the
   * bell and the water, so the way across runs from the bell through them; beyond the water, the
   * first planks (or else dry ground) met that way.
   */
  private async farLanding(bx: number, by: number): Promise<{ x: number; y: number } | null> {
    const g = this.g, map = this.s.map;
    let sx = 0, sy = 0, n = 0;
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
      if (this.ground(bx + dx, by + dy) === 'planks') {
        sx += dx;
        sy += dy;
        n++;
      }
    }
    if (!n) return null;
    const l = Math.hypot(sx / n, sy / n);
    if (l < 0.5) return null;
    const ux = sx / n / l, uy = sy / n / l;
    // The map across the water, made if it is not yet.
    const ex = Math.round(bx + ux * ACROSS_TILES), ey = Math.round(by + uy * ACROSS_TILES);
    map.want(Math.min(bx, ex) - 4, Math.min(by, ey) - 4, Math.max(bx, ex) + 4, Math.max(by, ey) + 4);
    for (let i = 0; i < 100 && !map.loaded(ex, ey); i++) await new Promise((res) => setTimeout(res, 100));
    let water = 0;
    for (let t = 1; t <= ACROSS_TILES; t++) {
      const x = Math.round(bx + ux * t), y = Math.round(by + uy * t);
      if (!map.loaded(x, y)) return null;
      const name = this.ground(x, y), wet = !!GROUND_TILES[g.map.groundAt(x, y, null)]?.water;
      if (wet) {
        water++;
        continue;
      }
      if (water < 3) continue;
      // Across: walk on to the landing's last planks, or stand on the first dry ground.
      if (name !== 'planks') return g.map.passable(x, y) ? { x, y } : null;
      let fx = x, fy = y;
      for (let k = 1; k < 8; k++) {
        const nx = Math.round(bx + ux * (t + k)), ny = Math.round(by + uy * (t + k));
        if (this.ground(nx, ny) !== 'planks') break;
        fx = nx;
        fy = ny;
      }
      return g.map.passable(fx, fy) ? { x: fx, y: fy } : null;
    }
    return null;
  }

  private ground(x: number, y: number): string {
    return GROUND_TILES[this.g.map.groundAt(x, y, null)]?.name ?? '';
  }

  /** A step of the travel map over a river by a ferry: the fare paid, or the passage worked. */
  travelStep(st: RouteStep): void {
    if (st.crossing !== 'ferry') return;
    const inv = this.inv;
    if (inv && inv.pay(FERRY_FARE)) {
      this.s.player?.changed();
      this.g.say(`You cross the river by a ferry, for ${moneyWords(FERRY_FARE)}.`);
    } else {
      this.g.time += 30 * 60;
      this.g.say('You cross the river by a ferry; having no coin for the fare, you work your passage on the ferryman\'s rope.');
    }
  }
}
