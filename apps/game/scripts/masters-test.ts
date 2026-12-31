/**
 * Those behind the cataclysms (docs/design/great-foes.md; rules/cataclysm-masters.ts, game/story/masters.ts): the king of the dead in his court, his
 * lamp and his death; the voice of the sleeper; their service, its work and its gifts; what the blight and the sleeper do; the towns that fall;
 * and the window for trying things out (game/testing.ts).
 */
import { Traits } from '../src/actors/components/index';
import { Needs } from '../src/actors/needs';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import { checkTemplates } from '../src/game/quests/templates';
import type { Cataclysm } from '../src/game/story/cataclysm';
import { FALLS } from '../src/rules/cataclysm';
import type { CataclysmKind } from '../src/rules/cataclysm-kinds';
import { MASTER_WORK, MASTERS } from '../src/rules/cataclysm-masters';
import { callName } from '../src/world/folk-fight';
import { coldTown } from './cold-town';
import { G, O } from '@worldforge/core/local/tiles';
import { finish, FX, FY, logText, ok } from './harness';

const DAY = 86400;
let s: PlaySession = await coldTown();
const fit = () => {
  Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: 2000, fatigue: 0, debt: 0 });
  s.health()?.setNow(s.game.time);
  s.cast.setClock(s.game.time);
};
const res = (n: string) => [...s.people.everyone()].find((r) => r.p.given === n || r.p.id === n)!;
const has = (n: string, id: string) => s.cataclysm.options(res(n)).find((o) => o.id === id);
const say = (n: string, id: string) => s.cataclysm.choose(res(n), id);
/** His realm at a stage; and his court, if wanted, set down beside the wanderer. */
const realm = async (stage: number, court = false, kind: CataclysmKind = 'dead'): Promise<Cataclysm> => {
  s = await coldTown();
  s.cataclysm.to(stage, kind);
  const c = s.cataclysm.d.now!, ll = s.travel.frame.toLL([(FX + 20 + 0.5) * 1.5, -(FY + 0.5) * 1.5]);
  c.known = true;
  if (court) {
    c.heart = { lon: ll[0], lat: ll[1] };
    s.advance(1);
    s.advance(1);
  }
  return c;
};
const king = (c: Cataclysm) => res(c.kind === 'dead' ? `lich:${c.id}` : `voice:${c.id}:${c.king?.gen ?? 0}`);

console.log('his realm');
ok(!checkTemplates().length, checkTemplates().join('; ') || 'his work is whole');
{
  const c = await realm(4), C = s.cataclysm, [lon, lat] = s.travel.party();
  ok(c.kind === 'dead' && C.climate(lon, lat, { warm: 18, cold: 2, precipSummer: 1, precipWinter: 1 }).warm === 18 && C.harsh()?.of === 'dead', `${c.name}: nothing colder for it, and its own about`);
  for (const l of [...C.news(), ...C.known()[0].lines, C.known()[0].word, ...C.board({ id: 'c1', name: 'Onson', lon, lat } as never)[0]]) if (/[{}]|undefined|NaN/.test(l)) ok(false, l);
  const said = say('Oda', 'ct:what');
  ok(/For a king/.test(said), said);
  ok(!!has('Una', 'ct:basket')?.why && !!has('Ewan', 'ct:saw') && !!has('Dig', 'dk:join') && !has('Oda', 'dk:join'), 'the same who may know a thing, asked other things; and a gravedigger who has his ear');
}

console.log('in his court');
{
  const c = await realm(3, true), r = king(c), dead = [...s.fauna.all()].filter((a) => a.g.id.startsWith('ct:'));
  ok(!!r?.present && callName(r, s.people.opinions) === 'the lich' && dead.length > 0 && !r.fight, `${c.king!.name}, in his seat, and ${dead.length} standing by`);
  ok([...s.game.animals()].some((a) => a.species === 'lich') && ![...s.game.people()].includes(r as never), 'and drawn as one');
  ok(!!has(r.p.id, 'dk:why') && !!has(r.p.id, 'dk:join'), say(r.p.id, 'dk:why'));
  for (const a of dead) s.fauna.kill(a);
  // Killed with his lamp burning.
  s.people.kill(r);
  s.people.dead.add(r.p.id);
  s.advance(1);
  ok(s.cataclysm.d.now === c && c.king!.slain !== undefined, 'killed, and it does not help');
  s.game.time += 4 * DAY;
  fit();
  s.advance(1);
  s.advance(1);
  ok(!!king(c)?.present, 'three days on he is back in his seat');
  // His lamp broken, and then himself.
  s.cataclysm.shown(c, ['name', 'fear', 'fire']);
  s.game.px = c.c.spot!.laid!.x + 1;
  s.game.py = c.c.spot!.laid!.y;
  const o = s.cataclysm.actions(c.c.spot!.laid!.x, c.c.spot!.laid!.y)[0];
  ok(!!o && !o.why && /15 minutes; you know enough/.test(o.label), o?.label ?? 'nothing to do there');
  ok(s.cataclysm.burns(c) && c.broken !== undefined && s.cataclysm.d.now === c && king(c).fight?.foe === 'player', 'the lamp broken, he gets up');
  ok(!s.cataclysm.actions(c.c.spot!.laid!.x, c.c.spot!.laid!.y).length && /can be killed, now/.test(s.cataclysm.known()[0].lines.join(' ')), 'and can be killed');
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  ok((await coldTown(save)).cataclysm.d.now?.broken === c.broken, 'saved, and as it was');
  s.people.kill(king(c));
  s.people.dead.add(`lich:${c.id}`);
  s.advance(1);
  ok(!s.cataclysm.d.now && s.cataclysm.d.past[0].over?.how === 'you', s.cataclysm.known()[0].word);
}

/** In the service of one of them, by one with his ear, through all four kinds of his work and all his gifts. */
const serves = async (kind: 'dead' | 'god', ear: string, his: string, not: string) => {
  const c = await realm(3, false, kind), K = s.cataclysm.master, def = MASTERS[kind]!;
  const beast = { id: his, monster: { kind: his } };
  ok(!K.spares(beast), 'what comes with it goes for a stranger');
  const joined = say(ear, 'dk:join');
  ok(K.spares(beast) && !K.spares({ id: not, monster: { kind: not } }), `and not for one of his: ${joined}`);
  const seen = new Set<string>();
  for (let i = 0; i < 40 && seen.size < 4; i++) {
    const v = c.serve!, at = c.at;
    v.free = 0;
    v.last = undefined;
    v.trust = Math.min(v.trust, 40);
    const text = say(ear, 'dk:work'), q = (K as unknown as { spoken: { template: string; title: string; text: string; roles: Record<string, unknown> } | null }).spoken;
    if (!q) {
      v.did++;
      continue;
    }
    if (/[{}]|undefined/.test(text + q.title)) ok(false, text);
    for (const k of ['elder', 'seeker', 'warden']) if (k in q.roles) q.roles[k] = { kind: 'person', id: 'x', name: 'reeve', given: 'Hob', siteId: 'c9', siteName: 'Ashby', lon: 0, lat: 0 };
    say(ear, 'dk:take');
    const job = K.job()!, trust = v.trust;
    for (let j = 0; j < 6 && job.state === 'active'; j++) {
      const opts = s.quests.current(job)!.tasks.flatMap((k) => (k.options ?? []).map((o) => o.id));
      if (s.quests.current(job)!.tasks.some((k) => /[{}]|undefined/.test(k.label + (k.options ?? []).map((o) => o.label).join('')))) ok(false, 'a task with a hole in it');
      s.quests.resolve(job, opts.find((o) => o !== 'warn') ?? '');
    }
    if (!seen.has(q.template)) ok(job.state === 'done' && v.trust > trust && c.at < at, `${q.title}: trusted ${trust} to ${v.trust}, and it is ${Math.round((at - c.at) / DAY)} days further on`);
    seen.add(q.template);
  }
  ok(seen.size === Object.keys(MASTER_WORK).length, [...seen].join(', '));
  ok(!!s.cataclysm.fallen('c9'), 'a town that opened its gates has fallen');
  ok(c.serve!.top === 1 && c.keys.way !== undefined && c.keys.fear !== undefined && K.sight() === (def.sight ?? 0) && K.veil() === (def.veil ?? 1) && s.game.darkSight() >= (def.sight ?? 0), 'the first gift, and the way in');
  const t = s.player!.get(Traits)!, was = { ...t.d.traits } as Record<string, number>;
  c.serve!.trust = 100;
  c.serve!.free = 0;
  (K as unknown as { trusts(c: Cataclysm, d: typeof def, n: number): void }).trusts(c, def, 0);
  ok(c.serve!.top === 3 && Object.entries(def.traits).every(([id, n]) => (t.d.traits as Record<string, number>)[id] === Math.max(1, Math.min(20, was[id] + n))) && Object.values(t.d.traits).every(Number.isFinite), `the second: ${Object.entries(def.traits).map(([id, n]) => `${id} ${n > 0 ? '+' : ''}${n}`).join(', ')}`);
  ok(/You serve/.test(s.cataclysm.known()[0].lines.join(' ')), s.cataclysm.known()[0].lines.find((l) => /You serve/.test(l)) ?? 'nothing in the journal');
  ok(K.wakes() && !s.state.dead && !K.wakes() && !/[{}]/.test(logText(s).slice(-600)), 'and the third: dead in his service, and given back. Once');
  return c;
};

console.log('in his service');
{
  const c = await serves('dead', 'Dig', 'undead', 'cursed');
  // Told the other way.
  c.serve!.trust = 40;
  s.cataclysm.d.now!.spared = ['c1'];
  s.cataclysm.falls(c, { id: 'c1', name: 'Onson', lon: 0, lat: 0 });
  ok(!s.cataclysm.fallen('c1'), 'a town that was warned does not fall');
}
{
  const c = await realm(3);
  say('Dig', 'dk:join');
  ok(!!has('Dig', 'dk:leave') && /in any case/.test(say('Dig', 'dk:leave')) && c.serve?.over?.how === 'left' && !!has('Dig', 'dk:join') && !has('Dig', 'dk:join')!.why, 'let go early, one may come back');
  // Betrayed at his own lamp.
  const c2 = await realm(3, true);
  say(`lich:${c2.id}`, 'dk:join');
  s.cataclysm.shown(c2, ['name', 'fear', 'fire']);
  s.advance(30);
  ok(![...s.fauna.all()].some((a) => a.fight), 'one of his stands by the lamp, and nobody watches their hands');
  s.cataclysm.burns(c2);
  ok(c2.serve?.over?.how === 'betrayed' && king(c2).fight?.foe === 'player', 'till it is broken');
}

console.log('the voice of the sleeper');
await serves('god', 'Net', 'deep_horror', 'undead');
{
  const c = await realm(3, true, 'god'), r = king(c), C = s.cataclysm;
  ok(!!r?.present && !!has(r.p.id, 'dk:why') && !!has(r.p.id, 'dk:join'), `${c.king!.name}: ${say(r.p.id, 'dk:why')}`);
  const at = c.at;
  c.at -= 60 * DAY;
  s.people.kill(r);
  s.people.dead.add(r.p.id);
  s.advance(1);
  ok(c.at > at - 60 * DAY && c.king!.slain !== undefined && C.d.now === c, 'only a person: killed, it is set back a month and a half');
  s.game.time += 31 * DAY;
  fit();
  s.advance(1);
  s.advance(1);
  s.advance(1);
  ok(king(c)?.present && king(c).p.id !== r.p.id, `and in a month there is another: ${c.king!.name}`);
  // Asleep over it.
  const x = C.here(), [px, py] = [s.game.px, s.game.py];
  s.game.dice.random = () => 0;
  C.dreams();
  ok(x > 0.2 && (s.game.px !== px || s.game.py !== py) && /wake standing up/.test(logText(s)), 'one wakes standing up, some way nearer to it');
  C.shown(c, ['name', 'fear', 'fire']);
  ok(C.burns(c) && !C.d.now, C.known()[0].word);
}

console.log('the blight');
{
  const c = await realm(4, false, 'blight'), C = s.cataclysm, [lon, lat] = s.travel.party();
  c.heart = { lon, lat: lat + 0.2 };
  ok(!MASTERS.blight && !C.master.options(res('Dig')).length, 'nobody is behind it, and nobody can serve it');
  let bad = 0, fouls = 0;
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (C.rots(s.game.px + x * 8, s.game.py + y * 8)) bad++;
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (C.fouls(s.game.px + x * 8, s.game.py + y * 8) > 0) fouls++;
  ok(bad > 300 && bad < 1600 && fouls === bad, `it has ${Math.round(bad / 16)} in a hundred patches of the ground here, and the water in them`);
  const N = 64 * 64, ch = { cx: Math.floor(s.game.px / 64), cy: Math.floor(s.game.py / 64), ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N).fill(O('tree_birch')) };
  C.lays(ch);
  const grey = ch.ground.filter((g) => g === G('blighted')).length, dead = ch.object.filter((o) => o === O('tree_dead')).length;
  ok(grey > 200 && dead > 200 && ch.object.some((o) => o === O('tree_birch')), 'the woods dead and the grass grey, in patches');
  let lost = 0;
  for (let d = 0; d < 100; d++) if (C.blights(lon, lat, '1,1', d)) lost++;
  ok(lost > 0 && lost < 20, `a crop there would live ${Math.round(100 / Math.max(1, lost))} days or so`);
  ok(s.curses.noForage(s.game.px, s.game.py) === null || /grey/.test(s.curses.noForage(s.game.px, s.game.py)!), 'and nothing is gathered where it has been');
  C.shown(c, ['name', 'fear', 'fire']);
  ok(C.burns(c) && !C.d.now, C.known()[0].word);
}
for (const kind of ['blight', 'god'] as const) {
  const c = await realm(4, false, kind), C = s.cataclysm, [lon, lat] = s.travel.party();
  C.falls(c, { id: 'n2', name: 'Hithe', lon, lat: lat + 1 });
  s.quests.notices({ id: 'c1', name: 'Onson', lon, lat, cultureIndex: 0, places: [{ id: 'p0', kind: 'temple', name: 'temple', lon, lat }] } as never);
  const all = [...C.news(), ...C.known()[0].lines, C.known()[0].word, ...C.board({ id: 'c1', name: 'Onson', lon, lat } as never)[0], say('Oda', 'ct:what'), ...C.options(res('Oda')).map((o) => o.label), logText(s)];
  ok(all.every((l) => !/[{}]|undefined|NaN/.test(l)), all.find((l) => /[{}]|undefined|NaN/.test(l))?.slice(0, 200) ?? `${kind}: ${C.known()[0].word}`);
}

console.log('the towns');
{
  const c = await realm(4), C = s.cataclysm;
  c.heart = { lon: s.travel.party()[0], lat: s.travel.party()[1] + 0.9 };
  for (let d = 1; d <= FALLS.every * 40 && !c.fallen?.length; d++) {
    // (Which of them ever will is drawn for each such realm.)
    if (d % (FALLS.every * 2) === 0) c.id = `w${d}`;
    s.game.time += DAY;
    c.at = s.game.time - 200 * DAY;
    C.tick(s.game.time);
  }
  ok(!!c.fallen?.length && c.fallen.length < 3, `${c.fallen?.map((f) => f.name).join(', ')} has fallen`);
  C.falls(c, { id: 'c1', name: 'Onson', lon: s.travel.party()[0], lat: s.travel.party()[1] });
  fit();
  s.advance(1);
  const here = [...s.fauna.all()].filter((a) => a.g.id.startsWith('fell:'));
  ok(here.length >= 2 && /not one of them is breathing/.test(logText(s)), `Onson, with ${here.length} of the dead about its streets`);
  ok(C.fled('anyone') && !s.quests.notices({ id: 'c1', name: 'Onson', lon: 0, lat: 0, places: [] } as never).length && s.markets.mods(s.markets.at('c1')!).cond <= -80, 'nobody living is there, no work is put up, and nothing is sold');
  C.end(c, 'you', 'you');
  s.game.time += 370 * DAY;
  C.tick(s.game.time);
  ok(!C.fallen('c1'), 'and in a year the living are back');
}

console.log('trying things out');
{
  s = await coldTown();
  const T = s.testing, all = () => T.groups().flatMap((g) => g.trials);
  ok(all().length > 25 && new Set(all().map((t) => t.id)).size === all().length && all().every((t) => !/undefined|NaN/.test(t.label + (t.why ?? ''))), `${all().length} things to try`);
  ok(/stage 3/.test(T.run('end:winter:3')) && s.cataclysm.d.now?.kind === 'winter', T.run('end:winter:3'));
  ok(/stage 4/.test(T.run('end:dead:4')) && s.cataclysm.d.now?.kind === 'dead', T.groups()[0].now);
  T.run('end:keys');
  ok(s.cataclysm.keys(s.cataclysm.d.now!) === 5, 'all five keys');
  T.run('war:begin');
  ok(!!s.menaces.active()[0], T.groups()[1].now);
  const day = s.game.time;
  T.run('you:days:30');
  ok(Math.round((s.game.time - day) / DAY) === 30 && !s.state.dead, 'thirty days gone by, and none the worse');
  ok(/south of it/.test(T.run('end:heart')) && s.state.mode === 'local', 'and there, by its heart');
  const [lon, lat] = s.travel.party(), h = s.cataclysm.d.now!.heart;
  ok(Math.hypot(lon - h.lon, lat - h.lat) < 0.002, 'near enough to see it');
  T.run('end:over');
  ok(!s.cataclysm.d.now && !!T.groups()[0].trials.find((t) => t.id === 'end:heart')?.why, T.groups()[0].now);
}
finish('Those behind the end of the world');
