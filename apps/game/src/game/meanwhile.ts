/** Days that go by all at once, without the wanderer living through them (under the hill: game/fey/courts.ts; the window for trying things out). */
import { Needs } from '../actors/needs';
import { DAY } from '../util';
import type { PlaySession } from './session';

/** Fed, watered and rested. */
export function needsMet(s: PlaySession): void {
  const p = s.player;
  if (!p) return;
  Object.assign(p.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: Math.max(2000, p.need(Needs).d.reserveKcal), fatigue: 0, debt: 0 });
  s.health()?.setNow(s.game.time);
  s.cast.setClock(s.game.time);
  p.changed();
}
/** So many days, the world's clocks a day at a time, and the wanderer seen to after each. */
export function passDays(s: PlaySession, days: number, each: () => void): void {
  for (let i = 0; i < days; i++) {
    s.game.time += DAY;
    each();
    s.tick(s.game.time);
  }
  s.game.updateHud();
}
