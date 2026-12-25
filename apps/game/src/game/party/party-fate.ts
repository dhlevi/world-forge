/**
 * The wanderer falls, and the company does not (docs/design/party.md, P5; decided with the user, 22 December 2026). A death
 * is a death, and nobody plays on as a companion. But if any of the company is by, what becomes of them is played through
 * (rules/fate.ts): they hold the field, or get the body away, or do not. If they come through, they carry the wanderer to the
 * nearest temple within reach of the priests' art, and the wanderer wakes there some days later, weak, the poorer by the
 * fee, and told what it cost. Each time the thread is thinner. If they do not, that is the end of it.
 *
 * At sea there is nowhere to run: they and the crew hold the deck, or the ship is lost; and it is from the port she was
 * bound for that the wanderer is carried on. Not for one the law has put to death, nor with a caravan, nor where no body is left.
 */
import { Identity, Magic, type Moodlet } from '../../actors/components/index';
import { Health } from '../../actors/health';
import { Illness } from '../../actors/illness';
import { Inventory } from '../../actors/items/inventory';
import { itemName, itemValue } from '../../actors/items/item';
import { Needs } from '../../actors/needs';
import { moneyText } from '../../actors/components/money';
import { background } from '../../app/errors';
import { callsBack, carryDays, DROPPED, NO_BODY, playOut, TEMPLE_KM, type End, type Mate, type Outcome } from '../../rules/fate';
import { worthInFight } from '../../rules/threat';
import { RAISE_DAYS, TEMPLE_FEE } from '../../rules/top-rank';
import { folkSkills } from '../../world/folk-fight';
import { kmBetween, listAnd, DAY } from '../../util';
import type { SiteInfo, SitePlace } from '../../worker/protocol';
import type { Companion, Party } from './party';
import type { PlaySession } from '../session';

export class PartyFate {
  /** How often the wanderer has been called back already (saved). */
  raised = 0;
  /** What became of the company, for the last page of one who was not called back (screens/views/DeathView.vue). */
  after: string[] = [];
  /** The carrying under way (for the tests to wait for). */
  carrying: Promise<void> | null = null;

  constructor(private readonly s: PlaySession, private readonly party: Party) {}

  private get g() {
    return this.s.game;
  }

  /**
   * The wanderer has died (game/wanderer/body-care.ts, `die`). Returns whether the company has them: then it is not the end yet, and
   * what follows comes in a moment.
   */
  fallen(cause: string): boolean {
    this.after = [];
    const s = this.s, mates = this.mates();
    if (!mates.length || NO_BODY.test(cause) || s.prison.active || s.court.busy || s.voyages.v?.kind === 'caravan') return false;
    // (The crew take their share of them.)
    const sea = s.voyages.active, hands = sea ? s.deck.aboard('master', 'mate', 'helm', 'cook', 'hand').length : 0;
    const foes = this.foes().slice(sea ? Math.floor(hands / 2) : 0), o = playOut(foes.map((f) => f.might), mates.map((m) => m.mate), () => this.g.dice.random());
    const story = this.tell(o, mates.map((m) => m.c), foes.length);
    this.settleFates(o, mates.map((m) => m.c), foes.map((f) => f.id));
    if (o.end === 'lost') {
      this.after = [...story, 'Nobody was left to carry you away.'];
      return false;
    }
    // Dead, as far as anything else is concerned, till they wake (everything stops for it); but not told so yet.
    s.state.dead = { cause, at: this.g.time, name: s.player?.get(Identity)?.name ?? 'The wanderer', carried: true };
    s.travel.stop();
    s.redraw();
    this.carrying = this.carry(o, story).catch((e: unknown) => {
      s.body.die(true);
      throw e;
    });
    background(this.carrying, 'the company');
    return true;
  }

  private mates(): { c: Companion; mate: Mate }[] {
    const s = this.s, now = this.g.time;
    return this.party.keep.by(30, true).map((c) => {
      const r = s.people.person(c.p.id), h = this.party.actor(c.p.id)?.get(Health);
      return { c, mate: { id: c.p.id, might: r ? worthInFight(folkSkills(r).weapon) : 0.6 + (c.p.skill ?? 15) / 60, whole: h?.summary().bar ?? 1, regard: s.people.opinions.of(c.p.id, now) + (c.terms === 'own' ? 20 : 0) } };
    });
  }

  /** Those at the wanderer or the company when they fell. */
  private foes(): { id: string; might: number }[] {
    const s = this.s;
    if (s.state.mode !== 'local') return [];
    return s.threats.about().filter((e) => e.side !== 'party' && !e.helpless && !!e.foe && (e.foe === 'player' || this.party.has(e.foe)) && e.r?.fight?.intent !== 'brawl' && e.r?.fight?.intent !== 'bout')
      .map((e) => ({ id: e.id, might: e.r ? worthInFight(folkSkills(e.r).weapon) : { tiny: 0.1, small: 0.3, medium: 0.8, large: 1.6, huge: 3 }[e.a!.s.size] + (e.a!.s.monster?.tier ?? 0) * 0.5 }));
  }

  /** What befell each, in the world: the dead dead, those who ran gone, the hurt hurt. */
  private settleFates(o: Outcome, mates: Companion[], foes: string[]): void {
    const s = this.s, g = this.g;
    for (const c of mates) {
      const e: End = o.mates[c.p.id], h = this.party.actor(c.p.id)?.get(Health), r = s.people.person(c.p.id);
      if (e === 'hurt' && h && !h.dead) h.hurt({ kind: 'cut', sev: 3 + g.dice.random() * 4, region: g.dice.random() < 0.5 ? 'arms' : 'torso', cause: 'the fight you fell in', now: g.time });
      if (e === 'dead') {
        if (r?.present) s.justice.personDied(r, null);
        else s.people.dead.add(c.p.id);
        this.party.fell(c);
      } else if (e === 'ran') this.party.ranOff(c);
    }
    // The field held: those who did it do no more harm.
    if (o.end === 'held') for (const id of foes) {
      const r = id.startsWith('b:') ? undefined : s.people.person(id);
      if (r?.p.template === 'bandit') s.justice.personDied(r, null);
    }
  }

  private tell(o: Outcome, mates: Companion[], foes: number): string[] {
    const of = (e: End) => mates.filter((c) => o.mates[c.p.id] === e).map((c) => c.p.given), out: string[] = [], rear = mates.find((c) => c.p.id === o.rear);
    if (!foes) out.push(`${listAnd(mates.map((c) => c.p.given))} ${mates.length > 1 ? 'were' : 'was'} beside you when you died.`);
    else if (o.end === 'held') out.push('They closed over you where you fell, and held.');
    else if (o.end === 'fled') out.push(this.s.voyages.active ? 'They got you below between them, and held the hatch until it was over.' : 'They could not hold. They took you up between them, and ran.');
    else out.push('They fought over you where you fell, and it was not enough.');
    if (rear) out.push(o.mates[rear.p.id] === 'dead' ? `${rear.p.given} stayed at the narrow place to hold the way, and did not come after.` : `${rear.p.given} held the way until the rest were gone, and came in after dark, bleeding.`);
    const dead = of('dead').filter((n) => n !== rear?.p.given), ran = of('ran'), hurt = of('hurt').filter((n) => n !== rear?.p.given);
    if (dead.length) out.push(`${listAnd(dead)} died there.`);
    if (ran.length) out.push(`${listAnd(ran)} ran, and ${ran.length > 1 ? 'have' : 'has'} not been seen since.`);
    if (hurt.length) out.push(`${listAnd(hurt)} ${hurt.length > 1 ? 'were' : 'was'} hurt.`);
    return out;
  }

  /** To the nearest temple with the body; and there, if the priests can call them back, the wanderer wakes. */
  private async carry(o: Outcome, story: string[]): Promise<void> {
    const s = this.s, g = this.g, a = s.player, sea = s.voyages.v, below = s.belowLand() ? 20 : 0, [lon, lat] = sea ? sea.b : s.travel.party(), sailing = sea ? Math.max(1, Math.ceil((sea.hours - sea.done) / 24)) : 0;
    const t = await this.temple(lon, lat).catch(() => null), who = this.party.following().map((c) => c.p.given);
    const km = t ? kmBetween(lon, lat, t.site.lon, t.site.lat) + below : 0, days = sailing + (sea && km < 1 ? 0 : carryDays(km));
    const ends = (line: string): void => {
      this.after = [...story, line];
      s.body.die(true);
    };
    if (!a || !who.length) return ends('Nobody was left to carry you away.');
    if (!t || days > RAISE_DAYS) return ends(`${listAnd(who)} carried you as long as there was any use in it; but there was no temple near enough, and they ${sea ? 'gave you to the sea' : 'buried you by the road'}.`);
    // The road there, the world going on.
    const x = g.px, y = g.py, z = g.z;
    if (o.end === 'fled' && !sea) this.drop(x, y, z);
    if (sea) {
      const m = s.markets.at(sea.to), at = { lon: sea.b[0], lat: sea.b[1], name: sea.toName, ...(m ? { port: m.id } : {}) };
      const ship = s.ships.aboard(sea), risen = !!sea.board?.mutiny;
      s.deck.gone(true, at);
      s.ships.release(at);
      s.voyages.v = null;
      // (Struck down by one's own crew: she is theirs.)
      if (ship && risen) s.ships.lose(ship);
      if (!sea.own) s.cargo.land(sea.to);
    }
    if (z !== null) g.setFloor(null);
    if (s.state.mode === 'local') s.train.departed();
    s.people.clear();
    s.fauna.clear(g.time);
    s.deep.stop();
    s.state.mode = 'travel';
    s.travel.placeAt(lon, lat);
    for (let h = 0; h < days * 4; h++) s.advance(DAY / 4);
    if (g.dice.random() >= callsBack(this.raised)) {
      s.travel.placeAt(t.site.lon, t.site.lat);
      return ends(`${listAnd(who)} carried you ${days} day${days > 1 ? 's' : ''} to ${t.place.name} in ${t.site.name}. The priests prayed over you from dusk to dawn. But you had been called back before, and this time you did not hear.`);
    }
    this.raised++;
    const cost = this.fee();
    this.breathe();
    s.state.dead = null;
    s.toLocalAt(t.place.lon, t.place.lat);
    story.push(`${listAnd(who)} carried you ${days} day${days > 1 ? 's' : ''} to ${t.place.name} in ${t.site.name}, and the priests called you back.`, cost);
    if (this.raised > 1) story.push(`It is the ${['', 'first', 'second', 'third', 'fourth'][this.raised] ?? 'latest'} time. The oldest of them will not meet your eye. "There is less of you to call, each time."`);
    for (const c of this.party.following()) {
      c.hunger = 0;
      s.people.opinions.add(c.p.id, c.p.name, 'came back to us from the dead', 15, g.time, 60);
    }
    g.say(`You wake. ${story.join(' ')}`, undefined, 'hurt');
    background(s.save(true), 'the game');
    s.redraw();
    s.host.raised?.(story);
  }

  /** The nearest temple in a town the body can be carried to. */
  private async temple(lon: number, lat: number): Promise<{ site: SiteInfo; place: SitePlace } | null> {
    const here = this.s.hereSite(), of = (site: SiteInfo) => site.places.find((p) => p.kind === 'temple' && p.z === undefined);
    const now = here ? of(here) : undefined;
    if (here && now) return { site: here, place: now };
    for (const site of await this.party.mind.nearby(lon, lat, TEMPLE_KM, 8)) {
      const place = this.s.epidemics.isShut(site.id) ? undefined : of(site);
      if (place) return { site, place };
    }
    return null;
  }

  /** Run with the body: some of what was loose in the packs left lying where the wanderer fell. */
  private drop(x: number, y: number, z: number | null): void {
    const inv = this.s.player?.get(Inventory), g = this.g;
    if (!inv) return;
    for (const it of inv.d.items.filter((i) => i.loc?.at === 'hand' || i.loc?.at === 'in')) if (inv.get(it.uid) && !inv.children(it.uid).length && g.dice.random() < DROPPED) {
      inv.drop(it.uid);
      it.loc = undefined;
      const was = g.ground.floor;
      g.ground.floor = z;
      g.ground.put(x, y, [it]);
      g.ground.floor = was;
    }
  }

  /** The priests' fee: from the purse; then what is loose in the packs, sold by the company; and what is wanting, forgiven. */
  private fee(): string {
    const inv = this.s.player?.get(Inventory);
    if (!inv) return '';
    const coin = Math.min(TEMPLE_FEE, inv.money());
    if (coin) inv.pay(coin);
    let want = TEMPLE_FEE - coin;
    const sold: string[] = [];
    for (const it of inv.d.items.filter((i) => i.loc?.at === 'in' && !inv.children(i.uid).length).sort((p, q) => itemValue(q) - itemValue(p))) {
      const v = Math.floor(itemValue(it) / 2);
      if (want <= 0 || v < 20) break;
      inv.drop(it.uid);
      sold.push(itemName(it));
      want -= v;
      if (want < 0) inv.earn(-want);
    }
    if (!coin && !sold.length) return 'They asked nothing for it, seeing your purse.';
    return `They took ${coin ? moneyText(coin) : 'no coin'} from your purse for it${sold.length ? `, and what ${listAnd(sold)} fetched` : ''}${want > 0 ? '; the rest they let go, for charity\'s sake' : ''}.`;
  }

  /** Breath again: the body whole enough to live in, and weak. */
  private breathe(): void {
    const a = this.s.player, g = this.g, h = a?.get(Health);
    if (!a || !h) return;
    Health.revive(h.d, h.d.kg ?? 70);
    h.d.cond = {};
    for (const w of h.d.wounds) w.infection = undefined;
    h.advance(0, {}, g.time);
    h.hurt({ kind: 'bruise', sev: 3, part: 'torso', cause: 'death, lately', now: g.time });
    const ill = a.get(Illness), n = a.get(Needs), m = a.get(Magic);
    if (ill) ill.d.cases = [];
    if (n) n.d = { ...n.d, ...Needs.fresh(), fatigue: 60 };
    if (m) {
      m.d.states = [];
      delete m.d.shape;
    }
    this.s.state.yielded = false;
    this.s.body.collapsing = false;
    a.changed();
    this.s.world.bus.send('actor.moodlet', { id: 'raised', text: 'Called back from the dead', value: -6, until: g.time + 10 * DAY } satisfies Moodlet, { to: a.id });
  }
}
