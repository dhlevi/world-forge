/**
 * Coin carried (from play, 23 December 2026; docs/design/economy.md, Coin carried): coins of each metal and mint as things with a weight
 * (actors/items/coin.ts), none turned into another by being taken up; the money pouch and the keyring; paying, and change;
 * laid down and taken up; the money changer and the counting houses (game/economy/bank.ts); and cut stones as wealth light to carry.
 */
import { generateWorld } from '@worldforge/core/gen/world';
import { coin, coinsOf, coinWords, isCoin, mixOf } from '../src/actors/items/coin';
import { Inventory, startingInventory } from '../src/actors/items/inventory';
import { itemName, itemValue, makeItem, ownWeight } from '../src/actors/items/item';
import { couldBeFewer, recoin, RECOIN_MARKET } from '../src/game/economy/bank';
import { askPrice, offerPrice } from '../src/game/economy/stall-prices';
import { treasureOf } from '../src/game/below/treasure';
import { pickUpHere } from '../src/game/field/pickup';
import type { PlaySession } from '../src/game/session';
import { marketGraph } from '../src/worker/markets';
import { realmGraph } from '../src/worker/realms';
import { FX, FY, finish, flatSession, ok } from './harness';

const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 256 } as never, () => {});
const markets = marketGraph(w), info = realmGraph(w);
/** A session in a city of a realm that mints all four metals (or a poor one). */
async function inTown(poor = false): Promise<{ s: PlaySession; inv: Inventory; mint: string; other: string }> {
  const s = await flatSession({ at: [FX, FY] });
  s.markets.setMarkets(markets);
  s.realms.setRealms(info);
  const m = markets.find((x) => (poor || x.tier === 'city') && x.realm >= 0 && s.coins.poor(`r${x.realm}`) === poor)!;
  s.game.hud.town = { id: m.id, name: m.name, tier: m.tier } as never;
  s.coins.run();
  const inv = s.player!.need(Inventory);
  inv.loseAll();
  if (!inv.d.items.some((i) => i.def === 'money_pouch')) inv.stow(makeItem('money_pouch'));
  return { s, inv, mint: s.coins.here(), other: `r${info.realms.find((r) => r.id !== m.realm && !s.coins.poor(`r${r.id}`))!.id}` };
}
const of = (inv: Inventory, mint?: string) => inv.coins().filter((c) => !mint || c.mint === mint).reduce((t, c) => t.map((n, i) => n + c.of[i]), [0, 0, 0, 0]);
const holds = (inv: Inventory, def: string) => inv.d.items.filter((i) => i.def === def).reduce((n, i) => n + i.qty, 0);

console.log('counted out');
{
  const inv = startingInventory([], 100, {});
  ok(inv.onBelt().some((i) => i.def === 'money_pouch') && inv.d.items.some((i) => i.def === 'keyring'), 'a new character has a money pouch at the belt, and a keyring');
}
ok([7, 37, 499, 500, 3471, 25000].every((n) => (['trade', 'purse', 'large', 'small'] as const).every((h) => [1, 3].every((most) => mixOf(n, h, most).reduce((t, c, k) => t + c * 10 ** k, 0) === n))), 'every sum comes out whole, however it is made up');
ok(mixOf(3471, 'large').join() === '1,7,4,3' && mixOf(3471, 'large', 1).join() === '1,347,0,0' && mixOf(300, 'trade')[2] === 0 && mixOf(900, 'trade')[2] === 9 && mixOf(75, 'purse')[0] === 45, 'large in few coins (a poor realm\'s in silver), wages in silver, a purse with its coppers');

console.log('\ncarried');
{
  const { s, inv, mint } = await inTown();
  const kg0 = inv.carried();
  inv.stow(coin(0, 300));
  s.coins.run();
  ok(of(inv).join() === '300,0,0,0' && inv.money() === 300, 'three hundred coppers taken up are three hundred coppers');
  ok(Math.abs(inv.carried() - kg0 - 3) < 0.15, `and weigh three kilograms (${(inv.carried() - kg0).toFixed(1)})`);
  ok(inv.coins()[0].mint === mint, 'of the realm one is in, once taken up');
  const pouch = inv.d.items.find((i) => i.def === 'money_pouch')!;
  ok(!!pouch && inv.children(pouch.uid).some(isCoin), 'in the money pouch');
  inv.stow(coin(0, 400));
  ok(holds(inv, 'coin_copper') === 700 && inv.contentsWeight(pouch.uid) <= 5.001 && inv.d.items.filter((i) => i.def === 'coin_copper').length > 1, 'and what will not go in it, elsewhere');
  ok(/Only coin, gemstones and uncut stones go/.test(inv.why(makeItem('bread'), { at: 'in', parent: pouch.uid }) ?? ''), 'nothing else goes in it');
  // Without a bag to their name.
  for (const it of [...inv.d.items]) if (it.loc?.at !== 'worn') inv.drop(it.uid);
  inv.earn(25);
  ok(inv.about().length === 2 && inv.money() === 25 && /tucked/.test(inv.where(inv.about()[0].loc)), 'with no pouch, tucked in the clothes');
  const back = Inventory.fromJSON(JSON.parse(JSON.stringify(inv.toJSON())));
  ok(back.money() === 25 && back.coins()[0].mint === mint, 'and kept in a save');
  s.dispose();
}
{
  // An older save's purse, a sum by mint, is counted out.
  const { s, inv, mint, other } = await inTown();
  inv.d.copper = 250;
  inv.d.purse = { [other]: 1234 };
  const was = inv.money();
  s.coins.run();
  ok(inv.d.copper === 0 && !Object.keys(inv.d.purse!).length && inv.money() === was && inv.coins().find((c) => c.mint === other)?.n === 1234 && inv.coins().find((c) => c.mint === mint)?.n === 250, 'an older save\'s purse is counted out, realm by realm, worth the same');
  s.dispose();
  const p = await inTown(true);
  p.inv.earn(5000);
  ok(of(p.inv).slice(2).join() === '0,0' && of(p.inv)[1] === 500, 'a poor realm pays in silver, however much');
  p.s.dispose();
}

console.log('\npaid');
{
  const { s, inv, mint, other } = await inTown();
  inv.putCoins([coin(0, 8, mint), coin(1, 3, mint), coin(2, 1, mint)]);
  ok(inv.pay(15) && inv.money() === 123 && of(inv).join() === '3,2,1,0', `the smallest first, and change back (${coinWords(of(inv))})`);
  ok(inv.pay(30) && inv.money() === 93 && of(inv)[2] === 0, `a gold broken when there is nothing smaller (${coinWords(of(inv))})`);
  ok(!inv.pay(94) && inv.money() === 93 && inv.pay(93) && inv.money() === 0 && !inv.d.items.some(isCoin), 'not more than one has; and all of it');
  inv.putCoins([coin(1, 2, mint), coin(2, 1, other)]);
  ok(inv.pay(20) && inv.coins().length === 1 && inv.coins()[0].mint === other, 'the place\'s own coin before foreign');
  const w0 = inv.money();
  ok(inv.pay(30) && Math.abs(w0 - 30 - inv.money()) <= 1 && inv.coins().every((c) => c.mint === mint), 'foreign coin, and the change in the coin of the place');
  let good = true;
  for (let i = 0; i < 400; i++) {
    inv.loseAll();
    inv.putCoins([coin(0, 1 + (i * 7) % 60, mint), coin(1, 1 + (i * 5) % 30, mint), coin(2, 1 + (i % 4), mint)]);
    const m = inv.money(), c = (i * 37) % (m + 1);
    if (!inv.pay(c) || inv.money() !== m - c) good = false;
  }
  ok(good, 'whatever the sum, what is left is what was there less the price');
  inv.loseAll();
  inv.earn(1000);
  ok(inv.lose(120) === 120 && inv.money() === 880 && inv.loseAll() === 880 && !inv.d.items.some(isCoin), 'robbed of some, and of all');
  s.dispose();
}

console.log('\nlaid down and taken up');
{
  const { s, inv, mint } = await inTown(), g = s.game;
  inv.putCoins([coin(0, 700, mint), coin(2, 5, mint)]);
  const purse = inv.d.items.find((i) => i.def === 'money_pouch')!;
  ok(inv.children(purse.uid).some((i) => i.def === 'coin_gold' && i.qty === 5), 'the gold in the pouch before the coppers');
  inv.loseAll();
  inv.putCoins([coin(1, 50, mint)]);
  const silver = inv.d.items.find((i) => i.def === 'coin_silver')!;
  g.ground.put(g.px, g.py, [inv.split(silver.uid, 20)!]);
  ok(inv.money() === 300 && g.ground.at(g.px, g.py).some((i) => i.def === 'coin_silver' && i.qty === 20), 'twenty silver put down');
  ok(pickUpHere(s) && inv.money() === 500 && holds(inv, 'coin_silver') === 50 && inv.d.items.filter((i) => i.def === 'coin_silver').length === 1, 'and taken up again, with the rest');
  g.ground.put(g.px, g.py, [makeItem('coins', { qty: 60 })]);
  ok(pickUpHere(s) && inv.money() === 560, 'an older heap of coin still counts');
  // Keys on their ring.
  const pouch = inv.d.items.find((i) => i.def === 'money_pouch')!;
  inv.stow(makeItem('keyring'));
  const ring = inv.d.items.find((i) => i.def === 'keyring')!;
  const k1 = makeItem('key', { name: 'key to a cellar' }), k2 = makeItem('key');
  inv.stow(k1);
  ok(inv.children(ring.uid).some((i) => i.uid === k1.uid), 'a key goes on the keyring of itself');
  inv.put(k2, { at: 'hand', hand: 'left' });
  ok(inv.gatherInto(ring.uid) === 1 && inv.children(ring.uid).length === 2, 'and the rest are threaded on it');
  inv.loseAll();
  inv.put(coin(1, 5, mint), { at: 'hand', hand: 'left' });
  ok(!!pouch && inv.gatherInto(pouch.uid) === 1 && inv.children(pouch.uid).some((i) => i.def === 'coin_silver' && i.qty === 5), 'and coin into the pouch');
  s.dispose();
}

console.log('\nfound');
{
  const t = treasureOf('A pouch holding 12 silver pennies and 30 copper pieces.', () => 0.5);
  ok(t.some((i) => i.def === 'coin_silver' && i.qty === 12) && t.some((i) => i.def === 'coin_copper' && i.qty === 30), 'a treasure in the coins its words tell of');
  ok(coinsOf(120, { how: 'purse' }).some((i) => i.def === 'coin_copper' && i.qty >= 40), 'a dead man\'s purse has its coppers');
}

console.log('\nchanged, and left');
{
  const { s, inv, mint, other } = await inTown(), bank = s.bank;
  inv.putCoins([coin(0, 1000, mint)]);
  const kg = inv.coins()[0].kg;
  ok(couldBeFewer(of(inv), 1000, 3), 'a thousand coppers could be fewer');
  const got = recoin(inv, mint, 'large', RECOIN_MARKET);
  ok(got === 980 && of(inv).join() === '0,8,9,0' && inv.coins()[0].kg < kg / 50, `at a money changer: ${coinWords(of(inv))}, ${inv.coins()[0].kg.toFixed(2)} kg for ${kg.toFixed(0)}`);
  ok(bank.leave(inv, mint) === 980 && inv.money() === 0 && bank.total() === 980, 'left at a counting house, all of it');
  ok(bank.draw(inv, 300, 'small') === 300 && of(inv).join() === '0,30,0,0' && bank.total() === 680, 'some of it drawn, in silver');
  inv.earn(1000, other);
  bank.leave(inv, other);
  const abroad = bank.accounts().find((a) => a.mint === other)!;
  ok(abroad.n === 1000 && Math.abs(abroad.here - (980 * s.coins.worth(other)) / s.coins.worth(mint)) <= 1, `foreign coin on account, drawn here for what it is worth (${abroad.here})`);
  const all = bank.total();
  ok(bank.draw(inv, 1e9, 'large') === all && bank.total() === 0 && inv.money() === 300 + all, 'all of it drawn, and no more');
  bank.leave(inv, mint, 500);
  const d = JSON.parse(JSON.stringify(bank.export()));
  bank.import(undefined);
  ok(bank.total() === 0, '');
  bank.import(d);
  ok(bank.total() === 500, 'and the ledger kept in a save');
  s.dispose();
}

console.log('\neach realm\'s coin');
{
  const { s, inv, mint } = await inTown(), R = s.realms, here = Number(mint.slice(1)), all = info.realms;
  const peace = all.filter((r) => !R.atWar(r.id) && !R.murrainIn(r.id));
  const rich = [...peace].sort((a, b) => a.wealth - b.wealth), top = rich.slice(0, 20), low = rich.slice(-20), avg = (l: typeof all) => l.reduce((t, r) => t + R.worthOf(r.id), 0) / l.length;
  ok(avg(top) > avg(low) + 0.15 && all.every((r) => R.standing(r.id).x > 0.6 && R.standing(r.id).x < 1.25), `the rich realms' coin stands higher than the poor ones' (${avg(top).toFixed(2)} against ${avg(low).toFixed(2)})`);
  const a = all.find((r) => r.id !== here && R.kind(r.id, here) !== 'war' && !R.atWar(r.id))!, am = `r${a.id}`;
  const was = s.coins.against(am).at, harvest = R.harvest.bind(R);
  (R as { harvest: unknown }).harvest = (id: number) => (id === a.id ? 0.5 : harvest(id));
  s.game.time += 86400;
  const bad = s.coins.against(am);
  ok(bad.at < was && /bad harvest/.test(bad.why), `a failed harvest brings it down (${was} to ${bad.at}: ${bad.why})`);
  const taken = s.coins.rate(am), given = s.coins.changeRate(am);
  R.wars.push({ id: 'wt', name: 'a test war', a: [a.id], d: [here], since: s.game.time });
  ok(s.coins.rate(am) < taken * 0.7 && s.coins.against(am).why.includes('at war') && s.coins.changeRate(am) > s.coins.rate(am) * 1.8, `an enemy's coin: ${Math.round(s.coins.rate(am) * 100)} in a hundred to a seller, ${Math.round(s.coins.changeRate(am) * 100)} from a changer`);
  void given;
  R.wars.pop();
  const kinds = new Map<string, number>();
  for (const r of all) if (r.id !== here) kinds.set(R.kind(r.id, here), s.coins.rate(`r${r.id}`) / (s.coins.worth(`r${r.id}`) / s.coins.worth(mint)));
  ok((kinds.get('neutral') ?? 0) < 0.86 && [...kinds.values()].every((x) => x < 0.96), `sellers by how the realms stand: ${[...kinds].map(([k, x]) => `${k} ${x.toFixed(2)}`).join(', ')}`);
  // Bought for the road, and brought back: never a gain.
  inv.earn(2000);
  const got = s.coins.buy(inv, am, 1000, 0.97);
  ok(got > 0 && inv.coins().find((c) => c.mint === mint)?.n === 1000 && inv.coins().find((c) => c.mint === am)?.n === got, `another realm's coin bought for the road (${got} for 1000)`);
  ok(s.coins.change(inv, am) < 1000 && s.coins.buy(inv, am, 1e6, 0.97) === 0, 'and changed back at a loss; nor more than one has');
  const bd = s.coins.board(inv);
  ok(bd.length > 0 && bd.every((r) => r.at > 40 && r.at < 220 && r.mint !== mint), `the changers' board: ${bd.slice(0, 3).map((r) => `${r.name} ${r.at}${r.why ? ` (${r.why})` : ''}`).join('; ')}`);
  s.dispose();
}

console.log('\nstones');
{
  const ruby = makeItem('gem', { stuff: 'ruby', quality: 'fine' }), v = itemValue(ruby), kgOf = (n: number) => coinsOf(n, { how: 'large' }).reduce((t, i) => t + ownWeight(i), 0);
  ok(ownWeight(ruby) * 8 < kgOf(v), `${itemName(ruby)}, worth ${v} copper, weighs ${(ownWeight(ruby) * 1000).toFixed(0)} g; the same in gold, ${(kgOf(v) * 1000).toFixed(0)}`);
  const grades = ['fine', 'success', 'near', 'fail', 'fumble'] as const;
  ok(grades.every((a) => grades.every((b) => offerPrice(v, 'gem', a, 1, true) < askPrice(v, 'gem', b, 1, 1, true))) && offerPrice(v, 'gem', 'near', 1, true) > v * 0.8, 'a jeweller gives near its price, and never more than is asked');
}
finish('coin');
