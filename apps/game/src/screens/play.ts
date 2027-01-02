/**
 * Playing: the game itself (game/session.ts), drawn by components/PlayView.vue, with the screens
 * laid over it (the character sheet, the inventory, sleep, camp, a town's view).
 */
import { BrewingScreen } from './brewing';
import type { Renown } from '../game/law/reputation';
import { PlaceScene } from './place-scene';
import { SceneScreen } from './scene';
import { background } from '../app/errors';
import { CraftingScreen } from './crafting';
import { CastScreen } from './cast';
import { PrayerScreen } from './prayer';
import { ImbueScreen } from './imbue';
import { SpellcraftScreen } from './spellcraft';
import { TalkScreen } from './talk';
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { GameApp } from '../app/app';
import { Actor } from '../actors/actor';
import PlayView from '../components/PlayView.vue';
import SheetView from './views/SheetView.vue';
import KeysView from './views/KeysView.vue';
import { CityScreen } from './city';
import { FateScreen } from './fate';
import { ShipScreen } from './ship';
import { PartyScreen } from './party';
import { SleepScreen } from './sleep';
import { CampScreen } from './camp';
import { InventoryScreen } from './inventory';
import { HealthScreen } from './health';
import { GroomScreen } from './groom';
import { PersonScreen } from './person';
import { LanguageScreen, LoreScreen } from './lore';
import { Skills } from '../actors/components';
import type { LoreDoc, LoreKind } from '../worker/protocol';
import { TestingScreen } from './testing';
import { ChartScreen } from './chart';
import { JournalScreen } from './journal';
import { NoticesScreen } from './notices';
import type { PersonCard } from '../game/town/person-card';
import { Inventory } from '../actors/items/inventory';
import { defOf, type Item } from '../actors/items/item';
import { FightScreen } from './fight';
import { ShootScreen } from './shoot';
import { VoyageScreen } from './voyage';
import { BattleScreen } from './battle';
import { FamilyScreen } from './family';
import { HeirScreen } from './heir';
import { VillageScreen } from './village';
import { WarbandScreen } from './warband';
import { MercyScreen } from './mercy';
import { HomesteadScreen } from './homestead';
import { foeId, type Foe } from '../game/combat/foes';
import type { Resident } from '../world/population';
import DeathView from './views/DeathView.vue';
import { Body } from '../actors/components';
import type { Dead } from '../game/save';
import { PlaySession, type PlayOptions } from '../game/session';
import type { ContentOptions } from '../game/content';
import type { Law } from '../world/law';
import { CourtScreen } from './court';
import type { Conscience } from '../game/wanderer/conscience';

export type { PlayOptions };

export class PlayScreen extends Screen {
  readonly view = PlayView;
  /** The game being played. */
  readonly session: PlaySession;
  /** Set by the view: its key handler. */
  onKey: (e: KeyboardEvent) => boolean = () => false;
  /** Whether the view takes every key now (set by the view: the travel map's list of places open). */
  captures: () => boolean = () => false;
  private offChunk: () => void = () => {};

  constructor(readonly app: GameApp, readonly o: PlayOptions) {
    super();
    const w = app.worker;
    this.session = new PlaySession(
      { bus: app.bus, requestChunk: (cx, cy) => w.requestChunk(cx, cy), climate: w.climate, requestRoute: w.requestRoute, requestPeople: w.requestPeople, requestAnimals: w.requestAnimals, requestRooms: w.requestRooms, flora: w.flora, endless: w.endless, deepAtlas: w.deepAtlas, deepWay: w.deepWay, deepWhere: w.deepWhere, deepLanding: w.deepLanding, game: w.game, towns: w.towns, markets: w.markets, seaRoute: w.seaRoute, riverLanes: w.riverLanes, faith: w.faith, faithOfLand: w.faithOfLand, hazards: w.hazards, realms: w.realms, trade: w.trade, harvests: w.harvests, request: w.request, ties: w.ties, names: (c, s, n) => w.names(c, s, n), site: w.site, sitesNear: w.sitesNear, requestArea: w.requestArea, requestLore: w.requestLore, starts: () => app.state.starts },
      { openCity: (id, at, arrived) => this.openCity(id, at, arrived), toTitle: () => app.toTitle(), onDeath: () => this.showDeath(), raised: (story) => { if (this.active) this.manager?.push(new FateScreen(story)); }, mercy: (r) => this.showMercy(r), showCamp: () => this.showCamp(), crafting: () => this.showCrafting(), converse: (c) => this.manager?.push(new TalkScreen(this, c)), notices: (site) => this.manager?.push(new NoticesScreen(this, site)), voyage: () => this.manager?.push(new VoyageScreen(this)), battle: () => this.manager?.push(new BattleScreen(this)), warband: () => this.manager?.push(new WarbandScreen(this)), family: () => this.manager?.push(new FamilyScreen(this)), heir: () => this.manager?.push(new HeirScreen(this)), village: (id) => { const h = this.session.homesteads.list.find((x) => x.id === id); if (h) this.manager?.push(new VillageScreen(this, h)); }, prayer: () => this.showPrayer(), lookAt: (x, y) => void this.inspect([x, y]), fight: (foe) => this.showFight(foe), attacked: (why) => this.underAttack(why), court: () => this.showCourt(), homestead: (x, y, what) => { if (this.active) this.manager?.push(new HomesteadScreen(this, x, y, what)); } },
      o,
    );
  }

  /** A window that takes a click on the map as its choice (the cast window's place), if one is open: whether it took it. */
  mapPick: ((x: number, y: number) => boolean) | null = null;

  get player(): Actor | null {
    return this.session.player;
  }

  enter(): void {
    this.offChunk = this.app.bus.on('world.chunk', (c) => this.session.onChunk(c));
    this.session.start();
    // For poking at in the browser console while developing.
    if (import.meta.env.DEV) {
      const s = this.session;
      Object.assign(window, { __play: this, __session: s, __game: s.game, __travel: s.travel, __practice: s.practice });
    }
  }

  leave(): void {
    this.offChunk();
    this.session.dispose();
  }

  resume(): void {
    this.session.redraw();
  }

  key(e: KeyboardEvent): boolean {
    // Dead: nothing more can be done but look, and go back to the title.
    if (this.session.state.dead) {
      if (e.code === 'Escape' || e.code === 'Enter') this.showDeath();
      return true;
    }
    // A view taking every key (the travel map's list of places, being typed in).
    if (this.captures()) return this.onKey(e);
    // The beast has the wanderer (Stage L1: lycanthropy): it acts on its own; only looking keys are heeded.
    if (this.session.magic.lycan.frenzied() && !(e.key === '?' || e.key === '@' || e.code === 'Escape' || (e.code === 'KeyQ' && e.shiftKey) || ((e.ctrlKey || e.metaKey) && e.code === 'KeyS'))) {
      this.session.magic.lycan.refuse();
      return true;
    }
    // In a beast's form (game/magic/shapes.ts): no hands and no speech; Shift+A changes back.
    if (this.session.shapes.form() && this.session.hud.mode === 'play' && !e.ctrlKey && !e.metaKey) {
      if (e.code === 'KeyA' && e.shiftKey) {
        this.session.shapes.changeBack();
        this.session.redraw();
        return true;
      }
      const shifted = ['KeyW', 'KeyC', 'KeyM', 'KeyI', 'KeyG', 'KeyE', 'KeyV'], plain = ['Comma', 'KeyR', 'KeyM', 'KeyF', 'KeyI', 'KeyG', 'KeyA', 'KeyE', 'KeyO', 'KeyC', 'KeyV', 'Semicolon', 'Enter', 'NumpadEnter'];
      if ((e.shiftKey ? shifted : plain).includes(e.code)) {
        this.say(this.session.shapes.handsWhy() ?? '');
        return true;
      }
    }
    // Trying things out (game/testing.ts).
    if (e.code === 'F8' && this.player && !this.session.state.dead) {
      this.manager?.push(new TestingScreen(this));
      return true;
    }
    if (e.key === '?') {
      this.showKeys();
      return true;
    }
    if (e.key === '@' && this.player) {
      this.showSheet();
      return true;
    }
    if (e.code === 'KeyZ' && e.shiftKey && this.player) {
      this.showSleep();
      return true;
    }
    if (e.code === 'KeyQ' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.player) {
      this.manager?.push(new JournalScreen(this));
      return true;
    }
    if (e.code === 'KeyW' && e.shiftKey && this.player) {
      this.session.readSky();
      return true;
    }
    if (e.code === 'KeyC' && e.shiftKey && this.player) {
      this.showCamp();
      return true;
    }
    // Shooting and throwing (combat.md, stage 3).
    if (e.code === 'KeyR' && !e.shiftKey && !e.ctrlKey && !e.metaKey && this.player && this.session.state.mode === 'local') {
      this.showShoot();
      return true;
    }
    // Gathering stones and sticks.
    if (e.code === 'KeyM' && !e.shiftKey && !e.ctrlKey && !e.metaKey && this.player && this.session.state.mode === 'local') {
      background(this.session.gather().then(() => this.session.redraw()), 'gathering');
      return true;
    }
    // The fight menu (combat.md, stage 2): a blow at a beast in reach, with its aim, blow and stance.
    if (e.code === 'KeyF' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.player && this.session.state.mode === 'local') {
      this.showFight();
      return true;
    }
    // A light: a lantern, torch or candle lit from the pack, or the one held put out.
    if (e.code === 'KeyF' && !e.shiftKey && !e.ctrlKey && !e.metaKey && this.player && this.session.state.mode === 'local') {
      this.session.toggleLight();
      return true;
    }
    // Magic (docs/design/magic.md): the cast window (Shift+A, "arcana").
    if (e.code === 'KeyA' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.player && this.session.state.mode === 'local') {
      this.showCast();
      return true;
    }
    // Prayer (docs/design/religion.md): the prayer window (Shift+P).
    if (e.code === 'KeyP' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.player) {
      this.showPrayer();
      return true;
    }
    // Crafting (docs/design/crafting.md): what can be made from what is at hand.
    // (Shift+M, "make": K moves north with the h j k l keys.)
    if (e.code === 'KeyM' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.player && this.session.state.mode === 'local') {
      this.showCrafting();
      return true;
    }
    // Shift+D: draw a weapon, or put away what is drawn (game/law/arms-drawn.ts).
    if (e.code === 'KeyD' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.player && this.session.state.mode === 'local') {
      this.session.armsDrawn.toggle();
      return true;
    }
    if (e.code === 'KeyD' && !e.shiftKey && !e.ctrlKey && !e.metaKey && this.player) {
      this.showHealth();
      return true;
    }
    // Looking a person over: the one under the look cursor, or the nearest in sight.
    if (e.code === 'KeyI' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.session.state.mode === 'local') {
      this.inspect(this.session.hud.mode === 'look' ? this.session.game.cursor ?? undefined : undefined);
      return true;
    }
    // Shift+X: read what is written near (a notice board, a signpost, the sign over a door).
    if (e.code === 'KeyX' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.player && this.session.state.mode === 'local') {
      this.session.readNear();
      this.session.redraw();
      return true;
    }
    // The party (docs/design/party.md): Shift+O.
    if (e.code === 'KeyO' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.player) {
      this.showParty();
      return true;
    }
    // A company of soldiers, and an army (docs/design/armies.md, A6): Shift+J.
    if (e.code === 'KeyJ' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.player && !this.session.state.dead) {
      this.manager?.push(new WarbandScreen(this));
      return true;
    }
    // One's own ships (docs/design/water.md, W6c): Shift+B.
    if (e.code === 'KeyB' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.player && !this.session.state.dead) {
      this.manager?.push(new ShipScreen(this));
      return true;
    }
    // Up into the saddle, or down; and in it, a gallop where one on foot would sneak (game/travel/riding.ts).
    if (e.code === 'KeyT' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.player && this.session.state.mode === 'local') {
      this.session.riding.toggle();
      this.session.redraw();
      return true;
    }
    if (e.code === 'KeyS' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.player && this.session.state.mode === 'local' && this.session.riding.on) {
      this.session.riding.gallop();
      this.session.redraw();
      return true;
    }
    if (e.code === 'KeyG' && e.shiftKey && !e.ctrlKey && !e.metaKey && this.player) {
      this.showGroom();
      return true;
    }
    if ((e.code === 'KeyI' || (e.code === 'KeyG' && this.session.state.mode === 'local')) && !e.ctrlKey && !e.metaKey && this.player) {
      this.showInventory();
      return true;
    }
    return this.onKey(e);
  }

  now(): number {
    return this.session.now();
  }

  /**
   * The scene of the place the wanderer stands in, on foot (backlog I8; from play, 29 November
   * 2026): an inn's meals and rooms, a tavern's drink, a shop's goods, a temple's prayer, as the
   * city view offers them, but here, without leaving the map; villages too. Returns whether there
   * was a place to open.
   */
  openPlaceScene(): boolean {
    const s = this.session, h = s.game.hud.here, site = s.hereSite();
    const p = h && site ? s.vice.places(site).find((x) => x.id === h.id) : undefined;
    if (!p || !site || s.state.mode !== 'local' || s.belowGround()) return false;
    const scene = new PlaceScene({ play: this, site, push: (x) => this.manager?.push(x) }, p);
    this.manager?.push(new SceneScreen(scene, () => s.redraw()));
    return true;
  }
  advance(seconds: number): void {
    this.session.advance(seconds);
  }
  say(text: string): void {
    this.session.say(text);
  }
  toLocalAt(lon: number, lat: number, z?: number): void {
    this.session.toLocalAt(lon, lat, z);
  }
  toTravelAt(lon: number, lat: number): void {
    this.session.toTravelAt(lon, lat);
  }

  /**
   * Opens a town's or city's city view, with the party at the place nearest `at` (or where it
   * stands); on arriving, with the account of the place (docs/backlog.md, I2).
   */
  async openCity(siteId: string, at?: { lon: number; lat: number }, arrived = false): Promise<void> {
    // (Not from the cells: the town's view would walk them out of it.)
    const held = this.session.heldWhy();
    if (held) {
      this.say(held);
      return;
    }
    if (this.session.cataclysm.fallen(siteId)) {
      this.say('There is nobody here to ask the way of. Whatever is in this town now, you will have to meet it on foot.');
      return;
    }
    const where = at ?? (() => {
      const p = this.session.party();
      return { lon: p[0], lat: p[1] };
    })();
    const r = await this.session.askSite(siteId, where);
    if (!r.site || !r.site.places.length) {
      this.say('There is nothing here to see from afar; walk in instead.');
      return;
    }
    if (this.active) this.manager?.push(new CityScreen(this, this.session.vice.view(r.site), where ?? { lon: r.site.lon, lat: r.site.lat }, arrived));
  }

  /** The arrest and the court (screens/court.ts): every other window closed first, so that it is seen. */
  showCourt(): void {
    const m = this.manager;
    if (!m) return;
    while (m.top && m.top !== this && !m.top.docked) m.pop();
    m.push(new CourtScreen(this));
  }

  /**
   * Set upon while a window is open (an inn's menu, the town's view, the inventory): every window
   * over the map is closed, so the wanderer can answer it, and they are told (from play, 13 December
   * 2026).
   */
  underAttack(why: string): void {
    const m = this.manager;
    if (!m || this.session.state.dead) return;
    let closed = false;
    // (The windows of a fight itself, the fight menu, aiming and casting, stay.)
    while (m.top && m.top !== this && !m.top.docked && !(m.top instanceof FightScreen)) {
      m.pop();
      closed = true;
    }
    if (closed) this.say(`${why} You look up from what you were about.`);
  }

  showSleep(): void {
    // In the cells, resting is waiting out the time (screens/court.ts, the cell's dialog).
    if (this.session.prison.active) return this.showCourt();
    if (this.player) this.manager?.push(new SleepScreen(this, this.player));
  }

  showCamp(): void {
    if (this.session.deck.on) {
      this.session.say('Not on a ship: they would throw you over the side, and your fire after you.');
      this.session.redraw();
      return;
    }
    if (this.player) this.manager?.push(new CampScreen(this, this.player));
  }

  showParty(): void {
    if (this.player && !this.session.state.dead) this.manager?.push(new PartyScreen(this));
  }

  showInventory(): void {
    if (this.player) this.manager?.push(new InventoryScreen(this, this.player));
  }

  /** The cast window (Shift+A; docs/design/magic.md), at a foe first if one is given. */
  /** A map, opened (screens/chart.ts). */
  showChart(it: Item): void {
    this.manager?.push(new ChartScreen(this, it));
  }

  showCast(foe: Foe | null = null): void {
    if (this.player && !this.session.state.dead && this.session.state.mode === 'local') this.manager?.push(new CastScreen(this, foe));
  }

  /** The prayer window (Shift+P; docs/design/religion.md): at a temple of the faith if one is named. */
  showPrayer(temple: string | null = null): void {
    if (this.player && !this.session.state.dead) this.manager?.push(new PrayerScreen(this, temple));
  }

  /** The spellcrafting window (docs/design/magic.md). */
  showSpellcraft(): void {
    if (this.player && !this.session.state.dead) this.manager?.push(new SpellcraftScreen(this));
  }

  /** The imbuing window (docs/design/magic.md, Stage M3). */
  showImbue(): void {
    if (this.player && !this.session.state.dead) this.manager?.push(new ImbueScreen(this));
  }

  /** The brewing window (docs/design/alchemy.md, Stage A2): from the mortar, or an alchemist's bench hired. */
  showBrewing(): void {
    if (this.player && !this.session.state.dead && !this.session.shapes.form()) this.manager?.push(new BrewingScreen(this));
  }

  /** The crafting window (Shift+M; docs/design/crafting.md). */
  showCrafting(): void {
    if (this.player && !this.session.state.dead) this.manager?.push(new CraftingScreen(this, this.player));
  }

  showMercy(r: Resident): void {
    if (this.active) this.manager?.push(new MercyScreen(this, r));
  }

  showShoot(): void {
    const s = this.session;
    const targets = s.fights.shootable(Math.max(4, ...s.fights.missiles().map((m) => m.max)));
    if (!targets.length || targets.every((t) => s.fights.own(t))) {
      s.say(targets.length ? 'There is nobody in sight to shoot at but your own people.' : 'There is no beast in sight to shoot at.');
      return;
    }
    this.manager?.push(new ShootScreen(this, targets));
  }

  /** The fight screen: the foes in reach, `first` first if it is among them (the skill menu's choice). */
  showFight(first?: Foe): void {
    const s = this.session;
    // The reach of what is held, or of the best weapon carried (drawn when the blow is struck).
    const inv = this.player?.get(Inventory);
    const reach = Math.max(1, ...(s.fights.arms()?.blows.map((b) => b.reach) ?? [1]), ...(inv?.d.items.map((i) => defOf(i).melee?.reach ?? 1) ?? [1]));
    const targets = s.fights.inReach(reach);
    if (first) {
      const i = targets.findIndex((t) => foeId(t) === foeId(first));
      if (i > 0) targets.unshift(...targets.splice(i, 1));
    }
    // Nobody but the wanderer's own (and none of them asked for by name): there is nothing to strike.
    if (!first && targets.length && targets.every((t) => s.fights.own(t))) {
      s.say(`There is nobody to strike here but ${targets.length > 1 ? 'your own people' : s.fights.foeName(targets[0])}. (Right-click on one, if you mean it.)`);
      return;
    }
    if (!targets.length) {
      s.say(reach > 1 ? 'There is no beast within reach of your weapon.' : 'There is no beast beside you to strike.');
      return;
    }
    this.manager?.push(new FightScreen(this, targets));
  }

  showHealth(): void {
    if (this.player) this.manager?.push(new HealthScreen(this, this.player));
  }

  /** Grooming: by the wanderer's own hand, or (in town) a barber's. */
  showGroom(barber = false): void {
    if (this.player) this.manager?.push(new GroomScreen(this, this.player, barber));
  }

  showPerson(card: PersonCard): void {
    this.manager?.push(new PersonScreen(card));
  }

  /**
   * Looks a person over (game/town/person-card.ts): the one on a tile (the wanderer's own: their sheet),
   * or, with none given, the nearest in sight. Returns whether there was someone to look at.
   */
  inspect(at?: [number, number]): boolean {
    const s = this.session, g = s.game;
    if (at && at[0] === g.px && at[1] === g.py) {
      this.showSheet();
      return !!this.player;
    }
    const spot = at ?? s.talking.nearestPerson();
    const card = spot ? s.talking.inspect(spot[0], spot[1]) : null;
    if (card) this.showPerson(card);
    else if (!at) s.say('There is no one in sight to look over.');
    return !!card;
  }

  showDeath(): void {
    const d = this.session.state.dead;
    if (d && !d.carried && this.active) this.manager?.push(new DeathScreen(this, d));
  }

  showSheet(): void {
    const [lon, lat] = this.session.travel.party();
    if (this.player) this.manager?.push(new SheetScreen(this.player, this.session.conscience, () => this.app.bus.now, (card) => this.showPerson(card), () => this.session.law.places(this.session.game.time), (kind, of) => this.app.worker.requestLore(kind, of, { lon, lat }), () => [this.session.attraction.wandererWords(), this.session.marriage.words(), this.session.children.words(), this.session.kin.words(), this.session.village.title()].filter(Boolean).join(' ') || null, () => this.session.reputation.lines(), () => this.session.reputation.personas(), () => this.session.factions.lines().members));
  }

  showKeys(): void {
    this.manager?.push(new KeysScreen(this.session.state.content));
  }
}

/** The wanderer is dead (combat.md, permadeath): of what, and back to the title. */
export class DeathScreen extends Screen {
  readonly view = DeathView;
  popup = true;
  readonly place: string;
  readonly scars: string[];
  /** What became of the company (game/party/party-fate.ts). */
  readonly company: string[];
  constructor(readonly play: PlayScreen, readonly dead: Dead) {
    super();
    this.place = (play.session.hud.place || 'the wilds').replace(/^The wilds/, 'the wilds');
    this.company = play.session.company.fate.after;
    this.scars = play.player?.get(Body)?.scars ?? [];
  }
  toTitle(): void {
    this.close();
    this.play.app.toTitle();
  }

  /** One who could take it up (game/home/kin.ts). */
  get heir(): string | null {
    return this.play.session.kin.heir()?.c.given ?? null;
  }
  goOn(): void {
    const m = this.manager;
    this.close();
    m?.push(new HeirScreen(this.play, true));
  }

  /** A new character in this world, which keeps what happened in it (game/story/heritage.ts). */
  newLife(): void {
    const snap = this.play.session.snapshot();
    this.close();
    this.play.app.newLife(snap);
  }
  key(e: KeyboardEvent): boolean {
    if (e.code === 'Enter') this.toTitle();
    else if (e.code === 'Escape') this.close();
    else return true;
    return true;
  }
}

/** The keys, over the map. */
export class KeysScreen extends Screen {
  readonly view = KeysView;
  popup = true;
  /** `content`: what the game includes (game/content.ts), the session's own (reactive), changed here in play. */
  constructor(readonly content: ContentOptions | null = null) {
    super();
  }
  key(e: KeyboardEvent): boolean {
    if (e.code !== 'Escape' && e.key !== '?') return false;
    this.close();
    return true;
  }
}

/** The character sheet, over the map. */
export class SheetScreen extends Screen {
  readonly view = SheetView;
  popup = true;
  readonly state = reactive({ tab: 'life' as 'life' | 'skills' | 'gear', pick: -1 });
  /** `openPerson`: shows the card of one of the people of their life. */
  /** `places`: the settlements' regard for the wanderer, and where they are wanted (world/law.ts). */
  /** `askLore`: what the world's lore says of a realm, a faith or a land (worker/lore.ts), for the lore window. */
  /** `tastes`: the wanderer's tastes in words (game/town/attraction.ts), or null where the game leaves attraction out. */
  /** `fame`: the wanderer's reputation by place and type (game/law/reputation.ts); `personas`: each disguise's. */
  constructor(readonly actor: Actor, readonly conscience: Conscience, readonly now: () => number, readonly openPerson: (card: PersonCard) => void = () => {}, readonly places: () => ReturnType<Law['places']> = () => [], readonly askLore: (kind: LoreKind, of: string) => Promise<LoreDoc | null> = async () => null, readonly tastes: () => string | null = () => null, readonly fame: () => ReturnType<Renown['lines']> = () => [], readonly personas: () => ReturnType<Renown['personas']> = () => [], readonly memberships: () => { id: string; name: string; kind: string; secret: boolean; standing: string }[] = () => []) {
    super();
  }

  /** Opens what the wanderer knows of a language (screens/lore.ts). */
  openLanguage(culture: number, speak: number, read: number): void {
    this.manager?.push(new LanguageScreen(culture, speak, read));
  }

  /** Opens what the wanderer knows of a realm, a faith or a land. */
  openLore(kind: LoreKind, of: string, level: number): void {
    this.manager?.push(new LoreScreen(kind, of, level, () => this.askLore(kind, of)));
  }
  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape' || e.key === '@') this.close();
    else if (e.code === 'Digit1') this.state.tab = 'life';
    else if (e.code === 'Digit2') this.state.tab = 'skills';
    else if (e.code === 'Digit3') this.state.tab = 'gear';
    else if (this.state.tab === 'skills' && (e.code === 'ArrowDown' || e.code === 'ArrowUp')) {
      // The languages and knowledge, picked in turn with the arrows and opened with Enter.
      const n = this.lore().length;
      const down = e.code === 'ArrowDown';
      if (n) this.state.pick = this.state.pick < 0 ? (down ? 0 : n - 1) : (this.state.pick + (down ? 1 : n - 1)) % n;
    } else if (this.state.tab === 'skills' && e.code === 'Enter' && this.state.pick >= 0) this.lore()[this.state.pick]?.open();
    else return false;
    return true;
  }

  /** The languages and knowledge the sheet lists, in order, each with what opens it. */
  lore(): { id: string; open: () => void }[] {
    const sk = this.actor.get(Skills)?.d;
    return [
      ...Object.entries(sk?.languages ?? {}).map(([k, l]) => ({ id: `lang:${k}`, open: () => this.openLanguage(Number(k), l.speak, l.read) })),
      ...Object.values(sk?.knowledge ?? {}).map((k) => ({ id: `know:${k.kind}:${k.of}`, open: () => this.openLore(k.kind, k.of, k.level) })),
    ];
  }
}
