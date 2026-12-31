/**
 * Talk with more in it (backlog N56; game/town/topics.ts, world/talk-lines.ts): what people know of by trade and standing, told from
 * the world's own lore and the place's own law, and added to the wanderer's knowledge; lines that are not said over and over; and the
 * busy, who will not stop.
 * npx tsx apps/game/scripts/topics-test.ts (exits non-zero on a failure).
 */
import { generateWorld } from '@worldforge/core/gen/world';
import { GOODS } from '../src/actors/data/goods';
import { Skills } from '../src/actors/components';
import { Conversation } from '../src/game/town/conversation';
import { knowing, KNOWS_LITTLE, TOPICS, type TopicId } from '../src/game/town/topics';
import type { PlaySession } from '../src/game/session';
import { loreDoc } from '../src/worker/lore';
import type { MarketNode, PlacedPerson, RealmsInfo } from '../src/worker/protocol';
import type { Resident } from '../src/world/population';
import { greeting, lineOf } from '../src/world/talk';
import * as LINES from '../src/world/talk-lines';
import { finish, flatSession, FX, FY, ok, person, townAt } from './harness';

const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 384 } as never, () => {});
const units = (w as unknown as { politics: { units: { id: number; name: string; parent: number; people: number }[] } }).politics.units;
const realm = units.filter((u) => u.parent < 0).sort((a, b) => b.people - a.people)[0];
const seat = (w as unknown as { settlements: { lon: number; lat: number; tier: string }[] }).settlements.find((x) => x.tier === 'city')!;

const who = (id: string, trade: string, dx: number, o: Partial<PlacedPerson> = {}) => person(id, trade, [FX + dx, FY], { traits: ['Gregarious'], ...o });
async function town(people: PlacedPerson[]): Promise<PlaySession> {
  const s = await flatSession({ people, sites: [townAt(FX, FY)], world: { requestLore: async (kind, of) => loreDoc(w, kind, of, { lon: seat.lon, lat: seat.lat }) } });
  const [lon, lat] = s.travel.party();
  const node = (id: string, name: string, x: number, f: number[]) => ({ id, name, tier: 'town', pop: 8000, lon: x, lat, realm: 0, cond: 60, f, food: 1, nb: [] });
  s.markets.setMarkets([node('c1', 'Onson', lon, GOODS.map((_, i) => (i === 0 ? 0.5 : i === 1 ? 1.8 : 1))), node('c2', 'Ashby', lon + 0.2, GOODS.map((_, i) => (i === 0 ? 1.9 : 1)))] as unknown as MarketNode[]);
  s.realms.setRealms({ year: 1200, realms: [{ id: 0, name: realm.name, lon, lat, people: 1e6, wealth: 1, clim: { warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }, nb: [], rel: {}, claims: [], coin: 'crowns' }], wars: [] } as unknown as RealmsInfo);
  (s.regions as unknown as { here: () => unknown }).here = () => ({ id: 'r1', name: 'the Vale' });
  s.player!.need(Skills).tongues = 100;
  return s;
}
const res = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const soon = () => new Promise((r) => setTimeout(r, 15));
const last = (c: Conversation) => c.lines[c.lines.length - 1].text;
const talk = async (s: PlaySession, id: string) => {
  const c = new Conversation(s, res(s, id));
  c.begin(0);
  await soon();
  return c;
};

console.log('who knows what');
{
  const p = (trade: string, o = {}) => ({ id: `x-${trade}`, trade, means: 'middling', age: 35, traits: [], ...o }) as unknown as PlacedPerson;
  const k = (t: string, id: TopicId, o = {}) => knowing(p(t, o), id);
  ok(k('hunter', 'beasts') > 40 && k('hunter', 'law') < k('notary', 'law') && k('herbalist', 'plants') > k('weaver', 'plants') + 30, `a hunter knows beasts (${k('hunter', 'beasts')}), a notary law (${k('notary', 'law')}), a herbalist plants (${k('herbalist', 'plants')}; a weaver ${k('weaver', 'plants')})`);
  ok(k('merchant', 'prices') > 40 && k('merchant', 'law') > k('labourer', 'law') + 10, 'a merchant knows the markets, and more of the law than a labourer');
  ok(k('labourer', 'realm', { means: 'rich' }) > k('labourer', 'realm', { means: 'destitute' }) + 10, 'the rich hear more of kings than the poor');
  ok(k('labourer', 'beasts', { age: 8 }) < KNOWS_LITTLE, 'a child knows little of anything');
}

console.log('asked');
{
  const s = await town([who('Hal', 'hunter', 1), who('Wyn', 'weaver', 2), who('Nor', 'notary', 3), who('Mer', 'merchant', -1), who('Sch', 'scholar', -2, { traits: ['Scholarly', 'Gregarious'] }), who('Her', 'herbalist', -3)]);
  const sk = s.player!.need(Skills), nature = () => sk.d.knowledge['nature:the Vale']?.level ?? 0;
  const hal = await talk(s, 'Hal');
  ok(TOPICS.every((t) => t.id === 'faith' || hal.options().some((o) => o.id === `about:${t.id}` && o.group === 'about')), 'every topic can be asked of (the gods, of those whose faith is known)');
  hal.ask('about:beasts');
  const one = last(hal);
  ok(one.length > 40 && !/seen (often|sometimes)|undefined|Marks:/.test(one), `the hunter tells of a beast: ${one}`);
  ok(nature() > 0, `and the wanderer knows more of the country's nature (${nature()})`);
  const heard = new Set(hal.lines.map((l) => l.text));
  for (let i = 0; i < 5; i++) hal.ask('about:beasts');
  const said = hal.lines.filter((l) => l.who === 'them').map((l) => l.text);
  ok(new Set(said).size >= said.length - 1 && heard.size > 1, `asked again, another each time (${said.length} lines, ${new Set(said).size} of them different)`);
  for (let i = 0; i < 80; i++) hal.ask('about:beasts');
  ok(nature() <= knowing(res(s, 'Hal').p, 'beasts') && /all I know|emptied|the end of it/.test(last(hal)), `until he has no more; the wanderer never knows more than he does by it (${nature()})`);

  const wyn = await talk(s, 'Wyn');
  const before = nature();
  wyn.ask('about:plants');
  ok(/herbalist/.test(last(wyn)) && nature() === before, `the weaver does not know, and says who would: ${last(wyn)}`);
  const her = await talk(s, 'Her');
  her.ask('about:plants');
  ok(!/herbalist/.test(last(her)), `the herbalist does: ${her.lines.filter((l) => l.who === 'them').at(-1)!.text}`);

  const nor = await talk(s, 'Nor');
  for (let i = 0; i < 16; i++) nor.ask('about:law');
  const law = nor.lines.filter((l) => l.who === 'them').map((l) => l.text).join(' ');
  ok(/brand you/.test(law) && /assault|Raise your hand/.test(law) && /[Pp]oison/.test(law) && /magic|forbidden/.test(law), `the notary tells the law as it is kept here: ${law.slice(0, 420)}`);
  ok((sk.d.knowledge[`law:${realm.name}`]?.level ?? 0) > 3, 'and it is learnt');

  s.people.opinions.add('Mer', 'Mer Holt', 'a kindness', 45, s.now(), 30);
  const mer = await talk(s, 'Mer');
  mer.ask('about:prices');
  mer.ask('about:prices');
  const market = mer.lines.filter((l) => l.who === 'them').map((l) => l.text).join(' ');
  ok(/cheap/.test(market) && /Ashby/.test(market), `a merchant well disposed tells of this market and the next: ${market.slice(0, 420)}`);

  const sch = await talk(s, 'Sch');
  sch.ask('about:past');
  sch.ask('about:realm');
  const past = sch.lines.filter((l) => l.who === 'them').map((l) => l.text);
  ok(past.length >= 3 && !past.some((l) => /undefined|\bnull\b| An independent/.test(l)), `a scholar tells of the past, and the realm: ${past.slice(-2).join(' / ')}`);
  // Kept in a save.
  ok(s.topics.export().length > 20, `what has been told is kept (${s.topics.export().length})`);
}

console.log('not the same over and over');
{
  const r = (id: string, trade: string, traits: string[] = []) => ({ p: { ...who(id, trade, 1), traits }, where: 'work', stop: { from: 0, to: 24, act: 'work', place: 'work', at: null } }) as unknown as Resident;
  const smith = r('Tam', 'smith');
  const day = Array.from({ length: 12 }, (_, i) => lineOf(smith, 5, i, false, 'autumn'));
  ok(day.every((l, i) => !i || l !== day[i - 1]) && new Set(day).size >= 10, `a smith asked twelve times in a day says ${new Set(day).size} different things`);
  const street = Array.from({ length: 40 }, (_, i) => greeting(r(`P${i}`, 'weaver', [['Gregarious'], ['Wrathful'], ['Pious'], []][i % 4]), 0, false, 10, 'Wen', 5, 0));
  ok(new Set(street).size >= 12, `forty strangers have ${new Set(street).size} greetings among them`);
  const all: string[] = [];
  const walk = (x: unknown): void => {
    if (typeof x === 'string') all.push(x);
    else if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object' && !(x instanceof RegExp)) Object.values(x).forEach(walk);
  };
  walk({ ...LINES });
  ok(all.length > 300 && new Set(all).size > all.length * 0.95, `${all.length} lines in all`);
  const bad = all.filter((l) => /n't|'re\b|'ll\b|'ve\b|'m\b|—| {2}/.test(l) || (!/[.?!]$/.test(l) && l.includes(' ')));
  ok(!bad.length, `in plain words, without contractions, each ended (${bad.slice(0, 3).join(' / ')})`);
}

console.log('too busy to stop');
{
  const many = Array.from({ length: 60 }, (_, i) => person(`B${i}`, 'mason', [FX + (i % 12) - 6, FY + 2 + Math.floor(i / 12)], { traits: i % 2 ? ['Diligent'] : [] }));
  const s = await town(many);
  const busy = many.filter((p) => {
    const c = new Conversation(s, res(s, p.id));
    c.begin(0);
    return c.options().some((o) => o.id === 'self' && o.why === 'They are too busy to stop.');
  });
  ok(busy.length >= 6 && busy.length <= 28, `${busy.length} of sixty masons at work have no time to stop`);
  const id = busy[0].id, sk = s.player!.need(Skills);
  sk.d.levels.persuasion = 95;
  let c = new Conversation(s, res(s, id));
  c.begin(0);
  const words = c.lines.map((l) => l.text).join(' ');
  for (let i = 0; i < 8 && c.options().find((o) => o.id === 'self')?.why; i++) {
    c = new Conversation(s, res(s, id));
    s.game.time += 1;
    c.begin(0);
    if (c.options().find((o) => o.id === 'persuade')?.why) s.people.opinions.import({});
    c.ask('persuade');
  }
  ok(!c.options().find((o) => o.id === 'self')?.why, `held by persuasion, they stop after all (${words})`);
  s.people.opinions.add(id, id, 'a kindness', 30, s.now(), 30);
  c = new Conversation(s, res(s, id));
  c.begin(0);
  ok(!c.options().find((o) => o.id === 'self')?.why, 'and for one they like, they have the time');
}
finish('topics');
