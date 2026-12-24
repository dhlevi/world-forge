/**
 * Crafting in play (docs/design/crafting.md; the rules: rules/crafting.ts): what is at hand for the
 * work, the work itself a piece at a time, the benches hired at the workshops, shearing a sheep, and
 * cutting nettles for their fibre.
 *
 * - **At hand:** what the wanderer carries, what lies on the ground beside them (a log where it fell),
 *   and what their handcart or mule holds beside them. What is used is taken from where it lies;
 *   what is made goes into the pack, or, too heavy or with no room, on the ground at their feet.
 * - **The work** is timed as felling is (game/field/fieldcraft.ts, `work`): stopped by danger or the
 *   player, and kept to go on with.
 * - **Benches:** a craftsman of the trade lets the wanderer work at their bench for a fee by the hour
 *   (game/town/conversation.ts): a carpenter's bench, or a weaver's loom. It is theirs while they are in
 *   that town and the hours last.
 * - **Shearing** (Animal handling, with shears): a sheep in spring or summer, once a year. Sheep are
 *   someone's: shorn where anyone sees, it is theft.
 * - **Nettles** (Survival): cut on open ground from spring to autumn, for their fibre.
 * - **Boulders** (Masonry; stage 2): broken where they lie into blocks of the stone of the place
 *   (actors/items/stuff.ts), with a pick, or a hammer and wedges; a crowbar or a hammer alone will do,
 *   slowly. Loose stones are left where the boulder stood.
 *
 * Proposed numbers, to tune in play.
 */
import { cut, fitTo } from '../actors/items/fit';
import { G, GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { Health } from '../actors/health';
import { stoneOf, stuffWord } from '../actors/items/stuff';
import { check, type Grade } from '../actors/checks';
import { defOf, itemName, makeItem, ownWeight, type Item } from '../actors/items/item';
import { BEAST_BY_ITEM } from './economy/train';
import { QUALITIES } from '../actors/items/defs';
import { BENCHES, knows, make, plan, RECIPE, RECIPES, settable, engravable, type Plan, type Stock } from '../rules/crafting';
import { canWorkOut, knowsRecipe, recipeHours, WORK_OUT_ABOVE } from '../rules/teaching';
import { Learnt } from '../actors/components';
import { openGround } from './camp';
import type { TileAction } from './field/fieldcraft';
import { FieldWork } from './field/fieldwork';
import { chebXY } from '../util';

/** Fires to work beside (lit). */
const FIRES = new Set(['campfire', 'hearth', 'oven', 'brazier']);
/** Things heavier than this, borne in both hands, are left on the ground when made. */
const HEAVY_KG = 10;
/** The ground nettles grow on: meadow, rough grass and the woods' floor. */
const NETTLE_GROUND = new Set(['grass', 'grass_lush', 'grass_dry', 'mound', 'forest_floor', 'moss', 'jungle_floor']);
/** Minutes to shear a sheep, and to cut nettles. */
const SHEAR_MIN = 20, NETTLE_MIN = 30;
/** Minutes to break a boulder into blocks with proper tools (half again with makeshift ones), and the blocks it gives by the roll. */
const QUARRY_MIN = 150;
/** Quarrying bare rock out of doors (from play, 17 December 2026): minutes, and the ground it can be done on. */
const FACE_MIN = 360, QUARRY_GROUND = new Set(['rock', 'sandstone', 'lava_rock']);
const QUARRY_BLOCKS: Record<Grade, number> = { fumble: 0, fail: 0, near: 3, success: 4, fine: 5 };
/** A bench's fee an hour (copper), and the hours hired at a time. */
export const BENCH_FEE = 2, BENCH_HOURS = 4;
/** The trades that keep each bench (the first match). */
export const BENCH_TRADES: [RegExp, string][] = [
  [/carpenter|joiner|cooper|wright|turner|bowyer|woodcarver|woodworker/, 'carpenter'],
  [/weaver|tailor|seamstress|draper|clothier/, 'loom'],
  [/mason|stonecutter|quarr|sculptor|carver of stone/, 'mason'],
  [/archmage|\bmage\b|artificer/, 'artificer'],
  [/apothecary|alchemist/, 'alchemist'],
  // Smelting and gem cutting (crafting.md, Mining for metals and gems).
  [/jeweller|goldsmith|silversmith|lapidary|gem ?cutter/, 'jeweller'],
  [/smith|founder|smelter|farrier|armourer|cutler/, 'forge'],
];

/** The bench a trade keeps, if any. */
export const benchOf = (trade: string): string | null => BENCH_TRADES.find(([re]) => re.test(trade))?.[1] ?? null;

/** Where a thing at hand lies: carried, on the ground at a tile, or on a beast of the train. */
type Where = { at: 'pack' } | { at: 'ground'; x: number; y: number } | { at: 'train'; beast: number };

export interface CraftingData {
  /** A bench hired: its kind, the settlement, and until when (game seconds). */
  bench?: { kind: string; site: string; until: number };
  /** Sheep shorn, by their id: the year. */
  shorn?: Record<string, number>;
}

/** A recipe as the window shows it: the plan, and for decoration the thing carved. */
export interface CraftOption {
  key: string;
  plan: Plan;
  /** A taught recipe not yet learnt (docs/design/crafting.md, Learning): it can be worked out alone, or must be learnt. */
  unlearnt?: 'workout' | 'teach';
}

export class Crafting extends FieldWork {
  static readonly IDS = new Set(['craft', 'shear', 'nettles', 'quarry', 'quarry:face']);
  bench: CraftingData['bench'] | undefined;
  private shorn = new Map<string, number>();

  /** The year now (for shearing once a year). */
  private year(): number {
    return Math.floor(this.g.time / (365 * 86400));
  }

  // ---- At hand ----------------------------------------------------------------------------------

  /** Everything at hand, with where each lies. */
  private atHand(): { it: Item; where: Where }[] {
    const g = this.g, out: { it: Item; where: Where }[] = [];
    for (const it of this.inv?.d.items ?? []) if (!it.quest) out.push({ it, where: { at: 'pack' } });
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = g.px + dx, y = g.py + dy;
      for (const it of g.ground.at(x, y)) if (!it.owner) out.push({ it, where: { at: 'ground', x, y } });
    }
    const beasts = this.s.train.beside();
    beasts.forEach((b, i) => {
      for (const it of b.store.at(0, 0)) out.push({ it, where: { at: 'train', beast: i } });
    });
    return out;
  }

  /** The benches the wanderer has here (hired, in this town, the hours not run out). */
  benches(): string[] {
    const b = this.bench, town = this.s.justice.settlement();
    if (!b || b.until <= this.g.time) return [];
    return town && town.id === b.site ? [b.kind] : [];
  }

  private fireBeside(): boolean {
    const g = this.g;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (FIRES.has(OBJECT_TILES[g.map.objectAt(g.px + dx, g.py + dy, g.z)]?.name ?? '') && !this.s.homeWorks.at(g.px + dx, g.py + dy)) return true;
    const camp = g.camps.at(g.px, g.py);
    return !!camp?.fire.lit && chebXY(camp.x, camp.y, g.px, g.py) <= 1;
  }

  /** What is at hand for the rules. */
  stock(): Stock {
    const all = this.atHand().map((x) => x.it);
    const water = this.s.body.waterBeside() || all.some((i) => i.def === 'waterskin' && (i.uses ?? 0) > 0);
    // At a hired bench, a fire and water are to hand in the workshop.
    const benches = this.benches();
    return { items: () => all, benches, own: [...this.s.homesteads.pieces.benchesBeside(), ...this.s.homeWorks.benchesBeside(), ...this.s.hamlet.benchesBeside()], water: water || benches.length > 0, fire: this.fireBeside() || benches.length > 0 };
  }

  /** The recipes the wanderer knows, as the window shows them (decoration once for each thing that can be carved). */
  options(): CraftOption[] {
    const a = this.s.player;
    if (!a) return [];
    const st = this.stock(), out: CraftOption[] = [];
    const things = st.items().filter((i) => defOf(i).decor && !i.decorated);
    // Pieces of jewellery a stone could be set in (crafting.md, Jewellery).
    const pieces = st.items().filter((i) => settable(i));
    // And things that could be engraved.
    const metal = st.items().filter((i) => engravable(i));
    for (const r of RECIPES) {
      if (!knows(a, r)) continue;
      // A taught recipe not yet learnt: shown, with how it may be learnt.
      if (!knowsRecipe(a, r)) {
        const p = plan(a, r, st);
        const work = canWorkOut(a, r);
        out.push({ key: r.id, plan: { ...p, why: work ? `You have not learnt it; you could work it out yourself (${recipeHours(r) * 2} hours).` : `You have not learnt it: a master of the craft could teach you, or a book; or, ${WORK_OUT_ABOVE} better at the craft, you could work it out.` }, unlearnt: work ? 'workout' : 'teach' });
        continue;
      }
      if (r.decorate || r.setting) {
        const list = r.setting ? pieces : r.engrave ? metal : things;
        if (!list.length) out.push({ key: r.id, plan: plan(a, r, st) });
        for (const t of list) out.push({ key: `${r.id}:${t.uid}`, plan: plan(a, r, st, t) });
      } else out.push({ key: r.id, plan: plan(a, r, st) });
    }
    return out;
  }

  // ---- The work ---------------------------------------------------------------------------------

  /** Takes so many of a thing from where it lies. */
  private take(x: { it: Item; where: Where }, n: number): void {
    const { it, where } = x, g = this.g;
    if (where.at === 'pack') {
      const inv = this.inv!;
      if (n >= it.qty) inv.drop(it.uid);
      else it.qty -= n;
    } else if (where.at === 'ground') {
      if (n >= it.qty) g.ground.take(where.x, where.y, it.uid);
      else {
        it.qty -= n;
        g.ground.version++;
      }
    } else {
      const b = this.s.train.beside()[where.beast];
      if (b && n >= it.qty) b.store.take(0, 0, it.uid);
      else it.qty -= n;
    }
  }

  /** Puts made things away: into the pack, or on the ground at the wanderer's feet (the heavy ones always). Returns what was left on the ground. */
  private putAway(items: Item[]): Item[] {
    const inv = this.inv, left: Item[] = [];
    for (const it of items) {
      const d = defOf(it);
      const heavy = (d.hands === 2 && ownWeight({ ...it, qty: 1 }) >= HEAVY_KG);
      if (heavy || !inv || inv.stow(it)) left.push(it);
    }
    if (left.length) this.g.ground.put(this.g.px, this.g.py, left);
    this.s.player?.changed();
    return left;
  }

  /**
   * Makes a thing (`key`: a recipe's id, or "decorate:<uid>") so many times, each its own spell of
   * work and its own roll; stops at the first that cannot be done or is stopped. Returns how many were done.
   */
  async make(key: string, times = 1): Promise<number> {
    const a = this.s.player;
    const [id, uid] = key.split(':');
    const r = RECIPE.get(id);
    if (!a || !r) return 0;
    let done = 0;
    for (let i = 0; i < times; i++) {
      const hand = this.atHand();
      const target = uid ? hand.find((x) => x.it.uid === uid)?.it : undefined;
      const p = plan(a, r, this.stock(), target);
      if (p.why) {
        if (!done) this.s.say(p.why);
        break;
      }
      if (!(await this.spend(p.seconds, `${r.name}${times > 1 ? ` (${i + 1} of ${times})` : ''}`, `craft:${key}`))) break;
      // What lay at hand may have gone while the work went on.
      const again = plan(a, r, this.stock(), target);
      if (again.why) {
        this.s.say(again.why);
        break;
      }
      const m = make(a, again, this.g.time);
      // Good work as worship (docs/design/religion.md, R3: the faiths of craft).
      if (m.quality === 'masterwork' || m.quality === 'fine') this.s.devotion.deed(m.quality === 'masterwork' ? 'masterwork' : 'fineWork');
      for (const u of m.used) {
        const x = this.atHand().find((y) => y.it.uid === u.it.uid);
        if (x) this.take(x, u.n);
      }
      if (r.decorate && target) {
        const level = ({ fumble: 0, fail: 0, near: 1, success: 2, fine: 3 } as Record<Grade, number>)[m.grade];
        if (m.grade === 'fumble') target.quality = target.quality === 'masterwork' ? 'fine' : target.quality === 'fine' ? 'common' : 'poor';
        if (level) {
          // One of a stack is carved: it becomes a thing of its own.
          if (target.qty > 1) {
            const one = { ...target, uid: `${target.uid}d${this.g.time}`, qty: 1, decorated: level, loc: undefined };
            const x = this.atHand().find((y) => y.it.uid === target.uid);
            if (x) this.take(x, 1);
            this.putAway([one]);
          } else target.decorated = level;
        }
      }
      // A gemstone set (crafting.md, Jewellery): one of a stack becomes a piece of its own.
      if (r.setting && target && m.quality) {
        const gem = m.used[0]?.it;
        // A stone more of the same kind: the count, and the least quality of them.
        const was = target.set;
        const set = gem?.stuff ? { stuff: gem.stuff, quality: was ? (QUALITIES.indexOf(was.quality) < QUALITIES.indexOf(gem.quality) ? was.quality : gem.quality) : gem.quality, ...(was ? { n: (was.n ?? 1) + 1 } : {}) } : undefined;
        if (set && target.qty > 1) {
          const one = { ...target, uid: `${target.uid}s${this.g.time}`, qty: 1, set, loc: undefined };
          const x = this.atHand().find((y) => y.it.uid === target.uid);
          if (x) this.take(x, 1);
          this.putAway([one]);
        } else if (set) target.set = set;
      }
      // Clothes and armour of one's own making are cut to one's own body, near enough (actors/items/fit.ts).
      const me = this.s.player;
      if (me) for (const it of m.items) if (cut(it)) fitTo(it, me, true);
      // A sledge joins the wanderer's train, beside them (game/economy/train.ts).
      const drawn = m.items.filter((it) => BEAST_BY_ITEM.has(it.def));
      for (const it of drawn) this.s.train.add(BEAST_BY_ITEM.get(it.def)!);
      const left = this.putAway(m.items.filter((it) => !drawn.includes(it)));
      this.s.say(`${m.text}${left.length ? ` You set ${left.length > 1 ? 'them' : 'it'} down beside you.` : ''}`);
      this.g.ground.version++;
      done++;
    }
    this.s.player?.changed();
    this.g.refresh();
    return done;
  }

  /**
   * Works out a taught recipe alone (docs/design/crafting.md, Learning): twice a master's time, then
   * the craft's skill against the recipe's level. Returns whether it was learnt.
   */
  async workOut(id: string): Promise<boolean> {
    const a = this.s.player, r = RECIPE.get(id);
    if (!a || !r) return false;
    if (!canWorkOut(a, r)) return void this.s.say('You cannot work that out yourself yet.'), false;
    if (!(await this.spend(recipeHours(r) * 2 * 3600, `Working out ${r.name.toLowerCase()}`, `workout:${id}`))) return false;
    const res = check(a, r.skill, { difficulty: r.level ?? 0, now: this.g.time });
    if (!res.ok && res.grade !== 'near') return void this.s.say(`You puzzle over how to ${r.name.toLowerCase()}, but it will not come; you may try again.`), false;
    const L = a.get(Learnt) ?? a.add(new Learnt(Learnt.empty()));
    L.learnRecipe(id);
    this.s.say(`You work out how to ${r.name.toLowerCase()}.`);
    return true;
  }

  // ---- Benches ----------------------------------------------------------------------------------

  /** A bench's fee for so many hours: nothing to a member of a guild of this town whose hall keeps it (docs/design/factions.md, Stage F3). */
  benchFee(kind: string, hours = BENCH_HOURS): number {
    return this.s.factions.freeBench(kind) ? 0 : BENCH_FEE * hours;
  }

  /** Hires a bench of a kind in this town for so many hours; false if there is no town or no coin. */
  hire(kind: string, hours = BENCH_HOURS): boolean {
    const town = this.s.justice.settlement(), inv = this.inv, fee = this.benchFee(kind, hours);
    if (!town || !inv || !BENCHES[kind] || (fee > 0 && !inv.pay(fee))) return false;
    const until = Math.max(this.bench?.kind === kind && this.bench.site === town.id ? this.bench.until : 0, this.g.time) + hours * 3600;
    this.bench = { kind, site: town.id, until };
    this.s.player?.changed();
    return true;
  }

  /** The bench hired, said for the window ("a carpenter's bench, for 3 more hours"). */
  benchWords(): string | null {
    const b = this.bench, here = this.benches();
    if (!b || !here.length) return null;
    const h = Math.max(0, (b.until - this.g.time) / 3600);
    return `${BENCHES[b.kind].name}, hired for ${h >= 1 ? `${Math.round(h)} more hour${Math.round(h) === 1 ? '' : 's'}` : 'less than an hour more'}`;
  }

  // ---- The skill menu ---------------------------------------------------------------------------

  actions(x: number, y: number): TileAction[] {
    const g = this.g, s = this.s, out: TileAction[] = [];
    if (s.state.mode !== 'local' || !this.inv) return out;
    const d = chebXY(x, y, g.px, g.py);
    // Work on what lies on the map: a log where it fell, lumber.
    const heavy = g.ground.at(x, y).some((i) => defOf(i).hands === 2 && RECIPES.some((r) => r.inputs.some((n) => n.item === i.def || n.any?.includes(i.def))));
    if (heavy) out.push({ id: 'craft', label: `Work the ${itemName(g.ground.at(x, y).find((i) => defOf(i).hands === 2)!)} (crafting)` });
    // A boulder to break into blocks.
    if (OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name === 'boulder') out.push({ id: 'quarry', label: 'Break the boulder into blocks (Masonry)', why: this.quarryTools().why });
    // Bare rock out of doors: blocks quarried out of the face (from play, 17 December 2026).
    else if (g.z === null && g.map.objectAt(x, y, null) === 0 && QUARRY_GROUND.has(GROUND_TILES[g.map.groundAt(x, y, null)]?.name ?? '')) out.push({ id: 'quarry:face', label: 'Quarry blocks out of the bare rock (Masonry, half a day)', why: this.quarryTools().why });
    // A sheep to shear.
    const beast = s.fauna.at(x, y);
    if (beast && beast.s.id === 'sheep' && !beast.health?.dead && g.isVisible(x, y)) out.push({ id: 'shear', label: 'Shear the sheep (Animal handling)', why: this.whyNoShear(beast.id) });
    // Nettles on open ground about the wanderer.
    if (d === 0 && g.z === null && openGround(g, x, y)) {
      const gd = GROUND_TILES[g.map.groundAt(x, y, g.z)];
      const grows = !!gd && !gd.water && NETTLE_GROUND.has(gd.name);
      if (grows) out.push({ id: 'nettles', label: 'Cut nettle stalks for their fibre (Survival)', why: this.whyNoNettles() });
    }
    return out;
  }

  /** The tools for breaking a boulder: proper (a pick, or a hammer and wedges), makeshift (a crowbar, or a hammer alone), or why none. */
  private quarryTools(): { words: string; makeshift: boolean; why: string | null } {
    const c = (id: string) => this.count(id) > 0 || this.benches().includes('mason');
    if (c('pick')) return { words: 'your pick', makeshift: false, why: null };
    if (c('hammer') && c('wedges')) return { words: 'hammer and wedges', makeshift: false, why: null };
    if (c('crowbar')) return { words: 'a crowbar', makeshift: true, why: null };
    if (c('hammer')) return { words: 'your hammer alone', makeshift: true, why: null };
    // A stone hammer (docs/design/homestead.md, H2), with wedges or without: slow work.
    if (c('stone_hammer')) return { words: c('wedges') ? 'your stone hammer and wedges' : 'your stone hammer alone', makeshift: true, why: null };
    return { words: '', makeshift: false, why: 'You need a pick, or a hammer and wedges (a crowbar or a hammer alone will do, slowly).' };
  }

  private whyNoShear(id: string): string | null {
    if (!this.count('shears')) return 'You need shears.';
    const season = this.s.sky.season;
    if (season !== 'spring' && season !== 'summer') return 'Sheep are shorn in late spring and summer, when the fleece is ready.';
    if (this.shorn.get(id) === this.year()) return 'It has been shorn this year already.';
    return null;
  }

  private whyNoNettles(): string | null {
    const season = this.s.sky.season;
    if (season === 'winter') return 'The nettles have died back for the winter.';
    if (this.s.justice.settlement()) return 'There are none worth cutting in the town.';
    if (!this.inv?.d.items.some((i) => /^(knife|dagger|sickle|hatchet|machete|axe)$/.test(i.def))) return 'You need a blade to cut them.';
    return null;
  }

  async act(what: string, x: number, y: number): Promise<void> {
    const a = this.s.player, g = this.g;
    if (!a || !this.inv) return;
    if (what === 'craft') {
      this.s.host.crafting?.();
      return;
    }
    const offered = this.actions(x, y).find((t) => t.id === what);
    if (!offered) return void this.s.say(what === 'shear' ? 'There is no sheep there to shear.' : what === 'quarry' ? 'There is no boulder there.' : 'There is nothing to cut here.');
    if (offered.why) return void this.s.say(offered.why);
    if (what === 'shear') {
      const beast = this.s.fauna.at(x, y);
      if (!beast) return void this.s.say('The sheep has moved off.');
      if (!(await this.spend(SHEAR_MIN * 60, 'Shearing the sheep'))) return;
      const r = check(a, 'animals', { difficulty: 15, now: g.time });
      if (r.grade === 'fail' || r.grade === 'fumble') {
        this.s.say(r.grade === 'fumble' ? 'The sheep kicks free and bolts, and you are left with a handful of greasy wool.' : 'The sheep struggles and breaks away before you are half done.');
        return;
      }
      this.shorn.set(beast.id, this.year());
      const fleece = makeItem('raw_wool', { quality: r.grade === 'fine' ? 'fine' : r.grade === 'near' ? 'poor' : 'common' });
      const left = this.stow([fleece]);
      this.s.say(`You shear the sheep${r.grade === 'near' ? ', raggedly,' : ''} and roll up its fleece${left.length ? ', and set it down at your feet' : ''}.`);
      // Sheep are someone's: the shepherd's loss, if anyone sees (but for the wanderer's own: game/livestock.ts).
      if (!beast.own) this.s.justice.theftFrom('a shepherd', 6, 'a sheep\'s fleece', []);
      return;
    }
    if (what === 'quarry') {
      const t = this.quarryTools();
      if (!(await this.spend(QUARRY_MIN * 60 * (t.makeshift ? 1.5 : 1), 'Breaking the boulder', `quarry:${x},${y}`))) return;
      const r = check(a, 'masonry', { difficulty: 15, now: g.time, mods: t.makeshift ? [{ why: 'makeshift tools', value: -10 }] : [] });
      const n = QUARRY_BLOCKS[r.grade];
      if (r.grade === 'fumble') a.get(Health)?.hurt({ kind: 'bruise', sev: 2, cause: 'a flying chip of stone', now: g.time });
      if (!n) return void this.s.say(r.grade === 'fumble' ? 'A chip flies up and catches you, and the boulder will not split.' : 'You chip and strike for hours, but the boulder will not split along any line you find.');
      const gd = GROUND_TILES[g.map.groundAt(x, y, g.z)]?.name ?? '';
      const stuff = stoneOf(gd, x, y);
      const blocks = Array.from({ length: n }, () => makeItem('stone_block', { stuff, quality: r.grade === 'near' ? 'poor' : 'common' }));
      g.map.setObject(x, y, objectId('stones') ?? 0);
      g.ground.put(x, y, blocks);
      this.s.say(`You split the boulder with ${t.words} into ${n} blocks of ${stuffWord(stuff)}${r.grade === 'near' ? ', ragged and uneven' : ''}. They lie where it stood.`);
      g.refresh();
      return;
    }
    if (what === 'quarry:face') {
      // Cut and wedged out of the living rock: slower than a boulder, and a block fewer; the face
      // left broken into scree, with the chips lying about.
      const t = this.quarryTools();
      if (!(await this.spend(FACE_MIN * 60 * (t.makeshift ? 1.5 : 1), 'Quarrying the rock', `face:${x},${y}`))) return;
      const r = check(a, 'masonry', { difficulty: 20, now: g.time, mods: t.makeshift ? [{ why: 'makeshift tools', value: -10 }] : [] });
      const n = Math.max(0, QUARRY_BLOCKS[r.grade] - 1);
      if (r.grade === 'fumble') a.get(Health)?.hurt({ kind: 'bruise', sev: 3, cause: 'a slab of rock slipping free', now: g.time });
      if (!n) return void this.s.say(r.grade === 'fumble' ? 'A slab slips free before you are ready and catches you as it falls; it breaks into rubble.' : 'You cut and wedge for hours, but the rock breaks into rubble and no block comes out whole.');
      const gd = GROUND_TILES[g.map.groundAt(x, y, null)]?.name ?? '';
      const stuff = stoneOf(gd, x, y);
      const blocks = Array.from({ length: n }, () => makeItem('stone_block', { stuff, quality: r.grade === 'near' ? 'poor' : 'common' }));
      g.map.setGroundKept(x, y, G('scree'));
      g.map.setObject(x, y, objectId('stones') ?? 0);
      g.ground.put(x, y, blocks);
      this.s.say(`You cut ${n} blocks of ${stuffWord(stuff)} out of the rock with ${t.words}${r.grade === 'near' ? ', ragged and uneven' : ''}, and leave the face broken to scree.`);
      g.refresh();
      return;
    }
    if (what === 'nettles') {
      if (!(await this.spend(NETTLE_MIN * 60, 'Cutting nettles'))) return;
      const r = check(a, 'survival', { difficulty: 10, now: g.time });
      const n = ({ fumble: 0, fail: 1, near: 1, success: 2, fine: 3 } as Record<Grade, number>)[r.grade];
      if (!n) return void this.s.say('You find only a few thin stalks, and get stung for your trouble.');
      const left = this.stow([makeItem('nettle_stalks', { qty: n })]);
      this.s.say(`You cut and strip ${n === 1 ? 'a bundle' : `${n} bundles`} of nettle stalks${left.length ? ', and set them down at your feet' : ''}.`);
    }
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): CraftingData {
    const year = this.year();
    const shorn = Object.fromEntries([...this.shorn].filter(([, y]) => y === year));
    return { ...(this.bench && this.bench.until > this.g.time ? { bench: this.bench } : {}), ...(Object.keys(shorn).length ? { shorn } : {}) };
  }

  import(d: CraftingData | undefined): void {
    this.bench = d?.bench;
    this.shorn = new Map(Object.entries(d?.shorn ?? {}));
  }
}
