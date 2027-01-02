/**
 * The game's rules for Phase 2: one wanderer on the local map, moving a tile at a time. Every
 * action takes time on the game clock; sight is worked out after each one (rot.js shadowcasting).
 */
import { ICE_SHOWS, type Wet } from './weather/wet';
import { FOV } from 'rot-js';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { GROUND_TILES, OBJECT_TILES, objectId, type Facing, type TileDef } from '@worldforge/core/local/tiles';
import { GameMap } from './map';
import { Ground, inView } from './ground';
import type { FocusView } from './wanderer/focus';
import { Camps } from './camping/camp';
import type { Activity } from '../actors/components';
import { itemName } from '../actors/items/item';
import { Discovery, FOOT_SIGHT_M } from './discovery';
import type { LocalSite } from '../worker/protocol';
import { bearing, cap, compassWord, Dice } from '../util';
import { LEVEL_M, levelWords, overGround, stepBetween } from './draw/levels';
import { greatTreeAt, greatWords, treeAt, treetops, treeWords } from './draw/trees';
import type { FigureSpec } from '@worldforge/core/local/figures';
import { STAIRS_DOWN, STAIRS_UP } from '../world/paths';


/** Seconds an action takes. */
export const STEP_S = 1.2;
export const DIAG_S = 1.7;
export const DOOR_S = 2;
export const WAIT_S = 5;
/** Seconds to swim a tile of deep water. */
export const SWIM_S = 4;
/** Seconds to go up or down a flight of stairs or a ladder (a level). */
export const STAIRS_S = 4;
/** Seconds more to slip diagonally between two trees (or bushes, or boulders). */
export const SQUEEZE_S = 2;
/** Seconds more to cross a tile of mud, and a puddle (game/weather/wet.ts). */
export const MUD_S = 0.8, PUDDLE_S = 0.2;
/** Seconds more to go up a ramp (a level), and down one. */
export const RAMP_UP_S = 1.5;
export const RAMP_DOWN_S = 0.4;

/** How a climb went (game/wanderer/practice.ts): whether the wanderer got there, and the seconds it took. */
export interface Climb {
  ok: boolean;
  seconds: number;
}

/**
 * Up a tree or on top of a wall (game/field/climbing.ts): what, how high (m), and its words. Aloft, the
 * wanderer stands on its tile; they see over the ground and the treetops about; a step to the
 * ground is a climb down, and on a wall a step along it walks its top.
 */
export interface Aloft {
  kind: 'tree' | 'wall';
  m: number;
  /** "the oak", "the town wall". */
  what: string;
}

/** Levels one can look up with nothing tall about (a house's floors and roof). */
const LOOK_UP = 4;
/** Tree tiles (seen over from up a tree), and walls that can be walked along on top. */
export const TREE_OBJECTS = new Set(['tree_broadleaf', 'tree_conifer', 'tree_palm', 'tree_jungle', 'tree_dead', 'tree_mangrove', 'tree_birch', 'great_trunk']);
export const WALL_TOPS = new Set(['town_wall', 'palisade', 'ruin_wall']);
/** How far the wanderer sees by day, in tiles. */
export const SIGHT = 30;
/** Things that give light, and how far it reaches (tiles). */
/** What a bird's form flies over (groups of objects; Stage M10). */
const FLOWN_OVER = new Set(['hedge', 'fence', 'stakes', 'crevasse']);
export const LIGHTS: Record<string, number> = { campfire: 7, hearth: 6, forge: 6, oven: 3, candle: 3, brazier: 5, wall_torch: 5, gate_tower: 5, glowcap: 2, crystal: 1, mote: 5, spell_flames: 5, radiance: 4, acid_pool: 1 };
/** Tiles each people who see in the dark see (by their culture's template; docs/design/underworld.md, U1). */
export const DARK_SIGHT: Record<string, number> = { dwarven: 6, greydwarf: 8, shadowelf: 8, deepgnome: 7, fungusfolk: 6 };
/** How lit the dark is to one who sees in it (dim, enough to walk and see who comes). */
export const DARK_SIGHT_LIGHT = 0.14;
/** Ground that gives light (molten lava; backlog R1). */
export const GROUND_LIGHTS: Record<string, number> = { lava: 4 };
/** The farthest any light reaches (tiles). */
const LIGHT_MAX = Math.max(...Object.values(LIGHTS), ...Object.values(GROUND_LIGHTS), 8);

/** A line said again within this many lines and game seconds is merged with the earlier one (Game.say). */
export const SAY_MERGE_LINES = 4, SAY_MERGE_S = 600;

export interface Hud {
  place: string;
  /** The region about the wanderer, where they know its name (game/travel/regions.ts). */
  region?: string | null;
  where: string;
  clock: string;
  /** The log: each line's clock, words, numbers behind it and tone; how many times it was said (merged), and when last (game seconds). */
  log: { t: string; text: string; tip?: string; tone?: LogTone; n?: number; at?: number }[];
  look: string[];
  mode: 'play' | 'look' | 'open' | 'close' | 'cut' | 'talk' | 'menu';
  loading: number;
  /** The town or city the wanderer is in (for its city view), if any. */
  town?: { id: string; name: string; tier: string } | null;
  /** The delve or grey dwarf hold whose halls the wanderer is in below the land (its hall view, U4), if any. */
  halls?: { id: string; name: string } | null;
  /** The settlement the wanderer is in, any village, town or city (for the law), if any. */
  settlement?: { id: string; name: string; tier: string } | null;
  /** The place of note the wanderer is at on foot (a tavern, an inn, a market, a shop, a temple), to use as from the city view. */
  here?: { id: string; name: string; kind: string; lon: number; lat: number } | null;
  /** A spell of work under way (game/field/fieldcraft.ts, `work`), in words, to show with a way to stop it. */
  task?: string | null;
}

const vkey = (x: number, y: number) => (x + 1048576) * 2097152 + (y + 1048576);
/** Ways in from the land, pointed out when first seen (and marked on the map). */
export const WAYS_IN = new Set(['dungeon_entrance', 'mine_entrance', 'cave_mouth']);
/** Open air on a level of the deep (U11: core local/tiles.ts). */
export const AIR_GROUND = GROUND_TILES.findIndex((t) => t.name === 'air');
/** How far up or down (levels) a way may lead. */
const WAY_REACH = 48;
/** A way down, in words (for "You go down ..."). */
const WAY_WORDS: Record<string, string> = {
  stairs_up: 'the stairs', stairs_down: 'the stairs', stairs_spiral: 'the spiral stair', ladder_up: 'the ladder', ladder_down: 'the ladder',
  dungeon_entrance: 'the steps', mine_entrance: 'the mine shaft', cave_mouth: 'the cave passage', grate: 'the ladder under the grate', well: 'the well rope',
};
const DIRS8: [number, number][] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

/** A person on the map, as drawn: where, facing which way, awake or asleep, and their figure. */
export interface ShownPerson {
  x: number;
  y: number;
  z: number | null;
  facing: Facing;
  where: string;
  /** In talk with the wanderer: standing still. */
  talking?: boolean;
  figure: FigureSpec;
}

/** An animal on the map, as drawn: where (and how high, for a bird), its species and what it is doing. */
export interface ShownAnimal {
  x: number;
  y: number;
  alt: number;
  perched: boolean;
  facing: Facing;
  species: string;
  moving: boolean;
  sleeping: boolean;
}

/** How a line of the log is marked: a blow or shot that landed, one the wanderer took, a miss, a kill. */
export type LogTone = 'hit' | 'hurt' | 'miss' | 'kill';

/**
 * Effects over the map (game/draw/renderer.ts): words rising over a tile (a hit, a miss; `row` lifts one
 * above another on the same tile), a missile in flight from one tile to another, a flash where a blow
 * lands, and the wanderer's lunge toward a foe.
 */
export type FxSpec =
  /** Words said, in a bubble over the one who says them (`who`: followed as they move), for `ms`. */
  | { kind: 'bubble'; who: { x: number; y: number; z: number | null }; text: string; ms: number }
  | { kind: 'float'; x: number; y: number; text: string; color: number; row?: number }
  | { kind: 'shot'; from: [number, number]; to: [number, number]; ms: number; color?: number }
  | { kind: 'flash'; x: number; y: number; color?: number }
  | { kind: 'lunge'; dx: number; dy: number };
export type Fx = FxSpec & { t0: number };

/** What a form of mist seeps through (Stage M14). */
const SEEPS = new Set(['door', 'door_locked', 'bars', 'grate', 'portcullis', 'gate']);

export class Game {
  px: number;
  py: number;
  /**
   * The floor the wanderer is on: a level (a building's upper storey or cellar), or null on the
   * ground (whose level is the ground's own, game/draw/levels.ts). Set with setFloor.
   */
  z: number | null = null;
  /** The way the wanderer faces (the last way they moved, or turned to). */
  facing: Facing = 's';
  /** The tile the last step was taken from (to step back to: game/terrain-hazards.ts). */
  from: [number, number] = [0, 0];
  /** Steps taken (a count, so that the map can show a single step as a walk from tile to tile). */
  steps = 0;
  /** Game time, seconds since the start (day 1, 08:00). */
  time = 8 * 3600;
  readonly visible = new Set<number>();
  /** What of the world has been discovered (the travel map's clouds lift from it). */
  readonly discovery = new Discovery();
  /** The look cursor (look mode). */
  cursor: [number, number] | null = null;
  /** Aiming (the shoot menu): the cursor is the target, marked as such, and the others it could be, numbered. */
  aiming = false;
  targets: { x: number; y: number; label: string }[] = [];
  private fov: InstanceType<typeof FOV.PreciseShadowcasting>;
  /** Where light is being cast from (its own tile lets it out), and the reach of light from it (from play, 11 December 2026). */
  private lightFrom: [number, number] = [0, 0];
  private lightFov: InstanceType<typeof FOV.PreciseShadowcasting>;
  /** Called when something on screen changed. */
  onChange: () => void = () => {};
  /** Things left on the map (game/ground.ts). */
  readonly ground = new Ground();
  /** Camps made and kept (game/camping/camp.ts). */
  readonly camps = new Camps();
  /** The game's own saved stream of chance (events on the road), seeded from the game's id by the session. */
  readonly dice = new Dice(0);
  /** How much slower the wanderer's load (and state) makes moving (actors/items/inventory.ts, actors/needs.ts). */
  loadSlow: (st?: { way: string; biome: number }) => number = () => 1;
  /** In the saddle (game/travel/riding.ts): the mount's picture, or null on foot; and why it will not take a pace ('' when that is told, null if it will). */
  mounted: () => string | null = () => null;
  balks: (x: number, y: number, quiet: boolean) => string | null = () => null;
  /** The species of a beast's form the wanderer is in (game/magic/shapes.ts), drawn in place of their figure; null in their own. */
  shapeOf: () => string | null = () => null;
  /** Whether the wanderer can only crawl (actors/health.ts): told now and then, and no running. */
  crawling: () => boolean = () => false;
  /** What the wanderer has been doing since the clock was last told (for needs and fatigue). */
  activity: Activity = 'rest';
  /** How well they sleep, while sleeping. */
  sleepQuality = 0.6;
  /** Called whenever the clock may have moved (after every action and travel step). */
  onTime: (time: number) => void = () => {};
  /** Walking into a fence (game/combat/feats.ts, `bump`): gone over, or told of; null if it is none. */
  onFence: (x: number, y: number) => boolean | null = () => null;
  /** Climbs a rock face (or a tree, a wall) of so many metres, up or down (game/wanderer/practice.ts); none: it cannot be climbed. */
  climb: ((metres: number, up: boolean, o?: { what?: string; kind?: 'face' | 'tree' | 'wall' }) => Climb) | null = null;
  /** A climb's odds: getting there, and falling (in 100). */
  climbOdds?: (metres: number, up: boolean) => { there: number; fall: number };
  /** Up a tree or on a wall (game/field/climbing.ts), or null. */
  aloft: Aloft | null = null;
  /** The wanderer's figure on the map (core local/figures.ts; set by the session from the character). */
  figure: () => FigureSpec = () => ({ kind: 'human', female: false, skin: '#d8b090', hair: { style: 'short', colour: '#5a3a20' }, beard: { style: 'none', colour: '#5a3a20' }, wear: [{ shape: 'trousers', colour: '#6a5a46' }, { shape: 'tunic', colour: '#5f6f86' }] });
  /** Someone standing on a tile and floor (world/population.ts): their name, and what can be told of them. */
  personAt: (x: number, y: number, z: number | null) => { name: string; lines: string[] } | null = () => null;
  /** The wanderer walks into someone (world/population.ts): what happens, in words (none: they are in the way). */
  onBump: (x: number, y: number, z: number | null) => string | null = () => null;
  /** One of the wanderer's own on a tile: they change places, and the way is clear (game/party/party.ts). */
  onSwap: (x: number, y: number, z: number | null) => boolean = () => false;
  /** The wanderer makes a noise (a step, a door), for those about to hear and the ground to take their tracks. */
  onNoise: (kind: 'step' | 'door', x: number, y: number, z: number | null, dir: Facing) => void = () => {};
  /** The tracks on a tile, as the wanderer reads them (none: none seen), and how many there are (for drawing). */
  tracksText: (x: number, y: number, z: number | null) => string | null = () => null;
  /** Negative: only faint signs, seen by a skilled tracker (the count). */
  tracksOn: (x: number, y: number, z: number | null) => number = () => 0;
  /** Moving quietly (Shift+S): slower, quieter, harder for animals to see (world/fauna.ts). */
  sneaking = false;
  /** An animal of the wanderer's level on a tile, in words (world/fauna.ts); none if none (or only a bird flying over). */
  animalAt: (x: number, y: number) => string[] | null = () => null;
  /** The name of the region about the wanderer, if they know it (game/travel/regions.ts). */
  regionName: () => string | null = () => null;
  /** The posts and pegs of the wanderer's homesteads (game/home/homestead.ts), for drawing; and what they are, in words. */
  homeMarks: () => { posts: [number, number][]; sites: { x0: number; y0: number; w: number; h: number; door: [number, number] }[] } | null = () => null;
  markWords: (x: number, y: number) => string | null = () => null;
  /** What the object on a tile is, in words, where the game knows more of it than its tile says (a herb patch noticed: game/field/herbs.ts). */
  objectWords: (x: number, y: number) => string | null = () => null;
  /** The wanderer walks into an animal: what happens, in words (none: there is none there). */
  /** Walking into a beast (running: `quiet`): what happens in words, or true when the wanderer strikes it (or, running, stops). */
  onBumpAnimal: (x: number, y: number, quiet?: boolean) => string | true | null = () => null;
  /** Whether there is blood on a tile (combat.md, stage 2), for drawing. */
  bloodOn: (x: number, y: number, z: number | null) => boolean = () => false;
  /** What happens shown over the map for a moment (the renderer draws and lets them go). */
  fx: Fx[] = [];

  /** Shows something happening: words over a tile, a missile's flight, a flash, a lunge. */
  effect(e: FxSpec): void {
    // (One bubble to a person: a new one takes the last one's place.)
    if (e.kind === 'bubble') this.fx = this.fx.filter((f) => f.kind !== 'bubble' || f.who !== e.who);
    this.fx.push({ ...e, t0: typeof performance !== 'undefined' ? performance.now() : 0 } as Fx);
    if (this.fx.length > 40) this.fx.splice(0, this.fx.length - 40);
  }

  /** The wanderer's snare on a tile (world/hunting.ts): set, baited, or with a catch in it. */
  snareAt: (x: number, y: number) => 'set' | 'baited' | 'caught' | null = () => null;
  /** The wanderer's set line or net on a water tile (world/fishing.ts), and whether it holds a fish. */
  lineAt: (x: number, y: number) => 'line' | 'net' | 'caught' | null = () => null;
  /** How far the wanderer sees in the dark (tiles; 0 for those who do not: the session sets it by their people). */
  darkSight: () => number = () => 0;
  /** Eyes elsewhere (Stage M12: A Beast's Eyes): a tile the wanderer also sees from, and how far. */
  eyesElsewhere: () => { x: number; y: number; r: number } | null = () => null;
  /** Where people known of live (game/town/whereabouts.ts): a tile, and a ring of doubt (tiles; 0 for the house itself). */
  knownMarks: () => { x: number; y: number; r: number }[] = () => [];
  /** Fires on the local map, and their smoke (game/weather/fires.ts), for the renderer. */
  fireMarks: () => { burn: [number, number][]; smoke: [number, number, number][] } = () => ({ burn: [], smoke: [] });
  /** What the wanderer makes out while attending (game/wanderer/focus.ts), for the renderer; null when not. And what seems to come from a tile, in words. */
  focus: () => FocusView | null = () => null;
  sensed: (x: number, y: number) => string | null = () => null;
  /** On the trail read and marked (game/field/hunt.ts). */
  trailAt: (x: number, y: number) => boolean = () => false;
  /** The animals of the wanderer's level, to be drawn. */
  animals: () => Iterable<ShownAnimal> = () => [];
  /** The people about, to be drawn (world/population.ts). */
  people: () => Iterable<ShownPerson> = () => [];
  /** Called when thorns scratch the wanderer (a small hurt, for the mood). */
  onScratch: () => void = () => {};
  /** Called after going up or down stairs or a ladder (a stumble, for the lame and the laden). */
  onClimbed: (up: boolean) => void = () => {};
  /**
   * A way up or down that leads to no level of the map: a way into the deep (game/deep/deep.ts), or
   * nowhere (`nowhere` says so).
   */
  /** Before a way up or down is taken: whether it is held (an endless dungeon made anew first: game/below/endless.ts). */
  beforeWay: (x: number, y: number, up: boolean) => boolean = () => false;
  onNowhere: (x: number, y: number, nowhere: string) => void = (_x, _y, nowhere) => this.say(nowhere);
  /** The puddle, ice or mud on a tile out of doors (the session, game/weather/wet.ts), and stepping onto it (`running`: in a run). */
  wetAt: (x: number, y: number) => Wet | null = () => null;
  onFooting: (w: Wet, running: boolean) => void = () => {};
  /** Ice on a tile of water (cm; the session, game/weather/wet.ts), and stepping onto it: true if it gave way (backlog W3). */
  iceAt: (x: number, y: number) => number = () => 0;
  onIce: (x: number, y: number, cm: number, running: boolean) => boolean = () => false;
  /** Set by what happens on a step (a fall on the ice) to end a run. */
  stopRun = false;
  /** Why a door cannot be opened (locked, or a hidden door taken for wall; game/below/locks.ts), or null. */
  barred: (x: number, y: number, name: string) => string | null = (_x, _y, name) => (name === 'door_secret' ? 'A stone wall blocks the way.' : null);
  /** The wanderer has stepped onto a tile (a trap there may go off: game/below/hidden.ts). */
  onStep: (x: number, y: number, z: number | null) => void = () => {};
  /** A heavy thing held is shoved out of the way of a step (game/field/hauling.ts): the words, if it will not go. */
  onShove: (x: number, y: number) => string | null = () => null;
  /** Whether the wanderer floats above the ground (game/magic/magic.ts). */
  levitating: () => boolean = () => false;
  /** Held fast by magic (Stage M10): no step can be taken (other deeds can). */
  heldFast: () => boolean = () => false;
  /** Held by something on the ground, the try at winning free, and what is said of a hazard before the first step into it (game/below/ground-hazards.ts). */
  snared: () => boolean = () => false;
  struggle: () => void = () => {};
  wary: (x: number, y: number, z: number | null, quiet: boolean) => string | null = () => null;
  /** Blinded by magic (Stage M10): only what is beside the wanderer is seen. */
  blinded: () => boolean = () => false;
  /** In a bird's form (Stage M10): over hedges, fences and stakes, as over water. */
  flying: () => boolean = () => false;
  /** A form of mist (Stage M14): through doors, bars, grates and portcullises as through air. */
  seeps: () => boolean = () => false;
  /** Craft on the water (game/water/boats.ts; water.md, W2): the craft on a tile, a step aboard (null: an ordinary step), and a step off one. */
  craftAt: (x: number, y: number) => string | null = () => null;
  craftStep: (nx: number, ny: number) => { moved: boolean; seconds: number; text?: string } | null = () => null;
  offCraft: (x: number, y: number) => void = () => {};
  /** A warning before swimming out into deep water with poor odds (game/session.ts; water.md, W1), or null; and the tile last warned of. */
  swimWarn: () => string | null = () => null;
  private swimAsk: { x: number; y: number } | null = null;
  /** Whether a tile is alight (game/weather/fires.ts): walking into it is warned of once (from play, 18 December 2026). */
  burningAt: (x: number, y: number) => boolean = () => false;
  private fireAsk: { x: number; y: number } | null = null;
  /** In a swimming beast's form (Stage M10): deep water swum at a walk, and without tiring. */
  swimmer: () => boolean = () => false;
  /**
   * A step while aloft: along a wall's top to more of it, or down to the ground by a climb (a fall
   * from the height if it goes badly). Somewhere that cannot be stood on, there is no way down.
   */
  private moveAloft(nx: number, ny: number): boolean {
    const up = this.aloft!;
    const there = OBJECT_TILES[this.map.object(nx, ny)]?.name ?? '';
    if (up.kind === 'wall' && WALL_TOPS.has(there)) {
      this.px = nx;
      this.py = ny;
      this.steps++;
      this.time += STEP_S * 1.5 * this.loadSlow();
      this.updateHud();
      return true;
    }
    if (!this.pass(nx, ny) || this.personAt(nx, ny, this.z)) {
      this.say(`There is nowhere to climb down to there.`);
      return false;
    }
    const c = this.climb?.(up.m, false, { what: up.what, kind: up.kind }) ?? { ok: true, seconds: 20 };
    this.time += c.seconds;
    this.activity = 'work';
    if (!c.ok) return true;
    this.aloft = null;
    this.px = nx;
    this.py = ny;
    this.steps++;
    this.updateHud();
    return true;
  }

  /** A rock face the wanderer has walked into once: walking into it again climbs it. */
  private face: { x: number; y: number } | null = null;

  constructor(readonly map: GameMap, start: [number, number], readonly sites: LocalSite[], readonly startName: string, readonly hud: Hud) {
    [this.px, this.py] = start;
    // A camp is at the level it was made on: the land, or a cavern or tunnel of the deep.
    this.camps.zNow = () => this.z;
    // Up a tree, the treetops about do not hide what lies beyond them.
    this.fov = new FOV.PreciseShadowcasting((x: number, y: number) => (x === this.px && y === this.py) || this.map.transparent(x, y) || (!!this.aloft && TREE_OBJECTS.has(OBJECT_TILES[this.map.object(x, y)]?.name ?? '')), { topology: 8 });
    // Light spreads from its source as sight does, stopped by walls; whether the wanderer sees the source does not matter.
    this.lightFov = new FOV.PreciseShadowcasting((x: number, y: number) => (x === this.lightFrom[0] && y === this.lightFrom[1]) || this.map.transparent(x, y), { topology: 8 });
    this.say(`You stand in ${startName}.`);
  }

  /** Puts the wanderer on a floor (null: the ground); the map and what lies about are read on it. */
  setFloor(z: number | null): void {
    this.z = z;
    this.map.floor = z;
    this.ground.floor = z;
  }

  /** The level the wanderer stands on: their floor's, or the ground's under them. */
  get level(): number {
    return this.z ?? this.map.level(this.px, this.py);
  }

  /** The light out of doors and how far it lets the wanderer see (tiles); set as the sky changes (game/weather/weather.ts). */
  ambient = { light: 1, range: SIGHT };
  /** How far a light the wanderer carries reaches (tiles; 0 none). */
  carriedLight: () => number = () => 0;
  /** Ways in (cave mouths, dungeons' steps, mine shafts) already pointed out, by tile. */
  private noticed = new Set<number>();
  /** Light on each visible tile (negative: firelight). */
  private lit = new Map<number, number>();

  /**
   * The first thing found about the wanderer, underfoot then ring by ring out to `r` tiles: `f`
   * is asked of each tile and the first answer that is not empty is returned (or null).
   */
  nearby<T>(r: number, f: (x: number, y: number) => T | null | undefined | false): T | null {
    for (let ring = 0; ring <= r; ring++) {
      for (let dy = -ring; dy <= ring; dy++) for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const v = f(this.px + dx, this.py + dy);
        if (v) return v;
      }
    }
    return null;
  }

  /** A thing on the map of one of these names, underfoot or within `r` tiles (1: beside): its tile. */
  besideObject(names: Iterable<string>, r = 1): TileDef | null {
    const all = new Set(names);
    return this.nearby(r, (x, y) => {
      const o = OBJECT_TILES[this.map.object(x, y)];
      // (An oven or a forge of the wanderer's own is cold between its firings: no fire to cook or warm at.)
      return o && all.has(o.name) && !(all.has('hearth') && this.coldAt(x, y)) ? o : null;
    });
  }

  /** Whether a fireplace on the map is one of the wanderer's own works, standing cold (game/home/home-works.ts). */
  coldAt: (x: number, y: number) => boolean = () => false;

  isVisible(x: number, y: number): boolean {
    return this.visible.has(vkey(x, y));
  }

  /** Asks for the chunks round the wanderer, and works out sight. */
  refresh(): void {
    const r = SIGHT + CHUNK / 2;
    this.map.want(this.px - r, this.py - r, this.px + r, this.py + r);
    this.discovery.reveal(this.px, this.py, FOOT_SIGHT_M);
    this.computeSight();
    this.updateHud();
    this.onChange();
  }

  /**
   * What can be seen (survival.md, Light sets sight): everything in line of sight within the range
   * the daylight (or moonlight, through cloud, fog and rain) allows, and beyond that whatever a
   * fire, hearth or carried light lights up. Each visible tile keeps how lit it is (0 to 1), and
   * whether by firelight, for drawing.
   */
  private computeSight(): void {
    this.visible.clear();
    this.lit.clear();
    const range = Math.max(1.5, Math.min(SIGHT, this.ambient.range));
    const cand: [number, number][] = [];
    this.fov.compute(this.px, this.py, SIGHT, (x: number, y: number) => {
      if (this.map.loaded(x, y)) cand.push([x, y]);
    });
    // Fires, lamps and glowing fungus, molten lava, and the light carried: each lights what it can
    // reach, seen or not (from play, 11 December 2026: a hearth round a corner lit nothing).
    const sources: [number, number, number][] = [];
    const reach = SIGHT + LIGHT_MAX;
    for (let y = this.py - reach; y <= this.py + reach; y++) for (let x = this.px - reach; x <= this.px + reach; x++) {
      if (!this.map.loaded(x, y)) continue;
      const r = LIGHTS[OBJECT_TILES[this.map.object(x, y)]?.name ?? ''] ?? GROUND_LIGHTS[GROUND_TILES[this.map.ground(x, y)]?.name ?? ''];
      if (r) sources.push([x, y, r]);
    }
    const carried = this.carriedLight();
    if (carried) sources.push([this.px, this.py, carried]);
    const firelight = new Map<number, number>();
    for (const [sx, sy, r] of sources) {
      this.lightFrom = [sx, sy];
      this.lightFov.compute(sx, sy, r, (x: number, y: number) => {
        const e = Math.hypot(x - sx, y - sy);
        if (e > r) return;
        const k = vkey(x, y), v = 1 - (e / r) * 0.7;
        if (v > (firelight.get(k) ?? 0)) firelight.set(k, v);
      });
    }
    // Heights about the wanderer, once, for sight over the ground.
    const R = SIGHT + 1, Wd = 2 * R + 1, heights = new Float64Array(Wd * Wd).fill(NaN);
    const elevAt = (x: number, y: number) => {
      const i = (y - this.py + R) * Wd + (x - this.px + R);
      let h = heights[i];
      if (Number.isNaN(h)) heights[i] = h = this.map.elev(x, y);
      return h;
    };
    const z = this.z;
    const dark = z !== null && z < this.map.level(this.px, this.py);
    for (const [x, y] of cand) {
      // On the ground, sight follows its height; on a floor, the floor is level.
      if (z === null && !overGround(this.px, this.py, x, y, elevAt, this.aloft?.m ?? 0)) continue;
      const d = Math.hypot(x - this.px, y - this.py);
      const fire = firelight.get(vkey(x, y)) ?? 0;
      // Below the land no daylight reaches: only fires and what the wanderer carries; and for the
      // peoples who see in the dark, a dim sight of what is near (docs/design/underworld.md, U1).
      let amb = d <= range && !dark ? this.ambient.light : 0;
      if (amb < DARK_SIGHT_LIGHT && d <= this.darkSight()) amb = DARK_SIGHT_LIGHT;
      if (amb <= 0 && fire <= 0 && d > 1.5) continue;
      // Blinded by magic: only what is beside the wanderer (Stage M10).
      if (d > 1.5 && this.blinded()) continue;
      this.visible.add(vkey(x, y));
      // A way in seen for the first time is pointed out, with where it lies.
      if (z === null && !this.noticed.has(vkey(x, y))) {
        const o = OBJECT_TILES[this.map.objectAt(x, y, null)];
        if (o && WAYS_IN.has(o.name)) {
          this.noticed.add(vkey(x, y));
          const name = this.map.tileAt(x, y, null)?.area ?? '';
          const m = Math.round(Math.hypot(x - this.px, y - this.py) * TILE_M);
          const where = m < 1 ? 'at your feet' : `${m} m ${compassWord(bearing(x - this.px, this.py - y))}`;
          this.say(`You see ${o.look}${name && !name.includes(':') ? ` (${name})` : ''}, ${where}${m < 1 ? '; > to go in' : ''}.`);
        }
      }
      // From a floor, past its edge (through a window), the ground below is what is seen.
      this.map.markSeenAt(x, y, z !== null && !this.map.hasFloor(x, y, z) ? null : z);
      this.lit.set(vkey(x, y), fire > amb ? -fire : Math.max(amb, 0.05));
    }
    // Through a bonded beast's eyes (Stage M12): what it sees in the light about it.
    const eyes = this.eyesElsewhere();
    if (eyes && !this.blinded()) {
      this.fov.compute(eyes.x, eyes.y, eyes.r, (x: number, y: number) => {
        if (!this.map.loaded(x, y) || Math.hypot(x - eyes.x, y - eyes.y) > eyes.r) return;
        const k = vkey(x, y), fire = firelight.get(k) ?? 0, amb = dark ? 0 : this.ambient.light;
        if (amb <= 0 && fire <= 0 && Math.hypot(x - eyes.x, y - eyes.y) > 1.5) return;
        this.visible.add(k);
        this.map.markSeenAt(x, y, z);
        if (!this.lit.has(k)) this.lit.set(k, fire > amb ? -fire : Math.max(amb, 0.05));
      });
    }
  }

  /** How lit a visible tile is (0 to 1), and whether by firelight rather than the sky. */
  lightAt(x: number, y: number): { level: number; fire: boolean } {
    const v = this.lit.get(vkey(x, y)) ?? 0;
    return { level: Math.abs(v), fire: v < 0 };
  }

  /**
   * Tells something in the log; a tip holds the numbers behind it (a blow's chance), shown on hover,
   * and `tone` marks a fight's line: a hit landed, one taken, a miss. The same line said again within
   * the last few lines and a few minutes (the weather turning back and forth) is moved to the end and
   * counted rather than written twice (from play, 29 November 2026); a fight's lines never are.
   */
  say(text: string, tip?: string, tone?: LogTone): void {
    const log = this.hud.log;
    let n = 1;
    if (!tone && !tip) {
      for (let i = log.length - 1; i >= Math.max(0, log.length - SAY_MERGE_LINES); i--) {
        const m = log[i];
        if (m.text !== text || m.tone || m.tip || this.time - (m.at ?? -Infinity) > SAY_MERGE_S) continue;
        n = (m.n ?? 1) + 1;
        log.splice(i, 1);
        break;
      }
    }
    log.push({ t: this.clockText(), text, at: this.time, ...(n > 1 ? { n } : {}), ...(tip ? { tip } : {}), ...(tone ? { tone } : {}) });
    if (log.length > 60) log.splice(0, log.length - 60);
  }

  clockText(): string {
    const day = Math.floor(this.time / 86400) + 1;
    const s = Math.floor(this.time % 86400);
    const hh = String(Math.floor(s / 3600)).padStart(2, '0'), mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    return `Day ${day}, ${hh}:${mm}`;
  }

  /** Water frozen hard enough to show and bear a person (out of doors, on the ground). */
  iced(x: number, y: number): boolean {
    return this.z === null && !!GROUND_TILES[this.map.ground(x, y)]?.water && this.iceAt(x, y) >= ICE_SHOWS;
  }

  /** The water underfoot at a tile, if any (none where it is frozen over). */
  waterAt(x: number, y: number): 'shallow' | 'deep' | undefined {
    const w = GROUND_TILES[this.map.ground(x, y)]?.water;
    return w && !this.iced(x, y) ? w : undefined;
  }

  /** Whether the wanderer is in deep water now. */
  inDeep(): boolean {
    // (Aboard a raft or a boat, not in the water: game/water/boats.ts.)
    return this.z === null && this.waterAt(this.px, this.py) === 'deep' && !this.craftAt(this.px, this.py);
  }

  /** Deep water can be swum (nothing on it, such as a boat, in the way). */
  private swim(x: number, y: number): boolean {
    return this.waterAt(x, y) === 'deep' && this.map.object(x, y) === 0 && this.map.loaded(x, y);
  }

  private pass(x: number, y: number): boolean {
    return this.map.passable(x, y) || this.swim(x, y) || (this.z === null && !!this.craftAt(x, y)) || (this.iced(x, y) && this.map.object(x, y) === 0) || (this.flying() && this.overFlown(x, y)) || (this.seeps() && SEEPS.has(OBJECT_TILES[this.map.object(x, y)]?.name ?? ''));
  }

  /** What a bird's form flies over (Stage M10): hedges, fences, stakes and cracks, on ground it could walk or swim. */
  private overFlown(x: number, y: number): boolean {
    const o = OBJECT_TILES[this.map.object(x, y)], gr = GROUND_TILES[this.map.ground(x, y)];
    return !!o && FLOWN_OVER.has(o.group ?? '') && (gr.pass || !!gr.water);
  }

  /** One step (or a bump: opening a door, or being stopped). Returns whether time passed. */
  move(dx: number, dy: number, quiet = false): boolean {
    const nx = this.px + dx, ny = this.py + dy;
    // Turn that way, whether or not the step can be taken (east or west on a diagonal).
    this.facing = dx > 0 ? 'e' : dx < 0 ? 'w' : dy < 0 ? 'n' : 's';
    if (!this.map.loaded(nx, ny)) {
      if (!quiet) this.say('The land there is still taking shape.');
      return false;
    }
    if (this.aloft) return quiet ? false : this.moveAloft(nx, ny);
    // Held fast by a spell (Stage M10).
    // Held by webs, a bog, vines (game/below/ground-hazards.ts): the step is a struggle to win free.
    if (this.snared()) {
      if (quiet) return false;
      this.struggle();
      this.activity = 'work';
      return true;
    }
    if (this.heldFast()) {
      if (!quiet) this.say('A spell holds you fast: you cannot take a step.');
      return false;
    }
    // A heavy thing held, walked at: it is pushed ahead (game/field/hauling.ts).
    const jam = quiet ? null : this.onShove(nx, ny);
    if (jam) {
      this.say(jam);
      return false;
    }
    const balk = this.personAt(nx, ny, this.z) ? null : this.balks(nx, ny, quiet);
    if (balk !== null) {
      if (balk) this.say(balk);
      return false;
    }
    const obj = OBJECT_TILES[this.map.object(nx, ny)];
    const who = this.onSwap(nx, ny, this.z) ? null : this.personAt(nx, ny, this.z);
    if (who) {
      // Walking into someone: they step aside (or say so), or, in a fight, are struck (the session says what happens, and the time it takes).
      const said = quiet ? null : this.onBump(nx, ny, this.z);
      if (!quiet && said !== '') this.say(said ?? `${who.name} is in the way.`);
      // One who stood aside has left the way clear: the wanderer walks on into it.
      if (quiet || said === '' || this.personAt(nx, ny, this.z)) return false;
    }
    // Walking into a beast: it gives way, or (in a fight) the wanderer strikes it, which takes its own time.
    const beast = this.onBumpAnimal(nx, ny, quiet);
    if (beast === true) return !quiet;
    if (beast) {
      if (!quiet) this.say(beast);
      this.time += STEP_S;
      return true;
    }
    // Aboard a raft, a punt or a boat (game/water/boats.ts; docs/design/water.md, W2): a step onto open water takes the craft along.
    const craft = this.z === null ? this.craftStep(nx, ny) : null;
    if (craft) {
      if (craft.text && !quiet) this.say(craft.text);
      this.time += craft.seconds;
      if (!craft.moved) return craft.seconds > 0;
      this.from = [this.px, this.py];
      this.px = nx;
      this.py = ny;
      this.steps++;
      this.activity = 'work';
      this.onNoise('step', nx, ny, this.z, this.facing);
      this.onStep(nx, ny, this.z);
      return true;
    }
    // The wanderer's own pitfall (game/field/trapping.ts): they know it, and step round it.
    if (this.z === null && obj.name === 'pit_covered') {
      if (!quiet) this.say('That is your pitfall: you step round it.');
      return false;
    }
    // On a level of the deep (U11): a drop into open air is climbed down (or fallen); a rock face
    // with a floor above it is climbed up.
    if (this.z !== null && !this.pass(nx, ny) && !obj.toggle) {
      const ledge = this.ledgeAt(nx, ny);
      if (ledge) {
        if (quiet) return false;
        return this.climbLedge(nx, ny, ledge);
      }
    }
    if (!this.pass(nx, ny)) {
      if (obj.toggle) return this.toggle(nx, ny, true, quiet);
      const over = quiet ? null : this.onFence(nx, ny);
      if (over !== null) return over;
      if (!quiet) {
        const g = GROUND_TILES[this.map.ground(nx, ny)];
        // Off the edge of a floor: the earth below the land, the open air above it.
        if (this.z !== null && !this.map.hasFloor(nx, ny, this.z)) this.say(this.z < this.map.level(nx, ny) ? 'Solid rock blocks the way.' : 'There is only open air there.');
        else this.say(`${cap(obj.name !== 'none' ? obj.look : g.look)} blocks the way.`);
      }
      return false;
    }
    // Diagonally between two things that block: no room between two walls, but one can slip
    // past a tree, a bush or a boulder (more slowly).
    let squeeze = 0;
    if (dx && dy && !this.pass(this.px + dx, this.py) && !this.pass(this.px, this.py + dy)) {
      const a = OBJECT_TILES[this.map.object(this.px + dx, this.py)], b = OBJECT_TILES[this.map.object(this.px, this.py + dy)];
      if (!a?.gap && !b?.gap) {
        if (!quiet) this.say('There is no room to slip through.');
        return false;
      }
      squeeze = SQUEEZE_S;
    }
    // A rock face: walking into it again climbs it.
    const l0 = this.map.level(this.px, this.py), l1 = this.map.level(nx, ny);
    const step = this.z === null ? stepBetween(l0, l1) : 'level';
    let extra = step === 'ramp' ? (l1 > l0 ? RAMP_UP_S : RAMP_DOWN_S) : 0;
    if (step === 'cliff') {
      if (quiet) return false;
      const up = l1 > l0, m = Math.abs(this.map.elev(nx, ny) - this.map.elev(this.px, this.py));
      if (!this.climb) {
        this.say(up ? 'A rock face blocks the way.' : 'The ground drops away sheer.');
        return false;
      }
      if (!this.face || this.face.x !== nx || this.face.y !== ny) {
        this.face = { x: nx, y: ny };
        this.say(up ? `A rock face rises ${m} m above you. Walk into it again to climb it${this.odds(m, true)}.` : `The ground drops away ${m} m below you. Walk on again to climb down${this.odds(m, false)}.`);
        return false;
      }
      this.face = null;
      const c = this.climb(m, up);
      this.activity = 'work';
      if (!c.ok) {
        this.time += c.seconds;
        return true;
      }
      extra = c.seconds;
    }
    this.face = null;
    // Out into deep water with poor odds (docs/design/water.md, W1): warned once, then a second step swims out.
    if (!quiet && this.z === null && !this.swimmer() && !this.levitating() && this.waterAt(this.px, this.py) !== 'deep' && this.swim(nx, ny) && !(this.iced(nx, ny))) {
      const warn = this.swimWarn();
      if (warn && (!this.swimAsk || this.swimAsk.x !== nx || this.swimAsk.y !== ny)) {
        this.swimAsk = { x: nx, y: ny };
        this.say(warn);
        return false;
      }
    }
    this.swimAsk = null;
    // Into open flames: warned once, then a second step walks in.
    if (!quiet && this.z === null && this.burningAt(nx, ny) && !this.burningAt(this.px, this.py)) {
      if (!this.fireAsk || this.fireAsk.x !== nx || this.fireAsk.y !== ny) {
        this.fireAsk = { x: nx, y: ny };
        this.say('The ground ahead is alight: step again to walk into the flames.');
        return false;
      }
    }
    this.fireAsk = null;
    // Into webs, brambles, a bog: the same.
    const wary = this.wary(nx, ny, this.z, quiet);
    if (wary !== null) {
      if (wary) this.say(wary);
      return false;
    }
    const area0 = this.areaAt(this.px, this.py);
    const wasWet = this.z === null ? this.waterAt(this.px, this.py) : undefined;
    this.from = [this.px, this.py];
    this.px = nx;
    this.py = ny;
    this.steps++;
    const g = GROUND_TILES[this.map.ground(nx, ny)];
    // Onto ice: it bears the wanderer, or gives way (the session says, and keeps the hole).
    const ice = this.z === null && g.water ? this.iceAt(nx, ny) : 0;
    let water = this.z === null ? (ice >= ICE_SHOWS ? undefined : g.water) : g.water;
    // Stepping aboard a raft or a boat: dry (game/water/boats.ts); stepping off one leaves it moored.
    const boarding = this.z === null ? this.craftAt(nx, ny) : null;
    if (boarding) water = undefined;
    const leaving = this.z === null ? this.craftAt(this.from[0], this.from[1]) : null;
    if (leaving && !boarding) this.offCraft(this.from[0], this.from[1]);
    if (boarding && !quiet && !leaving) this.say(`You step aboard the ${boarding === 'rowboat' ? 'rowing boat' : boarding}.`);
    // Floating above it by magic (game/magic/magic.ts, Stage M5), the wanderer goes over water dry.
    if (water && this.levitating()) water = undefined;
    if (ice >= ICE_SHOWS && this.onIce(nx, ny, ice, quiet)) water = g.water;
    // Pushing through a bush or scrub takes longer, and thorns may scratch.
    const through = OBJECT_TILES[this.map.object(nx, ny)];
    // Mud underfoot holds the feet; a puddle a little (game/weather/wet.ts).
    const wet = this.z === null && !g.water ? this.wetAt(nx, ny) : null;
    const footing = wet === 'mud_patch' ? MUD_S : wet === 'puddle' ? PUDDLE_S : 0;
    const swims = water === 'deep' && !this.swimmer();
    this.time += ((swims ? SWIM_S : dx && dy ? DIAG_S : STEP_S) + (step === 'cliff' ? 0 : extra) + squeeze + footing + (through?.slow ?? 0)) * this.loadSlow() + (step === 'cliff' ? extra : 0);
    if (wet) this.onFooting(wet, quiet);
    if (!quiet && this.crawling() && this.steps % 6 === 0) this.say(this.z !== null && this.z < 0 ? 'You crawl, dragging yourself over the stone.' : 'You crawl, dragging yourself along the ground.');
    if (through?.hurt && this.dice.random() < through.hurt) {
      this.say(`The ${through.name === 'scrub' ? 'thorny scrub' : through.name} scratches you.`);
      this.onScratch();
    }
    if (step !== 'cliff') this.activity = swims ? 'swim' : this.mounted() ? 'rest' : 'walk';
    if (water !== wasWet && !quiet) {
      if (water === 'deep') this.say('You swim out into deep water.');
      else if (water === 'shallow') this.say('You wade into the water.');
      else if (wasWet) this.say('You climb out onto dry ground.');
    }
    const area1 = this.areaAt(nx, ny);
    if (area1 !== area0 && area1) this.say(`${cap(area1)}.`);
    this.onNoise('step', nx, ny, this.z, dx || dy ? (dx > 0 ? 'e' : dx < 0 ? 'w' : dy < 0 ? 'n' : 's') : this.facing);
    this.onStep(nx, ny, this.z);
    return true;
  }

  /** Runs in a direction until something is worth stopping for (all at once: for the tests; play runs a step at a time, game/field/fieldcraft.ts). */
  run(dx: number, dy: number): void {
    for (let n = 0; n < 60 && this.runStep(dx, dy, n); n++);
    this.refresh();
  }

  /**
   * One step of a run (the `n`th): whether the run goes on after it. It stops at deep water, at
   * anything in the way, on entering another area, and beside a door or a way up or down.
   */
  runStep(dx: number, dy: number, n: number): boolean {
    const area = this.areaAt(this.px, this.py);
    // Running does not carry on into deep water.
    if (n > 0 && this.swim(this.px + dx, this.py + dy) && !this.swim(this.px, this.py)) return false;
    this.stopRun = false;
    if (!this.move(dx, dy, n > 0)) return false;
    if (this.stopRun) return false;
    this.refreshSight();
    if (this.areaAt(this.px, this.py) !== area) return false;
    // Stop beside a door or a way down.
    for (const [ax, ay] of DIRS8) {
      const o = OBJECT_TILES[this.map.object(this.px + ax, this.py + ay)];
      if (o.toggle || o.name.endsWith('entrance') || o.name === 'cave_mouth' || STAIRS_UP.has(o.name) || STAIRS_DOWN.has(o.name)) return false;
    }
    return true;
  }

  private refreshSight(): void {
    this.computeSight();
  }


  /** Opens or closes a door (or gate) at a tile. */
  toggle(x: number, y: number, wantOpen: boolean | null, quiet = false): boolean {
    // A locked door (its key carried unlocks it), or a hidden door not yet found (game/below/locks.ts, game/below/hidden.ts).
    const shut = this.barred(x, y, OBJECT_TILES[this.map.object(x, y)]?.name ?? '');
    if (shut) {
      if (!quiet) this.say(shut);
      return false;
    }
    const o = OBJECT_TILES[this.map.object(x, y)];
    if (!o.toggle) {
      if (!quiet) this.say('There is nothing there to open or close.');
      return false;
    }
    const opening = !o.pass;
    if (wantOpen !== null && wantOpen !== opening) {
      if (!quiet) this.say(`The ${o.name.startsWith('gate') ? 'gate' : 'door'} is already ${opening ? 'shut' : 'open'}.`);
      return false;
    }
    if (!opening && x === this.px && y === this.py) {
      this.say('You are standing in the way.');
      return false;
    }
    this.map.setObject(x, y, objectId(o.toggle)!);
    // Sneaking, it is eased on its hinges: slower, and much quieter.
    this.time += DOOR_S * (this.sneaking ? 3 : 1);
    this.onNoise('door', x, y, this.z, this.facing);
    this.say(`You ${opening ? (this.sneaking ? 'ease open' : 'open') : this.sneaking ? 'ease shut' : 'close'} the ${o.name.startsWith('gate') ? 'gate' : 'door'}.`);
    return true;
  }

  /** Steps over one lying in the way, onto the tile beyond (game/town/sleepers.ts). */
  stepOver(x: number, y: number, seconds: number): void {
    this.from = [this.px, this.py];
    this.px = x;
    this.py = y;
    this.steps++;
    this.time += seconds;
    this.activity = 'walk';
    this.onNoise('step', x, y, this.z, this.facing);
    this.onStep(x, y, this.z);
  }

  /**
   * A change of level beside the wanderer on a floor (U11): open air there, and the floor it drops
   * to (a level or more below); or a rock face there, and the floor on top of it (one to four levels
   * above). Null if neither.
   */
  ledgeAt(x: number, y: number): { to: number; up: boolean; m: number } | null {
    const z = this.z;
    if (z === null) return null;
    const AIR = AIR_GROUND;
    if (this.map.groundAt(x, y, z) === AIR) {
      for (let k = 1; k <= 16; k++) {
        const g = this.map.groundAt(x, y, z - k);
        if (!g || g === AIR) continue;
        const standable = this.map.passableAt(x, y, z - k) || !!GROUND_TILES[g]?.water;
        return standable ? { to: z - k, up: false, m: k * LEVEL_M } : null;
      }
      return null;
    }
    // A rock face: no floor here, or rock; with open floor on top of it. (Only under the open air
    // of a cavern or a drop: not through the rock between a hold's halls.)
    if (this.map.groundAt(this.px, this.py, z + 1) !== AIR) return null;
    const o = OBJECT_TILES[this.map.objectAt(x, y, z)];
    if (this.map.hasFloor(x, y, z) && o?.name !== 'rock_wall') return null;
    for (let k = 1; k <= 4; k++) {
      const g = this.map.groundAt(x, y, z + k);
      if (!g) continue;
      if (g === AIR) return null;
      return this.map.passableAt(x, y, z + k) ? { to: z + k, up: true, m: k * LEVEL_M } : null;
    }
    return null;
  }

  /** Climbs down a drop, or up a rock face, to the floor beyond it (the first time, says so). */
  private climbLedge(x: number, y: number, l: { to: number; up: boolean; m: number }): boolean {
    if (!this.climb) {
      this.say(l.up ? 'A rock face blocks the way.' : 'The floor ends at a drop.');
      return false;
    }
    if (!this.face || this.face.x !== x || this.face.y !== y) {
      this.face = { x, y };
      this.say(l.up ? `A rock face rises ${l.m} m above you, a ledge at its top. Walk into it again to climb it${this.odds(l.m, true)}.` : `The floor ends at a drop of ${l.m} m. Walk on again to climb down${this.odds(l.m, false)}.`);
      return false;
    }
    this.face = null;
    const c = this.climb(l.m, l.up, { what: l.up ? 'the rock face' : 'the drop' });
    this.activity = 'work';
    this.time += c.seconds;
    if (!c.ok) return true;
    this.setFloor(l.to);
    this.px = x;
    this.py = y;
    this.steps++;
    const area = this.areaAt(x, y);
    if (area) this.say(`${cap(area)}.`);
    this.updateHud();
    return true;
  }

  /** The way up (or down) underfoot, or a well beside the wanderer to climb down: its tile and where. */
  wayHere(up: boolean): { def: TileDef; x: number; y: number } | null {
    const ways = up ? STAIRS_UP : STAIRS_DOWN;
    const o = OBJECT_TILES[this.map.object(this.px, this.py)];
    if (o && ways.has(o.name) && o.name !== 'well') return { def: o, x: this.px, y: this.py };
    // A well's shaft goes down from the ground only (a well in a cistern below is only a well).
    if (!up && this.z === null) for (const [dx, dy] of DIRS8) {
      const w = OBJECT_TILES[this.map.object(this.px + dx, this.py + dy)];
      if (w?.name === 'well' && !w.pass) return { def: w, x: this.px + dx, y: this.py + dy };
    }
    return null;
  }

  /** The stairs or ladder underfoot (or a well beside) that lead up (or down), if any. */
  stairsHere(up: boolean): TileDef | null {
    return this.wayHere(up)?.def ?? null;
  }

  /**
   * Goes up (or down) the way underfoot (or the well beside) to the level it leads to: the nearest
   * above (or below) whose tile there is the way back down (or up), on a floor or on the ground,
   * however many levels lie between (a deep cave's passage, a sewer's ladder). Returns whether
   * the wanderer went (false if there is no such way, or it leads nowhere yet).
   */
  climbStairs(up: boolean): boolean {
    const way = this.wayHere(up);
    if (!way) return false;
    const { x, y, def } = way;
    if (this.beforeWay(x, y, up)) return false;
    const back = up ? STAIRS_DOWN : STAIRS_UP;
    let to: number | null | undefined;
    for (let n = 1; n <= WAY_REACH && to === undefined; n++) {
      const t = this.level + (up ? n : -n);
      const z = this.map.hasFloor(x, y, t) ? t : this.map.level(x, y) === t ? null : undefined;
      if (z === undefined) continue;
      const o = OBJECT_TILES[this.map.objectAt(x, y, z)];
      if (o && back.has(o.name)) to = z;
    }
    if (to === undefined) {
      const nowhere = `${cap(WAY_WORDS[def.name] ?? 'the way')} lead${WAY_WORDS[def.name]?.endsWith('s') ? '' : 's'} nowhere yet.`;
      // A way into the deep leads to its travel map (game/deep/deep.ts), which the session finds.
      if (this.map.loaded(x, y)) this.onNowhere(x, y, nowhere);
      else this.say('The way there is still taking shape.');
      return false;
    }
    this.setFloor(to);
    this.px = x;
    this.py = y;
    // Arriving on a way that cannot be stood on (a well): beside it.
    if (!this.map.passable(x, y)) {
      for (const [dx, dy] of DIRS8) if (this.map.passable(x + dx, y + dy)) {
        this.px = x + dx;
        this.py = y + dy;
        break;
      }
    }
    this.time += STAIRS_S * this.loadSlow();
    this.activity = 'walk';
    this.steps++;
    // A building's floors by name; a cave's or a dungeon's places by their own.
    const fw = this.floorWords(), area = this.areaAt(this.px, this.py);
    const dest = /floor|cellar|basement|attic/.test(fw) ? ` to ${fw}` : '';
    this.say(`You ${up ? 'climb' : 'go down'} ${WAY_WORDS[def.name] ?? 'the way'}${dest}.`);
    if (area && !dest) this.say(`${cap(area)}.`);
    this.onClimbed(up);
    return true;
  }

  /** The floor the wanderer is on, in words ("the first floor", "the cellar"). */
  floorWords(): string {
    const area = this.areaAt(this.px, this.py);
    // The building's floor names it ("Town house, first floor: bedroom").
    const m = /, ([^:,]+):/.exec(area) ?? /, ([^:,]+)$/.exec(area);
    if (this.z !== null && m) return `the ${m[1]}`;
    if (this.z === null) return GROUND_TILES[this.map.ground(this.px, this.py)]?.name.startsWith('floor_') ? 'the ground floor' : 'the ground';
    return '';
  }

  /**
   * Sets the wanderer on open ground near where they are, if they stand somewhere they could not
   * (after travelling, the travel map puts them at a chunk's middle). False until the chunks there
   * have come.
   */
  /** A climb's odds in words, told before it is tried. */
  private odds(m: number, up: boolean): string {
    const o = this.climbOdds?.(m, up);
    return o ? ` (${o.there} in 100; a fall, ${o.fall})` : '';
  }

  /** Open ground: walkable and out of doors (not a building's floor). */
  outdoors(x: number, y: number): boolean {
    return this.map.passable(x, y) && !GROUND_TILES[this.map.ground(x, y)].name.startsWith('floor_');
  }

  /**
   * Puts the wanderer on open ground out of doors near where they are (after travelling, or
   * arriving at a place in a town): never inside a building or a wall.
   */
  ensureFooting(): boolean {
    if (!this.map.loaded(this.px, this.py)) return false;
    // On a floor of a building (a saved game): stay there, if the floor is there to stand on.
    if (this.z !== null) {
      if (this.map.passable(this.px, this.py)) return true;
      // In the deep (a city of the deep: docs/design/underworld.md, U3) there is no ground above to
      // fall back to: the nearest floor at this level.
      if (this.z <= -60) {
        for (let r = 1; r <= 64; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !this.map.loaded(this.px + dx, this.py + dy) || !this.map.passable(this.px + dx, this.py + dy)) continue;
          this.px += dx;
          this.py += dy;
          this.refresh();
          return true;
        }
        return !this.map.loaded(this.px, this.py) ? false : true;
      }
      this.setFloor(null);
    }
    if (this.outdoors(this.px, this.py)) return true;
    for (let r = 1; r <= 64; r++) {
      let best: [number, number] | null = null, bd = Infinity;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = this.px + dx, y = this.py + dy;
        if (!this.map.loaded(x, y) || !this.outdoors(x, y)) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = [x, y];
        }
      }
      if (best) {
        [this.px, this.py] = best;
        this.refresh();
        return true;
      }
    }
    return true;
  }

  wait(): void {
    this.time += WAIT_S;
    this.say('You wait a moment.');
  }

  areaAt(x: number, y: number): string {
    return this.map.tile(x, y)?.area ?? '';
  }

  /** Where the wanderer is: the room, the settlement, or the wilds and the nearest place. */
  updateHud(): void {
    const t = this.map.tile(this.px, this.py);
    const mx = (this.px + 0.5) * TILE_M, my = -(this.py + 0.5) * TILE_M;
    let inside: LocalSite | null = null, nearest: LocalSite | null = null, nd = Infinity;
    // A city of the deep is about one only at its level; the land's towns only above the deep.
    const here = this.sites.filter((s) => (s.z === undefined ? this.z === null || this.z > -60 : this.z !== null && Math.abs(this.z - s.z) <= 20));
    for (const s of here) {
      const d = Math.hypot(s.x - mx, s.y - my);
      if (d < s.radiusM && (!inside || s.radiusM < inside.radiusM)) inside = s;
      if (d - s.radiusM < nd) {
        nd = d - s.radiusM;
        nearest = s;
      }
    }
    this.hud.place = t?.area ? cap(t.area) : inside ? `${inside.name}` : '';
    this.hud.region = null;
    // The town or city about the wanderer (its city view), whatever smaller place lies within it,
    // with a little room past its bounds for the houses at its edge (from play, 27 November 2026).
    let town: LocalSite | null = null;
    for (const s of here) if ((s.tier === 'town' || s.tier === 'city') && Math.hypot(s.x - mx, s.y - my) < s.radiusM * 1.15 && (!town || s.radiusM < town.radiusM)) town = s;
    this.hud.town = town ? { id: town.id, name: town.name, tier: town.tier } : null;
    this.hud.settlement = inside ? { id: inside.id, name: inside.name, tier: inside.tier } : null;
    // (Asked once the settlement is known: it has a region of its own.)
    this.hud.region = this.regionName();
    if (!this.hud.place) this.hud.place = this.hud.region ? `The wilds of ${this.hud.region}` : 'The wilds';
    // Below the land in a delve's halls (they lie within a kilometre or so of its gate), or in a grey
    // dwarf hold of the deep: the hall view (docs/design/underworld.md, U4).
    let halls: LocalSite | null = null;
    if (this.z !== null && this.z < 0) {
      for (const s of this.sites) {
        if (!s.halls) continue;
        const d = Math.hypot(s.x - mx, s.y - my);
        const near = s.z === undefined ? this.z > -60 && d < s.radiusM + 1200 : Math.abs(this.z - s.z) <= 20 && d < s.radiusM * 1.15;
        if (near && (!halls || d < Math.hypot(halls.x - mx, halls.y - my))) halls = s;
      }
    }
    this.hud.halls = halls ? { id: halls.id, name: halls.name } : null;
    if (inside) this.hud.where = `${inside.name}, a ${inside.tier}`;
    else if (nearest) {
      // (From the town to the wanderer: north of it is north of it.)
      const dx = mx - nearest.x, dy = my - nearest.y;
      const dir = compassWord(bearing(dx, dy), true);
      const km = Math.max(0, Math.hypot(dx, dy) / 1000);
      this.hud.where = `${km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`} ${dir} of ${nearest.name}`;
    } else this.hud.where = '';
    if (t) this.hud.where += ` · ${GROUND_TILES[t.ground].look}, ${t.elev} m`;
    this.hud.clock = this.clockText();
    this.hud.loading = this.map.waiting;
    this.onTime(this.time);
  }

  /** How many levels up there is anything to look at from here: to the tops of the trees about, and LOOK_UP at the least. */
  lookUpMost(): number {
    const top = treetops(this.map, this.px, this.py);
    return Math.max(LOOK_UP, top === null ? 0 : top - this.level);
  }

  /** What can be told of a tile. */
  describe(x: number, y: number): string[] {
    // From a floor, past its edge: the open air, and the ground below.
    if (this.z !== null && this.map.loaded(x, y) && !this.map.hasFloor(x, y, this.z)) {
      const below = this.map.tileAt(x, y, null), dl = this.z - this.map.level(x, y);
      if (dl <= 0 || !below) return ['Solid earth.'];
      if (!this.isVisible(x, y) && !this.map.wasSeenAt(x, y, null)) return ['You have not seen that.'];
      const o = OBJECT_TILES[below.object];
      return ['Open air.', `Below, ${levelWords(-dl).replace(' below you', ' down')}: ${o && o.name !== 'none' ? `${o.look} on ` : ''}${GROUND_TILES[below.ground].look}.`];
    }
    const t = this.map.tile(x, y);
    const sensed = this.sensed(x, y);
    if (!t) return ['Unknown land.'];
    const seen = this.isVisible(x, y);
    if (!seen && !this.map.wasSeen(x, y)) return ['You have not seen that.', ...(sensed ? [sensed] : [])];
    const out: string[] = [];
    if (x === this.px && y === this.py) out.push('You.');
    const who = seen ? this.personAt(x, y, this.z) : null;
    if (who) out.push(...who.lines);
    const beast = seen ? this.animalAt(x, y) : null;
    if (beast) out.push(...beast);
    const o = OBJECT_TILES[t.object];
    const tree = t.object ? treeAt(this.map, x, y) : null, great = t.object ? greatTreeAt(this.map, x, y) : null;
    if (tree) out.push(`${cap(o.name === 'tree_trunk' ? `the trunk of ${treeWords(tree)}` : treeWords(tree))}.`);
    else if (great) out.push(`${cap(greatWords(great))}.`);
    else if (t.object) out.push(cap(this.objectWords(x, y) ?? o.look) + '.');
    out.push(`${cap(GROUND_TILES[t.ground].look)}.`);
    const mark = this.z === null ? this.markWords(x, y) : null;
    if (mark) out.push(mark);
    if (t.area) out.push(cap(t.area) + '.');
    if (this.z === null) {
      const dl = this.map.level(x, y) - this.map.level(this.px, this.py);
      if (dl) out.push(`${cap(levelWords(dl))} (${Math.abs(t.elev - this.map.elev(this.px, this.py))} m ${dl > 0 ? 'higher' : 'lower'}).`);
    }
    const tracks = seen ? this.tracksText(x, y, this.z) : null;
    if (tracks) out.push(tracks);
    const things = this.ground.at(x, y);
    if (things.length && seen) out.push(`${t.object && !inView(o) ? 'In it' : 'Lying here'}: ${things.slice(0, 4).map((i) => itemName(i, true)).join(', ')}${things.length > 4 ? ', and more' : ''}.`);
    if (sensed) out.push(sensed);
    const d = Math.hypot(x - this.px, y - this.py) * TILE_M;
    out.push(seen ? `${d < 1 ? 'Here' : `${Math.round(d)} m away`}.` : 'As you remember it.');
    return out;
  }
}

