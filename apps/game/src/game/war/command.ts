/**
 * The command of a realm's army (docs/design/armies.md, stage A6; rules/warband.ts, its numbers): for one who has risen as high as an army goes,
 * and whose name is known (game/war/soldiering.ts). The army does then as it is told, and not as it would (`Army.led`, game/war/campaigns.ts):
 * which town it marches on, when it storms, when it goes home. How a battle is to be fought is asked of its marshal before it
 * (game/war/battles.ts). The court thinks better or worse of them by what comes of it, and at last has somebody else do it.
 */
import { check } from '../../actors/checks';
import { Identity } from '../../actors/components';
import * as W from '../../rules/warband';
import { garrisonOf } from '../../rules/war';
import { cap, DAY, kmBetween } from '../../util';
import type { MarketNode } from '../../worker/protocol';
import type { PlaySession } from '../session';
import type { Army } from './campaigns';
import type { Act, Section } from './warband';

export interface CommandData {
  trust: number;
  /** When the army last did anything; when the country was last stripped. */
  active: number;
  stripped?: number;
}

export class Command {
  d: CommandData | null = null;

  constructor(private readonly s: PlaySession) {
    s.campaigns.onArmy = (a, what) => this.hears(a, what);
  }

  private get now(): number {
    return this.s.game.time;
  }
  /** The army the wanderer leads. */
  army(): Army | undefined {
    const a = this.s.soldiering.army();
    return this.d && a?.led ? a : undefined;
  }
  leads(): boolean {
    return !!this.army();
  }

  /** Given the army one serves in. */
  takes(a: Army): void {
    this.d = { trust: W.TRUST.start, active: this.now };
    a.second = a.by;
    a.by = this.s.player?.get(Identity)?.name ?? 'the marshal';
    a.led = true;
    delete a.home;
    this.s.game.say(`The army is yours. ${a.second} hands you the maps, and a stick, and says that the stick is for pointing. (Shift+J.)`);
  }
  /** The army of the wanderer's own realm (game/story/crown.ts): there is nobody to take it away. */
  holds(a: Army): void {
    this.d = { trust: 100, active: this.now };
    a.second = a.by;
    a.by = this.s.player?.get(Identity)?.name ?? 'the crown';
    a.led = true;
  }
  /** It is another's again. */
  ends(a: Army | undefined): void {
    this.d = null;
    if (!a?.led) return;
    a.by = a.second ?? a.by;
    delete a.led;
    delete a.second;
    delete a.bound;
  }

  private moves(by: number): void {
    const d = this.d;
    if (d) d.trust = Math.max(0, Math.min(100, d.trust + by));
  }
  private hears(a: Army, what: 'took' | 'won' | 'lost' | 'thrown' | 'lifted'): void {
    if (!this.d || this.army() !== a) return;
    this.d.active = this.now;
    this.moves(W.TRUST[what]);
  }
  /** Each day: an army that does nothing is asked why; and one who is no longer wanted is told so. */
  private day = -1;
  tick(): void {
    const d = this.d, a = this.army(), day = Math.floor(this.now / DAY);
    if (!d || day === this.day) return;
    const n = this.day < 0 ? 1 : Math.min(30, day - this.day);
    this.day = day;
    if (!a || this.s.crown.d) return;
    if (a.to || a.siege) d.active = this.now;
    else if ((this.now - d.active) / DAY > W.TRUST.idleAfter) this.moves(W.TRUST.idle * n);
    if (d.trust >= W.TRUST.least || this.s.battles.b) return;
    this.s.game.say(`A rider comes from court, with a letter, and a man on a better horse behind him. You are thanked. ${a.second ?? 'Somebody else'} has the army now, and you may go home, or anywhere.`, undefined, 'hurt');
    this.s.soldiering.relieved();
  }

  // ---- What may be ordered -------------------------------------------------------------------------------------

  /** The towns it might march on, the nearest first; and those of its own it might go to. */
  targets(a: Army): { m: MarketNode; own: boolean; days: number }[] {
    const s = this.s, at = s.campaigns.where(a), foes = s.realms.enemies(a.realm), km = (m: MarketNode) => kmBetween(at.lon, at.lat, m.lon, m.lat);
    const near = (s.markets.nodes ?? []).filter((m) => m.tier !== 'village' && m.id !== a.at && (foes.includes(m.realm) || m.realm === a.realm) && km(m) < W.REACH_KM).sort((x, y) => km(x) - km(y));
    const pick = (own: boolean, n: number) => near.filter((m) => (m.realm === a.realm) === own).slice(0, n * 2).map((m) => ({ m, own, days: s.campaigns.march(a, m.id) })).filter((x) => x.days !== null).slice(0, n).map((x) => ({ ...x, days: x.days! }));
    return [...pick(false, W.TARGETS - 3), ...pick(true, 3)];
  }
  sections(): Section[] {
    const a = this.army(), s = this.s, d = this.d;
    if (!a || !d) return [];
    const act = (id: string, label: string, why: string | null = null, sure = false): Act => ({ id: `army:${id}`, label, why, ...(sure ? { sure } : {}) }), m = s.markets.at(a.at), far = s.soldiering.there(a.id) ? null : 'You are not with the army.', near = s.warband.near() || !far;
    const bound = a.bound && a.bound !== a.at ? s.markets.at(a.bound)?.name : null, no = near ? null : far;
    return [{
      title: 'The army', lines: [
        `${(Math.round(a.men / 50) * 50).toLocaleString()} men, of the ${(Math.round(a.full / 50) * 50).toLocaleString()} who set out; ${a.spirit >= 60 ? 'in good heart' : a.spirit >= 40 ? 'steady' : a.spirit >= 25 ? 'low' : 'near breaking'}, with food for ${Math.floor(a.food)} days. ${cap(s.campaigns.doing(a))}${bound ? `, bound for ${bound}` : ''}.`,
        ...(a.siege && m ? [`In ${m.name} there are some ${Math.round(a.siege.garrison / 10) * 10} on the wall, and food for ${a.siege.stores > 60 ? 'months' : a.siege.stores > 20 ? 'some weeks' : a.siege.stores > 0 ? 'days' : 'nobody'}. To storm it now would be ${this.chance(a)}.`] : []),
        ...(s.crown.d ? [] : [W.trustWord(d.trust)]),
      ],
      acts: a.siege ? [act('storm', 'Storm it, today', no, true), act('rise', 'Lift the siege, and go home', no, true), this.stripAct(a, act, no)]
        : [
          ...this.targets(a).map((x) => act(`to:${x.m.id}`, x.own ? `Go to ${x.m.name}, which is ours (${x.days} days)` : `March on ${x.m.name} (${x.days} days; some ${Math.round(garrisonOf(x.m.pop, x.m.tier) / 10) * 10} on its walls)`, no ?? (a.bound === x.m.id ? 'It is going there.' : null))),
          ...(a.bound && a.bound !== a.at ? [act('halt', 'Halt at the next town, and wait', no)] : []), this.stripAct(a, act, no),
        ],
    }];
  }
  private stripAct(a: Army, act: (id: string, label: string, why?: string | null) => Act, no: string | null): Act {
    const m = this.s.markets.at(a.at);
    return act('strip', 'Strip the country for food', no ?? (m?.realm === a.realm ? 'These are your own.' : this.d!.stripped !== undefined && (this.now - this.d!.stripped) / DAY < W.STRIP.every ? 'There is nothing left to take.' : null));
  }
  private chance(a: Army): string {
    const p = this.s.campaigns.chance(a);
    return p > 0.65 ? 'likely to carry it' : p > 0.4 ? 'an even throw' : p > 0.2 ? 'a poor chance' : 'murder';
  }
  act(id: string): string {
    const a = this.army(), o = this.sections().flatMap((x) => x.acts).find((x) => x.id === id), s = this.s, [, what, to] = id.split(':');
    if (!a || !o) return '';
    if (o.why) return o.why;
    this.d!.active = this.now;
    switch (what) {
      case 'to': {
        const m = s.markets.at(to)!;
        a.bound = to;
        delete a.home;
        return `The drums go round. By noon the front of it is over the hill, and the back of it has not been told yet. ${cap(m.name)} it is. (March with them: ask the sergeant, or your second.)`;
      }
      case 'halt':
        delete a.bound;
        return 'It will stop where it next comes to a wall with the right flag on it.';
      case 'rise':
        s.campaigns.lifts(a);
        return 'The tents come down. On the wall somebody begins to sing, and then there are a great many of them singing.';
      case 'storm':
        s.campaigns.assault(a, 0);
        s.battles.tick();
        return 'So be it.';
      case 'strip': {
        const m = s.markets.at(a.at)!;
        this.d!.stripped = this.now;
        a.food = Math.min(60, a.food + W.STRIP.food);
        s.law.deed({ id: m.id, name: m.name }, 'had the country stripped bare', W.STRIP.regard, this.now);
        s.reputation.deed('villainy', 4, 4, s.reputation.scopeOf(m.id));
        s.company.mind.saw('cruelty');
        return 'It takes two days. There are carts of it, and a long way behind the carts there are people, walking, not very fast, and not saying anything.';
      }
    }
    return '';
  }

  /** How a battle is fought, by the one who leads (game/war/battles.ts): what it adds, and what is said of it. */
  plans(side: 'field' | 'storm', id: string): { lean: number; text: string } {
    const p = W.PLANS[side][id], g = this.s.player ? check(this.s.player, 'leadership', { difficulty: p.dc, now: this.now }).grade : 'fail';
    return g === 'fine' || g === 'success' ? { lean: p.lean * (g === 'fine' ? 1.3 : 1), text: p.good } : g === 'near' ? { lean: 0, text: 'It goes as such things go: nothing is where it was on the map, and it comes out even.' } : { lean: -p.lean * (g === 'fumble' ? 1.2 : 0.7), text: p.ill };
  }

  export(): CommandData | undefined {
    return this.d ?? undefined;
  }
  import(d: CommandData | undefined): void {
    this.d = d ?? null;
    this.day = -1;
  }
}
