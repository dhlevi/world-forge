/**
 * Imbuing in play (docs/design/magic.md, Stage M3; the rules: rules/imbuing.ts):
 *
 * - **The work:** at an artificer's bench (hired from a mage or at a tower or college), a spell the
 *   wanderer knows is laid into a thing they carry, held by a gemstone, a relic or a rune cut in
 *   metal: an hour for each point of the imbuing's complexity, the spell's cost paid from the mind,
 *   and Artificing rolled against three times the complexity, over an ingredient answering each of
 *   the spell's elements or a use of the pouch of reagents (docs/design/alchemy.md, Stage A4a). A
 *   failure wastes what it was worked over; a fumble, or an anchor overloaded, cracks it.
 * - **At work:** a constant spell lies on the bearer while the thing is worn or held; one on a
 *   weapon goes into the one it strikes; one that is triggered rises once when the bearer is hurt;
 *   one used is cast through the thing (the cast window) for a charge, without the pools' cost.
 *   Constant and on-strike spells fade in their time (never, in a relic).
 * - **Charges** are refilled one at a time by one who knows the spell, paying its cost.
 * - **Artificers** at the mages' towers and colleges sell imbued goods (their stock changes each
 *   week), renew and recharge for a fee, lay one of their spells into the wanderer's thing to order,
 *   and let their bench by the hour.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { chanceFor, check } from '../../actors/checks';
import { Identity, Magic, moneyText, Skills, type SpellData } from '../../actors/components/index';
import { Health } from '../../actors/health';
import { itemName, itemValue, makeItem, type Item } from '../../actors/items/item';
import { armsOf } from '../../rules/combat';
import { castSeconds, costOf, spellReagents, whyNotCast } from '../../rules/magic';
import {
  anchorOf, anchorWords, capOf, constantStates, crackChance, imbueComplexity, imbuedOf, imbuedWords, imbueHours, modeWhy, randomImbued, suitedSpells, takesRune, vesselWhy, type ImbueMode,
} from '../../rules/imbuing';
import { schoolsTaught, type MagicTeacher } from '../../rules/teaching';
import { schoolOf } from '../../rules/magic';
import type { SitePlace } from '../../worker/protocol';
import { FieldWork } from '../field/fieldwork';
import type { Foe } from '../foes';
import type { SpellTarget } from './magic';
import { cap } from '../../util';
import { settable } from '../../rules/crafting';

/** An imbuing asked for: the spell, the way, the thing, and the anchor (a carried thing's uid, or a rune cut in the thing). */
export interface ImbueOrder {
  spell: SpellData;
  mode: ImbueMode;
  vessel: string;
  anchor: string | 'rune';
}

/** How an imbuing would go. */
export interface ImbuePlan {
  why: string | null;
  complexity: number;
  /** The anchor's caps, and the power the spell will have in it. */
  capComplexity: number;
  power: number;
  /** The chance the anchor cracks (0 to 1), the chance of the roll (in a hundred), the hours, and the cost to the mind. */
  crack: number;
  chance: number;
  hours: number;
  mind: number;
  /** What the work is laid over, in words ("a handful of emberbloom"; Stage A4a of alchemy). */
  over: string;
  /** An artificer's fee for the work (to order). */
  fee: number;
}

/** An artificer's fee for each point of an imbuing's complexity, for renewing (each grade of anchor), and for a charge. */
const ORDER_FEE = 40, RENEW_FEE = 50, CHARGE_FEE = 20;
/** Minutes to refill a charge oneself. */
const CHARGE_MIN = 10;

export class Imbuing extends FieldWork {
  /** The artificers' goods bought (place|week|index), so they are not sold twice. */
  private sold = new Set<string>();
  /** The wounds the wanderer had at the last look (to tell when they are struck). */
  private woundsSeen = 0;

  // ---- What is at hand --------------------------------------------------------------------------

  /** Whether the wanderer knows magic (and so can read what an imbued thing holds). */
  knowsMagic(): boolean {
    return (this.s.player?.get(Magic)?.d.elements.length ?? 0) > 0;
  }

  /** What an imbued thing holds, as the wanderer can tell it. */
  words(it: Item): string | null {
    return it.imbued ? imbuedWords(it.imbued, this.knowsMagic(), this.g.time) : null;
  }

  /** The anchors carried: gemstones, relics and great beasts' bones. */
  anchors(): Item[] {
    return (this.inv?.d.items ?? []).filter((i) => anchorOf(i));
  }

  /** The things carried that could hold a spell in a way. */
  vessels(mode: ImbueMode): Item[] {
    return (this.inv?.d.items ?? []).filter((i) => !vesselWhy(i, mode));
  }

  /** The spells the wanderer could lay in a thing: those they know by heart or carry written. */
  spells(): SpellData[] {
    return this.s.magic.known().map((k) => k.sp);
  }

  /** Whether an artificer's bench is to hand. */
  private atBench(): boolean {
    return this.s.crafting.benches().includes('artificer');
  }

  /** How an imbuing would go, by the wanderer's own hand or (`artificer`) an artificer's to order. */
  plan(o: ImbueOrder, artificer = false): ImbuePlan {
    const a = this.s.player, inv = this.inv;
    const vessel = inv?.get(o.vessel), anchorIt = o.anchor === 'rune' ? null : inv?.get(o.anchor);
    const an = o.anchor === 'rune' ? (vessel ? { anchor: 'rune' as const, grade: Math.max(0, ['poor', 'common', 'fine', 'masterwork'].indexOf(vessel.quality)) } : null) : anchorIt ? anchorOf(anchorIt) : null;
    const cx = imbueComplexity(o.spell), c = an ? capOf(an.anchor, an.grade) : null;
    const crack = c ? crackChance(cx, c) : null;
    // What it is worked over: an ingredient for each element, or the pouch (the work always wants them).
    const rp = a ? spellReagents(a, o.spell, {}, true) : null;
    const out: ImbuePlan = {
      why: null, complexity: cx, capComplexity: c?.complexity ?? 0, power: Math.min(o.spell.power, c?.power ?? 0), crack: crack ?? 1,
      chance: a ? chanceFor(a, 'artificing', { difficulty: cx * 3 }).chance : 0, hours: imbueHours(o.spell), mind: costOf(o.spell, rp?.costF).mind,
      over: rp?.uses.filter((u, i, all) => (u.uid || u.pouch) && all.findIndex((x) => (x.uid ?? x.pouch) === (u.uid ?? u.pouch)) === i).map((u) => u.name).join(' and ') ?? '',
      fee: this.fee(ORDER_FEE * cx),
    };
    const why = (): string | null => {
      if (!a || !inv) return 'There is no one to do it.';
      if (!vessel) return 'Choose the thing to lay it in.';
      const v = vesselWhy(vessel, o.mode);
      if (v) return v;
      const m = modeWhy(o.spell, o.mode);
      if (m) return m;
      if (!an) return o.anchor === 'rune' ? 'Choose the thing to cut the rune in.' : 'Choose an anchor: a gemstone, a relic or a great beast\'s bone.';
      // A stone set in a piece anchors a spell only in that piece (crafting.md, Jewellery).
      if (anchorIt?.set && anchorIt.def !== 'gem' && anchorIt.uid !== vessel.uid) return `The stone set in the ${itemName(anchorIt)} can hold a spell only in that piece.`;
      if (o.anchor === 'rune' && !takesRune(vessel)) return 'A rune is cut only into worked metal (a smith\'s weapon or armour, or a jewel).';
      if (crack === null) return `It is too much for ${anchorWords(an.anchor, an.grade)} (complexity ${cx}; it holds ${c!.complexity}).`;
      if (artificer) return inv.money() < out.fee ? `The artificer asks ${moneyText(out.fee)}.` : null;
      if (!this.atBench()) return 'You need an artificer\'s bench (hired from a mage, or at a tower or college).';
      if ((a.get(Skills)?.effective('artificing') ?? 0) <= 0) return 'You know nothing of artificing.';
      const known = whyNotCast(a, { ...o.spell, components: o.spell.components.filter((x) => x !== 'ingredients') });
      if (known && !/reagents/.test(known)) return known;
      if (rp?.why) return `The work needs something to lay it over: ${rp.why.replace(/^You have nothing you know of to cast it over \(and no pouch of reagents\): /, '')}`;
      return null;
    };
    out.why = why();
    return out;
  }

  /** Lays a spell in a thing by the wanderer's own hand. Returns whether it took. */
  async imbue(o: ImbueOrder): Promise<boolean> {
    const a = this.s.player, inv = this.inv, p = this.plan(o);
    if (!a || !inv || p.why) return void this.s.say(p.why ?? ''), false;
    const vessel = inv.get(o.vessel)!;
    if (!(await this.spend(p.hours * 3600, `Laying ${o.spell.name} into the ${itemName(vessel)}`, `imbue:${o.vessel}:${o.spell.name}`))) return false;
    const strain = this.s.magic.pay(o.spell, spellReagents(a, o.spell, {}, true));
    const an = o.anchor === 'rune' ? null : inv.get(o.anchor);
    // Its own stone (crafting.md, Jewellery): the piece is kept; a crack takes the stone from it.
    const own = !!an && an.uid === vessel.uid && !!vessel.set;
    const cracked = this.g.dice.random() < p.crack;
    const r = check(a, 'artificing', { difficulty: p.complexity * 3, now: this.g.time });
    if (cracked || r.grade === 'fumble') {
      const stoneName = own ? itemName({ ...vessel, set: undefined, qty: 1 }) : '';
      if (own && (vessel.set!.n ?? 1) > 1) vessel.set!.n = vessel.set!.n! - 1;
      else if (own) delete vessel.set;
      else if (an) this.useOne(an);
      this.s.say(`${own ? `The stone set in the ${stoneName} cracks across` : an ? `The ${itemName(an)} cracks across` : 'The rune splits and blackens'} as the spell goes in, and the magic spills out and is lost.${strain}`);
      return false;
    }
    if (!r.ok) {
      this.s.say(`You work the spell toward the ${itemName(vessel)}, but it will not settle in it.${strain}`);
      return false;
    }
    const kind = an ? anchorOf(an)! : { anchor: 'rune' as const, grade: Math.max(0, ['poor', 'common', 'fine', 'masterwork'].indexOf(vessel.quality)) };
    vessel.imbued = imbuedOf(o.spell, o.mode, kind.anchor, kind.grade, this.g.time, a.get(Identity)?.name);
    const set = an && !own ? `, set with the ${itemName({ ...an, qty: 1 })}` : own ? ', held by its own stone' : ', and cut its rune';
    // A named stone laid into a piece of jewellery is set in it (crafting.md, Jewellery).
    if (an && !own && an.def === 'gem' && an.stuff && !vessel.set && settable(vessel)) vessel.set = { stuff: an.stuff, quality: an.quality };
    if (an && !own) this.useOne(an);
    this.s.reputation.deed('mage', 1, 0);
    this.s.say(`You lay ${o.spell.name} into the ${itemName(vessel)}${set}. ${cap(imbuedWords(vessel.imbued, true, this.g.time))}${strain}`);
    a.changed();
    return true;
  }

  /** Takes one of a stack (or the thing). */
  private useOne(it: Item): void {
    if (it.qty > 1) it.qty--;
    else this.inv?.drop(it.uid);
  }

  // ---- At work ----------------------------------------------------------------------------------

  /** The imbued things at work on the wanderer: worn, or held in the hand. */
  private borne(): Item[] {
    const inv = this.inv;
    return inv ? inv.d.items.filter((i) => i.imbued && (i.loc?.at === 'worn' || i.loc?.at === 'hand')) : [];
  }

  /**
   * As time passes: the constant spells of the things worn or held lie on the wanderer (renewed
   * each look, so they end soon after the thing is put off); spells fade in their time; a
   * triggered one rises when the wanderer is newly hurt.
   */
  tick(now: number): void {
    const a = this.s.player, inv = this.inv, m = a?.get(Magic) ?? null;
    if (!a || !inv) return;
    // Fading (a thing come into the wanderer's hands from another's begins to fade from then, unless its anchor is a relic).
    for (const it of inv.d.items) {
      const im = it.imbued;
      if (im && im.until === undefined && im.anchor !== 'relic' && (im.mode === 'constant' || im.mode === 'strike')) im.until = now + capOf(im.anchor, im.grade).fadeDays * 86400;
      if (it.imbued?.until !== undefined && it.imbued.until <= now) {
        const known = this.knowsMagic();
        this.s.say(known ? `The magic in your ${itemName(it)} (${it.imbued.spell.name}) fades and is gone.` : `Something about your ${itemName(it)} has changed: it seems only an ordinary thing now.`);
        delete it.imbued;
        a.changed();
      }
    }
    // Constant.
    for (const it of this.borne()) {
      if (it.imbued?.mode !== 'constant') continue;
      const mm = m ?? this.s.magic.magic(), name = `${it.imbued.spell.name} from your ${itemName(it)}`;
      for (const st of constantStates(it.imbued.spell, it.imbued.spell.power, now + 90)) {
        // A stronger or longer spell of the kind, cast, is not put out by the thing's.
        const have = mm?.d.states.find((x) => x.kind === st.kind && (st.kind !== 'ward' || x.wounds?.join() === st.wounds?.join()));
        if (have && have.spell !== name && have.power >= st.power && (have.until < 0 || have.until > now + 90)) continue;
        mm?.add({ ...st, spell: name });
      }
    }
    // Triggered, when newly hurt.
    const wounds = a.get(Health)?.d.wounds.length ?? 0;
    const hurt = wounds > this.woundsSeen;
    this.woundsSeen = wounds;
    if (!hurt) return;
    const t = this.borne().find((i) => i.imbued?.mode === 'trigger' && (i.imbued.charges ?? 0) > 0);
    if (!t?.imbued) return;
    t.imbued.charges = (t.imbued.charges ?? 1) - 1;
    const g = this.g;
    const text = this.s.magic.apply(t.imbued.spell, t.imbued.spell.power, [{ kind: 'self' }], [[g.px, g.py]], [g.px, g.py], 'success');
    this.s.say(`Your ${itemName(t)} flares as you are struck! ${cap(text.replace(/^You cast [^:;,.]+[:;,.]? ?/, ''))}`.trim());
    a.changed();
  }

  /** A blow struck with an imbued weapon (game/fights.ts): its spell goes into the one struck. Returns the telling, or ''. */
  onStrike(f: Foe): string {
    const inv = this.inv, w = inv ? armsOf(inv).weapon : null;
    const im = w?.imbued;
    if (!im || im.mode !== 'strike') return '';
    const struck = f.kind === 'beast' ? { kind: 'beast' as const, a: f.a } : { kind: 'person' as const, r: f.r };
    const at: [number, number] = f.kind === 'beast' ? [f.a.x, f.a.y] : [f.r.x, f.r.y];
    const text = this.s.magic.apply(im.spell, im.spell.power, [struck], [at], at, 'success');
    return `Your ${itemName(w!)} flares: ${text.replace(/^You cast [^:]+: ?/, '')}`;
  }

  /** The things carried that can be used for a spell (charges left), for the cast window. */
  usable(): Item[] {
    return (this.inv?.d.items ?? []).filter((i) => i.imbued?.mode === 'use');
  }

  /** Casts the spell in a thing at a target, for a charge (no cost to the pools, no roll). Returns whether time passed. */
  useAt(it: Item, t: SpellTarget): boolean {
    const im = it.imbued, g = this.g;
    if (!im || im.mode !== 'use') return false;
    if ((im.charges ?? 0) <= 0) return void this.s.say(`The ${itemName(it)} is spent: it holds no charges.`), false;
    const r = this.s.magic.reach(im.spell, t);
    if (r.why) return void this.s.say(r.why), false;
    g.time += castSeconds(im.spell);
    g.activity = 'work';
    im.charges = (im.charges ?? 1) - 1;
    const [tx, ty] = t.kind === 'self' ? [g.px, g.py] : t.kind === 'tile' ? [t.x, t.y] : r.tiles[0] ?? [g.px, g.py];
    const text = this.s.magic.apply(im.spell, im.spell.power, r.struck, r.tiles, [tx, ty], 'success');
    this.s.say(`You raise the ${itemName(it)}. ${text.replace(/^You cast /, `It casts `)}${im.charges ? '' : ` The ${itemName(it)} is spent.`}`);
    this.s.magic.regard({ ...im.spell, components: ['signs'] });
    if (!(tx === g.px && ty === g.py)) g.effect({ kind: 'shot', from: [g.px, g.py], to: [tx, ty], ms: 260, color: 0xb0a0ff });
    this.s.player?.changed();
    g.refresh();
    this.s.redraw();
    return true;
  }

  /** Why the wanderer cannot refill a charge of a thing (null: they can). */
  whyNotRecharge(it: Item): string | null {
    const a = this.s.player, im = it.imbued;
    if (!a || !im || im.charges === undefined) return 'It holds no charges.';
    if ((im.charges ?? 0) >= (im.max ?? 0)) return 'It is fully charged.';
    const why = whyNotCast(a, { ...im.spell, components: im.spell.components.filter((c) => c !== 'ingredients') });
    if (why && !/reagents|beyond your/.test(why)) return `To refill it you must know its spell: ${why.charAt(0).toLowerCase()}${why.slice(1)}`;
    return null;
  }

  /** Refills one charge (ten minutes, and the spell's cost). */
  async recharge(it: Item): Promise<boolean> {
    const why = this.whyNotRecharge(it), im = it.imbued;
    if (why || !im) return void this.s.say(why ?? ''), false;
    if (!(await this.spend(CHARGE_MIN * 60, `Recharging the ${itemName(it)}`))) return false;
    const strain = this.s.magic.pay(im.spell);
    im.charges = Math.min(im.max ?? 0, (im.charges ?? 0) + 1);
    this.s.say(`You pour ${im.spell.name} into the ${itemName(it)}: ${im.charges} of ${im.max} charges.${strain}`);
    this.s.player?.changed();
    return true;
  }

  // ---- Artificers ---------------------------------------------------------------------------------

  /** The kind of mage keeping an artificer's workshop at a place (a college or a tower), if any. */
  artificerAt(p: SitePlace): MagicTeacher | null {
    const t = this.s.teaching.teacherAt(p);
    return t === 'college' || t === 'tower' ? t : null;
  }

  private fee(base: number): number {
    return Math.max(1, Math.round(base * this.s.reputation.buyFactor()));
  }

  /** An artificer's goods this week: imbued things, the same all week, with their prices (those sold gone). */
  stock(p: SitePlace): { key: string; it: Item; price: number }[] {
    const t = this.artificerAt(p);
    if (!t) return [];
    const week = Math.floor(this.g.time / (7 * 86400));
    const r = mulberry32(hashString(`${p.id}|artificer|${week}`));
    const n = (t === 'college' ? 4 : 2) + Math.floor(r() * 3), out: { key: string; it: Item; price: number }[] = [];
    for (let i = 0; i < n; i++) {
      const key = `${p.id}|${week}|${i}`;
      const made = randomImbued(r, this.g.time, { better: t === 'college' });
      if (this.sold.has(key)) continue;
      const it = makeItem(made.def, { quality: made.imbued.grade >= 2 ? 'fine' : 'common' });
      it.imbued = { ...made.imbued, ...(made.imbued.charges !== undefined ? { charges: made.imbued.max } : {}) };
      out.push({ key, it, price: this.fee(itemValue(it) * 1.5) });
    }
    return out;
  }

  /** Buys one of an artificer's goods. */
  buy(p: SitePlace, key: string): string {
    const o = this.stock(p).find((x) => x.key === key), inv = this.inv;
    if (!o || !inv) return '';
    if (!inv.pay(o.price)) return `It costs ${moneyText(o.price)}.`;
    this.sold.add(key);
    this.stow([o.it]);
    return `You buy the ${itemName(o.it)}. ${cap(imbuedWords(o.it.imbued!, true, this.g.time))}`;
  }

  /** The spells an artificer will lay to order, by the schools taught at the place. */
  orderSpells(p: SitePlace): SpellData[] {
    const t = this.artificerAt(p);
    if (!t) return [];
    const schools = new Set(schoolsTaught(t, p.id));
    const seen = new Set<string>(), out: SpellData[] = [];
    for (const mode of ['constant', 'strike', 'use', 'trigger'] as const) {
      for (const sp of suitedSpells(mode)) if (schools.has(schoolOf(sp)) && !seen.has(sp.name)) {
        seen.add(sp.name);
        out.push(sp);
      }
    }
    return out;
  }

  /** Has an artificer lay a spell in the wanderer's thing (the hours pass at once, in their workshop). */
  order(p: SitePlace, o: ImbueOrder, advance: (s: number) => void): string {
    const plan = this.plan(o, true), inv = this.inv, a = this.s.player;
    if (!a || !inv || !this.artificerAt(p)) return '';
    if (plan.why) return plan.why;
    inv.pay(plan.fee);
    advance(plan.hours * 3600);
    const vessel = inv.get(o.vessel)!, an = o.anchor === 'rune' ? null : inv.get(o.anchor);
    const kind = an ? anchorOf(an)! : { anchor: 'rune' as const, grade: Math.max(0, ['poor', 'common', 'fine', 'masterwork'].indexOf(vessel.quality)) };
    if (this.g.dice.random() < plan.crack) {
      if (an) this.useOne(an);
      return `The artificer shakes their head over the pieces: the anchor cracked as the spell went in. "It was too much for it. I warned you." (The fee is not returned.)`;
    }
    vessel.imbued = imbuedOf(o.spell, o.mode, kind.anchor, kind.grade, this.g.time, 'an artificer');
    if (an) this.useOne(an);
    a.changed();
    return `The artificer hands back your ${itemName(vessel)}. ${cap(imbuedWords(vessel.imbued, true, this.g.time))}`;
  }

  /** What an artificer can do for the wanderer's imbued things: renew a fading spell, refill the charges. */
  services(): { key: string; label: string; fee: number; why: string | null }[] {
    const out: { key: string; label: string; fee: number; why: string | null }[] = [];
    const money = this.inv?.money() ?? 0;
    for (const it of this.inv?.d.items ?? []) {
      const im = it.imbued;
      if (!im) continue;
      if (im.until !== undefined) {
        const fee = this.fee(RENEW_FEE * (im.grade + 1));
        out.push({ key: `renew:${it.uid}`, label: `Renew ${im.spell.name} in your ${itemName(it)}`, fee, why: money < fee ? `It costs ${moneyText(fee)}.` : null });
      }
      if (im.charges !== undefined && im.charges < (im.max ?? 0)) {
        const fee = this.fee(CHARGE_FEE * ((im.max ?? 0) - im.charges));
        out.push({ key: `charge:${it.uid}`, label: `Recharge your ${itemName(it)} (${im.charges} of ${im.max})`, fee, why: money < fee ? `It costs ${moneyText(fee)}.` : null });
      }
    }
    return out;
  }

  /** Has an artificer renew or recharge a thing. */
  serve(key: string): string {
    const s = this.services().find((x) => x.key === key), inv = this.inv;
    if (!s || !inv) return '';
    if (s.why) return s.why;
    const it = inv.get(key.slice(key.indexOf(':') + 1));
    const im = it?.imbued;
    if (!it || !im) return '';
    inv.pay(s.fee);
    if (key.startsWith('renew:')) im.until = this.g.time + capOf(im.anchor, im.grade).fadeDays * 86400;
    else im.charges = im.max;
    this.s.player?.changed();
    return key.startsWith('renew:') ? `The artificer renews ${im.spell.name} in your ${itemName(it)}.` : `The artificer fills your ${itemName(it)}: ${im.charges} charges.`;
  }

  /** Imbued things for treasure and a mage's belongings (a draw from a seed). */
  static found(seed: string, now: number): Item {
    const r = mulberry32(hashString(`${seed}|imbued`));
    const made = randomImbued(r, now);
    const it = makeItem(made.def, { quality: made.imbued.grade >= 2 ? 'fine' : 'common' });
    it.imbued = made.imbued;
    return it;
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): { sold?: string[] } {
    return this.sold.size ? { sold: [...this.sold] } : {};
  }

  import(d: { sold?: string[] } | undefined): void {
    this.sold = new Set(d?.sold ?? []);
  }
}
