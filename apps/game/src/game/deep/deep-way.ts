/**
 * The way through the deep (game/deep/deep.ts; docs/design/underworld.md): crossing its seas (ferry, hired
 * boat, raft, the long way round), its caravans, and a journey planned from stop to stop, with the
 * food and water it will take and what lies ahead.
 */
import type { CrossBy, Crossing, CrossOption, Deep, Leg, LL } from './deep';
import { Inventory } from '../../actors/items/inventory';
import { Needs } from '../../actors/needs';
import { ITEM } from '../../actors/items/defs';
import { makeItem } from '../../actors/items/item';
import { moneyWords } from '../quests/words';

/** Kilometres of a deep cave's long stair down to the cavern it names (some four hours). */
export const CAVE_WAY_KM = 10;
/** Kilometres an hour across a sunless sea by each way (the wait for a ferry, and building a raft, apart). */
// (Boatmen and ferry crews row in shifts, day and night.)
export const SEA_KMH: Record<Exclude<CrossBy, 'walk'>, number> = { boat: 3.5, raft: 2.5, hire: 8, ferry: 7 };
/** Hours to lash a raft of drift fungus; the ferry's hours apart; and the fares (copper). */
export const RAFT_H = 5, FERRY_EVERY_H = 6;
export const FERRY_FARE = 5, HIRE_BASE = 20, HIRE_PER_KM = 0.5;
/** Hours (at most) of a stretch of a crossing. */
export const CROSS_STRETCH_H = 3;

/** A crossing of a sea from one tunnel's shore to another's: across the water as the chord, round the shore as the arc (winding). */
export function crossingAt(dp: Deep, node: number, from: number, to: number): Crossing {
  const r = dp.atlas?.places[node]?.r ?? 100;
  let th = from >= 0 ? Math.abs(dp.heading(from, node) - dp.heading(to, node)) : Math.PI / 2;
  if (th > Math.PI) th = 2 * Math.PI - th;
  const chord = Math.max(0.3 * r, 2 * r * Math.sin(th / 2)), arc = Math.max(0.5 * r, r * th) * 1.25;
  return { node, from, to, chord: Math.round(chord * 10) / 10, arc: Math.round(arc * 10) / 10 };
}

/** Hours a stretch of a crossing takes (the ferry's wait, or building the raft, in the first). */
export function stretchHours(dp: Deep, l: Leg): number {
  const c = l.cross!, by = c.by!, n = l.parts ?? 1;
  if (by === 'walk') return crossHours(dp, c, by) / n;
  const ride = c.chord / SEA_KMH[by] / n;
  return ride + (l.part === 1 ? (by === 'raft' ? RAFT_H : by === 'ferry' ? c.wait ?? 0 : 0) : 0);
}

/** Hours a crossing takes by a way (the ferry's wait, and building a raft, counted). */
export function crossHours(dp: Deep, c: Crossing, by: CrossBy): number {
  if (by === 'walk') return c.arc * dp.hoursPerKm('tunnel');
  const ride = c.chord / SEA_KMH[by];
  if (by === 'raft') return RAFT_H + ride;
  if (by === 'ferry') return (c.wait ?? ferryWait(dp, )) + ride;
  return ride;
}

/** Hours until the next ferry sails (every six hours, from midnight). */
export function ferryWait(dp: Deep): number {
  const h = (dp.s.game.time % 86400) / 3600;
  return Math.ceil(h / FERRY_EVERY_H - 1e-9) * FERRY_EVERY_H - h;
}

/** The ways across a sea, as offered at its landing. */
export function crossOptions(dp: Deep, c: Crossing): CrossOption[] {
  const sea = dp.atlas?.places[c.node]?.sea ?? {}, folk = sea.people ?? 'deep folk', have = dp.copper();
  const hire = Math.round(HIRE_BASE + c.chord * HIRE_PER_KM);
  const opt = (by: CrossBy, label: string, cost: number, ok: boolean, why?: string): CrossOption => ({ by, label, hours: crossHours(dp, c, by), cost, ok: ok && have >= cost, ...(!ok ? { why } : have < cost ? { why: `you have ${moneyWords(have)}` } : {}) });
  return [
    opt('ferry', `Take the ferry of the ${folk}`, FERRY_FARE, !!sea.ferry, 'no ferry sails from here'),
    opt('hire', `Hire a boat and a boatman of the ${folk}`, hire, !!sea.hire, 'no boatmen here'),
    opt('boat', 'Take the boat left at the landing, and row yourself across', 0, !!sea.boat, 'no boat is here'),
    opt('raft', 'Lash a raft of drift fungus, and paddle across', 0, true),
    opt('walk', 'Walk the long way round by the shore', 0, true),
  ];
}

/** The way across in stretches of a few hours each (so that hunger, thirst and weariness are seen to on the way). */
export function stretches(dp: Deep, c: Crossing, by: CrossBy): void {
  c.by = by;
  const leg = dp.legs[0];
  if (leg?.cross !== c) return;
  const km = by === 'walk' ? c.arc : c.chord, parts = Math.max(1, Math.ceil(crossHours(dp, c, by) / CROSS_STRETCH_H));
  const out: Leg[] = [];
  for (let i = 1; i <= parts; i++) out.push({ km: km / parts, kind: by === 'walk' ? 'tunnel' : 'sea', cross: c, part: i, parts });
  dp.legs.splice(0, 1, ...out);
}

/**
 * A caravan from the city the party is in to the city it is bound for (both of realms that do not
 * turn the wanderer away): when it leaves (every two days, at the sixth hour) and its fare. Null:
 * none goes that way.
 */
export function caravanOffer(dp: Deep): { to: string; fare: number; waitH: number } | null {
  const at = dp.at, a = dp.atlas, pol = dp.s.politics;
  if (!at || !('v' in at) || at.v[0] !== 'n' || !dp.dest || dp.dest[0] !== 'n' || dp.caravan || !a || !pol) return null;
  const from = a.places[Number(at.v.slice(1))], to = a.places[Number(dp.dest.slice(1))];
  if (!from?.city || !to?.city || !dp.legs.length) return null;
  for (const p of [from, to]) {
    const r = pol.realm(p.realmId);
    if (r && pol.welcomeBy(r).welcome === 'hostile') return null;
  }
  const o = outlook(dp, );
  if (!o) return null;
  const h = (dp.s.game.time / 3600) % 48, waitH = (h <= 6 ? 6 - h : 54 - h);
  return { to: to.city.name, fare: Math.round(10 + o.km * 0.15), waitH };
}

/** Joins the caravan to the city the party is bound for: pays, waits for it to leave, and goes. */
export function joinCaravan(dp: Deep): boolean {
  const o = caravanOffer(dp, ), g = dp.s.game;
  if (!o || !dp.s.player?.get(Inventory)?.pay(o.fare)) return false;
  // The wait in the city: an hour at a time (the city's wells and food stalls are at hand).
  for (let h = 0; h < o.waitH; h++) {
    g.time += Math.min(1, o.waitH - h) * 3600;
    g.updateHud();
  }
  dp.caravan = { to: o.to };
  g.say(`You pay ${moneyWords(o.fare)} to travel with a caravan to ${o.to}${o.waitH >= 1 ? `, and wait ${Math.round(o.waitH)} hours for it to leave` : ''}. Its guards keep watch, and its cooks feed all who travel with it.`);
  dp.start();
  return true;
}

/** On a stretch with the caravan: fed and watered from its stores. */
export function caravanFare(dp: Deep, hours: number): void {
  const n = dp.s.player?.get(Needs);
  if (!n) return;
  n.drink(Math.min(n.room().litres, 0.25 * hours));
  n.eat(220 * hours);
}

/** Crosses by a way chosen at the landing (paying what it costs), and goes on. Returns whether it could. */
export function crossWith(dp: Deep, by: CrossBy): boolean {
  const c = dp.crossing;
  if (!c) return false;
  const o = crossOptions(dp, c).find((q) => q.by === by);
  if (!o?.ok) return false;
  if (o.cost > 0 && !dp.s.player?.get(Inventory)?.pay(o.cost)) return false;
  c.by = by;
  c.paid = o.cost;
  if (by === 'ferry') c.wait = ferryWait(dp, );
  stretches(dp, c, by);
  dp.crossing = null;
  const g = dp.s.game, folk = dp.atlas?.places[c.node]?.sea?.people ?? 'deep folk';
  g.say(by === 'ferry' ? `You pay the ${folk} ferryman ${moneyWords(o.cost)}${c.wait! > 0.1 ? ` and wait ${c.wait! < 1 ? `${Math.round(c.wait! * 60)} minutes` : `${c.wait!.toFixed(1)} hours`} for the ferry to sail` : ''}.`
    : by === 'hire' ? `You hire a boat of the ${folk} for ${moneyWords(o.cost)}; the boatman pushes off without a word.`
      : by === 'boat' ? 'You drag the old boat down to the water, and row out into the dark.'
        : by === 'raft' ? 'You gather drift fungus along the shore and lash it into a raft; it takes hours, and floats, just.'
          : 'You set off round the shore of the sunless sea, the water always on one hand.');
  dp.onChange();
  dp.start();
  return true;
}

/**
 * Plans the way to a known place, along known tunnels (the quickest), from where the party is.
 * Returns whether a way was found.
 */
export function plan(dp: Deep, dest: string): boolean {
  const a = dp.atlas, at = dp.at;
  // From a branch's place (U9): back along its side passage to its stop, then on from there.
  const from = at && 'v' in at ? dp.side(at.v) : null;
  if (from && at && 'v' in at) {
    if (dest === at.v) return false;
    const back: Leg = { t: from.ti, k: from.k, km: from.km, kind: 'tunnel' };
    dp.at = { t: from.ti, k: from.k };
    const ok = dest === `w${from.ti}:${from.k}` ? (dp.legs = [], dp.dest = dest, true) : plan(dp, dest);
    dp.at = at;
    if (!ok) return false;
    dp.legs.unshift(back);
    dp.dest = dest;
    dp.onChange();
    return true;
  }
  // To a branch's place (U9): to its stop, then down its side passage.
  const to = dp.side(dest);
  if (to) {
    if (!dp.sides.has(dest) || !at) return false;
    const there = 't' in at && at.t === to.ti && at.k === to.k;
    if (!there && !planStop(dp, to.ti, to.k)) return false;
    if (there) {
      dp.stop();
      dp.legs = [];
    }
    dp.legs.push({ v: dest, km: to.km, kind: 'tunnel' });
    dp.dest = dest;
    dp.onChange();
    return true;
  }
  // A waypoint of a tunnel ("w<tunnel>:<stop>"): to one end of its tunnel, then along it.
  const wm = /^w(\d+):(\d+)$/.exec(dest);
  if (wm) return planStop(dp, Number(wm[1]), Number(wm[2]));
  dp.stop();
  dp.legs = [];
  dp.dest = null;
  if (!a || !at) return false;
  // Dijkstra over places; a party at a stopping place starts toward either end of its tunnel.
  const dist = new Map<string, number>(), prev = new Map<string, { from: string; t?: number; fromA?: boolean }>();
  const open: [string, number][] = [];
  const push = (v: string, d: number) => {
    if (d < (dist.get(v) ?? Infinity)) {
      dist.set(v, d);
      open.push([v, d]);
    }
  };
  const START = '@';
  if ('v' in at) push(at.v, 0);
  else {
    const p = a.paths[at.t], [ea, eb] = dp.ends(p), part = p.km / p.parts, h = dp.hoursPerKm(dp.kindOf(p));
    dist.set(START, 0);
    for (const [v, n, fromA] of [[ea, at.k, false], [eb, p.parts - at.k, true]] as [string, number, boolean][]) {
      if (n * part * h < (dist.get(v) ?? Infinity)) {
        dist.set(v, n * part * h);
        prev.set(v, { from: START, t: at.t, fromA });
        open.push([v, n * part * h]);
      }
    }
  }
  const done = new Set<string>();
  while (open.length) {
    open.sort((x, y) => x[1] - y[1]);
    const [v, d] = open.shift()!;
    if (done.has(v)) continue;
    done.add(v);
    if (v === dest) break;
    // Only through caverns: a way up leads out of the deep.
    if (v !== ('v' in at ? at.v : '') && v[0] !== 'n') continue;
    for (const e of dp.edgesOf(v)) {
      // Through a sunless sea: about the time to cross it (U5), unless leaving by the shore one stands on.
      const startShore = 'v' in at && v === at.v && e.t === dp.shore;
      const sea = dp.isSea(v) && e.t !== undefined && !startShore ? (a.places[Number(v.slice(1))]?.r ?? 100) / SEA_KMH.ferry : 0;
      const nd = d + e.km * dp.hoursPerKm(e.kind) + sea;
      if (nd < (dist.get(e.to) ?? Infinity)) {
        dist.set(e.to, nd);
        prev.set(e.to, { from: v, ...(e.t !== undefined ? { t: e.t, fromA: e.fromA } : {}) });
        open.push([e.to, nd]);
      }
    }
  }
  if (!prev.has(dest) && !('v' in at && at.v === dest)) return false;
  // The places in order, back from the destination; then their stretches.
  const chain: { to: string; t?: number; fromA?: boolean; from: string }[] = [];
  for (let v = dest; prev.has(v); v = prev.get(v)!.from) chain.unshift({ to: v, ...prev.get(v)! });
  const legs: Leg[] = [];
  // The tunnel the party came to each place by (at a sea: whose shore it is on).
  let came = 'v' in at ? dp.shore : -1;
  for (const c of chain) {
    // Leaving a sunless sea by another shore than the one come to: across it first (U5).
    if (c.t !== undefined && c.from !== START && dp.isSea(c.from) && came !== c.t) {
      const x = crossingAt(dp, Number(c.from.slice(1)), came, c.t);
      legs.push({ km: x.chord, kind: 'sea', cross: x });
    }
    came = c.t ?? -1;
    if (c.t === undefined) {
      // A cave's way: the long stair down to the cavern it names.
      legs.push({ v: c.to, km: CAVE_WAY_KM, kind: 'tunnel' });
      continue;
    }
    const p = a.paths[c.t], part = p.km / p.parts, kind = dp.kindOf(p);
    // From a stopping place: from its stop; from a place: from the tunnel's end there.
    const k0 = c.from === START && !('v' in at) ? at.k : c.fromA ? 0 : p.parts;
    const k1 = c.fromA ? p.parts : 0, step = c.fromA ? 1 : -1;
    for (let k = k0 + step; step > 0 ? k <= k1 : k >= k1; k += step) legs.push({ t: c.t, k, km: part, kind });
  }
  dp.legs = legs;
  dp.dest = dest;
  dp.onChange();
  return true;
}

/**
 * Plans the way to a tunnel's stopping place `k` (a waypoint): straight along the tunnel if the
 * party is on it; else to whichever end of it is quicker, then along it to the stop. The tunnel
 * must be known.
 */
export function planStop(dp: Deep, ti: number, k: number): boolean {
  const a = dp.atlas, at = dp.at, p = a?.paths[ti];
  if (!a || !at || !p || !dp.paths.has(ti) || k <= 0 || k >= p.parts) {
    dp.stop();
    dp.legs = [];
    dp.dest = null;
    return false;
  }
  const part = p.km / p.parts, kind = dp.kindOf(p), dest = `w${ti}:${k}`;
  const along = (k0: number): Leg[] => {
    const out: Leg[] = [], step = k > k0 ? 1 : -1;
    for (let q = k0 + step; step > 0 ? q <= k : q >= k; q += step) out.push({ t: ti, k: q, km: part, kind });
    return out;
  };
  let best: { legs: Leg[]; hours: number } | null = null;
  if ('t' in at && at.t === ti) {
    if (at.k === k) return false;
    dp.stop();
    best = { legs: along(at.k), hours: 0 };
  } else {
    const [ea, eb] = dp.ends(p);
    for (const [end, k0] of [[ea, 0], [eb, p.parts]] as [string, number][]) {
      if (end[0] !== 'n' || !plan(dp, end)) continue;
      const legs = [...dp.legs];
      // Come to a sunless sea by another shore: across it first (U5).
      const came = legs.length ? legs[legs.length - 1].t ?? -1 : 'v' in at ? dp.shore : -1;
      if (dp.isSea(end) && came !== ti) {
        const x = crossingAt(dp, Number(end.slice(1)), came, ti);
        legs.push({ km: x.chord, kind: 'sea', cross: x });
      }
      legs.push(...along(k0));
      const hours = legs.reduce((h, l) => h + (l.cross ? l.km / SEA_KMH.ferry : l.km * dp.hoursPerKm(l.kind)), 0);
      if (!best || hours < best.hours) best = { legs, hours };
    }
  }
  dp.legs = best?.legs ?? [];
  dp.dest = best ? dest : null;
  dp.onChange();
  return !!best;
}

/** The journey ahead: how far, how many hours, and when it ends (game time). */
export function outlook(dp: Deep): { km: number; hours: number; arrives: number } | null {
  if (!dp.legs.length) return null;
  let km = 0, h = 0;
  for (const l of dp.legs) {
    km += l.km;
    h += l.cross ? (l.cross.by ? stretchHours(dp, l) : crossHours(dp, l.cross, bestBy(dp, l.cross))) : l.km * dp.hoursPerKm(l.kind);
  }
  return { km, hours: h, arrives: dp.s.game.time + h * 3600 };
}

/**
 * Where the party has come to on the way (a waypoint of a tunnel: core gen/deep-ways.ts; a cavern
 * with water; a city's wells): it drinks its fill and fills its waterskins when it needs to, and
 * gathers edible fungus where there is some, and eats a little when hungry. Raiders' camps are met
 * (meet), not used.
 */
export function provision(dp: Deep): void {
  const at = dp.at, a = dp.atlas, g = dp.s.game, pl = dp.s.player;
  const n = pl?.get(Needs), inv = pl?.get(Inventory);
  if (!at || !a || !n || !inv) return;
  let water = false, food = false, what = '', hermit = false;
  if ('t' in at) {
    const w = a.paths[at.t]?.ways?.find((x) => x.k === at.k);
    if (!w || w.kind === 'camp') return;
    ({ water, food } = w);
    what = w.name;
    hermit = w.kind === 'grotto';
  } else if (at.v[0] === 'n') {
    const p = a.places[Number(at.v.slice(1))];
    if (!p) return;
    water = !!p.city || /^(lake|sea|fungal|cavern|hall|chasm)$/.test(p.kind);
    food = p.kind === 'fungal';
    what = p.city ? `the wells of ${p.city.name}` : p.kind === 'lake' || p.kind === 'sea' ? `the water's edge in ${p.name}` : `a seep in ${p.name}`;
  } else return;
  const bars = n.bars(), skins = inv.d.items.filter((it) => it.def === 'waterskin' && (it.uses ?? 0) < (ITEM.get('waterskin')?.uses ?? 0));
  const said: string[] = [];
  if (water && (bars.thirst < 0.9 || skins.length)) {
    const took = n.drink(n.room().litres);
    for (const it of skins) it.uses = ITEM.get('waterskin')!.uses;
    g.time += 600 + took * 60 + skins.length * 60;
    said.push(`${took > 0.05 ? 'drink' : 'wet your lips'}${skins.length ? ` and fill ${skins.length === 1 ? 'your waterskin' : `${skins.length} waterskins`}` : ''}`);
  }
  if (food && bars.hunger < 0.75) {
    const got = 2 + Math.floor(g.dice.random() * 3);
    // A hermit shares dried fungus; elsewhere the edible caps are gathered.
    const it = makeItem('mushrooms', { qty: got });
    if (inv.stow(it)) g.ground.put(g.px, g.py, [it]);
    if (bars.hunger < 0.5) n.eat(600);
    g.time += 1800;
    said.push(hermit ? `share the hermit's dried fungus (${got} handfuls to take with you)` : `gather ${got} handfuls of edible fungus${bars.hunger < 0.5 ? ', and eat some' : ''}`);
  }
  if (!said.length) return;
  pl?.changed();
  g.say(`At ${what} you ${said.join(', and ')}.`);
}

/** The quickest way across a sea the party can take now (for the outlook, before it is chosen). */
export function bestBy(dp: Deep, c: Crossing): CrossBy {
  let best: CrossOption | null = null;
  for (const o of crossOptions(dp, c)) if (o.ok && (!best || o.hours < best.hours)) best = o;
  return best?.by ?? 'walk';
}

/** The route ahead as points (lon/lat), from the party. */
export function ahead(dp: Deep): LL[] {
  const a = dp.atlas, out: LL[] = [];
  const p0 = dp.party();
  if (p0) out.push(p0);
  if (!a) return out;
  for (const l of dp.legs) {
    if (l.t !== undefined) {
      const p = a.paths[l.t];
      out.push(dp.along(p, l.k! / p.parts));
    } else if (l.v) {
      const ll = dp.placeLL(l.v);
      if (ll) out.push(ll);
    } else if (l.cross) {
      const ll = dp.placeLL(`n${l.cross.node}`);
      if (ll) out.push(ll);
    }
  }
  return out;
}
