/**
 * Hides (docs/design/homestead.md, H1): fat from butchery; a hide tanned for leather with bark, fat
 * or lime, or a skin tanned as fur, beside water with a knife; stretched on a frame at a camp and
 * cured by dry weather into leather or fur; small pelts dressed with salt; leather and fur goods
 * made, cut to the maker; furs the best bedding.
 * npx tsx apps/game/scripts/hides-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { SPECIES } from '@worldforge/core/local/fauna';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Inventory } from '../src/actors/items/inventory';
import { Skills } from '../src/actors/components';
import { makeItem } from '../src/actors/items/item';
import { ITEM, ITEMS } from '../src/actors/items/defs';
import { dryRacks, TAN_H } from '../src/game/field/preserving';
import { RECIPE } from '../src/rules/crafting';
import { butcher, carcassOf } from '../src/world/hunting';
import type { PlaySession } from '../src/game/session';
import { FX, FY, finish, flatSession, ok } from './harness';

const [X, Y] = [FX + 20, FY];
const inv = (s: PlaySession) => s.player!.need(Inventory);
const give = (s: PlaySession, id: string, qty = 1) => inv(s).d.items.push({ ...makeItem(id, { qty }), loc: { at: 'pack' } } as never);
/** Carried, or set down beside the wanderer (what will not fit in the pack). */
const total = (s: PlaySession, id: string) => [...inv(s).d.items, ...s.game.ground.at(s.game.px, s.game.py)].filter((i) => i.def === id && i.drying === undefined).reduce((n, i) => n + i.qty, 0);
const pickUp = (s: PlaySession) => {
  for (const it of s.game.ground.at(s.game.px, s.game.py).filter((i) => i.drying === undefined)) {
    s.game.ground.take(s.game.px, s.game.py, it.uid);
    inv(s).d.items.push({ ...it, loc: { at: 'pack' } } as never);
  }
};
const obj = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.game.map.objectAt(x, y, null)]?.name;
async function play(): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y] });
  inv(s).d.items = [];
  // A steady hand (the checks pass, not finely): skill enough for all of it.
  (s.player!.need(Skills) as unknown as { random: () => number }).random = () => 0.3;
  s.player!.need(Skills).d.levels.hideworking = 40;
  s.player!.need(Skills).d.levels.survival = 40;
  give(s, 'knife');
  give(s, 'waterskin');
  return s;
}

console.log('fat, and tanning');
{
  const s = await play();
  const deer = SPECIES.find((x) => x.size === 'medium' && x.yields.some(([id]) => id === 'hide') && !x.monster)!;
  const big = SPECIES.find((x) => x.size === 'large' && x.yields.some(([id]) => id === 'hide') && !x.monster)!;
  const cut = butcher(s.player!, inv(s), carcassOf(big), s.game.time);
  ok((cut?.items.find((i) => i.def === 'fat')?.qty ?? 0) >= 2, `a ${big.name} butchered gives fat (${cut?.items.map((i) => `${i.def}×${i.qty}`).join(', ')})`);
  void deer;
  ok(['tan_hide', 'tan_hide_fat', 'tan_hide_lime', 'tan_fur', 'tan_fur_fat'].every((k) => RECIPE.get(k)?.place === 'water' && RECIPE.get(k)?.tools?.length), 'every tanning is done beside water, with a knife');
  const hide = ITEMS.find((d) => /^hide_/.test(d.id) && d.weight >= 2)!.id;
  give(s, hide);
  give(s, 'fat', 2);
  await s.crafting.make('tan_hide_fat');
  const want = Math.max(1, Math.round(ITEM.get(hide)!.weight / 1.5));
  ok(total(s, 'tanning_leather') === want && total(s, 'fat') === 0, `a hide tanned with fat: ${total(s, 'tanning_leather')} hides in the tan, for leather`);
  const pelt = ITEMS.find((d) => /^pelt_/.test(d.id) && d.weight >= 5)!.id;
  give(s, pelt);
  give(s, 'bark', 3);
  await s.crafting.make('tan_fur');
  ok(total(s, 'tanning_fur') >= 2, `a big ${ITEM.get(pelt)!.name} tanned as fur, the hair kept: ${total(s, 'tanning_fur')} furs in the tan`);
  give(s, hide);
  give(s, 'bark', 3);
  await s.crafting.make('tan_fur');
  ok(total(s, 'tanning_fur') >= 3, 'a hide may be tanned as fur too, the hair kept');
  // A small pelt with salt, quick.
  const small = ITEMS.find((d) => /^pelt_/.test(d.id) && d.weight < 1)!.id;
  give(s, small);
  give(s, 'salt');
  await s.crafting.make('dress_pelt');
  ok(total(s, 'fur') === 1, 'a small pelt dressed with salt: a fur at once, no frame');

  // The frame.
  ok(!s.field.actions(s.game.px, s.game.py).some((a) => a.id === 'frame' && !a.why), 'away from a camp, no frame');
  const g = s.game;
  pickUp(s);
  g.camps.make(g, X + 3, Y + 3, { shelter: 0.5, wood: 0.5, waterM: 50, hidden: 0.3, score: 0.5 });
  const [ox, oy] = [g.px, g.py];
  g.px = X + 4;
  g.py = Y + 4;
  void ox;
  void oy;
  give(s, 'stick', 2);
  await s.field.act('frame', g.px, g.py);
  const on = g.ground.at(g.px, g.py).filter((i) => i.drying !== undefined);
  ok(obj(s, g.px, g.py) === 'drying_rack' && on.length >= 2 && total(s, 'tanning_leather') === 0 && total(s, 'tanning_fur') === 0, 'stretched on a frame at the camp');
  dryRacks(g.ground.everything(), 30, true);
  ok(!g.ground.at(g.px, g.py).some((i) => i.def === 'leather'), 'rain does not cure them');
  dryRacks(g.ground.everything(), TAN_H.tanning_leather + 1, false);
  const here = g.ground.at(g.px, g.py);
  ok(here.some((i) => i.def === 'leather') && here.some((i) => i.def === 'tanning_fur'), `two days of dry weather: leather cured; the fur a little longer`);
  dryRacks(g.ground.everything(), 10, false);
  ok(g.ground.at(g.px, g.py).some((i) => i.def === 'fur') && !g.ground.at(g.px, g.py).some((i) => /^tanning_/.test(i.def)), 'and the furs cured');
}

console.log('leather and fur goods');
{
  const s = await play();
  give(s, 'awl');
  give(s, 'leather', 8);
  give(s, 'fur', 10);
  give(s, 'thread', 12);
  give(s, 'cord', 2);
  for (const k of ['make_sandals', 'make_shoes', 'make_mittens', 'make_fur_hat']) {
    await s.crafting.make(k);
    pickUp(s);
  }
  ok(['sandals', 'shoes', 'mittens', 'fur_hat'].every((id) => total(s, id) >= 1), 'sandals, shoes, mittens and a fur hat made');
  for (const k of ['make_boots', 'make_fur_blanket']) {
    await s.crafting.make(k);
    pickUp(s);
  }
  ok(total(s, 'boots') >= 1 && total(s, 'fur_blanket') >= 1, 'boots and a fur blanket');
  const boots = inv(s).d.items.find((i) => i.def === 'boots')!;
  ok(!!boots.fit, 'what one makes to wear is cut to one\'s own body');
}
finish('hides');
