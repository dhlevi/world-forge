/**
 * What becomes of the company when the wanderer falls (docs/design/party.md, P5): the fight they are left in played
 * through, briefly and unseen, by the strength of either side; who holds, who runs, who dies; and whether the
 * wanderer's body is brought away. Numbers only; the rest is in game/party/party-fate.ts. Proposed numbers, to tune in play.
 */
export interface Mate {
  id: string;
  /** Strength in a fight (rules/threat.ts, `worthInFight`), and what is left of them (0 to 1). */
  might: number;
  whole: number;
  /** What they think of the wanderer (-100 to 100): the cold run first. */
  regard: number;
}
export type End = 'unhurt' | 'hurt' | 'dead' | 'ran';
export interface Outcome {
  /** They held the field, got away with the body, or were beaten (or left it). */
  end: 'held' | 'fled' | 'lost';
  mates: Record<string, End>;
  /** Who stayed behind to hold the way, if one did. */
  rear?: string;
}

/** Below this against the odds, the company think of getting away; and those who care little for the wanderer run. */
const GRIM = 0.6;

export function playOut(foes: number[], mates: Mate[], rnd: () => number): Outcome {
  const left = mates.map((m) => ({ ...m, end: 'unhurt' as End, hp: Math.max(0.2, m.whole) }));
  let foe = foes.reduce((t, x) => t + x, 0);
  const first = foe, up = () => left.filter((m) => m.end !== 'dead' && m.end !== 'ran');
  const done = (end: Outcome['end'], rear?: string): Outcome => ({ end, mates: Object.fromEntries(left.map((m) => [m.id, m.end])), ...(rear ? { rear } : {}) });
  for (let round = 0; round < 8 && foe > first * 0.15; round++) {
    const might = up().reduce((t, m) => t + m.might * (0.4 + 0.6 * m.hp), 0);
    if (!up().length) return done('lost');
    if (might < foe * GRIM) {
      // Those who care little run.
      for (const m of up()) if (m.regard < 0 && rnd() < 0.7) m.end = 'ran';
      const l = up();
      if (!l.length) return done('lost');
      // Away with the body: the more of them, the likelier; one may stay to hold the way.
      if (rnd() < 0.4 + 0.1 * l.length) {
        const rear = l.length > 1 && rnd() < 0.35 ? [...l].sort((a, b) => b.regard - a.regard)[0] : undefined;
        if (rear) rear.end = rnd() < 0.6 ? 'dead' : 'hurt';
        return done('fled', rear?.id);
      }
    }
    foe -= might * 0.3 * (0.5 + rnd());
    // The blows that come back fall on one, and then another.
    for (let hits = 0, n = Math.max(1, Math.round(foes.length / 2)); hits < n && foe > 0; hits++) {
      const l = up(), m = l[Math.floor(rnd() * l.length)];
      if (!m) break;
      m.hp -= ((foe / n) * 0.3 * (0.4 + rnd())) / Math.max(0.4, m.might);
      if (m.hp <= 0) m.end = rnd() < 0.45 ? 'dead' : 'hurt';
      else if (m.hp < 0.6) m.end = 'hurt';
      if (m.hp <= 0 && m.end === 'hurt') m.hp = 0.05;
    }
  }
  return done(up().length ? 'held' : 'lost');
}

/** Km a day a body is carried, and the most days a soul can be called back over (rules/top-rank.ts has the priests' own bound). */
export const CARRY_KM_DAY = 24;
export const carryDays = (km: number): number => Math.max(1, Math.ceil((km * 1.25) / CARRY_KM_DAY));
/** Km about in which they look for a temple. */
export const TEMPLE_KM = 180;
/** The chance the priests can call the wanderer back, by how often they have been called back before: the thread wears thin. */
export const RAISED = [1, 0.85, 0.65, 0.4, 0.2];
export const callsBack = (before: number): number => RAISED[before] ?? 0.1;
/** Of what is loose in the packs, the part lost when the company runs with the body. */
export const DROPPED = 0.35;
/** Deaths there is no carrying anyone away from: at the law's hands, or with no body left. */
export const NO_BODY = /hang|gallows|the rope|execut|behead|headsman|pyre|stake through|sunlight|ash|broken on/i;
