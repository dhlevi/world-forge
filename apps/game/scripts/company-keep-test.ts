/**
 * Keeping the company (docs/design/party.md, P3; game/party/party-keep.ts, game/party/party-gear.ts): food of their own, then the
 * wanderer's, then hunger; what they know lending a hand; wounds nursed, sickness, the night's watch; work shared; going
 * quietly; one guarded; and things lent, taken back, given, and returned.
 */
import { chanceFor } from '../src/actors/checks';
import { Health } from '../src/actors/health';
import { Skills } from '../src/actors/components/index';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { exportParts, importParts } from '../src/game/session-parts';
import { checkSave } from '../src/game/migrate';
import type { Companion } from '../src/game/party/party';
import type { PlaySession } from '../src/game/session';
import { DAY_KCAL, FAMISHED, hungerWord, HUNGRY, lends, OWN_KCAL, quietly, sharedWork, weary } from '../src/rules/party-keep';
import { folkSkills } from '../src/world/folk-fight';
import { spendNight, type CampCtx } from '../src/game/camping';
import { finish, flatSession, FX as CX, FY, logText, ok, person, townAt } from './harness';

const FX = CX + 40, DAY = 86400, inv = (s: PlaySession) => s.player!.get(Inventory)!;
const base = async (trades: string[], town = false) => {
  const s = await flatSession({ at: [FX, FY], ...(town ? { sites: [townAt(FX, FY)] } : {}), people: trades.map((t, i) => person(`p${i}`, t, [FX + 1 + (i % 2), FY + 1 + Math.floor(i / 2)])) });
  const sk = s.player!.get(Skills)!, was = sk.effective.bind(sk);
  sk.effective = (id: string) => (id === 'leadership' ? 60 : was(id));
  trades.forEach((_, i) => s.company.choose(s.people.person(`p${i}`)!, 'party:ask', 90));
  s.advance(1);
  return { s, cs: trades.map((_, i) => s.company.of(`p${i}`)!) };
};
const hours = (s: PlaySession, n: number) => {
  for (let i = 0; i < n; i++) s.advance(3600);
};
const wear = (s: PlaySession, c: Companion) => s.company.actor(c.p.id)!.get(Inventory)!;

// The rules.
ok(hungerWord(0) === '' && hungerWord(HUNGRY) === 'hungry' && hungerWord(FAMISHED) === 'famished' && weary(0, 0) === 1 && weary(FAMISHED, 2) < weary(FAMISHED, 0), 'hunger and sickness weaken');
ok(lends(10, 0) === 0 && lends(50, 10) > lends(50, 45) && lends(50, 60) > 0 && lends(100, 0) <= 25, 'a hand from one who knows the work, the more from one who knows it better');
ok(sharedWork(0) === 1 && sharedWork(2) > 1.5 && sharedWork(9) === sharedWork(4), 'work shared goes faster, to a point');
ok(quietly(50, []) === 50 && quietly(50, [20]) < 50 && quietly(50, [20, 20]) < quietly(50, [20]), 'the more of them, the harder to go unheard');

// Food.
{
  const { s, cs: [a] } = await base(['baker']);
  const was = s.people.opinions.of('p0', s.game.time);
  inv(s).d.items.filter((i) => /bread|cheese|dried|sausage/.test(i.def)).forEach((i) => inv(s).drop(i.uid));
  for (const x of s.company.keep.store()) inv(s).drop(x.it.uid);
  hours(s, 60);
  ok((a.own ?? OWN_KCAL) < OWN_KCAL * 0.4 && (a.hunger ?? 0) < HUNGRY, `on the road they eat of their own first (${Math.round(a.own ?? 0)} left)`);
  hours(s, 50);
  ok((a.own ?? 0) < 1 && (a.hunger ?? 0) >= HUNGRY, 'which runs out, and they go hungry');
  hours(s, 24);
  ok(s.people.opinions.of('p0', s.game.time) < was && /When do we eat|let me go hungry|belly is empty/.test(logText(s)), 'and say so, and think the less of the wanderer');
  hours(s, 40);
  ok(a.notice === 'hunger' && !!s.people.person('p0')?.weary, 'famished, they mean to leave, and are the weaker');
  for (let i = 0; i < 8; i++) inv(s).stow(makeItem('bread', { qty: 1 })) && s.game.ground.put(s.game.px, s.game.py, [makeItem('bread')]);
  const had = s.company.keep.stock().kcal;
  hours(s, 3);
  ok(had > DAY_KCAL && s.company.keep.stock().kcal < had && s.company.keep.stock().kcal >= DAY_KCAL * 0.6, `the wanderer's food is shared, all but a day's (${had} to ${s.company.keep.stock().kcal})`);
  ok((a.hunger ?? 0) < FAMISHED, 'and they are the better for it');
  s.company.keep.share = false;
  const kept = s.company.keep.stock().kcal;
  inv(s).stow(makeItem('cheese', { qty: 1 }));
  const now = s.company.keep.stock().kcal;
  hours(s, 6);
  ok(s.company.keep.stock().kcal === now && now >= kept, 'kept from them, if the wanderer will not share');
  s.dispose();
}
{
  const { s, cs: [a] } = await base(['baker'], true);
  a.hunger = 5000;
  a.own = 0;
  inv(s).earn(100);
  const m = inv(s).money();
  hours(s, 30);
  ok(a.hunger === 0 && a.own === OWN_KCAL && inv(s).money() < m && inv(s).money() >= m - 8, `in a town they look to themselves, a friend at the wanderer's cost (${m - inv(s).money()})`);
  s.dispose();
}

// What they know.
{
  const { s } = await base(['hunter', 'physician']);
  const p = s.player!, alone = chanceFor(p, 'tracking', { difficulty: 40, noBody: true });
  ok(alone.mods.some((m) => /p0's help/.test(m.why)), `a hunter's eyes in the wanderer's tracking (${alone.mods.map((m) => `${m.why} ${m.value}`).join(', ')})`);
  ok(chanceFor(p, 'medicine', { difficulty: 40, noBody: true }).mods.some((m) => /p1's help/.test(m.why)) && !chanceFor(p, 'persuasion', { difficulty: 40, noBody: true }).mods.length, 'a physician\'s hands in their healing; not in all things');
  ok(!chanceFor(s.company.actor('p0')!, 'tracking', { difficulty: 40, noBody: true }).mods.length, 'and only for the wanderer');
  ok(s.hunt.level() >= 30, `tracks are read with the better eyes (${s.hunt.level()})`);
  s.company.order(s.company.of('p0')!, 'wait');
  s.game.px += 40;
  s.advance(1);
  ok(!s.company.keep.help('tracking'), 'not when they are elsewhere');
  s.dispose();
}

// Nursing.
{
  const { s, cs: [, b] } = await base(['physician', 'baker']);
  const actor = s.company.actor(b.p.id)!, h = actor.get(Health) ?? actor.add(new Health(Health.fresh(70)));
  h.setNow(s.game.time);
  h.hurt({ kind: 'cut', sev: 5, region: 'arms', cause: 'a test', now: s.game.time });
  s.health()!.hurt({ kind: 'cut', sev: 4, region: 'legs', cause: 'a test', now: s.game.time });
  hours(s, 4);
  ok(h.d.wounds.every((w) => w.cleaned !== undefined) && s.health()!.d.wounds.some((w) => w.cleaned !== undefined), 'the physician sees to their wounds, and the wanderer\'s');
  ok(/p0 sees to/.test(logText(s)), 'and it is told');
  s.epidemics.sick.set('p1', { id: 'flux', since: s.game.time - 2 * DAY });
  ok(s.company.keep.sick(b) >= 2, 'one falls sick');
  const since = s.epidemics.sick.get('p1')!.since, r = s.people.person('p1')!, k = folkSkills(r).weapon;
  hours(s, 5);
  ok(s.epidemics.sick.get('p1')!.since < since, 'and is nursed through the sooner');
  ok(!!r.weary && folkSkills(r).weapon <= k, 'the weaker for it meanwhile');
  s.dispose();
}

// The night, and work.
{
  const { s } = await base(['baker', 'smith', 'porter']);
  ok(s.company.keep.watched() && /share the watch/.test(s.company.keep.watchWords() ?? ''), 'three share the watch, and what comes is met awake');
  ok(s.company.keep.hands() === 3, 'and are three pairs of hands');
  // (The night's roll forced to animals about the food, the fire out.)
  inv(s).stow(makeItem('cheese'));
  const sk = s.player!.get(Skills)!, roll = sk.random.bind(sk);
  sk.random = () => 0;
  const ctx = (s.field as unknown as { ctx(): CampCtx }).ctx(), fire = { lit: false, fuelH: 0, tend: false };
  spendNight(ctx, { id: 'c', x: s.game.px, y: s.game.py, made: s.game.time, site: { hidden: 0, wood: 0.5, shelter: 0.5, flat: 1, water: null }, fire, wood: 0, woodAt: [s.game.px, s.game.py], bedAt: [s.game.px, s.game.py], placed: [] } as never, { cook: false, mend: false, watch: 0, tend: false }, 0.6);
  sk.random = roll;
  ok(/share the watch/.test(logText(s)) && /you shout, and it slinks away/.test(logText(s)) && !/has been at your food/.test(logText(s)), 'at a camp, a beast at the food is driven off by whoever is on watch');
  for (const c of s.company.list) c.hunger = 900;
  for (let i = 0; i < 6; i++) inv(s).stow(makeItem('bread', { qty: 1 }));
  const fed = s.company.keep.supper();
  ok(fed && s.company.list[0].hunger! < 900 && /by the fire/.test(logText(s)), 'a supper for all by the fire');
  s.company.keep.treat();
  ok(s.company.list.every((c) => c.hunger === 0), 'and a meal stood them at an inn');
  s.dispose();
}

// Going quietly, and guarding.
{
  const { s, cs: [a, b] } = await base(['baker', 'smith']);
  s.senses.toggleSneak();
  ok(a.order === 'quiet' && s.senses.presence().sneaking, 'the wanderer sneaks, and they go softly too');
  s.company.fight.give('follow', a);
  a.next = undefined;
  a.order = 'follow';
  ok(!s.senses.presence().sneaking, 'one who goes loudly gives them all away');
  s.company.fight.give('quiet', a);
  s.senses.toggleSneak();
  ok((a.order as string) === 'follow' && b.order === 'follow', 'and upright again together');
  s.company.fight.give('defend', b, a.p.id);
  s.advance(1);
  const ra = s.people.person('p0')!, rb = s.people.person('p1')!;
  s.company.order(a, 'wait');
  s.game.px += 8;
  for (let i = 0; i < 10; i++) s.advance(2);
  ok(Math.max(Math.abs(ra.x - rb.x), Math.abs(ra.y - rb.y)) <= 1, 'one told to guard another keeps beside them, not the wanderer');
  s.dispose();
}

// Gear.
{
  const { s, cs: [a] } = await base(['baker']), my = inv(s), g = s.company.gear;
  for (const i of [...my.d.items]) if (i.loc?.at === 'hand') my.drop(i.uid);
  const mail = makeItem('mail_shirt'), sword = makeItem('sword'), staff = makeItem('staff');
  for (const it of [mail, sword]) if (my.stow(it)) ok(false, `room for the ${it.def}`);
  ok(g.toLend().some((x) => x.item.uid === mail.uid), 'arms and armour carried can be lent');
  const r1 = g.lend(a, mail.uid);
  ok(r1.took && wear(s, a).get(mail.uid)?.loc?.at === 'worn' && !my.get(mail.uid), `a mail shirt lent, and put on: "${r1.text}"`);
  const r2 = g.lend(a, sword.uid);
  ok(r2.took && wear(s, a).get(sword.uid)?.loc?.at === 'hand', `a sword, and in hand: "${r2.text}"`);
  ok(wear(s, a).worn().some((i) => i.def === 'cloak'), 'their cloak over it again');
  my.stow(staff);
  const r3 = g.lend(a, staff.uid);
  ok(!r3.took && !!my.get(staff.uid), `a worse one they would sooner not: "${r3.text}"`);
  const r4 = g.lend(a, staff.uid, true);
  ok(r4.took && wear(s, a).held('right')?.def === 'staff', `asked, they do: "${r4.text}"`);
  ok(wear(s, a).d.items.concat(a.spare ?? []).some((i) => i.uid === sword.uid), 'and the sword is not lost');
  const bad = checkSave(JSON.parse(JSON.stringify(s.snapshot())) as Record<string, unknown>), parts = JSON.parse(JSON.stringify(exportParts(s)));
  importParts(s, parts);
  const c = s.company.of('p0')!;
  ok(!bad.length && c.lent?.length === 3 && s.company.keep.share, 'saved and loaded, with what is lent');
  s.people.clear();
  s.advance(1);
  s.company.gear.takeBack(c, staff.uid);
  ok(!!my.get(staff.uid) || s.game.ground.at(s.game.px, s.game.py).some((i) => i.uid === staff.uid), 'taken back');
  const was = s.people.opinions.of('p0', s.game.time);
  s.company.gear.give(c, mail.uid);
  ok(!c.lent?.includes(mail.uid) && s.people.opinions.of('p0', s.game.time) > was, 'given for good: theirs, and remembered');
  s.company.gear.returnAll(c);
  const mine = (uid: string) => !!my.get(uid) || s.game.ground.at(s.game.px, s.game.py).some((i) => i.uid === uid);
  ok(!c.lent && mine(sword.uid) && !mine(mail.uid), 'on parting, what was lent comes back, and what was given does not');
  s.dispose();
}
finish('keeping the company');
