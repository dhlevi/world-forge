/**
 * The wanderer's traits growing with use (actors/data/growth.ts; docs/design/characters.md): the hours of labour, of the road and of swimming told to
 * them as they go by, and each day reckoned up, by how they have eaten and whether they are sick.
 */
import { Identity } from '../../actors/components/identity';
import { Traits } from '../../actors/components/traits';
import type { Activity } from '../../actors/components/time';
import { Illness } from '../../actors/illness';
import { Needs } from '../../actors/needs';
import { bodyHour, FEELS } from '../../actors/data/growth';
import type { PlaySession } from '../session';
import { DAY } from '../../util';

export function growthTick(s: PlaySession, dt: number, activity: Activity, load: number): void {
  const a = s.player, t = a?.get(Traits);
  if (!a || !t || dt <= 0) return;
  const now = s.game.time, h = bodyHour(activity, load);
  t.used('strength', (h.strength * dt) / 3600);
  t.used('constitution', (h.constitution * dt) / 3600);
  const n = a.get(Needs), sick = Math.max(0, ...(a.get(Illness)?.cases ?? []).map((c) => c.severity)), nourish = n?.d.nourish ?? 100;
  const felt = t.days(Math.floor(now / DAY), { age: a.get(Identity)?.ageAt(now) ?? 30, fed: nourish >= 50, wasting: nourish < 20 || sick > 0.5 });
  for (const f of felt) s.game.say(FEELS[f.trait][f.up ? 0 : 1]);
}
