/**
 * The fields and gardens of a homestead (docs/design/homestead.md, H4; the user's design, 21 December
 * 2026): ground broken, sown in its season, tended and reaped. The crops are in actors/data/crops.ts,
 * how they grow in rules/farming.ts.
 *
 * - **Breaking ground** on the homestead, three paces by three about the tile chosen: turned over with a
 *   hoe or a spade for a field, or dug deep for garden beds (longer work, and they bear better; spices
 *   and herbs grow in nothing else). Good ground bears well, sand and heath hardly at all.
 * - **Sowing** what seed is carried, a measure to a pace. The menu says when it should be ripe, by the
 *   country's seasons; seed is not sown in ground too cold for it, or with the frost too near. Hardy
 *   grain sown in autumn stands through the winter, and is ripe early the next summer.
 * - **Herbs of alchemy** are planted from a fresh handful with its root, and grow again when cut.
 * - **As the days go by,** near or far, each day's own weather there works on them: warmth and light
 *   bring them on, dry ground holds them back, frost kills the tender. Weeds come up, and are hoed; a
 *   dry bed is watered from a bucket.
 * - **Reaping:** grain is cut in sheaves (to thresh and grind: rules/crafting.ts), the rest is lifted or
 *   picked, seed kept back from it. The ground tires of one crop, and is rested, or sown with peas or beans.
 * - **Hands** left at the homestead with nothing to build hoe the weeds and bring in what is ripe.
 *
 * Proposed numbers, to tune in play.
 */
import { G, GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { PLANTS } from '@worldforge/core/nature/flora';
import { weatherAt, type ClimatePoint } from '@worldforge/core/weather/weather';
import { check } from '../../actors/checks';
import { Skills } from '../../actors/components/index';
import { CROPS, type CropDef } from '../../actors/data/crops';
import { itemDef } from '../../actors/items/defs';
import { makeItem, type Item } from '../../actors/items/item';
import { DUNG_SOIL, DUNG_TILE, STOCK, type Beast } from '../../rules/husbandry';
import { bearing, cleared, cropOf, daylight, forecast, herbCrop, LIFT, passDay, PLANT, PLOUGH_NEAR, PLOUGH_R, PLOUGH_S, REAP, REAP_BARE, REAPED, SOIL, SOIL_MOST, SOW, stageWord, TILL, TREE, BED_TIMES, WATER, WATER_IN, WATER_R, WEED, WEED_BARE, type FieldDay, type Plot } from '../../rules/farming';
import { INGREDIENT } from '../../rules/alchemy';
import { HELPER, HELPERS_MOST, HOME_R, skillPace } from '../../rules/homestead';
import { cap, chebXY, DAY } from '../../util';
import { FLATTENED } from '../../rules/hauling';
import { dayOfYear } from '../weather/calendar';
import type { Homestead } from '../home/homestead';
import type { TileAction } from './fieldcraft';
import { FieldWork } from './fieldwork';

/** The hours of a day its weather is taken at. */
const HOURS = [3, 9, 15, 21];
/** At the most, so many days are gone over one by one on coming back to a homestead. */
const DAYS_MOST = 800;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface FarmSave {
  farms?: { day: number; plots: Plot[]; clim: Record<string, ClimatePoint> };
}

export class Farming extends FieldWork {
  static readonly PREFIX = 'farm:';
  plots: Plot[] = [];
  /** The day of the game the fields were last gone over. */
  private day = -1;
  /** Each homestead's climate, for its weather while the wanderer is elsewhere. */
  private clim: Record<string, ClimatePoint> = {};
  private at = new Map<string, Plot>();

  private key(x: number, y: number): string {
    return `${x},${y}`;
  }

  plotAt(x: number, y: number): Plot | undefined {
    return this.g.z === null ? this.at.get(this.key(x, y)) : undefined;
  }

  private homeOf(x: number, y: number): Homestead | undefined {
    return this.s.homesteads.list.find((h) => chebXY(h.x, h.y, x, y) <= HOME_R);
  }

  private today(): number {
    return Math.floor(this.g.time / DAY);
  }

  private crop(p: Plot): CropDef | undefined {
    return cropOf(p, (id) => (INGREDIENT.get(id)?.plant ?? id).replace(/_/g, ' '));
  }

  /** The tiles of three by three about one that pass a test. */
  private patch(x: number, y: number, ok: (x: number, y: number) => boolean): [number, number][] {
    const out: [number, number][] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (ok(x + dx, y + dy)) out.push([x + dx, y + dy]);
    return out;
  }

  // ---- Breaking ground ----------------------------------------------------------------------------

  /** Why a tile cannot be tilled, or null. */
  private whyNoTill(x: number, y: number): string | null {
    const g = this.g;
    if (!this.homeOf(x, y)) return 'Only on the ground of your homestead.';
    const gr = GROUND_TILES[g.map.ground(x, y)]?.name ?? '';
    if (!(gr in SOIL)) return 'Nothing would grow in that ground.';
    if (this.s.homesteads.planAt(x, y)) return 'It is too near a building.';
    const ob = this.objName(x, y);
    if (!FLATTENED.has(ob) && !/^(bush|scrub|dead_bush)$/.test(ob)) return /tree|stump|trunk/.test(ob) ? 'There are trees or stumps in the way.' : `There is ${OBJECT_TILES[g.map.objectAt(x, y, null)]?.look ?? 'something'} in the way.`;
    return null;
  }

  /** The best tool of a list carried, and its seconds a tile; or what the bare hands take. */
  private tool(list: [string, number][], bare?: number): number | null {
    return list.find(([id]) => this.count(id) > 0)?.[1] ?? bare ?? null;
  }

  /** The seconds of work for so many tiles: by the skill, and those helping. */
  private seconds(each: number, n: number): number {
    const a = this.s.player, g = this.g;
    const help = Math.min(HELPERS_MOST, [...this.s.people.all()].filter((r) => r.present && !r.fight && !r.plight && (r.kept === 'follow' || (!!r.kept && this.s.hands.has(r.p.id))) && chebXY(r.x, r.y, g.px, g.py) <= 8).length);
    return Math.max(60, Math.round((each * n) / (skillPace(a?.get(Skills)?.effective('agriculture') ?? 0) * (1 + help * HELPER))));
  }

  /** Works over tiles one after another: those got to before leaving off. */
  private async over(tiles: [number, number][], each: number, label: string): Promise<[number, number][]> {
    const secs = this.seconds(each, tiles.length), t0 = this.g.time;
    const r = await this.s.field.work(secs, label);
    if (r.done) return tiles;
    return tiles.slice(0, Math.floor((tiles.length * (r.spent ?? this.g.time - t0)) / secs));
  }

  private async till(x: number, y: number, bed: boolean): Promise<string> {
    const each = this.tool(TILL)!;
    const tiles = this.patch(x, y, (a, b) => !this.plotAt(a, b) && !this.whyNoTill(a, b));
    const done = await this.over(tiles, each * (bed ? BED_TIMES : 1), bed ? 'Digging garden beds' : 'Breaking the ground');
    return done.length ? `You ${bed ? 'dig over' : 'break'} ${done.length} paces of ground: ${this.broken(done, bed)}.` : '';
  }

  /** Tiles broken for the first time. What soil it is, in words. */
  private broken(done: [number, number][], bed: boolean): string {
    const g = this.g;
    let soil = 0;
    for (const [a, b] of done) {
      const s = SOIL[GROUND_TILES[g.map.ground(a, b)].name];
      soil += s / done.length;
      this.add({ x: a, y: b, ...(bed ? { bed: true } : {}), soil: s, weeds: 0, wet: 0.5 });
      if (g.map.objectAt(a, b, null)) g.map.setObject(a, b, 0);
      g.map.setGroundKept(a, b, G(bed ? 'garden_bed' : 'field'));
    }
    const h = done.length ? this.homeOf(done[0][0], done[0][1]) : undefined;
    if (h) this.clim[h.id] = this.s.weather.point;
    if (this.day < 0) this.day = this.today();
    return soil > 0.95 ? 'deep dark soil, as good as any' : soil > 0.75 ? 'good soil' : soil > 0.5 ? 'middling soil' : 'thin, poor soil';
  }

  // ---- The plough -----------------------------------------------------------------------------------

  /** The beast on the halter that would draw a plough: the strongest of them there. */
  private drawer(): Beast | undefined {
    const g = this.g;
    return this.s.stock.led().filter((b) => (STOCK[b.kind].draws ?? 0) > 0 && this.s.stock.grown(b) && chebXY(b.x, b.y, g.px, g.py) <= PLOUGH_NEAR).sort((a, b) => STOCK[b.kind].draws! * b.cond - STOCK[a.kind].draws! * a.cond)[0];
  }
  private furrows(x: number, y: number): [number, number][] {
    const out: [number, number][] = [];
    for (let dy = -PLOUGH_R; dy <= PLOUGH_R; dy++) for (let dx = -PLOUGH_R; dx <= PLOUGH_R; dx++) {
      const p = this.plotAt(x + dx, y + dy);
      if (p ? !p.crop && !p.bed && p.weeds > 0.02 : !this.whyNoTill(x + dx, y + dy)) out.push([x + dx, y + dy]);
    }
    return out;
  }
  whyNoPlough(x: number, y: number): string | null {
    const b = this.drawer();
    if (!b) return 'It wants a beast to draw it: a cow, a bull or a horse, full grown, on its halter beside you.';
    if (b.cond < 0.35) return `The ${this.s.stock.name(b)} has not the strength for it: feed ${b.female ? 'her' : 'him'} up first.`;
    if (this.s.skyNow.frozen || this.s.skyNow.snowCm >= 3) return 'The ground is frozen hard.';
    return this.furrows(x, y).length ? null : 'There is nothing here to plough.';
  }
  /** Five paces by five, new ground and bare field alike, turned over behind a beast. */
  private async plough(x: number, y: number): Promise<string> {
    const b = this.drawer(), all = this.furrows(x, y);
    if (!b || !all.length) return '';
    const done = await this.over(all, PLOUGH_S / (STOCK[b.kind].draws! * (0.5 + 0.5 * b.cond)), 'Ploughing');
    if (!done.length) return '';
    const fresh = done.filter(([a, c]) => !this.plotAt(a, c));
    for (const [a, c] of done) {
      const p = this.plotAt(a, c);
      if (p) p.weeds = 0;
    }
    const soil = this.broken(fresh, false);
    b.cond = Math.max(0.1, b.cond - 0.004 * done.length);
    check(this.s.player!, 'agriculture', { difficulty: 15, now: this.g.time });
    return `Up and back behind the ${this.s.stock.name(b)}, and ${done.length} paces of ground lie turned over in long furrows${fresh.length ? `: ${soil}` : ', the weeds under them'}.`;
  }

  private add(p: Plot): void {
    this.plots.push(p);
    this.at.set(this.key(p.x, p.y), p);
  }

  // ---- Sowing -------------------------------------------------------------------------------------

  /** What could be sown on a plot of what is carried: each crop with its seed; herbs by their fresh handfuls. */
  private seeds(p: Plot): { id: string; c: CropDef; n: number }[] {
    const out = CROPS.filter((c) => this.count(c.seed) > 0 && (c.kind !== 'spice' || p.bed)).map((c) => ({ id: c.id, c, n: this.count(c.seed) }));
    if (!p.bed) return out;
    const herbs = new Map<string, number>();
    for (const it of this.inv?.d.items ?? []) if (it.def === 'ingredient' && it.ing && this.takes(it.ing)) herbs.set(it.ing, (herbs.get(it.ing) ?? 0) + it.qty);
    for (const [ing, n] of herbs) out.push({ id: `herb:${ing}`, c: herbCrop(`herb:${ing}`, (INGREDIENT.get(ing)?.plant ?? ing).replace(/_/g, ' ')), n });
    return out;
  }

  /** Whether a plant of alchemy will take in a bed (trees, fungi and what grows in water will not). */
  private takes(ing: string): boolean {
    const name = INGREDIENT.get(ing)?.plant, p = PLANTS.find((q) => q.name === name);
    return !!p && /^(herb|shrub|vine|grass)$/.test(p.kind);
  }

  /** The country's climate and the day of the year, for the season's words. */
  private season(): { clim: { warm: number; cold: number; lat: number }; doy: number } {
    const w = this.s.weather;
    return { clim: { ...w.climate, lat: w.lat }, doy: dayOfYear(this.g.time) };
  }

  private ripeWords(c: CropDef): { why: string | null; when: string } {
    const { clim, doy } = this.season(), f = forecast(c, clim, doy);
    if ('why' in f) return { when: '', why: f.why === 'cold' ? 'The ground is too cold for it yet: wait for warmer days.' : f.why === 'frost' ? 'It is too late in the year: the frost would have it before it was ripe.' : 'It would never ripen in this country.' };
    const m = MONTHS[Math.floor((((doy + f.days) % 365) / 365) * 12)];
    if (c.kind === 'fruit') return { why: null, when: `first ${c.tree?.fruit ?? 'grapes'} in some ${Math.max(2, Math.round(f.days / 365))} years, and each summer after` };
    return { why: null, when: f.days > 60 ? `ripe about ${m}, in some ${Math.round(f.days / 30)} months` : `ripe in some ${Math.round(f.days / 7)} weeks` };
  }

  private async sow(x: number, y: number, id: string): Promise<string> {
    const p0 = this.plotAt(x, y)!, seed = this.seeds(p0).find((q) => q.id === id);
    if (!seed) return '';
    const herb = seed.c.kind === 'herb', all = this.patch(x, y, (a, b) => {
      // (A tree is set by itself, where it is pointed out.)
      if (seed.c.tree && (a !== x || b !== y)) return false;
      const p = this.plotAt(a, b);
      return !!p && !p.crop && (!!p.bed || (!herb && seed.c.kind !== 'spice'));
    }).sort((a, b) => chebXY(a[0], a[1], x, y) - chebXY(b[0], b[1], x, y)).slice(0, seed.n);
    const done = await this.over(all, seed.c.tree ? TREE : herb ? PLANT : SOW, `${herb || seed.c.tree ? 'Planting' : 'Sowing'} ${seed.c.name}`);
    if (!done.length) return '';
    const a = this.s.player!, r = check(a, herb ? 'herbalism' : 'agriculture', { difficulty: 15, now: this.g.time });
    const hand = { fine: 1.08, success: 1, near: 0.93, fail: 0.82, fumble: 0.65 }[r.grade];
    for (const [tx, ty] of done) Object.assign(this.plotAt(tx, ty)!, { crop: id, sown: this.today(), grow: 0, health: 1, hand } satisfies Partial<Plot>);
    if (herb) this.useIng(id.slice(5), done.length);
    else this.use(seed.c.seed, done.length);
    this.show();
    const w = this.ripeWords(seed.c);
    if (seed.c.tree) return `You dig the hole wide, spread the roots in it, and tread the earth down about the ${itemDef(seed.c.seed).name}.${hand > 1 ? ' It stands as if it had grown there.' : hand < 0.9 ? ' It leans a little.' : ''}${w.when ? ` Look for ${w.when.replace(/^first/, 'the first')}.` : ''}`;
    return `You ${herb ? 'set out' : 'sow'} ${done.length} paces of ${seed.c.name}${hand > 1 ? ', even and well covered' : hand < 0.9 ? ', none too evenly' : ''}. ${w.when ? (seed.c.kind === 'fruit' ? `Look for ${w.when.replace(/^first/, 'the first')}.` : `If the weather is kind it should be ${w.when.replace(/^ripe/, herb ? 'full grown' : 'ripe')}.`) : ''}`.trim();
  }

  /** Uses up fresh handfuls of an ingredient. */
  private useIng(ing: string, n: number): void {
    const inv = this.inv;
    for (const it of [...(inv?.d.items ?? [])]) {
      if (n <= 0) break;
      if (it.def !== 'ingredient' || it.ing !== ing) continue;
      const k = Math.min(n, it.qty);
      n -= k;
      if (k >= it.qty) inv!.drop(it.uid);
      else it.qty -= k;
    }
    this.s.player?.changed();
  }

  // ---- Tending ------------------------------------------------------------------------------------

  private async weed(x: number, y: number): Promise<string> {
    const done = await this.over(this.patch(x, y, (a, b) => (this.plotAt(a, b)?.weeds ?? 0) > 0.05), this.tool(WEED, WEED_BARE)!, 'Weeding');
    for (const [a, b] of done) this.plotAt(a, b)!.weeds = 0;
    return done.length ? 'You clear the weeds from about the rows, and leave them to wither.' : '';
  }

  /** How far off fresh water is (tiles), up to WATER_R; null if none. */
  waterOff(x: number, y: number): number | null {
    const g = this.g;
    for (let r = 1; r <= WATER_R; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : 2 * r) {
      const gr = GROUND_TILES[g.map.ground(x + dx, y + dy)];
      if (/^(river|river_deep|water_shallow|water_deep)$/.test(gr?.name ?? '') || this.objName(x + dx, y + dy) === 'well') return r;
    }
    return null;
  }

  whyNoWater(x: number, y: number): string | null {
    if (!WATER_IN.some((id) => this.count(id))) return 'You have nothing to carry water in: a bucket would do it.';
    return this.waterOff(x, y) === null ? 'There is no water near enough to carry.' : null;
  }

  private async water(x: number, y: number): Promise<string> {
    const off = this.waterOff(x, y) ?? WATER_R, big = this.count('bucket') > 0;
    const done = await this.over(this.patch(x, y, (a, b) => (this.plotAt(a, b)?.wet ?? 1) < 0.6), (WATER + off * 5) * (big ? 1 : 1.8), 'Carrying water');
    for (const [a, b] of done) this.plotAt(a, b)!.wet = 0.85;
    return done.length ? 'You water the rows till the ground is dark.' : '';
  }

  // ---- Reaping ------------------------------------------------------------------------------------

  private ripe(p: Plot | undefined): boolean {
    return !!p?.crop && !p.dead && (p.grow ?? 0) >= 1;
  }

  /** How many tiles are tilled within `r` of a place (the tax on a homestead: game/home/home-world.ts). */
  plotsNear(x: number, y: number, r: number): number {
    return this.plots.filter((p) => Math.abs(p.x - x) <= r && Math.abs(p.y - y) <= r).length;
  }

  /** What some plots of one crop give, by how well it is brought in, and the ground after it. */
  private bring(plots: Plot[], share: number): Item[] {
    const c = this.crop(plots[0])!, today = this.today(), dice = this.g.dice;
    // (Bees kept on the homestead set the fruit and the pulse the better: game/home/home-works.ts.)
    const h = this.homeOf(plots[0].x, plots[0].y), bees = c.kind !== 'grain' && !!h && this.s.homeWorks.flown(h.id) ? 1.12 : 1;
    const sum = plots.reduce((t, p) => t + bearing(p, c, today), 0) * c.n * share * bees;
    const n = Math.max(share >= 1 ? 1 : 0, Math.floor(sum) + (dice.random() < sum % 1 ? 1 : 0));
    const out: Item[] = [];
    const some = (def: string, q: number) => {
      for (const stack = itemDef(def).stack ?? 1; q > 0; q -= stack) out.push(makeItem(def, { qty: Math.min(q, stack) }));
    };
    if (c.kind === 'herb') {
      const it = n ? this.s.alchemy.make(c.id.slice(5), n) : null;
      if (it) out.push(it);
    } else {
      some(c.gives, n);
      if (c.saves) some(c.seed, Math.max(1, Math.round(plots.length * 1.2 * share)));
    }
    for (const p of plots) cleared(p, c);
    return out;
  }

  private async reap(x: number, y: number): Promise<string> {
    const p0 = this.plotAt(x, y)!, c = this.crop(p0)!, cut = c.kind === 'grain';
    const same = this.patch(x, y, (a, b) => this.ripe(this.plotAt(a, b)) && this.plotAt(a, b)!.crop === p0.crop);
    const done = await this.over(same, cut ? this.tool(REAP, REAP_BARE)! : c.tree ? LIFT * 4 : LIFT, cut ? `Reaping the ${c.name}` : `Gathering the ${c.name}`);
    if (!done.length) return '';
    const r = check(this.s.player!, c.kind === 'herb' ? 'herbalism' : 'agriculture', { difficulty: 10, now: this.g.time });
    const got = this.bring(done.map(([a, b]) => this.plotAt(a, b)!), REAPED[r.grade]);
    const words = got.map((it) => `${it.qty} ${it.qty === 1 ? itemDef(it.def).name : itemDef(it.def).plural ?? `${itemDef(it.def).name}s`}${it.ingName ? ` of ${c.name}` : ''}`);
    const left = this.stow(got);
    this.show();
    return `You ${cut ? 'reap and bind' : c.kind === 'herb' ? 'cut' : c.tree ? 'pick' : 'take up'} ${words.length ? [...new Set(words)].join(', ') : 'next to nothing'}${r.grade === 'fail' || r.grade === 'fumble' ? ' (a good part of it spoilt in the taking)' : ''}.${left.length ? ' What you cannot carry lies at your feet.' : ''}`;
  }

  // ---- The skill menu -------------------------------------------------------------------------------

  /** A plot, in words. */
  look(p: Plot): string {
    const c = this.crop(p), bits: string[] = [];
    if (c) {
      const g = p.grow ?? 0, kept = bearing(p, c, this.today());
      bits.push(`${cap(c.name)}, ${stageWord(p, c)}${!p.dead && g < 1 ? ` (${Math.round(g * 100)} in 100)` : ''}.`);
      if (!p.dead) bits.push(kept > 0.9 ? 'It promises well.' : kept > 0.6 ? 'It will give a fair crop.' : kept > 0.35 ? 'It will give a thin crop.' : 'It will hardly be worth the taking.');
    } else bits.push(`${p.bed ? 'A garden bed' : 'Tilled ground'}, bare${p.last ? `; it last bore ${cropOf({ crop: p.last })?.name ?? 'a crop'}` : ''}.`);
    bits.push(`The soil is ${p.soil > 0.95 ? 'rich' : p.soil > 0.75 ? 'good' : p.soil > 0.5 ? 'middling' : p.soil > 0.35 ? 'poor' : 'worn out'}, and ${p.wet < 0.15 ? 'parched' : p.wet < 0.3 ? 'dry' : p.wet > 0.85 ? 'wet through' : 'moist'}; ${p.weeds > 0.6 ? 'it is choked with weeds' : p.weeds > 0.3 ? 'weeds stand thick in it' : p.weeds > 0.1 ? 'a few weeds have come up' : 'it is clean of weeds'}.`);
    return bits.join(' ');
  }

  /** What is seen at a tile of the fields, for the look of it (game/session-wiring.ts); null if it is none of the wanderer's. */
  words(x: number, y: number): string | null {
    const p = this.plotAt(x, y), c = p && this.crop(p);
    return p && c ? `${c.name}, ${stageWord(p, c)}` : null;
  }

  actions(x: number, y: number): TileAction[] {
    const g = this.g, out: TileAction[] = [];
    if (this.s.state.mode !== 'local' || g.z !== null || !this.homeOf(x, y)) return out;
    const p = this.plotAt(x, y);
    if (this.count('plough') && !p?.crop && !p?.bed && !this.s.homesteads.planAt(x, y)) out.push({ id: 'farm:plough', label: 'Plough the ground here (Agriculture, five paces by five)', why: this.whyNoPlough(x, y) });
    if (!p) {
      const gr = GROUND_TILES[g.map.ground(x, y)]?.name ?? '';
      if (!(gr in SOIL) || this.s.homesteads.planAt(x, y)) return out;
      const why = this.whyNoTill(x, y) ?? (this.tool(TILL) === null ? 'You need a hoe or a spade.' : this.s.skyNow.frozen || this.s.skyNow.snowCm >= 3 ? 'The ground is frozen hard.' : null);
      out.push({ id: 'farm:till', label: 'Break the ground here for a field (Agriculture, three paces by three)', why });
      out.push({ id: 'farm:bed', label: 'Dig garden beds here (Agriculture; for vegetables, spices and herbs)', why });
      return out;
    }
    const c = this.crop(p);
    out.push({ id: 'farm:look', label: `Look over the ${c ? c.name : p.bed ? 'garden bed' : 'field'}` });
    if (this.ripe(p)) out.push({ id: 'farm:reap', label: `${c!.kind === 'grain' ? 'Reap' : c!.kind === 'herb' ? 'Cut' : 'Gather in'} the ${c!.name} (${c!.kind === 'herb' ? 'Herbalism' : 'Agriculture'})` });
    if (p.weeds > 0.05) out.push({ id: 'farm:weed', label: `Weed about here${this.tool(WEED) ? '' : ' (by hand; a hoe is quicker)'}` });
    const h = this.homeOf(x, y)!, heap = this.s.stock.dung[h.id] ?? 0;
    if (heap >= DUNG_TILE && p.soil < SOIL_MOST - 0.02) out.push({ id: 'farm:dung', label: `Dig in dung from the heap (enough for ${Math.floor(heap / DUNG_TILE)} paces)`, why: this.tool(TILL) === null ? 'You need a spade or a hoe.' : null });
    if (c && !p.dead && p.wet < 0.5) out.push({ id: 'farm:water', label: 'Water the rows here', why: this.whyNoWater(x, y) });
    if (c && !this.ripe(p)) out.push({ id: 'farm:clear', label: p.dead ? `Clear away the dead ${c.name}` : `${c.tree ? 'Grub up' : 'Dig in'} the ${c.name}, and clear the ground` });
    if (!c) {
      const seeds = this.seeds(p);
      for (const q of seeds) {
        const w = this.ripeWords(q.c);
        out.push({ id: `farm:sow:${q.id}`, label: `${q.c.perennial ? 'Plant' : 'Sow'} ${q.c.name}${w.when ? ` (${w.when})` : ''}`, why: this.s.skyNow.frozen || this.s.skyNow.snowCm >= 3 ? 'The ground is frozen hard.' : w.why });
      }
      if (!seeds.length) out.push({ id: 'farm:sow', label: 'Sow here', why: `You have no seed: the markets sell it${p.bed ? ', and a fresh herb with its root can be planted' : ''}.` });
      out.push({ id: 'farm:leave', label: 'Let this ground go back to grass' });
    }
    return out;
  }

  async act(id: string, x: number, y: number): Promise<void> {
    const a = this.actions(x, y).find((t) => t.id === id), p = this.plotAt(x, y);
    if (!a) return;
    if (a.why) return this.s.say(a.why);
    let said = '';
    if (id === 'farm:till' || id === 'farm:bed') said = await this.till(x, y, id === 'farm:bed');
    else if (id === 'farm:plough') said = await this.plough(x, y);
    else if (!p) return;
    else if (id === 'farm:look') said = this.look(p);
    else if (id.startsWith('farm:sow:')) said = await this.sow(x, y, id.slice(9));
    else if (id === 'farm:weed') said = await this.weed(x, y);
    else if (id === 'farm:water') said = await this.water(x, y);
    else if (id === 'farm:dung') said = await this.spread(x, y);
    else if (id === 'farm:reap') said = await this.reap(x, y);
    else if (id === 'farm:clear') {
      const crop = p.crop, dead = !!p.dead;
      const done = await this.over(this.patch(x, y, (q, r) => this.plotAt(q, r)?.crop === crop && !!this.plotAt(q, r)?.dead === dead), 60, 'Clearing the ground');
      // (Dug in, it feeds the ground a little: rules/farming.ts, `cleared`.)
      for (const [q, r] of done) {
        const t = this.plotAt(q, r)!;
        t.dead ??= 'rot';
        cleared(t, this.crop(t)!);
      }
      said = done.length ? 'You dig it in, and the ground is bare again.' : '';
    } else if (id === 'farm:leave') {
      const gone = this.patch(x, y, (q, r) => !!this.plotAt(q, r) && !this.plotAt(q, r)!.crop);
      for (const [q, r] of gone) {
        this.at.delete(this.key(q, r));
        this.g.map.setGroundKept(q, r, G('grass'));
      }
      this.plots = this.plots.filter((q) => this.at.get(this.key(q.x, q.y)) === q);
      said = 'You leave the ground to the grass.';
    }
    this.show();
    this.g.refresh();
    if (said) this.s.say(said);
  }

  // ---- Beasts among the crops, and dung from them ------------------------------------------------------

  /** Beasts in the crops (game/home/livestock.ts): so many tiles of those given eaten down, so hard (0 to 1). The crop they were at, or null. */
  eaten(tiles: string[], n: number, hard: number, dice: () => number): string | null {
    const up = tiles.map((k) => this.at.get(k)).filter((p): p is Plot => !!p?.crop && !p.dead && (p.grow ?? 0) > 0.1);
    let what: string | null = null;
    for (; n > 0 && up.length; n--) {
      const p = up.splice(Math.floor(dice() * up.length), 1)[0], c = this.crop(p);
      if (!c) continue;
      what ??= c.name;
      p.health = Math.max(0, (p.health ?? 1) - hard);
      p.grow = Math.max(0.1, (p.grow ?? 0) - hard * 0.6);
      if (p.health <= 0) p.dead = 'eaten';
    }
    return what;
  }

  /** Dung from the homestead's pens dug in about a tile. */
  private async spread(x: number, y: number): Promise<string> {
    const h = this.homeOf(x, y)!, heap = this.s.stock.dung[h.id] ?? 0;
    const tiles = this.patch(x, y, (a, b) => (this.plotAt(a, b)?.soil ?? 9) < SOIL_MOST - 0.02).slice(0, Math.floor(heap / DUNG_TILE));
    const done = await this.over(tiles, 240, 'Dunging the ground');
    for (const [a, b] of done) {
      const p = this.plotAt(a, b)!;
      p.soil = Math.min(SOIL_MOST, p.soil + DUNG_SOIL);
    }
    this.s.stock.dung[h.id] = heap - done.length * DUNG_TILE;
    return done.length ? `You cart dung from the heap and dig it into ${done.length} paces of ground.` : '';
  }

  // ---- Magic, and hired hands -----------------------------------------------------------------------

  /** Green Growth over the wanderer's own crops (game/magic/loose-ends.ts): a third of their growth at a stroke, and in good heart. How many. */
  bless(tiles: [number, number][]): number {
    let n = 0;
    for (const [x, y] of tiles) {
      const p = this.plotAt(x, y);
      if (!p?.crop || p.dead) continue;
      p.grow = Math.min(1, (p.grow ?? 0) + 0.34);
      p.health = 1;
      p.hand = Math.min(1.25, (p.hand ?? 1) + 0.15);
      n++;
    }
    if (n) this.show();
    return n;
  }

  /** Hands left at a homestead with nothing to build (game/home/hands.ts): so many hours of work among its fields. What they did, if it is worth telling. */
  handsTend(homeId: string, hours: number): string | null {
    const h = this.s.homesteads.list.find((q) => q.id === homeId);
    if (!h) return null;
    let left = hours * 3600;
    const mine = this.plots.filter((p) => chebXY(p.x, p.y, h.x, h.y) <= HOME_R), got = new Map<string, number>();
    for (const p of mine.filter((q) => this.ripe(q))) {
      const c = this.crop(p)!;
      // (The herbs they leave: they do not know them.)
      if (c.kind === 'herb') continue;
      left -= c.kind === 'grain' ? REAP[1][1] : LIFT;
      if (left < 0) break;
      const items = this.bring([p], 0.95);
      this.g.ground.put(p.x, p.y, items);
      got.set(c.name, (got.get(c.name) ?? 0) + 1);
    }
    for (const p of mine.filter((q) => q.weeds > 0.15).sort((a, b) => b.weeds - a.weeds)) {
      left -= WEED[0][1];
      if (left < 0) break;
      p.weeds = 0;
    }
    if (got.size) this.show();
    return got.size ? `Your hired hands have brought in the ${[...got.keys()].join(' and the ')}: it lies where it grew.` : null;
  }

  // ---- As time passes -------------------------------------------------------------------------------

  /** A day's weather at a homestead: its own, wherever the wanderer is. */
  dayAt(homeId: string, day: number): FieldDay {
    return this.weather(this.clim[homeId] ?? this.s.weather.point, day);
  }

  private weather(own: ClimatePoint, day: number): FieldDay {
    // (Under what lies on the world now: game/story/cataclysm.ts.)
    const c = this.s.cataclysm.climate(own.lon, own.lat, own), w = this.s.weather, at = HOURS.map((h) => weatherAt(w.seed, c, w.clock, day * 24 + h)), t = at.map((q) => q.tempC);
    return { mean: t.reduce((a, b) => a + b, 0) / t.length, low: Math.min(...t), rainMm: (at.reduce((n, q) => n + q.rainMm, 0) * 24) / HOURS.length, light: daylight(c.lat, dayOfYear(day * DAY)) };
  }

  tick(_now: number): void {
    const today = this.today();
    const near = this.s.state.mode === 'local' ? this.homeOf(this.g.px, this.g.py) : undefined;
    if (near) this.clim[near.id] = this.s.weather.point;
    if (!this.plots.length) {
      this.day = today;
      return;
    }
    if (this.day < 0) this.day = today;
    const from = Math.max(this.day, today - DAYS_MOST);
    if (from < today) {
      const died = new Map<string, string>(), ripe = new Set<string>();
      for (const h of this.s.homesteads.list) {
        const mine = this.plots.filter((p) => chebXY(p.x, p.y, h.x, h.y) <= HOME_R).map((p) => ({ p, c: this.crop(p) })), clim = this.clim[h.id] ?? this.s.weather.point;
        if (!mine.length) continue;
        for (let d = from; d < today; d++) {
          const w = this.weather(clim, d);
          for (const { p, c } of mine) {
            const was = p.dead, before = this.ripe(p);
            passDay(p, w, c);
            // The blight has come to it (game/story/cataclysm.ts).
            if (c && !p.dead && this.s.cataclysm.blights(clim.lon, clim.lat, `${p.x},${p.y}`, d)) p.dead = 'rot';
            if (h !== near || !c) continue;
            if (p.dead && !was) died.set(c.name, p.dead);
            else if (!before && this.ripe(p)) ripe.add(c.name);
          }
        }
      }
      this.day = today;
      for (const [name, how] of died) this.s.say(how === 'frost' ? `The night's frost has killed the ${name}.` : how === 'drought' ? `The ${name} have withered for want of water.`.replace(/^The (wheat|rye|barley|maize|millet|garlic|saffron|cumin|mustard|coriander|caraway|pepper) have/, 'The $1 has') : this.s.cataclysm.here() && this.s.cataclysm.d.now?.kind === 'blight' ? `The ${name}: grey from the root up, and soft. The blight has come to your fields.` : `The ${name} left standing: gone over and spoilt.`);
      if (ripe.size) this.s.say(`In your fields, ripe: the ${[...ripe].join(', the ')}.`);
    }
    this.show();
  }

  /** The look of a plot's crop on the map. */
  private tile(p: Plot): number {
    const c = this.crop(p), g = p.grow ?? 0;
    if (!c || g < 0.12) return 0;
    if (p.dead) return objectId('patch_bare') ?? 0;
    if (c.kind === 'grain' || c.id === 'maize') return g < 0.3 ? 0 : objectId('crops') ?? 0;
    if (c.tree) return objectId(g < 0.3 ? 'patch_bare' : 'apple_tree') ?? 0;
    if (c.kind === 'fruit') return objectId(g < 0.2 ? 'patch_bare' : 'vines') ?? 0;
    return objectId(c.kind === 'herb' && g < 0.4 ? 'patch_bare' : g < 0.35 ? 'ferns' : 'herb_patch') ?? 0;
  }

  /** Puts the crops on the map as they now stand. */
  /** Weeded, all of it, by one who does it in the night (game/fey/fey.ts). */
  weeded(): void {
    let n = 0;
    for (const p of this.plots) if (p.weeds > 0.02) {
      p.weeds = 0;
      n++;
    }
    if (n) this.show();
  }

  private show(): void {
    const g = this.g;
    if (this.s.state.mode !== 'local') return;
    let n = 0;
    for (const p of this.plots) {
      if (!g.map.loaded(p.x, p.y)) continue;
      const want = this.tile(p), on = g.map.objectAt(p.x, p.y, null);
      if (on === want || (on && !/^(crops|herb_patch|ferns|patch_bare|vines|apple_tree)$/.test(OBJECT_TILES[on]?.name ?? ''))) continue;
      // (Nothing solid grows up under anyone's feet.)
      if (!OBJECT_TILES[want]?.pass && ((g.px === p.x && g.py === p.y) || g.personAt(p.x, p.y, null) || this.s.fauna.at(p.x, p.y))) continue;
      g.map.setObjectAt(p.x, p.y, null, want);
      n++;
    }
    if (n) g.refresh();
  }

  // ---- Saving ---------------------------------------------------------------------------------------

  export(): FarmSave {
    return this.plots.length || Object.keys(this.clim).length ? { farms: { day: this.day, plots: this.plots.map((p) => ({ ...p })), clim: { ...this.clim } } } : {};
  }

  import(d: FarmSave | undefined): void {
    this.plots = [];
    this.at.clear();
    for (const p of d?.farms?.plots ?? []) this.add({ ...p });
    this.day = d?.farms?.day ?? -1;
    this.clim = { ...(d?.farms?.clim ?? {}) };
  }
}
