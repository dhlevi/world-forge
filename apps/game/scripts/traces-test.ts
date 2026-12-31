/** What events leave, and those who come for the way one lives (docs/design/quests.md, What is left; game/events/traces.ts, livings.ts). */
import { Skills } from '../src/actors/components/index';
import { SKILLS } from '../src/actors/data/skills';
import { ITEM } from '../src/actors/items/defs';
import { Inventory } from '../src/actors/items/inventory';
import { itemValue, makeItem, type Item } from '../src/actors/items/item';
import { objectId } from '@worldforge/core/local/tiles';
import { checkSave } from '../src/game/migrate';
import type { EventData, EventKind } from '../src/game/events';
import type { PlaySession } from '../src/game/session';
import { BROUGHT, CALLS, LIVINGS, livingOf, type Living } from '../src/rules/livings';
import { FINDS, TRACES, type TraceKind } from '../src/rules/traces';
import { coldTown } from './cold-town';
import { finish, FX, FY, logText, ok } from './harness';

const DAY = 86400;
let s: PlaySession = await coldTown();
const fresh = async () => {
  s = await coldTown();
  s.field.stepMs = 0;
  s.field.workMs = 0;
  s.game.time = Math.floor(s.game.time / DAY) * DAY + 10 * 3600;
  s.cast.setClock(s.game.time);
  s.health()?.setNow(s.game.time);
  s.advance(1);
  s.advance(1);
};
const inv = () => s.player!.need(Inventory);
const give = (it: Item): Item => {
  it.loc = { at: 'bag' } as never;
  inv().d.items.push(it);
  return it;
};
const last = (n = 260) => logText(s).slice(-n);
const begin = async (k: EventKind, where: 'road' | 'town' | 'wilds' = 'road'): Promise<EventData | null> => ((await s.events.begin(k, where)) ? s.events.list[s.events.list.length - 1] : null);
/** One who comes, brought beside the wanderer. */
const near = (e: EventData) => {
  const r = s.events.resident(e.people[0].p.id)!;
  s.people.setNear(r, s.game, { x: s.game.px, y: s.game.py, z: null }, 1, 1.5, () => s.game.dice.random());
  s.events.run();
  return r;
};
const skill = (id: string, n: number) => void (s.player!.need(Skills).d.levels[id] = n);
const practise = (id: string, xp: number) => {
  (s.player!.need(Skills).d.today ??= {})[id] = { day: Math.floor(s.game.time / DAY), xp };
  s.living.tick(s.game.time);
};

console.log('what they are');
{
  const objects = Object.values(TRACES).flatMap((t) => t.set.map((x) => x[2])).filter((n) => !objectId(n)), items = Object.values(FINDS).flat().map((f) => f[0]).filter((i) => !ITEM.has(i));
  ok(!objects.length && !items.length, `of things there are${objects.length + items.length ? ` (${[...objects, ...items].join(', ')})` : ''}`);
  ok(Object.keys(BROUGHT).every((k) => livingOf(k) === 'craft' && SKILLS.some((x) => x.id === k)) && SKILLS.filter((x) => livingOf(x.id) === 'craft').every((x) => BROUGHT[x.id]), 'every craft has something brought to it');
  ok(SKILLS.filter((x) => (Object.keys(LIVINGS) as Living[]).filter((k) => LIVINGS[k].skills.test(x.id)).length > 1).length === 0, 'and no skill is of two ways of life');
}

console.log('a cart by the way');
{
  await fresh();
  const e = (await begin('cart'))!, t = s.traces.list[0];
  ok(!!e && !!t?.held && !!t.at && t.was!.length > 1 && !s.traces.marks().length, 'there, with its carter, and no mark of it yet');
  ok(!s.traces.actions(t.at!.x, t.at!.y).length, 'and not anybody\'s');
  s.events.end(e);
  ok(!t.held && s.traces.marks()[0]?.icon === 'cart', `${s.traces.marks()[0]?.name}: ${s.traces.marks()[0]?.note}`);
  s.game.px = t.at!.x + 1;
  s.game.py = t.at!.y + 2;
  const acts = s.traces.actions(t.at!.x, t.at!.y);
  ok(acts.length === 3, acts.map((a) => a.label).join(' / '));
  await s.traces.act('trace:search', t.at!.x, t.at!.y);
  ok(!!t.done && !!s.traces.actions(t.at!.x, t.at!.y)[0].why, last(120));
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  ok((await coldTown(save)).traces.marks().length === 1, 'saved');
  skill('carpentry', 95);
  for (let i = 0; i < 5 && s.traces.list.length; i++) await s.traces.act('trace:mend', t.at!.x, t.at!.y);
  ok(!s.traces.list.length && s.game.map.objectAt(t.at!.x, t.at!.y, null) === 0, last(200));
  // Mended while its carter is there, it goes with them.
  await fresh();
  skill('carpentry', 95);
  const f = (await begin('cart'))!;
  for (let i = 0; i < 6 && !f.mended; i++) {
    f.done = undefined;
    s.events.choose(`ev:${f.id}:help`);
  }
  s.events.end(f);
  ok(!s.traces.list.length, 'helped, there is nothing left of it');
}

console.log('the rest of them');
{
  for (const k of Object.keys(TRACES) as TraceKind[]) {
    await fresh();
    const t = s.traces.leave(k, { x: FX - 8, y: FY }, { who: 'Arn' });
    s.game.refresh();
    s.traces.turn();
    if (!t.at || !t.was?.length || !t.known) ok(false, `${k}: not laid, or not seen`);
    const words = [s.traces.marks()[0].note, last(200)];
    s.game.px = t.at!.x;
    s.game.py = t.at!.y + 3;
    const a = s.traces.actions(t.at!.x, t.at!.y);
    for (const o of a) {
      t.done = false;
      if (s.traces.list.includes(t)) await s.traces.act(o.id, t.at!.x, t.at!.y);
      words.push(last(160));
    }
    t.t -= 2 * DAY;
    if (s.traces.list.includes(t)) words.push(...s.traces.news());
    ok(a.length > 0 && !/undefined|NaN|[{}]/.test(words.join()), `${k}: ${words[0]}; ${a.map((o) => o.label).join(' / ')}`);
    if (s.traces.list.includes(t)) {
      t.t -= TRACES[k].days * DAY;
      s.traces.tick();
    }
    if (s.traces.list.includes(t) || s.game.map.objectAt(t.was![0][0], t.was![0][1], null) !== t.was![0][2]) ok(false, `${k}: still there`);
  }
  ok(true, 'and in the end each is gone, and the ground as it was');
  let graves = 0;
  for (let i = 0; i < 12; i++) {
    await fresh();
    s.game.time += i * 977;
    const e = await begin('wounded');
    if (e) s.events.end(e);
    graves += s.traces.list.filter((t) => t.kind === 'grave').length;
  }
  ok(graves > 1 && graves < 12, `left lying, ${graves} in twelve die of it`);
  await fresh();
  const w = (await begin('wolfboy'))!;
  s.events.end(w);
  ok(s.traces.list[0]?.kind === 'fold' && !s.traces.marks().length, 'a flock nobody went to, and nobody has seen yet');
  s.traces.passed();
  ok(s.traces.marks().length === 1 && /You pass/.test(last()), last(90));
  await fresh();
  const f = (await begin('fire', 'town'))!;
  s.events.end(f);
  ok(s.traces.list[0]?.kind === 'burnt', s.traces.marks()[0]?.note ?? 'nothing');
}

console.log('how they live');
{
  await fresh();
  ok(s.living.heed('wolfboy') === 1 && !s.living.by().length && !s.living.calls('road').length, 'nothing made of a newcomer');
  practise('tracking', 4);
  practise('trapping', 3);
  practise('trading', 1);
  ok(s.living.by().join() === 'wild' && s.living.heed('wolfboy') > 2 && s.living.most('wild') === 'tracking', `by the wild (${(s.living.share('wild') * 100).toFixed(0)}%): a beast at a flock ${s.living.heed('wolfboy').toFixed(1)} times as likely`);
  ok(!s.living.calls('road').length, 'and no furrier comes to one with no furs');
  give(makeItem('hide', { qty: 2 }));
  ok(s.living.calls('road')[0]?.[0] === 'furrier' && s.events.candidates('road').some(([k]) => k === 'furrier'), 'and one to one with some');
  s.game.time += 20 * DAY;
  s.living.tick(s.game.time);
  practise('smithing', 5);
  ok(s.living.by()[0] === 'craft', 'three weeks on, at an anvil, they live by that');
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  ok((await coldTown(save)).living.by()[0] === 'craft', 'saved');
}

console.log('those who come');
{
  const lives: Record<Living, string> = { trade: 'trading', craft: 'smithing', land: 'agriculture', wild: 'tracking', arms: 'longblades', shadows: 'sneak', healing: 'medicine', magic: 'spell.evocation' };
  for (const k of Object.keys(lives) as Living[]) {
    await fresh();
    skill(lives[k], 80);
    practise(lives[k], 6);
    give(makeItem('fur', { qty: 2 }));
    give(makeItem('gem'));
    inv().earn(60);
    const kind = CALLS[k].kind, e = await begin(kind, CALLS[k].where[0]);
    if (!e) {
      ok(false, `${kind}: nobody came`);
      continue;
    }
    const r = near(e), said = last(300), o = s.events.optionsFor(r.p.id), had = inv().money(), worth = inv().d.items.reduce((n, i) => n + itemValue(i) * i.qty, 0);
    ok(e.done === 'asked' && o.length > 0 && !o[0].why, `${kind}: ${said.slice(said.lastIndexOf('"', said.length - 40))}`);
    const pick = kind === 'challenger' ? o[1] : o[0], came = s.events.choose(pick.id);
    ok(!!came && !/undefined|NaN|[{}]/.test(came + pick.label) && e.done === 'helped', `${pick.label}: ${came}`);
    if (kind === 'factor' || kind === 'furrier') ok(inv().money() > had && inv().d.items.reduce((n, i) => n + itemValue(i) * i.qty, 0) < worth, 'and it is sold');
  }
  await fresh();
  practise('longblades', 6);
  const e = (await begin('challenger'))!, r = near(e);
  s.events.choose(`ev:${e.id}:fight`);
  ok(r.fight?.foe === 'player' && r.fight.intent === 'brawl', 'fists, if it comes to it');
  r.fight = null;
  r.plight = 'yielded';
  s.events.run();
  ok(e.state === 'done' && /beaming/.test(last()), last(120));
  ok(s.testing.groups().some((g) => /leave/.test(g.name)) && /few paces/.test(s.testing.run('left:burnt')), 'and all of it in the window for trying things out');
}
finish('What is left, and who comes');
