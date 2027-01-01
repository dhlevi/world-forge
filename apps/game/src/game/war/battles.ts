/**
 * A battle with the wanderer in it (docs/design/armies.md, stage A5; rules/battle.ts, its moments and numbers). The wars go on by themselves
 * (game/war/campaigns.ts) till two armies meet, or a wall is stormed, where the wanderer is one of those who will be in it; then the
 * world waits.
 *
 * - **Four moments,** in a window (screens/battle.ts). One of low rank is told what to do, and may do it or hang back; from sergeant up, and for
 *   those whose name is known, there is a choice. Each is a check of a skill, for deeds, and wounds.
 * - **The third is fought on the ground** (`fray`): nine with the wanderer and ten against, where the armies meet, under the wall, or in the
 *   street behind it. Yielding there is to be taken; falling, to be left for dead and robbed.
 * - **What it comes to:** the two sides are weighed as ever, and what the wanderer did is added: next to nothing for most, and a good deal for a
 *   legend or a great mage.
 * - **After:** a town's sack, from the one side or the other; a prisoner's ransom.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { personName } from '@worldforge/core/lore/names';
import { check, chanceFor, type Grade } from '../../actors/checks';
import { Magic, Skills } from '../../actors/components';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { makeItem } from '../../actors/items/item';
import { chanceWord, missilesOf } from '../../rules/ranged';
import * as B from '../../rules/battle';
import { PLACES, PLANS, type Place } from '../../rules/warband';
import { cap, chebXY, DAY } from '../../util';
import type { PlacedPerson } from '../../worker/protocol';
import { healthOf } from '../../world/folk-fight';
import { someone } from '../quests/deeds';
import { moneyWords } from '../quests/words';
import type { PlaySession } from '../session';
import type { Pending } from './campaigns';

export interface Fray {
  at: [number, number];
  began: number;
  mates: string[];
  foes: string[];
  /** When the breath after it is over. */
  over?: number;
}
export interface Battle {
  side: B.Side;
  /** The army the wanderer is with (none: on a town's wall), and its realm; the realm against them; the town by which it is. */
  army?: string;
  own: number;
  foe: number;
  town: { id: string; name: string };
  men: [number, number];
  friend: string;
  seed: number;
  turn: number;
  stage: 'plan' | 'place' | 'lead' | 'moment' | 'fray' | 'taken' | 'sack' | 'fallen' | 'over';
  done: string[];
  /** What has come of the moments: their worth, and their weight. */
  score: [number, number];
  merit: number;
  regard: number;
  log: string[];
  fray?: Fray;
  /** The wanderer's company in it: where it stands, and how it is led; and what that, and the marshal's plan, add. */
  band?: { place: string; grade?: Grade };
  lean?: number;
  /** A fight of the wanderer's own, and no army's (game/story/reign.ts): what it is for, and what the two sides are called. */
  cause?: 'march' | 'column';
  names?: [string, string];
}
export interface Said { id: string; label: string; why: string | null }

const ARMS = ['longblades', 'shortblades', 'axes', 'clubs', 'polearms', 'archery', 'crossbow', 'unarmed'], BOWS = ['archery', 'crossbow', 'sling'];
const SPELLS = ['abjuration', 'conjuration', 'divination', 'evocation', 'illusion', 'necromancy', 'transmutation', 'enchantment'].map((x) => `spell.${x}`);

export class Battles {
  b: Battle | null = null;
  private folk: PlacedPerson[] = [];
  private laying = false;

  constructor(private readonly s: PlaySession) {
    s.campaigns.waits = (p) => !this.b && this.sideIn(p) !== null;
  }

  private get now(): number {
    return this.s.game.time;
  }
  private best(list: string[]): string {
    const l = this.s.player?.get(Skills)?.d.levels ?? {};
    return list.reduce((b, k) => ((l[k] ?? 0) > (l[b] ?? 0) ? k : b), list[0]);
  }
  private level(id: string): number {
    return this.s.player?.get(Skills)?.d.levels[id] ?? 0;
  }
  /** The skill a thing is done with. */
  skill(k: string): string {
    return k === 'arms' ? this.best(ARMS) : k === 'bow' ? this.best(BOWS) : k === 'spell' ? this.best(SPELLS) : k;
  }
  hasBow(): boolean {
    const inv = this.s.player?.get(Inventory);
    return !!inv && missilesOf(inv).some((m) => BOWS.includes(m.skill));
  }
  private mage(): boolean {
    return this.level(this.best(SPELLS)) >= 15 && !!this.s.player?.get(Magic)?.d.spells.length;
  }
  private legend(): boolean {
    return this.level(this.best(ARMS)) >= B.LEGEND;
  }

  // ---- Whether the wanderer is in it ---------------------------------------------------------------------

  private sideIn(p: Pending): B.Side | null {
    const s = this.s;
    if (s.state.dead || s.voyages.active || s.state.mode === 'deep' || s.prison.d || s.court.busy || s.deck.on) return null;
    if (s.soldiering.there(p.a) || (p.b && s.soldiering.there(p.b))) return p.kind === 'storm' ? 'storm' : 'field';
    return p.kind === 'storm' && s.aftermath.within(p.town) ? 'wall' : null;
  }
  /** Each hour, and each day in the ranks: a battle the world is waiting for begins. */
  tick(): void {
    const s = this.s, p = s.campaigns.d.pending;
    if (!p || this.b || s.justice.held) return;
    const side = this.sideIn(p), a = s.campaigns.by(p.a), m = s.markets.at(p.town);
    if (!side || !a || !m) return void s.campaigns.settle(0);
    const mine = p.b && s.soldiering.there(p.b) ? s.campaigns.by(p.b)! : a, other = mine === a ? (p.b ? s.campaigns.by(p.b) : undefined) : a, wall = side === 'wall';
    const own = wall ? m.realm : mine.realm, foe = wall ? a.realm : p.kind === 'storm' ? m.realm : other?.realm ?? -1, garrison = a.siege?.garrison ?? 0;
    const seed = hashString(`${s.o.settings.seed}#battle#${p.a}#${p.b ?? ''}#${p.day}`), men: [number, number] = wall ? [garrison, a.men] : [mine.men, p.kind === 'storm' ? garrison : other?.men ?? 0];
    this.b = {
      side, ...(wall ? {} : { army: mine.id }), own, foe, town: { id: m.id, name: m.name }, men, seed, turn: 0, stage: 'moment', done: [], score: [0, 0], merit: 0, regard: 0,
      friend: personName(s.realms.realm(own)?.culture ?? 0, false, mulberry32(seed)).given, log: [],
    };
    const n = (x: number): string => (x > 1000 ? `${(Math.round(x / 100) * 100).toLocaleString()}` : `${Math.round(x / 10) * 10}`), c = s.campaigns;
    this.b.log.push(side === 'field' ? `${cap(c.name(foe))} is across the field, by ${m.name}: some ${n(men[1])} of them, and ${n(men[0])} of you. It has been light for an hour. Nobody has had breakfast.`
      : side === 'storm' ? `The walls of ${m.name} are to be tried today. There are some ${n(men[1])} behind them, and ${n(men[0])} of you, and the ladders are already carried up. Somebody has measured them. You hope it was done twice.`
        : `The bells of ${m.name} start all at once, and do not stop. ${cap(c.name(foe))} is coming at the wall: ${n(men[1])} of them, and ${n(men[0])} on it who have drawn a spear. The rest is whoever is in the street. You are in the street.`);
    this.opens();
    s.travel.stop();
    s.game.say(side === 'wall' ? `${m.name} is being stormed!` : side === 'storm' ? `The walls of ${m.name} are to be stormed.` : `There is to be a battle, by ${m.name}.`);
    s.host.battle?.();
  }

  /** A fight of the wanderer's own men (game/story/reign.ts). */
  own(o: { side: B.Side; men: [number, number]; names: [string, string]; town: { id: string; name: string }; cause: 'march' | 'column'; log: string }): void {
    const s = this.s, seed = hashString(`${s.o.settings.seed}#own#${Math.floor(this.now)}`);
    this.b = { side: o.side, own: -1, foe: s.markets.at(o.town.id)?.realm ?? -1, town: o.town, men: o.men, names: o.names, cause: o.cause, seed, turn: 0, stage: 'moment', done: [], score: [0, 0], merit: 0, regard: 0, friend: personName(s.townCulture() ?? 0, false, mulberry32(seed)).given, log: [o.log] };
    this.opens();
    s.travel.stop();
    s.host.battle?.();
  }

  // ---- Before it --------------------------------------------------------------------------------------------

  /** First the marshal's plan, if the wanderer is that; then where their company is to stand, if they have one there; then the fight. */
  private opens(): void {
    const b = this.b!, s = this.s;
    b.stage = b.lean === undefined && b.side !== 'wall' && s.command.army()?.id === b.army && !!b.army ? 'plan' : !b.band && s.warband.there(b.army) ? 'place' : 'moment';
  }
  private places(): Record<string, Place> {
    return PLACES[this.b!.side];
  }
  private before(id: string): void {
    const b = this.b!, s = this.s;
    if (b.stage === 'plan') {
      const x = s.command.plans(b.side as 'field' | 'storm', id);
      b.lean = x.lean;
      b.log.push(x.text);
      s.soldiering.credit(x.lean > 0 ? 6 : 1, 0);
      return this.opens();
    }
    if (b.stage === 'place') {
      b.band = { place: id };
      if (s.warband.officer('captain')) b.stage = 'lead';
      else this.leads('you');
      return;
    }
    this.leads(id as 'you' | 'captain');
  }
  private leads(by: 'you' | 'captain'): void {
    const b = this.b!, s = this.s, p = this.places()[b.band!.place], g = s.warband.led(p, by), who = by === 'captain' ? s.warband.officer('captain')!.p.given : '';
    b.band!.grade = g;
    // (Where there is nobody but them, it is only how well it is done that counts.)
    b.lean = (b.lean ?? 0) + (b.cause ? 0.2 * B.WENT[g] * p.weight : s.warband.lean(p, g, b.men[0]));
    const ok = g === 'fine' || g === 'success';
    b.log.push(by === 'you' ? (ok ? 'You say where they are to stand, and what they are to do when it goes wrong, and they look as if they had understood it.' : 'You say where they are to stand. Some of them go and stand there.') : ok ? `${who} takes them off, without raising ${s.warband.officer('captain')!.p.female ? 'her' : 'his'} voice once.` : `${who} takes them off. You can hear the shouting for some time.`);
    if (by === 'you') b.merit += 3 * B.EARNED[g];
    b.stage = 'moment';
  }

  // ---- The moments ------------------------------------------------------------------------------------------

  /** Whether the wanderer has a say: by rank, or by name. */
  asked(): boolean {
    const v = this.s.soldiering.d.v;
    return (v?.kind === 'season' && v.rank >= B.ASKED_RANK) || !!v?.band || !!this.b?.band || this.legend() || this.s.reputation.knownAll().warrior >= 60;
  }
  private can(w: B.Way): boolean {
    const v = this.s.soldiering.d.v;
    switch (w.needs) {
      case 'bow': return this.hasBow();
      case 'mount': return !!this.s.riding.on;
      case 'spell': return this.mage();
      case 'leads': return (v?.rank ?? 0) >= B.ASKED_RANK || this.level('leadership') >= 25;
      case 'legend': return this.legend();
      default: return true;
    }
  }
  /** What may be done in this moment: one thing, for those who are told. */
  private ways(): string[] {
    const b = this.b!, r = mulberry32(hashString(`${b.seed}#ways#${b.turn}`)), all = Object.entries(B.WAYS).filter(([id, w]) => w.sides.includes(b.side) && !b.done.includes(id) && this.can(w));
    const mix = all.map(([id, w]) => ({ id, u: r() + (w.needs === 'spell' ? 0.5 : w.needs ? 0.15 : 0) - (w.needs === 'legend' ? 9 : 0) })).sort((x, y) => y.u - x.u).map((x) => x.id);
    if (!this.asked()) return mix.slice(0, 1);
    return [...mix.filter((id) => id !== 'alone').slice(0, 3), ...(mix.includes('alone') ? ['alone'] : [])];
  }
  private words(t: string): string {
    return cap(t.replace(/\{friend\}/g, this.b!.friend));
  }
  private odds(skill: string, dc: number): string {
    return this.s.player ? chanceWord(chanceFor(this.s.player, skill, { difficulty: dc }).chance) : '';
  }

  /** What can be chosen now (screens/battle.ts). */
  options(): Said[] {
    const b = this.b;
    if (!b) return [];
    const on = (id: string, label: string, why: string | null = null): Said => ({ id, label, why });
    switch (b.stage) {
      case 'plan': return Object.entries(PLANS[b.side as 'field' | 'storm']).map(([id, x]) => on(id, `${x.label} (${this.odds('leadership', x.dc)})`));
      case 'place': return Object.entries(this.places()).map(([id, x]) => on(id, x.label));
      case 'lead': {
        const c = this.s.warband.officer('captain')!.p;
        return [on('you', `Lead them yourself (${this.odds('leadership', this.places()[b.band!.place].dc)})`), on('captain', `Leave them to ${c.given}, and go where you are wanted`)];
      }
      case 'moment': {
        const hang = on('hang', `Find something to do at the back (${this.odds('sneak', B.HANG.dc)})`);
        if (b.turn === B.FIGHT_AT) return [on('close', b.side === 'field' ? 'They are here. (Fought on the ground, with those beside you)' : b.side === 'storm' ? 'They come out at you. (Fought on the ground, with those beside you)' : 'They are over, and in the street. (Fought on the ground, with those beside you)'), hang];
        return [...this.ways().map((id) => {
          const w = B.WAYS[id];
          return on(id, `${this.asked() ? this.words(w.label) : 'Do as you are told'} (${this.odds(this.skill(w.skill), w.dc)})`);
        }), hang];
      }
      case 'taken': {
        const c = B.ransom(this.s.soldiering.d.v?.rank ?? 0);
        return [on('ransom', `Pay your own ransom (${moneyWords(c)})`, (this.s.player?.get(Inventory)?.money() ?? 0) < c ? 'You have not the coin.' : null), on('wait', `Wait to be exchanged (${B.HELD_D} days)`)];
      }
      case 'sack': return [on('loot', 'Take your share'), on('spare', 'Stand in front of one house, and let nobody into it'), on('walk', 'Go and sit outside until it is over')];
      case 'fallen': return B.FALLEN.map((f) => on(f.id, `${f.label} (${this.odds(f.skill, f.dc)})`));
      case 'over': return [on('done', 'Go back to the camp')].map((o) => (b.side === 'wall' ? { ...o, label: 'Go down into the street' } : o));
      default: return [];
    }
  }
  /** What is being asked now: the order, for those who get orders. */
  asks(): string {
    const b = this.b;
    if (b?.stage === 'plan') return 'They are all looking at you, and somebody has put a stone on each corner of the map.';
    if (b?.stage === 'place') return `Where is ${this.s.warband.b?.name ?? 'your company'} to stand?`;
    if (b?.stage === 'lead') return 'And who is to lead it?';
    if (!b || b.stage !== 'moment' || b.turn === B.FIGHT_AT) return '';
    const [id] = this.ways();
    return this.asked() ? 'You have a moment, and may do one thing with it.' : id ? `"${this.words(B.WAYS[id].told)}"` : '';
  }

  answer(id: string): void {
    const b = this.b, s = this.s, p = s.player;
    if (!b || !p || !this.options().some((o) => o.id === id && !o.why)) return;
    if (b.stage === 'plan' || b.stage === 'place' || b.stage === 'lead') return this.before(id);
    if (b.stage === 'taken') return this.freed(id);
    if (b.stage === 'sack') return this.sacks(id);
    if (b.stage === 'fallen') return this.hides(id);
    if (b.stage === 'over') return this.leaves();
    if (id === 'close') {
      b.stage = 'fray';
      return;
    }
    s.game.time += 2400;
    if (id === 'hang') {
      const ok = check(p, 'sneak', { difficulty: B.HANG.dc, now: this.now }).ok;
      b.score[1] += 1;
      if (!ok) b.regard += B.HANG.regard;
      b.log.push(ok ? 'There is a cart with a wheel off. You look at the wheel for a long time.' : 'There is a cart with a wheel off. You look at the wheel. Somebody looks at you.');
      return this.next();
    }
    const w = B.WAYS[id], g = check(p, this.skill(w.skill), { difficulty: w.dc, now: this.now }).grade;
    b.done.push(id);
    b.log.push(this.words(g === 'fine' || g === 'success' ? w.good : g === 'near' ? `${w.good.split('. ')[0]}. It is not enough, but it is something.` : w.ill));
    this.adds(B.WENT[g], w.weight, w.merit * B.EARNED[g]);
    this.wound(w.risk, g);
    if (s.state.dead) return;
    if (id === 'pull' && (g === 'fine' || g === 'success')) b.regard += 3;
    if (id === 'spell') s.reputation.deed('mage', g === 'fine' || g === 'success' ? 5 : 2, 3);
    if (id === 'alone' && (g === 'fine' || g === 'success')) s.reputation.deed('warrior', 8, 4);
    this.next();
  }
  private adds(worth: number, weight: number, merit: number): void {
    const b = this.b!;
    b.score[0] += worth * weight;
    b.score[1] += weight;
    b.merit += merit;
  }
  private wound(risk: number, g: Grade): void {
    const sev = Math.round(risk * B.HURT[g]);
    if (sev < 1) return;
    this.s.player?.get(Health)?.hurt({ kind: g === 'fumble' ? 'bruise' : 'cut', sev, region: (['torso', 'arm.l', 'leg.r', 'head'] as const)[(this.b!.turn + sev) % 4], cause: 'the battle', now: this.now });
    this.s.player?.changed();
  }
  private next(): void {
    const b = this.b!;
    b.turn++;
    b.stage = 'moment';
    if (b.turn >= B.MOMENTS) this.ends();
    else if (b.turn === B.FIGHT_AT) b.log.push(b.side === 'wall' ? 'There is a shout from behind you, where there should be nobody to shout.' : 'Then there is no more distance. They are as close as people at a market.');
    this.s.game.updateHud();
  }

  // ---- The fight on the ground ---------------------------------------------------------------------------------

  /** Laid out where they meet: those on the wanderer's side, and those on the other. */
  async begin(): Promise<void> {
    const s = this.s, b = this.b, g = s.game;
    if (!b || b.stage !== 'fray' || b.fray || this.laying) return;
    this.laying = true;
    try {
      const a = s.campaigns.d.pending && s.campaigns.by(s.campaigns.d.pending.a), at = b.side === 'wall' || !a ? null : s.campaigns.fieldOf(a, b.side === 'storm');
      if (g.z !== null) g.setFloor(null);
      if (at) s.toLocalAt(at.lon, at.lat);
      else if (s.state.mode !== 'local') s.toLocal();
      await s.loadAround(24);
      if (this.b !== b) return;
      const rnd = mulberry32(hashString(`${b.seed}#fray`)), f: Fray = { at: [g.px, g.py], began: this.now, mates: [], foes: [] }, way = rnd() * Math.PI * 2;
      this.folk = [];
      const put = (part: 'mate' | 'foe', n: number, far: number): void => {
        const mid = { x: g.px + Math.round(Math.cos(way) * far), y: g.py + Math.round(Math.sin(way) * far), z: null }, realm = part === 'mate' ? b.own : b.foe;
        // (Those beside one who has a company are of it.)
        const mine = part === 'mate' && b.band ? s.warband.beside() : [];
        for (let i = 0; i < n; i++) {
          const base = mine[i] ?? someone({ s }, `battle:${b.seed}`, part, i, 'spearman', mid), good = Math.min(65, 30 + Math.floor(rnd() * 16) + (i ? 0 : 10) + (part === 'foe' ? B.edge(b.men[0], b.men[1]) : 0));
          const p: PlacedPerson = { ...base, ...(mine[i] ? { plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: mid }], home: mid, at: mid } : { culture: s.realms.realm(realm)?.culture ?? base.culture, female: false }), skill: Math.max(good, mine[i]?.skill ?? 0), homeId: `war:${part}`, household: `the army of ${s.campaigns.name(realm)}`, ...(part === 'foe' ? { template: 'bandit' as const } : {}) };
          const r = s.people.bring(p, g, mid, 0, 5, rnd);
          if (!r) continue;
          const inv = r.actor.get(Inventory), arm = rnd() < 0.6 ? 'spear' : 'sword';
          if (inv && !inv.held('right')) inv.put(makeItem(arm, { quality: 'common' }), { at: 'hand', hand: 'right' });
          this.folk.push(p);
          (part === 'mate' ? f.mates : f.foes).push(p.id);
        }
      };
      put('mate', B.BAND.mates, 2);
      put('foe', B.BAND.foes, 13);
      b.fray = f;
      // Two in ten at the wanderer, the rest each at one of those beside them; and those back at them.
      f.foes.forEach((id, i) => this.sets(id, i % 5 === 0 || !f.mates.length ? 'player' : f.mates[i % f.mates.length]));
      f.mates.forEach((id, i) => f.foes.length && this.sets(id, f.foes[i % f.foes.length]));
      g.say(b.side === 'field' ? 'They come on at a walk, and then not at a walk.' : b.side === 'storm' ? 'A small door opens in the foot of the wall, and they come out of it, a great many of them, for a small door.' : 'They drop from the wall-walk into the street, one after another, and look about for somebody.');
      g.refresh();
      s.redraw();
    } finally {
      this.laying = false;
    }
  }
  private sets(id: string, foe: string): void {
    const r = this.s.people.person(id);
    // (Nobody in it gives up on his own account: his side does, or it does not.)
    if (r) this.s.strife.start(r, 'kill', foe, this.now);
  }
  /** How many may be at the wanderer at once. */
  private upon(): number {
    return this.legend() ? B.BAND.uponLegend : B.BAND.upon;
  }
  private standing(ids: string[]): string[] {
    const s = this.s;
    return ids.filter((id) => {
      const r = s.people.person(id);
      return !!r && r.present && !r.plight && !s.people.dead.has(id) && !healthOf(r, this.now).dead;
    });
  }
  /** Each turn on the land, while it is fought. */
  turn(): void {
    const s = this.s, b = this.b, f = b?.fray, g = s.game;
    if (!b || !f || s.state.mode !== 'local' || s.state.dead) return;
    if (f.over !== undefined) {
      if (this.now >= f.over) this.back();
      return;
    }
    const mates = this.standing(f.mates), foes = this.standing(f.foes), down = !!s.health()?.senseless();
    if (s.state.yielded || down) return this.settles(down ? 'fell' : 'yielded');
    if (chebXY(g.px, g.py, f.at[0], f.at[1]) > B.BAND.away) return this.settles('ran');
    if (foes.length <= B.BAND.broken && foes.length <= mates.length + 1) return this.settles('won');
    // (A legend is a line by themselves.)
    if (mates.length <= B.BAND.broken - 1 && !this.legend()) return this.settles(foes.length > mates.length + 2 ? 'lost' : 'even');
    if (!foes.length) return this.settles('won');
    if (this.now - f.began > B.BAND.most) return this.settles(foes.length < mates.length + 1 ? 'won' : 'even');
    // Those with nobody in front of them find somebody; and not everybody the wanderer.
    const near = (r: { x: number; y: number }, ids: string[]): string | undefined => ids.map((id) => s.people.person(id)!).sort((p, q) => chebXY(p.x, p.y, r.x, r.y) - chebXY(q.x, q.y, r.x, r.y))[0]?.p.id;
    let at = 0;
    for (const id of foes) {
      const r = s.people.person(id)!, mine = r.fight?.foe === 'player';
      if (mine && (++at <= this.upon() || !mates.length)) continue;
      const other = near(r, mates);
      if (mine && other) s.strife.turnOn(r, other);
      else if (!r.fight) {
        if (at < this.upon() || !other) {
          at++;
          this.sets(id, 'player');
        } else this.sets(id, other);
      }
    }
    // And always somebody at them: the nearest, if nobody else is.
    if (!at) {
      const r = s.people.person(near({ x: g.px, y: g.py }, foes.filter((id) => s.people.person(id)!.fight?.foe !== 'player')) ?? '');
      if (r?.fight) s.strife.turnOn(r, 'player');
    }
    for (const id of mates) {
      const r = s.people.person(id)!;
      if (!r.fight) this.sets(id, near(r, foes)!);
    }
  }
  private settles(how: 'won' | 'even' | 'lost' | 'fell' | 'yielded' | 'ran'): void {
    const b = this.b!, f = b.fray!, s = this.s, lost = f.mates.length - this.standing(f.mates).length;
    const dead = lost > 1 ? ` ${lost} of those who stood with you do not.` : lost ? ' One of those who stood with you does not.' : '';
    for (const id of [...f.mates, ...f.foes]) {
      const r = s.people.person(id);
      if (r?.fight) s.people.release(r);
    }
    this.adds(how === 'won' ? B.FRAY.won : how === 'even' ? B.FRAY.even : how === 'ran' ? B.FRAY.ran : B.FRAY.lost, B.FRAY.weight, how === 'won' ? B.FRAY.merit : how === 'ran' ? 0 : B.FRAY.merit / 2);
    if (how === 'ran') b.regard += B.FRAY.ranRegard;
    b.log.push(how === 'won' ? `There is nobody in front of you.${dead}` : how === 'even' ? `They go back, and so do you, and there is a space again.${dead}` : how === 'lost' ? `Somebody has you by the collar, and is pulling you back, and there is a new line behind you, and you are in it.${dead}` : how === 'ran' ? 'You are a good way off before you find that you have stopped hearing it.' : how === 'fell' ? 'You are on the ground, and people go over you, and none of them stops, and then one does, for your purse.' : 'You put your hands up. Somebody ties them. He is quite careful about it.');
    s.game.say(b.log[b.log.length - 1]);
    if (how === 'yielded') b.done.push('taken');
    if (how === 'fell' || how === 'yielded') b.turn = B.MOMENTS;
    f.over = this.now + (how === 'won' ? B.BAND.after : 1);
  }
  /** The window again, and the rest of it. */
  private back(): void {
    const b = this.b!, s = this.s;
    this.clear();
    s.state.yielded = false;
    if (b.turn >= B.MOMENTS) this.ends();
    else this.next();
    s.host.battle?.();
  }
  private clear(): void {
    const b = this.b;
    for (const p of this.folk) {
      const r = this.s.people.person(p.id);
      // (The dead lie where they are.)
      if (r && !healthOf(r, this.now).dead) r.gone = true;
    }
    this.folk = [];
    if (b) delete b.fray;
  }
  /** Whether it is being fought on the ground now; who in it is on the wanderer's side; and who is not (a picket too: no crime to strike them). */
  get fighting(): boolean {
    return !!this.b?.fray && this.b.fray.over === undefined;
  }
  ours(id: string): boolean {
    return !!this.b?.fray?.mates.includes(id);
  }
  against(r: { p: { homeId: string } }): boolean {
    return r.p.homeId === 'war:foe' || r.p.homeId === 'war:picket';
  }
  /** Those in it, for the population (game/session-wiring.ts). */
  people(): PlacedPerson[] {
    return this.b?.fray ? this.folk : [];
  }
  /** A game left in the middle of it: set out again as it stood (game/scene.ts); or, with nobody kept, over. */
  restore(folk: PlacedPerson[]): void {
    const f = this.b?.fray;
    if (!f) return;
    this.folk = folk.filter((p) => f.mates.includes(p.id) || f.foes.includes(p.id));
  }
  /** Taken up again on loading. */
  resumed(): void {
    const b = this.b;
    if (!b) return;
    if (b.fray && !this.folk.length) return this.back();
    if (!b.fray) setTimeout(() => this.s.host.battle?.(), 0);
  }

  // ---- What comes of it ---------------------------------------------------------------------------------------------

  private ends(): void {
    const b = this.b!, s = this.s, score = b.score[1] ? Math.max(-1, Math.min(1, b.score[0] / b.score[1])) : 0, far = B.reach(this.level(this.best(ARMS)), this.mage() ? this.level(this.best(SPELLS)) : 0);
    const lean = Math.max(-0.4, Math.min(0.6, far * score + (b.lean ?? 0))), first = !!b.cause || s.campaigns.d.pending?.a === b.army, r = b.cause ? s.reign.settles(b.cause, b.men, lean) : s.campaigns.settle(lean * (first ? 1 : -1)), won = r !== null && r === first, name = b.names?.[0] ?? s.campaigns.name(b.own), sacked = s.campaigns.d.sacked[b.town.id], sack = !b.cause && b.side !== 'field' && sacked !== undefined && this.now - sacked < 2 * DAY;
    const told = score > 0.5 ? ' There are people who will say that they saw you.' : '';
    b.log.push(r === null ? 'It comes to nothing. Both sides go home, and each says that it was the other.'
      : b.side === 'field' ? (won ? `They go back, and then they go. ${cap(name)} has the field, and all that is on it.${told}` : `It is lost some time in the afternoon. Nobody tells you. You find that you are walking, and that everyone is.${told}`)
        : b.side === 'storm' ? (won ? `The gate is open. ${b.town.name} is ${b.cause ? 'yours' : `${name}'s`}.${told}` : `They call it off. There are fewer to carry the ladders back.${told}`)
          : won ? `They go back to their fires. The wall is where it was. Somebody rings the bells again, and this time it is different.${told}` : `They are in. ${b.town.name} is ${s.campaigns.name(b.foe)}'s, and you are in it.`);
    if (b.band?.grade) b.log.push(s.warband.aftermath(this.places()[b.band.place], b.band.grade, won));
    if (b.merit > 0) s.reputation.deed('warrior', Math.min(10, 2 + b.merit / 3), 3);
    if (b.cause) b.regard = 0;
    else if (b.side === 'wall') s.sieges.stood(b.town.id, b.merit);
    else s.soldiering.credit(Math.round(b.merit), b.regard + (score > 0.5 ? 4 : score > 0.2 ? 2 : 0));
    b.stage = b.done.includes('taken') ? 'taken' : sack && b.side === 'storm' && won ? 'sack' : sack && b.side === 'wall' && !won ? 'fallen' : 'over';
    if (b.stage === 'sack') b.log.push('You are told that there are three days. It is not said for what.');
    if (b.stage === 'fallen') b.log.push('You can hear them in the next street, going from door to door.');
    if (b.stage === 'taken') b.log.push('You are in a barn, with some others, and a man with a list. He asks what you think you are worth.');
  }
  private freed(id: string): void {
    const b = this.b!, s = this.s;
    if (id === 'ransom') {
      if (!s.player?.get(Inventory)?.pay(B.ransom(s.soldiering.d.v?.rank ?? 0))) return;
      s.player.changed();
      b.log.push('It is counted twice. They give you bread for the road, and somebody else\'s hat.');
    } else {
      if (!s.justice.jail(B.HELD_D)) return;
      b.log.push('There is a barn, and then another barn. On the twentieth day you are walked to a bridge, and a man you have never seen walks across it the other way.');
    }
    s.soldiering.excused(6);
    b.stage = 'over';
  }
  private sacks(id: string): void {
    const b = this.b!, s = this.s, town = { id: b.town.id, name: b.town.name }, r = mulberry32(hashString(`${b.seed}#sack`));
    s.game.time += 6 * 3600;
    if (id === 'loot') {
      const got = 40 + Math.floor(r() * 80);
      s.player?.get(Inventory)?.earn(got);
      for (const d of ['ring', 'trinket']) if (r() < 0.6) s.player?.get(Inventory)?.stow(makeItem(d));
      s.law.deed(town, 'was one of those who sacked it', -40, this.now);
      s.reputation.deed('villainy', 5, 3, s.reputation.scopeOf(town.id));
      s.company.mind.saw('cruelty');
      b.log.push(`${cap(moneyWords(got))}, and some things that were on a shelf. There was a child's shoe on it too. You left that.`);
    } else if (id === 'spare') {
      s.law.deed(town, 'kept them from a door when it was sacked', 35, this.now);
      s.reputation.deed('hero', 6, 3, s.reputation.scopeOf(town.id));
      s.company.mind.saw('mercy');
      s.soldiering.credit(0, -3);
      b.log.push('They come up, and look, and call you something, and go on to the next. You stand there for two days. You never find out who is in it.');
    } else b.log.push('There is a wall with some sun on it. You can hear it from there, but not the words.');
    b.stage = 'over';
    s.player?.changed();
  }
  private hides(id: string): void {
    const b = this.b!, s = this.s, f = B.FALLEN.find((x) => x.id === id)!, p = s.player!;
    s.game.time += 8 * 3600;
    if (check(p, f.skill, { difficulty: f.dc, now: this.now }).ok) b.log.push(f.good);
    else {
      p.get(Inventory)?.loseAll();
      b.turn = 1;
      this.wound(9, 'fail');
      b.log.push('There are five of them. They have your purse, and your boots, and then they find that the boots do not fit, and give them back, hard.');
    }
    b.stage = 'over';
    p.changed();
  }
  /** It is over: back to the army's camp, wherever that is now. */
  private leaves(): void {
    const b = this.b!, s = this.s, a = b.army ? s.campaigns.by(b.army) : undefined, at = a && s.campaigns.camp(a);
    this.b = null;
    if (at) s.toLocalAt(at.lon, at.lat);
    s.campaigns.run();
    s.game.refresh();
    s.redraw();
  }

  export(): Battle | undefined {
    return this.b ? (JSON.parse(JSON.stringify(this.b)) as Battle) : undefined;
  }
  import(b: Battle | undefined): void {
    this.b = b ?? null;
    this.folk = [];
  }
}
