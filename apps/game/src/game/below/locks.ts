/**
 * Locks (from play, 30 November 2026; docs/design/monsters.md, Locks, traps and hidden things):
 * the locked doors of the places below (core local/under.ts, `door_locked`) and locked chests, and
 * the ways through them.
 *
 * - **Which are locked:** every locked door; a chest more often below the land (in a numbered place
 *   of a cave or a dungeon) than in a house, and seldom out of doors. Each lock is poor, common,
 *   fine or masterwork, the same each time (by its tile).
 * - **The key:** a key found in a place (game/below/below.ts) opens its locks: walking into a locked door
 *   with it unlocks it.
 * - **Picking** (Lockpicking, with lockpicks): harder for a better lock; a fumble snaps a pick.
 * - **Forcing** (Athletics; a crowbar helps): harder for a better lock and for a door than a lid,
 *   loud (those about hear it), and the lock is broken for good. A chest forced may break what is
 *   fragile inside.
 * - **A trapped lock** (game/below/hidden.ts) goes off when picked or forced, unless it was found and
 *   disarmed first; the key does not set it off.
 * - **Burglary:** a lock picked or forced in a house in a settlement is a crime if seen
 *   (game/law/justice.ts), as is climbing in at its window (game/field/climbing.ts).
 */
import { hashString } from '@worldforge/core/gen/rng';
import { GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { check, chanceFor, DC, type Mod } from '../../actors/checks';
import { Health } from '../../actors/health';
import type { TileAction } from '../field/fieldcraft';
import { FieldWork } from '../field/fieldwork';
import { tileKey } from './sites';
import { cheb } from '../../util';

export type LockQuality = 'poor' | 'common' | 'fine' | 'masterwork';
/** How hard a lock is to pick, by its make. */
const PICK_DC: Record<LockQuality, number> = { poor: DC.easy, common: DC.routine, fine: DC.hard, masterwork: DC.veryHard };
/** How hard to force a door's lock (a chest's is easier by 10). */
const FORCE_DC: Record<LockQuality, number> = { poor: DC.routine, common: 45, fine: 55, masterwork: DC.veryHard + 5 };
/** Seconds a try at a lock takes: picking, forcing. */
const PICK_S = 120, FORCE_S = 60;
/** In a hundred: chests locked below the land, in a house, out of doors. */
const CHEST_LOCKED = { below: 55, house: 35, out: 15 };

/** A lock on a tile: a door's or a chest's, its make, and its words. */
export interface Lock {
  kind: 'door' | 'chest';
  quality: LockQuality;
  what: string;
  /** The wanderer's own cell's (game/law/prison.ts): opened by the prison, which may hear it forced. */
  prison?: boolean;
}

export class Locks extends FieldWork {
  static readonly IDS = new Set(['pick', 'force', 'unlock']);

  private objOn(x: number, y: number, z: number | null): string {
    return OBJECT_TILES[this.g.map.objectAt(x, y, z)]?.name ?? 'none';
  }

  /** A lock's make, the same each time, by its tile. */
  private quality(x: number, y: number, z: number | null): LockQuality {
    const r = hashString(`lock#${tileKey(x, y, z)}`) % 100;
    return r < 30 ? 'poor' : r < 70 ? 'common' : r < 92 ? 'fine' : 'masterwork';
  }

  /** Whether a tile lies in a house (on a building's floor, or beside one: its door). */
  private inHouse(x: number, y: number, z: number | null): boolean {
    const g = this.g;
    if (z !== null && z >= g.map.level(x, y)) return true;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (GROUND_TILES[g.map.groundAt(x + dx, y + dy, z)]?.name.startsWith('floor_')) return true;
    return false;
  }

  /** The lock on a tile (the floor the wanderer is on), if it is locked. */
  lockAt(x: number, y: number): Lock | null {
    const z = this.g.z, o = this.objOn(x, y, z);
    // The gate of the wanderer's own cell, or the lockup's door (game/law/prison.ts; justice.md, J4).
    if (this.s.prison.lockedAt(x, y)) {
      const cell = this.s.prison.d?.kind === 'cell';
      return { kind: 'door', quality: cell ? 'fine' : 'common', what: cell ? (this.s.prison.d?.inPit ? "your cell's iron-bound door" : "your cell's barred gate") : "the lockup's door", prison: true };
    }
    if (o === 'door_locked') return { kind: 'door', quality: this.quality(x, y, z), what: 'the door' };
    // A house's outer door, barred (game/town/households.ts).
    if (o === 'door' && this.s.households.lockedDoor(x, y, z)) return { kind: 'door', quality: this.quality(x, y, z), what: 'the door' };
    if (o !== 'chest' || this.s.sites.opened.has(tileKey(x, y, z))) return null;
    // (One the wanderer made for their own house has no lock: game/home-pieces.ts.)
    if (this.s.homesteads.pieces.at(x, y)) return null;
    const below = !!this.s.below.roomAt(x, y, z) || (z !== null && z < this.g.map.level(x, y));
    const pct = below ? CHEST_LOCKED.below : this.inHouse(x, y, z) ? CHEST_LOCKED.house : CHEST_LOCKED.out;
    return hashString(`chest#${tileKey(x, y, z)}`) % 100 < pct ? { kind: 'chest', quality: this.quality(x, y, z), what: 'the chest' } : null;
  }

  /** Whether a chest (or other storage) on a tile is shut by its lock (the inventory screen leaves it out). */
  shut(x: number, y: number, z: number | null): boolean {
    return z === this.g.z && this.lockAt(x, y)?.kind === 'chest';
  }

  /** The key carried that opens a lock on a tile: one from the place it is in. */
  private keyFor(x: number, y: number): string | null {
    // (A labyrinth's keys do not open its gate: the keeper does, for the fee. D3.)
    if (this.s.labyrinths.gateAt(x, y, this.g.z)) return null;
    const place = this.s.below.placeNear(x, y, this.g.z)?.place;
    const k = place ? this.inv?.d.items.find((i) => i.def === 'key' && i.opens === place) : undefined;
    return k ? k.uid : null;
  }

  /** Whether breaking a lock here is burglary: in a house of a settlement, not in a place below. */
  private burgled(x: number, y: number): boolean {
    const g = this.g;
    return !!g.hud.settlement && !this.s.below.placeNear(x, y, g.z) && this.inHouse(x, y, g.z);
  }

  /** Lockpicks carried; or a scout beside the wanderer, who has their own (game/party.ts). */
  private picks(): boolean {
    return this.count('lockpicks') > 0 || this.s.company.keep.by().some((c) => c.sort === 'scout');
  }
  private forceMods(): Mod[] {
    return this.count('crowbar') ? [{ why: 'your crowbar', value: 15 }] : [];
  }

  actions(x: number, y: number): TileAction[] {
    const out: TileAction[] = [];
    const l = this.lockAt(x, y), a = this.s.player;
    if (!l || !a) return out;
    if (this.keyFor(x, y)) out.push({ id: 'unlock', label: `Unlock ${l.what} with your key` });
    const pick = Math.round(chanceFor(a, 'lockpicking', { difficulty: PICK_DC[l.quality] }).chance);
    out.push({ id: 'pick', label: `Pick the lock of ${l.what}, a ${l.quality} lock (Lockpicking: ${pick} in 100)`, why: this.picks() ? null : 'You have no lockpicks.' });
    const force = Math.round(chanceFor(a, 'athletics', { difficulty: FORCE_DC[l.quality] - (l.kind === 'chest' ? 10 : 0), mods: this.forceMods() }).chance);
    out.push({ id: 'force', label: `Force ${l.what}${this.count('crowbar') ? ' with your crowbar' : ''}, loudly (Athletics: ${force} in 100)` });
    return out;
  }

  async act(id: string, x: number, y: number): Promise<void> {
    const g = this.g, a = this.s.player, l = this.lockAt(x, y);
    if (!l || !a || cheb({ x, y }, g.px, g.py) > 1) return;
    const z = g.z;
    if (id === 'unlock') {
      if (!this.keyFor(x, y)) return;
      g.time += 20;
      this.open(x, y, l, false);
      g.say(`Your key turns in the lock of ${l.what}.`);
      this.s.advance(0);
      return;
    }
    const trap = this.s.hidden.lockTrap(x, y, z);
    if (id === 'pick') {
      if (!this.picks()) return g.say('You have no lockpicks.');
      if (!(await this.spend(PICK_S, 'Picking the lock'))) return;
      const r = check(a, 'lockpicking', { difficulty: PICK_DC[l.quality], now: g.time });
      if (trap && r.grade !== 'fine') this.s.hidden.spring(trap, false);
      if (r.ok || r.grade === 'near') {
        this.open(x, y, l, true);
        g.say(`${r.grade === 'near' ? 'At last the' : 'The'} lock of ${l.what} gives with a click.`);
      } else if (r.grade === 'fumble') {
        if (this.count('lockpicks')) this.use('lockpicks', 1);
        g.say(`A pick snaps in the lock of ${l.what}.${this.picks() ? '' : ' You have no more.'}`);
      } else g.say(`The lock of ${l.what} defeats you, for now.`);
    } else {
      if (!(await this.spend(FORCE_S, 'Forcing the lock'))) return;
      const r = check(a, 'athletics', { difficulty: FORCE_DC[l.quality] - (l.kind === 'chest' ? 10 : 0), mods: this.forceMods(), now: g.time });
      // Loud, whatever comes of it: those about hear it.
      for (let i = 0; i < 3; i++) g.onNoise('door', x, y, z, g.facing);
      if (trap) this.s.hidden.spring(trap, false);
      if (r.ok || r.grade === 'near') {
        this.open(x, y, l, true, true);
        g.say(l.kind === 'door' ? 'With a crack of splitting wood the lock tears free, and the door swings open.' : `You wrench the lid of ${l.what} open, breaking its lock.`);
        if (l.kind === 'chest') this.breakFragile(x, y);
      } else {
        if (r.grade === 'fumble') a.get(Health)?.hurt({ kind: 'bruise', sev: 3 + g.dice.random() * 3, cause: 'forcing a lock', region: 'arms', now: g.time });
        g.say(r.grade === 'fumble' ? `You throw your weight at ${l.what}, and wrench your shoulder.` : `${l.what.charAt(0).toUpperCase()}${l.what.slice(1)} holds.`);
      }
    }
    this.s.advance(0);
  }

  /** A lock opened: the door unlocked (and opened, if picked or forced), the chest open; burglary, in a house. */
  private open(x: number, y: number, l: Lock, broken: boolean, forced = false): void {
    const g = this.g;
    if (l.prison) {
      if (this.s.prison.unlock(x, y, forced)) g.refresh();
      return;
    }
    if (l.kind === 'door') g.map.setObjectAt(x, y, g.z, objectId(broken ? 'door_open' : 'door')!);
    // A house's door stays unbarred until its lock is mended (game/town/households.ts).
    // (A household at home that heard it answers for itself, the burglary charged once.)
    const heard = l.kind === 'door' && broken ? this.s.households.undone(x, y, forced) : false;
    if (!(l.kind === 'door' && broken)) this.s.sites.opened.add(tileKey(x, y, g.z));
    if (broken && !heard && this.burgled(x, y)) this.s.justice.burglary(`break into ${l.what === 'the door' ? 'a house' : 'a chest'}`);
    g.refresh();
  }

  /** A chest forced: something fragile in it (a potion) may break. */
  private breakFragile(x: number, y: number): void {
    const g = this.g;
    const glass = g.ground.at(x, y).find((i) => i.def === 'potion');
    if (glass && g.dice.random() < 0.3) {
      g.ground.take(x, y, glass.uid);
      g.say('Something breaks inside with a tinkle of glass.');
    }
  }

  /**
   * Walking into a locked door (game/game.ts, `barred`): the key carried opens it; otherwise it is
   * locked, and the skill menu says how it might be opened.
   */
  bump(x: number, y: number): string | null {
    const l = this.lockAt(x, y);
    if (!l || l.kind !== 'door') return null;
    if (this.keyFor(x, y)) {
      this.open(x, y, l, false);
      this.g.say('Your key turns in the lock.');
      return null;
    }
    return `The door is locked (${l.quality} lock). Right-click it to pick or force the lock.`;
  }
}
