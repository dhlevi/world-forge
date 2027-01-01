/**
 * Buying in town: a market's or a shop's goods, over the city view. What is for sale comes from
 * the place (a market sells most everyday things; a smithy blades, tools and armour; a tailor
 * clothes; an apothecary remedies), made by the town's people, in a range of qualities, the
 * same through a day. Bought things go where they best fit (a pack, a bag, the belt, a hand),
 * and cannot be bought with nowhere to carry them.
 *
 * **Haggling** (Trading): the first visit to a place each day makes one check, and its grade sets
 * the prices there for the day, both ways. **Selling:** a shop buys what it deals in (a market,
 * store or pawnshop most things), at a share of the value; things worn, or bags with things in
 * them, must be taken off or emptied first.
 *
 * **The market** (docs/design/economy.md, E1; game/economy/markets.ts): prices follow the town's market,
 * by the good each thing is made of (bread by the staple food, a sword by tools and arms) and the work
 * in it. What is bought takes from the market's stock and what is sold adds to it, so prices move.
 * A thing of a good the market does not deal in is not sold there, and fetches little.
 *
 * **Alchemy's trade** (docs/design/alchemy.md, Stage A4b): the apothecary, the witch and the guild
 * of alchemists buy ingredients and potions near their worth (as a trade good), and sell their own
 * potions of the day at twice theirs; a market or a store buys them at the usual share, fresh plants
 * at half that. Poison is bought only by an apothecary or the guild where the law allows it, at half;
 * else by a fence (game/law/factions.ts). A witch who trusts the wanderer sells a poison.
 */
import { drinkMods, inDrink } from '../game/town/tipplers';
import { reactive } from 'vue';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import type { PlayScreen } from './play';
import type { MarketNode, SitePlace } from '../worker/protocol';
import { ITEM, ITEMS, type Quality } from '../actors/items/defs';
import { GOOD, TRADE_UNITS, tradeId } from '../actors/data/goods';
import { STOCK, STOCK_BY_ITEM } from '../rules/husbandry';
import { CROP_WORLD } from '../actors/data/crops';
import { isMount } from '../rules/mounts';
import { BEAST_BY_ITEM, type Beast } from '../game/economy/train';
import { ALL_METALS, isCoin, POOR_METALS } from '../actors/items/coin';
import { CHANGER_CITY, CHANGER_TOWN } from '../game/economy/coinage';
import { couldBeFewer, recoin, RECOIN_MARKET } from '../game/economy/bank';
import { itemName, itemValue, makeItem, ownWeight, type Item } from '../actors/items/item';
import { Inventory } from '../actors/items/inventory';
import { moneyText } from '../actors/components';
import ShopView from './views/ShopView.vue';
import { check, DC, type Grade } from '../actors/checks';
import { defOf } from '../actors/items/item';
import { wrongSize } from '../actors/items/fit';
import { askPrice, isTradeGood, offerPrice, TRADE_BUY } from '../game/economy/stall-prices';
import { alchemyOffer, buysAlchemy, dealsInAlchemy, POTION_MARKUP, WITCH_TRUST } from '../game/alchemy/alchemy-trade';
import { plantIngredientId } from '../rules/alchemy';
import { RARE_MINERALS } from '../game/alchemy/alchemy';
import { STUFF } from '../actors/items/stuff';
import { jewellerBuys, jewellerWares } from '../game/economy/jewellers';
import { HALL_TAGS, hallBuys, hallWares } from '../game/economy/hall-trade';
import { elvenKeeper, keepsMithril, MITHRIL_DEAR, mithrilHint, mithrilWares, showsMithril } from '../game/economy/mithril';
import type { Resident } from '../world/population';
import { FollowingScreen } from './following';

/** Copper dealt for each point of a name as a trader (game/law/reputation.ts). */
const TRADE_FAME = 200;
const DEAL_WORDS: Record<Grade, string> = {
  fine: 'You strike a hard bargain; they give you their best prices.',
  success: 'You haggle well, and the prices come down.',
  near: 'You haggle, and get the usual prices.',
  fail: 'They see you coming, and ask a little over the odds.',
  fumble: 'You put their backs up; the prices go up.',
};

/** The wanderer's coin of one mint, at a money changer's board. */
export interface CoinRow {
  mint: string;
  name: string;
  amount: string;
  worth: number;
  change: number;
  own: boolean;
  /** How many of each metal, and what they weigh. */
  of: readonly number[];
  kg: number;
  /** What it would come to in the largest metals, and whether that would be fewer coins. */
  large: number;
  fewer: boolean;
}

export interface Offer {
  item: Item;
  price: number;
  /** Carried on a beast of the wanderer's train near by (game/economy/train.ts), not on the person. */
  beast?: Beast;
}

/** The most of a trade good a market will sell at once, and the share of its stock it will part with. */
const TRADE_MOST = 30, TRADE_SPARE = 0.5;

export interface Ware {
  item: Item;
  price: number;
  /** How many are for sale. */
  left: number;
  /** A trade good (E2), priced by the market, its price moving as it is bought. */
  trade?: boolean;
  /** From a caravan's load (E3): bought from it, not the market. */
  cargo?: { units: number };
}

/** What a place's role sells beyond its own list (a store and a pawnshop sell much). */
/** What a treasured metal fetches among those who treasure it. */
const TREASURED = 1.5;
const ROLE_ALIAS: Record<string, string[]> = { pawnshop: ['market', 'store'], store: ['store'], stables: ['market'], alchemist: ['apothecary'], 'guild:smiths': ['smithy'], hallfactor: ['deep:market'] };

export class ShopScreen extends FollowingScreen {
  readonly view = ShopView;
  popup = true;
  readonly state = reactive({ message: '', version: 0, tab: 'buy' as 'buy' | 'sell' | 'prices' | 'coin' });
  readonly wares: Ware[];
  /** The day's haggling here, and what it said. */
  readonly deal: Grade;
  readonly dealText: string;
  private tags: Set<string>;
  /** Coin is scarce here (a village, the New World, the tribes): past a little a day, they pay in trade (E5). */
  readonly scarce: boolean;
  /** What a stranger's or a war's prices are raised by here (game/deep/deep-politics.ts). */
  private dear = 1;
  /** The same, for trade goods (raised by the wanderer's name, never lowered). */
  private dearTrade = 1;
  /** The market here (none: a city of the deep, or prices by the items' worth alone). */
  readonly market: MarketNode | undefined;
  /** What is cheap and dear in the market here, in a line. */
  readonly marketText: string;
  /** A city of the deep: it sells its own food and drink, not the land's. */
  private readonly deep: boolean;

  /** A town of the small folk (halflings, deep gnomes): its clothes, armour, weapons and tools are made small. */
  readonly small: boolean;

  /** The seller, where the shop was opened by talking to them (their looks and the wanderer's move the haggling: game/town/attraction.ts). */
  constructor(readonly play: PlayScreen, readonly place: SitePlace, readonly make: string | undefined, readonly keeper?: Resident) {
    super();
    this.small = play.session.townSmall();
    const base = [place.kind, place.role ?? '', ...(ROLE_ALIAS[place.role ?? ''] ?? [])];
    // A city of the deep (from 4 December 2026): its own goods as well (sold "deep:market" and the like).
    this.deep = /^deeptown/.test(play.session.game.hud.town?.id ?? '');
    this.tags = new Set(this.deep ? [...base, ...base.map((t) => `deep:${t}`)] : base);
    this.deal = this.haggle();
    this.market = this.deep ? undefined : play.session.markets.here();
    this.scarce = !this.deep && !place.cargo && play.session.coins.scarce();
    this.marketText = this.market ? play.session.markets.summary(this.market) : '';
    // Its prices are seen, and kept in mind (E2: the trader's reckoning of where goods fetch more).
    if (this.market) play.session.markets.see(this.market);
    const dear = play.session.politics.priceFactor(play.session.game.hud.town?.id ?? play.session.game.hud.settlement?.id);
    // (And the wanderer's name here: a known trader pays less, a known rogue more: game/law/reputation.ts.
    // Trade goods only ever dearer, so that a stall's price to buy stays above what it gives.)
    // (And the factions: a fellow of the keeper's guild pays less: game/law/factions.ts.)
    const fellow = play.session.factions.priceFactor(keeper);
    this.dear = dear * play.session.reputation.buyFactor() * fellow;
    this.dearTrade = dear * Math.max(1, play.session.reputation.buyFactor() * fellow);
    this.dealText = `${DEAL_WORDS[this.deal]}${dear > 1 ? ` Prices here are ${dear >= 1.5 ? 'steep for a stranger' : 'high'}${play.session.politics.atWar(play.session.politics.place(play.session.politics.nodeOf(play.session.game.hud.town?.id))?.realmId) ? ', with the war' : ''}.` : ''}`;
    this.wares = this.stock();
    // A dwarven smith who keeps mithril, and does not trust the wanderer with it, gives a hint (game/economy/mithril.ts).
    if (keeper && keepsMithril(keeper) && !showsMithril(play.session, keeper)) this.state.message = mithrilHint(keeper);
    // Face to face over the counter: a disguise is looked over (game/law/outfits.ts).
    if (keeper) play.session.outfits.closeLook(keeper);
    else play.session.outfits.closeLookAt(place.id, 'The one who keeps the stall');
  }

  protected followed() {
    return this.play.player;
  }

  /** Trading, once a day at a place: the grade holds for the day. */
  private haggle(): Grade {
    const now = this.play.now(), a = this.play.player;
    const mods = this.keeper ? [...this.play.session.attraction.mods(this.keeper, 'trading'), ...drinkMods(inDrink(this.keeper, this.play.now()), 'trading')] : [];
    return this.play.session.dealings.once(now, this.place.id, 'trading', () => (a ? check(a, 'trading', { difficulty: DC.routine, now, mods }).grade : 'near'));
  }

  /** A thing's size, as it bears on the wanderer ('' when it fits them, or is not made in sizes). */
  sizeWords(it: Item): string {
    const a = this.play.player, wrong = a ? wrongSize(it, a) : null;
    return wrong === 'big' ? 'made for bigger folk' : wrong === 'small' ? 'made for the small folk' : '';
  }

  /** Whether this place deals in alchemy's goods as its own trade (an apothecary, a witch, the guild of alchemists). */
  alchemist(): boolean {
    return dealsInAlchemy(this.tags);
  }

  /** Whether this place buys a kind of thing. */
  deals(it: Item): boolean {
    const d = defOf(it);
    if (isCoin(it)) return false;
    // A caravan's merchant sells its load; it does not buy.
    if (this.place.cargo) return false;
    // Alchemy's goods (Stage A4b: game/alchemy/alchemy-trade.ts): poison only where the law allows, to those who deal in it.
    const alch = buysAlchemy(it, this.tags, this.play.session.justice.settlement()?.id);
    if (alch !== undefined) return alch;
    if (this.place.kind === 'market' || this.tags.has('store') || this.tags.has('pawnshop')) return d.value > 0;
    // A jeweller (game/economy/jewellers.ts): jewellery, stones, wire and chains, and the precious bars.
    if (this.tags.has('jeweller') && jewellerBuys(it)) return true;
    // The merchants of the dwarves' halls (game/economy/hall-trade.ts).
    for (const t of HALL_TAGS) if (this.tags.has(t) && hallBuys(t, it)) return true;
    return !!d.sold?.some((t) => this.tags.has(t));
  }

  /** Stolen in this town: its merchants know it, and will not buy it (a fence will: game/law/factions.ts). */
  known(it: Item): boolean {
    return !!it.stolenAt && it.stolenAt === this.play.session.justice.settlement()?.id;
  }

  /** What they would pay for a thing (0: nothing): a trade good near its price in the market, a thing used half or less. */
  offerFor(it: Item): number {
    // Alchemy's goods (Stage A4b): near their worth to those who deal in them (poison at half); fresh plants at half to a market.
    const alch = alchemyOffer(it, this.tags, this.deal, this.play.session.reputation.sellFactor());
    if (alch !== undefined) return alch;
    // A map: near its worth to those who deal in them, and little to a town that has had the same ground (game/travel/survey.ts).
    if (it.chart) return Math.round(offerPrice(itemValue(it), it.def, this.deal, 1, this.maps() !== 'market' && this.maps() !== null) * this.play.session.survey.fresh(it.chart, this.play.session.justice.settlement()?.id));
    const m = this.play.session.markets.itemFactor(defOf(it), this.market);
    // Cut stones, to those who live by them: near their price, as a trade good is (from play, 23 December 2026: wealth light to carry).
    if (it.def === 'gem' && this.stones()) return offerPrice(itemValue(it), it.def, this.deal, m.factor, true);
    // (A known trader is given more for used things: game/law/reputation.ts. Trade goods sell near the market's price.)
    // (A master of a guild of this town sells their own work in its craft for a tenth more: game/law/factions.ts.
    // Mithril, among elves and dwarves, for half again: crafting.md, The metals.)
    return offerPrice(itemValue(it), it.def, this.deal, m.factor * this.play.session.factions.markFactor(it) * this.treasured(it) * (isTradeGood(it.def) ? 1 : this.play.session.reputation.sellFactor()));
  }

  /** Whether this place deals in cut stones as its own trade (a jeweller, a gem merchant). */
  private stones(): boolean {
    return this.tags.has('jeweller') || this.tags.has('gems');
  }

  /** Half again for a thing of a metal the folk here treasure (mithril among elves and dwarves): most of the townsfolk about of those kinds. */
  treasured(it: Item): number {
    const by = it.stuff ? STUFF[it.stuff]?.treasured : undefined;
    if (!by?.length) return 1;
    const folk = [...this.play.session.people.all()];
    const theirs = folk.filter((r) => by.includes(r.p.look?.kind ?? 'human')).length;
    return folk.length && theirs * 2 > folk.length ? TREASURED : 1;
  }

  /** A trade good's price here for one unit, as the market stands now. */
  tradePrice(id: string): number {
    const d = ITEM.get(id)!, m = this.play.session.markets.itemFactor(d, this.market);
    return askPrice(d.value, id, this.deal, m.factor, this.dearTrade);
  }

  /** What the wanderer carries that could be sold here, and why not where not. */
  offers(): (Offer & { why: string | null })[] {
    void this.state.version;
    const inv = this.inv;
    if (!inv) return [];
    const train = this.play.session.train;
    // What the beasts near by carry can be sold too, unloaded where they stand.
    const carried = train.near().flatMap((b) => b.store.at(0, 0).filter((it) => this.deals(it)).map((it) => {
      const price = this.offerFor(it);
      const why = b.store.inside(0, 0, it.uid).length ? 'Empty it first.' : price <= 0 ? 'They would give nothing for it.' : this.known(it) ? 'They know whose that is: it was stolen here.' : null;
      return { item: it, price, why, beast: b };
    }));
    return [...inv.d.items
      .filter((it) => this.deals(it))
      .map((it) => {
        const price = this.offerFor(it);
        const why = it.loc?.at === 'worn' ? 'Take it off first.' : inv.descendants(it.uid).length || inv.strapped(it.uid).length ? 'Empty it first.' : price <= 0 ? 'They would give nothing for it.' : this.known(it) ? 'They know whose that is: it was stolen here.' : null;
        return { item: it, price, why };
      }), ...carried]
      // What can be sold now first.
      .sort((a, b) => Number(!!a.why) - Number(!!b.why));
  }

  sell(o: Offer): void {
    const inv = this.inv;
    if (!inv) return;
    if (o.beast ? !o.beast.store.all(0, 0).some((i) => i.uid === o.item.uid) : !inv.get(o.item.uid)) return;
    const price = this.offerFor(o.item);
    if (o.beast) o.beast.store.take(0, 0, o.item.uid);
    else inv.drop(o.item.uid);
    // Where coin is scarce (E5), past a little coin a day they pay in trade at their stall.
    let coin = price, inKind = 0;
    if (this.scarce) {
      const b = this.play.session.markets.barterAt(this.place.id);
      coin = Math.min(price, Math.max(0, this.play.session.markets.barterCoin(this.market) - b.paid));
      b.paid += coin;
      inKind = price - coin;
      b.credit += inKind;
    }
    if (o.item.chart) this.play.session.survey.took(o.item.chart, this.play.session.justice.settlement()?.id);
    inv.earn(coin);
    // Dealing, seen by the one dealt with: a name as a trader (game/law/reputation.ts).
    this.play.session.reputation.deed('trader', price / TRADE_FAME, 1);
    this.play.session.markets.trade(defOf(o.item), o.item.qty, this.market, true, ownWeight(o.item) / Math.max(1, o.item.qty));
    this.play.advance(60);
    this.refreshTrade();
    const msg = `You sell ${itemName(o.item, true)}${o.beast ? ` from ${this.play.session.train.the(o.beast)}` : ''} for ${moneyText(price)}${inKind ? `: ${coin ? `${moneyText(coin)} in coin, and ` : ''}${moneyText(inKind)} in trade at their stall, for they have little coin` : ''}.`;
    this.state.message = msg;
    this.play.say(msg);
  }

  /** Pays a price: what they owe in trade first, then coin. */
  private payFor(price: number): void {
    const inv = this.inv;
    if (!inv) return;
    let left = price;
    if (this.scarce) {
      const b = this.play.session.markets.barterAt(this.place.id), use = Math.min(b.credit, left);
      b.credit -= use;
      left -= use;
    }
    inv.pay(left);
  }

  /** What they owe the wanderer in trade today (E5). */
  credit(): number {
    return this.scarce ? this.play.session.markets.barterAt(this.place.id).credit : 0;
  }

  /** The wanderer's coin by its mint, with what it is worth here, and what a money changer here gives for it (0: none here). */
  coinRows(): CoinRow[] {
    const inv = this.inv, coins = this.play.session.coins;
    if (!inv) return [];
    const here = coins.here();
    return inv.coins().map((c) => ({ mint: c.mint, name: coins.name(c.mint), amount: coins.amount(c.mint, c.n), worth: c.worth, change: Math.floor(c.n * coins.changeRate(c.mint)), own: c.mint === here || c.mint === '?', of: c.of, kg: c.kg, large: Math.min(c.n - 1, Math.floor(c.n * RECOIN_MARKET)), fewer: couldBeFewer(c.of, c.n, coins.poor(c.mint) ? POOR_METALS : ALL_METALS) }));
  }

  /** Whether there is a money changer here (a town's or a city's market). */
  changer(): boolean {
    return this.place.kind === 'market' && !this.place.cargo && !!this.market && this.market.tier !== 'village';
  }

  /** One's coin of a mint in the largest metals (for a fee), or in silver and copper (for nothing), at the money changer. */
  recoin(mint: string, large: boolean): void {
    const inv = this.inv, coins = this.play.session.coins;
    if (!inv || !this.changer()) return;
    const got = recoin(inv, mint, large ? 'large' : 'small', large ? RECOIN_MARKET : 1, coins.poor(mint) ? POOR_METALS : ALL_METALS);
    this.play.advance(300);
    this.play.player?.changed();
    const msg = large ? `The money changer counts your coppers and your silver twice, keeps his share, and pushes ${coins.amount(mint, got)} across the board.` : 'The money changer breaks your large coin into silver and copper.';
    this.state.message = msg;
    this.play.say(msg);
  }

  /** Changes all of a mint's coin into the coin of the place, at the money changer. */
  changeCoin(mint: string): void {
    const inv = this.inv, coins = this.play.session.coins;
    if (!inv) return;
    const name = coins.name(mint), got = coins.change(inv, mint);
    if (!got) return;
    this.play.advance(300);
    const msg = `The money changer weighs your ${name}, bites a coin or two, and gives you ${moneyText(got)} in the coin of the place.`;
    this.state.message = msg;
    this.play.say(msg);
  }

  /** The changers' board of the realms' coin. */
  board() {
    return this.changer() ? this.play.session.coins.board(this.inv) : [];
  }

  /** How much of the coin of the place is in the purse. */
  ownCoin(): number {
    return this.inv?.coins().find((x) => x.mint === this.play.session.coins.here())?.n ?? 0;
  }

  /** Buys coin of another realm with coin of the place, for the road. */
  buyCoin(mint: string, sum: number): void {
    const inv = this.inv, c = this.play.session.coins;
    const got = inv && this.changer() ? c.buy(inv, mint, sum, this.market?.tier === 'city' ? CHANGER_CITY : CHANGER_TOWN) : 0;
    if (!got) return;
    this.play.advance(300);
    this.play.player?.changed();
    const msg = `The money changer gives you ${c.amount(mint, got)} in ${c.name(mint)}, for ${moneyText(sum)}.`;
    this.state.message = msg;
    this.play.say(msg);
  }

  /** This market's trade with the markets about (E3): what comes in from where, and goes out. */
  tradeLines(): string[] {
    return this.market && this.market.tier !== 'village' ? this.play.session.markets.tradeLines(this.market) : [];
  }

  /** Where this market's goods are known to fetch more, or cost less (seen or heard of). */
  elsewhere(): string[] {
    return this.market ? this.play.session.markets.elsewhere(this.market).slice(0, 12).map((x) => x.text) : [];
  }

  /** Where a thing offered for sale is: on the wanderer, or on a beast of theirs. */
  whereOffer(o: Offer): string {
    if (o.beast) return `on ${this.play.session.train.the(o.beast)}`;
    return this.inv ? this.inv.where(o.item.loc) : '';
  }

  /** The market's goods and their prices here, with how its stock stands. */
  prices(): { id: string; name: string; factor: number; word: string; stockWord: string }[] {
    if (!this.market) return [];
    return this.play.session.markets.report(this.market).map((p) => ({ ...p, stockWord: p.stock < 0.6 ? 'little to be had' : p.stock > 1.6 ? 'a glut of it' : '' }));
  }

  get inv(): Inventory | undefined {
    return this.play.player?.get(Inventory);
  }

  /** Who deals in maps here, if anyone: the cartographers' (or adventurers') guild, a library, a market of a town. */
  private maps(): 'guild' | 'library' | 'market' | null {
    return /^guild:(cartographers|adventurers)$/.test(this.place.role ?? '') ? 'guild' : this.place.role === 'library' ? 'library' : this.place.kind === 'market' ? 'market' : null;
  }

  /** The day's goods: each kind sold here, in one or two qualities. */
  private stock(): Ware[] {
    const day = Math.floor(this.play.now() / 86400);
    const r = mulberry32(hashString(`${this.place.id}|${day}`));
    const tags = this.tags;
    const fine = this.place.kind === 'shop', smiths = this.place.role === 'guild:smiths';
    // A city of the deep that mistrusts strangers charges them more, and so does one at war (U6).
    const dear = this.dear;
    const out: Ware[] = [];
    for (const d of ITEMS) {
      // (Maps are of somewhere: game/travel/survey.ts, below.)
      if (d.id === 'map' || !d.sold?.some((t) => tags.has(t))) continue;
      // A mount only where it is bred (rules/mounts.ts).
      const ride = BEAST_BY_ITEM.get(d.id);
      if (ride && ride !== 'mule' && isMount(ride) && !this.play.session.riding.bredHere(ride)) continue;
      // Below the land, no bread, cheese or apples of the land: the deep's own food and drink.
      if (this.deep && (d.kind === 'food' || d.kind === 'drink') && !d.sold.some((t) => t.startsWith('deep:')) && d.id !== 'waterskin') continue;
      // The crops of the New World, or of the Old in the New, only where there is trade between them (H4).
      const world = CROP_WORLD.get(d.id);
      if (world && (this.deep || !this.play.session.markets.growsHere(world, this.market))) continue;
      if (this.place.kind === 'market' && r() < 0.25) continue;
      // What the market does not deal in is not sold here (no silk where there is none to be had).
      const mf = this.play.session.markets.itemFactor(d, this.market);
      if (!mf.dealt) continue;
      // The smiths' hall keeps only fine work (docs/design/factions.md, Stage F3).
      const qs: Quality[] = smiths ? [r() < 0.15 ? 'masterwork' : 'fine'] : [r() < 0.25 ? 'poor' : 'common'];
      if (fine && !smiths && r() < 0.35) qs.push(r() < 0.12 ? 'masterwork' : 'fine');
      for (const q of qs) {
        const item = makeItem(d.id, { quality: q, make: this.make, qty: d.stack ? Math.min(d.stack, d.id === 'arrows' ? 20 : 1) : 1, small: this.small });
        out.push({ item, price: askPrice(itemValue(item), d.id, this.deal, mf.factor, dear), left: d.stack ? 6 : 1 + Math.floor(r() * 3) });
      }
    }
    const maps = this.maps();
    if (maps && !this.deep) for (const item of this.play.session.survey.wares(maps, r)) out.push({ item, price: askPrice(itemValue(item), item.def, this.deal, 1, dear), left: 1 });
    // An apothecary's, a witch's or the guild's ingredients of alchemy (Stage A1): minerals and dried
    // herbs of the day; and their potions of the day, at twice their worth (Stage A4b).
    if (this.alchemist()) {
      const al = this.play.session.alchemy, guild = tags.has('guild:alchemists');
      // The book of alchemy and the rare minerals are the guild's journeymen's (docs/design/factions.md, Stage F3).
      const kept = guild && this.play.session.factions.hallRank(this.place) < 1;
      for (let i = out.length - 1; i >= 0; i--) if (kept && out[i].item.def === 'alchemy_book') out.splice(i, 1);
      for (const item of al.wares(r, guild)) if (!(kept && RARE_MINERALS.has(al.ingredientOf(item)?.id ?? ''))) out.push({ item, price: askPrice(itemValue(item), item.def, this.deal, 1, dear), left: 3 + Math.floor(r() * 4) });
      const where = guild ? 'guild' : tags.has('witch') ? 'witch' : 'apothecary';
      const trusted = where === 'witch' && !!this.keeper && this.play.session.people.opinions.of(this.keeper.p.id, this.play.now()) >= WITCH_TRUST;
      for (const item of al.potionWares(r, where, trusted)) out.push({ item, price: askPrice(itemValue(item), item.def, this.deal, 1, dear * POTION_MARKUP), left: 1 + Math.floor(r() * 3) });
    }
    // A jeweller's wares of the day (game/economy/jewellers.ts): wire, chains, stones (the sea's in a port) and pieces.
    if (this.tags.has('jeweller')) {
      for (const w of jewellerWares(r, !!this.market?.port)) out.push({ item: w.item, price: this.stonePrice(w.item, dear), left: w.left });
    }
    // The wares of a merchant of the dwarves' halls (game/economy/hall-trade.ts).
    for (const t of HALL_TAGS) {
      if (this.tags.has(t)) for (const w of hallWares(t, r)) out.push({ item: w.item, price: this.stonePrice(w.item, dear), left: w.left });
    }
    // A dwarven smith's or merchant's mithril, for a trusted friend (game/economy/mithril.ts): dear.
    if (this.keeper && showsMithril(this.play.session, this.keeper)) {
      for (const w of mithrilWares(r, elvenKeeper(this.keeper))) out.push({ item: w.item, price: Math.round(askPrice(itemValue(w.item), w.item.def, this.deal, 1, dear) * MITHRIL_DEAR), left: w.left });
    }
    // A caravan's load (E3): its goods, as many as it carries, at a tenth over their price where they came from.
    if (this.place.cargo) {
      for (const c of this.place.cargo) {
        const d = ITEM.get(tradeId(c.good));
        if (!d || c.units <= 0) continue;
        out.push({ item: makeItem(d.id), price: Math.max(1, Math.round(d.value * c.price * TRADE_BUY[this.deal])), left: c.units, trade: true, cargo: c });
      }
      return out;
    }
    // The trade goods of the market (E2): every good it deals in, by the unit, as much as it can spare.
    const m = this.market;
    if (m && this.place.kind === 'market') {
      for (const u of TRADE_UNITS) {
        const k = GOOD.get(u.good)!;
        if (!m.f[k]) continue;
        out.push({ item: makeItem(tradeId(u.good)), price: this.tradePrice(tradeId(u.good)), left: this.spare(k, u.kg), trade: true });
      }
    }
    return out;
  }

  /** What a jeweller asks: for a cut stone, near its price (and never less than would be given for it back). */
  private stonePrice(it: Item, dear: number): number {
    const f = this.play.session.markets.itemFactor(defOf(it), this.market).factor;
    return it.def === 'gem' && this.stones() ? askPrice(itemValue(it), it.def, this.deal, f, this.dearTrade, true) : askPrice(itemValue(it), it.def, this.deal, 1, dear);
  }

  /** How many units of a good the market can spare (kg each). */
  private spare(k: number, kg: number): number {
    const m = this.market!, mk = this.play.session.markets;
    return Math.max(0, Math.min(TRADE_MOST, Math.floor(((mk.stock(m, k) - (1 - TRADE_SPARE)) * mk.target(m, k)) / kg)));
  }

  /** The trade goods' prices and what is left, as the market now stands. */
  private refreshTrade(): void {
    for (const w of this.wares) if (w.trade && !w.cargo) {
      const u = TRADE_UNITS.find((x) => tradeId(x.good) === w.item.def)!;
      w.price = this.tradePrice(w.item.def);
      w.left = this.spare(GOOD.get(u.good)!, u.kg);
    }
  }

  buy(w: Ware): void {
    const inv = this.inv;
    if (!inv || w.left <= 0) return;
    // What they owe in trade goes first (E5: barter where coin is scarce).
    const credit = this.scarce ? Math.min(this.credit(), w.price) : 0;
    if (inv.money() < w.price - credit) {
      this.state.message = `You have only ${moneyText(inv.money())}${credit ? `, and ${moneyText(credit)} in trade with them` : ''}.`;
      return;
    }
    const train = this.play.session.train;
    // A pack mule or a handcart (E2): it joins the wanderer's train, beside them.
    const beast = BEAST_BY_ITEM.get(w.item.def);
    if (beast) {
      w.left--;
      this.payFor(w.price);
      const b = train.add(beast);
      this.play.advance(600);
      const msg = `You buy ${itemName(w.item, true)} for ${moneyText(w.price)}. It waits beside you${b.kind !== 'cart' ? ', flicking its ears' : ''}; what it carries you reach from beside it (the inventory).`;
      this.state.message = msg;
      this.play.say(msg);
      return;
    }
    // A beast for the homestead (docs/design/homestead.md, H5): led off on its halter (poultry are carried).
    const stock = STOCK_BY_ITEM.get(w.item.def);
    if (stock && !STOCK[stock.kind].carried) {
      const herd = this.play.session.stock;
      if (herd.full) {
        this.state.message = 'You have as many beasts on the halter as you can manage.';
        return;
      }
      w.left--;
      this.payFor(w.price);
      const b = herd.buy(stock.kind, stock.female);
      this.play.advance(600);
      const msg = `You buy ${itemName(w.item, true)} for ${moneyText(w.price)}. ${b.female ? 'She' : 'He'} follows you on a halter: lead ${b.female ? 'her' : 'him'} to your homestead.`;
      this.state.message = msg;
      this.play.say(msg);
      return;
    }
    const it = makeItem(w.item.def, { quality: w.item.quality, make: w.item.make, qty: w.item.qty, small: w.item.small });
    // An ingredient of alchemy keeps what it is (Stage A1).
    if (w.item.ing) Object.assign(it, { ing: w.item.ing, ingName: w.item.ingName, ingValue: w.item.ingValue });
    // What it is made of, and the stones set in it (crafting.md, Jewellery).
    if (w.item.stuff) it.stuff = w.item.stuff;
    if (w.item.set) it.set = { ...w.item.set };
    if (w.item.haft) it.haft = w.item.haft;
    // A potion keeps what is in it (Stage A4b).
    if (w.item.potion) it.potion = { ...w.item.potion, effects: w.item.potion.effects.map((e) => ({ ...e })) };
    // An herbal tells of the plants of the country it is bought in (Stage A4d).
    if (it.def === 'herbal') {
      const plants = this.play.session.alchemy.localPlants();
      if (plants) it.herbs = plants.filter((p) => p.kind !== 'tree').map((p) => plantIngredientId(p.name));
    }
    let onto: Beast | undefined;
    const why = inv.stow(it);
    if (why) {
      // What the wanderer cannot carry goes on a beast of theirs near by, if one has room.
      onto = train.near().find((b) => train.put(b, it));
      if (!onto) {
        this.state.message = why;
        return;
      }
    }
    w.left--;
    this.payFor(w.price);
    this.play.session.reputation.deed('trader', w.price / TRADE_FAME, 1);
    if (w.cargo) w.cargo.units--;
    else this.play.session.markets.trade(defOf(it), it.qty, this.market, false, ownWeight(it) / Math.max(1, it.qty));
    if (w.trade && !w.cargo) this.refreshTrade();
    this.play.advance(60);
    const placed = inv.get(it.uid);
    const msg = `You buy ${itemName(it, true)} for ${moneyText(w.price)}; it goes ${onto ? `on ${train.the(onto)}` : placed ? inv.where(placed.loc) : 'in with the others like it'}.`;
    this.state.message = msg;
    this.play.say(msg);
  }

  key(e: KeyboardEvent): boolean {
    if (e.code !== 'Escape') return false;
    this.close();
    return true;
  }
}
