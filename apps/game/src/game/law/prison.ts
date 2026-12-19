/**
 * Days in the cells, spent in a cell (docs/design/justice.md, J2): in a city with a prison keep, one
 * of the plain cells of its galleries (worker/prison.ts), or the condemned cell to wait for the
 * rope; elsewhere the lockup, the court's own building with its doors kept locked. Searched on the
 * way in (all but the clothes they stand in, to the stores), fed twice a day, given water at need,
 * their wounds seen to; a day or an hour waited at a time; let out at the prison's gate (the
 * lockup's door) with what was taken given back, and the record clear. One found out of the cell
 * before their time has escaped (J4 will make it a crime, and a hunt).
 *
 * Part of the session (game/session.ts), saved (`SaveParts.prison`), ticked after the body each
 * action (game/turn.ts).
 */
import { GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { hashString } from '@worldforge/core/gen/rng';
import { TILE_M } from '@worldforge/core/local/chunk';
import { Mood } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { defOf, type Item } from '../../actors/items/item';
import { careFor } from '../../rules/treatment';
import type { PrisonCells } from '../../worker/prison';
import type { CourtView } from './court';
import type { PlaySession } from '../session';

/** The gaoler's care of the wounds a prisoner comes in with, and each morning after (0 to 1: rules/treatment.ts). */
export const CELL_CARE = 0.5;
/** Bread twice a day (kcal each, with its water, litres), at these hours; water between when thirst runs low. */
export const BREAD_KCAL = 850, BREAD_WATER = 0.8, MEAL_HOURS = [8, 18], THIRSTY = 0.6, SIP = 0.5;
/** The hour the gaoler looks the prisoner over. */
export const CARE_HOUR = 9;
/** The lockup: the most floor tiles a building may have to be one (a hall, not a whole street). */
const LOCKUP_MOST = 400;

/** What the prison keeps of a prisoner (saved). */
export interface PrisonData {
  place: { id: string; name: string };
  /** The prison's name ("the Black Keep"), or the lockup's building. */
  prison: string;
  kind: 'cell' | 'lockup' | 'guarded';
  z: number | null;
  /** The floor they are held on, and the doors kept locked. */
  tiles: [number, number][];
  doors: [number, number][];
  /** When they are let out (or, condemned, hanged). */
  until: number;
  condemned: boolean;
  /** For the rope. */
  charge: string;
  /** Where they are let out (the gate on the street). */
  gate: [number, number];
  /** What was taken at the search, and the purse. */
  gear: Item[];
  copper: number;
  purse?: Record<string, number>;
  /** A day in the stocks to come at the end; a deserter's sentence. */
  stocks: boolean;
  deserted: boolean;
  /** The last hour looked to (game hours). */
  hourAt: number;
}

/** What is asked of the prison (game/law/court.ts, `carryOut`). */
export interface Committal {
  place: { id: string; name: string };
  days: number;
  stocks: boolean;
  deserted: boolean;
  condemned: boolean;
  charge: string;
}

export class Prison {
  d: PrisonData | null = null;
  /** The cell's lines for the dialog (not saved). */
  private lines: string[] = [];

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** Held in a cell or the lockup now. */
  get active(): boolean {
    return !!this.d;
  }

  /** A door kept locked on the prisoner (game/session-wiring.ts, `barred`). */
  lockedAt(x: number, y: number): boolean {
    const d = this.d;
    return !!d && this.g.z === d.z && d.doors.some(([a, b]) => a === x && b === y);
  }

  /**
   * Taken to the cells: to the city's prison keep where there is one (the walk there passes), else
   * the lockup; searched; set down in the cell, its gate shut and locked. Resolves once there.
   */
  async commit(c: Committal): Promise<void> {
    const g = this.g, s = this.s, p = s.player, inv = p?.get(Inventory);
    if (!p || !inv) return;
    const keep = this.keepPlace();
    let cells: PrisonCells | null = null;
    if (keep && s.world.request) {
      const [kx, ky] = this.tileOf(keep.lon, keep.lat);
      cells = await s.world.request('prisonCells', { x: kx, y: ky }).catch(() => null);
    }
    const until = c.condemned ? Math.ceil(g.time / 86400) * 86400 + 6 * 3600 : g.time + (c.days + (c.stocks ? 1 : 0)) * 86400;
    const base = { place: c.place, until, condemned: c.condemned, charge: c.charge, stocks: c.stocks, deserted: c.deserted, hourAt: Math.floor(g.time / 3600), gear: [] as Item[], copper: 0 };
    if (cells && (c.condemned ? cells.condemned : cells.cells.length)) {
      const cell = c.condemned ? cells.condemned! : cells.cells[hashString(`${s.o.gameId}#cell#${Math.floor(g.time / 86400)}`) % cells.cells.length];
      // The walk to the prison keep, under guard.
      const [px, py] = this.tileOf(...s.travel.party());
      this.held(() => s.advance(Math.hypot(cells!.gate[0] - px, cells!.gate[1] - py) * 1.5 + 10 * 60));
      this.d = { ...base, prison: cells.name, kind: 'cell', z: cells.z, tiles: cell.tiles, doors: [cell.door], gate: cells.gate };
      this.search();
      g.setFloor(cells.z);
      g.px = cell.x;
      g.py = cell.y;
      const bars = objectId('bars');
      if (bars !== undefined && OBJECT_TILES[g.map.objectAt(cell.door[0], cell.door[1], cells.z)]?.name === 'bars_open') g.map.setObjectAt(cell.door[0], cell.door[1], cells.z, bars);
      this.tell([c.condemned
        ? `You are taken down to the condemned cell of ${cells.name}, to wait for the dawn.`
        : `You are marched to ${cells.name}, searched, and locked in a cell of its galleries: ${this.daysWords()}.`]);
    } else {
      // The lockup: the building the court sits in, its doors locked; or, with none, held under guard where they stand.
      const room = this.lockup();
      this.d = { ...base, prison: room ? 'the lockup' : 'the watch', kind: room ? 'lockup' : 'guarded', z: g.z, tiles: room?.tiles ?? this.about(2), doors: room?.doors ?? [], gate: room?.doors[0] ?? [g.px, g.py] };
      this.search();
      this.tell([c.condemned
        ? 'You are held in the lockup under guard, to wait for the dawn.'
        : room ? `You are searched and locked in the lockup: ${this.daysWords()}.` : `You are searched and held under guard, chained where you are: ${this.daysWords()}.`]);
    }
    // The wounds they come in with are seen to.
    const care = careFor(p, g.time, CELL_CARE).done;
    if (care.length) this.tell(['The gaoler sees to your wounds.'], false);
    g.refresh();
    void s.loadAround(8);
    s.host.court?.();
  }

  /** The time left, in words. */
  private daysWords(): string {
    const d = this.d;
    if (!d) return '';
    const h = Math.max(0, Math.ceil((d.until - this.g.time) / 3600));
    return h >= 36 ? `${Math.round(h / 24)} days to serve` : `${h} hour${h === 1 ? '' : 's'} to serve`;
  }

  /** Runs with the wanderer held (the bubble about them waits: game/law/justice.ts). */
  private held(f: () => void): void {
    this.s.justice.held = true;
    try {
      f();
    } finally {
      this.s.justice.held = false;
    }
  }

  /** A place's tile on the local map. */
  private tileOf(lon: number, lat: number): [number, number] {
    const [mx, my] = this.s.travel.frame.fromLL(lon, lat);
    return [Math.floor(mx / TILE_M), Math.floor(-my / TILE_M)];
  }

  /** The prison keep of the settlement, if it has one (its places of note). */
  private keepPlace() {
    const site = this.s.settlementSite() ?? this.s.hereSite();
    return site?.places.find((p) => p.role === 'prison' && p.z === undefined) ?? null;
  }

  /** The building the wanderer stands in (roofed floor, bounded by its doors), for the lockup. */
  private lockup(): { tiles: [number, number][]; doors: [number, number][] } | null {
    const g = this.g, map = g.map;
    if (g.z !== null) return null;
    const roofed = (x: number, y: number) => map.roofsIn(x, y, x, y).length > 0;
    const door = (x: number, y: number) => /door|gate|portcullis|bars/.test(OBJECT_TILES[map.objectAt(x, y, null)]?.name ?? '');
    if (!roofed(g.px, g.py)) return null;
    const seen = new Set<string>([`${g.px},${g.py}`]), stack: [number, number][] = [[g.px, g.py]];
    const tiles: [number, number][] = [], doors: [number, number][] = [];
    while (stack.length) {
      const [x, y] = stack.pop()!;
      tiles.push([x, y]);
      if (tiles.length > LOCKUP_MOST) return null;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
        if (seen.has(k)) continue;
        seen.add(k);
        if (door(nx, ny)) doors.push([nx, ny]);
        else if (roofed(nx, ny) && map.passable(nx, ny)) stack.push([nx, ny]);
        else if (!roofed(nx, ny) && map.passable(nx, ny)) return null; // open to the street: not a building
      }
    }
    return doors.length ? { tiles, doors } : null;
  }

  /** The tiles about the wanderer (held under guard where they stand). */
  private about(r: number): [number, number][] {
    const out: [number, number][] = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) out.push([this.g.px + dx, this.g.py + dy]);
    return out;
  }

  /** The search: all but the clothes they stand in (not armour, not jewels) taken to the stores, and the purse. */
  private search(): void {
    const d = this.d!, inv = this.s.player?.get(Inventory);
    if (!inv) return;
    const keep = (it: Item) => it.loc?.at === 'worn' && !!defOf(it).wear && !defOf(it).wear!.armour && !defOf(it).wear!.jewel;
    const kept = new Set(inv.d.items.filter(keep).map((it) => it.uid));
    d.gear = inv.d.items.filter((it) => !kept.has(it.uid));
    inv.d.items = inv.d.items.filter((it) => kept.has(it.uid));
    d.copper = inv.d.copper;
    inv.d.copper = 0;
    if (inv.d.purse) {
      d.purse = { ...inv.d.purse };
      inv.d.purse = {};
    }
    this.s.player?.changed();
  }

  /** The prison's day about the prisoner: meals, water, the gaoler's care, the end of the term; and one found out of the cell. */
  tick(t: number): void {
    const d = this.d, g = this.g;
    if (!d || this.s.state.dead) return;
    // Out of the cell before their time (a wall dug, a lock picked, magic): escaped (J4).
    if (g.z !== d.z || !this.within(g.px, g.py)) {
      this.escaped();
      return;
    }
    const n = this.s.needs(), p = this.s.player;
    const now = Math.floor(t / 3600);
    for (let h = d.hourAt + 1; h <= now; h++) {
      const hour = h % 24;
      if (MEAL_HOURS.includes(hour)) {
        n?.eat(BREAD_KCAL, BREAD_WATER);
        if (h === now) g.say('The turnkey pushes bread and a jug of water through the bars.');
      }
      if (n && n.bars().thirst < THIRSTY) n.drink(SIP);
      if (hour === CARE_HOUR && p) careFor(p, h * 3600, CELL_CARE);
    }
    d.hourAt = now;
    if (t >= d.until) {
      if (d.condemned) this.hang();
      else this.release();
    }
  }

  private within(x: number, y: number): boolean {
    return this.d!.tiles.some(([a, b]) => a === x && b === y);
  }

  /** The term served: the gear given back, out at the gate, the record clear. */
  private release(): void {
    const d = this.d!, g = this.g, p = this.s.player, n = this.s.needs();
    this.giveBack();
    this.d = null;
    if (d.stocks && p) {
      p.get(Mood)?.add({ id: 'stocks', text: 'Shamed in the stocks', value: -10, until: g.time + 5 * 86400 });
      n?.stain(40);
      this.s.law.deed(d.place, 'put in the stocks', -5, g.time);
    }
    this.s.law.served(d.place.id);
    // A deserter's sentence served: the realm has had its due (game/law/desertion.ts).
    if (d.deserted) this.s.desertion.clear('sentence');
    if (d.kind === 'cell') {
      g.setFloor(null);
      const [x, y] = this.freeNear(d.gate[0], d.gate[1]);
      g.px = x;
      g.py = y;
    }
    this.tell([d.kind === 'cell'
      ? `Your time is served. The turnkeys give back what they took and put you out at the gate of ${d.prison}, and tell you to mind yourself.`
      : 'Your time is served. You are given back what was taken and let go, and told to mind yourself.']);
    g.refresh();
    this.s.host.court?.();
  }

  /** What the search took, given back (the coin too). */
  private giveBack(): void {
    const d = this.d!, inv = this.s.player?.get(Inventory);
    if (!inv) return;
    inv.d.items.push(...d.gear);
    inv.d.copper += d.copper;
    if (d.purse) for (const [k, v] of Object.entries(d.purse)) inv.d.purse = { ...inv.d.purse, [k]: (inv.d.purse?.[k] ?? 0) + v };
    d.gear = [];
    this.s.player?.changed();
  }

  /** A walkable tile by the gate (on the street). */
  private freeNear(x: number, y: number): [number, number] {
    const map = this.g.map;
    for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (map.passableAt(x + dx, y + dy, null) && !GROUND_TILES[map.groundAt(x + dx, y + dy, null)]?.water) return [x + dx, y + dy];
    }
    return [x, y];
  }

  /** The dawn: the rope. */
  private hang(): void {
    const d = this.d!;
    this.d = null;
    this.tell(['The dawn comes grey. You are led out to the gallows before a murmuring crowd.']);
    this.s.health()?.die(`hanged for ${d.charge} in ${d.place.name}`);
    this.g.updateHud();
  }

  /** Out of the cell before their time. */
  private escaped(): void {
    const d = this.d!, g = this.g;
    this.d = null;
    this.s.law.crime(d.place, 'resisting', 'the gaol', 1, g.time);
    this.tell([`You are out of ${d.kind === 'cell' ? 'your cell' : d.prison}! When they find you gone, there will be a hue and cry. What they took from you is still in the stores.`]);
    // (The gear stays with the prison: d.gear is lost with it until J4's stores.)
  }

  // ---- The dialog (screens/court.ts shows it when no arrest is under way) ---------------------------

  private tell(lines: string[], fresh = true): void {
    if (fresh) this.lines = [];
    for (const l of lines) {
      this.lines.push(l);
      this.g.say(l);
    }
  }

  view(): CourtView | null {
    const d = this.d;
    if (!d) {
      if (!this.lines.length) return null;
      return { stage: 'done', title: 'Let out', lines: [...this.lines], charges: '', fine: 0, purse: 0, options: [{ id: 'close', label: 'Go', why: null }] };
    }
    const lines = [...this.lines];
    const left = Math.ceil((d.until - this.g.time) / 3600);
    if (!d.condemned) lines.push(`${this.daysWords()[0].toUpperCase()}${this.daysWords().slice(1)}.`);
    return {
      stage: 'cell',
      title: d.condemned ? 'The condemned cell' : `In ${d.kind === 'cell' ? `a cell of ${d.prison}` : d.prison}`,
      lines,
      charges: d.charge,
      fine: 0,
      purse: 0,
      options: d.condemned
        ? [{ id: 'dawn', label: 'Wait for the dawn', why: null }, { id: 'close', label: 'Look about the cell', why: null }]
        : [
          { id: 'hour', label: 'Wait an hour', why: null },
          { id: 'day', label: 'Wait a day', why: null },
          // (Longer stretches for a longer term: from play, 19 December 2026.)
          ...(left > 3 * 24 ? [{ id: 'week' as const, label: 'Wait a week', why: null }] : []),
          ...(left > 24 ? [{ id: 'all' as const, label: `Serve out the rest of your time (${this.daysWords().replace(/ to serve$/, '')})`, why: null }] : []),
          { id: 'close', label: 'Look about the cell', why: null },
        ],
    };
  }

  /** A choice in the cell's dialog. */
  choose(id: string): void {
    const g = this.g;
    this.lines = [];
    if (!this.d) return;
    const left = Math.max(1, Math.ceil((this.d.until - g.time) / 3600));
    if (id === 'hour') this.wait(1);
    else if (id === 'day') this.wait(Math.min(24, left));
    else if (id === 'week') this.wait(Math.min(7 * 24, left));
    else if (id === 'all') this.wait(left);
    else if (id === 'dawn') this.wait(left);
  }

  /**
   * Hours waited in the cell, asleep by night and resting by day: the prison's day goes on each
   * hour (meals, water, the gaoler), until the hours are up, the term is done, or death. (Not the
   * body's sleep, which wakes at a wound's alarm: in the cells there is nothing to wake for.)
   */
  private wait(hours: number): void {
    const g = this.g;
    this.s.travel.stop();
    for (let h = 0; h < hours && this.d && !this.s.state.dead; h++) {
      const hour = Math.floor(g.time / 3600) % 24;
      g.activity = hour >= 21 || hour < 6 ? 'sleep' : 'rest';
      g.sleepQuality = 0.6;
      g.time += 3600;
      g.updateHud();
    }
    g.activity = 'rest';
    g.refresh();
  }

  /** Closes the after-word (let out). */
  dismiss(): void {
    this.lines = [];
  }

  export(): PrisonData | null {
    return this.d ? { ...this.d, tiles: this.d.tiles.map(([a, b]) => [a, b]), doors: this.d.doors.map(([a, b]) => [a, b]), gear: this.d.gear.map((it) => ({ ...it })) } : null;
  }

  import(d: PrisonData | null | undefined): void {
    this.d = d ?? null;
  }
}

