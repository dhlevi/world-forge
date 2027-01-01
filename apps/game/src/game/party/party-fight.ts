/**
 * The party in a fight (docs/design/party.md, P2): its orders, and what each companion does under them.
 *
 * - **Orders** (Shift+O, then a letter; or a right-click on a foe): Follow, Hold, Attack, Defend, Fall back, Stand
 *   down. A shout, a second's time, and heard; or a sign of the hand, sneaking. How soon they are heeded goes by
 *   Leadership, what they think of the wanderer, and how badly they are hurt.
 * - **Each chooses** whom to go for as anyone does (game/combat/threats.ts), among those the order lets them. They do
 *   not fight the watch, nor for a quarrel the wanderer began, nor set on one who has done nothing.
 * - **Hurt past their courage,** they fall back to the wanderer and say so; against hopeless odds they keep close.
 * - **The fallen** are bound up by whoever stands free beside them, and get up again if they come round.
 */
import { Skills } from '../../actors/components/index';
import { Health } from '../../actors/health';
import { morale } from '../../rules/combat';
import { missilesOf } from '../../rules/ranged';
import { ORDERS, heeds, type Order } from '../../rules/party';
import { CROWD_SLOW } from '../../rules/party-mind';
import { worthInFight } from '../../rules/threat';
import { Inventory } from '../../actors/items/inventory';
import { cheb } from '../../util';
import { folkSkills, healthOf } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import type { Companion, Party } from './party';
import type { PlaySession } from '../session';
import type { Fighter } from '../combat/threats';

/** How far from the wanderer they will go after a foe, following; how near they keep, defending. */
const FOLLOW_R = 14, DEFEND_R = 3, ATTACK_R = 24;
/** Seconds one who fell back keeps out of it. */
const SHAKEN_S = 60;
/** Bleeding (ml an hour) worth binding, and the seconds it takes. */
const BLEEDS = 30, BIND_S = 25;

export class PartyFight {
  constructor(private readonly s: PlaySession, private readonly party: Party) {}

  private get g() {
    return this.s.game;
  }

  // ---- Orders ---------------------------------------------------------------------------------------

  /** Gives an order to all who are with the wanderer, or to one; `target`: whom to go for. Returns what is said of it, or why not. */
  give(order: Order, one?: Companion, target?: string): string {
    const s = this.s, g = this.g, lead = s.player?.get(Skills)?.effective('leadership') ?? 0;
    if (s.state.mode !== 'local') return 'There is nobody here to fight.';
    const who = (one ? [one] : this.party.following()).filter((c) => {
      const r = s.people.person(c.p.id);
      return c.mode === 'follow' && !!r?.present && r.z === g.z && cheb(r, g.px, g.py) <= 40 && r.plight !== 'down';
    });
    if (!who.length) return one ? `${one.p.given} cannot hear you.` : 'There is nobody by to give orders to.';
    const quiet = g.sneaking || order === 'quiet';
    g.time += 1;
    const fighting = this.enemies().length > 0;
    // (With more than can be led well, everyone is the slower to hear: rules/party-mind.ts.)
    const crowd = Math.max(0, this.party.list.length - this.party.most().well) * CROWD_SLOW;
    let slow = 0;
    for (const c of who) {
      const r = s.people.person(c.p.id)!, h = r.actor.get(Health), wait = crowd + heeds(lead, s.people.opinions.of(c.p.id, g.time), h ? 1 - morale(h) : 0, g.dice.random());
      c.next = { order, target, at: g.time + (fighting ? wait : 0) };
      if (fighting && wait > 2) slow++;
      if (!quiet) s.people.onBubble(r, order === 'attack' ? 'At them!' : order === 'back' ? 'Back!' : 'Aye!');
      this.heed(c);
    }
    if (fighting) s.player?.get(Skills)?.practise('leadership', 0.25, g.time);
    if (!quiet) s.people.hearPlayer(g, { x: g.px, y: g.py, z: g.z, loud: 70, kind: 'shout', what: 'a shouted order' });
    const text = `${quiet ? 'You sign' : 'You call'} to ${one ? one.p.given : who.length > 1 ? 'your company' : who[0].p.given}: ${ORDERS[order].call}${slow ? ` (${slow > 1 ? `${slow} are` : 'One is'} slow to heed it.)` : ''}`;
    g.say(text);
    return text;
  }

  /** An order given is taken up, once it has sunk in. */
  private heed(c: Companion): void {
    const n = c.next;
    if (!n || n.at > this.g.time) return;
    c.next = undefined;
    c.order = n.order;
    c.target = n.target;
    const r = this.s.people.person(c.p.id);
    c.hold = n.order === 'hold' && r ? { x: r.x, y: r.y, z: r.z } : undefined;
    if (n.order === 'attack') c.shaken = undefined;
    if (r?.fight && (n.order === 'back' || n.order === 'stand' || n.order === 'attack')) this.breakOff(r);
  }

  // ---- Who is against them --------------------------------------------------------------------------

  /** Those at the wanderer or any of the company, whom the company will fight. */
  enemies(all?: Fighter[]): Fighter[] {
    const s = this.s, g = this.g;
    return (all ?? s.threats.about()).filter((e) => {
      if (e.side === 'party' || !e.foe || e.helpless || (e.foe !== 'player' && !this.party.has(e.foe) && !s.deck.boarding.ours(e.foe) && !s.battles.ours(e.foe)) || cheb(e, g.px, g.py) > ATTACK_R) return false;
      const f = e.r?.fight;
      if (!f) return true;
      if (f.rescue || f.intent === 'arrest' || f.intent === 'bout' || f.intent === 'brawl') return false;
      // (Not one the wanderer set on first, who only defends themselves.)
      return !(e.r!.harmedBy === 'player' && e.r!.p.template !== 'bandit' && f.intent === 'defend');
    });
  }

  /** Why the company will not go at someone, or null. */
  whyNot(id: string): string | null {
    if (this.party.has(id)) return 'They are one of your own.';
    if (id.startsWith('b:')) return null;
    const r = this.s.people.person(id);
    if (!r) return 'They are gone.';
    if (r.plight) return 'They are beaten already.';
    if (r.p.template === 'bandit') return null;
    const e = this.enemies().some((x) => x.id === id);
    return e ? null : 'They will not set on one who has done nothing to you.';
  }

  /** Foes an order to attack lets them go for, besides those at the company: robbers in sight, and beasts known for killers. */
  private prey(all: Fighter[]): Fighter[] {
    const g = this.g;
    return all.filter((e) => !e.helpless && g.isVisible(e.x, e.y) && cheb(e, g.px, g.py) <= ATTACK_R && (e.r?.p.template === 'bandit' || (!!e.a && (e.a.s.temper === 'aggressive' || !!e.a.s.monster))));
  }

  // ---- Each turn ------------------------------------------------------------------------------------

  /** On the local map: each companion with the wanderer fights, holds, or falls back, as ordered and as they are able. */
  run(now: number): void {
    const s = this.s, g = this.g, mine = this.party.list.map((c) => ({ c, r: s.people.person(c.p.id) })).filter((x): x is { c: Companion; r: Resident } => !!x.r?.present && x.r.z === g.z);
    if (!mine.length) return;
    for (const { c, r } of mine) this.body(c, r, now);
    const all = s.threats.about(), foes = s.state.yielded ? [] : this.enemies(all);
    const theirs = foes.reduce((t, e) => t + (e.r ? worthInFight(folkSkills(e.r).weapon) : 0.8), 0);
    const odds = theirs > 3 * s.threats.company();
    for (const { c, r } of mine) {
      this.heed(c);
      if (r.plight) continue;
      const order = c.order ?? 'follow';
      if (s.state.yielded || order === 'stand' || order === 'back' || (c.shaken ?? 0) > now) {
        if (r.fight) this.breakOff(r);
        continue;
      }
      let list = foes;
      if (order === 'attack') {
        const t = c.target ? all.find((e) => e.id === c.target && !e.helpless) : undefined;
        if (c.target && !t) c.target = undefined;
        list = t ? [t] : [...foes, ...this.prey(all).filter((e) => !foes.some((x) => x.id === e.id))];
        // Nothing left to go at: with the wanderer again.
        if (!list.length) c.order = 'follow';
      }
      const bow = this.bow(r) || c.sort === 'mage';
      list = list.filter((e) => {
        if (order === 'attack') return true;
        if (order === 'hold') return cheb(r, e.x, e.y) <= (bow ? 20 : 2);
        // (Told to guard another, it is about them that they keep.)
        const ward = order === 'defend' ? this.ward(c) : null, d = ward ? cheb(e, ward.x, ward.y) : cheb(e, g.px, g.py);
        // Going quietly: no blow till one is struck, or they are all but on them.
        if (order === 'quiet') return d <= 2 || cheb(e, r.x, r.y) <= 2 || !!s.threats.struckBy(e.foe ?? '');
        return order === 'defend' || odds ? d <= DEFEND_R || (bow && d <= FOLLOW_R) || e.foe === c.p.id : d <= FOLLOW_R || e.foe === c.p.id;
      });
      const e = list.length ? s.threats.pick(c.p.id, r, r.fight?.foe ?? null, list, 'person') : null;
      if (!e) {
        if (r.fight) this.breakOff(r);
        continue;
      }
      // The healer has other work, and the mage casts from behind the rest: neither goes to meet a blade.
      if ((c.sort === 'healer' || c.sort === 'mage') && !(c.target && order === 'attack' && c.sort === 'mage' && cheb(r, e.x, e.y) <= 1)) {
        this.party.arts.cast(c, r, e, now);
        if (cheb(r, e.x, e.y) > 1 || e.foe !== c.p.id) {
          if (r.fight) this.breakOff(r);
          continue;
        }
      }
      if (r.fight?.foe !== e.id) {
        const fresh = !r.fight;
        s.rescue.join(r, e.id);
        if (fresh && g.isVisible(r.x, r.y) && now - (c.cried ?? -1e9) > 60) {
          c.cried = now;
          g.say(odds ? `${c.p.given}: "There are too many! Stand together!"` : `${c.p.given} goes at ${e.r ? s.threats.name(e.r) : `the ${e.a?.s.name}`}${e.foe === 'player' ? ' beside you' : ''}!`);
        }
      }
      if (r.fight) {
        r.fight.press = true;
        r.fight.still = order === 'hold';
      }
    }
    // (A healer does not wait for the end of it.)
    this.bind(mine, now, foes.length > 0);
  }

  private bow(r: Resident): boolean {
    const inv = r.actor.get(Inventory);
    return !!inv && missilesOf(inv).some((m) => m.how === 'shoot');
  }

  /** Whom one is told to guard, if another than the wanderer: one of the company, or one escorted. */
  private ward(c: Companion): Resident | null {
    if (c.order !== 'defend' || !c.target) return null;
    const r = this.s.people.person(c.target);
    if (r?.present && r.z === this.g.z && cheb(r, this.g.px, this.g.py) <= 30) return r;
    c.target = undefined;
    return null;
  }
  /** Keeps one told to guard another beside them. Returns whether they were. */
  guarding(c: Companion): boolean {
    const w = c.travelling ? null : this.ward(c), r = this.s.people.person(c.p.id);
    if (!w || !r?.present || r.z !== w.z) return false;
    r.kept = 'follow';
    if (!r.fight && !r.plight) for (let i = 0; i < 6 && cheb(r, w.x, w.y) > 1; i++) if (!this.s.people.chase(r, this.g, w)) break;
    c.movedAt = this.g.time;
    return true;
  }

  /** The wanderer goes softly, or no longer (Shift+S): the company with them, but those told otherwise. */
  sneaking(on: boolean): void {
    let n = 0;
    for (const c of this.party.following()) if (on ? !c.order || c.order === 'follow' : c.order === 'quiet') {
      c.order = on ? 'quiet' : 'follow';
      n++;
    }
    if (n && this.s.state.mode === 'local') this.g.say(on ? 'You sign to your company, and they go softly with you.' : 'Your company go upright again.');
  }

  /** Out of the fight, and with the wanderer again. */
  private breakOff(r: Resident): void {
    this.s.people.release(r);
    r.kept = 'follow';
  }

  /** The senseless lie; those who come round get up; none of them kneels to a foe or runs home. */
  private body(c: Companion, r: Resident, now: number): void {
    const h = r.actor.get(Health);
    if (h && !h.dead && h.senseless()) {
      if (r.plight !== 'down') {
        r.fight = null;
        r.plight = 'down';
        r.plightAt = now;
        r.where = 'down';
        this.g.say(`${c.p.given} is down!`, undefined, 'hurt');
      }
      return;
    }
    if (r.plight === 'yielded' || (r.plight === 'down' && (h?.capacities().consciousness ?? 1) > 0.4)) {
      if (r.plight === 'down') this.g.say(`${c.p.given} comes round, and gets up again.`);
      this.breakOff(r);
      c.shaken = now + SHAKEN_S;
    } else if (r.plight === 'fleeing') this.breakOff(r);
  }

  /** Their courage gone (world/strife.ts): back to the wanderer, and no more of it for a while. Returns whether it was one of the company. */
  breaks(r: Resident): boolean {
    const c = this.party.of(r.p.id);
    if (!c) return false;
    this.breakOff(r);
    c.shaken = this.g.time + SHAKEN_S;
    this.s.people.onBubble(r, 'I am hurt!');
    this.g.say(`${c.p.given}: "I am hurt! Falling back!"`, undefined, 'hurt');
    return true;
  }

  /** The fight over: whoever is free binds the worst bleeding among them, the wanderer's too. */
  private bind(mine: { c: Companion; r: Resident }[], now: number, fighting: boolean): void {
    const s = this.s, g = this.g;
    const hurt = [...mine.map(({ c, r }) => ({ name: c.p.given, x: r.x, y: r.y, h: r.actor.get(Health), id: c.p.id })), { name: 'you', x: g.px, y: g.py, h: s.health(), id: 'player' }]
      .filter((x) => x.h && !x.h.dead && x.h.bleeding() > BLEEDS && x.h.d.wounds.some((w) => w.bandaged === undefined && x.h!.bleedOf(w) > 5)).sort((a, b) => b.h!.bleeding() - a.h!.bleeding());
    const free = mine.filter(({ c, r }) => !r.plight && !r.fight && (c.busy ?? 0) <= now && c.mode === 'follow' && (!fighting || c.sort === 'healer'));
    if (!free.length) return;
    for (const p of hurt) {
      const by = free.filter(({ c }) => c.p.id !== p.id || p.h!.capacities().consciousness > 0.6).sort((a, b) => cheb(a.r, p.x, p.y) - cheb(b.r, p.x, p.y))[0];
      if (!by) break;
      free.splice(free.indexOf(by), 1);
      if (cheb(by.r, p.x, p.y) > 1) {
        s.people.chase(by.r, g, { x: p.x, y: p.y, z: g.z });
        continue;
      }
      const w = [...p.h!.d.wounds].filter((x) => x.bandaged === undefined).sort((a, b) => p.h!.bleedOf(b) - p.h!.bleedOf(a))[0];
      if (!w) continue;
      w.bandaged = by.c.sort === 'healer' ? 0.85 : by.c.p.id === p.id ? 0.4 : 0.55;
      by.c.busy = now + (by.c.sort === 'healer' ? BIND_S / 2 : BIND_S);
      if (g.isVisible(p.x, p.y)) g.say(by.c.p.id === p.id ? `${by.c.p.given} ties a strip of cloth about the wound.` : `${by.c.p.given} binds ${p.id === 'player' ? 'your wound' : `${p.name}'s wound`}.`);
    }
  }

  /** Healthy enough for the order window: how each does under it, in a word. */
  doing(c: Companion): string {
    const r = this.s.people.person(c.p.id);
    if (!r?.present) return this.party.keep.words(c);
    if (healthOf(r, this.g.time).dead) return 'dead';
    if (r.plight === 'down') return 'down';
    if (r.fight) return 'fighting';
    if ((c.shaken ?? 0) > this.g.time) return 'fallen back';
    return [c.order && c.order !== 'follow' ? ORDERS[c.order].word : '', this.party.keep.words(c)].filter(Boolean).join(', ');
  }
}
