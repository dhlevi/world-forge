/**
 * Factions (docs/design/factions.md, stage F1): the groups people belong to, and the wanderer's
 * standing with each and memberships in them. The factions themselves are worked out from the world
 * (game/factions.ts): social standing, professions and the guilds of the towns, the towns, regions
 * and realms, the faiths, the orders (knights, hunters, assassins, thieves...), the rebels of a realm,
 * hidden cults, the beggars, the thieves, the watch and the outlaws.
 *
 * - **Standing** with a faction starts at nothing and moves with what the wanderer does for or
 *   against its people (-100 to 100), each deed fading by half in 180 days.
 * - **Membership:** the wanderer may belong to many, from birth, by asking, by invitation (the
 *   secret ones) or through work. A secret membership is known only to fellow members, unless it is
 *   exposed.
 *
 * Pure: the session part says who belongs to what, and what a deed does.
 */
export type FactionKind = 'status' | 'trade' | 'guild' | 'order' | 'town' | 'region' | 'realm' | 'rebels' | 'faith' | 'cult' | 'beggars' | 'thieves' | 'watch' | 'outlaws';

export interface Faction {
  id: string;
  kind: FactionKind;
  name: string;
  /** Only its members know who belongs (a cult, the thieves, the assassins, the rebels). */
  secret?: boolean;
}

/** How much a person's standing with each kind of faction weighs in what they think of the wanderer. */
export const WEIGHT: Record<FactionKind, number> = {
  status: 0.5, trade: 0.6, guild: 1, order: 1.3, town: 0.5, region: 0.4, realm: 0.4, rebels: 1.3, faith: 1, cult: 1.5, beggars: 1, thieves: 1.3, watch: 1.2, outlaws: 1.2,
};
/** The words for each kind (the character sheet, the journal). */
export const KIND_WORDS: Record<FactionKind, string> = {
  status: 'standing', trade: 'trade', guild: 'guild', order: 'order', town: 'town', region: 'region', realm: 'realm', rebels: 'rebels', faith: 'faith',
  cult: 'cult', beggars: 'beggars', thieves: 'thieves', watch: 'the watch', outlaws: 'outlaws',
};
/** Days for a deed's weight with a faction to fade by half. */
const HALF_D = 180;

/** A deed's weight with a faction: why, how much, when (game seconds). */
interface Deed {
  why: string;
  value: number;
  t: number;
}

export interface Membership {
  name: string;
  kind: FactionKind;
  since: number;
  secret?: boolean;
  /** How the wanderer came to belong: born, asked, invited, through work. */
  how: 'born' | 'asked' | 'invited' | 'work';
  /** A secret membership that others have come to know of. */
  exposed?: boolean;
  /** Rank within it (stage F2): 0 the lowest. */
  rank?: number;
}

/** The ranks of each kind of faction (stage F2), lowest first. */
export const RANKS: Partial<Record<FactionKind, string[]>> & { default: string[] } = {
  guild: ['apprentice', 'journeyman', 'master', 'warden'],
  order: ['novice', 'sworn member', 'officer', 'commander'],
  thieves: ['runner', 'hand', 'fingersmith', 'master thief'],
  cult: ['seeker', 'initiate', 'adept', 'hierophant'],
  rebels: ['sympathiser', 'sworn', 'captain', 'leader'],
  faith: ['layman', 'devout', 'lay elder', 'pillar of the faith'],
  town: ['burgess', 'common councillor', 'alderman', 'elder'],
  default: ['member', 'trusted member', 'respected member', 'elder'],
};
/** What each rank asks: work done, and a standing (stage F2). */
export const RANK_NEEDS: { work: number; standing: number }[] = [{ work: 0, standing: 0 }, { work: 3, standing: 30 }, { work: 8, standing: 50 }, { work: 15, standing: 70 }];

/** A rank's name in a kind of faction. */
export function rankName(kind: FactionKind, rank: number): string {
  const list = RANKS[kind] ?? RANKS.default;
  return list[Math.max(0, Math.min(list.length - 1, rank))];
}

export interface FactionsData {
  standings: Record<string, { name: string; kind: FactionKind; deeds: Deed[] }>;
  members: Record<string, Membership>;
  offers?: Record<string, { name: string; kind: FactionKind; secret?: boolean; t: number }>;
  work?: Record<string, number>;
  born?: boolean;
}

/** A standing in words. */
export function standingWord(v: number): string {
  return v >= 60 ? 'honoured' : v >= 30 ? 'trusted' : v >= 10 ? 'well thought of' : v > -10 ? 'neutral' : v > -30 ? 'mistrusted' : v > -60 ? 'disliked' : 'hated';
}

export class FactionBook {
  private standings = new Map<string, { name: string; kind: FactionKind; deeds: Deed[] }>();
  readonly members = new Map<string, Membership>();
  /** Invitations to join, not yet answered. */
  readonly offers = new Map<string, { name: string; kind: FactionKind; secret?: boolean; t: number }>();
  /** Work done for each faction. */
  readonly work = new Map<string, number>();
  /** The memberships of the wanderer's life have been given. */
  born = false;

  /** The wanderer's standing with a faction now (-100 to 100). */
  standing(id: string, t: number): number {
    const s = this.standings.get(id);
    if (!s) return 0;
    let v = 0;
    for (const d of s.deeds) v += d.value * Math.pow(0.5, Math.max(0, t - d.t) / (HALF_D * 86400));
    return Math.max(-100, Math.min(100, v));
  }

  /** A deed for (or against) a faction. */
  deed(f: Faction, why: string, value: number, t: number): void {
    if (!value) return;
    const s = this.standings.get(f.id) ?? { name: f.name, kind: f.kind, deeds: [] };
    s.deeds.push({ why, value, t });
    if (s.deeds.length > 40) s.deeds.shift();
    this.standings.set(f.id, s);
  }

  isMember(id: string): boolean {
    return this.members.has(id);
  }

  /** Joins a faction (and is thought the better of by it). */
  join(f: Faction, how: Membership['how'], t: number): void {
    if (this.members.has(f.id)) return;
    this.members.set(f.id, { name: f.name, kind: f.kind, since: t, how, ...(f.secret ? { secret: true } : {}) });
    this.offers.delete(f.id);
    if (how !== 'born') this.deed(f, 'joined', 15, t);
  }

  /** Leaves a faction (and is thought the worse of by it). */
  leave(id: string, t: number): void {
    const m = this.members.get(id);
    if (!m) return;
    this.members.delete(id);
    this.deed({ id, kind: m.kind, name: m.name }, 'left', -20, t);
  }

  /** The rank a membership has earned now by work and standing, if higher than held: the new rank, or null. */
  earned(id: string, t: number): number | null {
    const m = this.members.get(id);
    if (!m) return null;
    const work = this.work.get(id) ?? 0, st = this.standing(id, t);
    let r = m.rank ?? 0;
    while (r + 1 < RANK_NEEDS.length && work >= RANK_NEEDS[r + 1].work && st >= RANK_NEEDS[r + 1].standing) r++;
    if (r <= (m.rank ?? 0)) return null;
    m.rank = r;
    return r;
  }

  rank(id: string): number {
    return this.members.get(id)?.rank ?? 0;
  }

  /** A secret membership become known. */
  expose(id: string): boolean {
    const m = this.members.get(id);
    if (!m?.secret || m.exposed) return false;
    m.exposed = true;
    return true;
  }

  /** Whether others outside it know the wanderer belongs to a faction. */
  known(id: string): boolean {
    const m = this.members.get(id);
    return !!m && (!m.secret || !!m.exposed);
  }

  /** Every faction with a standing of note (5 or more either way), strongest first. */
  list(t: number): { id: string; name: string; kind: FactionKind; v: number }[] {
    return [...this.standings].map(([id, s]) => ({ id, name: s.name, kind: s.kind, v: this.standing(id, t) })).filter((x) => Math.abs(x.v) >= 5).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  }

  export(): FactionsData {
    return {
      standings: Object.fromEntries([...this.standings].map(([k, s]) => [k, { name: s.name, kind: s.kind, deeds: s.deeds.map((d) => ({ ...d })) }])),
      members: Object.fromEntries([...this.members].map(([k, m]) => [k, { ...m }])),
      ...(this.offers.size ? { offers: Object.fromEntries([...this.offers].map(([k, o]) => [k, { ...o }])) } : {}),
      ...(this.work.size ? { work: Object.fromEntries(this.work) } : {}),
      ...(this.born ? { born: true } : {}),
    };
  }

  import(d: FactionsData | undefined): void {
    this.standings = new Map(Object.entries(d?.standings ?? {}).map(([k, s]) => [k, { name: s.name, kind: s.kind, deeds: (s.deeds ?? []).filter((x) => typeof x.value === 'number').map((x) => ({ ...x })) }]));
    this.members.clear();
    for (const [k, m] of Object.entries(d?.members ?? {})) this.members.set(k, { ...m });
    this.offers.clear();
    for (const [k, o] of Object.entries(d?.offers ?? {})) this.offers.set(k, { ...o });
    this.work.clear();
    for (const [k, n] of Object.entries(d?.work ?? {})) this.work.set(k, n);
    this.born = !!d?.born;
  }
}
