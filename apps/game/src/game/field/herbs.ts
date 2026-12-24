/**
 * Herbs in the wild (docs/design/fieldcraft.md, Stage 7): the herb patches the worker lays from
 * the region's field guide (core local/chunk.ts, `plants`), noticed, recognised and gathered; a
 * deep search of the greenery about for a plant by luck; and an hour's search from the travel map.
 *
 * - **Noticing:** a patch within three tiles in sight may be noticed (Herbalism, harder for the rarer
 *   plants, easier close by), a try a patch an hour. Until then it is only the greenery it grows in.
 *   Once noticed it shows (a clump of herbs, a shrub, a cluster of fungi, water plants) and is
 *   **recognised** by name at Herbalism 15, or once the plant has been handled before.
 * - **Gathering** (the skill menu): ten minutes and a roll of Herbalism, one to four handfuls of the
 *   plant (fresh: alchemy.md, Stage A1). The patch is then cut back until the plant's season comes
 *   round again (a season later if it is in season then, else the next year); out of season it
 *   stands bare, and tells when it is gathered.
 * - **Searching** (the skill menu, on greenery: grass, flowers, ferns, a bush, a tree): twenty
 *   minutes. A hidden patch near by is found; else, by luck (Herbalism, hard), a handful of a plant of
 *   the region in season of the kind that grows there. A place is searched once a season.
 * - **From the travel map** (Herbs, an hour): the plants of the region in season, as at a camp.
 *
 * Proposed numbers, to tune in play.
 */
import { GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import type { ChunkPlant } from '@worldforge/core/local/chunk';
import { PLANTS, type PlantKind } from '@worldforge/core/nature/flora';
import { chanceFor, check, DC, type Grade } from '../../actors/checks';
import { Skills } from '../../actors/components/index';
import { itemName, makeItem, type Item } from '../../actors/items/item';
import { plantIngredientId } from '../../rules/alchemy';
import type { ChunkData, LocalPlant } from '../../worker/protocol';
import { inSeason } from '../alchemy/alchemy';
import type { TileAction } from './fieldcraft';
import { FieldWork } from './fieldwork';
import { cap } from '../../util';

/** What is kept in the save: the patches noticed or picked ([x,y], noticed, picked at, picked in season), the places searched, the plants handled. */
export interface HerbsData {
  p: [string, 0 | 1, number?, string?][];
  s: [string, string][];
  h: string[];
}

/** How hard a patch is to notice, by how its plant is found in the region (a step or less away: 10 easier). */
export const NOTICE_DC: Record<ChunkPlant['found'], number> = { everywhere: 15, common: 25, 'in places': 40, rare: 55 };
/** Tiles about the wanderer within which patches may be noticed; seconds between tries at one patch. */
const NOTICE_R = 3, NOTICE_EVERY = 3600;
/** Herbalism at which a plant is known by sight. */
export const RECOGNISE_AT = 15;
/** Minutes to gather a patch, and to search a place; handfuls gathered by the roll. */
const GATHER_MIN = 10, SEARCH_MIN = 20;
const GATHERED: Record<Grade, number> = { fine: 4, success: 3, near: 2, fail: 1, fumble: 0 };
/** Days after which a patch picked in a season comes again in that season (the next year). */
const YEAR_DAYS = 200;
/** Tiles of a place searched together (a place searched is this square). */
const SEARCH_CELL = 5;
/** How often each plant is come on in a search, by how it is found in the region. */
const FOUND_W: Record<LocalPlant['found'], number> = { everywhere: 6, common: 4, 'in places': 1.5, rare: 0.4 };

/** The tile a noticed patch shows, by its plant's kind. */
const PATCH_TILE: Record<PlantKind, string> = { herb: 'herb_patch', grass: 'herb_patch', shrub: 'shrub_patch', vine: 'shrub_patch', fungus: 'fungus_patch', 'water plant': 'water_patch', tree: 'shrub_patch' };
/** How a patch of each kind is said ("a clump of yarrow", "a stand of foxglove"), and of a plant not known. */
const PATCH_OF: Record<PlantKind, string> = { herb: 'a clump of', grass: 'a stand of', shrub: 'a stand of', vine: 'a tangle of', fungus: 'a cluster of', 'water plant': 'a bed of', tree: 'a stand of' };
const UNKNOWN: Record<PlantKind, string> = { herb: 'a herb you do not know', grass: 'a grass you do not know', shrub: 'a shrub you do not know', vine: 'a vine you do not know', fungus: 'fungi you do not know', 'water plant': 'a water plant you do not know', tree: 'a sapling you do not know' };

/** What may be searched for herbs: the greenery of the land, and the kinds of plant found in it. */
const SEARCH_OBJECTS: Record<string, PlantKind[]> = {
  flowers: ['herb', 'grass'], tall_grass: ['grass', 'herb'], ferns: ['herb', 'fungus', 'vine'], bush: ['shrub', 'vine'], scrub: ['shrub', 'herb'],
  reeds: ['water plant'], mushrooms: ['fungus'], tree_broadleaf: ['tree', 'fungus', 'vine'], tree_conifer: ['tree', 'fungus'], tree_birch: ['tree', 'fungus'],
  tree_jungle: ['tree', 'vine', 'fungus'], tree_palm: ['tree'], tree_mangrove: ['tree', 'water plant'],
};
const SEARCH_GROUND: Record<string, PlantKind[]> = {
  grass: ['herb', 'grass'], grass_lush: ['herb', 'grass'], grass_dry: ['grass', 'herb'], tundra: ['herb', 'grass'], forest_floor: ['fungus', 'herb'],
  needle_floor: ['fungus', 'herb'], moss: ['fungus', 'herb'], jungle_floor: ['fungus', 'vine', 'herb'], marsh: ['water plant'], mud: ['water plant'],
};

/** A patch's state, kept: noticed, and when (and in which season) last picked. */
interface PatchRec {
  noticed: boolean;
  at?: number;
  season?: string;
}

export class Herbs extends FieldWork {
  /** The ids this module does. */
  static readonly IDS = new Set(['herbs:gather', 'herbs:search']);
  private recs = new Map<string, PatchRec>();
  /** The places searched (by their square), and the season (and year) they were searched in. */
  private searched = new Map<string, string>();
  /** The plants the wanderer has handled (gathered or been told of by a search): known by sight. */
  private handled = new Set<string>();
  private tried = new Map<string, number>();
  private index = new WeakMap<ChunkData, Map<number, ChunkPlant>>();
  private sweptAt = -Infinity;

  // ---- Where the patches are ----------------------------------------------------------------------

  /** The patch on a tile of the land, if there is one. */
  patchAt(x: number, y: number): ChunkPlant | null {
    const at = this.g.map.cellOf(x, y);
    if (!at || !at[0].plants?.length) return null;
    let m = this.index.get(at[0]);
    if (!m) {
      m = new Map(at[0].plants.map((p) => [p.k, p]));
      this.index.set(at[0], m);
    }
    return m.get(at[1]) ?? null;
  }

  /** The season, as plants feel it (deep snow is winter). */
  season(): string {
    return this.s.sky.snowCm >= 10 ? 'winter' : this.s.sky.season;
  }

  /** The field guide's word on when a plant is gathered (none: any time but winter). */
  private seasonOf(name: string): string | undefined {
    return PLANTS.find((p) => p.name === name)?.season;
  }

  /** Whether a patch can be gathered now: its plant in season, and not picked over this season. */
  ready(x: number, y: number, p: ChunkPlant): boolean {
    const season = this.season();
    if (!inSeason({ kind: p.kind, season: this.seasonOf(p.name) }, season)) return false;
    const r = this.recs.get(`${x},${y}`);
    return !r?.at || r.season !== season || this.g.time - r.at > YEAR_DAYS * 86400;
  }

  /** Whether a patch has been noticed. */
  noticed(x: number, y: number): boolean {
    return !!this.recs.get(`${x},${y}`)?.noticed;
  }

  /** Whether the wanderer knows a plant by sight. */
  recognises(name: string): boolean {
    return (this.s.player?.get(Skills)?.effective('herbalism') ?? 0) >= RECOGNISE_AT || this.handled.has(name);
  }

  /** A patch in words ("a clump of yarrow", "a herb you do not know"). */
  private patchName(p: ChunkPlant): string {
    return this.recognises(p.name) ? `${PATCH_OF[p.kind]} ${p.name}` : UNKNOWN[p.kind];
  }

  /** A noticed patch as the look tells it (none: no noticed patch there). */
  words(x: number, y: number): string | null {
    if (this.g.z !== null) return null;
    const p = this.patchAt(x, y);
    if (!p || !this.noticed(x, y)) return null;
    return `${this.patchName(p)}, ${this.stateWords(x, y, p)}`;
  }

  /** Why a patch cannot be gathered now, in words, or how it stands. */
  private stateWords(x: number, y: number, p: ChunkPlant): string {
    if (this.ready(x, y, p)) return 'ready to gather';
    const season = this.season(), when = this.seasonOf(p.name);
    if (!inSeason({ kind: p.kind, season: when }, season)) return `out of season (it is gathered ${when ? `in ${when}` : 'in any season but winter'})`;
    return 'picked over: it will come again in its season';
  }

  /** Shows a noticed patch as it stands: in leaf and flower, or cut back. */
  private show(x: number, y: number, p: ChunkPlant): void {
    this.g.map.setObjectAt(x, y, null, objectId(this.ready(x, y, p) ? PATCH_TILE[p.kind] : 'patch_bare')!);
  }

  /** A patch renewed by magic (Stage M14: Green Growth): ready again, whatever was picked. Returns whether one was there to renew. */
  renew(x: number, y: number): boolean {
    const p = this.patchAt(x, y), r = this.recs.get(`${x},${y}`);
    if (!p || !r?.at) return false;
    delete r.at;
    delete r.season;
    if (r.noticed) this.show(x, y, p);
    return true;
  }

  /** A patch withered by magic (Stage M15: Great Withering): cut back as if picked now. Returns whether there was one. */
  wither(x: number, y: number): boolean {
    const p = this.patchAt(x, y);
    if (!p) return false;
    const r = this.recs.get(`${x},${y}`);
    this.recs.set(`${x},${y}`, { noticed: !!r?.noticed, at: this.g.time, season: this.season() });
    if (r?.noticed) this.show(x, y, p);
    return true;
  }

  /** Notices a patch: kept, shown, and told. */
  notice(x: number, y: number, p: ChunkPlant, how = 'You notice'): void {
    const k = `${x},${y}`, r = this.recs.get(k) ?? { noticed: false };
    r.noticed = true;
    this.recs.set(k, r);
    this.show(x, y, p);
    this.s.say(`${how} ${this.patchName(p)}${this.ready(x, y, p) ? '' : `, ${this.stateWords(x, y, p)}`}.`);
  }

  // ---- Each turn ---------------------------------------------------------------------------------

  /** Each turn on the land: patches near by in sight may be noticed; those noticed are shown as they stand (an hour at a time). */
  run(): void {
    const g = this.g, a = this.s.player;
    if (!a || this.s.state.mode !== 'local' || g.z !== null || this.s.state.dead) return;
    const now = g.time;
    for (let dy = -NOTICE_R; dy <= NOTICE_R; dy++) for (let dx = -NOTICE_R; dx <= NOTICE_R; dx++) {
      const x = g.px + dx, y = g.py + dy, p = this.patchAt(x, y);
      if (!p || this.noticed(x, y) || !g.isVisible(x, y)) continue;
      const k = `${x},${y}`;
      if (now - (this.tried.get(k) ?? -Infinity) < NOTICE_EVERY) continue;
      this.tried.set(k, now);
      const close = Math.max(Math.abs(dx), Math.abs(dy)) <= 1;
      const chance = chanceFor(a, 'herbalism', { difficulty: NOTICE_DC[p.found] - (close ? 10 : 0) }).chance;
      if (g.dice.random() * 100 < chance) this.notice(x, y, p);
    }
    if (now - this.sweptAt >= 3600) {
      this.sweptAt = now;
      for (const [k, r] of this.recs) {
        if (!r.noticed) continue;
        const [x, y] = k.split(',').map(Number);
        const p = g.map.loaded(x, y) ? this.patchAt(x, y) : null;
        if (p) this.show(x, y, p);
      }
    }
  }

  // ---- The skill menu ------------------------------------------------------------------------------

  /** What greenery a tile has to search, and the kinds of plant in it (none: nothing to search). */
  private searchable(x: number, y: number): { what: string; kinds: PlantKind[] } | null {
    const on = this.objName(x, y), gd = GROUND_TILES[this.g.map.groundAt(x, y, null)];
    if (SEARCH_OBJECTS[on]) return { what: on.startsWith('tree_') ? 'the foot of the tree' : `the ${OBJECT_TILES[objectId(on)!].look.replace(/^an? /, '')}`, kinds: SEARCH_OBJECTS[on] };
    if (!on || on === 'none') {
      const kinds = gd ? SEARCH_GROUND[gd.name] : undefined;
      if (kinds) return { what: `the ${gd!.look.replace(/^an? /, '')}`, kinds };
    }
    return null;
  }

  /** The square of a place searched, and the season (with the year) it is now. */
  private searchKey(x: number, y: number): [string, string] {
    return [`${Math.floor(x / SEARCH_CELL)},${Math.floor(y / SEARCH_CELL)}`, `${this.season()}:${Math.floor(this.g.time / (365 * 86400))}`];
  }

  /** What can be done with herbs at a tile: gather a patch noticed there, or search the greenery. */
  actions(x: number, y: number): TileAction[] {
    const g = this.g, out: TileAction[] = [];
    if (g.z !== null || this.s.state.mode !== 'local' || !g.map.loaded(x, y)) return out;
    const p = this.patchAt(x, y);
    if (p && this.noticed(x, y)) {
      out.push({ id: 'herbs:gather', label: `Gather the ${this.recognises(p.name) ? p.name : UNKNOWN[p.kind].replace(/^an? /, '').replace(/ you do not know$/, '')} (Herbalism)`, why: this.ready(x, y, p) ? null : `It is ${this.stateWords(x, y, p)}.` });
    }
    const sr = this.searchable(x, y);
    if (sr && !(p && this.noticed(x, y))) {
      const [key, now] = this.searchKey(x, y);
      out.push({ id: 'herbs:search', label: `Search ${sr.what} for herbs (Herbalism)`, why: this.searched.get(key) === now ? 'You have searched about here already this season.' : null });
    }
    return out;
  }

  /** Gathers a patch, or searches a place (beside it). */
  async act(what: string, x: number, y: number): Promise<void> {
    const a = this.s.player, g = this.g;
    if (!a) return;
    const why = this.actions(x, y).find((t) => t.id === what)?.why;
    if (why) return void this.s.say(why);
    if (what === 'herbs:gather') {
      const p = this.patchAt(x, y);
      if (!p || !(await this.spend(GATHER_MIN * 60, `Gathering the ${this.recognises(p.name) ? p.name : 'plant'}`, `herbs:${x},${y}`))) return;
      const r = check(a, 'herbalism', { difficulty: DC.easy, now: g.time });
      const n = GATHERED[r.grade];
      this.recs.set(`${x},${y}`, { noticed: true, at: g.time, season: this.season() });
      this.show(x, y, p);
      if (!n) return void this.s.say(`You tear at the ${this.recognises(p.name) ? p.name : 'plant'} clumsily, and spoil what there was of it.`);
      const it = this.s.alchemy.make(plantIngredientId(p.name), n);
      if (!it) return;
      this.handled.add(p.name);
      this.stow([it]);
      const told = this.s.alchemy.look(it);
      this.s.say(`You gather ${itemName(it, n === 1)}.${told.length ? ` ${cap(told.length === 1 ? 'it' : 'they')} will serve for ${told.join(' and ')}.` : ''}`);
    } else if (what === 'herbs:search') {
      const sr = this.searchable(x, y);
      if (!sr || !(await this.spend(SEARCH_MIN * 60, 'Searching for herbs', `herbsearch:${x},${y}`))) return;
      const [key, now] = this.searchKey(x, y);
      this.searched.set(key, now);
      // A patch near by is found first.
      let near: [number, number, ChunkPlant] | null = null;
      for (let dy = -NOTICE_R; dy <= NOTICE_R && !near; dy++) for (let dx = -NOTICE_R; dx <= NOTICE_R && !near; dx++) {
        const p = this.patchAt(x + dx, y + dy);
        if (p && !this.noticed(x + dx, y + dy)) near = [x + dx, y + dy, p];
      }
      if (near) return void this.notice(near[0], near[1], near[2], 'Searching, you come on');
      const it = this.luck(sr.kinds, check(a, 'herbalism', { difficulty: DC.hard, now: g.time }).grade);
      if (it === undefined) return void this.s.say('You cannot yet tell what grows hereabouts. Try again in a moment.');
      if (!it) return void this.s.say(`You search ${sr.what} for a while, and find nothing worth taking.`);
      this.stow([it]);
      this.s.say(`Searching ${sr.what}, you find ${itemName(it, it.qty === 1)}.`);
    }
    g.updateHud();
    g.refresh();
    this.s.redraw();
  }

  /**
   * A plant of the region in season, of the kinds that grow in a place, found by luck: a handful (a
   * fine roll two), or nothing. Undefined while the region's plants are not known yet.
   */
  luck(kinds: PlantKind[], grade: Grade): Item | null | undefined {
    const flora = this.s.alchemy.localPlants();
    if (!flora) return undefined;
    if (grade !== 'success' && grade !== 'fine') return null;
    const season = this.season();
    const fit = flora.filter((p) => kinds.includes(p.kind as PlantKind) && inSeason(p, season));
    if (!fit.length) return null;
    const total = fit.reduce((t, p) => t + FOUND_W[p.found], 0);
    let r = this.g.dice.random() * total;
    const p = fit.find((q) => (r -= FOUND_W[q.found]) < 0) ?? fit[0];
    const it = this.s.alchemy.make(plantIngredientId(p.name), grade === 'fine' ? 2 : 1);
    if (it) {
      this.handled.add(p.name);
      this.s.alchemy.look(it);
    }
    return it;
  }

  // ---- From the travel map -----------------------------------------------------------------------

  /** An hour spent searching the country about for herbs (Herbalism): the plants of the region in season. */
  async searchTravel(): Promise<void> {
    const a = this.s.player, g = this.g;
    if (!a) return;
    this.s.travel.stop();
    g.time += 3600;
    g.activity = 'travel';
    this.s.say(this.hourOfHerbs());
    a.changed();
    g.updateHud();
    this.s.redraw();
  }

  /**
   * An hour's search for herbs (from the travel map, or at a camp: game/camping/food.ts): Herbalism,
   * harder in winter; the plants of the region in season (alchemy's `gather`), or where they are not
   * known yet the healing herbs. Returns the telling.
   */
  hourOfHerbs(): string {
    const a = this.s.player, s = a?.get(Skills);
    if (!a || !s) return '';
    const season = this.season(), skill = s.effective('herbalism');
    const r = check(a, 'herbalism', { difficulty: DC.easy + (season === 'winter' ? 20 : 0), now: this.g.time });
    const got = this.s.alchemy.gather(skill, season, r.grade, () => this.g.dice.random());
    if (!got.length && !this.s.alchemy.localPlants() && r.ok && season !== 'winter') got.push(makeItem('herbs', { qty: 1 }));
    for (const it of got) {
      const plant = this.s.alchemy.ingredientOf(it)?.plant;
      if (plant) this.handled.add(plant);
    }
    this.stow(got);
    if (!got.length) return season === 'winter' ? 'You search the frozen country for an hour, and find nothing worth taking.' : 'You search the country about for an hour, and find no herbs worth taking.';
    const list = got.map((i) => itemName(i, i.qty === 1));
    return `You search the country about for an hour, and find ${list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0]}.`;
  }

  // ---- Saved -------------------------------------------------------------------------------------

  export(): HerbsData {
    return {
      p: [...this.recs].map(([k, r]) => [k, r.noticed ? 1 : 0, ...(r.at !== undefined ? [r.at, r.season] as [number, string] : [])] as HerbsData['p'][number]),
      s: [...this.searched],
      h: [...this.handled],
    };
  }

  import(d: HerbsData | undefined): void {
    this.recs = new Map((d?.p ?? []).map(([k, n, at, season]) => [k, { noticed: !!n, ...(at !== undefined ? { at, season } : {}) }]));
    this.searched = new Map(d?.s ?? []);
    this.handled = new Set(d?.h ?? []);
    this.sweptAt = -Infinity;
  }
}
