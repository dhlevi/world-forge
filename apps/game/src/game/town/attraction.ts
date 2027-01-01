/**
 * Attraction in play (docs/design/characters.md, Attraction; backlog C6 and C7): the rules
 * (rules/attraction.ts) asked of the people met and the wanderer, and what follows, all in hints,
 * never in numbers, and none of it where the game's content leaves attraction out (game/content.ts).
 *
 * - **First impressions:** someone drawn to the wanderer likes them sooner (an opinion of its own,
 *   "liked the look of you", fading slowly); someone put off by their looks a little less. A strong
 *   pull, or a strong dislike, shows on meeting.
 * - **Talk:** persuading or deceiving someone drawn to the wanderer is easier, one put off by them
 *   harder; haggling with a seller is easier where they are drawn to the wanderer, and harder where
 *   the wanderer is taken with them.
 * - **Looking someone over:** whether the wanderer finds them striking, and (once met) whether they
 *   seem to like the look of the wanderer.
 */
import type { Actor } from '../../actors/actor';
import type { Mod } from '../../actors/checks';
import { Identity } from '../../actors/components/index';
import type { Resident } from '../../world/population';
import { ADULT, appeal, looksOf, tastesOf, tastesWords, type Feature, type Tastes } from '../../rules/attraction';
import type { ContentOptions } from '../content';

/** What attraction asks of the game (docs/architecture.md, The session). */
export interface AttractionCtx {
  state: { content: ContentOptions };
  readonly player: Actor | null;
  o: { settings: { seed: string } };
}

/** An opinion's causes: liked or disliked the wanderer's looks, how much (at the most), and how slowly it fades (days to half). */
export const LIKED = 'liked the look of you', DISLIKED = 'did not care for your looks';
/** The causes of opinion that attraction gives (muted while the game leaves attraction out). */
export const LOOKS_CAUSES: ReadonlySet<string> = new Set([LIKED, DISLIKED]);
const LIKED_MOST = 12, DISLIKED_MOST = 8, LIKED_HALF = 60, DISLIKED_HALF = 20;
/** The most a pull or a dislike moves a check of talk (Persuasion, Deception, Trading). */
const CHECK_MOST = 10, CHECK_PUT_OFF = 6, TAKEN_MOST = 8;

export class Attraction {
  constructor(private readonly s: AttractionCtx) {}

  /** Whether the game includes attraction. */
  get on(): boolean {
    return this.s.state.content.attraction;
  }

  /** The wanderer's own tastes (rolled from who they are, not chosen). */
  wandererTastes(a: Actor | null = this.s.player): Tastes | null {
    const id = a?.get(Identity)?.d;
    return id ? tastesOf(`${this.s.o.settings.seed}#wanderer#${id.full}#${id.homeId}`, id.female) : null;
  }

  /** A person's tastes (by their id in the world). */
  tastesOf(r: Resident): Tastes {
    return tastesOf(`${this.s.o.settings.seed}#${r.p.id}`, r.p.female);
  }

  /** How a person is drawn to the wanderer (-1 to 1; 0 where the game leaves attraction out), and why. */
  toWanderer(r: Resident): { v: number; liked: Feature[]; disliked: Feature[] } {
    const a = this.s.player;
    if (!this.on || !a) return { v: 0, liked: [], disliked: [] };
    const mine = looksOf(r.actor, r.p.age);
    return appeal(this.tastesOf(r), mine, looksOf(a), `${r.p.id}>wanderer`);
  }

  /** Whether someone could be drawn to the wanderer at all: to one of their sex, and both of them grown. */
  couldBe(r: Resident): boolean {
    const me = this.s.player?.get(Identity)?.d, t = this.tastesOf(r).drawnTo;
    return this.on && !!me && r.p.age >= ADULT && (t === 'both' || t === (me.female ? 'women' : 'men'));
  }

  /** How the wanderer is drawn to a person (-1 to 1; 0 where the game leaves attraction out). */
  fromWanderer(r: Resident): number {
    const a = this.s.player, t = this.wandererTastes();
    if (!this.on || !a || !t) return 0;
    return appeal(t, looksOf(a), looksOf(r.actor, r.p.age), `${r.p.id}>wanderer`).v;
  }

  /** The wanderer's tastes in words, for the character sheet (null where the game leaves attraction out). */
  wandererWords(): string | null {
    const t = this.wandererTastes();
    return this.on && t ? tastesWords(t) : null;
  }

  /**
   * On meeting (game/town/talking.ts): the opinion a pull or a dislike gives, once (it fades slowly), and
   * a line to show where it is strong (null: nothing shows).
   */
  impression(r: Resident, ops: { recent(id: string, why: string, t: number, within: number): number; add(id: string, name: string, why: string, value: number, t: number, half: number): void }, t: number): string | null {
    const { v } = this.toWanderer(r);
    const p = r.p, YEAR = 365 * 86400;
    if (v >= 0.2 && ops.recent(p.id, LIKED, t, YEAR) === 0) {
      ops.add(p.id, p.name, LIKED, Math.round(LIKED_MOST * Math.min(1, v)), t, LIKED_HALF);
      if (v >= 0.45) return `${p.given} looks at you a moment longer than there is any need to.`;
    } else if (v <= -0.2 && ops.recent(p.id, DISLIKED, t, YEAR) === 0) {
      ops.add(p.id, p.name, DISLIKED, -Math.round(DISLIKED_MOST * Math.min(1, -v)), t, DISLIKED_HALF);
      if (v <= -0.35) return `${p.given} looks you up and down, and seems unimpressed.`;
    }
    return null;
  }

  /** What a pull or a dislike does to a check of talk with a person (Persuasion, Deception; Trading with a seller). */
  mods(r: Resident, skill: string): Mod[] {
    if (!this.on) return [];
    const out: Mod[] = [];
    const { v } = this.toWanderer(r);
    if (v >= 0.15) out.push({ why: `${r.p.female ? 'she' : 'he'} likes the look of you`, value: Math.round(CHECK_MOST * Math.min(1, v)) });
    else if (v <= -0.15) out.push({ why: `${r.p.female ? 'she' : 'he'} does not care for your looks`, value: -Math.round(CHECK_PUT_OFF * Math.min(1, -v)) });
    if (skill === 'trading') {
      const w = this.fromWanderer(r);
      if (w >= 0.3) out.push({ why: `you are taken with ${r.p.female ? 'her' : 'him'}`, value: -Math.round(TAKEN_MOST * Math.min(1, w)) });
    }
    return out;
  }

  /** Lines for looking a person over: how the wanderer finds them, and (once met) how they seem to find the wanderer. */
  cardLines(r: Resident, met: boolean): { looks: string[]; toward: string[] } {
    if (!this.on) return { looks: [], toward: [] };
    const her = r.p.female ? 'her' : 'him', she = r.p.female ? 'She' : 'He';
    const w = this.fromWanderer(r), { v } = this.toWanderer(r);
    const looks = w >= 0.7 ? [`You can hardly keep your eyes off ${her}.`] : w >= 0.4 ? [`You find ${her} striking.`] : [];
    const toward = !met ? [] : v >= 0.25 ? [`${she} seems to like the look of you.`] : v <= -0.25 ? [`${she} does not seem to care for your looks.`] : [];
    return { looks, toward };
  }
}
