/**
 * A caravan attacked, fought on the local map (docs/design/economy.md, E6; decided with the user:
 * the fight played out where it happens, not answered from the window).
 *
 * - **Laid out:** the caravan halts where it is on its road; the local map is laid out about it, its
 *   wagons drawn up about the wanderer, its drovers and its other guards beside them.
 * - **The attackers:** highwaymen (three to five, armed, out to rob or to kill: game/world/strife.ts) or
 *   beasts of the country (a pack, or one great beast or monster: world/fauna.ts), coming out of the
 *   country about. They set on the wanderer and on the caravan's people alike; those of the caravan
 *   fight them (the drovers too, if they have the nerve), and the beasts on the people are fought as
 *   any (Stage J6).
 * - **Over** when none of the attackers is still fighting (dead, fallen, yielded, fled): a guard who
 *   struck a blow is given a bonus; a minute to take what one will from the fallen, and the caravan
 *   forms up and rolls on (the window again, on the travel map). One who goes far from the wagons (forty
 *   paces) has left the caravan; one robbed and let go is robbed, and the caravan goes on.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { Inventory } from '../../actors/items/inventory';
import { healthOf } from '../../world/folk-fight';
import { makeItem } from '../../actors/items/item';
import type { Resident } from '../../world/population';
import type { PlacedPerson } from '../../worker/protocol';
import { GUARD_BONUS, type CaravanBattle } from '../water/voyages';
import { moneyWords } from '../quests/words';
import type { PlaySession } from '../session';
import { chebXY } from '../../util';

/** How far from the wagons the wanderer may go and still be with the caravan (tiles); the minute after it is over (s). */
export const LEAVE_R = 40, FORM_UP_S = 60;
/** The caravan's own: drovers, and its other guards; and the highwaymen who come at it (at least, and as many again at most). */
export const DROVERS = 3, GUARDS = 2, HIGHWAYMEN = [3, 2];

/** A weapon given to one of the fight (a guard's spear, a highwayman's sword), carried to be drawn. */
function arm(r: Resident, def: string): void {
  const inv = r.actor.get(Inventory);
  if (inv && !inv.d.items.some((i) => i.def === def)) inv.stow(makeItem(def));
}

export class CaravanFight {
  /** The caravan's folk and its attackers, while a fight is laid out (given to the population, game/session-wiring.ts). */
  private folk: PlacedPerson[] = [];

  constructor(private readonly s: PlaySession) {}

  private get battle(): CaravanBattle | null {
    return this.s.voyages.v?.battle ?? null;
  }

  /** The people of a caravan's fight, for the population (they stay while it lasts). */
  people(): PlacedPerson[] {
    return this.battle ? this.folk : [];
  }

  /** Lays the fight out: the local map at the caravan's place, its wagons and people, and the attackers. */
  async begin(): Promise<boolean> {
    const s = this.s, v = s.voyages.v, b = v?.battle;
    if (!v || !b || b.laid) return false;
    const [lon, lat] = s.voyages.at();
    s.toLocalAt(lon, lat);
    if (s.state.mode !== 'local') return false;
    await s.loadAround(24);
    const g = s.game, rnd = mulberry32(hashString(`caravan-fight#${v.seed}#${b.began}`));
    b.at = [g.px, g.py];
    // The wagons drawn up about the wanderer, on open ground.
    const wagon = objectId('wagon');
    for (const [dx, dy] of [[-2, -1], [2, -1], [0, 2], [-3, 2], [3, 2]]) {
      const x = g.px + dx, y = g.py + dy;
      if (b.wagons.length >= 3 || wagon === undefined || !g.map.loaded(x, y) || !g.map.passable(x, y)) continue;
      const was = g.map.objectAt(x, y, null);
      if ((OBJECT_TILES[was]?.name ?? 'none') !== 'none' && was !== 0) continue;
      g.map.setObjectAt(x, y, null, wagon);
      b.wagons.push([x, y, was]);
    }
    // The caravan's people: its drovers, and its other guards.
    this.folk = [];
    const near = { x: g.px, y: g.py, z: null };
    for (let i = 0; i < DROVERS + GUARDS; i++) {
      const guard = i >= DROVERS;
      const p = await s.events.folk('caravan', guard ? 'caravan sellsword' : 'drover', { rough: guard, template: 'craft' });
      p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at: near }];
      const r = s.people.bring(p, g, near, 1, 4, rnd);
      if (!r) continue;
      arm(r, guard ? 'spear' : 'knife');
      this.folk.push(p);
      b.folk.push(p.id);
    }
    // The attackers.
    if (b.kind === 'bandits') {
      const n = HIGHWAYMEN[0] + Math.floor(rnd() * (HIGHWAYMEN[1] + 1));
      for (let i = 0; i < n; i++) {
        const p = await s.events.folk('highwayman', 'highwayman', { rough: true, template: 'bandit', female: rnd() < 0.15 });
        p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at: near }];
        // (Coming out of the country about, seen or not: the road is open.)
        const r = s.people.bring(p, g, near, 10, 16, rnd);
        if (!r) continue;
        arm(r, rnd() < 0.5 ? 'sword' : 'spear');
        this.folk.push(p);
        b.foes.push(p.id);
        // One in three at the wanderer, the rest at the caravan's people.
        const at = i % 3 === 0 || !b.folk.length ? 'player' : b.folk[Math.floor(rnd() * b.folk.length)];
        s.strife.start(r, at === 'player' ? 'rob' : 'kill', at, g.time);
      }
    } else {
      const sp = s.voyages.beastFor(rnd);
      if (sp) {
        const n = Math.max(1, Math.min(sp.group[1], 2 + Math.floor(rnd() * 4)));
        const spots: { x: number; y: number; z: null }[] = [];
        for (let i = 0; i < n * 6 && spots.length < n; i++) {
          const a = rnd() * Math.PI * 2, d = 10 + rnd() * 5, x = Math.round(g.px + Math.cos(a) * d), y = Math.round(g.py + Math.sin(a) * d);
          if (g.map.loaded(x, y) && g.map.passable(x, y) && !spots.some((q) => q.x === x && q.y === y)) spots.push({ x, y, z: null });
        }
        const id = `w:caravan:${v.seed}:${b.began}`;
        const seeing = g.isVisible;
        g.isVisible = () => false;
        s.fauna.take([{ id, species: sp.id, members: spots, home: { x: g.px, y: g.py, r: 20 }, water: null }], g);
        g.isVisible = seeing;
        for (const a of s.fauna.all()) {
          if (a.g.id !== id) continue;
          b.foes.push(`b:${a.id}`);
          const at = rnd() < 0.5 || !b.folk.length ? undefined : b.folk[Math.floor(rnd() * b.folk.length)];
          s.fauna.fights.startFight(a, 'kill', g, at);
        }
      }
    }
    // The caravan's people stand to it: each at the nearest attacker.
    for (const id of b.folk) {
      const r = s.people.person(id);
      const foe = b.foes[0];
      if (r && foe) s.strife.start(r, 'defend', foe, g.time);
    }
    b.laid = true;
    g.say(b.kind === 'bandits' ? 'The wagons are drawn up across the road, and the highwaymen come on. To arms!' : 'The drovers hold the bellowing oxen; the guards level their spears as the beasts come on.', undefined, 'hurt');
    g.refresh();
    s.redraw();
    return true;
  }

  /** Whether an attacker is still in the fight. */
  private fighting(id: string): boolean {
    const s = this.s;
    if (id.startsWith('b:')) {
      const a = [...s.fauna.all()].find((x) => `b:${x.id}` === id);
      return !!a && !a.health?.dead && !!a.fight;
    }
    const r = s.people.person(id);
    if (!r || !r.present || s.people.dead.has(id) || healthOf(r, s.game.time).dead) return false;
    return !!r.fight && !r.plight;
  }

  /** Each turn on the local map: the fight over, the wanderer gone off, or the caravan rolling on. */
  tick(now: number): void {
    const s = this.s, v = s.voyages.v, b = v?.battle;
    if (!v || !b || !b.laid || s.state.mode !== 'local' || s.state.dead) return;
    const g = s.game;
    // Gone off from the wagons: the caravan goes on without them.
    if (chebXY(g.px, g.py, b.at[0], b.at[1]) > LEAVE_R) {
      this.clear();
      s.voyages.v = null;
      g.say('You have gone too far from the wagons: the caravan forms up and rolls on without you.');
      return;
    }
    // The caravan's people (and the next attacker for each who has none).
    const live = b.foes.filter((id) => this.fighting(id));
    if (!b.over) {
      if (live.length) {
        for (const id of b.folk) {
          const r = s.people.person(id);
          if (r && !r.fight && !r.plight && !healthOf(r, now).dead) s.strife.start(r, 'defend', live[0], now);
        }
        return;
      }
      b.over = now + FORM_UP_S;
      const lost = b.folk.filter((id) => s.people.dead.has(id)).length;
      let words = b.kind === 'bandits' ? 'The last of the highwaymen is down or fled.' : 'The last of the beasts is dead or driven off.';
      if (lost) words += ` ${lost === 1 ? 'A man of the caravan lies dead' : `${lost} of the caravan lie dead`}.`;
      if (v.cls === 'crew' && b.stood) {
        s.player?.get(Inventory)?.earn(GUARD_BONUS);
        words += ` The caravan master presses ${moneyWords(GUARD_BONUS)} into your hand for your part in it.`;
      }
      g.say(`${words} Take what you will from the fallen: the caravan forms up and rolls on in a minute.`);
      return;
    }
    if (now < b.over) return;
    this.rollOn();
  }

  /** A game loaded in the middle of a caravan's fight: its people and attackers, set out again as they stood (game/scene.ts). */
  restore(folk: PlacedPerson[]): void {
    const b = this.battle;
    if (b) this.folk = folk.filter((p) => b.folk.includes(p.id) || b.foes.includes(p.id));
  }

  /**
   * The same, from an older save, which did not keep them: the fight is over, the caravan formed up
   * again, and on along the road.
   */
  resumed(): void {
    const v = this.s.voyages.v;
    if (!v?.battle || (v.battle.laid && this.folk.length)) return;
    if (!v.battle.laid) {
      v.battle = null;
      return;
    }
    this.s.say('The fight by the road is over; the caravan has formed up again.');
    this.rollOn();
  }

  /** A blow struck by the wanderer at one of the attackers (game/combat/fights.ts): a guard's bonus earned. */
  struck(foe: string): void {
    const b = this.battle;
    if (b && b.foes.includes(foe)) b.stood = true;
  }

  /** The caravan forms up again: the wagons gone, its people with it, and the window on the travel map. */
  rollOn(): void {
    const s = this.s, v = s.voyages.v;
    if (!v?.battle) return;
    this.clear();
    const [lon, lat] = s.voyages.at();
    s.toTravelAt(lon, lat, { quiet: true });
    s.say('The wagons creak on along the road.');
    s.host.voyage?.();
  }

  /** The fight's things taken off the map: the wagons, the caravan's people (gone on with it). */
  private clear(): void {
    const s = this.s, b = this.battle;
    if (!b) return;
    const g = s.game;
    for (const [x, y, was] of b.wagons) if (g.map.loaded(x, y)) g.map.setObjectAt(x, y, null, was);
    for (const id of b.folk) {
      const r = s.people.person(id);
      if (r && !s.people.dead.has(id)) s.people.drop(r);
    }
    if (s.voyages.v) s.voyages.v.battle = null;
    this.folk = this.folk.filter((p) => !b.folk.includes(p.id));
    g.refresh();
  }
}
