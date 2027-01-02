/**
 * The game as a whole: the messaging service, the screen stack, the world worker, saved games
 * and the desktop app's remembered settings, and the way from one screen to the next (the title,
 * making a world, choosing where to begin, making a character, playing).
 */
import { background, onError } from './errors';
import { reactive, shallowRef } from 'vue';
import { readSettingsQuery, type WorldSettings } from '@worldforge/core/settings';
import { DEFAULT_CONTENT, type ContentOptions } from '../game/content';
import { readWorldFile } from '@worldforge/core/export/worldfile';
import { GENERATOR_VERSION, OLDEST_GEN } from '@worldforge/core/version';
import { MessageDispatcher } from '../engine/messages';
import { ScreenManager } from '../engine/screens';
import { WorkerClient } from './worker-client';
import { loadMods, type ModReport } from './mods';
import { desktop, readJson, writeJson, type DesktopInfo } from '../desktop';
import { deleteSave, listSaves, loadSave, readSave, reviveSave, versionNote, writeSave, newGameId, type SaveFile, type SaveSummary } from '../game/save';
import type { Catalogue, StartSite, WorldSummary } from '../worker/protocol';
import type { Actor } from '../actors/actor';
import { TitleScreen, LoadScreen, SetupScreen, ProgressScreen, StartScreen } from '../screens/menus';
import { CreationScreen } from '../screens/creation';
import { PlayScreen } from '../screens/play';

interface Remembered {
  settings?: WorldSettings;
  start?: { seed: string; id: string };
}

export class GameApp {
  readonly bus = new MessageDispatcher();
  readonly screens = new ScreenManager();
  readonly worker = new WorkerClient(this.bus);

  /** What the menus show. */
  readonly state = reactive({
    settings: { seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512, density: 1 } as WorldSettings,
    /** The settings the current world was made with (the form may have changed since). */
    worldSettings: null as WorldSettings | null,
    starts: [] as StartSite[],
    /** The cities of the deep, where its peoples begin (U7): not among the land's starts. */
    deepStarts: [] as StartSite[],
    summary: null as WorldSummary | null,
    saves: [] as SaveSummary[],
    info: null as DesktopInfo | null,
    error: '',
    note: '',
    /** Where the atlas was looking, from a world file. */
    viewCentre: null as [number, number] | null,
    remembered: {} as Remembered,
    /** Mods read at start (app/mods.ts). */
    mods: null as ModReport | null,
    /** What a new game includes (game/content.ts): chosen on the new-world screen. */
    content: { ...DEFAULT_CONTENT } as ContentOptions,
  });
  /** The world's peoples and realms, once asked for (character creation). */
  private catalogueP: Promise<Catalogue> | null = null;
  /** A saved game being loaded: the world is made from its settings, then it is restored. */
  private loading = shallowRef<SaveFile | null>(null);
  /** A new life in an old game's world (game/story/heritage.ts): that game, until the new one begins. */
  private heritage: SaveFile | null = null;

  /** The game was opened from the atlas, with a world. */
  private fromAtlas = false;

  constructor() {
    // Errors that escape show on the menus (the game's log shows them while playing).
    onError((msg) => {
      if (!this.screens.stack.some((s) => s instanceof PlayScreen)) this.state.error = `Something went wrong: ${msg}`;
    });
    this.bus.on('world.error', ({ message }) => {
      this.state.error = message;
      this.loading.value = null;
      if (this.screens.top instanceof ProgressScreen) {
        if (this.state.starts.length) this.screens.switchTo(new StartScreen(this));
        else this.screens.switchTo(new SetupScreen(this));
      }
    });
    this.bus.on('world.ready', (w) => this.worldReady(w.starts, w.summary, w.deepStarts));
    if (desktop) {
      background(desktop.info().then((i) => (this.state.info = i)), 'the menus');
      background(readJson<Remembered>('settings.json', {}).then((r) => {
        this.state.remembered = r;
        // (Not over a world the atlas has sent.)
        if (r.settings && !this.fromAtlas) this.state.settings = { ...this.state.settings, ...r.settings };
      }), 'the menus');
      desktop.onMenu((what) => {
        const top = this.screens.top;
        if (what !== 'open-world' || top instanceof PlayScreen || top instanceof ProgressScreen) return;
        this.newGame();
        background(this.openWorldFile(), 'the menus');
      });
    }
  }

  start(): void {
    this.fromAtlas = typeof location !== 'undefined' && readSettingsQuery(this.state.settings, location.search);
    background(this.refreshSaves(), 'the menus');
    this.screens.start();
    // Mods first (they are local files, and quick): saves and characters may use their items.
    background(loadMods()
      .catch((e: Error): ModReport => ({ loaded: [], errors: [`The mods could not be read: ${e.message}`] }))
      .then((r) => {
        this.state.mods = r;
        if (this.fromAtlas) this.atlasWorld();
        else this.screens.switchTo(new TitleScreen(this));
      }), 'the menus');
  }

  async refreshSaves(): Promise<void> {
    this.state.saves = await listSaves();
  }

  // ---- The title and menus -------------------------------------------------------------------

  toTitle(): void {
    this.state.error = '';
    background(this.refreshSaves(), 'the menus');
    this.screens.switchTo(new TitleScreen(this));
  }

  newGame(): void {
    this.heritage = null;
    this.state.error = '';
    this.state.note = '';
    this.state.viewCentre = null;
    this.screens.switchTo(new SetupScreen(this));
  }

  /** A world sent by the atlas ("Walk this world"), in the address as the atlas writes its own: `?seed=...#zoom/lat/lon`. */
  private atlasWorld(): void {
    const [, lat, lon] = location.hash.slice(1).split('/').map(Number);
    this.newGame();
    if (Number.isFinite(lat) && Number.isFinite(lon)) this.state.viewCentre = [lon, lat];
    this.state.note = 'The world you had open in the atlas. You will begin near where you were looking.';
    // Taken up: opening the page again comes to the title.
    try {
      history.replaceState(null, '', location.pathname);
    } catch {
      // An embedded page may not change its address; the world is taken up all the same.
    }
  }

  showSaves(): void {
    this.screens.push(new LoadScreen(this));
  }

  quit(): void {
    if (desktop) background(desktop.quit(), 'the menus');
  }

  // ---- Making a world ------------------------------------------------------------------------

  /** A new world, from the settings on the setup screen: made by the latest generator, whatever a game played before was made by. */
  newWorld(): void {
    delete this.state.settings.gen;
    this.makeWorld();
  }

  makeWorld(): void {
    const s = this.state;
    if (desktop) {
      s.remembered = { ...s.remembered, settings: { ...s.settings } };
      background(writeJson('settings.json', s.remembered), 'the menus');
    }
    s.error = '';
    s.worldSettings = { ...s.settings };
    this.catalogueP = null;
    this.screens.switchTo(new ProgressScreen(this, 'Starting'));
    this.worker.makeWorld(s.settings);
  }

  async openWorldFile(): Promise<void> {
    try {
      const f = await desktop!.openWorldFile();
      if (f) this.useWorldText(f.text);
    } catch (err) {
      this.state.error = err instanceof Error ? err.message : String(err);
    }
  }

  useWorldText(text: string): void {
    const st = this.state;
    st.error = '';
    try {
      const s = { ...st.settings };
      const r = readWorldFile(text, s);
      st.settings = s;
      st.viewCentre = r.view?.center ?? null;
      st.note = r.generator < OLDEST_GEN || r.generator > GENERATOR_VERSION ? `This file was saved by generator version ${r.generator}; this game makes version ${GENERATOR_VERSION}, so the world may differ slightly.` : '';
      this.makeWorld();
    } catch (err) {
      st.error = err instanceof Error ? err.message : String(err);
    }
  }

  private worldReady(starts: StartSite[], summary: WorldSummary, deepStarts: StartSite[] = []): void {
    const st = this.state;
    st.starts = starts;
    st.deepStarts = deepStarts;
    st.summary = summary;
    const ld = this.loading.value;
    if (ld) {
      // Carrying on a saved game: straight back to where it began.
      if (![...starts, ...deepStarts].some((s) => s.id === ld.start.siteId)) {
        st.error = `The saved game began in ${ld.start.siteName}, which this world no longer has.`;
        this.loading.value = null;
        this.toTitle();
        return;
      }
      this.launch(ld.start.siteId, `Returning to ${ld.place}`, null, ld);
      return;
    }
    this.screens.switchTo(new StartScreen(this));
  }

  /** The start site the world view should choose first. */
  firstChoice(): string {
    const st = this.state;
    const vc = st.viewCentre;
    const near = vc ? [...st.starts].sort((a, b) => Math.hypot(a.lon - vc[0], a.lat - vc[1]) - Math.hypot(b.lon - vc[0], b.lat - vc[1]))[0] : st.starts[0];
    const last = st.remembered.start;
    const again = !vc && last && last.seed === st.settings.seed ? st.starts.find((s) => s.id === last.id) : undefined;
    return (again ?? near)?.id ?? '';
  }

  // ---- Character creation and the start of a game --------------------------------------------

  /** What character creation needs of the world (asked for once per world). */
  catalogue(): Promise<Catalogue> {
    this.catalogueP ??= this.worker.catalogue();
    return this.catalogueP;
  }

  createCharacter(siteId: string): void {
    const st = this.state;
    if (desktop) {
      st.remembered = { ...st.remembered, start: { seed: st.settings.seed, id: siteId } };
      background(writeJson('settings.json', st.remembered), 'the menus');
    }
    this.screens.push(new CreationScreen(this, siteId));
  }

  /** Starts a game: the home town is laid out, then play begins with this character. */
  beginGame(character: Actor, homeId: string): void {
    const site = [...this.state.starts, ...this.state.deepStarts].find((s) => s.id === homeId);
    // A new life in an old world: laid out in its frame, set down at the new home.
    const h = this.heritage;
    if (h) return this.launch(h.start.siteId, `Laying out ${site?.name ?? 'the town'}`, character, null, homeId, h);
    this.launch(homeId, `Laying out ${site?.name ?? 'the town'}`, character, null);
  }

  /**
   * A new life in the world of a game whose wanderer has died (game/story/heritage.ts): the same world
   * (made again if another is loaded), a start chosen and a character made, and what happened in
   * it kept.
   */
  newLife(dead: SaveFile): void {
    this.heritage = dead;
    this.loading.value = null;
    this.state.error = '';
    this.state.note = `A new life in the world of ${dead.title.replace(/, world .*$/, '')}: choose where they begin.`;
    const same = this.state.worldSettings && JSON.stringify(this.state.worldSettings) === JSON.stringify({ ...this.state.worldSettings, ...dead.settings });
    this.state.settings = { ...this.state.settings, ...dead.settings };
    if (same && this.state.starts.length) this.screens.switchTo(new StartScreen(this));
    else this.makeWorld();
  }

  /** A new life from a dead wanderer's saved game in the list. */
  async newLifeFrom(id: string): Promise<void> {
    const s = await loadSave(id);
    if (s?.dead) this.newLife(s);
  }

  private launch(siteId: string, stage: string, character: Actor | null, restore: SaveFile | null, home?: string, heritage?: SaveFile): void {
    this.screens.switchTo(new ProgressScreen(this, stage, 0.5));
    this.bus.once('world.started', (m) => {
      this.loading.value = null;
      this.heritage = null;
      // A game laid out in another's frame (a new life in an old world): its home, and the frame's start.
      const homeSite = m.home ?? (restore?.home ? [...this.state.starts, ...this.state.deepStarts].find((s) => s.id === restore.home!.siteId) : undefined);
      const play = new PlayScreen(this, {
        site: homeSite ?? m.site, tile: m.tile, sites: m.sites, gameId: restore?.id ?? newGameId(),
        settings: { ...(this.state.worldSettings ?? this.state.settings) }, restore, character,
        content: { ...this.state.content },
        ...(homeSite ? { frame: m.site } : {}),
        ...(heritage ? { heritage } : {}),
      });
      this.screens.switchTo(play);
    });
    this.worker.start(siteId, home);
  }

  // ---- Saved games ---------------------------------------------------------------------------

  /**
   * Carries on a saved game. A dead wanderer's game cannot be carried on (combat.md, permadeath),
   * unless `revive`: the developer's escape (game/save.ts, `reviveSave`).
   */
  async continueGame(id: string, revive = false): Promise<void> {
    this.state.error = '';
    try {
      const s = await loadSave(id);
      if (!s) throw new Error('That saved game could not be read.');
      if (s.dead) {
        if (!revive) throw new Error(`${s.dead.name} is dead; that game is over.`);
        reviveSave(s);
      }
      this.startFromSave(s);
    } catch (err) {
      this.state.error = err instanceof Error ? err.message : String(err);
    }
  }

  startFromSave(s: SaveFile): void {
    this.loading.value = s;
    this.state.settings = { ...this.state.settings, ...s.settings };
    this.state.viewCentre = null;
    this.state.note = versionNote(s);
    this.makeWorld();
  }

  /** A game taken up by the wanderer's heir (game/story/heirs.ts): it takes the place of the old one in the list. */
  async takeUp(s: SaveFile): Promise<void> {
    await writeSave(s);
    this.startFromSave(s);
  }

  async importSave(text: string): Promise<void> {
    this.state.error = '';
    try {
      const s = readSave(text);
      await writeSave(s);
      await this.refreshSaves();
      // A dead wanderer's game is listed, not carried on.
      if (s.dead) this.state.error = `${s.dead.name} is dead; that game is over.`;
      else this.startFromSave(s);
    } catch (err) {
      this.state.error = err instanceof Error ? err.message : String(err);
    }
  }

  async removeSave(s: SaveSummary): Promise<void> {
    if (!window.confirm(`Delete the saved game "${s.place}" (${s.title})? This cannot be undone.`)) return;
    await deleteSave(s.id);
    await this.refreshSaves();
  }
}
