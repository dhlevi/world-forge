<script setup lang="ts">
/** A market's or shop's goods: what is for sale, at what price, and buying. */
import { soilWords } from '../../actors/items/soil';
import { computed } from 'vue';
import type { ShopScreen, Ware } from '../shop';
import CoinBoard from './CoinBoard.vue';
import ItemIcon from '../../components/ItemIcon.vue';
import { conditionWord, defOf, itemName, ownWeight, QUALITY_WORD } from '../../actors/items/item';
import { moneyText } from '../../actors/components';
import { coinWeight, coinWords } from '../../actors/items/coin';

const props = defineProps<{ screen: ShopScreen }>();
const screen = props.screen;
const ui = screen.state;

const KIND_NAMES: Record<string, string> = {
  container: 'Bags and packs', clothing: 'Clothes', armour: 'Armour', jewellery: 'Jewellery', weapon: 'Arms', tool: 'Tools', food: 'Food', drink: 'Drink',
  medicine: 'Remedies', light: 'Light', goods: 'Goods', book: 'Books', music: 'Instruments', trade: 'Trade goods (the price moves as you buy)',
};
const groups = computed(() => {
  void ui.version;
  const m = new Map<string, Ware[]>();
  for (const w of screen.wares) {
    const k = w.trade ? 'trade' : defOf(w.item).kind;
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(w);
  }
  return [...m].map(([k, list]) => ({ name: KIND_NAMES[k] ?? k, list }));
});
const offers = computed(() => {
  void ui.version;
  return screen.offers();
});
const purse = computed(() => {
  void ui.version;
  return screen.inv?.money() ?? 0;
});
/** The market's goods and their prices here (game/economy/markets.ts), cheapest first. */
const prices = computed(() => {
  void ui.version;
  return screen.prices();
});
const coins = computed(() => {
  void ui.version;
  return screen.coinRows();
});
const changer = computed(() => {
  void ui.version;
  return screen.changer();
});
const board = computed(() => (void ui.version, ui.tab === 'coin' ? screen.board() : []));
const ownCoin = computed(() => (void ui.version, screen.ownCoin()));
const credit = computed(() => {
  void ui.version;
  return screen.credit();
});
const trade = computed(() => {
  void ui.version;
  return ui.tab === 'prices' ? screen.tradeLines() : [];
});
const elsewhere = computed(() => {
  void ui.version;
  return ui.tab === 'prices' ? screen.elsewhere() : [];
});
const load = computed(() => {
  void ui.version;
  return screen.inv?.loadInfo();
});
</script>

<template>
  <div class="shop card">
    <header class="row">
      <div>
        <h2>{{ screen.place.name }}</h2>
        <div class="dim">{{ screen.place.quarter }}<span v-if="screen.make">; {{ screen.make }} goods</span></div>
      </div>
      <span class="grow" />
      <div class="dim">You have {{ moneyText(purse) }}<span v-if="load">; carrying {{ load.kg.toFixed(1) }} of {{ load.comfortable.toFixed(0) }} kg ({{ load.load }})</span></div>
      <button @click="screen.play.showInventory()">Inventory</button>
      <button @click="screen.close()">Done (Esc)</button>
    </header>
    <div class="row tabs">
      <button :class="{ on: ui.tab === 'buy' }" @click="ui.tab = 'buy'">Buy</button>
      <button :class="{ on: ui.tab === 'sell' }" @click="ui.tab = 'sell'">Sell</button>
      <button v-if="screen.market" :class="{ on: ui.tab === 'prices' }" @click="ui.tab = 'prices'">The market</button>
      <button v-if="coins.length > 1 || (changer && coins.length)" :class="{ on: ui.tab === 'coin' }" @click="ui.tab = 'coin'">Coin</button>
      <span class="dim deal">{{ screen.dealText }}</span>
    </div>
    <div v-if="screen.marketText" class="dim deal">{{ screen.marketText }}</div>
    <div v-if="screen.scarce" class="dim deal">Coin is scarce here: past a little a day, they pay for what they buy in trade at their stall.<span v-if="credit"> You have {{ moneyText(credit) }} in trade with them.</span></div>
    <div v-if="ui.tab === 'coin'" class="shop-list">
      <p class="dim">Your coin, by the realm that minted it, and what it is worth here. Foreign coin is worth the silver in it and how its realm fares; a seller takes it for less, an enemy's for half{{ changer ? '; the money changer here takes less, and for two in a hundred gives you large coin for small. A counting house does it cheaper' : '' }}.</p>
      <div v-for="c in coins" :key="c.mint" class="ware good">
        <span class="nm">{{ coinWords(c.of) || c.amount }} <span class="dim">in {{ c.name }}, {{ coinWeight(c.kg) }}</span></span>
        <span class="dim">{{ c.own ? 'the coin of the place' : `worth ${moneyText(c.worth)} to a seller` }}</span>
        <span v-if="changer" class="acts">
          <button v-if="!c.own && c.change > 0" @click="screen.changeCoin(c.mint)">Into the coin of the place ({{ moneyText(c.change) }})</button>
          <button v-if="c.own && c.fewer && c.large > 0" :title="`He keeps two in a hundred: ${c.amount} becomes ${moneyText(c.large)}`" @click="screen.recoin(c.mint, true)">Into larger coin ({{ moneyText(c.large) }})</button>
          <button v-if="c.own && (c.of[2] || c.of[3])" @click="screen.recoin(c.mint, false)">Break the gold</button>
        </span>
        <span v-else />
      </div>
      <CoinBoard :rows="board" :own="ownCoin" @buy="(m, n) => screen.buyCoin(m, n)" />
    </div>
    <div v-else-if="ui.tab === 'prices'" class="shop-list">
      <p class="dim">What the goods of the market fetch here, against their usual price the world over.</p>
      <div v-for="p in prices" :key="p.id" class="ware good">
        <span class="nm">{{ p.name }}</span>
        <span :class="p.factor < 0.85 ? 'cheap' : p.factor > 1.18 ? 'dear' : 'dim'">{{ p.word }}</span>
        <span class="dim">{{ p.stockWord }}</span>
      </div>
      <template v-if="trade.length">
        <div class="cc-label">Its trade</div>
        <p v-for="(l, i) in trade" :key="`t${i}`" class="elsewhere">{{ l }}</p>
      </template>
      <div class="cc-label">Elsewhere, as far as you know</div>
      <p v-if="!elsewhere.length" class="dim">You know of nowhere that pays much more for these goods, or sells them much cheaper. Look over other markets, or ask about the news.</p>
      <p v-for="(l, i) in elsewhere" :key="i" class="elsewhere">{{ l }}</p>
    </div>
    <div v-else-if="ui.tab === 'sell'" class="shop-list">
      <p v-if="!offers.length" class="dim">You carry nothing they would buy.</p>
      <div v-for="o in offers" :key="o.item.uid" class="ware" :class="{ gone: !!o.why }">
        <span class="nm"><ItemIcon :item="o.item" />{{ itemName(o.item) }} <span class="dim">{{ QUALITY_WORD[o.item.quality] }}, {{ conditionWord(o.item.condition) }}<template v-if="soilWords(o.item)">, {{ soilWords(o.item) }}</template></span></span>
        <span class="dim">{{ o.why ?? screen.whereOffer(o) }}</span>
        <span class="price">{{ o.price > 0 ? moneyText(o.price) : '' }}</span>
        <button :disabled="!!o.why" @click="screen.sell(o)">Sell</button>
      </div>
    </div>
    <div v-else class="shop-list">
      <p v-if="!screen.wares.length" class="dim">Nothing here is for sale to you today.</p>
      <div v-for="g in groups" :key="g.name">
        <div class="cc-label">{{ g.name }}</div>
        <div v-for="(w, i) in g.list" :key="i" class="ware" :class="{ gone: w.left <= 0 }">
          <span class="nm"><ItemIcon :item="w.item" />{{ itemName(w.item) }} <span class="dim">{{ QUALITY_WORD[w.item.quality] }}</span><span v-if="screen.sizeWords(w.item)" class="wrong-size">, {{ screen.sizeWords(w.item) }}</span></span>
          <span class="dim">{{ Math.round(ownWeight(w.item) * 100) / 100 }} kg, {{ Math.round(defOf(w.item).bulk * w.item.qty * 100) / 100 }} L<span v-if="defOf(w.item).container">; holds {{ defOf(w.item).container!.litres }} L</span></span>
          <span class="price">{{ moneyText(w.price) }}</span>
          <button :disabled="w.left <= 0 || purse + credit < w.price" @click="screen.buy(w)">{{ w.left <= 0 ? 'Sold' : 'Buy' }}</button>
        </div>
      </div>
    </div>
    <footer class="msg">{{ ui.message }}</footer>
  </div>
</template>

<style scoped>
.wrong-size { color: #d08a5a; }
.shop { width: min(820px, 94vw); max-height: 86vh; display: flex; flex-direction: column; gap: 8px; }
.shop header { flex-wrap: nowrap; }
.shop h2 { margin: 0; font-weight: 500; color: var(--accent); }
.shop-list { overflow: auto; flex: 1; }
.cc-label { color: var(--dim); font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 8px; }
.ware { display: grid; grid-template-columns: 1.3fr 1fr 9em 4.5em; gap: 8px; align-items: center; padding: 3px 4px; border-bottom: 1px solid #1c2130; font-size: 0.94em; }
.ware.gone { opacity: 0.5; }
.ware button { padding: 2px 8px; }
.price { text-align: right; }
.tabs button.on { border-color: var(--accent); color: var(--accent); }
.deal { font-size: 0.9em; margin-left: 8px; }
.ware.good { grid-template-columns: 1.3fr 1fr 1fr; }
.acts { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
.cheap { color: #8fc07a; }
.dear { color: #d08a5a; }
.msg { color: var(--accent); min-height: 1.2em; font-size: 0.92em; }
.elsewhere { margin: 2px 0; font-size: 0.92em; }
</style>
