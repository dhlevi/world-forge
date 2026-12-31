/** The fey and their courts (docs/design/fey.md; rules/fey.ts, game/fey/fey.ts): who is met, talk, gifts, bargains kept and broken, tricks, iron. */
import { Skills, Traits } from '../src/actors/components/index';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Needs } from '../src/actors/needs';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import { Conversation } from '../src/game/town/conversation';
import { residentCard, residentLines, shownName } from '../src/game/town/person-card';
import { BEASTS } from '../src/rules/beasts';
import { banesOf } from '../src/rules/combat';
import { ASKS, COURTS, FEY, GIFTS, HAUNTS, MEETS, NAMES, type FeyKind } from '../src/rules/fey';
import { callName, folkTarget } from '../src/world/folk-fight';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { ITEM } from '../src/actors/items/defs';
import { paintPortrait, PORTRAIT_PX } from '../src/game/draw/portrait';
import { lookOf } from '../src/game/draw/portrait-others';
import { coldTown } from './cold-town';
import { finish, FX, FY, logText, ok } from './harness';

const DAY = 86400, KINDS = Object.keys(FEY) as FeyKind[];
let s: PlaySession = await coldTown();
const give = (id: string, qty = 1) => {
  const it = makeItem(id, { qty });
  it.loc = { at: 'bag' } as never;
  s.player!.need(Inventory).d.items.push(it);
  return it;
};
const meet = (k: FeyKind, n = 'a') => s.fey.bring(`fey:${k}:${n}`, { x: FX, y: FY, z: null }, 1, 4)!;
const fit = () => {
  Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: 2000, fatigue: 0, debt: 0 });
  s.health()?.setNow(s.game.time);
  s.cast.setClock(s.game.time);
};
const later = (days: number) => {
  s.game.time += days * DAY;
  fit();
  s.fey.tick(s.game.time);
};

console.log('what they are');
ok(KINDS.every((k) => SPECIES_BY_ID.get(k)?.monster?.kind === 'fey' && !!BEASTS[k]), `each of the ${KINDS.length} a creature, and able to fight as one`);
{
  const unknown = KINDS.flatMap((k) => FEY[k].likes.source.replace(/[^a-z_|]/g, '').split('|').filter((x) => x && !ITEM.has(x)).map((x) => `${k}: ${x}`));
  ok(!unknown.length, `they like things that there are${unknown.length ? ` (${unknown.join(', ')})` : ''}`);
  ok(KINDS.every((k) => !(FEY[k].grants && !FEY[k].asks)) && [...HAUNTS.map((h) => h[1]), ...Object.values(MEETS).flat().map((m) => m[0]), 'knocker'].filter((k, i, l) => l.indexOf(k) === i).length === KINDS.length, 'and each may be met somewhere');
}

console.log('met, and spoken to');
{
  for (const k of KINDS) {
    const r = meet(k);
    if (!r?.present || callName(r, s.people.opinions) !== `the ${SPECIES_BY_ID.get(k)!.name}`) ok(false, `${k}: ${r && callName(r, s.people.opinions)}`);
    const c = new Conversation(s, r);
    c.begin(0);
    const o = c.options(), txt = c.lines.map((l) => l.text).join(' ') + residentLines(r, s.people, s.game.time).join(' ');
    if (!c.lines.length || !o.every((x) => /^fe:|^bye$/.test(x.id)) || /undefined|NaN|[{}]/.test(txt + o.map((x) => x.label).join())) ok(false, `${k}: ${txt}`);
    s.people.drop(r);
  }
  ok(true, 'every kind of them, by its own name, with its own things to say');
  const r = meet('dryad'), c = new Conversation(s, r);
  c.begin(0);
  c.ask('fe:who');
  ok([...s.game.animals()].some((a) => a.species === 'dryad' && a.x === r.x && a.y === r.y) && ![...s.game.people()].includes(r as never) && residentCard(r, s.people, 0).portrait?.other === 'dryad', 'drawn as what she is');
  ok(shownName(r, s.people) === r.p.name && Object.values(NAMES).flat().includes(r.p.name), `${c.lines.map((l) => l.text).join(' / ')}`);
  c.ask('fe:court');
  ok(c.lines.some((l) => l.text.includes(COURTS.seelie.says)), 'and whose she is');
  s.advance(1);
  ok(r.present && !r.fight, 'and is there a while after');
}

console.log('their portraits');
{
  const base = { grime: 0, blood: 0, pallor: 0, marks: [], lost: [], shut: false }, of = (k: string, o: { dark?: boolean; lord?: boolean; seed?: number } = {}) => paintPortrait({ ...base, ...lookOf(k, { female: true, seed: 7, dark: false, lord: false, ...o })!, seed: o.seed ?? 7 });
  const far = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.reduce((n, v, i) => n + (Math.abs(v - b[i]) > 24 ? 1 : 0), 0), all = [...KINDS, 'lich'].map((k) => of(k));
  ok(all.every((x) => x.length === PORTRAIT_PX ** 2 * 4 && x.every((v, i) => i % 4 !== 3 || v === 255)) && all.every((x, i) => all.every((y, j) => i <= j || far(x, y) > 300)), 'one for each of them, and for the king of the dead, and none like another');
  ok(far(of('faerie'), of('faerie', { dark: true })) > 400 && far(of('faerie'), of('faerie', { lord: true })) > 60 && far(of('satyr'), of('satyr', { seed: 12 })) > 60, 'by whose they are, by who they are, and no two satyrs the same');
}

console.log('gifts, and names');
{
  s = await coldTown();
  const r = meet('dryad'), honey = give('honey', 1);
  const said = s.fey.choose(r, `fe:give:${honey.uid}`);
  ok(s.fey.d.seelie > 5 && s.fey.d.unseelie < 0 && !s.player!.need(Inventory).d.items.includes(honey), `${said} (${s.fey.d.seelie}, ${s.fey.d.unseelie})`);
  give('honey');
  ok(!!s.fey.options(r)!.find((o) => o.id.startsWith('fe:give'))?.why, 'one a day');
  s.fey.choose(r, 'fe:name');
  ok(s.fey.d.named.seelie === 'true' && !s.fey.options(r)!.some((o) => o.id === 'fe:name'), 'a name, given once');
  const was = s.fey.d.seelie, sword = makeItem('sword');
  sword.loc = { at: 'hand', hand: 'right' } as never;
  s.player!.need(Inventory).d.items.push(sword);
  ok(s.fey.mood(r) < was && /iron/.test(s.fey.greets(r)!) && !!s.fey.options(r)!.find((o) => o.id === 'fe:bargain')?.why, 'iron in the hand is taken ill');
  ok(banesOf(sword).includes('iron') && !banesOf(makeItem('sword', { stuff: 'bronze' })).includes('iron') && !banesOf(makeItem('staff')).includes('iron') && folkTarget(r, 'defend', s.people.opinions, s.game.time, false, false).weak!.includes('iron'), 'and is their bane; bronze and wood are not');
  const k = meet('knocker'), bread = give('bread');
  ok(/ore|gem/i.test(s.fey.choose(k, `fe:give:${bread.uid}`)), logText(s).slice(-1).toString() || 'ore for bread');
}

console.log('a bargain');
{
  s = await coldTown();
  s.player!.need(Skills).d.levels.herbalism = 40;
  const terms = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const r = meet(['dryad', 'faerie', 'nymph_water', 'nixie', 'satyr', 'nymph_oasis'][i % 6] as FeyKind, `b${i}`), said = s.fey.choose(r, 'fe:bargain');
    if (/undefined|NaN|[{}]/.test(said)) ok(false, said);
    for (const [a, x] of Object.entries(ASKS)) if (said.includes(x.ask.split('{')[0])) terms.add(a);
    if (i < 3) console.log(`     ${said}`);
    s.fey.choose(r, 'fe:no');
    s.people.drop(r);
  }
  ok(terms.size === 5, `all sorts of terms (${[...terms].join(', ')})`);
  const until = (gift: string, ask: string) => {
    for (let i = 0; i < 400; i++) {
      const r = meet(['dryad', 'faerie', 'satyr', 'nymph_wood'][i % 4] as FeyKind, `${gift}${ask}${i}`);
      const said = s.fey.choose(r, 'fe:bargain');
      if (said.toLowerCase().startsWith(GIFTS[gift as 'veil'].offer.toLowerCase()) && said.includes(ASKS[ask as 'tree'].ask.split('{')[0])) {
        s.fey.choose(r, 'fe:take');
        s.people.drop(r);
        return true;
      }
      s.fey.choose(r, 'fe:no');
      s.people.drop(r);
    }
    return false;
  };
  ok(until('veil', 'tree') && s.fey.has('veil') && s.fey.veil() < 1 && s.senses.presence().veil! < 1, 'the woods look the other way');
  const luck = s.player!.need(Traits).d.luckRest;
  s.fey.felled(FX, FY);
  ok(!s.fey.has('veil') && s.fey.d.deals[0].over === 'broken' && s.fey.d.seelie < -20 && s.player!.need(Traits).d.luckRest === luck - 10, `a tree felled: ${logText(s).split('\n').slice(-2).join(' ')}`);
  later(31);
  ok(s.player!.need(Traits).d.luckRest === luck && !s.fey.d.ill, 'the ill luck has its month');
  s.fey.d.seelie = 20;
  const sk = s.player!.need(Skills).d, sum = () => Object.values(sk.levels).reduce((t: number, n) => t + (n ?? 0), 0), knew = sum();
  ok(until('luck', 'memory') && s.player!.need(Traits).d.luckRest === luck + 12 && sum() < knew - 2.9, `luck, for a memory (${(knew - sum()).toFixed(1)} the less known)`);
  ok(until('bed', 'roof') || until('bed', 'tree'), 'the ground for a bed');
  later(367);
  const d = s.fey.d.deals[s.fey.d.deals.length - 1];
  ok(d.over === 'kept' && s.fey.has('bed'), 'kept for a year and a day, it is theirs for good');
  s.fey.breaks('roof');
  s.fey.breaks('tree');
  ok(s.fey.has('bed'), 'whatever is done after');
  const known = s.fey.known()[0];
  ok(!/undefined|NaN|[{}]/.test([known.word, known.who, ...known.lines].join()), `${known.word} ${known.lines.join(' ')}`);
  s.fey.d.deals.push({ id: 'w', who: 'x', name: 'x', court: 'seelie', gift: 'water', ask: 'name', since: 0, over: 'kept' });
  ok(s.body.foulWater(FX, FY) === null, 'and no water does harm');
}

console.log('struck, tricks and lights');
{
  s = await coldTown();
  const r = meet('nymph_wood');
  r.harmedBy = 'player';
  s.fey.turn();
  ok(!r.present && s.fey.d.seelie <= -40 && !meet('nymph_wood'), `gone at a blow, and not to be found again: ${logText(s).split('\n').slice(-1)}`);
  s.player!.need(Inventory).earn(400);
  let tricks = 0;
  for (let i = 0; i < 40; i++) {
    s.game.time += DAY;
    const n = logText(s).length;
    s.fey.slept();
    if (logText(s).length !== n) tricks++;
  }
  ok(tricks > 5 && tricks < 25, `${tricks} bad nights in forty`);
  s.fey.d.seelie = 60;
  tricks = 0;
  for (let i = 0; i < 60; i++) {
    s.game.time += DAY;
    const n = logText(s).length;
    s.fey.slept();
    if (logText(s).length !== n) tricks++;
  }
  ok(tricks > 1 && tricks < 20, `${tricks} things left by a friend's head in sixty`);
  fit();
  let good = 0, bad = 0;
  for (let i = 0; i < 20; i++) {
    const w = meet('will_o_wisp', `w${i}`), t = s.game.time, c = new Conversation(s, w);
    c.begin(0);
    c.ask('fe:follow');
    if (!c.over || s.game.time <= t) ok(false, 'followed');
    if (/purse/.test(c.lines[c.lines.length - 1].text)) good++;
    else bad++;
  }
  ok(good > 1 && bad > good, `lights followed: ${good} to something, ${bad} into the water`);
  s.fey.d.seelie = 0;
  let coins = 0;
  for (let i = 0; i < 8 && !coins; i++) {
    const p = meet('pixie', `p${i}`), had = s.player!.need(Inventory).money();
    s.fey.turn();
    if (s.player!.need(Inventory).money() < had) {
      coins = 1;
      const said = s.fey.choose(p, 'fe:back');
      ok(s.player!.need(Inventory).money() === had, said);
    }
    s.people.drop(p);
  }
  ok(!!coins, 'a pixie with a hand in the purse');
}

console.log('about in the country');
{
  s = await coldTown();
  s.justice.settlement = () => null as never;
  (s.fey as unknown as { land: () => string }).land = () => 'wood';
  const kinds = new Set<string>();
  let n = 0;
  for (let i = 0; i < 900; i++) {
    s.game.time += 4 * 3600;
    s.fey.turn();
    for (const r of [...s.people.everyone()].filter((x) => s.fey.isFey(x.p.id))) {
      n++;
      kinds.add(s.fey.kindOf(r.p.id));
      s.people.drop(r);
    }
  }
  ok(n > 15 && n < 160 && kinds.size >= 3, `in the woods, a hundred and fifty days: ${n} met (${[...kinds].join(', ')})`);
  const day = s.game.time - (s.game.time % DAY);
  s.game.time = day + 12 * 3600;
  s.below.roomsAbout = () => [{ place: 'g1', kind: 'grove', title: 'A grove', z: null, n: 1, x: FX - 3, y: FY - 3, w: 6, h: 6, name: 'The heart tree', notes: [] }];
  let there = 0;
  for (let i = 0; i < 40; i++) {
    s.game.time += DAY;
    s.fey.turn();
    const r = [...s.people.everyone()].find((x) => s.fey.kindOf(x.p.id) === 'dryad');
    if (r) {
      there++;
      s.people.drop(r);
    }
  }
  ok(there > 8 && there < 40, `at the heart tree at noon, ${there} days in forty`);
  for (const r of [...s.people.everyone()]) if (s.fey.isFey(r.p.id)) s.people.drop(r);
  s.game.time += DAY;
  s.o.settings.races = false;
  s.fey.turn();
  ok(![...s.people.everyone()].some((x) => s.fey.isFey(x.p.id)), 'and none in a world of humankind alone');
  s.o.settings.races = true;
}

console.log('kept');
{
  s.fey.d.deals.push({ id: 'k', who: 'fey:brownie:x', name: 'Rowan', court: 'seelie', gift: 'weeds', ask: 'thanks', since: s.game.time, until: s.game.time + 9 * DAY });
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  const again = await coldTown(save);
  ok(again.fey.d.deals.length === s.fey.d.deals.length && again.fey.has('weeds'), 'saved, and as it was');
  const t = s.testing.groups().find((g) => g.name === 'The fey')!;
  ok(t.trials.length > 15 && /beside you/.test(s.testing.run('fey:satyr')), 'and all of it in the window for trying things out');
}
finish('The fey');
