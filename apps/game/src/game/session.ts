/**
 * A game being played: everything about it that is not drawing (components/PlayView.vue draws it
 * and maps keys to it). It holds the wanderer and the cast, the local map and the travel map,
 * the weather and the skills at work, and runs what happens as time passes (`tick`): needs and the
 * body, the weather and the light, fires and torches, the log. It reads the sky, gathers, knows the
 * towns' places of note, remembers what the character knew of the world, and saves.
 *
 * Its larger concerns are modules of their own, working on its state and reached through it
 * (docs/architecture.md, The session): the wanderer's fights (game/fights.ts); the law and the
 * people at the wanderer's mercy (game/justice.ts); the body cared for and failing, sleep and
 * washing (game/body-care.ts); the ground underfoot (game/footing.ts); what the wanderer hears and
 * how they are sensed (game/senses.ts); talking with the people about (game/talking.ts); and the
 * quests, the life, events and whereabouts (game/quests.ts, life.ts, events.ts, whereabouts.ts).
 *
 * It needs no browser to run: the world worker is reached through `SessionWorld`, and the
 * screens (the city view, the title) through `SessionHost`, so that scripts/session-test.ts can
 * play it in Node with stand-ins.
 */
import { Hunting } from './hunt';
import { Fieldcraft } from './fieldcraft';
import { crossRiver } from '../rules/crossing';
import type { GroundWet } from './wet';
import { reactive } from 'vue';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { GROUND_TILES, OBJECT_TILES, type Season } from '@worldforge/core/local/tiles';
import { BRUSH_TOOLS, clearBrush } from '../rules/tasks';
import { figureOf } from '../actors/figure';
import { portraitOf, type PortraitSpec } from './portrait';
import { residentLines, shownName } from './person-card';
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
import { Body, Identity, Knowledge, Mood, Skills, type Moodlet } from '../actors/components';
import { Inventory } from '../actors/items/inventory';
import { Needs, type NeedId } from '../actors/needs';
import { Health } from '../actors/health';
import { airWord, seasonOf, type PlaceClimate } from './calendar';
import { SHELTERS } from './camp';
import { HOME_KNOWN_M } from './discovery';
import { CULTURES } from '@worldforge/core/names/cultures';
import { templateFolk } from '@worldforge/core/names/bundles/index';
import { smallFolk } from '../actors/items/fit';
import { DARK_SIGHT, Game, SIGHT, type Hud } from './game';
import { GameMap } from './map';
import { Practice } from './practice';
import { applySave, exportSave, makeSave, writeSave, type Dead, type SaveFile } from './save';
import { speech } from '../world/speech';
import type { RouteOptions } from '@worldforge/core/local/travel';
import { Travel } from './travel';
import { Fights } from './fights';
import { Justice } from './justice';
import { Quests } from './quests';
import { Life } from './life';
import { Events } from './events';
import { Below } from './below';
import { Deep } from './deep';
import { DeepPolitics } from './deep-politics';
import { glare, glareFrom, glareSpec, setGlare } from '../actors/daylight';
import { Pests } from './pests';
import { DEEP_Z } from '@worldforge/core/local/deep';
import { Whereabouts } from './whereabouts';
import { Population } from '../world/population';
import { Fauna, animalLines } from '../world/fauna';
import { Snares } from '../world/hunting';
import { fresh, Pits } from '../world/traps';
import { Trapping } from './trapping';
import { Climbing } from './climbing';
import { Feats } from './feats';
import type { Foe } from './foes';
import { Sites } from './sites';
import { Locks } from './locks';
import { Households } from './households';
import { Renown } from './reputation';
import { Outfits } from './outfits';
import { Factions } from './factions';
import { Desertion } from './desertion';
import { Labyrinths } from './labyrinth';
import { Arenas } from './arena';
import { Endless } from './endless';
import { Hidden } from './hidden';
import { Residents } from './residents';
import { Curses } from './curses';
import { Epidemics } from './epidemics';
import { Markets } from './markets';
import { runWorld } from './turn';
import { Realms } from './realms';
import { Coins } from './coinage';
import { Earning } from './earning';
import { Dealings } from './dealings';
import { Attraction, LOOKS_CAUSES } from './attraction';
import { Vice } from './vice';
import { Rescue } from './rescue';
import { CHILD_AGE, contentOf, type ContentOptions } from './content';
import { Train } from './train';
import { Zoonoses } from './zoonoses';
import { Illness } from '../actors/illness';
import { WildGround } from './wildground';
import { Dwellers } from './dwellers';
import { applyScenario } from './scenario';
import { Woodcraft } from './woodcraft';
import { Fishing } from './fishing';
import { Lines } from '../world/fishing';
import { CampsAway } from './camping/away';
import { Conversation } from './conversation';
import { dryRacks, Preserving } from './preserving';
import { ageFood, spoilStage } from '../actors/items/spoil';
import { type BlowId, type Stance } from '../rules/combat';
import { callName } from '../world/folk-fight';
import { Strife } from '../world/strife';
import { Law } from '../world/law';
import type { Resident } from '../world/population';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { LOUD, readTracks, takesTracks } from '../world/senses';
import { sunTimes } from '@worldforge/core/weather/weather';
import { WeatherService, type Sky, type SkyPicture } from './weather';
import type { RoofMode } from './roofs-mode';
import { cap, cheb, hash32 } from '../util';
import { BodyCare } from './body-care';
import { Footing } from './footing';
import { Senses } from './senses';
import { Talking } from './talking';
import { nameAfterTowns, registerWorldIllnesses } from './world-illnesses';
import { signLine } from './signs';
import { DeepTies } from './deep-ties';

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
  /** The endless dungeons (D5: game/endless.ts; none: no endless dungeons). */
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
  /** The realms as the seed makes them (none: no wars begin or end, and the harvests are as the land's). */
  realms?: WorkerClient['realms'];
  /** Days of trade between the markets, reckoned in the worker (none: the game reckons them itself, on its own thread). */
  trade?: WorkerClient['trade'];
  /** The realms' harvests, reckoned in the worker (none: the game reckons them itself). */
  harvests?: WorkerClient['harvests'];
  /** Places the people of the wanderer's life in their towns (worker/ties.ts). */
  ties?: WorkerClient['ties'];
  /** Names of a people (for the watch sent for from their post). */
  names?: WorkerClient['names'];
  site: WorkerClient['site'];
  /** The roads, settlements and lairs of a box of the world (for rumours of the country about: game/conversation.ts). */
  requestArea?: WorkerClient['requestArea'];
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
  /** A person at the wanderer's mercy (yielded, fallen, bound): the choices (screens/mercy.ts). */
  mercy?(r: Resident): void;
  /** The camp screen (screens/camp.ts). */
  showCamp?(): void;
  /** A settlement's notice board (screens/notices.ts). */
  notices?(site: SiteInfo): void;
  /** Looks over the person on a tile (screens/person.ts; the skill menu's "Look them over"). */
  lookAt?(x: number, y: number): void;
  /** The fight screen, with a foe first among those in reach (the skill menu's "Fight"). */
  fight?(foe: Foe): void;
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


/** How far each light held reaches (tiles). */
const LIGHT_REACH: Record<string, number> = { torch: 7, lantern: 6, glowcap_lamp: 4, candle: 3 };

/** How long a hole broken in the ice stays open (s). */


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
  /** The wanderer's fights: blows, yielding, shooting (game/fights.ts). */
  readonly fights = new Fights(this);
  /** The wanderer's body: sleep, washing, wounds, fainting, collapse, death (game/body-care.ts). */
  readonly body = new BodyCare(this);
  /** The ground underfoot: wet, mud and ice (game/footing.ts). */
  readonly footing = new Footing(this);
  /** What the wanderer hears, and how the animals sense them (game/senses.ts). */
  readonly senses = new Senses(this);
  /** Talking with and looking over the people about (game/talking.ts). */
  readonly talking = new Talking(this);
  /** People struck and at the wanderer's mercy, and the law (game/justice.ts). */
  readonly justice = new Justice(this);
  /** The town's troubles taken up, and the journal (game/quests.ts). */
  readonly quests = new Quests(this);
  /** The people of the character's life in the world, and the obligations it began with (game/life.ts). */
  readonly life = new Life(this);
  /** Where people are to be found (game/whereabouts.ts). */
  readonly whereabouts = new Whereabouts(this);
  /** Events and the storyteller who paces them (game/events.ts). */
  readonly events: Events;
  /** The numbered places of caves, dungeons, groves and caverns: told, stocked (game/below.ts). */
  readonly below: Below;
  /** The travel map of the deep (game/deep.ts). */
  readonly deep: Deep;
  /** The politics of the deep in play (U6): welcomes, wars, prices and the tunnels' strife. */
  readonly politics: DeepPolitics;
  /** Fieldcraft on the local map: the skill menu, fires, roasting (game/fieldcraft.ts). */
  readonly field = new Fieldcraft(this);
  /** Hunting by tracking: signs of game on the travel map, trails on the local map (game/hunt.ts). */
  readonly hunt = new Hunting(this);
  /** The wanderer's pits, and trapping (world/traps.ts, game/trapping.ts; fieldcraft.md, stage 3). */
  readonly pits = new Pits();
  readonly traps = new Trapping(this);
  /** Felling and cutting wood (world/woodcraft.ts, game/woodcraft.ts). */
  readonly wood = new Woodcraft(this);
  /** Climbing trees and walls (game/climbing.ts). */
  readonly climbing = new Climbing(this);
  /** Shoving and leaping (game/feats.ts). */
  readonly feats = new Feats(this);
  /** What is remembered of the places below: residents, traps, caches, chests opened (game/sites.ts). */
  readonly sites = new Sites();
  /** Locked doors and chests (game/locks.ts). */
  readonly locks = new Locks(this);
  /** Other people's houses: leave, barred doors, knocking, what is kept there (game/households.ts). */
  readonly households = new Households(this);
  /** The wanderer's reputation, by place and type: what it does, and the deeds that make it (game/reputation.ts). */
  readonly reputation = new Renown(this);
  /** The factions: who belongs to what, the wanderer's standings and memberships (game/factions.ts). */
  readonly factions = new Factions(this);
  /** A deserter's flight from the army, and the clearing of their name (game/desertion.ts). */
  readonly desertion = new Desertion(this);
  /** Outfits, and the disguise worn (game/outfits.ts). */
  readonly outfits = new Outfits(this);
  /** The labyrinths of the great cities: their keepers, gates and books (game/labyrinth.ts, D3). */
  readonly labyrinths = new Labyrinths(this);
  /** The arenas of the great cities: their gladiators, games, bets and bouts (game/arena.ts, D4). */
  readonly arenas = new Arenas(this);
  /** The endless dungeons: their visits and the deepest reached (game/endless.ts, D5). */
  readonly endless = new Endless(this);
  /** Traps, secret doors and hidden caches, and searching for them (game/hidden.ts). */
  readonly hidden = new Hidden(this);
  /** Who lives in the places below now, and laying the dead to rest (game/residents.ts). */
  readonly residents = new Residents(this);
  /** The cursed lands, what their curses do, and their healing once lifted (game/curses.ts). */
  readonly curses = new Curses(this);
  /** Special ground underfoot: lava crust, hidden crevasses, geysers (game/wildground.ts). */
  readonly wild = new WildGround(this);
  /** Illness among the people about and in the towns (game/epidemics.ts). */
  readonly epidemics = new Epidemics(this);
  /** The markets: their prices, and what has moved them (game/markets.ts). */
  readonly markets: Markets = new Markets(this);
  /** The realms' wars and peace, and their harvests, in play (game/realms.ts). */
  readonly realms: Realms = new Realms(this);
  /** The realms' coin: the purse's worth where one is, money changers, barter (game/coinage.ts). */
  readonly coins: Coins = new Coins(this);
  /** Wages for a day's work, and fees for the skills (game/earning.ts). */
  readonly earning: Earning = new Earning(this);
  /** The day's checks at each place (haggling, persuasion): once a day, saved (game/dealings.ts). */
  readonly dealings = new Dealings();
  /** Who is drawn to whom, and what it changes (game/attraction.ts; C6, C7). */
  readonly attraction: Attraction = new Attraction(this);
  /** The people about coming to the wanderer's aid (game/rescue.ts). */
  readonly rescue: Rescue = new Rescue(this);
  /** The seedier side of the towns: dice, company, debts and raids (game/vice.ts; N5). */
  readonly vice: Vice = new Vice(this);
  /** The wanderer's pack mule and handcart (game/train.ts). */
  readonly train: Train = new Train(this);
  /** Vermin at the stores of the towns (game/pests.ts). */
  readonly pests = new Pests(this);
  /** Illnesses caught from animals, and the marsh's insects (game/zoonoses.ts). */
  readonly zoonoses = new Zoonoses(this);
  /** The deep's ties to the land: traders from below, word of the deep, work below (game/deep-ties.ts). */
  readonly ties = new DeepTies(this);
  /** The people who live in the places below and about (game/dwellers.ts). */
  readonly dwellers = new Dwellers(this);
  /** The tongue the wanderer has chosen to speak with each person (game/conversation.ts, "Speak in…"; world/speech.ts), by their id. */
  readonly spokenWith = new Map<string, number>();
  /** Lines and nets set, and fishing (world/fishing.ts, game/fishing.ts; fieldcraft.md, stage 4). */
  readonly lines = new Lines();
  readonly fishing = new Fishing(this);
  /** The camps left standing (game/camping/away.ts; fieldcraft.md, stage 5). */
  readonly campsAway = new CampsAway(this);
  /** Smoking, salting and drying food (game/preserving.ts). */
  readonly preserve = new Preserving(this);
  /** When the tracks were last weathered; when each kind of noise was last told of (game seconds). */
  private lastTracksAt = -1;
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
    /** On foot (the local map), travelling (the travel map), or travelling in the deep (its own travel map: game/deep.ts). */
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
     * the map is then drawn as a slice at that level (game/renderer.ts). 0: the surface.
     */
    view: 0,
    /** Roofs over buildings: never, always, or unless the wanderer is inside (kept in the save). */
    roofs: 'auto' as RoofMode,
    name: '',
    line: '',
    /** The wanderer's portrait as they are now (game/portrait.ts). */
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
    /** The weather and the hour in words (game/weather.ts), and as the panel's picture of the sky. */
    weather: null as { when: string; wind: string; air: string; sun: string } | null,
    sky: null as SkyPicture | null,
  });
  /** How the local map should look now: the sky's colour, snow lying, the season, the light (game/renderer.ts). */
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
  private placing = false;
  private lastSky: Sky | null = null;
  private lastT: number;
  private climateAt: [number, number] | null = null;

  /** Asks again for the climate where the party is (a curse lifted, or its healing come this far). */
  refreshClimate(): void {
    this.climateAt = null;
  }
  private torchS = 0;
  private lastReading: { hour: number; text: string } | null = null;

  /** Something has befallen the wanderer: rest and sleep are broken off, and a journey stopped. */
  raiseAlarm(): void {
    this.body.alarm = true;
  }
  /** After travelling, the wanderer is set on open ground once the chunks there have come. */
  private needFooting = false;
  /** Game time at the last save (-1: never), to know whether there is anything new to save. */
  private savedAt: number;
  private offs: (() => void)[] = [];

  /** The towns known: the world's illnesses named after one of them take its name (game/world-illnesses.ts). */
  nameIllnesses(towns: TownNode[]): void {
    nameAfterTowns(towns);
  }

  constructor(readonly world: SessionWorld, readonly host: SessionHost, readonly o: PlayOptions) {
    this.cast = new Cast(world.bus);
    // The world's own illnesses (game/world-illnesses.ts), before anything is caught.
    registerWorldIllnesses(o.settings.seed);
    const data = o.restore?.character;
    const who = o.character ?? (data ? Actor.fromJSON(data) : null);
    if (who) this.cast.setPlayer(who);
    // The wanderer's purse reckons by the coin of the place (game/coinage.ts).
    this.coins.attach();
    // Illness (actors/illness.ts), for a character made or saved before it.
    if (who && !who.get(Illness)) who.add(new Illness(Illness.fresh()));
    this.cast.setClock(o.restore?.time ?? 8 * 3600);

    this.map = new GameMap((cx, cy) => world.requestChunk(cx, cy));
    this.game = new Game(this.map, o.tile, o.sites, o.site.name, this.hud);
    const game = this.game;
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
    this.travel = new Travel(game, [o.site.lon, o.site.lat], (from, to, options) => world.requestRoute(from, to, options));

    // The game's hooks: what slows the wanderer, what they carry for light, what happens as time passes.
    game.crawling = () => !!this.health()?.crawling();
    game.loadSlow = () => this.invSlow() * this.train.slow() * (this.needs()?.slow() ?? 1) * (this.health()?.slow() ?? 1) * this.footing.groundSlow() * (game.sneaking ? 1.6 : 1);
    game.carriedLight = () => {
      const it = this.heldLight();
      return it ? LIGHT_REACH[it.def] ?? 3 : 0;
    };
    game.onTime = (t) => this.tick(t);
    game.climb = (metres, up, o) => this.practice.climb(metres, up, this.invSlow(), o);
    const plain = game.figure();
    game.figure = () => (this.player ? figureOf(this.player) : plain);
    // Thorns scratch the legs (actors/health.ts): a small cut that soon clots.
    game.onScratch = () => {
      this.player?.get(Mood)?.add({ id: 'scratched', text: 'Scratched by thorns', value: -1, until: game.time + 2 * 3600 });
      const h = this.health();
      h?.hurt({ kind: 'cut', sev: 0.5 + game.dice.random() * 1.2, region: ['legs', 'feet'], cause: 'thorns', now: game.time });
    };
    // Stairs: a stumble when lame, worn out, laden or in the dark.
    game.onClimbed = (up) => this.body.stairsStumble(up);
    game.beforeWay = (x, y, up) => this.endless.beforeWay(x, y, up);
    this.endless.load();
    game.wetAt = (x, y) => this.footing.wetTile(x, y);
    game.onFooting = (w, running) => this.footing.step(w, running);
    game.iceAt = (x, y) => this.footing.iceTile(x, y);
    game.onIce = (x, y, cm, running) => this.footing.onIce(x, y, cm, running);
    game.onChange = () => this.redraw();
    // Locked and hidden doors, and traps underfoot (game/locks.ts, game/hidden.ts).
    game.barred = (x, y, name) => (name === 'door_secret' ? 'A stone wall blocks the way.' : name === 'door_locked' ? this.labyrinths.bump(x, y) ?? this.locks.bump(x, y) : name === 'door' ? this.households.bump(x, y) : null);
    game.onStep = (x, y, z) => {
      this.hidden.stepped(x, y, z);
      this.train.stepped(x, y, z);
      if (z === null) {
        this.wild.stepped(x, y);
        this.curses.stepped(x, y);
      }
    };
    // A cursed land heals as its chunks come, once its curse is lifted (game/curses.ts).
    this.map.onAdd = (c) => void this.curses.heal(c);

    // The residents about the wanderer (world/population.ts), placed by their day plans.
    const ask = world.requestPeople;
    // (Those made keepers of a labyrinth's gate are placed as such; and the keepers are seen to: game/labyrinth.ts.)
    this.people = new Population(ask ? (x, y, t, rise, set, am) => ask(x, y, t, rise, set, am, game.z, this.labyrinths.appointed()).then((r) => {
      this.labyrinths.observe(r.people);
      return r;
    }) : () => Promise.resolve({ people: [], radius: 0 }), o.settings.seed);
    this.events = new Events(this);
    this.below = new Below(this);
    this.deep = new Deep(this);
    this.politics = new DeepPolitics(this);
    // A way that leads to no level: a way into the deep, or nowhere.
    game.onNowhere = (x, y, nowhere) => {
      const ask = this.world.deepWay;
      if (!ask) {
        game.say(nowhere);
        return;
      }
      background(ask(x, y, game.z).then((w) => {
        if (w) return this.deep.take(w);
        game.say(nowhere);
        game.updateHud();
      }), 'the deep');
    };
    // The people kept in the world beyond the worker's: those of events, and those escorted.
    this.people.extra = () => [...this.events.people(), ...this.quests.wards(), ...this.dwellers.people(), ...this.politics.people(), ...this.ties.people()];
    this.people.onChange = () => {
      if (this.state.mode === 'local') this.redraw();
    };
    game.people = () => (this.state.mode === 'local' ? this.people.all() : []);
    game.personAt = (x, y, z) => {
      const r = this.state.mode === 'local' ? this.people.at(x, y, z) : null;
      return r ? { name: shownName(r, this.people), lines: residentLines(r, this.people, game.time) } : null;
    };
    // The senses (world/senses.ts): the wanderer's noises heard by those about, their tracks, and walking into people.
    game.onBump = (x, y, z) => {
      const r = this.people.at(x, y, z);
      if (!r) return null;
      // A person fighting the wanderer is struck; one yielded, fallen or bound is at their mercy.
      if (r.fight?.foe === 'player') {
        this.fights.attack({ kind: 'person', r });
        return '';
      }
      if (r.plight === 'yielded' || r.plight === 'down' || r.plight === 'bound') {
        this.host.mercy?.(r);
        return '';
      }
      return this.people.bumped(game, r);
    };
    game.onNoise = (kind, x, y, z, dir) => {
      const gid = game.map.groundAt(x, y, z), gd = GROUND_TILES[gid];
      // Sneaking: much quieter (more so with skill).
      const hush = game.sneaking ? 10 + (this.player?.get(Skills)?.effective('sneak') ?? 0) / 8 : 0;
      const loud = (kind === 'door' ? LOUD.door : gd?.water ? LOUD.stepWater : takesTracks(gid, true) ? LOUD.stepSoft : LOUD.stepHard) - hush;
      const n = { x, y, z, loud, kind, what: kind === 'door' ? 'a door' : 'footsteps' };
      if (this.state.mode === 'local') {
        this.people.hearPlayer(game, n);
        if (z === this.fauna.lv) this.fauna.hearPlayer(game, n, this.senses.presence());
        if (kind === 'step') this.senses.stepped(x, y, z);
      }
      if (kind === 'step' && takesTracks(gid, this.people.wet)) this.people.tracks.add(x, y, z, { t: game.time, by: 'player', kind: this.player?.get(Body)?.d.kind ?? 'human', dir });
      // Bleeding, the wanderer leaves a trail of blood on any ground.
      const bleed = this.health()?.bleeding() ?? 0;
      if (kind === 'step' && bleed > 30 && game.dice.random() < Math.min(0.9, bleed / 400)) this.people.tracks.add(x, y, z, { t: game.time, by: 'player', kind: this.player?.get(Body)?.d.kind ?? 'human', dir, blood: true });
    };
    game.tracksText = (x, y, z) => readTracks(this.people.tracks.at(x, y, z, game.time), game.time, this.player?.get(Skills)?.effective('tracking') ?? 0);
    // Prints are seen by all; the faint signs on firm ground (bent grass, a scuff) by a tracker of 25
    // and over, near at hand (5 tiles, and a tile more for each 10 of Tracking).
    game.tracksOn = (x, y, z) => {
      const ts = this.people.tracks.at(x, y, z, game.time).filter((t) => !t.blood);
      const plain = ts.filter((t) => !t.faint).length;
      if (plain || !ts.length) return plain;
      const lv = this.hunt.level();
      return lv >= 25 && Math.hypot(x - game.px, y - game.py) <= 5 + lv / 10 ? -ts.length : 0;
    };
    this.people.onSee = (text) => game.say(text);
    // People in fights (world/strife.ts): their blows, what is seen, the dead, robbers and the watch.
    this.strife = new Strife(this.people);
    this.strife.onStrike = (r, blow) => this.fights.personBlow(r, blow);
    this.strife.onSee = (text) => game.say(text);
    this.strife.onBeast = (r, g) => this.rescue.beastFight(r, g);
    this.strife.onDied = (r) => this.justice.personDied(r, game.isVisible(r.x, r.y) ? `${cap(callName(r, this.people.opinions))} dies.` : null);
    this.strife.onRob = (r) => this.justice.robbed(r);
    // The law keeps a disguise's crimes apart, until it is seen through (game/outfits.ts).
    this.law.who = () => this.reputation.persona;
    this.people.opinions.who = () => this.reputation.persona;
    this.law.onCrime = (kind, witnesses) => {
      this.quests.onCrime();
      this.reputation.crime(kind, witnesses);
    };
    this.strife.onArrest = (r) => this.justice.arrest(r);
    // The sick keep to their beds or go to a healer; a town shut keeps its people in (game/epidemics.ts).
    this.people.goalFor = (r, T, stop, goal) => this.epidemics.goalFor(r, T, stop, goal);
    this.strife.onCallWatch = (r) => this.justice.callWatch(r, 2);
    this.strife.onPickpocket = (r) => this.justice.pickpocket(r);
    // What people say is said in their language (world/speech.ts).
    // A person is named in the telling once they have given their name (game/conversation.ts).
    this.people.voice = (r, line, name) => speech(r, line, this.player?.get(Skills), this.townCulture(), name === r.p.name ? cap(callName(r, this.people.opinions)) : name, this.spokenWith.get(r.p.id));
    // The animals about (world/fauna.ts), their noises and tracks, and the wanderer's snares (world/hunting.ts).
    const askA = world.requestAnimals;
    this.fauna = new Fauna(askA ? (x, y, t, w, z) => askA(x, y, t, w, z, this.curses.lifted.size ? this.curses.liftedRecord() : undefined) : () => Promise.resolve({ groups: [], radius: 0 }), this.people.tracks);
    this.fauna.personAt = (x, y) => !!this.people.at(x, y, this.fauna.lv);
    this.fauna.onSee = (text) => game.say(text);
    this.fauna.rabid = (a) => this.zoonoses.rabid(a);
    // The places below: who lives there now, and who has died (game/residents.ts).
    // (A murrain on the herds of the realm thins them: H1, game/realms.ts.)
    this.fauna.shape = (groups) => this.realms.thinHerds(this.residents.shape(groups));
    this.fauna.onKilled = (id) => this.residents.killed(id);
    this.fauna.onChange = () => {
      if (this.state.mode === 'local') this.redraw();
    };
    // The fauna holds the beasts of one level (world/fauna.ts, lv): the wanderer meets them when on it.
    const beastAt = (x: number, y: number) => (this.state.mode === 'local' && this.fauna.lv === game.z ? this.fauna.at(x, y) : null);
    this.people.animalAt = (x, y, z) => z === this.fauna.lv && (this.fauna.at(x, y)?.alt ?? 1) === 0;
    this.people.shoo = (x, y) => this.fauna.shoo(x, y, game);
    game.animals = () => [
      ...(this.state.mode === 'local' && this.fauna.lv === game.z ? [...this.fauna.all()].map((a) => ({ x: a.x, y: a.y, alt: a.alt, perched: a.perched, facing: a.facing, species: a.s.id, moving: a.state === 'walk' || a.state === 'flee' || a.state === 'chase' || a.state === 'stalk' || a.state === 'drink', sleeping: a.state === 'sleep' })) : []),
      // The wanderer's own beasts and handcart (game/train.ts).
      ...this.train.shown().map((b) => ({ x: b.x, y: b.y, alt: 0, perched: false, facing: b.facing, species: b.art, moving: false, sleeping: false })),
    ];
    game.animalAt = (x, y) => {
      // The wanderer's own beasts (game/train.ts).
      const own = this.train.describe(x, y);
      if (own) return own;
      const a = beastAt(x, y);
      return a ? animalLines(a, game.time, this.zoonoses.sign(a)) : null;
    };
    game.onBumpAnimal = (x, y, quiet) => {
      const a = beastAt(x, y);
      if (!a || a.alt !== 0) return null;
      // A beast fighting the wanderer: walking into it strikes it with the standing aim and blow.
      if (a.fight) {
        if (!quiet) this.fights.attack({ kind: 'beast', a });
        return true;
      }
      return this.fauna.bumped(game, a);
    };
    // A beast's blow at the wanderer (game/combat.ts), and a beast dead of its wounds.
    this.fauna.onStrike = (a, blow) => this.fights.beastBlow(a, blow);
    this.fauna.onDied = (s, x, y, seen, lodged) => {
      this.fights.carcass(s, x, y, seen ? `The ${s.name} sinks down and dies.` : null, undefined, lodged);
      // A dangerous beast or a monster brought down near the wanderer, in sight of people: a name as a fighter (game/reputation.ts).
      const size = s.monster ? 2 * (s.monster.tier ?? 1) + 1 : s.diet === 'predator' && (s.size === 'large' || s.size === 'huge') ? 2 : 0;
      if (size && seen && Math.max(Math.abs(x - game.px), Math.abs(y - game.py)) <= 3) this.reputation.deed('warrior', size, this.justice.seers(x, y, game.z).length, undefined, undefined, size >= 3 ? `killed a ${s.name}` : undefined);
    };
    game.bloodOn = (x, y, z) => this.people.tracks.bloodAt(x, y, z, game.time);
    game.trailAt = (x, y) => this.hunt.onTrail(x, y);
    this.traps.install();
    this.fishing.install();
    // Dark sight by the wanderer's people (docs/design/underworld.md, U1).
    let darkFor: [unknown, number] | null = null;
    game.darkSight = () => {
      const id = this.player?.get(Identity);
      if (!id) return 0;
      if (darkFor?.[0] !== id) darkFor = [id, DARK_SIGHT[CULTURES[id.d.culture]?.id ?? ''] ?? 0];
      return darkFor[1];
    };
    game.knownMarks = () => this.whereabouts.list.map((k) => {
      const [mx, my] = this.travel.frame.fromLL(k.lon, k.lat);
      return { x: Math.floor(mx / TILE_M), y: Math.floor(-my / TILE_M), r: k.fuzzM / TILE_M };
    });
    game.snareAt = (x, y) => {
      const sn = this.snares.at(x, y);
      return sn ? (sn.caught ? 'caught' : fresh(sn.bait, game.time) ? 'baited' : 'set') : null;
    };
    this.state.content = contentOf(o.restore ? o.restore.content : o.content);
    // Opinions of the wanderer's looks are kept, but count for nothing while the game leaves attraction out.
    this.people.opinions.muted = (why) => !this.state.content.attraction && LOOKS_CAUSES.has(why);
    // Children are spared harm unless the game's content says otherwise.
    this.strife.spared = (id) => {
      if (this.state.content.children || id === 'player') return false;
      const r = this.people.person(id);
      return !!r && r.p.age < CHILD_AGE;
    };
    // The game's parts, each from its own section of the save (game/save.ts, `SaveParts`).
    const r = o.restore;
    if (r?.people) {
      this.people.opinions.import(r.people.opinions);
      for (const id of r.people.dead ?? []) this.people.dead.add(id);
      for (const [id, c] of Object.entries(r.people.tongues ?? {})) this.spokenWith.set(id, c);
      this.whereabouts.import(r.people.whereabouts);
      this.people.tracks.import(r.people.tracks);
    }
    if (r?.wild) {
      this.snares.import(r.wild.snares);
      this.pits.import(r.wild.pits);
      this.lines.import(r.wild.lines);
      for (const id of r.wild.gone ?? []) this.fauna.gone.add(id);
      this.fauna.importWounded(r.wild.wounded);
    }
    if (r?.law) this.law.import(r.law);
    if (r?.story) {
      this.quests.import(r.story.quests);
      this.events.import(r.story.events);
    }
    if (r?.places) {
      this.below.import(r.places.below);
      this.sites.import(r.places.sites);
      this.curses.import(r.places.curses);
      this.labyrinths.import(r.places.labyrinths);
      this.households.import(r.places.households);
    }
    if (r?.deep) {
      this.deep.import(r.deep);
      // Saved on the travel map of the deep: back on it.
      if (r.deep.onMap) background(this.deep.load().then(() => this.toDeep()), 'the deep');
    }
    if (r?.sickness) {
      this.epidemics.import(r.sickness.epidemics);
      this.pests.import(r.sickness.pests);
    }
    this.vice.import(r?.vice);
    this.arenas.import(r?.arena);
    this.endless.import(r?.endless);
    this.reputation.import(r?.reputation);
    this.factions.import(r?.factions);
    this.desertion.import(r?.desertion);
    if (r?.economy) {
      this.realms.import(r.economy.realms);
      this.markets.import(r.economy.markets);
      this.train.import(r.economy.train);
      this.dealings.import(r.economy.dealings);
      this.earning.import(r.economy.earning);
    }
    // Old saves: snares of a camp's own become ordinary snares (one snare system).
    for (const c of game.camps.list) {
      for (const sn of c.snares ?? []) {
        if (!this.snares.at(sn.x, sn.y)) this.snares.set(sn.x, sn.y, sn.set).caught = sn.caught;
        game.camps.unplace(game, c, sn.x, sn.y);
      }
      delete c.snares;
    }

    // The road: steps take skill (fords, steep ground), weather shortens sight, arriving opens the place.
    const travel = this.travel;
    travel.requestSite = world.site;
    travel.onStep = (st) => {
      const extra = this.practice.travelStep(st, this.invSlow());
      this.justice.roadside(st);
      this.events.roadside(st);
      this.hunt.onTravelStep(st);
      return extra + this.curses.travelStep(st);
    };
    travel.sightFactor = () => {
      const s = this.skyNow, w = s.w;
      return Math.max(0.1, Math.min(1, 0.15 + s.light)) * (1 - w.fog * 0.7) * (w.rainMm > 3 ? 0.5 : w.kind.includes('snow') ? 0.6 : 1);
    };
    // Arriving at a town or city opens its city view; a village opens straight onto the local map.
    // A deep river on the way: swum or rafted (rules/crossing.ts).
    travel.onCross = (by, st) => {
      const a = this.player;
      if (!a) return { ok: false, seconds: 0, text: '' };
      game.activity = by === 'swim' ? 'swim' : 'work';
      return crossRiver(a, by, { now: game.time, load: this.invSlow(), biome: st.biome, airC: this.skyNow.w.tempC, random: () => game.dice.random() });
    };
    travel.onArrive = (site) => {
      // A town shut by a quarantine (game/epidemics.ts): its gates barred; the party waits outside them.
      if (site && this.epidemics.isShut(site.id)) {
        game.say(`The gates of ${site.name} are shut against the sickness within. The watch on the wall call down to you to keep away: no one comes in until it has passed.`);
        this.toLocal();
        return;
      }
      // One of the deep at a surface town (U7): feared peoples are turned away at some gates; all are watched.
      const sw = this.politics.surfaceWelcome();
      if (site && sw && (site.tier === 'town' || site.tier === 'city' || site.tier === 'village')) {
        if (sw.feared && site.tier !== 'village' && this.politics.shutTo(site.id)) {
          game.say(`The gate watch of ${site.name} lower their spears at the sight of you: none of your kind comes in. You are left outside the walls (on foot, you might yet find a way in unseen).`);
          this.toLocal();
          return;
        }
        game.say(sw.feared ? `Folk in ${site.name} stare, and mothers pull their children away; the watch keeps an eye on you, and traders ask a stranger's price.` : `Folk in ${site.name} eye you warily, and traders ask a little more of one from below.`);
      }
      // In a town or city, by its gate or anywhere within it, the city view opens (docs/backlog.md, I1).
      if (site && (site.tier === 'town' || site.tier === 'city')) {
        const at = site.gate ? { lon: site.gate.lon, lat: site.gate.lat } : { lon: site.lon, lat: site.lat };
        background(host.openCity(site.id, at, true), 'the game');
      } else if (!site && game.hud.town) background(host.openCity(game.hud.town.id, undefined, true), 'the game');
      else if (site) this.toLocal();
    };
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
    const offMenu = desktop?.onMenu((what) => {
      if (what === 'save') background(this.save(), 'the game');
    });
    if (offMenu) this.offs.push(offMenu);
    // Errors that escape while playing are told in the log (app/errors.ts); the game carries on.
    this.offs.push(
      onError((msg) => {
        game.say(`Something went wrong: ${msg}. The game carries on; the details are in the developer console.`);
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
      // The starting scenario (game/scenario.ts); a new game begun in a town or city (and still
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
  }

  /** Ends play (the game is left): timers and listeners stopped, the cast dismissed. */
  dispose(): void {
    for (const off of this.offs.splice(0)) off();
    this.travel.stop();
    this.cast.dispose();
  }

  get player(): Actor | null {
    return this.cast.player;
  }

  /** The sky where the wanderer is now (game/weather.ts). */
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

  /** The party's place (lon/lat). */
  party(): [number, number] {
    return this.travel.party();
  }

  needs(): Needs | undefined {
    return this.player?.get(Needs);
  }

  /** How the load carried slows the wanderer (1: not at all). */
  invSlow(): number {
    return this.player?.get(Inventory)?.loadInfo().slow ?? 1;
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

  toTravel(): void {
    // Not with those set on the wanderer close behind (from play, 10 December 2026): they must be
    // left far enough behind, or no longer a threat (down, bound, yielded, fled), first.
    const hunted = this.pursuer();
    if (hunted) {
      this.game.say(`You cannot take to the road with ${hunted} so close behind you. Get further away first.`);
      this.game.updateHud();
      return;
    }
    // In the deep, its own travel map (game/deep.ts).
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
    // A town shut by a quarantine: the watch turn back those who would leave by its gates (over the
    // wall, or out where there is none, one can still go: game/epidemics.ts).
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
    this.game.say('You take to the road.');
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
      if (!r.present || !f || f.foe !== 'player' || f.intent === 'defend' || r.plight || r.where === 'asleep' || r.z !== g.z) continue;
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

  /** Onto the travel map of the deep (game/deep.ts), from a way into it or from a cavern or tunnel of it. */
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
    this.travel.stop();
    this.deep.stop();
    this.state.mode = 'local';
    this.needFooting = true;
    this.game.refresh();
    if (this.game.ensureFooting()) this.needFooting = false;
    this.train.arrived();
    this.applySky(this.skyNow);
    this.people.update(this.game);
    this.redraw();
  }

  /** Onto the local map at a place (lon/lat), at its level if it has one (a hall below the land, U4). */
  toLocalAt(lon: number, lat: number, z?: number): void {
    if (z !== undefined) this.game.setFloor(z);
    this.travel.placeAt(lon, lat);
    this.toLocal();
  }

  /** Onto the travel map at a place (lon/lat). */
  toTravelAt(lon: number, lat: number): void {
    this.travel.placeAt(lon, lat);
    if (this.state.mode !== 'travel') this.toTravel();
  }

  /** A chunk of the local map has come from the worker. */
  onChunk(c: ChunkData): void {
    this.map.add(c);
    if (this.needFooting && this.game.ensureFooting()) this.needFooting = false;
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
    // (A cursed land's Long Winter: game/curses.ts changes the climate it is told.)
    if (at && Math.abs(at[0] - lon) < 0.05 && Math.abs(at[1] - lat) < 0.05) return;
    this.climateAt = [lon, lat];
    background(
      this.world.climate(lon, lat).then((c) => {
        this.weather.setPlace(lon, lat, this.curses.climate(c));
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
    // A way down into the deep spoken of in a town of the land near one (game/deep-ties.ts).
    this.ties.hear();
    this.lookHere();
    this.ageFood(t);
    if (this.state.mode === 'local' && !this.travel.running) this.bubbleTurn(t);
    this.bodyTurn(t);
  }

  /** The people and animals about the wanderer on the local map, the law, the quests, the places below, traps (game/turn.ts). */
  private bubbleTurn(t: number): void {
    const game = this.game;
    // The people about: the day's light for their plans, and the rain that sends them indoors.
    const sky = this.weather.sky(t), st = sunTimes(this.o.site.lat, sky.doy);
    this.people.sun = 'polar' in st ? (st.polar === 'day' ? { rise: 4, set: 22 } : { rise: 9, set: 15 }) : { rise: st.rise, set: st.set };
    this.people.raining = sky.w.rainMm > 0.5;
    this.people.wet = this.people.raining || sky.mud > 0.2 || sky.snowCm > 0;
    this.people.tracks.snowy = sky.snowCm >= 2;
    this.people.update(game);
    // People in fights, the fallen and the fleeing; the watch who know a wanted wanderer.
    const hh = this.health();
    // Those about come to the aid of a wanderer set on unprovoked (game/rescue.ts).
    this.rescue.run();
    if (this.strife.run(game, { helpless: game.activity === 'sleep' || !!hh?.senseless() || this.state.bound, yielded: this.state.yielded, struckAt: this.justice.struckAt })) this.redraw();
    this.outfits.run();
    this.justice.recognise();
    this.reputation.watchLooks();
    this.justice.watchArrives();
    this.justice.purseNotice();
    // Work taken up: places reached, time run out, givers dead; and the country about asked after.
    this.quests.run();
    // What happens about the wanderer, as the storyteller paces it.
    this.events.run();
    const asking = this.quests.prepareHere();
    if (asking) background(asking, 'the game');
    // The numbered places of caves, dungeons and groves about: told, and their treasure laid.
    this.below.run();
    this.labyrinths.run();
    // Other people's houses: what is kept there, taken, and an intruder found (game/households.ts).
    this.households.run();
    // The factions: the wanderer's birth, and those at war with theirs (game/factions.ts).
    this.factions.run();
    this.desertion.run();
    this.arenas.run();
    this.endless.run();
    this.hidden.run();
    this.dwellers.run();
    this.wild.run();
    // The animals, and the snares set for them.
    this.fauna.update(game, this.senses.presence());
    this.hunt.update();
    const sk = this.player?.get(Skills);
    for (const sn of this.snares.run(this.fauna, game, Math.max(sk?.effective('trapping') ?? 0, (sk?.effective('survival') ?? 0) * 0.6), (x, y) => this.traps.fenceBoost(x, y))) {
      if (game.isVisible(sn.x, sn.y) && game.z === null) game.say(`Your snare catches a ${SPECIES_BY_ID.get(sn.caught ?? '')?.name ?? 'beast'}.`);
    }
    // Bait taken from a snare in sight is seen taken.
    for (const sn of this.snares.list) if (sn.baitTaken && game.time - sn.baitTaken.at < 5 && game.isVisible(sn.x, sn.y)) {
      game.say(`The ${SPECIES_BY_ID.get(sn.baitTaken.by ?? '')?.name ?? 'beast'} takes the bait from your snare and slips away.`);
      sn.baitTaken = undefined;
    }
    this.traps.run();
    this.fishing.run();
    this.senses.listen();
    // Rain and falling snow wash out (or cover) the older tracks; the rest fade in time.
    if (Math.floor(t / 600) !== Math.floor(this.lastTracksAt / 600)) {
      this.lastTracksAt = t;
      this.people.tracks.weather(t, sky.w.rainMm > 1 || (sky.w.kind.includes('snow') && sky.w.rainMm > 0.2));
      this.people.opinions.prune(t);
    }
  }

  /** Camps and fires, the air and the weather on the wanderer, needs and health, the light carried, and death (game/turn.ts). */
  private bodyTurn(t: number): void {
    const game = this.game;
    const dt = Math.max(0, t - this.lastT);
    this.lastT = t;
    const s = this.weather.sky(t);
    const w = s.w;
    const inside = this.indoors();
    const camp = game.camps.at(game.px, game.py);
    // Camp fires burn down (game/camp.ts); heavy rain puts out an open fire.
    for (const c of game.camps.burn(game, dt)) {
      if (camp === c) game.say('Your fire has burnt down to ashes.');
      else (c.news ??= []).push('Your fire burnt out while you were away.');
    }
    // Camps left behind (game/camping/away.ts): what happens while the wanderer is away.
    this.campsAway.run();
    if (!inside && w.rainMm > 2 && !w.kind.includes('snow')) {
      for (const c of game.camps.list) if ((c.z ?? null) === null && c.fire.lit && !c.fire.banked && Math.hypot(c.x - game.px, c.y - game.py) < 400) {
        game.camps.setFire(game, c, false);
        c.fire.fuelH = 0;
        if (c === camp) game.say('The rain puts out your fire.');
      }
    }
    // The air, out of doors or in; a camp's fire and shelter warm it.
    // Below the land the rock keeps the air near the year's mean (about 11°C), whatever the weather above.
    // The deep is warmer, by the heat of the earth (docs/design/underworld.md): about 18°C in the
    // upper deep, 27°C in the lower.
    const deepZ = this.state.mode === 'deep' ? DEEP_Z[0] : game.z !== null && game.z <= DEEP_Z[0] + 40 ? game.z : null;
    const air = deepZ !== null ? (deepZ <= DEEP_Z[1] + 40 ? 27 : 18) : this.belowLand() ? 11 + (w.tempC - 11) * 0.1 : inside ? w.tempC + (16 - w.tempC) * 0.6 : w.tempC;
    const resting = game.activity === 'sleep' || game.activity === 'rest';
    const shelter = camp?.shelter && resting ? SHELTERS[camp.shelter.kind] : null;
    const cover = inside ? 1 : shelter?.rain ? 0.95 : 0;
    const windCover = inside ? 1 : shelter ? (shelter.rain ? 0.9 : 0.6) : camp ? camp.site.shelter * 0.5 : 0;
    const sun = !inside && s.sun.altitude > 0 ? (1 - w.cloud) * Math.min(1, s.sun.altitude / 40) : 0;
    const fireBy = !!camp?.fire.lit || (inside && !!game.besideObject(['hearth', 'forge', 'oven'], 2));
    this.cast.clock(t, {
      activity: game.activity, ambientC: air + game.camps.warmth(game.px, game.py, air), loadSlow: this.invSlow(), sleepQuality: game.sleepQuality,
      weather: inside ? undefined : { rainMm: w.rainMm, snow: w.kind.includes('snow'), windMs: w.windMs, sun }, cover, windCover, fire: fireBy, mud: inside ? 0 : s.mud,
    });
    // Weather in the log (not while asleep, but a season or snow noticed on waking).
    const changed = WeatherService.changes(this.lastSky, s);
    this.lastSky = s;
    // (Below the land the sky is not seen: only the season, by the reckoning of days.)
    const seasonOnly = this.belowLand();
    if (game.activity !== 'sleep' && !this.placing) for (const line of changed) if (!seasonOnly || /has come|summer now/.test(line)) game.say(line);
    // A storm stops a journey.
    const travel = this.travel;
    if (travel.running && (w.windMs >= 20 || (w.thunder && w.rainMm > 3) || w.kind === 'heavy snow')) {
      travel.stop();
      game.say(w.kind === 'heavy snow' ? 'The snow is too thick to go on in; you stop.' : 'The storm is too fierce to travel in; you stop and take what shelter you can.');
    }
    // A torch held by night, or below the land, burns down.
    const lamp = this.heldLight();
    if (lamp && (s.light < 0.5 || (game.z !== null && game.z < game.map.level(game.px, game.py)))) {
      this.torchS += dt;
      while (this.torchS >= 3600 && (lamp.uses ?? 0) > 0) {
        this.torchS -= 3600;
        lamp.uses = (lamp.uses ?? 1) - 1;
        if (lamp.uses <= 0) game.say(`Your ${lamp.def === 'torch' ? 'torch gutters out' : lamp.def === 'lantern' ? 'lantern burns dry' : lamp.def === 'glowcap_lamp' ? 'glowcap lamp fades: the caps in it have died' : 'candle burns down'}.`);
      }
    }
    // Skills at work: swimming, hard going, wear on the feet (game/practice.ts).
    this.practice.time(dt, game.activity, this.invSlow());
    this.practice.flush();
    game.activity = 'rest';
    this.describe(t);
    this.applySky(s);
    // Health (actors/health.ts): what has changed, death, and fainting.
    const h = this.health();
    if (h) {
      for (const note of h.takeNotes()) {
        if (note.text === 'You die.') continue;
        game.say(note.text);
        if (note.bad) {
          this.body.alarm = true;
          if (travel.running) {
            travel.stop();
            game.say('You stop.');
          }
        }
      }
      if (h.dead) {
        this.body.die();
        return;
      }
      if (h.senseless() && !this.body.collapsing) {
        this.body.collapsing = true;
        // Knocked senseless where people are: a disguise is given away (game/outfits.ts).
        if (this.state.mode === 'local' && this.reputation.seen()) this.outfits.givenAway('One of those who come to look at you as you lie there');
        setTimeout(() => this.body.faint(), 0);
      }
    }
    const n = this.needs();
    if (!n) return;
    // Hair and beard as they grow (actors/components/body.ts).
    for (const text of this.player?.get(Body)?.takeNotes() ?? []) game.say(text);
    // Illness: its stages as they come and go (actors/illness.ts); a worse one stops a journey.
    for (const note of this.player?.get(Illness)?.takeNotes() ?? []) {
      game.say(note.text);
      if (note.worse && travel.running) {
        travel.stop();
        game.say('You stop.');
      }
    }
    for (const note of n.takeNotes()) {
      game.say(note.text);
      // A need growing worse stops a journey, as dusk does (not being winded, or the road's dirt).
      if (note.worse && travel.running && note.word !== 'Winded' && note.need !== 'clean') {
        travel.stop();
        game.say('You stop.');
      }
    }
    if (n.collapse && !this.body.collapsing && !this.state.dead) {
      this.body.collapsing = true;
      setTimeout(() => this.body.collapse(), 0);
    }
  }

  /** The sky's colour on the map by the hour. */
  private static skyTint(s: Sky): number {
    if (s.sun.phase === 'night') return 0x7484bc;
    if (s.sun.phase === 'dawn' || s.sun.phase === 'dusk') return s.w.cloud > 0.8 ? 0xb0a8b8 : 0xffc29a;
    return s.w.fog > 0.4 ? 0xd8dce2 : s.w.cloud > 0.8 ? 0xdde2ea : 0xffffff;
  }

  /** Puts the sky on sight, the map's look and the panel. */
  private applySky(s: Sky): void {
    this.skyNow = s;
    this.state.darkness = Math.round((1 - s.light) * 20) / 20;
    const w = s.w;
    const inside = this.indoors();
    let range = s.light >= 0.9 ? SIGHT : Math.round(3 + 27 * Math.pow(s.light, 0.8));
    range = Math.round(range * (1 - w.fog * 0.75) * (w.rainMm > 3 ? 0.6 : w.kind.includes('snow') ? 0.7 : 1));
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
      air: `${Math.round(airC)}°C${felt !== undefined && Math.abs(felt - airC) >= 3 ? ` (feels ${Math.round(felt)}°C)` : ''}, ${airWord(airC)}; ${s.season}${s.snowCm >= 2 ? `; snow ${s.snowCm} cm deep` : groundWords(s)}`,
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
      const gn = GROUND_TILES[g.map.groundAt(x, y, g.z)]?.name ?? '';
      const on = OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name ?? '';
      if (STONY.has(gn) || on === 'boulder' || on.startsWith('rock')) stones = true;
      if (WOODY.has(gn) || on.startsWith('tree') || on === 'tree_trunk' || on === 'bush') sticks = true;
      // In the deep, dry stalks broken from the giant mushrooms, and drift fungus on the mycelium.
      if (gn === 'mycelium' || on === 'mushroom_giant') sticks = true;
    }
    if (!stones && !sticks) {
      g.say('There is nothing here worth gathering: stones lie on stony ground and in stream beds, sticks under trees (and, below the land, among the giant mushrooms).');
      return;
    }
    // A quarter hour's work, the world going on, stopped by a key or by danger (game/fieldcraft.ts).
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
    // Coming to its door out of doors, its sign (backlog B3; game/signs.ts), once a day.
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

  /** The signs read today, by place (game/signs.ts). */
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

  /** Remembers a settlement as the worker gave it (the city view's). */
  rememberSite(site: SiteInfo): void {
    // As the worker gave it: without the houses the city view shows (game/vice.ts, `view`).
    this.siteCache.set(site.id, site.places.some((p) => p.kind === 'den') ? { ...site, places: site.places.filter((p) => p.kind !== 'den') } : site);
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
    background(this.world.site(st.id, { lon, lat }).then((r) => {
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
    background(this.world.site(town.id, { lon, lat }).then((r) => {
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
    return list.filter((p) => !usable || (p.kind !== 'gate' && p.kind !== 'district' && p.kind !== 'dock'))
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
    // Meat and fish on a drying rack dry in dry weather (game/preserving.ts).
    dryRacks(this.game.ground.everything(), hours, w.rainMm > 0.3);
    if (carried && inv) {
      const bad = inv.d.items.filter((i) => spoilStage(i.def, i.aged) === 'spoiling' || spoilStage(i.def, i.aged) === 'rotten');
      if (bad.length) this.game.say(`Some of the food you carry is going off: ${bad.slice(0, 3).map((i) => itemName(i)).join(', ')}.`);
      this.player?.changed();
    }
  }

  /** The wanderer's health (actors/health.ts). */
  health(): Health | undefined {
    return this.player?.get(Health);
  }

  /** Asks which way to cut brush (A), if there is a blade to cut with. */
  startCut(): void {
    const g = this.game, inv = this.player?.get(Inventory);
    if (!inv || !BRUSH_TOOLS.some(([id]) => inv.d.items.some((i) => i.def === id))) {
      g.say('You have no blade to cut brush with: a machete, an axe, a hatchet, a sword or a knife.');
      return;
    }
    this.hud.mode = 'cut';
    g.say('Cut brush in which direction?');
  }

  /** Sets a snare where the wanderer stands, or lifts one (P). */
  snareHere(): void {
    const g = this.game, inv = this.player?.get(Inventory);
    if (!inv) return;
    if (g.z !== null || GROUND_TILES[g.map.ground(g.px, g.py)]?.name.startsWith('floor_')) {
      g.say('Snares are for setting out of doors, on the ground.');
      return;
    }
    const here = this.snares.at(g.px, g.py);
    if (here) {
      this.snares.lift(g.px, g.py);
      const wire = makeItem('snares');
      if (inv.stow(wire)) g.ground.put(g.px, g.py, [wire]);
      g.time += 30;
      g.say('You lift the snare and coil the wire.');
      this.player?.changed();
      return;
    }
    const wire = inv.d.items.find((i) => i.def === 'snares');
    if (!wire) {
      g.say('You have no snare wire.');
      return;
    }
    if (wire.qty > 1) wire.qty -= 1;
    else inv.drop(wire.uid);
    this.snares.set(g.px, g.py, g.time);
    g.time += 5 * 60;
    this.player?.get(Skills)?.practise('survival', 0.2, g.time);
    g.say(`You set a snare here${this.snares.list.length > 1 ? ` (${this.snares.list.length} set)` : ''}. Come back for it later.`);
    this.player?.changed();
  }

  /** Cuts away the bush or scrub beside the wanderer (game/tasks.ts, clearBrush). */
  cutBrush(dx: number, dy: number): void {
    const g = this.game, a = this.player, inv = a?.get(Inventory);
    if (!a || !inv) return;
    const x = g.px + dx, y = g.py + dy;
    const o = OBJECT_TILES[g.map.object(x, y)];
    if (o?.name !== 'bush' && o?.name !== 'scrub') {
      g.say(o && o.name !== 'none' && (o.name.startsWith('tree') || o.name === 'tree_trunk') ? 'A tree wants an axe and an afternoon, not a few strokes.' : 'There is no brush there to cut.');
      return;
    }
    const r = clearBrush(a, inv, o.name, g.time);
    if (!r) {
      g.say('You have no blade to cut brush with.');
      return;
    }
    g.map.setObject(x, y, 0);
    g.time += r.seconds;
    g.activity = 'work';
    g.say(r.text);
    if (r.mood) a.get(Mood)?.add(r.mood);
    // A fumble nicks the hand that holds the brush (actors/health.ts).
    if (r.mood?.id === 'cut-hand') a.get(Health)?.hurt({ kind: 'cut', sev: 1.5 + g.dice.random() * 2.5, region: 'hands', cause: 'a slip of your blade', now: g.time });
    if (r.wood) {
      const wood = makeItem('firewood');
      if (inv.stow(wood)) g.ground.put(g.px, g.py, [wood]);
    }
    this.practice.flush();
    g.refresh();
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
      id: o.gameId, settings: o.settings, siteId: o.site.id, siteName: o.site.name, zoom: this.state.zoom, roofs: this.state.roofs, character: this.player?.toJSON(),
      parts: {
        people: { opinions: this.people.opinions.export(), tracks: this.people.tracks.export(), dead: [...this.people.dead], whereabouts: this.whereabouts.export(), tongues: Object.fromEntries([...this.spokenWith].slice(-500)) },
        wild: { snares: this.snares.export(), pits: this.pits.export(), lines: this.lines.export(), gone: [...this.fauna.gone].slice(-500), wounded: this.fauna.exportWounded() },
        law: this.law.export(),
        story: { quests: this.quests.export(), events: this.events.export() },
        places: { below: this.below.export(), sites: this.sites.export(), curses: this.curses.export(), labyrinths: this.labyrinths.export(), households: this.households.export() },
        deep: { ...this.deep.export(), ...(this.state.mode === 'deep' ? { onMap: true } : {}) },
        sickness: { epidemics: this.epidemics.export(), pests: this.pests.export() },
        economy: { markets: this.markets.export(), realms: this.realms.export(), train: this.train.export(), dealings: this.dealings.export(), earning: this.earning.export() },
        vice: this.vice.export(),
        arena: this.arenas.export(),
        endless: this.endless.export(),
        reputation: this.reputation.export(),
        factions: this.factions.export(),
        desertion: this.desertion.export(),
      },
      content: { ...this.state.content },
      ...(this.state.dead ? { dead: this.state.dead } : {}),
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
