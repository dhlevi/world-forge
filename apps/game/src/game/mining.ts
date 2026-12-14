/**
 * Mining for alchemy's minerals (docs/design/alchemy.md, Stage A4c): the veins of ore in the mines,
 * the caves and the deep worked with a pick, and the outcrops of the land noticed and broken out.
 *
 * - **Veins:** the ore laid in the mines' stopes and ore rooms, the smelters' rooms and the deep's
 *   caverns (core dungeons/kinds.ts, local/deep.ts). Each is of one mineral, by where it lies: in a
 *   mine, iron and copper green, with alum, sulphur and saltpetre, and from three levels down now and
 *   then quicksilver and cinnabar; in a cave, sulphur and saltpetre, alum, chalk and lime, amber
 *   rarely; in the deep, the same with more sulphur and cinnabar. Told by its look at Mining 20 or
 *   Alchemy 30 ("a seam of yellow sulphur"); else only "a vein of ore".
 * - **Working a vein** (the skill menu): an hour, with a pick (a hammer or a crowbar at a pinch, a
 *   third less got and harder), Mining against 20, and 5 more for a rare mineral: one to three
 *   pouches (one more from Mining 40, and one more on a fine roll); a failure gets nothing that hour;
 *   a fumble brings rock down on the miner. Each vein gives three to six good workings, and is spent
 *   rock after (rubble), kept with the save.
 * - **Outcrops** (core local/chunk.ts, `minerals`): a mineral breaking through bare rock, scree, lava
 *   rock or salt crust, one tile in two hundred. Noticed in sight within three tiles (Mining, or
 *   Alchemy), a try an hour, and shown; broken out with a pick, hammer or crowbar in a quarter of an
 *   hour for a pouch or two (Mining), once.
 *
 * Proposed numbers, to tune in play.
 */
import { OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import type { ChunkMineral } from '@worldforge/core/local/chunk';
import { hashString } from '@worldforge/core/gen/rng';
import { chanceFor, check, DC } from '../actors/checks';
import { Health } from '../actors/health';
import { Skills } from '../actors/components';
import { itemName } from '../actors/items/item';
import { INGREDIENT } from '../rules/alchemy';
import type { ChunkData } from '../worker/protocol';
import { inTheDeep } from './camp';
import type { TileAction } from './fieldcraft';
import { FieldWork } from './fieldwork';

/** What is kept in the save: the veins worked (by tile and level) and how often, and the outcrops noticed or broken out. */
export interface MiningData {
  v: [string, number][];
  o: [string, 0 | 1][];
}

/** Where a vein lies, as it bears on what is in it. */
export type VeinPlace = 'mine' | 'cave' | 'deep';

/** What a vein is of, by where it lies (weights): the deep mine's levels add quicksilver and cinnabar. */
export const VEIN_OF: Record<VeinPlace, [string, number][]> = {
  mine: [['min:iron_filings', 4], ['min:verdigris', 2], ['min:alum', 2], ['min:sulphur', 1.5], ['min:saltpetre', 1.5]],
  cave: [['min:sulphur', 2], ['min:saltpetre', 2], ['min:alum', 2], ['min:chalk', 2], ['min:lime', 1.5], ['min:amber', 0.3]],
  deep: [['min:sulphur', 3], ['min:saltpetre', 1.5], ['min:alum', 2], ['min:chalk', 1], ['min:cinnabar', 1], ['min:amber', 0.4]],
};
/** Levels below the ground from which a mine's veins may be of quicksilver and cinnabar. */
export const DEEP_MINE_LEVELS = 3;
const DEEP_MINE: [string, number][] = [['min:quicksilver', 1], ['min:cinnabar', 1]];
/** The rarer minerals: 5 harder to work. */
const RARE = new Set(['min:quicksilver', 'min:cinnabar', 'min:amber', 'min:verdigris']);
/** How a seam of each looks, told to one who knows it. */
const SEAM: Record<string, string> = {
  'min:iron_filings': 'a seam of red-brown iron ore', 'min:verdigris': 'a seam of green copper ore', 'min:alum': 'a crust of white alum',
  'min:sulphur': 'a seam of yellow sulphur', 'min:saltpetre': 'a white bloom of saltpetre', 'min:chalk': 'a bed of soft chalk', 'min:lime': 'a bed of limestone',
  'min:amber': 'a lump of amber in the rock', 'min:quicksilver': 'beads of quicksilver in red rock', 'min:cinnabar': 'a seam of red cinnabar', 'min:salt': 'a crust of rock salt',
};
/** Skill at which a vein's or an outcrop's mineral is known by its look. */
export const KNOW_MINING = 20, KNOW_ALCHEMY = 30;
/** Minutes to work a vein, and to break out an outcrop. */
const VEIN_MIN = 60, OUTCROP_MIN = 15;
/** How hard an outcrop is to notice (Mining; Alchemy 10 harder); tiles about within which, and seconds between tries. */
const OUTCROP_DC = 30, NOTICE_R = 3, NOTICE_EVERY = 3600;
const PICKS = ['pick'], MAKESHIFT = ['hammer', 'crowbar'];

export class Mining extends FieldWork {
  static readonly IDS = new Set(['mine:vein', 'mine:outcrop']);
  /** The good workings had of each vein, by `x,y,z`. */
  private worked = new Map<string, number>();
  /** The outcrops noticed (0) or broken out (1), by `x,y`. */
  private outcrops = new Map<string, 0 | 1>();
  private tried = new Map<string, number>();
  private index = new WeakMap<ChunkData, Map<number, ChunkMineral>>();

  // ---- Veins -------------------------------------------------------------------------------------

  /** Whether a tile on the wanderer's level is a vein of ore. */
  isVein(x: number, y: number): boolean {
    return OBJECT_TILES[this.g.map.objectAt(x, y, this.g.z)]?.name === 'ore';
  }

  /** Where a vein lies: in the deep, a mine (its place's kind), else a cave. */
  placeOf(x: number, y: number): VeinPlace {
    if (inTheDeep(this.g)) return 'deep';
    const kind = this.s.below.placeNear(x, y, this.g.z)?.kind ?? '';
    return this.g.z === null || /mine|delve|deeps|halls|forge|smelt/.test(kind) ? 'mine' : 'cave';
  }

  /** Levels below the ground at a tile (0 on the land). */
  depth(x: number, y: number): number {
    return this.g.z === null ? 0 : Math.max(0, this.g.map.level(x, y) - this.g.z);
  }

  /** The mineral of a vein: the same each time, by where it lies. */
  veinOf(x: number, y: number): string {
    const place = this.placeOf(x, y);
    const table = [...VEIN_OF[place], ...(place === 'mine' && this.depth(x, y) >= DEEP_MINE_LEVELS ? DEEP_MINE : [])];
    const total = table.reduce((t, [, w]) => t + w, 0);
    let r = (hashString(`vein|${x}|${y}|${this.g.z ?? 'g'}`) % 100000) / 100000 * total;
    return (table.find(([, w]) => (r -= w) < 0) ?? table[0])[0];
  }

  /** The good workings a vein gives before it is spent: three to six. */
  workingsOf(x: number, y: number): number {
    return 3 + (hashString(`veinlife|${x}|${y}|${this.g.z ?? 'g'}`) % 4);
  }

  /** Whether the wanderer knows a mineral by its look. */
  knows(): boolean {
    const sk = this.s.player?.get(Skills);
    return (sk?.effective('mining') ?? 0) >= KNOW_MINING || (sk?.effective('alchemy') ?? 0) >= KNOW_ALCHEMY;
  }

  private veinKey(x: number, y: number): string {
    return `${x},${y},${this.g.z ?? 'g'}`;
  }

  /** The tool to hand for breaking rock: a pick, else a makeshift (a hammer, a crowbar), else none. */
  tool(): { name: string; makeshift: boolean } | null {
    const items = this.inv?.d.items ?? [];
    const pick = items.find((i) => PICKS.includes(i.def));
    if (pick) return { name: itemName(pick), makeshift: false };
    const other = items.find((i) => MAKESHIFT.includes(i.def));
    return other ? { name: itemName(other), makeshift: true } : null;
  }

  // ---- Outcrops ----------------------------------------------------------------------------------

  /** The outcrop on a tile of the land, if there is one (and it is not broken out). */
  outcropAt(x: number, y: number): ChunkMineral | null {
    if (this.g.z !== null) return null;
    const at = this.g.map.cellOf(x, y);
    if (!at || !at[0].minerals?.length) return null;
    let m = this.index.get(at[0]);
    if (!m) {
      m = new Map(at[0].minerals.map((p) => [p.k, p]));
      this.index.set(at[0], m);
    }
    const o = m.get(at[1]) ?? null;
    return o && this.outcrops.get(`${x},${y}`) !== 1 ? o : null;
  }

  noticedOutcrop(x: number, y: number): boolean {
    return this.outcrops.get(`${x},${y}`) === 0;
  }

  /** A mineral in words: its look to one who knows it, else what it seems. */
  private mineralWords(id: string, unknown: string): string {
    return this.knows() ? SEAM[id] ?? `${unknown} of ${INGREDIENT.get(id)?.name ?? 'something'}` : unknown;
  }

  /** A vein or an outcrop noticed, in words, for the look (none: neither there). */
  words(x: number, y: number): string | null {
    if (this.isVein(x, y)) {
      const n = this.worked.get(this.veinKey(x, y)) ?? 0;
      return `${this.mineralWords(this.veinOf(x, y), 'a vein of ore')}${n ? ', worked here and there' : ''}`;
    }
    const o = this.outcropAt(x, y);
    if (o && this.noticedOutcrop(x, y)) return this.mineralWords(o.id, 'an outcrop of some mineral');
    return null;
  }

  /** Each turn on the land: outcrops near by in sight may be noticed (Mining, or Alchemy), a try an hour each. */
  run(): void {
    const g = this.g, a = this.s.player;
    if (!a || this.s.state.mode !== 'local' || g.z !== null || this.s.state.dead) return;
    for (let dy = -NOTICE_R; dy <= NOTICE_R; dy++) for (let dx = -NOTICE_R; dx <= NOTICE_R; dx++) {
      const x = g.px + dx, y = g.py + dy, o = this.outcropAt(x, y);
      if (!o || this.noticedOutcrop(x, y) || !g.isVisible(x, y)) continue;
      const k = `${x},${y}`;
      if (g.time - (this.tried.get(k) ?? -Infinity) < NOTICE_EVERY) continue;
      this.tried.set(k, g.time);
      const chance = Math.max(chanceFor(a, 'mining', { difficulty: OUTCROP_DC }).chance, chanceFor(a, 'alchemy', { difficulty: OUTCROP_DC + 10 }).chance);
      if (g.dice.random() * 100 < chance) this.noticeOutcrop(x, y, o);
    }
  }

  /** Notices an outcrop: kept, shown, told. */
  noticeOutcrop(x: number, y: number, o: ChunkMineral): void {
    this.outcrops.set(`${x},${y}`, 0);
    this.g.map.setObjectAt(x, y, null, objectId('outcrop')!);
    this.s.say(`You notice ${this.mineralWords(o.id, 'an outcrop of some mineral')} breaking through the ground.`);
  }

  // ---- The skill menu ----------------------------------------------------------------------------

  actions(x: number, y: number): TileAction[] {
    const out: TileAction[] = [];
    if (this.s.state.mode !== 'local' || !this.g.map.loaded(x, y)) return out;
    const tool = this.tool();
    const noTool = 'You need a pick (or, at a pinch, a hammer or a crowbar).';
    if (this.isVein(x, y)) out.push({ id: 'mine:vein', label: `Work the vein (Mining${tool?.makeshift ? `, with your ${tool.name}` : ''})`, why: tool ? null : noTool });
    const o = this.outcropAt(x, y);
    if (o && this.noticedOutcrop(x, y)) out.push({ id: 'mine:outcrop', label: `Break out the ${this.knows() ? (INGREDIENT.get(o.id)?.name ?? 'outcrop') : 'outcrop'} (Mining)`, why: tool ? null : noTool });
    return out;
  }

  async act(what: string, x: number, y: number): Promise<void> {
    const a = this.s.player, g = this.g;
    if (!a) return;
    const why = this.actions(x, y).find((t) => t.id === what)?.why;
    if (why) return void this.s.say(why);
    const tool = this.tool()!;
    if (what === 'mine:vein') {
      const id = this.veinOf(x, y), key = this.veinKey(x, y);
      if (!(await this.spend(VEIN_MIN * 60, 'Working the vein', `vein:${key}`))) return;
      const r = check(a, 'mining', { difficulty: DC.easy + (RARE.has(id) ? 5 : 0) + (tool.makeshift ? 10 : 0), now: g.time });
      if (r.grade === 'fumble') {
        a.get(Health)?.hurt({ kind: 'bruise', sev: 4, cause: 'a fall of rock', now: g.time });
        return void this.s.say('A slab of rock comes away above you and falls on you: you get nothing out of the vein but bruises.');
      }
      if (!r.ok) return void this.s.say('You hew at the vein for an hour, but get nothing worth the keeping out of it.');
      const sk = a.get(Skills)?.effective('mining') ?? 0;
      let n = 1 + Math.floor(g.dice.random() * 3) + (sk >= 40 ? 1 : 0) + (r.grade === 'fine' ? 1 : 0);
      if (tool.makeshift) n = Math.max(1, Math.round((n * 2) / 3));
      const it = this.s.alchemy.make(id, n);
      if (!it) return;
      this.stow([it]);
      this.s.alchemy.look(it);
      const done = (this.worked.get(key) ?? 0) + 1;
      this.worked.set(key, done);
      const spent = done >= this.workingsOf(x, y);
      if (spent) g.map.setObjectAt(x, y, g.z, objectId('rubble')!);
      this.s.say(`You work the vein with your ${tool.name} and get ${itemName(it, n === 1)}.${spent ? ' That is the last of it: the rest is barren rock.' : ''}`);
    } else if (what === 'mine:outcrop') {
      const o = this.outcropAt(x, y);
      if (!o || !(await this.spend(OUTCROP_MIN * 60, 'Breaking out the outcrop', `outcrop:${x},${y}`))) return;
      const r = check(a, 'mining', { difficulty: DC.trivial + (tool.makeshift ? 10 : 0), now: g.time });
      const n = r.grade === 'fine' ? 2 : r.grade === 'fumble' ? 0 : 1 + (r.ok && g.dice.random() < 0.5 ? 1 : 0);
      this.outcrops.set(`${x},${y}`, 1);
      g.map.setObjectAt(x, y, null, 0);
      if (!n) return void this.s.say('You strike it wrong, and it shatters into dust and grit: nothing worth taking.');
      const it = this.s.alchemy.make(o.id, n);
      if (!it) return;
      this.stow([it]);
      this.s.alchemy.look(it);
      this.s.say(`You break out the outcrop with your ${tool.name}: ${itemName(it, n === 1)}.`);
    }
    a.changed();
    g.updateHud();
    g.refresh();
    this.s.redraw();
  }

  // ---- Saved -------------------------------------------------------------------------------------

  export(): MiningData {
    return { v: [...this.worked], o: [...this.outcrops] };
  }

  import(d: MiningData | undefined): void {
    this.worked = new Map(d?.v ?? []);
    this.outcrops = new Map(d?.o ?? []);
  }
}
