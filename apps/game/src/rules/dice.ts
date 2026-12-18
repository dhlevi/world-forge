/**
 * Three Bones, the dice game of the taverns and dens (backlog N5; docs/design/npcs.md, The seedier
 * side): pure rules, played at a table by game/town/dice-table.ts.
 *
 * Each player throws three dice under a cup. The best hand takes the pot:
 * - **three of a kind** (the higher the better; three sixes, "the king", best of all);
 * - **a run**, three in a row (4-5-6 the best);
 * - **a pair** (by the pair, then the odd die);
 * - otherwise **the pips**, the total (then the highest die).
 * Equal hands share the pot.
 *
 * Luck (the luck gauge, 0 to 100): a die thrown again "trusting to luck" is thrown twice and the
 * better kept by one in luck's favour (60 or more), the worse by one out of it (under 40).
 */

export type Throw = [number, number, number];

export interface Hand {
  /** 3 three of a kind, 2 a run, 1 a pair, 0 the pips. */
  rank: 0 | 1 | 2 | 3;
  /** Orders hands of a rank (higher is better). */
  key: number;
  words: string;
}

const FACE = ['', 'ones', 'twos', 'threes', 'fours', 'fives', 'sixes'];

/** A throw's hand. */
export function handOf(t: Throw): Hand {
  const [a, b, c] = [...t].sort((x, y) => x - y);
  if (a === c) return { rank: 3, key: a, words: a === 6 ? 'three sixes, the king' : `three ${FACE[a]}` };
  if (b === a + 1 && c === b + 1) return { rank: 2, key: c, words: `a run to ${c}` };
  if (a === b || b === c) {
    const pair = b, odd = a === b ? c : a;
    return { rank: 1, key: pair * 10 + odd, words: `a pair of ${FACE[pair]}` };
  }
  return { rank: 0, key: (a + b + c) * 10 + c, words: `${a + b + c} pips` };
}

/** Which hand is better: above 0 the first, below 0 the second, 0 equal. */
export function compareHands(x: Hand, y: Hand): number {
  return x.rank - y.rank || x.key - y.key;
}

/** Three dice thrown. */
export function throwDice(r: () => number): Throw {
  const d = () => 1 + Math.floor(r() * 6) % 6;
  return [d(), d(), d()];
}

/** Every throw there is (216), by hand, worst first: for a hand's strength. */
const ALL: Hand[] = (() => {
  const out: Hand[] = [];
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) out.push(handOf([a, b, c]));
  return out.sort(compareHands);
})();

/** How good a hand is: the share of throws it beats (ties counted half), 0 to 1. */
export function strength(h: Hand): number {
  let beat = 0, tie = 0;
  for (const o of ALL) {
    const c = compareHands(h, o);
    if (c > 0) beat++;
    else if (c === 0) tie++;
  }
  return (beat + tie / 2) / ALL.length;
}

/** The die a player would throw again: the one that does least for the hand (the odd one out of a pair, else the lowest). */
export function weakestDie(t: Throw): number {
  const h = handOf(t);
  if (h.rank === 3 || h.rank === 2) return t.indexOf(Math.min(...t));
  if (h.rank === 1) {
    const pair = Math.floor(h.key / 10);
    return t.findIndex((d) => d !== pair);
  }
  return t.indexOf(Math.min(...t));
}

/** A die thrown again, trusting to luck: two throws and the better (luck 60 or more) or the worse (under 40) kept; one throw between. */
export function luckyRethrow(t: Throw, i: number, luck: number, r: () => number): Throw {
  const with_ = (d: number): Throw => t.map((x, j) => (j === i ? d : x)) as Throw;
  const d1 = 1 + Math.floor(r() * 6) % 6;
  if (luck >= 40 && luck < 60) return with_(d1);
  const d2 = 1 + Math.floor(r() * 6) % 6;
  const a = with_(d1), b = with_(d2);
  const better = compareHands(handOf(a), handOf(b)) >= 0 ? a : b, worse = better === a ? b : a;
  return luck >= 60 ? better : worse;
}

/** The best a die can be set to in a throw (for palming a die, or a cheat at the table): the face that makes the best hand. */
export function bestFace(t: Throw, i: number): Throw {
  let best = t;
  for (let f = 1; f <= 6; f++) {
    const c = t.map((x, j) => (j === i ? f : x)) as Throw;
    if (compareHands(handOf(c), handOf(best)) > 0) best = c;
  }
  return best;
}
