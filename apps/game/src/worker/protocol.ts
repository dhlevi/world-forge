/** Messages between the game and its worker (worker/game.worker.ts), which holds the world. */
import type { CultureSet } from '@worldforge/core/names/world-cultures';
import type { Stance } from '@worldforge/core/gen/deep-peoples';
import type { Arms } from '@worldforge/core/heraldry/arms';
import type { RouteOptions } from '@worldforge/core/local/travel';
import type { Roof } from '@worldforge/core/local/roofs';
import type { ChunkCurse, ChunkLayer, ChunkMineral, ChunkPlant } from '@worldforge/core/local/chunk';
import type { WorldSettings } from '@worldforge/core/settings';
import type { TradeSnapshot } from './trade';

export interface StartSite {
  id: string;
  name: string;
  tier: string;
  population: number;
  lon: number;
  lat: number;
  /** The realm it lies in (its top liege), and its people. */
  realm?: string;
  culture?: string;
  /** The realm's political unit id, and the culture's index (CULTURES). */
  realmId?: number;
  cultureIndex?: number;
  coastal?: boolean;
  university?: boolean;
  /** The land region it lies in (a range, a forest, a plain), for nature lore. */
  region?: string;
  /** A city of the deep (U7): its cavern and level; one begins there below the land. */
  deep?: { node: number; z: number };
}

/** A tile on a floor (null: the ground floor, or the ground). */
export interface Spot {
  x: number;
  y: number;
  z: number | null;
}

/**
 * A part of a resident's day (core people/routine.ts, Block) with the tile it is spent on (null:
 * somewhere beyond the bubble).
 */
export interface PlanStop {
  from: number;
  to: number;
  act: 'sleep' | 'home' | 'meal' | 'work' | 'leisure' | 'worship' | 'errand';
  place: 'bed' | 'home' | 'table' | 'work' | 'out' | 'tavern' | 'square' | 'temple' | 'market' | 'warehouse' | 'gate';
  at: Spot | null;
}

/**
 * A resident of the bubble (docs/design/npcs.md, Stage 1): who they are, from their building's
 * households (core people/plan-residents.ts), how they look, their day's plan with its places,
 * and where that plan has them at the hour asked.
 */
/**
 * A town or city as illness sees it (game/epidemics.ts; docs/design/illness.md, People and the
 * towns): how many live there, how clean it is, and the towns its roads go to, with how busy each
 * road is (0 to 1).
 */
export interface TownNode {
  id: string;
  name: string;
  tier: string;
  pop: number;
  lon: number;
  lat: number;
  /** Sanitation, 0 to 100 (core people/town.ts). */
  san: number;
  /** On the coast (a port: the plague comes most often by ship). */
  port?: boolean;
  /** Its neighbours by road: their index in the list, and the road's traffic (0 to 1). */
  nb: [number, number][];
  /** Its neighbours by sea (a port's lanes: worker/markets.ts; water.md, W5): their index in the list, and the days' sailing. */
  sea?: [number, number][];
}

/**
 * A market as the seed makes it (worker/markets.ts; docs/design/economy.md, E1): its realm (the
 * top unit's id, -1 none), its condition (0 to 100), and for each good (actors/data/goods.ts `GOODS`, in
 * order) its price before trade as a share of the world's usual price (0: not dealt in here); `food`
 * is the staple food's.
 */
export interface MarketNode {
  id: string;
  name: string;
  tier: string;
  pop: number;
  lon: number;
  lat: number;
  realm: number;
  cond: number;
  f: number[];
  food: number;
  /** A port (sea lanes reach it). */
  port?: boolean;
  /** The metals its realm's mountains yield (core lore/economy.ts: copper, silver, gold, tin, gems), for the mines about (game/mining.ts). */
  metals?: string[];
  /**
   * The ways goods go to its neighbours (E3): the neighbour's index in the list, km along the way
   * (a track counted longer), 1 for a sea lane (0 a road), and the toll in hundredths of the price
   * (-1: shut, the realms at war).
   */
  nb: [number, number, number, number][];
}

/** A realm of the land as the seed makes it (worker/realms.ts; game/realms.ts). */
export interface RealmNode {
  id: number;
  name: string;
  lon: number;
  lat: number;
  people: number;
  /** Its rank by wealth among the realms (1 the richest). */
  wealth: number;
  /** The climate at its seat (for its harvests). */
  clim: { warm: number; cold: number; precipSummer: number; precipWinter: number; windU: number; windV: number };
  /** The realms it borders. */
  nb: number[];
  /** Its relations to other realms, by their id, but the neutral ('league', 'alliance', 'friendly', 'truce', 'rival', 'war'). */
  rel: Record<number, string>;
  /** The realms it has claims on. */
  claims: number[];
  /** Its coin's name ("crowns", "dinars"; E5). */
  coin: string;
  /** Coin is scarce there (the New World, the tribes): its markets barter. */
  scarce?: boolean;
  /**
   * Its rebels (factions: game/factions.ts), where its history gives them cause: its ruling house
   * took the throne by usurpation, conquest or rebellion within two centuries, or it is at war, or
   * poor. Their name, their cause, and how much unrest there is (0 to 1).
   */
  rebels?: { name: string; cause: string; unrest: number };
}

export interface RealmsInfo {
  /** The world's year when the game begins. */
  year: number;
  realms: RealmNode[];
  /** The wars going on when the game begins: their name, sides and the year they began. */
  wars: { name: string; a: number[]; d: number[]; start: number }[];
}

export interface PlacedPerson {
  /** Their building, household and place in it: "<bid>#<household>#<member>". */
  id: string;
  name: string;
  given: string;
  female: boolean;
  age: number;
  /** Their people (index into CULTURES) and its name ("the Varskish"). */
  culture: number;
  people: string;
  /** A gladiator's skill at arms (D4: game/arena.ts), in place of their trade's. */
  skill?: number;
  /** A gladiator fighting to the death (D4): they do not yield. */
  toDeath?: boolean;
  /** A keeper of a labyrinth's gate (game/labyrinth.ts): which labyrinth (its settlement), and their watch of the three. */
  keeperOf?: { site: string; slot: number };
  trade: string;
  /** Their place in the household ("head", "wife", "apprentice"). */
  role: string;
  traits: string[];
  note?: string;
  means: 'destitute' | 'poor' | 'middling' | 'comfortable' | 'rich';
  /** The household's name, and the home's building id and name (for a notable building). */
  household: string;
  homeId: string;
  homeName?: string;
  /** What their home is (core people/residents.ts, RKind: a home, an inn, a temple), and whether a home keeps a shop on its ground floor (game/households.ts). */
  homeKind?: string;
  shop?: boolean;
  /** Their faith (their people's), and the order whose house they live in, if any (factions: game/factions.ts). */
  faith?: string;
  order?: { key: string; name: string; kind: string; secret: boolean };
  /** Their ties to the neighbours (the household's head's; core people/residents.ts). */
  ties: { kind: string; text: string }[];
  /** The kind of day they keep (core people/routine.ts, Template). */
  template: string;
  /** The day the plan is for (days since the start), and the plan. */
  day: number;
  plan: PlanStop[];
  /** A tile in their home, to shelter in from the rain. */
  home: Spot;
  /** Where the plan has them at the hour asked (null: away beyond the bubble). */
  at: Spot | null;
  facing: 'n' | 'e' | 's' | 'w';
  /** One of the people of the wanderer's life (worker/ties.ts): the kind of tie. */
  tie?: string;
  look: {
    kind: string;
    skin: string;
    hair: string;
    hairStyle: string;
    beard: string;
    /** Cloth colours ("#rrggbb"): the body garment, the legs, the cloak. */
    cloth: [string, string, string];
    /** The people's headwear, as a garment shape (none: bare-headed). */
    head?: string;
  };
}

/**
 * One of the people of the wanderer's life (actors/components/history.ts, Tie) to be placed in the
 * world as a resident of their settlement (worker/ties.ts). Unnamed ties (a feuding family, the
 * family's creditor) are given a household of the town.
 */
export interface TieFolk {
  /** The tie's key (actors/creation/hooks.ts, tieKey): the person's id in the world. */
  key: string;
  kind: string;
  siteId: string;
  name?: string;
  given?: string;
  female?: boolean;
  age?: number;
  trade?: string;
  /** Kin of the wanderer (parents and siblings), who share one household. */
  family?: boolean;
  look?: { skin: string; hair: string; hairStyle: string; beard: string; cloth: string };
}

/** Where a person of the wanderer's life lives, as placed. */
export interface TiePlaced {
  key: string;
  name: string;
  given: string;
  trade: string;
  siteId: string;
  siteName: string;
  household: string;
  lon: number;
  lat: number;
}

/**
 * A group of animals about the wanderer (worker/fauna.ts): a species (core local/fauna.ts), its
 * members' tiles (on the ground), its home range, and water near it to drink at.
 */
/** The kinds of knowledge (actors/data/skills.ts, KNOWLEDGE): of a realm's history and law, a faith, a land's nature. */
export type LoreKind = 'history' | 'law' | 'theology' | 'nature';

/**
 * A section of what the lore says (worker/lore.ts): paragraphs, rows of a name and its words, or a
 * list; shown once the wanderer's knowledge reaches `need`. A chronicle shows more rows the more
 * is known.
 */
export interface LoreSection {
  title: string;
  need: number;
  paras?: string[];
  rows?: [string, string][];
  list?: string[];
  chronicle?: boolean;
  /** A coat of arms to show with it (a realm's, a city's). */
  arms?: Arms;
}

/** What the world's lore says of a realm, a faith or a land, for the lore window. */
export interface LoreDoc {
  kind: LoreKind;
  of: string;
  title: string;
  /** The realm's ruling people (an index into CULTURES), for its law's harshness. */
  culture?: number;
  sections: LoreSection[];
}

/**
 * A numbered place of a cave, dungeon, grove or cavern about the wanderer, on the level asked
 * (null: the surface; core local/under.ts `PlacedRoom`), with the place it is part of: for the
 * game to tell, to stock with treasure, and to know a cavern of the Underworld by (game/below.ts).
 */
/** An endless dungeon (D5: game/endless.ts): its id, name, the tile of its way in, and the level of its first level. */
export interface EndlessSite {
  id: string;
  name: string;
  x: number;
  y: number;
  z0: number;
  lon: number;
  lat: number;
}

export interface PlaceRoom {
  /** The place's id, its kind ('cave', 'crypt', 'grove', 'deep'...) and its name. */
  place: string;
  kind: string;
  title: string;
  z: number | null;
  n: number;
  x: number;
  y: number;
  w: number;
  h: number;
  name: string;
  notes: { label: string; text: string }[];
  /** The place is at the heart of a cursed land, or itself cursed. */
  cursed?: boolean;
  /** Its curse's kind (core nature/curses.ts), and the land's index if it is the land's heart. */
  curse?: string;
  heart?: number;
}

export interface AnimalGroup {
  /** Wild "w:<chunk>:<week>:<species>:<n>", kept "k:<building>:<species>", street "s:...". */
  id: string;
  species: string;
  members: Spot[];
  home: { x: number; y: number; r: number };
  water: Spot | null;
  /** A group the hunt placed (game/hunt.ts): its trail passes near here, where the hunter took it up. */
  trailFrom?: Spot;
}

/** A people of the world, for character creation. */
export interface CultureInfo {
  index: number;
  /** "Varskish" (also the language). */
  name: string;
  /** "the Varskish". */
  people: string;
  /** The folk (race): "Humans", "Elves"... */
  folk: string;
  newWorld: boolean;
  deep: boolean;
  ethos: string;
  traditions: string[];
  /** Names of the ethos and traditions, for showing. */
  ethosName: string;
  traditionNames: string[];
  faith?: string;
  seafaring: boolean;
  /** The look of the people (people/appearance.ts). */
  look: {
    /** The kind of people (human, elf, dwarf...), for the figure. */
    kind?: string;
    h: number;
    broad: number;
    skins: [string, string][];
    hairs: [string, string][];
    hairM: string[];
    hairF: string[];
    beards: string[];
    marks?: string;
    text: string[];
  };
}

export interface WarInfo {
  name: string;
  start: number;
  end?: number;
  cause: string;
}

export interface RealmInfo {
  id: number;
  name: string;
  wars: WarInfo[];
}

/** What character creation needs of the world. */
export interface Catalogue {
  /** The world's year now. */
  year: number;
  cultures: CultureInfo[];
  realms: RealmInfo[];
}

export interface PersonName {
  given: string;
  family?: string;
  full: string;
}

/** Map styles the world view can show (the core's tile renderer layers). */
export type ViewLayer = 'fantasy' | 'terrain' | 'biomes';

export interface WorldSummary {
  cities: number;
  towns: number;
  realms: number;
  ms: number;
}

/** A settlement near the local map, in local metres (x east, y north). */
export interface LocalSite {
  id: string;
  name: string;
  tier: string;
  x: number;
  y: number;
  radiusM: number;
  /** A city of the deep: its level (docs/design/underworld.md, U3); one is in it only down there. */
  z?: number;
  /** A delve or grey dwarf hold: its halls have a hall view (`<id>~halls`, docs/design/underworld.md, U4). */
  halls?: boolean;
  /** Its kingdom and its region (the duchy or county it lies in), for reputation (docs/design/reputation.md). */
  realm?: { id: string; name: string };
  region?: { id: string; name: string };
}

export interface ChunkData {
  cx: number;
  cy: number;
  ground: Uint8Array;
  object: Uint8Array;
  area: Uint16Array;
  areas: string[];
  elev: Int16Array;
  /** Water tiles that are the sea (salt), 1; the rest 0 (backlog W4: lakes and rivers are fresh, whatever their bed's height). */
  salt?: Uint8Array;
  sites: { tx: number; ty: number; kind: string; name: string; id: string }[];
  /** The roofs of the buildings standing (in part) here (core local/roofs.ts). */
  roofs: Roof[];
  /** Floors above and below the ground, by level (core local/chunk.ts). */
  layers: ChunkLayer[];
  /** Its part of a cursed land, and the land as it is without the curse (core local/chunk.ts; game/curses.ts). */
  curse?: ChunkCurse;
  /** The herb patches on its land (core local/chunk.ts; game/herbs.ts; docs/design/fieldcraft.md, Stage 7). */
  plants?: ChunkPlant[];
  /** The outcrops of minerals on its bare rock and salt (core local/chunk.ts; game/mining.ts; docs/design/alchemy.md, Stage A4c). */
  minerals?: ChunkMineral[];
  ms: number;
}

/** One step of a route on the travel map: a chunk, and what crossing it is like. */
/** A plant of the region about a place (Stage A1): its name, how often it is found, its kind, and when it can be gathered. */
export interface LocalPlant {
  name: string;
  found: 'everywhere' | 'common' | 'in places' | 'rare';
  kind: string;
  season?: string;
}

export interface RouteStep {
  cx: number;
  cy: number;
  /** Minutes to walk into it. */
  min: number;
  way: string;
  ford: boolean;
  /** A river to swim or raft across (backlog T3). */
  swim?: boolean;
  /** A river crossed off the roads (core local/crossings.ts; water.md, W3): by a bridge of some kind, or a ferry (a fare). */
  crossing?: 'bridge' | 'ferry';
  biome: number;
  /** How far the land can be seen from it (m). */
  sight: number;
  /** How steep the step into it is (rise over run, either way). */
  slope?: number;
  /** The chance of a robber band camped about it in any week (worker/bandits.ts). */
  banditry?: number;
  /** Mountain off the ways (core local/travel.ts, `wildness`): 1 wild, 2 high. */
  wild?: number;
  /** Its special ground (core gen/special.ts, `SP`): a glacier, a lava field, a canyon... */
  special?: number;
  /** The cursed land it crosses, if any (core local/chunk.ts, `curseAtLL`). */
  curse?: { heart: number; type: string; km: number };
}

/** What the travel map draws over the tiles: ways and places in an area. */
export interface TravelArea {
  roads: { cls: string; pts: [number, number][] }[];
  /**
   * Settlements (with their extent, for their plans), lairs, groves, and the ways down into the deep
   * (tier `way`: a sinkhole, a lava tube or a delve's deep road, id `deepe<n>`, with the cavern it leads to).
   */
  places: { id: string; name: string; tier: string; lon: number; lat: number; kind?: string; radiusM?: number; layout?: PlaceLayout; cursed?: boolean; story?: string; curse?: string; heart?: number; to?: string }[];
}

/**
 * A grove's layout for the travel map (worker/place-layout.ts): metres from its middle, x east and
 * y north; its size (m).
 */
export interface PlaceLayout {
  clearings: [number, number][][];
  paths: [number, number][][];
  water: [number, number][][];
  things: { kind: 'hut' | 'shrine' | 'altar' | 'well' | 'stone' | 'tree' | 'camp' | 'bridge'; at: [number, number]; w: number; h: number }[];
  w: number;
  h: number;
  /** A mountain pass: its open ground is a shelf of rock and scree, not a clearing of grass. */
  pass?: boolean;
}

/** A way into a settlement: a gate in its walls, or where a road reaches its edge (local m from its centre too). */
export interface Gate {
  name: string;
  /** The road that comes in there ("South Road"), if any. */
  road: string;
  lon: number;
  lat: number;
  x: number;
  y: number;
  walled: boolean;
}

export type PlaceKind = 'gate' | 'market' | 'inn' | 'tavern' | 'temple' | 'keep' | 'civic' | 'guild' | 'shop' | 'dock' | 'district' | 'home' | 'den';

/** What a seedier place offers (backlog N5; worker/vice.ts): dice, and company. */
export type ViceKind = 'dice' | 'company';

/**
 * A town's seedier side (backlog N5; worker/vice.ts), worked out whatever the game's content and shown
 * only where the game includes it (game/vice.ts): the town's crime, wealth and watch, the taverns and
 * inns with a back room for dice or rooms upstairs for company, and the houses of their own.
 */
export interface SiteVice {
  /** The town's crime and prosperity (0 to 100), and its watch (men to a thousand souls). */
  crime: number;
  prosperity: number;
  watch: number;
  /** Taverns and inns (by place id) with a back room for dice or rooms upstairs. */
  at: Record<string, ViceKind[]>;
  /** Gaming dens and bawdy houses of their own (kind 'den'; role 'gaming' or 'bawdy'). */
  houses: SitePlace[];
}

/** A place of note in a settlement (the city view). */
export interface SitePlace {
  id: string;
  kind: PlaceKind;
  name: string;
  lon: number;
  lat: number;
  /** The quarter it is in. */
  quarter: string;
  about: string;
  /** The building's part in the town (inn, smithy, guild:mages...). */
  role?: string;
  /** An order's house: the order's key (lore/orders.ts; factions: game/factions.ts). */
  order?: string;
  /** Its level, for a place below the land (a hall of a delve or hold: the hall view, U4). */
  z?: number;
  /** A gaming den's or bawdy house's standing (N5): a fine house, or a low one. */
  fine?: boolean;
  /** A caravan's load for sale (E3): its goods, so many units of each, at a price (a share of the usual). */
  cargo?: { good: string; units: number; price: number }[];
  /** A mages' tower that is a college (docs/design/magic.md, Stage M2). */
  college?: boolean;
}

export interface SiteInfo {
  id: string;
  name: string;
  tier: string;
  population: number;
  lon: number;
  lat: number;
  coreM: number;
  radiusM: number;
  walls: boolean;
  /** What it is called instead of its tier, where it is not a town ("Hold", "Delve": the hall view, U4). */
  kindName?: string;
  /** Its places are halls cut in the rock (the hall view, U4): their civic halls are named as such. */
  halls?: boolean;
  /** Its labyrinth (D3: game/labyrinth.ts), by name, if it keeps one. */
  labyrinth?: string;
  /** The endless dungeon a few kilometres out from it (D5: game/endless.ts), by name, if there is one. */
  endless?: string;
  /** Its arena (D4: game/arena.ts), by name, and the middle of its sand, if it keeps one. */
  arena?: { name: string; lon: number; lat: number };
  /** Its people's name ("Varskish"): who makes what is sold there. */
  culture?: string;
  /** Its people's culture (an index into CULTURES): the language its notices are written in. */
  cultureIndex?: number;
  /** Other tongues heard there (indices into CULTURES): those of the peoples of the towns about, nearest first (language lessons, actors/learning.ts). */
  tongues?: number[];
  /** How its people regard each school of magic (rules/teaching.ts, by school id; docs/design/magic.md, Stage M2). */
  magic?: Record<string, 'embraced' | 'tolerated' | 'licensed' | 'feared' | 'forbidden'>;
  /** Its people's faith is zealous (zeal 1.3 or more). */
  zealous?: boolean;
  /** Where its notice boards stand. */
  boards?: { lon: number; lat: number }[];
  quarters: { name: string; lon: number; lat: number }[];
  places: SitePlace[];
  /**
   * Where one can walk in it, as a grid over its plan (game/streets.ts, WalkGrid): each cell 0 open
   * ground, 1 a building (not walked through), 2 a street, road or paved square (walked by
   * preference). Cells of `cell` metres, `w` by `h`, from `x0`, `y0` (metres east and north of its
   * centre, the south-west corner).
   */
  walk?: { cell: number; w: number; h: number; x0: number; y0: number; data: Uint8Array };
  /** The ways below it marked on its plan: sewer grates and catacomb stairs (core towns/manager.ts, `dentry`). */
  waysDown?: { lon: number; lat: number; kind: string; name: string }[];
  /** What a visitor learns of it on arriving (worker/sites.ts, townAccount). */
  account?: string[];
  /** Its coat of arms (worker/arms.ts), shown in a corner of the city view. */
  arms?: Arms;
  /** Its seedier side (backlog N5): shown only where the game includes it (game/vice.ts). */
  vice?: SiteVice;
}

/** A settlement's plan drawn as an image, and the box (lon/lat) it covers. */
export interface PlanImage {
  id: string;
  bitmap: ImageBitmap;
  west: number;
  south: number;
  east: number;
  north: number;
}

/** A cavern of the deep, as the travel map of the deep shows it (docs/design/underworld.md, U2). */
export interface DeepPlace {
  id: number;
  /** 0 the upper deep, 1 the lower. */
  tier: 0 | 1;
  kind: string;
  /** What it is ("Fungal forest"). */
  label: string;
  /** Its name (in English), or its city's. */
  name: string;
  lon: number;
  lat: number;
  /** Its size (km, roughly its radius). */
  r: number;
  /** A city in it: its name, what it is, and its people (a plural: "shadow elves"). */
  city?: { name: string; kind: string; people: string; template: string };
  /** Its realm's name, and what lurks there. */
  realm?: string;
  /** Its realm's index in the atlas's realms (U6). */
  realmId?: number;
  horror?: string;
  /** A sunless sea (U5): its shore people (a plural), whether they run a ferry and hire out boats, and a boat at its landing. */
  sea?: { people?: string; ferry?: boolean; hire?: boolean; boat?: boolean };
  /** A fallen city (U5): who holds it (nobody, beasts, monsters, or a band of dwellers of a people). */
  ruin?: { held: string; people?: string; band?: string };
}

/** A tunnel, deep road or great shaft of the deep. `b` -1: up to a way in from the surface (`entrance`). */
export interface DeepPath {
  a: number;
  b: number;
  entrance?: number;
  tier: 0 | 1 | 2;
  road: boolean;
  km: number;
  /** Its name, or what it is and where it runs. */
  title: string;
  /** How many stretches its stopping places cut it into (core local/deep.ts). */
  parts: number;
  pts: [number, number][];
  /** Its waypoints, at its stopping places (core gen/deep-ways.ts): where water, and sometimes food, are found. */
  ways?: { k: number; kind: string; name: string; water: boolean; food: boolean }[];
  /**
   * Its branches (U9: core gen/deep-branches.ts): side passages off its stops to a hamlet or a place
   * to explore, how long (km), and where the place lies. (Dead ends are not among them: found on foot.)
   */
  sides?: { k: number; kind: string; name: string; note: string; km: number; lon: number; lat: number }[];
}

/** A way into the deep from the surface: a delve's deep road, a lava tube, a sinkhole. */
export interface DeepMouth {
  kind: 'delve' | 'vent' | 'sinkhole';
  lon: number;
  lat: number;
  node: number;
  name: string;
  /** Who keeps it (core gen/deep-keeps.ts, U8): a watch, a trade post or a war camp of a realm below, by its name and site id. */
  keep?: { kind: 'gate' | 'post' | 'camp'; realm: number; name: string; id: string };
}

export interface DeepAtlas {
  places: DeepPlace[];
  paths: DeepPath[];
  mouths: DeepMouth[];
  /** The realms of the deep (U6): their people (a plural) and culture, and their relations and dealings with the delves as the world began. */
  realms: DeepRealmInfo[];
}

/** A realm of the deep as the game needs it (core gen/deep-politics.ts takes it as it is). */
export interface DeepRealmInfo {
  id: number;
  name: string;
  template: string;
  culture: number;
  people: string;
  ruler: string;
  title: string;
  capital: number;
  relations: { realm: number; stance: Stance }[];
  delves: { sid: string; name: string; stance: Stance }[];
}

/**
 * A way into the deep found on the local map: where it leads (a cavern, or a way in from the
 * surface), its tile, and the place it belongs to (a cavern of the deep: `node`; a tunnel's stop:
 * `stop`; else a place on the land, a cave or a delve).
 */
export interface DeepWayHit {
  x: number;
  y: number;
  z: number | null;
  toNode?: number;
  toEntrance?: number;
  name: string;
  place: string;
  /** The cavern the way is in, if it is in one. */
  node?: number;
  /** The place's own name (a cave's). */
  title?: string;
}

export type ToWorker =
  | { type: 'world'; settings: WorldSettings }
  | { type: 'start'; id: string }
  | { type: 'chunk'; cx: number; cy: number }
  /** A 256 px map tile of the world (Web Mercator z/x/y), for the world view. */
  | { type: 'tile'; id: number; z: number; x: number; y: number; layer: ViewLayer }
  /** A route on the travel map from a chunk toward a point (lon/lat). */
  | { type: 'route'; id: number; from: [number, number]; to: [number, number]; options?: RouteOptions }
  /** Roads, tracks and places in a box (lon/lat), with tracks and villages only when `fine`. */
  | { type: 'area'; id: number; west: number; south: number; east: number; north: number; fine: boolean }
  /** What character creation needs of the world. */
  | { type: 'catalogue'; id: number }
  /** Personal names of a culture, from a seed. */
  | { type: 'names'; id: number; culture: number; seed: string; count: number }
  /** A settlement's places of note and its gates (lon/lat help find a village). */
  | { type: 'site'; id: number; siteId: string; lon?: number; lat?: number }
  /** The climate at a place: its warmest and coldest months (°C). */
  | { type: 'climate'; id: number; lon: number; lat: number }
  /** The settlements within so many metres of a point of the local frame (as the game began with: worker/game.worker.ts). */
  | { type: 'sites'; id: number; x: number; y: number; half: number }
  /** The wild game a place holds (worker/fauna.ts, gameAt). */
  | { type: 'game'; id: number; lon: number; lat: number; winter: boolean }
  | { type: 'ties'; id: number; ties: TieFolk[] }
  /** A settlement's plan as an image: metres per pixel, the radius drawn, and the style. */
  | { type: 'plan'; id: number; siteId: string; lon?: number; lat?: number; mpp: number; radius: number; illustrated: boolean }
  /** The residents about a tile at a time (game seconds), placed by their day plan (worker/people.ts). */
  | { type: 'people'; id: number; x: number; y: number; time: number; rise: number; set: number; ambush?: [number, number]; z?: number | null; appointed?: Record<string, { site: string; slot: number }> }
  /** The animals about a tile in the week of a time (worker/fauna.ts). */
  | { type: 'animals'; id: number; x: number; y: number; time: number; winter: boolean; z?: number; lifted?: Record<string, number> }
  | { type: 'rooms'; id: number; x: number; y: number; z: number | null }
  /** The endless dungeons (D5): where they are; and, with `set`, one made anew or laid deeper. */
  | { type: 'endless'; id: number; set?: { site: string; visit: number; from: number; to: number; x: number; y: number } }
  | { type: 'lore'; id: number; kind: LoreKind; of: string; near?: { lon: number; lat: number } }
  /** The plants of the region about a place (docs/design/alchemy.md, Stage A1): for gathering. */
  | { type: 'flora'; id: number; lon: number; lat: number }
  /** The towns and cities of the world and the roads between them, for illness spreading (game/epidemics.ts). */
  | { type: 'towns'; id: number }
  /** The markets of the world as the seed makes them (game/markets.ts). */
  | { type: 'markets'; id: number }
  /** A ship's course between two ports on a sea lane, at the coast's detail (core gen/sea-route.ts; game/voyages.ts). */
  | { type: 'seaRoute'; id: number; from: string; to: string }
  /** The ways by river from a town on a navigable river to the others on it (worker/river-lanes.ts; game/voyages.ts). */
  | { type: 'riverLanes'; id: number; from: string }
  | { type: 'faith'; id: number; name: string }
  | { type: 'hazards'; id: number; seed: string; lon: number; lat: number; day: number }
  | { type: 'faithOfLand'; id: number; lon: number; lat: number }
  /** The realms of the land as the seed makes them (game/realms.ts). */
  | { type: 'realms'; id: number }
  /** Days of trade between the markets, from a snapshot of the game's (worker/trade.ts; game/markets.ts). */
  | { type: 'trade'; id: number; snap: TradeSnapshot }
  /** Every realm's harvest as of a day (worker/trade.ts; game/realms.ts). */
  | { type: 'harvests'; id: number; seed: string; day: number; startDoy: number }
  /** The Underworld as the travel map of the deep shows it (worker/deep.ts). */
  | { type: 'deepAtlas'; id: number }
  /** The way into the deep at a tile, if any (a stair, a shaft, a mouth that leads to the travel map of the deep). */
  | { type: 'deepWay'; id: number; x: number; y: number; z: number | null }
  /** Where in the deep a tile at a level is (a cavern, or a tunnel's stop), for its travel map (core LocalWorld.deepWhere). */
  | { type: 'deepWhere'; id: number; x: number; y: number; z: number | null }
  /** Where one coming by the travel map of the deep to a place of it is set down ("deep12", "deept3s2", "deepe5"). */
  | { type: 'deepLanding'; id: number; place: string };

export type FromWorker =
  | { type: 'progress'; stage: string; pct: number }
  | { type: 'world'; ms: number; starts: StartSite[]; summary: WorldSummary; cultures: CultureSet; deepStarts: StartSite[] }
  | { type: 'started'; site: StartSite; tile: [number, number]; sites: LocalSite[]; ms: number }
  | { type: 'chunk'; chunk: ChunkData }
  | { type: 'tile'; id: number; bitmap: ImageBitmap | null }
  | { type: 'route'; id: number; steps: RouteStep[] | null; minutes: number; partial: boolean }
  | { type: 'area'; id: number; area: TravelArea }
  | { type: 'catalogue'; id: number; catalogue: Catalogue }
  | { type: 'names'; id: number; male: PersonName[]; female: PersonName[] }
  | { type: 'site'; id: number; site: SiteInfo | null; gates: Gate[] }
  | { type: 'plan'; id: number; image: PlanImage | null }
  | { type: 'people'; id: number; people: PlacedPerson[]; radius: number }
  | { type: 'animals'; id: number; groups: AnimalGroup[]; radius: number }
  | { type: 'rooms'; id: number; rooms: PlaceRoom[] }
  | { type: 'endless'; id: number; sites: EndlessSite[]; chunks: [number, number][] }
  | { type: 'lore'; id: number; doc: LoreDoc | null }
  | { type: 'flora'; id: number; plants: LocalPlant[] }
  | { type: 'towns'; id: number; towns: TownNode[] }
  | { type: 'markets'; id: number; markets: MarketNode[] }
  | { type: 'seaRoute'; id: number; route: { pts: [number, number][]; km: number } | null }
  | { type: 'faithOfLand'; id: number; name: string | null }
  | { type: 'hazards'; id: number; hazards: import('./hazards').Hazards }
  | { type: 'faith'; id: number; faith: import('./faith-view').FaithView | null }
  | { type: 'riverLanes'; id: number; lanes: { to: string; toName: string; pts: [number, number][]; km: number; downKm: number }[] }
  | { type: 'realms'; id: number; realms: RealmsInfo }
  | { type: 'trade'; id: number; deltas: [number, Float32Array][] }
  | { type: 'harvests'; id: number; list: [number, number, number][] }
  | { type: 'deepAtlas'; id: number; atlas: DeepAtlas | null }
  | { type: 'deepWay'; id: number; way: DeepWayHit | null }
  | { type: 'deepWhere'; id: number; at: { v: string } | { t: number; k: number } | null }
  | { type: 'deepLanding'; id: number; at: { x: number; y: number; z: number | null } | null }
  | { type: 'game'; id: number; species: { id: string; density: number }[] }
  | { type: 'ties'; id: number; placed: TiePlaced[] }
  | { type: 'sites'; id: number; sites: LocalSite[] }
  | { type: 'climate'; id: number; warm: number; cold: number; precipSummer: number; precipWinter: number; windU: number; windV: number; curse?: { heart: number; type: string; km: number } }
  /** Something went wrong: with the id of the request it answers, or none (making the world, starting, a chunk). */
  | { type: 'error'; message: string; id?: number };
