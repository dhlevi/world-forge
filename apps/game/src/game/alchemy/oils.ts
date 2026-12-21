/**
 * Oils and thrown things at play (docs/design/alchemy.md, Stage A3; rules/oils.ts):
 *
 * - **Coating** (the inventory, on an oil): its harm goes on an edged weapon (three wounding blows)
 *   or on up to ten arrows, bolts or throwing blades (one hit each). **Rubbing it on:** its kind
 *   effects on the wanderer, with no toxicity.
 * - **A coated blow or missile** that wounds delivers the coat into the body struck (game/fights.ts
 *   calls `onBlow` and `onMissile`); poisoning a person where it is seen is a crime of its own.
 * - **Thrown flasks and pots** burst where they break (game/fights.ts calls `burst`): a potion on the
 *   one struck and at half on those beside; a fire-pot's flames about it for some seconds; a
 *   grenade's blast, heard far off, beasts fleeing it. A fire-pot and a grenade want a flame to
 *   light them (a light in hand, a fire beside, or a flint).
 * - **Making** black powder, fire-pots and grenades (the brewing window).
 * - **The law:** where poison is forbidden, the watch's search finds it (game/law/reputation.ts).
 */
import { Health, type HealthWound } from '../../actors/health';
import { chanceFor, check } from '../../actors/checks';
import { defOf, itemName, makeItem, type Item } from '../../actors/items/item';
import { objectId, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { coatable, coatFrom, deliver, blastAt, FIRE_POT, GRENADE, harmOf, kindOf, MAKE, MAKES, type MakeDef } from '../../rules/oils';
import { healthOf } from '../../world/folk-fight';
import type { Foe } from '../foes';
import type { Struck } from '../magic/magic';
import { FieldWork } from '../field/fieldwork';
import { chebXY } from '../../util';
import { FLOUR_R, FLOUR_S } from '../../rules/loose-ends';

/** A tile aflame from a fire-pot: until when, and what object stood there (to put back). */
interface Flame {
  x: number;
  y: number;
  z: number | null;
  until: number;
  obj: number | null;
  was: number;
}

/** Things that must be lit to be thrown. */
const LIT = new Set(['fire_pot', 'grenade']);
/** Words of the poisons delivered, to know a poisoning (as against a kind flask). */
const POISONING = /poison|venom|sickness|numbing|drowsing|raving/;

export class Oils extends FieldWork {
  private flames: Flame[] = [];
  private flamesAt = 0;

  // ---- Coating ---------------------------------------------------------------------------------------

  /** The things carried an oil can coat: edged weapons, and stacks of arrows, bolts or throwing blades. */
  coatables(): Item[] {
    return (this.inv?.d.items ?? []).filter((i) => i.loc?.at !== 'worn' && coatable(i, defOf(i)));
  }

  /** Why an oil cannot coat a thing (null: it can). */
  whyNotCoat(oil: Item, it: Item): string | null {
    if (oil.potion?.base !== 'oil') return 'Only an oil goes on a weapon.';
    if (!harmOf(oil.potion).length) return 'There is no harm in this oil to put on a weapon: rub it on instead.';
    if (!coatable(it, defOf(it))) return 'Only an edged weapon, or arrows, bolts or throwing blades, take a coat.';
    return null;
  }

  /** Coats a weapon or a stack of missiles with an oil (the flask used; half a minute). Returns the telling. */
  coat(oil: Item, it: Item): string {
    const why = this.whyNotCoat(oil, it);
    if (why) return why;
    const inv = this.inv!, on = coatable(it, defOf(it))!;
    let target = it;
    // Up to ten of a stack: the rest kept apart, uncoated.
    const rest = on === 'missiles' && it.qty > 10 ? inv.split(it.uid, it.qty - 10) : null;
    target.coat = coatFrom(oil.potion!, on);
    if (rest) {
      delete rest.coat;
      if (inv.stow(rest)) this.g.ground.put(this.g.px, this.g.py, [rest]);
    }
    this.takeOne(oil);
    this.g.time += 30;
    this.s.player?.changed();
    target = inv.get(target.uid) ?? target;
    return `You work the ${oil.potion!.name} into ${on === 'blade' ? `the edge of your ${itemName({ ...target, coat: undefined })}: it will hold for three wounding blows` : `the heads of ${itemName({ ...target, coat: undefined })}: one hit each`}.`;
  }

  /** Rubs an oil's kind effects on the skin (no toxicity; the flask used). Returns the telling. */
  rubOn(oil: Item): string {
    const p = oil.potion;
    if (!p || p.base !== 'oil') return 'Only an oil is rubbed on.';
    const kind = kindOf(p);
    if (!kind.length) return 'There is nothing in this oil to do you good; it would only burn.';
    this.takeOne(oil);
    this.g.time += 30;
    const felt = kind.map((e) => this.s.alchemy.apply(e.id, e.str * 0.8));
    this.s.player?.changed();
    return `You rub the ${p.name} into your skin: ${felt.join(' ')}`;
  }

  private takeOne(it: Item): void {
    const inv = this.inv;
    if (!inv) return;
    if (it.qty > 1) it.qty -= 1;
    else inv.drop(it.uid);
  }

  // ---- What a coat does ----------------------------------------------------------------------------

  /** A wounding blow with a weapon: its coat into the body struck (a dose spent). Returns the telling, or null. */
  onBlow(f: Foe, weapon: Item | null, wounds: HealthWound[], h: Health): string | null {
    const c = weapon?.coat;
    if (!c || !wounds.some((w) => w.kind !== 'bruise' && w.kind !== 'fracture')) return null;
    const took = deliver(h, c.effects, c.poison, 1, this.g.time);
    c.doses -= 1;
    if (c.doses <= 0) delete weapon!.coat;
    this.s.player?.changed();
    return this.told(f, took, `The oil on your ${itemName({ ...weapon!, coat: undefined })}`);
  }

  /** A coated missile that wounded: its coat into the body struck (and gone from it). Returns the telling, or null. */
  onMissile(f: Foe, missile: Item, wounds: HealthWound[], h: Health): string | null {
    const c = missile.coat;
    if (!c || !wounds.some((w) => w.kind !== 'bruise' && w.kind !== 'fracture')) return null;
    const took = deliver(h, c.effects, c.poison, 1, this.g.time);
    delete missile.coat;
    return this.told(f, took, `The oil on the ${itemName({ ...missile, qty: 1, coat: undefined })}`);
  }

  /** What a delivery came to, in words; a person poisoned where it is seen is a crime. */
  private told(f: Foe, took: string[], what: string): string {
    const name = f.kind === 'beast' ? `the ${f.a.s.name}` : f.r.p.given;
    if (f.kind === 'person' && took.some((t) => POISONING.test(t))) this.s.justice.crime('poisoning', f.r);
    return took.length ? `${what} gets into the wound: ${took.join(', ')} takes hold of ${name}.` : `${what} gets into the wound, but ${name} shrugs it off.`;
  }

  // ---- Thrown flasks and pots -----------------------------------------------------------------------

  /** Why a thing cannot be thrown now (a fire-pot or a grenade unlit, with nothing to light it); null if it can. */
  whyNotThrow(it: Item): string | null {
    if (!LIT.has(it.def)) return null;
    if (this.s.heldLight() || this.s.crafting.stock().fire || this.inv?.d.items.some((i) => i.def === 'flint')) return null;
    return `You have nothing to light the ${itemName({ ...it, qty: 1 })} with: a light in hand, a fire beside you, or a flint.`;
  }

  /** The seconds it takes to light a thing to be thrown (a flint is slower than a flame to hand). */
  lightSeconds(it: Item): number {
    if (!LIT.has(it.def)) return 0;
    return this.s.heldLight() || this.s.crafting.stock().fire ? 1 : 4;
  }

  /** Whether a thrown thing bursts where it breaks. */
  bursts(it: Item): boolean {
    // And flour, a pinch of which shows the unseen (docs/design/magic.md, Stage M17).
    return LIT.has(it.def) || (it.def === 'brew' && !!it.potion) || it.def === 'flour';
  }

  /**
   * A thrown flask or pot bursts where it ended (`struck`: the one it struck, if any). Returns the
   * telling. Those it harms are answered for: a beast or person killed, a person struck is an assault.
   */
  burst(it: Item, at: [number, number], struck: Foe | null): string {
    const g = this.g, z = g.z;
    // Flour (Stage M17): it hangs in the air and clings to the unseen.
    if (it.def === 'flour') {
      let n = 0;
      for (const p of this.s.people.all()) if (p.z === z && chebXY(p.x, p.y, at[0], at[1]) <= FLOUR_R && this.s.magic.third.unseen(p)) {
        this.s.magic.third.reveal(p.p.id, FLOUR_S);
        n++;
      }
      g.effect({ kind: 'flash', x: at[0], y: at[1], color: 0xf0ece0 });
      return n ? `The flour puffs into a cloud, and settles on ${n > 1 ? `${n} shapes` : 'a shape'} that had not been there to see.` : 'The flour puffs into a white cloud, and settles on nothing.';
    }
    if (it.def === 'brew' && it.potion) {
      const p = it.potion, told: string[] = [];
      for (const t of this.around(at, 1)) {
        // Splashed, one unseen by magic shows for a while (docs/design/magic.md, Stage M14).
        if (t.kind === 'person') this.s.magic.third.reveal(t.r.p.id, 120);
        const share = struck && same(t, struck) ? 1 : 0.5;
        const h = this.healthOf(t);
        if (!h || h.d.dead) continue;
        const took = deliver(h, p.effects, p.poison, share, g.time);
        if (!took.length) continue;
        const name = t.kind === 'self' ? 'you' : t.kind === 'beast' ? `the ${t.a.s.name}` : t.r.p.given;
        told.push(`${name} (${took.join(', ')})`);
        if (t.kind === 'person' && took.some((x) => POISONING.test(x))) this.s.justice.crime('poisoning', t.r);
        if (t.kind !== 'self') this.s.magic.aftermath(t, harmOf(p).length > 0);
      }
      g.effect({ kind: 'flash', x: at[0], y: at[1], color: 0x80c060 });
      return `The ${p.name} splashes over ${told.length ? '' : 'the ground'}${told.join('; ')}.`;
    }
    if (it.def === 'fire_pot') {
      const told: string[] = [];
      for (const t of this.around(at, FIRE_POT.radius)) {
        const [tx, ty] = this.posOf(t), d = chebXY(tx, ty, at[0], at[1]);
        if (this.burn(t, d ? FIRE_POT.burst * 0.6 : FIRE_POT.burst, 'the flames of a fire-pot')) told.push(t.kind === 'self' ? 'you' : t.kind === 'beast' ? `the ${t.a.s.name}` : t.r.p.given);
      }
      for (let dy = -FIRE_POT.radius; dy <= FIRE_POT.radius; dy++) for (let dx = -FIRE_POT.radius; dx <= FIRE_POT.radius; dx++) this.kindle(at[0] + dx, at[1] + dy, z, g.time + FIRE_POT.seconds);
      this.flamesAt = g.time;
      g.refresh();
      return `The pot bursts, and flames sheet over the ground about it${told.length ? `, catching ${told.join(' and ')}` : ''}.`;
    }
    if (it.def === 'grenade') {
      const told: string[] = [];
      for (const t of this.around(at, GRENADE.radius)) {
        const [tx, ty] = this.posOf(t), d = chebXY(tx, ty, at[0], at[1]);
        const h = this.healthOf(t);
        if (!h) continue;
        const made = blastAt(d).flatMap((w) => h.hurt({ ...w, now: g.time }));
        if (!made.length) continue;
        told.push(t.kind === 'self' ? 'you' : t.kind === 'beast' ? `the ${t.a.s.name}` : t.r.p.given);
        if (t.kind === 'self') this.s.player?.changed();
        else this.s.magic.aftermath(t, true);
      }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) g.effect({ kind: 'flash', x: at[0] + dx, y: at[1] + dy, color: 0xffd080 });
      // Heard far off; beasts flee it; people look to it.
      this.s.people.hearPlayer(g, { x: at[0], y: at[1], z, loud: GRENADE.loud, kind: 'shout', what: 'a thunderclap' });
      if (z === this.s.fauna.lv) for (const a of [...this.s.fauna.all()]) if (chebXY(a.x, a.y, at[0], at[1]) <= GRENADE.scares && !a.health?.dead && !a.servant) this.s.fauna.scare(a, g);
      return `The grenade bursts with a roar and a flash${told.length ? `: the blast and its sherds catch ${told.join(', ')}` : ''}.`;
    }
    return '';
  }

  /** Those about a tile within a distance (the wanderer, people, beasts on this level). */
  private around(at: [number, number], r: number): Struck[] {
    const g = this.g, out: Struck[] = [];
    const near = (x: number, y: number) => chebXY(x, y, at[0], at[1]) <= r;
    if (near(g.px, g.py)) out.push({ kind: 'self' });
    if (this.s.state.mode !== 'local') return out;
    for (const p of this.s.people.all()) if (p.z === g.z && near(p.x, p.y)) out.push({ kind: 'person', r: p });
    if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) if (!a.health?.dead && near(a.x, a.y)) out.push({ kind: 'beast', a });
    return out;
  }

  private posOf(t: Struck): [number, number] {
    return t.kind === 'self' ? [this.g.px, this.g.py] : t.kind === 'beast' ? [t.a.x, t.a.y] : [t.r.x, t.r.y];
  }

  private healthOf(t: Struck): Health | null {
    if (t.kind === 'self') return this.s.health() ?? null;
    if (t.kind === 'beast') return this.s.fauna.healthOf(t.a, this.g.time);
    return healthOf(t.r, this.g.time);
  }

  /** A burn on one caught in flames; whether it wounded. */
  private burn(t: Struck, sev: number, cause: string): boolean {
    const h = this.healthOf(t);
    if (!h || sev <= 0.05) return false;
    const made = h.hurt({ kind: 'burn', sev, cause, now: this.g.time });
    if (t.kind === 'self') this.s.player?.changed();
    else if (made.length) this.s.magic.aftermath(t, true);
    return made.length > 0;
  }

  /** Sets a tile aflame for a while (a fire shown there, where nothing stands in the way). */
  private kindle(x: number, y: number, z: number | null, until: number): void {
    const g = this.g, fire = objectId('campfire');
    // What will burn there catches (docs/design/weather-and-world.md, X5b: game/weather/fires.ts).
    if (z === null && this.s.fires.ignite(x, y)) {
      this.flames.push({ x, y, z, until, obj: null, was: 0 });
      return;
    }
    if (!g.map.loaded(x, y) || !g.map.passable(x, y)) {
      this.flames.push({ x, y, z, until, obj: null, was: 0 });
      return;
    }
    const was = g.map.objectAt(x, y, z);
    const free = was === 0 || OBJECT_TILES[was]?.name === 'none';
    if (free && fire !== undefined) g.map.setObjectAt(x, y, z, fire);
    this.flames.push({ x, y, z, until, obj: free && fire !== undefined ? fire : null, was });
  }

  /** As time passes: those standing in the flames burn; the flames die down. */
  tick(now: number): void {
    if (!this.flames.length) return;
    const dt = Math.max(0, Math.min(10, now - this.flamesAt));
    this.flamesAt = now;
    const g = this.g;
    if (dt > 0) {
      const lit = this.flames.filter((f) => f.until > now && f.z === g.z);
      const seen = new Set<string>();
      for (const f of lit) for (const t of this.around([f.x, f.y], 0)) {
        const key = t.kind === 'self' ? 'self' : t.kind === 'beast' ? t.a.id : t.r.p.id;
        if (seen.has(key)) continue;
        seen.add(key);
        if (this.burn(t, FIRE_POT.perSecond * dt, 'flames') && t.kind === 'self') g.say('The flames lick at you!', undefined, 'hurt');
      }
    }
    for (const f of this.flames.filter((x) => x.until <= now)) {
      if (f.obj !== null && g.map.loaded(f.x, f.y) && g.map.objectAt(f.x, f.y, f.z) === f.obj) g.map.setObjectAt(f.x, f.y, f.z, f.was);
    }
    const before = this.flames.length;
    this.flames = this.flames.filter((x) => x.until > now);
    if (this.flames.length !== before) g.refresh();
  }

  // ---- Making ----------------------------------------------------------------------------------------

  /** What goes into a thing made, found among what is carried (null for each not carried). */
  private found(m: MakeDef): (Item | null)[] {
    const items = this.inv?.d.items ?? [];
    return m.ins.map((x) => items.find((i) => (x.ing ? this.s.alchemy.ingredientOf(i)?.id === x.ing : i.def === x.def && (!x.stuff || i.stuff === x.stuff))) ?? null);
  }

  /** The things that can be made, with what is lacking and why not. */
  makes(): { id: string; name: string; ins: string; why: string | null; chance: number }[] {
    const a = this.s.player;
    return MAKES.map((m) => {
      const why = this.whyNotMake(m.id);
      const chance = a ? chanceFor(a, 'alchemy', { difficulty: m.difficulty }).chance : 0;
      return { id: m.id, name: m.name, ins: m.ins.map((x) => x.name).join(', ') + (m.mortar ? ', with a mortar' : ''), why, chance };
    });
  }

  whyNotMake(id: string): string | null {
    const m = MAKE.get(id);
    if (!m || !this.inv) return 'There is no such thing to make.';
    const lack = m.ins.filter((_, i) => !this.found(m)[i]).map((x) => x.name);
    if (lack.length) return `You lack ${lack.join(' and ')}.`;
    if (m.mortar && !this.s.alchemy.apparatus().mortar) return 'You need a mortar and pestle to grind it.';
    return null;
  }

  /** Makes one (the time spent at it, an Alchemy check). Returns the telling. */
  async make(id: string): Promise<string> {
    const why = this.whyNotMake(id);
    if (why) return why;
    const m = MAKE.get(id)!, a = this.s.player!;
    if (!(await this.spend(m.minutes * 60, `Making a ${m.name.toLowerCase()}`))) return `You leave the ${m.name.toLowerCase()} unfinished.`;
    const r = check(a, 'alchemy', { difficulty: m.difficulty, now: this.g.time });
    const ins = this.found(m);
    const roll = `(Alchemy: rolled ${r.roll} against ${r.chance}.)`;
    if (r.grade === 'fumble') {
      for (const it of ins) if (it) this.takeOne(it);
      if (m.flare) a.get(Health)?.hurt({ kind: 'burn', sev: m.flare.sev, region: m.flare.region, cause: `a flare of black powder`, now: this.g.time });
      a.changed();
      return `${m.flare?.text ?? 'It goes wrong, and what went into it is spoilt.'} ${roll}`;
    }
    if (!r.ok) {
      // A failure spoils the powder ground (black powder), or only wastes the time (a pot put together).
      if (m.mortar) for (const it of ins) if (it) this.takeOne(it);
      a.changed();
      return `${m.mortar ? 'The powder will not come right: it is damp and lumpy, and you throw it out.' : 'It will not come right; you take it apart to try again.'} ${roll}`;
    }
    for (const it of ins) if (it) this.takeOne(it);
    const made = makeItem(m.makes);
    if (m.potion) made.potion = { ...m.potion, effects: m.potion.effects.map((e) => ({ ...e })) };
    this.stow([made]);
    return `You make ${itemName(made, true)}. ${roll}`;
  }
}

/** Whether a struck one is a foe. */
function same(t: Struck, f: Foe): boolean {
  return (t.kind === 'beast' && f.kind === 'beast' && t.a === f.a) || (t.kind === 'person' && f.kind === 'person' && t.r === f.r);
}

