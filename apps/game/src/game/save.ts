/**
 * Saved games. A save holds only what the player has changed or learnt, never the world itself:
 * the world's settings (so it is made again, the same, from its seed), where the game began, and
 * the game's state over that baseline (the wanderer, the clock, objects moved or opened, what has
 * been seen, the message log).
 *
 * Saves are kept in the desktop app's data folder (saves/<id>.json) or, in a browser, in the
 * page's local storage; either can be exported to a file and imported again.
 */
import type { HomeWorldSave } from './home/home-world';
import type { NeighboursSave } from './home/neighbours';
import type { HomesteadSave } from './home/homestead';
import type { StockSave } from './home/livestock';
import type { FarmSave } from './field/farming';
import type { HandsSave } from './home/hands';
import type { PartySave } from './party/party';
import type { SceneData } from './scene';
import type { PiracyData } from './water/piracy';
import type { ContractsData } from './story/contracts';
import type { MenacesData } from './story/menaces';
import type { AftermathData } from './war/aftermath';
import type { SoldieringData } from './war/soldiering';
import type { Battle } from './war/battles';
import type { SiegesData } from './war/sieges';
import type { WarbandData } from './war/warband';
import type { CommandData } from './war/command';
import type { CrownData } from './story/crown';
import type { RuleData } from './war/rule';
import type { ChildrenSave } from './home/children';
import type { KinData } from './home/kin';
import type { MarriageSave } from './home/marriage';
import type { ConscienceData } from './wanderer/conscience';
import type { ReignData } from './story/reign';
import type { CampaignsData } from './war/campaigns';
import type { CataclysmData } from './story/cataclysm';
import type { FeyData } from './fey/fey';
import type { SurveyData } from './travel/survey';
import type { LivingData } from './events/livings';
import type { Trace } from './events/traces';
import type { RivalsData } from './story/rivals';
import type { RoversData } from './water/rovers';
import type { Letter } from './water/marque';
import type { RaidsData } from './water/raids';
import type { ShipsData } from './water/ships';
import type { VoyageData } from './water/voyages';
import type { CargoData } from './economy/cargo';
import type { PrisonSave } from './law/prison';
import type { FolkLawSave } from './law/folk-law';
import type { DivingData } from './field/diving';
import type { FiresData } from './weather/fires';
import type { DiggingData } from './weather/digging';
import type { QuestsData } from './quests';
import type { EndlessData } from './below/endless';
import type { ArenaData } from './below/arena';
import type { LabyrinthData } from './below/labyrinth';
import type { HouseholdsData } from './town/households';
import type { ReputationData } from '../world/reputation';
import type { FactionsData } from '../world/factions';
import type { DesertionData } from './law/desertion';
import type { EventsData } from './events';
import type { SitesData } from './below/sites';
import type { EpidemicsData } from './sickness/epidemics';
import type { MarketsData } from './economy/markets';
import type { RealmsData } from './economy/realms';
import type { TrainData } from './economy/train';
import type { DealingsData } from './economy/dealings';
import type { ContentOptions } from './content';
import type { ViceData } from './town/vice';
import type { BankData } from './economy/bank';
import type { EarningData } from './economy/earning';
import type { CraftingData } from './crafting';
import type { MagicSaveData } from './magic/magic';
import type { BelowData } from './below/below';
import type { HeldBy } from './below/ground-hazards';
import type { DeepData } from './deep/deep';
import type { Infestation } from './sickness/pests';
import type { Known } from './town/whereabouts';
import type { CampData } from './camping/camp';
import type { WorldSettings } from '@worldforge/core/settings';
import { GENERATOR_VERSION, OLDEST_GEN } from '@worldforge/core/version';
import { LOCAL_MAP_VERSION } from '@worldforge/core/local/chunk';
import { desktop } from '../desktop';
import { checkSave, migrateSave, pruneUnknown, SAVE_VERSION } from './migrate';
import { ITEM } from '../actors/items/defs';
import type { Aloft, Game } from './game';
import type { ActorData } from '../actors/actor';
import type { OpinionData } from '../world/opinions';
import type { Track } from '../world/senses';
import type { Snare } from '../world/hunting';
import type { Pit } from '../world/traps';
import type { SetLine } from '../world/fishing';
import type { HerbsData } from './field/herbs';
import type { MiningData } from './field/mining';
import type { BoatsData } from './water/boats';
import type { WoundedBeast } from '../world/fauna';
import type { LawData } from '../world/law';
import type { Item } from '../actors/items/item';
import { Health, type HealthData } from '../actors/health';

export const SAVE_FORMAT = 'world-forge.save';
export { SAVE_VERSION };

/** A death, as a save keeps it. */
export interface Dead {
  cause: string;
  at: number;
  name: string;
  /** Being carried to a temple by the company, and not yet told dead (game/party/party-fate.ts). */
  carried?: boolean;
}

/**
 * The game's parts as saved, each in a section of its own (save version 7; before it, all were kept
 * under `people`: game/migrate.ts). Each part's module writes and reads its own (`export`/`import`).
 */
export interface SaveParts {
  /** The people of the bubble as they stand toward the wanderer, the dead, where people are to be found, the tongues spoken with, and the tracks about (world/opinions.ts, world/senses.ts, game/town/whereabouts.ts). */
  people?: { opinions: Record<string, OpinionData>; tracks: [number, number, number | null, Track[]][]; dead?: string[]; whereabouts?: Known[]; tongues?: Record<string, number> };
  /** The wanderer's snares, pits and set lines, and the beasts gone from the land or wounded (game/field/trapping.ts, game/field/fishing.ts, world/fauna.ts). */
  wild?: { snares?: Snare[]; pits?: Pit[]; lines?: SetLine[]; gone?: string[]; wounded?: WoundedBeast[]; herbs?: HerbsData; mining?: MiningData; boats?: BoatsData; diving?: DivingData; fires?: FiresData; digging?: DiggingData };
  /** The law's record of the wanderer (world/law.ts). */
  law?: LawData;
  /** The quests and the storyteller's events (game/quests.ts, game/events.ts). */
  story?: { quests?: QuestsData; events?: EventsData };
  /** The places below, the record of places cleared and searched, and the curses lifted (game/below/below.ts, game/below/sites.ts, game/below/curses.ts); the regions known by name (game/travel/regions.ts). */
  places?: { below?: BelowData; sites?: SitesData; curses?: [number, number][]; labyrinths?: LabyrinthData; households?: HouseholdsData; regions?: string[]; topics?: number[]; held?: HeldBy };
  /** What is known of the deep, and whether the game was saved on its travel map (game/deep/deep.ts). */
  deep?: DeepData;
  /** Outbreaks in the towns and vermin (game/sickness/epidemics.ts, game/sickness/pests.ts). */
  sickness?: { epidemics?: EpidemicsData; pests?: Infestation[] };
  /** The markets moved, the realms in play, the pack beasts, the day's dealings and work, and the bench hired and sheep shorn (game/economy/markets.ts, game/economy/realms.ts, game/economy/train.ts, game/economy/dealings.ts, game/economy/earning.ts, game/crafting.ts). */
  economy?: { markets?: MarketsData; realms?: RealmsData; train?: TrainData; dealings?: DealingsData; earning?: EarningData; bank?: BankData; crafting?: CraftingData };
  /** The seedier side: debts to the houses, houses that have barred the wanderer, and luck's last reckoning (game/town/vice.ts). */
  vice?: ViceData;
  /** The arenas: their gladiators and records, and the wanderer's bets (game/below/arena.ts). */
  arena?: ArenaData;
  /** The endless dungeons: the visits, the deepest reached, a visit under way (game/below/endless.ts). */
  endless?: EndlessData;
  /** The wanderer's reputation, and each disguise's, by place and type (world/reputation.ts; docs/design/reputation.md). */
  reputation?: ReputationData;
  /** The wanderer's standings with the factions, and their memberships (world/factions.ts; docs/design/factions.md). */
  factions?: FactionsData;
  /** A deserter's flight from the army (game/law/desertion.ts). */
  desertion?: DesertionData;
  /** A voyage by sea under way (game/water/voyages.ts; water.md, W4). */
  voyage?: VoyageData | null;
  /** What was going on about the wanderer: fights, the beaten and the hurt, and all aboard a ship (game/scene.ts). */
  scene?: SceneData;
  /** A cargo of one's own (game/economy/cargo.ts). */
  cargo?: CargoData;
  /** Ships of the wanderer's own (game/water/ships.ts). */
  ships?: ShipsData;
  /** The price on the wanderer's head at sea, and what they have met with there (game/water/piracy.ts). */
  piracy?: PiracyData;
  /** What has passed with the pirates who have a name; a letter of marque held; and ships come after at anchor (game/water/rovers.ts, marque.ts, raids.ts). */
  rovers?: RoversData;
  /** Others in the trade (game/story/rivals.ts). */
  rivals?: RivalsData;
  /** The great foes at work, and those past (game/story/menaces.ts). */
  menaces?: MenacesData;
  /** The realms' armies, and the towns that have changed hands (game/war/campaigns.ts). */
  campaigns?: CampaignsData;
  /** Those the wars have driven out whom the wanderer knows, and what they have seen of it (game/war/aftermath.ts). */
  aftermath?: AftermathData;
  /** The wanderer's service in an army, and the camps they have seen (game/war/soldiering.ts). */
  soldiering?: SoldieringData;
  /** The battle the wanderer is in the middle of (game/war/battles.ts), and what they have done in sieges (game/war/sieges.ts). */
  battle?: Battle;
  sieges?: SiegesData;
  /** The wanderer's company of soldiers, and those they did not pay (game/war/warband.ts); and what the court thinks of them as a marshal (game/war/command.ts). */
  warband?: WarbandData;
  command?: CommandData;
  /** The wanderer in a warlord's place (game/story/reign.ts), and a realm of their own after it (game/story/crown.ts). */
  reign?: ReignData;
  crown?: CrownData;
  /** Who rules each realm, its laws, and who holds its towns, where it is not as the world was made (game/war/rule.ts). */
  rule?: RuleData;
  /** The wanderer's own conscience (game/wanderer/conscience.ts). */
  conscience?: ConscienceData;
  /** Courting, and the wanderer's marriage (game/home/marriage.ts). */
  marriage?: MarriageSave;
  /** The wanderer's children (game/home/children.ts). */
  children?: ChildrenSave;
  /** Their parents, and their brothers and sisters, where they have followed another (game/home/kin.ts). */
  kin?: KinData;
  /** What is to end the world, and those ended (game/story/cataclysm.ts). */
  cataclysm?: CataclysmData;
  /** What the fey courts think of the wanderer, and the bargains made with them (game/fey/fey.ts). */
  fey?: FeyData;
  /** The country surveyed, and the maps sold of it (game/travel/survey.ts). */
  survey?: SurveyData;
  /** What events have left on the ground, and how the wanderer has been living (game/events/traces.ts, livings.ts). */
  traces?: Trace[];
  living?: LivingData;
  /** Work the wanderer has put up for them (game/story/contracts.ts). */
  contracts?: ContractsData;
  marque?: Letter;
  raids?: RaidsData;
  /** Held in the cells (game/law/prison.ts; justice.md, J2). */
  prison?: PrisonSave;
  /** The people's records before the law: their crimes, the cells and the stocks (game/law/folk-law.ts). */
  folkLaw?: FolkLawSave;
  /** The companions who travel with the wanderer (game/party/party.ts). */
  party?: PartySave;
  /** The wanderer's homesteads and their buildings (game/home/homestead.ts). */
  homestead?: HomesteadSave & HandsSave & FarmSave & StockSave & HomeWorldSave & NeighboursSave;
  /** Walls and motes made by magic for a time (game/magic/magic.ts); the spells on the wanderer are saved with them. */
  magic?: MagicSaveData;
}

export interface SaveFile extends SaveParts {
  format: typeof SAVE_FORMAT;
  version: number;
  /** The generator and local-map versions the world was made with (version.ts, local/chunk.ts). */
  generator: number;
  localMap: number;
  /** One id per game, kept across its saves. */
  id: string;
  /** The day of the year the game began on (game/weather/calendar.ts; the 110th if none). */
  startDoy?: number;
  /** A short title for the list: the place begun and the world. */
  title: string;
  savedAt: string;
  settings: WorldSettings;
  start: { siteId: string; siteName: string };
  /** A new life in an old game's world: the wanderer's home, when it is not the start (whose frame the world is laid out in). */
  home?: { siteId: string; siteName: string };
  /** Where the wanderer is now (for the list). */
  place: string;
  /** Where the wanderer stands: the tile, and the floor (a level) if not on the ground; up a tree or on a wall (game/field/climbing.ts). */
  player: { x: number; y: number; z?: number; aloft?: Aloft };
  /** Game time, seconds. */
  time: number;
  /** Objects changed over the baseline: [tx, ty, object id]. */
  changes: [number, number, number][];
  /** Ground changed and kept (burnt, dug: docs/design/weather-and-world.md, X5b): [tx, ty, ground id]; roofs gone (burnt), by id. */
  kept?: [number, number, number][];
  roofsGone?: string[];
  /** Ground dug out on the levels below (X5d): [tx, ty, z, ground id]. */
  dug?: [number, number, number, number][];
  /** Explored tiles per chunk ("cx,cy" on the ground, "cx,cy@z" on a floor), bit-packed and base64. */
  seen: Record<string, string>;
  log: { t: string; text: string }[];
  zoom?: number;
  /** Roofs over buildings: never, always, or unless inside (game/draw/renderer.ts). */
  roofs?: 'off' | 'on' | 'auto';
  /** Discovered cells of the travel map (x0, y0, x1, y1, ...; game/discovery.ts). */
  discovered?: number[];
  /** Things left on the local map: [tx, ty, items] (game/ground.ts). */
  ground: [number, number, Item[]][];
  /** On the floors above and below the ground (game/map.ts): objects changed [tx, ty, z, id], and things left [tx, ty, z, items]. */
  floors: { changes: [number, number, number, number][]; ground: [number, number, number, Item[]][] };
  /** Camps made and kept (game/camping/camp.ts). */
  camps: CampData[];
  /** The state of the game's own stream of chance (game/game.ts); a game saved without it seeds it from its id. */
  dice?: number;
  /** What the game includes (game/content.ts): attraction, the seedier side; games saved before it: the defaults. */
  content?: ContentOptions;
  /** The player's character (actors/actor.ts); none in games saved before characters. */
  character?: ActorData;
  /**
   * The wanderer died (combat.md, permadeath): of what, when (game seconds), and who. A dead
   * game cannot be carried on (screens/views/LoadView.vue), but for the developer's escape.
   */
  dead?: Dead;
  /** Not saved: what reading it had to say (things left out); shown when the game is loaded. */
  loadNotes?: string[];
}

/** The short form shown in the list of saves. */
export type SaveSummary = Pick<SaveFile, 'id' | 'title' | 'savedAt' | 'place' | 'time' | 'settings' | 'generator' | 'localMap' | 'dead'>;

export function newGameId(): string {
  return `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function packBits(a: Uint8Array): string {
  const out = new Uint8Array(Math.ceil(a.length / 8));
  for (let i = 0; i < a.length; i++) if (a[i]) out[i >> 3] |= 1 << (i & 7);
  let s = '';
  for (let i = 0; i < out.length; i++) s += String.fromCharCode(out[i]);
  return btoa(s);
}

export function unpackBits(b64: string, n: number): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = (s.charCodeAt(i >> 3) >> (i & 7)) & 1;
  return out;
}

/** A save of the game as it stands. */
export function makeSave(game: Game, meta: { id: string; settings: WorldSettings; siteId: string; siteName: string; home?: { siteId: string; siteName: string }; zoom?: number; roofs?: 'off' | 'on' | 'auto'; character?: ActorData; parts?: SaveParts; content?: ContentOptions; dead?: Dead; startDoy?: number }): SaveFile {
  return {
    format: SAVE_FORMAT,
    version: SAVE_VERSION,
    generator: meta.settings.gen ?? GENERATOR_VERSION,
    localMap: LOCAL_MAP_VERSION,
    id: meta.id,
    title: meta.character ? `${(meta.character.components.identity as { full?: string })?.full ?? 'The wanderer'} of ${meta.home?.siteName ?? meta.siteName}, world "${meta.settings.seed}"` : `${meta.siteName}, world "${meta.settings.seed}"`,
    savedAt: new Date().toISOString(),
    settings: { ...meta.settings },
    start: { siteId: meta.siteId, siteName: meta.siteName },
    ...(meta.home ? { home: { ...meta.home } } : {}),
    place: game.hud.place || meta.siteName,
    player: { x: game.px, y: game.py, ...(game.z !== null ? { z: game.z } : {}), ...(game.aloft ? { aloft: { ...game.aloft } } : {}) },
    time: game.time,
    ...(meta.startDoy !== undefined && meta.startDoy !== 110 ? { startDoy: meta.startDoy } : {}),
    changes: game.map.exportChanges().ground,
    ...(game.map.exportKept().kept.length ? { kept: game.map.exportKept().kept } : {}),
    ...(game.map.exportKept().roofsGone.length ? { roofsGone: game.map.exportKept().roofsGone } : {}),
    ...(game.map.exportFloorsKept().length ? { dug: game.map.exportFloorsKept() } : {}),
    seen: game.map.exportSeen(),
    log: game.hud.log.slice(-40),
    zoom: meta.zoom,
    roofs: meta.roofs,
    discovered: game.discovery.export(),
    ground: game.ground.export(),
    floors: { changes: game.map.exportChanges().floors, ground: game.ground.exportFloors() },
    camps: game.camps.export(),
    dice: game.dice.state,
    ...(meta.character ? { character: meta.character } : {}),
    ...(meta.parts ?? {}),
    ...(meta.content ? { content: meta.content } : {}),
    ...(meta.dead ? { dead: meta.dead } : {}),
  };
}

/**
 * The developer's escape from permadeath: a dead game made playable again (the death forgotten,
 * the body mended enough to go on; actors/health.ts, `Health.revive`). Changes the save in place.
 */
export function reviveSave(s: SaveFile): void {
  delete s.dead;
  const c = s.character?.components;
  const h = c?.health as HealthData | undefined;
  if (h) Health.revive(h, (c?.body as { weightKg?: number } | undefined)?.weightKg ?? 70);
}

/** Puts a saved game's state into a freshly started game. */
export function applySave(game: Game, s: SaveFile): void {
  game.px = s.player.x;
  game.py = s.player.y;
  game.setFloor(typeof s.player.z === 'number' ? s.player.z : null);
  game.aloft = s.player.aloft ?? null;
  game.time = s.time;
  game.map.importChanges(s.changes, s.floors?.changes);
  game.map.importKept(s.kept ?? [], s.roofsGone ?? []);
  game.map.importFloorsKept(s.dug ?? []);
  game.map.importSeen(s.seen);
  game.hud.log.splice(0, game.hud.log.length, ...s.log);
  if (s.discovered) game.discovery.import(s.discovered);
  game.ground.import(s.ground, s.floors?.ground);
  game.camps.import(s.camps);
  if (typeof s.dice === 'number') game.dice.state = s.dice;
}

/**
 * Reads a save from a file or storage: brings it up to date (game/migrate.ts), checks its shape,
 * and leaves out things of kinds this game does not know. Throws with a plain message if it is not
 * a save, is from a newer game, or is damaged.
 */
export function readSave(text: string): SaveFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('This file is not a saved game (it is not JSON).');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || (raw as { format?: unknown }).format !== SAVE_FORMAT) throw new Error('This file is not a saved game.');
  const s = raw as Record<string, unknown>;
  if (typeof s.version === 'number' && s.version > SAVE_VERSION) throw new Error('This game was saved by a newer version of the game.');
  migrateSave(s);
  const bad = checkSave(s);
  if (bad.length) throw new Error(`This saved game is damaged: ${bad.join('; ')}.`);
  const notes = pruneUnknown(s, (id) => ITEM.has(id));
  const save = s as unknown as SaveFile;
  if (notes.length) save.loadNotes = notes;
  // A world made by an older generator is made again by it (core version.ts, OLDEST_GEN), as it was.
  if (save.settings.gen === undefined && save.generator < GENERATOR_VERSION) save.settings.gen = Math.max(OLDEST_GEN, save.generator);
  return save;
}

/** A warning when the save was made with another generator or local-map version, else ''. */
export function versionNote(s: SaveFile): string {
  const notes: string[] = [];
  if (s.generator < OLDEST_GEN || s.generator > GENERATOR_VERSION) notes.push(`its world was made by generator version ${s.generator} (this game makes ${GENERATOR_VERSION})`);
  if (s.localMap !== LOCAL_MAP_VERSION) notes.push(`its map tiles by local-map version ${s.localMap} (this game makes ${LOCAL_MAP_VERSION})`);
  const out = notes.length ? [`This game was saved when ${notes.join(' and ')}, so places may have changed a little.`] : [];
  return [...out, ...(s.loadNotes ?? [])].join(' ');
}

const summary = (s: SaveFile): SaveSummary => ({ id: s.id, title: s.title, savedAt: s.savedAt, place: s.place, time: s.time, settings: s.settings, generator: s.generator, localMap: s.localMap, ...(s.dead ? { dead: s.dead } : {}) });

// ---- Where saves are kept ---------------------------------------------------------------------

const LS = 'wf-save:';
const fileOf = (id: string) => `saves/${id.replace(/[^a-z0-9-]/gi, '')}.json`;

export async function writeSave(s: SaveFile): Promise<void> {
  const { loadNotes: _notes, ...kept } = s;
  const text = JSON.stringify(kept);
  if (desktop) {
    await desktop.data.write(fileOf(s.id), text);
    return;
  }
  try {
    localStorage.setItem(LS + s.id, text);
  } catch {
    throw new Error('The browser would not store the save (storage full or blocked); export it to a file instead.');
  }
}

export async function loadSave(id: string): Promise<SaveFile | null> {
  let text: string | null = null;
  if (desktop) text = await desktop.data.read(fileOf(id));
  else {
    try {
      text = localStorage.getItem(LS + id);
    } catch {
      text = null;
    }
  }
  return text ? readSave(text) : null;
}

export async function listSaves(): Promise<SaveSummary[]> {
  const out: SaveSummary[] = [];
  if (desktop) {
    for (const name of await desktop.data.list('saves')) {
      if (!name.endsWith('.json')) continue;
      try {
        const t = await desktop.data.read(`saves/${name}`);
        if (t) out.push(summary(readSave(t)));
      } catch {
        // A damaged file is left out of the list.
      }
    }
  } else {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k?.startsWith(LS)) continue;
        try {
          out.push(summary(readSave(localStorage.getItem(k) ?? '')));
        } catch {
          // Left out.
        }
      }
    } catch {
      // No storage in this browser.
    }
  }
  return out.sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
}

export async function deleteSave(id: string): Promise<void> {
  if (desktop) await desktop.data.remove(fileOf(id));
  else {
    try {
      localStorage.removeItem(LS + id);
    } catch {
      // Nothing to remove.
    }
  }
}

/** Offers the save as a file to keep (a download in a browser, a save dialog in the desktop app). */
export function exportSave(s: SaveFile): void {
  const blob = new Blob([JSON.stringify(s, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${s.start.siteName.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'wanderer'}-${s.savedAt.slice(0, 10)}.save.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
