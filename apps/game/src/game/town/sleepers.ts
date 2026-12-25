/**
 * People asleep where the wanderer goes (from play, 24 December 2026): what wakes them, what they do of it, and the ways past them.
 *
 * - **Noise** (world/senses.ts, wakeChance): a fight in the house wakes nearly all in it; a door opened or a step beside the bed may, and
 *   seldom does when the wanderer sneaks. Woken, they lie awake a while. With a fight upon the wanderer the bold come to help and the rest
 *   run crying for the watch; an intruder is met as any awake would meet one (game/town/households.ts); others grumble.
 * - **Woken by hand**: no assault. They think a little the less of one who does it, and an intruder is still an intruder.
 * - **Stepped over**: walked into twice, one lying in the way is stepped over to the tile beyond. They may wake.
 */
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { Health } from '../../actors/health';
import { Skills } from '../../actors/components';
import { morale } from '../../rules/combat';
import { callName, courage } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import type { Noise } from '../../world/senses';
import { AIR_GROUND } from '../game';
import type { PlaySession } from '../session';
import { cap, listAnd } from '../../util';

/** Seconds one woken by hand lies awake; stepping over takes; and a first bump is kept in mind. */
const AWAKE_S = 900, OVER_S = 4, ASK_S = 60;

/** The chance one stepped over wakes: less when sneaking, and with skill in it. */
export const overChance = (sneaking: boolean, skill: number): number => (sneaking ? Math.max(0.03, 0.2 - skill / 400) : 0.4);

export class Sleepers {
  private ask: { id: string; until: number } | null = null;
  private calledAt = -Infinity;
  private watchAt = -Infinity;

  constructor(private readonly s: PlaySession) {}

  private name(r: Resident): string {
    return callName(r, this.s.people.opinions);
  }

  /** The wanderer in a private house of theirs without leave. */
  private intruded(r: Resident): boolean {
    const hh = this.s.households, bid = hh.here();
    return !!bid && bid === r.p.homeId && hh.isPrivate(bid) && !hh.permitted(bid);
  }

  // ---- Woken by noise -------------------------------------------------------------------------

  woken(rs: Resident[], n: Omit<Noise, 'by'>): void {
    const s = this.s, g = s.game, seen = rs.filter((r) => g.isVisible(r.x, r.y) && r.z === g.z);
    const loud = n.kind === 'fight' || n.kind === 'shout';
    if (seen.length) {
      const names = seen.slice(0, 3).map((r) => this.name(r)), more = seen.length - names.length;
      g.say(`${cap(listAnd(more ? [...names, `${more} more`] : names))} ${seen.length > 1 ? 'wake' : 'wakes'}${loud ? ' with a start' : ''}.`);
    } else if (loud && g.time - this.calledAt > 120) {
      this.calledAt = g.time;
      g.say(`Somewhere near, a voice thick with sleep: ${s.people.voice(rs[0], 'What is that? Who is there?', 'Someone')}`);
    }
    // By a step or a door: a grumble (an intruder is answered by the household).
    if (!loud) {
      const r = seen.find((x) => !s.company.has(x.p.id) && x.p.template !== 'bandit' && !this.intruded(x));
      if (r) s.people.onBubble(r, 'Mm? Who is that?');
      return;
    }
    const foe = s.rescue.setOnBy();
    if (foe) this.answer(rs, foe);
  }

  /** Woken to one set upon: children run, the bold come to help (not one who broke in), the rest run crying for the watch. */
  private answer(rs: Resident[], foe: { id: string; at: { x: number; y: number } }): void {
    const s = this.s, g = s.game, told: string[] = [];
    let cried = false;
    for (const r of rs) {
      if (r.z !== g.z || r.fight || r.plight || s.company.has(r.p.id) || r.p.template === 'bandit' || r.p.id === foe.id) continue;
      const h = r.actor.get(Health), intruded = this.intruded(r), shown = g.isVisible(r.x, r.y), nm = cap(this.name(r));
      if (r.p.age >= 14 && !intruded && courage(r) <= 0.4 && (!h || morale(h) >= courage(r))) {
        s.rescue.join(r, foe.id);
        if (shown) told.push(`${nm} is up, and comes to your aid!`);
      } else if (r.p.age < 14 || courage(r) > 0.4) {
        s.strife.flee(r, g, false, foe.at);
        cried ||= r.p.age >= 14;
        if (shown) told.push(`${nm} is up and running${r.p.age < 14 ? ', wailing' : ', crying for help'}.`);
      }
    }
    for (const t of told.slice(0, 3)) g.say(t);
    if (cried && s.justice.settlement() && g.time - this.watchAt > 300) {
      this.watchAt = g.time;
      s.justice.sendWatch(2, foe.id, 'against');
    }
  }

  // ---- Woken by hand --------------------------------------------------------------------------

  wake(r: Resident): void {
    const s = this.s, g = s.game, nm = this.name(r);
    if (r.where !== 'asleep') return g.say(`${cap(nm)} is awake.`);
    g.time += OVER_S;
    if (r.spellbound && r.spellbound.until > g.time) {
      g.say(`You shake ${nm} by the shoulder, but ${r.p.female ? 'she' : 'he'} does not wake. It is no common sleep.`);
      return this.s.advance(0);
    }
    s.people.rouse(r, g, AWAKE_S);
    g.say(`You shake ${nm} by the shoulder until ${r.p.female ? 'she' : 'he'} wakes.`);
    // Without leave to be there, they answer as to any intruder (game/town/households.ts); woken to danger, nobody minds.
    const foe = s.rescue.setOnBy();
    if (foe) this.answer([r], foe);
    else if (!s.company.has(r.p.id) && r.p.template !== 'bandit' && !this.intruded(r)) {
      const like = s.people.opinions.of(r.p.id, g.time);
      s.people.opinions.add(r.p.id, r.p.name, 'woke me', -3, g.time, 7, false);
      g.say(s.people.voice(r, r.p.age < 12 ? 'Is it morning?' : like >= 20 ? 'Mm? Oh, it is you. What is it?' : 'What? What is it? Do you know the hour?', cap(nm)));
    } else if (s.company.has(r.p.id)) g.say(s.people.voice(r, 'I am up, I am up.', cap(nm)));
    else if (this.intruded(r)) s.people.opinions.add(r.p.id, r.p.name, 'woke me in my own house', -5, g.time, 14, false);
    s.advance(0);
  }

  // ---- Stepped over ---------------------------------------------------------------------------

  /** Walked into, asleep: told the first time; stepped over the second. Returns what is said, or '' where the wanderer has moved. */
  bump(r: Resident): string {
    const g = this.s.game, nm = this.name(r), him = r.p.female ? 'her' : 'him';
    const to = this.beyond(r);
    if (!to) return `${cap(nm)} is asleep there, with no room to step over ${him}. (Right-click to wake ${him}.)`;
    if (this.ask?.id !== r.p.id || g.time > this.ask.until) {
      this.ask = { id: r.p.id, until: g.time + ASK_S };
      return `${cap(nm)} is asleep there. (Step again to step over ${him}; right-click to wake ${him}.)`;
    }
    this.ask = null;
    const skill = this.s.player?.get(Skills), wakes = !(r.spellbound && r.spellbound.until > g.time) && g.dice.random() < overChance(g.sneaking, skill?.effective('sneak') ?? 0);
    g.say(`You step over ${nm}${wakes ? `, and ${r.p.female ? 'she' : 'he'} wakes under you` : ''}.`);
    if (g.sneaking) skill?.practise('sneak', 0.3, g.time);
    if (wakes) this.s.people.rouse(r, g, AWAKE_S);
    g.stepOver(to.x, to.y, OVER_S);
    if (wakes && !this.intruded(r) && !this.s.company.has(r.p.id)) g.say(this.s.people.voice(r, 'Mind where you put your feet!', cap(nm)));
    this.s.advance(0);
    return '';
  }

  /** The free tile beyond a sleeper, the way the wanderer is going; or beyond two who lie together. */
  private beyond(r: Resident): { x: number; y: number } | null {
    const s = this.s, g = s.game, dx = r.x - g.px, dy = r.y - g.py;
    for (let k = 2; k <= 3; k++) {
      const x = g.px + dx * k, y = g.py + dy * k;
      const next = s.people.at(x, y, g.z);
      if (next) {
        if (next.where === 'asleep') continue;
        return null;
      }
      const gid = g.map.groundAt(x, y, g.z);
      if (!g.map.passableAt(x, y, g.z) || gid === AIR_GROUND || GROUND_TILES[gid]?.water || g.burningAt(x, y) || (g.z === s.fauna.lv && s.fauna.at(x, y))) return null;
      return { x, y };
    }
    return null;
  }
}
