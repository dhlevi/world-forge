/**
 * Escort (docs/design/quests.md, the task types: Escort or guide; decided 28 November 2026): a
 * person seen safely to a place. The check of the type (game/quests/checks.ts), and what it does to
 * the person in the world.
 *
 * - **Following.** Once the quest is under way the person follows the wanderer on the local map,
 *   keeping a step or two behind, and goes along on the travel map (set down beside the wanderer
 *   again on coming back to the local map). While they follow, the population leaves them out of the
 *   run of their day (`Resident.kept`, world/population.ts).
 * - **Asked in a talk** to wait where they stand, to come along again, or to go on by the road
 *   alone. Left waiting two days, they go on alone. Alone, they arrive after the walk, by the road;
 *   the farther, the likelier robbers meet them. Nothing is owed for an escort not given.
 * - **What fails it:** their death (the role's `fail` policy, game/quests/world.ts), or their being
 *   lost: fallen far behind (30 tiles) and not found again within the hour. Robbers who take from
 *   the wanderer while the person is along rob them too: the pay and the regard are halved, and it is
 *   no longer clean; it is not failed.
 * - **Done** when they come to the place (within the town's reach, by its size) with the wanderer.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { TILE_M } from '@worldforge/core/local/chunk';
import { bearing, cap, compassWord } from '../../util';
import type { Resident } from '../../world/population';
import type { PlacedPerson } from '../../worker/protocol';
import type { Handover, TurnCheck } from './checks';
import type { QuestEngine } from './engine';
import { metres } from './geo';
import { whoOf, type EscortState, type QTask, type Quest, type RoleRef } from './model';
import { CULTURES } from '@worldforge/core/names/cultures';
import { lookFor } from '../../worker/people';

/** Fallen this far behind (tiles), the person is apart; found again this near, with the wanderer once more. */
const LOST_TILES = 30, FOUND_TILES = 8;
/** Apart this long (s), they are lost; left waiting this long, they go on alone. */
const LOST_S = 3600, WAIT_S = 2 * 86400;
/** Within this many tiles of where they wait, they are set down there. */
const WAIT_NEAR = 120;
/** How near the place (m) counts as come to it, by its size. */
const ARRIVE_M: Record<string, number> = { hamlet: 400, village: 600, town: 1000, city: 1800 };
/** Walking alone by the road: km an hour, and how much longer the road is than the straight way. */
const WALK_KMH = 4, ROAD_WINDS = 1.3;

const cheb = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** The person escorted on the map, if they are there. */
function residentOf(e: QuestEngine, id: string): Resident | undefined {
  for (const r of e.s.people.everyone()) if (r.p.id === id) return r;
  return undefined;
}

/** The roles of an escort task: the person, and the place they are going. */
function rolesOf(q: Quest, k: QTask): { ward: RoleRef; dest: RoleRef } | null {
  const ward = k.role ? q.roles[k.role] : null, dest = k.deliverTo ? q.roles[k.deliverTo] : null;
  return ward?.kind === 'person' && dest?.lon !== undefined ? { ward, dest } : null;
}

/** The escort task of the part under way, if any. */
function escortTask(q: Quest): QTask | undefined {
  return q.parts[q.parts.length - 1]?.tasks.find((k) => k.type === 'escort' && !k.done);
}

/** A tile's place in the world. */
function lonLat(e: QuestEngine, x: number, y: number): { lon: number; lat: number } {
  const [lon, lat] = e.s.travel.frame.toLL([(x + 0.5) * TILE_M, -(y + 0.5) * TILE_M]);
  return { lon, lat };
}

/** The check of an escort, each turn. */
export const escort: TurnCheck = (e, q, k, here) => {
  const rr = rolesOf(q, k);
  if (!rr) return;
  const g = e.s.game, name = cap(whoOf(rr.ward));
  if (!q.escort && rr.ward.id.startsWith('captive:')) {
    // A captive ransomed (a war job of the deep, U6): let go to the wanderer by those who held them.
    q.escort = { ward: captive(e, q, rr.ward), mode: 'follow', movedAt: g.time, travelling: true };
    e.fact(q, { act: 'set-out', who: whoOf(rr.ward), where: rr.dest.name });
    g.say(`The ransom is counted, and ${name} is brought out to you, thin and blinking, the marks of chains on ${q.words.captiveFemale ? 'her' : 'his'} wrists. Now to bring ${q.words.captiveFemale ? 'her' : 'him'} home to ${rr.dest.name}.`);
    return;
  }
  if (!q.escort) {
    // Under way: they fall in beside the wanderer.
    const r = residentOf(e, rr.ward.id);
    if (!r) return;
    q.escort = { ward: JSON.parse(JSON.stringify(r.p)) as PlacedPerson, mode: 'follow', movedAt: g.time };
    r.kept = 'follow';
    e.fact(q, { act: 'set-out', who: whoOf(rr.ward), where: rr.dest.name });
    g.say(`${name} falls in beside you, ready for the road to ${rr.dest.name}.`);
  }
  const es = q.escort;
  if (es.mode === 'follow') follow(e, q, k, es, rr.ward, rr.dest, here);
  else if (es.mode === 'wait') waiting(e, q, es, rr.ward, rr.dest);
  else if (es.mode === 'alone' && es.arrives !== undefined && g.time >= es.arrives) arrivedAlone(e, q, k, es, rr.ward, rr.dest);
};

function follow(e: QuestEngine, q: Quest, k: QTask, es: EscortState, ward: RoleRef, dest: RoleRef, here: { lon: number; lat: number }): void {
  const s = e.s, g = s.game, now = g.time, name = cap(whoOf(ward));
  // On the travel map (or in a town's view), they go along with the party.
  if (s.state.mode !== 'local') {
    es.travelling = true;
    es.apart = undefined;
    es.ward.at = null;
    arrive(e, q, k, es, ward, dest, here, true);
    return;
  }
  const me = { x: g.px, y: g.py, z: g.z };
  let r = residentOf(e, ward.id);
  if (es.travelling || !r?.present) {
    // Come onto the local map with the wanderer: set down beside them.
    r = s.people.bring(es.ward, g, me, 1, 3, () => g.dice.random()) ?? undefined;
    if (!r) return;
    es.travelling = false;
    es.movedAt = now;
  }
  r.kept = 'follow';
  // Keeping up: about a step for each step's time since they last moved, while more than a tile off.
  if (!r.fight && !r.plight) {
    let steps = Math.min(8, Math.max(1, Math.round((now - (es.movedAt ?? now)) / 1.2)));
    while (steps-- > 0 && cheb(r, me) > 1) if (!s.people.chase(r, g, me)) break;
  }
  es.movedAt = now;
  es.ward.at = { x: r.x, y: r.y, z: r.z };
  const d = cheb(r, me);
  if (d > LOST_TILES) {
    if (es.apart === undefined) {
      es.apart = now;
      g.say(`${name} has fallen behind, somewhere to the ${compassWord(bearing(r.x - g.px, g.py - r.y))}. Go back for them before they are lost.`);
    } else if (now - es.apart > LOST_S) {
      e.close(q, 'failed', `${whoOf(ward)} was lost on the way`);
      return;
    }
  } else if (es.apart !== undefined && d <= FOUND_TILES) {
    es.apart = undefined;
    g.say(`${name} catches up with you.`);
  }
  if (d <= FOUND_TILES) arrive(e, q, k, es, ward, dest, here, true);
}

/** Come to the place with the wanderer: done (the part settles, and the pay follows). */
function arrive(e: QuestEngine, q: Quest, k: QTask, es: EscortState, ward: RoleRef, dest: RoleRef, here: { lon: number; lat: number }, together: boolean): void {
  if (!together || metres(here, { lon: dest.lon!, lat: dest.lat! }) > (ARRIVE_M[q.words.destTier ?? ''] ?? 800)) return;
  k.done = true;
  es.mode = 'arrived';
  const r = residentOf(e, ward.id);
  if (r) {
    r.kept = undefined;
    r.gone = true;
  }
  e.fact(q, { act: 'escorted', who: whoOf(ward), where: dest.name });
  e.s.game.say(`You have brought ${whoOf(ward)} safely to ${dest.name}${es.robbed ? ', if poorer than they set out' : ''}.`);
}

function waiting(e: QuestEngine, q: Quest, es: EscortState, ward: RoleRef, dest: RoleRef): void {
  const s = e.s, g = s.game;
  if (!es.wait) return;
  if (g.time - (es.since ?? g.time) > WAIT_S) {
    setOffAlone(e, q, es, ward, dest);
    g.say(`Word reaches you that ${whoOf(ward)}, tired of waiting, has set off alone for ${dest.name}.`);
    return;
  }
  if (s.state.mode !== 'local' || cheb(es.wait, { x: g.px, y: g.py }) > WAIT_NEAR) return;
  const at = { x: es.wait.x, y: es.wait.y, z: es.wait.z };
  let r = residentOf(e, ward.id);
  if (!r?.present) r = s.people.bring({ ...es.ward, at }, g, at, 0, 1, () => g.dice.random()) ?? undefined;
  if (r) r.kept = 'wait';
  es.ward.at = at;
}

/** Sent on alone (or tired of waiting): they make their own way by the road, and arrive in time. */
function setOffAlone(e: QuestEngine, q: Quest, es: EscortState, ward: RoleRef, dest: RoleRef): void {
  const g = e.s.game, from = es.mode === 'wait' && es.wait ? es.wait : (() => {
    const [lon, lat] = e.s.travel.party();
    return { lon, lat };
  })();
  const km = metres(from, { lon: dest.lon!, lat: dest.lat! }) / 1000;
  es.mode = 'alone';
  es.since = g.time;
  // (Over the sea, by the next ship: a day's wait for one, and the voyage.)
  es.arrives = g.time + (q.template === 'sea_escort' ? 86400 + ((km * 1.25) / 140) * 86400 : ((km * ROAD_WINDS) / WALK_KMH) * 3600);
  es.robbedAlone = mulberry32(hashString(`${q.id}#alone#${Math.floor(g.time)}`))() < Math.min(0.45, Math.max(0.05, km * 0.012));
  es.apart = undefined;
  const r = residentOf(e, ward.id);
  if (r) {
    r.kept = undefined;
    r.gone = true;
  }
  e.fact(q, { act: 'alone', who: whoOf(ward), where: dest.name });
}

/** Arrived alone: the escort is ended, and nothing is owed; robbed on the way, they think the worse of the wanderer. */
function arrivedAlone(e: QuestEngine, q: Quest, k: QTask, es: EscortState, ward: RoleRef, dest: RoleRef): void {
  k.done = true;
  k.outcome = 'alone';
  es.mode = 'arrived';
  q.payFactor = 0;
  if (es.robbedAlone) e.s.people.opinions.add(ward.id, ward.name, 'sent me on alone, to be robbed', -10, e.s.game.time, 60);
  e.fact(q, { act: 'arrived-alone', who: whoOf(ward), where: dest.name, why: es.robbedAlone ? 'robbed' : undefined });
}

/** In a talk with the person escorted: wait here, come along again, or go on alone. */
export const escortTalk: Handover = {
  offer(_e, q, k, who, id) {
    const rr = rolesOf(q, k), es = q.escort;
    if (!rr || !es || who.personId !== rr.ward.id || (es.mode !== 'follow' && es.mode !== 'wait')) return [];
    return [
      es.mode === 'follow' ? { id: `${id}:wait`, label: 'Wait here for me.' } : { id: `${id}:come`, label: 'Come with me again.' },
      { id: `${id}:alone`, label: `Go on to ${rr.dest.name} by the road alone.` },
    ];
  },
  act(e, q, k, opt) {
    const rr = rolesOf(q, k), es = q.escort, g = e.s.game;
    if (!rr || !es) return '';
    const r = residentOf(e, rr.ward.id), name = cap(whoOf(rr.ward));
    if (opt === 'wait' && es.mode === 'follow' && r) {
      es.mode = 'wait';
      es.since = g.time;
      es.wait = { x: r.x, y: r.y, z: r.z, ...lonLat(e, r.x, r.y) };
      es.apart = undefined;
      r.kept = 'wait';
      r.path = null;
      e.fact(q, { act: 'waits', who: whoOf(rr.ward) });
      e.say(`${name} will wait here for you, but not for ever.`);
      return null;
    }
    if (opt === 'come' && es.mode === 'wait') {
      es.mode = 'follow';
      es.movedAt = g.time;
      es.wait = undefined;
      if (r) r.kept = 'follow';
      e.say(`${name} gathers their things and follows you.`);
      return null;
    }
    if (opt === 'alone') {
      setOffAlone(e, q, es, rr.ward, rr.dest);
      e.say(`${name} sets off alone for ${rr.dest.name}. You owe each other nothing now.`);
      return null;
    }
    return '';
  },
};

/** Those escorted going along with the wanderer now (following: on the travel map and aboard, they go along): the wanderer's party, for a ship's fares (game/voyages.ts). */
export function companionsOf(e: QuestEngine): PlacedPerson[] {
  return e.active().filter((q) => q.escort?.mode === 'follow' && escortTask(q)).map((q) => q.escort!.ward);
}

/** The people escorted, for the population to keep in the world: those following, and those waiting near the wanderer. */
export function wardsOf(e: QuestEngine): PlacedPerson[] {
  const g = e.s.game, out: PlacedPerson[] = [];
  for (const q of e.active()) {
    const es = q.escort;
    if (!es || !escortTask(q)) continue;
    if (es.mode === 'follow') out.push(es.ward);
    else if (es.mode === 'wait' && es.wait && cheb(es.wait, { x: g.px, y: g.py }) <= WAIT_NEAR) out.push(es.ward);
  }
  return out;
}

/** The wanderer robbed: one escorted with them is robbed too, the pay and regard halved, and it is not clean. */
export function escortRobbed(e: QuestEngine, q: Quest): void {
  const es = q.escort, k = escortTask(q);
  if (!es || !k || es.mode !== 'follow' || es.robbed) return;
  es.robbed = true;
  q.payFactor = (q.payFactor ?? 1) * 0.5;
  if (!q.spoilt.includes('clean')) q.spoilt.push('clean');
  const ward = k.role ? q.roles[k.role] : null;
  e.fact(q, { act: 'ward-robbed', who: whoOf(ward) });
  e.s.game.say(`The robbers take what ${whoOf(ward)} carried, too.`);
}

/** A quest closed (failed, overtaken): the person escorted goes their own way. */
export function releaseWard(e: QuestEngine, q: Quest): void {
  const es = q.escort;
  if (!es) return;
  const r = residentOf(e, es.ward.id);
  if (r) {
    r.kept = undefined;
    r.gone = true;
  }
}

/** A captive freed by a ransom (game/quests/templates.ts, war_ransom): a person of the giver's people, worn by captivity. */
function captive(e: QuestEngine, q: Quest, ward: RoleRef): PlacedPerson {
  const ci = Number(q.words.captiveCulture ?? 0), female = !!q.words.captiveFemale, seed = e.s.o.settings.seed;
  const r = mulberry32(hashString(`${ward.id}#freed`)), age = 18 + Math.floor(r() * 35);
  const here = { x: e.s.game.px, y: e.s.game.py, z: e.s.game.z };
  return {
    id: ward.id, name: ward.given ?? 'the captive', given: ward.given ?? 'the captive', female, age, culture: ci, people: CULTURES[ci]?.people ?? 'deep folk',
    trade: 'freed captive', role: 'member', traits: [], means: 'poor', household: 'a captive freed', homeId: ward.id, homeName: ward.siteName ?? 'home', ties: [],
    template: 'labour', day: 0, plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: here }], home: here, at: null, facing: 's',
    look: lookFor(String(seed), ci, { female, age }, 'rough', r),
  };
}
