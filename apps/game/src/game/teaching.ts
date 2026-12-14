/**
 * Teachers of magic and of the crafts' taught recipes, treatises and found spells (docs/design/
 * magic.md, Stage M2; the rules: rules/teaching.ts):
 *
 * - **Teachers of magic:** a mages' guild or a tower that is a college teaches as a college (six to
 *   eight schools, to its members, each part from the rank that opens it); another mages' tower has a
 *   single master (two to four schools, to a pupil they accept: twice a guild's fee and a word of
 *   persuasion, once a day); a true witch (one hut in five) teaches the four old schools to one who
 *   brings a gift: a pouch of reagents, three handfuls of plants whose magic they know (an
 *   element's affinity of strength 2 or more: docs/design/alchemy.md, Stage A4a), or three of herbs.
 * - **The parts:** learnt from a teacher in their hours (rules/teaching.ts, `partHours`), paid
 *   for at the start and kept if the lesson is broken off. A college's members pay half.
 * - **Spell lessons** (the spell skills) are given only to one who may begin magic and is taken on
 *   at such a place.
 * - **Taught recipes:** a place that teaches a craft teaches its recipes of level 20 and above, in
 *   half their level in hours, to one skilled enough to make them.
 * - **Treatises:** a college sells its members a treatise on a part (about 40 copper for each hour
 *   it takes to learn); studied in the same time by one who reads.
 * - **Found spells:** a spell book found is filled when first opened (game/magic.ts); a spell in it
 *   whose parts are not known is decoded day by day, in twice their hours, with a roll of the mind
 *   each day; a day that goes wrong may loose a little of the spell on the reader.
 *
 * Proposed numbers, to tune in play.
 */
import { CULTURES } from '@worldforge/core/names/cultures';
import { DECODE_READING } from '../rules/sigils';
import { check } from '../actors/checks';
import { Alchemy, Learnt, Magic, Skills, Traits, moneyText, type SpellData } from '../actors/components';
import { lessonPrice, taughtAt, teacherLevel } from '../actors/learning';
import { makeItem, type Item } from '../actors/items/item';
import { RECIPES } from '../rules/crafting';
import { affinityOf, ELEMENTS, ingredientOfItem, SCHOOLS } from '../rules/magic';
import { usePortion } from '../rules/tasks';
import {
  COLLEGE_RANKS, isTaught, partHours, partName, partsOf, rankFor, recipeHours, schoolsTaught, trueWitch, whyNotBegin, type MagicTeacher, type PartKind,
} from '../rules/teaching';
import type { SiteInfo, SitePlace } from '../worker/protocol';
import { FieldWork } from './fieldwork';
import { cap } from '../util';

/** A thing a place teaches besides the skills: a part of magic, a taught recipe, a treatise for sale. */
export interface Teachable {
  key: string;
  kind: 'part' | 'recipe' | 'treatise';
  label: string;
  hours: number;
  price: number;
  why: string | null;
}

/** A tower master's fee to take a pupil (copper), and how hard they are to persuade. */
const TOWER_FEE = 100, TOWER_DC = 30;
/** Copper for each hour a treatise takes to learn. */
const TREATISE_RATE = 40;
/** A day's decoding (seconds), and the chance a day gone wrong looses the spell a little. */
const DECODE_DAY = 8 * 3600, DECODE_MISHAP = 0.25;

export class Teaching extends FieldWork {
  // ---- Teachers -------------------------------------------------------------------------------

  /** The kind of teacher of magic at a place (null: none). */
  teacherAt(p: SitePlace): MagicTeacher | null {
    if (p.role === 'guild:mages' || (p.role === 'magetower' && p.college)) return 'college';
    if (p.role === 'magetower') return 'tower';
    if (p.role === 'witch' && trueWitch(p.id)) return 'witch';
    return null;
  }

  /** A college's faction id (game/factions.ts). */
  static collegeId(p: SitePlace): string {
    return `college:${p.id}`;
  }

  private get learnt(): Learnt | undefined {
    const a = this.s.player;
    return a ? a.get(Learnt) ?? a.add(new Learnt(Learnt.empty())) : undefined;
  }

  /** The wanderer's rank at a college (0 apprentice to 3 warden): its book's, or what their spellcraft shows. */
  collegeRank(p: SitePlace): number {
    const sk = this.s.player?.get(Skills);
    const best = Math.max(0, ...SCHOOLS.map((sc) => sk?.level(`spell.${sc.id}`) ?? 0));
    return Math.min(COLLEGE_RANKS.length - 1, Math.max(this.s.factions.book.rank(Teaching.collegeId(p)), Math.floor(best / 20)));
  }

  /** Whether the wanderer is taken on as a pupil at a place. */
  accepted(p: SitePlace): boolean {
    const t = this.teacherAt(p);
    if (t === 'college') return this.s.factions.book.isMember(Teaching.collegeId(p));
    return !!t && !!this.learnt?.isAccepted(p.id);
  }

  /** Why the wanderer is not taught magic at a place (null: they are). */
  whyNotTaught(p: SitePlace): string | null {
    const a = this.s.player, t = this.teacherAt(p);
    if (!a || !t) return 'No one here teaches magic.';
    const why = whyNotBegin(a);
    if (why) return why;
    if (this.accepted(p)) return null;
    if (t === 'college') return 'The college teaches only its members (ask to join it here).';
    if (t === 'tower') return 'The master of the tower has not taken you as a pupil.';
    return 'The witch has not taken you as a pupil.';
  }

  /** What can be done to be taken on (a tower's master, a true witch): the label, and why not. */
  askOption(p: SitePlace): { label: string; why: string | null } | null {
    const t = this.teacherAt(p), a = this.s.player;
    if (!a || (t !== 'tower' && t !== 'witch') || this.accepted(p)) return null;
    const why = whyNotBegin(a);
    if (t === 'tower') {
      const tried = this.learnt?.done(`ask:${p.id}`) ?? -1;
      const today = Math.floor(this.g.time / 86400);
      return {
        label: `Ask the master to take you as a pupil (${moneyText(TOWER_FEE)})`,
        why: why ?? (tried === today + 1 ? 'The master will not hear you again today.' : (this.inv?.money() ?? 0) < TOWER_FEE ? `The master asks ${moneyText(TOWER_FEE)}.` : null),
      };
    }
    const gift = this.count('reagents') + this.count('herbs') + this.magicHerbs().reduce((n, i) => n + i.qty, 0);
    return { label: 'Offer the witch a gift of herbs or reagents', why: why ?? (gift ? null : 'You have no herbs or reagents to give.') };
  }

  /** The plants carried whose magic the wanderer knows: an element's affinity in them, of strength 2 or more (a witch's gift). */
  private magicHerbs(): Item[] {
    const m = this.s.player?.get(Alchemy), aff = new Set(ELEMENTS.flatMap((e) => affinityOf(e.id)));
    return (this.inv?.d.items ?? []).filter((i) => {
      const ing = ingredientOfItem(i);
      return ing?.kind === 'plant' && ing.effects.some((e) => e.str >= 2 && aff.has(e.id) && !!m?.knownOf(ing.id).includes(e.id));
    });
  }

  /** Asks to be taken on as a pupil (a tower's master: the fee and a word of persuasion; a witch: a gift). */
  ask(p: SitePlace): string {
    const o = this.askOption(p), a = this.s.player, L = this.learnt;
    if (!o || !a || !L) return '';
    if (o.why) return o.why;
    if (this.teacherAt(p) === 'witch') {
      const magic = this.magicHerbs();
      if (this.count('reagents')) this.use('reagents', 1);
      else if (magic.reduce((n, i) => n + i.qty, 0) >= 3 || !this.count('herbs')) {
        for (let k = 0; k < 3; k++) {
          const it = magic.find((i) => i.qty > 0 && this.inv?.get(i.uid));
          if (it && this.inv) usePortion(this.inv, it);
        }
      } else this.use('herbs', Math.min(3, this.count('herbs')));
      L.accept(p.id);
      return 'The witch weighs your gift in a bony hand, sniffs it, and nods. "Come in, then, and mind the cat."';
    }
    // Once a day; the day is kept as one more than its number, so day 0 is not taken for never.
    L.d.progress[`ask:${p.id}`] = Math.floor(this.g.time / 86400) + 1;
    const r = check(a, 'persuasion', { difficulty: TOWER_DC, now: this.g.time });
    if (!r.ok) return 'The master hears you out, and shakes their head. "Not yet. Come back another day."';
    this.inv?.pay(TOWER_FEE);
    L.accept(p.id);
    a.changed();
    return `The master takes your ${moneyText(TOWER_FEE)} and writes your name in a narrow book. "Very well. We begin at once."`;
  }

  /** The spell skills taught at a place (the schools its teachers know); none where no one teaches magic. */
  spellSkillsAt(p: SitePlace): string[] | null {
    const t = this.teacherAt(p);
    return t ? schoolsTaught(t, p.id).map((id) => `spell.${id}`) : null;
  }

  // ---- What a place teaches -------------------------------------------------------------------

  /** The parts of magic, the taught recipes and the treatises a place offers, with why not. */
  teachables(p: SitePlace, site: SiteInfo): Teachable[] {
    const out: Teachable[] = [];
    const a = this.s.player, m = a?.get(Magic), t = this.teacherAt(p);
    if (a && t) {
      const why = this.whyNotTaught(p), rank = t === 'college' ? this.collegeRank(p) : COLLEGE_RANKS.length - 1;
      const parts = partsOf(schoolsTaught(t, p.id));
      const rate = this.fee(lessonPrice(teacherLevel(site.tier, p.id, 'magic') + 10, true) * (t === 'witch' ? 0.6 : t === 'college' && !why ? 0.5 : 1));
      for (const kind of ['elements', 'effects', 'emits', 'focuses'] as const) {
        for (const id of parts[kind]) {
          if (m?.knows(kind, id)) continue;
          const hours = partHours(kind, id), need = rankFor(kind, id);
          const gate = t === 'college' && need > rank ? `The college teaches it to its ${COLLEGE_RANKS[need]}s and above.` : null;
          const price = rate * hours;
          const left = this.leftOf(`lesson:${kind}:${id}`, hours);
          out.push({ key: `part:${kind}:${id}`, kind: 'part', label: cap(partName(kind, id)), hours, price, why: why ?? gate ?? (left === hours && (this.inv?.money() ?? 0) < price ? `It costs ${moneyText(price)}.` : null) });
          if (t === 'college' && !why && !gate && this.s.factions.book.isMember(Teaching.collegeId(p))) {
            const tp = this.fee(TREATISE_RATE * hours);
            out.push({ key: `treatise:${kind}:${id}`, kind: 'treatise', label: `A treatise on ${partName(kind, id)}`, hours, price: tp, why: (this.inv?.money() ?? 0) < tp ? `It costs ${moneyText(tp)}.` : null });
          }
        }
      }
    }
    // The crafts' taught recipes, where their craft is taught.
    const skills = new Set(taughtAt(p.kind, p.role));
    if (a) {
      const sk = a.get(Skills), L = this.learnt;
      for (const r of RECIPES) {
        if (!isTaught(r) || !skills.has(r.skill) || L?.knowsRecipe(r.id)) continue;
        const hours = recipeHours(r), price = this.fee(lessonPrice(teacherLevel(site.tier, p.id, r.skill), true) * hours);
        const lv = sk?.effective(r.skill) ?? 0;
        const left = this.leftOf(`lesson:recipe:${r.id}`, hours);
        const why = lv < (r.level ?? 0) ? `You must know the craft better first (level ${r.level}).` : left === hours && (this.inv?.money() ?? 0) < price ? `It costs ${moneyText(price)}.` : null;
        out.push({ key: `recipe:${r.id}`, kind: 'recipe', label: `How to ${r.name.toLowerCase()}`, hours, price, why });
      }
    }
    return out;
  }

  /** Hours left of a lesson begun (all of them, if it was not). */
  private leftOf(key: string, hours: number): number {
    const done = this.s.field.progress.get(key) ?? 0;
    return Math.max(0, hours - done / 3600);
  }

  /** A fee by the wanderer's name here (game/reputation.ts). */
  private fee(base: number): number {
    return Math.max(1, Math.round(base * this.s.reputation.buyFactor()));
  }

  /**
   * Takes a lesson in a part or a recipe (paid at the start; a lesson broken off is gone on with,
   * unpaid), or buys a treatise. In a place's window, `advance` passes the hours at once (as the
   * skills' lessons do). Returns whether it was learnt.
   */
  async teach(p: SitePlace, site: SiteInfo, key: string, advance?: (seconds: number) => void): Promise<boolean> {
    const c = this.teachables(p, site).find((x) => x.key === key), a = this.s.player;
    if (!c || !a) return false;
    if (c.why) return void this.s.say(c.why), false;
    if (c.kind === 'treatise') return this.buyTreatise(c);
    const lessonKey = `lesson:${key.slice(key.indexOf(':') + 1)}`;
    if (this.leftOf(lessonKey, c.hours) === c.hours && !this.inv?.pay(c.price)) return void this.s.say(`It costs ${moneyText(c.price)}.`), false;
    if (advance) {
      advance(this.leftOf(lessonKey, c.hours) * 3600);
      this.s.field.progress.delete(lessonKey);
    } else if (!(await this.spend(c.hours * 3600, `Learning ${c.label.charAt(0).toLowerCase()}${c.label.slice(1)}`, lessonKey))) return false;
    if (c.kind === 'part') {
      const [, kind, id] = key.split(':') as [string, PartKind, string];
      (a.get(Magic) ?? this.s.magic.ensure())?.learn(kind, id);
      this.s.say(`You learn ${partName(kind, id)}.`);
      this.s.reputation.deed('mage', 1, 1);
    } else {
      const id = key.slice('recipe:'.length);
      this.learnt?.learnRecipe(id);
      this.s.say(`You learn ${c.label.charAt(0).toLowerCase()}${c.label.slice(1)}.`);
    }
    a.changed();
    return true;
  }

  /** Buys a treatise on a part. */
  private buyTreatise(c: Teachable): boolean {
    const [, kind, id] = c.key.split(':') as [string, PartKind, string];
    if (!this.inv?.pay(c.price)) return void this.s.say(`It costs ${moneyText(c.price)}.`), false;
    const it = makeItem('treatise', { name: `treatise on ${partName(kind, id)}` });
    it.part = { kind, id };
    this.stow([it]);
    this.s.say(`You buy ${c.label.charAt(0).toLowerCase()}${c.label.slice(1)}.`);
    return true;
  }

  // ---- Treatises ------------------------------------------------------------------------------

  /** Why a treatise cannot be studied now (null: it can). */
  whyNotStudy(it: Item): string | null {
    const a = this.s.player;
    if (!a || !it.part) return 'It teaches nothing.';
    if (!a.get(Skills)?.literate()) return 'You cannot read.';
    if (a.get(Magic)?.knows(it.part.kind, it.part.id)) return 'You know all it teaches.';
    return whyNotBegin(a);
  }

  /** Studies a treatise through (its part's hours; broken off, gone on with later). */
  async studyTreatise(it: Item): Promise<boolean> {
    const a = this.s.player, why = this.whyNotStudy(it);
    if (!a || why || !it.part) return void this.s.say(why ?? ''), false;
    const { kind, id } = it.part;
    if (!(await this.spend(partHours(kind, id) * 3600, `Studying the treatise on ${partName(kind, id)}`, `treatise:${kind}:${id}`))) return false;
    (a.get(Magic) ?? this.s.magic.ensure())?.learn(kind, id);
    this.s.say(`You master the treatise: you know ${partName(kind, id)}.`);
    a.changed();
    return true;
  }

  // ---- Decoding a found spell -----------------------------------------------------------------

  /** The parts of a spell the wanderer does not know. */
  unknownParts(sp: SpellData): { kind: PartKind; id: string }[] {
    const m = this.s.player?.get(Magic), out: { kind: PartKind; id: string }[] = [];
    for (const e of sp.elements) if (!m?.knows('elements', e)) out.push({ kind: 'elements', id: e });
    if (!m?.knows('effects', sp.effect)) out.push({ kind: 'effects', id: sp.effect });
    if (!m?.knows('emits', sp.emit)) out.push({ kind: 'emits', id: sp.emit });
    if (sp.focus && !m?.knows('focuses', sp.focus)) out.push({ kind: 'focuses', id: sp.focus });
    return out;
  }

  /** Hours to decode a spell's unknown parts (twice a teacher's), and the hours done. */
  decodeHours(sp: SpellData): { total: number; done: number } {
    const total = this.unknownParts(sp).reduce((n, x) => n + partHours(x.kind, x.id) * 2, 0);
    return { total, done: (this.learnt?.done(`decode:${sp.name}`) ?? 0) / 3600 };
  }

  /** Why a spell cannot be decoded (null: it can). */
  whyNotDecode(sp: SpellData): string | null {
    const a = this.s.player;
    if (!a) return 'There is no one to read it.';
    if (!this.unknownParts(sp).length) return 'You know all its parts.';
    if (!a.get(Skills)?.literate()) return 'You cannot read.';
    // Written in another people's script (Stage M7): it must be read.
    const book = this.inv?.d.items.find((i) => i.def === 'spell_book' && i.spells?.some((x) => x.name === sp.name));
    if (book?.script !== undefined) {
      const read = a.get(Skills)?.d.languages[String(book.script)]?.read ?? 0;
      if (read < DECODE_READING) return `It is written in ${CULTURES[book.script]?.name ?? 'a strange'} script, which you do not read well enough (Reading ${DECODE_READING}; you have ${Math.floor(read)}).`;
    }
    return whyNotBegin(a);
  }

  /** The chance a day's decoding goes well (in a hundred): the mind, and the best spellcraft. */
  decodeChance(): number {
    const a = this.s.player, int = a?.get(Traits)?.get('intelligence') ?? 10, sk = a?.get(Skills);
    const best = Math.max(0, ...SCHOOLS.map((sc) => sk?.level(`spell.${sc.id}`) ?? 0));
    return Math.max(5, Math.min(95, Math.round(40 + (int - 10) * 5 + best / 2)));
  }

  /**
   * A day at a found spell (eight hours, or what is left): the mind rolled at the end; a good day
   * counts, a bad one does not and may loose a little of the spell on the reader. When the hours are
   * done, its parts are known. Returns whether the spell was decoded.
   */
  async decodeDay(sp: SpellData): Promise<boolean> {
    const a = this.s.player, why = this.whyNotDecode(sp), L = this.learnt;
    if (!a || !L || why) return void this.s.say(why ?? ''), false;
    const { total, done } = this.decodeHours(sp);
    const today = Math.min(DECODE_DAY, Math.max(600, (total - done) * 3600));
    if (!(await this.spend(today, `Decoding ${sp.name}`, `decodeday:${sp.name}`))) return false;
    const roll = a.need(Skills).d100();
    if (roll > this.decodeChance()) {
      let text = `You pore over ${sp.name} until the letters swim, but make nothing of it today.`;
      if (this.g.dice.random() < DECODE_MISHAP) text += ` ${this.s.magic.loose(sp)}`;
      this.s.say(text);
      return false;
    }
    const now = L.study(`decode:${sp.name}`, today);
    if (now < total * 3600 - 1) {
      this.s.say(`You make sense of more of ${sp.name} (${Math.round((now / 3600 / total) * 100)} in a hundred).`);
      return false;
    }
    const m = a.get(Magic) ?? this.s.magic.ensure();
    const parts = this.unknownParts(sp);
    for (const x of parts) m?.learn(x.kind, x.id);
    L.clear(`decode:${sp.name}`);
    this.s.say(`At last ${sp.name} gives up its secrets: you know ${parts.map((x) => partName(x.kind, x.id)).join(', ')}.`);
    a.changed();
    return true;
  }
}
