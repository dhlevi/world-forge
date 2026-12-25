/**
 * What the people about make heard (world/population.ts): the noise of their work and their talk,
 * their greetings to the wanderer, and how they take being heard, or bumped into, by the wanderer.
 */
import type { Population, PopulationView, Resident } from './population';
import { NOISY } from './people-shared';
import type { Spot } from '../worker/protocol';
import { hashString } from '@worldforge/core/gen/rng';
import { fightLoud, LOUD, heardLevel, hearingThreshold, wakeChance, type Noise, type NoiseKind } from './senses';
import { cheb } from '../util';

export function noise(pop: Population, r: Resident | null, at: Spot, kind: NoiseKind, loud: number, what: string): void {
  pop.noises.push({ x: at.x, y: at.y, z: at.z, loud, kind, by: r ? r.p.id : 'player', what });
  if (pop.noises.length > 400) pop.noises.splice(0, pop.noises.length - 400);
}

/** The noises of work about the wanderer: a smith's hammering, a cooper's mallet, a carpenter's saw. */
export function workNoises(pop: Population, g: PopulationView, near: [number, Resident][]): void {
  for (const [, r] of near) {
    if (r.where !== 'work' || r.path) continue;
    const w = NOISY.find(([re]) => re.test(r.p.trade));
    if (!w) continue;
    if (r.noiseAt !== undefined && g.time < r.noiseAt) continue;
    r.noiseAt = g.time + 20 + (r.p.id.length % 7) * 4;
    noise(pop, r, r, 'work', w[1], w[2]);
  }
}

/** What two who pass say, or do, over their heads (the log tells it too). */
const SAID: Record<string, [string, string]> = {
  friend: ['Well met!', 'And you, friend!'], kin: ['Good day, kinsman.', 'Good day.'], sweetheart: ['*smiles*', '*smiles*'], partner: ['A word about business?', 'Of course.'],
  rival: ['*cold look*', '*cold look*'], feud: ['*scowls*', '*scowls*'], owes: ['*eyes down*', '...'], owed: ['*pointed look*', '...'],
};

/**
 * Greetings among those in sight: friends, kin and sweethearts who pass close greet one another
 * (once a day); rivals and feuding neighbours pass in silence; those who think well of the wanderer
 * nod to them in passing.
 */
export function greetings(pop: Population, g: PopulationView, near: [number, Resident][]): boolean {
  const day = Math.floor(g.time / 86400);
  let any = false;
  for (const [d, r] of near) {
    if (d >= 0 || r.where === 'asleep') continue;
    // Ties are kept on a household's head, by the other head's name.
    for (const tie of r.p.ties ?? []) {
      const m = /(?:with|to|by|on) (.+?) \(/.exec(tie.text);
      const o = m ? pop.byName.get(m[1]) : undefined;
      if (!o || !o.present || o.where === 'asleep' || o.z !== r.z || cheb(o, r.x, r.y) > 2) continue;
      const pair = r.p.id < o.p.id ? `${r.p.id}|${o.p.id}` : `${o.p.id}|${r.p.id}`;
      if (pop.greeted.get(pair) === day) continue;
      pop.greeted.set(pair, day);
      const words: Record<string, string> = {
        friend: `${r.p.given} and ${o.p.given} greet each other like old friends.`, kin: `${r.p.given} greets ${o.p.given}, kin by marriage.`,
        sweetheart: `${r.p.given} and ${o.p.given} exchange a shy smile.`, partner: `${r.p.given} and ${o.p.given} stop to talk business.`,
        rival: `${r.p.given} and ${o.p.given} pass each other with a cold look.`, feud: `${r.p.given} and ${o.p.given} pass without a word, scowling.`,
        owes: `${r.p.given} hurries past ${o.p.given}, eyes down.`, owed: `${r.p.given} gives ${o.p.given} a pointed look.`,
      };
      if (words[tie.kind]) {
        pop.onSee(words[tie.kind]);
        const said = SAID[tie.kind];
        if (said) {
          pop.onBubble(r, said[0]);
          pop.onBubble(o, said[1]);
        }
        if (tie.kind !== 'feud' && tie.kind !== 'rival' && tie.kind !== 'owes') noise(pop, r, r, 'speech', LOUD.speech, 'voices');
        any = true;
      }
    }
    // A nod to the wanderer from those who think well of them.
    if (!r.fight && !r.plight && cheb(r, g.px, g.py) <= 2 && r.z === g.z && pop.opinions.of(r.p.id, g.time) >= 12 && (r.greetedAt === undefined || g.time - r.greetedAt > 4 * 3600)) {
      r.greetedAt = g.time;
      pop.onSee(`${r.p.given} nods to you.`);
      pop.onBubble(r, '*nods*');
      any = true;
    }
  }
  return any;
}

/** Seconds one woken lies awake: by a step or a door, and by a fight or a shout. */
const AWAKE_S = { soft: 300, loud: 1800 };

/** The din of a fight, from where a blow is struck: the more in it, the louder. */
export function hearFight(pop: Population, g: PopulationView, x: number, y: number, z: number | null): void {
  let n = 0;
  for (const r of pop.all()) if (r.fight && !r.plight && r.z === z && cheb(r, x, y) <= 8) n++;
  hearPlayer(pop, g, { x, y, z, loud: fightLoud(n + (g.z === z && cheb({ x: g.px, y: g.py }, x, y) <= 8 ? 1 : 0)), kind: 'fight', what: 'the noise of a fight' });
}

/**
 * A noise the wanderer makes, or a fight's: those awake who hear it look toward it; those asleep may
 * wake (senses.ts, wakeChance), and lie awake a while. What the woken do of it is the game's (game/town/sleepers.ts).
 */
export function hearPlayer(pop: Population, g: PopulationView, n: Omit<Noise, 'by'>): void {
  const T = g.time, woken: Resident[] = [];
  for (const r of [...pop.byId.values()]) {
    if (!r.present || cheb(r, n.x, n.y) > 24) continue;
    const level = heardLevel(g.map, { ...n, by: 'player' }, r);
    const thr = hearingThreshold(10);
    if (level < thr) continue;
    if (r.where === 'asleep') {
      const h = hashString(r.p.id), chance = (r.spellbound?.until ?? 0) > T ? 0 : wakeChance(level, (h % 11) - 5);
      if (chance > 0 && (hashString(`${r.p.id}#wake#${Math.floor(T * 10)}#${n.kind}#${n.x},${n.y}`) % 1e4) / 1e4 < chance) {
        pop.rouse(r, g, n.kind === 'fight' || n.kind === 'shout' ? AWAKE_S.loud : AWAKE_S.soft);
        woken.push(r);
      } else if (chance > 0.08 && (r.stirredAt === undefined || T - r.stirredAt > 1800)) {
        r.stirredAt = T;
        if (pop.inSight(g, r)) pop.onSee(`${r.p.given} stirs in their sleep.`);
      }
      continue;
    }
    if (r.path?.length) continue;
    const dx = n.x - r.x, dy = n.y - r.y;
    if (!dx && !dy) continue;
    r.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy > 0 ? 's' : 'n';
  }
  if (woken.length) pop.onWoken(woken, n);
}

/**
 * The wanderer walks into a resident: one standing about steps aside if they can; else they say
 * so, and being jostled again and again sours them a little. Returns what is said.
 */
export function bumped(pop: Population, g: PopulationView, r: Resident): string {
  if (!r.path?.length && pop.stepAside(r, g, { x: g.px, y: g.py, path: null })) {
    r.asideUntil = g.time + 20;
    return `${r.p.given} steps aside.`;
  }
  // No room to step aside (a crowded hall, a narrow way): the wanderer squeezes past, and they
  // take the wanderer's place for a moment (docs/backlog.md, B2).
  if (!r.path?.length && g.z === r.z) {
    pop.place(r, { x: g.px, y: g.py, z: g.z });
    r.asideUntil = g.time + 20;
    pop.opinions.add(r.p.id, r.p.name, 'jostled me', -0.5, g.time, 1);
    return `You squeeze past ${r.p.given}.`;
  }
  if (pop.opinions.recent(r.p.id, 'jostled me', g.time, 600) >= 2) {
    pop.opinions.add(r.p.id, r.p.name, 'jostled me', -3, g.time, 2);
    // Shoved once too often, a hot-tempered one swings (world/strife.ts).
    const swung = pop.opinions.recent(r.p.id, 'jostled me', g.time, 600) >= 4 ? pop.onTemper(r, g) : null;
    if (swung) return swung;
    return `${pop.voice(r, 'Watch where you are going!', r.p.given)} ${r.p.female ? 'She' : 'He'} snaps it.`;
  }
  pop.opinions.add(r.p.id, r.p.name, 'jostled me', -0.5, g.time, 1);
  return pop.voice(r, 'Mind your step.', r.p.given);
}
