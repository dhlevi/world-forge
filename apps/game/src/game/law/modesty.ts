/**
 * Going without clothes (docs/design/justice.md, J8; from play, 21 December 2026; decided with the
 * user: by the people's ways, their faith and the land's warmth).
 *
 * - **Naked** is nothing worn over the loins (the waist or the legs); **bare above** is the loins
 *   covered but nothing over the body. In the water, at the baths, or in a beast's form, neither counts.
 * - **How strict the people are** (`strictness`, 0 easy to 3 strict): a zealous faith, Legalists, a
 *   cold land and a city make them stricter; a hot land, the tribes (where coin is scarce: the New
 *   World), and a people open to strangers easier.
 * - **What comes of it**, among those who see it (within eight paces, in sight):
 *   - easy (under 0.5): nothing; bare above, nothing anywhere but where they are strict.
 *   - middling (0.5 to 1.5): stares and remarks, and each thinks a little the worse (once an hour).
 *   - strict (1.5 and over), in a settlement: they think the worse; the watch tell the wanderer to
 *     cover themselves, and, ignored a minute and more, it is indecency (a fine: world/law.ts),
 *     and the watch come to take them.
 *
 * Proposed numbers, to tune in play.
 */
import { CULTURES } from '@worldforge/core/names/cultures';
import { defOf } from '../../actors/items/item';
import { Inventory } from '../../actors/items/inventory';
import { callName, isWatch } from '../../world/folk-fight';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { TILE_M } from '@worldforge/core/local/chunk';
import type { PlaySession } from '../session';
import { cap, cheb } from '../../util';

/** Within this many tiles, and in sight, folk notice. */
const NOTICE = 8;
/** What one who sees it thinks (once an hour each), by how strict the place is. */
const MILD_REGARD = -2, STRICT_REGARD = -6;
/** Seconds the watch give to cover up before it is a crime. */
const WATCH_GRACE = 60;

export type Bareness = 'dressed' | 'bare above' | 'naked';

export class Modesty {
  private noted = new Map<string, number>();
  private warnedAt = -1;
  private toldAt = -1e9;

  constructor(private readonly s: PlaySession) {}

  /** How the wanderer is dressed: naked (nothing over the loins), bare above, or dressed. */
  bareness(): Bareness {
    const inv = this.s.player?.get(Inventory);
    if (!inv) return 'dressed';
    const covered = new Set<string>();
    for (const i of inv.d.items) if (i.loc?.at === 'worn') for (const r of defOf(i).wear?.regions ?? []) covered.add(r);
    if (!covered.has('waist') && !covered.has('legs')) return 'naked';
    return covered.has('torso') ? 'dressed' : 'bare above';
  }

  /** Whether it is excused here: in the water, at the baths, in a beast's form. */
  private excused(): boolean {
    const g = this.s.game;
    if (this.s.shapes.form()) return true;
    if (g.z === null && GROUND_TILES[g.map.groundAt(g.px, g.py, null)]?.water) return true;
    const here = this.s.placeNear(g.px, g.py, 14, true);
    return here?.role === 'bathhouse';
  }

  /** How strict the people here are about it (0 easy to 3 strict). */
  strictness(): number {
    const g = this.s.game, site = this.s.settlementSite(), ci = site?.cultureIndex ?? this.s.townCulture() ?? undefined;
    const c = ci === undefined ? undefined : CULTURES[ci];
    const t = c?.traditions ?? [];
    let k = 1;
    if (site?.zealous) k += 1;
    if (t.includes('legalists')) k += 0.5;
    if (t.includes('xenophile')) k -= 0.3;
    const env = c?.env;
    const lat = Math.abs(this.s.travel.frame.toLL([(g.px + 0.5) * TILE_M, -(g.py + 0.5) * TILE_M])[1]);
    const hot = (env?.hot ?? 0) > 0.5 || lat < 23, cold = (env?.cold ?? 0) > 0.5 || lat > 55;
    if (hot) k -= 1;
    if (cold) k += 0.5;
    if (site && (site.tier === 'city' || site.tier === 'capital')) k += 0.3;
    // The tribes (coin scarce in the realm: the New World): little made of it.
    const m = this.s.markets.here();
    if (m && m.realm >= 0 && this.s.realms.realm(m.realm)?.scarce) k -= 1;
    return Math.max(0, Math.min(3, k));
  }

  /** Each turn on the local map: those about take note; where the people are strict, the watch speak up, and then the law. */
  run(): void {
    const s = this.s, g = s.game;
    if (s.state.mode !== 'local' || s.state.dead) return;
    const bare = this.bareness();
    if (bare === 'dressed' || this.excused()) {
      this.warnedAt = -1;
      return;
    }
    const k = this.strictness() - (bare === 'bare above' ? 1 : 0);
    if (k < 0.5) return;
    const seen = [...s.people.all()].filter((r) => r.present && !r.fight && !r.plight && r.where !== 'asleep' && r.z === g.z && cheb(r, g.px, g.py) <= NOTICE && g.isVisible(r.x, r.y) && !s.magic.lycan.folk.changed(r));
    if (!seen.length) return;
    const what = bare === 'naked' ? 'naked' : 'bare to the waist';
    for (const r of seen) {
      if (g.time - (this.noted.get(r.p.id) ?? -1e9) < 3600) continue;
      this.noted.set(r.p.id, g.time);
      s.people.opinions.add(r.p.id, r.p.name, `saw you go about ${what}`, k >= 1.5 ? STRICT_REGARD : MILD_REGARD, g.time, 7, false);
    }
    if (g.time - this.toldAt > 300) {
      this.toldAt = g.time;
      const r = seen.find((x) => !isWatch(x)) ?? seen[0];
      const nm = cap(callName(r, s.people.opinions));
      g.say(k >= 1.5 ? `${nm} gasps and turns away; others point and mutter at you, ${what} in the street.` : `${nm} stares at you, ${what}, and someone laughs.`);
    }
    if (this.noted.size > 400) this.noted.clear();
    // Where the people are strict, in a settlement: the watch tell them to cover up, then it is a crime.
    const place = s.justice.settlement();
    if (k < 1.5 || !place) return;
    const w = seen.find((r) => isWatch(r));
    if (!w) return;
    const name = cap(callName(w, s.people.opinions));
    if (this.warnedAt < 0) {
      this.warnedAt = g.time;
      g.say(s.people.voice(w, 'Cover yourself! There are children about. Get some clothes on, or come with me.', name));
    } else if (g.time - this.warnedAt >= WATCH_GRACE) {
      this.warnedAt = g.time;
      g.say(s.people.voice(w, 'I warned you. You will answer for this before the court.', name));
      if (s.law.crime(place, 'indecency', 'the town', seen.length, g.time)) s.justice.callWatch(w, 2);
    }
  }
}
