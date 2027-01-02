/**
 * Holding, freeing and spoiling (docs/design/quests.md, the task types; stage N49.3): the checks of
 * the types whose places and people the quest itself puts on the map.
 *
 * - **Protect:** a place out in the country (a broken wagon, a sheepfold) held for so many hours. It
 *   begins when the wanderer comes there (after dark, if the work is a night's). Robbers, or beasts,
 *   come so many times, from out of sight, and make for it: left at it four minutes (beasts ten),
 *   they have what they came for. Away when they come, and not back within a quarter of an hour, the
 *   same. Half of the comings lost or more, it has failed; fewer, the pay is halved.
 * - **Rescue:** someone held bound in a camp of outlaws, or lying hurt in a ruin beyond its first
 *   room, freed by the wanderer's own hands: cut loose, or patched up and got to their feet. The
 *   captors sleep by night but for one. Freed, they follow, as one escorted does (escort.ts).
 * - **Sabotage:** the stores of a camp burnt (quick, and the blaze rouses the camp) or spoilt (slow
 *   and quiet); or a thing left at someone's house, for others to find. Done with nobody the wiser,
 *   it is paid better (the Secret mark).
 *
 * The camp's things are laid on the map once, on the open ground nearest the spot, when the
 * wanderer comes near; its people are kept with the task (`QTask.folk`) and stand there until they
 * are beaten, dead or gone. Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { TILE_M } from '@worldforge/core/local/chunk';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { GROUND_TILES, objectId } from '@worldforge/core/local/tiles';
import { personName } from '@worldforge/core/lore/names';
import { CULTURES } from '@worldforge/core/names/cultures';
import { check, DC } from '../../actors/checks';
import { Inventory } from '../../actors/items/inventory';
import { makeItem } from '../../actors/items/item';
import { an, bearing, cap, cheb, compassWord } from '../../util';
import { lookFor } from '../../worker/people';
import type { PlacedPerson, Spot } from '../../worker/protocol';
import type { Presence } from '../../world/fauna';
import type { Resident } from '../../world/population';
import type { TurnCheck } from './checks';
import { placeBeasts } from './contract';
import type { QuestEngine } from './engine';
import { metres } from './geo';
import { whoOf, type QTask, type Quest, type RoleRef } from './model';
import { num } from './words';

/** What the placing of a camp needs of the game, and a camp: a task's spot and its people, or a great foe's own (game/story/menaces.ts). */
type E = Pick<QuestEngine, 's'>;
export type Camped = Pick<QTask, 'spot' | 'foes' | 'folk' | 'count'>;

/** A palisade about a hold, with its gate to the south and a gap at the back where a stake has rotted. */
const RING: [number, number, string][] = [];
for (let x = -9; x <= 9; x++) RING.push([x, -8, 'palisade'], ...(Math.abs(x) <= 1 ? [] : ([[x, 8, 'palisade']] as [number, number, string][])));
for (let y = -7; y <= 7; y++) RING.push([9, y, 'palisade'], ...(y === -4 ? [] : ([[-9, y, 'palisade']] as [number, number, string][])));

/** What lies at each kind of spot, about its middle: [dx, dy, object]. */
const SETS: Record<string, [number, number, string][]> = {
  wagon: [[0, 0, 'wagon'], [1, 0, 'crate'], [-1, 1, 'sack'], [1, 1, 'barrel'], [-2, -1, 'campfire']],
  fold: [[-2, -2, 'fence'], [-1, -2, 'fence'], [0, -2, 'fence'], [1, -2, 'fence'], [2, -2, 'fence'], [-2, -1, 'fence'], [2, -1, 'fence'], [-2, 0, 'fence'], [2, 0, 'fence'], [0, -1, 'sack'], [3, 2, 'campfire']],
  camp: [[0, 0, 'campfire'], [-2, 0, 'bedroll'], [2, 0, 'bedroll'], [0, -2, 'bedroll'], [3, 2, 'crate'], [-3, 2, 'barrel']],
  hold: [...RING, [0, 0, 'campfire'], [-4, -5, 'tent'], [0, -6, 'tent'], [4, -5, 'tent'], [-3, 2, 'bedroll'], [3, 2, 'bedroll'], [-6, 5, 'crate'], [-7, 5, 'barrel'], [6, 5, 'crate'], [7, 4, 'sack']],
  toll: [[0, 0, 'campfire'], [-2, 0, 'bedroll'], [2, 0, 'bedroll'], [-4, 3, 'fence'], [-3, 3, 'fence'], [-2, 3, 'fence'], [3, 3, 'wagon'], [4, -2, 'crate']],
  bar: [[-3, 0, 'fence'], [-2, 0, 'wagon'], [-1, 0, 'crate'], [2, 0, 'barrel'], [3, 0, 'wagon'], [4, 0, 'fence'], [0, 3, 'campfire']],
  // (The stores at the edge of the camp, where one who creeps can come at them.)
  // (The stones at the heart of the endless winter: game/story/cataclysm.ts.)
  heart: [[0, -4, 'menhir'], [-4, 3, 'menhir'], [4, 3, 'menhir'], ...([[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1], [0, 2], [-2, 0], [2, 0], [0, -2]] as [number, number][]).map(([x, y]): [number, number, string] => [x, y, 'rime'])],
  // (The hole where the blight began, and the ring where they sing to the sleeper.)
  wound: [...([[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]] as [number, number][]).map(([x, y]): [number, number, string] => [x, y, 'mushrooms']), [-3, -3, 'mushroom_giant'], [3, -4, 'mushroom_giant'], [-4, 3, 'mushroom_giant'], [4, 4, 'mushroom_giant'], [-6, 0, 'tree_dead'], [6, 1, 'tree_dead'], [1, 6, 'tree_dead'], [-2, -7, 'tree_dead']],
  choir: [[0, -6], [4, -4], [6, 0], [4, 4], [0, 6], [-4, 4], [-6, 0], [-4, -4]].map(([x, y]): [number, number, string] => [x, y, 'humming_stone']),
  // (The court of the king of the dead, his seat, and his lamp beside it.)
  court: [[0, -2, 'throne'], [1, -1, 'urn'], ...([-6, -3, 3, 6] as number[]).flatMap((x): [number, number, string][] => [[x, -4, 'pillar'], [x, 0, 'pillar'], [x, 4, 'pillar']]), [-4, -3, 'candle'], [4, -3, 'candle'], [-4, 2, 'candle'], [4, 2, 'candle'], [-5, 7, 'tomb'], [5, 7, 'tomb']],
  // (A ring the faeries keep: game/fey/courts.ts.)
  ring: [[3, 0], [3, 1], [2, 2], [1, 3], [0, 3], [-1, 3], [-2, 2], [-3, 1], [-3, 0], [-3, -1], [-2, -2], [-1, -3], [0, -3], [1, -3], [2, -2], [3, -1]].map(([x, y]): [number, number, string] => [x, y, 'mushrooms']),
  // (An army's: game/war/soldiering.ts.)
  army: [
    ...[-9, -6].flatMap((y) => [-12, -9, -6, -3, 3, 6, 9, 12].map((x): [number, number, string] => [x, y, 'tent'])), ...[-3, 0, 3, 6].flatMap((y) => [-12, -10, 10, 12].map((x): [number, number, string] => [x, y, 'tent'])),
    [0, 0, 'campfire'], [-6, 3, 'campfire'], [6, 3, 'campfire'], [-6, -3, 'campfire'], [6, -3, 'campfire'], [0, -6, 'tent'], [2, -4, 'rack'], [-2, -4, 'rack'], [-3, 9, 'wagon'], [1, 9, 'wagon'], [8, 9, 'wagon'], [-1, 8, 'crate'], [4, 9, 'barrel'], [5, 9, 'sack'], [3, 8, 'crate'],
  ],
  // (The wanderer's own company: game/war/warband.ts.)
  company: [...[-6, -3, 0, 3, 6].flatMap((x): [number, number, string][] => [[x, -6, 'tent'], [x, 6, 'tent']]), [0, 0, 'campfire'], [-5, 2, 'campfire'], [-4, -3, 'rack'], [7, 1, 'wagon'], [7, -2, 'wagon'], [6, 3, 'crate'], [5, 4, 'sack'], [-7, 2, 'barrel']],
  store: [[0, 0, 'campfire'], [-2, 0, 'bedroll'], [2, 0, 'bedroll'], [-6, 4, 'crate'], [0, 7, 'barrel'], [6, 5, 'crate'], [6, -6, 'wagon']],
};
/** The things of a store that are burnt or spoilt. */
const STORES = /^(crate|barrel|wagon)$/;
/** Within this (tiles) of the spot, its camp is laid out and its people stand there; within this, the wanderer is there to hold it. */
const NEAR = 90, HOLD = 45;
/** Raiders at what they came for this long (s) have it; beasts longer; the wanderer away this long when they come, they have it. */
const LOOT_S = 240, BEASTS_S = 600, AWAY_S = 900;
/** The time each act takes (s). */
const CUT_S = 60, PATCH_S = 1200, BURN_S = 30, SPOIL_S = 300, PLANT_S = 60;
/** Within this (m) of someone's home, a thing can be left there. */
const HOUSE_M = 15;

export const residentOf = (e: E, id: string): Resident | undefined => [...e.s.people.everyone()].find((r) => r.p.id === id);
const beaten = (r: Resident): boolean => !!r.plight;
const awake = (r: Resident): boolean => r.present && !r.plight && r.where !== 'asleep';
/** A spot's tile. */
export function tileOf(e: E, p: { lon: number; lat: number }): { x: number; y: number } {
  const [mx, my] = e.s.travel.frame.fromLL(p.lon, p.lat);
  return { x: Math.floor(mx / TILE_M), y: Math.floor(-my / TILE_M) };
}
const local = (e: E): boolean => e.s.state.mode === 'local';
const from = (e: QuestEngine, p: { x: number; y: number }): string => compassWord(bearing(p.x - e.s.game.px, e.s.game.py - p.y));

/** Open, dry and empty ground. */
export function open(e: E, x: number, y: number): boolean {
  const m = e.s.game.map, gd = m.loaded(x, y) ? GROUND_TILES[m.groundAt(x, y, null)] : undefined;
  return !!gd && !gd.water && m.passableAt(x, y, null) && m.objectAt(x, y, null) === 0;
}

/** Lays the camp out on the open ground nearest the spot, once; null while it is not near. */
export function lay(e: E, k: Camped): { x: number; y: number } | null {
  const g = e.s.game, sp = k.spot;
  if (!sp || !local(e)) return null;
  if (sp.laid) return sp.laid;
  const c = tileOf(e, sp);
  if (cheb(c, g.px, g.py) > NEAR || !g.map.loaded(c.x, c.y)) return null;
  let best: { x: number; y: number } | null = null, most = -1;
  for (let r = 0; r <= 45 && most < 70; r += 3) for (let a = 0; a < (r ? 12 : 1); a++) {
    const x = c.x + Math.round(Math.cos((a * Math.PI) / 6) * r), y = c.y + Math.round(Math.sin((a * Math.PI) / 6) * r);
    if (!open(e, x, y)) continue;
    let n = 0;
    for (let dy = -8; dy <= 8; dy += 2) for (let dx = -8; dx <= 8; dx += 2) if (open(e, x + dx, y + dy)) n++;
    if (n > most) [best, most] = [{ x, y }, n];
  }
  if (!best) return null;
  sp.laid = best;
  for (const [dx, dy, name] of SETS[sp.set] ?? []) {
    const id = objectId(name), x = best.x + dx, y = best.y + dy;
    if (!id || !open(e, x, y) || (x === g.px && y === g.py)) continue;
    g.map.setObjectAt(x, y, null, id);
    if (sp.set === 'store' && STORES.test(name)) (sp.stores ??= []).push([x, y]);
  }
  // (No room for any of it: one, wherever it will go.)
  if (sp.set === 'store' && !sp.stores) {
    g.map.setObjectAt(best.x, best.y, null, objectId('crate')!);
    sp.stores = [[best.x, best.y]];
  }
  if (sp.set === 'store') k.count = sp.stores!.length;
  g.refresh();
  return best;
}

/**
 * How near (tiles) the wanderer is noticed by robbers: 14 plainly; creeping, about half that or less by
 * their Sneak; and by night about a camp, two thirds, for the fire is in the eyes of whoever is awake.
 */
export function noticeAt(p: Pick<Presence, 'sneaking' | 'sneak' | 'light' | 'veil'>, camp: boolean): number {
  const dark = camp && p.light < 0.35 ? 0.65 : 1, creep = p.sneaking ? Math.max(0.2, 0.55 - p.sneak / 250) : 1;
  return Math.max(2, Math.round(14 * dark * creep * (p.veil ?? 1)));
}

/** A settlement, as a part in a quest. */
export const siteRole = (t: { id: string; name: string; lon: number; lat: number }): RoleRef => ({ kind: 'site', id: t.id, name: t.name, siteId: t.id, siteName: t.name, lon: t.lon, lat: t.lat });

/** One of a spot's people: outlaws, or those who are there honestly. */
export function someone(e: E, key: string, part: string, i: number, trade: string, at: Spot, o: { outlaw?: boolean; sleeps?: boolean } = {}): PlacedPerson {
  const id = `qp:${key}:${part}:${i}`, seed = e.s.o.settings.seed, r = mulberry32(hashString(`${seed}#${id}`)), ci = e.s.townCulture() ?? 0;
  const female = r() < (o.outlaw ? 0.2 : 0.35), nm = personName(ci, female, r), age = 19 + Math.floor(r() * 30);
  return {
    id, name: nm.full, given: nm.given, female, age, culture: ci, people: CULTURES[ci]?.people ?? 'the folk', trade, role: i ? 'member' : 'head', traits: [],
    means: 'poor', household: o.outlaw ? 'a band of outlaws' : `the household of ${nm.full}`, homeId: o.outlaw ? `raid:${key}` : id, ties: [], template: o.outlaw ? 'bandit' : 'craft', day: 0,
    plan: o.sleeps ? [{ from: 0, to: 5, act: 'sleep', place: 'out', at }, { from: 5, to: 22, act: 'work', place: 'out', at }, { from: 22, to: 24, act: 'sleep', place: 'out', at }] : [{ from: 0, to: 24, act: 'work', place: 'out', at }],
    home: at, at, facing: 's', look: lookFor(seed, ci, { female, age }, o.outlaw ? 'rough' : 'plain', mulberry32(hashString(`${seed}#looks#${id}`))),
  };
}

/** Those who hold a camp: made once, about its fire (all but the first asleep by night, or by `up`); its chief someone in particular, if so given. */
export function garrison(e: E, key: string, k: Camped, at: { x: number; y: number }, chief: Partial<PlacedPerson> = {}, up: (i: number) => boolean = (i) => i === 0): void {
  if (k.folk) return;
  const spots = [[1, 1], [-2, 1], [2, -1], [-1, -2], [1, -2], [3, 3], [-3, 3], [4, -2], [-4, -2]];
  k.folk = Array.from({ length: Math.min(spots.length, k.foes?.n ?? 2) }, (_, i) => ({ ...someone(e, key, 'foe', i, i ? 'outlaw' : 'outlaw chief', { x: at.x + spots[i][0], y: at.y + spots[i][1], z: null }, { outlaw: true, sleeps: !up(i) }), ...(i ? {} : chief) }));
}

/** A spot's people stood where they belong while the wanderer is near; those beaten or dead are of it no more. */
export function stand(e: E, k: Camped, at: { x: number; y: number }): Resident[] {
  const g = e.s.game, out: Resident[] = [];
  if (!local(e) || g.z !== null || cheb(at, g.px, g.py) > NEAR) return out;
  k.folk = (k.folk ?? []).filter((p) => {
    if (e.s.people.dead.has(p.id)) return false;
    let r = residentOf(e, p.id);
    if (r && beaten(r)) return false;
    if (!r?.present) r = e.s.people.bring(p, g, p.at ?? { ...at, z: null }, 0, 1, () => g.dice.random()) ?? undefined;
    // (Their plan is for today: one for a day gone by leaves them at its end, abed at noon.)
    if (r) {
      r.p.day = p.day = Math.floor(g.time / 86400);
      out.push(r);
    }
    return true;
  });
  return out;
}

/** The people the quests in hand keep on the map (for the population: game/session-wiring.ts). */
export function deedFolk(e: QuestEngine): PlacedPerson[] {
  const g = e.s.game, out: PlacedPerson[] = [];
  if (!local(e)) return out;
  for (const q of e.active()) for (const k of q.parts[q.parts.length - 1]?.tasks ?? []) {
    if (k.folk && !k.done && k.spot?.laid && cheb(k.spot.laid, g.px, g.py) <= NEAR) out.push(...k.folk);
    if (k.keeper && !k.done && k.spot?.laid && cheb(k.spot.laid, g.px, g.py) <= NEAR) out.push(k.keeper);
    if (k.mates && !k.done && k.spot?.laid && cheb(k.spot.laid, g.px, g.py) <= NEAR) out.push(...k.mates);
    if (k.held?.p && !k.done && k.held.p.at && k.held.p.at.z === g.z && cheb(k.held.p.at, g.px, g.py) <= NEAR) out.push(k.held.p);
  }
  return out;
}

// ---- Protect -----------------------------------------------------------------------------------------

/** Whether the hour is one the task keeps to ([20, 5]: from eight in the evening to five). */
export function inHours(t: number, b: [number, number] | undefined): boolean {
  const h = (t % 86400) / 3600;
  return !b || (b[0] <= b[1] ? h >= b[0] && h < b[1] : h >= b[0] || h < b[1]);
}

const beastsId = (q: Quest, k: QTask, i: number) => `quest:${q.id}:${k.id}:${i}`;

export const protect: TurnCheck = (e, q, k) => {
  const g = e.s.game, now = g.time, at = lay(e, k) ?? k.spot?.laid;
  if (!at || !k.foes) return;
  const here = local(e) && g.z === null && cheb(at, g.px, g.py) <= HOLD, name = k.spot!.name;
  // The one whose place it is, there already.
  if (!k.keeper && k.spot!.keeper) k.keeper = someone(e, `${q.id}:${k.id}`, 'keeper', 0, k.spot!.keeper, { x: at.x + 1, y: at.y + 2, z: null });
  if (k.keeper && here) {
    const r = residentOf(e, k.keeper.id);
    if (!r?.present && !e.s.people.dead.has(k.keeper.id)) e.s.people.bring(k.keeper, g, k.keeper.at!, 0, 3, () => g.dice.random());
  }
  if (k.since === undefined) {
    if (!here || cheb(at, g.px, g.py) > 15) return;
    if (!inHours(now, k.between)) {
      if (!k.told) g.say(`You come to ${name}. Nothing will trouble it by day: be here after dark.`);
      k.told = true;
      return;
    }
    k.since = now;
    const n = k.foes.waves ?? 1, len = k.seconds ?? 0, r = mulberry32(hashString(`${q.seed}#${k.id}#waves`));
    k.waves = Array.from({ length: n }, (_, i) => ({ at: now + (len * (i + 0.25 + r() * 0.5)) / n }));
    e.fact(q, { act: 'holding', where: name });
    g.say(`You take up your watch at ${name}. It must be kept for ${num(Math.round(len / 3600))} hours.`);
  }
  // Those who hold it with the wanderer.
  if (k.allies && !k.mates) k.mates = Array.from({ length: k.allies }, (_, i) => ({ ...someone(e, `${q.id}:${k.id}`, 'mate', i, /^(sv|ar)_/.test(q.template) ? 'spearman' : 'townsman with a spear', { x: at.x - 1 + 2 * i, y: at.y + 2, z: null }), skill: 32 }));
  if (here) for (const p of k.mates ?? []) {
    if (e.s.people.dead.has(p.id) || residentOf(e, p.id)?.present) continue;
    const inv = e.s.people.bring(p, g, p.at!, 0, 2, () => g.dice.random())?.actor.get(Inventory);
    if (inv && !inv.held('right')) inv.put(makeItem('spear', { quality: 'common' }), { at: 'hand', hand: 'right' });
  }
  const waves = k.waves ?? [], dt = Math.min(120, now - (k.looked ?? now));
  k.looked = now;
  const i = waves.findIndex((w) => !w.end), w = waves[i];
  if (w && now >= w.at) {
    if (!w.came) {
      if (here) come(e, q, k, w, i, at);
      else if (now - w.at > AWAY_S) return lost(e, q, k, w, `You were not at ${name} when they came.`);
    }
    if (w.came) {
      const left = attackers(e, q, k, i, at);
      // (Long about it, and never come to blows: they think better of it.)
      if (!left.n || (now - w.at > 5400 && !left.fighting && !left.at)) {
        w.end = 'held';
        k.folk = [];
        e.fact(q, { act: 'held', where: name });
        g.say(waves.some((x) => !x.end) ? 'They are beaten off. It is quiet again, for now.' : 'They are beaten off.');
      } else {
        // (With the wanderer gone from the place, nobody stops them.)
        w.harm = (w.harm ?? 0) + (here ? (left.at ? dt : 0) : now - (w.saw ?? now));
        w.saw = now;
        if (here && left.at && !w.warned) {
          w.warned = true;
          g.say(k.foes.species ? `They are in among what you guard at ${name}!` : `They have reached ${name}, and are helping themselves!`);
        }
        if (w.harm >= (here ? (k.foes.species ? BEASTS_S : LOOT_S) : AWAY_S)) return lost(e, q, k, w, k.foes.species ? `They take what they came for from ${name}.` : `They make off with what they can carry from ${name}.`);
      }
    }
  }
  if (now - k.since >= (k.seconds ?? 0) && waves.every((x) => !!x.end) && q.state === 'active') {
    k.done = true;
    e.fact(q, { act: 'kept', where: name });
    g.say(`Your watch at ${name} is over, and it stands.`);
  }
};

/** A coming of robbers or beasts, out of the dark: the wanderer is roused for it. */
function come(e: QuestEngine, q: Quest, k: QTask, w: NonNullable<QTask['waves']>[number], i: number, at: { x: number; y: number }): void {
  const g = e.s.game, foes = k.foes!, roll = () => g.dice.random();
  let text: string;
  if (foes.species) {
    if (!placeBeasts(e.s, beastsId(q, k, i), foes.species, k.spot!, foes.n)) return;
    const sp = SPECIES_BY_ID.get(foes.species);
    text = foes.n > 1 ? `Eyes in the dark: ${num(foes.n)} ${sp?.plural ?? 'beasts'}, close by.` : `Something moves in the dark, close by: ${an(sp?.name ?? 'beast')}.`;
  } else {
    const list = Array.from({ length: foes.n }, (_, j) => someone(e, `${q.id}:${k.id}`, `raider${i}`, j, 'outlaw', { x: at.x + (j % 3) - 1, y: at.y + 1 + (j % 2), z: null }, { outlaw: true }));
    const got: Resident[] = [];
    for (const p of list) {
      const r = e.s.people.summon(p, g, { ...at, z: null }, 22, 32, roll) ?? e.s.people.bring(p, g, { ...at, z: null }, 24, 34, roll);
      if (r) got.push(r);
    }
    if (!got.length) return;
    k.folk = got.map((r) => r.p);
    // Those who stand with the wanderer go for them, one each.
    (k.mates ?? []).map((p) => residentOf(e, p.id)).forEach((r, j) => {
      if (!r?.present || r.plight) return;
      const foe = got[j % got.length];
      e.s.strife.start(r, 'kill', foe.p.id, g.time);
      if (!foe.fight) e.s.strife.start(foe, 'kill', r.p.id, g.time);
    });
    text = `Figures are coming from the ${from(e, got[0])}, ${num(got.length)} of them, and they are not travellers.`;
  }
  w.came = true;
  w.saw = g.time;
  g.say(text);
  e.s.rouse('You are not alone.');
}

/** Those of a coming still about, and whether any are at what they came for. */
function attackers(e: QuestEngine, q: Quest, k: QTask, i: number, at: { x: number; y: number }): { n: number; at: boolean; fighting: boolean } {
  if (k.foes?.species) {
    const all = [...e.s.fauna.all()].filter((a) => a.g.id === beastsId(q, k, i) && !a.health?.dead && cheb(a, at.x, at.y) <= 40);
    return { n: all.length, at: all.some((a) => !a.fight && cheb(a, at.x, at.y) <= 12), fighting: all.some((a) => !!a.fight) };
  }
  let n = 0, there = false, fighting = false;
  k.folk = (k.folk ?? []).filter((p) => {
    const r = residentOf(e, p.id);
    if (e.s.people.dead.has(p.id) || (r && beaten(r))) return false;
    n++;
    if (r?.fight) fighting = true;
    if (r?.present && !r.fight && cheb(r, at.x, at.y) <= 4) there = true;
    return true;
  });
  return { n, at: there, fighting };
}

/** A coming that got what it wanted: half of them or more, and the work has failed; fewer, and the pay is halved. */
function lost(e: QuestEngine, q: Quest, k: QTask, w: NonNullable<QTask['waves']>[number], said: string): void {
  w.end = 'lost';
  w.came = true;
  k.folk = [];
  if (!q.spoilt.includes('clean')) q.spoilt.push('clean');
  e.s.game.say(said);
  const n = k.waves?.length ?? 1, gone = (k.waves ?? []).filter((x) => x.end === 'lost').length;
  if (gone * 2 > n || n === 1) return e.close(q, 'failed', `${k.spot!.name} was not kept`);
  q.payFactor = (q.payFactor ?? 1) * 0.5;
  e.fact(q, { act: 'half-lost', where: k.spot!.name });
}

// ---- Rescue ------------------------------------------------------------------------------------------

export const rescue: TurnCheck = (e, q, k) => {
  const g = e.s.game, h = k.held, who = k.role ? q.roles[k.role] : null;
  if (!h || !who || !local(e)) return;
  if (h.how === 'bound') {
    const at = lay(e, k);
    if (!at) return;
    garrison(e, `${q.id}:${k.id}`, k, at);
    h.p ??= captive(e, q, k, { x: at.x - 4, y: at.y - 1, z: null });
    stand(e, k, at);
  } else if (!h.p) {
    // Hurt in a ruin: in the first of its rooms beyond the entrance that the wanderer comes near.
    const r = e.s.below.roomsAbout().filter((x) => x.place === k.place && x.n > 1).find((x) => g.map.loaded(x.x, x.y));
    if (!r) return;
    for (let y = r.y; y < r.y + r.h && !h.p; y++) for (let x = r.x; x < r.x + r.w && !h.p; x++) if (g.map.passableAt(x, y, r.z) && g.map.objectName(x, y, r.z) === 'none' && !(x === g.px && y === g.py)) h.p = captive(e, q, k, { x, y, z: r.z });
    if (!h.p) return;
  }
  const p = h.p!, spot = p.at!;
  if (g.z !== spot.z || cheb(spot, g.px, g.py) > NEAR) return;
  let r = residentOf(e, p.id);
  if (!r?.present) r = e.s.people.bring(p, g, spot, 0, 1, () => g.dice.random()) ?? undefined;
  if (!r) return;
  // Held where they are until they are freed.
  if (h.how === 'bound' && r.plight !== 'bound') {
    Object.assign(r, { fight: null, plight: 'bound', plightAt: g.time, where: 'bound', path: null });
  } else if (h.how === 'hurt') {
    r.kept = 'wait';
    if (!r.fight) r.where = 'hurt';
  }
  if (!h.seen && g.isVisible(r.x, r.y)) {
    h.seen = true;
    e.fact(q, { act: 'found', what: whoOf(who) });
    const him = q.words[`${k.role}Him`] ?? 'them';
    g.say(h.how === 'bound' ? `There is ${whoOf(who)}, tied hand and foot. Get to ${him} and cut ${him} loose.` : `${cap(whoOf(who))} lies against the wall, hurt but breathing. Get to ${him}, and see to the wounds.`);
  }
};

/** The one to be freed: of the giver's people. */
function captive(e: QuestEngine, q: Quest, k: QTask, at: Spot): PlacedPerson {
  const who = q.roles[k.role!]!, p = someone(e, `${q.id}:${k.id}`, 'captive', 0, 'traveller', at), female = !!q.words.captiveFemale;
  const ci = Number(q.words.captiveCulture ?? p.culture), seed = e.s.o.settings.seed;
  return { ...p, id: who.id, name: who.given ?? p.given, given: who.given ?? p.given, female, culture: ci, people: CULTURES[ci]?.people ?? p.people, homeId: who.id, household: `one of ${q.giver.siteName ?? 'the country'}'s people`, look: lookFor(seed, ci, { female, age: p.age }, 'rough', mulberry32(hashString(`${seed}#looks#${who.id}`))) };
}

/** The quest and task holding a person captive, if they are a quest's captive (game/law/justice.ts asks). */
export function captiveTask(e: QuestEngine, id: string): { q: Quest; k: QTask } | null {
  for (const q of e.active()) for (const k of q.parts[q.parts.length - 1]?.tasks ?? []) if (k.type === 'rescue' && !k.done && k.held?.p?.id === id) return { q, k };
  return null;
}

/** Frees them: on their feet, and with the wanderer from here. */
export function freed(e: QuestEngine, q: Quest, k: QTask): string {
  const g = e.s.game, p = k.held!.p!, r = residentOf(e, p.id);
  if (!r) return '';
  Object.assign(r, { fight: null, plight: undefined, plightAt: undefined, where: 'home', path: null, kept: 'follow' });
  q.escort = { ward: p, mode: 'follow', movedAt: g.time };
  k.done = true;
  e.s.people.opinions.add(p.id, p.name, 'freed me', 60, g.time, 365);
  e.s.reputation.deed('hero', 3, 2, undefined, undefined, `freed ${p.given}`);
  e.fact(q, { act: 'freed', who: p.given });
  return k.held!.how === 'bound' ? `You cut the ropes, and ${p.given} gets up, rubbing ${p.female ? 'her' : 'his'} wrists. "I had given up hoping. Lead on, quickly."` : `You bind the worst of it, and get ${p.given} standing. "Slowly," ${p.female ? 'she' : 'he'} says. "But I can walk."`;
}

// ---- Sabotage ----------------------------------------------------------------------------------------

export const sabotage: TurnCheck = (e, q, k) => {
  if (!k.spot) return;
  const at = lay(e, k);
  if (!at) return;
  garrison(e, `${q.id}:${k.id}`, k, at);
  const about = stand(e, k, at);
  // Seen at it, or fought: not done in secret.
  if (about.some((r) => r.fight?.foe === 'player') && !q.spoilt.includes('secret')) {
    q.spoilt.push('secret');
    e.fact(q, { act: 'noticed', where: k.spot.name });
  }
};

/** A store within reach. */
const storeBeside = (e: QuestEngine, k: QTask): [number, number] | undefined => k.spot?.stores?.find(([x, y]) => e.s.game.z === null && cheb({ x, y }, e.s.game.px, e.s.game.py) <= 1);

// ---- What is done from the skill menu ----------------------------------------------------------------

export interface DeedAct { q: Quest; k: QTask; what: 'free' | 'burn' | 'spoil' | 'plant'; label: string; why: string | null }

/** What can be done for the quests in hand where the wanderer stands. */
export function deedActs(e: QuestEngine): DeedAct[] {
  const g = e.s.game, out: DeedAct[] = [];
  if (!local(e)) return out;
  for (const q of e.active()) for (const k of q.parts[q.parts.length - 1]?.tasks ?? []) {
    if (k.done) continue;
    if (k.type === 'rescue' && k.held?.p) {
      const r = residentOf(e, k.held.p.id);
      if (r?.present && r.z === g.z && cheb(r, g.px, g.py) <= 1) out.push({ q, k, what: 'free', label: k.held.how === 'bound' ? `Cut ${r.p.given} loose (a minute)` : `See to ${r.p.given}'s wounds and get ${r.p.female ? 'her' : 'him'} up (Medicine, twenty minutes)`, why: null });
    }
    if (k.type !== 'sabotage') continue;
    if (storeBeside(e, k)) out.push({ q, k, what: 'spoil', label: 'Spoil these stores quietly (five minutes)', why: null }, { q, k, what: 'burn', label: 'Set these stores alight (quick, but the blaze will rouse the camp)', why: null });
    const home = k.item && k.role ? q.roles[k.role] : null;
    if (home?.lon !== undefined && g.z === null) {
      const [lon, lat] = e.s.travel.party();
      if (metres({ lon, lat }, { lon: home.lon, lat: home.lat! }) <= HOUSE_M) out.push({ q, k, what: 'plant', label: `Leave the ${e.inv?.d.items.find((i) => i.uid === k.item)?.name ?? 'thing'} here, where it will be found (Sleight of hand)`, why: e.inv?.d.items.some((i) => i.uid === k.item) ? null : 'You do not have it with you.' });
    }
  }
  return out;
}

/** Does one of them. */
export async function doDeed(e: QuestEngine, d: DeedAct): Promise<void> {
  const g = e.s.game, { q, k } = d, a = e.s.player;
  const secs = { free: k.held?.how === 'hurt' ? PATCH_S : CUT_S, burn: BURN_S, spoil: SPOIL_S, plant: PLANT_S }[d.what];
  const store = storeBeside(e, k);
  if (!a || !(await e.s.field.work(secs, { free: 'Freeing them', burn: 'Setting a fire', spoil: 'Spoiling the stores', plant: 'Leaving it to be found' }[d.what])).done || k.done || q.state !== 'active') return;
  if (d.what === 'free') {
    if (k.held?.how === 'hurt') {
      const r = check(a, 'medicine', { difficulty: DC.easy, now: g.time });
      if (!r.ok && r.grade !== 'near') return void g.say('The bleeding starts again as you work. You will have to begin once more.');
    }
    g.say(freed(e, q, k));
  } else if (d.what === 'plant') {
    const it = e.inv?.d.items.find((i) => i.uid === k.item), home = q.roles[k.role!]!, seen = e.s.justice.seers(g.px, g.py, g.z);
    if (it) e.inv!.drop(it.uid);
    k.done = true;
    a.changed();
    if (seen.length && !check(a, 'sleight', { difficulty: DC.hard, now: g.time }).ok) {
      q.spoilt.push('secret');
      q.payFactor = (q.payFactor ?? 1) * 0.5;
      for (const r of seen) e.s.people.opinions.add(r.p.id, r.p.name, `saw you creeping about ${whoOf(home)}'s house`, -20, g.time, 60, false);
      const town = e.s.justice.settlement();
      if (town) e.s.law.crime(town, 'trespass', whoOf(home), seen.length, g.time);
      e.fact(q, { act: 'noticed', where: `${whoOf(home)}'s house` });
      g.say(`You leave it there, but you were seen about ${whoOf(home)}'s house, and it will be remembered.`);
    } else {
      e.fact(q, { act: 'planted', where: `${whoOf(home)}'s house` });
      g.say(`You leave it where it will be found, and nobody sees you do it.`);
    }
  } else if (store) {
    const [x, y] = store, what = g.map.objectName(x, y, null) ?? 'store';
    g.map.setObjectAt(x, y, null, d.what === 'burn' ? objectId('fire_out') ?? 0 : 0);
    k.spot!.stores = k.spot!.stores!.filter((s) => s !== store);
    k.got = (k.got ?? 0) + 1;
    g.say(d.what === 'burn' ? `The ${what} goes up with a roar.` : `You cut, scatter and foul it until nothing in the ${what} is worth having.`);
    if (d.what === 'burn') rouseCamp(e, q, k);
    if (!k.spot!.stores.length) {
      k.done = true;
      e.fact(q, { act: 'spoilt', where: k.spot!.name });
      g.say(`There is nothing left worth keeping at ${k.spot!.name}: that is done for "${q.title}".`);
    }
  }
  g.refresh();
  e.s.redraw();
}

/** The blaze wakes the camp, and those near enough come for whoever set it. */
function rouseCamp(e: QuestEngine, q: Quest, k: QTask): void {
  const g = e.s.game, up = (k.folk ?? []).map((p) => residentOf(e, p.id)).filter((r): r is Resident => !!r?.present && !r.plight && !r.fight && cheb(r, g.px, g.py) <= 25);
  if (!q.spoilt.includes('secret')) q.spoilt.push('secret');
  if (!up.length) return;
  g.say(up.some((r) => !awake(r)) ? '"Fire! The stores!" The sleepers are on their feet, and they have seen you.' : '"Fire! There, by the stores!" They have seen you.');
  for (const r of up) e.s.strife.start(r, 'kill', 'player', g.time);
}
