/**
 * Those behind the cataclysms (docs/design/great-foes.md; rules/cataclysm-masters.ts, what each is, says and gives; game/story/cataclysm.ts, the
 * clock and the heart):
 *
 * - **Himself,** at the heart. He may be talked to, and killed: the king of the dead is back in his seat in three days, till his lamp is
 *   broken, and then he must be killed for good; the voice of the sleeper is only a person, and in a month there is another.
 * - **In his service:** taken on by him, or by some humble sort of person in any town who has his ear. His work is given and told of in the
 *   same places, and brings all of it on. What comes with it lets his people by. His gifts change them for good.
 * - **Against him:** one who serves him may stand at the heart with nobody watching their hands, once.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { personName } from '@worldforge/core/lore/names';
import { SPECIES_BY_ID, type Species } from '@worldforge/core/local/fauna';
import { Traits } from '../../actors/components/index';
import { isMasterWork, MASTER_WORK, MASTERS, type MasterDef } from '../../rules/cataclysm-masters';
import { BOTCHED, CAUGHT, LEAST, LOST, QUIET, rankOf, REST_D } from '../../rules/service';
import { cap, DAY } from '../../util';
import type { PlacedPerson } from '../../worker/protocol';
import type { Resident } from '../../world/population';
import { residentOf, someone } from '../quests/deeds';
import type { Quest, RoleRef } from '../quests/model';
import { TEMPLATE_BY_ID } from '../quests/templates';
import { fill, moneyWords } from '../quests/words';
import type { PlaySession } from '../session';
import type { Cataclysm } from './cataclysm';

export interface MasterServe {
  trust: number;
  since: number;
  top: number;
  did: number;
  free: number;
  last?: string;
  /** His gifts had: what is done to the body; and the one death given back, used. */
  slowed?: boolean;
  woken?: boolean;
  over?: { t: number; how: 'left' | 'out' | 'betrayed' | 'ended' };
}
export interface Master {
  name: string;
  given: string;
  female: boolean;
  /** Killed, and to be there again (or another in his place): when. How many there have been. */
  slain?: number;
  gen?: number;
}
interface Said { id: string; label: string; why: string | null }

export class Masters {
  private spoken: Quest | null = null;

  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  /** The one at work who can be served, with what he is. */
  private get at(): { c: Cataclysm; def: MasterDef } | null {
    const c = this.s.cataclysm.d.now, def = c && MASTERS[c.kind];
    return c && def ? { c, def } : null;
  }
  serving(): MasterServe | null {
    const v = this.at?.c.serve;
    return v && !v.over ? v : null;
  }
  rank(): number {
    return rankOf(this.serving()?.trust ?? 0);
  }
  private id(c: Cataclysm): string {
    return c.kind === 'dead' ? `lich:${c.id}` : `voice:${c.id}:${c.king?.gen ?? 0}`;
  }
  isMaster(id: string): boolean {
    return /^(lich|voice):/.test(id);
  }
  /** Who he is, drawn once (and again for one who takes his place). */
  who(c: Cataclysm): Master {
    if (!c.king?.name) {
      const gen = c.king?.gen ?? 0, r = mulberry32(hashString(`${this.s.o.settings.seed}#${c.id}#king${gen || ''}`)), female = r() < 0.35, n = personName(this.s.townCulture() ?? 0, female, r);
      c.king = { name: n.full, given: n.given, female, ...(gen ? { gen } : {}) };
    }
    return c.king;
  }
  private says(text: string, c: Cataclysm): string {
    return cap(fill(text, { who: this.who(c).name, town: c.town.name }));
  }

  // ---- At the heart ------------------------------------------------------------------------------------

  /** Each turn with the wanderer by the heart: he is there, or on his way back; and dies for good, when he can. */
  turn(c: Cataclysm, at: { x: number; y: number }): void {
    const def = MASTERS[c.kind], s = this.s, g = s.game;
    if (!def) return;
    const k = this.who(c), id = this.id(c);
    if (s.people.dead.has(id)) {
      if (c.broken !== undefined) return s.cataclysm.end(c, 'you', 'you');
      if (k.slain === undefined) {
        k.slain = this.now;
        c.at = Math.min(this.now, c.at + def.back * DAY);
        g.say(def.slain);
        this.end('betrayed');
      } else if (this.now - k.slain > def.returns * DAY) {
        if (def.heir) c.king = { name: '', given: '', female: false, gen: (k.gen ?? 0) + 1 };
        else {
          s.people.dead.delete(id);
          k.slain = undefined;
        }
      }
      return;
    }
    const e = { s };
    let r = residentOf(e, id);
    if (!r?.present) r = s.people.bring(this.person(c, def, at), g, { ...at, z: null }, 0, 3, () => g.dice.random()) ?? undefined;
    if (r && !r.fight && !this.serving() && (c.broken !== undefined || r.harmedBy === 'player')) s.strife.start(r, 'kill', 'player', g.time);
  }
  private person(c: Cataclysm, def: MasterDef, at: { x: number; y: number }): PlacedPerson {
    const k = this.who(c), id = this.id(c);
    return { ...someone({ s: this.s }, id, 'himself', 0, def.trade, { x: at.x, y: at.y - 1, z: null }), id, name: k.name, given: k.given, female: k.female, age: def.age, skill: def.skill, homeId: `court:${c.id}`, household: this.s.cataclysm.nameOf(c.id), traits: ['Brave'] };
  }
  /** For the population: he is kept where he is while the wanderer is by. */
  people(): PlacedPerson[] {
    const x = this.at, r = x && residentOf({ s: this.s }, this.id(x.c));
    return r?.present ? [r.p] : [];
  }
  formOf(id: string): Species | undefined {
    return id.startsWith('lich:') ? SPECIES_BY_ID.get('lich') : undefined;
  }
  /** It is done, at the heart, and he has still to die of it: whether he is there, and does something about it. */
  roused(c: Cataclysm): boolean {
    const last = MASTERS[c.kind]?.last;
    this.end('betrayed');
    if (!last) return false;
    c.broken = this.now;
    const r = residentOf({ s: this.s }, this.id(c));
    if (!r?.present || this.s.people.dead.has(this.id(c))) return false;
    this.s.strife.start(r, 'kill', 'player', this.now);
    this.s.game.say(last);
    return true;
  }

  // ---- In his service ----------------------------------------------------------------------------------

  /** Whether a beast lets the wanderer by. */
  spares(sp: { id?: string; monster?: { kind?: string } }): boolean {
    const x = this.at;
    return !!x && !!this.serving() && [sp.id, sp.monster?.kind].some((y) => !!y && new RegExp(x.def.spares).test(y));
  }
  /** How far one sees in the dark, by his gift; and how much less one is noticed. */
  sight(): number {
    return this.rank() >= 1 ? this.at?.def.sight ?? 0 : 0;
  }
  veil(): number {
    return this.rank() >= 1 ? this.at?.def.veil ?? 1 : 1;
  }
  options(r: Resident): Said[] {
    const x = this.at, out: Said[] = [];
    if (!x || x.c.broken !== undefined) return out;
    const { c, def } = x, him = r.p.id === this.id(c), ear = !him && r.p.age >= 16 && !!c.known && new RegExp(def.ears).test(r.p.trade.toLowerCase()) && !!this.s.justice.settlement(), v = this.serving();
    const add = (id: string, label: string, why: string | null = null) => void out.push({ id: `dk:${id}`, label, why });
    if (!him && !ear) return out;
    if (him) add('why', def.why.ask);
    if (!v) {
      add('join', him ? def.join.him : def.join.ear, c.serve?.over && c.serve.over.how !== 'left' ? def.struck : null);
      return out;
    }
    if (this.spoken?.state === 'offered') add('take', def.asks.take);
    else add('work', him ? def.asks.him : def.asks.ear, this.job() ? 'You have work of his in hand.' : this.now < v.free ? 'There is nothing until tomorrow.' : null);
    add('leave', 'I want to be let go.');
    return out;
  }
  choose(r: Resident, id: string): string {
    const o = this.options(r).find((y) => y.id === id), x = this.at, s = this.s;
    if (!o || o.why || !x) return 'Not now.';
    const { c, def } = x, him = r.p.id === this.id(c);
    switch (id.slice(3)) {
      case 'why': return def.why.says[Math.floor(this.now / DAY) % def.why.says.length];
      case 'join':
        c.serve = { trust: 0, since: this.now, top: 0, did: c.serve?.did ?? 0, free: this.now };
        s.game.say(`${this.says(def.join.told, c)} (Journal, Great foes.)`);
        s.company.mind.saw('heresy');
        return him ? def.join.himSays : def.join.earSays;
      case 'work': {
        const q = this.make(r, c, def);
        if (!q) return def.asks.idle;
        this.spoken = q;
        return `${q.text} There is ${moneyWords(q.reward.copper)} in it. ${def.asks.pays}`;
      }
      case 'take': {
        const q = this.spoken!;
        this.spoken = null;
        s.game.say(s.quests.take(q));
        return def.asks.taken;
      }
      case 'leave': {
        const early = !this.serving()!.top;
        this.end(early ? 'left' : 'betrayed');
        s.game.say(early ? def.leave.gone : `${def.leave.gone} ${def.leave.kept}`);
        return early ? def.leave.early : def.leave.late;
      }
    }
    return 'Not now.';
  }
  job(): Quest | undefined {
    return this.s.quests.active().find((q) => isMasterWork(q.template));
  }
  private make(r: Resident, c: Cataclysm, def: MasterDef): Quest | null {
    const s = this.s, v = this.serving()!, town = s.justice.settlement(), [lon, lat] = s.travel.party(), country = s.quests.countryOf(town?.id ?? c.town.id);
    if (!country) return null;
    const roll = mulberry32(hashString(`${s.o.settings.seed}#${c.id}#grave#${v.did}`)), k = this.rank();
    const list = Object.entries(MASTER_WORK).filter(([, x]) => k >= x.rank && c.stage >= x.stages[0] && c.stage <= x.stages[1]).map(([w]) => `${def.jobs}_${w}`).map((id) => ({ id, u: roll() * (id === v.last ? 0.3 : 1) })).sort((a, b) => b.u - a.u);
    const towns = country.towns.filter((t) => !s.cataclysm.fallen(t.id) && t.id !== town?.id), big = towns.filter((t) => /town|city/.test(t.tier)), to = big[Math.floor(roll() * Math.min(3, big.length))] ?? towns[0];
    const giver: RoleRef = { ...s.quests.personRef(r, town?.id ?? null, town?.name), lon, lat };
    for (const { id } of list) {
      if (id.endsWith('_town') && (!to || !/town|city/.test(to.tier))) continue;
      const roles: Record<string, RoleRef> = to ? { to: { kind: 'site', id: to.id, name: to.name, siteId: to.id, siteName: to.name, lon: to.lon, lat: to.lat } } : {};
      const q = s.quests.make(TEMPLATE_BY_ID.get(id)!, giver, country, hashString(`${c.id}#${id}#${v.did}`), { lon, lat }, { roles });
      if (q) return q;
    }
    return null;
  }
  /** A piece of his work is over, and told of (game/quests.ts, `end`). */
  done(q: Quest): void {
    const x = this.at, v = this.serving();
    if (!x || !v || !isMasterWork(q.template)) return;
    const { c, def } = x, what = q.template.slice(3), w = MASTER_WORK[what], s = this.s, ways = q.parts.map((p) => p.outcome ?? ''), any = (re: RegExp) => ways.some((o) => re.test(o)), to = q.roles.to;
    v.did++;
    v.last = q.template;
    v.free = this.now + REST_D * DAY;
    if (ways.includes('warn')) {
      if (what === 'town' && to) (c.spared ??= []).push(to.id);
      if (what === 'seeker') s.cataclysm.tells(c, 1);
      if (to) s.law.deed({ id: to.id, name: to.name }, `came from ${c.name}, and spoke for the living`, 30, this.now);
      s.company.mind.saw('mercy');
    }
    if (any(CAUGHT)) {
      s.game.say(def.caught);
      return this.trusts(c, def, -LOST.caught);
    }
    if (any(BOTCHED)) return this.trusts(c, def, -LOST.botched);
    if (!any(QUIET)) {
      c.at -= w.days * DAY;
      if (what === 'town' && to) s.cataclysm.falls(c, { id: to.id, name: to.name, lon: to.lon!, lat: to.lat! });
      if (w.seen && to) s.reputation.deed('villainy', 3 * w.seen, w.seen, s.reputation.scopeOf(to.id), undefined, `came to ${to.name} for ${def.of}`);
      s.company.mind.saw(what === 'town' ? 'cruelty' : 'heresy');
    }
    this.trusts(c, def, any(QUIET) ? Math.round(w.trust * 0.7) : w.trust);
  }
  failed(q: Quest): void {
    const x = this.at, v = this.serving();
    if (!x || !v || !isMasterWork(q.template)) return;
    v.did++;
    v.free = this.now + REST_D * DAY;
    this.trusts(x.c, x.def, -LOST.failed);
  }
  private trusts(c: Cataclysm, def: MasterDef, by: number): void {
    const v = c.serve!, s = this.s;
    v.trust = Math.min(100, v.trust + by);
    if (v.trust < LEAST) {
      this.end('out');
      s.game.say(def.out);
      return;
    }
    while (rankOf(v.trust) > v.top) {
      v.top++;
      s.game.say(`${def.ranks[v.top].told} (You are ${def.ranks[v.top].name}.)`);
      if (v.top === 1) s.cataclysm.shown(c, ['way', 'fear']);
      const t = s.player?.get(Traits)?.d.traits;
      if (v.top === 2 && t && !v.slowed) {
        v.slowed = true;
        for (const [id, n] of Object.entries(def.traits) as [keyof MasterDef['traits'], number][]) t[id] = Math.max(1, Math.min(20, t[id] + n));
        s.player?.changed();
      }
    }
  }
  /** The service is over. */
  end(how: NonNullable<MasterServe['over']>['how']): void {
    const v = this.serving(), q = this.job();
    if (!v) return;
    v.over = { t: this.now, how };
    this.spoken = null;
    if (q) this.s.quests.close(q, 'failed', `you are no longer in the service of ${this.at!.def.of}`);
  }
  /** Dead in his service, by one he has given a death back to: once. Whether they are (game/wanderer/body-care.ts, `die`). */
  wakes(): boolean {
    const x = this.at, v = this.serving(), s = this.s;
    if (!x || !v || v.woken || this.rank() < 3 || x.c.broken !== undefined) return false;
    v.woken = true;
    s.company.fate.breathe();
    s.state.dead = null;
    if (s.game.z !== null) s.game.setFloor(null);
    s.toTravelAt(x.c.heart.lon, x.c.heart.lat, { quiet: true });
    s.toLocalAt(x.c.heart.lon, x.c.heart.lat);
    s.game.say(this.says(x.def.wakes, x.c), undefined, 'hurt');
    s.redraw();
    return true;
  }

  /** The journal's words for it. */
  lines(c: Cataclysm): string[] {
    const def = MASTERS[c.kind], v = c.serve;
    if (!def) return [];
    const k = this.who(c), l = def.lines;
    return [
      ...(c.broken !== undefined && l.last ? [l.last] : k.slain !== undefined ? [l.slain] : []),
      ...(!v ? [] : v.over ? [v.over.how === 'left' ? l.left : l.over] : [`You serve ${k.name}, as ${def.ranks[this.rank()].name}. ${l.serve}${v.slowed ? ` ${l.changed}` : ''}${this.rank() > 2 ? ` ${v.woken ? l.spent : l.once}` : ''}`]),
    ];
  }
}
