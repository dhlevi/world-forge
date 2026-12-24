/**
 * The hidden things of the places below (from play, 30 November 2026; docs/design/monsters.md,
 * Locks, traps and hidden things): the traps the keys tell of (core keys/flavour.ts, "Trap"), the
 * secret doors of the plans (core local/under.ts, `door_secret`), and caches where treasure is
 * hidden (game/below/below.ts).
 *
 * - **Traps:** each trap a numbered place's key tells of is laid there: on a tile of its floor
 *   (a pressure plate, a trip wire, a false flagstone), or in the lock of its chest, tomb or door
 *   (a needle, a weighted lid). What it does is read from its words: darts, a pit, a blade, a fall
 *   of stone, gas, a poisoned needle, an alarm, a cage, a ward. A few, of blades, stones, pits and
 *   needles, kill outright; most maim.
 * - **Noticing:** coming within three tiles of a trap in sight, the wanderer may notice it
 *   (Trapping, against how well it is hidden), and a secret door within two (harder); once a
 *   try an hour. **Searching** (the skill menu) takes ten minutes and looks harder, five tiles
 *   about, for traps, secret doors and caches. A trap found is marked on the map; a secret door
 *   found becomes a door; a cache found is opened, and what is in it lies there.
 * - **Springing:** stepping on a hidden trap sets it off (a quick dodge may save the wanderer);
 *   stepping on one found is done with care (Acrobatics), and seldom sets it off. A trapped lock
 *   goes off when picked or forced (game/below/locks.ts).
 * - **Disarming** (Trapping; a trap with a mechanism of levers, counterweights, vents or runes
 *   needs Artificing too, and is hard without it): a failure costs the time, a fumble sets it off.
 *   One found on the floor can also be set off from a step away with a pole, a staff, a spear or a
 *   stick, safely but for its noise or its gas.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { check, chanceFor, DC, type Mod } from '../../actors/checks';
import { Health } from '../../actors/health';
import { Skills } from '../../actors/components/index';
import type { Item } from '../../actors/items/item';
import type { PlaceRoom } from '../../worker/protocol';
import type { TileAction } from '../field/fieldcraft';
import { FieldWork } from '../field/fieldwork';
import { tileKey } from './sites';
import { cheb } from '../../util';

export type TrapKind = 'darts' | 'pit' | 'blade' | 'fall' | 'gas' | 'needle' | 'alarm' | 'cage' | 'ward' | 'swarm';

/** A trap laid in a place: where, what it does, and how it is set. */
export interface Trap {
  /** Its key in the record (game/below/sites.ts): its tile's. */
  k: string;
  x: number;
  y: number;
  z: number | null;
  kind: TrapKind;
  deadly: boolean;
  /** A mechanism (levers, counterweights, vents, runes): Artificing to disarm. */
  complex: boolean;
  /** In a lock (a chest's, a tomb's, a door's), not on the floor. */
  inLock: boolean;
  /** The key's words for it. */
  text: string;
}

/** What a trap does, read from its words (first match wins). */
const KINDS: [RegExp, TrapKind][] = [
  [/bell|alarm|nightingale|\brings? |singing|rous/, 'alarm'],
  [/hornets/, 'swarm'],
  [/needle|numbs|sleeping draught/, 'needle'],
  [/dart|bolt|arrow|crossbow|spray of|caustic|lead .*weights/, 'darts'],
  [/blade|scyth|pendulum|spike|swing|jaw-trap|bear-trap|man-trap|snare/, 'blade'],
  [/gas|fog|dust|smoke|bad air|vapou?r|oil|fire|flask|siphon/, 'gas'],
  [/portcullis|grate|grille|seal|shut|door bar|locks it|cage/, 'cage'],
  [/glyph|rune|curse|mirror|whisper|scorching|paralysis|brazier/, 'ward'],
  [/pit|drop|falls? (in|away)|false (step|flagstone)|gives way|slab tips|winze|chute|collapse|tips|well|cellar|cistern|duckweed/, 'pit'],
  [/rock|stone|slab|ceiling|roof|gargoyle|chandelier|log|cornice|bucket|lid|keystone|wall|weights|cart|timber|beam|tiles/, 'fall'],
];
/** Words of a trap in a lock or a lid rather than on the floor. */
const IN_LOCK = /needle|latch|\block\b|drawer|\blid\b|coffin|sarcophag|urn\b|ring from|vault door is forced|treasury door/;
/** Words of a mechanism. */
const COMPLEX = /lever|counterweight|mechanism|pressure plate|rune|glyph|vent|portcullis|pendulum|spring-loaded|grate|grille|weighted|cursed|enchanted/;
/** Words of a trap that can kill. */
const CRUEL = /spike|stake|scyth|crush|pendulum|blade|poison|drops? .* (shaft|thirty|pit)|kill/;

/** How far a trap is noticed (tiles), a secret door, and how far a search looks. */
const NOTICE_R = 3, SECRET_R = 2, SEARCH_R = 5;
/** How hard each is to notice in passing (a search adds to the chance). */
const NOTICE_DC = { trap: DC.hard, secret: DC.hard + 10, cache: DC.veryHard };
const SEARCH_BONUS = 25, SEARCH_S = 600;
/** Seconds to disarm a trap. */
const DISARM_S = 300;
/** Things to set off a trap from a step away. */
const PRODS = ['pole', 'staff', 'spear', 'stick'];

export class Hidden extends FieldWork {
  static readonly IDS = new Set(['search', 'disarm', 'prod']);
  /** The traps of the rooms asked for so far, by trap key. */
  private traps = new Map<string, Trap>();
  private laidRooms = new Set<string>();
  /** When each hidden thing was last looked for in passing (game seconds). */
  private tried = new Map<string, number>();

  // ---- Laying ---------------------------------------------------------------------------------

  /** The traps of a numbered place, laid the same each time (by the place and the room). */
  private lay(r: PlaceRoom): void {
    const rk = `${r.place}#${r.z ?? 'g'}#${r.n}`;
    if (this.laidRooms.has(rk)) return;
    const g = this.g;
    if (!g.map.loaded(r.x, r.y) || !g.map.loaded(r.x + r.w - 1, r.y + r.h - 1)) return;
    this.laidRooms.add(rk);
    const rnd = mulberry32(hashString(`trap#${rk}`));
    for (const n of r.notes) {
      if (n.label !== 'Trap') continue;
      const t = n.text.toLowerCase();
      const kind = KINDS.find(([re]) => re.test(t))?.[1] ?? 'pit';
      const locks: [number, number][] = [], floor: [number, number][] = [];
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
        const o = OBJECT_TILES[g.map.objectAt(x, y, r.z)]?.name ?? 'none';
        if (o === 'chest' || o === 'tomb' || o === 'door_locked') locks.push([x, y]);
        else if (o === 'none' && g.map.passableAt(x, y, r.z)) floor.push([x, y]);
      }
      const inLock = IN_LOCK.test(t) && locks.length > 0;
      const from = inLock ? locks : floor;
      if (!from.length) continue;
      const [x, y] = from[Math.floor(rnd() * from.length)];
      const k = tileKey(x, y, r.z);
      if (this.traps.has(k)) continue;
      const deadly = (kind === 'blade' || kind === 'fall' || kind === 'pit' || kind === 'needle') && rnd() < (CRUEL.test(t) ? 0.25 : 0.06);
      this.traps.set(k, { k, x, y, z: r.z, kind, deadly, complex: COMPLEX.test(t), inLock, text: n.text });
      // A trap found or sprung in an earlier visit is marked again (the map keeps the change too).
    }
  }

  /** The traps about the wanderer (their rooms laid first). */
  private about(): Trap[] {
    for (const r of this.s.below.roomsAbout()) this.lay(r);
    const g = this.g;
    return [...this.traps.values()].filter((t) => t.z === g.z && cheb(t, g.px, g.py) <= 40);
  }

  /** A trap's state (game/below/sites.ts): undefined while hidden and set. */
  private state(t: Trap) {
    return this.s.sites.traps.get(t.k);
  }

  /** The trap set in the lock on a tile, if it is set (not disarmed or sprung). */
  lockTrap(x: number, y: number, z: number | null): Trap | null {
    this.about();
    const t = this.traps.get(tileKey(x, y, z));
    const st = t && this.state(t);
    return t && t.inLock && st !== 'disarmed' && st !== 'sprung' ? t : null;
  }

  /** The trap on a floor tile, if any, set or found. */
  private floorTrap(x: number, y: number, z: number | null): Trap | null {
    const t = this.traps.get(tileKey(x, y, z));
    const st = t && this.state(t);
    return t && !t.inLock && st !== 'disarmed' && st !== 'sprung' ? t : null;
  }

  /**
   * A cache for a numbered place's treasure (game/below/below.ts), now and then in place of its chest or
   * floor: hidden in a wall or under a flagstone, its things kept in the record until it is found.
   * Returns whether it was hidden.
   */
  hideCache(r: PlaceRoom, things: Item[], rnd: () => number): boolean {
    const g = this.g;
    if (r.z === null || rnd() > 0.25) return false;
    const spots: [number, number][] = [];
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      if (OBJECT_TILES[g.map.objectAt(x, y, r.z)]?.name !== 'none' || !g.map.passableAt(x, y, r.z)) continue;
      // Against a wall.
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !g.map.passableAt(x + dx, y + dy, r.z))) spots.push([x, y]);
    }
    if (!spots.length) return false;
    const [x, y] = spots[Math.floor(rnd() * spots.length)];
    const k = tileKey(x, y, r.z), had = this.s.sites.caches.get(k);
    if (had) had.items.push(...things);
    else this.s.sites.caches.set(k, { found: false, items: things });
    return true;
  }

  // ---- Noticing and searching -----------------------------------------------------------------

  private noticeMods(searching: boolean): Mod[] {
    const mods: Mod[] = searching ? [{ why: 'searching with care', value: SEARCH_BONUS }] : [];
    if (this.g.carriedLight() <= 0 && this.g.z !== null) mods.push({ why: 'the dark', value: -15 });
    return mods;
  }

  /** Each turn on the local map: traps and secret doors noticed in passing. */
  run(): void {
    const g = this.g, a = this.s.player;
    if (!a || this.s.state.mode !== 'local' || g.aloft) return;
    for (const t of this.about()) {
      if (this.state(t) || cheb(t, g.px, g.py) > NOTICE_R || !g.isVisible(t.x, t.y) || !this.fresh(t.k)) continue;
      const r = check(a, 'trapping', { difficulty: this.trapDC(t), mods: this.noticeMods(false), now: g.time });
      if (r.ok) this.found(t);
    }
    if (g.z === null) return;
    for (let dy = -SECRET_R; dy <= SECRET_R; dy++) for (let dx = -SECRET_R; dx <= SECRET_R; dx++) {
      const x = g.px + dx, y = g.py + dy;
      if (OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name !== 'door_secret' || !this.fresh(tileKey(x, y, g.z))) continue;
      if (check(a, 'trapping', { difficulty: NOTICE_DC.secret, mods: this.noticeMods(false), now: g.time }).ok) this.foundSecret(x, y);
    }
  }

  /** Whether a hidden thing may be looked for in passing again (once an hour). */
  private fresh(k: string): boolean {
    const g = this.g, t = this.tried.get(k);
    if (t !== undefined && g.time - t < 3600) return false;
    this.tried.set(k, g.time);
    return true;
  }

  private trapDC(t: Trap): number {
    return NOTICE_DC.trap + (t.deadly ? 10 : 0) + (t.complex ? 5 : 0);
  }

  /** Searches about with care: ten minutes, and every hidden thing within five tiles looked for. */
  async search(): Promise<void> {
    const g = this.g, a = this.s.player;
    if (!a) return;
    if (!(await this.spend(SEARCH_S, 'Searching'))) return;
    let n = 0;
    const mods = this.noticeMods(true);
    for (const t of this.about()) {
      if (this.state(t) || cheb(t, g.px, g.py) > SEARCH_R) continue;
      if (check(a, 'trapping', { difficulty: this.trapDC(t), mods, now: g.time }).ok) {
        this.found(t);
        n++;
      }
    }
    for (let dy = -SEARCH_R; dy <= SEARCH_R; dy++) for (let dx = -SEARCH_R; dx <= SEARCH_R; dx++) {
      const x = g.px + dx, y = g.py + dy, k = tileKey(x, y, g.z);
      if (OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name === 'door_secret' && check(a, 'trapping', { difficulty: NOTICE_DC.secret, mods, now: g.time }).ok) {
        this.foundSecret(x, y);
        n++;
      }
      const c = this.s.sites.caches.get(k);
      if (c && !c.found && check(a, 'trapping', { difficulty: NOTICE_DC.cache, mods, now: g.time }).ok) {
        this.foundCache(x, y);
        n++;
      }
    }
    // Spells set about by others (game/magic/placed.ts).
    n += this.s.placed.search(SEARCH_R, mods);
    if (!n) g.say('You search the place about with care, and find nothing hidden.');
    this.s.advance(0);
  }

  /** Finds every hidden thing within so many tiles at once, without a search (a spell: game/magic/magic.ts); returns how many. */
  reveal(r: number): number {
    const g = this.g;
    let n = 0;
    for (const t of this.about()) if (!this.state(t) && cheb(t, g.px, g.py) <= r) {
      this.found(t);
      n++;
    }
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = g.px + dx, y = g.py + dy;
      if (OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name === 'door_secret') {
        this.foundSecret(x, y);
        n++;
      }
      const c = this.s.sites.caches.get(tileKey(x, y, g.z));
      if (c && !c.found) {
        this.foundCache(x, y);
        n++;
      }
    }
    return n;
  }

  private found(t: Trap): void {
    const g = this.g;
    this.s.sites.traps.set(t.k, 'found');
    if (!t.inLock) g.map.setObjectAt(t.x, t.y, t.z, objectId('trap_found')!);
    const on = t.inLock ? `the ${OBJECT_TILES[g.map.objectAt(t.x, t.y, t.z)]?.name === 'door_locked' ? 'door' : OBJECT_TILES[g.map.objectAt(t.x, t.y, t.z)]?.name ?? 'lock'}` : 'the floor';
    g.say(`You notice a trap ${t.inLock ? `in ${on}` : `on ${on}`}${t.deadly ? ', and a cruel one' : ''}: ${t.text.charAt(0).toLowerCase()}${t.text.slice(1)}`);
    g.stopRun = true;
    g.refresh();
  }

  private foundSecret(x: number, y: number): void {
    const g = this.g;
    g.map.setObjectAt(x, y, g.z, objectId('door')!);
    g.say('A draught from a crack in the stone: there is a hidden door in the wall.');
    g.stopRun = true;
    g.refresh();
  }

  private foundCache(x: number, y: number): void {
    const g = this.g, k = tileKey(x, y, g.z), c = this.s.sites.caches.get(k);
    if (!c) return;
    g.map.setObjectAt(x, y, g.z, objectId('cache')!);
    if (c.items.length) g.ground.put(x, y, c.items);
    this.s.sites.caches.set(k, { found: true, items: [] });
    g.say('A loose stone comes away in your hand: behind it, a hidden cache.');
    g.refresh();
  }

  // ---- Stepping on traps, and springing them ----------------------------------------------------

  /** The wanderer has stepped onto a tile (game/game.ts, `onStep`): a trap there may go off. */
  stepped(x: number, y: number, z: number | null): void {
    const t = this.floorTrap(x, y, z), a = this.s.player;
    if (!t || !a) return;
    const g = this.g;
    if (this.state(t) === 'found') {
      const r = check(a, 'acrobatics', { difficulty: DC.easy, now: g.time });
      if (r.grade !== 'fumble') {
        g.say('You step with care over the trap you found.');
        return;
      }
      g.say('Your foot slips onto the trap you found.');
    }
    this.spring(t, true);
  }

  /**
   * A trap goes off, on the wanderer at it (`on`: stepped on, or in the lock in their hands): a
   * dodge may save them from some of it; a deadly one kills unless they are quick.
   */
  spring(t: Trap, on: boolean): void {
    const g = this.g, a = this.s.player, h = a?.get(Health);
    this.s.sites.traps.set(t.k, 'sprung');
    if (!t.inLock) g.map.setObjectAt(t.x, t.y, t.z, objectId('trap_sprung')!);
    g.stopRun = true;
    if (!a || !h) return;
    const now = g.time, rnd = () => g.dice.random();
    const dodge = check(a, 'dodge', { difficulty: t.deadly ? DC.hard : DC.routine, now });
    const quick = dodge.ok, cause = `a trap: ${t.text.charAt(0).toLowerCase()}${t.text.slice(1).replace(/\.$/, '')}`;
    g.say(`${on ? 'Something clicks under your foot' : 'Something clicks in the lock'}: a trap!`);
    if (t.deadly && !quick && t.kind !== 'needle') {
      g.say(t.kind === 'pit' ? 'The floor drops away beneath you, onto stakes.' : t.kind === 'blade' ? 'A blade sweeps out of the wall, and you are too slow.' : 'The stone comes down on you before you can move.');
      h.die(cause);
      return;
    }
    switch (t.kind) {
      case 'darts': {
        const n = quick ? 1 : 1 + Math.floor(rnd() * 3);
        for (let i = 0; i < n; i++) h.hurt({ kind: 'stab', sev: 3 + rnd() * 5, cause, deep: 0.2, now });
        g.say(quick ? 'You throw yourself aside; a dart grazes you.' : `Darts hiss from the walls and strike you, ${n === 1 ? 'one' : n === 2 ? 'two' : 'three'} of them.`);
        break;
      }
      case 'pit':
        g.say(quick ? 'The floor drops away, and you catch the edge and haul yourself out.' : 'The floor drops away beneath you, and you fall into a pit.');
        if (!quick) {
          h.fall(t.deadly ? 6 : 3, cause, now);
          g.time += 600;
        }
        break;
      case 'blade':
        h.hurt({ kind: 'cut', sev: quick ? 3 + rnd() * 3 : 7 + rnd() * 8, cause, region: ['legs', 'arms', 'torso'], deep: quick ? 0 : 0.3, now });
        if (/jaw|bear-trap|man-trap|snare/.test(t.text)) g.say(quick ? 'Iron jaws snap shut, and graze your leg as you snatch it back.' : 'Iron jaws snap shut on you and bite deep.');
        else g.say(quick ? 'A blade sweeps out, and you twist away with a shallow cut.' : 'A blade sweeps out of the wall and bites deep.');
        break;
      case 'fall':
        h.hurt({ kind: quick ? 'bruise' : 'crush', sev: quick ? 3 + rnd() * 3 : 6 + rnd() * 7, cause, region: quick ? 'arms' : ['torso', 'arms', 'head'], deep: quick ? 0 : 0.3, now });
        {
          const what = /cornice/.test(t.text) ? 'Snow' : /log|branch/.test(t.text) ? 'Timber' : 'Stone';
          g.say(quick ? `${what} comes down; you leap clear, but it clips your arm.` : `${what} comes crashing down on you.`);
        }
        break;
      case 'gas':
        h.choke(quick ? 0.1 : 0.3);
        g.say(quick ? 'A foul gas billows out; you hold your breath and stagger clear.' : 'A choking gas billows out around you.');
        break;
      case 'swarm':
        for (let i = 0; i < (quick ? 2 : 6); i++) h.hurt({ kind: 'stab', sev: 0.4 + rnd() * 0.5, cause: 'hornets', now });
        if (!quick) h.envenom(0.12);
        g.time += quick ? 10 : 60;
        g.say(quick ? 'A hornets\' nest comes down and bursts; you run, stung twice.' : 'A hornets\' nest comes down on your head and bursts, and you run blind through a cloud of stings.');
        break;
      case 'needle':
        if (t.deadly && !quick) {
          h.envenom(1.2);
          g.say('A needle pricks your finger, and a burning numbness creeps up your arm: poison.');
        } else {
          const needs = this.s.needs();
          if (needs) needs.d.fatigue = Math.min(140, needs.d.fatigue + (quick ? 10 : 30));
          g.say(quick ? 'A needle springs out; you snatch your hand back just in time, but it scratches you.' : 'A needle pricks your finger, and a heavy numbness spreads through you.');
        }
        break;
      case 'alarm':
        for (let i = 0; i < 6; i++) g.onNoise('door', t.x, t.y, t.z, g.facing);
        g.say('A bell clangs somewhere deeper in, and goes on clanging. Whatever lives here knows you have come.');
        break;
      case 'cage': {
        const out = check(a, 'athletics', { difficulty: DC.routine, now });
        g.time += out.ok ? 900 : 2700;
        g.say(out.ok ? 'Iron crashes down and shuts you in; you heave it up again at last.' : 'Iron crashes down and shuts you in. It is long and weary work to win free.');
        break;
      }
      case 'ward':
        h.hurt({ kind: 'burn', sev: quick ? 2 : 4 + rnd() * 3, cause, region: 'hands', now });
        g.say('A sign flares with cold fire, and pain sears your hands.');
        break;
    }
  }

  // ---- The skill menu -------------------------------------------------------------------------

  /** The chance (0 to 100) of disarming a trap, and the help or hindrance of Artificing. */
  private disarmChance(t: Trap): { chance: number; dc: number; mods: Mod[] } {
    const a = this.s.player!;
    const dc = DC.routine + (t.complex ? 15 : 0) + (t.deadly ? 10 : 0);
    const art = a.get(Skills)?.effective('artificing') ?? 0;
    const mods: Mod[] = t.complex ? [art > 0 ? { why: 'your artificing', value: Math.round(art / 3) } : { why: 'a mechanism you do not understand', value: -20 }] : [];
    return { chance: Math.round(chanceFor(a, 'trapping', { difficulty: dc, mods }).chance), dc, mods };
  }

  actions(x: number, y: number): TileAction[] {
    const g = this.g, out: TileAction[] = [];
    if (!this.s.player || this.s.state.mode !== 'local') return out;
    if (x === g.px && y === g.py) out.push({ id: 'search', label: 'Search about for traps and hidden things, 10 min (Trapping)' });
    this.about();
    const t = this.traps.get(tileKey(x, y, g.z));
    const st = t && this.state(t);
    if (t && st === 'found') {
      const c = this.disarmChance(t);
      out.push({ id: 'disarm', label: `Disarm the trap${t.complex ? ', a mechanism' : ''} (Trapping: ${c.chance} in 100)` });
      if (!t.inLock && !(x === g.px && y === g.py)) {
        const prod = PRODS.find((p) => this.count(p));
        out.push({ id: 'prod', label: `Set the trap off from a step away${prod ? ` with your ${prod}` : ''}`, why: prod ? null : 'You need a pole, a staff, a spear or a stick.' });
      }
    }
    return out;
  }

  async act(id: string, x: number, y: number): Promise<void> {
    const g = this.g, a = this.s.player;
    if (!a) return;
    if (id === 'search') return this.search();
    const t = this.traps.get(tileKey(x, y, g.z));
    if (!t || this.state(t) !== 'found' || cheb(t, g.px, g.py) > 1) return;
    if (id === 'prod') {
      this.s.sites.traps.set(t.k, 'sprung');
      g.map.setObjectAt(t.x, t.y, t.z, objectId('trap_sprung')!);
      g.time += 30;
      g.say(t.kind === 'alarm' ? 'You set the trap off from a step away: a bell starts clanging deeper in.' : t.kind === 'gas' ? 'You set the trap off from a step away, and back off from the gas that billows out.' : 'You set the trap off from a step away. It goes off harmlessly.');
      if (t.kind === 'alarm') for (let i = 0; i < 6; i++) g.onNoise('door', t.x, t.y, t.z, g.facing);
      this.s.advance(0);
      return;
    }
    if (!(await this.spend(DISARM_S, 'Disarming the trap'))) return;
    const c = this.disarmChance(t);
    const r = check(a, 'trapping', { difficulty: c.dc, mods: c.mods, now: g.time });
    if (r.ok || r.grade === 'near') {
      this.s.sites.traps.set(t.k, 'disarmed');
      if (!t.inLock) g.map.setObjectAt(t.x, t.y, t.z, 0);
      g.say('You work the trap loose, and it is harmless now.');
    } else if (r.grade === 'fumble') {
      g.say('Your hand slips.');
      this.spring(t, true);
    } else g.say('You cannot see how to make the trap safe, not yet.');
    g.refresh();
    this.s.advance(0);
  }
}
