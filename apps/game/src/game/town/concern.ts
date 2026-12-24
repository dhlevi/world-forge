/**
 * What people make of a wanderer who is hurt (from play, 24 December 2026): those who pass near and see it say so, by who they are and what
 * they think of them; and one spoken to speaks of it first, and can say where to have it seen to.
 */
import { Health } from '../../actors/health';
import { hashString } from '@worldforge/core/gen/rng';
import { bearing, chebXY, compassWord } from '../../util';
import type { Resident } from '../../world/population';
import { isWatch } from '../../world/folk-fight';
import type { PlaySession } from '../session';

/** How near they must be to speak, how long before the same one does again, and between any two (s). */
const NEAR = 5, AGAIN_S = 4 * 3600, BETWEEN_S = 45;
/** Those who can do something about it. */
const TENDS = /surgeon|physician|healer|barber|nurse|midwife|apothecary|herbalist|leech|monk|\bnun\b|priest|infirmar/i;

/** How hurt one looks: not; hurt (blood on the ground, or a face drawn with pain); or badly. */
export function hurtLooks(h: Health | undefined): 0 | 1 | 2 {
  if (!h) return 0;
  const b = h.bleeding(), s = h.bloodShare(), p = h.pain();
  return b >= 600 || s < 0.75 || p >= 0.6 ? 2 : b >= 200 || s < 0.88 || p >= 0.35 ? 1 : 0;
}

const SAID: Record<'tends' | 'watch' | 'child' | 'foe' | 'other', [string[], string[]]> = {
  tends: [['You are hurt. Let me look at that, when you have a moment.', 'That wants cleaning before it wants anything else.'], ['Sit down before you fall down. Now. Let me see it.', 'Stop walking about on that. You are leaving yourself all over the street.']],
  watch: [['Who did that to you?', 'You are bleeding. Is there trouble I should know of?'], ['Hold up. Who has done this? Where are they?', 'You need a surgeon, not a stroll. Go on, before I have a body to write down.']],
  child: [['Does it hurt?', 'You have got blood on you.'], ['Mam! Mam, that one is all over blood!', 'Are you going to die?']],
  foe: [['Somebody got there before me, I see.', 'Bled yourself, have you.'], ['Not in front of my door, if it is all the same to you.', 'I should lie down, if I were you. Anywhere will do.']],
  other: [['You are hurt, friend.', 'That looks sore. Have you had it seen to?', 'You are dripping.'], ['Gods, you are bleeding badly! Somebody fetch a healer!', 'You are white as milk. Sit down, for pity\'s sake.', 'Look at the state of you. You need a surgeon, now.']],
};

export class Concern {
  private last = -1e9;
  private spoke = new Map<string, number>();

  constructor(private readonly s: PlaySession) {}

  level(): 0 | 1 | 2 {
    return hurtLooks(this.s.player?.get(Health));
  }
  /** What a person says of it, if anything. */
  line(r: Resident, level = this.level()): string | null {
    if (!level || r.p.template === 'bandit') return null;
    const kind = r.p.age < 13 ? 'child' : this.s.people.opinions.of(r.p.id, this.s.game.time) <= -12 ? 'foe' : TENDS.test(r.p.trade) ? 'tends' : isWatch(r) ? 'watch' : 'other', l = SAID[kind][level - 1];
    return l[hashString(`${r.p.id}#hurt#${Math.floor(this.s.game.time / 3600)}`) % l.length];
  }
  /** Each turn: one of those near, who sees it, speaks of it. */
  run(): void {
    const s = this.s, g = s.game, now = g.time;
    if (s.state.mode !== 'local' || s.state.dead || now - this.last < BETWEEN_S) return;
    const level = this.level();
    if (!level) return;
    for (const r of s.people.all()) {
      if (!r.present || r.fight || r.plight || r.talking || r.where === 'asleep' || r.z !== g.z || chebXY(r.x, r.y, g.px, g.py) > NEAR || !g.isVisible(r.x, r.y) || s.company.has(r.p.id)) continue;
      if (now - (this.spoke.get(r.p.id) ?? -1e9) < AGAIN_S) continue;
      const text = this.line(r, level);
      if (!text) continue;
      this.last = now;
      if (this.spoke.size > 200) this.spoke.clear();
      this.spoke.set(r.p.id, now);
      r.facing = Math.abs(g.px - r.x) >= Math.abs(g.py - r.y) ? (g.px > r.x ? 'e' : 'w') : g.py > r.y ? 's' : 'n';
      g.say(s.people.voice(r, text, r.p.given));
      return;
    }
  }
  /** Where in the town it can be seen to, and which way from here. */
  where(): string | null {
    const s = this.s, site = s.hereSite(), [lon, lat] = s.travel.party();
    const order = ['hospital', 'surgeon', 'apothecary', 'temple', 'monastery', 'shrine'];
    const l = (site?.places ?? []).map((p) => ({ p, k: order.findIndex((o) => p.role === o || p.kind === o) })).filter((x) => x.k >= 0).sort((a, b) => a.k - b.k || Math.hypot(a.p.lon - lon, a.p.lat - lat) - Math.hypot(b.p.lon - lon, b.p.lat - lat))[0];
    if (!l) return null;
    const dx = (l.p.lon - lon) * Math.cos((lat * Math.PI) / 180);
    return `${l.p.name}, to the ${compassWord(bearing(dx, l.p.lat - lat))}`;
  }
}
