/**
 * A deserter (quest depth, from 10 December 2026; docs/design/quests.md, The deserter): the start
 * for one whose last career was a soldier's (actors/creation/scenarios.ts). They ran from the army
 * of the realm they served, and it has not forgotten.
 *
 * - **Wanted in the realm:** each settlement of that realm the wanderer comes to has the charge
 *   posted against their own name (world/law.ts, `charge`), so its watch may know them by the
 *   description (less readily than a face seen at a crime: game/law/justice.ts). The sentence is weeks
 *   in the cells, or the rope where the law is harsh. A disguise hides them, as from any charge.
 * - **Standing:** the realm and the soldiers think much the worse of them from the start.
 * - **The army's own:** its patrols on the roads and its camps, while the realm is at war
 *   (game/events.ts), may know a deserter, and come to take them. Taken by the army, they are
 *   flogged and held in the stockade, and then returned to the ranks to finish their term; where the
 *   law is harsh and the realm at war, hanged.
 * - **Clearing it** (the quest "Deserter"): a pardon bought at a keep, barracks or town hall of the
 *   realm; giving oneself up there, or at a camp, to serve out the term (a season in the ranks); a
 *   pardon claimed by one the realm knows well as a hero or a warrior; a sentence served; or the
 *   realm left behind for good (a week beyond its borders). Fled, the wanderer is no longer hunted
 *   abroad, but still wanted at home.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { Skills } from '../../actors/components/index';
import { History } from '../../actors/components/history';
import { harshness } from '../../world/law';
import { SELF } from '../../world/reputation';
import type { Resident } from '../../world/population';
import type { SitePlace } from '../../worker/protocol';
import { moneyWords } from '../quests/words';
import { cap } from '../../util';
import type { Actor } from '../../actors/actor';
import type { Law } from '../../world/law';
import type { FactionBook } from '../../world/factions';
import type { StartSite } from '../../worker/protocol';
import type { Game } from '../game';
import type { Renown } from './reputation';
import type { Quests } from '../quests';
import type { Justice } from './justice';
import type { Realms } from '../economy/realms';

/**
 * What the deserter's part uses of the game (docs/architecture.md, The session: a part declares what
 * it uses, and a test can build it from a few stubs).
 */
export interface DesertionCtx {
  game: Pick<Game, 'time' | 'say' | 'updateHud'>;
  o: { site: Pick<StartSite, 'realm' | 'realmId'> };
  readonly player: Actor | null;
  factions: { book: Pick<FactionBook, 'deed'> };
  reputation: Pick<Renown, 'deed' | 'here' | 'known' | 'persona'>;
  quests: Pick<Quests, 'fromObligation' | 'list' | 'resolve'>;
  law: Pick<Law, 'charge' | 'pardon'>;
  justice: Pick<Justice, 'settlement' | 'jail'>;
  realms: Pick<Realms, 'atWar'>;
  townCulture(): number | null;
}

export type Cleared = 'pardon' | 'served' | 'deed' | 'sentence' | 'fled';

export interface DesertionData {
  /** The realm run from (its id as the settlements give it, "k12"), and its name. */
  realm: { id: string; name: string };
  since: number;
  state: 'wanted' | 'fled' | 'cleared';
  how?: Cleared;
  /** The quest to clear the name. */
  quest?: string;
  /** Since when the wanderer has been beyond the realm's borders (game seconds). */
  abroad?: number;
}

/** The pardon's price (copper); the term served (days) and its pay; the stockade (days). */
export const PARDON = 200, TERM_D = 30, TERM_PAY = 60, STOCKADE_D = 14;
/** A soldier's rations: each of two meals a day (kcal), against the cells' bread (game/law/justice.ts). */
export const RATIONS = 1000;
/** Known by the realm so well (hero or warrior) that a pardon is given for the asking. */
export const PARDON_FAME = 50;
/** Days beyond the borders that make the flight for good. */
export const FLED_D = 7;
/** Where the realm's justice is to be had. */
const COURTS = /^(keep|castle|barracks|command|townhall|moot|moot hall|citadel|watchhouse)$/;

/** One of an army's own: a patrol's, an outlying camp's, or the army's camp's (game/war/soldiering.ts). */
const ARMYS = /^(ev:(soldier|sergeant)|army:)/;

export class Desertion {
  d: DesertionData | null = null;

  constructor(private readonly s: DesertionCtx) {}

  private get g() {
    return this.s.game;
  }

  /** Hunted for desertion (in the realm, or anywhere if not yet fled). */
  get wanted(): boolean {
    return !!this.d && this.d.state !== 'cleared';
  }

  /** The realm the wanderer is in now (its id), if known. */
  here(): { id: string; name: string } | undefined {
    return this.s.reputation.here().realm;
  }

  /** The realm's number (game/economy/realms.ts), from its id. */
  realmNo(id = this.d?.realm.id): number {
    return id && /^k\d+$/.test(id) ? Number(id.slice(1)) : -1;
  }

  /** Whether the wanderer is in the realm run from. */
  inRealm(): boolean {
    return !!this.d && this.here()?.id === this.d.realm.id;
  }

  /** A new game's deserter: the realm of home run from, its regard lost, and the quest to clear it. */
  begin(): void {
    const site = this.s.o.site, h = this.s.player?.get(History);
    if (!site.realm || site.realmId === undefined) return;
    const realm = { id: `k${site.realmId}`, name: site.realm };
    const t = this.g.time;
    this.d = { realm, since: t, state: 'wanted' };
    const rank = h ? Object.entries(h.d.ranks).find(([k]) => k === 'military')?.[1] : undefined;
    this.flight(realm, t, rank !== undefined && rank > 0 ? 'sergeant' : 'soldier');
  }
  /** What the realm and its soldiers make of it, and the quest to clear it. */
  private flight(realm: { id: string; name: string }, t: number, rank: string): void {
    const book = this.s.factions.book;
    book.deed({ id: `realm:${realm.id}`, kind: 'realm', name: realm.name }, 'deserted its army', -40, t);
    book.deed({ id: 'trade:soldiers', kind: 'trade', name: 'soldiers' }, 'deserted the colours', -30, t);
    this.s.reputation.deed('criminal', 4, 3, { realm });
    const q = this.s.quests.fromObligation({
      id: `ob:deserter:${realm.id}${this.s.quests.list.some((q) => q.template === 'tpl_deserter') ? `:${Math.floor(t)}` : ''}`, template: 'tpl_deserter', party: { kind: 'site', id: realm.id, name: realm.name, siteId: null },
      amount: PARDON, what: 'desertion', featured: true, words: { realm: realm.name, rank: `${/^[aeiou]/.test(rank) ? 'an' : 'a'} ${rank}` },
    });
    if (q && this.d) this.d.quest = q.id;
  }

  /** Gone in play from an army the wanderer served in (game/war/soldiering.ts). */
  runs(realm: { id: string; name: string }, rank: string): void {
    const t = this.g.time;
    if (this.wanted) this.settle('fled');
    this.d = { realm, since: t, state: 'wanted' };
    this.flight(realm, t, rank);
  }

  /** Each turn: the charge posted in the realm's towns; the borders crossed for good. */
  run(): void {
    const d = this.d;
    if (!d || d.state === 'cleared') return;
    const t = this.g.time, town = this.s.justice.settlement(), inRealm = this.inRealm(), here = this.here();
    if (town && inRealm) this.s.law.charge(town, 'desertion', `the army of ${d.realm.name}`, t);
    if (d.state !== 'wanted') return;
    // Beyond its borders (in a known other realm): a week of it, and the flight is for good.
    if (here && !inRealm) {
      d.abroad ??= t;
      if (t - d.abroad >= FLED_D * 86400) {
        d.state = 'fled';
        d.how = 'fled';
        this.settle('fled');
        this.g.say(`${cap(d.realm.name)} lies a week behind you. Its army will not follow you here, though its towns will hang you if you go back.`);
      }
    } else if (inRealm) d.abroad = undefined;
  }

  /** The quest's way out, and the end of the hunt (but for 'fled', still wanted at home). */
  private settle(how: Cleared): void {
    const q = this.d?.quest ? this.s.quests.list.find((x) => x.id === this.d!.quest) : undefined;
    if (q) this.s.quests.resolve(q, how);
  }

  /** The name cleared: no longer wanted anywhere for it, and the realm's regard begins to mend. */
  clear(how: Cleared): void {
    const d = this.d;
    if (!d || d.state === 'cleared') return;
    d.state = 'cleared';
    d.how = how;
    this.s.law.pardon('desertion');
    this.s.factions.book.deed({ id: `realm:${d.realm.id}`, kind: 'realm', name: d.realm.name }, how === 'served' ? 'served out the term' : 'answered for deserting', 20, this.g.time);
    this.settle(how);
  }

  /** Whether a person would know the wanderer for the deserter they are (a soldier of the realm, by a description). */
  knows(r: Resident, chance: number): boolean {
    if (!this.wanted || !this.inRealm()) return false;
    if (this.d!.state === 'fled' && !this.inRealm()) return false;
    // A disguise (game/law/outfits.ts) makes it far less likely.
    const c = this.s.reputation.persona !== SELF ? chance * 0.3 : chance;
    return (hashString(`${r.p.id}#deserter#${Math.floor(this.g.time / 3600)}`) % 1000) / 1000 < c;
  }

  // ---- Clearing it at a court of the realm ---------------------------------------------------------

  /** What can be done about it at a place: a keep, barracks or town hall of the realm (screens/place-scene.ts). */
  optionsAt(p: SitePlace): { id: string; label: string; why?: string }[] {
    const d = this.d;
    if (!d || d.state === 'cleared' || !COURTS.test(p.role ?? p.kind) || !this.inRealm()) return [];
    const money = this.s.player?.get(Inventory)?.money() ?? 0;
    const fame = Math.max(this.s.reputation.known('hero', { realm: d.realm }), this.s.reputation.known('warrior', { realm: d.realm }));
    return [
      { id: 'desert:pardon', label: `Buy a pardon for your desertion (${moneyWords(PARDON)})`, ...(money < PARDON ? { why: `You have ${moneyWords(money)}.` } : {}) },
      { id: 'desert:serve', label: `Give yourself up, and serve out your term (${TERM_D} days in the ranks)` },
      { id: 'desert:deed', label: 'Ask a pardon for what you have done for the realm since', ...(fame < PARDON_FAME ? { why: `${cap(d.realm.name)} does not know you well enough for that.` } : {}) },
    ];
  }

  /** Does one of `optionsAt`; returns what came of it. */
  act(id: string): string {
    const d = this.d, a = this.s.player;
    if (!d || !a) return '';
    if (id === 'desert:pardon') {
      if (!a.get(Inventory)?.pay(PARDON)) return 'You have not the coin.';
      a.changed();
      this.clear('pardon');
      return `You pay ${moneyWords(PARDON)} into the realm's coffers, and a clerk writes out your pardon. You are no longer a deserter in ${d.realm.name}.`;
    }
    if (id === 'desert:deed') {
      this.clear('deed');
      return `The captain has heard of you. "What you have done for ${d.realm.name} is worth more than one more spear in the line." Your desertion is struck from the rolls.`;
    }
    if (id === 'desert:serve') return this.serve('You give yourself up.');
    return '';
  }

  /** A season in the ranks: the term served, some pay, and the name cleared. */
  serve(first: string): string {
    const a = this.s.player, d = this.d;
    if (!a || !d) return '';
    if (!this.s.justice.jail(TERM_D, RATIONS)) return '';
    a.get(Inventory)?.earn(TERM_PAY);
    const sk = a.get(Skills);
    sk?.gain('polearms', 3);
    sk?.gain('dodge', 2);
    a.changed();
    this.s.reputation.deed('warrior', 3, 3, { realm: d.realm });
    this.clear('served');
    return `${first} You serve out your term in the ranks of ${d.realm.name}: a season of drill, marches and short rations. At the end of it you are paid ${moneyWords(TERM_PAY)} and let go, your name cleared.`;
  }

  /**
   * Taken by the army's own (a patrol or a camp's soldiers: game/events.ts) out of reach of a town's
   * court: true if it was for desertion (and it is dealt with here).
   */
  /** Whether one who has the wanderer is of the army they deserted (a patrol's soldier or sergeant). */
  wants(by: Resident): boolean {
    return !!this.wanted && ARMYS.test(by.p.id);
  }

  takenBy(by: Resident): boolean {
    if (!this.wanted || !ARMYS.test(by.p.id)) return false;
    const g = this.g, d = this.d!;
    const atWar = this.s.realms.atWar(this.realmNo());
    const harsh = harshness(this.s.townCulture() ?? by.p.culture) + (atWar ? 0.2 : 0);
    g.say(`You are taken before the captain as a deserter from the army of ${d.realm.name}.`);
    if (harsh >= 1.3) {
      g.say('There is no mercy for a deserter in time of war. You are hanged from a tree by the road at dawn.');
      g.time = Math.ceil(g.time / 86400) * 86400 + 6 * 3600;
      this.s.player?.get(Health)?.die(`hanged as a deserter by the army of ${d.realm.name}`);
      g.updateHud();
      return true;
    }
    const h = this.s.player?.get(Health);
    h?.hurt({ kind: 'bruise', sev: 4, region: 'torso', cause: 'the lash', now: g.time });
    g.say(`You are flogged before the company, and held ${STOCKADE_D} days in the stockade.`);
    if (!this.s.justice.jail(STOCKADE_D)) return true;
    g.say(this.serve('Then you are returned to the ranks.'));
    return true;
  }

  export(): DesertionData | undefined {
    return this.d ? JSON.parse(JSON.stringify(this.d)) : undefined;
  }

  import(d: DesertionData | undefined): void {
    this.d = d && d.realm && typeof d.realm.id === 'string' ? JSON.parse(JSON.stringify(d)) : null;
  }
}
