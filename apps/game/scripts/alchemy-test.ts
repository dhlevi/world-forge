/**
 * Stage A1 of alchemy (docs/design/alchemy.md): every plant of the field guide an ingredient with its
 * effects and toxicity, minerals and beasts' parts; ingredients as items (fresh, dried, minerals),
 * named and stacked; knowing them by Herbalism and Alchemy and by tasting; eating raw; toxicity and
 * its sickness; gathering the local flora in season; drying on a rack; the apothecary's wares; saved.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Skills } from '../src/actors/components';


import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { PlacedPerson, StartSite } from '../src/worker/protocol';




import { PLANTS } from '@worldforge/core/nature/flora';
import { Alchemy } from '../src/actors/components';
import { itemName, stacksWith } from '../src/actors/items/item';
import { keepsDays } from '../src/actors/items/spoil';
import { Inventory } from '../src/actors/items/inventory';
import { INGREDIENT, INGREDIENTS, plantIngredientId } from '../src/rules/alchemy';
import { dryRacks } from '../src/game/preserving';


let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

async function play(people: PlacedPerson[] = []): Promise<PlaySession> {
  const restore = readSave(fixture);
  const world: SessionWorld = {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people, radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
  };
  const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
  const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world, host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 2; cy <= cy0 + 2; cy++) for (let cx = cx0 - 2; cx <= cx0 + 2; cx++) {
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [] } as never);
  }
  s.game.z = null;
  s.state.mode = 'local';
  s.game.ambient = { light: 1, range: 30 };
  s.field.stepMs = 0;
  s.advance(1);
  for (let i = 0; i < 20 && s.people.size < people.length; i++) await new Promise((r) => setTimeout(r, 5));
  s.advance(1);
  s.game.refresh();
  return s;
}




console.log('the ingredients');
{
  const plants = INGREDIENTS.filter((i) => i.kind === 'plant');
  ok(plants.length === PLANTS.length && PLANTS.every((p) => INGREDIENT.has(plantIngredientId(p.name))), `every plant of the field guide is an ingredient (${plants.length})`);
  ok(INGREDIENTS.every((i) => i.effects.length >= 1 && i.effects.length <= 4 && i.effects.every((e) => e.str >= 1 && e.str <= 5)), 'each has one to four effects, of strength 1 to 5');
  ok(new Set(INGREDIENTS.map((i) => i.id)).size === INGREDIENTS.length, 'and each its own id');
  const tox = (n: string) => INGREDIENT.get(plantIngredientId(n))!.tox;
  ok(tox('yew') >= 30 && tox('hemlock') >= 30 && tox('death cap') >= 30 && tox('yarrow') < 10 && tox('chanterelle') === 0, `the deadly are toxic, the kind are not (yew ${tox('yew')}, yarrow ${tox('yarrow')})`);
  const fx = (n: string) => INGREDIENT.get(plantIngredientId(n))!.effects.map((e) => e.id);
  ok(fx('yarrow')[0] === 'staunch' && fx('willow')[0] === 'ease' && fx('feverfew').includes('fever') && fx('elder').includes('chest'), `the words of their uses give their effects (feverfew: ${fx('feverfew').join(', ')}; elder: ${fx('elder').join(', ')})`);
  ok(INGREDIENTS.filter((i) => i.kind === 'mineral').length >= 10 && INGREDIENT.get('min:salt')?.item === 'salt' && INGREDIENT.get('part:venom')?.item === 'venom', 'minerals and beasts\' parts, some the items they already are');
}

console.log('\nas items');
{
  const s = await play();
  const al = s.alchemy;
  const y = al.make(plantIngredientId('yarrow'))!;
  ok(itemName(y, true) === 'a handful of yarrow', `named (${itemName(y, true)})`);
  const y3 = al.make(plantIngredientId('yarrow'), 3)!;
  ok(itemName(y3) === '3 handfuls of yarrow', `in a stack (${itemName(y3)})`);
  const w = al.make(plantIngredientId('willow'), 1, true)!;
  ok(itemName(w, true) === 'a bundle of dried willow bark' && al.strength(w, 'ease') === 3 * 0.75, `dried, three quarters as strong (${itemName(w, true)}, ${al.strength(w, 'ease')})`);
  const sul = al.make('min:sulphur')!;
  ok(itemName(sul, true) === 'a pouch of sulphur' && al.make('min:salt')!.def === 'salt', `a mineral (${itemName(sul, true)}); salt is the salt sold`);
  ok(stacksWith(al.make(plantIngredientId('yarrow'))!, al.make(plantIngredientId('yarrow'))!) && !stacksWith(al.make(plantIngredientId('yarrow'))!, al.make(plantIngredientId('feverfew'))!), 'yarrow stacks with yarrow, not with feverfew');
  ok(keepsDays('ingredient') === 4 && keepsDays('dried_ingredient') === 180 && keepsDays('mineral') === null, 'fresh spoils in days, dried keeps half a year, minerals for ever');
}

console.log('\nknowing them');
{
  const s = await play();
  const al = s.alchemy, sk = s.player!.need(Skills);
  sk.d.levels.herbalism = 0;
  const w = al.make(plantIngredientId('willow'))!;
  ok(/do not know what willow bark does/.test(al.lines(w).join(' ')), `unskilled, nothing known: ${al.lines(w)[0]}`);
  sk.d.levels.herbalism = 30;
  const l = al.lines(w).join(' ');
  ok(/easing \(fair\), cooling fever \(weak\)/.test(l), `Herbalism 30 tells two effects: ${l}`);
  sk.d.levels.alchemy = 12;
  ok(/Known effects: cleansing/.test(al.lines(al.make('min:sulphur')!).join(' ')) && !/warding/.test(al.lines(al.make('min:sulphur')!).join(' ')), 'Alchemy 12 tells a mineral\'s first effect');
  ok(al.journal().some((j) => j.name === 'willow bark' && j.effects.length === 2), 'and the journal keeps them');
}

console.log('\neating raw, and toxicity');
{
  const s = await play();
  const al = s.alchemy, a = s.player!, inv = a.need(Inventory);
  a.need(Skills).d.levels.herbalism = 0;
  const h = s.health()!;
  h.hurt({ kind: 'cut', sev: 4, cause: 'a test', now: s.game.time });
  const y = al.make(plantIngredientId('yarrow'))!;
  inv.stow(y);
  const t = al.eatRaw(inv.d.items.find((i) => i.ing === plantIngredientId('yarrow'))!);
  ok(/bleeding slows/.test(t) && /staunching/.test(t) && h.d.wounds.some((w) => (w.bandaged ?? 0) > 0) && a.get(Alchemy)!.knownOf(plantIngredientId('yarrow'))[0] === 'staunch', `raw yarrow slows the bleeding, and is learnt: ${t}`);
  ok(!inv.d.items.some((i) => i.ing === plantIngredientId('yarrow')), 'and is eaten');
  const tox0 = al.tox();
  for (let i = 0; i < 2; i++) inv.stow(al.make(plantIngredientId('death cap'))!);
  const d1 = al.eatRaw(inv.d.items.find((i) => i.ing === plantIngredientId('death cap'))!);
  ok(al.tox() > tox0 + 15 && /burns in your belly/.test(d1), `a death cap poisons (toxicity ${Math.round(al.tox())}): ${d1}`);
  const d2 = al.eatRaw(inv.d.items.find((i) => i.ing === plantIngredientId('death cap'))!);
  ok(/stomach turns|too much/.test(d2), `a second, and the stomach turns: ${d2}`);
  const high = al.tox();
  s.game.time += 4 * 3600;
  ok(al.tox() < high * 0.5, `toxicity falls with the hours (${Math.round(high)} to ${Math.round(al.tox())})`);
  a.get(Alchemy)!.d.tox = 130;
  a.get(Alchemy)!.d.toxAt = s.game.time;
  const dead0 = h.dead;
  s.alchemy.tick(s.game.time + 1);
  ok(!dead0 && /heart stutters/.test(s.hud.log.slice(-3).map((x) => x.text).join(' ')), 'at its height, it kills');
}

console.log('\ngathering, drying and the apothecary');
{
  const s = await play();
  const al = s.alchemy;
  al.setFlora([{ name: 'yarrow', found: 'everywhere', kind: 'herb' }, { name: 'kingsfoil', found: 'rare', kind: 'herb' }, { name: 'willow', found: 'common', kind: 'tree' }, { name: 'emberbloom', found: 'rare', kind: 'herb', season: 'spring' }]);
  let r = 1;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const got = new Map<string, number>();
  for (let i = 0; i < 40; i++) for (const it of al.gather(40, 'summer', 'success', rnd)) got.set(it.ing!, (got.get(it.ing!) ?? 0) + it.qty);
  const yarrow = got.get(plantIngredientId('yarrow')) ?? 0, kings = got.get(plantIngredientId('kingsfoil')) ?? 0;
  ok(yarrow > kings && kings > 0 && !got.has(plantIngredientId('emberbloom')), `the common more than the rare, and none out of season (yarrow ${yarrow}, kingsfoil ${kings})`);
  ok(al.gather(40, 'winter', 'success', rnd).every((it) => it.ing === plantIngredientId('willow')), 'in winter, only bark');
  ok(!al.gather(40, 'summer', 'fail', rnd).length, 'and nothing on a failed search');
  const fresh = al.make(plantIngredientId('yarrow'), 2)!;
  fresh.drying = 0;
  dryRacks([fresh], 6, false);
  ok(fresh.def === 'ingredient', 'half dried after six hours');
  dryRacks([fresh], 7, false);
  ok(fresh.def === 'dried_ingredient' && itemName(fresh) === '2 bundles of dried yarrow', `dried on the rack in twelve hours (${itemName(fresh)})`);
  let q = 7;
  const wares = al.wares(() => ((q = (q * 9301 + 49297) % 233280) / 233280));
  ok(wares.some((w) => w.def === 'mineral') && wares.some((w) => w.def === 'dried_ingredient'), `the apothecary sells minerals and dried herbs (${wares.slice(0, 5).map((w) => itemName(w)).join(', ')})`);
  // Saved with the wanderer.
  s.player!.need(Skills).d.levels.herbalism = 70;
  al.look(al.make(plantIngredientId('foxglove'))!);
  const back = Alchemy.fromJSON(JSON.parse(JSON.stringify(s.player!.get(Alchemy)!.toJSON())));
  ok(back.knownOf(plantIngredientId('foxglove')).length === 2, 'what is known is kept in the save');
}

console.log(failures ? `\n${failures} failed` : '\nall alchemy tests passed');
process.exit(failures ? 1 : 0);
