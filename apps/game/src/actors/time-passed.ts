/** Time passing, told to a part of a person as a message (engine/messages.ts): whether it was that, and the part let to live through it. */
import type { Message } from '../engine/messages';
import type { TimeCtx } from './components';

export function livesThrough(part: { advance(dt: number, ctx: TimeCtx, now: number): void }, m: Message): boolean {
  if (m.type !== 'time.passed') return false;
  const { dt, ctx, now } = (m as Message<'time.passed'>).payload;
  part.advance(dt, ctx ?? {}, now);
  return true;
}
