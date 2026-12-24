/**
 * Ships of the wanderer's come after while they are ashore (docs/design/water.md, W7; backlog N47).
 *
 * - **At anchor** a ship may be set on, any day; the likelier in the waters of a captain with a name (game/water/rovers.ts), and most by one with a
 *   score to settle. In a harbour she is safe.
 * - **Near by,** the wanderer hears it, and has some hours to row out and stand with the crew: it is then a meeting like any other
 *   (game/water/piracy.ts), but with her anchor down.
 * - **Else** her crew settle it, by how many they are and what they can do: she is held; or gone through, half her hold emptied; or taken, her people
 *   put off in the boat. The wanderer hears of a ship lost as word comes; of the rest when they are next aboard.
 * - **Taken,** she is not sunk: whoever has her sails her, till the wanderer meets them.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { HULLS, ROW_KM } from '../../rules/own-ship';
import { SAILS } from '../../rules/piracy';
import { HEARD_KM, holds, plainName, RAID_DAY, RAID_ROVER, RAID_S, RANGE_KM, WORD_KM } from '../../rules/rovers';
import { cap } from '../../util';
import type { PlaySession } from '../session';
import type { OwnShip } from './ships';

const DAY = 86400;

export interface RaidsData {
  /** The last day looked at. */
  day: number;
  /** One going on now, within hearing: the ship, whose it is (a captain's port), and when it is settled without the wanderer. */
  on?: { ship: string; home?: string; until: number; seed: number };
  /** Word on its way: what, and when it comes. */
  word?: { at: number; text: string; ship: string }[];
}

export class Raids {
  d: RaidsData = { day: -1 };

  constructor(private readonly s: PlaySession) {}

  /** The chance that a ship lying where she does is come after in a day; and by whom. */
  chance(ship: OwnShip): { p: number; home?: string } {
    if (ship.at.port || ship.due !== undefined || HULLS[ship.hull].river || ship === this.s.ships.aboard()) return { p: 0 };
    let p = RAID_DAY * this.s.rovers.waters(ship.at.lon, ship.at.lat), home: string | undefined, most = 0;
    for (const x of this.s.rovers.about(ship.at.lon, ship.at.lat).slice(0, 3)) {
      const w = RAID_ROVER * (1 - x.km / RANGE_KM) * (this.s.rovers.d.by[x.c.home]?.grudge ? 2 : 1);
      p += w;
      if (w > most) [most, home] = [w, x.c.home];
    }
    return { p: Math.min(0.15, p), home: most > RAID_DAY ? home : undefined };
  }
  /** What is said of a place to leave her, as the wanderer goes ashore; or nothing. */
  warns(ship: OwnShip): string {
    const { home } = this.chance(ship);
    return home ? ` These are the waters of ${this.s.rovers.captain(home).name}: she would lie easier in a harbour.` : '';
  }

  /** The one going on now, if the wanderer can still get to it. */
  alarm(): { ship: OwnShip; mins: number } | null {
    const o = this.d.on, ship = o && this.s.ships.own.find((x) => x.id === o.ship);
    return o && ship ? { ship, mins: Math.max(0, Math.round((o.until - this.s.game.time) / 60)) } : null;
  }

  /** Each turn: word come in; a raid settled; and, each day, whether there is one. */
  run(): void {
    const s = this.s, d = this.d, now = s.game.time, day = Math.floor(now / DAY);
    for (const w of [...(d.word ?? [])]) if (now >= w.at) {
      d.word = d.word!.filter((x) => x !== w);
      s.game.say(w.text, undefined, 'hurt');
    }
    if (d.on && (now >= d.on.until || !this.alarm())) {
      const o = d.on, ship = this.alarm()?.ship;
      d.on = undefined;
      if (ship) this.settle(ship, o.home, o.seed, true);
    }
    if (day === d.day) return;
    // (Many days gone at once are each looked at, to a month of them.)
    const from = d.day < 0 ? day : Math.max(d.day + 1, day - 30);
    d.day = day;
    for (let k = from; k <= day; k++) for (const ship of [...s.ships.own]) {
      // (Not on the day she was left.)
      if (d.on || Math.floor(ship.since / DAY) >= k) continue;
      const seed = hashString(`${s.o.settings.seed}#raid#${ship.id}#${k}`), r = mulberry32(seed), c = this.chance(ship);
      if (r() >= c.p) continue;
      if (k === day && this.near(ship) && s.ships.crew.fit(ship).length) this.cry(ship, c.home, seed);
      else this.settle(ship, c.home, seed, false);
    }
  }
  /** Whether the wanderer is where they could hear of it, and row out. */
  private near(ship: OwnShip): boolean {
    const s = this.s;
    return !s.voyages.active && !s.state.dead && !s.belowLand() && s.state.mode !== 'deep' && !s.heldWhy() && s.ships.off(ship) <= ROW_KM;
  }
  private cry(ship: OwnShip, home: string | undefined, seed: number): void {
    const s = this.s, g = s.game;
    this.d.on = { ship: ship.id, home, until: g.time + RAID_S, seed };
    s.travel.stop();
    g.stopRun = true;
    if (g.activity === 'sleep') g.activity = 'rest';
    const c = home ? s.rovers.captain(home) : null;
    g.say(`A horn, over the water, and then again, and it does not stop. There are boats in the water round ${ship.name}${c ? `, and beyond her ${c.look}: ${c.ship}` : ', and a low dark ship beyond her'}. Your crew are at the rail. (Shift+B: row out to her. They can hold for a few hours, perhaps.)`, undefined, 'hurt');
  }

  /** Rowing out to her: they hold till the wanderer is there. */
  rowing(ship: OwnShip): void {
    if (this.d.on?.ship === ship.id) this.d.on.until += RAID_S;
  }
  /** The wanderer over her side in time: met, with her anchor down (game/water/ships.ts, `board`). */
  met(ship: OwnShip): void {
    const o = this.d.on, v = this.s.voyages.v;
    if (!v || o?.ship !== ship.id) return;
    this.d.on = undefined;
    v.event = this.s.piracy.raided(o.home, mulberry32(o.seed ^ 0x77));
  }

  /** Settled by her crew alone. */
  private settle(ship: OwnShip, home: string | undefined, seed: number, heard: boolean): void {
    const s = this.s, crew = s.ships.crew, r = mulberry32(seed ^ 0x3c1), c = home ? s.rovers.captain(home) : null, now = s.game.time;
    const list = crew.fit(ship), d = SAILS.pirate, n = c?.hands ?? d.hands[0] + Math.floor(r() * (d.hands[1] - d.hands[0] + 1)), who = c ? `${c.name},` : 'pirates', km = s.belowLand() ? HEARD_KM + s.ships.off(ship) : s.ships.off(ship);
    const held = r() < holds(list.reduce((t, h) => t + (h.p.skill ?? 15) + (h.post === 'boatswain' ? h.n / 2 : 0), 0), n * ((d.skill[0] + d.skill[1]) / 2));
    const { dead, hurt } = crew.bled(ship, held ? 0.05 : 0.14, r);
    const cost = dead ? ` ${dead === 1 ? 'One of them is dead' : `${dead} of them are dead`}.` : hurt ? ' Some of them are hurt.' : '';
    // (What is not heard at once is told when the wanderer is next aboard.)
    const tell = (text: string, bad: boolean) => {
      if (heard || km <= HEARD_KM) s.game.say(text, undefined, bad ? 'hurt' : undefined);
      else ship.news = [...(ship.news ?? []), text];
    };
    if (held) {
      crew.all(ship, 8);
      return tell(`${cap(who)} came for ${ship.name} where she lay, and her crew beat them off.${cost}`, false);
    }
    // One with a name wants the ship; the rest are as glad of what is in her.
    if (r() < (c ? 0.55 : 0.3) || !list.length) {
      const lots = s.cargo.at(`ship:${ship.id}`).map((l): [number, number] => [l.k, l.n]);
      if (home) s.rovers.rec(home).has = { name: ship.name, hull: ship.hull, sound: ship.sound, lots };
      if (home) s.rovers.rec(home).heard = true;
      s.cargo.drop(`ship:${ship.id}`);
      s.ships.lose(ship);
      const text = `${cap(ship.name)} is taken. ${cap(who)} came for her where she lay by ${ship.at.name}${list.length ? `, and put her crew off in the boat${dead ? `, those that were left` : ''}` : ', and there was nobody aboard to stop it'}.${cost}${c ? ` ${cap(plainName(c))} has her now.` : ''}`;
      if (heard || km <= HEARD_KM) s.game.say(text, undefined, 'hurt');
      else this.d.word = [...(this.d.word ?? []), { at: now + (km / WORD_KM) * DAY, ship: ship.name, text: `Word finds you, from a sailor who had it from another: ${text.charAt(0).toLowerCase()}${text.slice(1)}` }];
      return;
    }
    const took = s.cargo.lose(0.5, r, `ship:${ship.id}`);
    ship.food = Math.round((ship.food ?? 0) / 2);
    ship.sound = Math.max(0.1, ship.sound - 0.06);
    crew.all(ship, -8);
    tell(`${cap(who)} came for ${ship.name} where she lay, and went through her${took ? `: ${took} gone, and half her stores` : ', and took half her stores, there being little else'}.${cost}`, true);
  }

  export(): RaidsData | undefined {
    return this.d.on || this.d.word?.length || this.s.ships.own.length ? (JSON.parse(JSON.stringify(this.d)) as RaidsData) : undefined;
  }
  import(d: RaidsData | undefined): void {
    this.d = d ? (JSON.parse(JSON.stringify(d)) as RaidsData) : { day: -1 };
  }
}
