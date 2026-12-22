/**
 * Digging and water (docs/design/weather-and-world.md, X5d): shafts sunk from anywhere, tunnels,
 * pit props, ditches, draining and dams. What is dug is kept with the map's changes and saved (the
 * ground of the levels below: game/map.ts `setFloorGroundKept`).
 *
 * - **A shaft** (decided with the user, 17 December 2026: anywhere): sunk where the wanderer stands,
 *   on the land or on a floor below it, down a level: through earth with a spade, a shovel or a pick
 *   (six hours, propped with four poles, or it falls in), through rock with a pick (sixteen hours),
 *   the quicker for the skilled (Mining). Where a cave, a mine, a cellar or the deep lies below, it
 *   breaks into it; else a chamber is dug at its foot, rock all about. A ladder down it.
 * - **A tunnel:** on a level below, through the rock beside (a pick, three hours) or the earth near
 *   the surface (a spade will do, an hour and a half: unpropped, a fall of earth one time in four
 *   behind no prop within three paces). A pit prop set with a pole.
 * - **A ditch** dug in soft ground (an hour, a spade or shovel): where a ditch of four or more runs
 *   from a small pool or marsh (eighty tiles or fewer, not a river or the sea) to ground lower than it,
 *   the pool drains away and leaves mud.
 * - **A dam** across a shallow stream (four hours, Masonry; eight stones and two logs or poles): the
 *   water rises behind it over the low banks upstream, and the stream below runs shallow; walked along.
 *   A flood breaks it (game/weather/hazards.ts), and the water goes back.
 *
 * Proposed numbers, to tune in play.
 */
import { G, GROUND_TILES, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { CHUNK } from '@worldforge/core/local/chunk';
import { check, DC } from '../../actors/checks';
import { Skills } from '../../actors/components/index';
import { Health } from '../../actors/health';
import type { TileAction } from '../field/fieldcraft';
import { FieldWork } from '../field/fieldwork';
import { chebXY } from '../../util';

/** Hours to sink a shaft a level (earth, rock), to tunnel a tile (rock, earth), to dig a ditch, to build a dam; poles to prop a shaft in earth. */
export const SHAFT_H = { earth: 6, rock: 16 }, TUNNEL_H = { rock: 3, earth: 1.5 }, DITCH_H = 1, DAM_H = 4, SHAFT_POLES = 4;
/** An unpropped tunnel in earth falls in so often; a prop within so many paces holds it. */
export const EARTH_FALL = 0.25, PROP_REACH = 3;
/** A pool drained by a ditch: at most so many tiles; a ditch run at least so long. */
export const POOL_MOST = 80, DITCH_RUN = 4;
/** A dam's reach (tiles), upstream and down. */
export const DAM_REACH = 12;

const ROCKY = /^(rock|scree|sandstone|lava_rock|lava_crust|cave_floor|salt|flagstones|cobbles)$/;
const SOFT = /^(grass|grass_lush|grass_dry|forest_floor|needle_floor|moss|jungle_floor|tundra|dirt|dry_earth|mud|field|garden_bed|lawn|sand|desert_sand|gravel|volcanic_soil|burnt_ground|yard|spoil|ash)$/;
const WALLS = new Set(['rock_wall', 'earth_wall']);

interface Dam {
  x: number;
  y: number;
  at: number;
  /** The ground it changed, and what it was. */
  changed: [number, number, number][];
}

export interface DiggingData {
  dams: Dam[];
}

export class Digging extends FieldWork {
  static readonly IDS = new Set(['dig:shaft', 'dig:tunnel', 'dig:prop', 'dig:ditch', 'dig:dam']);
  private dams: Dam[] = [];

  private groundName(x: number, y: number, z: number | null): string {
    return GROUND_TILES[this.g.map.groundAt(x, y, z)]?.name ?? '';
  }

  private objAt(x: number, y: number, z: number | null): string {
    return OBJECT_TILES[this.g.map.objectAt(x, y, z)]?.name ?? 'none';
  }

  /** The digging tool carried: a pick (anything), or a spade or shovel (earth only). */
  private tool(): { pick: boolean; spade: boolean } {
    return { pick: this.count('pick') > 0, spade: this.count('spade') + this.count('shovel') + this.count('wooden_spade') > 0 };
  }

  /** How long a job of so many hours takes this one (Mining shortens it, to two thirds). */
  private hours(h: number): number {
    const sk = this.s.player?.get(Skills)?.effective('mining') ?? 0;
    return h * Math.max(0.66, 1.25 - sk / 120);
  }

  /** The level below the wanderer's (the land's level, or the floor they stand on). */
  private below(): number {
    const g = this.g;
    return (g.z ?? g.map.level(g.px, g.py)) - 1;
  }

  /** Whether the ground at a level is earth (just below soft land) rather than rock. */
  private earthAt(x: number, y: number, z: number | null): boolean {
    const g = this.g;
    if (z === null) return SOFT.test(this.groundName(x, y, null));
    return z >= g.map.level(x, y) - 1 && SOFT.test(this.groundName(x, y, null));
  }

  actions(x: number, y: number): TileAction[] {
    const g = this.g, out: TileAction[] = [];
    if (this.s.state.mode !== 'local' || !g.map.loaded(x, y)) return out;
    const here = x === g.px && y === g.py, near = chebXY(x, y, g.px, g.py) <= 1;
    if (!near) return out;
    const t = this.tool(), z = g.z;
    // A shaft, where the wanderer stands.
    if (here && this.objAt(x, y, z) === 'none') {
      const gd = this.groundName(x, y, z), earth = this.earthAt(x, y, z);
      const diggable = earth || ROCKY.test(gd) || (z !== null && gd === 'cave_floor');
      if (diggable && !/^floor_|^planks$|^bridge/.test(gd)) {
        const h = Math.round(this.hours(earth ? SHAFT_H.earth : SHAFT_H.rock));
        out.push({
          id: 'dig:shaft',
          label: `Sink a shaft down from here (Mining, about ${h} hours${earth ? `, propped with ${SHAFT_POLES} poles` : ''})`,
          why: !t.pick && !(earth && t.spade) ? (earth ? 'You need a spade, a shovel or a pick to dig.' : 'You need a pick to cut down through rock.') : earth && this.count('pole') < SHAFT_POLES ? `You need ${SHAFT_POLES} poles to prop the shaft, or it will fall in.` : null,
        });
      }
    }
    // A tunnel, and a prop, below the land.
    if (z !== null && !here) {
      const wall = !g.map.hasFloor(x, y, z) || WALLS.has(this.objAt(x, y, z));
      if (wall && (x === g.px || y === g.py)) {
        const earth = this.earthAt(x, y, z);
        out.push({ id: 'dig:tunnel', label: `Dig a way through the ${earth ? 'earth' : 'rock'} (Mining, about ${Math.round(this.hours(earth ? TUNNEL_H.earth : TUNNEL_H.rock) * 10) / 10} hours)`, why: !t.pick && !(earth && t.spade) ? (earth ? 'You need a spade, a shovel or a pick.' : 'You need a pick to cut the rock.') : null });
      }
    }
    if (z !== null && g.map.hasFloor(x, y, z) && this.objAt(x, y, z) === 'none' && g.map.passable(x, y)) out.push({ id: 'dig:prop', label: 'Set a pit prop here (a pole)', why: this.count('pole') ? null : 'You need a pole to make a prop.' });
    // A ditch and a dam, on the land.
    if (z === null && !here) {
      const gd = this.groundName(x, y, null);
      if (SOFT.test(gd) && this.objAt(x, y, null) === 'none') out.push({ id: 'dig:ditch', label: `Dig a ditch (an hour)`, why: t.spade || t.pick ? null : 'You need a spade, a shovel or a pick.' });
      if ((gd === 'river' || gd === 'water_shallow') && this.objAt(x, y, null) === 'none' && this.flowing(x, y)) {
        const stones = this.count('stone'), timber = this.count('log') + this.count('pole');
        out.push({ id: 'dig:dam', label: 'Build a dam across the stream (Masonry, four hours: eight stones, two logs or poles)', why: stones < 8 || timber < 2 ? `You need eight stones and two logs or poles (you have ${stones} and ${timber}).` : null });
      }
    }
    return out;
  }

  /** Whether a shallow water tile is part of a stream (river ground near), not a still pool. */
  private flowing(x: number, y: number): boolean {
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (/^river/.test(this.groundName(x + dx, y + dy, null))) return true;
    return false;
  }

  async act(id: string, x: number, y: number): Promise<void> {
    const g = this.g, a = this.s.player;
    if (!a) return;
    const why = this.actions(x, y).find((t) => t.id === id)?.why;
    if (why) return void this.s.say(why);
    if (id === 'dig:prop') {
      this.use('pole', 1);
      g.map.setObjectAt(x, y, g.z, O('support'));
      g.refresh();
      return void this.s.say('You wedge a pole between floor and roof: a pit prop.');
    }
    if (id === 'dig:shaft') return this.shaft();
    if (id === 'dig:tunnel') return this.tunnel(x, y);
    if (id === 'dig:ditch') return this.ditch(x, y);
    if (id === 'dig:dam') return this.dam(x, y);
  }

  /** Lays out a tile dug on a level below: its floor, the rock walls about it where there is no floor. */
  private open(x: number, y: number, z: number): void {
    const g = this.g, floor = G('cave_floor'), wall = O('rock_wall');
    g.map.setFloorGroundKept(x, y, z, floor);
    g.map.setObjectAt(x, y, z, 0);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || g.map.hasFloor(x + dx, y + dy, z)) continue;
      g.map.setFloorGroundKept(x + dx, y + dy, z, floor);
      g.map.setObjectAt(x + dx, y + dy, z, wall);
    }
  }

  private async shaft(): Promise<void> {
    const g = this.g, [x, y, z] = [g.px, g.py, g.z];
    const earth = this.earthAt(x, y, z);
    if (!(await this.spend(this.hours(earth ? SHAFT_H.earth : SHAFT_H.rock) * 3600, 'Sinking a shaft', `shaft:${x},${y},${z}`))) return;
    if (earth) this.use('pole', SHAFT_POLES);
    const below = this.below();
    const into = g.map.hasFloor(x, y, below) && !WALLS.has(this.objAt(x, y, below));
    let text: string;
    if (into) {
      // Breaking into what lies below: a cave, a mine, a cellar, the deep.
      g.map.setObjectAt(x, y, below, O('ladder_up'));
      text = 'The last of the floor gives way under your blows, and drops into the dark below: you have broken through into a place beneath. You let a ladder down.';
    } else {
      this.open(x, y, below);
      g.map.setObjectAt(x, y, below, O('ladder_up'));
      text = `You dig down ${earth ? 'through the earth, propping the sides as you go,' : 'through the rock, a hand-span at a time,'} until the shaft stands a man's height and more deep, a small chamber at its foot. You fix a ladder in it.`;
    }
    g.map.setObjectAt(x, y, z, O('ladder_down'));
    this.s.player?.get(Skills)?.practise('mining', 2, g.time);
    g.refresh();
    this.s.say(text);
  }

  private async tunnel(x: number, y: number): Promise<void> {
    const g = this.g, z = g.z!;
    const earth = this.earthAt(x, y, z);
    if (!(await this.spend(this.hours(earth ? TUNNEL_H.earth : TUNNEL_H.rock) * 3600, 'Tunnelling', `tunnel:${x},${y},${z}`))) return;
    this.open(x, y, z);
    // Loose earth unpropped may fall in.
    if (earth) {
      let propped = false;
      for (let dy = -PROP_REACH; dy <= PROP_REACH && !propped; dy++) for (let dx = -PROP_REACH; dx <= PROP_REACH; dx++) if (this.objAt(x + dx, y + dy, z) === 'support') propped = true;
      if (!propped && g.dice.random() < EARTH_FALL) {
        g.map.setObjectAt(x, y, z, O('rockfall'));
        this.s.player?.get(Health)?.hurt({ kind: 'bruise', sev: 2, cause: 'a fall of earth', now: g.time });
        g.refresh();
        return void g.say('The loose earth of the roof comes down with a soft roar, filling what you dug and bruising you. A prop would have held it.', undefined, 'hurt');
      }
    }
    this.s.player?.get(Skills)?.practise('mining', 1, g.time);
    g.refresh();
    this.s.say(earth ? 'You dig a way through the earth.' : 'You cut a way through the rock, chip by chip.');
  }

  private async ditch(x: number, y: number): Promise<void> {
    const g = this.g;
    if (!(await this.spend(DITCH_H * 3600, 'Digging a ditch', `ditch:${x},${y}`))) return;
    g.map.setGroundKept(x, y, G('ditch'));
    g.refresh();
    const drained = this.drain(x, y);
    this.s.say(drained ? `You dig the ditch through, and the pool beyond it drains away down it, leaving ${drained} paces of mud.` : 'You dig a length of ditch.');
  }

  /** A ditch run from a small still pool to lower ground drains it: returns the tiles drained. */
  drain(x: number, y: number): number {
    const g = this.g;
    // The ditch run through this tile.
    const run: [number, number][] = [], seen = new Set<string>();
    const stack: [number, number][] = [[x, y]];
    while (stack.length && run.length < 200) {
      const [cx, cy] = stack.pop()!, k = `${cx},${cy}`;
      if (seen.has(k) || this.groundName(cx, cy, null) !== 'ditch') continue;
      seen.add(k);
      run.push([cx, cy]);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) stack.push([cx + dx, cy + dy]);
    }
    if (run.length < DITCH_RUN) return 0;
    const lowest = Math.min(...run.map(([rx, ry]) => g.map.elev(rx, ry)));
    // Pools beside the run.
    for (const [rx, ry] of run) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const px = rx + dx, py = ry + dy, gd = this.groundName(px, py, null);
      if (gd !== 'water_shallow' && gd !== 'marsh') continue;
      const pool = this.pool(px, py);
      if (!pool) continue;
      const top = Math.min(...pool.map(([qx, qy]) => g.map.elev(qx, qy)));
      if (lowest >= top) continue;
      for (const [qx, qy] of pool) g.map.setGroundKept(qx, qy, G('mud'));
      g.refresh();
      return pool.length;
    }
    return 0;
  }

  /** A small still pool (shallow water and marsh, no river, deep water or sea), or null. */
  private pool(x: number, y: number): [number, number][] | null {
    const out: [number, number][] = [], seen = new Set<string>(), stack: [number, number][] = [[x, y]];
    while (stack.length) {
      const [cx, cy] = stack.pop()!, k = `${cx},${cy}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const gd = this.groundName(cx, cy, null);
      if (/^river|water_deep/.test(gd) || (gd === 'water_shallow' && this.g.map.waterAt(cx, cy) === 'salt')) return null;
      if (gd !== 'water_shallow' && gd !== 'marsh') continue;
      out.push([cx, cy]);
      if (out.length > POOL_MOST) return null;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) stack.push([cx + dx, cy + dy]);
    }
    return out;
  }

  private async dam(x: number, y: number): Promise<void> {
    const g = this.g, a = this.s.player!;
    if (!(await this.spend(DAM_H * 3600, 'Building a dam', `dam:${x},${y}`))) return;
    const r = check(a, 'masonry', { difficulty: DC.easy, now: g.time });
    this.use('stone', 8);
    for (let i = 0; i < 2; i++) this.use(this.count('log') ? 'log' : 'pole', 1);
    if (!r.ok && r.grade === 'fumble') return void this.s.say('You heap the stones and lay the timber, but the stream finds its way through and carries half of it off.');
    g.map.setObjectAt(x, y, null, O('dam'));
    const dam: Dam = { x, y, at: g.time, changed: [] };
    const top = g.map.elev(x, y);
    const water = G('water_shallow'), shallow = G('river'), mud = G('mud');
    for (let dy = -DAM_REACH; dy <= DAM_REACH; dy++) for (let dx = -DAM_REACH; dx <= DAM_REACH; dx++) {
      const tx = x + dx, ty = y + dy, gd = this.groundName(tx, ty, null), id = g.map.groundAt(tx, ty, null);
      if (!g.map.loaded(tx, ty) || (!dx && !dy) || dx * dx + dy * dy > DAM_REACH * DAM_REACH) continue;
      const e = g.map.elev(tx, ty), up = e >= top, bank = !GROUND_TILES[id]?.water && this.besideStream(tx, ty);
      // Upstream: the low banks go under the water risen behind the dam.
      if (up && bank && e <= top + 1 && this.objAt(tx, ty, null) === 'none') {
        dam.changed.push([tx, ty, id]);
        g.map.setGroundKept(tx, ty, water);
      } else if (!up && gd === 'river_deep') {
        // Below it, the stream runs shallow; the shallows dry to mud at its edges.
        dam.changed.push([tx, ty, id]);
        g.map.setGroundKept(tx, ty, shallow);
      } else if (!up && gd === 'river' && !this.besideDeep(tx, ty) && Math.abs(dx) + Math.abs(dy) > 2 && g.dice.random() < 0.3) {
        dam.changed.push([tx, ty, id]);
        g.map.setGroundKept(tx, ty, mud);
      }
    }
    this.dams.push(dam);
    g.refresh();
    this.s.say(`You heap the stones across the stream, lay the timber over them and pack the gaps with earth. The water slows, stands, and begins to rise behind your dam${dam.changed.length ? ', creeping out over the low banks' : ''}.`);
  }

  private besideStream(x: number, y: number): boolean {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (/^river/.test(this.groundName(x + dx, y + dy, null))) return true;
    return false;
  }

  private besideDeep(x: number, y: number): boolean {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (this.groundName(x + dx, y + dy, null) === 'river_deep') return true;
    return false;
  }

  /** Once an hour: a dam in a flood breaks (game/weather/hazards.ts), and the water goes back. */
  tick(): void {
    if (!this.dams.length) return;
    const g = this.g;
    for (const d of [...this.dams]) {
      const [lon, lat] = this.s.travel.chunkLL(Math.floor(d.x / CHUNK), Math.floor(d.y / CHUNK));
      if (!this.s.hazards.floodAt(lon, lat)) continue;
      this.breach(d);
      if (g.map.loaded(d.x, d.y) && chebXY(d.x, d.y, g.px, g.py) < 60) this.s.say('With a roar the flood takes your dam: the stones tumble, the timber goes whirling downstream, and the water falls back.');
    }
  }

  /** A dam broken: its ground put back, the dam gone. */
  breach(d: Dam): void {
    const g = this.g;
    for (const [x, y, id] of d.changed) g.map.setGroundKept(x, y, id);
    if (this.objAt(d.x, d.y, null) === 'dam') g.map.setObjectAt(d.x, d.y, null, 0);
    this.dams = this.dams.filter((x) => x !== d);
    g.refresh();
  }

  damsBuilt(): number {
    return this.dams.length;
  }

  export(): DiggingData | undefined {
    return this.dams.length ? { dams: this.dams } : undefined;
  }

  import(d: DiggingData | undefined): void {
    this.dams = d?.dams ?? [];
  }
}
