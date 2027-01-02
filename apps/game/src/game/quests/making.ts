/**
 * Making a quest from its template (docs/design/quests.md, The quest engine, as built; quest depth):
 * what the country about a place holds, what a template asks of it (its preconditions), and the
 * roles bound from the world when a quest is made, its hidden turn rolled and its words filled.
 * Apart from the engine (game/quests.ts), which offers, takes and runs what is made here; it takes
 * the session for what the world holds, and imports nothing of the engine.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { personName } from '@worldforge/core/lore/names';
import { SPECIES_BY_ID, monstersOf, type Species } from '@worldforge/core/local/fauna';
import { TILE_M } from '@worldforge/core/local/chunk';
import { hideId } from '../../actors/items/defs';
import type { Resident } from '../../world/population';
import { an, cap } from '../../util';
import type { QuestsCtx } from './engine';
import type { Infestation } from '../sickness/pests';
import { whoOf, type Quest, type RoleRef } from './model';
import type { Template } from './template-types';
import { dirTo, metres, offset } from './geo';
import { fill, moneyWords, num, placeName } from './words';
import { ALCH_EFFECT, INGREDIENT, plantIngredientId } from '../../rules/alchemy';
import { inSeason } from '../alchemy/alchemy';

/** A week (s): notices and asking change weekly. */
export const WEEK = 7 * 86400;
/** Bounty by a beast's size (copper), and how many a bounty asks for. */
const SIZE_BOUNTY: Record<string, number> = { small: 6, medium: 15, large: 30 };
/** Beasts kept, by the keeper's trade. */
const KEPT: [RegExp, string[]][] = [[/shepherd/, ['sheep']], [/goatherd/, ['goat']], [/swineherd/, ['pig']], [/drover|herder/, ['cattle']], [/farmer|cottar|plough/, ['sheep', 'cattle', 'goat', 'pig']]];
/** Who holds a fallen city of the deep, by kind (core lairs/deep.ts): those a bounty is paid on. */
const RUIN_HOLDERS: Record<'beasts' | 'monsters', string> = { beasts: 'giant_spider,giant_centipede,cave_lizard,giant_rat', monsters: 'troll,ghoul,risen_dead,skeleton,wraith' };
/** Where a beast last struck, by the kind of contract (a monster's: struckSpot). */
const STRUCK: Record<string, string[]> = {
  night: ['the sheepfold where it took the ewes', 'the byre where it took a cow', 'the lane where a carter was killed', 'the mill-race where it was seen', 'the cottage it broke into', 'the orchard where a boy was taken'],
  // Spots held, or held by others (game/quests/deeds.ts).
  wagon: ['the wagon with the broken axle', 'the wagon mired by the old road', 'the wagon that lost its wheel'],
  fold: ['the high fold', 'the fold by the stream', 'the far fold'],
  camp: ['the camp in the thickets', 'the camp under the bank', 'the camp in the hollow'],
  bar: ['a barricade of carts', 'a barricade of carts and doors'],
  gate: ['the barricade'],
  store: ['the old charcoal pits', 'the hollow in the woods', 'the clearing by the stream'],
  lair: ['the road where travellers were killed', 'the charcoal burners\' camp it fell upon', 'the woodcutters\' clearing where it struck', 'the shepherd\'s hut it tore open', 'the ford where it took a drover'],
};
/** How far (km) from where it struck a beast's lair is looked for among the country's ruins and caves. */
const DEN_KM = 8;
/** How far off a town may be for its work (km). */
export const TOWN_KM = 40;
const isPredator = (s: Species) => s.diet === 'predator' && s.home === 'wild' && !s.monster;
/** Monsters a town would pay to be rid of (not one that harms nobody who does no harm). */
const contracted = (s: Species) => !!s.monster && s.temper !== 'tame';
const hasHide = (s: Species) => s.home === 'wild' && !s.monster && s.yields.some(([y]) => y === 'hide');

/** What the country about a settlement holds, for its quests: its wild beasts, its ruins and lairs, its neighbours. */
export interface Country {
  beasts: { id: string; density: number }[];
  /** The ruins and lairs about: their id, kind (crypt, tower, cave...) and whether a curse lies on them (and its story). */
  lairs: { name: string; lon: number; lat: number; id?: string; kind?: string; cursed?: boolean; story?: string; curse?: string; heart?: number }[];
  towns: { id: string; name: string; tier: string; lon: number; lat: number; km: number }[];
  /** A port's neighbours over the sea (water.md, W5): the ports its ships sail to (not at war, not shut), by the lane's km. */
  ports?: Country['towns'];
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
  /** A town of the land near a way down (game/deep/deep-ties.ts): the way, and the nearest city of the deep beyond it. */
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

/** What a quest is made with besides its template: an obligation, the giver's household, words of its own. */
export interface MakeOptions {
  ob?: Obligation;
  heirs?: RoleRef['heirs'];
  words?: Record<string, string>;
  /** Roles settled by whoever gives the work (source 'given': a great foe's own work, game/story/service.ts). */
  roles?: Record<string, RoleRef>;
}

export function speciesIn(c: Country | null, pred: (s: Species) => boolean): Species[] {
  return (c?.beasts ?? []).map((b) => SPECIES_BY_ID.get(b.id)).filter((s): s is Species => !!s && pred(s));
}

/** The rats at a giver's place: the place itself, or the store nearest where a keeper stands (game/sickness/pests.ts). */
export function pestsOf(s: QuestsCtx, giver: RoleRef): Infestation | null {
  if (giver.lon === undefined || giver.lat === undefined) return null;
  return s.pests.near({ lon: giver.lon, lat: giver.lat }, giver.kind === 'place' ? 40 : 120);
}

export function holds(s: QuestsCtx, t: Template, giver: RoleRef, c: Country | null, ob?: Obligation): boolean {
  return t.preconditions.every((p) => {
    switch (p) {
      case 'country.predator': return speciesIn(c, isPredator).length > 0;
      case 'country.hide': return speciesIn(c, hasHide).length > 0;
      case 'country.town': return (c?.towns ?? []).some((x) => x.km <= TOWN_KM);
      case 'country.lair': return (c?.lairs.length ?? 0) > 0;
      case 'country.monster': return speciesIn(c, contracted).length > 0;
      case 'town.sewer': return (s.hereSite()?.waysDown ?? []).some((w) => w.kind === 'sewer');
      case 'giver.keepsBeasts': return giver.kind === 'person' && KEPT.some(([re]) => re.test(giver.name));
      case 'obligation': return !!ob;
      // The plague in the town about (game/sickness/epidemics.ts); its gates not shut by quarantine.
      case 'town.plague': return !!s.epidemics.plagueIn(s.epidemics.hereIndex());
      // A vampire or a were seen in the town about, and not yet destroyed (game/magic/sightings.ts).
      case 'town.vampire': return s.magic.sightings.haunted('vampire').length > 0;
      case 'town.were': return s.magic.sightings.haunted('were').length > 0;
      case 'town.open': return !s.epidemics.isShut(s.justice.settlement()?.id) && !s.campaigns.besieger(s.justice.settlement()?.id ?? '');
      // A port with ships sailing to another (water.md, W5).
      case 'town.port': return (c?.ports?.length ?? 0) > 0;
      // Vermin at the giver's place (game/sickness/pests.ts).
      case 'giver.rats': return !!pestsOf(s, giver);
      case 'giver.fox': return pestsOf(s, giver)?.fox !== undefined && s.game.time >= (pestsOf(s, giver)?.fox ?? Infinity);
      // A city of the deep at war (U6), and one with friends to send word to.
      case 'deep.war': return !!c?.deep?.foe.length && !!c.deep.foeRealm;
      case 'deep.ally': return !!c?.deep?.ally.length;
      // Peacetime work in the deep (from 4 December 2026).
      case 'deep.beasts': return !!c?.deep?.caverns?.some((x) => x.beasts.length);
      case 'deep.ruin': return !!c?.deep?.caverns?.some((x) => x.ruin);
      case 'deep.horror': return !!c?.deep?.caverns?.some((x) => x.horror);
      case 'deep.city': return !!c?.deep;
      case 'country.below': return !!c?.below;
      // The land above, not a city of the deep; and its harvest.
      case 'country.land': return !!c && !c.deep;
      case 'season.harvest': return s.sky.season === 'summer' || s.sky.season === 'autumn';
    }
    return false;
  });
}

/**
 * A quest from a template for a giver, its roles bound from the country about (by a seeded roll);
 * null if a role it must have cannot be filled. Offered, not yet taken.
 */
/** The potions the guild of alchemists asks for (Stage A4b). */
const GUILD_POTIONS = ['mend', 'staunch', 'ease', 'fever', 'antidote', 'ward', 'nightsight', 'courage'];

/**
 * A quest from a template for a giver, its roles bound from the country about (by a seeded roll);
 * null if a role it must have cannot be filled. Offered, not yet taken.
 */
export function makeQuest(s: QuestsCtx, t: Template, giver: RoleRef, c: Country | null, seed: number, at: { lon: number; lat: number }, o: MakeOptions = {}): Quest | null {
  if (!holds(s, t, giver, c, o.ob)) return null;
  const rnd = mulberry32(seed);
  const pick = <T>(xs: T[]): T | undefined => xs[Math.floor(rnd() * xs.length)];
  const n = t.n ? t.n[0] + Math.floor(rnd() * (t.n[1] - t.n[0] + 1)) : 1;
  // (An obligation may bring its deeper cause with it: word that there is trouble at home.)
  const deep = rnd() < (t.escalationChance ?? 0) || !!o.ob?.deep;
  const words: Record<string, string> = { n: num(n), days: String(t.days ?? ''), giver: whoOf(giver), ...(giver.siteName ? { town: giver.siteName } : {}), ...(o.ob?.words ?? {}), ...(o.words ?? {}), ...(o.ob?.dueDays !== undefined ? { dueDays: String(o.ob.dueDays) } : {}) };
  // One template told for many askers: the words for the asker's trade.
  if (t.wordsByTrade && giver.kind === 'person') Object.assign(words, t.wordsByTrade.find(([re]) => new RegExp(re).test(giver.name))?.[1] ?? {});
  // The guild's simples (docs/design/alchemy.md, Stage A4b): a plant of the region in season, or a potion of an effect.
  if (t.simples === 'herb') {
    const season = s.sky.snowCm >= 10 ? 'winter' : s.sky.season;
    const p = pick((s.alchemy.localPlants() ?? []).filter((x) => x.kind !== 'tree' && inSeason(x, season)));
    const ing = p ? INGREDIENT.get(plantIngredientId(p.name)) : undefined;
    if (!ing) return null;
    words.herb = ing.name;
    words.herbId = ing.id;
  } else if (t.simples === 'potion') {
    const fx = pick(GUILD_POTIONS)!;
    words.effect = ALCH_EFFECT.get(fx)?.name ?? fx;
    words.effectId = fx;
  }
  const roles: Record<string, RoleRef | null> = {};
  // The roles worked in as places (a ruin cleared, a thing fetched from it, a curse lifted there).
  const atPlaces = new Set(t.beats.flatMap((b) => b.tasks.map((k) => k.at).filter((x): x is string => !!x)));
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
        const sp = pick(speciesIn(c, (s) => isPredator(s) && s.size !== 'huge'));
        if (sp) r = { kind: 'species', id: sp.id, name: sp.name, species: sp.id };
        break;
      }
      case 'regionMonster':
      case 'belowMonster': {
        // A monster of the country about (the regional bestiary's), or of the sewers below.
        const sp = pick(spec.source === 'belowMonster' ? monstersOf(spec.below ?? 'sewer') : speciesIn(c, contracted));
        if (sp?.monster) {
          r = { kind: 'species', id: sp.id, name: sp.name, species: sp.id };
          words[`${key}Lore`] = sp.monster.lore;
          words[`${key}Signs`] = sp.monster.signs;
          words[`${key}Bane`] = sp.monster.weak.join(' or ');
        }
        break;
      }
      case 'regionHide': {
        const sp = pick(speciesIn(c, (s) => hasHide(s) && s.size !== 'huge'));
        if (sp) {
          r = { kind: 'species', id: sp.id, name: sp.name, species: sp.id };
          words.hide = hideId(sp);
          words.hides = hideId(sp).startsWith('pelt') ? 'pelts' : 'hides';
        }
        break;
      }
      case 'given': {
        r = o.roles?.[key] ?? null;
        if (r?.lon !== undefined) {
          words[`${key}Km`] = String(Math.max(1, Math.round(metres(at, { lon: r.lon, lat: r.lat! }) / 1000)));
          words[`${key}Dir`] = dirTo(at, { lon: r.lon, lat: r.lat! });
          words.km ??= words[`${key}Km`];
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
      case 'seaPort': {
        // A port on the town's sea lanes (water.md, W5), the nearer the likelier.
        const tw = pick((c?.ports ?? []).slice(0, 3));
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
        const node = s.politics.nodeOf(giver.siteId ?? undefined), realm = s.politics.realm(s.politics.place(node)?.realmId);
        const ci = realm?.culture ?? s.townCulture() ?? 0, cr = mulberry32(hashString(`captive#${seed}`)), female = cr() < 0.45, nm = personName(ci, female, cr);
        r = { kind: 'person', id: `captive:${seed}`, name: 'captive', given: nm.given, siteId: giver.siteId ?? null, siteName: giver.siteName, lon: at.lon, lat: at.lat };
        words[key] = nm.given;
        words[`${key}He`] = female ? 'she' : 'he';
        words[`${key}Him`] = female ? 'her' : 'him';
        words[`${key}His`] = female ? 'her' : 'his';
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
        // A place the wanderer must work in (cleared, searched, lifted: `at`) must be one on the map,
        // or the quest could never be done there (from review, 10 December 2026).
        const mapped = !atPlaces.has(key);
        const l = pick((c?.lairs ?? []).filter((x) => (mapped || !!x.id) && (!kinds || kinds.test(x.kind ?? '')) && (!spec.cursed || x.cursed) && (!curse || (curse.test(x.curse ?? '') && (x.heart !== undefined || !x.curse)))));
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
        const self = giver.kind === 'person' ? [...s.people.everyone()].find((x) => x.p.id === giver.id) : undefined;
        const ties = (self?.p.ties ?? []).filter((x) => new RegExp(`^(${spec.tie})$`).test(x.kind));
        const named = ties.map((x) => ({ tie: x, m: /(?:with|to|by|on) (.+?) \(([^)]+)\), ([^.]+?)(?:, over (.+))?\.$/.exec(x.text) })).filter((x) => !!x.m);
        const found = named.map((x) => ({ ...x, r: [...s.people.everyone()].find((y) => y.p.name === x.m![1]) })).filter((x) => !!x.r);
        const hit = pick(found);
        if (hit?.r) {
          const p = hit.r.p, home = p.home ?? { x: hit.r.x, y: hit.r.y };
          const [lon, lat] = s.travel.frame.toLL([(home.x + 0.5) * TILE_M, -(home.y + 0.5) * TILE_M]);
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
      case 'struckSpot': {
        // Where a beast last struck (a monster contract): a fold, a byre, a lane, some way out from the giver.
        const from = { lon: giver.lon ?? at.lon, lat: giver.lat ?? at.lat };
        const spot = offset(from, rnd() * 360, spec.kinds === 'gate' ? 500 + rnd() * 200 : spec.kinds === 'camp' || spec.kinds === 'store' ? 1800 + rnd() * 2200 : 600 + rnd() * 1600);
        const names = STRUCK[spec.kinds ?? 'night'] ?? STRUCK.night;
        const nm = names[Math.floor(rnd() * names.length)];
        r = { kind: 'lair', id: `struck:${seed}:${key}`, name: nm, ...spot };
        words[`${key}Km`] = String(Math.max(1, Math.round(metres(at, spot) / 1000)));
        words[`${key}Dir`] = dirTo(at, spot);
        break;
      }
      case 'denNear': {
        // Where a beast lairs: a ruin or cave of the country within 8 km of where it struck, or a den
        // made there if there is none (so the hunt never ends on nothing).
        const base = spec.near ? roles[spec.near] : null;
        const from = { lon: base?.lon ?? giver.lon ?? at.lon, lat: base?.lat ?? giver.lat ?? at.lat };
        const kinds = spec.kinds ? new RegExp(spec.kinds) : null;
        const near = (c?.lairs ?? []).filter((x) => !!x.id && !x.cursed && (!kinds || kinds.test(x.kind ?? '')) && metres(from, x) <= DEN_KM * 1000);
        const l = pick(near);
        if (l) r = { kind: 'lair', id: l.name, name: l.name, lon: l.lon, lat: l.lat, placeId: l.id };
        else {
          const spot = offset(from, rnd() * 360, 2000 + rnd() * 2500);
          r = { kind: 'lair', id: `den:${seed}:${key}`, name: `the ${words.beast ?? 'beast'}'s den`, ...spot };
        }
        const where = { lon: r.lon!, lat: r.lat! };
        words[`${key}Km`] = String(Math.max(1, Math.round(metres(at, where) / 1000)));
        words[`${key}Dir`] = dirTo(at, where);
        break;
      }
      case 'later':
        // Bound when a task done in a town binds it (quest depth: `bindLater`).
        break;
      case 'townCursed': {
        // The town's vampire or were (game/magic/sightings.ts): any of its kind destroyed counts (game/law/justice.ts, personDied).
        const k = spec.cursedKind ?? 'vampire', seen = s.magic.sightings.haunted(k);
        if (seen.length) {
          const named = seen.find((x) => x.outed && x.name && x.who !== 'wanderer');
          r = { kind: 'species', id: `cursed:${k}@${giver.siteId ?? 'here'}`, name: k === 'vampire' ? 'the vampire' : 'the were', species: k === 'were' ? 'cursed:were|werewolf' : 'cursed:vampire' };
          words[`${key}Named`] = named?.name ? ` They name ${named.name}.` : '';
        }
        break;
      }
      case 'townFolk': {
        // One of the people of the giver's town, of a trade wanted (an interloper, a runaway).
        const re = new RegExp(spec.trades ?? '.');
        const folk = [...s.people.everyone()].filter((x) => x.p.age >= 16 && x.p.id !== giver.id && !x.p.id.startsWith('ev:') && !s.people.dead.has(x.p.id) && re.test(x.p.trade.toLowerCase()));
        folk.sort((a, b) => (a.p.id < b.p.id ? -1 : 1));
        const hit = pick(folk);
        if (hit) {
          r = personRef(s, hit, giver.siteId ?? null, giver.siteName);
          words[`${key}Trade`] = hit.p.trade.toLowerCase();
        }
        break;
      }
      case 'named': {
        // Someone named in the story but not met (a dead traveller, a cousin gone missing).
        const cr = mulberry32(hashString(`${key}#${seed}`)), female = cr() < 0.45, nm = personName(s.townCulture() ?? 0, female, cr);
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
    words.preyN = n2 === 1 ? `${an(prey.name)}` : `${num(n2)} ${prey.plural}`;
    words.troubled = n2 === 1 ? `${cap(an(prey.name))} has` : `${cap(prey.plural)} have`;
    words.them = n2 === 1 ? 'it' : `${num(n2)} of them`;
    if (t.reward.perPrey) words.n = num(n2);
  }
  // Vermin: as many as there are at the place, and only those there count.
  if (t.pests) {
    const inf = pestsOf(s, giver);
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
    id: `q${hashString(`${giver.kind}:${giverKey}:${t.id}:${o.ob?.id ?? `${Math.floor(s.game.time / WEEK)}:${seed}`}`).toString(36)}`,
    template: t.id, level: t.baseLevel, title: cap(fill(t.title, words)),
    text: cap(fill(t.text, { ...words, giver: me ? 'I' : whoOf(giver) }, me)),
    giver: roles.giver ?? roles.creditor ?? Object.entries(t.roles).map(([k, r2]) => (r2.source === 'obligationParty' || r2.source === 'obligationKin' ? roles[k] : null)).find((x) => !!x) ?? g,
    roles, parts: [], beat: null, flags, state: 'offered', posted: s.game.time,
    reward: { copper, regard: t.reward.regard }, spoilt: [], facts: [], seed, n: prey && t.reward.perPrey ? n2 : n, deep, words,
  };
  if (prey) q.words.preyCount = String(n2);
  return q;
}

/** A resident's place in a quest (a role): who they are, and where they live. */
export function personRef(s: QuestsCtx, r: Resident, siteId: string | null, siteName?: string): RoleRef {
  const p = r.p, home = p.home ?? { x: r.x, y: r.y };
  const [lon, lat] = s.travel.frame.toLL([(home.x + 0.5) * TILE_M, -(home.y + 0.5) * TILE_M]);
  return { kind: 'person', id: p.id, name: p.trade.toLowerCase(), given: p.given, means: p.means, siteId, siteName, lon, lat };
}
