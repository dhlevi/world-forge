/**
 * Where people are to be found (from play, 28 November 2026; docs/design/navigation.md, finding
 * people): what the wanderer knows of where someone lives, from knowing it (their family's home and
 * a love's, from the start), from being told (asking the townsfolk, or at an inn), and from seeing
 * them there. Each is marked on the town's plan in the city view, with a ring of doubt for what was
 * only described, and on the local map.
 *
 * - **Who is sought:** the people of the quests in hand (those to talk to, hand things to, or claim
 *   from), and the people of the wanderer's life.
 * - **Asking:** anyone not cold toward the wanderer may know. In a village everyone does; elsewhere
 *   neighbours and kin do, and those whose work brings them strangers (innkeepers, the watch,
 *   merchants, pedlars, priests, beggars) often do; others now and then. One who knows tells the house
 *   itself if they live close by, or the part of town (somewhere about a place of note, within a
 *   hundred metres or so) if not. One who does not know says who might.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { TILE_M } from '@worldforge/core/local/chunk';
import type { Resident } from '../../world/population';
import { tieKey } from '../../actors/creation/hooks';
import type { SitePlace } from '../../worker/protocol';
import { bearing, compassWord } from '../../util';
import { placeName, whoOf, type RoleRef } from '../quests';
import type { PlaySession } from '../session';
import { metres } from '../quests/geo';

/** What is known of where someone lives. */
export interface Known {
  id: string;
  name: string;
  given: string;
  siteId: string;
  siteName: string;
  lon: number;
  lat: number;
  /** How far off it may be (m): 0 for the house itself. */
  fuzzM: number;
  how: 'known' | 'told' | 'seen';
  /** In words ("the family home", "somewhere about the Golden Goose"), and when it was learnt. */
  note: string;
  t: number;
}

/** Someone the wanderer is looking for, and where they truly live. */
export interface Sought {
  id: string;
  name: string;
  given: string;
  siteId: string;
  siteName: string;
  lon: number;
  lat: number;
  why: string;
}

/** Trades whose work brings them strangers, who know more of who lives where. */
const WORLDLY = /innkeeper|tapster|tavern|alewife|guard|watch|sergeant|reeve|bailiff|merchant|pedlar|hawker|priest|monk|beggar|carter|messenger|money/;

export class Whereabouts {
  list: Known[] = [];

  constructor(private readonly s: PlaySession) {}

  of(id: string): Known | undefined {
    return this.list.find((k) => k.id === id);
  }

  /** Learns where someone lives (a nearer knowing replaces a vaguer one, never the other way). */
  know(k: Known): void {
    const was = this.of(k.id);
    if (was && was.fuzzM <= k.fuzzM && was.lon === k.lon) return;
    this.list = [...this.list.filter((x) => x.id !== k.id), k];
  }

  /** Lets go of where someone lived (they are there no more). */
  forget(id: string): void {
    this.list = this.list.filter((x) => x.id !== id);
  }

  /** What is known of where people live in a settlement. */
  inSite(siteId: string): Known[] {
    return this.list.filter((k) => k.siteId === siteId);
  }

  /** Those the wanderer is looking for: the people of the quests in hand, and of the life. */
  sought(): Sought[] {
    const out = new Map<string, Sought>();
    const add = (r: RoleRef | null | undefined, why: string) => {
      if (!r || r.kind !== 'person' || !r.siteId || r.lon === undefined || r.lat === undefined || out.has(r.id)) return;
      out.set(r.id, { id: r.id, name: r.name, given: whoOf(r), siteId: r.siteId, siteName: r.siteName ?? '', lon: r.lon, lat: r.lat, why });
    };
    for (const q of this.s.quests.active()) {
      for (const k of this.s.quests.current(q)?.tasks ?? []) {
        if (k.done) continue;
        if (k.role) add(q.roles[k.role], q.title);
        if (k.deliverTo) add(q.roles[k.deliverTo], q.title);
      }
    }
    for (const p of this.s.life.people.values()) {
      if (!out.has(p.key)) out.set(p.key, { id: p.key, name: p.name, given: p.given, siteId: p.siteId, siteName: p.siteName, lon: p.lon, lat: p.lat, why: p.key.startsWith('moved:') ? 'driven from their home' : 'from your old life' });
    }
    return [...out.values()];
  }

  /** Those sought who live in a settlement, not yet known to the house. */
  soughtIn(siteId: string): Sought[] {
    return this.sought().filter((x) => x.siteId === siteId && (this.of(x.id)?.fuzzM ?? Infinity) > 0);
  }

  /** The place of note nearest a point, and the way to it from where the wanderer is, in words. */
  private landmark(at: { lon: number; lat: number }): { near: SitePlace | null; words: string } {
    const places = this.s.townPlacesFor(at) ?? [];
    let near: SitePlace | null = null, bd = Infinity;
    for (const p of places) {
      if (p.kind === 'district' || p.kind === 'home') continue;
      const d = metres(p, at);
      if (d < bd) {
        bd = d;
        near = p;
      }
    }
    const [lon, lat] = this.s.travel.party();
    const m = metres({ lon, lat }, at);
    const cos = Math.cos((lat * Math.PI) / 180);
    const dir = compassWord(bearing((at.lon - lon) * 111320 * cos, (at.lat - lat) * 110540));
    const far = m < 80 ? 'close by' : m < 400 ? `a few streets to the ${dir}` : `across the town, to the ${dir}`;
    return { near: near ? { ...near, name: placeName(near.name) } : null, words: near && bd < 150 ? `by ${placeName(near.name)}, ${far}` : far };
  }

  /**
   * Asks someone where a person is to be found. Returns their answer (spoken), and whether they
   * knew; what they tell is remembered and marked.
   */
  ask(r: Resident, x: Sought, regard: number, place?: SitePlace): { said: string; knew: boolean } {
    const now = this.s.game.time;
    if (regard <= -12) return { said: 'I would not tell you if I knew.', knew: false };
    if (r.p.id === x.id) return { said: 'You are looking at them.', knew: true };
    const town = this.s.justice.settlement();
    const village = !!town && this.s.game.hud.settlement?.tier === 'village';
    const [hlon, hlat] = this.s.travel.frame.toLL([(r.p.home.x + 0.5) * TILE_M, -(r.p.home.y + 0.5) * TILE_M]);
    const neighbour = metres({ lon: hlon, lat: hlat }, x) < 80;
    const kin = r.p.household === this.s.life.people.get(x.id)?.household;
    let chance = 0.3;
    if (village) chance = 0.95;
    if (WORLDLY.test(r.p.trade.toLowerCase()) || place?.kind === 'inn' || place?.kind === 'tavern') chance += 0.4;
    if (neighbour) chance += 0.5;
    if (regard >= 12) chance += 0.1;
    if (kin) chance = 1;
    const roll = (hashString(`${r.p.id}#knows#${x.id}`) % 1000) / 1000;
    if (roll >= Math.min(1, chance)) {
      const hint = village ? 'Ask at the alehouse.' : 'Ask at an inn; they hear everyone’s business there.'.replace('everyone’s business', 'all the business of the town');
      return { said: `${x.given}? I do not know where they live. ${hint}`, knew: false };
    }
    const exact = kin || neighbour || village;
    const fuzz = exact ? 0 : 50 + Math.round((roll * 997) % 70);
    // The house itself, or the part of town it is in (a point a little off it, with its ring of doubt).
    const off = exact ? { lon: x.lon, lat: x.lat } : this.offset(x, fuzz * 0.6, roll);
    const lm = this.landmark(x);
    const household = this.s.life.people.get(x.id)?.household;
    const said = exact
      ? `${x.given} lives ${household ? `in the ${household.replace(/^the /, '')}, ` : ''}${lm.words}.`
      : `${x.given}? Somewhere ${lm.near ? `about ${lm.near.name}` : 'in that part of town'}, ${lm.words.replace(/^by [^,]*, /, '')}. Ask again when you are nearer.`;
    this.know({ id: x.id, name: x.name, given: x.given, siteId: x.siteId, siteName: x.siteName, ...off, fuzzM: fuzz, how: 'told', note: exact ? `${x.given}'s house` : `somewhere about ${lm.near?.name ?? 'there'}`, t: now });
    return { said, knew: true };
  }

  /**
   * Asks at a place of a town (the innkeeper, the tapster, a stall-holder at the market), who hear
   * the town's business: most often they know the part of town, and sometimes the house.
   */
  /** `chance` and `who`: a place that knows more than most, and who tells it (a bawdy house: game/town/vice.ts). */
  askAt(place: SitePlace, x: Sought, knows?: number, teller?: string): { said: string; knew: boolean } {
    const now = this.s.game.time;
    const roll = (hashString(`${place.id}#knows#${x.id}#${Math.floor(now / 86400)}`) % 1000) / 1000;
    const chance = knows ?? (place.kind === 'inn' || place.kind === 'tavern' ? 0.85 : 0.6);
    const many = place.kind === 'market', who = teller ?? (many ? 'The stall-holders' : place.kind === 'inn' ? 'The innkeeper' : 'The tapster');
    const v = (one: string, more: string) => (many ? more : one);
    if (roll >= chance) return { said: `${who} ${v('shakes their head', 'shake their heads')}: no one here knows ${x.given}.`, knew: false };
    const exact = roll < chance * 0.35;
    const fuzz = exact ? 0 : 60 + Math.round((roll * 997) % 60);
    const off = exact ? { lon: x.lon, lat: x.lat } : this.offset(x, fuzz * 0.6, roll);
    const lm = this.landmark(x);
    this.know({ id: x.id, name: x.name, given: x.given, siteId: x.siteId, siteName: x.siteName, ...off, fuzzM: fuzz, how: 'told', note: exact ? `${x.given}'s house` : `somewhere about ${lm.near?.name ?? 'there'}`, t: now });
    const said = exact ? `${who} ${v('knows', 'know')} ${x.given}: they live ${lm.words}.` : `${who} ${v('thinks', 'think')} ${x.given} lives somewhere ${lm.near ? `about ${lm.near.name}` : 'in that part of town'}.`;
    return { said: `${said} (Marked on the plan.)`, knew: true };
  }

  private offset(p: { lon: number; lat: number }, m: number, roll: number): { lon: number; lat: number } {
    const a = roll * Math.PI * 2, cos = Math.cos((p.lat * Math.PI) / 180);
    return { lon: p.lon + (Math.cos(a) * m) / (111320 * cos), lat: p.lat + (Math.sin(a) * m) / 110540 };
  }

  /** Knows the homes of the family and of a love from the start (the life's people, game/story/life.ts). */
  knowHomes(): void {
    for (const t of this.s.life.ties()) {
      const p = this.s.life.people.get(tieKey(t));
      const home = t.kind === 'parent' || t.kind === 'sibling' ? 'the family home' : t.kind === 'friend' && /\blove/.test(t.text) && !/lost/.test(t.text) ? `${p?.given}'s house` : null;
      if (!p || !home) continue;
      this.know({ id: p.key, name: p.name, given: p.given, siteId: p.siteId, siteName: p.siteName, lon: p.lon, lat: p.lat, fuzzM: 0, how: 'known', note: home, t: this.s.game.time });
    }
  }

  /** Marks of what is known, as places of a town's plan (the city view). */
  places(siteId: string): SitePlace[] {
    // Those under one roof (a family) are one mark.
    const groups = new Map<string, Known[]>();
    for (const k of this.inSite(siteId)) {
      const key = k.fuzzM ? k.id : `${k.lon.toFixed(6)},${k.lat.toFixed(6)}`;
      (groups.get(key) ?? groups.set(key, []).get(key)!).push(k);
    }
    return [...groups.values()].map((ks) => {
      const k = ks[0], gv = ks.map((x) => x.given), names = gv.length > 1 ? `${gv.slice(0, -1).join(', ')} and ${gv[gv.length - 1]}` : gv[0];
      return {
        id: `who:${k.id}`, kind: 'home' as const, name: k.fuzzM ? `Where ${k.given} lives (roughly)` : `${k.note.charAt(0).toUpperCase()}${k.note.slice(1)}${ks.length > 1 || k.note === 'the family home' ? ` (${names})` : ''}`,
        lon: k.lon, lat: k.lat, quarter: '', role: 'home',
        about: k.fuzzM ? `Somewhere within about ${k.fuzzM} m of here, by what you were told.` : `Where ${names} ${ks.length > 1 ? 'live' : 'lives'}.`,
      };
    });
  }

  export(): Known[] {
    return this.list.map((k) => ({ ...k }));
  }

  import(d: Known[] | undefined): void {
    this.list = Array.isArray(d) ? d.filter((k) => k && typeof k.id === 'string').map((k) => ({ ...k })) : [];
  }
}
