/**
 * Mining (docs/design/alchemy.md, Stage A4c; crafting.md, Mining for metals and gems): the veins of
 * ore in the mines, the caves and the deep worked with a pick, the deep's crystals broken off, and the
 * outcrops of the land noticed and broken out.
 *
 * - **Veins:** the ore laid in the mines' stopes and ore rooms, the smelters' rooms and the deep's
 *   caverns (core dungeons/kinds.ts, local/deep.ts). Each is of one thing, by where it lies: in a
 *   mine, iron ore and coal, the metals its realm's mountains yield (copper, tin, silver, gold: the
 *   markets' `metals`), uncut gems where the realm has them (else seldom), and alchemy's minerals
 *   besides; three levels down quicksilver and cinnabar too, and five down platinum and diamonds; in
 *   a cave, alchemy's minerals with coal and a few crystals; in the deep, its minerals, crystals,
 *   and silver, gold and platinum now and then. Told by its look at Mining 20 or Alchemy 30 ("a seam
 *   of yellow sulphur", "a vein of gold in white quartz"); else only "a vein of ore".
 * - **Crystals** (the deep's crystal galleries): broken off with a pick (half an hour, Mining) for an
 *   uncut stone or two, mostly rock crystal and amethyst; two breakings each, then rubble.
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
import { chanceFor, check, DC } from '../../actors/checks';
import { Health } from '../../actors/health';
import { Skills } from '../../actors/components/index';
import { itemName, makeItem, type Item } from '../../actors/items/item';
import { INGREDIENT } from '../../rules/alchemy';
import { CRYSTAL_GEMS, DEEP_GEMS, MINE_GEMS } from '../../actors/items/stuff';
import type { ChunkData } from '../../worker/protocol';
import { inTheDeep } from '../camp';
import type { TileAction } from './fieldcraft';
import { FieldWork } from './fieldwork';

/** The chance a worked-out stope's roof comes down behind the miner (less for the skilled), and the minutes to dig through it. */
const COLLAPSE = 0.3, CLEAR_MIN = 120;

/** What is kept in the save: the veins worked (by tile and level) and how often, and the outcrops noticed or broken out. */
export interface MiningData {
  v: [string, number][];
  o: [string, 0 | 1][];
}

/** Where a vein lies, as it bears on what is in it. */
export type VeinPlace = 'mine' | 'cave' | 'deep';

/**
 * What a vein is of, by where it lies (weights). A yield is an alchemy mineral ("min:sulphur"), an
 * ore or coal (the item: "iron_ore", "coal"), or uncut gems ("gem"). A mine's own metals are added by
 * its realm's (`REALM_ORE`); its depth adds more (`DEEP_MINE`, `DEEPEST_MINE`).
 */
export const VEIN_OF: Record<VeinPlace, [string, number][]> = {
  mine: [['iron_ore', 4], ['coal', 3], ['min:alum', 1], ['min:sulphur', 0.8], ['min:saltpetre', 0.8], ['min:iron_filings', 0.5]],
  cave: [['min:sulphur', 2], ['min:saltpetre', 2], ['min:alum', 2], ['min:chalk', 2], ['min:lime', 1.5], ['min:amber', 0.3], ['coal', 1], ['gem', 0.4]],
  deep: [['min:sulphur', 3], ['min:saltpetre', 1.5], ['min:alum', 2], ['min:chalk', 1], ['min:cinnabar', 1], ['min:amber', 0.4], ['gem', 1], ['silver_ore', 0.6], ['gold_ore', 0.3]],
};
/** A realm's metals (core lore/economy.ts) as a mine's veins: what each adds, and how often. */
export const REALM_ORE: Record<string, [string, number][]> = {
  copper: [['copper_ore', 2.5], ['min:verdigris', 0.8]], tin: [['tin_ore', 2]], silver: [['silver_ore', 1.5]], gold: [['gold_ore', 0.8]], gems: [['gem', 1]],
};
/** Uncut gems in a mine whose realm has none: seldom. */
const STRAY_GEMS = 0.15;
/** Levels below the ground from which a mine's veins may be of quicksilver and cinnabar; and of platinum and diamonds. */
export const DEEP_MINE_LEVELS = 3, DEEPEST_LEVELS = 5;
const DEEP_MINE: [string, number][] = [['min:quicksilver', 0.5], ['min:cinnabar', 0.5]];
/** (And mithril, the deepest metal of all, treasured by elves and dwarves: crafting.md, The metals.) */
const DEEPEST_MINE: [string, number][] = [['platinum_ore', 0.5], ['mithril_ore', 0.2]];
/** The rarer yields: 5 harder to work. */
const RARE = new Set(['min:quicksilver', 'min:cinnabar', 'min:amber', 'min:verdigris', 'silver_ore', 'gold_ore', 'platinum_ore', 'mithril_ore', 'gem']);
/** The precious yields: one at a working (two on a fine roll), however good the miner. */
const PRECIOUS = new Set(['silver_ore', 'gold_ore', 'platinum_ore', 'mithril_ore', 'gem']);
/** Breakings a crystal gives, and minutes each. */
const CRYSTAL_LIFE = 2, CRYSTAL_MIN = 30;
/** How a seam of each looks, told to one who knows it. */
const SEAM: Record<string, string> = {
  'min:iron_filings': 'a seam of red-brown iron ore', 'min:verdigris': 'a seam of green copper ore', 'min:alum': 'a crust of white alum',
  'min:sulphur': 'a seam of yellow sulphur', 'min:saltpetre': 'a white bloom of saltpetre', 'min:chalk': 'a bed of soft chalk', 'min:lime': 'a bed of limestone',
  'min:amber': 'a lump of amber in the rock', 'min:quicksilver': 'beads of quicksilver in red rock', 'min:cinnabar': 'a seam of red cinnabar', 'min:salt': 'a crust of rock salt',
  iron_ore: 'a seam of red-brown ironstone', copper_ore: 'a seam of green-streaked copper ore', tin_ore: 'a seam of black tinstone', silver_ore: 'a vein of grey silver ore',
  gold_ore: 'a vein of gold in white quartz', platinum_ore: 'grains of white metal in black rock', mithril_ore: 'a pale silver gleam in the rock that never tarnishes: mithril', coal: 'a seam of black coal', gem: 'a pocket of rough stones',
};
/** Skill at which a vein's or an outcrop's mineral is known by its look. */
export const KNOW_MINING = 20, KNOW_ALCHEMY = 30;
/** Minutes to work a vein, and to break out an outcrop. */
const VEIN_MIN = 60, OUTCROP_MIN = 15;
/** How hard an outcrop is to notice (Mining; Alchemy 10 harder); tiles about within which, and seconds between tries. */
const OUTCROP_DC = 30, NOTICE_R = 3, NOTICE_EVERY = 3600;
const PICKS = ['pick'], MAKESHIFT = ['hammer', 'crowbar', 'stone_hammer'];

export class Mining extends FieldWork {
  protected override shared = true;
  static readonly IDS = new Set(['mine:vein', 'mine:outcrop', 'mine:crystal', 'mine:clear']);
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

  /** The metals of the realm about (the nearest market's: game/economy/markets.ts), for its mines. */
  realmMetals(): string[] {
    return this.s.markets.here()?.metals ?? [];
  }

  /** What a vein's table is, where it lies (its place, its depth, the realm's metals). */
  tableAt(x: number, y: number): [string, number][] {
    const place = this.placeOf(x, y), depth = this.depth(x, y);
    if (place !== 'mine') return [...VEIN_OF[place], ...(place === 'deep' && depth >= DEEPEST_LEVELS ? DEEPEST_MINE : [])];
    const metals = this.realmMetals();
    return [
      ...VEIN_OF.mine, ...metals.flatMap((m) => REALM_ORE[m] ?? []), ...(metals.includes('gems') ? [] : [['gem', STRAY_GEMS] as [string, number]]),
      ...(depth >= DEEP_MINE_LEVELS ? DEEP_MINE : []), ...(depth >= DEEPEST_LEVELS ? DEEPEST_MINE : []),
    ];
  }

  /** What a vein is of (an alchemy mineral, an ore or coal, or "gem"): the same each time, by where it lies. */
  veinOf(x: number, y: number): string {
    const table = this.tableAt(x, y);
    const total = table.reduce((t, [, w]) => t + w, 0);
    let r = (hashString(`vein|${x}|${y}|${this.g.z ?? 'g'}`) % 100000) / 100000 * total;
    return (table.find(([, w]) => (r -= w) < 0) ?? table[0])[0];
  }

  /** The kind of gem in a pocket (a vein of gems, or a crystal): by where it lies, the same each time. */
  gemOf(x: number, y: number, crystal = false): string {
    const deepest = this.depth(x, y) >= DEEPEST_LEVELS;
    const table = [...(crystal || this.placeOf(x, y) !== 'mine' ? CRYSTAL_GEMS : MINE_GEMS), ...(deepest ? DEEP_GEMS : [])];
    const total = table.reduce((t, [, w]) => t + w, 0);
    let r = (hashString(`gem|${x}|${y}|${this.g.z ?? 'g'}`) % 100000) / 100000 * total;
    return (table.find(([, w]) => (r -= w) < 0) ?? table[0])[0];
  }

  /** So many of what a vein gives, as things: a mineral's pouches, lumps of ore or coal, uncut stones. */
  private yieldOf(id: string, n: number, x: number, y: number, crystal = false): Item | null {
    if (id.startsWith('min:')) return this.s.alchemy.make(id, n);
    if (id === 'gem') return makeItem('rough_gem', { qty: n, stuff: this.gemOf(x, y, crystal) });
    return makeItem(id, { qty: n });
  }

  /** Whether a tile on the wanderer's level is a crystal of the deep. */
  isCrystal(x: number, y: number): boolean {
    return OBJECT_TILES[this.g.map.objectAt(x, y, this.g.z)]?.name === 'crystal';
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

  /** What a vein's yield is called in a label ("sulphur", "iron ore", "rough stones"). */
  private yieldWord(id: string): string {
    return id.startsWith('min:') ? INGREDIENT.get(id)?.name ?? 'ore' : id === 'gem' ? 'rough stones' : id === 'coal' ? 'coal' : id.replace('_', ' ');
  }

  /** A vein or an outcrop noticed, in words, for the look (none: neither there). */
  words(x: number, y: number): string | null {
    if (this.isVein(x, y)) {
      const n = this.worked.get(this.veinKey(x, y)) ?? 0;
      return `${this.mineralWords(this.veinOf(x, y), 'a vein of ore')}${n ? ', worked here and there' : ''}`;
    }
    const o = this.outcropAt(x, y);
    if (o && this.noticedOutcrop(x, y)) return this.mineralWords(o.id, 'an outcrop of some mineral');
    if (this.isCrystal(x, y) && (this.worked.get(this.veinKey(x, y)) ?? 0)) return 'crystals, broken here and there';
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

  /**
   * A stope worked out (from play, 17 December 2026): its roof, robbed of the rock that held it, may
   * come down behind the miner (a chance of 30 in 100, less for the skilled: Mining 40 halves it),
   * filling the gallery with fallen rock: dug through in an hour or two (`mine:clear`). The dust and
   * stones bruise them.
   */
  private mayCollapse(x: number, y: number): void {
    const g = this.g, a = this.s.player;
    const sk = a?.get(Skills)?.effective('mining') ?? 0;
    if (g.dice.random() >= Math.max(0.08, COLLAPSE - sk / 270)) return;
    // Behind the miner (away from the vein), else beside them: open floor, no one on it.
    const bx = g.px + Math.sign(g.px - x), by = g.py + Math.sign(g.py - y);
    const spots: [number, number][] = [[bx, by]];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && !(g.px + dx === x && g.py + dy === y)) spots.push([g.px + dx, g.py + dy]);
    const spot = spots.find(([sx, sy]) => g.map.passable(sx, sy) && g.map.objectAt(sx, sy, g.z) === 0 && !this.s.people.at(sx, sy, g.z));
    if (!spot) return;
    g.map.setObjectAt(spot[0], spot[1], g.z, objectId('rockfall')!);
    a?.get(Health)?.hurt({ kind: 'bruise', sev: 2, cause: 'a fall of rock', now: g.time });
    g.say('With a groan of timber the worked-out roof gives way: rock comes down in a roar of dust behind you, and fills the gallery. You will have to dig your way through.', undefined, 'hurt');
    g.refresh();
  }

  actions(x: number, y: number): TileAction[] {
    const out: TileAction[] = [];
    if (this.s.state.mode !== 'local' || !this.g.map.loaded(x, y)) return out;
    const tool = this.tool();
    // A fall of rock: dug through with a pick or a shovel (a hammer or crowbar at a pinch).
    if (this.objName(x, y) === 'rockfall') out.push({ id: 'mine:clear', label: `Dig through the fallen rock (${tool?.makeshift ? `with your ${tool.name}, ` : ''}two hours)`, why: tool || this.count('shovel') || this.count('spade') || this.count('wooden_spade') ? null : 'You need a pick or a shovel to dig through it.' });
    const noTool = 'You need a pick (or, at a pinch, a hammer or a crowbar).';
    if (this.isVein(x, y)) out.push({ id: 'mine:vein', label: `Work the vein${this.knows() ? ` of ${this.yieldWord(this.veinOf(x, y))}` : ''} (Mining${tool?.makeshift ? `, with your ${tool.name}` : ''})`, why: tool ? null : noTool });
    if (this.isCrystal(x, y)) out.push({ id: 'mine:crystal', label: `Break off crystals (Mining${tool?.makeshift ? `, with your ${tool.name}` : ''})`, why: tool ? null : noTool });
    const o = this.outcropAt(x, y);
    if (o && this.noticedOutcrop(x, y)) out.push({ id: 'mine:outcrop', label: `Break out the ${this.knows() ? (INGREDIENT.get(o.id)?.name ?? 'outcrop') : 'outcrop'} (Mining)`, why: tool ? null : noTool });
    return out;
  }

  async act(what: string, x: number, y: number): Promise<void> {
    const a = this.s.player, g = this.g;
    if (!a) return;
    const why = this.actions(x, y).find((t) => t.id === what)?.why;
    if (why) return void this.s.say(why);
    const tool = this.tool();
    if (what === 'mine:clear') {
      if (!(await this.spend(CLEAR_MIN * 60, 'Digging through the fallen rock', `clear:${x},${y}`))) return;
      g.map.setObjectAt(x, y, g.z, objectId('rubble')!);
      this.s.say('You dig and heave until the way is open again, through a heap of broken rock.');
      g.refresh();
      return;
    }
    if (!tool) return;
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
      let n = PRECIOUS.has(id) ? 1 + (r.grade === 'fine' ? 1 : 0) : 1 + Math.floor(g.dice.random() * 3) + (sk >= 40 ? 1 : 0) + (r.grade === 'fine' ? 1 : 0);
      if (id === 'coal') n *= 2;
      if (tool.makeshift && !PRECIOUS.has(id)) n = Math.max(1, Math.round((n * 2) / 3));
      const it = this.yieldOf(id, n, x, y);
      if (!it) return;
      this.stow([it]);
      if (id.startsWith('min:')) this.s.alchemy.look(it);
      const done = (this.worked.get(key) ?? 0) + 1;
      this.worked.set(key, done);
      const spent = done >= this.workingsOf(x, y);
      if (spent) g.map.setObjectAt(x, y, g.z, objectId('rubble')!);
      this.s.say(`You work the vein with your ${tool.name} and get ${itemName(it, n === 1)}.${spent ? ' That is the last of it: the rest is barren rock.' : ''}`);
      if (spent) this.mayCollapse(x, y);
    } else if (what === 'mine:crystal') {
      const key = this.veinKey(x, y);
      if (!(await this.spend(CRYSTAL_MIN * 60, 'Breaking off crystals', `crystal:${key}`))) return;
      const r = check(a, 'mining', { difficulty: DC.easy + (tool.makeshift ? 10 : 0), now: g.time });
      if (!r.ok) return void this.s.say(r.grade === 'fumble' ? 'The crystal shatters under your blow into worthless splinters.' : 'You chip at the crystals, but nothing comes away whole.');
      const it = this.yieldOf('gem', r.grade === 'fine' ? 2 : 1, x, y, true)!;
      this.stow([it]);
      const done = (this.worked.get(key) ?? 0) + 1;
      this.worked.set(key, done);
      if (done >= CRYSTAL_LIFE) g.map.setObjectAt(x, y, g.z, objectId('rubble')!);
      this.s.say(`You break off ${itemName(it, it.qty === 1)}.${done >= CRYSTAL_LIFE ? ' The rest of the cluster crumbles.' : ''}`);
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
