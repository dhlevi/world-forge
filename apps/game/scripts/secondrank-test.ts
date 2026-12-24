/**
 * The spells of the second rank (docs/design/magic.md, Stage M13): every one sound; a silence over a
 * place and on a person; Shimmer; Dust Devil without walls; a foe lifted; Short Step; Madness and
 * Hold the Crowd; Searing Metal; Heighten; Enlarge and Reduce; Winged Messenger answering a love who
 * waits; and the tome.
 */
import '../src/actors/cast';
import { History, Magic, Skills, Traits, type SpellData } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { healthOf } from '../src/world/folk-fight';
import { makeItem } from '../src/actors/items/item';
import { tieKey } from '../src/actors/creation/hooks';
import type { Tie } from '../src/actors/components/history';
import { FIRST_RANK, SECOND_RANK, TOME, primerBook } from '../src/rules/cantrips';
import { spellFault } from '../src/rules/magic';
import { describeText } from '../src/rules/spell-words';
import type { PlaySession } from '../src/game/session';
import type { Resident } from '../src/world/population';
import { FX, FY, finish, flatSession, logText, ok, person } from './harness';

const [X, Y] = [FX + 20, FY];
const C = (name: string): SpellData => ({ ...[...SECOND_RANK, ...FIRST_RANK].find((c) => c.name === name)! });
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const dice = (s: PlaySession, v: number) => ((s.game.dice as unknown as { random: () => number }).random = () => v);

async function play(): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], people: [person('Bo', 'farmer', [X + 5, Y]), person('Ida', 'weaver', [X + 6, Y + 1]), person('Gar', 'guard', [X - 5, Y])] });
  s.magic.ensure();
  s.game.ambient = { light: 1, range: 30 };
  s.game.refresh();
  dice(s, 0.5);
  return s;
}
function castAt(s: PlaySession, sp: SpellData, t: Parameters<PlaySession['magic']['reach']>[1], at: [number, number]): string {
  const r = s.magic.reach(sp, t);
  return s.magic.apply(sp, sp.power, r.struck, r.tiles, at, 'success');
}
const at = (s: PlaySession, id: string) => ({ kind: 'foe' as const, f: { kind: 'person' as const, r: byId(s, id) } });
/** Sets a person back at a tile, at their ease (people go about their day between the steps). */
const here = (s: PlaySession, id: string, x: number, y: number) => {
  const r = byId(s, id);
  s.people.place(r, { x, y, z: null });
  r.path = null;
};
const pass = (s: PlaySession, seconds: number, step = 3) => {
  for (let t = 0; t < seconds; t += step) {
    s.game.time += step;
    s.magic.tick(s.game.time, step);
  }
};

console.log('the twenty-six');
{
  ok(SECOND_RANK.length === 26 && SECOND_RANK.every((c) => !spellFault(c)), 'twenty-six spells of the second rank, every one sound');
  ok(SECOND_RANK.every((c) => !/nothing of this kind|nothing the world yet|Bends water|sleep for|Raises a wall/.test(describeText(c))), 'each told as doing what it does');
  const t = primerBook(undefined, 'tome');
  ok(t.name === TOME && t.spells?.length === 26, 'the adept\'s tome: a spell book of the twenty-six');
}

console.log('silence, blur, dust, a lift, a misty step');
{
  const s = await play();
  const bo = byId(s, 'Bo');
  castAt(s, C('Silence'), { kind: 'tile', x: X + 5, y: Y }, [X + 5, Y]);
  ok(s.magic.fx.hushedAt(bo.x, bo.y), 'Silence: a silence lies over the place');
  pass(s, 3);
  ok((bo.hushed ?? 0) > s.game.time, 'Bo, in it, makes no sound');
  s.justice.callWatch(bo, 3, 0);
  ok(![...s.people.all()].some((w) => w.p.id === 'Gar' && w.fight?.foe === 'player'), 'and no cry for the watch carries out of it');
  s.game.px = X + 5;
  s.game.py = Y + 1;
  const mg = s.magic.magic()!;
  mg.learn('elements', 'sound');
  mg.learn('effects', 'harm');
  mg.learn('emits', 'ball');
  s.player!.need(Skills).d.levels['spell.evocation'] = 100;
  ok(/silence/.test(s.magic.plan(C('Breaking Note')).why ?? ''), `within it, no spoken spell can be cast (${s.magic.plan(C('Breaking Note')).why})`);
  s.game.px = X;
  s.game.py = Y;
  castAt(s, { ...C('Silence'), emit: 'target' }, at(s, 'Ida'), [X + 6, Y + 1]);
  ok((byId(s, 'Ida').hushed ?? 0) > s.game.time + 30, 'on a person, their voice is taken');
  castAt(s, C('Shimmer'), { kind: 'self' }, [X, Y]);
  ok(!!s.player!.need(Magic).has('blur', s.game.time) && !s.player!.need(Magic).has('silence', s.game.time), 'Shimmer: the caster blurs, and does not sleep');
  castAt(s, C('Dust Devil'), { kind: 'tile', x: X - 2, y: Y + 4 }, [X - 2, Y + 4]);
  ok(!s.magic.made.some((m) => m.zone === undefined && !m.dance && s.game.map.objectAt(m.x, m.y, null) === m.obj && /wall/.test(String(m.obj))), 'Dust Devil: no walls raised');
  here(s, 'Ida', X + 6, Y + 1);
  castAt(s, C('Levitate'), at(s, 'Ida'), [X + 6, Y + 1]);
  ok(!!byId(s, 'Ida').spellbound && byId(s, 'Ida').spellbound!.until > s.game.time + 60, 'Levitate on another: lifted helpless for its time');
  castAt(s, C('Short Step'), { kind: 'tile', x: X + 2, y: Y - 3 }, [X + 2, Y - 3]);
  ok(s.game.px === X + 2 && s.game.py === Y - 3 && s.magic.made.some((m) => m.zone?.id === 'fog' && m.x === X && m.y === Y), 'Short Step: a step through the mist, and fog where you stood');
  s.dispose();
}

console.log('madness, enthralment, heat metal');
{
  const s = await play();
  const bo = byId(s, 'Bo');
  castAt(s, C('Madness'), at(s, 'Bo'), [bo.x, bo.y]);
  ok(bo.fight?.foe === 'Ida' && byId(s, 'Ida').fight?.foe === 'Bo', 'Madness: Bo turns on Ida, the nearest');
  s.people.release(bo);
  s.people.release(byId(s, 'Ida'));
  castAt(s, { ...C('Hold the Crowd'), emit: 'target' }, at(s, 'Bo'), [bo.x, bo.y]);
  ok(!!bo.spellbound && !bo.fight && !s.justice.seers(X, Y, null).includes(bo), 'Hold the Crowd: Bo stands rapt, and sees nothing done near');
  // Searing Metal: a guard's armour burns; a farmer has none.
  const gar = byId(s, 'Gar'), hG = healthOf(gar, s.game.time);
  const w0 = hG.d.wounds.length;
  castAt(s, C('Searing Metal'), at(s, 'Gar'), [gar.x, gar.y]);
  pass(s, 12);
  ok(hG.d.wounds.length > w0, 'Searing Metal: the guard\'s armour burns him');
  const bi = bo.actor.get(Inventory);
  if (bi) bi.d.items = [];
  ok(/no metal/.test(castAt(s, C('Searing Metal'), at(s, 'Bo'), [bo.x, bo.y])), 'one with no metal on them is untouched');
  s.dispose();
}

console.log('enhance, enlarge, reduce');
{
  const s = await play();
  const t = s.player!.need(Traits);
  const str = t.get('strength'), agi = t.get('agility');
  castAt(s, C('Heighten'), { kind: 'self' }, [X, Y]);
  ok(t.get('strength') === Math.min(20, str + 3), 'Heighten: strength the higher by the power');
  castAt(s, C('Grow'), { kind: 'self' }, [X, Y]);
  ok(t.get('strength') === Math.min(20, str + 3 + 3) && t.get('agility') === Math.max(1, agi - 2), 'Enlarge on yourself: stronger, clumsier');
  pass(s, 3700, 60);
  ok(t.get('strength') === str && t.get('agility') === agi, 'until both run out');
  const bo = byId(s, 'Bo');
  here(s, 'Bo', X + 1, Y);
  const dodge = s.fights.targetOf({ kind: 'person', r: bo }).fight.dodge;
  dice(s, 0.99);
  castAt(s, C('Shrink'), at(s, 'Bo'), [bo.x, bo.y]);
  ok(s.magic.fx.sizeOf('person', 'Bo') < 1 && s.fights.targetOf({ kind: 'person', r: bo }).fight.dodge > dodge, 'Reduce on Bo: small, and harder to strike');
  s.dispose();
}

console.log('a message');
{
  const s = await play();
  const tie: Tie = { kind: 'friend', name: 'Mira Holt', text: 'Mira Holt, whom you love.', alive: true, who: { female: true, age: 25, skin: '#e0b090', hair: '#503020', hairStyle: 'long', beard: 'none', type: 'mesomorph', cloth: '#607050' } };
  s.player!.need(History).d.ties.push(tie);
  const [lon, lat] = s.travel.party();
  const key = tieKey(tie);
  s.life.people.set(key, { key, name: 'Mira Holt', given: 'Mira', trade: 'weaver', siteId: 'c2', siteName: 'Brack', household: 'the Holts', lon: lon + 0.6, lat });
  const quest = s.quests.fromObligation({ id: `ob:${key}`, template: 'tpl_love_waits', party: s.life.role(tie)!, amount: 0, what: 'word for a love', words: { town: 'Brack', why: '' } });
  ok(!!quest && quest.state === 'active', 'a love waits for word (a quest)');
  ok(/no beast near/.test(castAt(s, C('Winged Messenger'), { kind: 'tie', key }, [X, Y])), 'no beast near: no message');
  castAt(s, C('Call a Familiar'), { kind: 'self' }, [X, Y]);
  const fam = s.servants.list.find((r) => r.kind === 'familiar')!;
  s.magic.cantrips.to = key;
  const said = castAt(s, C('Winged Messenger'), { kind: 'tie', key }, [X, Y]);
  ok(/towards Brack/.test(said) && s.magic.cantrips.messages.length === 1 && fam.away !== undefined, `Winged Messenger: the familiar is off with word for Mira (${said.replace(/^.*: /, '')})`);
  const s2 = await flatSession({ at: [X, Y], save: s.snapshot() });
  ok(s2.magic.cantrips.messages.length === 1, 'saved, the message on its way');
  s2.dispose();
  const was = s.people.opinions.of(key, s.game.time);
  pass(s, 86400, 600);
  ok(!s.magic.cantrips.messages.length && /Word from you reaches Mira Holt in Brack/.test(logText(s)) && s.people.opinions.of(key, s.game.time) > was, 'it comes: Mira has word, and thinks the warmer of you');
  ok(quest!.state !== 'active', `the quest that waited on word is answered (${quest!.state})`);
  pass(s, 86400, 600);
  s.servants.tick(s.game.time);
  ok(fam.away === undefined, 'and the familiar comes back');
  s.dispose();
}

console.log('found');
{
  const s = await play();
  let found = false;
  for (let i = 0; i < 120 && !found; i++) {
    const book = makeItem('spell_book');
    s.magic.fill(book);
    found = book.name === TOME && book.spells?.length === 26;
  }
  ok(found, 'one spell book found in some is the tome');
  void Inventory;
  s.dispose();
}

finish('secondrank');
