/**
 * Shapeshifting (docs/design/magic.md, Stage M8): a form taken by magic, by the wanderer or laid
 * on another. The rules are rules/shapes.ts; the spell's parts are rules/magic.ts (the focus form).
 *
 * - **Forms known:** a beast killed, butchered or tamed (a servant summoned), or a monster's
 *   carcass butchered (killed and studied), is known to the wanderer; only a form known may be
 *   taken (rules/magic.ts `whyNotCast`).
 * - **The wanderer in a form:** drawn as the beast; its pace, its teeth and claws for arms
 *   (rules/shapes.ts `formArms`, through rules/combat.ts `setArmsInstead`), its bulk against
 *   wounds, a monster's gifts and banes, its sight in the dark; no hands, speech or spells
 *   (screens/play.ts asks `handsWhy`). What is worn, held and carried falls, or melds, by the power.
 *   Beasts of its own kind pay it no mind; in a settlement, a dangerous beast raises the watch and
 *   sends the folk running; the law cannot know who did what (game/law/justice.ts).
 * - **Changing back:** when the spell ends, or at will (Shift+A; a fumbled change keeps the form
 *   some hours); past a day in a form, each day risks the mind slipping (rules/shapes.ts).
 * - **On another:** a beast becomes another for the spell's time; a person becomes a beast to the
 *   world (drawn as one, running from the wanderer, unable to fight or speak), resisted by
 *   Willpower, an assault where seen.
 *
 * Proposed numbers, to tune in play.
 */
import { SIZE_RANK, SPECIES_BY_ID, type Species } from '@worldforge/core/local/fauna';
import { Magic, Skills, Traits, type ShapeOn, type SpellData } from '../../actors/components/index';
import { Health, type WoundKind } from '../../actors/health';
import { check } from '../../actors/checks';
import { Inventory } from '../../actors/items/inventory';
import type { Item } from '../../actors/items/item';
import { setArmsInstead } from '../../rules/combat';
import { aForm, formArms, formBulk, formDarkSight, formGifts, formOf, formPace, formSkill, isMist, meldOf, slipChance, slipHours, takeable } from '../../rules/shapes';
import { isWatch } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import type { PlaySession } from '../session';
import { bearing, chebXY, compassWord } from '../../util';
import type { Struck } from '../combat/struck';

/** A person changed into a beast: the form, and until when. */
interface PersonShape {
  id: string;
  species: string;
  until: number;
}

export interface ShapesSave {
  known?: string[];
  people?: PersonShape[];
}

/** Whether a form frightens a town: a predator of a wolf's size or more, a monster, or a great beast that is not tame. */
const dangerous = (s: Species): boolean => !!s.monster || (s.diet === 'predator' && SIZE_RANK[s.size] >= 2) || (SIZE_RANK[s.size] >= 3 && s.temper !== 'tame' && s.temper !== 'timid');

/** A nose keen enough to smell beasts and people unseen (the species' smell, as its reach in tiles; Stage M10). */
const KEEN_NOSE = 12;

export class Shapes {
  /** The forms the wanderer knows (species ids), kept here and given to their magic when they have it. */
  private known = new Set<string>();
  /** People changed into beasts (by their id). */
  private people = new Map<string, PersonShape>();
  /** Those of a town who have already answered the wanderer's present form (by person id). */
  private answered = new Set<string>();

  constructor(private readonly s: PlaySession) {}

  /** Sets the wanderer's arms and their bulk's share of wounds while in a form (called once by the session). */
  install(): void {
    setArmsInstead((inv) => {
      const sp = this.species();
      if (!sp || inv !== this.s.player?.get(Inventory)) return null;
      return formArms(sp, this.s.player?.get(Traits)?.get('strength') ?? 10);
    });
  }

  private get g() {
    return this.s.game;
  }

  private magic(): Magic | undefined {
    return this.s.player?.get(Magic);
  }

  /** The form the wanderer is in, if any. */
  form(): ShapeOn | undefined {
    return this.magic()?.d.shape;
  }

  /** The species of the wanderer's form, if any. */
  species(): Species | undefined {
    const f = this.form();
    return f ? SPECIES_BY_ID.get(f.species) : undefined;
  }

  // ---- Forms known ---------------------------------------------------------------------------------

  /** The forms known (species ids). */
  knownForms(): string[] {
    return [...new Set([...this.known, ...(this.magic()?.d.forms ?? [])])];
  }

  /** A form comes to be known: a beast killed, butchered or tamed, a monster butchered. Told once, to a mage. */
  learn(speciesId: string, how: 'killed' | 'butchered' | 'tamed'): void {
    const sp = SPECIES_BY_ID.get(speciesId);
    if (!sp || !takeable(sp) || this.knownForms().includes(speciesId)) return;
    // A monster is known only from its body studied (butchered), not from the killing alone.
    if (sp.monster && how !== 'butchered') return;
    this.known.add(speciesId);
    const m = this.magic();
    if (m) {
      m.d.forms = [...new Set([...(m.d.forms ?? []), speciesId])];
      if (m.knows('focuses', 'form')) this.g.say(`You know the ways of ${aForm(sp)} now, well enough to take its form by magic.`);
    }
  }

  // ---- The spell -------------------------------------------------------------------------------------

  /** A spell of form cast: on oneself, or on those struck. Returns the telling. */
  apply(sp: SpellData, power: number, struck: Struck[], lasts: number): string {
    const form = formOf(sp);
    if (!form) return `You cast ${sp.name}, but no form comes to it.`;
    const told: string[] = [];
    for (const t of struck) {
      if (t.kind === 'self') told.push(this.take(sp, form, power, lasts));
      else if (this.s.magic.resists(t, power)) {
        told.push(`${t.kind === 'beast' ? `the ${t.a.s.name}` : t.r.p.given} shakes it off`);
        this.s.magic.aftermath(t, true);
      } else told.push(this.change(t, form, lasts));
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  /** Until when a form lasts (lasting: for good, an anchor spent; null: it will not hold). */
  private until(sp: SpellData, lasts: number): number | null {
    if (sp.duration === 'lasting') return this.s.placed.spendAnchor() ? -2 : null;
    return this.g.time + Math.max(60, Math.min(86400, lasts));
  }

  /** The wanderer takes a form. */
  private take(sp: SpellData, form: Species, power: number, lasts: number): string {
    const m = this.magic(), g = this.g, a = this.s.player;
    if (!m || !a) return 'nothing happens';
    if (m.d.shape) this.revert('again');
    const until = this.until(sp, lasts);
    if (until === null) return 'with nothing to anchor it, the change will not hold';
    const meld = meldOf(power);
    const inv = a.get(Inventory);
    // What falls (below power 6, all of it; from 6, what is held and the pack; at 9, nothing).
    let fell: Item[] = [], torn = 0;
    if (inv && meld !== 'all') {
      const goes = inv.d.items.filter((i) => i.loc && i.loc.at !== 'in' && (meld === 'none' || i.loc.at !== 'worn'));
      for (const it of goes) {
        // What is worn tears on a body bigger than a man's.
        if (it.loc?.at === 'worn' && SIZE_RANK[form.size] >= 3) {
          it.condition = Math.max(5, it.condition - 60);
          torn++;
        }
        fell = [...fell, ...inv.drop(it.uid)];
      }
      if (fell.length) g.ground.put(g.px, g.py, fell);
    }
    m.d.shape = { species: form.id, since: g.time, until, power, meld, spell: sp.name, ...(fell.length ? { dropped: { x: g.px, y: g.py, z: g.z, n: fell.length } } : {}) };
    m.formShare = (k) => this.share(k);
    this.answered.clear();
    a.changed();
    g.refresh();
    const things = meld === 'all' ? 'all you wear and carry goes into the change with you' : meld === 'worn' ? `what you wear goes into the change with you${fell.length ? ', and what you held and carried falls about your feet' : ''}` : fell.length ? `what you wore and carried falls about your feet${torn ? ', torn' : ''}` : '';
    return `your body twists and runs like wax, and you stand as ${aForm(form)}${things ? `; ${things}` : ''}${until === -2 ? ' (for good, until undone)' : ''}`;
  }

  /** Another takes a form. */
  private change(t: Struck, form: Species, lasts: number): string {
    const now = this.g.time, until = now + Math.max(60, Math.min(86400, lasts));
    if (t.kind === 'beast') {
      const was = t.a.shaped?.was ?? t.a.s;
      t.a.shaped = { was, until };
      t.a.s = form;
      t.a.fight = null;
      t.a.state = 'idle';
      return `the ${was.name} becomes ${aForm(form)}`;
    }
    if (t.kind !== 'person') return 'nothing happens';
    const r = t.r;
    this.people.set(r.p.id, { id: r.p.id, species: form.id, until });
    r.fight = null;
    this.s.magic.aftermath(t, true);
    r.fight = null;
    this.s.strife.flee(r, this.g, false);
    return `${r.p.given} becomes ${aForm(form)}, and runs`;
  }

  /** The form a person has been changed into, if any. */
  personForm(id: string): Species | undefined {
    const p = this.people.get(id);
    // Or a were in the beast's shape (Stage M17: game/magic/werefolk.ts).
    return p && (p.until > this.g.time) ? SPECIES_BY_ID.get(p.species) : this.s.magic.lycan.folk.formOf(id);
  }

  /** A person changed into a beast is called back to their own shape (Stage M15: Moonlight). */
  restorePerson(id: string): void {
    const p = this.people.get(id);
    if (p) p.until = this.g.time;
    // A were, called back until the night is over (Stage M17).
    else this.s.magic.lycan.folk.forceBack(id);
  }

  // ---- Changing back ---------------------------------------------------------------------------------

  /** Why the wanderer cannot change back now (null: they can, or are in no form). */
  whyNotBack(): string | null {
    const f = this.form();
    if (!f) return null;
    if ((f.lockedUntil ?? 0) > this.g.time) return 'The beast has hold of your mind, and you cannot find your way back to yourself yet.';
    return null;
  }

  /** The wanderer changes back at will (a few seconds; a fumble keeps the form for hours). */
  changeBack(): void {
    const f = this.form(), g = this.g, a = this.s.player;
    if (!f || !a) {
      g.say('You are in your own form.');
      return;
    }
    const why = this.whyNotBack();
    if (why) {
      g.say(why);
      return;
    }
    g.time += 4;
    const r = check(a, 'spell.transmutation', { difficulty: 15, now: g.time });
    if (r.grade === 'fumble') {
      const h = slipHours(1);
      f.lockedUntil = g.time + h * 3600;
      g.say(`You reach for your own shape, and it slips from you: the beast holds you for some ${h} hours yet. (Rolled ${r.roll}.)`, undefined, 'hurt');
      a.changed();
      return;
    }
    const t = this.revert('will');
    if (t) g.say(t);
  }

  /** The form ends: by the spell's end, at will, undone by magic, or taken again. Returns the telling. */
  revert(why: 'end' | 'will' | 'dispel' | 'again'): string | null {
    const m = this.magic(), f = m?.d.shape, g = this.g;
    if (!m || !f) return null;
    const sp = SPECIES_BY_ID.get(f.species);
    delete m.d.shape;
    this.s.player?.changed();
    g.refresh();
    if (why === 'again') return null;
    const where = f.dropped ? (f.dropped.x === g.px && f.dropped.y === g.py && f.dropped.z === g.z ? ' What fell from you lies at your feet.' : ' What fell from you lies where you changed.') : '';
    const how = why === 'end' ? 'The spell runs out' : why === 'dispel' ? 'The magic is undone' : 'You reach for your own shape';
    return `${how}, and the ${sp?.name ?? 'beast'}'s body gives you back your own.${f.meld === 'none' && !f.dropped ? '' : where}`;
  }

  // ---- In a form ------------------------------------------------------------------------------------

  /** Why the wanderer cannot do something that wants hands or speech now (null: they can). */
  handsWhy(): string | null {
    const s = this.species();
    return s ? `You cannot do that in the form of ${aForm(s)}: you have no hands, and no speech.` : null;
  }

  /** How much longer a step takes in the form (1 in one's own). */
  pace(): number {
    const s = this.species();
    return s ? formPace(s) : 1;
  }

  /** Whether the form flies (a bird's: Stage M10): over water, traps, hedges and fences. */
  flies(): boolean {
    // Or Flight (Stage M14: game/magic/third-rank.ts).
    return this.species()?.plan === 'bird' || this.s.magic.third.flying();
  }

  /** Whether the form is of mist (Stage M14: Body of Mist): it seeps through doors, bars and grates. */
  seeps(): boolean {
    return isMist(this.species());
  }

  /** Whether the form swims deep water at a walk (a beast that swims: Stage M10). */
  swims(): boolean {
    return !!this.species()?.swims;
  }

  /** How far the form smells beasts and people unseen (tiles; 0 for a dull nose: Stage M10). */
  scentReach(): number {
    const s = this.species();
    return s && s.smell >= KEEN_NOSE ? Math.round(s.smell) : 0;
  }

  /** The creatures smelt already (so that each is told once while it stays in the scent's reach). */
  private smelt = new Set<string>();

  /** A keen nose (Stage M10): beasts and people unseen within its reach, told as each comes into it. */
  private sniff(): void {
    const g = this.g, own = this.scentReach();
    // Or through a bonded beast's nose (Stage M17: A Beast's Eyes).
    const bond = this.bondNose();
    const r = Math.max(own, bond?.r ?? 0);
    if (!r || this.s.state.mode !== 'local') {
      this.smelt.clear();
      return;
    }
    const from = own >= (bond?.r ?? 0) ? { x: g.px, y: g.py } : { x: bond!.x, y: bond!.y };
    const now: string[] = [], told: string[] = [];
    const at = (x: number, y: number) => {
      const dx = x - g.px, dy = y - g.py, m = Math.round(Math.hypot(dx, dy) * 1.5);
      return `${m} m ${compassWord(bearing(dx, -dy))}`;
    };
    for (const a of this.s.fauna.all()) {
      if (a.health?.dead || a.servant || chebXY(a.x, a.y, from.x, from.y) > r) continue;
      now.push(a.id);
      if (!g.isVisible(a.x, a.y) && !this.smelt.has(a.id)) told.push(`${a.s.name} (${at(a.x, a.y)})`);
    }
    for (const p of this.s.people.all()) {
      if (p.z !== g.z || chebXY(p.x, p.y, from.x, from.y) > r) continue;
      now.push(`p:${p.p.id}`);
      if (!g.isVisible(p.x, p.y) && !this.smelt.has(`p:${p.p.id}`)) told.push(`a person (${at(p.x, p.y)})`);
    }
    this.smelt = new Set(now);
    if (told.length) g.say(`${own >= (bond?.r ?? 0) ? 'You' : 'Through your bonded beast, you'} smell ${told.slice(0, 3).join(', ')}${told.length > 3 ? `, and ${told.length - 3} more` : ''}.`);
  }
  /** The nose of a bonded beast (Stage M17: A Beast's Eyes), if it is keen: where it is, and its reach. */
  private bondNose(): { x: number; y: number; r: number } | null {
    const e = this.s.servants.bondEyes(), sp = this.s.servants.bondSpecies();
    return e && sp && sp.smell >= KEEN_NOSE ? { x: e[0], y: e[1], r: Math.round(sp.smell) } : null;
  }

  /** How far the form sees in the dark (tiles; 0 if not). */
  darkSight(): number {
    const s = this.species();
    return s && formDarkSight(s) ? 8 : 0;
  }

  /** The form's fighting and dodging over the wanderer's own: modifiers for a blow (0 if none). */
  fightEdge(): { attack: number; dodge: number } {
    const s = this.species(), sk = this.s.player?.get(Skills);
    if (!s || !sk) return { attack: 0, dodge: 0 };
    return formSkill(s, sk.effective('unarmed'), sk.effective('dodge'));
  }

  /** How much of a wound of a kind gets through the form (its bulk; a monster's ward and bane). */
  share(kind: WoundKind): number {
    const s = this.species();
    if (!s) return 1;
    // A form of mist (Stage M14): blows pass half through, fire not at all.
    if (isMist(s)) return kind === 'burn' ? 0 : 0.5;
    const gifts = formGifts(s);
    let k = formBulk(s);
    if (gifts.warded && kind !== 'burn') k *= 0.5;
    if (kind === 'burn' && gifts.weak.includes('fire')) k *= 2;
    return k;
  }

  /** The beasts and people drawn as beasts: the wanderer in a form, and those changed (for the map). */
  shown(): { x: number; y: number; species: string; facing: 'n' | 'e' | 's' | 'w' }[] {
    const g = this.g, out: { x: number; y: number; species: string; facing: 'n' | 'e' | 's' | 'w' }[] = [];
    const f = this.form();
    if (f) out.push({ x: g.px, y: g.py, species: f.species, facing: g.facing });
    for (const p of this.people.values()) {
      const r = this.s.people.person(p.id);
      if (r && r.present && r.z === g.z && p.until > g.time) out.push({ x: r.x, y: r.y, species: p.species, facing: r.facing });
    }
    // Werefolk in the beast's shape (Stage M17).
    for (const r of this.s.people.all()) {
      if (this.people.has(r.p.id) || !r.present || r.z !== g.z) continue;
      const w = this.s.magic.lycan.folk.formOf(r.p.id);
      if (w) out.push({ x: r.x, y: r.y, species: w.id, facing: r.facing });
    }
    return out;
  }

  /** Whether a person is drawn as a beast (left out of the people drawn). */
  hides(r: Resident): boolean {
    return !!this.personForm(r.p.id);
  }

  // ---- As time passes -----------------------------------------------------------------------------------

  tick(now: number, dt: number): void {
    const a = this.s.player, m = a?.get(Magic), f = m?.d.shape, g = this.g;
    // The forms known, given to magic newly had.
    if (m && this.known.size && this.known.size > (m.d.forms ?? []).filter((x) => this.known.has(x)).length) m.d.forms = this.knownForms();
    if (m) m.formShare = (k) => this.share(k);
    if (f && a) {
      // The spell runs out (not while a slipped mind holds the form).
      if (f.until >= 0 && f.until <= now && (f.lockedUntil ?? 0) <= now) {
        const t = this.revert('end');
        if (t) g.say(t);
      } else {
        // Past a day, each day risks the mind slipping.
        const days = Math.floor((now - f.since) / 86400);
        if (days >= 1 && (f.weighed ?? 0) < days) {
          f.weighed = days;
          const will = a.get(Traits)?.get('willpower') ?? 10;
          if (g.dice.random() < slipChance(days, will)) {
            f.lockedUntil = Math.max(f.lockedUntil ?? 0, now + slipHours(days) * 3600);
            g.say(`The ${SPECIES_BY_ID.get(f.species)?.name ?? 'beast'}'s mind closes over yours: for some hours you will not find your way back to yourself.`, undefined, 'hurt');
          }
        }
        // A monster's form keeps its gift of mending (not a burn, where fire is its bane).
        const sp = SPECIES_BY_ID.get(f.species);
        if (sp && formGifts(sp).regrows && dt > 0) {
          const h = a.get(Health), weak = formGifts(sp).weak.includes('fire');
          for (const w of h?.d.wounds ?? []) if (!w.ruin && !(weak && w.kind === 'burn')) w.sev = Math.max(0, w.sev - (dt / 600) * 2);
          if (h) h.d.wounds = h.d.wounds.filter((w) => w.sev > 0.2 || w.ruin);
        }
        if (sp && dangerous(sp)) this.alarm(sp, now);
        this.sniff();
      }
    }
    // A bonded beast's nose, out of any form (Stage M17).
    if (!f) this.sniff();
    // People changed: they keep from fights; their time up, they are themselves again.
    for (const p of [...this.people.values()]) {
      const r = this.s.people.person(p.id);
      if (p.until <= now) {
        this.people.delete(p.id);
        if (r?.present && g.isVisible(r.x, r.y)) g.say(`${r.p.given} stands up out of the ${SPECIES_BY_ID.get(p.species)?.name ?? 'beast'}'s shape, shaking.`);
        continue;
      }
      if (r?.fight) r.fight = null;
    }
  }

  /** A dangerous beast in a settlement: the watch near come to kill it; the folk near run. */
  private alarm(sp: Species, now: number): void {
    const g = this.g;
    if (this.s.state.mode !== 'local' || !this.s.justice.settlement()) return;
    for (const r of this.s.people.all()) {
      if (this.answered.has(r.p.id) || r.z !== g.z || r.plight || r.where === 'asleep' || !g.isVisible(r.x, r.y)) continue;
      const d = chebXY(r.x, r.y, g.px, g.py);
      if (isWatch(r) && d <= 14) {
        this.answered.add(r.p.id);
        if (r.fight?.foe !== 'player') this.s.strife.start(r, 'kill', 'player', now);
      } else if (!isWatch(r) && d <= 8 && !r.fight) {
        this.answered.add(r.p.id);
        this.s.strife.flee(r, g, true);
      }
    }
    void sp;
  }

  // ---- Saving -----------------------------------------------------------------------------------------

  export(): ShapesSave {
    return { known: [...this.known], people: [...this.people.values()] };
  }

  import(d: ShapesSave | undefined): void {
    this.known = new Set(d?.known ?? []);
    this.people = new Map((d?.people ?? []).map((p) => [p.id, p]));
  }
}
