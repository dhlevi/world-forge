/**
 * The cast window (Shift+A, "arcana"; or the fight screen's Cast; docs/design/magic.md, stage M1;
 * game/magic/magic.ts): the spells the wanderer knows and carries, each with its school, complexity,
 * chance, cost and time, and why not where it cannot be cast; a target to cast at (oneself, a beast
 * or person in sight, the place under the look cursor, or the ground ahead); studying a book's spell
 * by heart; and the spellcrafting window. The target is marked on the map while the window is open.
 * A spell cast with ingredients shows what each element will be cast over (docs/design/alchemy.md,
 * Stage A4a): the best known match, or another ingredient carried, a guess, or the pouch (I, and
 * Shift+I for a second element, or click).
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { background } from '../app/errors';
import type { SpellData } from '../actors/components';
import { foeXY, type Foe } from '../game/combat/foes';
import type { SpellTarget } from '../game/magic/magic';
import { answers, castSeconds, element, emit, ingredientOfItem, partsWords, school, schoolOf, type ReagentPicks } from '../rules/magic';
import { Inventory } from '../actors/items/inventory';
import { ALCH_EFFECT } from '../rules/alchemy';
import { strengthWord } from '../game/alchemy/alchemy';
import { describeSpell, type SpellLine } from '../rules/spell-words';
import { conditionWord, itemName, type Item } from '../actors/items/item';
import { Cursing } from '../game/magic/cursing';
import { SigilsScreen } from './sigils';
import { spellArt, type SigilArt } from '../rules/sigils';
import { Alchemy, Identity } from '../actors/components';
import { scriesPlace } from '../rules/loose-ends';
import type { PlayScreen } from './play';
import CastView from './views/CastView.vue';

/** A spell as a row of the window. */
export interface CastRow {
  name: string;
  parts: string;
  /** What it will do (rules/spell-words.ts). */
  about: SpellLine[];
  school: string;
  complexity: number;
  max: number;
  chance: number;
  cost: string;
  seconds: number;
  why: string | null;
  from: 'memory' | 'book' | 'item';
  emit: string;
  /** A thing a spell is laid in (game/magic/imbuing.ts): its uid and name. */
  item?: { uid: string; name: string };
  /** What each element will be cast over (a spell cast with ingredients; Stage A4a of alchemy). */
  reagents?: { element: string; label: string; choices: number }[];
  /** The cost shown is as if a guess were wrong. */
  guess?: boolean;
  /** A book's spell whose parts are not all known: decoding it (game/magic/teaching.ts), the hours done of the hours it takes, and why not. */
  decode?: { done: number; total: number; chance: number; why: string | null };
}

/** A target as the window offers it. */
export interface CastAim {
  label: string;
  t: SpellTarget;
  /** The place chosen on the map (`state.place`). */
  place?: boolean;
}

/** The keys that move a place being chosen (the arrows, the number pad). */
const PICK_DIR: Record<string, [number, number]> = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  Numpad8: [0, -1], Numpad2: [0, 1], Numpad4: [-1, 0], Numpad6: [1, 0],
  Numpad7: [-1, -1], Numpad9: [1, -1], Numpad1: [-1, 1], Numpad3: [1, 1],
};

export class CastScreen extends Screen {
  readonly view = CastView;
  popup = true;
  docked = true;
  /**
   * A place chosen on the map (from play, 13 December 2026: a step through space or a wall raised
   * wants any place in sight, not only the ground ahead): clicked, or moved to with the arrows while
   * `picking` (P).
   */
  readonly state = reactive({ spell: 0, aim: 0, message: '', version: 0, place: null as [number, number] | null, picking: false, picks: {} as ReagentPicks });

  constructor(readonly play: PlayScreen, readonly first: Foe | null = null) {
    super();
  }

  enter(): void {
    this.whileOpen(this.play.player!.watch(() => this.state.version++));
    // A click on the map chooses the place to cast at.
    // While choosing (the window put away), the click chooses and brings the window back.
    this.play.mapPick = (x, y) => {
      this.pickPlace(x, y);
      this.state.picking = false;
      return true;
    };
    const aims = this.aims();
    const i = this.first ? aims.findIndex((a) => a.t.kind === 'foe' && a.t.f === this.first) : -1;
    if (i >= 0) this.state.aim = i;
    this.mark();
  }

  leave(): void {
    this.play.mapPick = null;
    const g = this.play.session.game;
    g.cursor = null;
    g.aiming = false;
    g.targets = [];
    this.play.session.redraw();
  }

  /** The spells to cast: those known and carried, then the things carried with a spell laid in them to be used. */
  private entries(): { sp: SpellData; from: 'memory' | 'book' | 'item'; item?: Item }[] {
    const s = this.play.session;
    return [...s.magic.known().map((k) => ({ sp: k.sp, from: k.from })), ...s.imbuing.usable().map((it) => ({ sp: it.imbued!.spell, from: 'item' as const, item: it }))];
  }

  private spells(): SpellData[] {
    return this.entries().map((e) => e.sp);
  }

  rows(): CastRow[] {
    void this.state.version;
    const m = this.play.session.magic, te = this.play.session.teaching;
    return this.entries().map((k, idx) => {
      if (k.item) {
        const im = k.item.imbued!;
        return {
          name: `${im.spell.name} (your ${itemName(k.item)})`, parts: partsWords(im.spell), about: describeSpell(im.spell), school: school(schoolOf(im.spell))?.name ?? '', complexity: 0, max: 0, chance: 100,
          cost: `a charge (${im.charges ?? 0} of ${im.max ?? 0} left)`, seconds: castSeconds(im.spell), why: (im.charges ?? 0) > 0 ? null : 'It is spent: it holds no charges.', from: 'item' as const,
          emit: emit(im.spell.emit)?.name ?? im.spell.emit, item: { uid: k.item.uid, name: itemName(k.item) },
        };
      }
      const p = m.plan(k.sp, idx === this.state.spell ? this.state.picks : {});
      const h = k.from === 'book' && te.unknownParts(k.sp).length ? te.decodeHours(k.sp) : null;
      return {
        name: k.sp.name, parts: partsWords(k.sp), about: describeSpell(k.sp), school: school(p.school)?.name ?? p.school, complexity: p.complexity, max: p.max, chance: p.chance,
        cost: `${p.cost.mind} of the mind${p.cost.body ? `, ${p.cost.body} of the body` : ''}`, seconds: p.seconds, why: p.why, from: k.from, emit: emit(k.sp.emit)?.name ?? k.sp.emit,
        ...(p.reagents.uses.length ? {
          reagents: p.reagents.uses.map((u) => ({
            element: element(u.element)?.name ?? u.element,
            label: u.pouch || !u.uid ? u.name : !u.known ? `${u.name} (a guess)` : `${u.name}: ${ALCH_EFFECT.get(u.effect ?? '')?.name ?? u.effect} (${strengthWord(u.str)})`,
            choices: this.reagentChoices(u.element).length,
          })),
          guess: p.reagents.uses.some((u) => !u.known),
        } : {}),
        ...(h ? { decode: { done: Math.round(h.done), total: h.total, chance: te.decodeChance(), why: te.whyNotDecode(k.sp) } } : {}),
      };
    });
  }

  /** The targets: oneself, those in sight, a place chosen on the map (at first the ground ahead), the ones named on sigils. */
  aims(): CastAim[] {
    const s = this.play.session, g = s.game, out: CastAim[] = [{ label: 'Yourself', t: { kind: 'self' } }];
    for (const f of s.fights.shootable(20)) out.push({ label: `${s.fights.foeName(f)}${s.fights.own(f) ? ' (your own)' : ''}`, t: { kind: 'foe', f } });
    const [dx, dy] = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[g.facing] ?? [0, 1];
    // A place chosen on the map (a click, or P and the arrows); until one is, the ground three paces ahead.
    const pl = this.state.place ?? [g.px + dx * 3, g.py + dy * 3];
    out.push({ label: `A place you choose: ${this.placeWords(pl)} (click the map, or P and the arrows)`, t: { kind: 'tile', x: pl[0], y: pl[1] }, place: true });
    // The ones named on the sigils carried (game/magic/sigils.ts, Stage M7).
    for (const it of s.sigils.carried()) out.push({ label: `The one named on your ${it.name ?? 'sigil'}`, t: { kind: 'named', uid: it.uid } });
    // A spell of mending (Stage M11): the things carried that are worn.
    const fc = this.spells()[this.state.spell]?.focus;
    if (fc === 'wear') for (const it of s.magic.cantrips.menders()) out.push({ label: `Your ${itemName({ ...it, qty: 1 })} (${conditionWord(it.condition)})`, t: { kind: 'item', uid: it.uid } });
    // A spell of lore (Stage M12: Read a Thing): the things carried with something to tell.
    if (fc === 'lore') for (const it of s.magic.cantrips.knowable()) out.push({ label: `Your ${itemName({ ...it, qty: 1 })}`, t: { kind: 'item', uid: it.uid } });
    // A message (Stage M13: Winged Messenger): the wanderer's people, far off.
    if (fc === 'message') for (const p of s.life.people.values()) out.push({ label: `Word to ${p.given} (${p.trade}), in ${p.siteName}`, t: { kind: 'tie', key: p.key } });
    // A circle stepped to, and the way found (Stage M15): the places far off.
    const sp = this.spells()[this.state.spell];
    if (fc === 'circle' && sp?.effect === 'shape') for (const c of s.magic.high.far.live()) out.push({ label: `Step to ${c.name}`, t: { kind: 'dest', key: c.id } });
    if (fc === 'way') for (const t of s.magic.high.far.knownTowns()) out.push({ label: `The way to ${t.name} (${t.tier})`, t: { kind: 'dest', key: t.id } });
    // A place scried (Stage M17): the circles and the towns known.
    if (sp && scriesPlace(sp)) for (const c of [...s.magic.high.far.live(), ...s.magic.high.far.knownTowns()]) out.push({ label: `Look on ${c.name}`, t: { kind: 'dest', key: `scry:${c.id}` } });
    // A wish (Stage M16): the boons and the spells it may grant.
    if (fc === 'wish') for (const w of s.magic.top.wishes()) out.push({ label: w.label, t: { kind: 'dest', key: w.key } });
    return out;
  }

  /** A place in words: how far and which way, and whether it is in sight. */
  private placeWords([x, y]: [number, number]): string {
    const g = this.play.session.game, dx = x - g.px, dy = y - g.py;
    if (!dx && !dy) return 'where you stand';
    const ns = dy < -Math.abs(dx) / 2 ? 'north' : dy > Math.abs(dx) / 2 ? 'south' : '';
    const ew = dx > Math.abs(dy) / 2 ? 'east' : dx < -Math.abs(dy) / 2 ? 'west' : '';
    const d = Math.max(Math.abs(dx), Math.abs(dy));
    return `${d} pace${d > 1 ? 's' : ''} ${ns}${ns && ew ? '-' : ''}${ew}${g.isVisible(x, y) ? '' : ', out of sight'}`;
  }

  /** The place chosen to cast at: set, and made the target. */
  pickPlace(x: number, y: number): void {
    this.state.place = [x, y];
    this.state.message = '';
    const i = this.aims().findIndex((a) => a.place);
    if (i >= 0) this.aimAt(i);
    this.state.version++;
  }

  /** Marks the target on the map. */
  mark(): void {
    const g = this.play.session.game, a = this.aims()[this.state.aim];
    const t = a?.t;
    g.cursor = !t || t.kind === 'self' || t.kind === 'named' || t.kind === 'item' || t.kind === 'tie' || t.kind === 'dest' ? null : t.kind === 'tile' ? [t.x, t.y] : [foeXY(t.f).x, foeXY(t.f).y];
    g.aiming = true;
    g.targets = [];
    this.play.session.redraw();
  }

  choose(i: number): void {
    if (i !== this.state.spell) this.state.picks = {};
    this.state.spell = i;
    this.state.message = '';
  }

  /**
   * What an element of the chosen spell may be cast over: the best known (''), each ingredient
   * carried known to answer it, each whose effects are not all known (a guess), and the pouch.
   */
  reagentChoices(el: string): string[] {
    const a = this.play.player, inv = a?.get(Inventory), m = a?.get(Alchemy);
    if (!a || !inv || !el) return [''];
    const out = [''];
    const known: string[] = [], guesses: string[] = [];
    for (const it of inv.d.items) {
      const ing = ingredientOfItem(it);
      if (!ing || (it.qty ?? 1) <= 0) continue;
      const kn = m?.knownOf(ing.id) ?? [], hit = answers(it, el);
      if (hit && kn.includes(hit.effect)) known.push(it.uid);
      else if (kn.length < ing.effects.length) guesses.push(it.uid);
    }
    out.push(...known, ...guesses);
    if (inv.d.items.some((i) => i.def === 'reagents' && (i.uses ?? 1) > 0)) out.push('pouch');
    return out;
  }

  /** Changes what an element of the chosen spell (its first, or second) is cast over, to the next choice. */
  cyclePick(n: number): void {
    const sp = this.spells()[this.state.spell], el = sp?.elements[n];
    if (!sp || !el || !sp.components.includes('ingredients')) return;
    const ch = this.reagentChoices(el), at = ch.indexOf(this.state.picks[el] ?? '');
    const next = ch[(at + 1) % ch.length];
    const picks = { ...this.state.picks };
    if (next) picks[el] = next;
    else delete picks[el];
    this.state.picks = picks;
    this.state.message = '';
    this.state.version++;
  }

  aimAt(i: number): void {
    this.state.aim = i;
    this.mark();
  }

  /** Casts the chosen spell at the chosen target (the window closes). */
  cast(): void {
    const e = this.entries()[this.state.spell], sp = e?.sp, a = this.aims()[this.state.aim];
    if (!sp || !a) return;
    if (e.item) {
      const why = this.play.session.magic.reach(sp, a.t).why;
      if (why) {
        this.state.message = why;
        return;
      }
      this.close();
      this.play.session.imbuing.useAt(e.item, a.t);
      return;
    }
    const p = this.play.session.magic.plan(sp, this.state.picks);
    if (p.why) {
      this.state.message = p.why;
      return;
    }
    const why = this.play.session.magic.reach(sp, a.t).why;
    if (why) {
      this.state.message = why;
      return;
    }
    this.close();
    this.play.session.magic.cast(sp, a.t, this.state.picks);
  }

  /** Learns a book's spell by heart (the window closes while it is studied). */
  study(): void {
    const sp = this.spells()[this.state.spell];
    if (!sp) return;
    const s = this.play.session;
    this.close();
    background(s.magic.study(sp).then(() => s.redraw()), 'studying');
  }

  /** A day at decoding a found spell (the window closes while it is read). */
  decode(): void {
    const sp = this.spells()[this.state.spell];
    if (!sp) return;
    const s = this.play.session;
    this.close();
    background(s.teaching.decodeDay(sp).then(() => s.redraw()), 'decoding');
  }

  /** The wanderer's servants (game/magic/servants.ts), in words. */
  servants(): string[] {
    void this.state.version;
    return this.play.session.servants.words();
  }

  /** The curses on the wanderer and their things (game/magic/cursing.ts), in words. */
  curses(): string[] {
    void this.state.version;
    return this.play.session.cursing.onWanderer().map((x) => `${x.item ? `On your ${itemName(x.item)}: ` : ''}${Cursing.words(x.c)}`);
  }

  /** The sigils window (Stage M7). */
  sigils(): void {
    this.close();
    this.play.manager?.push(new SigilsScreen(this.play));
  }

  /** The chosen spell's figure drawn (rules/sigils.ts sigilArt). */
  art(): SigilArt | null {
    const sp = this.spells()[this.state.spell];
    return sp ? spellArt(sp, this.play.player?.get(Identity)?.d.cultureName ?? 'mage') : null;
  }

  /** The imbuing window: laying a spell in a thing. */
  imbue(): void {
    this.close();
    this.play.showImbue();
  }

  /** Choosing a place on the map: the window put away until a tile is clicked, or Enter, Esc or P. */
  startPicking(): void {
    this.state.picking = true;
    const a = this.aims().find((x) => x.place);
    if (a && a.t.kind === 'tile') this.pickPlace(a.t.x, a.t.y);
  }

  stopPicking(): void {
    this.state.picking = false;
  }

  spellcraft(): void {
    this.close();
    this.play.showSpellcraft();
  }

  key(e: KeyboardEvent): boolean {
    const n = this.spells().length, m = this.aims().length;
    // Choosing a place with the keys: the arrows (and the number pad) move it; Enter casts; P or Esc stops.
    if (this.state.picking) {
      const d = PICK_DIR[e.code];
      const g = this.play.session.game, at = this.state.place ?? [g.px, g.py];
      if (d) this.pickPlace(at[0] + d[0], at[1] + d[1]);
      else if (e.code === 'Escape' || e.code === 'KeyP') this.state.picking = false;
      else if (e.code === 'Enter') this.cast();
      else return e.code !== 'Tab' ? false : (this.state.picking = false, this.aimAt((this.state.aim + 1) % Math.max(1, m)), true);
      return true;
    }
    if (e.code === 'KeyP') {
      this.startPicking();
      return true;
    }
    if (e.code === 'Escape' || (e.code === 'KeyA' && e.shiftKey)) this.close();
    else if (e.code === 'Enter') this.cast();
    else if (e.code === 'ArrowDown') this.choose((this.state.spell + 1) % Math.max(1, n));
    else if (e.code === 'ArrowUp') this.choose((this.state.spell - 1 + Math.max(1, n)) % Math.max(1, n));
    else if (e.code === 'Tab') this.aimAt((this.state.aim + 1) % Math.max(1, m));
    else if (e.code === 'KeyI') this.cyclePick(e.shiftKey ? 1 : 0);
    else return false;
    return true;
  }
}
