/**
 * Pirates on deck (docs/design/water.md, W6b): stood up to, they are fought where they come, over the rail from a boat made fast
 * alongside. The crew fight beside the wanderer and their company, and the passengers get below. Over when none of the
 * pirates is still fighting: held, the master pays those who stood to it, there are some minutes to take what the fallen
 * carried, and their boat is cut loose. Beaten (the wanderer yielded, or most of the crew dead), the hold is plundered.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { G, O } from '@worldforge/core/local/tiles';
import { Inventory } from '../../actors/items/inventory';
import { makeItem } from '../../actors/items/item';
import { BOARDERS, CAST_OFF_S, PIRATE_SKILL, RAIL_PAY } from '../../rules/ship';
import type { PlacedPerson } from '../../worker/protocol';
import { healthOf } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import { cheb } from '../../util';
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
}

/** Their boat, made fast along the ship's rail (its corner this far from the ship's), and the gap in the rail they come by. */
const BOAT = ['===========', '=.........=', '=.........=', '===....===='], AT = [8, -4] as const, GAP = [11, 12, 13, 14];

/** A weapon in hand, what was there put by. */
function arm(r: Resident, def: string): void {
  const inv = r.actor.get(Inventory), had = inv?.held('right');
  if (!inv) return;
  if (had) inv.drop(had.uid);
  if (inv.put(makeItem(def), { at: 'hand', hand: 'right' })) inv.stow(makeItem(def));
  if (had) inv.stow(had);
}

export class Boarding {
  private folk: PlacedPerson[] = [];
  /** What the boat lies over, to be put back. */
  private was: [number, number, number, number, number, number][] = [];

  constructor(private readonly s: PlaySession, private readonly deck: Deck) {}

  private get b(): BoardData | undefined {
    return this.s.voyages.v?.board;
  }
  get fighting(): boolean {
    return !!this.b?.laid && !this.b.over;
  }
  /** Whether one is of the crew, the wanderer's side while pirates are on deck (game/threats.ts, game/party-fight.ts). */
  ours(id: string): boolean {
    return this.fighting && (this.deck.data?.roles[id] ?? 'passenger') !== 'passenger';
  }
  /** The wanderer robbed of their purse (game/law/justice.ts). */
  robbed(): void {
    if (this.b) this.b.lost = true;
  }
  people(): PlacedPerson[] {
    return this.b ? this.folk : [];
  }

  private set(x: number, y: number, ground: number, object: number, elev: number): void {
    const c = this.s.game.map.cellOf(x, y);
    if (!c) return;
    const [ch, k] = c;
    this.was.push([x, y, ch.ground[k], ch.object[k], ch.elev[k], ch.area[k]]);
    ch.ground[k] = ground;
    ch.object[k] = object;
    ch.elev[k] = elev;
  }

  /** Their boat alongside, and the rail between broken down. */
  private alongside(on: { ox: number; oy: number }): void {
    BOAT.forEach((row, dy) => [...row].forEach((ch, dx) => this.set(on.ox + AT[0] + dx, on.oy + AT[1] + dy, G('planks'), ch === '=' ? O('ship_rail') : 0, 3)));
    for (const x of GAP) this.set(on.ox + x, on.oy, G('planks'), 0, 3);
  }

  /** A game loaded with pirates on deck: their boat, and they, as it was. */
  resume(folk: PlacedPerson[]): void {
    const b = this.b, on = this.deck.data?.on;
    if (!b?.laid || !on) return;
    this.alongside(on);
    this.folk = folk.filter((p) => b.foes.includes(p.id));
  }

  async begin(): Promise<void> {
    const s = this.s, g = s.game, v = s.voyages.v, b = this.b, on = this.deck.data?.on;
    if (!v || !b || b.laid || !on) return;
    const r = mulberry32(v.seed ^ hashString(`board#${b.began}`)), n = BOARDERS[0] + Math.floor(r() * (BOARDERS[1] + 1)), { culture, names } = await this.deck.names(`pirates#${v.seed}#${b.began}`, n, r, 0.2);
    if (s.voyages.v !== v || this.deck.data?.on !== on || b.laid) return;
    this.alongside(on);
    const crew = this.deck.aboard('master', 'mate', 'helm', 'cook', 'hand');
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
      const p = this.deck.folk(`pirate:${v.seed}:${b.began}:${i}`, 'pirate', r, { culture, names: names[i], rough: true, template: 'bandit', home: `pirates:${v.seed}:${b.began}`, skill: PIRATE_SKILL[0] + Math.floor(r() * (PIRATE_SKILL[1] - PIRATE_SKILL[0])) }), at = { x: on.ox + GAP[i % GAP.length], y: on.oy - 1, z: null };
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

  /** One goes for another, to have them off the ship. */
  private at(r: Resident, foe: string): void {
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
    for (const id of [...b.foes, ...this.deck.aboard('master', 'mate', 'helm', 'cook', 'hand').map((p) => p.id)]) {
      const r = s.people.person(id);
      if (!r?.present || r.z !== null || !r.plight || r.plight === 'fleeing' || now - (r.plightAt ?? now) < 12 || cheb(r, on.ox + 12, on.oy + 2) > 6) continue;
      if (!s.people.setNear(r, g, { x: on.ox + 21, y: on.oy + 4, z: null }, 0, 4, () => g.dice.random())) continue;
      if (!b.dragged) g.say('The hurt are dragged clear along the deck, theirs and yours.');
      b.dragged = true;
    }
  }

  /** A blow struck by the wanderer (game/fights.ts). */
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
    const left = this.up(b.foes), crew = this.deck.aboard('master', 'mate', 'helm', 'cook', 'hand'), standing = this.up([...crew.map((p) => p.id), ...s.company.following().map((c) => c.p.id)]);
    const out = b.lost || s.state.yielded || (!standing.length && !!s.health()?.senseless());
    if (left.length && !out) {
      const some = <T>(l: T[]): T => l[Math.floor(g.dice.random() * l.length) % l.length];
      for (const r of standing) if (r.z === null && !r.fight && this.ours(r.p.id)) this.at(r, some(left).p.id);
      // (A pirate whose man is down goes for another; the wanderer, when there is nobody else.)
      for (const r of left) if (!r.fight) {
        const next = standing.length && g.dice.random() < 0.75 ? some(standing).p.id : 'player';
        if (next === 'player') s.strife.start(r, 'rob', next, now);
        else this.at(r, next);
      }
      this.clear(now);
      return true;
    }
    b.over = now + CAST_OFF_S;
    const lost = b.crew - crew.length, beaten = left.length > 0, dead = lost ? ` ${lost === 1 ? 'One of the crew lies dead' : `${lost} of the crew lie dead`}.` : '';
    if (beaten) {
      const r = mulberry32(v.seed ^ b.began), took = s.cargo.lose(0.5, r);
      b.over = now;
      s.state.yielded = false;
      g.say(`They have the ship. They go through her from stem to stern, laughing, and are gone over the side with what they fancied${took ? `, ${took} of your cargo among it` : ''}.${dead}`, undefined, 'hurt');
      this.end();
      return false;
    }
    let pay = '';
    if (b.stood) {
      const c = RAIL_PAY[0] + (v.seed % RAIL_PAY[1]);
      s.player?.get(Inventory)?.earn(c);
      pay = ` The master presses ${moneyWords(c)} into your hand, and cannot find anything to say.`;
    }
    g.say(`The last of the pirates is down, or gone over the side.${dead}${pay} Take what you will from the fallen: their boat will be cut loose in a few minutes.`);
    for (const p of crew) s.people.opinions.add(p.id, p.name, 'stood with us against pirates', b.stood ? 20 : 3, now, 60);
    return false;
  }

  /** All of it let go, unsaid (the map under it is gone: game/party-fate.ts, game/water/deck.ts). */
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
    for (const [x, y, gr, ob, el] of this.was) {
      const c = g.map.cellOf(x, y);
      if (!c) continue;
      c[0].ground[c[1]] = gr;
      c[0].object[c[1]] = ob;
      c[0].elev[c[1]] = el;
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
    if (g.z === null && g.py <= on.oy) {
      g.px = on.ox + GAP[0];
      g.py = on.oy + 1;
    }
    for (const c of s.company.list) {
      const r = s.people.person(c.p.id);
      if (r?.present && r.z === null && r.y <= on.oy) c.travelling = true;
    }
    this.deck.backToWork();
    g.say(`Their boat is cut loose, and falls away astern${off ? ', with those of them who can still row' : ''}. The carpenter is already at the rail.`);
    g.refresh();
  }
}
