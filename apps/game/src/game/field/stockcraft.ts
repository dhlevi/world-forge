/**
 * What is done with a homestead's beasts and its fences (docs/design/homestead.md, H5), from the skill menu:
 * the beasts led and let go, milked, gathered from, slaughtered and sold; fences run from post to post,
 * and gates hung in them; hay mown for the winter. The beasts themselves are in game/livestock.ts.
 *
 * - **A fence** is started at one tile and run to another, straight or round one corner, of poles (one to
 *   two paces; a log splits into four, with an axe). What already stands in the way (a tree, a wall) is
 *   made part of it. The last post stays marked, to run on from.
 * - **Hay** is mown in the growing months from the homestead's own grass, three paces by three, with a
 *   scythe or a sickle; it is some weeks before the same grass can be mown again.
 *
 * Proposed numbers, to tune in play.
 */
import { GROUND_TILES, objectId, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { check } from '../../actors/checks';
import { Inventory } from '../../actors/items/inventory';
import { makeItem } from '../../actors/items/item';
import { moneyText, Skills } from '../../actors/components/index';
import { condWord, GRASS, LED_MOST, sellShare, STOCK, STOCK_BY_ITEM, stockItem, type Beast } from '../../rules/husbandry';
import { FLATTENED } from '../../rules/hauling';
import { skillPace } from '../../rules/homestead';
import { itemDef } from '../../actors/items/defs';
import { chebXY } from '../../util';
import type { TileAction } from './fieldcraft';
import { FieldWork } from './fieldwork';

const FENCE_MIN = 12, FENCE_LONGEST = 30, LOG_POLES = 4;
/** Hay from a tile of good grass, the minutes a tile by the tool, and the days before it can be mown again. */
const HAY_TILE = 0.7, MOW: [string, number][] = [['scythe', 1.5], ['sickle', 5]], MOW_AGAIN = 40;
/** What milk is carried in. */
const MILK_IN = ['bucket', 'cooking_pot', 'jug', 'bowl'];
const BLADES = ['knife', 'dagger', 'axe', 'hatchet', 'machete', 'stone_knife'];

export class Stockcraft extends FieldWork {
  static readonly PREFIXES = /^(stock|fence|hay):/;
  /** The post a fence is being run from. */
  post: [number, number] | null = null;
  /** Grass mown, by tile: the day. */
  mown = new Map<string, number>();

  private get stock() {
    return this.s.stock;
  }

  private today(): number {
    return Math.floor(this.g.time / 86400);
  }

  // ---- Fences ---------------------------------------------------------------------------------------

  /** Why a post cannot be set at a tile, or null. */
  private whyNoPost(x: number, y: number): string | null {
    const g = this.g;
    if (!this.s.homesteads.at(x, y)) return 'Only on the ground of your homestead.';
    if (this.s.farms.plotAt(x, y)) return 'There is a field in the way: run it round.';
    if (!g.map.passableAt(x, y, null)) return null;
    const gr = GROUND_TILES[g.map.ground(x, y)], on = this.objName(x, y);
    if (gr?.water) return 'There is water in the way.';
    if (gr?.name.startsWith('floor_') || /^(door|gate)_open$/.test(on)) return 'There is a house in the way.';
    return FLATTENED.has(on) || /^(bush|scrub|dead_bush|stump)$/.test(on) ? null : 'There is something in the way.';
  }

  /** The tiles of a fence from the marked post to one: straight, or the longer way first and then round a corner. */
  private line(x: number, y: number): [number, number][] {
    if (!this.post) return [];
    const [px, py] = this.post, out: [number, number][] = [[px, py]], xFirst = Math.abs(x - px) >= Math.abs(y - py);
    const along = (from: number, to: number, put: (v: number) => [number, number]) => {
      for (let v = from; v !== to;) out.push(put((v += Math.sign(to - v))));
    };
    if (xFirst) {
      along(px, x, (v) => [v, py]);
      along(py, y, (v) => [x, v]);
    } else {
      along(py, y, (v) => [px, v]);
      along(px, x, (v) => [v, y]);
    }
    return out;
  }

  /** Poles at hand: with an axe, a log is as good as four. */
  private poles(): number {
    const W = this.s.homeWorks;
    return W.have('pole') + (this.count('axe') || this.count('hatchet') || this.count('stone_axe') ? W.have('log') * LOG_POLES : 0);
  }

  private usePoles(n: number): void {
    const W = this.s.homeWorks, own = Math.min(n, W.have('pole'));
    if (own) W.spendAt('pole', own);
    if (n <= own) return;
    const logs = Math.ceil((n - own) / LOG_POLES), over = logs * LOG_POLES - (n - own);
    W.spendAt('log', logs);
    if (over) this.g.ground.put(this.g.px, this.g.py, [makeItem('pole', { qty: over })]);
  }

  private plan(x: number, y: number): { tiles: [number, number][]; poles: number; why: string | null } {
    const all = this.line(x, y), tiles = all.filter(([a, b]) => this.g.map.passableAt(a, b, null)), poles = Math.ceil(tiles.length / 2);
    const bad = all.map(([a, b]) => this.whyNoPost(a, b)).find(Boolean) ?? null;
    return { tiles, poles, why: bad ?? (all.length > FENCE_LONGEST ? 'That is too long to run at one go.' : !tiles.length ? 'It is fenced already.' : this.poles() < poles ? `It wants ${poles} poles, carried or beside you (a log splits into ${LOG_POLES}, with an axe): you have ${this.poles()}.` : null) };
  }

  private fenceActions(x: number, y: number): TileAction[] {
    const g = this.g, out: TileAction[] = [], on = this.objName(x, y);
    if (!this.s.homesteads.at(x, y)) return out;
    if (on === 'fence') {
      out.push({ id: 'fence:gate', label: 'Hang a gate here (2 poles or planks)', why: this.poles() >= 2 || this.s.homeWorks.have('plank') >= 2 ? null : 'You need 2 poles or planks.' });
      out.push({ id: 'fence:pull', label: 'Pull up the fence here' });
    }
    if (/^gate(_open)?$/.test(on)) out.push({ id: 'fence:pull', label: 'Take down the gate' });
    if (this.post && (x !== this.post[0] || y !== this.post[1])) {
      const p = this.plan(x, y);
      out.push({ id: 'fence:run', label: `Run the fence from the marked post to here (${p.tiles.length} paces, ${p.poles} poles; Carpentry)`, why: p.why });
    }
    if (!this.post && (g.map.passable(x, y) || on === 'fence') && this.whyNoPost(x, y) === null && !this.s.homesteads.planAt(x, y)) out.push({ id: 'fence:start', label: 'Mark a post here, to run a fence from' });
    else if (this.post) out.push({ id: 'fence:stop', label: 'Leave off fencing (the marked post forgotten)' });
    return out;
  }

  private async run(x: number, y: number): Promise<string> {
    const g = this.g, p = this.plan(x, y), each = (FENCE_MIN * 60) / skillPace(this.s.player?.get(Skills)?.effective('carpentry') ?? 0);
    const secs = Math.round(p.tiles.length * each), t0 = g.time;
    const r = await this.s.field.work(secs, 'Fencing');
    const done = r.done ? p.tiles : p.tiles.slice(0, Math.floor((p.tiles.length * (r.spent ?? g.time - t0)) / secs));
    if (!done.length) return '';
    const mine = (a: number, b: number) => done.some(([q, w]) => q === a && w === b);
    let set = 0;
    for (const [a, b] of done) {
      if (g.px === a && g.py === b) this.s.homeWorks.aside(a, b, mine);
      const beast = this.s.fauna.at(a, b);
      if (beast) this.s.fauna.shoo(a, b, g);
      const who = g.personAt(a, b, null);
      if (who || (g.px === a && g.py === b) || this.s.fauna.at(a, b)) continue;
      g.map.setObject(a, b, objectId('fence')!);
      set++;
    }
    this.usePoles(Math.min(this.poles(), Math.ceil(set / 2)));
    this.post = r.done ? [x, y] : done[done.length - 1];
    this.stock.dirty = true;
    g.refresh();
    return `You set ${set} paces of fence.${set < done.length ? ' There was something standing in the way of the rest.' : ''}${r.done ? ' The last post is marked, to run on from.' : ''}`;
  }

  // ---- Hay ------------------------------------------------------------------------------------------

  private mowable(x: number, y: number): boolean {
    const g = this.g, at = this.mown.get(`${x},${y}`);
    return !!this.s.homesteads.at(x, y) && (GRASS[GROUND_TILES[g.map.ground(x, y)]?.name ?? ''] ?? 0) >= 0.5 && /^(none|tall_grass|flowers)$/.test(this.objName(x, y)) && (at === undefined || this.today() - at >= MOW_AGAIN);
  }

  private hayActions(x: number, y: number): TileAction[] {
    if (!this.mowable(x, y) || !MOW.some(([id]) => this.count(id))) return [];
    const sky = this.s.skyNow, warm = this.s.weather.climate;
    const why = this.s.indoors() ? 'There is no grass here.' : sky.snowCm > 0 || sky.season === 'winter' && warm.cold < 6 ? 'There is no grass worth mowing in the winter.' : sky.w.rainMm > 0.3 ? 'Not in the rain: it would rot where it lay.' : null;
    return [{ id: 'hay:mow', label: 'Mow hay here (Agriculture, three paces by three)', why }];
  }

  private async mow(x: number, y: number): Promise<string> {
    const g = this.g, tiles: [number, number][] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (this.mowable(x + dx, y + dy)) tiles.push([x + dx, y + dy]);
    const each = MOW.find(([id]) => this.count(id))![1] / skillPace(this.s.player?.get(Skills)?.effective('agriculture') ?? 0);
    if (!(await this.spend(Math.round(tiles.length * each * 60 + 600), 'Mowing hay'))) return '';
    let sum = 0;
    for (const [a, b] of tiles) {
      const tall = this.objName(a, b) === 'tall_grass';
      sum += HAY_TILE * (GRASS[GROUND_TILES[g.map.ground(a, b)].name] ?? 0) * (tall ? 2 : 1);
      if (g.map.objectAt(a, b, null)) g.map.setObject(a, b, 0);
      this.mown.set(`${a},${b}`, this.today());
    }
    const n = Math.max(1, Math.round(sum));
    g.ground.put(g.px, g.py, [makeItem('hay', { qty: n })]);
    return `You mow, turn and tie ${n} bundle${n > 1 ? 's' : ''} of hay, and leave ${n > 1 ? 'them' : 'it'} lying. Your beasts will find what lies on the homestead when the grass fails.`;
  }

  // ---- The beasts ---------------------------------------------------------------------------------------

  /** A beast, in words. */
  look(b: Beast): string[] {
    const k = STOCK[b.kind], today = this.today(), out = [`Your ${this.stock.name(b)}, ${condWord(b.cond)}.`], bits: string[] = [];
    const age = this.stock.age(b);
    bits.push(age < 60 ? `${Math.max(1, Math.round(age / 7))} weeks old` : age < 730 ? `${Math.round(age / 30)} months old` : `${Math.floor(age / 365)} years old`);
    if (b.due !== undefined && b.due - today < k.carries * 0.6) bits.push(`heavy with young (some ${Math.max(1, Math.round((b.due - today) / 7))} weeks to go)`);
    if ((b.milk ?? 0) >= 1) bits.push('her bag full of milk');
    if (b.led) bits.push('on a halter, following you');
    out.push(`${bits.join('; ')}.`.replace(/^./, (c) => c.toUpperCase()));
    const h = this.s.homesteads.list.find((q) => q.id === b.home), pen = h && this.stock.pens[h.id]?.[b.pen ?? -1];
    if (pen) out.push(pen.open ? 'There is no fence to keep it from straying.' : `Its pen is ${pen.tiles} paces of ground${pen.water || pen.works.some((w) => this.s.homeWorks.list.some((q) => q.id === w && q.kind === 'trough')) ? '' : ', with no water in it'}.`);
    return out;
  }

  /** What the drovers here would give for a beast. */
  private price(b: Beast): number {
    const k = STOCK[b.kind], m = this.s.markets.here();
    return Math.max(1, Math.round(k.price[b.female ? 0 : 1] * sellShare(b.cond, this.stock.age(b) / k.grown) * this.s.markets.itemFactor(itemDef(stockItem(b.kind, b.female)), m).factor));
  }

  private beastActions(x: number, y: number): TileAction[] {
    const b = this.stock.at(x, y), out: TileAction[] = [];
    if (!b) return out;
    const k = STOCK[b.kind], name = this.stock.name(b), home = this.s.homesteads.at(this.g.px, this.g.py);
    if (b.led) out.push({ id: 'stock:loose', label: `Let the ${name} go here, on your ground`, why: home ? null : 'Only at your homestead.' });
    else if (k.carried) out.push({ id: 'stock:catch', label: `Catch the ${name}, and carry it`, why: this.stock.grown(b) ? null : 'It is too young to be taken from the rest.' });
    else out.push({ id: 'stock:lead', label: `Put a halter on the ${name}, and lead it`, why: this.stock.full ? `You have ${LED_MOST} on the halter already.` : null });
    if (b.female && k.milk && this.stock.grown(b)) out.push({ id: 'stock:milk', label: `Milk the ${name} (Animal handling)`, why: (b.lact ?? 0) <= this.today() ? 'She is dry: she gives milk after she has young.' : (b.milk ?? 0) < 1 ? 'She has been milked: leave her till tomorrow.' : MILK_IN.some((i) => this.count(i)) ? null : 'You need something to milk into: a bucket, a pot or a jug.' });
    if (b.eggs) out.push({ id: 'stock:eggs', label: `Look for eggs where the ${name} has been` });
    if (b.led && this.s.justice.settlement() && this.s.markets.here()) out.push({ id: 'stock:sell', label: `Sell the ${name} to the drovers here (${moneyText(this.price(b))})` });
    out.push({ id: 'stock:kill', label: `Slaughter the ${name}`, why: BLADES.some((i) => this.count(i)) ? null : 'You need a blade.' });
    return out;
  }

  actions(x: number, y: number): TileAction[] {
    const g = this.g;
    if (this.s.state.mode !== 'local' || g.z !== null) return [];
    const out = [...this.beastActions(x, y), ...this.fenceActions(x, y), ...this.hayActions(x, y)];
    // Poultry carried, set down on one's own ground.
    if (this.s.homesteads.at(x, y) && g.map.passable(x, y)) {
      const birds = (this.inv?.d.items ?? []).filter((i) => STOCK_BY_ITEM.has(i.def));
      if (birds.length) out.push({ id: 'stock:down', label: `Untie the ${birds.length > 1 ? 'birds' : itemDef(birds[0].def).name} you carry, and let ${birds.length > 1 ? 'them' : 'it'} go here` });
    }
    return out;
  }

  async act(id: string, x: number, y: number): Promise<void> {
    const g = this.g, a = this.actions(x, y).find((t) => t.id === id), me = this.s.player, inv = me?.get(Inventory);
    if (!a || !me || !inv) return;
    if (a.why) return this.s.say(a.why);
    let said = '';
    if (id === 'fence:start') {
      this.post = [x, y];
      said = 'You mark where the first post will go. Choose where the fence is to run to: straight, or round one corner.';
    } else if (id === 'fence:stop') {
      this.post = null;
      said = 'You leave off fencing.';
    } else if (id === 'fence:run') said = await this.run(x, y);
    else if (id === 'fence:gate') {
      if (!(await this.spend(40 * 60, 'Hanging a gate'))) return;
      if (this.s.homeWorks.have('plank') >= 2) this.s.homeWorks.spendAt('plank', 2);
      else this.usePoles(2);
      g.map.setObject(x, y, objectId('gate')!);
      said = 'You hang a gate in the fence. Shut it behind you, or your beasts will be out.';
    } else if (id === 'fence:pull') {
      if (!(await this.spend(5 * 60, 'Pulling up the fence'))) return;
      const gate = /^gate/.test(OBJECT_TILES[g.map.objectAt(x, y, null)]?.name ?? '');
      g.map.setObject(x, y, 0);
      if (gate || g.dice.random() < 0.5) g.ground.put(x, y, [makeItem('pole')]);
      said = gate ? 'You take the gate down.' : 'You pull up a length of the fence.';
    } else if (id === 'hay:mow') said = await this.mow(x, y);
    else if (id === 'stock:down') {
      const birds = inv.d.items.filter((i) => STOCK_BY_ITEM.has(i.def)), h = this.s.homesteads.at(x, y)!;
      let n = 0;
      for (const it of birds) {
        const k = STOCK_BY_ITEM.get(it.def)!;
        inv.drop(it.uid);
        for (let i = 0; i < it.qty; i++, n++) this.stock.add(k.kind, k.female, { home: h.id, x, y });
      }
      me.changed();
      said = `You untie ${n > 1 ? `the ${n} birds` : 'the bird'}, and ${n > 1 ? 'they shake themselves and begin' : 'it shakes itself and begins'} to scratch about.`;
    } else if (id.startsWith('stock:')) said = await this.handle(id.slice(6), this.stock.at(x, y)!, x, y);
    if (/^(fence|stock):/.test(id)) {
      this.stock.dirty = true;
      this.stock.tick(g.time);
    }
    me.changed();
    g.refresh();
    if (said) this.s.say(said);
  }

  private async handle(what: string, b: Beast, x: number, y: number): Promise<string> {
    const g = this.g, me = this.s.player!, inv = me.need(Inventory), name = this.stock.name(b), k = STOCK[b.kind];
    if (what === 'lead') {
      g.time += 60;
      this.stock.lead(b);
      return `You put a halter on the ${name}. ${b.female ? 'She' : 'He'} comes along behind you.`;
    }
    if (what === 'loose') {
      const h = this.s.homesteads.at(g.px, g.py)!;
      this.stock.loose(b, h);
      return `You slip the halter off the ${name}, and ${b.female ? 'she' : 'he'} puts ${b.female ? 'her' : 'his'} head down to the grass.`;
    }
    if (what === 'catch') {
      const r = check(me, 'animals', { difficulty: 5, now: g.time });
      g.time += 90;
      if (!r.ok) return `The ${name} gets away from you in a flurry of feathers.`;
      this.stock.remove(b);
      const left = this.stow([makeItem(stockItem(b.kind, b.female))]);
      return `You catch the ${name} and tie its legs.${left.length ? ' You have no room for it, and set it down.' : ''}`;
    }
    if (what === 'milk') {
      if (!(await this.spend(12 * 60, `Milking the ${name}`))) return '';
      const r = check(me, 'animals', { difficulty: 10, now: g.time }), full = Math.floor(b.milk ?? 0);
      const n = Math.max(r.ok ? 1 : 0, Math.round(full * { fine: 1, success: 1, near: 0.8, fail: 0.5, fumble: 0 }[r.grade]));
      b.milk = r.grade === 'fumble' ? 0 : (b.milk ?? 0) - full;
      if (!n) return `The ${name} kicks the vessel over, and the milk is lost.`;
      const left = this.stow([makeItem('milk', { qty: n })]);
      return `You milk the ${name}: ${n} jug${n > 1 ? 's' : ''}.${left.length ? ' What you cannot carry you set down.' : ''}`;
    }
    if (what === 'eggs') {
      const n = b.eggs ?? 0;
      g.time += 240;
      b.eggs = 0;
      this.stow([makeItem('egg', { qty: n })]);
      return `You find ${n === 1 ? 'an egg' : `${n} eggs`} in the grass.`;
    }
    if (what === 'sell') {
      const coin = this.price(b);
      this.stock.remove(b);
      inv.earn(coin);
      g.time += 600;
      return `A drover looks the ${name} over, feels ${b.female ? 'her' : 'his'} back, and counts out ${moneyText(coin)}.`;
    }
    // Slaughter.
    if (!(await this.spend((k.carried ? 3 : 15) * 60, `Slaughtering the ${name}`))) return '';
    const s = this.stock.animal(b)?.s, [cx, cy] = [b.x, b.y];
    this.stock.remove(b);
    if (s) this.s.fights.carcass(s, chebXY(cx, cy, g.px, g.py) <= 2 ? cx : x, chebXY(cx, cy, g.px, g.py) <= 2 ? cy : y, null);
    return `You kill the ${name}, quickly and well. Its carcass is to be butchered.`;
  }

  /** Hands left at the homestead (game/hands.ts) see to the beasts: the troughs filled, the eggs in. */
  handsTend(homeId: string): void {
    for (const w of this.s.homeWorks.of(homeId, 'trough')) if ((w.water ?? 0) < 2) w.water = 8;
  }
}
