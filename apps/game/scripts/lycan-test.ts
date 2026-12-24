/**
 * Lycanthropy (docs/design/magic.md, Stage L1): caught from a were's wound, a curse; the change on a
 * full moon's night (gear falling, clothes torn, a stranger when unseen); the frenzy driving the beast
 * (it attacks, it eats), mastery won, and dawn; an amulet holding it off; the wanderer's bite passing
 * it on; silver; and the cures (Lift a Curse at power 9, slaying the one who bit, a wolfsbane draught,
 * a great temple's rite); the weres of the world (a Willpower check at the change, the frenzy at the
 * nearest living thing, claws and teeth, their bite, feeding, and mastery won); the watch called to
 * any person set on, and a fight to the death with a were in its frenzy; and saving.
 * npx tsx apps/game/scripts/lycan-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { Magic, type SpellData } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { curseInfo } from '../src/rules/cursing';
import { MAKE, WOLFSBANE_DRAUGHT } from '../src/rules/oils';
import { hashString } from '@worldforge/core/gen/rng';
import { callName, folkFight, healthOf } from '../src/world/folk-fight';
import type { PlaySession } from '../src/game/session';
import type { Resident } from '../src/world/population';
import { FX, FY, finish, flatSession, ok, person } from './harness';

const [X, Y] = [FX + 20, FY];
let wid = 0;
while (hashString(`were|Wolf${wid}`) % 200 !== 0) wid++;
const WERE = `Wolf${wid}`;
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const dice = (s: PlaySession, v: number) => ((s.game.dice as unknown as { random: () => number }).random = () => v);
async function play(): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], people: [person('Bo', 'farmer', [X + 5, Y]), person(WERE, 'charcoal burner', [X + 6, Y + 2])] });
  s.magic.ensure();
  s.game.ambient = { light: 1, range: 30 };
  s.game.refresh();
  dice(s, 0.01);
  return s;
}
const here = (s: PlaySession, id: string, x: number, y: number) => {
  const r = byId(s, id);
  s.people.place(r, { x, y, z: null });
  r.path = null;
};
/** On to the next night of the full moon. */
const toFullMoon = (s: PlaySession) => {
  let t = s.game.time;
  for (let i = 0; i < 24 * 60 && !s.magic.lycan.folk.moonNight(t); i++) t += 1800;
  s.game.time = t;
};
const bitten = (s: PlaySession) => {
  toFullMoon(s);
  here(s, WERE, X + 1, Y);
  dice(s, 0.01);
  s.magic.lycan.onWounded({ person: byId(s, WERE) }, null);
};
const curse = (s: PlaySession) => s.player!.need(Magic).d.curses?.find((c) => c.type === 'lycanthropy');
const removeCurse = (power: number): SpellData => ({ name: 'Lift a Curse', effect: 'unbind', elements: ['curse'], emit: 'self', duration: 'instant', power, components: ['signs'] });

console.log('caught, and the change');
{
  const s = await play();
  bitten(s);
  ok(s.magic.lycan.cursed() && curseInfo(curse(s)!.type)?.name === 'The Wolf\'s Bite', 'a were\'s wound: the wanderer bears the Wolf\'s Bite');
  ok(s.magic.lycan.stirs(), 'on the full moon\'s night, the change is upon them');
  const inv = s.player!.need(Inventory);
  inv.d.items = [];
  here(s, WERE, X + 40, Y);
  here(s, 'Bo', X + 40, Y + 3);
  const shirt = makeItem('shirt'), staff = makeItem('staff');
  inv.d.items.push({ ...shirt, loc: { at: 'worn' } }, { ...staff, loc: { at: 'hand', hand: 'right' } });
  dice(s, 0.99);
  s.magic.lycan.tick(s.game.time);
  const m = s.player!.need(Magic);
  ok(m.d.shape?.species === 'werewolf' && s.magic.lycan.frenzied(), `the change: a werewolf, and the beast its own master (${m.d.shape?.species})`);
  const ground = s.game.ground.at(X, Y).map((i) => i.def);
  ok(ground.includes('staff') && !ground.includes('shirt') && !inv.d.items.length, `the staff falls, the shirt is torn away (${ground.join(', ')})`);
  ok(!!s.outfits.glamour && /wolf/.test(s.outfits.glamour.name), 'unseen, the beast is a stranger');
  ok(/disguise|stranger/.test('stranger') && s.outfits.persona() !== 'self', 'its deeds not the wanderer\'s');
  // The frenzy: a carcass beside it eaten; a person beside it attacked.
  s.game.ground.put(X + 1, Y + 1, [makeItem('carcass')]);
  ok(s.magic.lycan.beastTurn() === 'eat', 'the beast eats what lies dead beside it');
  here(s, 'Bo', X - 1, Y);
  ok(s.magic.lycan.beastTurn() === 'attack', 'and goes at the one beside it');
  // Mastery won: high mastery, a lucky try.
  s.magic.lycan.me!.mastery = 1;
  dice(s, 0.01);
  s.game.time += 61;
  s.magic.lycan.tick(s.game.time);
  ok(!s.magic.lycan.frenzied(), 'Willpower and mastery take the beast in hand');
  // Dawn.
  for (let i = 0; i < 40 && m.d.shape; i++) {
    s.game.time += 1800;
    s.shapes.tick(s.game.time, 1800);
    s.magic.lycan.tick(s.game.time);
  }
  ok(!m.d.shape && s.magic.lycan.me!.changes === 1 && !s.magic.lycan.me!.changed, 'dawn: the wanderer is themself again');
  const saved = s.magic.export();
  s.magic.import(saved);
  ok(s.magic.lycan.cursed() && s.magic.lycan.me!.changes === 1, 'the curse is saved');
  s.dispose();
}

console.log('an amulet, the bite, silver');
{
  const s = await play();
  bitten(s);
  const ring = makeItem('ring');
  ring.imbued = { spell: { name: 'Ward of the Moon', effect: 'protect', elements: ['curse'], emit: 'self', duration: 'lasting', power: 9, components: ['signs'] }, mode: 'constant', anchor: 'gem', grade: 2 };
  s.player!.need(Inventory).d.items.push({ ...ring, loc: { at: 'worn' } });
  dice(s, 0.01);
  s.magic.lycan.tick(s.game.time);
  ok(!s.player!.need(Magic).d.shape, 'an amulet of Protect and Curse holds the change off');
  const inv = s.player!.need(Inventory);
  inv.d.items = inv.d.items.filter((i) => i.def !== 'ring');
  s.magic.lycan.me!.heldOff = undefined;
  dice(s, 0.99);
  s.magic.lycan.tick(s.game.time);
  ok(!!s.player!.need(Magic).d.shape, 'without it, the change comes');
  dice(s, 0.01);
  s.magic.lycan.onBite({ kind: 'person', r: byId(s, 'Bo') });
  ok(s.magic.lycan.folk.isWere(byId(s, 'Bo')), 'the wanderer\'s bite passes the curse to Bo');
  // The test has run the clock across moons; the wanderer has died of thirst on the way. Revive them for this check.
  (s.health()!.d as { dead?: unknown }).dead = undefined;
  const h = s.health()!, sv = () => h.d.wounds.reduce((t, x) => t + x.sev, 0), w0 = sv();
  s.magic.lycan.onWounded({ person: byId(s, 'Bo') }, makeItem('dagger', { stuff: 'silver' }));
  ok(sv() > w0, `silver burns the cursed, even in the beast's shape (${w0.toFixed(1)} to ${sv().toFixed(1)})`);
  s.dispose();
}

console.log('the weres of the world');
{
  const s = await play();
  const w = byId(s, WERE), bo = byId(s, 'Bo'), folk = s.magic.lycan.folk;
  toFullMoon(s);
  here(s, WERE, X + 8, Y);
  here(s, 'Bo', X + 10, Y);
  const fight = (secs: number) => {
    for (let i = 0; i < secs; i++) {
      s.game.time += 1;
      folk.tick(s.game.time);
      s.strife.run(s.game, { helpless: false, yielded: false });
    }
  };
  // The Willpower check failed: the beast is its own master.
  dice(s, 0.99);
  folk.tick(s.game.time);
  const beast = folk.beastOf(w)!;
  ok(folk.changed(w) && folk.frenzied(w), `the change, and the Willpower check failed: the ${beast.name} in a frenzy`);
  ok(w.fight?.foe === 'Bo' && w.fight.intent === 'kill', 'it goes at the nearest living thing, not only the wanderer (Bo)');
  ok(bo.fight?.foe === WERE || (bo.plight === 'fleeing' && !!bo.fleeFrom), `and Bo fights for their life, or runs from it (${bo.fight ? 'fights' : 'runs'})`);
  const blows = folkFight(w, 'kill').blows.map((b) => b.name);
  ok(!blows.includes('fist') && blows.length > 0, `it fights with claws and teeth (${blows.join(', ')})`);
  ok(callName(w, s.people.opinions) === `the ${beast.name}`, `and is called the ${beast.name}`);
  fight(40);
  const hurt = healthOf(bo, s.game.time).d.wounds.filter((x) => blows.some((b) => x.cause.endsWith(b)));
  ok(hurt.length > 0, `Bo is wounded by them (${hurt.map((x) => `${x.kind} ${x.sev.toFixed(1)}`).slice(0, 4).join(', ')})`);
  dice(s, 0.01);
  folk.struck(w, bo);
  ok(folk.isWere(bo), 'a were\'s wounding blow may pass the curse to another');
  s.dispose();
}
{
  const s = await play();
  const w = byId(s, WERE), folk = s.magic.lycan.folk;
  toFullMoon(s);
  here(s, WERE, X + 4, Y);
  here(s, 'Bo', X + 30, Y + 10);
  dice(s, 0.99);
  folk.tick(s.game.time);
  ok(w.fight?.foe === 'player', 'the wanderer nearest, the frenzied beast comes at them');
  // Something dead beside it, and nothing to fight: it feeds.
  s.people.release(w);
  here(s, WERE, X + 20, Y + 10);
  s.game.ground.put(X + 21, Y + 10, [makeItem('carcass', { name: 'dead deer' })]);
  folk.tick(s.game.time + 1);
  ok(!s.game.ground.at(X + 21, Y + 10).some((i) => i.def === 'carcass'), 'the frenzied beast eats what lies dead beside it');
  // A try at mastery each minute: won, the hunt is over.
  here(s, WERE, X + 4, Y);
  dice(s, 0.0);
  const m0 = folk.masteryOf(w);
  folk.tick(s.game.time + 200);
  ok(!folk.frenzied(w) && !w.fight, `Willpower and mastery (${m0.toFixed(2)}) take the beast in hand: it leaves off`);
  // A night survived: a little more mastery.
  let t = s.game.time + 200;
  while (folk.moonNight(t)) t += 600;
  t += 18 * 3600;
  folk.tick(t);
  ok(folk.masteryOf(w) > m0, `a night survived, more mastery (${m0.toFixed(2)} to ${folk.masteryOf(w).toFixed(2)})`);
  s.dispose();
}
{
  const s = await play();
  const w = byId(s, WERE), folk = s.magic.lycan.folk;
  toFullMoon(s);
  here(s, WERE, X + 4, Y);
  dice(s, 0.0);
  folk.tick(s.game.time);
  ok(folk.changed(w) && !folk.frenzied(w) && !w.fight, 'the Willpower check passed: the beast keeps to itself');
  s.dispose();
}

console.log('the watch');
{
  const s = await flatSession({ at: [X, Y], people: [person('Bo', 'farmer', [X + 22, Y]), person(WERE, 'charcoal burner', [X + 20, Y]), person('Gil', 'guard', [X + 34, Y]), person('Rob', 'cutpurse', [X + 22, Y + 12])] });
  s.magic.ensure();
  s.game.ambient = { light: 1, range: 40 };
  s.game.refresh();
  const w = byId(s, WERE), gil = byId(s, 'Gil'), folk = s.magic.lycan.folk;
  const fight = (secs: number, until: () => boolean = () => false) => {
    for (let i = 0; i < secs && !until(); i++) {
      s.game.time += 1;
      folk.tick(s.game.time);
      s.strife.run(s.game, { helpless: false, yielded: false });
    }
  };
  toFullMoon(s);
  dice(s, 0.99);
  folk.tick(s.game.time);
  ok(w.fight?.foe === 'Bo', 'the frenzied were sets on Bo');
  ok(gil.fight?.foe === WERE && gil.fight.intent === 'kill', 'the cry goes up, and the watch come against the beast, to kill it');
  // Hurt to breaking: a were in its frenzy neither yields nor flees.
  healthOf(w, s.game.time).hurt({ kind: 'cut', sev: 14, part: 'torso', cause: 'a test', now: s.game.time });
  let gave = false;
  for (let i = 0; i < 60; i++) {
    fight(1);
    if (w.plight === 'yielded' || w.plight === 'fleeing') gave = true;
  }
  ok(!gave, 'the beast, hurt to breaking, neither yields nor flees');
  fight(900, () => !!healthOf(w, s.game.time).dead || !w.present);
  ok(!!healthOf(w, s.game.time).dead || !w.present || s.people.dead.has('Gil'), 'a fight to the death: one of them is slain');
  s.dispose();
}
{
  const s = await flatSession({ at: [X, Y], people: [person('Bo', 'farmer', [X + 22, Y]), person(WERE, 'charcoal burner', [X + 4, Y]), person('Gil', 'guard', [X + 34, Y]), person('Rob', 'cutpurse', [X + 23, Y])] });
  s.magic.ensure();
  s.game.ambient = { light: 1, range: 40 };
  s.game.refresh();
  const w = byId(s, WERE), bo = byId(s, 'Bo'), gil = byId(s, 'Gil'), rob = byId(s, 'Rob'), folk = s.magic.lycan.folk;
  let crimes = 0;
  (s.justice as unknown as { crime: () => void }).crime = () => void crimes++;
  // A robber sets on Bo: the watch come to hold them for the law.
  s.strife.start(rob, 'rob', 'Bo', s.game.time);
  ok(gil.fight?.foe === 'Rob' && gil.fight.intent === 'arrest', 'any person set on: the watch come against the robber, to hold them for the law');
  ok(!bo.fight || bo.fight.foe === 'Rob', 'Bo is not the one the watch come for');
  toFullMoon(s);
  dice(s, 0.99);
  folk.tick(s.game.time);
  ok(w.fight?.foe === 'player', 'the frenzied were comes at the wanderer');
  s.justice.struckPerson(w);
  ok(crimes === 0, 'striking a were in its frenzy is no assault');
  s.strife.provoke(w, s.game, true);
  ok(w.fight?.foe === 'player' && w.fight.intent === 'kill', 'and, struck, it fights on to kill');
  s.dispose();
}

console.log('the cures');
{
  const s = await play();
  bitten(s);
  const t = s.magic.apply(removeCurse(8), 8, [{ kind: 'self' }], [[X, Y]], [X, Y], 'success');
  ok(s.magic.lycan.cursed() && /too strong/.test(t), 'Lift a Curse at power 8 does not lift it');
  s.magic.apply(removeCurse(9), 9, [{ kind: 'self' }], [[X, Y]], [X, Y], 'success');
  s.magic.lycan.tick(s.game.time);
  ok(!s.magic.lycan.cursed() && !curse(s), 'at power 9 it does');
  // Slaying the one who bit.
  bitten(s);
  const w = byId(s, WERE);
  healthOf(w, s.game.time).die('a test');
  s.magic.aftermath({ kind: 'person', r: w }, false);
  ok(!s.magic.lycan.cursed(), 'slaying the were that gave the bite lifts it');
  s.dispose();
}
{
  const s = await play();
  bitten(s);
  ok(!!MAKE.get('wolfsbane_draught'), 'a wolfsbane draught can be made');
  const brew = makeItem('brew');
  brew.potion = { ...MAKE.get('wolfsbane_draught')!.potion!, effects: [{ id: 'toxin', str: 4 }] };
  s.player!.need(Inventory).d.items.push(brew);
  dice(s, 0.01);
  const t = s.alchemy.drinkPotion(brew);
  ok(brew.potion.name === WOLFSBANE_DRAUGHT && !s.magic.lycan.cursed() && /curse of the beast is gone/.test(t), `the draught, drunk before the first change, cures (${t.slice(-80)})`);
  bitten(s);
  s.player!.need(Inventory).earn(6000);
  const t0 = s.game.time;
  s.magic.lycan.rite();
  ok(!s.magic.lycan.cursed() && s.game.time >= t0 + 3 * 86400, 'a great temple\'s rite cures, after days of prayer');
  s.dispose();
}

finish('lycanthropy');
