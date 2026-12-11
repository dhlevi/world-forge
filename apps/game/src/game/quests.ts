/**
 * The quest engine (docs/design/quests.md; stages Q2 and Q2b): premises taken from the world and
 * turned by story templates (game/quests/templates.ts) into quests made a part at a time.
 *
 * - **Offers.** A town's notice boards (three to five notices, the same through a week) and the
 *   people asked for work offer what the templates allow there: each template names the places
 *   that post it and the trades that ask it, and what the country must hold (its beasts, its ruins,
 *   the next town). Obligations (stage Q3) start their own.
 * - **Roles** are bound from the world when a quest is made (a resident, the region's wolves, the
 *   barrow to the north, a herd's last whereabouts) and watched, not held: each turn and on loading,
 *   a role no longer valid is handled by its policy: another takes it (Reassign, a giver's household),
 *   the task changes to fit (Pivot, beasts found dead), the quest closes (Overtaken), or a debt is
 *   waived.
 * - **Beats** become parts only as the wanderer reaches them, each with one to three tasks from
 *   the world as it is then. How a part ends picks the next: a branch for the way a talk went, a
 *   flag (and growth a level, Escalation) when a deeper cause is found, the next beat, or a fallback
 *   when a beat cannot be made. Clocks change the world while the wanderer is about it.
 * - **Tasks** are checked as the world goes: things carried and handed over (Collect), a thing or
 *   beasts found and brought back (Retrieve), things carried to a person or town (Deliver), places
 *   reached and leads followed (Explore), clues found (Investigate), beasts killed (Defeat), a talk
 *   and how it went (Talk), and time lived through (Survive).
 * - **Leads** may be wrong, but never end on nothing: a false one gives a clue that rules it out.
 * - **Marks:** done in under half the time (Fast), with no crime on the way (Clean), and with the
 *   optional parts done (Thorough), each raises the pay a quarter, as far as the giver can pay.
 * - **The journal** keeps plain facts and tells them in words when shown.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { personName } from '@worldforge/core/lore/names';
import { SPECIES_BY_ID, monstersOf, type Species } from '@worldforge/core/local/fauna';
import { TILE_M } from '@worldforge/core/local/chunk';
import { check, DC } from '../actors/checks';
import { Inventory } from '../actors/items/inventory';
import { makeItem, type Item } from '../actors/items/item';
import { hideId } from '../actors/items/defs';
import type { Resident } from '../world/population';
import type { PlacedPerson, SiteInfo, SitePlace } from '../worker/protocol';
import { cap, kmBetween } from '../util';
import type { PlaySession } from './session';
import { LEVELS, levelAbove, partLevel, TYPE_MARKS, type Level, whoOf, type Fact, type Lead, type Mark, type Part, type QTask, type Quest, type QuestOption, type QuestsData, type QuestWho, type RoleRef } from './quests/model';
import { TEMPLATE_BY_ID, TEMPLATES, turnsOf, type TaskSpec, type Template } from './quests/templates';
import type { RepType } from '../world/reputation';
import { NOTORIOUS } from './reputation';
import { carriedFor, countKill, HANDOVERS, TURN_CHECKS } from './quests/checks';
import { dispose, disposals } from './quests/places';
import { escortRobbed, releaseWard, wardsOf } from './quests/escort';
import type { QuestEngine } from './quests/engine';
import { bearingOf, dirTo, metres, offset } from './quests/geo';
import { migrate } from './quests/migrate';
import { leadLines, MARK_WORDS, tellQuest, todoLines, type TellingContext } from './quests/telling';
import { reconcile, runClocks } from './quests/world';
import { fill, lowerFirst, moneyWords, num, placeName } from './quests/words';
import type { Infestation } from './pests';

export type { Quest, QuestOption, QuestsData, QuestWho, RoleRef } from './quests/model';
export { whoOf } from './quests/model';
export { fill, moneyWords, placeName } from './quests/words';

const WEEK = 7 * 86400;
/** Days a quest that grows has, at the least, from then. */
const GROWN_DAYS = 14;
/** How far off a ruin or lair may be (km), and a town for a letter. */
const LAIR_KM = 15, TOWN_KM = 40;
/** The kinds of place with a notice board. */
export const BOARD_KINDS = new Set(['market', 'inn', 'tavern', 'temple', 'civic', 'guild', 'keep']);
/** Where a thing for a town is handed over (anyone there will see it delivered). */
export const HANDOVER_KINDS = new Set(['inn', 'tavern', 'market', 'civic', 'guild']);
/** Bounty by a beast's size (copper), and how many a bounty asks for. */
const SIZE_BOUNTY: Record<string, number> = { small: 6, medium: 15, large: 30 };
/** Beasts kept, by the keeper's trade. */
const KEPT: [RegExp, string[]][] = [[/shepherd/, ['sheep']], [/goatherd/, ['goat']], [/swineherd/, ['pig']], [/drover|herder/, ['cattle']], [/farmer|cottar|plough/, ['sheep', 'cattle', 'goat', 'pig']]];
/** Each mark met raises the pay so much, as far as the giver's means allow. */
const MARK_STEP = 0.25;
const MEANS_CAP: Record<string, number> = { destitute: 0, poor: 0.25, middling: 0.5, comfortable: 0.75, rich: 1 };


/** What the country about a settlement holds, for its quests: its wild beasts, its ruins and lairs, its neighbours. */
export interface Country {
  beasts: { id: string; density: number }[];
  /** The ruins and lairs about: their id, kind (crypt, tower, cave...) and whether a curse lies on them (and its story). */
  lairs: { name: string; lon: number; lat: number; id?: string; kind?: string; cursed?: boolean; story?: string; curse?: string; heart?: number }[];
  towns: { id: string; name: string; tier: string; lon: number; lat: number; km: number }[];
  /**
   * In a city of the deep (U6): the cities of friendly realms, those of the realms it is at war
   * with (or raids, or feuds with), and the enemy (the first of them).
   */
  deep?: {
    ally: Country['towns']; foe: Country['towns']; foeRealm?: { id: number; name: string; people: string };
    /**
     * The caverns of the deep about the city (peacetime work, from 4 December 2026): each with its
     * level, the beasts of the deep that keep to its kind, who holds it if it is a fallen city, and
     * its horror if it has one.
     */
    caverns?: { id: string; name: string; kind: string; lon: number; lat: number; km: number; z: number; beasts: string[]; ruin?: 'beasts' | 'monsters'; horror?: string }[];
  };
  /** A town of the land near a way down (game/deep-ties.ts): the way, and the nearest city of the deep beyond it. */
  below?: { mouth: string; city: { id: string; name: string; lon: number; lat: number; km: number }; people: string };
}

/** An obligation that starts a quest of its own (stage Q3: what character creation leaves owing). */
export interface Obligation {
  id: string;
  template: string;
  /** The person it is with (a creditor, a love, a rival), and kin who stand in for them or know of them. */
  party: RoleRef;
  kin?: RoleRef;
  /** What is owed or at stake (copper), and in words. */
  amount: number;
  what: string;
  /** Words for its text ({town}, {why}, {since}), flags it begins with, and days until it is due. */
  words?: Record<string, string>;
  flags?: string[];
  dueDays?: number;
  /** The quest the life began with (shown first in the journal). */
  featured?: boolean;
  /** It has a deeper cause, whatever the roll (a letter asking the wanderer home to trouble). */
  deep?: boolean;
}

/** Something the wanderer can say or do for a quest (in a talk, or at a place). */



/** The beasts of the deep worth a bounty (its hunters and pests, not its bats and beetles). */
const DEEP_PREY = ['deep_hound', 'rock_lurker', 'fungal_shambler', 'umber_burrower', 'fire_salamander'];
/** Who holds a fallen city of the deep, by kind (core lairs/deep.ts): those a bounty is paid on. */
const RUIN_HOLDERS: Record<'beasts' | 'monsters', string> = { beasts: 'giant_spider,giant_centipede,cave_lizard,giant_rat', monsters: 'troll,ghoul,risen_dead,skeleton,wraith' };

export class Quests implements QuestEngine {
  list: Quest[] = [];
  /** The country about each settlement or stretch of the wilds (asked of the worker once a game). */
  private country = new Map<string, Country | null>();
  /** What was said while acting (returned to the talk or the place). */
  private said: string[] = [];

  constructor(readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** The wanderer's inventory (QuestEngine). */
  get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }

  /** The quests the wanderer has taken and not yet finished. */
  active(): Quest[] {
    return this.list.filter((q) => q.state === 'active');
  }

  /** The part under way of a quest. */
  current(q: Quest): Part | undefined {
    const p = q.parts[q.parts.length - 1];
    return p?.state === 'active' ? p : undefined;
  }

  // ---- The country about ----------------------------------------------------------------------------

  /** Asks the worker about the country of a settlement (its beasts, ruins and neighbours), once. */
  async prepare(key: string, lon: number, lat: number): Promise<Country | null> {
    if (this.country.has(key)) return this.country.get(key) ?? null;
    this.country.set(key, null);
    const w = this.s.world;
    // A city of the deep (U6), or the deep away from its cities: its work is with the cities and
    // caverns of the deep, not the land's.
    if (key.startsWith('deeptown') || key.startsWith('deepwild:') || /^deeph\d+s\d+$/.test(key)) {
      const c = await this.deepCountry(key, lon, lat);
      this.country.set(key, c);
      return c;
    }
    const beasts = (await w.game?.(lon, lat, this.s.sky.season === 'winter')) ?? [];
    const area = w.requestArea ? await w.requestArea({ west: lon - 0.25, east: lon + 0.25, south: lat - 0.18, north: lat + 0.18 }, true) : { roads: [], places: [] };
    const km = (p: { lon: number; lat: number }) => metres(p, { lon, lat }) / 1000;
    // Near a way down: the city of the deep beyond it (work below, from 4 December 2026).
    if (w.deepAtlas) await this.s.deep.load();
    const way = this.s.ties.wayNear(lon, lat);
    const c: Country = {
      ...(way?.city ? { below: { mouth: way.mouth.kind === 'delve' ? `the deep road of ${way.mouth.name}` : way.mouth.name, people: way.people ?? 'folk of the deep', city: { id: `deeptown${way.city.id}`, name: way.city.city!.name, lon: way.city.lon, lat: way.city.lat, km: Math.round(way.km + kmBetween(way.mouth.lon, way.mouth.lat, way.city.lon, way.city.lat)) } } } : {}),
      beasts,
      lairs: area.places.filter((p) => p.tier === 'lair' && km(p) <= LAIR_KM).sort((a, b) => km(a) - km(b)).slice(0, 6).map((p) => ({ name: p.name, lon: p.lon, lat: p.lat, id: p.id, kind: p.kind, ...(p.cursed ? { cursed: true, story: p.story, ...(p.curse ? { curse: p.curse } : {}), ...(p.heart !== undefined ? { heart: p.heart } : {}) } : {}) })),
      towns: area.places.filter((p) => p.tier !== 'lair' && p.tier !== 'grove' && p.tier !== 'pass' && p.tier !== 'way' && p.id !== key && km(p) >= 2).map((p) => ({ id: p.id, name: p.name, tier: p.tier, lon: p.lon, lat: p.lat, km: km(p) })).sort((a, b) => a.km - b.km).slice(0, 6),
    };
    this.country.set(key, c);
    return c;
  }

  /** The country of a city of the deep: the cities of the deep about it, its realm's friends and foes. */
  private async deepCountry(key: string, lon: number, lat: number): Promise<Country> {
    const a = await this.s.deep.load(), pol = this.s.politics;
    const node = pol.nodeOf(key), realm = pol.place(node)?.realmId;
    const km = (p: { lon: number; lat: number }) => metres(p, { lon, lat }) / 1000;
    const city = (i: number) => {
      const p = a?.places[i];
      return p?.city ? { id: `deeptown${i}`, name: p.city.name, tier: p.city.kind, lon: p.lon, lat: p.lat, km: km(p) } : null;
    };
    const citiesOf = (rs: Set<number>) => (a?.places ?? []).filter((p) => p.city && p.realmId !== undefined && rs.has(p.realmId) && p.id !== node).map((p) => city(p.id)!).filter((x) => x.km <= 900).sort((x, y) => x.km - y.km);
    const foes = realm !== undefined ? pol.foes(realm) : [], friends = realm !== undefined ? pol.friends(realm) : [];
    const foe = foes[0]?.realm;
    return {
      beasts: [], lairs: [],
      towns: (a?.places ?? []).filter((p) => p.city && p.id !== node && !foes.some((f) => f.realm.id === p.realmId)).map((p) => city(p.id)!).filter((x) => x.km >= 2 && x.km <= 600).sort((x, y) => x.km - y.km).slice(0, 6),
      deep: {
        caverns: (a?.places ?? []).filter((p) => !p.city && p.id !== node && km(p) <= 120).sort((x, y) => km(x) - km(y)).slice(0, 8).map((p) => ({
          id: `deep${p.id}`, name: p.name, kind: p.kind, lon: p.lon, lat: p.lat, km: km(p), z: p.tier ? -320 : -120,
          beasts: DEEP_PREY.filter((sp) => SPECIES_BY_ID.get(sp)?.monster?.caverns?.includes(p.kind)),
          ...(p.ruin?.held === 'beasts' || p.ruin?.held === 'monsters' ? { ruin: p.ruin.held } : {}), ...(p.horror ? { horror: p.horror } : {}),
        })),
        ally: citiesOf(new Set([...friends.map((f) => f.id), ...(realm !== undefined ? [realm] : [])])).slice(0, 4),
        foe: citiesOf(new Set(foes.map((f) => f.realm.id))).slice(0, 4),
        ...(foe ? { foeRealm: { id: foe.id, name: foe.name, people: foe.people } } : {}),
      },
    };
  }

  /** Where the wanderer is, for the country about: the settlement they are in, or a stretch of the wilds (about 20 km across). */
  hereKey(): { key: string; lon: number; lat: number } {
    const [lon, lat] = this.s.travel.party(), g = this.s.game;
    // (In a hold's halls, below its city's level, the hold is the place; from play, 4 December 2026.)
    const town = this.s.justice.settlement() ?? g.hud.halls;
    if (town) return { key: town.id, lon, lat };
    // In the deep away from its cities, the country is the deep's, not the land's above it.
    if (g.z !== null && g.z <= -60) return { key: `deepwild:${Math.round(lon * 5)}:${Math.round(lat * 5)}`, lon, lat };
    return { key: `wild:${Math.round(lon * 5)}:${Math.round(lat * 5)}`, lon, lat };
  }

  /** Asks about the country where the wanderer is, if it has not been asked yet (each turn; cheap once asked). */
  prepareHere(): Promise<Country | null> | null {
    const h = this.hereKey();
    return this.country.has(h.key) ? null : this.prepare(h.key, h.lon, h.lat);
  }

  countryOf(key: string): Country | null {
    return this.country.get(key) ?? null;
  }

  // ---- Making quests from templates ---------------------------------------------------------------------

  private species(c: Country | null, pred: (s: Species) => boolean): Species[] {
    return (c?.beasts ?? []).map((b) => SPECIES_BY_ID.get(b.id)).filter((s): s is Species => !!s && pred(s));
  }

  /** The rats at a giver's place: the place itself, or the store nearest where a keeper stands (game/pests.ts). */
  private pestsOf(giver: RoleRef): Infestation | null {
    if (giver.lon === undefined || giver.lat === undefined) return null;
    return this.s.pests.near({ lon: giver.lon, lat: giver.lat }, giver.kind === 'place' ? 40 : 120);
  }

  private holds(t: Template, giver: RoleRef, c: Country | null, ob?: Obligation): boolean {
    return t.preconditions.every((p) => {
      switch (p) {
        case 'country.predator': return this.species(c, isPredator).length > 0;
        case 'country.hide': return this.species(c, hasHide).length > 0;
        case 'country.town': return (c?.towns ?? []).some((x) => x.km <= TOWN_KM);
        case 'country.lair': return (c?.lairs.length ?? 0) > 0;
        case 'country.monster': return this.species(c, (s) => !!s.monster).length > 0;
        case 'town.sewer': return (this.s.hereSite()?.waysDown ?? []).some((w) => w.kind === 'sewer');
        case 'giver.keepsBeasts': return giver.kind === 'person' && KEPT.some(([re]) => re.test(giver.name));
        case 'obligation': return !!ob;
        // The plague in the town about (game/epidemics.ts); its gates not shut by quarantine.
        case 'town.plague': return !!this.s.epidemics.plagueIn(this.s.epidemics.hereIndex());
        case 'town.open': return !this.s.epidemics.isShut(this.s.justice.settlement()?.id);
        // Vermin at the giver's place (game/pests.ts).
        case 'giver.rats': return !!this.pestsOf(giver);
        case 'giver.fox': return this.pestsOf(giver)?.fox !== undefined && this.g.time >= (this.pestsOf(giver)?.fox ?? Infinity);
        // A city of the deep at war (U6), and one with friends to send word to.
        case 'deep.war': return !!c?.deep?.foe.length && !!c.deep.foeRealm;
        case 'deep.ally': return !!c?.deep?.ally.length;
        // Peacetime work in the deep (from 4 December 2026).
        case 'deep.beasts': return !!c?.deep?.caverns?.some((x) => x.beasts.length);
        case 'deep.ruin': return !!c?.deep?.caverns?.some((x) => x.ruin);
        case 'deep.horror': return !!c?.deep?.caverns?.some((x) => x.horror);
        case 'deep.city': return !!c?.deep;
        case 'country.below': return !!c?.below;
      }
      return false;
    });
  }

  /**
   * A quest from a template for a giver, its roles bound from the country about (by a seeded roll);
   * null if a role it must have cannot be filled. Offered, not yet taken.
   */
  make(t: Template, giver: RoleRef, c: Country | null, seed: number, at: { lon: number; lat: number }, o: { ob?: Obligation; heirs?: RoleRef['heirs']; words?: Record<string, string> } = {}): Quest | null {
    if (!this.holds(t, giver, c, o.ob)) return null;
    const rnd = mulberry32(seed);
    const pick = <T>(xs: T[]): T | undefined => xs[Math.floor(rnd() * xs.length)];
    const n = t.n ? t.n[0] + Math.floor(rnd() * (t.n[1] - t.n[0] + 1)) : 1;
    // (An obligation may bring its deeper cause with it: word that there is trouble at home.)
    const deep = rnd() < (t.escalationChance ?? 0) || !!o.ob?.deep;
    const words: Record<string, string> = { n: num(n), days: String(t.days ?? ''), giver: whoOf(giver), ...(giver.siteName ? { town: giver.siteName } : {}), ...(o.ob?.words ?? {}), ...(o.words ?? {}), ...(o.ob?.dueDays !== undefined ? { dueDays: String(o.ob.dueDays) } : {}) };
    // One template told for many askers: the words for the asker's trade.
    if (t.wordsByTrade && giver.kind === 'person') Object.assign(words, t.wordsByTrade.find(([re]) => new RegExp(re).test(giver.name))?.[1] ?? {});
    const roles: Record<string, RoleRef | null> = {};
    const g = { ...giver, ...(o.heirs ? { heirs: o.heirs } : {}) };
    let n2 = n;
    for (const [key, spec] of Object.entries(t.roles)) {
      let r: RoleRef | null = null;
      switch (spec.source) {
        case 'giver':
          r = g;
          break;
        case 'regionPredator': {
          // A herd may simply have strayed: then no culprit (unless there is a deeper cause to find).
          if (spec.optional && !deep && rnd() < 0.3) break;
          const sp = pick(this.species(c, (s) => isPredator(s) && s.size !== 'huge'));
          if (sp) r = { kind: 'species', id: sp.id, name: sp.name, species: sp.id };
          break;
        }
        case 'regionMonster':
        case 'belowMonster': {
          // A monster of the country about (the regional bestiary's), or of the sewers below.
          const sp = pick(spec.source === 'belowMonster' ? monstersOf(spec.below ?? 'sewer') : this.species(c, (s) => !!s.monster));
          if (sp?.monster) {
            r = { kind: 'species', id: sp.id, name: sp.name, species: sp.id };
            words[`${key}Lore`] = sp.monster.lore;
            words[`${key}Signs`] = sp.monster.signs;
            words[`${key}Bane`] = sp.monster.weak.join(' or ');
          }
          break;
        }
        case 'regionHide': {
          const sp = pick(this.species(c, (s) => hasHide(s) && s.size !== 'huge'));
          if (sp) {
            r = { kind: 'species', id: sp.id, name: sp.name, species: sp.id };
            words.hide = hideId(sp);
            words.hides = hideId(sp).startsWith('pelt') ? 'pelts' : 'hides';
          }
          break;
        }
        case 'nearTown': {
          const near = (c?.towns ?? []).filter((x) => x.km <= TOWN_KM).slice(0, 3);
          const tw = pick(near);
          if (tw) {
            r = { kind: 'site', id: tw.id, name: tw.name, siteId: tw.id, siteName: tw.name, lon: tw.lon, lat: tw.lat };
            words.km = String(Math.round(tw.km));
            words.dir = dirTo(at, tw);
            words[`${key}Km`] = words.km;
            words[`${key}Dir`] = words.dir;
            words[`${key}Tier`] = tw.tier;
          }
          break;
        }
        case 'warAlly':
        case 'warFoe': {
          const tw = pick((spec.source === 'warAlly' ? c?.deep?.ally : c?.deep?.foe) ?? []);
          if (tw) {
            r = { kind: 'site', id: tw.id, name: tw.name, siteId: tw.id, siteName: tw.name, lon: tw.lon, lat: tw.lat };
            words.km = String(Math.round(tw.km));
            words.dir = dirTo(at, tw);
          }
          if (c?.deep?.foeRealm) words.foePeople = c.deep.foeRealm.people;
          break;
        }
        case 'belowCity': {
          const b = c?.below;
          if (b) {
            r = { kind: 'site', id: b.city.id, name: b.city.name, siteId: b.city.id, siteName: b.city.name, lon: b.city.lon, lat: b.city.lat };
            words.km = String(b.city.km);
            words.mouth = b.mouth;
            words.belowPeople = b.people;
          }
          break;
        }
        case 'deepCavern': {
          // A cavern of the deep about the city: one its bounty beasts keep to, a fallen city held, or a horror's lair.
          const want = spec.kinds ?? 'beasts';
          const cv = pick((c?.deep?.caverns ?? []).filter((x) => (want === 'ruin' ? !!x.ruin : want === 'horror' ? !!x.horror : x.beasts.length > 0)));
          if (cv) {
            r = { kind: 'lair', id: cv.id, name: cv.name, lon: cv.lon, lat: cv.lat, z: cv.z };
            words.km = String(Math.round(cv.km));
            words.dir = dirTo(at, cv);
            words[`${key}Kind`] = cv.kind;
            if (want === 'beasts') {
              const sp = SPECIES_BY_ID.get(pick(cv.beasts) ?? '');
              if (sp) words.deepBeast = sp.id;
            }
            if (want === 'ruin' && cv.ruin) words.ruinHeld = cv.ruin;
            if (want === 'horror' && cv.horror) words.horror = cv.horror;
          }
          break;
        }
        case 'deepPrey': {
          // The beast (or beasts) of the cavern chosen before (`deepCavern`, in the roles' order).
          const ids = words.ruinHeld ? RUIN_HOLDERS[words.ruinHeld as 'beasts' | 'monsters'] : words.horror ? 'deep_horror' : words.deepBeast;
          const sp = SPECIES_BY_ID.get((ids ?? '').split(',')[0]);
          if (sp) {
            r = { kind: 'species', id: ids!, name: words.horror ?? (words.ruinHeld ? (words.ruinHeld === 'beasts' ? 'beasts of the ruins' : 'things of the ruins') : sp.name), species: ids };
            words.beasts = words.ruinHeld ? r.name : sp.plural;
            if (sp.monster?.lore) words.BeastLore = sp.monster.lore;
          }
          break;
        }
        case 'captive': {
          // One of the giver's people held by the enemy (U6, a ransom): named now, met when freed.
          const node = this.s.politics.nodeOf(giver.siteId ?? undefined), realm = this.s.politics.realm(this.s.politics.place(node)?.realmId);
          const ci = realm?.culture ?? 0, cr = mulberry32(hashString(`captive#${seed}`)), female = cr() < 0.45, nm = personName(ci, female, cr);
          r = { kind: 'person', id: `captive:${seed}`, name: 'captive', given: nm.given, siteId: giver.siteId ?? null, siteName: giver.siteName, lon: at.lon, lat: at.lat };
          words[key] = nm.given;
          words.captiveCulture = String(ci);
          words.captiveFemale = female ? '1' : '';
          break;
        }
        case 'giverTown':
          if (giver.siteId) r = { kind: 'site', id: giver.siteId, name: giver.siteName ?? 'home', siteId: giver.siteId, siteName: giver.siteName, lon: at.lon, lat: at.lat };
          break;
        case 'warBand': {
          const f = c?.deep?.foeRealm;
          if (f) {
            r = { kind: 'species', id: `foe:${f.id}`, name: `warriors of the ${f.people}`, species: `foe:${f.id}` };
            words.foePeople = f.people;
          }
          break;
        }
        case 'nearLair': {
          const kinds = spec.kinds ? new RegExp(spec.kinds) : null;
          // A curse of a kind: only a land's heart under it (or, matching nothing, a cursed place of no known kind).
          const curse = spec.curse ? new RegExp(spec.curse) : null;
          const l = pick((c?.lairs ?? []).filter((x) => (!kinds || kinds.test(x.kind ?? '')) && (!spec.cursed || x.cursed) && (!curse || (curse.test(x.curse ?? '') && (x.heart !== undefined || !x.curse)))));
          if (l) {
            r = { kind: 'lair', id: l.name, name: l.name, lon: l.lon, lat: l.lat, ...(l.id ? { placeId: l.id } : {}), ...(l.curse ? { curse: l.curse } : {}), ...(l.heart !== undefined ? { heart: l.heart } : {}) };
            if (l.story) words[`${key}Story`] = l.story;
            words.km = String(Math.max(1, Math.round(metres(at, l) / 1000)));
            words.dir = dirTo(at, l);
            words[`${key}Km`] = words.km;
            words[`${key}Dir`] = words.dir;
          }
          break;
        }
        case 'giverBeasts': {
          const kinds = giver.kind === 'person' ? KEPT.find(([re]) => re.test(giver.name))?.[1] : undefined;
          const sp = kinds && SPECIES_BY_ID.get(pick(kinds)!);
          if (sp && giver.lon !== undefined && giver.lat !== undefined) {
            const spot = offset({ lon: giver.lon, lat: giver.lat }, rnd() * 360, 1200 + rnd() * 2300);
            r = { kind: 'beasts', id: `${giver.id}#${sp.id}`, name: `${whoOf(giver)}'s ${sp.plural}`, species: sp.id, count: n, state: 'astray', ...spot };
            words.kept = sp.plural;
          }
          break;
        }
        case 'deepLair': {
          const prize = Object.values(roles).find((x) => x?.kind === 'beasts');
          if (!deep || !prize?.lon) break;
          const l = (c?.lairs ?? []).filter((x) => metres(x, { lon: prize.lon!, lat: prize.lat! }) < 9000)[0];
          if (l) r = { kind: 'lair', id: l.name, name: l.name, lon: l.lon, lat: l.lat };
          break;
        }
        case 'giverTie': {
          // One of the asker's own people (world/talk.ts tie words): a neighbour they feud with, one
          // who owes them, a sweetheart, kin; found among the people about, at their home.
          const self = giver.kind === 'person' ? [...this.s.people.everyone()].find((x) => x.p.id === giver.id) : undefined;
          const ties = (self?.p.ties ?? []).filter((x) => new RegExp(`^(${spec.tie})$`).test(x.kind));
          const named = ties.map((x) => ({ tie: x, m: /(?:with|to|by|on) (.+?) \(([^)]+)\), ([^.]+?)(?:, over (.+))?\.$/.exec(x.text) })).filter((x) => !!x.m);
          const found = named.map((x) => ({ ...x, r: [...this.s.people.everyone()].find((y) => y.p.name === x.m![1]) })).filter((x) => !!x.r);
          const hit = pick(found);
          if (hit?.r) {
            const p = hit.r.p, home = p.home ?? { x: hit.r.x, y: hit.r.y };
            const [lon, lat] = this.s.travel.frame.toLL([(home.x + 0.5) * TILE_M, -(home.y + 0.5) * TILE_M]);
            r = { kind: 'person', id: p.id, name: p.trade.toLowerCase(), given: p.given, means: p.means, siteId: giver.siteId ?? null, siteName: giver.siteName, lon, lat };
            words[`${key}Trade`] = p.trade.toLowerCase();
            if (hit.m![4]) words[`${key}Over`] = hit.m![4];
          }
          break;
        }
        case 'fixedSpecies': {
          const sp = SPECIES_BY_ID.get(spec.species ?? '');
          if (sp) r = { kind: 'species', id: sp.id, name: sp.name, species: sp.id };
          break;
        }
        case 'later':
          // Bound when a task done in a town binds it (quest depth: `bindLater`).
          break;
        case 'townFolk': {
          // One of the people of the giver's town, of a trade wanted (an interloper, a runaway).
          const re = new RegExp(spec.trades ?? '.');
          const folk = [...this.s.people.everyone()].filter((x) => x.p.age >= 16 && x.p.id !== giver.id && !x.p.id.startsWith('ev:') && !this.s.people.dead.has(x.p.id) && re.test(x.p.trade.toLowerCase()));
          folk.sort((a, b) => (a.p.id < b.p.id ? -1 : 1));
          const hit = pick(folk);
          if (hit) {
            r = this.personRef(hit, giver.siteId ?? null, giver.siteName);
            words[`${key}Trade`] = hit.p.trade.toLowerCase();
          }
          break;
        }
        case 'named': {
          // Someone named in the story but not met (a dead traveller, a cousin gone missing).
          const cr = mulberry32(hashString(`${key}#${seed}`)), female = cr() < 0.45, nm = personName(this.s.townCulture() ?? 0, female, cr);
          r = { kind: 'person', id: `named:${seed}:${key}`, name: spec.trades ?? 'traveller', given: nm.given, siteId: null };
          words[`${key}He`] = female ? 'she' : 'he';
          words[`${key}Him`] = female ? 'her' : 'him';
          words[`${key}His`] = female ? 'her' : 'his';
          break;
        }
        case 'obligationParty':
          r = o.ob ? { ...o.ob.party } : null;
          break;
        case 'obligationKin':
          r = o.ob?.kin ? { ...o.ob.kin } : null;
          break;
        case 'obligationRecord':
          r = o.ob ? { kind: 'debt', id: o.ob.id, name: o.ob.what, count: o.ob.amount } : null;
          if (o.ob) words.amount = moneyWords(o.ob.amount);
          break;
      }
      if (!r && spec.onMissing === 'abort') return null;
      if (o.ob) {
        words.amount ??= moneyWords(o.ob.amount);
        words.amountN = String(o.ob.amount);
      }
      roles[key] = r;
      if (r) {
        words[key] = whoOf(r);
        if (r.kind === 'species') {
          // (A realm's warriors are no beast of the bestiary: their name is already plural.)
          const sp = SPECIES_BY_ID.get(r.species!);
          words[`${key}s`] = sp?.plural ?? r.name;
        }
      }
    }
    // A deeper cause rolled: one of the template's hidden turns whose roles are filled (quest depth).
    const flags = [...(o.ob?.flags ?? [])];
    if (deep && t.turns?.length) {
      const can = t.turns.filter((tu) => (tu.needs ?? []).every((k) => !!roles[k]));
      let roll = rnd() * can.reduce((a, tu) => a + (tu.weight ?? 1), 0);
      const tu = can.find((x) => (roll -= x.weight ?? 1) < 0) ?? can[0];
      if (tu) flags.push(tu.flag);
    }
    // A bounty's count goes by the beast's size.
    const prey = roles.prey?.species ? SPECIES_BY_ID.get(roles.prey.species) : undefined;
    if (prey) {
      n2 = prey.size === 'small' ? 2 + Math.floor(rnd() * 2) : prey.size === 'large' ? 1 : 1 + Math.floor(rnd() * 2);
      words.preyN = n2 === 1 ? `a ${prey.name}` : `${num(n2)} ${prey.plural}`;
      words.troubled = n2 === 1 ? `A ${prey.name} has` : `${cap(prey.plural)} have`;
      words.them = n2 === 1 ? 'it' : `${num(n2)} of them`;
      if (t.reward.perPrey) words.n = num(n2);
    }
    // Vermin: as many as there are at the place, and only those there count.
    if (t.pests) {
      const inf = this.pestsOf(giver);
      if (!inf) return null;
      words.place = placeName(inf.name);
      roles.place = { kind: 'place', id: inf.key, name: placeName(inf.name), siteId: inf.siteId, lon: inf.lon, lat: inf.lat };
      if (t.pests === 'rats' && prey) {
        n2 = inf.rats;
        words.preyN = `${num(n2)} ${prey.plural}`;
        words.them = `${num(n2)} of them`;
        if (t.reward.perPrey) words.n = num(n2);
      }
    }
    // A notice is the giver's words: a person's own, a place's in the third person.
    const me = giver.kind === 'person';
    const copper = Math.round(t.reward.base + (t.reward.perN ?? 0) * n + (t.reward.perKm ?? 0) * Number(words.km ?? 0) + (t.reward.perPrey && prey ? n2 * (SIZE_BOUNTY[prey.size] ?? 15) : 0));
    const giverKey = giver.kind === 'place' ? giver.placeId : giver.id;
    const q: Quest = {
      id: `q${hashString(`${giver.kind}:${giverKey}:${t.id}:${o.ob?.id ?? `${Math.floor(this.g.time / WEEK)}:${seed}`}`).toString(36)}`,
      template: t.id, level: t.baseLevel, title: cap(fill(t.title, words)),
      text: cap(fill(t.text, { ...words, giver: me ? 'I' : whoOf(giver) }, me)),
      giver: roles.giver ?? roles.creditor ?? Object.entries(t.roles).map(([k, r2]) => (r2.source === 'obligationParty' || r2.source === 'obligationKin' ? roles[k] : null)).find((x) => !!x) ?? g,
      roles, parts: [], beat: null, flags, state: 'offered', posted: this.g.time,
      reward: { copper, regard: t.reward.regard }, spoilt: [], facts: [], seed, n: prey && t.reward.perPrey ? n2 : n, deep, words,
    };
    if (prey) q.words.preyCount = String(n2);
    return q;
  }

  /** The notices posted on a town's boards this week (three to five; every board shows the town's). */
  notices(site: SiteInfo, place?: SitePlace): Quest[] {
    void place;
    const c = this.countryOf(site.id);
    if (!c) return [];
    const week = Math.floor(this.g.time / WEEK);
    const rnd = mulberry32(hashString(`${this.s.o.settings.seed}#notices#${site.id}#${week}`));
    const posting = (p: SitePlace) => TEMPLATES.filter((t) => t.posts && new RegExp(t.posts).test(p.role ?? p.kind));
    const posters = site.places.filter((p) => posting(p).length).map((p) => ({ p, k: rnd() })).sort((a, b) => a.k - b.k).map((x) => x.p);
    const n = 3 + Math.floor(rnd() * 3), out: Quest[] = [];
    for (const p of posters) {
      if (out.length >= n) break;
      const giver: RoleRef = { kind: 'place', id: p.id, placeId: p.id, name: placeName(p.name), siteId: site.id, siteName: site.name, lon: p.lon, lat: p.lat };
      const seed = hashString(`${site.id}#${p.id}#${week}`);
      const choices = posting(p).filter((t) => this.holds(t, giver, c));
      const t = choices[Math.floor(mulberry32(seed)() * choices.length)];
      if (!t || out.some((x) => x.giver.name === giver.name)) continue;
      const q = this.make(t, giver, c, seed, { lon: site.lon, lat: site.lat });
      if (q && !out.some((x) => x.title === q.title)) out.push(this.known(q));
    }
    return out;
  }

  /** A quest already known (taken, or done) in place of a fresh copy of it. */
  private known(q: Quest): Quest {
    return this.list.find((x) => x.id === q.id) ?? q;
  }

  /** What a person asks of the wanderer, if anything (by their trade, the country, and a weekly roll). */
  askOf(r: Resident): Quest | null {
    const trade = r.p.trade.toLowerCase();
    if (r.p.age < 16) return null;
    const town = this.s.justice.settlement();
    const c = this.countryOf(this.hereKey().key);
    if (!c) return null;
    const week = Math.floor(this.g.time / WEEK), seed = hashString(`${r.p.id}#asks#${week}`), rnd = mulberry32(seed);
    // The wanderer's name here (docs/design/reputation.md): the folk do not ask a known villain for
    // help (a rogue may); a known hero is asked more often.
    const fame = this.s.reputation.knownAll(), rogue = isRogue(r), fv = this.s.factions.view(r);
    if (fame.villainy >= NOTORIOUS && !rogue) return null;
    // Their factions' regard (game/factions.ts): one whose people mistrust the wanderer asks nothing; a fellow member is the readier to ask.
    if (fv.value <= -30) return null;
    // (A rogue always has something for one known as a criminal.)
    const underworld = rogue && fame.criminal >= Math.min(...TEMPLATES.filter((t) => t.rogue).map((t) => t.rogue!.criminal));
    if (rnd() > 0.6 + 0.25 * fame.hero / 100 + (fv.fellow.length ? 0.2 : 0) && !underworld) return null;
    const [lon, lat] = this.s.travel.frame.toLL([(r.x + 0.5) * TILE_M, -(r.y + 0.5) * TILE_M]);
    const giver: RoleRef = { kind: 'person', id: r.p.id, name: trade, given: r.p.given, means: r.p.means, siteId: town?.id ?? null, siteName: town?.name ?? 'the country', lon, lat };
    // What they might ask, in an order of their own this week; the first that the world allows (a
    // feud needs the neighbour they feud with about, a letter a town near).
    // (Those the wanderer is known for first: fighting work for a warrior, carrying goods for a trader, ruins for a scholar.)
    // (The underworld's work only of a rogue, and only for one known well enough as a criminal; it comes first.)
    // (A faction's own work only of a fellow of it the wanderer belongs to; it comes first: game/factions.ts.)
    const fellowKinds = new Set(fv.fellow.map((f) => f.kind as string));
    const asked = (t: Template) => (t.faction ? t.faction.some((k) => fellowKinds.has(k)) : t.rogue ? rogue && fame.criminal >= t.rogue.criminal : !!t.asks && new RegExp(t.asks).test(trade));
    const choices = TEMPLATES.filter((t) => asked(t) && this.holds(t, giver, c)).map((t) => ({ t, k: rnd() - suited(t, fame) - (t.rogue ? 2 : 0) - (t.faction ? 2.5 : 0) })).sort((a, b) => a.k - b.k).map((x) => x.t);
    // The household, who would take the giver's part if they died.
    const heirs = [...this.s.people.everyone()].filter((x) => x.p.homeId === r.p.homeId && x.p.id !== r.p.id && x.p.age >= 16).map((x) => ({ id: x.p.id, name: x.p.trade.toLowerCase(), given: x.p.given }));
    for (const t of choices) {
      const q = this.make(t, giver, c, seed, { lon, lat }, { heirs });
      if (q) return this.known(q);
    }
    return null;
  }

  /** An obligation's own quest (stage Q3), taken up at once. */
  fromObligation(ob: Obligation): Quest | null {
    const t = TEMPLATE_BY_ID.get(ob.template);
    if (!t) return null;
    const h = this.hereKey();
    const q = this.make(t, ob.party, this.countryOf(h.key), hashString(`${ob.id}#${ob.template}`), h, { ob });
    if (!q || this.list.some((x) => x.id === q.id)) return q;
    if (ob.featured) q.featured = true;
    this.take(q);
    return q;
  }

  // ---- Taking up, and the parts -------------------------------------------------------------------------

  take(q: Quest): string {
    if (this.list.some((x) => x.id === q.id && x.state !== 'offered')) return 'You have that work in hand already.';
    const t = TEMPLATE_BY_ID.get(q.template);
    if (!t) return 'That work is no longer to be had.';
    const now = this.g.time;
    q.state = 'active';
    q.took = now;
    q.deadline = t.days ? now + t.days * 86400 : undefined;
    q.fair = t.fairDays ? t.fairDays * 86400 : undefined;
    const dueDays = q.words.dueDays !== undefined ? Number(q.words.dueDays) : t.dueDays;
    if (dueDays !== undefined) q.due = now + dueDays * 86400;
    this.fact(q, { act: t.preconditions.includes('obligation') ? 'carried' : 'took', who: whoOf(q.giver), what: q.title, pay: q.reward.copper });
    if (!this.list.includes(q)) this.list.push(q);
    this.enter(q, t.start);
    return `You take on the work: "${q.title}". (Shift+Q: your journal.)`;
  }

  /** Why a quest cannot be given up (a debt: its clocks must keep running), or null if it can. */
  bindingOf(q: Quest): string | null {
    return q.state === 'active' ? TEMPLATE_BY_ID.get(q.template)?.binding ?? null : 'It is not in hand.';
  }

  /** Gives up a quest in hand; returns why not if it cannot be (and nothing changes). */
  giveUp(q: Quest): string | null {
    const no = this.bindingOf(q);
    if (no) return no;
    q.state = 'failed';
    this.fact(q, { act: 'gave-up' });
    this.dropItems(q);
    return null;
  }

  /** Adds a plain fact to a quest's record (QuestEngine). */
  fact(q: Quest, f: Omit<Fact, 't'>): void {
    q.facts.push({ t: this.g.time, ...f });
  }

  /** Says something while acting, returned to the talk or the place (QuestEngine). */
  say(text: string): void {
    this.said.push(text);
  }

  /** Whether a role is filled and still valid. */
  valid(q: Quest, key: string): boolean {
    const r = q.roles[key];
    if (!r) return false;
    if (r.kind === 'person') return !this.s.people.dead.has(r.id);
    return true;
  }

  /** Begins a beat: a part with its tasks, made from the world as it is now; or its fallback if it cannot be made. */
  private enter(q: Quest, id: string, depth = 0): void {
    const t = TEMPLATE_BY_ID.get(q.template)!;
    const b = t.beats.find((x) => x.id === id);
    if (!b || depth > 8) return this.end(q);
    if ((b.needs ?? []).some((k) => !this.valid(q, k))) {
      this.fact(q, { act: 'skipped', what: b.title });
      return b.fallback ? this.enter(q, b.fallback, depth + 1) : this.end(q);
    }
    q.beat = b.id;
    const part: Part = { beat: b.id, level: b.level ?? partLevel(q.level), title: b.title, tasks: [], state: 'active', began: this.g.time };
    b.tasks.forEach((k, i) => {
      if (k.when && !this.valid(q, k.when)) return;
      part.tasks.push(this.task(q, k, `${b.id}.${i}`));
    });
    q.parts.push(part);
    if (q.parts.length > 1) this.fact(q, { act: 'part', what: b.title });
    // What is found or learnt as the beat begins (quest depth).
    if (b.found) {
      const what = fill(b.found, q.words);
      this.fact(q, { act: 'found', what });
      this.g.say(`You find ${what}.`);
    }
    if (b.learnt) {
      const what = fill(b.learnt, q.words);
      this.fact(q, { act: 'learnt', what });
      this.g.say(`You learn ${what}.`);
    }
    if (!part.tasks.length) return this.finish(q, part);
    // Beasts already found dead: the fetching is already the telling.
    for (const k of part.tasks) this.maybePivot(q, k);
  }

  /** A live task from its spec, filled with the quest's words and roles. */
  private task(q: Quest, k: TaskSpec, id: string): QTask {
    const r = k.role ? q.roles[k.role] : null;
    const w = q.words;
    const out: QTask = { id, type: k.type, label: cap(fill(k.label, w)), ...(k.role ? { role: k.role } : {}), ...(k.optional ? { optional: true } : {}) };
    if (k.match) out.match = fill(k.match, w);
    if (k.count !== undefined) out.count = k.count === 'n' ? q.n : k.count === 'prey' ? Number(w.preyCount ?? q.n) : k.count;
    if (k.deliverTo) out.deliverTo = k.deliverTo;
    // A place below or about (game/quests/places.ts): cleared, laid to rest, or searched.
    if (k.at) {
      const at = q.roles[k.at];
      if (at?.placeId) out.place = at.placeId;
      if (k.lifts && at?.heart !== undefined) out.heart = at.heart;
    }
    if (k.plant) out.plant = { def: k.plant.def, name: fill(k.plant.name, w) };
    if (k.by) out.by = k.by;
    if (k.lifts) out.lifts = true;
    if (k.type === 'defeat') {
      out.got = 0;
      // (Several kinds, comma-joined: the creatures holding a fallen city of the deep.)
      if (r?.species) out.species = r.species.split(',');
      const lair = k.waitsAt ? q.roles[k.waitsAt] : null;
      if (lair?.lon !== undefined && lair.lat !== undefined) out.lair = { lon: lair.lon, lat: lair.lat, ...(lair.z !== undefined ? { z: lair.z } : {}) };
      const near = k.near ? q.roles[k.near] : null;
      if (near?.lon !== undefined && near.lat !== undefined) out.near = { lon: near.lon, lat: near.lat, m: k.nearM ?? 300 };
      if (k.byNight) out.byNight = true;
    }
    if (k.options) {
      out.options = k.options.filter((o) => !o.needs || o.needs === 'debt' || this.valid(q, o.needs)).map((o) => ({
        id: o.id, label: fill(o.label, { ...w, ...(o.cost ? { cost: moneyWords(o.cost) } : {}) }),
        ...(o.needs === 'debt' ? { needsCopper: q.roles.debt?.count ?? Number(w.amountN ?? 0) } : o.cost ? { needsCopper: o.cost } : {}),
        ...(o.check ? { check: { ...o.check } } : {}),
        ...(o.gain !== undefined ? { gain: o.gain === 'amount' ? Number(w.amountN ?? 0) : o.gain } : {}),
        ...(o.regard ? { regard: o.regard } : {}),
      }));
    }
    if (k.clue) out.clue = { ...k.clue, ...(k.clue.said ? { said: fill(k.clue.said, w) } : {}) };
    if (k.pivot) out.pivot = { type: k.pivot.type, label: cap(fill(k.pivot.label, w)) };
    if (k.hours) {
      out.seconds = k.hours * 3600;
      out.since = this.g.time;
    }
    if (k.binds && (!k.binds.ifFlag || q.flags.some((f) => new RegExp(`^(${k.binds!.ifFlag})$`).test(f)))) out.binds = { role: k.binds.role, ...(k.binds.trades ? { trades: k.binds.trades } : {}) };
    if (k.flagOnDone) out.clue = { ...(out.clue ?? { skills: [], dc: 0 }), flag: k.flagOnDone };
    if (r && (k.type === 'explore' || k.type === 'investigate') && r.lon !== undefined && r.lat !== undefined) {
      if (k.leads === 'trail') out.leads = this.trail(q, r);
      else if (k.leads === 'role') out.leads = [{ text: `${cap(whoOf(r))}, ${this.distWords(r)}`, lon: r.lon, lat: r.lat!, radiusM: 150, sure: true }];
      else {
        out.lon = r.lon;
        out.lat = r.lat;
        out.radiusM = 150;
      }
    }
    if (k.type === 'deliver' && r) {
      out.siteId = r.kind === 'site' ? r.id : undefined;
      if (k.item) {
        const it = makeItem(k.item.def, { name: fill(k.item.name, q.words) });
        it.quest = q.id;
        if (k.item.contraband) it.contraband = true;
        out.item = it.uid;
        this.inv?.stow(it);
        this.s.player?.changed();
      }
    }
    if (k.type === 'collect' && k.role && r?.species && !out.match) out.match = `^${hideId(SPECIES_BY_ID.get(r.species)!)}$`;
    return out;
  }

  private distWords(p: { lon?: number; lat?: number }): string {
    const [lon, lat] = this.s.travel.party();
    if (p.lon === undefined || p.lat === undefined) return 'somewhere about';
    const m = metres({ lon, lat }, { lon: p.lon, lat: p.lat });
    return m < 1500 ? 'close by' : `${Math.round(m / 1000)} km to the ${dirTo({ lon, lat }, { lon: p.lon, lat: p.lat })}`;
  }

  /** The trail of missing beasts: where they truly went, and a neighbour's word that is wrong. */
  private trail(q: Quest, r: RoleRef): Lead[] {
    const rnd = mulberry32(q.seed ^ 0x51ed);
    const from = { lon: q.giver.lon ?? r.lon!, lat: q.giver.lat ?? r.lat! };
    const to = { lon: r.lon!, lat: r.lat! };
    const sure: Lead = { text: `Tracks of ${q.words.kept ?? 'beasts'} heading ${dirTo(from, to)}, ${Math.round(metres(from, to) / 100) / 10} km from home`, ...to, radiusM: 120, sure: true };
    const wrongDir = (bearingOf(from, to) + 90 + rnd() * 180) % 360;
    const wrong = offset(from, wrongDir, 900 + rnd() * 1200);
    const false_: Lead = { text: `A neighbour thinks the ${q.words.kept ?? 'beasts'} went ${dirTo(from, wrong)}, ${Math.round(metres(from, wrong) / 100) / 10} km off`, ...wrong, radiusM: 120, sure: false };
    return rnd() < 0.5 ? [sure, false_] : [false_, sure];
  }

  /** Beasts of the quest found dead (or a role gone): a task with a Pivot turns to what can be done. */
  private maybePivot(q: Quest, k: QTask): void {
    if (!k.pivot || k.done || !k.role) return;
    const r = q.roles[k.role];
    if (r?.kind === 'beasts' && r.state === 'dead') {
      this.fact(q, { act: 'pivot', what: k.label, why: `the ${q.words.kept ?? 'beasts'} are dead` });
      k.type = k.pivot.type;
      k.label = k.pivot.label;
      k.role = k.deliverTo ?? 'giver';
      delete k.deliverTo;
      delete k.pivot;
    }
  }

  /** Ends the part under way: the next beat by how it went (a branch, a flag and growth, or the next), or the end. */
  private finish(q: Quest, part: Part): void {
    const t = TEMPLATE_BY_ID.get(q.template)!;
    const b = t.beats.find((x) => x.id === part.beat)!;
    part.state = 'done';
    part.ended = this.g.time;
    part.outcome = part.tasks.find((k) => k.outcome)?.outcome;
    let next: string | null | undefined = b.next;
    const turn = turnsOf(b).find((o) => q.flags.includes(o.ifFlag));
    if (part.outcome && b.branches?.[part.outcome]) next = b.branches[part.outcome];
    else if (turn) {
      next = turn.next;
      if (turn.escalate || turn.to) this.escalate(q, t, turn.to);
    }
    if (next) this.enter(q, next);
    else this.end(q);
  }

  private escalate(q: Quest, t: Template, to?: Level): void {
    const top = t.escalatesTo ?? q.level;
    if (q.level === top) return;
    // Grown a level, or to the level named (never above what the template allows, nor below where it is).
    const want = to && LEVELS.indexOf(to) > LEVELS.indexOf(q.level) ? to : levelAbove(q.level);
    const up = LEVELS.indexOf(want) > LEVELS.indexOf(top) ? top : want;
    q.level = up;
    // More to do, and more time to do it in.
    if (q.deadline) q.deadline = Math.max(q.deadline, this.g.time + GROWN_DAYS * 86400);
    this.fact(q, { act: 'grew', what: up });
    this.g.say(`What began as ${lowerFirst(q.title)} is more than it seemed.`);
  }

  /** The quest is over: paid by its marks, the giver's regard won, or settled. */
  private end(q: Quest): void {
    if (q.state !== 'active') return;
    const t = TEMPLATE_BY_ID.get(q.template);
    q.beat = null;
    q.state = 'done';
    const now = this.g.time;
    // The marks: those that count for its tasks, and that were met.
    const types = new Set(q.parts.flatMap((p) => p.tasks.map((k) => k.type)));
    const counts = new Set<Mark>([...types].flatMap((k) => TYPE_MARKS[k]));
    const met: Mark[] = [];
    const spent = now - (q.took ?? now), allowed = q.deadline ? q.deadline - (q.took ?? now) : q.fair;
    if (counts.has('fast') && allowed && spent <= allowed / 2) met.push('fast');
    if (counts.has('clean') && !q.spoilt.includes('clean')) met.push('clean');
    const optional = q.parts.flatMap((p) => p.tasks.filter((k) => k.optional || k.clue?.need));
    if (counts.has('thorough') && optional.length && optional.every((k) => k.done)) met.push('thorough');
    q.marks = met;
    const factor = t?.reward.ifFlag && q.flags.includes(t.reward.ifFlag.flag) ? t.reward.ifFlag.factor : 1;
    const cap_ = q.giver.kind === 'person' ? MEANS_CAP[q.giver.means ?? 'middling'] ?? 0.5 : 0.75;
    // Cut by what went wrong on the way (robbed with an escort: game/quests/escort.ts), or nothing
    // at all when it ended the way the template does not pay for (a peace refused, a debt not paid).
    const lastWay = q.parts.map((p) => p.outcome).filter(Boolean).pop();
    const cut = lastWay && t?.reward.noPayOn?.includes(lastWay) ? 0 : q.payFactor ?? 1;
    // A name for this kind of work, where the giver lives, is paid a little more (up to a tenth: game/reputation.ts).
    const known = this.s.reputation.known(questFame(q)[0][0], this.s.reputation.scopeOf(q.giver.siteId));
    const pay = Math.round(q.reward.copper * factor * cut * (1 + Math.min(cap_, met.length * MARK_STEP)) * (1 + 0.1 * known / 100));
    if (pay > 0) this.inv?.earn(pay);
    if (q.giver.kind === 'person' && q.reward.regard * cut) this.s.people.opinions.add(q.giver.id, q.giver.name, 'did what I asked', q.reward.regard * factor * cut, now, 30);
    if (q.giver.kind === 'place' && q.giver.siteId) this.s.law.deed({ id: q.giver.siteId, name: q.giver.siteName ?? '' }, `work done for ${q.giver.name}`, Math.round(q.reward.regard / 2), now);
    // The giver (and those about them) know it was done: a name for it in their town (docs/design/reputation.md).
    if (cut > 0) questFame(q).forEach(([type, size], i) => this.s.reputation.deed(type, size, 2, this.s.reputation.scopeOf(q.giver.siteId), undefined, i === 0 && size >= 3 && type !== 'criminal' ? `saw to ${q.title.charAt(0).toLowerCase()}${q.title.slice(1)}` : undefined));
    // The giver's factions think the better of the wanderer, and it counts as work for them (game/factions.ts).
    if (cut > 0) {
      const who = q.giver.kind === 'person' ? [...this.s.people.everyone()].find((x) => x.p.id === q.giver.id) ?? null : null;
      const place = q.giver.kind === 'place' && q.giver.lon !== undefined && q.giver.lat !== undefined ? this.s.townPlacesFor({ lon: q.giver.lon, lat: q.giver.lat })?.find((p) => p.id === q.giver.placeId) ?? null : null;
      if (who || place) this.s.factions.workFor(who, place, Math.max(5, q.reward.regard));
    }
    this.dropItems(q);
    const outcome = q.parts.map((p) => p.outcome).filter(Boolean).pop();
    this.fact(q, { act: 'done', pay, what: met.join(','), why: outcome });
    this.s.player?.changed();
    if (pay > 0) this.say(`The work is done: ${moneyWords(pay)} paid${met.length ? ` (${met.map((m) => MARK_WORDS[m]).join(', ')})` : ''}.`);
    else this.say(`That is settled: ${lowerFirst(q.title)}.`);
  }

  /** Closes a quest the world has ended (QuestEngine). */
  close(q: Quest, state: 'expired' | 'overtaken' | 'waived' | 'failed', why: string): void {
    q.state = state;
    q.beat = null;
    this.fact(q, { act: state, why });
    this.dropItems(q);
    if (q.escort) releaseWard(this, q);
    this.g.say(state === 'expired' ? `The time for "${q.title}" has run out.` : state === 'waived' ? `${cap(why)}: "${q.title}" is settled.` : state === 'failed' ? `${cap(why)}: "${q.title}" has failed.` : `${cap(why)}: "${q.title}" is no more.`);
  }

  /** The people escorted (game/quests/escort.ts), kept in the world by the population while they go with the wanderer or wait. */
  wards(): PlacedPerson[] {
    return wardsOf(this);
  }

  /** The wanderer robbed: those escorted with them are robbed too (the pay halved). */
  onRobbed(): void {
    for (const q of this.active()) escortRobbed(this, q);
  }

  private dropItems(q: Quest): void {
    const inv = this.inv;
    if (!inv) return;
    for (const it of inv.d.items.filter((i) => i.quest === q.id)) inv.drop(it.uid);
  }

  // ---- As the world goes ---------------------------------------------------------------------------------

  /** A beast killed by the wanderer (or dead of wounds dealt): counted toward any task to kill its kind. */
  onKill(species: string, x?: number, y?: number): void {
    const sp = SPECIES_BY_ID.get(species);
    const ll = x !== undefined && y !== undefined ? this.s.travel.frame.toLL([(x + 0.5) * TILE_M, -(y + 0.5) * TILE_M]) : null;
    const at = ll ? { lon: ll[0], lat: ll[1] } : undefined;
    for (const q of this.active()) {
      const part = this.current(q);
      for (const k of part?.tasks ?? []) countKill(this, q, k, species, sp?.name ?? species, at);
      if (part) this.settle(q, part);
    }
  }

  /** A crime done while at work spoils its Clean mark. */
  onCrime(): void {
    for (const q of this.active()) if (!q.spoilt.includes('clean')) q.spoilt.push('clean');
  }

  /** Each turn: roles checked, clocks, deadlines, places reached, clues, time lived through. */
  run(): void {
    const g = this.g, now = g.time;
    const [lon, lat] = this.s.travel.party();
    const here = { lon, lat };
    for (const q of this.active()) {
      if (q.deadline && now > q.deadline) {
        this.close(q, 'expired', 'the time ran out');
        continue;
      }
      if (!reconcile(this, q)) continue;
      runClocks(this, q);
      const part = this.current(q);
      if (!part) continue;
      for (const k of part.tasks) {
        if (k.done) continue;
        this.maybePivot(q, k);
        TURN_CHECKS[k.type]?.(this, q, k, here);
      }
      this.settle(q, part);
    }
    for (const m of this.said.splice(0)) g.say(m);
  }

  /** Ends the part under way if every task it must have is done. */
  private settle(q: Quest, part: Part): void {
    if (q.state !== 'active' || part.state !== 'active') return;
    for (const k of part.tasks) if (k.done && k.binds) this.bindLater(q, k);
    if (part.tasks.every((k) => k.done || k.optional)) this.finish(q, part);
  }

  /** A resident's place in a quest (a role): who they are, and where they live. */
  personRef(r: Resident, siteId: string | null, siteName?: string): RoleRef {
    const p = r.p, home = p.home ?? { x: r.x, y: r.y };
    const [lon, lat] = this.s.travel.frame.toLL([(home.x + 0.5) * TILE_M, -(home.y + 0.5) * TILE_M]);
    return { kind: 'person', id: p.id, name: p.trade.toLowerCase(), given: p.given, means: p.means, siteId, siteName, lon, lat };
  }

  /**
   * A task done in a town binds a role left for later (quest depth): one of the people of the town
   * where the wanderer is, of a trade wanted if any is about, chosen by the quest's own roll; their
   * home is told to the wanderer. Nothing if the wanderer is not in a town, or no one fits (the beat
   * that needs them falls back).
   */
  private bindLater(q: Quest, k: QTask): void {
    const b = k.binds!, key = b.role;
    delete k.binds;
    if (q.roles[key]) return;
    const town = this.s.justice.settlement();
    if (!town) return;
    const used = new Set(Object.values(q.roles).map((r) => r?.id));
    const folk = [...this.s.people.everyone()].filter((x) => x.p.age >= 16 && !x.p.id.startsWith('ev:') && !used.has(x.p.id) && !this.s.people.dead.has(x.p.id) && !!x.p.home && !/^street/.test(x.p.homeId)).sort((a, c) => (a.p.id < c.p.id ? -1 : 1));
    if (!folk.length) return;
    const re = b.trades ? new RegExp(b.trades) : null;
    const fit = re ? folk.filter((x) => re.test(x.p.trade.toLowerCase())) : [];
    const list = fit.length ? fit : folk;
    const hit = list[Math.floor(mulberry32(hashString(`${q.seed}#bind#${key}`))() * list.length)];
    const r = this.personRef(hit, town.id, town.name);
    q.roles[key] = r;
    q.words[key] = whoOf(r);
    q.words[`${key}Trade`] = r.name;
    this.s.whereabouts.know({ id: r.id, name: hit.p.name, given: hit.p.given, siteId: town.id, siteName: town.name, lon: r.lon!, lat: r.lat!, fuzzM: 0, how: 'told', note: `told you by those who know them, for "${q.title}"`, t: this.g.time });
    this.fact(q, { act: 'bound', who: whoOf(r), what: r.name, where: town.name });
  }

  /**
   * Settles the part under way from outside the engine, the way it went (a pardon bought, the border
   * crossed: game/desertion.ts): its tasks done, and the next beat by that outcome.
   */
  resolve(q: Quest, outcome: string): void {
    const part = this.current(q);
    if (q.state !== 'active' || !part) return;
    for (const k of part.tasks) k.done = true;
    const k = part.tasks[0];
    if (k) k.outcome = outcome;
    this.finish(q, part);
  }





  // ---- What can be said or done for a quest ------------------------------------------------------------------

  /** The things carried that count toward a collect task, and how many (game/quests/checks.ts). */
  carried(k: QTask): { items: Item[]; n: number } {
    return carriedFor(this.inv, k);
  }

  /**
   * What can be said or done for the quests in hand with someone (a person talked to) or at a place
   * of a town: talks, things handed over, things carried to their town, by each task type's
   * `HANDOVERS` entry (game/quests/checks.ts). `siteId` is the town they are in, and `handover`
   * whether things for that town can be left with them.
   */
  optionsFor(who: QuestWho): QuestOption[] {
    const out: QuestOption[] = [];
    for (const q of this.active()) {
      for (const k of this.current(q)?.tasks ?? []) {
        if (!k.done) out.push(...(HANDOVERS[k.type]?.offer(this, q, k, who, `q:${q.id}:${k.id}`) ?? []));
      }
    }
    return out;
  }

  /** Says or does one of `optionsFor`; returns what came of it (or why it could not be done). */
  choose(id: string): string {
    const [, qid, tid, opt] = id.split(':');
    const q = this.active().find((x) => x.id === qid);
    const part = q && this.current(q);
    const k = part?.tasks.find((x) => x.id === tid);
    const h = k && HANDOVERS[k.type];
    if (!q || !part || !k || k.done || !h) return '';
    const no = h.act(this, q, k, opt);
    if (no !== null) return no;
    this.settle(q, part);
    return this.said.splice(0).join(' ');
  }

  // ---- Work in the field (rounding up beasts found) -----------------------------------------------------------

  /** The retrieve tasks whose beasts are found near the wanderer. */
  private nearPrize(): { q: Quest; k: QTask; r: RoleRef }[] {
    const [lon, lat] = this.s.travel.party();
    const out: { q: Quest; k: QTask; r: RoleRef }[] = [];
    for (const q of this.active()) for (const k of this.current(q)?.tasks ?? []) {
      const r = k.role ? q.roles[k.role] : null;
      if (k.type === 'retrieve' && !k.done && r?.kind === 'beasts' && r.state === 'found' && r.lon !== undefined && metres({ lon, lat }, { lon: r.lon, lat: r.lat! }) < 250) out.push({ q, k, r });
    }
    return out;
  }

  fieldActions(): { id: string; label: string; why?: string | null }[] {
    return [
      ...this.nearPrize().map(({ q, r }) => ({ id: `quest:${q.id}`, label: `Round up ${whoOf(r)} and drive them along (Animal handling, half an hour)` })),
      ...disposals(this).map(({ q, k, label, why }) => ({ id: `quest:dispose:${q.id}:${k.id}`, label, why })),
    ];
  }

  async fieldAct(id: string): Promise<void> {
    if (id.startsWith('quest:dispose:')) {
      const hit = disposals(this).find((x) => `quest:dispose:${x.q.id}:${x.k.id}` === id);
      if (hit && !hit.why) await dispose(this, hit.q, hit.k);
      return;
    }
    const hit = this.nearPrize().find((x) => `quest:${x.q.id}` === id);
    const a = this.s.player;
    if (!hit || !a) return;
    if (!(await this.s.field.work(1800, 'Rounding up beasts')).done) return;
    const r = check(a, 'animals', { difficulty: DC.easy, now: this.g.time });
    if (r.ok || r.grade === 'near') {
      hit.r.state = 'driven';
      this.fact(hit.q, { act: 'rounded', what: whoOf(hit.r) });
      this.g.say(`You gather ${whoOf(hit.r)} and get them moving. Take them home to ${whoOf(hit.q.giver)}.`);
    } else this.g.say(`${cap(whoOf(hit.r))} scatter as you come near. Try again more gently.`);
    this.s.player?.changed();
  }

  // ---- The journal ----------------------------------------------------------------------------------------

  /** A quest's facts in words (kept apart from the telling: quests.md; game/quests/telling.ts). */
  tell(q: Quest): string[] {
    return tellQuest(q);
  }

  /**
   * The places of the work in hand, to go to (the travel map's list, game/travel-ui.ts): the leads
   * not yet followed, places to reach, the places and settlements the tasks of the part under way
   * are about, and the homes of the people to be talked to where they are known. One entry for each
   * place, named by what it is, with the work's title.
   */
  destinations(): { id: string; name: string; note: string; lon: number; lat: number }[] {
    const out: { id: string; name: string; note: string; lon: number; lat: number }[] = [];
    const seen = new Set<string>();
    const add = (id: string, name: string, q: Quest, p: { lon?: number; lat?: number } | null | undefined) => {
      if (p?.lon === undefined || p.lat === undefined) return;
      const key = `${p.lon.toFixed(4)},${p.lat.toFixed(4)}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ id, name: cap(name), note: q.title, lon: p.lon, lat: p.lat });
    };
    for (const q of this.active()) {
      for (const k of this.current(q)?.tasks ?? []) {
        if (k.done) continue;
        for (const [i, l] of (k.leads ?? []).entries()) if (!l.followed) add(`${q.id}:${k.id}:lead${i}`, l.text, q, l);
        if (k.type === 'explore' && !k.leads) add(`${q.id}:${k.id}`, k.label.replace(/ seen$/, ''), q, k);
        for (const key of [k.role, k.deliverTo]) {
          const r = key ? q.roles[key] : null;
          if (!r) continue;
          if (r.kind === 'person') {
            const w = this.s.whereabouts.of(r.id);
            if (w) add(`${q.id}:${key}`, `${whoOf(r)}'s home, in ${w.siteName}`, q, w);
          } else if (r.kind === 'site' || r.kind === 'lair' || (r.kind === 'beasts' && r.state === 'found')) add(`${q.id}:${key}`, whoOf(r), q, r);
        }
      }
    }
    return out;
  }

  /** What is left to do now, in words. */
  todo(q: Quest): string[] {
    return todoLines(q, this.current(q), this.telling());
  }

  /** The leads of the part under way: where they point, and what was found. */
  leads(q: Quest): { text: string; where: string; found?: string }[] {
    return leadLines(this.current(q), this.telling());
  }

  /** What the telling needs of the game now. */
  private telling(): TellingContext {
    return {
      now: this.g.time,
      carried: (k) => this.carried(k).n,
      distWords: (p) => this.distWords(p),
      home: (id) => this.s.whereabouts.of(id),
    };
  }

  // ---- Saving -----------------------------------------------------------------------------------------------

  export(): QuestsData {
    return { list: this.list.filter((q) => q.state === 'active' || this.g.time - (q.facts[q.facts.length - 1]?.t ?? q.posted) < 60 * 86400).map((q) => JSON.parse(JSON.stringify(q))) };
  }

  import(d: QuestsData | undefined): void {
    const list = Array.isArray(d?.list) ? d!.list : [];
    this.list = list.filter((q) => q && typeof q.id === 'string' && q.giver).map((q) => migrate(JSON.parse(JSON.stringify(q)))).filter((q): q is Quest => !!q);
  }
}



const isPredator = (s: Species) => s.diet === 'predator' && s.home === 'wild' && !s.monster;
const hasHide = (s: Species) => s.home === 'wild' && !s.monster && s.yields.some(([y]) => y === 'hide');



/** Whether an item is a quest's (a letter carried), so it is not sold or dropped by mistake. */
export const questItem = (it: Item): boolean => !!it.quest;

/**
 * What a quest done makes the wanderer known for (docs/design/reputation.md): fighting work (a
 * bounty, a contract, a reckoning) as a warrior and a helper; carrying goods as a trader; looking into
 * ruins and old things as a scholar; the rest as a friend to the folk. More for bigger work.
 */
export function questFame(q: Quest): [RepType, number][] {
  const types = new Set(q.parts.flatMap((p) => p.tasks.map((k) => k.type)));
  const big = q.level === 'task' || q.level === 'job' ? 1 : q.level === 'chapter' ? 2 : 3;
  if (q.template.startsWith('tpl_')) return [['hero', big]];
  const tpl = TEMPLATE_BY_ID.get(q.template);
  if (tpl?.rogue) return [['criminal', 3 * big]];
  // A faction's own work: the order's charge as a fighter, alms as a friend to the folk; a cult's or the rebels' as a rogue (not told of).
  if (tpl?.faction?.includes('cult') || tpl?.faction?.includes('rebels')) return [['criminal', big]];
  if (tpl?.faction?.includes('faith')) return [['hero', 2 * big]];
  if (types.has('defeat') || /bounty|contract|monster|beast|hunt|clear/.test(q.template)) return [['warrior', 4 * big], ['hero', 2 * big]];
  if (/supplies|goods|cargo|trade|merchant/.test(q.template)) return [['trader', 3 * big]];
  if (types.has('explore') || /scout|ruin|lore|book|omen|scholar/.test(q.template)) return [['academic', 3 * big], ['hero', big]];
  return [['hero', 3 * big]];
}

/** How far a kind of work suits what the wanderer is known for (0 to 1; known 30 or more counts). */
function suited(t: Template, fame: Record<RepType, number>): number {
  const tasks = new Set(t.beats.flatMap((b) => b.tasks.map((k) => k.type)));
  const by = (ty: RepType) => (fame[ty] >= 30 ? fame[ty] / 100 : 0);
  if (tasks.has('defeat') || /bounty|contract|monster|beast|hunt|clear/.test(t.id)) return by('warrior');
  if (/supplies|goods|cargo|trade|merchant|letter/.test(t.id)) return by('trader');
  if (tasks.has('explore') || /scout|ruin|lore|book|omen|scholar/.test(t.id)) return by('academic');
  return 0;
}

/** A rogue (docs/design/reputation.md, from review): a cutpurse, or one who fences stolen goods or runs with the smugglers. */
export function isRogue(r: Resident): boolean {
  return r.p.template === 'thief' || /thief|cutpurse|fence|smuggler/.test(r.p.trade.toLowerCase()) || /fences stolen goods|runs with the smugglers|picks pockets/.test(r.p.note ?? '');
}
