/**
 * The spells of the seventh, eighth and ninth ranks (docs/design/magic.md, Stage M16), held by the
 * casting (game/magic/magic.ts, `Spellcasting.top`).
 *
 * - **Before the parts' work** (`work`): Pointing Death, Send a Likeness, Grow Anew, Resurrection,
 *   a second body (Second Body), Empty the Mind, a body of iron, Invulnerability, a prismatic wall, Stop Time,
 *   the The Keening, a Waking Nightmare, and a wish.
 * - **After it** (`after`): plants withering (Great Withering), and a burning cloud that drifts
 *   (Burning Cloud).
 * - **Waiting Fire:** a spell set to go off after a while (`delay`), stronger for waiting.
 * - **Hooks:** the wanderer waking in their second body when they die (game/body-care.ts), the world
 *   standing still (game/session.ts), the image's eyes (game/session-wiring.ts), the feebleminded who
 *   cannot talk (game/town/conversation.ts), a priest who raises the dead for a fee.
 *
 * Proposed numbers, to tune in play.
 */
import { OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { Identity, Magic, Traits, type SpellData } from '../../actors/components/index';
import { Health } from '../../actors/health';
import { Illness } from '../../actors/illness';
import { Inventory } from '../../actors/items/inventory';
import type { Item } from '../../actors/items/item';
import { anchorOf } from '../../rules/imbuing';
import { FIFTH_RANK, FIRST_RANK, FOURTH_RANK, SECOND_RANK, SIXTH_RANK, THIRD_RANK, EIGHTH_RANK, SEVENTH_RANK } from '../../rules/cantrips';
import {
  BOONS, CLONE_GROWS, FEEBLE_CHECK, FEEBLE_S, RAISE_DAYS, STOP_PER, STOP_S, TEMPLE_FEE, topAfterOf, topWorkOf, WISH_DAYS, WISH_LOST, WISH_YEARS,
} from '../../rules/top-rank';
import { cap, chebXY } from '../../util';
import type { PlacedPerson } from '../../worker/protocol';
import type { Resident } from '../../world/population';
import type { Spellcasting, SpellTarget, Struck } from './magic';
import type { PlaySession } from '../session';

/** A second body growing or grown: where (lon/lat), and from when it is ready. */
interface Clone {
  lon: number;
  lat: number;
  ready: number;
}

/** A spell waiting to go off (Waiting Fire). */
interface Waiting {
  sp: SpellData;
  power: number;
  x: number;
  y: number;
  z: number | null;
  from: number;
  at: number;
}

export interface TopRankSave {
  clone?: Clone;
  feeble?: [string, { until: number; next: number }][];
  regrow?: number;
}

/** The ones a wish may copy: every spell of the eighth rank or lower (the cantrips are not worth a wish). */
export const WISHABLE = (): SpellData[] => [...FIRST_RANK, ...SECOND_RANK, ...THIRD_RANK, ...FOURTH_RANK, ...FIFTH_RANK, ...SIXTH_RANK, ...SEVENTH_RANK, ...EIGHTH_RANK].filter((x) => x.focus !== 'wish');

export class TopRank {
  /** The wanderer's second body, if one is growing. */
  clone: Clone | null = null;
  /** The feebleminded (by a person's id): until when, and when they next try to throw it off. */
  private feeble = new Map<string, { until: number; next: number }>();
  /** When the wanderer's lost parts grow back (Grow Anew), if they will. */
  private regrow = -1;
  private waiting: Waiting[] = [];
  /** A drifting cloud: the made things of its fire, and when it next drifts. */
  private clouds: { made: Set<import('./magic').Made>; next: number }[] = [];
  private last6 = 0;

  constructor(private readonly s: PlaySession, private readonly mc: Spellcasting) {}

  private get g() {
    return this.s.game;
  }

  private magic(): Magic | undefined {
    return this.s.player?.get(Magic);
  }

  // ---- Before the parts' work ---------------------------------------------------------------------

  /** A spell's own work of the top ranks, before the parts' (null: none). */
  work(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number], props: Set<string>): string | null {
    const lasts = this.mc.lasts(sp);
    const others = struck.filter((x) => x.kind !== 'self');
    void props;
    switch (topWorkOf(sp, power)) {
      case 'finger': return others.length ? this.deathOn(sp, power, others, true) : null;
      case 'wail': return this.deathOn(sp, power, others, false);
      case 'image': return this.image(sp, power, at);
      case 'regenerate': return this.regenerate(sp, power, struck.length ? struck : [{ kind: 'self' }], lasts);
      case 'resurrect': return this.resurrect(sp, at, false);
      case 'clone': return this.growClone(sp);
      case 'feeble': return others.length ? this.feebleMind(sp, power, others) : null;
      case 'iron': {
        const until = lasts < 0 ? -1 : this.g.time + Math.max(60, lasts);
        this.mc.state({ kind: 'ironbody', until, power, spell: sp.name });
        this.mc.state({ kind: 'slowed', until: until < 0 ? this.g.time + 3600 : until, power, spell: sp.name });
        return `You cast ${sp.name}: your skin greys and hardens, and your body is living iron, heavy and slow.`;
      }
      case 'invulnerable':
        this.mc.state({ kind: 'invulnerable', until: -1, power, spell: sp.name });
        return `You cast ${sp.name}: a stillness settles on you that nothing can break while you hold it.`;
      case 'prism': return `You cast ${sp.name}: a wall of split light blazes up in all its colours (${this.s.magic.fx.lay('prism', tiles.length ? tiles : [at], power, Math.max(60, lasts))} paces).`;
      case 'timestop': {
        this.mc.state({ kind: 'timestop', until: this.g.time + STOP_S + STOP_PER * power, power, spell: sp.name });
        return `You cast ${sp.name}: the world stops. Nothing moves but you.`;
      }
      case 'weird': return this.weird(sp, power, others);
      case 'wish': return this.wish(sp);
    }
    return null;
  }

  /** Death outright on a failed resisting (Constitution), a grievous withering else; Pointing Death raises a person it kills. */
  private deathOn(sp: SpellData, power: number, others: Struck[], raise: boolean): string {
    const g = this.g, told: string[] = [];
    if (!raise) this.s.people.hearPlayer(g, { x: g.px, y: g.py, z: g.z, loud: 120, kind: 'shout', what: 'a wail that stops the heart' });
    for (const t of others) {
      const h = this.mc.healthOf(t);
      if (!h || h.dead) continue;
      if (this.resistsBody(t, power)) {
        h.hurt({ kind: 'bruise', sev: 4 + power * 1.2, part: 'torso', cause: 'a withering of death', now: g.time });
        told.push(`${this.mc.nameOf(t)} withers, but lives`);
      } else {
        h.die(raise ? 'the finger of death' : 'a wail of the dead');
        told.push(`${this.mc.nameOf(t)} falls dead`);
      }
      const [x, y] = t.kind === 'person' ? [t.r.x, t.r.y] : t.kind === 'beast' ? [t.a.x, t.a.y] : [g.px, g.py];
      this.mc.aftermath(t, true);
      // Pointing Death: a person it kills rises to serve, for a day.
      if (raise && h.dead && t.kind === 'person') {
        const r = this.s.servants.raise({ name: sp.name, effect: 'bind', elements: ['death'], emit: 'touch', duration: 'day', power, components: ['signs'] }, power, [x, y], 86400);
        if (/rises to serve/.test(r)) told.push('and rises again to serve you');
      }
    }
    return `You cast ${sp.name}: ${told.join('; ') || 'it finds no one'}.`;
  }

  /** Whether a body resists death: Constitution against the power (a beast by its size). */
  private resistsBody(t: Struck, power: number): boolean {
    if (t.kind === 'self') return true;
    if (t.kind === 'beast') return this.mc.resists(t, power);
    const con = t.r.actor.get(Traits)?.get('constitution') ?? 10;
    return this.g.dice.random() < Math.max(0.05, Math.min(0.9, (con * 5 - power * 4) / 100 + 0.2));
  }

  /** Send a Likeness: an image of the wanderer at a place, held. */
  private image(sp: SpellData, power: number, at: [number, number]): string {
    const g = this.g;
    if (!g.map.passable(at[0], at[1])) return `You cast ${sp.name}, but there is no room there for your image.`;
    this.mc.state({ kind: 'image', until: -1, power, spell: sp.name, at: { x: at[0], y: at[1], z: g.z } });
    this.draw(at, power);
    return `You cast ${sp.name}: an image of you stands ${chebXY(at[0], at[1], g.px, g.py)} paces off, and you see through its eyes.`;
  }

  /** The image draws foes to it, and is shown (a mote of light where it stands). Returns how many it drew. */
  private draw(at: [number, number], power: number): number {
    const g = this.g, now = g.time;
    let n = 0;
    for (const r of this.s.people.all()) if (r.z === g.z && r.fight?.foe === 'player' && chebXY(r.x, r.y, at[0], at[1]) <= 10 && !this.mc.resists({ kind: 'person', r }, power)) {
      r.spellbound = { kind: 'held', until: now + 6 };
      n++;
    }
    if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) if (a.fight && !a.servant && chebXY(a.x, a.y, at[0], at[1]) <= 10) {
      a.fight = null;
      a.spell = { kind: 'calmed', until: now + 6 };
      n++;
    }
    this.mc.place(at[0], at[1], 'mote', now + 7, { under: true });
    return n;
  }

  /** Where the image stands, to see from (game/session-wiring.ts). */
  imageAt(): [number, number] | null {
    const st = this.magic()?.has('image', this.g.time);
    return st?.at && st.at.z === this.g.z ? [st.at.x, st.at.y] : null;
  }

  /** Grow Anew: healing fast for its time, and the lost parts grown back by its end. */
  private regenerate(sp: SpellData, power: number, on: Struck[], lasts: number): string {
    const g = this.g, until = g.time + Math.max(600, lasts < 0 ? 3600 : lasts), told: string[] = [];
    for (const t of on) {
      if (t.kind === 'self') {
        this.mc.state({ kind: 'regen', until, power, spell: sp.name });
        if (this.s.health()?.d.lost.length) this.regrow = until;
        told.push('your flesh knits as you watch');
      } else if (t.kind === 'person') {
        const m = t.r.actor.get(Magic) ?? t.r.actor.add(new Magic(Magic.empty()));
        m.add({ kind: 'regen', until, power, spell: sp.name });
        const h = this.mc.healthOf(t);
        if (h) h.d.lost = [];
        told.push(`${this.mc.nameOf(t)}'s flesh knits as you watch`);
      } else this.mc.healthOf(t)?.d.wounds.splice(0);
    }
    return `You cast ${sp.name}: ${told.join('; ') || 'it heals what it touches'}.`;
  }

  // ---- The dead brought back ------------------------------------------------------------------------

  /** A person's body lying at or beside a place, dead few enough days. */
  private bodyAt(at: [number, number]): { x: number; y: number; it: Item } | null {
    const g = this.g;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const x = at[0] + dx, y = at[1] + dy;
      const it = g.ground.at(x, y).find((i) => i.def === 'corpse' && i.dead?.person);
      if (it) return { x, y, it };
    }
    const carried = this.s.player?.get(Inventory)?.d.items.find((i) => i.def === 'corpse' && i.dead?.person);
    return carried ? { x: g.px, y: g.py, it: carried } : null;
  }

  /** Resurrection: by the spell (a gem of quality spent), or by a priest (paid). Returns the telling. */
  resurrect(sp: SpellData | null, at: [number, number], temple: boolean): string {
    const g = this.g, name = sp ? `You cast ${sp.name}` : 'The priest prays over the body';
    const b = this.bodyAt(at);
    if (!b) return `${name}, but there is no one's body here to bring back.`;
    if (g.time - (b.it.dead?.at ?? 0) > RAISE_DAYS * 86400) return `${name}, but they are too long dead: the soul has gone too far to call back.`;
    let spent = '';
    if (!temple) {
      const inv = this.s.player?.get(Inventory);
      const gem = inv?.d.items.filter((i) => (anchorOf(i)?.grade ?? -1) >= 2 && anchorOf(i)?.anchor === 'gem').sort((a, c) => anchorOf(a)!.grade - anchorOf(c)!.grade)[0];
      if (!gem) return `${name}, but it asks a gem of quality to spend, and you carry none.`;
      if (gem.qty > 1) gem.qty--;
      else inv!.drop(gem.uid);
      spent = ' The gem in your hand turns to dust.';
    }
    const p = b.it.dead!.person as PlacedPerson, id = b.it.dead!.id;
    // The body and what was on it: what they carried is laid down beside them.
    const inv = this.s.player?.get(Inventory);
    const tree = inv?.d.items.includes(b.it) ? inv.drop(b.it.uid) : g.ground.take(b.x, b.y, b.it.uid);
    const [, ...things] = tree;
    for (const it of things) if (it.loc && 'parent' in it.loc && it.loc.parent === b.it.uid) g.ground.put(b.x, b.y, [it, ...things.filter((k) => this.under(k, it.uid, things))]);
    this.s.people.dead.delete(id);
    const r = this.s.people.bring(p, g, { x: b.x, y: b.y, z: g.z }, 0, 2, () => g.dice.random());
    if (r) {
      const h = this.mc.healthOf({ kind: 'person', r });
      h?.hurt({ kind: 'bruise', sev: 3, part: 'torso', cause: 'death, lately', now: g.time });
      this.s.people.opinions.add(r.p.id, r.p.name, 'brought them back from death', 40, g.time, 120);
    }
    g.refresh();
    return `${name}: breath comes back into ${p.given}, and ${p.female ? 'she' : 'he'} sits up, weak and wondering.${spent}`;
  }

  /** Whether a thing lies within another (by its parent's uid), among things taken up together. */
  private under(it: Item, uid: string, all: Item[]): boolean {
    let p = it.loc && 'parent' in it.loc ? it.loc.parent : undefined;
    for (let i = 0; p && i < 20; i++) {
      if (p === uid) return true;
      const up = all.find((x) => x.uid === p);
      p = up?.loc && 'parent' in up.loc ? up.loc.parent : undefined;
    }
    return false;
  }

  /** A priest's offer to raise the dead (game/town/conversation.ts): the option, if there is a body. */
  templeOffer(r: Resident): { label: string; why: string | null } | null {
    if (!/priest|abbot|abbess|bishop/i.test(r.p.trade)) return null;
    if (!this.bodyAt([this.g.px, this.g.py])) return null;
    const money = this.s.player?.get(Inventory)?.money() ?? 0;
    return { label: `Will you bring this one back from death? (${TEMPLE_FEE} copper)`, why: money < TEMPLE_FEE ? 'You have not the coin.' : null };
  }

  /** The priest raises the dead, for the fee. */
  templeRaise(): string {
    const inv = this.s.player?.get(Inventory);
    if (!inv?.pay(TEMPLE_FEE)) return 'You have not the coin.';
    return this.resurrect(null, [this.g.px, this.g.py], true);
  }

  /** Second Body: a second body begun where the wanderer stands. */
  private growClone(sp: SpellData): string {
    const g = this.g;
    if (g.z !== null) return `You cast ${sp.name}, but a second body will not grow below the ground.`;
    if (this.clone) return `You cast ${sp.name}, but you have a second body already.`;
    const spent = this.s.placed.spendAnchor();
    if (!spent) return `You cast ${sp.name}, but with nothing to anchor it, the body will not take.`;
    const [lon, lat] = this.s.party();
    this.clone = { lon, lat, ready: g.time + CLONE_GROWS };
    return `You cast ${sp.name}: the ${spent} sinks into a cocoon of flesh that will grow, over ${CLONE_GROWS / 86400} days, into a body like your own.`;
  }

  /** The wanderer has died (game/body-care.ts): if a second body is grown, they wake in it. Returns whether they did. */
  wake(): boolean {
    const g = this.g, c = this.clone, a = this.s.player;
    if (!c || c.ready > g.time || !a) return false;
    this.clone = null;
    // All they had falls where they died.
    const inv = a.get(Inventory);
    for (const it of [...(inv?.d.items ?? [])]) if (!it.loc || !('parent' in it.loc)) {
      const tree = inv!.drop(it.uid);
      if (tree.length) g.ground.put(g.px, g.py, tree);
    }
    const h = a.get(Health);
    if (h) h.d = Health.fresh(h.d.kg ?? 70);
    const ill = a.get(Illness);
    if (ill) ill.d.cases = [];
    const m = a.get(Magic);
    if (m) {
      m.d.states = [];
      delete m.d.shape;
    }
    if (g.z !== null) g.setFloor(null);
    this.s.toLocalAt(c.lon, c.lat);
    a.changed();
    g.say('Darkness, and then breath: you wake in your second body, naked and new, far from where you fell.', undefined, 'hurt');
    return true;
  }

  // ---- The mind broken ------------------------------------------------------------------------------

  private feebleMind(sp: SpellData, power: number, others: Struck[]): string {
    const g = this.g, told: string[] = [];
    for (const t of others) {
      this.mc.aftermath(t, true);
      if (this.mc.resists(t, power)) {
        told.push(`${this.mc.nameOf(t)} holds on to their wits`);
        continue;
      }
      if (t.kind === 'person') {
        this.feeble.set(t.r.p.id, { until: g.time + FEEBLE_S, next: g.time + FEEBLE_CHECK });
        t.r.hushed = g.time + FEEBLE_S;
        t.r.fight = null;
        told.push(`${this.mc.nameOf(t)}'s eyes go empty, and ${t.r.p.female ? 'she' : 'he'} mumbles nonsense`);
      } else if (t.kind === 'beast') {
        t.a.fight = null;
        t.a.spell = { kind: 'calmed', until: g.time + 3600 };
        told.push(`${this.mc.nameOf(t)} wanders dully off`);
      }
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  /** Whether a person's mind is broken now (game/town/conversation.ts asks). */
  feebleminded(r: Resident): boolean {
    return (this.feeble.get(r.p.id)?.until ?? 0) > this.g.time;
  }

  /** Unbind with the Mind lifts a broken mind from those struck (game/magic/magic.ts calls it). Returns how many. */
  mend(struck: Struck[]): number {
    let n = 0;
    for (const t of struck) if (t.kind === 'person' && this.feeble.delete(t.r.p.id)) {
      t.r.hushed = undefined;
      n++;
    }
    return n;
  }

  // ---- A Waking Nightmare ---------------------------------------------------------------------------------------

  private weird(sp: SpellData, power: number, others: Struck[]): string {
    const keys = others.map((t) => (t.kind === 'person' ? `p:${t.r.p.id}` : t.kind === 'beast' ? t.a.id : '')).filter(Boolean);
    this.mc.state({ kind: 'weird', until: -1, power, spell: sp.name, held: keys });
    this.last6 = this.g.time;
    const n = this.fears(power, keys);
    return `You cast ${sp.name}: shapes of terror rise before those about the place${n ? `, and ${n} of them cr${n > 1 ? 'y' : 'ies'} out` : ''}.`;
  }

  /** The Waking Nightmare at work: each held either shakes it off, or is terrified and wounded in mind. Returns how many it took. */
  private fears(power: number, keys: string[]): number {
    const g = this.g, st = this.magic()?.has('weird', g.time);
    let n = 0;
    for (const k of [...keys]) {
      const t = this.find(k);
      if (!t) continue;
      if (this.mc.resists(t, power)) {
        if (st?.held) st.held = st.held.filter((x) => x !== k);
        continue;
      }
      this.mc.healthOf(t)?.hurt({ kind: 'bruise', sev: 1 + power * 0.4, part: 'head', cause: 'terror', now: g.time });
      if (t.kind === 'person') this.s.strife.flee(t.r, g);
      else if (t.kind === 'beast') this.s.fauna.scare(t.a, g);
      this.mc.aftermath(t, true);
      n++;
    }
    return n;
  }

  private find(k: string): Struck | null {
    if (k.startsWith('p:')) {
      const r = this.s.people.person(k.slice(2));
      return r && r.present && r.z === this.g.z ? { kind: 'person', r } : null;
    }
    const a = [...this.s.fauna.all()].find((x) => x.id === k && !x.health?.dead);
    return a ? { kind: 'beast', a } : null;
  }

  // ---- A wish ----------------------------------------------------------------------------------------

  /** The wishes to choose from (the cast window's places far off): the boons, the towns known, and the spells. */
  wishes(): { key: string; label: string }[] {
    return [
      ...Object.entries(BOONS).filter(([k]) => k !== 'place').map(([k, v]) => ({ key: `boon:${k}`, label: `Wish: ${v}` })),
      ...this.s.magic.high.far.knownTowns().map((t) => ({ key: `boon:place:${t.id}`, label: `Wish: to stand in ${t.name}` })),
      ...WISHABLE().map((x) => ({ key: `spell:${x.name}`, label: `Wish for a spell: ${x.name}` })),
    ];
  }

  private wish(sp: SpellData): string {
    const g = this.g, a = this.s.player, m = this.magic(), key = this.mc.high.dest ?? '';
    if (!a || !m) return `You cast ${sp.name}, but nothing answers.`;
    let got = '', years: number = WISH_YEARS.boon;
    if (key.startsWith('spell:')) {
      const want = WISHABLE().find((x) => x.name === key.slice(6));
      if (!want) return `You cast ${sp.name}, but you name no spell.`;
      m.d.spells.push({ ...want, elements: [...want.elements], components: [...want.components], name: `${want.name} (wished)`, wished: true });
      years = WISH_YEARS.spell;
      got = `${want.name} comes into your mind, whole, to be cast once`;
    } else if (key === 'boon:heal') {
      const h = a.get(Health);
      if (h) {
        h.d.wounds = [];
        h.d.cond = {};
        h.d.blood = Health.bloodMaxFor(h.d.kg ?? 70);
      }
      const ill = a.get(Illness);
      if (ill) ill.d.cases = [];
      got = 'every wound closes and every sickness leaves you';
    } else if (key === 'boon:curses') {
      m.d.curses = [];
      for (const it of a.get(Inventory)?.d.items ?? []) delete it.curse;
      got = 'every curse on you and what you carry falls away';
    } else if (key === 'boon:limb') {
      const h = a.get(Health);
      const fitted = Object.values(h?.d.fitted ?? {});
      if (h) {
        h.d.lost = [];
        h.d.fitted = {};
      }
      for (const it of fitted) a.get(Inventory)?.stow(it);
      got = 'what you had lost of your body is whole again';
    } else if (key === 'boon:coin') {
      a.get(Inventory)?.earn(1000);
      got = 'your purse grows heavy with a thousand copper';
    } else if (key.startsWith('boon:place:')) {
      const t = this.s.magic.high.far.knownTowns().find((x) => x.id === key.slice(11));
      if (!t) return `You cast ${sp.name}, but you name no place you know.`;
      if (g.z !== null) g.setFloor(null);
      this.s.toLocalAt(t.lon, t.lat);
      got = `the world turns, and you stand in ${t.name}`;
    } else return `You cast ${sp.name}, but you wish for nothing: choose a wish when you cast it.`;
    // The cost: years of life, a week of weakness, and perhaps the power itself.
    const id = a.get(Identity);
    if (id) id.d.age += years;
    this.mc.state({ kind: 'wishstrain', until: g.time + WISH_DAYS * 86400, power: 1, spell: sp.name });
    let lost = '';
    if (g.dice.random() < 1 / WISH_LOST) {
      m.d.focuses = (m.d.focuses ?? []).filter((f) => f !== 'wish');
      m.d.wishLost = true;
      lost = ' And something in you breaks: you know you will never wish again.';
    }
    a.changed();
    return `You cast ${sp.name}: ${got}. It costs you: you feel ${years > 1 ? `${years} years` : 'a year'} older, and worn to the bone.${lost}`;
  }

  // ---- Waiting Fire ------------------------------------------------------------------------

  /** A spell set to go off after a while, at the place it was sent. Returns the telling. */
  delay(sp: SpellData, power: number, t: SpellTarget, at: [number, number]): string {
    const g = this.g, wait = sp.wait ?? 12;
    void t;
    this.waiting.push({ sp: { ...sp, trigger: undefined, wait: undefined }, power, x: at[0], y: at[1], z: g.z, from: g.time, at: g.time + wait });
    this.mc.place(at[0], at[1], 'mote', g.time + wait, { under: true });
    return `You cast ${sp.name}: a bead of it floats to the place and hangs there, glowing brighter, for ${wait} seconds.`;
  }

  // ---- After the parts' work -------------------------------------------------------------------------

  after(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number], props: Set<string>): string[] {
    const out: string[] = [];
    const adds = new Set(topAfterOf(sp));
    // Unbind with the Mind mends a mind broken by Empty the Mind.
    if (sp.effect === 'unbind' && props.has('mental') && this.mend(struck)) out.push('a broken mind mends');
    void power;
    if (adds.has('wilt')) {
      const g = this.g, dead = objectId('tree_dead');
      let trees = 0, herbs = 0;
      for (const [x, y] of tiles.length ? tiles : [at]) {
        const o = OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name ?? '';
        if (dead !== undefined && o.startsWith('tree') && o !== 'tree_dead' && o !== 'tree_burnt' && o !== 'tree_trunk') {
          g.map.setObjectAt(x, y, g.z, dead);
          trees++;
        }
        if (this.s.herbs.wither(x, y)) herbs++;
      }
      if (trees || herbs) {
        g.refresh();
        out.push(`the green things there wither${trees ? ` (${trees} tree${trees > 1 ? 's' : ''} dead)` : ''}`);
      }
    }
    if (adds.has('drift')) {
      const now = this.g.time, set = new Set(this.mc.made.filter((m) => m.zone && m.until > now && tiles.some(([x, y]) => x === m.x && y === m.y)));
      if (set.size) {
        this.clouds.push({ made: set, next: now + 6 });
        out.push('the cloud begins to drift away from you');
      }
    }
    return out;
  }

  // ---- Time stopped ----------------------------------------------------------------------------------

  /** Whether the world stands still now (game/session.ts holds back the people and beasts). */
  stopped(): boolean {
    return !!this.magic()?.has('timestop', this.g.time);
  }

  /** Harming or touching another ends a time stopped (game/fights.ts, and a spell's harm). */
  breakStop(): void {
    const m = this.magic();
    if (m?.has('timestop', this.g.time) && m.end('timestop')) this.s.say('You touch the world, and it moves again.');
  }

  // ---- As time passes -----------------------------------------------------------------------------

  tick(now: number): void {
    const g = this.g, m = this.magic(), a = this.s.player;
    // A spell waiting goes off.
    for (const w of [...this.waiting]) {
      if (w.at > now) continue;
      this.waiting = this.waiting.filter((x) => x !== w);
      if (w.z !== g.z || this.s.state.mode !== 'local') continue;
      const power = Math.min(10, w.power + Math.min(2, Math.floor((w.at - w.from) / 6)));
      const r = this.mc.reach(w.sp, { kind: 'tile', x: w.x, y: w.y });
      if (r.why) continue;
      const text = this.mc.apply(w.sp, power, r.struck, r.tiles, [w.x, w.y], 'success');
      g.say(`${cap(w.sp.name)} goes off! ${text.replace(/^You cast [^:;.]+[:;.] ?/, '').replace(/^./, (c) => c.toUpperCase())}`);
      g.effect({ kind: 'flash', x: w.x, y: w.y, color: 0xffa040 });
    }
    // Lost parts grow back.
    if (this.regrow >= 0 && this.regrow <= now) {
      this.regrow = -1;
      const h = a?.get(Health);
      if (h?.d.lost.length) {
        h.d.lost = [];
        a?.changed();
        g.say('What you had lost of your body has grown back.');
      }
    }
    // The feebleminded: a Willpower check each week, and an end after a month.
    for (const [id, f] of [...this.feeble]) {
      if (f.until <= now) {
        this.feeble.delete(id);
        continue;
      }
      if (f.next > now) continue;
      f.next = now + FEEBLE_CHECK;
      const r = this.s.people.person(id);
      const will = r?.actor.get(Traits)?.get('willpower') ?? 10;
      if (g.dice.random() < will / 40) {
        this.feeble.delete(id);
        if (r) r.hushed = undefined;
      }
    }
    // A burning cloud drifts away from the caster.
    for (const c of [...this.clouds]) {
      const live = [...c.made].filter((x) => this.mc.made.includes(x) && x.until > now);
      if (!live.length) {
        this.clouds = this.clouds.filter((x) => x !== c);
        continue;
      }
      if (c.next > now) continue;
      c.next = now + 6;
      const moved = new Set<import('./magic').Made>();
      for (const x of live) {
        const nx = x.x + Math.sign(x.x - g.px), ny = x.y + Math.sign(x.y - g.py), zone = x.zone, until = x.until;
        this.mc.unmake(x);
        if (zone && this.mc.place(nx, ny, OBJECT_TILES[x.obj]?.name ?? 'spell_flames', until, { under: true, zone })) {
          const nm = this.mc.made.find((y) => y.x === nx && y.y === ny && y.z === g.z);
          if (nm) moved.add(nm);
        }
      }
      c.made = moved;
      g.refresh();
    }
    if (now - this.last6 >= 6) {
      this.last6 = now;
      const im = m?.has('image', now);
      if (im?.at && im.at.z === g.z) this.draw([im.at.x, im.at.y], im.power);
      const wd = m?.has('weird', now);
      if (wd?.held?.length) {
        const n = this.fears(wd.power, wd.held);
        if (n) g.say(`The Weird holds ${n}: they cry out at what they see.`);
      }
    }
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): TopRankSave {
    return { ...(this.clone ? { clone: this.clone } : {}), ...(this.feeble.size ? { feeble: [...this.feeble] } : {}), ...(this.regrow >= 0 ? { regrow: this.regrow } : {}) };
  }

  import(d: TopRankSave | undefined): void {
    this.clone = d?.clone ?? null;
    this.feeble = new Map(d?.feeble ?? []);
    this.regrow = d?.regrow ?? -1;
    this.waiting = [];
    this.clouds = [];
  }
}

