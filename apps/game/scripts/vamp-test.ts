/**
 * Vampirism (docs/design/vampirism.md, Stage V1): caught from a katakan's bite, a curse, taking hold at
 * dawn; no hunger or thirst, food refused, no ageing; silver cannot be worn or held, and burns; the
 * thirst's stages (strength, sight in the dark, healing, the sun, being known, the watch); drinking of
 * the helpless (sip, full, drain), the willing, and a fresh kill; the craving; the end (a katakan); an
 * amulet slowing the thirst; the cures (Lift a Curse at power 10, slaying the one that bit); saving.
 * npx tsx apps/game/scripts/vamp-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { Identity, Magic, Traits, type SpellData } from '../src/actors/components';
import { setGlare } from '../src/actors/daylight';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { curseInfo } from '../src/rules/cursing';
import { healthOf } from '../src/world/folk-fight';
import type { Animal } from '../src/world/fauna';
import type { PlaySession } from '../src/game/session';
import type { Resident } from '../src/world/population';
import { FX, FY, finish, flatSession, ok, person } from './harness';

const [X, Y] = [FX + 20, FY];
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const dice = (s: PlaySession, v: number) => ((s.game.dice as unknown as { random: () => number }).random = () => v);
const here = (s: PlaySession, id: string, x: number, y: number) => {
  const r = byId(s, id);
  s.people.place(r, { x, y, z: null });
  r.path = null;
};
async function play(): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], people: [person('Bram', 'farmer', [X + 5, Y]), person('Ida', 'weaver', [X + 6, Y + 2]), person('Rolf', 'town guard', [X + 30, Y])] });
  s.magic.ensure();
  s.game.ambient = { light: 1, range: 30 };
  s.game.refresh();
  return s;
}
const katakan = { id: 'k1', s: SPECIES_BY_ID.get('katakan')! } as unknown as Animal;
const bitten = (s: PlaySession) => {
  dice(s, 0.01);
  s.magic.vamp.onWounded({ beast: katakan }, null);
};
const turned = (s: PlaySession) => {
  bitten(s);
  s.game.time = s.magic.vamp.me!.holdAt + 1;
  s.magic.tick(s.game.time, 60);
};
const curse = (s: PlaySession) => s.player!.need(Magic).d.curses?.find((c) => c.type === 'vampirism');
const removeCurse = (power: number): SpellData => ({ name: 'Lift a Curse', effect: 'unbind', elements: ['curse'], emit: 'self', duration: 'instant', power, components: ['signs'] });
const days = (s: PlaySession, n: number) => {
  for (let i = 0; i < n * 24; i++) {
    s.game.time += 3600;
    s.magic.vamp.tick(s.game.time);
  }
};

console.log('caught, and taking hold');
{
  const s = await play();
  ok(!!SPECIES_BY_ID.get('katakan')?.monster?.weak.includes('silver'), 'the katakan: undead, and weak to silver');
  dice(s, 0.99);
  s.magic.vamp.onWounded({ beast: katakan }, null);
  ok(!s.magic.vamp.cursed(), 'Constitution may throw it off');
  bitten(s);
  ok(s.magic.vamp.cursed() && !s.magic.vamp.vampire() && curseInfo(curse(s)!.type)?.name === 'The Red Thirst', 'a katakan\'s bite: the Red Thirst, not yet taken hold');
  const inv = s.player!.need(Inventory);
  inv.d.items.push({ ...makeItem('ring', { stuff: 'silver' }), loc: { at: 'worn' } });
  s.game.time = s.magic.vamp.me!.holdAt + 1;
  s.magic.tick(s.game.time, 60);
  ok(s.magic.vamp.vampire(), 'at dawn it takes hold');
  ok(!inv.d.items.some((i) => i.stuff === 'silver') && s.game.ground.at(X, Y).some((i) => i.stuff === 'silver'), 'the silver ring is torn off and cast down');
  ok(!!inv.why(makeItem('dagger', { stuff: 'silver' }), { at: 'hand', hand: 'right' }) && !inv.why(makeItem('dagger'), { at: 'hand', hand: 'right' }), 'silver cannot be held; steel can');
  const id = s.player!.need(Identity), age = id.ageAt(s.game.time);
  ok(id.ageAt(s.game.time + 30 * 365 * 86400) === age, `no ageing (${age})`);
  const n = s.needs()!;
  n.d.nourish = 10;
  n.d.hydrated = 10;
  s.magic.vamp.tick(s.game.time + 60);
  ok(n.d.nourish === 100 && n.d.hydrated === 100, 'no hunger, no thirst');
  ok(!!s.magic.vamp.whyNoFood(makeItem('bread')), 'bread tastes of ash');
  // Silver burns.
  const h = s.player!.need(Health), w0 = h.d.wounds.length;
  s.magic.vamp.onWounded({}, makeItem('dagger', { stuff: 'silver' }));
  ok(h.d.wounds.length > w0, 'a silver blade burns');
  // Saving.
  const saved = s.magic.export();
  s.magic.vamp.me = null;
  s.magic.import(saved);
  ok(s.magic.vamp.vampire() && inv.silverBurns, 'saved and loaded');
}

console.log('the thirst');
{
  const s = await play();
  turned(s);
  const t = s.player!.need(Traits);
  const str0 = t.d.traits.strength ?? 10;
  s.magic.tick(s.game.time, 60);
  ok(s.magic.vamp.stage()?.id === 'sated' && t.get('strength') === str0 + 1 && s.magic.darkSight() >= 4, `sated: strength +1, sight in the dark (${t.get('strength')})`);
  days(s, 3);
  s.magic.tick(s.game.time, 60);
  ok(s.magic.vamp.stage()?.id === 'thirsting' && t.get('strength') === str0 + 2, `thirsting at 3 days: stronger (${t.get('strength')})`);
  days(s, 3);
  ok(s.magic.vamp.stage()?.id === 'starved', 'starved at 6 days');
  // The sun burns.
  const h = s.player!.need(Health), w0 = h.d.wounds.length;
  setGlare(s.player!, 1);
  s.game.time += 3600;
  s.magic.vamp.tick(s.game.time);
  ok(h.d.wounds.length > w0, 'starved, the sun burns');
  setGlare(s.player!, 0);
  // Those near know, and run.
  here(s, 'Bram', X + 3, Y);
  s.game.time += 60;
  s.magic.vamp.tick(s.game.time);
  ok(s.magic.vamp.me!.known.includes('Bram') && !!s.outfits.glamour?.name.startsWith('the vampire of'), 'those near see a monster: the face a disguise of itself');
  // Sneaking at night, hardly seen.
  s.game.sneaking = true;
  let tt = s.game.time;
  while (s.weather.sky(tt).sun.phase !== 'night') tt += 1800;
  const was = s.game.time;
  s.game.time = tt;
  ok(s.magic.veil() < 0.5, 'starved, sneaking by night: hardly seen');
  s.game.time = was;
  s.game.sneaking = false;
  // Ravenous: the watch kill.
  days(s, 4);
  here(s, 'Rolf', X + 4, Y);
  s.game.time += 60;
  s.magic.vamp.tick(s.game.time);
  ok(s.magic.vamp.stage()?.id === 'ravenous' && byId(s, 'Rolf').fight?.intent === 'kill', `ravenous: the watch come to kill (${byId(s, 'Rolf').fight?.intent})`);
  // The end.
  days(s, 5);
  ok(!!s.player!.need(Health).d.dead && [...s.fauna.all()].some((a) => a.s.id === 'katakan'), 'at fourteen days: the life ends, and a katakan stands there');
}

console.log('drinking');
{
  const s = await play();
  turned(s);
  days(s, 4);
  const bo = byId(s, 'Bram');
  here(s, 'Bram', X + 1, Y);
  bo.plight = 'bound';
  ok(s.justice.mercyOptions(bo).some((o) => o.act === 'drink'), 'a vampire may drink of one bound');
  const b0 = healthOf(bo, s.game.time).d.blood;
  s.justice.mercy(bo, 'sip');
  ok(Math.abs(s.magic.vamp.me!.thirst - 2) < 0.1 && healthOf(bo, s.game.time).d.blood < b0, `a sip: two days off the thirst (${s.magic.vamp.me!.thirst.toFixed(2)})`);
  s.justice.mercy(bo, 'drink');
  ok(s.magic.vamp.me!.thirst <= 0 && (bo.plight as string) === 'down', 'a full drink: sated, and they faint');
  ok(s.player!.need(Magic) && s.alchemy.mine()!.dependence('blood') > 0, 'the craving grows');
  const ida = byId(s, 'Ida');
  here(s, 'Ida', X - 1, Y);
  ida.plight = 'bound';
  s.justice.mercy(ida, 'drain');
  ok(healthOf(ida, s.game.time).dead !== undefined && s.magic.vamp.me!.thirst < 0, 'drained: they die, and the thirst is held off more');
  // The willing and the unwilling.
  const s2 = await play();
  turned(s2);
  const bo2 = byId(s2, 'Bram');
  here(s2, 'Bram', X + 1, Y);
  s2.people.opinions.add('Bram', bo2.p.name, 'old friends', 60, s2.game.time, 365);
  days(s2, 3);
  const said = s2.magic.vamp.ask(bo2);
  ok(/bares/.test(said) && s2.magic.vamp.me!.thirst <= 0, 'a friend lets you drink');
  const ida2 = byId(s2, 'Ida');
  here(s2, 'Ida', X - 1, Y);
  ok(/runs/.test(s2.magic.vamp.ask(ida2)) && s2.magic.vamp.me!.known.includes('Ida'), 'a stranger refuses, and knows');
  // A fresh kill's blood.
  days(s2, 3);
  const c = makeItem('carcass');
  const t0 = s2.magic.vamp.me!.thirst;
  s2.magic.vamp.drinkBeast(c);
  ok(Math.abs(t0 - s2.magic.vamp.me!.thirst - 0.5) < 0.05, 'a fresh kill: half a day');
  ok(!!s2.magic.vamp.whyNoBeast(c), 'once only');
}

console.log('the amulet, and the cures');
{
  const s = await play();
  turned(s);
  const inv = s.player!.need(Inventory);
  inv.d.items.push({ ...makeItem('amulet'), loc: { at: 'worn' }, imbued: { spell: { name: 'Ward', effect: 'protect', elements: ['curse'], emit: 'self', duration: 'instant', power: 10, components: ['signs'] } } } as never);
  days(s, 4);
  ok(Math.abs(s.magic.vamp.me!.thirst - 2) < 0.1, `an amulet of power 10: the thirst at half pace (${s.magic.vamp.me!.thirst.toFixed(2)})`);
  const t = s.magic.apply(removeCurse(9), 9, [{ kind: 'self' }], [[X, Y]], [X, Y], 'success');
  ok(s.magic.vamp.cursed() && /too strong/.test(t), 'Lift a Curse at power 9 does not lift it');
  s.magic.apply(removeCurse(10), 10, [{ kind: 'self' }], [[X, Y]], [X, Y], 'success');
  s.magic.vamp.tick(s.game.time);
  ok(!s.magic.vamp.cursed() && !curse(s) && !inv.silverBurns && s.player!.need(Identity).d.agelessFrom === undefined, 'at power 10 it does: the body is mortal again');
  const s2 = await play();
  turned(s2);
  s2.magic.vamp.slain('b:k1');
  ok(!s2.magic.vamp.cursed(), 'slaying the katakan that bit, within the month, lifts it');
  const s3 = await play();
  turned(s3);
  s3.game.time += 31 * 86400;
  s3.magic.vamp.me!.lastAt = s3.game.time;
  s3.magic.vamp.slain('b:k1');
  ok(s3.magic.vamp.cursed(), 'after thirty days, too late');
}
finish('vampirism');
