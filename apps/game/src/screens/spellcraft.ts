/**
 * The spellcrafting window (from the cast window; docs/design/magic.md, stage M1; game/magic.ts):
 * a new spell put together from the parts the wanderer knows (an effect, one or two elements and
 * Water's form, an emit, a duration, the components, a power), with its school, complexity, chance
 * and cost worked out as it is made, a name proposed from its parts (which the player may change),
 * and the time it takes to work out and write in the spell book.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { background } from '../app/errors';
import { Magic, type CurseLift, type SpellData } from '../actors/components';
import { CURSE_DOES, curseInfo, LAYABLE, LIFTS, WHEN_WORDS } from '../rules/cursing';
import { COMPONENTS, DURATIONS, EFFECTS, ELEMENTS, EMITS, complexity, element, partsWords, school } from '../rules/magic';
import type { PlayScreen } from './play';
import SpellcraftView from './views/SpellcraftView.vue';

export class SpellcraftScreen extends Screen {
  readonly view = SpellcraftView;
  popup = true;
  readonly state = reactive({
    effect: 'harm', el1: '', el2: '', el3: '', form: 'flowing', emit: 'target', duration: 'instant', power: 2,
    components: ['verbal', 'signs'] as string[], name: '', named: false, message: '', version: 0,
    when: 'cross' as NonNullable<SpellData['when']>, who: 'all' as NonNullable<SpellData['who']>, curse: 'ill-luck', lift: 'gift' as CurseLift,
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
  /** A placed spell's conditions, and a curse's kinds and liftings (Stage M4). */
  terms(): { placed: boolean; curse: boolean; whens: { id: string; name: string }[]; curses: { id: string; name: string }[]; lifts: { id: string; name: string }[] } {
    const s = this.state;
    return {
      placed: s.emit === 'placed',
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
      emits: EMITS.filter((e) => (e.stage === 1 || e.kind === 'placed') && k?.emits.includes(e.id)),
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
    };
    sp.name = s.named && s.name.trim() ? s.name.trim() : this.play.session.magic.nameFor(sp);
    return sp;
  }

  /** What the spell comes to: its parts, school, complexity, chance, cost, the time to write it, and why not. */
  summary(): { parts: string; school: string; complexity: number; max: number; chance: number; cost: string; hours: number; why: string | null } {
    void this.state.version;
    const sp = this.spell(), m = this.play.session.magic;
    const p = m.plan(sp);
    return {
      parts: sp.elements.length ? partsWords(sp) : 'choose an element', school: school(p.school)?.name ?? p.school, complexity: sp.elements.length ? complexity(sp) : 0, max: p.max,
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

  /** Works the spell out and writes it in the spell book (the window closes while it is done). */
  write(): void {
    const sp = this.spell(), why = this.play.session.magic.whyNotWrite(sp);
    if (why) {
      this.state.message = why;
      return;
    }
    const s = this.play.session;
    this.close();
    background(s.magic.write(sp).then(() => s.redraw()), 'spellcraft');
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape') {
      this.close();
      return true;
    }
    return false;
  }
}
