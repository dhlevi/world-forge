/**
 * Whatever the wanderer fights (docs/design/combat.md): a beast (world/fauna.ts) or a person
 * (world/population.ts, world/strife.ts), as the fight and shooting menus list them.
 */
import type { Animal } from '../../world/fauna';
import type { Resident } from '../../world/population';

export type Foe = { kind: 'beast'; a: Animal } | { kind: 'person'; r: Resident };

/** A foe's id ("p:" before a person's), and where they stand. */
export const foeId = (f: Foe): string => (f.kind === 'beast' ? f.a.id : `p:${f.r.p.id}`);
export const foeXY = (f: Foe): { x: number; y: number } => (f.kind === 'beast' ? f.a : f.r);

/** The next of a list of foes to choose, round and round (`by`: 1 on, -1 back), past the wanderer's own (game/combat/fights.ts, `own`). */
export function nextFoe(list: readonly Foe[], at: number, own: (f: Foe) => boolean, by = 1): number {
  const n = list.length;
  for (let k = 1; k <= n; k++) {
    const i = (((at + by * k) % n) + n) % n;
    if (!own(list[i])) return i;
  }
  return at;
}
