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
import { check, type Grade } from '../actors/checks';
import { History, Identity, Magic, Pools, Skills, Traits, type SpellData, type SpellState } from '../actors/components';
import { Health, type WoundKind } from '../actors/health';
import { Illness } from '../actors/illness';
import { defOf, itemName, type Item } from '../actors/items/item';
import { Needs } from '../actors/needs';
import {
  castMods, castSeconds, complexity, compoundOf, costOf, duration, emit as emitDef, maxComplexity, nameFor, partsWords, propsOf,
  SCHOOLS, schoolOf, schoolSkill, spellFault, whyNotCast, castChance, EFFECTS, element, ingredientOfItem, spellReagents,
  type ReagentPicks, type ReagentPlan,
} from '../rules/magic';
import { ALCH_EFFECT } from '../rules/alchemy';
import { usePortion } from '../rules/tasks';
import { foeXY, type Foe } from './foes';
import { callName, healthOf, isWatch } from '../world/folk-fight';
import { PRACTICE } from '../rules/teaching';
import { spellbound, type Resident } from '../world/population';
import type { Animal } from '../world/fauna';
import { LOUD } from '../world/senses';
import { opinionWords } from '../world/opinions';
import { cap } from '../util';
import { FieldWork } from './fieldwork';
import { SpellEffects, type SpellEffectsSave } from './spell-effects';
import { SpellConditions, type HeldReady } from './conditions';
import { UNTIL_ENDING_S } from '../rules/conditions';
import { Cursing, type CursingSaveData } from './cursing';
import type { Placed } from './placed';
import type { ServantRec } from './servants';
import type { BodyMagicSave } from './body-magic';
import type { SigilsSave } from './sigils';
import type { ShapesSave } from './shapes';

/** What a spell is cast at: the caster, a beast or person, or a place. */
export type SpellTarget = { kind: 'self' } | { kind: 'foe'; f: Foe } | { kind: 'tile'; x: number; y: number } | { kind: 'named'; uid: string };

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
  /** A lingering area (Stage M9; game/spell-effects.ts): what it does to those in it, and at what power. */
  zone?: { id: string; power: number; props: string[] };
}

export interface MagicSaveData {
  made?: Made[];
  /** The artificers' goods bought (game/imbuing.ts). */
  sold?: string[];
  /** Spells set on tiles (game/placed.ts), and curses laid on people and places (game/cursing.ts). */
  placed?: Placed[];
  cursing?: CursingSaveData;
  /** The wanderer's servants (game/servants.ts). */
  servants?: ServantRec[];
  /** Spells held ready on a trigger (Stage M10; game/conditions.ts). */
  held?: HeldReady[];
  /** The short spells kept (Stage M10; game/spell-effects.ts): on people, lingering wounds, exposure. */
  fx?: SpellEffectsSave;
  /** The magic of the body under way (game/body-magic.ts). */
  body?: BodyMagicSave;
  /** The names known (game/sigils.ts). */
  sigils?: SigilsSave;
  /** The forms known, and people changed into beasts (game/shapes.ts). */
  shapes?: ShapesSave;
}

/** A creature a spell reaches (the wanderer, a beast, a person). */
export type Struck = { kind: 'self' } | { kind: 'beast'; a: Animal } | { kind: 'person'; r: Resident };

const cheb = (ax: number, ay: number, bx: number, by: number) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));

/** The lines an effect's own work gives when nothing came of it for the spell's properties (Stage M9: the table's cell answers). */
export const FELL_THROUGH = /nothing comes of it|no more comes of it|against nothing the world yet throws|touched by it, but no more|shows you nothing|nothing of that kind there to undo/;

export class Spellcasting extends FieldWork {
  made: Made[] = [];
  /** Ground softened to mud for a time (Stone to Mud), to set back (not saved: the map comes again as it was). */
  /** The properties of the spell being cast (Stage M9): what it makes remembers them. */
  castProps: string[] = [];
  /** A spell's riders, lingering areas, the compounds of two and the cells (Stage M9). */
  readonly fx = new SpellEffects(this.s, this);
  /** Spells held ready on a trigger, and spells' endings (Stage M10). */
  readonly cond = new SpellConditions(this.s, this);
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
   * A little of a spell loosed on its reader, from a day's decoding gone wrong (game/teaching.ts):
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
      why: !a ? 'There is no one to cast.' : this.s.shapes.handsWhy() ? 'You cannot cast in a beast\'s form: you have no voice for the words and no hands for the signs.' : fault ? `The spell is not sound: ${fault}.` : whyNotCast(a, sp, picks) ?? this.s.placed.whyNot(sp),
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

  private foeAt(x: number, y: number): Struck | null {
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
    if (t.kind === 'self' || t.kind === 'named') return [g.px, g.py];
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

  /** Who and where a spell reaches, by its emit, cast at a target (or why it cannot reach). */
  reach(sp: SpellData, t: SpellTarget): { struck: Struck[]; tiles: [number, number][]; why: string | null } {
    const g = this.g, m = emitDef(sp.emit)!;
    const [tx, ty] = this.tileOf(t);
    const d = cheb(tx, ty, g.px, g.py);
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
        return { struck: [{ kind: 'self' }, ...creatures((x, y) => cheb(x, y, g.px, g.py) <= m.area && !(x === g.px && y === g.py))], tiles, why: null };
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
        const far = rift ? 30 : m.reach;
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
        const near = (x: number, y: number) => cheb(x, y, g.px, g.py) <= m.area && !(x === g.px && y === g.py);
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
        return { struck: creatures((x, y) => cheb(x, y, tx, ty) <= m.area), tiles, why: null };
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
          const next = creatures((x, y) => cheb(x, y, at.x, at.y) <= 3).filter((c) => !chain.some((k) => same(k, c)));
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
    const r = this.reach(sp, t);
    if (r.why) return void this.s.say(r.why), false;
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
    } else if (sp.trigger) text = this.cond.hold(sp, pw + (res.grade === 'fine' ? 2 : 0));
    else text = this.apply(sp, pw + (res.grade === 'fine' ? 2 : 0), r.struck, r.tiles, this.tileOf(t), res.grade);
    this.s.say(`${text}${strain}`);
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
      const others = this.reach({ ...sp, emit: 'burst' }, { kind: 'self' }).struck.filter((s) => !struck.some((k) => same(k, s)));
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
    void grade;
    // An aura's harm and binding fall on those about the caster, never the caster (Stage M9).
    if (emitDef(sp.emit)?.kind === 'aura' && (sp.effect === 'harm' || sp.effect === 'bind')) struck = struck.filter((s) => s.kind !== 'self');
    // A Storm strikes the tallest near where it is sent (Stage M10).
    struck = this.fx.stormTarget(sp, struck, at);
    // A compound of three (Stage M5): its own work first.
    const comp = sp.elements.length === 3 ? compoundOf(sp)?.id : undefined;
    if (comp) {
      const t = this.compound3(comp, sp, power, struck, tiles, at, props);
      if (t) return t;
    }
    // A form taken (Stage M8; game/shapes.ts).
    if (sp.focus === 'form') return this.s.shapes.apply(sp, power, struck.length ? struck : [{ kind: 'self' }], this.lasts(sp));
    // The magic of the body (Stage M6; game/body-magic.ts): a spell with a focus.
    if (sp.focus) return this.s.bodyMagic.apply(sp, power, struck.length ? struck : [{ kind: 'self' }]);
    // The dead raised, and a beast summoned to serve (game/servants.ts).
    if (sp.effect === 'bind' && props.has('dead') && !sp.curse) return this.s.servants.raise(sp, power, at, this.lasts(sp));
    // A golem (Stage M10): Bind with Earth or Force on what lies at a place, with no creature struck.
    if (sp.effect === 'bind' && (props.has('solid') || props.has('forceful')) && !sp.curse && !props.has('living') && !struck.some((s) => s.kind !== 'self')) {
      const t = this.s.servants.animate(sp, power, at, this.lasts(sp), props);
      if (t) return t;
    }
    if (sp.effect === 'bind' && props.has('living') && props.has('spiritual')) return this.s.servants.summon(sp, power, struck, this.lasts(sp));
    let text = this.work(sp, power, struck, tiles, at, props);
    // Stage M9 (game/spell-effects.ts): where the effect's own work had nothing for its properties, the
    // table's cell; then a compound of two's own work, and a lingering area.
    if (FELL_THROUGH.test(text)) text = this.fx.fill(sp.effect, sp, power, struck, tiles, at) ?? text;
    const more = this.fx.signature(sp, power, struck, tiles, at);
    if (more.length) text = `${text.replace(/\.$/, '')}; ${more.join('; ')}.`;
    const stays = this.fx.linger(sp, power, tiles, at);
    // An ending (Stage M10): the work just laid knows when it ends.
    this.cond.mark(sp, struck);
    return stays ? `${text} ${stays}` : text;
  }

  /** An effect's own work (the branches below), before Stage M9's additions. */
  private work(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number], props: Set<string>): string {
    switch (sp.effect) {
      case 'harm': return this.harm(sp, power, struck, props);
      case 'create': return this.create(sp, power, struck, tiles, at, props);
      case 'shape': return this.shape(sp, power, struck, at, props);
      case 'protect': return this.protect(sp, power, struck, props);
      case 'sense': return this.sense(sp, power, struck, at, props);
      case 'alter': return this.alter(sp, power, struck, at, props, tiles);
      case 'bind': return sp.curse && props.has('accursed') ? this.s.cursing.lay(sp, power, struck, at) : this.bind(sp, power, struck, props);
      case 'unbind': return this.unbind(sp, power, struck, tiles, props);
    }
    return `You cast ${sp.name}.`;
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
      const text = this.harm(sp, power, struck, props);
      let lit = 0;
      for (const [x, y] of tiles.length ? tiles : [at]) {
        const gr = GROUND_TILES[g.map.ground(x, y)]?.name ?? '';
        if (!/grass|scrub|heath|leaf|moss|field/.test(gr) || g.dice.random() > 0.4) continue;
        if (this.place(x, y, 'campfire', now + 600 + power * 60)) lit++;
      }
      return `${text}${lit ? ` Cinders rain down, and ${lit > 1 ? `${lit} fires catch` : 'a fire catches'} about it.` : ' Cinders rain down.'}`;
    }
    if (comp === 'tempest' && sp.effect === 'harm') {
      let text = this.harm(sp, power, struck, props);
      for (const s of others) {
        if (s.kind === 'beast') s.a.spell = { kind: 'held', until: now + 6 };
        else if (s.kind === 'person' && !s.r.fight) s.r.spellbound = { kind: 'held', until: now + 6 };
      }
      // It leaps on, to two more within three paces of those struck.
      const near: Struck[] = [];
      for (const s of others) {
        const [sx, sy] = posOf(s, g.px, g.py);
        for (const r of this.s.people.all()) if (near.length < 2 && r.z === g.z && cheb(r.x, r.y, sx, sy) <= 3 && g.isVisible(r.x, r.y) && !others.some((o) => o.kind === 'person' && o.r === r) && !near.some((o) => o.kind === 'person' && o.r === r)) near.push({ kind: 'person', r });
        if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) if (near.length < 2 && !a.health?.dead && cheb(a.x, a.y, sx, sy) <= 3 && g.isVisible(a.x, a.y) && !a.servant && !others.some((o) => o.kind === 'beast' && o.a === a) && !near.some((o) => o.kind === 'beast' && o.a === a)) near.push({ kind: 'beast', a });
      }
      if (near.length) text += ` The lightning leaps on: ${this.harm(sp, Math.max(1, power - 1), near, props).replace(/^You cast [^:]+: ?/, '')}`;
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
        } else if (s.kind === 'beast') told.push(this.harm({ ...sp, effect: 'harm' }, power, [s], props).replace(/^You cast [^:]+: ?/, '').replace(/\.$/, ''));
      }
      if (others.some((s) => s.kind === 'person')) this.s.epidemics.seed(this.s.epidemics.hereIndex(), 'plague', 0.002 * power);
      return told.length ? `You cast ${sp.name}: ${told.join('; ')}.` : `You cast ${sp.name}, but there is no one there for it to take.`;
    }
    if (comp === 'nightmare' && (sp.effect === 'bind' || sp.effect === 'alter')) {
      const told: string[] = [];
      for (const s of struck) {
        if (s.kind === 'self') {
          this.s.cursing.onPlayer({ type: 'sleepless', lift: 'moon', by: 'your own spell', at: now, until: now + 86400 });
          told.push('the horror turns on you');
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
    if (props.has('sonic')) out.push({ kind: 'bruise', sev: sev * 0.5, cause: 'a deafening crack' });
    if (props.has('bright')) out.push({ kind: 'burn', sev: undead ? sev * 2 : sev * 0.4, cause: 'searing light' });
    if (props.has('dark') && !out.length) out.push({ kind: 'frostbite', sev: sev * 0.7, cause: 'the chill of the dark' });
    if (props.has('dead') || props.has('accursed') || props.has('living')) out.push({ kind: 'bruise', sev: undead && props.has('dead') ? sev * 0.3 : sev * 0.9, cause: 'withering' });
    if (props.has('temporal') && !out.length) out.push({ kind: 'bruise', sev: sev * 0.8, cause: 'years laid on in a moment' });
    if (props.has('spatial') && !out.length) out.push({ kind: 'cut', sev, cause: 'space torn' });
    if (props.has('spiritual') && !out.length && s.kind === 'beast' && s.a.s.monster) out.push({ kind: 'burn', sev, cause: 'spirit fire' });
    return out;
  }

  /** The health of what a spell strikes. */
  healthOf(s: Struck): Health | null {
    if (s.kind === 'self') return this.s.health() ?? null;
    if (s.kind === 'beast') return this.s.fauna.healthOf(s.a, this.g.time);
    return healthOf(s.r, this.g.time);
  }

  nameOf(s: Struck): string {
    return s.kind === 'self' ? 'you' : s.kind === 'beast' ? `the ${s.a.s.name}` : callName(s.r, this.s.people.opinions);
  }

  /** What comes after a creature is struck by a spell: a crime, a fight, a death. */
  aftermath(s: Struck, hostile: boolean): void {
    const g = this.g;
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
    if (s.kind === 'self') return false;
    if (s.kind === 'beast') {
      const big = { tiny: -2, small: 0, medium: 1, large: 3, huge: 5 }[s.a.s.size] ?? 1;
      return g.dice.random() < Math.max(0.05, Math.min(0.9, (big + (s.a.s.monster ? 3 : 0) - power) * 0.12 + 0.2));
    }
    const will = s.r.actor.get(Traits)?.get('willpower') ?? 10;
    return g.dice.random() < Math.max(0.05, Math.min(0.9, (will * 4 - power * 6) / 100));
  }

  private harm(sp: SpellData, power: number, struck: Struck[], props: Set<string>): string {
    const g = this.g;
    if (!struck.length) return `You cast ${sp.name}, but it strikes nothing.`;
    const told: string[] = [];
    for (const s of struck) {
      // The mind: fear and anguish, not wounds.
      if (props.has('mental') && props.size <= 2) {
        if (s.kind === 'self') {
          const P = this.s.player?.get(Pools);
          if (P) P.d.mentBurst.value = Math.max(0, P.d.mentBurst.value - power * 6);
          told.push('your thoughts reel');
        } else if (this.resists(s, power)) told.push(`${this.nameOf(s)} shrugs it off`);
        else {
          if (s.kind === 'beast') this.s.fauna.scare(s.a, g);
          else this.s.strife.flee(s.r, g);
          told.push(`${this.nameOf(s)} reels and flees`);
          this.aftermath(s, s.kind === 'person');
        }
        continue;
      }
      const h = this.healthOf(s);
      if (!h) continue;
      // A ward against spells of these properties (Stage M9, Protect of a property).
      const share = this.fx.wardShare(s, [...props]);
      let wounds = this.woundsFor(props, power, s).map((w) => ({ ...w, sev: w.sev * share }));
      if (s.kind === 'beast' && s.a.s.monster) {
        const m = s.a.s.monster;
        const bane = props.has('hot') && m.weak.includes('fire');
        wounds = wounds.map((w) => ({ ...w, sev: w.sev * (bane ? 2 : m.warded ? 0.5 : 1) }));
        if (bane) s.a.baned = g.time;
      }
      if (!wounds.length) {
        told.push(`${this.nameOf(s)} seems untouched`);
        continue;
      }
      const made = wounds.flatMap((w) => h.hurt({ kind: w.kind, sev: w.sev, cause: w.cause, now: g.time }));
      const [x, y] = posOf(s, g.px, g.py);
      if (made.length && s.kind !== 'self') g.effect({ kind: 'flash', x, y, color: 0xc0a0ff });
      told.push(made.length ? `${this.nameOf(s)} ${s.kind === 'self' ? 'are' : 'is'} struck (${h.partOf(made[0].part)?.name ?? 'body'}: ${wounds[0].cause})` : `${this.nameOf(s)} is unharmed`);
      this.aftermath(s, true);
    }
    // Each property's rider (Stage M9; rules/spell-effects.ts).
    const riders = props.has('mental') && props.size <= 2 ? [] : this.fx.harmRiders(sp, power, struck);
    return `You cast ${sp.name}: ${[...told, ...riders].join('; ')}.`;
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
    g.map.setObjectAt(x, y, g.z, id);
    this.made.push({ x, y, z: g.z, obj: id, was: old ? old.was : was, until, props: this.castProps, ...(o.zone ? { zone: o.zone } : {}) });
    return true;
  }

  private create(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number], props: Set<string>): string {
    const g = this.g, now = g.time, lasts = this.lasts(sp);
    const until = lasts < 0 ? now + 600 : now + lasts;
    const self = struck.some((s) => s.kind === 'self') || at[0] === g.px && at[1] === g.py;
    if (props.has('living')) return this.heal(sp, power, struck.length ? struck : [{ kind: 'self' }]);
    if (props.has('bright')) {
      // About the caster, unless it was sent over an area (a burst or a ball of light: motes on its tiles).
      if (self && tiles.length <= 1) {
        this.state({ kind: 'light', until: lasts < 0 ? -1 : until, power, spell: sp.name });
        return `You cast ${sp.name}: a soft light gathers about you.`;
      }
      const n = (tiles.length ? tiles : [at]).filter(([x, y]) => this.place(x, y, 'mote', until)).length;
      return n ? `You cast ${sp.name}: a point of light hangs where you sent it.` : `You cast ${sp.name}, but the light finds nowhere to rest.`;
    }
    if (props.has('solid') && !props.has('hot')) {
      const obj = props.has('cold') ? 'ice_wall' : 'earth_wall';
      const n = (tiles.length ? tiles : [at]).filter(([x, y]) => this.place(x, y, obj, until)).length;
      return n ? `You cast ${sp.name}: ${obj === 'ice_wall' ? 'ice' : 'earth and stone'} heave${obj === 'ice_wall' ? 's' : ''} up in a wall ${n} paces long.` : `You cast ${sp.name}, but there is no room for it there.`;
    }
    if (props.has('liquid') && !props.has('airy')) {
      let filled = 0;
      if (self || cheb(at[0], at[1], g.px, g.py) <= 1) {
        for (const it of this.inv?.d.items ?? []) {
          const d = defOf(it);
          if (it.def === 'waterskin' && d.uses && (it.uses ?? 0) < d.uses) {
            it.uses = d.uses;
            it.foul = undefined;
            filled++;
          }
        }
      }
      const doused = this.douse(at[0], at[1]);
      return `You cast ${sp.name}: clear water wells up${filled ? `, and you fill ${filled > 1 ? 'your waterskins' : 'your waterskin'}` : ''}${doused ? ', and puts out the fire' : ''}.`;
    }
    if (props.has('hot')) {
      const burnt = struck.filter((s) => s.kind !== 'self');
      const lit = this.kindle(at[0], at[1]);
      const harmed = burnt.length ? ` ${this.harm({ ...sp, effect: 'harm' }, Math.max(1, Math.round(power / 2)), burnt, props)}` : '';
      return `You cast ${sp.name}: flames leap up${lit ? ' and catch in the fire laid there' : ''}.${harmed}`;
    }
    if (props.has('airy')) {
      const pushed = struck.filter((s) => s.kind !== 'self').map((s) => this.push(s, 1 + Math.floor(power / 3))).filter(Boolean).length;
      return `You cast ${sp.name}: a gust tears across${pushed ? ', and throws back what it strikes' : ''}.`;
    }
    if (props.has('sonic')) return this.noiseAt(sp, at);
    return `You cast ${sp.name}; it takes, but nothing comes of it that you can see.`;
  }

  /** A sound made somewhere else (a thrown voice, a noise): those about turn to it, beasts start. */
  noiseAt(sp: SpellData, at: [number, number]): string {
    const g = this.g;
    this.s.people.hearPlayer(g, { x: at[0], y: at[1], z: g.z, loud: LOUD.shout, kind: 'shout', what: 'a voice from nowhere' });
    if (g.z === this.s.fauna.lv) this.s.fauna.startle(at[0], at[1], g);
    return `You cast ${sp.name}: a voice calls out from over there, where no one stands.`;
  }

  /** Puts out a camp's fire on or beside a tile; whether there was one. */
  douse(x: number, y: number): boolean {
    const g = this.g;
    const camp = g.camps.at(x, y);
    if (!camp?.fire.lit) return false;
    camp.fire.fuelH = 0;
    g.camps.setFire(g, camp, false);
    return true;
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

  /** Pushes a creature away from the wanderer so many tiles (stopped by what blocks the way); whether it moved. */
  push(s: Struck, n: number): boolean {
    const g = this.g;
    if (s.kind === 'self') return false;
    const [x0, y0] = posOf(s, g.px, g.py);
    const dx = Math.sign(x0 - g.px), dy = Math.sign(y0 - g.py);
    let x = x0, y = y0;
    for (let i = 0; i < n; i++) {
      const nx = x + dx, ny = y + dy;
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

  private shape(sp: SpellData, power: number, struck: Struck[], at: [number, number], props: Set<string>): string {
    const g = this.g;
    // Rising from the ground (Stage M5): over water, pits and what lies on the floor, for a time.
    if (props.has('forceful') && !props.has('solid') && struck.length === 1 && struck[0].kind === 'self') {
      const lasts = this.lasts(sp);
      this.state({ kind: 'levitate', until: lasts < 0 ? -1 : g.time + Math.max(30, Math.min(lasts, 600)), power, spell: sp.name });
      return `You cast ${sp.name}: your feet leave the ground, and you float a hand's breadth above it.`;
    }
    // Shaping the ground (Stage M5): rubble and stones cleared, or a pit dug in bare earth.
    if (props.has('solid') && !props.has('hot') && !props.has('airy') && !props.has('cold')) {
      const [x, y] = at, on = OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name ?? 'none';
      if (['rubble', 'stones', 'boulder', 'scree'].includes(on)) {
        g.map.setObjectAt(x, y, g.z, 0);
        g.refresh();
        return `You cast ${sp.name}: the ${on === 'boulder' ? 'boulder sinks' : `${on} sink`} into the ground, and the way is clear.`;
      }
      if ((on === 'none' || g.map.objectAt(x, y, g.z) === 0) && g.map.passableAt(x, y, g.z) && !this.foeAt(x, y)) {
        g.map.setObjectAt(x, y, g.z, objectId('pit_dug')!);
        g.refresh();
        return `You cast ${sp.name}: the earth draws back from the spot, leaving a pit.`;
      }
      return `You cast ${sp.name}, but the ground there will not be shaped.`;
    }
    if (props.has('spatial')) {
      const [x, y] = at;
      if (x === g.px && y === g.py) return `You cast ${sp.name}, and stay where you are.`;
      const rift = compoundOf(sp)?.id === 'rift' && cheb(x, y, g.px, g.py) <= 3;
      if (!g.map.passable(x, y) || this.foeAt(x, y) || (!g.isVisible(x, y) && !rift)) return `You cast ${sp.name}, but there is no room to step to there.`;
      const paces = Math.round(Math.hypot(x - g.px, y - g.py));
      g.px = x;
      g.py = y;
      g.refresh();
      return `You cast ${sp.name}: the world folds, and you step out ${paces} paces away.`;
    }
    if (props.has('hot') || props.has('liquid')) {
      if (props.has('liquid') && this.douse(at[0], at[1])) return `You cast ${sp.name}: the water rises and drowns the fire.`;
      if (props.has('hot') && this.douse(at[0], at[1])) return `You cast ${sp.name}: the flames bend away and die.`;
      if (props.has('hot') && this.kindle(at[0], at[1])) return `You cast ${sp.name}: the laid fire catches.`;
    }
    if (props.has('forceful') || props.has('airy')) {
      const others = struck.filter((s) => s.kind !== 'self');
      // On oneself, the forces have nothing to throw (Stage M9: the table's cell answers).
      if (!others.length) return `You cast ${sp.name}; it takes, but nothing comes of it that you can see.`;
      const moved = others.filter((s) => this.push(s, 1 + Math.floor(power / 3)));
      return moved.length ? `You cast ${sp.name}: ${moved.map((s) => this.nameOf(s)).join(' and ')} ${moved.length > 1 ? 'are' : 'is'} thrown back.` : `You cast ${sp.name}, but nothing moves.`;
    }
    return `You cast ${sp.name}; it takes, but nothing comes of it that you can see.`;
  }

  /** Lays a spell's work on the wanderer. */
  state(s: SpellState): void {
    this.magic()?.add({ ...s, props: s.props ?? this.castProps, since: this.g.time });
  }

  private protect(sp: SpellData, power: number, struck: Struck[], props: Set<string>): string {
    const now = this.g.time, lasts = this.lasts(sp);
    const until = lasts < 0 ? -1 : now + lasts;
    const wounds: WoundKind[] = [];
    if (props.has('hot')) wounds.push('burn');
    if (props.has('cold')) wounds.push('frostbite');
    if (props.has('corrosive') && !wounds.includes('burn')) wounds.push('burn');
    if (props.has('solid') || props.has('forceful')) wounds.push('bruise', 'crush', 'cut', 'stab');
    // Wards on others (Stage M5): a person bears them as the wanderer does; a beast's body (a servant's) holds a ward against wounds.
    const others = struck.filter((s) => s.kind !== 'self');
    if (others.length) {
      const told: string[] = [];
      for (const s of others) {
        if (s.kind === 'person') {
          const m = s.r.actor.get(Magic) ?? s.r.actor.add(new Magic(Magic.empty()));
          if (props.has('mental')) m.add({ kind: 'mindward', until, power, spell: sp.name });
          if (wounds.length) m.add({ kind: 'ward', until, power, spell: sp.name, wounds });
          if (props.has('living')) m.add({ kind: 'regen', until, power, spell: sp.name });
          this.s.people.opinions.add(s.r.p.id, s.r.p.name, 'laid a ward on them', 4, now, 14);
        } else if (s.kind === 'beast' && wounds.length) {
          const h = this.s.fauna.healthOf(s.a, now);
          h.wards = [...(h.wards ?? []).filter((w) => w.until < 0 || w.until > now), { wounds, power, until }];
        }
        told.push(this.nameOf(s));
      }
      if (!struck.some((s) => s.kind === 'self')) return `You cast ${sp.name}: a ward settles on ${told.join(' and ')}.`;
    }
    if (props.has('mental')) this.state({ kind: 'mindward', until, power, spell: sp.name });
    if (props.has('living')) this.state({ kind: 'regen', until, power, spell: sp.name });
    if (props.has('cold') || props.has('hot')) this.state({ kind: 'warm', until, power, spell: sp.name });
    if (wounds.length) this.state({ kind: 'ward', until, power, spell: sp.name, wounds });
    if (!wounds.length && !props.has('mental') && !props.has('living')) return `You cast ${sp.name}; a ward settles on you, but against nothing the world yet throws.`;
    return `You cast ${sp.name}: a ward settles on you${lasts < 0 ? ' while you hold it' : ''}.`;
  }

  private sense(sp: SpellData, power: number, struck: Struck[], at: [number, number], props: Set<string>): string {
    const g = this.g, r = 10 + power * 4;
    const dirWord = (x: number, y: number) => {
      const dx = x - g.px, dy = y - g.py;
      const ns = dy < -Math.abs(dx) / 2 ? 'north' : dy > Math.abs(dx) / 2 ? 'south' : '';
      const ew = dx > Math.abs(dy) / 2 ? 'east' : dx < -Math.abs(dy) / 2 ? 'west' : '';
      return `${ns}${ns && ew ? '-' : ''}${ew}` || 'here';
    };
    if (props.has('dead') && !props.has('living')) {
      const [x, y] = at;
      const dead = [...g.ground.at(x, y), ...g.ground.at(g.px, g.py)].find((i) => i.def === 'carcass' || i.def === 'corpse');
      if (!dead) return `You cast ${sp.name}, but there are no dead here to speak with.`;
      return `You cast ${sp.name}: ${itemName(dead, true)} stirs, and a thin voice tells of how it died${dead.name ? `: ${dead.name.replace(/^dead /, 'a ')} that met its end here` : ''}, then is still.`;
    }
    if (props.has('living') || props.has('hot')) {
      const seen: string[] = [];
      for (const a of this.s.fauna.all()) if (!a.health?.dead && cheb(a.x, a.y, g.px, g.py) <= r) seen.push(`${a.s.name} (${Math.round(Math.hypot(a.x - g.px, a.y - g.py) * 1.5)} m ${dirWord(a.x, a.y)})`);
      for (const p of this.s.people.all()) if (p.z === g.z && cheb(p.x, p.y, g.px, g.py) <= r) seen.push(`a person (${Math.round(Math.hypot(p.x - g.px, p.y - g.py) * 1.5)} m ${dirWord(p.x, p.y)})`);
      return seen.length ? `You cast ${sp.name}, and feel the life about you: ${seen.slice(0, 8).join(', ')}${seen.length > 8 ? `, and ${seen.length - 8} more` : ''}.` : `You cast ${sp.name}, and feel no life near but your own.`;
    }
    if (props.has('solid') || props.has('spatial')) {
      const n = this.s.hidden.reveal(2 + Math.floor(power / 2));
      return n ? `You cast ${sp.name}, and what was hidden shows itself to you.` : `You cast ${sp.name}, and sense nothing hidden near.`;
    }
    if (props.has('spiritual')) {
      const m = this.magic(), now = g.time;
      const mine = m?.active(now).map((s) => s.spell) ?? [];
      let others = 0;
      for (const a of this.s.fauna.all()) if (a.spell && a.spell.until > now) others++;
      for (const p of this.s.people.all()) if (spellbound(p, now)) others++;
      const curse = this.s.curses.noForage?.(g.px, g.py) ?? null;
      // Spells set about (game/placed.ts), and the curses on the wanderer and their things (game/cursing.ts).
      const placed = this.s.placed.reveal(4 + power * 2);
      const cursed = this.s.cursing.onWanderer().map((x) => `${x.item ? `on your ${itemName(x.item)}` : 'on you'}, ${Cursing.words(x.c)}`);
      const bits = [...(placed ? [`${placed} spell${placed > 1 ? 's' : ''} set about, now marked`] : []), ...cursed.map((c) => `a curse ${c}`), ...(mine.length ? [`on you: ${mine.join(', ')}`] : []), ...(others ? [`${others} spell${others > 1 ? 's' : ''} on those about`] : []), ...(this.made.length ? [`${this.made.length} thing${this.made.length > 1 ? 's' : ''} made by magic near`] : []), ...(curse ? ['a curse on this land'] : [])];
      return bits.length ? `You cast ${sp.name}, and sense magic: ${bits.join('; ')}.` : `You cast ${sp.name}, and sense no magic at work.`;
    }
    if (props.has('airy')) {
      this.s.readSky();
      return `You cast ${sp.name}, and the winds tell you what is coming.`;
    }
    if (props.has('dark') || props.has('bright')) {
      const lasts = this.lasts(sp, 600);
      this.state({ kind: 'darksight', until: lasts < 0 ? -1 : g.time + lasts, power, spell: sp.name });
      return `You cast ${sp.name}: the dark opens to your eyes.`;
    }
    if (props.has('mental')) {
      const s = struck.find((x) => x.kind === 'person');
      if (s && s.kind === 'person') return `You cast ${sp.name}, and touch ${callName(s.r, this.s.people.opinions)}'s thoughts: they are ${opinionWords(this.s.people.opinions.of(s.r.p.id, g.time))}.`;
    }
    if (props.has('temporal')) {
      const tr = g.tracksText(g.px, g.py, g.z);
      return tr ? `You cast ${sp.name}, and glimpse who passed here: ${tr}` : `You cast ${sp.name}, and glimpse the place a little while ago: no one passed.`;
    }
    return `You cast ${sp.name}; it takes, but shows you nothing.`;
  }

  private alter(sp: SpellData, power: number, struck: Struck[], at: [number, number], props: Set<string>, tiles: [number, number][] = []): string {
    const g = this.g, now = g.time, lasts = this.lasts(sp);
    const until = lasts < 0 ? -1 : now + lasts;
    const self = struck.some((s) => s.kind === 'self');
    const others = struck.filter((s) => s.kind !== 'self');
    if (props.has('living')) return this.heal(sp, power, struck.length ? struck : [{ kind: 'self' }]);
    // Falling slowly (Stage M5): the wind holds the caster up.
    if (props.has('airy') && self && !props.has('liquid') && !props.has('solid')) {
      this.state({ kind: 'featherfall', until: lasts < 0 ? -1 : now + Math.max(60, lasts), power, spell: sp.name });
      return `You cast ${sp.name}: you feel light, as if the air would catch you if you fell.`;
    }
    // Stone to mud (Stage M5): stone and earth underfoot soften to mud for a time, and those in it are held.
    if (props.has('solid') && !props.has('cold') && !props.has('hot') && !props.has('airy')) {
      const mud = GROUND_TILES.findIndex((t) => t.name === 'mud');
      let n = 0;
      for (const [x, y] of tiles.length ? tiles : [at]) {
        const gr = GROUND_TILES[g.map.ground(x, y)]?.name ?? '';
        if (g.z !== null || !/rock|gravel|scree|cobbles|flagstones|dirt|dry_earth|road|track|path|yard|sandstone/.test(gr)) continue;
        const was = g.map.setGroundAt(x, y, mud);
        if (was < 0) continue;
        this.softened.push({ x, y, was, until: now + Math.max(300, lasts < 0 ? 600 : lasts) });
        n++;
      }
      for (const s of others) {
        if (s.kind === 'beast') s.a.spell = { kind: 'slowed', until: now + 60 };
        else if (s.kind === 'person' && !s.r.fight) s.r.spellbound = { kind: 'held', until: now + 8 };
      }
      g.refresh();
      return n ? `You cast ${sp.name}: the ground softens to sucking mud${others.length ? `, and ${others.map((s) => this.nameOf(s)).join(' and ')} ${others.length > 1 ? 'are' : 'is'} caught in it` : ''}.` : `You cast ${sp.name}, but there is no stone or hard earth there to soften.`;
    }
    if (props.has('mental')) {
      if (!others.length) return `You cast ${sp.name}, but there is no mind there to touch.`;
      const told: string[] = [];
      for (const s of others) {
        if (this.resists(s, power)) {
          told.push(`${this.nameOf(s)} shakes it off`);
          if (s.kind === 'person') this.aftermath(s, true);
          continue;
        }
        const end = now + Math.max(60, lasts < 0 ? 600 : lasts);
        if (s.kind === 'beast') {
          s.a.spell = { kind: 'asleep', until: end };
          s.a.fight = null;
          s.a.state = 'sleep';
        } else if (s.kind === 'person') {
          s.r.spellbound = { kind: 'asleep', until: end };
          s.r.fight = null;
          this.aftermath(s, false);
          this.s.justice.struckPerson(s.r);
        }
        told.push(`${this.nameOf(s)} sinks into sleep`);
      }
      return `You cast ${sp.name}: ${told.join('; ')}.`;
    }
    if ((props.has('bright') || props.has('dark')) && self) {
      this.state({ kind: 'unseen', until, power, spell: sp.name });
      return `You cast ${sp.name}: the light slides off you, and you are hard to see.`;
    }
    if (props.has('sonic')) {
      if (self) {
        this.state({ kind: 'silence', until, power, spell: sp.name });
        return `You cast ${sp.name}: a hush falls about you, and your steps make no sound.`;
      }
      return this.noiseAt(sp, at);
    }
    if (props.has('temporal')) {
      if (self) {
        this.state({ kind: 'haste', until, power, spell: sp.name });
        return `You cast ${sp.name}: the world slows about you, and you move through it quickly.`;
      }
      const told: string[] = [];
      for (const s of others) {
        const end = now + Math.max(60, lasts < 0 ? 300 : lasts);
        if (s.kind === 'beast') s.a.spell = { kind: 'slowed', until: end };
        else if (s.kind === 'person') {
          s.r.spellbound = { kind: 'held', until: now + Math.round((end - now) / 3) };
          this.aftermath(s, true);
        }
        told.push(`${this.nameOf(s)} slows as if wading through honey`);
      }
      return told.length ? `You cast ${sp.name}: ${told.join('; ')}.` : `You cast ${sp.name}, but there is nothing there to slow.`;
    }
    if ((props.has('hot') || props.has('cold')) && self) {
      this.state({ kind: 'warm', until, power, spell: sp.name });
      return `You cast ${sp.name}: a warmth spreads through you, and the weather troubles you less.`;
    }
    if (props.has('bright') || props.has('dark')) return `You cast ${sp.name}; the light about it shivers, but no more comes of it yet.`;
    return `You cast ${sp.name}; it takes, but nothing comes of it that you can see.`;
  }

  private bind(sp: SpellData, power: number, struck: Struck[], props: Set<string>): string {
    const g = this.g, now = g.time, lasts = this.lasts(sp);
    const others = struck.filter((s) => s.kind !== 'self');
    if (!others.length) return `You cast ${sp.name}, but there is nothing there to bind.`;
    const end = now + Math.max(30, lasts < 0 ? 120 : lasts);
    const told: string[] = [];
    for (const s of others) {
      if (this.resists(s, power)) {
        told.push(`${this.nameOf(s)} breaks free of it`);
        if (s.kind === 'person') this.aftermath(s, true);
        continue;
      }
      if (props.has('living') && props.has('mental')) {
        if (s.kind === 'beast') s.a.spell = { kind: 'calmed', until: end };
        else if (s.kind === 'person') s.r.fight = null;
        told.push(`${this.nameOf(s)} grows calm`);
      } else if (props.has('forceful')) {
        if (s.kind === 'beast') s.a.spell = { kind: 'held', until: end };
        else if (s.kind === 'person') {
          s.r.spellbound = { kind: 'held', until: end };
          this.aftermath(s, true);
        }
        told.push(`${this.nameOf(s)} is held fast`);
      } else if (props.has('mental')) {
        if (s.kind === 'beast') this.s.fauna.scare(s.a, g);
        else if (s.kind === 'person') {
          this.s.strife.flee(s.r, g);
          this.s.justice.struckPerson(s.r);
        }
        told.push(`${this.nameOf(s)} is seized with terror and runs`);
      } else told.push(`${this.nameOf(s)} is touched by it, but no more`);
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  private unbind(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], props: Set<string>): string {
    const g = this.g, now = g.time;
    if (props.has('living')) return this.cleanse(sp, power, struck.length ? struck : [{ kind: 'self' }]);
    if (props.has('liquid') && !props.has('spiritual') && !props.has('corrosive')) {
      let n = 0;
      for (const it of this.inv?.d.items ?? []) if (it.foul) {
        it.foul = undefined;
        n++;
      }
      return n ? `You cast ${sp.name}: the water you carry runs clear and sweet.` : `You cast ${sp.name}, but the water you carry is clean already.`;
    }
    // A counterspell held ready (Stage M5): Unbind of the Spirit on oneself, lasting a while.
    if (props.has('spiritual') && sp.duration !== 'instant' && struck.length === 1 && struck[0].kind === 'self') {
      const lasts = this.lasts(sp);
      this.state({ kind: 'counter', until: lasts < 0 ? -1 : now + lasts, power, spell: sp.name });
      return `You cast ${sp.name}, and hold it ready to unmake the next spell cast at you${lasts < 0 ? ' while you keep your mind on it' : ''}.`;
    }
    if (props.has('spiritual')) {
      let n = 0;
      for (const s of struck) {
        if (s.kind === 'self') {
          n += this.magic()?.end() ?? 0;
          // A beast's form (Stage M8) comes undone too.
          const back = this.s.shapes.revert('dispel');
          if (back) n++;
          // A face of one's own making (Stage M6) comes undone too.
          if (this.s.outfits.glamour) {
            this.s.outfits.glamour = null;
            n++;
          }
        }
        else if (s.kind === 'beast' && s.a.spell && s.a.spell.until > now) {
          s.a.spell = undefined;
          n++;
        } else if (s.kind === 'person' && spellbound(s.r, now)) {
          s.r.spellbound = undefined;
          n++;
        }
      }
      const at = new Set(tiles.map(([x, y]) => `${x},${y}`));
      for (const m of [...this.made]) if (at.has(`${m.x},${m.y}`)) {
        this.unmake(m);
        n++;
      }
      // Spells set on those tiles (game/placed.ts).
      n += this.s.placed.dispel(tiles);
      return n ? `You cast ${sp.name}: the magic there comes apart.` : `You cast ${sp.name}, but there is no magic there to undo.`;
    }
    if (props.has('accursed')) {
      const t = this.s.cursing.lift(power, struck, tiles.length ? tiles : [[g.px, g.py]]);
      return t ? `You cast ${sp.name}: ${t}` : `You cast ${sp.name}, but there is no curse there to lift.`;
    }
    return `You cast ${sp.name}; it takes, but there is nothing of that kind there to undo.`;
  }

  /** Healing by magic (Restoration): wounds closed by the power, bleeding stopped, infection eased. */
  heal(sp: SpellData, power: number, struck: Struck[]): string {
    const told: string[] = [];
    for (const s of struck) {
      const h = this.healthOf(s);
      if (!h) continue;
      let left = power * 4;
      const wounds = [...h.d.wounds].sort((a, b) => b.sev - a.sev);
      for (const w of wounds) {
        if (left <= 0) break;
        const take = Math.min(w.sev, left);
        w.sev -= take;
        left -= take;
        w.bandaged = 1;
        if (w.infection) w.infection = Math.max(0, w.infection - power * 0.1);
      }
      h.d.wounds = h.d.wounds.filter((w) => w.sev > 0.2 || w.ruin);
      told.push(wounds.length ? `${s.kind === 'self' ? 'your' : `${this.nameOf(s)}'s`} wounds close${left > 0 ? '' : ' a little'}` : `${this.nameOf(s)} ${s.kind === 'self' ? 'have' : 'has'} no wounds to close`);
      if (s.kind === 'self') this.s.player?.changed();
    }
    return `You cast ${sp.name}: ${told.join('; ') || 'there is no one there to heal'}.`;
  }

  /** Cleansing by magic (Restoration): an illness beaten back, venom drawn, a wound's infection cleaned. */
  cleanse(sp: SpellData, power: number, struck: Struck[]): string {
    const told: string[] = [];
    for (const s of struck) {
      const actor = s.kind === 'self' ? this.s.player : s.kind === 'person' ? s.r.actor : null;
      const h = this.healthOf(s);
      let n = 0;
      const ill = actor?.get(Illness);
      for (const c of ill?.d.cases ?? []) {
        c.immunity = Math.min(1, (c.immunity ?? 0) + power * 0.12);
        n++;
      }
      if (h) {
        if (h.d.cond.venom) {
          h.d.cond.venom = Math.max(0, h.d.cond.venom - power * 0.12);
          h.d.venomLeft = Math.max(0, (h.d.venomLeft ?? 0) - power * 2);
          n++;
        }
        for (const w of h.d.wounds) if (w.infection) {
          w.infection = Math.max(0, w.infection - power * 0.15);
          n++;
        }
      }
      told.push(n ? `${s.kind === 'self' ? 'you feel' : `${this.nameOf(s)} looks`} cleaner of what ailed ${s.kind === 'self' ? 'you' : 'them'}` : `${this.nameOf(s)} ${s.kind === 'self' ? 'have' : 'has'} nothing to be cleansed of`);
      actor?.changed();
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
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
    for (const x of [...this.made]) if (x.until <= now) this.unmake(x);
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
    return st ? 3 + Math.round(st.power / 2) : 0;
  }

  /** How far the wanderer sees in the dark by magic (tiles), if at all. */
  darkSight(): number {
    const st = this.s.player?.get(Magic)?.has('darksight', this.g.time);
    // A beast's form that sees in the dark (game/shapes.ts).
    return Math.max(st ? 4 + st.power : 0, this.s.shapes.darkSight());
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
    return st ? 30 + st.power * 3 : 0;
  }

  /** How hard the wanderer is to see (a share of how far others see them; 1 plainly seen). */
  veil(): number {
    const st = this.s.player?.get(Magic)?.has('unseen', this.g.time);
    return st ? Math.max(0.15, 0.5 - st.power * 0.04) : 1;
  }

  /**
   * A hostile mage's spell cast at the wanderer (game/cursing.ts): answered by a counterspell held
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
      const text = this.apply(sp, power, [{ kind: 'self' }], [[g.px, g.py]], [g.px, g.py], 'success');
      return `${cap(by)} casts ${sp.name} at you; your counterspell catches at it and fails. ${text.replace(/^You cast [^:]+: ?/, '')}`;
    }
    const text = this.apply(sp, power, [{ kind: 'self' }], [[g.px, g.py]], [g.px, g.py], 'success');
    g.effect({ kind: 'flash', x: g.px, y: g.py, color: 0xb0a0ff });
    return `${cap(by)} casts ${sp.name} at you! ${cap(text.replace(/^You cast [^:]+: ?/, ''))}`;
  }

  /** Whether the wanderer's mind is warded (against fear and command). */
  mindWarded(): boolean {
    return !!this.s.player?.get(Magic)?.has('mindward', this.g.time);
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
    const held = this.cond.export(), fx = this.fx.export();
    return { ...(this.made.length ? { made: this.made.map((m) => ({ ...m })) } : {}), ...(held.length ? { held } : {}), ...(Object.keys(fx).length ? { fx } : {}) };
  }

  import(d: MagicSaveData | undefined): void {
    this.made = (d?.made ?? []).map((m) => ({ ...m }));
    this.cond.import(d?.held);
    this.fx.import(d?.fx);
  }

  /** The caster's name, for tests and the telling. */
  casterName(): string {
    return this.s.player?.get(Identity)?.name ?? 'you';
  }
}

/** Whether two struck are the same creature. */
function same(a: Struck, b: Struck): boolean {
  if (a.kind === 'self' || b.kind === 'self') return a.kind === b.kind;
  if (a.kind === 'beast' && b.kind === 'beast') return a.a === b.a;
  if (a.kind === 'person' && b.kind === 'person') return a.r === b.r;
  return false;
}

/** Where a struck creature stands. */
function posOf(s: Struck, px: number, py: number): [number, number] {
  return s.kind === 'self' ? [px, py] : s.kind === 'beast' ? [s.a.x, s.a.y] : [s.r.x, s.r.y];
}

