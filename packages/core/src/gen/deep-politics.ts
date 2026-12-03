/**
 * The politics of the deep in play (docs/design/underworld.md, U6), as pure functions of the realms
 * of the deep (gen/deep-peoples.ts) and the month: how relations between realms (and toward the
 * delves) shift over the months, how a realm meets a surface wanderer of a kind, and who holds or
 * fights over a tunnel. Deterministic: the same realms and month always give the same answer.
 */
import { hashString, mulberry32 } from './rng';
import type { Stance } from './deep-peoples';

/** What these functions need of a realm of the deep. */
export interface RealmLike {
  id: number;
  name: string;
  template: string;
  relations: { realm: number; stance: Stance }[];
  delves: { sid: string; name: string; stance: Stance }[];
}

/** How a realm meets a wanderer: trades freely, watches and charges more, or bars its gates. */
export type Welcome = 'welcome' | 'wary' | 'hostile';

/** A draw for a key (past the first two: those of close keys are alike). */
function draw(key: string): number {
  const r = mulberry32(hashString(key));
  r();
  r();
  return r();
}

/** Seconds in a month of the game (thirty days). */
export const MONTH_S = 30 * 86400;

/**
 * How a stance may change in a month: to what, and how likely. Wars wear down into truces, truces
 * break into war or open into trade, raids are given up for a while, feuds flare or cool.
 */
const SHIFT: Record<Stance, [Stance, number][]> = {
  war: [['truce', 0.08]],
  feud: [['war', 0.04], ['truce', 0.05]],
  truce: [['war', 0.03], ['trade', 0.04], ['raids', 0.02]],
  trade: [['truce', 0.02], ['alliance', 0.01]],
  alliance: [['truce', 0.01]],
  raids: [['truce', 0.05], ['war', 0.02]],
  peace: [['trade', 0.03], ['truce', 0.01]],
};

/** A stance as it stands `month` months after the world's own (each month's change drawn for the pair). */
export function stanceAfter(base: Stance, key: string, month: number): Stance {
  let s = base;
  for (let m = 1; m <= Math.max(0, Math.floor(month)); m++) {
    const r = draw(`${key}#${m}`);
    let acc = 0;
    for (const [to, p] of SHIFT[s]) {
      acc += p;
      if (r < acc) {
        s = to;
        break;
      }
    }
  }
  return s;
}

/** The stance between two realms in a month (the same both ways). */
export function realmStance(realms: RealmLike[], a: number, b: number, month: number): Stance | null {
  if (a === b) return null;
  const base = realms[a]?.relations.find((q) => q.realm === b)?.stance;
  if (!base) return null;
  const [x, y] = a < b ? [a, b] : [b, a];
  return stanceAfter(base, `realm#${x}|${y}`, month);
}

/** A realm's stance toward a delve above in a month. */
export function delveStance(realm: RealmLike, sid: string, month: number): Stance | null {
  const base = realm.delves.find((d) => d.sid === sid)?.stance;
  return base ? stanceAfter(base, `delve#${realm.id}|${sid}`, month) : null;
}

/** The realms a realm is at war with (or raids) in a month. */
export function foesOf(realms: RealmLike[], a: number, month: number): { realm: number; stance: Stance }[] {
  const out: { realm: number; stance: Stance }[] = [];
  for (const r of realms[a]?.relations ?? []) {
    const s = realmStance(realms, a, r.realm, month);
    if (s === 'war' || s === 'raids' || s === 'feud') out.push({ realm: r.realm, stance: s });
  }
  return out;
}

/** The realms a realm is friends with (alliance, trade or peace) in a month. */
export function friendsOf(realms: RealmLike[], a: number, month: number): number[] {
  return (realms[a]?.relations ?? []).filter((r) => {
    const s = realmStance(realms, a, r.realm, month);
    return s === 'alliance' || s === 'trade' || s === 'peace';
  }).map((r) => r.realm);
}

/** What a stance means for one who comes of the other side. */
export const WELCOME_OF: Record<Stance, Welcome> = { peace: 'welcome', trade: 'welcome', alliance: 'welcome', truce: 'wary', feud: 'wary', war: 'hostile', raids: 'hostile' };

/**
 * How each people of the deep meets surface folk of no particular tie: the shadow elves and the
 * grey dwarves take slaves (a realm in three of the first, two in five of the second, is only wary);
 * the deep gnomes are wary; the fungus folk welcome all.
 */
const SURFACE: Record<string, [Welcome, number]> = { shadowelf: ['hostile', 0.7], greydwarf: ['hostile', 0.6], deepgnome: ['wary', 1], fungusfolk: ['welcome', 1] };

/**
 * How a realm meets a wanderer of a kind (the figure kinds: human, elf, dwarf, gnome, halfling, orc,
 * lizard, fungus) in a month, and why. A dwarf is met as the realm meets the delves above (the worst
 * of its stances toward them); an elf by the shadow elves as an old enemy; a gnome by the deep
 * gnomes as kin and by the grey dwarves as an enemy; a fungus-folk by its own; the rest as surface
 * folk.
 */
export function welcomeOf(realm: RealmLike, kind: string, month: number): { welcome: Welcome; why: string } {
  const t = realm.template;
  if (kind === 'dwarf') {
    const ws = realm.delves.map((d) => WELCOME_OF[delveStance(realm, d.sid, month) ?? 'truce']);
    if (ws.length) {
      const w = ws.includes('hostile') ? 'hostile' : ws.includes('wary') ? 'wary' : 'welcome';
      return { welcome: w, why: w === 'hostile' ? 'they are at odds with the dwarves of the delves' : w === 'wary' ? 'they keep an uneasy truce with the delves' : 'they deal with the dwarves of the delves' };
    }
    if (t === 'greydwarf') return { welcome: 'hostile', why: 'the grey dwarves hate their kin above' };
  }
  if (kind === 'elf' && t === 'shadowelf') return { welcome: 'hostile', why: 'the shadow elves hate the elves of the surface above all others' };
  if (kind === 'gnome' && t === 'deepgnome') return { welcome: 'welcome', why: 'the deep gnomes take surface gnomes for kin' };
  if (kind === 'gnome' && t === 'greydwarf') return { welcome: 'hostile', why: 'the grey dwarves war on all gnomes' };
  if (kind === 'fungus' && t === 'fungusfolk') return { welcome: 'welcome', why: 'they are of one spore' };
  const [w, p] = SURFACE[t] ?? ['wary', 1];
  const r = draw(`surface#${realm.id}#${realm.name}`);
  const welcome: Welcome = r < p ? w : 'wary';
  return { welcome, why: welcome === 'hostile' ? 'they take surface folk for slaves' : welcome === 'wary' ? 'they mistrust those from the surface' : 'they welcome travellers' };
}

/** Who holds or fights over a tunnel: its realms' patrols, raiders, war bands, or nobody. */
export type Strife = 'quiet' | 'patrolled' | 'raids' | 'war';

/**
 * The strife on a tunnel in a month, from the realms of its two ends (`ra`, `rb`; undefined: no
 * realm): war between them, raids by one on the other, the patrols of one realm, or quiet.
 */
export function tunnelStrife(realms: RealmLike[], ra: number | undefined, rb: number | undefined, month: number): { strife: Strife; by?: number; against?: number } {
  if (ra !== undefined && rb !== undefined && ra !== rb) {
    const s = realmStance(realms, ra, rb, month);
    if (s === 'war' || s === 'feud') return { strife: 'war', by: ra, against: rb };
    // The raiders are of the people who raid the other (the shadow elves raid most).
    if (s === 'raids') return realms[rb]?.template === 'shadowelf' && realms[ra]?.template !== 'shadowelf' ? { strife: 'raids', by: rb, against: ra } : { strife: 'raids', by: ra, against: rb };
  }
  const own = ra ?? rb;
  return own !== undefined ? { strife: 'patrolled', by: own } : { strife: 'quiet' };
}
