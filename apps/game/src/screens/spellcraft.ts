/**
 * The spellcrafting window (from the cast window; docs/design/magic.md, stage M1; game/magic/magic.ts):
 * a new spell put together from the parts the wanderer knows (an effect, one or two elements and
 * Water's form, an emit, a duration, the components, a power), with its school, complexity, chance
 * and cost worked out as it is made, a name proposed from its parts (which the player may change),
 * and the time it takes to work out and write in the spell book.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { background } from '../app/errors';
import { Identity, Magic, type CurseLift, type SpellData } from '../actors/components';
import { CURSE_DOES, curseInfo, LAYABLE, LIFTS, WHEN_WORDS } from '../rules/cursing';
import { ENDS_WORDS, ONLY_KINDS, TRIGGER_WORDS } from '../rules/conditions';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { formPower, MIST } from '../rules/shapes';
import { spellArt, spellFigure, type SigilArt } from '../rules/sigils';
import { describeSpell, type SpellLine } from '../rules/spell-words';
import { COMPONENTS, DURATIONS, EFFECTS, ELEMENTS, EMITS, FOCUSES, complexity, element, partsWords, school, towardable } from '../rules/magic';
import type { PlayScreen } from './play';
import SpellcraftView from './views/SpellcraftView.vue';

export class SpellcraftScreen extends Screen {
  readonly view = SpellcraftView;
  popup = true;
  readonly state = reactive({
    effect: 'harm', el1: '', el2: '', el3: '', form: 'flowing', emit: 'target', duration: 'instant', power: 2,
    components: ['verbal', 'signs'] as string[], name: '', named: false, message: '', version: 0,
    /** A trigger and an ending (Stage M10; rules/conditions.ts): '' for none. */
    trigger: '' as SpellData['trigger'] | '', ends: '' as SpellData['ends'] | '',
    /** Its pushing drawn towards the caster (Stage M11); the trait a spell of the focus a trait raises (Stage M13). */
    toward: false,
    trait: 'strength',
    /** Whom a spell over an area reaches (Stage M15): '' for all within it. */
    only: '' as SpellData['only'] | '',
    /** How long a spell that goes off after a while waits (Stage M16), in seconds. */
    wait: 12,
    when: 'cross' as NonNullable<SpellData['when']>, who: 'all' as NonNullable<SpellData['who']>, curse: 'ill-luck', lift: 'gift' as CurseLift, focus: '', dir: 'grow' as 'grow' | 'shed', shape: '',
    trace: { key: '', next: 0, misses: 0, on: false, last: -1, drawn: [] as [number, number][] },
    /** The window's page: the spell's parts, or tracing its figure (from play, 13 December 2026). */
    tab: 'parts' as 'parts' | 'figure',
  });

  constructor(readonly play: PlayScreen) {
    super();
    const m = play.session.magic.magic();
    this.state.effect = m?.d.effects[0] ?? 'harm';
    this.state.el1 = m?.d.elements[0] ?? '';
    this.state.emit = m?.d.emits.includes('target') ? 'target' : m?.d.emits[0] ?? 'self';
  }

  private known(): Magic['d'] | undefined {
    return this.play.session.magic.magic()?.d;
  }

  /** The parts to choose from: those known (and every duration and component). */
  /** The forms known (Stage M8; game/magic/shapes.ts), for a spell of form: each with the power it needs. */
  shapes(): { id: string; name: string; power: number }[] {
    // A form of mist (Stage M14) is known to all who work misted Water and the Spirit.
    return [MIST, ...this.play.session.shapes.knownForms()].map((id) => SPECIES_BY_ID.get(id)).filter((x) => !!x).map((x) => ({ id: x!.id, name: x!.name, power: formPower(x!) })).sort((a, b) => a.power - b.power || a.name.localeCompare(b.name));
  }

  /** The focuses known that serve the chosen effect and elements (Stage M6), and the directions of the one chosen. */
  focuses(): { list: { id: string; name: string }[]; dirs: string[] } {
    const s = this.state, k = this.known();
    const els = [s.el1, s.el2, s.el3].filter(Boolean);
    const list = FOCUSES.filter((f) => k?.focuses?.includes(f.id) && f.effects.includes(s.effect) && els.some((e) => f.elements.includes(e))).map((f) => ({ id: f.id, name: f.name }));
    return { list, dirs: list.some((f) => f.id === s.focus) ? FOCUSES.find((f) => f.id === s.focus)?.dirs ?? [] : [] };
  }

  /** Whether the spell's pushing may be drawn towards the caster instead (Stage M11). */
  canToward(): boolean {
    const s = this.state;
    return towardable({ effect: s.effect, elements: [s.el1, s.el2, s.el3].filter(Boolean), form: s.form });
  }

  /** A placed spell's conditions, and a curse's kinds and liftings (Stage M4). */
  terms(): { placed: boolean; only: boolean; curse: boolean; whens: { id: string; name: string }[]; curses: { id: string; name: string }[]; lifts: { id: string; name: string }[]; triggers: { id: string; name: string }[]; endings: { id: string; name: string }[]; conditions: boolean } {
    const s = this.state;
    return {
      // Conditions on an ordinary spell (Stage M10): not on a placed or named one.
      conditions: s.emit !== 'placed' && s.emit !== 'named',
      triggers: Object.entries(TRIGGER_WORDS).map(([id, name]) => ({ id, name })),
      endings: Object.entries(ENDS_WORDS).map(([id, name]) => ({ id, name })),
      placed: s.emit === 'placed',
      // Whom a spell over an area reaches (Stage M15: the mass spells).
      only: ONLY_KINDS.has(EMITS.find((e) => e.id === s.emit)?.kind ?? ''),
      curse: s.effect === 'bind' && (s.el1 === 'curse' || s.el2 === 'curse'),
      whens: Object.entries(WHEN_WORDS).map(([id, name]) => ({ id, name })),
      curses: Object.keys(LAYABLE).map((id) => ({ id, i: curseInfo(id) })).filter((x) => x.i).map((x) => ({ id: x.id, name: `${x.i!.name} (${CURSE_DOES[x.id]}; on ${LAYABLE[x.id].join(' or ')}; power ${x.i!.severity * 2})` })),
      lifts: LIFTS.map((l) => ({ id: l.id, name: l.name })),
    };
  }

  options(): { effects: { id: string; name: string }[]; elements: { id: string; name: string }[]; emits: { id: string; name: string }[]; durations: { id: string; name: string }[]; components: { id: string; name: string }[]; forms: { id: string; name: string }[] } {
    const k = this.known();
    return {
      effects: EFFECTS.filter((e) => k?.effects.includes(e.id)),
      elements: ELEMENTS.filter((e) => k?.elements.includes(e.id)),
      emits: EMITS.filter((e) => (e.stage === 1 || e.kind === 'placed' || e.kind === 'named') && k?.emits.includes(e.id)),
      durations: DURATIONS.filter((d) => d.stage === 1 || d.id === 'lasting'),
      components: COMPONENTS,
      forms: (element(this.state.el1)?.forms ?? element(this.state.el2)?.forms ?? element(this.state.el3)?.forms ?? []).map((f) => ({ id: f.id, name: f.name })),
    };
  }

  /** The spell as it stands. */
  spell(): SpellData {
    const s = this.state;
    const elements = [s.el1, s.el2, s.el2 ? s.el3 : ''].filter((x, i, a) => x && a.indexOf(x) === i);
    const water = elements.some((e) => element(e)?.forms);
    const t = this.terms();
    const sp: SpellData = {
      name: '', effect: s.effect, elements, ...(water ? { form: s.form } : {}), emit: s.emit, duration: s.duration, power: Math.max(1, Math.min(10, Math.round(s.power))), components: [...s.components],
      ...(t.placed ? { when: s.when, who: s.who } : {}), ...(t.curse ? { curse: { type: s.curse, lift: s.lift } } : {}),
      ...(t.conditions && s.trigger ? { trigger: s.trigger } : {}), ...(t.conditions && s.trigger === 'delay' ? { wait: s.wait } : {}), ...(t.only && s.only ? { only: s.only } : {}), ...(t.conditions && s.ends ? { ends: s.ends } : {}),
      ...(s.toward && towardable({ effect: s.effect, elements, form: water ? s.form : undefined }) ? { toward: true } : {}),
      ...(this.focuses().list.some((f) => f.id === s.focus) ? { focus: s.focus, ...(this.focuses().dirs.length ? { dir: s.dir } : {}), ...(s.focus === 'form' && s.shape ? { shape: s.shape } : {}), ...(s.focus === 'trait' ? { trait: s.trait } : {}) } : {}),
    };
    sp.name = s.named && s.name.trim() ? s.name.trim() : this.play.session.magic.nameFor(sp);
    return sp;
  }

  /** What the spell comes to: its parts, school, complexity, chance, cost, the time to write it, and why not. */
  summary(): { parts: string; about: SpellLine[]; school: string; complexity: number; max: number; chance: number; cost: string; hours: number; why: string | null } {
    void this.state.version;
    const sp = this.spell(), m = this.play.session.magic;
    const p = m.plan(sp);
    return {
      parts: sp.elements.length ? partsWords(sp) : 'choose an element', about: sp.elements.length ? describeSpell(sp) : [], school: school(p.school)?.name ?? p.school, complexity: sp.elements.length ? complexity(sp) : 0, max: p.max,
      chance: p.chance, cost: `${p.cost.mind} of the mind${p.cost.body ? `, ${p.cost.body} of the body` : ''}`, hours: Math.round(((sp.elements.length ? complexity(sp) : 0) * 20) / 6) / 10,
      why: sp.elements.length ? m.whyNotWrite(sp) : 'Choose an element.',
    };
  }

  toggle(c: string): void {
    const s = this.state;
    s.components = s.components.includes(c) ? s.components.filter((x) => x !== c) : [...s.components, c];
  }

  rename(v: string): void {
    this.state.name = v;
    this.state.named = !!v.trim();
  }

  // ---- Tracing its figure (Stage M7) ------------------------------------------------------------

  /** The spell's figure, in the caster's script. */
  figure(): [number, number][] {
    return spellFigure(this.spell(), this.play.player?.get(Identity)?.d.cultureName ?? 'mage');
  }

  /** The spell's figure drawn (rules/sigils.ts sigilArt). */
  art(): SigilArt {
    return spellArt(this.spell(), this.play.player?.get(Identity)?.d.cultureName ?? 'mage');
  }

  private figureKey(): string {
    return this.figure().map((p) => p.join(',')).join(' ');
  }

  /** The figure's points to touch (each once), and how far the tracing has come. */
  traceState(): { points: [number, number][]; next: [number, number] | null; done: boolean; misses: number; on: boolean; bonus: number } {
    const t = this.state.trace, pts = this.figure(), fresh = t.key === this.figureKey();
    const uniq = pts.filter((p, i) => pts.findIndex((q) => q[0] === p[0] && q[1] === p[1]) === i);
    const next = fresh && t.on && t.next < pts.length ? pts[t.next] : null;
    const done = fresh && t.next >= pts.length && pts.length > 0;
    return { points: uniq, next, done, misses: fresh ? t.misses : 0, on: fresh && t.on, bonus: done ? (t.misses === 0 ? 10 : t.misses <= 2 ? 5 : 0) : 0 };
  }

  /** Begins tracing the figure: its points touched in the order of its strokes, from the first. */
  startTrace(): void {
    this.state.trace = { key: this.figureKey(), next: 0, misses: 0, on: true, last: -1, drawn: [] };
  }

  /**
   * The pen drawn across the figure (pointer held down; x and y in the figure's box of 100). Passing
   * near a point of the figure touches it: the next in the order of its strokes, or a slip. A new
   * stroke begun on the first point (or with no tracing begun) begins the tracing again.
   */
  pen(x: number, y: number, down: boolean): void {
    const pts = this.figure(), near = 6;
    const hit = pts.findIndex((p) => Math.hypot(p[0] - x, p[1] - y) <= near);
    const st = this.traceState();
    if (down && (!st.on || st.done) && hit >= 0 && pts[hit][0] === pts[0][0] && pts[hit][1] === pts[0][1]) this.startTrace();
    else if (down && !st.on) return;
    const t = this.state.trace;
    if (!t.on || t.key !== this.figureKey()) return;
    t.drawn.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
    if (hit < 0) {
      t.last = -1;
      return;
    }
    const key = (p: [number, number]) => `${p[0]},${p[1]}`;
    if (t.last >= 0 && key(pts[t.last]) === key(pts[hit])) return;
    t.last = pts.findIndex((p) => key(p) === key(pts[hit]));
    if (t.next < pts.length && key(pts[t.next]) === key(pts[hit])) t.next++;
    else if (t.next < pts.length) t.misses++;
  }

  /** Shows a page of the window: the spell's parts, or its figure to trace. */
  setTab(tab: 'parts' | 'figure'): void {
    this.state.tab = tab;
  }

  /** Works the spell out and writes it in the spell book (the window closes while it is done). */
  write(): void {
    const sp = this.spell(), why = this.play.session.magic.whyNotWrite(sp);
    if (why) {
      this.state.message = why;
      return;
    }
    const s = this.play.session;
    this.close();
    background(s.magic.write(sp, this.traceState().bonus).then(() => s.redraw()), 'spellcraft');
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape') {
      this.close();
      return true;
    }
    return false;
  }
}
