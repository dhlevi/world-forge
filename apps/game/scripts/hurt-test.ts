/**
 * What people make of a wanderer who is hurt (game/town/concern.ts): passing remarks from those who see it, by who they are, and not
 * the same one over and over; and what is said first when one of them is spoken to, with where to have it seen to.
 */
import { Health } from '../src/actors/health';
import { hurtLooks } from '../src/game/town/concern';
import { Conversation } from '../src/game/town/conversation';
import { finish, flatSession, FX, FY, ok, person, townAt } from './harness';

const s = await flatSession({ at: [FX, FY], sites: [townAt(FX, FY)], people: [
  person('Ida', 'weaver', [FX, FY - 3]), person('Bo', 'surgeon', [FX + 1, FY + 4]), person('Gil', 'town guard', [FX - 3, FY]), person('Pip', 'child', [FX - 2, FY + 2], { age: 8 }), person('Far', 'weaver', [FX, FY - 14]),
] }), g = s.game, h = s.player!.get(Health)!;
const at = (n: string) => [...s.people.all()].find((r) => r.p.id === n)!;
s.needs()!.onMessage = () => false;
let said: string[] = [];
s.people.onBubble = (r, t) => void said.push(`${r.p.id}: ${t}`);

s.concern.run();
ok(hurtLooks(h) === 0 && !said.length && s.concern.line(at('Ida')) === null, 'nothing is said to one who is whole');
h.hurt({ part: 'arm.l', kind: 'cut', sev: 11 } as never);
const w = h.d.wounds[0];
ok(!!w && hurtLooks(h) >= 1, `a bad cut shows (${Math.round(h.bleeding())} ml an hour)`);
const lines = ['Ida', 'Bo', 'Gil', 'Pip'].map((n) => s.concern.line(at(n), 2)!);
ok(new Set(lines).size === 4 && lines.every(Boolean), `each their own way: ${lines.join(' / ')}`);
s.people.opinions.add('Ida', 'Ida Holt', 'robbed me', -30, g.time);
ok(s.concern.line(at('Ida'), 2) !== lines[0], `and one who hates them: ${s.concern.line(at('Ida'), 2)}`);
said = [];
for (let i = 0; i < 40; i++) {
  g.time += 60;
  s.concern.run();
}
ok(said.length === 4 && new Set(said.map((x) => x.split(':')[0])).size === 4 && !said.some((x) => x.startsWith('Far')), `those near speak of it once each, and one far off does not (${said.join(' | ')})`);
g.time += 5 * 3600;
s.concern.run();
ok(said.length === 5, 'and again, hours after');
{
  const c = new Conversation(s, at('Gil'));
  s.people.opinions.add('Gil', 'Gil Holt', 'helped me', 20, g.time);
  c.begin(1);
  ok(c.lines.some((l) => /trouble I should know|Who did that|Hold up|need a surgeon/.test(l.text)), `spoken to, it is what they speak of first: ${c.lines.map((l) => l.text).join(' ')}`);
}
h.d.wounds = [];
h.d.blood = 0.7 * h.d.blood;
ok(hurtLooks(h) === 2, 'white from loss of blood is plain to see, the bleeding stopped');
finish('hurt');
