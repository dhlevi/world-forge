/**
 * Pirates on deck (docs/design/water.md, W6b): stood up to, they are fought where they come, over the rail from a boat made fast
 * alongside. The crew fight beside the wanderer and their company, and the passengers get below. Over when none of the
 * pirates is still fighting: held, the master pays those who stood to it, there are some minutes to take what the fallen
 * carried, and their boat is cut loose. Beaten (the wanderer yielded, or most of the crew dead), the hold is plundered.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { G, O } from '@worldforge/core/local/tiles';
import { Inventory } from '../../actors/items/inventory';
import { defOf, makeItem } from '../../actors/items/item';
import { SAILS, type SailKind } from '../../rules/piracy';
import { OBJ, PLANS, type ShipKind, BOARDERS, CAST_OFF_S, PIRATE_SKILL, RAIL_PAY } from '../../rules/ship';
import type { PlacedPerson } from '../../worker/protocol';
import { healthOf } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import { cap, cheb } from '../../util';
import { background } from '../../app/errors';
import { ITEMS } from '../../actors/items/defs';
import { moneyWords } from '../quests/words';
import type { PlaySession } from '../session';
import type { Deck } from './deck';

export interface BoardData {
  foes: string[];
  began: number;
  laid?: boolean;
  /** Won, or lost: their boat goes at this time. */
  over?: number;
  /** The wanderer struck a blow; or gave up their purse. */
  stood?: boolean;
  lost?: boolean;
  /** The hurt have been seen dragged clear. */
  dragged?: boolean;
  /** The crew when it began. */
  crew: number;
  /** Not pirates, but one's own crew, or as many of them as have had enough (game/water/crew.ts). */
  mutiny?: boolean;
  /** A ship met with by one's own (game/water/piracy.ts), laid alongside whole: hers the deck beyond the rail. */
  sail?: { name: string; hull: ShipKind; kind: SailKind; hands: number; hunts: boolean; seed: number; captain?: Leader };
  /** The captain of those come over the rail, if it is one with a name (game/water/rovers.ts), and the port they sail from. */
  captain?: Leader & { home: string };
}
/** A captain with a name, on their feet among the rest. */
export interface Leader {
  id: string;
  name: string;
  female: boolean;
  culture: number;
  skill: number;
}

/** Their boat, made fast along the ship's rail (its corner this far from the ship's), and the gap in the rail they come by. */
const BOAT = ['===========', '=.........=', '=.........=', '===....===='], AT = [8, -4] as const, GAP = [11, 12, 13, 14];

/** (Till she is done with: a prize lies alongside as long as the wanderer likes. A number, so that a save keeps it.) */
const FOREVER = 1e15;

/** A weapon in hand, what was there put by. */
function arm(r: Resident, def: string, name?: string): void {
  const inv = r.actor.get(Inventory), had = inv?.held('right');
  if (!inv) return;
  if (had) inv.drop(had.uid);
  const it = makeItem(def, name ? { name } : {});
  if (inv.put(it, { at: 'hand', hand: defOf(it).hands === 2 ? 'both' : 'right' })) inv.stow(it);
  if (had) inv.stow(had);
}

export class Boarding {
  private folk: PlacedPerson[] = [];
  /** What the boat lies over, to be put back. */
  private was: [number, number, number | null, number, number, number, number][] = [];

  constructor(private readonly s: PlaySession, private readonly deck: Deck) {}

  private get b(): BoardData | undefined {
    return this.s.voyages.v?.board;
  }
  get fighting(): boolean {
    return !!this.b?.laid && !this.b.over;
  }
  /** Whether one is of the crew, the wanderer's side while pirates are on deck (game/combat/threats.ts, game/party/party-fight.ts). */
  ours(id: string): boolean {
    return this.fighting && !this.against(id) && (this.deck.data?.roles[id] ?? 'passenger') !== 'passenger';
  }
  /** Whether one is against the wanderer in it: no crime to strike them (game/law/justice.ts). */
  against(id: string): boolean {
    return this.fighting && this.b!.foes.includes(id);
  }
  private crew(): PlacedPerson[] {
    return this.deck.aboard('master', 'mate', 'helm', 'cook', 'hand').filter((p) => !this.b?.mutiny || !this.b.foes.includes(p.id));
  }
  /** The wanderer robbed of their purse (game/law/justice.ts). */
  robbed(): void {
    if (this.b) this.b.lost = true;
  }
  people(): PlacedPerson[] {
    return this.b ? this.folk : [];
  }

  private set(x: number, y: number, ground: number, object: number, elev: number, z: number | null = null, area?: string): void {
    const c = this.s.game.map.cellOf(x, y);
    if (!c) return;
    const [ch, k] = c, l = z === null ? ch : ch.layers?.find((q) => q.z === z);
    if (!l) return;
    this.was.push([x, y, z, l.ground[k], l.object[k], ch.elev[k], l.area[k]]);
    l.ground[k] = ground;
    l.object[k] = object;
    if (z === null) ch.elev[k] = elev;
    if (area === undefined) return;
    let i = ch.areas.indexOf(area);
    if (i < 0) i = ch.areas.push(area) - 1;
    l.area[k] = i;
  }

  /** Their boat alongside, and the rail between broken down. */
  private alongside(on: { ox: number; oy: number }): void {
    if (this.b?.sail) return this.lashed(on, this.b.sail);
    BOAT.forEach((row, dy) => [...row].forEach((ch, dx) => this.set(on.ox + AT[0] + dx, on.oy + AT[1] + dy, G('planks'), ch === '=' ? O('ship_rail') : 0, 3)));
    for (const x of GAP) this.set(on.ox + x, on.oy, G('planks'), 0, 3);
  }

  /** Another ship, rail to rail with this one: her deck, and what is under it; and the rails between broken down. */
  private lashed(on: { ox: number; oy: number }, x: NonNullable<BoardData['sail']>): void {
    const pl = PLANS[x.hull], top = on.oy - pl.deck.length, at = (low: boolean, tx: number, ty: number) => {
      const q = pl.rooms.find((r) => r[0] === low && tx >= r[1] && tx <= r[3] && ty >= r[2] && ty <= r[4]);
      return q ? `${cap(q[5])}, ${x.name}` : `The deck of ${x.name}`;
    };
    for (const [low, rows] of [[false, pl.deck], [true, pl.below ?? []]] as const) rows.forEach((row, ty) => [...row].forEach((ch, tx) => {
      if (ch === ' ') return;
      this.set(on.ox + tx, top + ty, low || /[,Bt+#Cl]/.test(ch) ? G('floor_boards') : G('planks'), OBJ[ch] ? O(OBJ[ch]) : 0, 3, low ? 0 : null, at(low, tx, ty));
    }));
    for (const gx of GAP) for (const gy of [on.oy, on.oy - 1]) this.set(on.ox + gx, gy, G('planks'), 0, 3);
  }

  /** A game loaded with pirates on deck: their boat, and they, as it was. */
  resume(folk: PlacedPerson[]): void {
    const b = this.b, on = this.deck.data?.on;
    if (!b?.laid || !on || b.mutiny) return;
    this.alongside(on);
    this.folk = folk.filter((p) => b.foes.includes(p.id));
  }

  async begin(): Promise<void> {
    const s = this.s, g = s.game, v = s.voyages.v, b = this.b, on = this.deck.data?.on;
    if (!v || !b || b.laid || !on) return;
    if (b.mutiny) return this.rise();
    if (b.sail) return this.come(b.sail);
    const r = mulberry32(v.seed ^ hashString(`board#${b.began}`)), n = BOARDERS[0] + Math.floor(r() * (BOARDERS[1] + 1)), { culture, names } = await this.deck.names(`pirates#${v.seed}#${b.began}`, n, r, 0.2);
    if (s.voyages.v !== v || this.deck.data?.on !== on || b.laid) return;
    this.alongside(on);
    const crew = this.crew();
    b.crew = crew.length;
    // The passengers below, out of it.
    const low = this.deck.plan.below ? { x: on.ox + 5, y: on.oy + 3, z: 0 } : null;
    if (low) for (const p of this.deck.aboard('passenger')) {
      p.plan = [{ from: 0, to: 24, act: 'home', place: 'home', at: { ...low, x: low.x - 1 + Math.floor(r() * 3) } }];
      const x = s.people.person(p.id);
      if (x) x.want = undefined;
    }
    // All hands: up on deck, with what there is to fight with.
    const hands: string[] = [];
    crew.forEach((p, i) => {
      const x = s.people.bring(p, g, { x: on.ox + 12, y: on.oy + 4, z: null }, 0, 6, r);
      if (!x) return;
      arm(x, i === 0 ? 'sword' : i % 3 === 0 ? 'spear' : i % 3 === 1 ? 'hatchet' : 'knife');
      hands.push(p.id);
    });
    this.folk = [];
    for (let i = 0; i < n; i++) {
      const c = i ? undefined : b.captain, p = this.deck.folk(c?.id ?? `pirate:${v.seed}:${b.began}:${i}`, 'pirate', r, { culture: c?.culture ?? culture, names: c ? { female: c.female, full: c.name } : names[i], rough: true, template: 'bandit', home: `pirates:${v.seed}:${b.began}`, skill: c?.skill ?? PIRATE_SKILL[0] + Math.floor(r() * (PIRATE_SKILL[1] - PIRATE_SKILL[0])) }), at = { x: on.ox + GAP[i % GAP.length], y: on.oy - 1, z: null };
      p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at }];
      p.day = Math.floor(g.time / 86400);
      p.home = at;
      const x = s.people.bring(p, g, at, 0, 3, r);
      if (!x) continue;
      arm(x, r() < 0.4 ? 'sword' : r() < 0.5 ? 'hatchet' : 'spear');
      this.folk.push(p);
      b.foes.push(p.id);
      // One in three comes for the wanderer's purse; the rest at whoever is in the way.
      b.laid = true;
      const foe = i % 3 === 0 || !hands.length ? 'player' : hands[Math.floor(r() * hands.length)];
      s.strife.start(x, foe === 'player' ? 'rob' : 'kill', foe, g.time);
    }
    for (const id of hands) {
      const x = s.people.person(id);
      if (x && b.foes.length) this.at(x, b.foes[Math.floor(r() * b.foes.length)]);
    }
    b.laid = true;
    g.say(`Grapnels bite into the rail, and it splinters. ${b.foes.length} of them, over the side from a low dark boat. "All hands! All hands!"`, undefined, 'hurt');
    g.refresh();
    s.redraw();
  }

  /** Rail to rail with another ship: her people on her deck, or over the rail; one's own at it; or, if she has struck, hers standing by. */
  private async come(x: NonNullable<BoardData['sail']>): Promise<void> {
    const s = this.s, g = s.game, v = s.voyages.v!, b = this.b!, on = this.deck.data!.on!, d = SAILS[x.kind], r = mulberry32(x.seed ^ 0x7a11), struck = s.piracy.d.sail?.state === 'taken';
    const { culture, names } = await this.deck.names(`sail#${x.seed}`, x.hands, r, x.kind === 'navy' ? 0.1 : 0.25);
    if (s.voyages.v !== v || this.deck.data?.on !== on || b.laid) return;
    this.alongside(on);
    const crew = this.crew(), ours: Resident[] = [], theirs: Resident[] = [];
    b.crew = crew.length;
    crew.forEach((p, i) => {
      const y = s.people.bring(p, g, { x: on.ox + 12, y: on.oy + (x.hunts ? 3 : 2), z: null }, 0, 5, r);
      if (!y) return;
      if (!struck) arm(y, i === 0 ? 'sword' : i % 3 === 0 ? 'spear' : i % 3 === 1 ? 'hatchet' : 'knife');
      ours.push(y);
    });
    this.folk = [];
    for (let i = 0; i < x.hands; i++) {
      const c = i ? undefined : x.captain, p = this.deck.folk(c?.id ?? `sail:${x.seed}:${i}`, d.trade, r, { culture: c?.culture ?? culture, names: c ? { female: c.female, full: c.name } : names[i], rough: true, ...(x.kind === 'pirate' ? { template: 'bandit' } : {}), home: `sail:${x.seed}`, skill: c?.skill ?? d.skill[0] + Math.floor(r() * (d.skill[1] - d.skill[0])) }), at = { x: on.ox + 13, y: on.oy - (x.hunts ? 2 : 4), z: null };
      p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at }];
      p.day = Math.floor(g.time / 86400);
      p.home = at;
      const y = s.people.bring(p, g, at, 0, 5, r);
      if (!y) continue;
      if (!struck) arm(y, d.arms[i % d.arms.length]);
      this.folk.push(p);
      b.foes.push(p.id);
      theirs.push(y);
    }
    b.laid = true;
    // (Something left lying about her, for whoever looks.)
    const odd = ITEMS.filter((i) => i.value >= 6 && i.value <= 90 && i.weight <= 3 && ['clothing', 'jewellery', 'tool', 'drink', 'goods', 'light', 'music'].includes(i.kind)), pl = PLANS[x.hull], top = on.oy - pl.deck.length;
    if (pl.below && odd.length) for (let i = 0; i < 4; i++) {
      const free = pl.below.flatMap((row, ty) => [...row].flatMap((c, tx) => (c === ',' ? [[tx, ty]] : []))), [tx, ty] = free[Math.floor(r() * free.length)], was = g.ground.floor;
      g.ground.floor = 0;
      g.ground.put(on.ox + tx, top + ty, [makeItem(odd[Math.floor(r() * odd.length)].id)]);
      g.ground.floor = was;
    }
    if (struck) {
      b.over = FOREVER;
      for (const y of theirs) y.plight = 'yielded';
      g.say(`${cap(x.name)} lies against you, rail to rail. Her people stand together by the mast, and watch your hands.`);
    } else {
      theirs.forEach((y, i) => this.sets(y, i % (x.kind === 'navy' ? 4 : 3) === 0 || !ours.length ? 'player' : ours[Math.floor(r() * ours.length)].p.id));
      if (theirs.length) for (const y of ours) this.at(y, theirs[Math.floor(r() * theirs.length)].p.id);
      g.say(x.hunts ? `${x.kind === 'pirate' ? 'Grapnels bite into the rail.' : '"In the name of the realm!"'} They come over it, ${theirs.length} of them.` : `Over the rail! There are ${theirs.length} of them on her deck, and they are not all standing at the back.`, undefined, 'hurt');
    }
    g.refresh();
    s.redraw();
  }
  /** One of theirs goes for somebody: pirates for a purse or a life, a ship of war in earnest, and honest sailors because they must. */
  private sets(r: Resident, foe: string): void {
    const kind = this.b?.sail?.kind;
    this.s.strife.start(r, kind === 'pirate' && foe === 'player' ? 'rob' : kind === 'pirate' || kind === 'navy' ? 'kill' : 'defend', foe, this.s.game.time);
    if (r.fight) r.fight.press = true;
  }

  /** One's own crew against the wanderer, and whoever will stand by them. */
  private rise(): void {
    const s = this.s, g = s.game, b = this.b!, on = this.deck.data!.on!, r = mulberry32(hashString(`mutiny#${b.began}`)), loyal: Resident[] = [], foes: Resident[] = [], [sx, sy] = this.deck.plan.start;
    for (const p of this.deck.aboard()) {
      const foe = b.foes.includes(p.id), x = s.people.bring(p, g, { x: on.ox + (foe ? sx + 5 : sx), y: on.oy + sy, z: null }, 0, 5, r);
      if (!x) continue;
      (foe ? foes : loyal).push(x);
      if (foe) arm(x, 'staff', 'capstan bar');
    }
    b.foes = foes.map((x) => x.p.id);
    b.crew = loyal.length;
    b.laid = true;
    // (Two for the wanderer, and the rest at whoever stands by them.)
    foes.forEach((x, i) => this.blow(x, i < 2 || !loyal.length ? 'player' : loyal[Math.floor(r() * loyal.length)].p.id));
    if (foes.length) for (const x of loyal) this.blow(x, foes[Math.floor(r() * foes.length)].p.id);
    g.say(`${foes.length === 1 ? `${foes[0].p.given} comes` : `${foes.length} of them come`} at you along the deck.${loyal.length ? ` ${loyal.length === 1 ? `${loyal[0].p.given} steps` : `${loyal.length} step`} up beside you.` : ' Nobody steps up beside you.'}`, undefined, 'hurt');
    g.refresh();
    s.redraw();
  }
  /** (They want the ship, and not to hang for her: it is fists and belaying pins among themselves.) */
  private blow(r: Resident, foe: string): void {
    this.s.strife.start(r, foe === 'player' ? 'rob' : 'brawl', foe, this.s.game.time);
    if (r.fight) r.fight.press = true;
  }

  /** One goes for another, to have them off the ship. */
  private at(r: Resident, foe: string): void {
    if (this.b?.mutiny) return this.blow(r, foe);
    this.s.strife.start(r, 'kill', foe, this.s.game.time);
    if (r.fight) r.fight.press = true;
  }
  /** Those still on their feet. */
  private up(ids: string[]): Resident[] {
    const s = this.s;
    return ids.map((id) => s.people.person(id)).filter((r): r is Resident => !!r?.present && !s.people.dead.has(r.p.id) && !healthOf(r, s.game.time).dead && !r.plight);
  }

  /** The fallen of both sides dragged clear of the feet of the rest, along the deck. */
  private clear(now: number): void {
    const s = this.s, g = s.game, b = this.b!, on = this.deck.data!.on!;
    for (const id of [...b.foes, ...this.crew().map((p) => p.id)]) {
      const r = s.people.person(id);
      if (!r?.present || r.z !== null || !r.plight || r.plight === 'fleeing' || now - (r.plightAt ?? now) < 12 || cheb(r, on.ox + 12, on.oy + 2) > 6) continue;
      if (!s.people.setNear(r, g, { x: on.ox + 21, y: on.oy + 4, z: null }, 0, 4, () => g.dice.random())) continue;
      if (!b.dragged) g.say('The hurt are dragged clear along the deck, theirs and yours.');
      b.dragged = true;
    }
  }

  /** A blow struck by the wanderer (game/combat/fights.ts). */
  struck(foe: string): void {
    if (this.b?.foes.includes(foe)) this.b.stood = true;
  }

  /** Each turn: whether there is a fight on, that stops the ship's day. */
  tick(now: number): boolean {
    const s = this.s, g = s.game, v = s.voyages.v, b = this.b;
    if (!v || !b?.laid) return false;
    if (b.over) {
      if (now >= b.over) this.end();
      return false;
    }
    const left = this.up(b.foes), crew = this.crew(), standing = this.up([...crew.map((p) => p.id), ...s.company.following().map((c) => c.p.id)]);
    // (Mutineers want the wanderer down, not dead: they leave off when it is plain they have won.)
    const beat = (!!b.mutiny || (!!b.sail && b.sail.kind !== 'pirate')) && (s.health()?.summary().bar ?? 1) < (b.sail ? 0.55 : 0.4);
    const out = b.lost || beat || s.state.yielded || (!standing.length && !!s.health()?.senseless());
    // (Mutineers who see it is lost throw down what they have.)
    const cowed = b.sail ? left.length <= Math.floor(b.foes.length * SAILS[b.sail.kind].holds) : !!b.mutiny && left.length <= Math.floor(b.foes.length / 3);
    if (left.length && !out && !cowed) {
      const some = <T>(l: T[]): T => l[Math.floor(g.dice.random() * l.length) % l.length];
      for (const r of standing) if (r.z === null && !r.fight && this.ours(r.p.id)) this.at(r, some(left).p.id);
      // (A pirate whose man is down goes for another; the wanderer, when there is nobody else.)
      for (const r of left) if (!r.fight) {
        const next = standing.length && g.dice.random() < 0.75 ? some(standing).p.id : 'player';
        if (b.sail) {
          this.sets(r, next);
          continue;
        }
        if (next === 'player') s.strife.start(r, 'rob', next, now);
        else this.at(r, next);
      }
      this.clear(now);
      return true;
    }
    if (b.mutiny) {
      this.quelled(!out, left);
      return false;
    }
    if (b.sail) {
      this.decided(!out, left);
      return false;
    }
    b.over = now + CAST_OFF_S;
    const own = s.ships.aboard(), lost = b.crew - crew.length, beaten = left.length > 0, dead = lost ? ` ${lost === 1 ? 'One of the crew lies dead' : `${lost} of the crew lie dead`}.` : '';
    if (beaten) {
      const r = mulberry32(v.seed ^ b.began), took = s.cargo.lose(0.5, r);
      b.over = now;
      s.state.yielded = false;
      if (own) s.ships.crew.fought(own, false);
      g.say(`They have the ship. They go through her from stem to stern, laughing, and are gone over the side with what they fancied${took ? `, ${took} of your cargo among it` : ''}.${dead}`, undefined, 'hurt');
      this.end();
      return false;
    }
    if (b.captain && s.people.dead.has(b.captain.id)) s.piracy.slew(b.captain.home);
    let pay = '';
    if (b.stood && !v.own) {
      const c = RAIL_PAY[0] + (v.seed % RAIL_PAY[1]);
      s.player?.get(Inventory)?.earn(c);
      pay = ` The master presses ${moneyWords(c)} into your hand, and cannot find anything to say.`;
    }
    g.say(`The last of the pirates is down, or gone over the side.${dead}${pay} Take what you will from the fallen: their boat will be cut loose in a few minutes.`);
    if (own) s.ships.crew.fought(own, true);
    for (const p of crew) s.people.opinions.add(p.id, p.name, 'stood with us against pirates', b.stood ? 20 : 3, now, 60);
    return false;
  }

  /** Between two ships it is over: she is taken, and lies there till she is done with; or the wanderer is beaten. */
  private decided(won: boolean, left: Resident[]): void {
    const s = this.s, g = s.game, b = this.b!, x = b.sail!, ship = s.ships.aboard(), lost = b.crew - this.crew().length, dead = lost ? ` ${lost === 1 ? 'One of yours lies dead' : `${lost} of yours lie dead`}.` : '';
    for (const r of [...left, ...this.up(this.crew().map((p) => p.id)), ...this.up(s.company.following().map((c) => c.p.id))]) if (r.fight) s.people.release(r);
    s.state.yielded = false;
    if (won) {
      b.over = FOREVER;
      for (const r of left) r.plight = 'yielded';
      if (ship) s.ships.crew.fought(ship, true);
      g.say(`${left.length ? 'What is left of them throw down their arms.' : 'There is nobody left to stop you.'}${dead}`);
      s.piracy.won(b.foes.filter((id) => s.people.dead.has(id)).length);
      return;
    }
    if (ship) s.ships.crew.fought(ship, false);
    if (x.kind === 'pirate') {
      const took = s.cargo.lose(0.5, mulberry32(x.seed ^ 9));
      if (!b.lost) s.player?.get(Inventory)?.pay(Math.floor((s.player.get(Inventory)?.money() ?? 0) / 2));
      g.say(`They have the ship. They go through her from stem to stern, laughing, and are gone over the side with half of what you had${took ? `, ${took} among it` : ''}.${dead}`, undefined, 'hurt');
    } else if (x.kind === 'navy') g.say(`There are too many of them, and they have done this before. You are knocked down, and somebody kneels on your arms.${dead}`, undefined, 'hurt');
    else g.say(`They throw you back over your own rail, and cut the lashings. ${cap(x.name)} drifts clear, and somebody aboard her begins, unsteadily, to sing.${dead}`, undefined, 'hurt');
    s.piracy.beaten();
    this.end();
    if (s.piracy.arrested !== null) background(Promise.resolve().then(() => s.piracy.carried()), 'the ship of war');
  }

  /** A mutiny over: put down, those left of it back at work; or not, and the wanderer in the boat. */
  private quelled(won: boolean, left: Resident[]): void {
    const s = this.s, g = s.game, v = s.voyages.v!, b = this.b!, ship = s.ships.aboard();
    v.board = undefined;
    s.state.yielded = false;
    for (const p of [...this.deck.aboard(), ...s.company.following().map((c) => c.p)]) {
      const r = s.people.person(p.id);
      if (r?.fight) s.people.release(r);
      if (r?.plight === 'yielded' || r?.plight === 'fleeing') r.plight = undefined;
    }
    if (won) {
      const dead = b.foes.filter((id) => s.people.dead.has(id)).length;
      g.say(`${left.length ? 'The last of them let fall what they are holding.' : 'There is nobody left standing against you.'}${dead ? ` ${dead === 1 ? 'One is dead' : `${dead} are dead`}.` : ''} The rest go back to the ropes, one by one, and do not meet your eye. It is very quiet.`);
    } else g.say('They have you down on your own planks. "That is enough," somebody says. "Get the boat."', undefined, 'hurt');
    if (won) this.deck.backToWork();
    if (ship) s.ships.crew.settled(ship, won);
    g.refresh();
  }

  /** All of it let go, unsaid (the map under it is gone: game/party/party-fate.ts, game/water/deck.ts). */
  forget(): void {
    if (this.s.voyages.v) this.s.voyages.v.board = undefined;
    this.was = [];
    this.folk = [];
  }

  /** Their boat cut loose, with any of them still alive; the rail mended, and everyone back to their day. */
  end(): void {
    const s = this.s, g = s.game, v = s.voyages.v, b = this.b;
    if (!v || !b) return;
    v.board = undefined;
    if (!b.laid) return;
    let off = 0;
    for (const id of b.foes) {
      const r = s.people.person(id);
      if (r && !s.people.dead.has(id)) {
        s.people.drop(r);
        off++;
      }
    }
    // (The last set first, so that what was there to begin with is there at the end.)
    for (const [x, y, z, gr, ob, el, ar] of [...this.was].reverse()) {
      const c = g.map.cellOf(x, y), l = c && (z === null ? c[0] : c[0].layers?.find((q) => q.z === z));
      if (!c || !l) continue;
      l.ground[c[1]] = gr;
      l.object[c[1]] = ob;
      l.area[c[1]] = ar;
      if (z === null) c[0].elev[c[1]] = el;
    }
    this.was = [];
    this.folk = [];
    for (const p of this.deck.aboard()) {
      const r = s.people.person(p.id);
      if (r && r.fight) s.people.release(r);
    }
    const on = this.deck.data?.on;
    if (!on) return;
    // (One standing in the boat, or in the gap, steps back aboard.)
    if (g.py <= on.oy) {
      g.setFloor(null);
      g.px = on.ox + GAP[0];
      g.py = on.oy + 1;
    }
    for (const c of s.company.list) {
      const r = s.people.person(c.p.id);
      if (r?.present && r.y <= on.oy) c.travelling = true;
    }
    this.deck.backToWork();
    if (b.sail) {
      g.refresh();
      return;
    }
    g.say(`Their boat is cut loose, and falls away astern${off ? ', with those of them who can still row' : ''}. The carpenter is already at the rail.`);
    g.refresh();
  }
}
