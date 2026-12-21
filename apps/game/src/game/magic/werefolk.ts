/**
 * Werefolk (docs/design/magic.md, Stage M17): a first, plain form of them, to stand until the
 * lycanthropy the user is designing takes its place.
 *
 * - **Who:** one person in so many of the wild lands (not in a settlement; never the watch), by their
 *   id, is a were: a wolf or, one in three, a bear.
 * - **When:** on a night of a near-full moon (lit four fifths or more) they are in the beast's shape
 *   (drawn as it: game/magic/shapes.ts asks), and go at the wanderer when they see them.
 * - **Against them:** Moonlight calls them back to their own shape until dawn (game/magic/high-rank.ts);
 *   True Seeing shows a were for what they are, by day or night; a silver blade wounds them the more
 *   (game/fights.ts asks).
 *
 * Proposed numbers, to tune in play.
 */
import { SPECIES_BY_ID, type Species } from '@worldforge/core/local/fauna';
import { hashString } from '@worldforge/core/gen/rng';
import { Magic } from '../../actors/components/index';
import type { Item } from '../../actors/items/item';
import { cap, chebXY } from '../../util';
import type { Resident } from '../../world/population';
import type { Spellcasting } from './magic';
import type { PlaySession } from '../session';

export interface WerefolkSave {
  forced?: [string, number][];
}

/** One person of the wild lands in so many is a were; the moon lit so much makes them change; a silver blade's wound more. */
export const WERE_ONE = 200, WERE_MOON = 0.85, SILVER_MORE = 0.6;

export class Werefolk {
  /** Called back to their own shape (by Moonlight), until then. */
  private forced = new Map<string, number>();
  /** Those who have gone at the wanderer this night, and those True Seeing has shown. */
  private roused = new Set<string>();
  private shown = new Set<string>();
  private night = -1;

  constructor(private readonly s: PlaySession, private readonly mc: Spellcasting) {}

  private get g() {
    return this.s.game;
  }

  /** Whether a person is a were (one in so many of the wild lands). */
  isWere(r: Resident): boolean {
    if (r.p.template === 'guard' || this.s.justice.settlement()) return false;
    return hashString(`were|${r.p.id}`) % WERE_ONE === 0;
  }

  /** The beast a were becomes. */
  beastOf(r: Resident): Species | undefined {
    return SPECIES_BY_ID.get(hashString(`were-kind|${r.p.id}`) % 3 === 0 ? 'brown_bear' : 'wolf');
  }

  /** Whether it is a night of the near-full moon. */
  moonNight(now = this.g.time): boolean {
    const sky = this.s.weather.sky(now);
    return sky.sun.phase === 'night' && sky.moon.lit >= WERE_MOON;
  }

  /** Whether a were is in the beast's shape now. */
  changed(r: Resident): boolean {
    return this.isWere(r) && this.moonNight() && (this.forced.get(r.p.id) ?? 0) <= this.g.time;
  }

  /** The shape a person is in as a were now (game/magic/shapes.ts asks), if they are. */
  formOf(id: string): Species | undefined {
    const r = this.s.people.person(id);
    return r && r.present && this.changed(r) ? this.beastOf(r) : undefined;
  }

  /** Moonlight calls a were back to their own shape, until the night is over. Returns whether they were one. */
  forceBack(id: string): boolean {
    const r = this.s.people.person(id);
    if (!r || !this.changed(r)) return false;
    this.forced.set(id, this.g.time + 12 * 3600);
    r.fight = null;
    return true;
  }

  /** A silver blade's blow at a were (game/fights.ts): their wound the deeper. Returns the words, or null. */
  silver(r: Resident, weapon: Item | null): string | null {
    if (!weapon || weapon.stuff !== 'silver' || !this.isWere(r)) return null;
    this.mc.healthOf({ kind: 'person', r })?.hurt({ kind: 'burn', sev: 2 + SILVER_MORE * 5, cause: 'silver', now: this.g.time });
    return `the silver burns ${r.p.given} like fire`;
  }

  tick(now: number): void {
    const g = this.g;
    const day = Math.floor((now + 12 * 3600) / 86400);
    if (day !== this.night) {
      this.night = day;
      this.roused.clear();
    }
    for (const [id, t] of [...this.forced]) if (t <= now) this.forced.delete(id);
    if (this.s.state.mode !== 'local') return;
    const sees = !!this.s.player?.get(Magic)?.has('truesight', now);
    for (const r of this.s.people.all()) {
      if (!r.present || r.z !== g.z || !this.isWere(r) || !g.isVisible(r.x, r.y)) continue;
      if (sees && !this.shown.has(r.p.id)) {
        this.shown.add(r.p.id);
        g.say(`Your true sight shows the beast inside ${r.p.given}: a were${this.beastOf(r)?.id === 'wolf' ? 'wolf' : '-bear'}.`);
      }
      if (this.changed(r) && !this.roused.has(r.p.id) && chebXY(r.x, r.y, g.px, g.py) <= 12) {
        this.roused.add(r.p.id);
        this.s.strife.start(r, 'kill', 'player', now);
        g.say(`${cap(r.p.given)} throws back their head under the moon, and it is a ${this.beastOf(r)?.name ?? 'beast'} that comes at you!`, undefined, 'hurt');
      }
    }
  }

  export(): WerefolkSave {
    return this.forced.size ? { forced: [...this.forced] } : {};
  }

  import(d: WerefolkSave | undefined): void {
    this.forced = new Map(d?.forced ?? []);
    this.roused.clear();
    this.shown.clear();
  }
}
