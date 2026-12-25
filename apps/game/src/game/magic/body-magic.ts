/**
 * The magic of the body (docs/design/magic.md, Stage M6): spells with a focus (rules/magic.ts,
 * `FOCUSES`), cast on oneself or on anyone (an unwilling one may resist, and it is an assault where
 * seen; a kindness is welcome).
 *
 * - **Cleansing** (Unbind with Water): the body's grime and blood, and the dirt, blood and stains
 *   of the clothes worn, washed away.
 * - **Hair and beard** (Alter with Life, grown or shed): six centimetres of hair (two of beard) for
 *   each point of power; the way they are worn follows the new length.
 * - **Scars** (Unbind with Life): one old mark for each two points of power (at least one), the
 *   oldest first. A criminal's brand among them is a crime (`unbranding`, world/law.ts): at once,
 *   where it is seen; else when the wanderer next stands before the magistrate of the place that
 *   branded them.
 * - **A face** (Alter with Light): on the wanderer, a magical disguise (game/law/outfits.ts, a glamour:
 *   a persona named for the spell, for its time); on another, their face blurs for a time (told).
 * - **Lost parts** (Create with Life): on the wanderer, the parts lost regrow over days while the
 *   spell lasts (a finger or an ear a day, an eye three, a hand or a foot seven, an arm or a leg
 *   thirty; faster with more power); on another, what is small enough for the power at once.
 * - **The body's sex** (Alter with Life): the body becomes a woman's or a man's (its parts, its
 *   beard; wounds on parts it no longer has are gone); timed, it turns back; lasting, with an
 *   anchor spent, it stays.
 *
 * Proposed numbers, to tune in play.
 */
import { Body, Identity, type SpellData } from '../../actors/components/index';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { Needs } from '../../actors/needs';
import { focus } from '../../rules/magic';
import { healthOf } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import type { PlaySession } from '../session';
import type { Struck } from '../combat/struck';

/** A change of sex that turns back: whose (the wanderer, or a person by id), when, and what they were. */
interface SexChange {
  who: string;
  until: number;
  female: boolean;
}

export interface BodyMagicSave {
  regrow?: { until: number; power: number; part?: string; done?: number };
  changes?: SexChange[];
  unbranded?: string[];
}

/** The days a part takes to regrow, by its name. */
function regrowDays(name: string): number {
  if (/finger|thumb|toe|ear|nose|teeth/.test(name)) return 1;
  if (/eye/.test(name)) return 3;
  if (/hand|foot/.test(name)) return 7;
  if (/arm|leg|shin|thigh/.test(name)) return 30;
  return 10;
}

export class BodyMagic {
  /** The wanderer's lost parts regrowing (while the spell lasts), and the part under way. */
  regrow: BodyMagicSave['regrow'] | null = null;
  private changes: SexChange[] = [];
  /** The places whose brand the wanderer has had taken off (by name), not yet found out. */
  private unbranded: string[] = [];

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** A body spell cast: on oneself or on those struck. Returns the telling. */
  apply(sp: SpellData, power: number, struck: Struck[]): string {
    const fc = focus(sp.focus ?? '');
    if (!fc) return `You cast ${sp.name}, but it finds nothing to work on.`;
    const welcome = !(sp.focus === 'sex' || sp.focus === 'face' || sp.dir === 'shed');
    const told: string[] = [];
    for (const t of struck) {
      if (t.kind === 'beast') {
        told.push(`it finds nothing in the ${t.a.s.name} to work on`);
        continue;
      }
      if (t.kind === 'person') {
        if (!welcome && this.s.magic.resists(t, power)) {
          told.push(`${this.name(t.r)} shrugs it off`);
          this.s.magic.aftermath(t, true);
          continue;
        }
        if (!welcome) this.s.magic.aftermath(t, true);
        else this.s.people.opinions.add(t.r.p.id, t.r.p.name, 'worked a kindness on them by magic', 6, this.g.time, 14);
      }
      told.push(this.work(sp, power, t));
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  private name(r: Resident): string {
    return r.p.given;
  }

  /** The work on one body. Returns the telling. */
  private work(sp: SpellData, power: number, t: Struck): string {
    const g = this.g, now = g.time, self = t.kind === 'self';
    const person = t.kind === 'person' ? t.r : null;
    const actor = self ? this.s.player! : person!.actor;
    const who = self ? 'you' : this.name(person!);
    const body = actor.get(Body);
    switch (sp.focus) {
      case 'clean': {
        if (self) {
          const n = actor.get(Needs);
          if (n) {
            n.d.grime = 0;
            n.d.bloodied = 0;
          }
          for (const it of actor.get(Inventory)?.worn() ?? []) {
            it.dirt = 0;
            it.blood = 0;
            it.stain = 0;
          }
          actor.changed();
        }
        return self ? 'the dirt and blood lift from you and all you wear, and you are clean' : `${who} is clean as if new-washed`;
      }
      case 'hair':
      case 'beard': {
        if (!body) return `nothing changes in ${who}`;
        const cm = power * (sp.focus === 'hair' ? 6 : 2) * (sp.dir === 'shed' ? -1 : 1);
        if (sp.focus === 'beard' && body.beardless) return `${self ? 'your' : `${who}'s`} chin will grow no beard`;
        body.reshape(sp.focus, cm, now);
        actor.changed();
        const what = sp.focus === 'hair' ? 'hair' : 'beard';
        return sp.dir === 'shed' ? `${self ? 'your' : `${who}'s`} ${what} falls away` : `${self ? 'your' : `${who}'s`} ${what} grows ${Math.abs(cm)} centimetres in a moment`;
      }
      case 'scars': {
        if (!body) return `nothing changes in ${who}`;
        const n = Math.max(1, Math.floor(power / 2));
        const marked = body.d.wounds.filter((w) => w.scar);
        const gone = marked.slice(0, n);
        if (!gone.length) return `${self ? 'you have' : `${who} has`} no scars to fade`;
        body.d.wounds = body.d.wounds.filter((w) => !gone.includes(w));
        actor.changed();
        const brands = gone.filter((w) => /brand/.test(w.scar ?? ''));
        if (self && brands.length) this.unbrand(brands.map((w) => /from (.+)$/.exec(w.scar ?? '')?.[1] ?? ''));
        return `${gone.length > 1 ? `${gone.length} old scars fade` : 'an old scar fades'} from ${self ? 'your' : `${who}'s`} skin${brands.length ? ', the brand among them' : ''}`;
      }
      case 'face': {
        if (self) {
          const lasts = this.lasts(sp);
          const name = sp.name.replace(/\s*\(.*\)$/, '');
          this.s.outfits.glamour = { name, quality: Math.min(95, 70 + power * 3), until: now + lasts };
          return `your face shifts and settles into another's: to those who look, you are ${name}`;
        }
        return `${who}'s features blur and shift, and for a time none who know ${person!.p.female ? 'her' : 'him'} would`;
      }
      case 'limb': {
        const h = self ? this.s.health() : healthOf(person!, now);
        if (!h?.d.lost.length) return `${self ? 'you have' : `${who} has`} lost no part to regrow`;
        if (self) {
          const lasts = this.lasts(sp);
          if (sp.duration === 'lasting' && !this.s.placed.spendAnchor()) return 'with nothing to anchor it, the regrowing will not hold';
          this.regrow = { until: sp.duration === 'lasting' ? -1 : now + lasts, power, ...(this.regrow?.part ? { part: this.regrow.part, done: this.regrow.done } : {}) };
          return 'a warmth gathers where you were made less, and slowly, flesh begins to answer it';
        }
        const small = h.d.lost.filter((id) => regrowDays(h.partOf(id)?.name ?? id) <= power / 3);
        for (const id of small) this.restore(h, id);
        return small.length ? `${who}'s ${small.map((id) => h.partOf(id)?.name ?? id).join(' and ')} grow${small.length > 1 ? '' : 's'} back` : `what ${who} has lost is too much for the spell`;
      }
      case 'sex': {
        const id = actor.get(Identity);
        const was = self ? !!id?.d.female : !!person!.p.female;
        if (sp.duration === 'lasting' && !this.s.placed.spendAnchor()) return 'with nothing to anchor it, the change will not hold';
        this.change(t, !was);
        const key = self ? 'player' : person!.p.id;
        this.changes = this.changes.filter((c) => c.who !== key);
        if (sp.duration !== 'lasting') this.changes.push({ who: key, until: now + this.lasts(sp), female: was });
        return `${self ? 'your body changes' : `${who}'s body changes`}: ${self ? 'you are' : `${person!.p.female ? 'she' : 'he'} is`} ${was ? 'a man' : 'a woman'} now${sp.duration === 'lasting' ? '' : ', for a time'}`;
      }
    }
    return `nothing changes in ${who}`;
  }

  /** How long a body spell lasts (an hour at least; held, an hour). */
  private lasts(sp: SpellData): number {
    const d = { minute: 60, minutes: 600, hour: 3600, hours: 14400, day: 86400 }[sp.duration] ?? 3600;
    return Math.max(3600, d);
  }

  /** A body made a woman's or a man's: its parts and its beard, and the wounds on what it no longer has. */
  private change(t: Struck, female: boolean): void {
    const now = this.g.time;
    const person = t.kind === 'person' ? t.r : null;
    const actor = t.kind === 'self' ? this.s.player! : person!.actor;
    const id = actor.get(Identity);
    if (id) id.d.female = female;
    if (person) person.p.female = female;
    const body = actor.get(Body);
    if (body) {
      body.d.beardless = female;
      if (female) {
        body.d.beardCm = 0;
        body.d.beard = 'none';
      }
    }
    const h = t.kind === 'self' ? this.s.health() : healthOf(person!, now);
    if (h) {
      const parts = new Set(h.plan.map((p) => p.id));
      h.d.wounds = h.d.wounds.filter((w) => parts.has(w.part));
      h.d.lost = h.d.lost.filter((p) => parts.has(p));
    }
    actor.changed();
  }

  /** A part grown back: no longer lost, its ruin healed, a peg or a hook strapped to it taken off. */
  private restore(h: Health, part: string): void {
    h.d.lost = h.d.lost.filter((p) => p !== part);
    h.d.wounds = h.d.wounds.filter((w) => !(w.part === part && w.ruin));
    const fitted = h.d.fitted?.[part];
    if (fitted) {
      delete h.d.fitted![part];
      this.s.player?.get(Inventory)?.stow(fitted);
    }
  }

  /** A brand taken off: a crime at once where it is seen, else when the place that branded them looks again. */
  private unbrand(places: string[]): void {
    const g = this.g, here = this.s.justice.settlement();
    const seen = this.s.justice.seers(g.px, g.py, g.z).length;
    if (here && seen) {
      this.s.law.crime(here, 'unbranding', 'the law', seen, g.time);
      this.s.say('"The thief\'s brand is gone from the hand!" someone cries.');
    } else this.unbranded.push(...places.filter(Boolean));
  }

  /** Before the magistrate of a place (game/law/justice.ts): a brand of theirs found gone. Returns whether it was. */
  foundUnbranded(place: { id: string; name: string }): boolean {
    if (!this.unbranded.includes(place.name)) return false;
    this.unbranded = this.unbranded.filter((p) => p !== place.name);
    this.s.law.crime(place, 'unbranding', 'the law', 1, this.g.time);
    this.s.say('They look for the brand they gave you, and find it gone.');
    return true;
  }

  /** As time passes: lost parts regrow while the spell lasts; changes of sex turn back in their time. */
  tick(now: number, dt: number): void {
    const r = this.regrow, h = this.s.health();
    if (r && h) {
      if (r.until >= 0 && r.until <= now) {
        this.regrow = null;
        this.s.say('The warmth of the regrowing fades.');
      } else if (dt > 0) {
        const lost = h.d.lost.filter((id) => h.partOf(id));
        if (!lost.length) {
          this.regrow = null;
          this.s.say('All you had lost has grown back.');
        } else {
          const part = r.part && lost.includes(r.part) ? r.part : lost.sort((a, b) => regrowDays(h.partOf(a)!.name) - regrowDays(h.partOf(b)!.name))[0];
          if (part !== r.part) {
            r.part = part;
            r.done = 0;
          }
          r.done = (r.done ?? 0) + (dt / 86400) * (r.power / 5);
          if (r.done >= regrowDays(h.partOf(part)!.name)) {
            this.restore(h, part);
            this.s.say(`Your ${h.partOf(part)!.name} has grown back, whole.`);
            r.part = undefined;
            r.done = 0;
            this.s.player?.changed();
          }
        }
      }
    }
    for (const c of [...this.changes]) {
      if (c.until > now) continue;
      this.changes = this.changes.filter((x) => x !== c);
      if (c.who === 'player') {
        this.change({ kind: 'self' }, c.female);
        this.s.say(`Your body changes back: you are ${c.female ? 'a woman' : 'a man'} again.`);
      } else {
        const r2 = [...this.s.people.all()].find((x) => x.p.id === c.who);
        if (r2) this.change({ kind: 'person', r: r2 }, c.female);
      }
    }
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): BodyMagicSave {
    return { ...(this.regrow ? { regrow: { ...this.regrow } } : {}), ...(this.changes.length ? { changes: this.changes.map((c) => ({ ...c })) } : {}), ...(this.unbranded.length ? { unbranded: [...this.unbranded] } : {}) };
  }

  import(d: BodyMagicSave | undefined): void {
    this.regrow = d?.regrow ? { ...d.regrow } : null;
    this.changes = (d?.changes ?? []).map((c) => ({ ...c }));
    this.unbranded = [...(d?.unbranded ?? [])];
  }
}
