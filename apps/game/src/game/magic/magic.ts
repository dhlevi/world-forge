/**
 * Magic in play (docs/design/magic.md, stage M1; the rules: rules/magic.ts): the spells a mage
 * knows and carries, casting them at a target with its cost, its roll and what comes of it, and
 * the spells at work on the wanderer, the beasts and the people about.
 *
 * - **Known:** the spells memorised, and those written in a spell book carried (cast from the book
 *   by one who knows their parts). A mage of the Magic career begins knowing their school's parts
 *   and its first spells, by rank (`ensure`, for a new game or an old save alike).
 * - **Casting** (the cast window, Shift+A; or the fight screen): the spell must be within the
 *   school's skill; its cost is paid from the mental pools (and the physical, for the forceful
 *   elements), and past them from the body (overcasting); then the roll. A near miss fizzles, a
 *   failure does nothing, a fumble **miscasts**: on the caster, on another, or as another effect.
 *   Spoken words are heard about. A spell cast with ingredients is cast over what answers its
 *   elements (rules/magic.ts `spellReagents`, docs/design/alchemy.md Stage A4a): used up, a wrong
 *   guess too, and a right guess teaches the ingredient's effect.
 * - **What it does** follows the spell's effect and properties (magic.md, What each spell does in
 *   the world now): wounds, light, water, walls, pushes, a step through space, wards, senses, the
 *   unseen veil, silence, haste, sleep, fear, holding, calming, undoing, healing and cleansing.
 *   What the world cannot yet answer is told as a spell that takes without a sign.
 * - **Spells at work:** on the wanderer as states (actors/components/magic.ts), saved; on beasts
 *   and people as a short binding (world/fauna.ts, world/population.ts), not saved. Walls and motes
 *   made for a time are kept, and taken away when their time is up.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { namePhrase } from '@worldforge/core/names/names';
import { CULTURES } from '@worldforge/core/names/cultures';
import { GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { check, type Grade } from '../../actors/checks';
import { History, Identity, Magic, Pools, Skills, Traits, type SpellData, type SpellState } from '../../actors/components/index';
import { Health, type WoundKind } from '../../actors/health';
import { type Item } from '../../actors/items/item';
import { Needs } from '../../actors/needs';
import {
  castMods, castSeconds, complexity, compoundOf, costOf, duration, emit as emitDef, maxComplexity, nameFor, partsWords, propsOf,
  SCHOOLS, schoolOf, schoolSkill, spellFault, whyNotCast, castChance, EFFECTS, element, ingredientOfItem, spellReagents,
  type ReagentPicks, type ReagentPlan,
} from '../../rules/magic';
import { ALCH_EFFECT } from '../../rules/alchemy';
import { usePortion } from '../../rules/tasks';
import { foeXY, type Foe } from '../combat/foes';
import { callName, healthOf, isWatch } from '../../world/folk-fight';
import { PRACTICE } from '../../rules/teaching';
import { LOUD } from '../../world/senses';
import { cap, chebXY } from '../../util';
import { FieldWork } from '../field/fieldwork';
import { SpellEffects, type SpellEffectsSave } from './spell-effects';
import { SpellConditions, type HeldReady } from './conditions';
import { UNTIL_ENDING_S } from '../../rules/conditions';
import { type CursingSaveData } from './cursing';
import type { Placed } from './placed';
import type { ServantRec } from './servants';
import type { BodyMagicSave } from './body-magic';
import type { SigilsSave } from './sigils';
import type { ShapesSave } from './shapes';
import { SpellWorks } from './spell-works';
import { CANTRIP_FOCUSES, CantripWorks, type Charm, type Message } from './cantrips';
import { ThirdRank, type ThirdRankSave } from './third-rank';
import { HighRank, type HighRankSave } from './high-rank';
import { TopRank, type TopRankSave } from './top-rank';
import { LooseEnds, type LooseEndsSave } from './loose-ends';
import { Lycanthropy, type LycanSave } from './lycanthropy';
import { Vampirism, type VampSave } from './vampirism';
import { Sightings, type SightingsSave } from './sightings';
import { scriesPlace } from '../../rules/loose-ends';
import { bookFound, primerBook } from '../../rules/cantrips';
import { posOf, type Struck, sameStruck, struckHealth } from '../combat/struck';

/** What a spell is cast at: the caster, a beast or person, or a place. */
export type SpellTarget = { kind: 'self' } | { kind: 'foe'; f: Foe } | { kind: 'tile'; x: number; y: number } | { kind: 'named'; uid: string }
  // A thing carried (Stage M11: a spell of mending).
  | { kind: 'item'; uid: string }
  // One of the wanderer's people far off (Stage M13: a message), by their tie's key.
  | { kind: 'tie'; key: string }
  // A place far off (Stage M15: a circle stepped to, the way found), by its key.
  | { kind: 'dest'; key: string };

/** A spell the wanderer can reach: from memory, or from a book carried. */
export interface KnownSpell {
  sp: SpellData;
  from: 'memory' | 'book';
  book?: Item;
}

/** A thing made by a spell for a time (a wall, a mote), to be taken away. */
export interface Made {
  x: number;
  y: number;
  z: number | null;
  obj: number;
  was: number;
  until: number;
  /** The properties of the spell that made it (Stage M9: Unbind of a property finds what it made). */
  props?: string[];
  /** A lingering area (Stage M9; game/magic/spell-effects.ts): what it does to those in it, and at what power. */
  zone?: { id: string; power: number; props: string[] };
  /** A mote of held lights (Stage M11): it keeps its place about the caster as they go, and goes out when the spell is let go. */
  dance?: boolean;
  /** A passage opened through a wall (Stage M15: Door in the Wall): those in it are pushed out as it closes. */
  passage?: boolean;
}

export interface MagicSaveData {
  made?: Made[];
  /** The artificers' goods bought (game/magic/imbuing.ts). */
  sold?: string[];
  /** Spells set on tiles (game/magic/placed.ts), and curses laid on people and places (game/magic/cursing.ts). */
  placed?: Placed[];
  cursing?: CursingSaveData;
  /** The wanderer's servants (game/magic/servants.ts). */
  servants?: ServantRec[];
  /** Spells held ready on a trigger (Stage M10; game/magic/conditions.ts). */
  held?: HeldReady[];
  /** The short spells kept (Stage M10; game/magic/spell-effects.ts): on people, lingering wounds, exposure. */
  fx?: SpellEffectsSave;
  /** The third rank's (Stage M14): the sky turned, people made unseen, places lit as by day. */
  third?: ThirdRankSave;
  /** The high ranks (Stage M15). */
  high?: HighRankSave;
  /** The top ranks (Stage M16). */
  top?: TopRankSave;
  /** The loose ends (Stage M17). */
  loose?: LooseEndsSave;
  /** Lycanthropy (Stage L1). */
  lycan?: LycanSave;
  vamp?: VampSave;
  seen?: SightingsSave;
  /** The magic of the body under way (game/magic/body-magic.ts). */
  body?: BodyMagicSave;
  /** The names known (game/magic/sigils.ts). */
  sigils?: SigilsSave;
  /** The forms known, and people changed into beasts (game/magic/shapes.ts). */
  shapes?: ShapesSave;
  /** Charms on people (Stage M11; game/magic/cantrips.ts), and messages on their way (Stage M13). */
  charms?: Charm[];
  messages?: Message[];
}

/** The lines an effect's own work gives when nothing came of it for the spell's properties (Stage M9: the table's cell answers). */
export const FELL_THROUGH = /nothing comes of it|no more comes of it|against nothing the world yet throws|touched by it, but no more|shows you nothing|nothing of that kind there to undo/;

/** The chance that a will (3 to 20) holds against a spell of a power. */
const willHolds = (will: number, power: number): number => Math.max(0.05, Math.min(0.9, (will * 4 - power * 6) / 100));

export class Spellcasting extends FieldWork {
  made: Made[] = [];
  /** Ground softened to mud for a time (Stone to Mud), to set back (not saved: the map comes again as it was). */
  /** The properties of the spell being cast (Stage M9): what it makes remembers them. */
  castProps: string[] = [];
  /** Set while a spell of another's is at work on the wanderer (`castAt`). */
  private another = false;
  /** The spell being cast draws towards the caster (Stage M11): `push` pulls. */
  castToward = false;
  /** A spell's riders, lingering areas, the compounds of two and the cells (Stage M9). */
  readonly fx = new SpellEffects(this.s, this);
  /** Spells held ready on a trigger, and spells' endings (Stage M10). */
  readonly cond = new SpellConditions(this.s, this);
  /** Each effect's own work (game/magic/spell-works.ts). */
  readonly works = new SpellWorks(this.s, this);
  /** The small focuses of the cantrips (Stage M11: regard, the next deed, wear, words). */
  readonly cantrips = new CantripWorks(this.s, this);
  /** The spells of the third rank (Stage M14; game/magic/third-rank.ts). */
  readonly third = new ThirdRank(this.s, this);
  /** The spells of the fourth, fifth and sixth ranks (Stage M15; game/magic/high-rank.ts). */
  readonly high = new HighRank(this.s, this);
  /** The spells of the seventh, eighth and ninth ranks (Stage M16; game/magic/top-rank.ts). */
  readonly top = new TopRank(this.s, this);
  /** The loose ends of magic (Stage M17; game/magic/loose-ends.ts). */
  readonly looseEnds = new LooseEnds(this.s, this);
  /** Lycanthropy (Stage L1; game/magic/lycanthropy.ts): the wanderer's curse, and the weres of the world. */
  readonly lycan = new Lycanthropy(this.s, this);
  /** Vampirism (Stage V1; game/magic/vampirism.ts): the wanderer's thirst. */
  readonly vamp = new Vampirism(this.s);
  /** The cursed seen, town by town (vampires and weres; the wanderer among them): game/magic/sightings.ts. */
  readonly sightings = new Sightings(this.s);
  /** The compound of the spell being cast (Stage M15: Sunfire, Moonlight, Blades, Unmaking strike in their own ways). */
  castComp: string | undefined;
  softened: { x: number; y: number; was: number; until: number }[] = [];

  // ---- What is known ------------------------------------------------------------------------------

  /** The wanderer's magic (made from their spellcraft the first time it is asked for). */
  magic(): Magic | undefined {
    const a = this.s.player;
    if (!a) return undefined;
    return a.get(Magic) ?? this.ensure();
  }

  /**
   * A mage's knowledge, from their spellcraft (docs/design/magic.md, Starting magic): for each
   * school they have learnt, its first spells (more by their rank in the Magic career) and the parts
   * those spells are made of; and the spells written in their spell book. Done once.
   */
  ensure(): Magic | undefined {
    const a = this.s.player;
    if (!a) return undefined;
    const have = a.get(Magic);
    if (have) return have;
    const m = a.add(new Magic(Magic.empty()));
    const sk = a.get(Skills);
    const rank = a.get(History)?.d.ranks?.magic ?? 0;
    const book = this.inv?.d.items.find((i) => i.def === 'spell_book');
    for (const sc of SCHOOLS) {
      if ((sk?.level(`spell.${sc.id}`) ?? 0) <= 0) continue;
      for (const sp of sc.spells) {
        if (sp.rank > Math.max(0, rank) + 0) continue;
        const { rank: _r, ...spell } = sp;
        void _r;
        for (const e of spell.elements) m.learn('elements', e);
        m.learn('effects', spell.effect);
        m.learn('emits', spell.emit);
        m.memorise(spell);
        if (book) book.spells = [...(book.spells ?? []).filter((x) => x.name !== spell.name), { ...spell }];
      }
    }
    return m;
  }

  /** The spells the wanderer can cast from: memory, and the books carried. */
  known(): KnownSpell[] {
    const m = this.magic();
    const out: KnownSpell[] = (m?.d.spells ?? []).map((sp) => ({ sp, from: 'memory' as const }));
    for (const book of this.inv?.d.items.filter((i) => i.def === 'spell_book') ?? []) {
      this.fill(book);
      for (const sp of book.spells ?? []) if (!out.some((k) => k.sp.name === sp.name)) out.push({ sp, from: 'book', book });
    }
    return out;
  }

  /**
   * A spell book found (docs/design/magic.md, Stage M2): its spells, written when it is first
   * opened, two to five of the schools' first spells, the same each time for the book.
   */
  fill(book: Item): void {
    if (book.spells) return;
    const r = mulberry32(hashString(`${book.uid}|spells`));
    // One in so many is an apprentice's primer (Stage M11), a journeyman's grimoire (M12), an adept's tome (M13), a master's
    // codex (M14), and a book of the fourth, fifth or sixth rank (M15: rules/cantrips.ts, `bookFound`).
    const kind = bookFound(r());
    if (kind !== null) {
      const p = primerBook(undefined, kind);
      book.spells = p.spells;
      book.name = p.name;
      const own = this.s.player?.get(Identity)?.d.culture;
      book.script = own !== undefined && r() < 0.5 ? own : Math.floor(r() * Math.max(1, CULTURES.length));
      return;
    }
    const all = SCHOOLS.flatMap((sc) => sc.spells.filter((sp) => sp.rank <= 2));
    const n = 2 + Math.floor(r() * 4), out: SpellData[] = [];
    while (out.length < n && out.length < all.length) {
      const { rank: _r, ...sp } = all[Math.floor(r() * all.length)];
      void _r;
      if (!out.some((x) => x.name === sp.name)) out.push({ ...sp, elements: [...sp.elements], components: [...sp.components] });
    }
    book.spells = out;
    // Written in a people's script (Stage M7): the wanderer's own, or another's, half the time each.
    const own = this.s.player?.get(Identity)?.d.culture;
    book.script = own !== undefined && r() < 0.5 ? own : Math.floor(r() * Math.max(1, CULTURES.length));
  }

  /**
   * A little of a spell loosed on its reader, from a day's decoding gone wrong (game/magic/teaching.ts):
   * at the least power, on themselves. Returns the telling.
   */
  loose(sp: SpellData): string {
    const g = this.g;
    return `Something in the words wakes as you read them aloud! ${this.apply({ ...sp, duration: 'instant' }, 1, [{ kind: 'self' }], [[g.px, g.py]], [g.px, g.py], 'success')}`;
  }

  /**
   * How a casting would go: why not, the chance, the cost, the time, the complexity against what is
   * held, and what it would be cast over (`picks`: the ingredients the caster chose, by element).
   */
  plan(sp: SpellData, picks: ReagentPicks = {}): { why: string | null; chance: number; cost: { mind: number; body: number }; seconds: number; complexity: number; max: number; school: string; reagents: ReagentPlan } {
    const a = this.s.player;
    const skill = a?.get(Skills)?.effective(schoolSkill(sp)) ?? 0;
    const fault = spellFault(sp);
    const reagents = a ? spellReagents(a, sp, picks) : { uses: [], costF: 1, power: 0, why: null };
    return {
      why: !a ? 'There is no one to cast.' : this.s.shapes.handsWhy() ? 'You cannot cast in a beast\'s form: you have no voice for the words and no hands for the signs.' : fault ? `The spell is not sound: ${fault}.` : whyNotCast(a, sp, picks) ?? this.s.placed.whyNot(sp) ?? (sp.components.includes('verbal') && this.fx.hushedAt(this.g.px, this.g.py) ? 'No sound comes in the silence: you cannot speak the words.' : null),
      chance: a && !fault ? castChance(a, sp).chance : 0,
      // A guess is not given away by the cost: it is shown as if the guess were wrong.
      cost: costOf(sp, reagents.uses.some((u) => !u.known) ? 1 : reagents.costF), seconds: castSeconds(sp), complexity: complexity(sp), max: maxComplexity(skill), school: schoolOf(sp), reagents,
    };
  }

  /**
   * Uses up what a casting (or an imbuing) is cast over: each ingredient once (one that answers two
   * elements once), and a use of the pouch once. A right guess teaches the effect it answered with.
   * Returns the telling (" You cast it over a handful of emberbloom."), or nothing.
   */
  useReagents(rp: ReagentPlan): string {
    const inv = this.inv;
    if (!inv || !rp.uses.length) return '';
    const m = this.s.alchemy.mine();
    const done = new Set<string>(), over: string[] = [], told: string[] = [];
    for (const u of rp.uses) {
      const key = u.uid ?? (u.pouch ? 'pouch' : '');
      if (!key || done.has(key)) continue;
      done.add(key);
      const it = u.pouch ? inv.d.items.find((i) => i.def === 'reagents' && (i.uses ?? 1) > 0) : inv.get(u.uid!);
      if (!it) continue;
      const ing = ingredientOfItem(it);
      over.push(u.name);
      usePortion(inv, it);
      if (!ing || u.known) continue;
      const el = element(u.element)?.name ?? u.element;
      if (u.effect && m) {
        m.learn(ing.id, [u.effect], ing.effects.map((e) => e.id), 'cast');
        told.push(`The ${ing.name} answers ${el}: it is ${ALCH_EFFECT.get(u.effect)?.name ?? u.effect}.`);
      } else told.push(`The ${ing.name} does not answer ${el}, and is wasted.`);
    }
    return over.length ? ` You cast it over ${over.join(' and ')}.${told.length ? ` ${told.join(' ')}` : ''}` : '';
  }

  // ---- Targets ------------------------------------------------------------------------------------

  foeAt(x: number, y: number): Struck | null {
    const g = this.g;
    if (x === g.px && y === g.py) return { kind: 'self' };
    const r = this.s.people.at(x, y, g.z);
    if (r) return { kind: 'person', r };
    const a = g.z === this.s.fauna.lv ? this.s.fauna.at(x, y) : null;
    return a && !a.health?.dead ? { kind: 'beast', a } : null;
  }

  private struckOf(f: Foe): Struck {
    return f.kind === 'beast' ? { kind: 'beast', a: f.a } : { kind: 'person', r: f.r };
  }

  /** The tile a target stands for. */
  private tileOf(t: SpellTarget): [number, number] {
    const g = this.g;
    if (t.kind === 'self' || t.kind === 'named' || t.kind === 'item' || t.kind === 'tie' || t.kind === 'dest') return [g.px, g.py];
    if (t.kind === 'tile') return [t.x, t.y];
    const p = foeXY(t.f);
    return [p.x, p.y];
  }

  /** The tiles along a line from the wanderer toward a tile, up to a reach, until something blocks sight. */
  private line(tx: number, ty: number, reach: number): [number, number][] {
    const g = this.g, out: [number, number][] = [];
    const dx = tx - g.px, dy = ty - g.py, n = Math.max(Math.abs(dx), Math.abs(dy));
    if (!n) return out;
    for (let i = 1; i <= reach; i++) {
      const x = g.px + Math.round((dx * i) / n), y = g.py + Math.round((dy * i) / n);
      out.push([x, y]);
      if (!g.map.transparent(x, y)) break;
    }
    return out;
  }

  /**
   * Where a spell is sent from, if not from the caster (Stage M17): a projected image, for a spell at
   * a creature or a place nearer the image than the caster (not one on oneself, placed, named, or a
   * shaping, which moves the caster).
   */
  private imageOrigin(sp: SpellData, t: SpellTarget): [number, number] | null {
    const img = this.top.imageAt(), k = emitDef(sp.emit)?.kind ?? 'self', g = this.g;
    if (!img || ['self', 'aura', 'placed', 'named'].includes(k) || sp.effect === 'shape' || (t.kind !== 'foe' && t.kind !== 'tile')) return null;
    const [tx, ty] = this.tileOf(t);
    return chebXY(tx, ty, img[0], img[1]) < chebXY(tx, ty, g.px, g.py) ? img : null;
  }

  /** Does a thing as if the caster stood elsewhere (a projected image), then puts them back. */
  private fromImage<T>(from: [number, number] | null, fn: () => T): T {
    if (!from) return fn();
    const g = this.g, [ox, oy] = [g.px, g.py];
    [g.px, g.py] = from;
    try {
      return fn();
    } finally {
      [g.px, g.py] = [ox, oy];
    }
  }

  /** Who and where a spell reaches, by its emit, cast at a target (or why it cannot reach). */
  reach(sp: SpellData, t: SpellTarget): { struck: Struck[]; tiles: [number, number][]; why: string | null } {
    const g = this.g, m = emitDef(sp.emit)!;
    // A thing carried (Stage M11): a spell of mending works on it, cast on oneself or by touch.
    if (t.kind === 'item') return (sp.focus === 'wear' || sp.focus === 'lore') && (m.kind === 'self' || m.kind === 'touch') ? { struck: [{ kind: 'self' }], tiles: [[g.px, g.py]], why: null } : { struck: [], tiles: [], why: 'Only a spell of mending or of lore, cast on yourself or by touch, works on a thing you carry.' };
    // One of the wanderer's people far off (Stage M13): a message, carried by a beast near.
    if (t.kind === 'tie') return sp.focus === 'message' ? { struck: [{ kind: 'self' }], tiles: [[g.px, g.py]], why: null } : { struck: [], tiles: [], why: 'Only a message goes to one far off.' };
    // A place far off (Stage M15): a circle stepped to, or the way found.
    if (t.kind === 'dest') return sp.focus === 'circle' || sp.focus === 'way' || sp.focus === 'wish' || scriesPlace(sp) ? { struck: [{ kind: 'self' }], tiles: [[g.px, g.py]], why: null } : { struck: [], tiles: [], why: 'Only a circle or the way reaches a place far off.' };
    const [tx, ty] = this.tileOf(t);
    const d = chebXY(tx, ty, g.px, g.py);
    const creatures = (pred: (x: number, y: number) => boolean): Struck[] => {
      const out: Struck[] = [];
      for (const r of this.s.people.all()) if (r.z === g.z && pred(r.x, r.y) && g.isVisible(r.x, r.y)) out.push({ kind: 'person', r });
      if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) if (!a.health?.dead && pred(a.x, a.y) && g.isVisible(a.x, a.y)) out.push({ kind: 'beast', a });
      return out;
    };
    switch (m.kind) {
      case 'self':
        return { struck: [{ kind: 'self' }], tiles: [[g.px, g.py]], why: null };
      case 'aura': {
        // The caster, and those about them within its area (Stage M9: an aura no longer strikes only its caster).
        const tiles: [number, number][] = [];
        for (let y = g.py - m.area; y <= g.py + m.area; y++) for (let x = g.px - m.area; x <= g.px + m.area; x++) tiles.push([x, y]);
        return { struck: [{ kind: 'self' }, ...creatures((x, y) => chebXY(x, y, g.px, g.py) <= m.area && !(x === g.px && y === g.py))], tiles, why: null };
      }
      case 'named': {
        if (t.kind !== 'named') return { struck: [], tiles: [], why: 'Cast it at the one named on a sigil you carry.' };
        return { struck: [], tiles: [], why: null };
      }
      case 'placed': {
        if (d > 1) return { struck: [], tiles: [], why: 'A spell is set on your own spot or one beside you.' };
        return { struck: [], tiles: [[tx, ty]], why: null };
      }
      case 'touch': {
        if (d > 1) return { struck: [], tiles: [], why: 'You must be beside it to touch it.' };
        const s = t.kind === 'foe' ? this.struckOf(t.f) : this.foeAt(tx, ty);
        return { struck: s ? [s] : [], tiles: [[tx, ty]], why: null };
      }
      case 'target': {
        // A Rift (Stage M5) reaches any place in sight, and through a wall close by.
        const rift = compoundOf(sp)?.id === 'rift';
        // Walk Through Trees (Stage M15): to a tree in sight, ten paces a point of power.
        const far = rift ? 30 : compoundOf(sp)?.id === 'treeway' ? 10 * sp.power : m.reach;
        if (d > far) return { struck: [], tiles: [], why: `It is beyond the spell's reach (${far} paces).` };
        if (t.kind !== 'self' && !g.isVisible(tx, ty) && !(rift && d <= 3)) return { struck: [], tiles: [], why: 'You cannot see it.' };
        const s = t.kind === 'foe' ? this.struckOf(t.f) : this.foeAt(tx, ty);
        return { struck: s ? [s] : [], tiles: [[tx, ty]], why: null };
      }
      case 'ray': {
        const tiles = this.line(tx, ty, m.reach);
        const set = new Set(tiles.map(([x, y]) => `${x},${y}`));
        return { struck: creatures((x, y) => set.has(`${x},${y}`)), tiles, why: tiles.length ? null : 'Point it somewhere.' };
      }
      case 'cone': {
        const ang = Math.atan2(ty - g.py, tx - g.px);
        const inCone = (x: number, y: number) => {
          const dd = Math.hypot(x - g.px, y - g.py);
          if (dd < 0.5 || dd > m.reach + 0.5) return false;
          let a = Math.atan2(y - g.py, x - g.px) - ang;
          a = Math.atan2(Math.sin(a), Math.cos(a));
          return Math.abs(a) <= Math.PI / 4;
        };
        // Its tiles too (Stage M9), so that what it makes is made there.
        const tiles: [number, number][] = [];
        for (let y = g.py - m.reach; y <= g.py + m.reach; y++) for (let x = g.px - m.reach; x <= g.px + m.reach; x++) if (inCone(x, y)) tiles.push([x, y]);
        return { struck: creatures(inCone), tiles, why: d ? null : 'Point it somewhere.' };
      }
      case 'burst': {
        const near = (x: number, y: number) => chebXY(x, y, g.px, g.py) <= m.area && !(x === g.px && y === g.py);
        const tiles: [number, number][] = [];
        for (let y = g.py - m.area; y <= g.py + m.area; y++) for (let x = g.px - m.area; x <= g.px + m.area; x++) if (near(x, y)) tiles.push([x, y]);
        return { struck: creatures(near), tiles, why: null };
      }
      case 'ball':
      case 'ground':
      case 'aerial': {
        if (d > m.reach) return { struck: [], tiles: [], why: `It is beyond the spell's reach (${m.reach} paces).` };
        const tiles: [number, number][] = [];
        for (let y = ty - m.area; y <= ty + m.area; y++) for (let x = tx - m.area; x <= tx + m.area; x++) tiles.push([x, y]);
        return { struck: creatures((x, y) => chebXY(x, y, tx, ty) <= m.area), tiles, why: null };
      }
      case 'wall': {
        if (d > m.reach || !d) return { struck: [], tiles: [], why: d ? `It is beyond the spell's reach (${m.reach} paces).` : 'Raise it somewhere before you.' };
        // Across the line from the caster to the place.
        const dx = Math.sign(tx - g.px), dy = Math.sign(ty - g.py);
        const [ax, ay] = dx && dy ? [dx, -dy] : [dy === 0 ? 0 : 1, dx === 0 ? 0 : 1];
        const tiles: [number, number][] = [];
        for (let i = -m.area; i <= m.area; i++) tiles.push([tx + ax * i, ty + ay * i]);
        return { struck: [], tiles, why: null };
      }
      case 'chain': {
        if (t.kind !== 'foe') return { struck: [], tiles: [], why: 'A chain begins at a creature.' };
        if (d > m.reach) return { struck: [], tiles: [], why: `It is beyond the spell's reach (${m.reach} paces).` };
        const chain: Struck[] = [this.struckOf(t.f)];
        let at = foeXY(t.f);
        for (let i = 1; i < m.area; i++) {
          const next = creatures((x, y) => chebXY(x, y, at.x, at.y) <= 3).filter((c) => !chain.some((k) => sameStruck(k, c)));
          if (!next.length) break;
          chain.push(next[0]);
          const [nx, ny] = posOf(next[0], g.px, g.py);
          at = { x: nx, y: ny };
        }
        return { struck: chain, tiles: [], why: null };
      }
    }
    return { struck: [], tiles: [], why: `${m.name} comes with a later stage of magic.` };
  }

  // ---- Casting -----------------------------------------------------------------------------------

  /**
   * Pays a casting's cost from the pools, and past them from the body, and uses up what it is cast
   * over (`rp`: worked out now if not given). Returns what was used and what it cost the body, in words.
   */
  pay(sp: SpellData, rp?: ReagentPlan): string {
    const a = this.s.player!, P = a.get(Pools);
    const plan = rp ?? spellReagents(a, sp);
    const c = costOf(sp, plan.costF);
    if (!P) return '';
    let short = 0;
    const take = (burst: { value: number }, day: { value: number }, n: number) => {
      const fromBurst = Math.min(burst.value, n);
      burst.value -= fromBurst;
      const fromDay = Math.min(day.value, (n - fromBurst) * 2);
      day.value -= fromDay;
      short += Math.max(0, n - fromBurst - fromDay / 2);
    };
    take(P.d.mentBurst, P.d.mentDay, c.mind);
    if (c.body) take(P.d.physBurst, P.d.physDay, c.body);
    const over = this.useReagents(plan);
    a.changed();
    if (short <= 0) return over;
    // Overcasting: the body pays what the pools could not.
    const h = a.get(Health);
    h?.hurt({ kind: 'bruise', sev: Math.min(12, 1 + short / 4), part: 'head', cause: 'the strain of overcasting', now: this.g.time });
    if (short > 20) {
      this.g.time += 600;
      return `${over} You have spent more than you had: blood runs from your nose, and you black out for a while.`;
    }
    return `${over} You have spent more than you had: blood runs from your nose, and your head pounds.`;
  }

  /**
   * Casts a spell at a target: takes the time, pays the cost, rolls, and does what it does (or
   * miscasts); `picks`, the ingredients the caster chose to cast it over. Returns whether time passed.
   */
  cast(sp: SpellData, t: SpellTarget, picks: ReagentPicks = {}): boolean {
    const a = this.s.player, g = this.g;
    if (!a || this.s.state.dead) return false;
    const p = this.plan(sp, picks);
    if (p.why) return void this.s.say(p.why), false;
    // Sent from a projected image (Stage M17), when the place is nearer it than the caster.
    const from = this.imageOrigin(sp, t);
    const r = this.fromImage(from, () => this.reach(sp, t));
    if (r.why) return void this.s.say(r.why), false;
    this.cantrips.item = t.kind === 'item' ? t.uid : null;
    this.cantrips.to = t.kind === 'tie' ? t.key : null;
    this.high.dest = t.kind === 'dest' ? t.key : null;
    g.time += p.seconds;
    g.activity = 'work';
    const strain = this.pay(sp, p.reagents);
    // A strong ingredient for every element casts it a step stronger; a fine roll two.
    const pw = sp.power + p.reagents.power;
    // Spoken words carry; signs are seen.
    if (sp.components.includes('verbal')) this.s.people.hearPlayer(g, { x: g.px, y: g.py, z: g.z, loud: LOUD.speech + 10, kind: 'shout', what: 'words spoken in a strange tongue' });
    const res = check(a, schoolSkill(sp), { difficulty: complexity(sp) * 3, mods: castMods(a, sp), now: g.time });
    const name = sp.name;
    let text: string;
    if (res.grade === 'fumble') text = this.miscast(sp, t, r.struck);
    else if (res.grade === 'fail') text = `You cast ${name}, but the spell slips from you and comes to nothing.`;
    else if (res.grade === 'near') text = `You cast ${name}; it half forms, flickers and fades.`;
    else if (emitDef(sp.emit)?.kind === 'named' && t.kind === 'named') text = this.s.sigils.castNamed(sp, pw + (res.grade === 'fine' ? 2 : 0), t.uid);
    else if (emitDef(sp.emit)?.kind === 'placed') {
      const [px, py] = this.tileOf(t);
      text = this.s.placed.set(sp, pw + (res.grade === 'fine' ? 2 : 0), px, py, this.lasts(sp, 600));
    } else if (sp.trigger === 'delay') text = this.top.delay(sp, pw + (res.grade === 'fine' ? 2 : 0), t, this.tileOf(t));
    else if (sp.trigger) text = this.cond.hold(sp, pw + (res.grade === 'fine' ? 2 : 0));
    else text = this.fromImage(from, () => this.apply(sp, pw + (res.grade === 'fine' ? 2 : 0), r.struck, r.tiles, this.tileOf(t), res.grade));
    if (from && !/^You cast [^,]+, but|slips from you|half forms/.test(text)) text = `${text} (sent from your image)`;
    this.s.say(`${text}${strain}`);
    // A spell granted by a wish (Stage M16) is gone once cast.
    if (sp.wished) {
      const m = this.magic();
      if (m) m.d.spells = m.d.spells.filter((x) => x !== sp && !(x.wished && x.name === sp.name));
    }
    this.cantrips.afterCast();
    this.regard(sp);
    // As the wanderer's own faith regards the working (docs/design/religion.md, R3).
    this.s.devotion.cast(schoolOf(sp));
    const [tx, ty] = this.tileOf(t);
    if (!(tx === g.px && ty === g.py)) g.effect({ kind: 'shot', from: [g.px, g.py], to: [tx, ty], ms: 260, color: 0xb0a0ff });
    this.s.practice.flush();
    a.changed();
    g.updateHud();
    g.refresh();
    this.s.redraw();
    return true;
  }

  /**
   * How those about take magic worked before them (docs/design/magic.md, Stage M2), by how the
   * place regards its school: embraced, it is nothing to them; tolerated, they think a little the
   * worse of the caster; licensed, a college's members may work it, and others are feared; feared,
   * they think much the worse, and some run; forbidden, it is a crime (witchcraft or sorcery), and
   * the watch are called. A spell cast without words or signs is not seen for what it is. Each
   * casting seen adds to the caster's name as a mage.
   */
  regard(sp: SpellData): void {
    const g = this.g, site = this.s.settlementSite(), place = this.s.justice.settlement();
    if (!site?.magic || !place || (!sp.components.includes('verbal') && !sp.components.includes('signs'))) return;
    const seen = this.s.justice.seers(g.px, g.py, g.z);
    if (!seen.length) return;
    const school = schoolOf(sp);
    let stance = site.magic[school] ?? 'tolerated';
    if (stance === 'licensed') stance = [...this.s.factions.book.members.keys()].some((id) => id.startsWith('college:')) ? 'embraced' : 'feared';
    this.s.reputation.deed('mage', 1, seen.length);
    if (stance === 'embraced') return;
    const ops = this.s.people.opinions, t = g.time;
    const word = PRACTICE[school] ?? 'magic';
    if (stance === 'tolerated') {
      for (const r of seen) ops.add(r.p.id, r.p.name, `saw you work ${word}`, -3, t, 7, false);
      return;
    }
    if (stance === 'feared') {
      let fled = 0;
      for (const r of seen) {
        ops.add(r.p.id, r.p.name, `saw you work ${word}`, -15, t, 14, false);
        if (!r.fight && !isWatch(r) && g.dice.random() < 0.4) {
          this.s.strife.flee(r, g, false);
          fled++;
        }
      }
      if (fled) this.s.say(fled === 1 ? 'Someone who saw it backs away from you, making a sign against evil.' : 'Those who saw it back away from you, making signs against evil.');
      return;
    }
    // Forbidden: a crime.
    for (const r of seen) ops.add(r.p.id, r.p.name, `saw you work ${word}`, -25, t, 30, false);
    const kind = word === 'witchcraft' ? 'witchcraft' : 'sorcery';
    this.s.say(`"${kind === 'witchcraft' ? 'Witch' : 'Sorcerer'}!" someone cries. "Call the watch!"`);
    if (this.s.law.crime(place, kind, 'the faith', seen.length, t, site.zealous ? 1 : undefined)) this.s.justice.callWatch(seen[0], 2);
  }

  /** A spell gone wrong (magic.md, Power, cost and failure): on the caster, on another, or as another effect. Returns the telling. */
  private miscast(sp: SpellData, t: SpellTarget, struck: Struck[]): string {
    const g = this.g, roll = g.dice.random();
    const [tx, ty] = this.tileOf(t);
    let text: string;
    if (roll < 0.4) text = `The spell turns back on you! ${this.apply(sp, sp.power, [{ kind: 'self' }], [[g.px, g.py]], [g.px, g.py], 'success')}`;
    else if (roll < 0.7) {
      const others = this.reach({ ...sp, emit: 'burst' }, { kind: 'self' }).struck.filter((s) => !struck.some((k) => sameStruck(k, s)));
      const other: Struck = others.length ? others[Math.floor(g.dice.random() * others.length)] : { kind: 'self' };
      text = `The spell flies wide! ${this.apply(sp, sp.power, [other], [posOf(other, g.px, g.py)], posOf(other, g.px, g.py), 'success')}`;
    } else {
      const fx = EFFECTS.filter((e) => e.id !== sp.effect)[Math.floor(g.dice.random() * (EFFECTS.length - 1))];
      text = `The spell twists into something else! ${this.apply({ ...sp, effect: fx.id }, sp.power, struck.length ? struck : [{ kind: 'self' }], [[tx, ty]], [tx, ty], 'success')}`;
    }
    // The dangerous elements leave a mark of their own.
    const a = this.s.player!, el = new Set(sp.elements);
    if (el.has('mind')) {
      const P = a.get(Pools);
      if (P) P.d.mentDay.value = Math.max(0, P.d.mentDay.value - 30);
      text += ' Your thoughts scatter like startled birds.';
    }
    if (el.has('death') || el.has('curse')) {
      a.get(Health)?.hurt({ kind: 'frostbite', sev: 4, region: 'torso', cause: 'a grave cold from your own spell', now: g.time });
      text += ' A cold like the grave settles in your chest.';
    }
    if (el.has('space')) {
      const spot = this.freeNear(g.px, g.py, 6);
      if (spot) {
        g.px = spot[0];
        g.py = spot[1];
        a.get(Health)?.hurt({ kind: 'bruise', sev: 3, cause: 'being flung through space', now: g.time });
        text += ' The world folds, and you are thrown down some way off.';
      }
    }
    return text;
  }

  /** A free tile near a place (for a step through space gone wrong). */
  freeNear(x: number, y: number, r: number): [number, number] | null {
    const g = this.g;
    for (let i = 0; i < 30; i++) {
      const nx = x + Math.round((g.dice.random() * 2 - 1) * r), ny = y + Math.round((g.dice.random() * 2 - 1) * r);
      if (g.map.passable(nx, ny) && !this.foeAt(nx, ny)) return [nx, ny];
    }
    return null;
  }

  /** How long a spell's work lasts (seconds; -1 held), with a floor for an instant that must last a little. */
  lasts(sp: SpellData, floor = 60): number {
    const d = duration(sp.duration);
    if (!d) return floor;
    // Lasting until its ending comes (Stage M10).
    if (d.seconds === -2 && sp.ends) return UNTIL_ENDING_S;
    if (d.seconds === -1) return -1;
    return Math.max(floor, d.seconds);
  }

  // ---- What it does ------------------------------------------------------------------------------

  /** Does what a spell does, at a power, to those and where it reaches. Returns the telling. */
  apply(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number], grade: Grade): string {
    const props = new Set(propsOf(sp));
    this.castProps = [...props];
    this.castToward = !!sp.toward;
    this.castComp = compoundOf(sp)?.id;
    void grade;
    try {
      return this.applyParts(sp, power, struck, tiles, at, props);
    } finally {
      this.castComp = undefined;
    }
  }

  private applyParts(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number], props: Set<string>): string {
    // An aura's harm and binding fall on those about the caster, never the caster (Stage M9).
    if (emitDef(sp.emit)?.kind === 'aura' && (sp.effect === 'harm' || sp.effect === 'bind')) struck = struck.filter((s) => s.kind !== 'self');
    // A Storm strikes the tallest near where it is sent (Stage M10).
    struck = this.fx.stormTarget(sp, struck, at);
    // Whom it reaches, as it is bidden (Stage M15: only allies, or only foes).
    struck = this.high.only(sp, struck);
    // The loose ends (Stage M17), the spells of the top ranks (Stage M16; game/magic/top-rank.ts), then of the high ranks (Stage M15): their own work first.
    const loose = this.looseEnds.work(sp, power, struck, tiles, at);
    if (loose) return loose;
    const top = this.top.work(sp, power, struck, tiles, at, props);
    if (top) {
      this.cond.mark(sp, struck);
      return top;
    }
    const high = this.high.work(sp, power, struck, tiles, at, props);
    if (high) {
      this.cond.mark(sp, struck);
      return high;
    }
    // A compound of three (Stage M5): its own work first.
    const comp = sp.elements.length === 3 ? compoundOf(sp)?.id : undefined;
    if (comp) {
      const t = this.compound3(comp, sp, power, struck, tiles, at, props);
      if (t) return t;
    }
    // The spells of the third rank (Stage M14; game/magic/third-rank.ts): their own work first.
    const third = this.third.work(sp, power, struck, tiles, at, props);
    if (third) {
      this.cond.mark(sp, struck);
      return third;
    }
    // A form taken (Stage M8; game/magic/shapes.ts).
    if (sp.focus === 'form') return this.s.shapes.apply(sp, power, struck.length ? struck : [{ kind: 'self' }], this.lasts(sp));
    // The cantrips' focuses (Stage M11; game/magic/cantrips.ts).
    if (sp.focus && CANTRIP_FOCUSES.has(sp.focus)) return this.cantrips.apply(sp, power, struck);
    // The magic of the body (Stage M6; game/magic/body-magic.ts): a spell with a focus.
    if (sp.focus) return this.s.bodyMagic.apply(sp, power, struck.length ? struck : [{ kind: 'self' }]);
    // The dead raised, and a beast summoned to serve (game/magic/servants.ts).
    if (sp.effect === 'bind' && props.has('dead') && !sp.curse) return this.s.servants.raise(sp, power, at, this.lasts(sp));
    // A golem (Stage M10): Bind with Earth or Force on what lies at a place, with no creature struck.
    if (sp.effect === 'bind' && (props.has('solid') || props.has('forceful')) && !sp.curse && !props.has('living') && !struck.some((s) => s.kind !== 'self')) {
      const t = this.s.servants.animate(sp, power, at, this.lasts(sp), props);
      if (t) return t;
    }
    if (sp.effect === 'bind' && props.has('living') && props.has('spiritual')) return this.s.servants.summon(sp, power, struck, this.lasts(sp));
    // A compound's own work (Stage M11: Vertigo, Swarm), in place of the parts'.
    let text = this.fx.ownWork(sp, power, struck, tiles, at) ?? this.works.work(sp, power, struck, tiles, at, props);
    // Stage M9 (game/magic/spell-effects.ts): where the effect's own work had nothing for its properties, the
    // table's cell; then a compound of two's own work, and a lingering area.
    if (FELL_THROUGH.test(text)) text = this.fx.fill(sp.effect, sp, power, struck, tiles, at) ?? text;
    const more = this.fx.signature(sp, power, struck, tiles, at);
    if (more.length) text = `${text.replace(/\.$/, '')}; ${more.join('; ')}.`;
    const stays = this.fx.linger(sp, power, tiles, at);
    // What the third rank adds (Stage M14): a wave, a shatter, Life for Life, the weather kept off, webs burnt.
    const added = [...this.third.after(sp, power, struck, tiles, at, props), ...this.high.after(sp, power, struck, tiles, at, props), ...this.top.after(sp, power, struck, tiles, at, props), ...this.looseEnds.after(sp, power, struck, tiles, at)];
    if (added.length) text = `${text.replace(/\.$/, '')}; ${added.join('; ')}.`;
    // An ending (Stage M10): the work just laid knows when it ends.
    this.cond.mark(sp, struck);
    return stays ? `${text} ${stays}` : text;
  }

  /**
   * The compounds of three (docs/design/magic.md, Stage M5): a Firestorm sets what burns alight; a
   * Tempest stuns and leaps on; Permafrost walls do not melt; a Plague sickens, and spreads; a
   * Nightmare terrifies, and spoils the next night's sleep. (A Rift is a step: `shape`, `reach`.)
   * Returns the telling, or null to do as the parts would.
   */
  private compound3(comp: string, sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number], props: Set<string>): string | null {
    const g = this.g, now = g.time;
    const others = struck.filter((s) => s.kind !== 'self');
    if (comp === 'firestorm' && sp.effect === 'harm') {
      const text = this.works.harm(sp, power, struck, props);
      let lit = 0;
      for (const [x, y] of tiles.length ? tiles : [at]) {
        const gr = GROUND_TILES[g.map.ground(x, y)]?.name ?? '';
        if (!/grass|scrub|heath|leaf|moss|field/.test(gr) || g.dice.random() > 0.4) continue;
        if (this.place(x, y, 'campfire', now + 600 + power * 60)) lit++;
      }
      return `${text}${lit ? ` Cinders rain down, and ${lit > 1 ? `${lit} fires catch` : 'a fire catches'} about it.` : ' Cinders rain down.'}`;
    }
    if (comp === 'tempest' && sp.effect === 'harm') {
      let text = this.works.harm(sp, power, struck, props);
      for (const s of others) {
        if (s.kind === 'beast') s.a.spell = { kind: 'held', until: now + 6 };
        else if (s.kind === 'person' && !s.r.fight) s.r.spellbound = { kind: 'held', until: now + 6 };
      }
      // It leaps on, to two more within three paces of those struck.
      const near: Struck[] = [];
      for (const s of others) {
        const [sx, sy] = posOf(s, g.px, g.py);
        for (const r of this.s.people.all()) if (near.length < 2 && r.z === g.z && chebXY(r.x, r.y, sx, sy) <= 3 && g.isVisible(r.x, r.y) && !others.some((o) => o.kind === 'person' && o.r === r) && !near.some((o) => o.kind === 'person' && o.r === r)) near.push({ kind: 'person', r });
        if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) if (near.length < 2 && !a.health?.dead && chebXY(a.x, a.y, sx, sy) <= 3 && g.isVisible(a.x, a.y) && !a.servant && !others.some((o) => o.kind === 'beast' && o.a === a) && !near.some((o) => o.kind === 'beast' && o.a === a)) near.push({ kind: 'beast', a });
      }
      if (near.length) text += ` The lightning leaps on: ${this.works.harm(sp, Math.max(1, power - 1), near, props).replace(/^You cast [^:]+: ?/, '')}`;
      return `${text} Thunder stuns those it strikes.`;
    }
    if (comp === 'permafrost' && sp.effect === 'create') {
      const lasts = this.lasts(sp);
      let until = now + Math.max(600, lasts) * 10, anchored = '';
      if (sp.duration === 'lasting') {
        const spent = this.s.placed.spendAnchor();
        if (!spent) return `You cast ${sp.name}, but with nothing to anchor it, the ice will not hold.`;
        until = Number.MAX_SAFE_INTEGER;
        anchored = ` The ${spent} sinks into the ice.`;
      }
      const n = (tiles.length ? tiles : [at]).filter(([x, y]) => this.place(x, y, 'ice_wall', until)).length;
      return n ? `You cast ${sp.name}: ice that will not melt heaves up in a wall ${n} paces long.${anchored}` : `You cast ${sp.name}, but there is no room for it there.`;
    }
    if (comp === 'plague') {
      const told: string[] = [];
      for (const s of others) {
        if (s.kind === 'person') {
          this.s.epidemics.sick.set(s.r.p.id, { id: 'plague', since: now });
          this.aftermath(s, true);
          told.push(`${this.nameOf(s)} sickens with the plague`);
        } else if (s.kind === 'beast') told.push(this.works.harm({ ...sp, effect: 'harm' }, power, [s], props).replace(/^You cast [^:]+: ?/, '').replace(/\.$/, ''));
      }
      if (others.some((s) => s.kind === 'person')) this.s.epidemics.seed(this.s.epidemics.hereIndex(), 'plague', 0.002 * power);
      return told.length ? `You cast ${sp.name}: ${told.join('; ')}.` : `You cast ${sp.name}, but there is no one there for it to take.`;
    }
    if (comp === 'nightmare' && (sp.effect === 'bind' || sp.effect === 'alter')) {
      const told: string[] = [];
      for (const s of struck) {
        if (s.kind === 'self') {
          const kept = this.mindKept(power);
          if (!kept) this.s.cursing.onPlayer({ type: 'sleepless', lift: 'moon', by: 'your own spell', at: now, until: now + 86400 });
          told.push(kept ?? 'the horror turns on you');
        } else if (this.resists(s, power)) told.push(`${this.nameOf(s)} shakes it off`);
        else if (s.kind === 'beast') {
          this.s.fauna.scare(s.a, g);
          told.push(`${this.nameOf(s)} bolts in terror`);
        } else {
          this.s.strife.flee(s.r, g);
          this.s.justice.struckPerson(s.r);
          this.s.cursing.people.set(s.r.p.id, { type: 'sleepless', lift: 'moon', by: this.casterName(), byId: 'player', at: now, until: now + 86400 });
          s.r.cursed = 'sleepless';
          told.push(`${this.nameOf(s)} flees in terror, and will not sleep easy tonight`);
        }
      }
      return told.length ? `You cast ${sp.name}: ${told.join('; ')}.` : `You cast ${sp.name}, but there is no one there to fear it.`;
    }
    return null;
  }

  /** The wounds a harming spell gives, by its properties. */
  woundsFor(props: Set<string>, power: number, s: Struck): { kind: WoundKind; sev: number; cause: string }[] {
    const sev = 2 + power * 1.6;
    const out: { kind: WoundKind; sev: number; cause: string }[] = [];
    const undead = s.kind === 'beast' && s.a.s.monster?.kind === 'undead';
    if (props.has('hot')) out.push({ kind: 'burn', sev, cause: 'magical fire' });
    if (props.has('cold')) out.push({ kind: 'frostbite', sev, cause: 'magical frost' });
    if (props.has('corrosive')) out.push({ kind: 'burn', sev: sev * 0.9, cause: 'acid' });
    if (props.has('forceful') && !out.length) out.push({ kind: sev > 10 ? 'crush' : 'bruise', sev, cause: 'a blow of force' });
    if (props.has('liquid') && !out.length) out.push({ kind: 'bruise', sev: sev * 0.6, cause: 'a blast of water' });
    if (props.has('sonic')) {
      // Sound shatters the brittle (Stage M14: Breaking Note): a construct takes double, a wight or a wraith half.
      const mon = s.kind === 'beast' ? s.a.s.monster : undefined;
      const k = mon?.kind === 'construct' ? 2 : /wight|wraith/.test(s.kind === 'beast' ? s.a.s.id : '') ? 0.5 : 1;
      out.push({ kind: 'bruise', sev: sev * 0.5 * k, cause: 'a deafening crack' });
    }
    if (props.has('bright')) out.push({ kind: 'burn', sev: undead ? sev * 2 : sev * 0.4, cause: 'searing light' });
    if (props.has('dark') && !out.length) out.push({ kind: 'frostbite', sev: sev * 0.7, cause: 'the chill of the dark' });
    if (props.has('dead') || props.has('accursed') || props.has('living')) out.push({ kind: 'bruise', sev: undead && props.has('dead') ? sev * 0.3 : sev * 0.9, cause: 'withering' });
    if (props.has('temporal') && !out.length) out.push({ kind: 'bruise', sev: sev * 0.8, cause: 'years laid on in a moment' });
    if (props.has('spatial') && !out.length) out.push({ kind: 'cut', sev, cause: 'space torn' });
    if (props.has('spiritual') && !out.length && s.kind === 'beast' && s.a.s.monster) out.push({ kind: 'burn', sev, cause: 'spirit fire' });
    // The compounds of Stage M15: Blades and Unmaking cut; Sunfire burns the undead and the cursed, and Moonlight the undead and spirits, twice over.
    const comp = this.castComp, mon = s.kind === 'beast' ? s.a.s.monster : undefined;
    if (comp === 'blades') out.push({ kind: 'cut', sev: sev * 0.8, cause: 'whirling blades' });
    if (comp === 'unmaking') out.push({ kind: 'cut', sev: sev * 0.8, cause: 'the unmaking' });
    const twice = (comp === 'sunfire' && (mon?.kind === 'undead' || mon?.kind === 'cursed')) || (comp === 'moonlight' && (mon?.kind === 'undead' || /wight|wraith|ghost|spirit/.test(s.kind === 'beast' ? s.a.s.id : '')));
    if (twice) for (const w of out) w.sev *= 2;
    return out;
  }

  /** The health of what a spell strikes. */
  healthOf(s: Struck): Health | null {
    return struckHealth(this.s, s);
  }

  nameOf(s: Struck): string {
    return s.kind === 'self' ? 'you' : s.kind === 'beast' ? `the ${s.a.s.name}` : callName(s.r, this.s.people.opinions);
  }

  /** What comes after a creature is struck by a spell: a crime, a fight, a death. */
  aftermath(s: Struck, hostile: boolean): void {
    const g = this.g;
    // Harming another ends a time stopped (Stage M16).
    if (hostile && s.kind !== 'self') this.top.breakStop();
    if (s.kind === 'beast') {
      if (s.a.spell?.kind === 'asleep' && hostile) s.a.spell = undefined;
      const h = this.s.fauna.healthOf(s.a, g.time);
      if (h.dead) {
        this.s.fights.defeated({ kind: 'beast', s: s.a.s });
        this.s.fights.carcass(s.a.s, s.a.x, s.a.y, `The ${s.a.s.name} falls dead.`, s.a);
      }
      else if (hostile) this.s.fauna.provoke(s.a, g);
    } else if (s.kind === 'person') {
      if (hostile) this.s.justice.struckPerson(s.r);
      if (s.r.spellbound?.kind === 'asleep' && hostile) s.r.spellbound = undefined;
      if (healthOf(s.r, g.time).dead) {
        this.s.fights.defeated({ kind: 'person', r: s.r });
        this.s.justice.personDied(s.r, `${cap(callName(s.r, this.s.people.opinions))} falls dead.`);
      }
      else if (hostile) this.s.strife.provoke(s.r, g, true);
    }
  }

  /** Whether a mind resists a spell on it: Willpower against the power (beasts by their size). */
  resists(s: Struck, power: number): boolean {
    const g = this.g;
    // A spell of the mind, on one whose mind is warded.
    if (this.castProps.includes('mental') && this.fx.mindTurned(s)) return true;
    if (s.kind === 'self') return false;
    if (s.kind === 'beast') {
      const big = { tiny: -2, small: 0, medium: 1, large: 3, huge: 5 }[s.a.s.size] ?? 1;
      return g.dice.random() < Math.max(0.05, Math.min(0.9, (big + (s.a.s.monster ? 3 : 0) - power) * 0.12 + 0.2));
    }
    const will = s.r.actor.get(Traits)?.get('willpower') ?? 10;
    return g.dice.random() < willHolds(will, power);
  }

  /**
   * What keeps a spell of the mind off the wanderer, in words, if anything does: the ward on it, or their own will against another's spell.
   */
  mindKept(power: number): string | null {
    if (this.fx.mindTurned({ kind: 'self' })) return 'the ward on your mind turns it aside';
    if (!this.another) return null;
    return this.g.dice.random() < willHolds(this.s.player?.get(Traits)?.get('willpower') ?? 10, power) ? 'you shake it off' : null;
  }

  /** Puts a thing on a tile for a time (a wall, a mote), where there is room. */
  place(x: number, y: number, obj: string, until: number, o: { under?: boolean; zone?: Made['zone'] } = {}): boolean {
    const g = this.g, id = objectId(obj);
    // A lingering area lies under those standing there (Stage M9); a wall or a mote wants the tile clear.
    if (id === undefined || !g.map.loaded(x, y) || !g.map.passable(x, y) || (!o.under && this.foeAt(x, y))) return false;
    const was = g.map.objectAt(x, y, g.z);
    if (OBJECT_TILES[was]?.name !== 'none' && was !== 0 && !OBJECT_TILES[was]?.pass) return false;
    // A thing made already there (a mote, an older area) gives way; what lay under it is kept.
    const old = this.made.find((m) => m.x === x && m.y === y && m.z === g.z);
    if (old) this.made = this.made.filter((m) => m !== old);
    // Magical flames set what will burn under them alight, and the fire spreads as any fire does
    // (game/weather/fires.ts: from play, 21 December 2026).
    if (obj === 'spell_flames' && g.z === null) this.s.fires.ignite(x, y, true);
    g.map.setObjectAt(x, y, g.z, id);
    this.made.push({ x, y, z: g.z, obj: id, was: old ? old.was : was, until, props: this.castProps, ...(o.zone ? { zone: o.zone } : {}) });
    return true;
  }

  /** A sound made somewhere else (a thrown voice, a noise): those about turn to it, beasts start. */
  noiseAt(sp: SpellData, at: [number, number]): string {
    const g = this.g;
    this.s.people.hearPlayer(g, { x: at[0], y: at[1], z: g.z, loud: LOUD.shout, kind: 'shout', what: 'a voice from nowhere' });
    if (g.z === this.s.fauna.lv) this.s.fauna.startle(at[0], at[1], g);
    return `You cast ${sp.name}: a voice calls out from over there, where no one stands.`;
  }

  /** Puts out a fire on a tile (a camp's, a fire in the grass or thatch, magical flames: Stage M11); whether there was one. */
  douse(x: number, y: number): boolean {
    const g = this.g;
    const camp = g.camps.at(x, y);
    if (camp?.fire.lit) {
      camp.fire.fuelH = 0;
      g.camps.setFire(g, camp, false);
      return true;
    }
    // A fire in the grass and magical flames on the same tile (the flames set it alight): both go.
    const burnt = g.z === null && this.s.fires.quench(x, y);
    const flames = this.made.find((m) => m.x === x && m.y === y && m.z === g.z && m.zone?.id === 'flames');
    if (flames) this.unmake(flames);
    if (burnt || flames) g.refresh();
    return burnt || !!flames;
  }

  /** Lights a camp's fire laid on a tile; whether it caught. */
  kindle(x: number, y: number): boolean {
    const g = this.g;
    const camp = g.camps.at(x, y);
    if (!camp || camp.fire.lit || camp.wood <= 0) return false;
    camp.fire.fuelH = Math.max(camp.fire.fuelH, 1);
    g.camps.setFire(g, camp, true);
    return true;
  }

  /** Where the wanderer stood when held lights last moved with them (Stage M11; not saved: they keep their places from wherever they are). */
  private danceFrom: [number, number, number | null] | null = null;

  /** Held lights (Stage M11): out when the spell is let go; else moved as the caster has moved since. */
  private dance(now: number): void {
    const g = this.g, motes = this.made.filter((m) => m.dance);
    if (!motes.length) return void (this.danceFrom = null);
    if (!this.s.player?.get(Magic)?.has('lights', now)) {
      for (const m of motes) this.unmake(m);
      this.danceFrom = null;
      g.refresh();
      return;
    }
    const from = this.danceFrom;
    this.danceFrom = [g.px, g.py, g.z];
    if (!from || from[2] !== g.z) return;
    const dx = g.px - from[0], dy = g.py - from[1];
    if (!dx && !dy) return;
    // All lifted, then all set down again (so that none gives way to another's old place).
    const here = motes.filter((m) => m.z === g.z);
    for (const m of here) this.unmake(m);
    const props = this.castProps;
    for (const m of here) {
      // Where it cannot go (a wall, one standing there), it stays where it was.
      this.castProps = m.props ?? [];
      const moved = this.place(m.x + dx, m.y + dy, 'mote', m.until) || this.place(m.x, m.y, 'mote', m.until);
      if (moved) this.made[this.made.length - 1].dance = true;
    }
    this.castProps = props;
    g.refresh();
  }

  /**
   * Shape with Fire on a place with no fire of its own (Stage M11: Move Fire): the nearest fire within
   * reach of it (a camp's, a fire in the grass or the thatch, magical flames) leaps to it, and goes out
   * where it was. There it sets alight what will burn (a fire set in a settlement where it is seen is
   * arson), lights a laid fire, or else burns on the ground for a while. Null if no fire is near.
   */
  moveFire(sp: SpellData, power: number, at: [number, number]): string | null {
    const g = this.g, reach = 3 + power, [tx, ty] = at;
    type Src = { x: number; y: number; what: string };
    const found: Src[] = [];
    for (const c of g.camps.list) if (c.fire.lit && (c.z ?? null) === g.z) found.push({ x: c.x, y: c.y, what: 'the campfire' });
    for (const [x, y] of this.s.fires.near(tx, ty, reach)) found.push({ x, y, what: 'the fire' });
    for (const m of this.made) if (m.zone?.id === 'flames' && m.z === g.z) found.push({ x: m.x, y: m.y, what: 'the magical flames' });
    const src = found.filter((f) => (f.x !== tx || f.y !== ty) && chebXY(f.x, f.y, tx, ty) <= reach).sort((a, b) => chebXY(a.x, a.y, tx, ty) - chebXY(b.x, b.y, tx, ty))[0];
    if (!src) return null;
    this.douse(src.x, src.y);
    g.effect({ kind: 'flash', x: tx, y: ty, color: 0xff8030 });
    let there: string;
    if (this.kindle(tx, ty)) there = 'and the fire laid there catches';
    else if (g.z === null && this.s.fires.ignite(tx, ty, true)) {
      there = 'and what is there catches and burns';
      this.s.fires.arson(tx, ty);
    } else {
      const lasts = this.lasts(sp);
      this.place(tx, ty, 'spell_flames', g.time + Math.min(1800, Math.max(60, lasts > 0 ? lasts : power * 30)), { under: true, zone: { id: 'flames', power, props: this.castProps } });
      there = 'and burns on the bare ground there';
    }
    g.refresh();
    return `You cast ${sp.name}: ${src.what} leaps through the air to where you send it, ${there}.`;
  }

  /** Pushes a creature away from the wanderer so many tiles (stopped by what blocks the way); whether it moved. */
  push(s: Struck, n: number): boolean {
    const g = this.g;
    if (s.kind === 'self') return false;
    const [x0, y0] = posOf(s, g.px, g.py);
    // Towards the caster (Stage M11: Lightning Lash), stopping beside them.
    const toward = this.castToward;
    const dx = Math.sign(x0 - g.px) * (toward ? -1 : 1), dy = Math.sign(y0 - g.py) * (toward ? -1 : 1);
    let x = x0, y = y0;
    for (let i = 0; i < n; i++) {
      const nx = x + Math.sign(toward ? g.px - x : dx), ny = y + Math.sign(toward ? g.py - y : dy);
      if (toward && chebXY(nx, ny, g.px, g.py) < 1) break;
      if (!g.map.passable(nx, ny) || this.foeAt(nx, ny)) break;
      x = nx;
      y = ny;
    }
    if (x === x0 && y === y0) return false;
    if (s.kind === 'beast') {
      this.s.fauna.shoved(s.a, x, y);
      this.s.fauna.provoke(s.a, g);
    } else {
      this.s.people.shoved(s.r, { x, y, z: s.r.z });
      this.aftermath(s, true);
    }
    return true;
  }

  /** Lays a spell's work on the wanderer. */
  state(s: SpellState): void {
    this.magic()?.add({ ...s, props: s.props ?? this.castProps, since: this.g.time });
  }

  /** Healing by a spell (game/magic/spell-works.ts). */
  heal(sp: SpellData, power: number, struck: Struck[]): string {
    return this.works.heal(sp, power, struck);
  }

  /** Cleansing by a spell (game/magic/spell-works.ts). */
  cleanse(sp: SpellData, power: number, struck: Struck[]): string {
    return this.works.cleanse(sp, power, struck);
  }

  // ---- Spells at work, and time passing ----------------------------------------------------------

  /** Takes away a thing made by magic (its time up, or undone). */
  unmake(m: Made): void {
    const g = this.g;
    if (g.map.loaded(m.x, m.y) && g.map.objectAt(m.x, m.y, m.z) === m.obj) g.map.setObjectAt(m.x, m.y, m.z, m.was);
    this.made = this.made.filter((x) => x !== m);
  }

  /** As time passes: spells run out, held ones drain the mind (and break when the caster is hurt), wards of life heal. */
  tick(now: number, dt: number): void {
    const a = this.s.player, m = a?.get(Magic);
    // Lingering wounds and areas (Stage M9); endings, and spells held ready (Stage M10).
    this.fx.tick(now);
    this.cond.tick(now);
    this.cantrips.tick(now);
    this.cantrips.refreshTongues(now);
    this.cantrips.refreshBody(now);
    this.cantrips.deliver(now);
    this.third.tick(now);
    this.high.tick(now);
    this.top.tick(now);
    this.looseEnds.tick(now);
    this.lycan.tick(now);
    this.vamp.tick(now);
    this.sightings.tick(now);
    for (const x of [...this.made]) if (x.until <= now) this.unmake(x);
    this.dance(now);
    if (this.softened.some((x) => x.until <= now)) {
      for (const x of this.softened.filter((y) => y.until <= now)) this.g.map.setGroundAt(x.x, x.y, x.was);
      this.softened = this.softened.filter((y) => y.until > now);
      this.g.refresh();
    }
    if (!a || !m) return;
    const gone = m.prune(now);
    const ended = [...new Set(gone)];
    if (ended.length) this.s.say(`${ended.join(', ')} ${ended.length > 1 ? 'end' : 'ends'}.`);
    const held = m.d.states.filter((s) => s.until < 0);
    if (held.length) {
      const P = a.get(Pools), h = a.get(Health);
      const hurt = h?.d.wounds.some((w) => w.at > now - dt && w.at <= now);
      if (P) P.d.mentBurst.value = Math.max(0, P.d.mentBurst.value - (dt / 60) * 2 * held.length);
      if (hurt || (P && P.d.mentBurst.value <= 0)) {
        const names = m.breakHeld();
        this.s.say(`${hurt ? 'The pain breaks your concentration' : 'Your mind tires'}: ${names.join(', ')} ${names.length > 1 ? 'end' : 'ends'}.`);
      }
    }
    const regen = m.has('regen', now);
    if (regen && dt > 0) {
      const h = a.get(Health);
      for (const w of h?.d.wounds ?? []) if (!w.ruin) w.sev = Math.max(0, w.sev - (dt / 600) * 0.4 * regen.power);
      if (h) h.d.wounds = h.d.wounds.filter((w) => w.sev > 0.2 || w.ruin);
    }
    const warm = m.has('warm', now), n = a.get(Needs);
    if (warm && n && n.d.heat < 0) n.d.heat = Math.min(0, n.d.heat + dt / 60 * warm.power * 0.5);
  }

  // ---- For the rest of the game ------------------------------------------------------------------

  /** Whether the wanderer floats above the ground (Stage M5). */
  levitating(): boolean {
    // A bird's form flies over what lies below too (Stage M10).
    return !!this.s.player?.get(Magic)?.has('levitate', this.g.time) || this.s.shapes.flies();
  }

  /** The light the wanderer's magic gives (tiles), if any. */
  light(): number {
    const st = this.s.player?.get(Magic)?.has('light', this.g.time);
    // Daylight about the caster, or a place lit as by day (Stage M14).
    // And a lantern of moonlight (Stage M15).
    return Math.max(st ? 3 + Math.round(st.power / 2) : 0, this.third.daylightReach(), this.third.placeLight(), this.high.lanternReach());
  }

  /** How far the wanderer sees in the dark by magic (tiles), if at all. */
  darkSight(): number {
    const st = this.s.player?.get(Magic)?.has('darksight', this.g.time);
    // A beast's form that sees in the dark (game/magic/shapes.ts).
    return Math.max(st ? 4 + st.power : 0, this.s.shapes.darkSight(), this.vamp.darkSight());
  }

  /** How much quicker the wanderer moves (a share of the time each step takes). */
  haste(): number {
    const m = this.s.player?.get(Magic);
    // Slowed by a spell (Stage M9): half as slow again.
    return (m?.has('haste', this.g.time) ? 0.65 : 1) * (m?.has('slowed', this.g.time) ? 1.5 : 1);
  }

  /** How much quieter the wanderer is (subtracted from each noise they make). */
  hush(): number {
    const st = this.s.player?.get(Magic)?.has('silence', this.g.time);
    // Within a silence laid on a place (Stage M13), no step is heard either.
    const zone = this.fx.hushedAt(this.g.px, this.g.py) ? 60 : 0;
    return Math.max(zone, st ? 30 + st.power * 3 : 0);
  }

  /** How hard the wanderer is to see (a share of how far others see them; 1 plainly seen). */
  veil(): number {
    const st = this.s.player?.get(Magic)?.has('unseen', this.g.time);
    return Math.min(st ? Math.max(0.15, 0.5 - st.power * 0.04) : 1, this.vamp.veil());
  }

  /** Another's spell at work on the wanderer. */
  private fromAnother(sp: SpellData, power: number): string {
    const g = this.g;
    this.another = true;
    try {
      return this.apply(sp, power, [{ kind: 'self' }], [[g.px, g.py]], [g.px, g.py], 'success');
    } finally {
      this.another = false;
    }
  }

  /**
   * A hostile mage's spell cast at the wanderer (game/magic/cursing.ts): answered by a counterspell held
   * ready (Abjuration against six times the spell's power: the counterspell is spent either way),
   * else it strikes. Returns the telling.
   */
  castAt(sp: SpellData, power: number, by: string): string {
    const a = this.s.player, g = this.g, m = a?.get(Magic);
    if (!a) return '';
    const ready = m?.has('counter', g.time);
    if (ready && m) {
      m.d.states = m.d.states.filter((s) => s !== ready);
      const r = check(a, 'spell.abjuration', { difficulty: power * 6, mods: [{ why: 'the counterspell\'s power', value: ready.power * 3 }], now: g.time });
      if (r.ok) return `${cap(by)} casts ${sp.name} at you, but your counterspell meets it, and it comes apart in the air.`;
      const text = this.fromAnother(sp, power);
      return `${cap(by)} casts ${sp.name} at you; your counterspell catches at it and fails. ${text.replace(/^You cast [^:]+: ?/, '')}`;
    }
    const text = this.fromAnother(sp, power);
    g.effect({ kind: 'flash', x: g.px, y: g.py, color: 0xb0a0ff });
    return `${cap(by)} casts ${sp.name} at you! ${cap(text.replace(/^You cast [^:]+: ?/, ''))}`;
  }

  // ---- Writing and studying ----------------------------------------------------------------------

  /** Why a spell cannot be written by the wanderer now (null: it can). */
  whyNotWrite(sp: SpellData): string | null {
    const a = this.s.player;
    if (!a) return 'There is no one to write it.';
    if (!this.inv?.d.items.some((i) => i.def === 'spell_book')) return 'You need a spell book to write it in.';
    const why = whyNotCast(a, { ...sp, components: sp.components.filter((c) => c !== 'ingredients') });
    if (why && !/reagents/.test(why)) return why;
    if (this.known().some((k) => k.sp.name === sp.name)) return 'You know a spell of that name already.';
    return null;
  }

  /**
   * Works out a new spell and writes it in the spell book (twenty minutes for each point of its
   * complexity; its school's skill against three times the complexity). Learnt by heart when it is
   * written. Returns whether it was written.
   */
  async write(sp: SpellData, bonus = 0): Promise<boolean> {
    const a = this.s.player, why = this.whyNotWrite(sp);
    if (!a || why) return void this.s.say(why ?? ''), false;
    const book = this.inv!.d.items.find((i) => i.def === 'spell_book')!;
    if (!(await this.spend(complexity(sp) * 20 * 60, `Working out ${sp.name}`, `spell:${sp.name}`))) return false;
    // Its figure traced cleanly helps (Stage M7: screens/spellcraft.ts).
    const r = check(a, schoolSkill(sp), { difficulty: complexity(sp) * 3, mods: bonus ? [{ why: 'its figure traced', value: bonus }] : [], now: this.g.time });
    if (r.grade === 'fail' || r.grade === 'fumble') {
      this.s.say(`You work at the formula of ${sp.name} until your eyes ache, but it will not come right. ${r.grade === 'fumble' ? 'You tear out the spoilt pages.' : 'You may try again.'}`);
      return false;
    }
    book.spells = [...(book.spells ?? []), { ...sp, elements: [...sp.elements], components: [...sp.components] }];
    this.magic()?.memorise(sp);
    this.s.say(`You work out ${sp.name} (${partsWords(sp)}) and write it in your spell book.`);
    a.changed();
    return true;
  }

  /** Learns a spell from a book by heart (fifteen minutes for each point of its complexity), if its parts are known. */
  async study(sp: SpellData): Promise<boolean> {
    const a = this.s.player;
    if (!a) return false;
    const why = whyNotCast(a, { ...sp, components: sp.components.filter((c) => c !== 'ingredients') });
    if (why && !/reagents/.test(why)) return void this.s.say(why), false;
    if (!(await this.spend(complexity(sp) * 15 * 60, `Studying ${sp.name}`, `study:${sp.name}`))) return false;
    this.magic()?.memorise(sp);
    this.s.say(`You learn ${sp.name} by heart.`);
    return true;
  }

  /** A name for a new spell from its parts (the player may change it): in the caster's own tongue, with the plain words after (Stage M5). */
  nameFor(sp: SpellData): string {
    const en = nameFor(sp), c = this.s.player?.get(Identity)?.d.culture;
    if (c === undefined) return en;
    try {
      const native = namePhrase(c, en).name;
      return native && native.toLowerCase() !== en.toLowerCase() ? `${native} (${en})` : en;
    } catch {
      return en;
    }
  }

  // ---- Saving ------------------------------------------------------------------------------------

  export(): MagicSaveData {
    const held = this.cond.export(), fx = this.fx.export(), charms = this.cantrips.export(), messages = this.cantrips.exportMessages(), third = this.third.export(), high = this.high.export(), top = this.top.export(), loose = this.looseEnds.export(), lycan = this.lycan.export(), vamp = this.vamp.export(), seen = this.sightings.export();
    return { ...(this.made.length ? { made: this.made.map((m) => ({ ...m })) } : {}), ...(held.length ? { held } : {}), ...(Object.keys(fx).length ? { fx } : {}), ...(charms.length ? { charms } : {}), ...(messages.length ? { messages } : {}), ...(Object.keys(third).length ? { third } : {}), ...(Object.keys(high).length ? { high } : {}), ...(Object.keys(top).length ? { top } : {}), ...(Object.keys(loose).length ? { loose } : {}), ...(Object.keys(lycan).length ? { lycan } : {}), ...(Object.keys(vamp).length ? { vamp } : {}), ...(Object.keys(seen).length ? { seen } : {}) };
  }

  import(d: MagicSaveData | undefined): void {
    this.made = (d?.made ?? []).map((m) => ({ ...m }));
    this.cond.import(d?.held);
    this.fx.import(d?.fx);
    this.cantrips.import(d?.charms);
    this.cantrips.importMessages(d?.messages);
    this.third.import(d?.third);
    this.high.import(d?.high);
    this.top.import(d?.top);
    this.looseEnds.import(d?.loose);
    this.lycan.import(d?.lycan);
    this.vamp.import(d?.vamp);
    this.sightings.import(d?.seen);
  }

  /** The caster's name, for tests and the telling. */
  casterName(): string {
    return this.s.player?.get(Identity)?.name ?? 'you';
  }
}

