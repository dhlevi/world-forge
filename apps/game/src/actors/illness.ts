/**
 * Illness (docs/design/illness.md; stage 1): an illness a person has is two numbers, as RimWorld has
 * it. **Severity** climbs each day by the illness's own rate and sets the stage, and the stage its
 * symptoms; **immunity** climbs too, by the illness's rate and the body (Constitution, rest, food,
 * warmth, treatment). When immunity is full the illness turns: severity falls until it is gone, and
 * an immunity to it is kept, waning over the months.
 *
 * - **At 100 %** it does not kill: it is at its worst, the mind failing (Health's condition
 *   `illness`, which dims consciousness to the edge of senselessness), a high fever, no strength.
 *   Death comes, if it comes, from that state: thirst and hunger without care, the cold.
 * - **Symptoms** have their effects in the rules there are: fever (body heat up, thirst faster),
 *   weakness (tiredness by the hour), vomiting (now and then the stomach emptied), dizziness and
 *   delirium (checks harder), a cough, a rash, pain. They are told as they come and go, in words.
 * - **Known or not:** the wanderer knows only the symptoms (`words`), until assessed by a
 *   physician, a temple or a hospital (`assess`): then the illness has its name, and how it goes.
 *
 * Caught from bad water (game/body-care.ts), from the sick about (game/epidemics.ts), and from
 * animals: their bites, their meat, their carcasses, the herds, and the marsh's insects
 * (game/zoonoses.ts).
 */
import { Component } from './actor';
import { Health } from './health';
import { Needs } from './needs';
import { Traits } from './components/traits';
import type { Message } from '../engine/messages';
import type { TimeCtx } from './components';

export type Symptom = 'fever' | 'weakness' | 'dizziness' | 'vomiting' | 'cough' | 'delirium' | 'pain' | 'rash' | 'sleepiness';
export type Deadliness = 'mild' | 'serious' | 'grave' | 'deadly';

export interface IllnessDef {
  id: string;
  name: string;
  deadliness: Deadliness;
  /** Severity gained a day before it turns, immunity gained a day (for a body of middling health), and severity lost a day after. */
  sevDay: number;
  immDay: number;
  recoverDay: number;
  /** The symptoms of each stage: mild (severity from 15 %), serious (45 %), extreme (80 %). */
  stages: [Symptom[], Symptom[], Symptom[]];
  /** How many days its immunity takes to wane to half. */
  waneDays: number;
  /** How it spreads (docs/design/illness.md, Catching it). */
  spreads: ('breath' | 'touch' | 'water' | 'food' | 'wounds' | 'bites')[];
}

const I = (d: IllnessDef): IllnessDef => d;
/** The known illnesses (illness.md, The first illnesses); stage 1 catches the two of bad water. */
export const ILLNESSES: IllnessDef[] = [
  I({ id: 'cold', name: 'a cold', deadliness: 'mild', sevDay: 0.25, immDay: 0.35, recoverDay: 0.4, stages: [['cough'], ['cough', 'fever'], ['cough', 'fever', 'weakness']], waneDays: 40, spreads: ['breath'] }),
  I({ id: 'flux', name: 'the flux', deadliness: 'serious', sevDay: 0.24, immDay: 0.17, recoverDay: 0.3, stages: [['pain'], ['pain', 'vomiting', 'weakness'], ['vomiting', 'weakness', 'fever', 'dizziness']], waneDays: 120, spreads: ['water', 'food', 'touch'] }),
  I({ id: 'bitter_water', name: 'bitter-water sickness', deadliness: 'serious', sevDay: 0.22, immDay: 0.15, recoverDay: 0.25, stages: [['pain', 'dizziness'], ['fever', 'vomiting', 'dizziness'], ['fever', 'vomiting', 'weakness', 'delirium']], waneDays: 90, spreads: ['water'] }),
  I({ id: 'marsh_fever', name: 'marsh fever', deadliness: 'serious', sevDay: 0.2, immDay: 0.14, recoverDay: 0.3, stages: [['fever'], ['fever', 'weakness', 'pain'], ['fever', 'weakness', 'delirium', 'vomiting']], waneDays: 60, spreads: ['bites'] }),
  I({ id: 'pox', name: 'the pox', deadliness: 'grave', sevDay: 0.25, immDay: 0.13, recoverDay: 0.2, stages: [['fever', 'pain'], ['fever', 'rash', 'weakness'], ['fever', 'rash', 'weakness', 'delirium']], waneDays: 36500, spreads: ['breath', 'touch'] }),
  // Caught from animals (game/zoonoses.ts): a madness of the bite, a fever of rats, a fever of the herds.
  I({ id: 'biting_madness', name: 'the biting madness', deadliness: 'deadly', sevDay: 0.1, immDay: 0.05, recoverDay: 0.15, stages: [['fever', 'pain'], ['fever', 'delirium', 'dizziness'], ['delirium', 'weakness', 'dizziness', 'fever']], waneDays: 720, spreads: ['bites'] }),
  I({ id: 'rat_fever', name: 'rat fever', deadliness: 'serious', sevDay: 0.22, immDay: 0.16, recoverDay: 0.3, stages: [['fever', 'pain'], ['fever', 'pain', 'rash'], ['fever', 'weakness', 'vomiting', 'rash']], waneDays: 180, spreads: ['bites', 'food'] }),
  I({ id: 'cattle_fever', name: 'herd fever', deadliness: 'serious', sevDay: 0.12, immDay: 0.08, recoverDay: 0.12, stages: [['fever', 'sleepiness'], ['fever', 'pain', 'weakness'], ['fever', 'pain', 'weakness', 'sleepiness']], waneDays: 365, spreads: ['food', 'touch'] }),
  I({ id: 'plague', name: 'the plague', deadliness: 'deadly', sevDay: 0.35, immDay: 0.12, recoverDay: 0.2, stages: [['fever', 'pain'], ['fever', 'weakness', 'vomiting', 'pain'], ['fever', 'weakness', 'delirium', 'cough', 'vomiting']], waneDays: 720, spreads: ['bites', 'breath'] }),
];
export const ILLNESS_BY_ID = new Map(ILLNESSES.map((d) => [d.id, d]));

/** The stage of a severity: 0 incubating (no symptoms yet), 1 mild, 2 serious, 3 extreme. */
export function stageOf(sev: number): 0 | 1 | 2 | 3 {
  return sev < 0.15 ? 0 : sev < 0.45 ? 1 : sev < 0.8 ? 2 : 3;
}

/** A symptom in words, as the wanderer feels it. */
const FELT: Record<Symptom, string> = {
  fever: 'feverish', weakness: 'weak', dizziness: 'dizzy', vomiting: 'sick to the stomach', cough: 'coughing', delirium: 'wandering in the mind',
  pain: 'aching', rash: 'covered in a rash', sleepiness: 'drowsy',
};
const STAGE_WORD = ['', 'a little', 'badly', 'gravely'];

export interface IllnessCase {
  id: string;
  /** 0 to 1 each. */
  severity: number;
  immunity: number;
  /** Immunity won: the illness falling away. */
  turned?: boolean;
  /** Caught when (game seconds), and from what ("the bitter water"). */
  since: number;
  from: string;
  /** Assessed by a physician, a temple or a hospital: its name known. */
  known?: boolean;
  /** Treated until (game seconds): immunity comes faster. */
  treatedUntil?: number;
}

export interface IllnessData {
  cases: IllnessCase[];
  /** Immunity kept after an illness, by illness: how much (0 to 1) and since when. */
  immune: Record<string, { level: number; at: number }>;
}

export interface IllnessNote {
  text: string;
  /** Worse (a journey stops, as for the needs). */
  worse: boolean;
}

const H = 3600, DAY = 86400;

export class Illness extends Component {
  static readonly key = 'illness';
  private notes: IllnessNote[] = [];
  /** Each case's stage when last told, and the hours since the last retching. */
  private told = new Map<string, number>();
  private now = 0;

  constructor(public d: IllnessData) {
    super();
  }

  static fresh(): IllnessData {
    return { cases: [], immune: {} };
  }

  /** The immunity kept to an illness now (waned since it was won). */
  immunityTo(id: string, now = this.now): number {
    const m = this.d.immune[id], def = ILLNESS_BY_ID.get(id);
    if (!m || !def) return 0;
    return m.level * Math.pow(0.5, Math.max(0, now - m.at) / (def.waneDays * DAY));
  }

  /**
   * Exposure to an illness (a chance of catching it, 0 to 1, before the body's defence): caught
   * unless already sick with it or kept off by immunity. Returns whether it was caught.
   */
  expose(id: string, chance: number, from: string, now: number, roll: number): boolean {
    if (!ILLNESS_BY_ID.has(id) || this.d.cases.some((c) => c.id === id)) return false;
    const con = this.actor?.get(Traits)?.get('constitution') ?? 10;
    const kept = this.immunityTo(id, now);
    const p = chance * (1 - kept) * Math.max(0.3, 1 - (con - 10) * 0.04);
    if (roll >= p) return false;
    // A partial immunity is a head start.
    this.d.cases.push({ id, severity: 0, immunity: kept * 0.5, since: now, from });
    this.touched();
    return true;
  }

  /** The sick cases now. */
  get cases(): readonly IllnessCase[] {
    return this.d.cases;
  }

  /** Whether any illness shows yet (past incubation). */
  get showing(): boolean {
    return this.d.cases.some((c) => stageOf(c.severity) > 0);
  }

  /** The symptoms now, with how strong each is (0 to 1, by the stage that gives it). */
  symptoms(): Map<Symptom, number> {
    const out = new Map<Symptom, number>();
    for (const c of this.d.cases) {
      const def = ILLNESS_BY_ID.get(c.id), st = stageOf(c.severity);
      if (!def || !st) continue;
      const level = Math.min(1, c.severity);
      for (let s = 0; s < st; s++) for (const sym of def.stages[s]) out.set(sym, Math.max(out.get(sym) ?? 0, level));
    }
    return out;
  }

  /** The illness in words, as the wanderer knows it: its name if assessed, else only how they feel. */
  words(): string[] {
    const out: string[] = [];
    for (const c of this.d.cases) {
      const def = ILLNESS_BY_ID.get(c.id), st = stageOf(c.severity);
      if (!def || !st) continue;
      if (c.known) out.push(`${def.name}, ${STAGE_WORD[st]}${c.turned ? ', mending' : ''}`);
    }
    const felt = [...this.symptoms().keys()].map((s) => FELT[s]);
    if (felt.length) out.push(felt.join(', '));
    return out;
  }

  /**
   * Assessed (a physician, a temple, a hospital): each illness named, and how it goes. Returns what
   * is said.
   */
  assess(by: string): string {
    const showing = this.d.cases.filter((c) => stageOf(c.severity) > 0 || c.severity > 0.05);
    if (!showing.length) return `${by} finds nothing wrong with you.`;
    const parts = showing.map((c) => {
      c.known = true;
      const def = ILLNESS_BY_ID.get(c.id)!;
      const how = c.turned ? 'and you are mending' : c.immunity > c.severity ? 'and your body is winning' : c.severity > 0.6 ? 'and it has the upper hand' : 'and it will be a hard fight';
      return `${def.name} (${def.deadliness === 'mild' ? 'nothing to fear' : def.deadliness}), ${how}`;
    });
    this.touched();
    return `${by} looks you over: ${parts.join('; ')}.`;
  }

  /** Treatment (rest prescribed, herbs, a physician's care): immunity comes half as fast again until then. */
  treat(until: number): void {
    for (const c of this.d.cases) c.treatedUntil = Math.max(c.treatedUntil ?? 0, until);
  }

  /** The checks made harder by the illness (actors/checks.ts). */
  mods(): { why: string; value: number }[] {
    const s = this.symptoms(), out: { why: string; value: number }[] = [];
    const add = (sym: Symptom, why: string, k: number) => {
      const v = s.get(sym);
      if (v) out.push({ why, value: -Math.round(v * k) });
    };
    add('fever', 'fever', 12);
    add('dizziness', 'dizziness', 15);
    add('weakness', 'weakness', 10);
    add('delirium', 'delirium', 15);
    return out;
  }

  takeNotes(): IllnessNote[] {
    const n = this.notes;
    this.notes = [];
    return n;
  }

  onMessage(m: Message): boolean {
    if (m.type !== 'time.passed') return false;
    const { dt, ctx, now } = (m as Message<'time.passed'>).payload;
    this.advance(dt, ctx ?? {}, now);
    return true;
  }

  /** Lets time pass: each illness's fight, its symptoms' effects, and what is told. */
  advance(dt: number, ctx: TimeCtx, now: number): void {
    if (dt <= 0 || !this.d.cases.length) {
      this.now = Math.max(this.now, now);
      this.apply();
      return;
    }
    let left = dt, t = now - dt;
    while (left > 0) {
      const step = Math.min(left, 1800);
      t += step;
      this.now = t;
      this.step(step, ctx);
      left -= step;
    }
    this.now = now;
    this.apply();
    this.review();
  }

  /** How fast the body fights (1 a middling body at rest, fed and warm). */
  private fight(ctx: TimeCtx, c: IllnessCase): number {
    const a = this.actor, n = a?.get(Needs)?.d;
    const con = a?.get(Traits)?.get('constitution') ?? 10;
    let f = Math.max(0.5, 1 + (con - 10) * 0.04);
    const act = ctx.activity ?? 'rest';
    // Sleep in a bed is best (stage 2: bed rest); on the ground less so.
    f *= act === 'sleep' ? 1.15 + 0.3 * (ctx.sleepQuality ?? 0.7) : act === 'rest' ? 1.15 : act === 'travel' || act === 'work' ? 0.85 : 1;
    if (n) {
      if (n.nourish < 35) f *= 0.75;
      if (n.hydrated < 35) f *= 0.75;
      if (n.heat < -35 || n.heat > 35) f *= 0.8;
    }
    if ((c.treatedUntil ?? 0) > this.now) f *= 1.5;
    return f;
  }

  private step(dt: number, ctx: TimeCtx): void {
    const days = dt / DAY, hours = dt / H;
    for (const c of [...this.d.cases]) {
      const def = ILLNESS_BY_ID.get(c.id);
      if (!def) continue;
      if (!c.turned) {
        c.severity = Math.min(1, c.severity + def.sevDay * days);
        c.immunity = Math.min(1, c.immunity + def.immDay * days * this.fight(ctx, c));
        if (c.immunity >= 1) {
          c.turned = true;
          this.note(c.known ? `${cap(def.name)} turns: you feel the worst of it pass.` : 'The worst of your sickness passes: you feel it ebbing.', false);
        }
      } else {
        c.severity = Math.max(0, c.severity - def.recoverDay * days * (ctx.activity === 'sleep' || ctx.activity === 'rest' ? 1.3 : 1));
        if (c.severity <= 0) {
          this.d.cases.splice(this.d.cases.indexOf(c), 1);
          this.d.immune[c.id] = { level: 1, at: this.now };
          this.told.delete(c.id);
          this.note(c.known ? `You are over ${def.name}.` : 'You are well again.', false);
        }
      }
    }
    // The symptoms' effects on the body.
    const s = this.symptoms(), n = this.actor?.get(Needs);
    if (!n) return;
    const fever = s.get('fever') ?? 0, weak = s.get('weakness') ?? 0, sleepy = s.get('sleepiness') ?? 0;
    if (fever) {
      n.d.heat = Math.min(60, n.d.heat + fever * 6 * hours);
      n.d.hydrated = Math.max(0, n.d.hydrated - fever * 1.2 * hours);
    }
    if (weak || sleepy) n.d.fatigue = Math.min(140, n.d.fatigue + (weak * 0.8 + sleepy * 0.6) * hours);
    const vom = s.get('vomiting') ?? 0;
    if (vom && (this.actor?.get(Health)?.random() ?? 0.5) < 1 - Math.pow(1 - 0.12 * vom, hours)) {
      n.d.stomachKcal = 0;
      n.d.stomachL = 0;
      n.d.hydrated = Math.max(0, n.d.hydrated - 6);
      this.note('You retch, and lose what was in your stomach.', true);
    }
  }

  /** Writes the illness into the body's condition (actors/health.ts): the mind dimmed at its worst. */
  private apply(): void {
    const h = this.actor?.get(Health);
    if (!h) return;
    let worst = 0;
    for (const c of this.d.cases) worst = Math.max(worst, stageOf(c.severity) >= 2 ? c.severity : 0);
    const del = this.symptoms().get('delirium') ?? 0;
    const v = worst ? Math.min(0.9, 0.3 + worst * 0.55 + del * 0.1) : 0;
    if (v) h.d.cond.illness = v;
    else delete h.d.cond.illness;
  }

  /** Tells the stages as they change, in symptoms (or by name, once known). */
  private review(): void {
    for (const c of this.d.cases) {
      const st = stageOf(c.severity), was = this.told.get(c.id) ?? 0;
      if (st === was) continue;
      this.told.set(c.id, st);
      const def = ILLNESS_BY_ID.get(c.id)!;
      const felt = def.stages[Math.max(0, st - 1)].map((x) => FELT[x]);
      if (st > was) this.note(st === 1 ? `You feel unwell: ${felt.join(', ')}.` : st === 2 ? `You feel worse: ${felt.join(', ')}.` : `You are very ill: ${felt.join(', ')}; you can barely stand.`, true);
      else if (st > 0) this.note('You feel a little better.', false);
    }
  }

  private note(text: string, worse: boolean): void {
    this.notes.push({ text, worse });
    this.touched();
  }

  toJSON(): IllnessData {
    return JSON.parse(JSON.stringify(this.d));
  }

  static fromJSON(d: IllnessData): Illness {
    return new Illness({ cases: d.cases ?? [], immune: d.immune ?? {} });
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
