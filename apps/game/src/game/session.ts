/**
 * A game being played: everything about it that is not drawing (components/PlayView.vue draws it
 * and maps keys to it). It holds the wanderer and the cast, the local map and the travel map,
 * the weather and the skills at work, and runs what happens as time passes (`tick`): needs and the
 * body, the weather and the light, fires and torches, the log. It reads the sky, gathers, knows the
 * towns' places of note, remembers what the character knew of the world, and saves.
 *
 * Its larger concerns are modules of their own, working on its state and reached through it
 * (docs/architecture.md, The session): the wanderer's fights (game/combat/fights.ts); the law and the
 * people at the wanderer's mercy (game/law/justice.ts); the body cared for and failing, sleep and
 * washing (game/wanderer/body-care.ts); the ground underfoot (game/wanderer/footing.ts); what the wanderer hears and
 * how they are sensed (game/wanderer/senses.ts); talking with the people about (game/town/talking.ts); and the
 * quests, the life, events and whereabouts (game/quests.ts, life.ts, events.ts, whereabouts.ts).
 *
 * It needs no browser to run: the world worker is reached through `SessionWorld`, and the
 * screens (the city view, the title) through `SessionHost`, so that scripts/session-test.ts can
 * play it in Node with stand-ins.
 */
import { Hunting } from './field/hunt';
import { Fieldcraft } from './field/fieldcraft';
import type { GroundWet } from './weather/wet';
import { reactive } from 'vue';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { GROUND_TILES, objectId as objectIdOf, type Season } from '@worldforge/core/local/tiles';
import { portraitOf, type PortraitSpec } from './draw/portrait';
import { makeItem, itemName, type Item } from '../actors/items/item';
import type { WorldSettings } from '@worldforge/core/settings';
import type { Weather } from '@worldforge/core/weather/weather';
import type { MessageDispatcher } from '../engine/messages';
import type { ChunkData, LocalSite, SiteInfo, SitePlace, StartSite, TownNode } from '../worker/protocol';
import type { RouteResult, WorkerClient } from '../app/worker-client';
import { background, onError } from '../app/errors';
import { desktop } from '../desktop';
import { Actor } from '../actors/actor';
import { Cast } from '../actors/cast';
import { check, DC } from '../actors/checks';
import { Body, History, Identity, Knowledge, Magic, Skills, type Moodlet } from '../actors/components';
import { Inventory } from '../actors/items/inventory';
import { Needs, type NeedId } from '../actors/needs';
import { Health } from '../actors/health';
import { airWord, seasonOf, seasonStartDoy, setStartDay, startDay, type PlaceClimate } from './weather/calendar';
import { HOME_KNOWN_M } from './discovery';
import { CULTURES } from '@worldforge/core/names/cultures';
import { templateFolk } from '@worldforge/core/names/bundles/index';
import { smallFolk } from '../actors/items/fit';
import { Game, SIGHT, type Hud } from './game';
import { GameMap } from './map';
import { Practice } from './wanderer/practice';
import { applySave, exportSave, makeSave, writeSave, type Dead, type SaveFile } from './save';
import type { RouteOptions } from '@worldforge/core/local/travel';
import { Travel } from './travel/travel';
import { Fights } from './combat/fights';
import { MonsterPowers } from './combat/powers';
import { Justice } from './law/justice';
import { Quests } from './quests';
import { Life } from './story/life';
import { Events } from './events';
import { Menaces } from './story/menaces';
import { Rivals } from './story/rivals';
import { Service } from './story/service';
import { Cataclysms } from './story/cataclysm';
import { Fey } from './fey/fey';
import { Survey } from './travel/survey';
import { Livings } from './events/livings';
import { Traces } from './events/traces';
import { Testing } from './testing';
import { Contracts } from './story/contracts';
import { Below } from './below/below';
import { Deep } from './deep/deep';
import { DeepPolitics } from './deep/deep-politics';
import { glare, glareFrom, glareSpec, setGlare } from '../actors/daylight';
import { Pests } from './sickness/pests';
import { Whereabouts } from './town/whereabouts';
import { Population } from '../world/population';
import { Fauna } from '../world/fauna';
import { Snares } from '../world/hunting';
import { Pits } from '../world/traps';
import { Trapping } from './field/trapping';
import { Climbing } from './field/climbing';
import { Feats } from './combat/feats';
import type { Foe } from './combat/foes';
import { Sites } from './below/sites';
import { Locks } from './below/locks';
import { ArmsDrawn } from './law/arms-drawn';
import { Modesty } from './law/modesty';
import { Denounce } from './law/denounce';
import { CaravanFight } from './economy/caravan-fight';
import { Scene } from './scene';
import { Piracy } from './water/piracy';
import { Rovers } from './water/rovers';
import { Marque } from './water/marque';
import { Raids } from './water/raids';
import { Ships } from './water/ships';
import { Fingerposts } from './travel/fingerposts';
import { Wayfaring } from './travel/wayfaring';
import { OUT_R, RIM_R, rimOf, shutIn } from './travel/ways-out';
import { Deck } from './water/deck';
import { Boats } from './water/boats';
import { Ferries } from './water/ferries';
import { Voyages } from './water/voyages';
import { Cargo } from './economy/cargo';
import { Diving } from './field/diving';
import { Devotions } from './faith/devotion';
import { Storms } from './weather/storms';
import { Fires } from './weather/fires';
import { Hazards } from './weather/hazards';
import { Digging } from './weather/digging';
import { Homesteads } from './home/homestead';
import { Hands } from './home/hands';
import { Party } from './party/party';
import { Mishaps } from './combat/mishaps';
import { Threats } from './combat/threats';
import { Earthwork } from './field/earthwork';
import { Hauling } from './field/hauling';
import { Farming } from './field/farming';
import { Livestock } from './home/livestock';
import { HomeWorks } from './home/home-works';
import { Stockcraft } from './field/stockcraft';
import { Households } from './town/households';
import { Topics } from './town/topics';
import { Sleepers } from './town/sleepers';
import { Renown } from './law/reputation';
import { Outfits } from './law/outfits';
import { Factions } from './law/factions';
import { Desertion } from './law/desertion';
import { Labyrinths } from './below/labyrinth';
import { Arenas } from './below/arena';
import { Endless } from './below/endless';
import { Hidden } from './below/hidden';
import { GroundHazards } from './below/ground-hazards';
import { Residents } from './below/residents';
import { Curses } from './below/curses';
import { Epidemics } from './sickness/epidemics';
import { Markets } from './economy/markets';
import { Timetable, runWorld, type TimedPart } from './turn';
import { Realms } from './economy/realms';
import { Campaigns } from './war/campaigns';
import { Aftermath } from './war/aftermath';
import { Battles } from './war/battles';
import type { Seen } from '../rules/values';
import { Children } from './home/children';
import { Kin } from './home/kin';
import { Marriage } from './home/marriage';
import { Conscience } from './wanderer/conscience';
import { Crown } from './story/crown';
import { Rule } from './war/rule';
import { Reign } from './story/reign';
import { Command } from './war/command';
import { Warband } from './war/warband';
import { Sieges } from './war/sieges';
import { Soldiering } from './war/soldiering';
import { Coins } from './economy/coinage';
import { Bank } from './economy/bank';
import { Earning } from './economy/earning';
import { Dealings } from './economy/dealings';
import { Attraction, LOOKS_CAUSES } from './town/attraction';
import { Vice } from './town/vice';
import { Rescue } from './law/rescue';
import { CHILD_AGE, contentOf, type ContentOptions } from './content';
import { Train } from './economy/train';
import { Riding } from './travel/riding';
import { Zoonoses } from './sickness/zoonoses';
import { Illness } from '../actors/illness';
import { WildGround } from './weather/wildground';
import { Dwellers } from './below/dwellers';
import { applyScenario } from './story/scenario';
import { exportParts, importParts } from './session-parts';
import { wireTravel } from './session-travel';
import { LIGHT_REACH, wireBubble, wireGame } from './session-wiring';
import { Woodcraft } from './field/woodcraft';
import { Herbs } from './field/herbs';
import { Mining } from './field/mining';
import { Fishing } from './field/fishing';
import { Lines } from '../world/fishing';
import { CampsAway } from './camping/away';
import { Conversation } from './town/conversation';
import { dryRacks, Preserving } from './field/preserving';
import { Crafting } from './crafting';
import { Alchemist } from './alchemy/alchemy';
import { Spellcasting } from './magic/magic';
import { Teaching } from './magic/teaching';
import { Imbuing } from './magic/imbuing';
import { PlacedSpells } from './magic/placed';
import { Cursing } from './magic/cursing';
import { Servants } from './magic/servants';
import { BodyMagic } from './magic/body-magic';
import { Sigils } from './magic/sigils';
import { Shapes } from './magic/shapes';
import { Oils } from './alchemy/oils';
import { ageFood, spoilStage } from '../actors/items/spoil';
import { type BlowId, type Stance } from '../rules/combat';
import { callName } from '../world/folk-fight';
import { Strife } from '../world/strife';
import { Law } from '../world/law';
import type { Resident } from '../world/population';
import { WeatherService, type Sky, type SkyPicture } from './weather/weather';
import type { RoofMode } from './draw/roofs-mode';
import { cap, cheb, hash32 } from '../util';
import { BodyCare } from './wanderer/body-care';
import { Footing } from './wanderer/footing';
import { Senses } from './wanderer/senses';
import { Focus } from './wanderer/focus';
import { Concern } from './town/concern';
import { Talking } from './town/talking';
import { nameAfterTowns, registerWorldIllnesses } from './sickness/world-illnesses';
import { signLine } from './draw/signs';
import { DeepTies } from './deep/deep-ties';
import { bodyTurn, bubbleTurn } from './session-turn';
import { cutBrush, snareHere, startCut } from './session-field';
import type { Ask } from '../worker/requests';
import { Court } from './law/court';
import { FolkLaw } from './law/folk-law';
import { Burnables } from './field/burnables';
import { Regions } from './travel/regions';
import { Hamlet } from './home/hamlet';
import { Village } from './home/village';
import { HomeWorld } from './home/home-world';
import { Neighbours } from './home/neighbours';
import { heritageStart, inherit } from './story/heritage';
import { Prison } from './law/prison';

/** What a game is begun or carried on from. */
export interface PlayOptions {
  site: StartSite;
  tile: [number, number];
  sites: LocalSite[];
  gameId: string;
  settings: WorldSettings;
  /** A saved game to carry on from. */
  restore: SaveFile | null;
  /** The new character (for a new game). */
  character: Actor | null;
  /** What a new game includes (game/content.ts); a saved game keeps its own. */
  content?: ContentOptions;
  /**
   * The settlement whose local frame the world is laid out in, when it is not `site` (a new life
   * in an old game's world: its start; `site` is then the new character's home).
   */
  frame?: StartSite;
  /** A new life in an old game's world (game/story/heritage.ts): that game, as it stood when its wanderer died. */
  heritage?: SaveFile;
}

/** The world worker, as far as a game in play needs it (app/worker-client.ts). */
export interface SessionWorld {
  bus: MessageDispatcher;
  requestChunk(cx: number, cy: number): void;
  climate(lon: number, lat: number): Promise<PlaceClimate>;
  requestRoute(from: [number, number], to: [number, number], options?: RouteOptions): Promise<RouteResult>;
  /** The residents about a tile at a time, placed by their day plan (none: nobody is placed). */
  requestPeople?: WorkerClient['requestPeople'];
  /** The animals about a tile (none: no animals). */
  requestAnimals?: WorkerClient['requestAnimals'];
  requestRooms?: WorkerClient['requestRooms'];
  /** The plants of the region about a place (alchemy, Stage A1; none: the generic healing herbs only). */
  flora?: WorkerClient['flora'];
  /** The endless dungeons (D5: game/below/endless.ts; none: no endless dungeons). */
  endless?: WorkerClient['endless'];
  /** The Underworld's travel map, its ways in, and where one is set down in it (none: no deep). */
  deepAtlas?: WorkerClient['deepAtlas'];
  deepWay?: WorkerClient['deepWay'];
  deepWhere?: WorkerClient['deepWhere'];
  deepLanding?: WorkerClient['deepLanding'];
  /** The wild game a place holds (none: no signs of game on the travel map). */
  game?: WorkerClient['game'];
  /** The towns and the roads between them, for illness (none: no sickness goes about the towns). */
  towns?: WorkerClient['towns'];
  /** The markets as the seed makes them (none: prices keep to the items' worth). */
  markets?: WorkerClient['markets'];
  /** A ship's course on a sea lane (worker/markets.ts `seaRouteOf`; game/water/voyages.ts). */
  seaRoute?: WorkerClient['seaRoute'];
  /** The ways by river from a town (worker/river-lanes.ts; game/water/voyages.ts). */
  riverLanes?: WorkerClient['riverLanes'];
  /** A faith's gods, tenets and holy places (worker/faith-view.ts; game/faith/devotion.ts). */
  faith?: WorkerClient['faith'];
  faithOfLand?: WorkerClient['faithOfLand'];
  /** Any plain request of the world (worker/requests.ts): a new one needs no field of its own here (none in the tests unless stubbed). */
  request?: Ask;
  hazards?: WorkerClient['hazards'];
  /** The realms as the seed makes them (none: no wars begin or end, and the harvests are as the land's). */
  realms?: WorkerClient['realms'];
  /** Days of trade between the markets, reckoned in the worker (none: the game reckons them itself, on its own thread). */
  trade?: WorkerClient['trade'];
  /** The realms' harvests, reckoned in the worker (none: the game reckons them itself). */
  harvests?: WorkerClient['harvests'];
  /** Places the people of the wanderer's life in their towns (worker/ties.ts). */
  ties?: WorkerClient['ties'];
  /** A town's walls, and a resident by their id (game/war/aftermath.ts). */
  wallsAt?: WorkerClient['wallsAt'];
  resident?: WorkerClient['resident'];
  /** Names of a people (for the watch sent for from their post). */
  names?: WorkerClient['names'];
  site: WorkerClient['site'];
  /** The roads, settlements and lairs of a box of the world (for rumours of the country about: game/town/conversation.ts). */
  requestArea?: WorkerClient['requestArea'];
  /** What the world's lore says of a realm, a faith or a land (game/town/topics.ts). */
  requestLore?: WorkerClient['requestLore'];
  /** The settlements about a point (none: the ones the game began with are kept). */
  sitesNear?: WorkerClient['sitesNear'];
  /** The world's towns and cities that a game can begin in (for what the character knew). */
  starts(): StartSite[];
}

/** The screens about the game (screens/play.ts). */
export interface SessionHost {
  /** Talking with someone, on its screen (screens/talk.ts). */
  converse?(c: Conversation): void;
  /** A town's or city's view, with the party at the place nearest `at` (or where it stands). */
  openCity(siteId: string, at?: { lon: number; lat: number }, arrived?: boolean): Promise<void>;
  /** Back to the title. */
  toTitle(): void;
  /** The wanderer has died: the screen that says so (screens/play.ts). */
  onDeath?(): void;
  /** The wanderer called back from the dead by a temple's priests, and what became of the company (screens/fate.ts). */
  raised?(story: string[]): void;
  /** A person at the wanderer's mercy (yielded, fallen, bound): the choices (screens/mercy.ts). */
  mercy?(r: Resident): void;
  /** The camp screen (screens/camp.ts). */
  showCamp?(): void;
  /** Set upon: every window over the map closed, and the wanderer told (screens/play.ts). */
  attacked?(why: string): void;
  /** A settlement's notice board (screens/notices.ts). */
  notices?(site: SiteInfo): void;
  /** A battle with the wanderer in it: its window (screens/battle.ts). */
  battle?(): void;
  /** The wanderer's company, and their army (screens/warband.ts). */
  warband?(): void;
  /** The settlement about a homestead (screens/village.ts). */
  village?(home: string): void;
  /** The wanderer's family (screens/family.ts). */
  family?(): void;
  /** Handing it on (screens/heir.ts). */
  heir?(): void;
  /** A voyage by sea under way, its window opened again (screens/voyage.ts; a game loaded at sea). */
  voyage?(): void;
  /** The prayer window (screens/prayer.ts): at a shrine or altar, its offerings and calls. */
  prayer?(): void;
  /** Looks over the person on a tile (screens/person.ts; the skill menu's "Look them over"). */
  lookAt?(x: number, y: number): void;
  /** The crafting window (screens/crafting.ts; the skill menu's "Work the log"). */
  crafting?(): void;
  /** The fight screen, with a foe first among those in reach (the skill menu's "Fight"). */
  fight?(foe: Foe): void;
  /** The arrest and the court as a dialog (screens/court.ts; game/law/court.ts). */
  court?(): void;
  /** What can be built (or made for the house) at a tile of the homestead (screens/homestead.ts). */
  homestead?(x: number, y: number, what: 'build' | 'furnish' | 'manage'): void;
}

export interface SleepOptions {
  /** Wake early once rested. */
  untilRested?: boolean;
  /** Rest awake rather than sleep. */
  awake?: boolean;
  /** Runs after each hour (a camp's night events). */
  onHour?: (h: number) => void;
}

const NEED_LABEL: Record<NeedId, string> = { hunger: 'Food', thirst: 'Water', sleep: 'Rest', stamina: 'Stamina', heat: 'Warmth', wet: 'Dry', clean: 'Clean' };
/** Within this many tiles, those set on the wanderer keep them off the travel map (toTravel). */
const PURSUIT = 30;
/** Real minutes between autosaves (when something has happened). */
const AUTOSAVE_MS = 3 * 60 * 1000;

/** The ground in a few words for the weather panel: puddles, ice and mud (backlog W1). */
function groundWords(s: Sky): string {
  const parts: string[] = [];
  if (s.pool >= 0.15) parts.push(s.frozen ? 'the puddles are frozen' : s.pool >= 0.6 ? 'puddles everywhere' : 'puddles in the ruts');
  if (s.mud > 0.5 && !s.frozen) parts.push('the ground is muddy');
  if (s.iceCm >= 10) parts.push('still water is frozen hard');
  else if (s.iceCm >= 3) parts.push('thin ice on still water');
  else if (s.frozen && s.mud === 0 && s.pool < 0.15) parts.push('the ground is frozen hard');
  return parts.length ? `; ${parts.join(', ')}` : '';
}

export class PlaySession {
  readonly cast: Cast;
  readonly map: GameMap;
  readonly game: Game;
  readonly travel: Travel;
  /** The residents about the wanderer (world/population.ts), the animals (world/fauna.ts), and the snares set (world/hunting.ts). */
  readonly people: Population;
  readonly fauna: Fauna;
  readonly snares = new Snares();
  /** People in fights (world/strife.ts), and the law (world/law.ts). */
  readonly strife: Strife;
  readonly law = new Law();
  /** The wanderer's fights: blows, yielding, shooting (game/combat/fights.ts). */
  readonly fights = new Fights(this);
  /** What some monsters do past their blows (game/combat/powers.ts). */
  readonly powers = new MonsterPowers(this);
  /** The wanderer's body: sleep, washing, wounds, fainting, collapse, death (game/wanderer/body-care.ts). */
  readonly body = new BodyCare(this);
  /** The ground underfoot: wet, mud and ice (game/wanderer/footing.ts). */
  readonly footing = new Footing(this);
  /** What the wanderer hears, and how the animals sense them (game/wanderer/senses.ts). */
  readonly senses = new Senses(this);
  /** Focused senses (Z; game/wanderer/focus.ts). */
  readonly focus = new Focus(this);
  /** Talking with and looking over the people about (game/town/talking.ts). */
  readonly talking = new Talking(this);
  /** What people make of a wanderer who is hurt (game/town/concern.ts). */
  readonly concern = new Concern(this);
  /** People struck and at the wanderer's mercy, and the law (game/law/justice.ts). */
  readonly justice: Justice = new Justice(this);
  /** The arrest and the court, as the wanderer goes through them (game/law/court.ts; docs/design/justice.md). */
  readonly court = new Court(this);
  /** The law for the people as for the wanderer (game/law/folk-law.ts). */
  readonly folkLaw = new FolkLaw(this);
  /** Days in the cells, in a cell (game/law/prison.ts; docs/design/justice.md, J2). */
  readonly prison = new Prison(this);
  /** The town's troubles taken up, and the journal (game/quests.ts). */
  readonly quests: Quests = new Quests(this);
  /** The people of the character's life in the world, and the obligations it began with (game/story/life.ts). */
  readonly life = new Life(this);
  /** Where people are to be found (game/town/whereabouts.ts). */
  readonly whereabouts = new Whereabouts(this);
  /** Events and the storyteller who paces them (game/events.ts). */
  readonly events: Events;
  /** Others in the trade, after the same work (game/story/rivals.ts). */
  readonly rivals = new Rivals(this);
  /** The great foes at work in the world (game/story/menaces.ts). */
  readonly menaces = new Menaces(this);
  /** The wanderer in the service of one of them (game/story/service.ts). */
  readonly service = new Service(this);
  /** What is to end the world, unless someone stops it (game/story/cataclysm.ts). */
  readonly cataclysm = new Cataclysms(this);
  /** The fey and their courts (game/fey/fey.ts). */
  readonly fey = new Fey(this);
  /** Surveying, and maps (game/travel/survey.ts). */
  readonly survey = new Survey(this);
  /** What events leave behind them, and how the wanderer lives, as the storyteller sees it (game/events/). */
  readonly traces = new Traces(this);
  readonly living = new Livings(this);
  /** What comes slowly brought about at once, to try it out (game/testing.ts; F8). */
  readonly testing = new Testing(this);
  /** Work the wanderer has put up for them (game/story/contracts.ts). */
  readonly contracts = new Contracts(this);
  /** The numbered places of caves, dungeons, groves and caverns: told, stocked (game/below/below.ts). */
  readonly below: Below;
  /** The travel map of the deep (game/deep/deep.ts). */
  readonly deep: Deep;
  /** The politics of the deep in play (U6): welcomes, wars, prices and the tunnels' strife. */
  readonly politics: DeepPolitics;
  /** Fieldcraft on the local map: the skill menu, fires, roasting (game/field/fieldcraft.ts). */
  readonly field = new Fieldcraft(this);
  /** Hunting by tracking: signs of game on the travel map, trails on the local map (game/field/hunt.ts). */
  readonly hunt = new Hunting(this);
  /** The wanderer's pits, and trapping (world/traps.ts, game/field/trapping.ts; fieldcraft.md, stage 3). */
  readonly pits = new Pits();
  readonly traps = new Trapping(this);
  /** Felling and cutting wood (world/woodcraft.ts, game/field/woodcraft.ts). */
  readonly wood = new Woodcraft(this);
  /** Herbs in the wild: patches noticed and gathered, searching for herbs (game/field/herbs.ts; fieldcraft.md, Stage 7). */
  readonly herbs = new Herbs(this);
  /** Mining for alchemy's minerals: veins worked, outcrops noticed and broken out (game/field/mining.ts; alchemy.md, Stage A4c). */
  readonly mining = new Mining(this);
  /** Rafts, punts and hired boats (game/water/boats.ts; docs/design/water.md, W2). */
  readonly boats = new Boats(this);
  /** Ferries over the rivers (game/water/ferries.ts; water.md, W3). */
  readonly ferries = new Ferries(this);
  /** Fingerposts at the forks and the edges of settlements (game/travel/fingerposts.ts), and following a road on the travel map (game/travel/wayfaring.ts). */
  readonly fingerposts = new Fingerposts(this);
  readonly wayfaring = new Wayfaring(this);
  /** Voyages by sea from a port's docks (game/water/voyages.ts; water.md, W4). */
  readonly voyages = new Voyages(this);
  /** A caravan attacked, fought on the local map (game/economy/caravan-fight.ts). */
  readonly caravanFight = new CaravanFight(this);
  /** The deck of the ship one sails in (game/water/deck.ts; water.md, W6b). */
  readonly deck = new Deck(this);
  /** Ships of the wanderer's own (game/water/ships.ts; water.md, W6c). */
  readonly ships = new Ships(this);
  /** Ships met with at sea, taken, and the price of it (game/water/piracy.ts; water.md, W6e). */
  readonly piracy = new Piracy(this);
  /** Pirates with a name (game/water/rovers.ts), letters of marque (game/water/marque.ts), and ships set on at anchor (game/water/raids.ts; water.md, W7). */
  readonly rovers = new Rovers(this);
  readonly marque = new Marque(this);
  readonly raids = new Raids(this);
  /** What is going on about the wanderer, kept in a save (game/scene.ts). */
  readonly scene = new Scene(this);
  /** A cargo of one's own, bought and sold by the lot at the docks (game/economy/cargo.ts). */
  readonly cargo = new Cargo(this);
  /** Shellfish beds, pearls and coral (game/field/diving.ts). */
  readonly diving = new Diving(this);
  /** Piety, the favoured deity, prayer and calling on the gods (game/faith/devotion.ts; docs/design/religion.md). */
  readonly devotion = new Devotions(this);
  /** Lightning, hail, blizzards and fog over water (game/weather/storms.ts; docs/design/weather-and-world.md, X5a). */
  readonly storms = new Storms(this);
  /** Fire on the local map: spreading, smoke, burnt ground (game/weather/fires.ts; X5b). */
  readonly fires = new Fires(this);
  /** Floods and forest fires afar (game/weather/hazards.ts; X5c). */
  readonly hazards = new Hazards(this);
  /** Shafts, tunnels, props, ditches and dams (game/weather/digging.ts; X5d). */
  readonly digging = new Digging(this);
  /** Climbing trees and walls (game/field/climbing.ts). */
  readonly climbing = new Climbing(this);
  /** Shoving and leaping (game/combat/feats.ts). */
  readonly feats = new Feats(this);
  /** What is remembered of the places below: residents, traps, caches, chests opened (game/below/sites.ts). */
  readonly sites = new Sites();
  /** Locked doors and chests (game/below/locks.ts). */
  readonly locks = new Locks(this);
  /** Other people's houses: leave, barred doors, knocking, what is kept there (game/town/households.ts). */
  readonly households = new Households(this);
  /** People asleep: woken by noise or by hand, and stepped over (game/town/sleepers.ts). */
  readonly sleepers = new Sleepers(this);
  /** Weapons drawn and put away, and the town's eye on a blade bare (game/law/arms-drawn.ts). */
  readonly armsDrawn = new ArmsDrawn(this);
  /** Going without clothes, as the people here take it (game/law/modesty.ts). */
  readonly modesty = new Modesty(this);
  /** Witches and sorcerers named to the watch where the people forbid it (game/law/denounce.ts). */
  readonly denounce = new Denounce(this);
  /** The wanderer's reputation, by place and type: what it does, and the deeds that make it (game/law/reputation.ts). */
  readonly reputation = new Renown(this);
  /** The factions: who belongs to what, the wanderer's standings and memberships (game/law/factions.ts). */
  readonly factions = new Factions(this);
  /** A deserter's flight from the army, and the clearing of their name (game/law/desertion.ts). */
  readonly desertion: Desertion = new Desertion(this);
  /** Outfits, and the disguise worn (game/law/outfits.ts). */
  readonly outfits = new Outfits(this);
  /** The labyrinths of the great cities: their keepers, gates and books (game/below/labyrinth.ts, D3). */
  readonly labyrinths = new Labyrinths(this);
  /** The arenas of the great cities: their gladiators, games, bets and bouts (game/below/arena.ts, D4). */
  readonly arenas = new Arenas(this);
  /** The endless dungeons: their visits and the deepest reached (game/below/endless.ts, D5). */
  readonly endless = new Endless(this);
  /** Traps, secret doors and hidden caches, and searching for them (game/below/hidden.ts). */
  readonly hidden = new Hidden(this);
  /** Webs, brambles, bogs and the like underfoot (game/below/ground-hazards.ts). */
  readonly footholds = new GroundHazards(this);
  /** Who lives in the places below now, and laying the dead to rest (game/below/residents.ts). */
  readonly residents = new Residents(this);
  /** The cursed lands, what their curses do, and their healing once lifted (game/below/curses.ts). */
  readonly curses = new Curses(this);
  /** Special ground underfoot: lava crust, hidden crevasses, geysers (game/weather/wildground.ts). */
  readonly wild = new WildGround(this);
  /** Illness among the people about and in the towns (game/sickness/epidemics.ts). */
  readonly epidemics: Epidemics = new Epidemics(this);
  /** The markets: their prices, and what has moved them (game/economy/markets.ts). */
  readonly markets: Markets = new Markets(this);
  /** The realms' wars and peace, and their harvests, in play (game/economy/realms.ts). */
  readonly realms: Realms = new Realms(this);
  /** Their wars on the ground: armies, sieges, and towns that change hands (game/war/campaigns.ts). */
  readonly campaigns: Campaigns = new Campaigns(this);
  /** The realms' coin: the purse's worth where one is, money changers, barter (game/economy/coinage.ts). */
  readonly coins: Coins = new Coins(this);
  /** The counting houses: coin left on account, and drawn again (game/economy/bank.ts). */
  readonly bank: Bank = new Bank(this);
  /** Wages for a day's work, and fees for the skills (game/economy/earning.ts). */
  readonly earning: Earning = new Earning(this);
  /** The day's checks at each place (haggling, persuasion): once a day, saved (game/economy/dealings.ts). */
  readonly dealings = new Dealings();
  /** Who is drawn to whom, and what it changes (game/town/attraction.ts; C6, C7). */
  readonly attraction: Attraction = new Attraction(this);
  /** The people about coming to the wanderer's aid (game/law/rescue.ts). */
  readonly rescue: Rescue = new Rescue(this);
  /** The seedier side of the towns: dice, company, debts and raids (game/town/vice.ts; N5). */
  readonly vice: Vice = new Vice(this);
  /** The wanderer's pack mule and handcart (game/economy/train.ts). */
  readonly train: Train = new Train(this);
  /** Mounts: riding them, keeping them, and the stables (game/travel/riding.ts). */
  readonly riding: Riding = new Riding(this);
  /** Vermin at the stores of the towns (game/sickness/pests.ts). */
  readonly pests = new Pests(this);
  /** Illnesses caught from animals, and the marsh's insects (game/sickness/zoonoses.ts). */
  readonly zoonoses = new Zoonoses(this);
  /** The deep's ties to the land: traders from below, word of the deep, work below (game/deep/deep-ties.ts). */
  readonly ties = new DeepTies(this);
  /** What the realms' wars leave: gates shut, houses burnt, people driven out (game/war/aftermath.ts). */
  readonly aftermath: Aftermath = new Aftermath(this);
  /** Serving in an army: its camps, orders, rank and pay (game/war/soldiering.ts). */
  readonly soldiering: Soldiering = new Soldiering(this);
  /** A company of soldiers under the wanderer (game/war/warband.ts); and the command of a whole army (game/war/command.ts). */
  readonly warband: Warband = new Warband(this);
  readonly command: Command = new Command(this);
  /** The wanderer in a warlord's place (game/story/reign.ts), and a realm of their own after it (game/story/crown.ts). */
  readonly reign: Reign = new Reign(this);
  readonly crown: Crown = new Crown(this);
  /** Who rules each realm, its laws, and who holds its towns (game/war/rule.ts; docs/design/kingdoms.md). */
  readonly rule: Rule = new Rule(this);
  /** A siege from both sides of the wall: its lines, and a day's work in it (game/war/sieges.ts). */
  readonly sieges: Sieges = new Sieges(this);
  /** A battle with the wanderer in it (game/war/battles.ts). */
  readonly battles: Battles = new Battles(this);
  /** The people who live in the places below and about (game/below/dwellers.ts). */
  readonly dwellers = new Dwellers(this);
  /** The tongue the wanderer has chosen to speak with each person (game/town/conversation.ts, "Speak in…"; world/speech.ts), by their id. */
  readonly spokenWith = new Map<string, number>();
  /** Lines and nets set, and fishing (world/fishing.ts, game/field/fishing.ts; fieldcraft.md, stage 4). */
  readonly lines = new Lines();
  readonly fishing = new Fishing(this);
  /** The camps left standing (game/camping/away.ts; fieldcraft.md, stage 5). */
  readonly campsAway = new CampsAway(this);
  /** Smoking, salting and drying food (game/field/preserving.ts). */
  readonly preserve = new Preserving(this);
  /** What is put on a fire burns (game/field/burnables.ts). */
  readonly burnables = new Burnables(this);
  /** The regions whose names the wanderer knows (game/travel/regions.ts). */
  readonly regions = new Regions(this);
  /** What people know of the realm, the law, the country and its markets, asked in talk (game/town/topics.ts). */
  readonly topics = new Topics(this);
  /** Homesteads, and the buildings planned and built on them (game/home/homestead.ts; docs/design/homestead.md, H2). */
  readonly homesteads = new Homesteads(this);
  /** How they stand in the world: known, called at, taxed (game/home/home-world.ts; H7); and those who come to live by them (game/home/neighbours.ts). */
  readonly homeWorld = new HomeWorld(this);
  /** What a hamlet by a homestead has in common (game/home/hamlet.ts). */
  readonly hamlet = new Hamlet(this);
  /** The settlement that grows up about one (game/home/village.ts; docs/design/settlements.md). */
  readonly village: Village = new Village(this);
  readonly neighbours = new Neighbours(this);
  /** Hands hired to work on them (game/home/hands.ts; H3). */
  readonly hands = new Hands(this);
  /** The companions who travel with the wanderer (docs/design/party.md; game/party/party.ts). */
  readonly company = new Party(this);
  /** The wanderer's own conscience (game/wanderer/conscience.ts); and, with it, everyone by who has a view of what they have done. */
  readonly conscience: Conscience = new Conscience(this);
  did(what: Seen, k = 1): void {
    this.conscience.did(what, k);
    this.company.mind.saw(what, k);
    this.marriage.hears(what, k);
  }
  /** Courting, and the wanderer's marriage (game/home/marriage.ts). */
  readonly marriage: Marriage = new Marriage(this);
  /** The wanderer's children (game/home/children.ts; docs/design/heirs.md). */
  readonly children: Children = new Children(this);
  /** Their other people; and handing on what they have (game/home/kin.ts). */
  readonly kin: Kin = new Kin(this);
  /** Years are going by, and the wanderer is not living through them by the hour (game/story/heirs.ts). */
  passing = false;
  /** Who is hostile to whom, and whom each goes for (game/combat/threats.ts); harm gone astray, and the people's shots (game/combat/mishaps.ts). */
  readonly threats = new Threats(this);
  readonly mishaps = new Mishaps(this);
  /** The fields and gardens of the wanderer's homesteads (game/field/farming.ts). */
  readonly farms = new Farming(this);
  /** Their livestock (game/home/livestock.ts), its mangers and henhouses and the hives (game/home/home-works.ts), and the work with them and their fences (game/field/stockcraft.ts). */
  readonly stock = new Livestock(this);
  readonly homeWorks = new HomeWorks(this);
  readonly stockcraft = new Stockcraft(this);
  /** Heavy things dragged and pushed along the ground (game/field/hauling.ts). */
  readonly hauling = new Hauling(this);
  /** Mud, reeds and dry grass gathered, and bricks laid out to dry (game/field/earthwork.ts; H3). */
  readonly earthwork = new Earthwork(this);
  /** Crafting: the work, the benches hired, shearing and nettles (game/crafting.ts; docs/design/crafting.md). */
  readonly crafting = new Crafting(this);
  /** Magic: the spells known and carried, casting, and the spells at work (game/magic/magic.ts; docs/design/magic.md). */
  readonly magic = new Spellcasting(this);
  /** Alchemy's ingredients: gathering, knowing, eating raw, toxicity (docs/design/alchemy.md, Stage A1). */
  readonly alchemy = new Alchemist(this);
  readonly teaching = new Teaching(this);
  readonly imbuing = new Imbuing(this);
  readonly placed = new PlacedSpells(this);
  readonly cursing = new Cursing(this);
  readonly servants = new Servants(this);
  readonly bodyMagic = new BodyMagic(this);
  readonly sigils = new Sigils(this);
  readonly shapes = new Shapes(this);
  readonly oils = new Oils(this);
  /** When the tracks were last weathered; when each kind of noise was last told of (game seconds). */
  lastTracksAt = -1;
  /** The towns' places of note, as asked of the worker (by town), for using a place on foot. */
  private siteCache = new Map<string, SiteInfo | null>();
  private hereAt = '';
  /** Where the settlements about were last asked for (local metres), so that far travel brings the towns there. */
  private sitesAt: [number, number] | null = null;
  /** When food was last aged (actors/items/spoil.ts). */
  private spoiledAt = -1;
  readonly weather: WeatherService;
  readonly practice: Practice;
  /** What the panel and log show of the map (game/game.ts writes it). */
  readonly hud = reactive<Hud>({ place: '', where: '', clock: '', log: [], look: [], mode: 'play', loading: 0 });
  /** What the panel shows otherwise (reactive). */
  readonly state = reactive({
    /** On foot (the local map), travelling (the travel map), or travelling in the deep (its own travel map: game/deep/deep.ts). */
    mode: 'local' as 'local' | 'travel' | 'deep',
    /** What the game includes (game/content.ts): attraction, the seedier side. Saved; changeable in play (the Keys screen). */
    content: contentOf(undefined),
    /** How dark it is out of doors (the travel map dims). */
    darkness: 0,
    saving: false,
    /** The local map's zoom (kept in the save). */
    zoom: 2,
    /**
     * Levels looked up (more than 0) or down (less than 0) from the wanderer's own, with < and >:
     * the map is then drawn as a slice at that level (game/draw/renderer.ts). 0: the surface.
     */
    view: 0,
    /** Roofs over buildings: never, always, or unless the wanderer is inside (kept in the save). */
    roofs: 'auto' as RoofMode,
    /** The party, for the side of the map (game/party/party.ts). */
    party: [] as { id: string; name: string; word: string; bar: number; waits: boolean; doing: string }[],
    /** Attending with focused senses (game/wanderer/focus.ts). */
    focused: false,
    name: '',
    line: '',
    /** The wanderer's portrait as they are now (game/draw/portrait.ts). */
    portrait: null as PortraitSpec | null,
    /** Health and the needs as bars and words (actors/health.ts, actors/needs.ts), and the air. */
    needs: [] as { id: NeedId | 'health'; label: string; word: string; bar: number }[],
    /** The wanderer has died (combat.md, permadeath): of what, and when. */
    dead: null as Dead | null,
    /**
     * How the wanderer fights (combat.md, stage 2): the standing aim (a part's id; null, anywhere),
     * the blow (null: the weapon's best), and the stance; walking into a beast in a fight strikes
     * with them, and the fight menu (Shift+F) changes them.
     */
    fight: { aim: null as string | null, blow: null as BlowId | null, stance: 'balanced' as Stance },
    /** The wanderer has yielded (to robbers, or the law) and not fought on since; bound hand and foot. */
    yielded: false,
    bound: false,
    air: '',
    /** The weather and the hour in words (game/weather/weather.ts), and as the panel's picture of the sky. */
    weather: null as { when: string; wind: string; air: string; sun: string } | null,
    sky: null as SkyPicture | null,
  });
  /** How the local map should look now: the sky's colour, snow lying, the season, the light (game/draw/renderer.ts). */
  look: { sky: number; snowCm: number; season: Season; light: number; wet?: GroundWet | null } = { sky: 0xffffff, snowCm: 0, season: 'summer', light: 1 };
  /** Rain or snow falling where the wanderer can see it (null: none, or indoors). */
  falling: Weather | null = null;
  /** Called when something on screen has changed (set by the view). */
  onRedraw: () => void = () => {};

  /** The sky now (the light, the weather): what fights and shots see by. */
  skyNow: Sky;
  /** When the daylight's toll on one of the deep was last taken (U7). */
  private glareAt = 0;
  /** A new game's wanderer being set where they begin (a city of the deep, an exile's way up): no daylight yet. */
  placing = false;
  lastSky: Sky | null = null;
  lastT: number;
  private climateAt: [number, number] | null = null;

  /** Asks again for the climate where the party is (a curse lifted, or its healing come this far). */
  refreshClimate(): void {
    this.climateAt = null;
  }
  torchS = 0;
  private lastReading: { hour: number; text: string } | null = null;

  /** Something has befallen the wanderer: rest and sleep are broken off, and a journey stopped. */
  raiseAlarm(): void {
    this.body.alarm = true;
  }
  /** After travelling, the wanderer is set on open ground once the chunks there have come. */
  private needFooting = false;
  /** Set down on foot from the travel map here, not yet known to be a place one can walk away from (game/travel/ways-out.ts). */
  private setDown: { x: number; y: number } | null = null;
  /** Game time at the last save (-1: never), to know whether there is anything new to save. */
  private savedAt: number;
  private offs: (() => void)[] = [];

  /** The towns known: the world's illnesses named after one of them take its name (game/sickness/world-illnesses.ts). */
  nameIllnesses(towns: TownNode[]): void {
    nameAfterTowns(towns);
  }

  constructor(readonly world: SessionWorld, readonly host: SessionHost, readonly o: PlayOptions) {
    this.cast = new Cast(world.bus);
    // (Before the first of the map is asked for: no homestead of the wild is laid on one of the wanderer's: core local/steads.ts.)
    const homes = o.restore?.homestead?.homes;
    if (homes?.length) background(world.request?.('steadsAvoid', { at: homes.map((h) => [h.x, h.y] as [number, number]) }) ?? Promise.resolve(), 'the homestead');
    // The world's own illnesses (game/sickness/world-illnesses.ts), before anything is caught.
    registerWorldIllnesses(o.settings.seed);
    const data = o.restore?.character;
    const who = o.character ?? (data ? Actor.fromJSON(data) : null);
    if (who) this.cast.setPlayer(who);
    // The game's day 0 in the year: as saved, or the season a new character chose (game/weather/calendar.ts).
    // (A new life in an old world keeps its calendar: game/story/heritage.ts.)
    setStartDay(o.restore ? (o.restore.startDoy ?? 110) : o.heritage ? (o.heritage.startDoy ?? 110) : seasonStartDoy(who?.get(History)?.d.season, o.site.lat));
    // The wanderer's purse reckons by the coin of the place (game/economy/coinage.ts).
    this.coins.attach();
    // Illness (actors/illness.ts), for a character made or saved before it.
    if (who && !who.get(Illness)) who.add(new Illness(Illness.fresh()));
    this.cast.setClock(o.restore?.time ?? (o.heritage ? heritageStart(o.heritage) : 8 * 3600));

    this.map = new GameMap((cx, cy) => world.requestChunk(cx, cy));
    this.game = new Game(this.map, o.tile, o.sites, o.site.name, this.hud);
    const game = this.game;
    if (!o.restore && o.heritage) game.time = heritageStart(o.heritage);
    // The game's own chance, from its id (a save carries on the stream where it was).
    game.dice.state = hash32(`dice|${o.gameId}`);
    if (!o.restore || !o.restore.discovered) {
      // A new game knows the country about home (older saves: about where they stand).
      game.discovery.reveal(game.px, game.py, this.player?.get(Knowledge)?.d.homeRadiusM ?? HOME_KNOWN_M);
    }
    if (o.restore) {
      applySave(game, o.restore);
      if (o.restore.zoom) this.state.zoom = o.restore.zoom;
      if (o.restore.roofs) this.state.roofs = o.restore.roofs;
      game.say('You take up where you left off.');
    }
    // Health (actors/health.ts): the body's clock, and the parts of older characters made whole.
    const p0 = this.player;
    if (p0 && !p0.get(Health)) p0.add(new Health(Health.fresh(p0.get(Body)?.d.weightKg ?? 70)));
    p0?.get(Health)?.setNow(game.time);
    this.savedAt = o.restore ? game.time : -1;
    this.lastT = game.time;

    this.weather = new WeatherService(o.settings.seed, o.site.lon, o.site.lat);
    this.skyNow = this.weather.sky(game.time);
    this.practice = new Practice(() => this.player, world.bus, game);
    // (The frame of the world's local map: the start's, or the old game's in a new life there.)
    const frame = o.frame ?? o.site;
    this.travel = new Travel(game, [frame.lon, frame.lat], (from, to, options) => world.requestRoute(from, to, options));

    // The residents about the wanderer (world/population.ts), placed by their day plans.
    const ask = world.requestPeople;
    // (Those made keepers of a labyrinth's gate are placed as such; and the keepers are seen to: game/below/labyrinth.ts.)
    this.people = new Population(ask ? (x, y, t, rise, set, am) => ask(x, y, t, rise, set, am, game.z, this.labyrinths.appointed()).then((r) => {
      this.labyrinths.observe(r.people);
      return r;
    }) : () => Promise.resolve({ people: [], radius: 0 }), o.settings.seed);
    this.events = new Events(this);
    this.below = new Below(this);
    this.deep = new Deep(this);
    this.politics = new DeepPolitics(this);
    // People in fights (world/strife.ts): their blows, what is seen, the dead, robbers and the watch.
    this.strife = new Strife(this.people);
    // The animals about (world/fauna.ts), their noises and tracks, and the wanderer's snares (world/hunting.ts).
    const askA = world.requestAnimals;
    this.fauna = new Fauna(askA ? (x, y, t, w, z) => askA(x, y, t, w, z, this.curses.lifted.size ? this.curses.liftedRecord() : undefined, this.cataclysm.harsh()) : () => Promise.resolve({ groups: [], radius: 0 }), this.people.tracks);
    // The hooks of the game, the bubble's people, fights and beasts (game/session-wiring.ts).
    wireGame(this);
    wireBubble(this);
    this.state.content = contentOf(o.restore ? o.restore.content : o.content);
    // Opinions of the wanderer's looks are kept, but count for nothing while the game leaves attraction out.
    this.people.opinions.muted = (why) => !this.state.content.attraction && LOOKS_CAUSES.has(why);
    // Children are spared harm unless the game's content says otherwise.
    this.strife.spared = (id) => {
      if (this.state.content.children || id === 'player') return false;
      const r = this.people.person(id);
      return !!r && r.p.age < CHILD_AGE;
    };
    // The game's parts, each from its own section of the save (game/session-parts.ts).
    importParts(this, o.restore ?? undefined);
    // A new life in an old world: what happened in it stays (game/story/heritage.ts).
    if (!o.restore && o.heritage) inherit(this, o.heritage);
    // Old saves: snares of a camp's own become ordinary snares (one snare system).
    for (const c of game.camps.list) {
      for (const sn of c.snares ?? []) {
        if (!this.snares.at(sn.x, sn.y)) this.snares.set(sn.x, sn.y, sn.set).caught = sn.caught;
        game.camps.unplace(game, c, sn.x, sn.y);
      }
      delete c.snares;
    }

    // The road: its steps, sight, river crossings and arrivals (game/session-travel.ts).
    wireTravel(this, world, host);
    this.describe(game.time);
  }

  /**
   * Begins play: autosaving, the desktop's Save menu, errors told in the log, and for a new game
   * what the character knew of the world and a moodlet for setting out.
   */
  start(): void {
    const game = this.game;
    const autosave = setInterval(() => {
      if (game.time !== this.savedAt) background(this.save(true), 'the game');
    }, AUTOSAVE_MS);
    this.offs.push(() => clearInterval(autosave));
    // Saved as a fight goes on (game/scene.ts), and when the window is closed on the game.
    this.scene.saving = true;
    if (typeof window !== 'undefined') {
      const closing = () => {
        if (game.time !== this.savedAt) background(this.save(true), 'the game');
      };
      window.addEventListener('beforeunload', closing);
      this.offs.push(() => window.removeEventListener('beforeunload', closing));
    }
    const offMenu = desktop?.onMenu((what) => {
      if (what === 'save') background(this.save(), 'the game');
    });
    if (offMenu) this.offs.push(offMenu);
    // Errors that escape while playing are told in the log (app/errors.ts); the game carries on.
    this.offs.push(
      onError((msg) => {
        game.say(`Something went wrong: ${msg.replace(/\.$/, '')}. The game carries on; the details are in the developer console.`);
        this.redraw();
      }),
    );
    // The people of the life in the world; for a new game, its first quest and obligations.
    background(this.life.begin(!this.o.restore), 'the game');
    if (!this.o.restore) {
      background(this.applyKnowledge(), 'the game');
      // Setting out: a moodlet for the first day, sent through the messaging service.
      const p = this.player;
      if (p) this.world.bus.send('actor.moodlet', { id: 'setting-out', text: 'Setting out on the road', value: 3, until: game.time + 86400 } satisfies Moodlet, { to: p.id });
      // The starting scenario (game/story/scenario.ts); a new game begun in a town or city (and still
      // there) begins in its city view (docs/backlog.md, I1).
      this.placing = true;
      background(applyScenario(this).then((moved) => {
        this.placing = false;
        game.updateHud();
        if (!moved && game.hud.town) return this.host.openCity(game.hud.town.id, undefined, true);
        this.redraw();
      }), 'the game');
    }
    this.applySky(this.skyNow);
    if (this.state.mode === 'local') this.people.update(game);
    // Loaded in the cells or the prison cart: its dialog again (game/law/prison.ts).
    if (this.prison.active) setTimeout(() => this.host.court?.(), 0);
    // Loaded at sea: the voyage goes on.
    this.deck.resumed();
    this.battles.resumed();
    if (this.voyages.v?.battle) this.caravanFight.resumed();
    else if (this.voyages.active && !this.deck.on) setTimeout(() => this.host.voyage?.(), 0);
  }

  /** Ends play (the game is left): timers and listeners stopped, the cast dismissed. */
  dispose(): void {
    for (const off of this.offs.splice(0)) off();
    this.magic.lycan.stopFrenzy();
    this.travel.stop();
    this.cast.dispose();
  }

  get player(): Actor | null {
    return this.cast.player;
  }

  /** The sky where the wanderer is now (game/weather/weather.ts). */
  get sky(): Sky {
    return this.skyNow;
  }

  redraw(): void {
    this.onRedraw();
  }

  // ---- Small things other screens ask -----------------------------------------------------------

  now(): number {
    return this.game.time;
  }

  advance(seconds: number): void {
    this.game.time += Math.max(0, Math.round(seconds));
    this.game.updateHud();
  }

  say(text: string): void {
    this.game.say(text);
  }

  /** Something the wanderer must know of at once: work and waiting stop for it, and sleep. */
  rouse(why: string): void {
    this.placed.ring(why);
    this.body.alarm = true;
    this.field.cancelWalk();
  }

  /** The party's place (lon/lat). */
  party(): [number, number] {
    return this.travel.party();
  }

  needs(): Needs | undefined {
    return this.player?.get(Needs);
  }

  /** How the load carried slows the wanderer (1: not at all). */
  invSlow(): number {
    // In a beast's form, what is not dropped is part of the form (game/magic/shapes.ts).
    if (this.shapes.form()) return 1;
    const slow = this.player?.get(Inventory)?.loadInfo().slow ?? 1;
    // A burden lightened by magic (Stage M9): most of the load's slowing gone.
    return this.player?.get(Magic)?.has('lighten', this.game.time) ? 1 + (slow - 1) * 0.4 : slow;
  }

  /** The people most of those about belong to (their town's language and law), or null with nobody about. */
  townCulture(): number | null {
    const n = new Map<number, number>();
    for (const r of this.people.all()) if (r.p.template !== 'bandit') n.set(r.p.culture, (n.get(r.p.culture) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  /** Below the land: on a level under the ground's own (a cellar, a cave, a dungeon, a delve). */
  belowLand(): boolean {
    const g = this.game;
    // (On the travel map of the deep, the party is in it.)
    if (this.state.mode === 'deep') return true;
    // (Below decks is not below the land.)
    if (this.deck.on) return false;
    // (In the deep whether or not the ground far above it has been laid out yet.)
    if (this.deep?.inDeep()) return true;
    return g.z !== null && g.z < g.map.level(g.px, g.py);
  }

  indoors(): boolean {
    const g = this.game;
    // (On the travel map of the deep, under the rock.)
    if (this.state.mode === 'deep') return true;
    // On a floor above or below the ground (a storey, a cellar, a cave, a dungeon): under cover.
    if (g.z !== null) return true;
    return GROUND_TILES[g.map.ground(g.px, g.py)]?.name.startsWith('floor_') ?? false;
  }

  /**
   * Lights a lantern, a torch or a candle from what is carried (into a free hand), or puts out the
   * one held and puts it away (F).
   */
  toggleLight(): void {
    const g = this.game, inv = this.player?.get(Inventory);
    if (!inv) return;
    const held = this.heldLight();
    if (held) {
      const why = inv.stow(held);
      g.say(why ? `You cannot put the ${held.def} away: ${why}.` : `You put out the ${held.def} and put it away.`);
      g.refresh();
      return;
    }
    const best = ['lantern', 'glowcap_lamp', 'torch', 'candle'].map((id) => inv.d.items.find((i) => i.def === id && (i.uses ?? 1) > 0 && i.loc?.at !== 'hand')).find(Boolean);
    if (!best) {
      g.say('You have nothing to light: no torch, lantern, glowcap lamp or candle that will burn.');
      return;
    }
    const h = inv.hands();
    const hand = h.both ? null : !h.right ? 'right' : !h.left ? 'left' : null;
    if (!hand) {
      g.say('Your hands are full.');
      return;
    }
    const it = best.qty > 1 ? inv.split(best.uid, 1) ?? best : best;
    const why = inv.put(it, { at: 'hand', hand });
    if (why) {
      g.say(`You cannot take the ${it.def} in hand: ${why}.`);
      return;
    }
    g.time += 10;
    g.say(it.def === 'glowcap_lamp' ? 'You open the shutters of the glowcap lamp; a soft blue-green light spreads about you.' : `You light ${it.def === 'lantern' ? 'the lantern' : `a ${it.def}`}.`);
    g.refresh();
  }

  /** A torch, lantern or candle held, still burning. */
  heldLight(): Item | undefined {
    const h = this.player?.get(Inventory)?.hands();
    return [h?.left, h?.right, h?.both].find((i) => i && i.def in LIGHT_REACH && (i.uses ?? 1) > 0);
  }

  /** Name, age and needs for the panel, at a game time. */
  describe(time: number): void {
    const id = this.player?.get(Identity);
    this.state.name = id ? id.name : '';
    this.state.line = id ? `${id.d.people.replace(/^the /, '')} ${id.d.female ? 'woman' : 'man'}, ${id.ageAt(time)}` : '';
    this.state.portrait = this.player ? portraitOf(this.player) : null;
    const n = this.needs();
    if (n) {
      const w = n.words(), b = n.bars();
      const h0 = this.health()?.summary();
      // An illness shows in the health line: its symptoms, or its name once a healer has named it.
      const ill = this.player?.get(Illness), iw = ill?.showing ? ill.words() : [];
      const worst = Math.max(0, ...(ill?.cases ?? []).map((c) => c.severity));
      const h = h0 && iw.length ? { word: cap(iw.join('; ')), bar: Math.min(h0.bar, 1 - worst * 0.8) } : h0;
      this.state.needs = [
        ...(h ? [{ id: 'health' as const, label: 'Health', word: h.word, bar: h.bar }] : []),
        ...(Object.keys(NEED_LABEL) as NeedId[]).map((k) => ({ id: k, label: NEED_LABEL[k], word: w[k], bar: b[k] })),
      ];
      this.state.air = `${Math.round(n.d.airC)}°C, ${airWord(n.d.airC)}; ${seasonOf(time, this.o.site.lat)}`;
    }
  }

  // ---- The two maps ---------------------------------------------------------------------------

  toTravel(o: { quiet?: boolean } = {}): void {
    // Off the deck of a ship at sea: back to her voyage (game/water/deck.ts).
    if (this.deck.on) {
      this.deck.leave(o.quiet);
      return;
    }
    // Not from the cells, nor in the law's hands (from play, 19 December 2026: taking to the road was a way out).
    const held = this.heldWhy() ?? this.aftermath.shutIn();
    if (held) {
      this.game.say(held);
      this.game.updateHud();
      return;
    }
    // Not with those set on the wanderer close behind (from play, 10 December 2026): they must be
    // left far enough behind, or no longer a threat (down, bound, yielded, fled), first.
    const hunted = this.pursuer();
    if (hunted) {
      this.game.say(`You cannot take to the road with ${hunted} so close behind you. Get further away first.`);
      this.game.updateHud();
      return;
    }
    // In the deep, its own travel map (game/deep/deep.ts).
    if (this.deep.inDeep()) {
      this.deep.open();
      return;
    }
    // The road begins out of doors, on the ground.
    if (this.game.aloft) {
      this.game.say(`You must climb down from ${this.game.aloft.what} first.`);
      this.game.updateHud();
      return;
    }
    if (this.game.z !== null) {
      this.game.say('You must go down to the ground first.');
      this.game.updateHud();
      return;
    }
    // Shut in by rock faces (from play, 23 December 2026): the road begins where one can walk away (game/travel/ways-out.ts).
    if (!o.quiet && this.state.mode === 'local' && !this.shapes.flies() && !this.game.levitating() && shutIn(this.map, this.game.px, this.game.py)) {
      this.game.say('There is no way out of here on foot: rock, or a wall, on every side. (Walk into a rock face, and again, to climb it; or right-click it to work your way up slowly, which is surer. A load makes it harder: put down what you can spare.)');
      this.game.updateHud();
      return;
    }
    // A town shut by a quarantine: the watch turn back those who would leave by its gates (over the
    // wall, or out where there is none, one can still go: game/sickness/epidemics.ts).
    const town = this.justice.settlement();
    // (The bearer of the council's letter is let out: game/quests/templates.ts, plague_letter.)
    const pass = this.player?.get(Inventory)?.d.items.some((i) => i.def === 'letter' && /^council's letter/.test(i.name ?? ''));
    if (town && this.epidemics.isShut(town.id) && this.state.mode === 'local' && pass) this.game.say('The watch read the council\'s seal, and let you out through the gate.');
    else if (town && this.epidemics.isShut(town.id) && this.state.mode === 'local') {
      this.game.say(`The watch turn you back: no one leaves ${town.name} by its gates while the sickness lasts.`);
      this.game.updateHud();
      return;
    }
    this.hud.mode = 'play';
    this.game.cursor = null;
    this.state.mode = 'travel';
    this.train.departed();
    this.people.clear();
    this.fauna.clear(this.game.time);
    if (!o.quiet) this.game.say('You take to the road.');
    this.applySky(this.skyNow);
  }

  /**
   * The nearest of those still set on the wanderer within PURSUIT tiles (in words), or null: a
   * person fighting them (not one only fending them off, nor one down, bound, yielded or fleeing),
   * or a beast attacking them, on the same floor.
   */
  pursuer(): string | null {
    const g = this.game;
    if (this.state.mode !== 'local') return null;
    let best: string | null = null, bd = Infinity;
    for (const r of this.people.all()) {
      const f = r.fight;
      if (!r.present || !f || (f.foe !== 'player' && !this.company.has(f.foe)) || f.intent === 'defend' || r.plight || r.where === 'asleep' || r.z !== g.z) continue;
      const d = cheb(r, g.px, g.py);
      if (d <= PURSUIT && d < bd) [best, bd] = [callName(r, this.people.opinions), d];
    }
    if (g.z === this.fauna.lv) for (const a of this.fauna.all()) {
      if (!a.fight || a.fight.intent === 'defend') continue;
      const d = cheb(a, g.px, g.py);
      if (d <= PURSUIT && d < bd) [best, bd] = [`the ${a.s.name}`, d];
    }
    return best;
  }

  /** Onto the travel map of the deep (game/deep/deep.ts), from a way into it or from a cavern or tunnel of it. */
  toDeep(): void {
    this.travel.stop();
    this.hud.mode = 'play';
    this.game.cursor = null;
    this.state.view = 0;
    this.state.mode = 'deep';
    this.train.departed();
    this.people.clear();
    this.fauna.clear(this.game.time);
    this.game.updateHud();
    this.redraw();
  }

  toLocal(): void {
    // Not off the prison cart, until it comes to the prison (game/law/prison.ts).
    if (this.prison.d?.kind === 'cart' && !this.prison.landing) {
      this.game.say('You are bound in the prison cart.');
      return;
    }
    const byRoad = this.state.mode === 'travel' && this.game.z === null;
    this.travel.stop();
    this.deep.stop();
    this.state.mode = 'local';
    this.needFooting = true;
    this.game.refresh();
    if (this.game.ensureFooting()) this.needFooting = false;
    this.train.arrived();
    this.stock.arrived();
    if (byRoad) {
      this.setDown = { x: this.game.px, y: this.game.py };
      this.offThePit();
    }
    this.applySky(this.skyNow);
    this.people.update(this.game);
    this.redraw();
  }

  /**
   * One who came by the road is not set down in the bottom of a pit (from play, 23 December 2026): nobody walks into one, so they
   * stop on its edge. Waits for the land about to be made; let go if they have moved off already.
   */
  private offThePit(): void {
    const g = this.game, at = this.setDown;
    if (!at || this.needFooting) return;
    if (this.state.mode !== 'local' || g.z !== null || g.aloft || cheb({ x: at.x, y: at.y }, g.px, g.py) > RIM_R) {
      this.setDown = null;
      return;
    }
    const R = OUT_R + 8;
    if (![-R, 0, R].every((dy) => [-R, 0, R].every((dx) => this.map.loaded(g.px + dx, g.py + dy)))) {
      this.map.want(g.px - R, g.py - R, g.px + R, g.py + R);
      return;
    }
    this.setDown = null;
    if (this.shapes.flies() || g.levitating() || !shutIn(this.map, g.px, g.py)) return;
    const to = rimOf(this.map, g.px, g.py, (x, y) => g.outdoors(x, y));
    if (!to) return;
    [g.px, g.py] = to;
    g.say('There is no way down into it on foot: rock on every side. You stop at the edge.');
    this.train.arrived();
  }

  /** Onto the local map at a place (lon/lat), at its level if it has one (a hall below the land, U4). */
  toLocalAt(lon: number, lat: number, z?: number): void {
    this.deck.gone();
    if (z !== undefined) this.game.setFloor(z);
    this.travel.placeAt(lon, lat);
    this.toLocal();
  }

  /** Why the wanderer cannot leave for the road or the town's view now (in a cell, chained, before the court), or null. */
  heldWhy(): string | null {
    const d = this.prison.d;
    if (d?.kind === 'cart') return 'You are bound in the prison cart.';
    // Loose in the prison (J4): out on the street, the road is the way out; within, not yet.
    if (d?.loose) return this.game.z === null ? null : `You must find your way out of ${d.prison} first.`;
    if (d) return d.kind === 'guarded' ? 'You are chained under guard; you are going nowhere.' : d.kind === 'lockup' ? 'You are locked in the lockup; you are going nowhere until your time is served.' : 'You are locked in a cell; you are going nowhere until your time is served.';
    if (this.court.busy) return 'You are in the hands of the watch.';
    return null;
  }

  /** Onto the travel map at a place (lon/lat). */
  toTravelAt(lon: number, lat: number, o: { quiet?: boolean } = {}): void {
    if (this.heldWhy() ?? this.aftermath.shutIn()) return this.toTravel(o);
    this.travel.placeAt(lon, lat);
    if (this.state.mode !== 'travel') this.toTravel(o);
  }

  /** A chunk of the local map has come from the worker. */
  onChunk(c: ChunkData): void {
    if (this.deck.holds(c.cx, c.cy)) return;
    // The old tethered horses drawn in the horse lines give way to real horses there (worker/fauna.ts:
    // from play, 21 December 2026).
    const horse = objectIdOf('horse');
    if (horse !== undefined) for (let i = 0; i < c.object.length; i++) if (c.object[i] === horse) c.object[i] = 0;
    // (The land as what lies on the world has made it: game/story/cataclysm.ts.)
    this.cataclysm.lays(c);
    this.map.add(c);
    this.map.trim(this.game.px, this.game.py, (cx, cy) => this.deck.holds(cx, cy));
    if (this.needFooting && this.game.ensureFooting()) this.needFooting = false;
    if (this.setDown) this.offThePit();
    if (this.state.mode === 'local') this.game.refresh();
  }

  /** Asks for the local map about the wanderer and waits until it is made (at most half a minute). */
  async loadAround(r: number): Promise<boolean> {
    const g = this.game, map = this.map;
    map.want(g.px - r, g.py - r, g.px + r, g.py + r);
    const ready = () => [[-r, -r], [r, -r], [-r, r], [r, r], [0, 0]].every(([dx, dy]) => map.loaded(g.px + dx, g.py + dy));
    for (let i = 0; i < 300 && !ready(); i++) await new Promise((res) => setTimeout(res, 100));
    return ready();
  }

  // ---- As time passes -----------------------------------------------------------------------------

  /** The weather where the party is follows it (the climate is asked of the worker as it moves). */
  private updateClimate(): void {
    const [lon, lat] = this.travel.party();
    const at = this.climateAt;
    // (A cursed land's Long Winter: game/below/curses.ts changes the climate it is told.)
    if (at && Math.abs(at[0] - lon) < 0.05 && Math.abs(at[1] - lat) < 0.05) return;
    this.climateAt = [lon, lat];
    background(
      this.world.climate(lon, lat).then((c) => {
        // (And what lies on the world, over all: game/story/cataclysm.ts.)
        const own = this.curses.climate(c);
        this.weather.setPlace(lon, lat, this.cataclysm.climate(lon, lat, own), own);
        this.applySky(this.weather.sky(this.game.time));
      }),
      'the game',
    );
  }

  /** What happens as the clock moves on (game/game.ts calls it after every action and travel step). */
  tick(t: number): void {
    // The order of a turn: the world, the bubble about the wanderer, the wanderer's body (game/turn.ts).
    this.updateClimate();
    this.updateSites();
    runWorld(this);
    // A wary city of the deep's warden at the wanderer's heels (U6).
    this.politics.watch();
    // A way down into the deep spoken of in a town of the land near one (game/deep/deep-ties.ts).
    this.ties.hear();
    this.lookHere();
    this.ageFood(t);
    // (Not while held in the cells or the ranks: game/law/justice.ts, `jail`.)
    // (Nor while in the cells: game/law/prison.ts; the street goes on without them.)
    // Time stopped (Stage M16): the people and beasts about stand still.
    if (this.state.mode === 'local' && !this.travel.running && !this.justice.held && !(this.prison.active && !this.prison.d?.loose) && !this.magic.top.stopped()) bubbleTurn(this, t);
    bodyTurn(this, t);
    // What runs after the body, each action or each hour, in its order (game/turn.ts, `TIMED_ORDER`).
    this.timetable.run(t, this.timed);
  }

  /** When the parts after the body last ran (game/turn.ts). */
  private readonly timetable = new Timetable();
  /** The parts after the body, by their names in `TIMED_ORDER` (dt: game seconds since they last ran). */
  private readonly timed: Record<TimedPart, (t: number, dt: number) => void> = {
    magic: (t, dt) => this.magic.tick(t, dt),
    alchemy: (t) => this.alchemy.tick(t),
    imbuing: (t) => this.imbuing.tick(t),
    placed: (t) => this.placed.tick(t),
    servants: (t) => this.servants.tick(t),
    bodyMagic: (t, dt) => this.bodyMagic.tick(t, dt),
    sigils: (t) => this.sigils.tick(t),
    shapes: (t, dt) => this.shapes.tick(t, dt),
    devotion: () => this.devotion.tick(),
    sparks: () => this.fires.sparks(),
    hazards: () => this.hazards.tick(),
    digging: () => this.digging.tick(),
    homesteads: (t) => this.homesteads.tick(t),
    farms: (t) => this.farms.tick(t),
    stock: (t) => this.stock.tick(t),
    homeWorld: (t) => {
      this.homeWorld.tick(t);
      this.hamlet.tick(t);
      this.village.tick(false);
    },
    neighbours: (t) => this.neighbours.tick(t),
    hands: (t) => this.hands.tick(t),
    party: (t) => {
      this.company.tick(t);
      this.ships.crew.tick(t);
      this.ships.beach();
    },
    rivals: (t) => {
      this.rivals.tick(t);
      this.contracts.tick(t);
    },
    menaces: (t) => {
      this.menaces.tick(t);
      this.cataclysm.tick(t);
      this.fey.tick(t);
      this.traces.tick();
      this.aftermath.tick();
      this.soldiering.tick();
      this.battles.tick();
      this.warband.tick();
      this.command.tick();
      this.reign.tick();
      this.crown.tick();
      this.rule.tick();
      this.marriage.tick();
      this.children.tick();
      this.kin.tick();
      this.sieges.tick();
      this.living.tick(t);
    },
    burnables: (t) => this.burnables.tick(t),
    fires: (t) => this.fires.tick(t),
    oils: (t) => this.oils.tick(t),
    cursing: (t, dt) => this.cursing.tick(t, dt),
    prison: (t) => this.prison.tick(t),
  };

  /** The sky's colour on the map by the hour. */
  private static skyTint(s: Sky): number {
    if (s.sun.phase === 'night') return 0x7484bc;
    if (s.sun.phase === 'dawn' || s.sun.phase === 'dusk') return s.w.cloud > 0.8 ? 0xb0a8b8 : 0xffc29a;
    return s.w.fog > 0.4 ? 0xd8dce2 : s.w.cloud > 0.8 ? 0xdde2ea : 0xffffff;
  }

  /** Puts the sky on sight, the map's look and the panel. */
  applySky(s: Sky): void {
    this.skyNow = s;
    this.state.darkness = Math.round((1 - s.light) * 20) / 20;
    const w = s.w;
    const inside = this.indoors();
    let range = s.light >= 0.9 ? SIGHT : Math.round(3 + 27 * Math.pow(s.light, 0.8));
    range = Math.round(range * (1 - w.fog * 0.75) * (w.rainMm > 3 ? 0.6 : w.kind.includes('snow') ? 0.7 : 1));
    // A blizzard, and fog thicker over water and marsh (game/weather/storms.ts).
    if (!inside) range = this.storms.sight(w, range);
    // Thick smoke from a fire (game/weather/fires.ts).
    if (!inside && this.fires.count() && this.fires.smokeAt(this.game.px, this.game.py) >= 1) range = Math.min(range, 3);
    // A people of the deep out in the daylight (U7): dazzled, and seeing less far (never in the deep,
    // even before the party is set down there).
    const pl = this.player, gs = pl ? glareSpec(pl) : null;
    if (pl && gs) {
      const g = this.game, below = g.z !== null && g.z < this.map.level(g.px, g.py);
      const hooded = !!pl.get(Inventory)?.d.items.some((it) => it.loc?.at === 'worn' && /^(hood|hat|cap)$/.test(it.def));
      const gl = inside || below || this.placing || this.state.mode === 'deep' || this.deep?.inDeep() ? 0 : glareFrom(s.light, hooded);
      if (gl > 0.3 && glare(pl) <= 0.3) g.say(gs.tire ? 'The dry daylight draws the moisture out of you; you tire.' : `The daylight is hard on your eyes${hooded ? ', even under your hood' : ': a hood would help'}.`);
      setGlare(pl, gl);
      range = Math.max(2, Math.round(range * (1 - gs.sight * gl)));
      // The fungus folk dry out, and tire.
      const n = pl.get(Needs);
      if (n && gs.tire && gl > 0 && this.glareAt > 0 && s.t > this.glareAt) n.d.fatigue = Math.min(100, n.d.fatigue + ((s.t - this.glareAt) / 3600) * gs.tire * gl);
      this.glareAt = s.t;
    }
    // Hurt eyes see less far (and the blind, hardly at all).
    const sight = this.health()?.capacities().sight ?? 1;
    if (sight < 1) range = Math.max(1, Math.round(range * (0.15 + 0.85 * sight)));
    this.game.ambient = inside ? { light: Math.max(0.15, s.light * 0.75), range: Math.max(sight < 0.2 ? 1 : 4, range) } : { light: s.light, range: Math.max(sight < 0.2 ? 1 : 2, range) };
    this.look = { sky: inside ? 0xffffff : PlaySession.skyTint(s), snowCm: s.snowCm, season: s.season, light: inside ? Math.max(0.4, s.light) : s.light, wet: this.footing.wetNow() };
    this.falling = this.state.mode === 'local' && !inside && w.kind !== 'none' ? w : null;
    const n = this.needs();
    const airC = n?.d.airC ?? w.tempC, felt = n?.d.feltC;
    const part = WeatherService.partOfDay(s);
    const under = this.belowLand();
    this.state.weather = {
      when: under ? `Below the land; ${part} above` : `${cap(part)}; ${WeatherService.skyWords(s)}`,
      wind: under ? 'Under the rock, the air is still' : inside ? 'Indoors' : cap(WeatherService.windWords(w)),
      air: `${Math.round(airC)}°C${felt !== undefined && Math.abs(felt - airC) >= 3 ? ` (feels ${Math.round(felt)}°C)` : ''}, ${airWord(airC)}; ${s.season}${under ? '' : s.snowCm >= 2 ? `; snow ${s.snowCm} cm deep` : groundWords(s)}`,
      sun: this.weather.sunWords(s.t),
    };
    this.state.sky = this.weather.picture(s, { inside, under, lit: !!this.heldLight(), tempC: Math.round(airC), ...(felt !== undefined && Math.abs(felt - airC) >= 3 ? { feltC: Math.round(felt) } : {}) });
    this.redraw();
  }

  // ---- What the wanderer does -------------------------------------------------------------------

  /** Reading the sky for what is coming (Survival): once an hour gives one reading. */
  readSky(): void {
    const a = this.player, game = this.game;
    if (!a) return;
    if (this.indoors()) {
      game.say('You cannot see the sky from in here.');
      return;
    }
    const hour = Math.floor(game.time / 3600);
    if (this.lastReading && this.lastReading.hour === hour) {
      game.say(this.lastReading.text);
      return;
    }
    game.time += 5 * 60;
    const r = check(a, 'survival', { difficulty: DC.routine - 10, now: game.time, mods: this.skyNow.light < 0.2 ? [{ why: 'the dark', value: -10 }] : [] });
    const text = this.weather.forecast(game.time, r.grade, () => a.need(Skills).random());
    this.lastReading = { hour, text };
    game.say(text);
    this.practice.flush();
    game.updateHud();
  }

  /**
   * Gathering (M): stones on stony ground or in a stream bed (for the sling, or to throw), sticks
   * under trees (to throw, to club, to make arrows of). A Survival check finds more or fewer good
   * ones in a quarter of an hour.
   */
  async gather(): Promise<void> {
    const g = this.game, a = this.player, inv = a?.get(Inventory);
    if (!a || !inv || this.state.dead) return;
    const STONY = new Set(['gravel', 'rock', 'scree', 'cave_floor', 'river', 'water_shallow', 'track', 'path', 'dry_earth']);
    const WOODY = new Set(['forest_floor', 'needle_floor', 'jungle_floor']);
    let stones = false, sticks = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = g.px + dx, y = g.py + dy;
      const gn = g.map.groundName(x, y, g.z);
      const on = g.map.objectName(x, y, g.z);
      if (STONY.has(gn) || on === 'boulder' || on.startsWith('rock')) stones = true;
      if (WOODY.has(gn) || on.startsWith('tree') || on === 'tree_trunk' || on === 'bush') sticks = true;
      // In the deep, dry stalks broken from the giant mushrooms, and drift fungus on the mycelium.
      if (gn === 'mycelium' || on === 'mushroom_giant') sticks = true;
    }
    if (!stones && !sticks) {
      g.say('There is nothing here worth gathering: stones lie on stony ground and in stream beds, sticks under trees (and, below the land, among the giant mushrooms).');
      return;
    }
    // A quarter hour's work, the world going on, stopped by a key or by danger (game/field/fieldcraft.ts).
    if (!(await this.field.work(15 * 60, 'Gathering sticks and stones')).done) return;
    const r = check(a, 'survival', { difficulty: DC.trivial + 5, now: g.time });
    const n = { fine: 6, success: 4, near: 3, fail: 2, fumble: 1 }[r.grade];
    const got: Item[] = [];
    if (stones) got.push(makeItem('stone', { qty: n }));
    if (sticks) got.push(makeItem('stick', { qty: Math.max(1, Math.round(n / 2)) }));
    let left = 0;
    for (const it of got) if (inv.stow(it)) {
      g.ground.put(g.px, g.py, [it]);
      left++;
    }
    g.say(`You gather ${got.map((it) => itemName(it)).join(' and ')}${left ? ', leaving on the ground what you cannot carry' : ''}.`);
    this.practice.flush();
    g.refresh();
  }

  /**
   * The place of note the wanderer stands in or at, on foot in a town (from play, 27 November 2026):
   * the nearest tavern, inn, market, shop, temple, bathhouse, guild or hall within 25 m, whose menu
   * (as in the city view) can then be used without leaving the local map.
   */
  /** Whether a person is spared harm: a child, where the game's content spares them. */
  spared(r: Resident): boolean {
    return !this.state.content.children && r.p.age < CHILD_AGE;
  }

  /** Whether the wanderer is below the ground where they stand (a level under the land's own). */
  belowGround(): boolean {
    const g = this.game;
    return g.z !== null && (g.z < 0 || g.z < g.map.level(g.px, g.py));
  }

  private lookHere(): void {
    // Any settlement with places of note: a village's inn and temple too (from play, 29 November 2026).
    const g = this.game, town = g.hud.town ?? g.hud.settlement;
    // Not below the ground (a sewer, a cellar, a crypt under the town: from play, 8 December 2026).
    if (this.state.mode !== 'local' || !town || this.belowGround()) {
      if (g.hud.here) g.hud.here = null;
      this.hereAt = '';
      return;
    }
    const key = `${town.id}|${g.px},${g.py},${g.z ?? 'g'}`;
    if (key === this.hereAt) return;
    this.hereAt = key;
    const best = this.placeNear(g.px, g.py, 25, true);
    g.hud.here = best ? { id: best.id, name: best.name, kind: best.kind, lon: best.lon, lat: best.lat } : null;
    // Coming to its door out of doors, its sign (backlog B3; game/draw/signs.ts), once a day.
    if (best && g.z === null && !this.indoors() && this.placeNear(g.px, g.py, 14, true)?.id === best.id) {
      const day = Math.floor(g.time / 86400);
      if (this.signsSeen.get(best.id) !== day) {
        const line = signLine(best, this.siteCache.get(town.id)?.cultureIndex, this.player);
        if (line) {
          this.signsSeen.set(best.id, day);
          g.say(line);
        }
      }
    }
  }

  /**
   * Reading what is written near (Shift+X; from play, 21 December 2026): a notice board within a few
   * paces opened; else a signpost's arms (game/travel/fingerposts.ts); else the sign over the nearest
   * door. Nothing written near is said.
   */
  readNear(): void {
    const g = this.game;
    if (this.state.mode !== 'local') return;
    const near = (name: string): [number, number] | null => {
      let best: [number, number] | null = null, bd = 99;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        if (g.map.objectName(g.px + dx, g.py + dy, g.z) !== name || !g.isVisible(g.px + dx, g.py + dy)) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        if (d < bd) [best, bd] = [[g.px + dx, g.py + dy], d];
      }
      return best;
    };
    if (near('notice_board')) {
      const site = this.settlementSite();
      if (site) this.host.notices?.(site);
      else g.say('You are still looking the notice board over. Try again in a moment.');
      return;
    }
    const town = g.hud.town ?? g.hud.settlement, culture = town ? this.siteCache.get(town.id)?.cultureIndex : this.townCulture();
    const sign = near('signpost'), post = sign && this.fingerposts.at(sign[0], sign[1]);
    if (sign) {
      if (post) this.fingerposts.read(post);
      else g.say('The signpost\'s arms are blank, or weathered past reading.');
      return;
    }
    const best = town && g.z === null ? this.placeNear(g.px, g.py, 14, true) : null;
    const line = best && town ? signLine(best, culture, this.player) : null;
    if (line) {
      g.say(line);
      return;
    }
    g.say('There is nothing written near enough to read.');
  }

  /** The signs read today, by place (game/draw/signs.ts). */
  private readonly signsSeen = new Map<string, number>();

  /** The places of note of the settlement a point lies in (as the worker gave them; null if not yet asked). */
  townPlacesFor(at: { lon: number; lat: number }): SitePlace[] | null {
    let best: SiteInfo | null = null, bd = Infinity;
    for (const site of this.siteCache.values()) {
      if (!site) continue;
      const cos = Math.cos((site.lat * Math.PI) / 180);
      const d = Math.hypot((site.lon - at.lon) * 111320 * cos, (site.lat - at.lat) * 110540);
      if (d < site.radiusM * 1.2 && d < bd) {
        bd = d;
        best = site;
      }
    }
    return best ? this.vice.places(best) : null;
  }

  /** A settlement and its places of note: the worker's, or, where it is of the wanderer's own founding, by what stands there (game/home/village-plan.ts). */
  askSite(id: string, at?: { lon: number; lat: number }): ReturnType<SessionWorld['site']> {
    return (this.village.plans.has(id) ? Promise.resolve({ site: this.village.plans.site(id), gates: [] }) : this.world.site(id, at)).then((r) => ({ ...r, site: this.rule.lawful(r.site) }));
  }
  /** They are to be asked for again: what is the law in them has changed. */
  forgetSites(): void {
    this.siteCache.clear();
  }

  /** Remembers a settlement as the worker gave it (the city view's). */
  rememberSite(site: SiteInfo): void {
    // As the worker gave it: without the houses the city view shows (game/town/vice.ts, `view`).
    this.siteCache.set(site.id, site.places.some((p) => /^(den|home)$/.test(p.kind)) ? { ...site, places: site.places.filter((p) => !/^(den|home)$/.test(p.kind)) } : site);
  }

  /** The settlement whose places of note are about the wanderer, as the worker gave it (kept), if known. */
  hereSite(): SiteInfo | null {
    const st = this.game.hud.town ?? this.game.hud.settlement;
    return st ? this.siteCache.get(st.id) ?? null : null;
  }

  /** The settlement the wanderer is in (village, town or city) as the worker gives it, asked once and kept; null until it has answered. */
  settlementSite(): SiteInfo | null {
    const st = this.game.hud.settlement;
    if (!st) return null;
    if (this.siteCache.has(st.id)) return this.siteCache.get(st.id) ?? null;
    this.siteCache.set(st.id, null);
    const [lon, lat] = this.travel.party();
    background(this.askSite(st.id, { lon, lat }).then((r) => {
      this.siteCache.set(st.id, r.site);
    }), 'the game');
    return null;
  }

  /** The settlement's places of note (the worker's site, asked once and kept; a village's too); null until it has answered (it is asked then). */
  private townPlaces(): SitePlace[] | null {
    const town = this.game.hud.town ?? this.game.hud.settlement;
    if (!town) return [];
    if (this.siteCache.has(town.id)) {
      const site = this.siteCache.get(town.id);
      return site ? this.vice.places(site) : [];
    }
    this.siteCache.set(town.id, null);
    const [lon, lat] = this.travel.party();
    background(this.askSite(town.id, { lon, lat }).then((r) => {
      this.siteCache.set(town.id, r.site);
      this.hereAt = '';
      this.lookHere();
    }), 'the game');
    return null;
  }

  /** The people of the town about, as the worker names them (for the make of a stall's wares), if known. */
  /** Whether the town the party is in is one of the small folk's (its goods made small). */
  townSmall(): boolean {
    const town = this.game.hud.town, ci = town ? this.siteCache.get(town.id)?.cultureIndex : undefined;
    return ci !== undefined && smallFolk(templateFolk(CULTURES[ci]?.id ?? ''));
  }

  townMake(): string | undefined {
    const town = this.game.hud.town;
    return town ? this.siteCache.get(town.id)?.culture : undefined;
  }

  /** The places of note within `m` metres of a tile, nearest first (empty outside a town, or until known). */
  placesNear(x: number, y: number, m: number, usable = false): SitePlace[] {
    const list = this.townPlaces();
    if (!list) return [];
    const [lon, lat] = this.travel.frame.toLL([(x + 0.5) * TILE_M, -(y + 0.5) * TILE_M]);
    const cosLat = Math.cos((lat * Math.PI) / 180);
    // (The docks are, for their work and their passages by sea: water.md, W4.)
    return list.filter((p) => !usable || (p.kind !== 'gate' && p.kind !== 'district'))
      .map((p) => ({ p, d: Math.hypot((p.lon - lon) * 111320 * cosLat, (p.lat - lat) * 110540) })).filter((x) => x.d < m).sort((a, b) => a.d - b.d).map((x) => x.p);
  }

  /** The place of note a tile is at (within `m` metres), if any. */
  placeNear(x: number, y: number, m = 25, usable = true): SitePlace | null {
    return this.placesNear(x, y, m, usable)[0] ?? null;
  }

  /**
   * The settlements about the wanderer (from play, 27 November 2026): the game begins with those
   * within 40 km of its start; travelling more than 10 km from where they were last asked for asks
   * again, so that the towns of far country have their city views and the location panel its names.
   */
  private updateSites(): void {
    const ask = this.world.sitesNear;
    if (!ask) return;
    const g = this.game, x = (g.px + 0.5) * TILE_M, y = -(g.py + 0.5) * TILE_M;
    // The first time (a game begun or loaded), and after each 10 km.
    const at = this.sitesAt;
    if (at && Math.hypot(at[0] - x, at[1] - y) < 10000) return;
    this.sitesAt = [x, y];
    background(ask(x, y, 40000).then((list) => {
      if (!list.length) return;
      g.sites.splice(0, g.sites.length, ...list);
      g.updateHud();
    }), 'the game');
  }

  /**
   * Food ages as time passes (actors/items/spoil.ts), every half hour or so: what is carried in the
   * air the wanderer feels, what lies on the ground in the open air. Food that turns is told of.
   */
  private ageFood(t: number): void {
    if (this.spoiledAt < 0) this.spoiledAt = t;
    const hours = (t - this.spoiledAt) / 3600;
    if (hours < 0.5) return;
    this.spoiledAt = t;
    const w = this.weather.sky(t).w, inv = this.player?.get(Inventory);
    const carried = inv ? ageFood(inv.d.items, hours, this.needs()?.d.airC ?? w.tempC) : false;
    ageFood(this.game.ground.everything(), hours, w.tempC);
    // Meat and fish on a drying rack dry in dry weather (game/field/preserving.ts).
    dryRacks(this.game.ground.everything(), hours, w.rainMm > 0.3);
    if (carried && inv) {
      const bad = inv.d.items.filter((i) => spoilStage(i.def, i.aged) === 'spoiling' || spoilStage(i.def, i.aged) === 'rotten');
      if (bad.length) this.game.say(`Some of the food you carry is going off: ${bad.slice(0, 3).map((i) => itemName(i)).join(', ')}.`);
      this.player?.changed();
    }
  }

  /** The wanderer's health (actors/health.ts). */
  // ---- Work in the field (game/session-field.ts) ----------------------------------------------
  /** Asks which way to cut brush (A), if there is a blade to cut with. */
  startCut(): void {
    return startCut(this);
  }

  /** Sets a snare where the wanderer stands, or lifts one (P). */
  snareHere(): void {
    return snareHere(this);
  }

  /** Cuts away the bush or scrub beside the wanderer (game/tasks.ts, clearBrush). */
  cutBrush(dx: number, dy: number): void {
    return cutBrush(this, dx, dy);
  }

  health(): Health | undefined {
    return this.player?.get(Health);
  }

  // ---- The people about ------------------------------------------------------------------------

  /**
   * What the character knew of the world before setting out (their occupations and standing,
   * actors/creation/resolve.ts): the roads walked and the places seen, laid on the travel map once,
   * at the start of a new game.
   */
  private async applyKnowledge(): Promise<void> {
    const k = this.player?.get(Knowledge), game = this.game;
    if (!k || k.d.applied) return;
    k.d.applied = true;
    const from: [number, number] = [Math.floor(game.px / CHUNK), Math.floor(game.py / CHUNK)];
    const byId = new Map(this.world.starts().map((s) => [s.id, s]));
    for (const p of k.d.places) {
      const s = byId.get(p.id);
      if (!s) continue;
      const q = this.travel.frame.fromLL(s.lon, s.lat);
      game.discovery.reveal(Math.floor(q[0] / TILE_M), Math.floor(-q[1] / TILE_M), p.radiusM);
    }
    for (const id of k.d.roads) {
      const s = byId.get(id);
      if (!s) continue;
      const r = await this.world.requestRoute(from, [s.lon, s.lat]);
      for (const st of r.steps ?? []) game.discovery.reveal(st.cx * CHUNK + CHUNK / 2, st.cy * CHUNK + CHUNK / 2, 1200);
      const q = this.travel.frame.fromLL(s.lon, s.lat);
      game.discovery.reveal(Math.floor(q[0] / TILE_M), Math.floor(-q[1] / TILE_M), 2000);
    }
    if (k.d.roads.length || k.d.places.length) game.say('You know something of the country beyond: see the travel map (T).');
  }

  // ---- Saving ----------------------------------------------------------------------------------------

  /** The game as a save. */
  snapshot(): SaveFile {
    const o = this.o;
    return makeSave(this.game, {
      id: o.gameId, settings: o.settings, siteId: (o.frame ?? o.site).id, siteName: (o.frame ?? o.site).name, ...(o.frame ? { home: { siteId: o.site.id, siteName: o.site.name } } : {}), zoom: this.state.zoom, roofs: this.state.roofs, character: this.player?.toJSON(),
      parts: exportParts(this),
      content: contentOf(this.state.content),
      startDoy: startDay(),
      // (Being carried to a temple is not dead yet: read back, they fall again. game/party/party-fate.ts)
      ...(this.state.dead && !this.state.dead.carried ? { dead: this.state.dead } : {}),
    });
  }

  async save(quiet = false): Promise<void> {
    if (this.state.saving) return;
    this.state.saving = true;
    try {
      await writeSave(this.snapshot());
      this.savedAt = this.game.time;
      if (!quiet) this.game.say('Game saved.');
    } catch (err) {
      this.game.say(`Could not save: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this.state.saving = false;
      this.redraw();
    }
  }

  exportNow(): void {
    exportSave(this.snapshot());
    this.game.say('Saved game exported to a file.');
  }

  /** Saves if anything has happened since, and goes back to the title. */
  async leave(): Promise<void> {
    if (this.game.time !== this.savedAt) await this.save(true);
    this.host.toTitle();
  }
}
