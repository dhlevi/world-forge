/**
 * Playing on as one's own child (docs/design/heirs.md, run 2; rules/heirs.ts, its numbers). The wanderer has died, or retires:
 *
 * - **The years between** (`years`): where the heir is not of age, or the wanderer waits, the world goes on without being lived through by the hour. Its wars, its great
 *   foes, its towns, prices and sicknesses go by as ever; so do the settlement by the homestead, the marriage and the children. What is worth telling is kept.
 * - **The new life** (`succeed`): a saved game made from this one, of the same world as it stands, with another in the wanderer's place. What was theirs alone (their work in hand,
 *   their crimes, their vows, those who followed them) ends with them. Land, a crown, ships, beasts and a settlement pass to the heir; coin is shared; and some of their
 *   name, and what people thought of them, good and ill.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { Actor } from '../../actors/actor';
import { Body, History, Identity, Knowledge, Mood, Pools, Skills, Traits, type IdentityData } from '../../actors/components';
import { Devotion } from '../../actors/components/devotion';
import { KNOWLEDGE, SKILL, type KnowledgeKind } from '../../actors/data/skills';
import { SENSES, TRAITS } from '../../actors/data/traits';
import { Health } from '../../actors/health';
import { Illness } from '../../actors/illness';
import { Inventory, startingInventory } from '../../actors/items/inventory';
import type { Item } from '../../actors/items/item';
import { Needs } from '../../actors/needs';
import { STEPS } from '../../rules/children';
import * as H from '../../rules/heirs';
import type { OpinionData } from '../../world/opinions';
import type { ReputationData } from '../../world/reputation';
import { cap, DAY, kmBetween, listAnd } from '../../util';
import type { PlacedPerson } from '../../worker/protocol';
import type { Child } from '../home/children';
import type { Elder, KinData, Sibling } from '../home/kin';
import type { SaveFile } from '../save';
import type { PlaySession } from '../session';
import { deadBody } from './heritage';

const YEAR = 365 * DAY, FAR_KM = 400;

/** What the wanderer was to the world, as it was when they ended (it would have faded in the years between). */
export interface Before { time: number; opinions: Record<string, OpinionData>; rep: ReputationData }
export const before = (s: PlaySession): Before => JSON.parse(JSON.stringify({ time: s.game.time, opinions: s.people.opinions.export(), rep: s.reputation.export() })) as Before;

const yearOf = (s: PlaySession, t: number): number => (s.player?.get(Identity)?.d.year ?? 1) + Math.floor(t / YEAR);

// ---- The years between ------------------------------------------------------------------------------------------------

/** What is looked at from year to year, to tell of it. */
interface Look { towns: Map<string, { name: string; realm: number }>; wars: Map<string, string>; foes: Map<string, boolean>; homes: number; grown: Set<string>; kids: Map<string, string>; list: number; end?: string; fallen: number; crown?: string; rules?: { realm: number; who: string } }
function look(s: PlaySession): Look {
  const [lon, lat] = s.travel.party(), near = (s.markets.nodes ?? []).filter((m) => m.tier !== 'village' && kmBetween(lon, lat, m.lon, m.lat) < FAR_KM).sort((a, b) => kmBetween(lon, lat, a.lon, a.lat) - kmBetween(lon, lat, b.lon, b.lat)).slice(0, 14), realms = new Set(near.map((m) => m.realm)), e = s.cataclysm.d.now;
  return {
    towns: new Map(near.map((m) => [m.id, { name: m.name, realm: m.realm }])), wars: new Map(s.realms.wars.filter((w) => [...w.a, ...w.d].some((r) => realms.has(r))).map((w) => [w.id, w.name])),
    foes: new Map(s.menaces.d.list.filter((m) => kmBetween(lon, lat, m.town.lon, m.town.lat) < FAR_KM).map((m) => [m.id, !!m.over])), homes: s.homesteads.list.reduce((t, h) => t + s.neighbours.of(h.id).length, 0),
    grown: new Set(s.children.list.filter((c) => c.care.how === 'grown').map((c) => c.id)), kids: new Map(s.children.list.map((c) => [c.id, c.care.how === 'trade' ? c.care.name ?? '' : ''])), list: s.children.list.length, ...(e ? { end: e.name } : {}), fallen: e?.fallen?.length ?? 0, ...(s.crown.d ? { crown: s.crown.d.name } : {}), ...((q) => (q && near[0] ? { rules: { realm: near[0].realm, who: q.name } } : {}))(near[0] ? s.rule.ruler(near[0].realm) : null),
  };
}
/** What has changed, in words: the nearest home first. */
function tells(s: PlaySession, a: Look, b: Look): string[] {
  const out: string[] = [], realm = (id: number) => (id < 0 ? 'nobody' : s.campaigns.name(id));
  for (const c of s.children.list.slice(a.list)) out.push(`${c.given} was born.`);
  for (const c of s.children.list) {
    const to = b.kids.get(c.id);
    if (to && to !== a.kids.get(c.id)) out.push(`${c.given} went to learn with ${to}.`);
    if (b.grown.has(c.id) && !a.grown.has(c.id)) out.push(`${c.given} came of age.`);
  }
  if (b.end && b.end !== a.end) out.push(`${cap(b.end)} began.`);
  if (a.end && a.end !== b.end) out.push(`${cap(a.end)} was ended${((p) => (p?.over?.by ? `, by ${p.over.by}` : ''))(s.cataclysm.d.past.at(-1))}.`);
  if (b.fallen > a.fallen && b.end === a.end) out.push(`${listAnd((s.cataclysm.d.now?.fallen ?? []).slice(a.fallen).map((f) => f.name))} fell to it.`);
  for (const m of s.menaces.d.list) {
    // (Those who rose and fell within the year, nobody remembers.)
    if (b.foes.has(m.id) && !a.foes.has(m.id) && !m.over) out.push(`${m.who.name}, called ${m.who.by}, rose about ${m.town.name}.`);
    if (b.foes.get(m.id) && a.foes.get(m.id) === false) out.push(`${m.who.name}, called ${m.who.by}, ${m.over?.by ? `was brought down by ${m.over.by}` : 'was heard of no more'}.`);
  }
  for (const [id, n] of b.wars) if (!a.wars.has(id)) out.push(`${cap(n)} began.`);
  for (const [id, n] of a.wars) if (!b.wars.has(id) && !s.realms.wars.some((w) => w.id === id)) out.push(`${cap(n)} ended.`);
  if (a.crown && !b.crown) out.push(`${cap(a.crown)} came to an end. Nobody had meant it to.`);
  if (a.rules && b.rules && a.rules.realm === b.rules.realm && a.rules.who !== b.rules.who) out.push(`${b.rules.who} came to rule in ${realm(b.rules.realm)}, after ${a.rules.who}.`);
  const taken = new Map<number, string[]>();
  for (const [id, t] of b.towns) if (a.towns.has(id) && a.towns.get(id)!.realm !== t.realm) taken.set(t.realm, [...(taken.get(t.realm) ?? []), t.name]);
  for (const [r, l] of taken) out.push(`${listAnd(l)} ${l.length > 1 ? 'were' : 'was'} taken by ${realm(r)}.`);
  return out;
}
/** So many years, a few days at a time; `each` is told how far it has got, and what there is to tell. What came of them, a line to a year that had anything in it. */
export async function years(s: PlaySession, n: number, each: (done: number, line: string | null) => void, stop: () => boolean = () => false): Promise<{ lines: string[]; died?: number }> {
  const g = s.game, out: string[] = [], say = g.say, me = s.player?.get(Identity), steps = Math.round(YEAR / DAY / H.STEP_D), dead = !!s.state.dead, x = s.marriage.spouse, r = mulberry32(hashString(`${s.o.settings.seed}#years#${Math.floor(g.time)}`));
  let was = look(s), died: number | undefined;
  const n0 = was.homes, saving = s.state.saving;
  // (What is said goes unheard; and nothing of it is saved until it is done.)
  s.passing = s.state.saving = true;
  // (An army of the wanderer's own goes where it thinks best.)
  if (s.crown.d) s.command.ends(s.command.army());
  g.say = () => {};
  try {
    for (let y = 0; y < n && !stop(); y++) {
      for (let k = 0; k < steps; k++) {
        g.time += H.STEP_D * DAY;
        for (const h of s.homesteads.list) {
          const st = s.homeWorld.state(h);
          // (Somebody is there, to pay what is asked, and be asked about the pig.)
          if (st.tax && st.tax.refused === undefined) Object.assign(st.tax, { dueAt: Math.max(st.tax.dueAt, g.time + 30 * DAY), missed: 0 });
          if (st.village) st.village.seen = g.time;
          st.news = undefined;
        }
        s.epidemics.run();
        s.realms.run();
        s.campaigns.run();
        s.markets.run();
        s.crown.tick();
        s.rule.tick();
        s.homeWorld.tick(g.time);
        s.village.tick();
        s.menaces.tick(g.time);
        s.cataclysm.tick(g.time);
        s.rivals.tick(g.time);
        if (!dead && died === undefined) s.marriage.tick();
        s.children.tick();
        if (k % 12 === 11) await new Promise((res) => setTimeout(res, 0));
      }
      const now = look(s), l = tells(s, was, now).slice(0, 5), own = me && !dead && died === undefined && me.d.agelessFrom === undefined && r() < H.dies(me.ageAt(g.time)), hers = x && s.marriage.spouse === x && !s.people.dead.has(x.p.id) && r() < H.dies(s.marriage.ageOf(x));
      if (own) {
        died = g.time;
        l.push(`${me.d.given} died, at ${me.ageAt(g.time)}.`);
      }
      if (hers) {
        l.push(`${x.p.given} died, at ${s.marriage.ageOf(x)}.`);
        s.people.dead.add(x.p.id);
        if (dead || died !== undefined) s.children.parted(x.p.name, 'died');
      }
      was = now;
      const line = l.length ? `${yearOf(s, g.time)}: ${l.join(' ')}` : null;
      if (line) out.push(line);
      each(y + 1, line);
    }
  } finally {
    g.say = say;
    s.passing = false;
    s.state.saving = saving;
  }
  if (was.homes !== n0 && s.homesteads.list.length) out.push(`There were ${n0} households about ${s.homesteads.list[0].name} at the beginning of it. There ${was.homes === 1 ? 'is one' : `are ${was.homes}`} now.`);
  return { lines: out, ...(died !== undefined ? { died } : {}) };
}

// ---- The heir ---------------------------------------------------------------------------------------------------------------

/** What they were set to at thirteen: and so what they set out as. */
const callingOf = (c: Child): string | undefined => c.ways.find((w) => w.age === 13 && w.way)?.way;
/** The heir, grown: from one parent by blood and the other by chance, and from how they were brought up. */
function grown(s: PlaySession, c: Child, parent: Actor): Actor {
  const a = new Actor('person'), r = mulberry32(hashString(`${s.o.settings.seed}#heir#${c.id}`)), P = parent.need(Identity).d, pt = parent.get(Traits), pb = parent.need(Body).d, now = s.game.time, age = Math.max(H.OF_AGE, s.children.age(c)), call = callingOf(c), K = H.CALLING[call ?? 'land'];
  const full = `${c.given} ${c.family}`.trim(), id: IdentityData = { ...P, given: c.given, family: c.family || undefined, full, female: c.female, age: age - Math.floor(now / YEAR), ...(s.crown.d ? { standing: 'noble' as const } : {}) };
  delete id.agelessFrom;
  a.add(new Identity(id));
  const blood = c.adopted ? 0 : H.BLOOD.parent, of = (v: number, k: string) => Math.max(3, Math.min(18, Math.round(blood * v + (1 - blood) * (H.BLOOD.from + r() * H.BLOOD.spread)) + (K.traits[k] ?? 0)));
  const td = Traits.average();
  for (const k of TRAITS) td.traits[k] = of(pt?.d.traits[k] ?? 10, k);
  for (const k of SENSES) td.senses[k] = of(pt?.d.senses[k] ?? 10, k);
  const traits = a.add(new Traits(td)), type = (['ectomorph', 'mesomorph', 'endomorph'] as const)[Math.floor(r() * 3)];
  // (As tall as their parent, give or take, and as their sex is to the other's.)
  const cm = Math.round(pb.heightCm * (c.female === P.female ? 1 : c.female ? 0.93 : 1.07) + (r() - 0.5) * 10), kg = Math.round((cm / 100) ** 2 * { ectomorph: 19.5, mesomorph: 23, endomorph: 26.5 }[type]);
  const look = s.children.looks(c), body = a.add(new Body({ heightCm: cm, weightKg: kg, build: pb.build, type, skin: pb.skin, skinHex: c.adopted ? look.skin : pb.skinHex, hair: pb.hair, hairHex: c.adopted ? look.hair : pb.hairHex, hairStyle: look.hairStyle, beard: 'none', beardless: c.female || !!pb.beardless && !P.female, ...(pb.marks ? { marks: pb.marks } : {}), ...(pb.kind ? { kind: pb.kind } : {}), wounds: [] }));
  // What they learned.
  const sk = a.add(new Skills(Skills.empty())), ps = parent.get(Skills)?.d, way = STEPS.find((x) => x.age === 13)!.ways.find((w) => w.id === call);
  for (const [k, v] of Object.entries(c.learn)) {
    const n = Math.min(H.LEARNED.most, v * H.LEARNED.of + (way?.learn?.[k] ? H.LEARNED.trade : 0));
    if (SKILL.has(k)) sk.d.levels[k] = Math.round(Math.min(sk.cap(k), Math.max(H.LEARNED.least, n)) * 10) / 10;
    else if (k in KNOWLEDGE) for (const q of Object.values(ps?.knowledge ?? {}).filter((x) => x.kind === k).slice(0, 1)) sk.know(k as KnowledgeKind, q.of, n);
  }
  for (const k of ['athletics', 'persuasion', 'cooking', 'dodge', 'unarmed', 'survival']) sk.d.levels[k] = Math.max(sk.d.levels[k] ?? 0, H.LEARNED.least + Math.round(r() * 4));
  const read = c.ways.some((w) => /^(temple|dame|school|faith|trade)$/.test(w.way)), tongue = ps?.languages[String(c.culture)];
  sk.d.languages[String(c.culture)] = { name: tongue?.name ?? 'the tongue of the country', speak: 95, read: read ? 75 : 0 };
  // (And some of what was spoken at home.)
  for (const [k, l] of Object.entries(ps?.languages ?? {})) if (k !== String(c.culture) && l.speak >= 60) sk.d.languages[k] = { name: l.name, speak: k === String(P.culture) ? 90 : Math.round(l.speak * 0.4), read: read && k === String(P.culture) ? 60 : 0 };
  a.add(new Pools(Pools.fromTraits(traits, body)));
  a.add(new Mood([]));
  a.add(new Needs(Needs.fresh()));
  a.add(new Health(Health.fresh(kg)));
  a.add(new Illness(Illness.fresh()));
  const made: Item[] = [];
  a.add(startingInventory([...K.gear], 0, { female: c.female, make: P.cultureName, leftBehind: made }));
  const lines = c.ways.filter((w) => w.way).map((w) => ({ age: w.age, text: `${STEPS.find((x) => x.age === w.age)?.ways.find((x) => x.id === w.way)?.label ?? ''}.` })), par = P.female ? 'mother' : 'father';
  a.add(new History({ lines: [{ age: 0, text: c.adopted ? `Taken in by ${P.full}.` : `Born to ${P.full}${c.other ? ` and ${c.other.name}` : ''}.` }, ...lines, { age, text: `Took up where ${c.female ? 'her' : 'his'} ${par} had left off.` }], spread: [], ranks: {}, ties: [] }));
  a.add(new Knowledge({ homeRadiusM: 0, roads: [], places: [], applied: true, notes: [`What ${P.given} knew of the country, and said at supper.`] }));
  if (P.faith && c.v.faith > 0) a.add(new Devotion({ ...Devotion.empty(), piety: { [P.faith]: Math.round(10 + c.v.faith / 3) } }));
  return a;
}
/** The wanderer that was, as one of the people of the place. */
function asElder(s: PlaySession, a: Actor, died?: number): Elder {
  const d = a.need(Identity).d, b = a.need(Body).d, now = s.game.time, age = a.need(Identity).ageAt(now), sk = a.get(Skills)?.d.levels ?? {}, h = s.homesteads.list[0];
  const p = {
    id: `elder:${hashString(`${d.full}#${d.year}#${d.age}`).toString(36)}`, name: d.full, given: d.given, female: d.female, age, culture: d.culture, people: d.people, trade: 'retired', role: d.female ? 'mother' : 'father', traits: [], means: 'comfortable', household: 'your household', homeId: h?.id ?? d.homeId, ties: [], template: 'elder', day: Math.floor(now / DAY), plan: [],
    home: { x: 0, y: 0, z: null }, at: null, facing: 's', look: { kind: b.kind ?? 'human', skin: b.skinHex, hair: age > 55 ? '#b8b4ac' : b.hairHex, hairStyle: b.hairStyle, beard: b.beard, cloth: ['#7a6a50', '#5a4a3a', '#4e5a3e'] }, ...(d.faith ? { faith: d.faith } : {}),
  } as unknown as PlacedPerson;
  return { p, born: now - age * YEAR, tie: d.female ? 'mother' : 'father', was: true, skills: Object.fromEntries(Object.entries(sk).filter(([, v]) => v >= 20)), year: age, ...(d.agelessFrom !== undefined ? { ageless: true as const } : {}), ...(died !== undefined ? { died } : {}) };
}
/** What people thought of them, as it is remembered of their child. */
function remembered(b: Before, now: number, tie: string): Record<string, OpinionData> {
  const out: Record<string, OpinionData> = {};
  for (const [id, o] of Object.entries(b.opinions)) {
    if (id.includes('~') || id.startsWith('child:')) continue;
    const v = o.causes.reduce((t, c) => t + c.value * 0.5 ** ((b.time - c.t) / DAY / c.half), 0);
    if (Math.abs(v) >= H.NAME.least) out[id] = { name: o.name, met: now, unmet: true, causes: [{ why: v < 0 ? `has not forgiven your ${tie}` : `thought well of your ${tie}`, value: Math.round(Math.max(-60, Math.min(60, v)) * H.NAME.regard), t: now, half: H.NAME.half }] };
  }
  return out;
}
function named(b: Before, now: number): ReputationData {
  const ill = new Set(['criminal', 'villainy']), me = b.rep.who.self ?? {};
  return { who: { self: Object.fromEntries(Object.entries(me).map(([k, e]) => [k, { name: e.name, t: now, v: Object.fromEntries(Object.entries(e.v).map(([ty, v]) => [ty, Math.round(v! * (ill.has(ty) ? H.NAME.ill : H.NAME.good) * 10) / 10])) }])) } };
}
/** Things laid by for the heir: all but what was being worn. */
function laidBy(items: readonly Item[]): Item[] {
  const by = new Map(items.map((i) => [i.uid, i])), root = (i: Item): Item => (i.loc?.at === 'in' && by.has(i.loc.parent!) ? root(by.get(i.loc.parent!)!) : i);
  return items.filter((i) => root(i).loc?.at !== 'worn').map((i) => {
    if (i.loc?.at === 'in' && by.has(i.loc.parent!)) return { ...i };
    const q = { ...i };
    delete q.loc;
    return q;
  });
}

/** The game as it is taken up by another: a save of its own, to be begun from. */
export function succeed(s: PlaySession, c: Child, o: { how: 'died' | 'retired'; was: Before; years: string[]; died?: number }): SaveFile {
  // A crown, first: it may not go to them whole (game/war/rule.ts).
  const told = s.rule.passes(c, s.children.d.heir === c.id, o.how === 'died'), lines = told ? [...o.years, `${yearOf(s, s.game.time)}: ${told}`] : o.years;
  const f = JSON.parse(JSON.stringify(s.snapshot())) as SaveFile, old = s.player!, P = old.need(Identity).d, now = s.game.time, x = s.marriage.spouse, heir = grown(s, c, old), tie = P.female ? 'mother' : 'father', r = mulberry32(hashString(`${s.o.settings.seed}#handed#${c.id}`));
  const others = s.children.list.filter((q) => q !== c && H.mayFollow(q)), share = 1 / (1 + others.length), inv = old.get(Inventory)!.d, dead = o.how === 'died' && !!f.dead;
  // Where they are: at home, or where it was handed on, or where they lived.
  const home = s.homesteads.list.find((h) => s.marriage.house(h.id)), at = home ? s.marriage.house(home.id)!.plan.door : !dead ? ([s.game.px, s.game.py] as [number, number]) : x?.p.home ? ([x.p.home.x, x.p.home.y] as [number, number]) : s.o.tile;
  const z = dead && typeof f.player.z === 'number' ? f.player.z : null, fell = { x: f.player.x, y: f.player.y };
  // The dead lie where they fell, with what they had; one who retires has it laid by.
  if (dead) {
    const body = deadBody(f);
    if (z === null) f.ground.push([fell.x, fell.y, body]);
    else f.floors.ground.push([fell.x, fell.y, z, body]);
  } else {
    const kept = laidBy(inv.items);
    if (kept.length) f.ground.push([at[0], at[1], kept]);
  }
  // Coin, by who minted it: shared. (What the dead had on them is on them.)
  const mine = heir.need(Inventory), purse: Record<string, number> = {}, add = (k: string, v: number) => void (purse[k] = (purse[k] ?? 0) + Math.floor(v * share));
  if (!dead) for (const [k, v] of Object.entries(inv.purse ?? {})) add(k, v);
  mine.d.copper = Math.floor(((dead ? 0 : inv.copper) + (x && !x.apart ? x.jar : 0)) * share);
  if (Object.keys(purse).length) mine.d.purse = purse;
  mine.d.animals = [...inv.animals];
  const bank = f.economy?.bank?.held;
  if (bank) for (const k of Object.keys(bank)) bank[k] = Math.floor(bank[k] * share);
  // Their people.
  const elders: Elder[] = [asElder(s, old, dead ? f.dead!.at : o.died)];
  if (x && !x.apart) {
    const gone = s.people.dead.has(x.p.id), age = s.marriage.ageOf(x);
    elders.push({ p: { ...JSON.parse(JSON.stringify(x.p)) as PlacedPerson, age, role: x.p.female ? 'mother' : 'father' }, born: now - age * YEAR, tie: x.p.female ? 'mother' : 'father', year: age, ...(gone ? { died: now } : {}) });
  }
  const siblings: Sibling[] = others.map((q) => ({ c: q, ...(q.bond < H.SORE.under && s.children.age(q) >= 14 ? { at: now + (H.SORE.comes[0] + r() * (H.SORE.comes[1] - H.SORE.comes[0])) * DAY } : {}) }));
  const line = { name: P.full, from: s.kin.d?.line.at(-1)?.to ?? yearOf(s, 0), to: yearOf(s, dead ? f.dead!.at : o.was.time), how: o.how };
  const kin: KinData = { line: [...(s.kin.d?.line ?? []), line], elders, siblings, ...(lines.length ? { years: lines } : {}), fresh: true };
  // What was theirs alone goes with them.
  const gone: (keyof SaveFile)[] = ['dead', 'law', 'story', 'vice', 'arena', 'endless', 'factions', 'desertion', 'voyage', 'scene', 'battle', 'sieges', 'marriage', 'children', 'conscience', 'fey', 'traces', 'living', 'contracts', 'marque', 'raids', 'prison', 'party', 'magic', 'log'];
  for (const k of gone) delete f[k];
  const crown = !!s.crown.d || !!s.reign.d.m;
  if (!crown) for (const k of ['soldiering', 'command', 'reign', 'crown'] as const) delete f[k];
  // (The army has another to lead it.)
  const army = s.crown.d && f.campaigns?.armies.find((a) => a.realm === s.crown.d!.realm);
  if (army && f.soldiering?.v) {
    Object.assign(army, { led: true, second: army.second ?? army.by, by: heir.need(Identity).d.full });
    f.soldiering.v.army = army.id;
    f.command = { trust: 100, active: now };
  }
  if (f.warband) f.warband = { b: crown ? f.warband.b : null, grudges: f.warband.grudges, taken: {} };
  for (const m of f.menaces?.list ?? []) delete m.serve;
  if (f.cataclysm?.now) Object.assign(f.cataclysm.now, { keys: {}, seen: undefined, heard: undefined, serve: undefined });
  const today = Math.floor(now / DAY), farm = f.homestead;
  // (The beasts have been seen to. The fields have been let go: whoever had them had their own way of doing it.)
  if (farm?.stock) farm.stock.day = today;
  if (farm?.farms && now - o.was.time > 60 * DAY) farm.farms.plots = farm.farms.plots.map(({ x: a, y: b, bed, soil }) => ({ x: a, y: b, ...(bed ? { bed } : {}), soil, weeds: 0.6, wet: 0.4 }));
  if (farm?.farms) farm.farms.day = today;
  const title = f.title.startsWith(P.full) ? heir.need(Identity).d.full + f.title.slice(P.full.length) : f.title;
  const full = heir.need(Identity).d.full;
  return Object.assign(f, {
    title, character: heir.toJSON(), player: { x: at[0], y: at[1] }, kin, place: home?.name ?? f.place, savedAt: new Date().toISOString(),
    people: { ...f.people, opinions: remembered(o.was, now, tie), tracks: [] }, reputation: named(o.was, now),
    conscience: { v: c.v, temper: 'usual', quiet: [] },
    log: [{ t: '', text: `You are ${full}. ${dead ? `${P.given} is dead${home ? `, and ${home.name} is yours` : ''}.` : o.died !== undefined ? `${P.given} did not live to see it.` : `${P.given} has given you the keys, and has asked for one of them back twice since.`}` }, ...(told ? [{ t: '', text: told }] : [])],
  }) as SaveFile;
}
