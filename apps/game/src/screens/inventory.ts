/**
 * The inventory, over the map: the body with what is worn, the hands, back and belt, every
 * container carried with what it holds, and what lies nearby (on the ground here, or in a chest,
 * barrel, crate, wardrobe or shelf beside). Things are dragged from place to place, or chosen and
 * given an action (wear, hold, put in..., drop, take); each takes the time it takes.
 *
 * Some actions are skill checks (actors/checks.ts): mending a worn thing (its `mend` skill, with
 * the kit it needs carried, or beside a forge), cooking food at a fire before eating it
 * (Cooking), and reading a book that teaches (actors/learning.ts).
 */
import { kindOf } from '../rules/oils';
import { background } from '../app/errors';
import { qualityWord } from '../game/law/outfits';
import type { Outfit } from '../actors/items/inventory';
import { isGarment, soiled } from '../actors/items/soil';
import { butcher, hasHideToTake, skin, speciesOfCarcass, whyNoSkin } from '../world/hunting';
import { BRUSH_TOOLS } from '../rules/tasks';
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { PlayScreen } from './play';
import type { Actor } from '../actors/actor';
import { isCoin } from '../actors/items/coin';
import { Inventory, type Dest } from '../actors/items/inventory';
import { defOf, itemName, itemValue, fitsSize, ownBulk, ownWeight, type Item } from '../actors/items/item';
import { FILTERS, TABS, type InvTab, type KindFilter, type SortBy } from './inventory-lists';
export { FILTERS, SORTS, TABS, type InvTab, type KindFilter, type SortBy } from './inventory-lists';
import { type Ground, storageAt } from '../game/ground';
import { BEASTS, type Beast } from '../game/economy/train';
import InventoryView from './views/InventoryView.vue';
import { Needs } from '../actors/needs';
import { cookPortion, eatPortion, mendNeeds, mendThing } from '../rules/tasks';
import { cut, fitOf } from '../actors/items/fit';
import { alterNeeds, alterSkill, alterToFit } from '../game/wanderer/fitting';
import { canCarvePeg, PROSTHESES, strapOn, stumpFor } from '../rules/prosthesis';
import { Skills, type Moodlet } from '../actors/components';
import { readBook } from '../actors/learning';
import type { MapKind } from '../actors/items/charts';
import { SKILL } from '../actors/data/skills';
import { chebXY } from '../util';
import { COOK_FIRES } from '../rules/fires';

/** Things on the map to cook at. */
/** An item, carried or lying nearby. */
export type Ref = { from: 'inv'; uid: string } | { from: 'ground'; x: number; y: number; uid: string };

/** A place things lie nearby: the ground underfoot, or furniture beside. */
export interface Spot {
  x: number;
  y: number;
  label: string;
  /** Room in furniture (litres); none for open ground. */
  litres?: number;
  /** A beast of the wanderer's train (game/economy/train.ts): its load. */
  beast?: boolean;
}

/** Where something can be sent: a place on the person, or a spot nearby. */
export type Target = Dest | { at: 'ground'; x: number; y: number };

export interface ItemAction {
  label: string;
  target: Target | 'split' | 'consume' | 'bleed' | 'cook' | 'mend' | 'alter' | 'strapon' | 'carvepeg' | 'spells' | 'treatise' | 'recharge' | 'read' | 'chart' | 'drawmap' | 'holyread' | 'butcher' | 'skin' | 'fletch' | 'wash' | 'washall' | 'raw' | 'potion' | 'brewing' | 'coat' | 'rub' | 'gather';
  why?: string | null;
  /** The other thing an action is done with (the weapon an oil coats). */
  with?: string;
}

const DIRS: [number, number][] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

/** The sides of a tile, in words (a step's offset; y grows southward). */
const SIDE: Record<string, string> = { '0,-1': 'north', '1,-1': 'north-east', '1,0': 'east', '1,1': 'south-east', '0,1': 'south', '-1,1': 'south-west', '-1,0': 'west', '-1,-1': 'north-west' };

export class InventoryScreen extends Screen {
  readonly view = InventoryView;
  popup = true;
  readonly state = reactive({
    selected: null as Ref | null,
    message: '',
    /** Bumped after every change to the wanderer (the items themselves are not reactive). */
    version: 0,
    /** A new outfit being named (game/law/outfits.ts): its name, and for a disguise whom it makes the wanderer out to be and the trade claimed. */
    outfit: { name: '', disguise: false, persona: '', claims: '' },
    /** The tab shown (docs/design/reputation.md, R3), what kinds are shown in a list and how it is sorted. */
    tab: 'body' as InvTab,
    filter: 'all' as KindFilter,
    sort: 'packed' as SortBy,
    /** Things chosen together (Ctrl or Shift and a click), for doing at once. */
    picked: [] as Ref[],
    /** The menu on a right-click: where it opens. */
    menu: null as { x: number; y: number } | null,
    /** How many to take off a stack. */
    splitN: 1,
  });

  constructor(readonly play: PlayScreen, readonly actor: Actor) {
    super();
  }

  /** The view follows the wanderer: it is drawn again after each change to them. */
  enter(): void {
    const a = this.actor;
    if (a) this.whileOpen(a.watch(() => this.state.version++));
  }

  get inv(): Inventory {
    return this.actor.need(Inventory);
  }

  private get game() {
    return this.play.session.game;
  }

  /** The ground underfoot, and furniture to put things in on this tile and beside it. */
  spots(): Spot[] {
    const g = this.game;
    const out: Spot[] = [{ x: g.px, y: g.py, label: 'On the ground here' }];
    for (const [dx, dy] of [[0, 0], ...DIRS]) {
      const st = storageAt(g.map, g.px + dx, g.py + dy);
      // A locked chest keeps its things until it is opened (game/below/locks.ts).
      if (st && this.play.session.locks.shut(g.px + dx, g.py + dy, g.z)) continue;
      if (st) out.push({ x: g.px + dx, y: g.py + dy, label: st.look[0].toUpperCase() + st.look.slice(1), litres: st.litres });
    }
    // Open ground under furniture counts as the furniture.
    if (out.length > 1 && out[1].x === g.px && out[1].y === g.py) out.shift();
    // The loads of the wanderer's beasts beside them (game/economy/train.ts).
    const train = this.play.session.train;
    for (const b of train.beside()) {
      const v = train.spotOf(b), l = train.load(b), d = BEASTS[b.kind];
      out.push({ x: v.x, y: v.y, label: `The ${d.name}'s ${d.hold} (${Math.round(l.kg)} of ${d.kg} kg${b.tied ? '; tied' : ''})`, litres: d.litres, beast: true });
    }
    // A fire burning beside: what is put there burns (game/field/burnables.ts).
    for (const [dx, dy] of DIRS) {
      const x = g.px + dx, y = g.py + dy;
      if (this.play.session.burnables.fireAt(x, y)) out.push({ x, y, label: `On the fire to the ${SIDE[`${dx},${dy}`] ?? 'side'} (what burns, burns)` });
    }
    // Things lying on the open ground beside (from play, 29 November 2026): a body fallen a step
    // away, what was dropped next to the wanderer, taken up without stepping onto it.
    for (const [dx, dy] of DIRS) {
      const x = g.px + dx, y = g.py + dy;
      if (out.some((o) => o.x === x && o.y === y) || !this.gr.at(x, y).length) continue;
      out.push({ x, y, label: `On the ground to the ${SIDE[`${dx},${dy}`] ?? 'side'}` });
    }
    return out;
  }

  /**
   * The things lying about, on the ground and on the wanderer's beasts: a store and its tile for a
   * place (a beast's load is kept at the tile 0, 0 of its own store: game/economy/train.ts).
   */
  private get gr(): Pick<Ground, 'at' | 'all' | 'inside' | 'put' | 'take' | 'bulk'> {
    const g = this.game.ground, train = this.play.session.train;
    const on = (x: number, y: number): [Ground, number, number] => {
      const b = train.beastAt(x, y);
      return b ? [b.store, 0, 0] : [g, x, y];
    };
    return {
      at: (x, y) => { const [s, a, b] = on(x, y); return s.at(a, b); },
      all: (x, y) => { const [s, a, b] = on(x, y); return s.all(a, b); },
      inside: (x, y, uid) => { const [s, a, b] = on(x, y); return s.inside(a, b, uid); },
      put: (x, y, tree) => { const [s, a, b] = on(x, y); s.put(a, b, tree); },
      take: (x, y, uid) => { const [s, a, b] = on(x, y); return s.take(a, b, uid); },
      bulk: (x, y) => { const [s, a, b] = on(x, y); return s.bulk(a, b); },
    };
  }

  /** A beast of the wanderer's at a place (its load's virtual tile), if it is one. */
  beastOf(s: { x: number; y: number }): Beast | undefined {
    return this.play.session.train.beastAt(s.x, s.y);
  }

  /** Leads a beast on, or leaves it tied where it stands. */
  toggleLead(s: Spot): void {
    const train = this.play.session.train, b = train.beastAt(s.x, s.y);
    if (!b) return;
    if (b.tied) train.lead(b);
    else train.tie(b);
    this.state.message = b.tied ? `You leave the ${BEASTS[b.kind].name} tied here.` : `You lead the ${BEASTS[b.kind].name} on.`;
    this.play.session.redraw();
  }

  /** The purse, mint by mint (E5: game/economy/coinage.ts). */
  purseLines(): string[] {
    return this.play.session.coins.purseLines(this.inv);
  }

  groundAt(s: Spot): Item[] {
    return this.gr.at(s.x, s.y);
  }

  groundInside(s: Spot, uid: string): Item[] {
    return this.gr.inside(s.x, s.y, uid).filter((i) => (i.loc?.at === 'in' || i.loc?.at === 'strap') && i.loc.parent === uid);
  }

  item(r: Ref | null): Item | undefined {
    if (!r) return undefined;
    if (r.from === 'inv') return this.inv.get(r.uid);
    return this.gr.all(r.x, r.y).find((i) => i.uid === r.uid);
  }

  select(r: Ref | null): void {
    this.state.selected = r;
    this.state.message = '';
  }

  /** Why a thing cannot go somewhere, or null. */
  why(r: Ref, t: Target): string | null {
    const it = this.item(r);
    if (!it) return 'It is gone.';
    if (t.at === 'ground') {
      if (r.from === 'ground' && r.x === t.x && r.y === t.y) return 'It is there already.';
      if (r.from === 'inv') {
        const off = this.inv.whyRemove(it);
        if (off) return off;
      }
      const beast = this.beastOf(t);
      if (beast) return this.play.session.train.whyNot(beast, it, r.from === 'inv' ? this.inv.descendants(it.uid) : this.gr.inside(r.x, r.y, r.uid));
      if (r.from === 'ground' && !this.beastOf(r)) {
        const li = this.inv.loadInfo(), kg = [it, ...this.gr.inside(r.x, r.y, r.uid)].reduce((n, i) => n + ownWeight(i), 0);
        if (li.kg + kg > li.max) return `The ${itemName(it)} is too heavy to lift: take hold of it and drag it (the skill menu, on it).`;
      }
      const st = storageAt(this.game.map, t.x, t.y);
      if (st) {
        if (!fitsSize(it, 'large')) return `The ${itemName(it)} will not go in the ${st.look}.`;
        if (this.gr.bulk(t.x, t.y) + ownBulk(it) > st.litres) return `There is no room for the ${itemName(it)} in the ${st.look}.`;
      }
      return null;
    }
    if (r.from === 'inv') return this.inv.why(it, t);
    // From the ground: only from the tile underfoot or beside.
    const g = this.game;
    if (!this.beastOf(r) && chebXY(r.x, r.y, g.px, g.py) > 1) return 'It is out of reach.';
    // A thing inside another on the ground (a body's belongings, what is in a sack left down) can be
    // taken out of it directly (from play, 29 November 2026): judged as if it lay loose.
    const loose = it.loc?.at === 'in' || it.loc?.at === 'strap' ? { ...it, loc: undefined } : it;
    return this.inv.why(loose, t, this.gr.inside(r.x, r.y, r.uid));
  }

  /** Sends a thing somewhere: on the person, into a container, or down nearby. */
  move(r: Ref, t: Target): boolean {
    const why = this.why(r, t);
    if (why) {
      this.state.message = why;
      return false;
    }
    const it = this.item(r)!;
    const g = this.game;
    let secs = 3;
    let said = '';
    if (t.at === 'ground') {
      const st = storageAt(g.map, t.x, t.y);
      if (r.from === 'inv') {
        secs = it.loc?.at === 'worn' ? defOf(it).wear?.seconds ?? 5 : 2;
        const tree = this.inv.drop(it.uid);
        this.gr.put(t.x, t.y, tree);
      } else {
        const tree = this.gr.take(r.x, r.y, r.uid);
        this.gr.put(t.x, t.y, tree);
      }
      const onto = this.beastOf(t);
      said = onto ? `You load the ${itemName(it)} onto the ${BEASTS[onto.kind].name}.` : st ? `You put the ${itemName(it)} in the ${st.look}.` : this.play.session.burnables.fireAt(t.x, t.y) ? `You put the ${itemName(it)} on the fire.` : `You put down the ${itemName(it)}.`;
    } else if (r.from === 'inv') {
      secs = this.inv.seconds(it, t);
      const wasWorn = it.loc?.at === 'worn';
      this.inv.put(it, t);
      said = t.at === 'worn' ? `You put on the ${itemName(it)}.` : wasWorn ? `You take off the ${itemName(it)}.` : `You move the ${itemName(it)} ${this.inv.where(this.inv.get(it.uid)?.loc ?? t)}.`;
    } else {
      const tree = this.gr.take(r.x, r.y, r.uid);
      const [top, ...rest] = tree;
      const coin = isCoin(top);
      const err = coin ? this.inv.stow(top) : this.inv.put(top, t, rest);
      if (err) {
        this.gr.put(r.x, r.y, tree);
        this.state.message = err;
        return false;
      }
      secs = t.at === 'worn' ? defOf(top).wear?.seconds ?? 5 : 3;
      said = t.at === 'worn' ? `You pick up the ${itemName(top)} and put it on.` : `You pick up the ${itemName(top)}.`;
      // Coin goes where there is room for it, pouch before pack.
      if (coin) {
        this.play.session.coins.run();
        this.state.selected = null;
        this.play.advance(secs);
        this.state.message = said;
        this.play.say(said);
        this.play.session.redraw();
        return true;
      }
      // A heap of coin not yet counted (an older save's) is counted out.
      if (top.def === 'coins') {
        this.inv.drop(top.uid);
        this.inv.earn(top.qty, undefined, 'purse');
        said = `You pick up ${top.qty} copper.`;
        this.state.selected = null;
        this.play.advance(secs);
        this.state.message = said;
        this.play.say(said);
        this.play.session.redraw();
        return true;
      }
    }
    this.play.advance(secs);
    this.state.message = said;
    this.play.say(said);
    this.play.session.redraw();
    if (r.from === 'ground' && t.at !== 'ground') this.state.selected = { from: 'inv', uid: it.uid };
    else if (r.from === 'inv' && t.at === 'ground') this.state.selected = { from: 'ground', x: t.x, y: t.y, uid: it.uid };
    return true;
  }

  /** Takes one off a stack, into the best place (or a hand). */
  splitOne(r: Ref): void {
    const it = this.item(r);
    if (!it || it.qty < 2 || r.from !== 'inv') return;
    const one = this.inv.split(it.uid, 1)!;
    const err = this.inv.stow(one);
    if (err) {
      it.qty += 1;
      this.state.message = err;
      return;
    }
    this.state.message = `You take out one ${defOf(one).name}.`;
  }

  /** Eats a portion, or drinks one's fill, from a carried thing. */
  consume(r: Ref): void {
    const it = this.item(r);
    const n = this.actor.get(Needs);
    const food = it && defOf(it).food;
    if (!it || !n || !food || r.from !== 'inv') return;
    // A vampire cannot eat (Stage V1).
    const ash = this.play.session.magic.vamp.whyNoFood(it);
    if (ash) {
      this.done(ash);
      return;
    }
    // Ale, wine and spirits: a draught at a time, and the drink tells (Stage A2; game/alchemy/alchemy.ts).
    const drank = this.play.session.alchemy.drinkFrom(it);
    if (drank) {
      this.done(drank);
      return;
    }
    let msg = '';
    if (food.kcal === 0) {
      // Drinking: sip after sip, until slaked or the skin is empty.
      let sips = 0;
      while ((it.uses ?? 0) > 0 && n.room().litres >= (food.water ?? 0.1) * 0.5) {
        n.drink(food.water ?? 0.1);
        it.uses = (it.uses ?? 1) - 1;
        sips++;
      }
      msg = sips ? `You ${food.verb}${(it.uses ?? 0) <= 0 ? ', and empty it' : ''}.` : 'You have drunk your fill for now; give it time to settle.';
      // Foul water carried (game/wanderer/body-care.ts): it may give an illness (actors/illness.ts).
      if (sips && it.foul) this.play.session.body.catchFrom(it.foul.id, it.foul.p, 'the water you carried');
      if ((it.uses ?? 0) <= 0) delete it.foul;
      this.play.advance(10 + sips * 4);
    } else {
      const foul = it.foul;
      const o = eatPortion(this.actor, this.inv, it);
      if (!o.ok) {
        this.state.message = o.text;
        return;
      }
      // Raw meat of a beast that carried an illness (game/sickness/zoonoses.ts).
      if (foul) this.play.session.zoonoses.eaten({ ...it, foul });
      msg = o.text;
      if (o.mood) this.mood(o.mood, 6);
      this.play.advance(o.seconds);
    }
    this.state.message = msg;
    this.play.say(msg);
    this.actor.changed();
  }

  /** Something on the map beside the wanderer (or underfoot) by name, if any. */
  private beside(names: Iterable<string>): string | null {
    return this.game.besideObject(names)?.look ?? null;
  }

  private mood(m: Moodlet, hours: number): void {
    this.play.app.bus.send('actor.moodlet', { ...m, until: this.play.now() + hours * 3600 }, { to: this.actor.id });
  }

  private skillNotes(): void {
    for (const n of this.actor.get(Skills)?.takeNotes() ?? []) this.play.say(n.text);
  }

  private done(msg: string): void {
    this.state.message = msg;
    this.play.say(msg);
    this.skillNotes();
    this.actor.changed();
  }

  /** Cooks a portion at a fire beside, and eats it (Cooking). */
  cook(r: Ref): void {
    const it = this.item(r);
    const food = it && defOf(it).food;
    if (!it || !food || !this.beside(COOK_FIRES) || r.from !== 'inv') return;
    const o = cookPortion(this.actor, this.inv, it, this.play.now() + 40 * 60);
    this.play.advance(o.seconds);
    if (o.mood) this.mood(o.mood, 6);
    this.done(o.text);
  }

  /** What mending a thing needs that is missing (or null), and the kit to spend. */
  mendNeeds(it: Item): { why: string | null; kit?: Item } {
    return mendNeeds(this.inv, it, (names) => !!this.beside(names));
  }

  /** Mends a worn thing (its mend skill): most of an hour, and a use of the kit. */
  mend(r: Ref): void {
    const it = this.item(r);
    if (!it || r.from !== 'inv') return;
    const need = this.mendNeeds(it);
    if (need.why) {
      this.state.message = need.why;
      return;
    }
    const o = mendThing(this.actor, this.inv, it, this.play.now() + 45 * 60, need.kit);
    this.play.advance(o.seconds);
    this.done(o.text);
  }

  /** Alters clothes or armour to fit (game/wanderer/fitting.ts). */
  alter(r: Ref): void {
    const it = this.item(r);
    if (!it || r.from !== 'inv') return;
    const need = alterNeeds(this.actor, this.inv, it, (names) => !!this.beside(names));
    if (need.why) {
      this.state.message = need.why;
      return;
    }
    const o = alterToFit(this.actor, this.inv, it, this.play.now(), need.kit);
    this.play.advance(o.seconds);
    this.done(o.text);
  }

  /** Over to the crafting window (docs/design/crafting.md). */
  crafting(): void {
    this.close();
    this.play.showCrafting();
  }

  /** Butchers a carcass (world/hunting.ts): its yields to the pack, or the ground if there is no room. */
  butcher(r: Ref): void {
    const it = this.item(r);
    if (!it || it.def !== 'carcass') return;
    const res = butcher(this.actor, this.inv, it, this.play.now() + 15 * 60);
    if (!res) {
      this.state.message = 'You need a blade to butcher it.';
      return;
    }
    // A carrier's blood on the hands; its meat carries it (game/sickness/zoonoses.ts).
    this.play.session.zoonoses.butchered(it, res.items);
    // A beast's body studied: its form is known (game/magic/shapes.ts).
    const kind = speciesOfCarcass(it);
    if (kind) this.play.session.shapes.learn(kind.id, 'butchered');
    if (r.from === 'inv') this.inv.drop(it.uid);
    else this.gr.take(r.x, r.y, r.uid);
    let dropped = 0;
    for (const y of res.items) if (this.inv.stow(y)) {
      this.gr.put(this.game.px, this.game.py, [y]);
      dropped++;
    }
    this.play.advance(res.seconds);
    this.done(`${res.text}${dropped ? ' What you cannot carry you leave on the ground.' : ''}`);
  }

  /** Skins a carcass before it is butchered (Hideworking). */
  skin(r: Ref): void {
    const it = this.item(r);
    if (!it || it.def !== 'carcass') return;
    const res = skin(this.actor, it, this.inv, this.play.now() + 10 * 60);
    if (!res) {
      this.state.message = whyNoSkin(it, this.inv) ?? 'It cannot be skinned.';
      return;
    }
    let dropped = 0;
    for (const y of res.items) if (this.inv.stow(y)) {
      this.gr.put(this.game.px, this.game.py, [y]);
      dropped++;
    }
    this.play.advance(res.seconds);
    this.done(`${res.text}${dropped ? ' What you cannot carry you leave on the ground.' : ''}`);
  }

  /** Reads a book that teaches, for an hour. */
  read(r: Ref): void {
    const it = this.item(r);
    const t = it && defOf(it).teaches;
    if (!it || !t || r.from !== 'inv') return;
    const before = this.actor.get(Skills)?.level(t.skill) ?? 0;
    const res = readBook(this.actor, t, this.play.now() + 3600);
    // An herbal's or a book of alchemy's lore of the ingredients, the first time (docs/design/alchemy.md, Stage A4d).
    const lore = res.why === 'You cannot read.' ? null : this.play.session.alchemy.bookLore(it);
    // Study as devotion, for the faiths of learning (docs/design/religion.md, R3).
    if (!res.why) this.play.session.devotion.deed('read');
    if (res.why && !lore) {
      this.state.message = res.why;
      return;
    }
    this.play.advance(3600);
    const gained = (this.actor.get(Skills)?.level(t.skill) ?? 0) - before;
    this.done(`You read the ${itemName(it)} for an hour${gained >= 0.5 ? ', and learn from it' : res.why ? '' : ', but little sinks in today'}.${lore ?? ''}`);
  }

  /** Picks up a thing nearby into wherever it best goes. */
  take(r: Ref): boolean {
    const it = this.item(r);
    if (!it || r.from !== 'ground') return false;
    const tree = this.gr.inside(r.x, r.y, r.uid);
    const p = this.inv.bestPlace(it, tree);
    if (!p) {
      this.state.message = this.inv.why(it, { at: 'hand', hand: 'right' }, tree) ?? `You have nowhere to carry the ${itemName(it)}.`;
      return false;
    }
    return this.move(r, p);
  }

  /** What can be done with the chosen thing. */
  actions(): ItemAction[] {
    const r = this.state.selected;
    const it = this.item(r);
    if (!r || !it) return [];
    const d = defOf(it);
    const out: ItemAction[] = [];
    const add = (label: string, target: Target) => out.push({ label, target, why: this.why(r, target) });
    const here = this.spots()[0];
    if (r.from === 'ground') {
      const p = this.inv.bestPlace(it, this.gr.inside(r.x, r.y, r.uid));
      if (p) add('Take', p);
      else out.push({ label: 'Take', target: { at: 'hand', hand: 'right' }, why: this.why(r, { at: 'hand', hand: 'right' }) ?? 'You have nowhere to carry it.' });
    }
    if (d.wear) {
      if (it.loc?.at === 'worn' && r.from === 'inv') {
        // Taking off: into a free hand, or the best place.
        const p = this.inv.held('right') ? (this.inv.held('left') ? null : ({ at: 'hand', hand: 'left' } as Target)) : ({ at: 'hand', hand: 'right' } as Target);
        add('Take off (into a hand)', p ?? { at: 'ground', x: here.x, y: here.y });
      } else add('Wear', { at: 'worn' });
    }
    if (!(it.loc?.at === 'hand')) {
      add(d.hands === 2 ? 'Hold in both hands' : 'Hold in right hand', { at: 'hand', hand: 'right' });
      if (d.hands !== 2) add('Hold in left hand', { at: 'hand', hand: 'left' });
    }
    if (d.back && it.loc?.at !== 'back') add(d.container ? 'Carry on your back' : 'Sling across your back', { at: 'back' });
    if (d.strap) for (const c of this.inv.containers()) {
      if (!defOf(c).container?.straps || c.uid === it.uid || (it.loc?.at === 'strap' && it.loc.parent === c.uid)) continue;
      add(`Strap to your ${itemName(c)}`, { at: 'strap', parent: c.uid });
    }
    if (d.belt && it.loc?.at !== 'belt') add('Hang on your belt', { at: 'belt' });
    for (const c of this.inv.containers()) {
      if (c.uid === it.uid || (it.loc?.at === 'in' && it.loc.parent === c.uid)) continue;
      add(`Put in your ${itemName(c)}`, { at: 'in', parent: c.uid });
    }
    for (const s of this.spots()) {
      if (r.from === 'ground' && r.x === s.x && r.y === s.y) continue;
      const b = s.beast ? this.beastOf(s) : undefined;
      // (Only the ground underfoot is plain Drop; the ground beside says which side: from play, 10 December 2026.)
      add(b ? `Load onto the ${BEASTS[b.kind].name}` : s.litres ? `Put in the ${s.label.toLowerCase()}` : s.x === here.x && s.y === here.y && !s.beast ? 'Drop' : `Put down ${s.label.replace(/^On the ground /, '')}`, { at: 'ground', x: s.x, y: s.y });
    }
    if (it.qty > 1 && r.from === 'inv' && !isCoin(it)) out.push({ label: 'Take out one', target: 'split', why: null });
    if ((isCoin(it) || it.def === 'key') && it.loc?.at !== 'about') add('Tuck in your clothes', { at: 'about' });
    if (r.from === 'inv' && (it.def === 'money_pouch' || it.def === 'keyring')) out.unshift({ label: it.def === 'keyring' ? 'Thread your keys on it' : 'Gather your coin and stones into it', target: 'gather', why: null });
    const food = defOf(it).food;
    if (food && r.from === 'inv') {
      const n = this.actor.get(Needs);
      const drink = food.kcal === 0 || d.kind === 'drink';
      const empty = d.uses !== undefined && (it.uses ?? 0) <= 0;
      const room = n?.room();
      const why = empty ? 'It is empty.' : room && (drink ? room.litres < (food.water ?? 0.1) * 0.5 : room.kcal < Math.min(50, food.kcal * (food.raw ? 0.5 : 1))) ? (drink ? 'You have drunk your fill for now.' : 'You are too full to eat for now.') : null;
      out.unshift({ label: drink ? 'Drink' : 'Eat', target: 'consume', why });
      if (!drink && this.beside(COOK_FIRES)) out.splice(1, 0, { label: 'Cook and eat', target: 'cook', why });
    }
    // A brewed potion (Stage A2): drunk; and the mortar opens the brewing window.
    if (r.from === 'inv' && it.potion && it.potion.base !== 'oil') out.unshift({ label: 'Drink the potion', target: 'potion', why: null });
    // An oil (Stage A3; game/alchemy/oils.ts): its harm onto a weapon or missiles, or its good rubbed on.
    if (r.from === 'inv' && it.potion?.base === 'oil') {
      const oils = this.play.session.oils;
      out.unshift({ label: 'Rub it on (its good effects, without toxicity)', target: 'rub', why: kindOf(it.potion).length ? null : 'There is nothing in it to do you good.' });
      for (const w of oils.coatables()) out.unshift({ label: `Coat ${w.qty > 1 ? `${Math.min(10, w.qty)} of your ${itemName({ ...w, qty: 2 })}` : `your ${itemName(w)}`} with it`, target: 'coat', with: w.uid, why: oils.whyNotCoat(it, w) });
    }
    // A holy book (docs/design/religion.md, R4): read and prayed over, a prayer learnt from it, once.
    if (r.from === 'inv' && it.def === 'holy_book' && this.play.session.devotion.faithName()) out.unshift({ label: 'Read and pray over it (an hour)', target: 'holyread', why: this.actor.get(Skills)?.literate() ? null : 'You cannot read.' });
    if (r.from === 'inv' && it.def === 'mortar') out.unshift({ label: 'Brew (Alchemy)', target: 'brewing', why: null });
    // A map, opened; and the case they are drawn from (game/travel/survey.ts).
    if (r.from === 'inv' && (it.chart || it.def === 'old_map')) out.unshift({ label: 'Open it', target: 'chart', why: null });
    if (r.from === 'inv' && it.def === 'mapmakers_case') for (const m of this.play.session.survey.choices().reverse()) out.unshift({ label: m.label, target: 'drawmap', with: m.k, why: m.why });
    // An ingredient of alchemy eaten raw (Stage A1): a little of one effect, and its toxicity.
    if (r.from === 'inv' && this.play.session.alchemy.ingredientOf(it)) out.push({ label: 'Eat it raw (a little of one effect, and its toxicity)', target: 'raw', why: null });
    if (d.teaches && r.from === 'inv') {
      const s = this.actor.get(Skills);
      const limit = Math.min(d.teaches.upTo, s?.cap(d.teaches.skill) ?? 0);
      const why = !s?.literate() ? 'You cannot read.' : (s.level(d.teaches.skill) >= limit - 0.05) ? 'It has nothing more to teach you.' : null;
      out.unshift({ label: `Read (${SKILL.get(d.teaches.skill)?.name ?? d.teaches.skill})`, target: 'read', why });
    }
    if (it.def === 'carcass') {
      // A vampire drinks a fresh kill's blood (Stage V1: game/magic/vampirism.ts).
      if (this.play.session.magic.vamp.vampire()) out.unshift({ label: 'Drink its blood', target: 'bleed', why: this.play.session.magic.vamp.whyNoBeast(it) });
      const blade = BRUSH_TOOLS.some(([id]) => this.inv.d.items.some((i) => i.def === id));
      out.unshift({ label: 'Butcher (Survival)', target: 'butcher', why: blade ? null : 'You need a blade: a knife, a machete, an axe or a sword.' });
      // Only a beast with a hide is offered for skinning (a bird is plucked by butchering it).
      if (!it.skinned && hasHideToTake(it)) out.unshift({ label: 'Skin (Hideworking)', target: 'skin', why: whyNoSkin(it, this.inv) });
    }
    // A spell book: its spells, in the cast window (docs/design/magic.md).
    if (it.def === 'spell_book' && r.from === 'inv') {
      this.play.session.magic.fill(it);
      out.unshift({ label: `Open it: its spells (${it.spells?.length ?? 0}), in the cast window`, target: 'spells' });
    }
    // A thing with charges of a spell laid in it (docs/design/magic.md, Stage M3; game/magic/imbuing.ts).
    if (it.imbued?.charges !== undefined && r.from === 'inv') out.unshift({ label: `Recharge it (${it.imbued.charges} of ${it.imbued.max}): a charge`, target: 'recharge', why: this.play.session.imbuing.whyNotRecharge(it) });
    // A treatise on a part of magic (docs/design/magic.md, Stage M2; game/magic/teaching.ts).
    if (it.part && r.from === 'inv') out.unshift({ label: 'Study it through', target: 'treatise', why: this.play.session.teaching.whyNotStudy(it) });
    if (it.def === 'feathers' && r.from === 'inv') {
      out.unshift({ label: 'Make arrows (in the crafting window)', target: 'fletch' });
    }
    // Clothes to wash (backlog C4), at water to hand.
    if (isGarment(it) && r.from === 'inv' && soiled(this.inv).length) {
      const why = this.play.session.body.washWater() ? null : 'There is no water here to wash in.';
      if (soiled(this.inv).some((i) => i.uid === it.uid)) out.push({ label: 'Wash it', target: 'wash', why });
      if (soiled(this.inv).length > 1) out.push({ label: 'Wash all your clothes', target: 'washall', why });
    }
    if (d.mend && d.durable !== false && it.condition < 95 && r.from === 'inv') {
      out.push({ label: `Mend (${SKILL.get(d.mend.skill)?.name ?? d.mend.skill})`, target: 'mend', why: this.mendNeeds(it).why });
    }
    // A peg leg or a hook strapped to a stump (backlog C8); a peg leg carved from firewood.
    if (r.from === 'inv' && PROSTHESES[it.def]) {
      const at = stumpFor(this.actor, it);
      out.unshift({ label: 'Strap it to your stump', target: 'strapon', why: 'why' in at ? at.why : null });
    }
    if (r.from === 'inv' && it.def === 'firewood') {
      const why = canCarvePeg(this.actor, this.inv);
      if (why !== 'You have no need of a peg leg.') out.push({ label: 'Carve a peg leg (in the crafting window)', target: 'carvepeg' });
    }
    // Clothes and armour altered to fit (backlog C3).
    if (r.from === 'inv' && d.mend && cut(it) && fitOf(it, this.actor) !== 'tailored') {
      out.push({ label: `Alter to fit you (${alterSkill(it)})`, target: 'alter', why: alterNeeds(this.actor, this.inv, it, (names) => !!this.beside(names)).why });
    }
    return out;
  }

  act(a: ItemAction): void {
    const r = this.state.selected;
    if (!r) return;
    if (a.target === 'split') this.splitOne(r);
    else if (a.target === 'gather') this.gather(r.uid);
    else if (a.target === 'consume') this.consume(r);
    else if (a.target === 'cook') this.cook(r);
    else if (a.target === 'potion') {
      const it = this.item(r);
      if (it) this.done(this.play.session.alchemy.drinkPotion(it));
      this.state.selected = null;
    } else if (a.target === 'coat' || a.target === 'rub') {
      const it = this.item(r), w = a.with ? this.inv.get(a.with) : undefined;
      if (it) this.done(a.target === 'rub' ? this.play.session.oils.rubOn(it) : w ? this.play.session.oils.coat(it, w) : 'There is nothing to coat.');
      this.state.selected = null;
    } else if (a.target === 'brewing') {
      this.close();
      this.play.showBrewing();
    } else if (a.target === 'raw') {
      const it = this.item(r);
      if (it) this.done(this.play.session.alchemy.eatRaw(it));
      this.state.selected = null;
    }
    else if (a.target === 'mend') this.mend(r);
    else if (a.target === 'alter') this.alter(r);
    else if (a.target === 'strapon') {
      const it = this.item(r);
      if (it) this.done(strapOn(this.actor, this.inv, it));
      this.state.selected = null;
    } else if (a.target === 'carvepeg' || a.target === 'fletch') this.crafting();
    else if (a.target === 'spells') {
      this.close();
      this.play.showCast();
    }
    else if (a.target === 'recharge') {
      const it = this.item(r), s = this.play.session;
      if (!it) return;
      this.close();
      background(s.imbuing.recharge(it).then(() => s.redraw()), 'recharging');
    }
    else if (a.target === 'treatise') {
      const it = this.item(r), s = this.play.session;
      if (!it) return;
      this.close();
      background(s.teaching.studyTreatise(it).then(() => s.redraw()), 'studying');
    }
    else if (a.target === 'chart') {
      const it = this.item(r);
      if (it) this.play.showChart(it);
    }
    else if (a.target === 'drawmap') {
      const v = this.play.session.survey;
      this.close();
      background(v.draw(a.with as MapKind).then((it) => it && this.play.showChart(it)), 'drawing a map');
    }
    else if (a.target === 'read') this.read(r);
    else if (a.target === 'holyread') {
      const it = this.item(r);
      if (!it) return;
      this.state.message = this.play.session.devotion.readHolyBook(it.uid);
      this.play.say(this.state.message);
      this.play.session.redraw();
    }
    else if (a.target === 'butcher') this.butcher(r);
    else if (a.target === 'bleed') {
      const it = this.item(r);
      if (it) this.done(this.play.session.magic.vamp.drinkBeast(it));
    }
    else if (a.target === 'skin') this.skin(r);
    else if (a.target === 'wash' || a.target === 'washall') {
      const it = this.item(r);
      this.state.message = this.play.session.body.washClothes(a.target === 'wash' && it ? [it.uid] : undefined);
      this.play.session.redraw();
    }
    else this.move(r, a.target);
  }

  // ---- Keys ----------------------------------------------------------------------------------

  /** Every item in the order shown, for moving the choice with the keys. */
  order(): Ref[] {
    const inv = this.inv;
    const refs: Ref[] = [];
    const seen = new Set<string>();
    const push = (i: Item) => {
      if (seen.has(i.uid)) return;
      seen.add(i.uid);
      refs.push({ from: 'inv', uid: i.uid });
    };
    for (const i of inv.worn()) push(i);
    for (const h of ['left', 'right'] as const) {
      const x = inv.held(h);
      if (x) push(x);
    }
    for (const b of inv.backItems()) push(b);
    for (const i of inv.onBelt()) push(i);
    for (const c of inv.containers()) for (const i of [...inv.strapped(c.uid), ...inv.children(c.uid)]) push(i);
    // What lies about, and what is in it (a body's gear, one thing at a time).
    for (const s of this.spots()) for (const i of this.groundAt(s)) {
      refs.push({ from: 'ground', x: s.x, y: s.y, uid: i.uid });
      for (const j of this.groundInside(s, i.uid)) refs.push({ from: 'ground', x: s.x, y: s.y, uid: j.uid });
    }
    return refs;
  }

  // ---- Tabs, lists and doing many at once (docs/design/reputation.md, R3) ------------------------

  /** A list narrowed to the kinds shown, and sorted. */
  shown(items: Item[]): Item[] {
    const f = FILTERS.find((x) => x.id === this.state.filter);
    const out = f && f.kinds.length ? items.filter((i) => f.kinds.includes(defOf(i).kind)) : [...items];
    const by = this.state.sort;
    if (by === 'name') out.sort((a, b) => itemName(a).localeCompare(itemName(b)));
    else if (by === 'weight') out.sort((a, b) => ownWeight(b) - ownWeight(a));
    else if (by === 'worth') out.sort((a, b) => itemValue(b) - itemValue(a));
    return out;
  }

  /** Whether a thing is among those chosen together. */
  isPicked(r: Ref): boolean {
    return this.state.picked.some((p) => p.uid === r.uid);
  }

  /** Chooses a thing, or (with Ctrl or Shift) adds it to or takes it from those chosen together. */
  click(r: Ref, many: boolean): void {
    this.state.menu = null;
    if (!many) {
      this.state.picked = [];
      this.select(r);
      return;
    }
    // Things chosen together are all carried, or all lying about.
    const picked = this.state.picked.filter((p) => p.from === r.from);
    if (!picked.length && this.state.selected && this.state.selected.from === r.from && this.state.selected.uid !== r.uid) picked.push(this.state.selected);
    this.state.picked = picked.some((p) => p.uid === r.uid) ? picked.filter((p) => p.uid !== r.uid) : [...picked, r];
    this.state.selected = r;
  }

  /** Opens the menu of what can be done with a thing, where it was right-clicked. */
  openMenu(r: Ref, x: number, y: number): void {
    if (!this.isPicked(r)) this.state.picked = [];
    this.select(r);
    this.state.menu = { x, y };
  }

  /** Takes up everything lying at a spot nearby (into wherever each best goes), until there is no more room. */
  takeAll(s: Spot): void {
    const items = this.groundAt(s);
    let n = 0, stop = '';
    for (const it of items) {
      const r: Ref = { from: 'ground', x: s.x, y: s.y, uid: it.uid };
      const tree = this.gr.inside(s.x, s.y, it.uid);
      const p = this.inv.bestPlace(it, tree);
      if (!p) {
        stop = this.inv.why(it, { at: 'hand', hand: 'right' }, tree) ?? `You have nowhere to carry the ${itemName(it)}.`;
        break;
      }
      if (!this.move(r, p)) {
        stop = this.state.message;
        break;
      }
      n++;
    }
    this.state.selected = null;
    this.state.picked = [];
    this.state.message = `${n ? `You take ${n === 1 ? 'one thing' : `${n} things`}${s.litres ? ` from the ${s.label.toLowerCase()}` : ''}.` : 'You take nothing.'}${stop ? ` ${stop}` : ''}`;
  }

  /** Puts down everything in a container carried, on the ground here. */
  emptyOut(uid: string): void {
    const kids = this.inv.children(uid);
    const here = this.spots()[0];
    let n = 0;
    for (const it of kids) if (this.move({ from: 'inv', uid: it.uid }, { at: 'ground', x: here.x, y: here.y })) n++;
    this.state.selected = null;
    this.state.message = n ? `You empty ${n === 1 ? 'one thing' : `${n} things`} out onto the ground.` : this.state.message || 'There is nothing in it.';
  }

  /** What can be done with the things chosen together: drop them, put them in a bag, take them up. */
  manyActions(): { label: string; run: () => void }[] {
    const picked = this.state.picked;
    if (picked.length < 2) return [];
    const out: { label: string; run: () => void }[] = [];
    if (picked[0].from === 'ground') out.push({ label: `Take the ${picked.length}`, run: () => this.doMany((r) => this.take(r)) });
    else {
      const here = this.spots()[0];
      out.push({ label: `Drop the ${picked.length}`, run: () => this.doMany((r) => this.move(r, { at: 'ground', x: here.x, y: here.y })) });
      for (const c of this.inv.containers()) {
        if (picked.some((p) => p.uid === c.uid)) continue;
        out.push({ label: `Put the ${picked.length} in your ${itemName(c)}`, run: () => this.doMany((r) => this.move(r, { at: 'in', parent: c.uid })) });
      }
    }
    return out;
  }

  /** Does one thing with each of those chosen together, saying how many it was done with. */
  private doMany(f: (r: Ref) => boolean): void {
    const list = [...this.state.picked];
    let n = 0, why = '';
    for (const r of list) {
      if (f(r)) n++;
      else why ||= this.state.message;
    }
    this.state.picked = [];
    this.state.selected = null;
    this.state.message = `Done with ${n} of ${list.length}.${why ? ` ${why}` : ''}`;
  }

  /** Takes so many off a stack carried, into the best place. */
  splitSome(r: Ref, n: number): void {
    const it = this.item(r);
    n = Math.floor(n);
    if (!it || r.from !== 'inv' || n < 1 || n >= it.qty) {
      this.state.message = it ? `Choose from 1 to ${Math.max(1, it.qty - 1)}.` : '';
      return;
    }
    const part = this.inv.split(it.uid, n)!;
    const err = this.inv.stow(part);
    if (err) {
      it.qty += n;
      this.state.message = err;
      return;
    }
    this.actor.changed();
    this.state.message = `You take out ${n} ${n === 1 ? defOf(part).name : defOf(part).plural ?? `${defOf(part).name}s`}.`;
  }

  /** Puts down some of a stack on the ground here (coin, above all: a stack taken out of a pouch goes back into it). */
  dropSome(r: Ref, n: number): void {
    const it = this.item(r), g = this.game;
    n = Math.floor(n);
    if (!it || r.from !== 'inv' || n < 1) return;
    const part = n >= it.qty ? null : this.inv.split(it.uid, n);
    if (!part) {
      this.move(r, { at: 'ground', x: g.px, y: g.py });
      return;
    }
    this.gr.put(g.px, g.py, [part]);
    this.actor.changed();
    this.play.advance(2);
    this.state.message = `You put down ${itemName(part)}.`;
    this.play.say(this.state.message);
    this.play.session.redraw();
  }

  /** Gathers all the coin, or all the keys, carried into the pouch or onto the ring made for them. */
  gather(uid: string): void {
    const c = this.inv.get(uid);
    if (!c) return;
    const n = this.inv.gatherInto(uid);
    this.play.advance(10);
    this.actor.changed();
    this.state.message = n ? `You gather them into your ${itemName(c)}.` : 'There is nothing more to gather.';
  }

  /** A thing's own figures for the details: what it gives worn, held or carried. */
  stats(it: Item): string[] {
    const d = defOf(it), out: string[] = [];
    // An ingredient of alchemy: what is known of its effects (Stage A1).
    out.push(...this.play.session.alchemy.lines(it));
    const w = d.wear;
    if (w?.regions) {
      const cover = [w.warmth ? `warmth ${w.warmth}` : '', w.armour ? `armour ${w.armour}` : '', w.rain ? `keeps off rain ${Math.round(w.rain * 100)}%` : '', w.wind ? `wind ${Math.round(w.wind * 100)}%` : '', w.sun ? `sun ${Math.round(w.sun * 100)}%` : '', w.wool ? 'warm when wet' : ''].filter(Boolean);
      out.push(`Worn on the ${w.regions.join(', ')} (${w.layer ?? 'a layer'})${cover.length ? `: ${cover.join(', ')}` : ''}.`);
    }
    const m = d.melee;
    if (m) {
      const blows = [m.cut ? `cut ${m.cut}` : '', m.thrust ? `thrust ${m.thrust}` : '', m.bash ? `bash ${m.bash}` : ''].filter(Boolean).join(', ');
      out.push(`In the hand (${SKILL.get(m.skill)?.name ?? m.skill}): ${blows || 'no edge'}; reach ${m.reach}, ${m.seconds} s a blow${m.parry ? `, parry ${m.parry}` : ''}${m.block ? `, block ${m.block}` : ''}.`);
    }
    const rg = d.ranged;
    if (rg) out.push(`Shooting (${SKILL.get(rg.skill)?.name ?? rg.skill}): good to ${rg.range} tiles, at most ${rg.max}; ${rg.seconds} s a shot.`);
    return out;
  }

  /**
   * How a thing compares with what it would replace: worn things against those worn on the same
   * parts in the same layer, a weapon against the one in hand.
   */
  compare(it: Item): string[] {
    const d = defOf(it), out: string[] = [];
    const diff = (a = 0, b = 0, name: string, pctOf = false) => {
      const v = pctOf ? Math.round((a - b) * 100) : a - b;
      return v ? `${name} ${v > 0 ? '+' : ''}${v}${pctOf ? '%' : ''}` : '';
    };
    const w = d.wear;
    if (w?.regions && w.layer && it.loc?.at !== 'worn') {
      const same = this.inv.worn().filter((o) => {
        const ow = defOf(o).wear;
        return !!ow && ow.layer === w.layer && !!ow.regions?.some((r) => w.regions!.includes(r));
      });
      if (!same.length) out.push('Nothing is worn there in that layer now.');
      for (const o of same) {
        const ow = defOf(o).wear!;
        const bits = [diff(w.warmth, ow.warmth, 'warmth'), diff(w.armour, ow.armour, 'armour'), diff(w.rain, ow.rain, 'rain', true), diff(w.wind, ow.wind, 'wind', true)].filter(Boolean);
        out.push(`Against your ${itemName(o)}: ${bits.length ? bits.join(', ') : 'much the same'}.`);
      }
    }
    if (d.melee && it.loc?.at !== 'hand') {
      const held = [this.inv.held('right'), this.inv.held('left')].find((h) => h && defOf(h).melee);
      if (held) {
        const hm = defOf(held).melee!, m = d.melee;
        const bits = [diff(m.cut, hm.cut, 'cut'), diff(m.thrust, hm.thrust, 'thrust'), diff(m.bash, hm.bash, 'bash'), diff(m.reach, hm.reach, 'reach'), diff(hm.seconds, m.seconds, 'speed')].filter(Boolean);
        out.push(`Against your ${itemName(held)}: ${bits.length ? bits.join(', ') : 'much the same'}.`);
      }
    }
    return out;
  }

  // ---- Outfits and disguises (game/law/outfits.ts) ---------------------------------------------------

  /** The outfits kept, each with what of it is missing or not worn, and whether it is the disguise worn. */
  outfits(): { o: Outfit; missing: number; off: number; worn: boolean }[] {
    const of = this.play.session.outfits;
    return of.list().map((o) => {
      const st = of.state(o);
      return { o, missing: st.missing.length, off: st.off.length, worn: of.wearing?.outfit === o.id };
    });
  }

  /** The disguise worn now, in words (null: none, or seen through here). */
  disguiseWords(): string | null {
    const of = this.play.session.outfits, o = of.worn(), q = of.quality();
    if (!o?.disguise) return null;
    return q ? `In disguise as ${o.disguise.persona} (${qualityWord(q)})` : `As ${o.disguise.persona}, but known for yourself here`;
  }

  /** What would help or hinder a disguise put on now (for the form). */
  disguiseMods(): string {
    return this.play.session.outfits.mods().map((m) => `${m.why} ${m.value > 0 ? '+' : ''}${m.value}`).join(', ');
  }

  /** Keeps what is worn as an outfit (or a disguise). */
  saveOutfit(): void {
    const f = this.state.outfit;
    const r = this.play.session.outfits.save(f.name, f.disguise ? { persona: f.persona, claims: f.claims } : undefined);
    if (typeof r === 'string') {
      this.state.message = r;
      return;
    }
    this.state.message = `You will remember this as ${r.name}.`;
    this.state.outfit = { name: '', disguise: false, persona: '', claims: '' };
    this.play.session.redraw();
  }

  wearOutfit(id: string): void {
    this.state.selected = null;
    this.state.message = this.play.session.outfits.wear(id);
    this.play.session.redraw();
  }

  forgetOutfit(id: string): void {
    this.play.session.outfits.remove(id);
    this.state.message = 'Forgotten.';
  }

  key(e: KeyboardEvent): boolean {
    // Typing an outfit's name: the keys are the field's.
    const el = e.target as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && e.code !== 'Escape') return false;
    if (e.code === 'Escape' && (this.state.menu || this.state.picked.length)) {
      this.state.menu = null;
      this.state.picked = [];
      return true;
    }
    if (e.code === 'Escape' || e.code === 'KeyI') {
      this.close();
      return true;
    }
    // The tabs (1 to 4); Escape closes a menu first.
    const tab = TABS.find((t) => e.code === `Digit${t.key}`);
    if (tab) {
      this.state.tab = tab.id;
      return true;
    }
    const list = this.order();
    const cur = this.state.selected;
    const i = cur ? list.findIndex((x) => x.uid === cur.uid) : -1;
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp' || e.code === 'KeyJ' || e.code === 'KeyK') {
      if (!list.length) return true;
      const d = e.code === 'ArrowDown' || e.code === 'KeyJ' ? 1 : -1;
      this.select(list[(i + d + list.length) % list.length]);
      return true;
    }
    const acts = this.actions();
    const find = (re: RegExp) => acts.find((a) => re.test(a.label) && !a.why);
    let a: ItemAction | undefined;
    if (e.code === 'KeyW') a = find(/^Wear|^Take off/);
    else if (e.code === 'KeyH') a = find(/^Hold in right|^Hold in both/) ?? find(/^Hold in left/);
    else if (e.code === 'KeyB') a = find(/^Carry on your back|^Sling across/);
    else if (e.code === 'KeyS') a = find(/^Strap to/);
    else if (e.code === 'KeyL') a = find(/^Hang on your belt/);
    else if (e.code === 'KeyD') a = find(/^Drop/);
    else if (e.code === 'KeyT' || e.code === 'KeyG' || e.code === 'Enter') a = find(/^Take$/) ?? (e.code === 'Enter' ? acts.find((x) => !x.why) : undefined);
    else if (e.code === 'KeyP') a = find(/^Put in your/);
    else if (e.code === 'KeyE') a = find(/^Eat$|^Drink$/);
    else if (e.code === 'KeyC') a = find(/^Cook and eat/);
    else if (e.code === 'KeyM') a = find(/^Mend/);
    else if (e.code === 'KeyA') a = find(/^Wash all/) ?? find(/^Wash it/);
    else if (e.code === 'KeyR') a = find(/^Read/);
    else return false;
    if (a) this.act(a);
    else if (cur) {
      const want = { KeyM: /^Mend/, KeyR: /^Read/, KeyC: /^Cook/, KeyE: /^Eat|^Drink/ }[e.code as 'KeyM'] ?? /^(Wear|Take|Hold|Carry|Hang|Drop|Put)/;
      this.state.message = acts.find((x) => want.test(x.label))?.why ?? 'That cannot be done with it.';
    }
    return true;
  }
}
