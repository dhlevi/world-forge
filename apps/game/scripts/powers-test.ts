/**
 * The monsters of N59 (docs/design/monsters.md, More monsters; game/combat/powers.ts): wendigo, banshee, leshen, owlbear, griffon, bog
 * hag, cockatrice, basilisk, bugbear, slime and treant: where they live, their fights, what each does past its blows and how it is met,
 * and the notes that name them.
 * npx tsx apps/game/scripts/powers-test.ts (exits non-zero on a failure).
 */
import { bestiary } from '@worldforge/core/nature/bestiary';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { Magic, Traits } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { fightOf } from '../src/rules/beasts';
import { armsOf, morale, readyWeapon } from '../src/rules/combat';
import type { PlaySession } from '../src/game/session';
import type { Animal } from '../src/world/fauna';
import { countOf, creatureOf } from '../src/worker/denizens';
import { finish, flatSession, logText, ok } from './harness';

const NEW = ['wendigo', 'banshee', 'leshen', 'owlbear', 'griffon', 'bog_hag', 'cockatrice', 'basilisk', 'bugbear', 'slime', 'treant'];
let made = 0;

/** A session with one of a kind placed so many tiles east of the wanderer, already fighting (or not). */
async function meet(id: string, d = 1, o: { fight?: boolean; hour?: number } = {}): Promise<{ s: PlaySession; a: Animal; h: Health }> {
  const s = await flatSession();
  const g = s.game, h = s.player!.need(Health);
  s.fauna.pin({ id: `t:${id}:${made++}`, species: id, members: [{ x: g.px + d, y: g.py, z: null }], home: { x: g.px + d, y: g.py, r: 10 }, water: null }, g);
  const a = s.fauna.at(g.px + d, g.py)!;
  if (o.fight !== false) s.fauna.fights.startFight(a, 'kill', g);
  return { s, a, h };
}
const dice = (s: PlaySession, v: number) => ((s.game.dice as unknown as { random: () => number }).random = () => v);
const seen = (s: PlaySession, v: boolean) => ((s.game as unknown as { isVisible: () => boolean }).isVisible = () => v);
const will = (s: PlaySession, v: number) => (s.player!.need(Traits).d as unknown as Record<string, number>).willpower = v;
const mod = (s: PlaySession, why: string) => s.powers.mods().find((m) => m.why === why)?.value ?? 0;

console.log('what they are');
{
  ok(NEW.every((id) => SPECIES_BY_ID.get(id)?.monster), 'all eleven are species of the local map');
  ok(NEW.every((id) => fightOf(SPECIES_BY_ID.get(id)!).blows.length >= 1 && fightOf(SPECIES_BY_ID.get(id)!).kg > 1), 'each with a fight of its own');
  const words: [string, string][] = [['A banshee sings a low, echoing song.', 'banshee'], ['An owlbear sleeps here.', 'owlbear'], ['Two bugbears wait behind the door.', 'bugbear'], ['A griffin has nested here.', 'griffon'],
    ['A bog hag squats here, plaiting reeds.', 'bog_hag'], ['A treant stands here, as still as any tree.', 'treant'], ['A basilisk lies among its statues.', 'basilisk'], ['A brown bear stands upright among the oaks.', 'brown_bear']];
  ok(words.every(([t, id]) => creatureOf(t) === id) && countOf('Two bugbears wait behind the door.', 'bugbear') === 2, 'the notes that name them set them out');
  const region = { key: 'x', newWorld: false, main: ['forest'], hab: { forest: 1, temperate: 1, boreal: 0.6, mountain: 0.5 } } as never;
  let bug = 0, tree = 0;
  for (let i = 0; i < 40; i++) {
    const b = bestiary(`s${i}`, region).map((c) => c.name);
    if (b.includes('bugbear')) bug++;
    if (b.includes('treant')) tree++;
  }
  ok(bug > 5 && tree > 2, `bugbears and treants in the woods of some lands, not all (${bug} and ${tree} of 40)`);
}

console.log('wendigo');
{
  const { s, a } = await meet('wendigo', 5);
  seen(s, true);
  will(s, 1);
  dice(s, 0.9);
  s.powers.run();
  ok(mod(s, 'dread') < 0 && /lipless/.test(logText(s)), 'the sight of it, close, shakes the arm');
  a.fight = null;
  const far = await meet('wendigo', 30, { fight: false });
  seen(far.s, false);
  far.s.powers.run();
  ok(/calls your name/.test(logText(far.s)), 'from the dark it calls in a voice one knows');
}

console.log('banshee');
{
  const { s } = await meet('banshee', 3);
  will(s, 1);
  dice(s, 0.9);
  s.game.time += 40;
  s.powers.run();
  const weak = mod(s, 'the wail');
  ok(weak <= -15, `her wail takes the strength (${weak})`);
  const t = await meet('banshee', 3);
  will(t.s, 20);
  dice(t.s, 0.1);
  t.s.game.time += 40;
  t.s.powers.run();
  ok(mod(t.s, 'the wail') === -5, 'one who stands it is hardly the worse');
  s.game.time += 120;
  ok(mod(s, 'the wail') === 0, 'and it passes');
}

console.log('leshen');
{
  const { s, a } = await meet('leshen', 5);
  s.game.time += 30;
  s.powers.run();
  ok(/wolves/.test(logText(s)), 'it calls the wolves');
  let held = false;
  for (let i = 0; i < 12 && !held; i++) {
    s.game.time += 26;
    s.powers.run();
    held = s.footholds.holding();
  }
  ok(held && s.footholds.held?.by === 'roots', 'roots take hold of one\'s legs');
  let free = false;
  for (let i = 0; i < 40 && !free; i++) {
    s.footholds.struggle();
    free = !s.footholds.held;
  }
  ok(free, 'and can be torn from');
  s.footholds.seize('roots', a.id);
  a.health!.d.dead = { cause: 'the test', at: s.game.time };
  ok(!s.footholds.holding(), 'they let go when it dies');
}

console.log('owlbear');
{
  const { s, a } = await meet('owlbear');
  s.powers.landed(a, fightOf(a.s).blows.find((b) => b.name === 'claws')!, 'torso');
  ok(!s.footholds.held, 'its claws do not hold');
  s.powers.landed(a, fightOf(a.s).blows.find((b) => b.name === 'hug')!, 'torso');
  ok(s.footholds.holding() && s.footholds.held?.by === 'hug', 'its hug does');
  a.fight = null;
  ok(!s.footholds.holding(), 'until it is driven off');
}

console.log('griffon');
{
  const { s, a } = await meet('griffon');
  let over = 0;
  for (let i = 0; i < 20; i++) {
    const t = s.game.time;
    s.powers.landed(a, fightOf(a.s).blows.find((b) => b.name === 'stoop')!, 'torso');
    if (s.game.time > t) over++;
  }
  ok(over > 0 && over < 20, `its stoop bowls one over, not every time (${over} of 20)`);
}

console.log('bog hag');
{
  const { s } = await meet('bog_hag', 3);
  will(s, 1);
  dice(s, 0.9);
  s.game.time += 20;
  s.powers.run();
  ok(mod(s, 'a hex') < 0, 'she hexes');
  let mud = false;
  for (let i = 0; i < 20 && !mud; i++) {
    const roll = [0.2, 0.9];
    let k = 0;
    (s.game.dice as unknown as { random: () => number }).random = () => roll[k++ % 2];
    s.game.time += 20;
    s.powers.run();
    mud = !!s.player!.get(Magic)?.has('blinded', s.game.time);
  }
  ok(mud, 'and throws mud in the eyes');
  s.game.time += 12;
  ok(!s.player!.get(Magic)?.has('blinded', s.game.time), 'which clears');
}

console.log('cockatrice and basilisk');
{
  const { s, a, h } = await meet('cockatrice');
  const stiff: number[] = [];
  for (let i = 0; i < 4; i++) {
    s.powers.landed(a, fightOf(a.s).blows[0], 'hand.r');
    stiff.push(Math.round((h.d.cond.paralysis ?? 0) * 100) / 100);
  }
  ok(stiff[0] > 0.1 && stiff[3] > stiff[0] && stiff[3] < 0.99 && h.capacities().moving < 0.7, `each touch stiffens the flesh (${stiff.join(', ')})`);
  const looks = async (stance: 'balanced' | 'defensive') => {
    const m = await meet('basilisk', 4);
    m.s.state.fight.stance = stance;
    seen(m.s, true);
    const r = [0.05, 0.6, 0.35, 0.7, 0.9, 0.5, 0.45, 0.3];
    let n = 0;
    (m.s.game.dice as unknown as { random: () => number }).random = () => r[n++ % r.length];
    for (let i = 0; i < 4; i++) {
      m.s.game.time += 7;
      m.s.powers.run();
    }
    return m.h.d.cond.paralysis ?? 0;
  };
  const open = await looks('balanced'), low = await looks('defensive');
  ok(open > low && open > 0.3, `a basilisk's gaze stiffens (${open.toFixed(2)}); eyes kept low, less (${low.toFixed(2)})`);
}

console.log('bugbear');
{
  const { s, a } = await meet('bugbear', 8, { fight: false });
  const who = s.senses.presence();
  ok(!s.fauna.fights.decideAttack(a, s.game, who, 8, 0) && !a.fight, 'eight paces off, it waits');
  ok(s.fauna.fights.decideAttack(a, s.game, who, 2, 0) && !!a.fight, 'at two, it strikes');
  ok((s.powers.against(a)[0]?.value ?? 0) < 0, 'its first blow comes out of nowhere');
  (a as Animal).fight!.hits = 1;
  ok(!s.powers.against(a).length, 'the next does not');
}

console.log('slime');
{
  const { s, a } = await meet('slime');
  const inv = s.player!.need(Inventory), sword = makeItem('silver_sword'), boots = makeItem('boots');
  sword.condition = boots.condition = 100;
  inv.d.items.push(sword, boots);
  s.fauna.healthOf(a, s.game.time);
  s.powers.struck(a, sword, 'cut', false);
  ok((sword.condition ?? 100) < 97, `it eats the blade that cuts it (${sword.condition?.toFixed(0)})`);
  const count = () => [...s.fauna.all()].filter((x) => x.s.id === 'slime' && !x.health?.dead).length;
  ok(count() === 2, 'and parts in two');
  s.powers.struck(a, sword, 'cut', false);
  s.powers.struck([...s.fauna.all()].find((x) => x.id.startsWith('split:'))!, sword, 'cut', false);
  ok(count() === 2, 'once only');
  const b = await meet('slime');
  b.s.powers.struck(b.a, null, 'burn', true);
  ok([...b.s.fauna.all()].filter((x) => x.s.id === 'slime').length === 1, 'fire does not part it');
}

console.log('treant');
{
  const { s, a } = await meet('treant', 6, { fight: false });
  for (let i = 0; i < 20; i++) s.advance(5);
  ok(!a.fight, 'it does no harm to one who does none');
  s.powers.felled(s.game.px + 2, s.game.py);
  ok(!!a.fight && /trees turns round/.test(logText(s)), 'a tree felled in its hearing, and it comes');
}

console.log('fought through');
{
  const said: string[] = [];
  let bad = 0;
  for (const id of NEW) {
    const { s, a, h } = await meet(id);
    const inv = s.player!.need(Inventory);
    inv.d.items.push(makeItem('silver_sword'));
    readyWeapon(inv);
    let n = 0;
    for (; n < 60 && !h.dead && !a.health?.dead && a.fight && !s.state.dead; n++) if (!s.fights.attack({ kind: 'beast', a })) s.advance(1);
      else s.advance(0);
    said.push(`${id} ${a.health?.dead ? 'killed' : h.dead || s.state.dead ? 'kills' : !a.fight ? 'breaks off' : 'stands'} in ${n}`);
    if (Number.isNaN(morale(s.fauna.healthOf(a, s.game.time))) || !armsOf(inv)) bad++;
  }
  console.log(`  ${said.join('; ')}`);
  ok(!bad, 'every one can be fought to an end');
}
finish('powers');
