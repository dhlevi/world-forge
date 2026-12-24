/**
 * What a person knows of magic and what magic lies on them (docs/design/magic.md, stage M1): the
 * parts learnt (elements, effects, emits), the spells memorised, and the spells at work on them
 * (wards, a light, the unseen veil, haste). The rules of magic are rules/magic.ts; casting is
 * game/magic/magic.ts. This keeps only the state, saved with the actor.
 */
import { Component } from '../actor';
import type { WoundKind } from '../health';

/** A ward of this power keeps its wounds off wholly (Stage M15: Elemental Immunity). */
export const IMMUNE_POWER = 8;

/** A spell as written and remembered: its parts and its power (rules/magic.ts works out the rest). */
export interface SpellData {
  name: string;
  effect: string;
  elements: string[];
  /** Water's form: flowing, frozen or mist. */
  form?: string;
  emit: string;
  duration: string;
  power: number;
  components: string[];
  /** A placed spell's condition (docs/design/magic.md, Stage M4): when it goes off, and for whom (anyone, or anyone but the caster). */
  when?: 'cross' | 'open' | 'dusk' | 'dawn';
  who?: 'all' | 'others';
  /** A curse (Bind with Curse): its kind (core nature/curses.ts) and how it may be lifted. */
  curse?: { type: string; lift: CurseLift };
  /** What on the target it works on (Stage M6: the hair, the face...), and the direction for one that has one. */
  focus?: string;
  dir?: 'grow' | 'shed';
  /** The form a spell of form takes (Stage M8): a species id. */
  shape?: string;
  /** A trigger (Stage M10; rules/conditions.ts): cast now, it goes off when this happens. */
  trigger?: 'hurt' | 'foe' | 'dusk' | 'dawn' | 'strike' | 'delay';
  /** How long a spell set to go off after a while waits (seconds; Stage M16: Waiting Fire). */
  wait?: number;
  /** A spell granted by a wish (Stage M16): cast once, whatever its parts and difficulty, then gone. */
  wished?: boolean;
  /** An ending (Stage M10): its work ends sooner, when this happens (and with it, it may last until then). */
  ends?: 'struck' | 'dawn' | 'dusk' | 'leave';
  /** Its pushing draws towards the caster instead (Stage M11: Lightning Lash): Harm or Shape with force or wind. */
  toward?: boolean;
  /** The trait a spell raises (Stage M13: the focus a trait). */
  trait?: string;
  /** Whom a spell over an area reaches (Stage M15: the mass spells): only the caster's allies, or only their foes. */
  only?: 'allies' | 'foes';
}

/** How a curse laid by magic may be lifted, besides by magic (rules/cursing.ts). */
export type CurseLift = 'moon' | 'gift' | 'blessing' | 'death' | 'magic';

/** A curse lying on someone or something (game/magic/cursing.ts). */
export interface CurseOn {
  /** Its kind (core nature/curses.ts), and how it may be lifted. */
  type: string;
  lift: CurseLift;
  /** Who laid it: a name, and a resident's id (the wanderer: 'player'). */
  by: string;
  byId?: string;
  /** When it was laid (game seconds), and when it passes of itself (a Nightmare's night), if it does. */
  at: number;
  until?: number;
}

/** A spell at work on the one who bears it. */
export interface SpellState {
  /** What it does: a ward, a light, dark sight, the unseen veil, silence, haste, warmth, a slow healing. */
  kind: 'ward' | 'light' | 'darksight' | 'unseen' | 'silence' | 'haste' | 'warm' | 'regen' | 'mindward' | 'counter' | 'levitate' | 'featherfall'
    // Stage M9 (game/magic/spell-effects.ts): slowed by a spell, a ward against spells of some properties, a burden lightened, a harming aura.
    | 'slowed' | 'spellward' | 'lighten' | 'aura'
    // Stage M10: held fast and blinded by a spell.
    | 'held' | 'blinded'
    // Stage M11: lights made and held, that keep their places about the caster as they go; guidance for the next check.
    | 'lights' | 'guided'
    // Stage M12: a booming voice; every tongue understood; a beast's senses shared.
    | 'voice' | 'tongues' | 'bond'
    // Stage M13: a blur; a trait raised (`trait`); grown or shrunk (`dir`).
    | 'blur' | 'trait' | 'size'
    // Stage M14: a flicker (Flicker), flight (Fly), daylight, the weather kept off, water breathed, a storm called (held), and the unseen seen.
    | 'flicker' | 'flight' | 'daylight' | 'weatherward' | 'waterbreath' | 'calling' | 'spiritsight'
    // Stage M15: a harming spell held (it strikes again), a gaze held (Evil Eye), a lantern of moonlight, true seeing, armour that bites back, the way found.
    | 'beam' | 'eyebite' | 'lantern' | 'truesight' | 'armour' | 'pathfound'
    // Stage M16: time stopped, an image projected, invulnerable, a body of iron, the strain of a wish, a Waking Nightmare held.
    | 'timestop' | 'image' | 'invulnerable' | 'ironbody' | 'wishstrain' | 'weird'
    // Stage M17: a phantasm laid on the bearer by a hostile mage.
    | 'phantasm';
  /** When it ends (game seconds); -1 while held (the caster's concentration keeps it). */
  until: number;
  power: number;
  /** The spell's name, for the telling. */
  spell: string;
  /** A ward: the kinds of wound it lessens. */
  wounds?: WoundKind[];
  /** The properties of the spell that laid it (Stage M9): what a spell ward wards against, an aura's, and what Unbind of a property ends. */
  props?: string[];
  /** Its ending (Stage M10), and when it was laid (for "until struck"). */
  ends?: SpellData['ends'];
  since?: number;
  /** A bond (Stage M12: A Beast's Eyes): the servant whose senses are shared (its record's id). */
  beast?: string;
  /** A trait raised (Stage M13: Heighten), and the way a size went (Enlarge/Reduce). */
  trait?: string;
  dir?: 'grow' | 'shed';
  /** A harming spell held (Stage M15): the spell, and where it strikes (a place, or the one it follows). */
  beam?: { sp: SpellData; x: number; y: number; z: number | null; foe?: string };
  /** Where an image stands (Stage M16: Send a Likeness); those a Waking Nightmare holds (by key). */
  at?: { x: number; y: number; z: number | null };
  held?: string[];
}

export interface MagicData {
  elements: string[];
  effects: string[];
  emits: string[];
  /** The focuses learnt (Stage M6). */
  focuses?: string[];
  spells: SpellData[];
  states: SpellState[];
  /** The curses on the bearer (docs/design/magic.md, Stage M4). */
  curses?: CurseOn[];
  /** The forms known, to be taken by magic (Stage M8): species ids. */
  forms?: string[];
  /** The form the bearer is in (Stage M8; game/magic/shapes.ts), if any. */
  /** The power to wish lost (Stage M16): it never comes back. */
  wishLost?: boolean;
  shape?: ShapeOn;
}

/** A form taken by magic (Stage M8): the species, since and until when (-2: for good), the power, what melded. */
export interface ShapeOn {
  species: string;
  since: number;
  until: number;
  power: number;
  meld: 'none' | 'worn' | 'all';
  spell: string;
  /** A slipped mind keeps the form until then, whatever the bearer wishes. */
  lockedUntil?: number;
  /** Days past the first already weighed for the mind slipping. */
  weighed?: number;
  /** Where things fell at the change, to be told of. */
  dropped?: { x: number; y: number; z: number | null; n: number };
}

export class Magic extends Component {
  static readonly key = 'magic';
  /** How much of a wound of a kind gets through the form the bearer is in (set by game/magic/shapes.ts). */
  formShare?: (kind: WoundKind) => number;
  constructor(public d: MagicData) {
    super();
  }

  static empty(): MagicData {
    return { elements: [], effects: [], emits: [], spells: [], states: [] };
  }

  /** Whether a part is known (an element, an effect or an emit). */
  knows(kind: 'elements' | 'effects' | 'emits' | 'focuses', id: string): boolean {
    return (this.d[kind] ?? []).includes(id);
  }

  learn(kind: 'elements' | 'effects' | 'emits' | 'focuses', id: string): void {
    const list = (this.d[kind] ??= []);
    if (!list.includes(id)) list.push(id);
    this.touched();
  }

  /** Remembers a spell (replacing one of the same name). */
  memorise(s: SpellData): void {
    this.d.spells = [...this.d.spells.filter((x) => x.name !== s.name), { ...s, elements: [...s.elements], components: [...s.components] }];
    this.touched();
  }

  /** The spells at work now. */
  active(now: number): SpellState[] {
    return this.d.states.filter((s) => s.until < 0 || s.until > now);
  }

  has(kind: SpellState['kind'], now: number): SpellState | undefined {
    return this.active(now).filter((s) => s.kind === kind).sort((a, b) => b.power - a.power)[0];
  }

  /** Lays a spell on (one of a kind at a time: the stronger stays, or the newer at the same power). */
  add(s: SpellState): void {
    const same = (x: SpellState) => x.kind === s.kind && (s.kind !== 'ward' || x.wounds?.join() === s.wounds?.join()) && (s.kind !== 'spellward' && s.kind !== 'aura' || x.props?.join() === s.props?.join());
    this.d.states = [...this.d.states.filter((x) => !same(x)), s];
    this.touched();
  }

  /** Ends spells at work: all, or those of a kind; returns how many. */
  end(kind?: SpellState['kind']): number {
    const before = this.d.states.length;
    this.d.states = this.d.states.filter((s) => kind !== undefined && s.kind !== kind);
    if (this.d.states.length !== before) this.touched();
    return before - this.d.states.length;
  }

  /** Ends the held spells (the caster's concentration broken); returns their names. */
  breakHeld(): string[] {
    const held = this.d.states.filter((s) => s.until < 0).map((s) => s.spell);
    if (held.length) {
      this.d.states = this.d.states.filter((s) => s.until >= 0);
      this.touched();
    }
    return held;
  }

  /** Lets go of spells whose time is up; returns their names. */
  prune(now: number): string[] {
    const gone = this.d.states.filter((s) => s.until >= 0 && s.until <= now).map((s) => s.spell);
    if (gone.length) {
      this.d.states = this.d.states.filter((s) => s.until < 0 || s.until > now);
      this.touched();
    }
    return gone;
  }

  /** How much of a wound of a kind gets through a ward (1: all of it), at a time. */
  ward(kind: WoundKind, now: number): number {
    let share = 1;
    // Invulnerable (Stage M16): nothing lands at all.
    if (this.has('invulnerable', now)) return 0;
    // A body of iron (Stage M16) turns blows and fire.
    for (const s of this.active(now)) if (s.kind === 'ironbody' && ['bruise', 'cut', 'stab', 'crush', 'burn'].includes(kind)) share = Math.min(share, 0.25);
    // A ward of power 8 or more keeps the wound off wholly (Stage M15: Elemental Immunity).
    for (const s of this.active(now)) if (s.kind === 'ward' && s.wounds?.includes(kind)) share = Math.min(share, s.power >= IMMUNE_POWER ? 0 : Math.max(0.2, 1 - s.power * 0.08));
    // A form taken (Stage M8; game/magic/shapes.ts sets the share it lets through by its bulk and gifts).
    if (this.d.shape) share *= this.formShare?.(kind) ?? 1;
    return share;
  }

  toJSON(): MagicData {
    return JSON.parse(JSON.stringify(this.d));
  }

  static fromJSON(d: MagicData): Magic {
    return new Magic({ ...Magic.empty(), ...(d ?? {}) });
  }
}
