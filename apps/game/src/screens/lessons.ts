/**
 * Lessons in town (actors/learning.ts): the skills a place teaches, from a teacher whose own level
 * comes from the size of the town, an hour at a time for a fee. Lessons take a skill only so far
 * (10 below the teacher, and journeyman at most); beyond that, practice. Languages are taught too,
 * spoken and written (actors/learning.ts, languagesTaughtAt): the town's own letters, and in a
 * city the tongues heard there.
 *
 * Where magic is taught (game/magic/teaching.ts): the spell skills of the schools its teachers know, only
 * to one taken on as a pupil; the parts of magic and the crafts' taught recipes, and treatises for a
 * college's members; and asking a tower's master or a witch to take one on.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { PlayScreen } from './play';
import type { SiteInfo, SitePlace } from '../worker/protocol';
import { moneyText, Skills } from '../actors/components';
import { Inventory } from '../actors/items/inventory';
import { SKILL, skillWord } from '../actors/data/skills';
import { CULTURES } from '@worldforge/core/names/cultures';
import { languageLesson, languagesTaughtAt, lesson, lessonLimit, lessonPrice, taughtAt, teacherLevel, type LanguageCourse } from '../actors/learning';
import { background } from '../app/errors';
import type { Teachable } from '../game/magic/teaching';
import LessonsView from './views/LessonsView.vue';

export interface Course {
  skill: string;
  name: string;
  /** The teacher's level, and how far they can take this pupil. */
  teacher: number;
  limit: number;
  price: number;
  /** A language course (speaking or reading one), in place of a skill. */
  lang?: LanguageCourse;
}

export class LessonsScreen extends Screen {
  readonly view = LessonsView;
  popup = true;
  readonly state = reactive({ message: '', version: 0 });
  readonly courses: Course[];

  constructor(readonly play: PlayScreen, readonly place: SitePlace, readonly site: SiteInfo) {
    super();
    // An hour with a teacher at close quarters: a disguise is looked over (game/law/outfits.ts).
    play.session.outfits.closeLookAt(`${place.id}#lessons`, 'Your teacher');
    // Where magic is taught, the spell skills are those of the schools its teachers know.
    const magic = play.session.teaching.spellSkillsAt(place);
    const skills = magic ? [...taughtAt(place.kind, place.role).filter((id) => !id.startsWith('spell.')), ...magic.filter((id) => SKILL.has(id))] : taughtAt(place.kind, place.role);
    this.courses = skills.map((id) => {
      const teacher = teacherLevel(site.tier, place.id, id);
      const def = SKILL.get(id)!;
      return { skill: id, name: def.name, teacher, limit: lessonLimit(teacher), price: this.fee(lessonPrice(teacher, !!def.trained)) };
    });
    for (const lc of languagesTaughtAt(place.kind, place.role, site.tier, site.cultureIndex, site.tongues)) {
      const tongue = CULTURES[lc.culture]?.name;
      if (!tongue) continue;
      const teacher = teacherLevel(site.tier, place.id, `lang:${lc.culture}:${lc.mode}`) + 8;
      this.courses.push({ skill: `lang:${lc.culture}:${lc.mode}`, name: lc.mode === 'speak' ? `Speaking ${tongue}` : `Reading and writing ${tongue}`, teacher, limit: lessonLimit(teacher), price: this.fee(lessonPrice(teacher, lc.mode === 'read')), lang: lc });
    }
  }

  /** The view follows the wanderer: it is drawn again after each change to them. */
  enter(): void {
    const a = this.play.player;
    if (a) this.whileOpen(a.watch(() => this.state.version++));
  }

  get skills(): Skills | undefined {
    return this.play.player?.get(Skills);
  }

  /** The pupil's level at a skill (or at speaking or reading a language). */
  level(c: Course): number {
    if (c.lang) {
      const l = this.skills?.d.languages[String(c.lang.culture)];
      return (c.lang.mode === 'speak' ? l?.speak : l?.read) ?? 0;
    }
    return this.skills?.level(c.skill) ?? 0;
  }

  /** Why lessons in this cannot be had now (or null). */
  why(c: Course, hours = 1): string | null {
    const s = this.skills, inv = this.play.player?.get(Inventory);
    if (!s || !inv) return 'There is no one to teach.';
    if (c.lang) {
      const l = s.d.languages[String(c.lang.culture)], here = this.level(c);
      if (here >= c.limit - 0.05) return 'They have nothing more to teach you; the rest comes with use.';
      if (c.lang.mode === 'read' && here >= (l?.speak ?? 0) + 24.95) return 'You must speak it better before you can read more of it.';
      return inv.money() < c.price * hours ? `You have ${moneyText(inv.money())}.` : null;
    }
    if (c.skill.startsWith('spell.')) {
      const no = this.play.session.teaching.whyNotTaught(this.place);
      if (no) return no;
    }
    const limit = Math.min(c.limit, s.cap(c.skill));
    if (s.level(c.skill) >= limit - 0.05) return s.level(c.skill) >= s.cap(c.skill) - 0.05 ? 'You have gone as far as you can at it.' : 'They have nothing more to teach you.';
    if (inv.money() < c.price * hours) return `You have ${moneyText(inv.money())}.`;
    return null;
  }

  teacherWord(c: Course): string {
    return skillWord(c.teacher);
  }

  /** A lesson's fee by the wanderer's name here (game/law/reputation.ts): a known trader pays less, a known rogue more. */
  private fee(base: number): number {
    // Half to a member of the hall's guild (docs/design/factions.md, Stage F3).
    const half = this.play.session.factions.hallRank(this.place) >= 0 ? 0.5 : 1;
    return Math.max(1, Math.round(base * half * this.play.session.reputation.buyFactor()));
  }

  /** Hours of lessons: each paid for, an hour passing, and something learnt. */
  learn(c: Course, hours: number): void {
    const a = this.play.player, inv = a?.get(Inventory), s = this.skills;
    if (!a || !inv || !s) return;
    const before = this.level(c);
    let done = 0, stop = '';
    for (let h = 0; h < hours; h++) {
      const why = this.why(c);
      if (why) {
        stop = why;
        break;
      }
      inv.pay(c.price);
      this.play.advance(3600);
      if (c.lang) languageLesson(s, c.lang, CULTURES[c.lang.culture]?.name ?? 'a tongue', c.limit);
      else lesson(a, c.skill, c.teacher, this.play.now());
      done++;
    }
    if (done) {
      const gained = this.level(c) - before;
      const how = gained >= 1.5 ? 'and learn a good deal' : gained >= 0.5 ? 'and learn something' : 'but it is slow going today';
      this.play.say(`You spend ${done === 1 ? 'an hour' : `${done} hours`} at ${this.nameOf(c)} with a teacher, ${how}.`);
      for (const n of s.takeNotes()) this.play.say(n.text);
      // Study of letters, tongues and lore (not arms or crafts), seen by the teacher: a name as a scholar (game/law/reputation.ts).
      const g = c.lang ? 'Knowledge' : SKILL.get(c.skill)?.group;
      if (g === 'Knowledge' || g === 'Magic') this.play.session.reputation.deed('academic', done * 0.5, 1);
    }
    a.changed();
    this.state.message = stop || (done ? `${done === 1 ? 'An hour' : `${done} hours`} of ${this.nameOf(c)}: ${this.level(c).toFixed(1)} (${skillWord(this.level(c))}).` : '');
  }

  /** The parts of magic, taught recipes and treatises the place offers. */
  teachables(): Teachable[] {
    void this.state.version;
    return this.play.session.teaching.teachables(this.place, this.site);
  }

  /** Asking to be taken on as a pupil (a tower's master, a witch), if that can be done here. */
  askOption(): { label: string; why: string | null } | null {
    void this.state.version;
    return this.play.session.teaching.askOption(this.place);
  }

  ask(): void {
    const text = this.play.session.teaching.ask(this.place);
    if (text) this.play.say(text);
    this.state.message = text;
    this.state.version++;
  }

  /** Learns a thing taught (the hours pass at once), or buys a treatise. */
  teach(t: Teachable): void {
    const s = this.play.session;
    background(
      s.teaching.teach(this.place, this.site, t.key, (sec) => this.play.advance(sec)).then((ok) => {
        this.state.message = ok ? (t.kind === 'treatise' ? `You buy ${t.label.charAt(0).toLowerCase()}${t.label.slice(1)}.` : `You learn ${t.label.charAt(0).toLowerCase()}${t.label.slice(1)}.`) : t.why ?? '';
        this.state.version++;
        s.redraw();
      }),
      'a lesson',
    );
  }

  /** A course's name in a sentence ("longblades", "speaking Tisish"). */
  private nameOf(c: Course): string {
    return c.lang ? c.name.charAt(0).toLowerCase() + c.name.slice(1) : c.name.toLowerCase();
  }

  key(e: KeyboardEvent): boolean {
    if (e.code !== 'Escape') return false;
    this.close();
    return true;
  }
}
