/**
 * Harm that goes astray (docs/design/party.md, P2): anyone can hurt anyone. A blow gone wide may land on another
 * who stands beside both; an arrow may strike whoever is in its way, or in the press about its mark, or beyond it.
 * The wanderer's blows, their companions', the watch's, a robber's or a beast's all the same.
 *
 * And the shots of the people: those who carry a bow and arrows use them (`shoot`), looking first that none of
 * their own stands in the way.
 */
import { makeItem, defOf, itemName } from '../../actors/items/item';
import { Inventory } from '../../actors/items/inventory';
import type { WoundKind } from '../../actors/health';
import { armourOn, readyWeapon } from '../../rules/combat';
import { fightOf } from '../../rules/beasts';
import { lineOfFire, missilesOf, readyLauncher } from '../../rules/ranged';
import { folkShot, strayChance } from '../../rules/threat';
import { callName, folkFight, folkSkills, healthOf } from '../../world/folk-fight';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import type { Resident } from '../../world/population';
import { cap, cheb } from '../../util';
import type { PlaySession } from '../session';

export interface Strike {
  name: string;
  kind: WoundKind;
  sev: number;
  deep?: number;
}

export class Mishaps {
  constructor(private readonly s: PlaySession) {}

  /** Who stands on a tile of the wanderer's floor: 'player', a person's id, or "b:" and a beast's. */
  private on(x: number, y: number): string | null {
    const s = this.s, g = s.game;
    if (x === g.px && y === g.py) return 'player';
    const r = s.people.at(x, y, g.z);
    if (r) return s.strife.spared(r.p.id) ? null : r.p.id;
    const a = g.z === s.fauna.lv ? s.fauna.at(x, y) : null;
    return a && a.alt === 0 && !a.health?.dead ? `b:${a.id}` : null;
  }

  /** What one is called; the striker by name, told of their blow. */
  nameOf(id: string): string {
    const s = this.s;
    if (id === 'player') return 'you';
    if (id.startsWith('b:')) return `the ${[...s.fauna.all()].find((a) => `b:${a.id}` === id)?.s.name ?? 'beast'}`;
    const r = s.people.person(id);
    return r ? callName(r, s.people.opinions) : 'someone';
  }

  /** A blow that missed: now and then it lands on another beside both the striker and the one struck at. */
  wide(by: string, from: { x: number; y: number }, at: { x: number; y: number }, blow: Strike, skill: number): void {
    const g = this.s.game, near: string[] = [], foe = this.on(at.x, at.y);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = at.x + dx, y = at.y + dy, id = cheb(from, x, y) <= 1 ? this.on(x, y) : null;
      if (id && id !== by && id !== foe) near.push(id);
    }
    if (!near.length || g.dice.random() >= strayChance(skill)) return;
    this.land(near[Math.floor(g.dice.random() * near.length)], by, { ...blow, sev: blow.sev * 0.7 }, by === 'player' ? `Your ${blow.name} goes wide` : `${cap(this.nameOf(by))}'s ${blow.name} goes wide`);
  }

  /** Harm lands on one it was not meant for. */
  land(id: string, by: string, blow: Strike, lead: string): void {
    const s = this.s, g = s.game, regions = ['torso', 'arms', 'legs', 'head'] as const, region = regions[Math.floor(g.dice.random() * 4)];
    const cause = by === 'player' ? `the wanderer's ${blow.name}` : `${this.nameOf(by)}'s ${blow.name}`;
    const sev = (armour: number) => Math.max(0, blow.sev * (0.6 + g.dice.random() * 0.6) - armour * (blow.kind === 'cut' ? 1 : 0.5) * (0.5 + g.dice.random() * 0.5));
    if (id === 'player') {
      const h = s.health(), v = sev(armourOn(s.player?.get(Inventory), region, s.player ?? undefined).points);
      if (!h) return;
      if (v > 0.3) h.hurt({ kind: blow.kind, sev: v, region, cause, deep: blow.deep, now: g.time });
      g.effect({ kind: 'flash', x: g.px, y: g.py, color: 0xff3020 });
      g.say(`${lead}, and ${v > 0.3 ? 'catches you' : 'glances off you'}!`, undefined, v > 0.3 ? 'hurt' : 'miss');
      return;
    }
    if (id.startsWith('b:')) {
      const a = [...s.fauna.all()].find((x) => `b:${x.id}` === id);
      if (!a) return;
      const h = s.fauna.healthOf(a, g.time), v = sev(fightOf(a.s).hide);
      if (v > 0.3) h.hurt({ kind: blow.kind, sev: v, cause, deep: blow.deep, now: g.time });
      if (g.isVisible(a.x, a.y)) g.say(`${lead}, and strikes the ${a.s.name}.`);
      if (h.dead) s.fights.carcass(a.s, a.x, a.y, `The ${a.s.name} falls dead.`, a);
      else if (by === 'player') s.fauna.provoke(a, g);
      return;
    }
    const r = s.people.person(id);
    if (!r) return;
    const h = healthOf(r, g.time), v = sev(armourOn(r.actor.get(Inventory), region).points);
    if (v > 0.3) h.hurt({ kind: blow.kind, sev: v, region, cause, deep: blow.deep, now: g.time });
    if (g.isVisible(r.x, r.y)) {
      g.effect({ kind: 'flash', x: r.x, y: r.y });
      g.say(`${lead}, and ${v > 0.3 ? 'catches' : 'glances off'} ${callName(r, s.people.opinions)}!`, undefined, s.company.has(id) ? 'hurt' : undefined);
    }
    if (by === 'player') {
      if (!s.company.mishap(r)) s.people.opinions.add(r.p.id, r.p.name, 'struck me by mischance', -12, g.time, 21);
      if (h.dead) r.harmedBy = 'player';
    } else {
      if (h.dead) r.harmedBy = by;
      // One of the company struck by another of it: remembered between them.
      const a = s.company.of(by), b = s.company.of(id);
      if (a && b) s.company.mind.stir(a, b, -12);
    }
    if (h.dead) s.justice.personDied(r, `${cap(callName(r, s.people.opinions))} falls dead.`);
  }

  // ---- The shots of the people ----------------------------------------------------------------------

  /**
   * One with a bow and arrows, their foe two tiles off or more: takes it up, or looses an arrow. Returns the
   * seconds it took, or null for no shot (no bow, none left, too far, no clear way).
   */
  shoot(r: Resident, foe: { id: string; x: number; y: number }): number | null {
    const s = this.s, g = s.game, inv = r.actor.get(Inventory), d = cheb(r, foe.x, foe.y);
    if (!inv || r.z !== g.z || r.p.age < 14) return null;
    // Too close for it: the bow away, and a blade out.
    if (d < 2) return this.blade(inv) ? 1.5 : null;
    const f = r.fight, m = missilesOf(inv).find((x) => x.how === 'shoot' && x.launcher);
    // (Holding for the law, or with a purse still to be asked for, nobody shoots.)
    if (!m?.launcher || f?.intent === 'arrest' || f?.intent === 'brawl' || f?.intent === 'bout' || (f?.intent === 'rob' && !f.warned)) return null;
    if (d > Math.min(24, m.range * 1.3)) return null;
    // Clear of walls, and of their own.
    const side = s.threats.side(r.p.id), path = lineOfFire(r.x, r.y, foe.x, foe.y, d + 6);
    for (const [x, y] of path.slice(0, d - 1)) {
      const o = OBJECT_TILES[g.map.objectAt(x, y, g.z)];
      if (o && o.name !== 'none' && !g.map.passableAt(x, y, g.z) && !o.gap) return null;
      const id = this.on(x, y);
      if (id && s.threats.side(id) === side) return null;
    }
    const up = readyLauncher(inv, m.launcher);
    if (up) return up.seconds;
    // One arrow from the stack.
    const left = m.item.qty - 1;
    if (left > 0) m.item.qty = left;
    else inv.drop(m.item.uid);
    const skill = folkSkills(r).archery, arrow = itemName({ ...m.item, qty: 1 }), shot: Strike = { name: arrow, kind: m.kind, sev: m.sev, deep: m.deep }, lead = `${cap(callName(r, s.people.opinions))}'s ${arrow}`;
    r.facing = Math.abs(foe.x - r.x) >= Math.abs(foe.y - r.y) ? (foe.x > r.x ? 'e' : 'w') : foe.y > r.y ? 's' : 'n';
    const dodge = foe.id === 'player' || foe.id.startsWith('b:') ? 15 : (() => {
      const o = s.people.person(foe.id);
      return o ? folkFight(o, 'defend').dodge : 0;
    })();
    const good = g.dice.random() < folkShot(skill, d, m.range, dodge) - (s.skyNow.light < 0.3 ? 0.15 : 0);
    let end: [number, number] = [foe.x, foe.y], done = false;
    for (let i = 0; i < path.length && !done; i++) {
      const [x, y] = path[i], o = OBJECT_TILES[g.map.objectAt(x, y, g.z)], at = x === foe.x && y === foe.y;
      if (o && o.name !== 'none' && ((!g.map.passableAt(x, y, g.z) && !o.gap) || (!at && (o.gap || o.slow) && g.dice.random() < 0.2))) break;
      end = [x, y];
      if (at) {
        if (good) {
          this.arrowIn(r, foe.id, shot, lead);
          done = true;
          break;
        }
        // Wide of the mark: into the press about it, now and then.
        const press: string[] = [];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const id = dx || dy ? this.on(x + dx, y + dy) : null;
          if (id && id !== r.p.id && id !== foe.id) press.push(id);
        }
        if (press.length && g.dice.random() < 0.15) {
          this.land(press[Math.floor(g.dice.random() * press.length)], r.p.id, shot, `${lead} goes astray`);
          done = true;
        } else if (g.isVisible(r.x, r.y) && (foe.id === 'player' || g.dice.random() < 0.4)) g.say(`${lead} flies past ${this.nameOf(foe.id)}.`, undefined, 'miss');
        continue;
      }
      const id = this.on(x, y);
      if (id && g.dice.random() < 0.2) {
        this.land(id, r.p.id, shot, `${lead} finds another in its way`);
        done = true;
      }
    }
    if (g.isVisible(r.x, r.y) || g.isVisible(end[0], end[1])) g.effect({ kind: 'shot', from: [r.x, r.y], to: end, ms: Math.max(120, Math.min(550, d * 30)) });
    if (!done && g.dice.random() < 0.7) g.ground.put(end[0], end[1], [makeItem(m.item.def, { qty: 1 })]);
    return m.seconds + 0.8;
  }

  private arrowIn(r: Resident, id: string, shot: Strike, lead: string): void {
    const s = this.s;
    s.threats.hit(id, r.p.id);
    if (id === 'player') {
      s.armsDrawn.onAttacked();
      s.raiseAlarm();
    }
    this.land(id, r.p.id, shot, `${lead} flies true`);
    const o = id === 'player' || id.startsWith('b:') ? null : s.people.person(id);
    if (o && !o.actor.get(Inventory)) return;
    if (o) o.harmedBy = r.p.id;
    if (id.startsWith('b:')) {
      const a = [...s.fauna.all()].find((x) => `b:${x.id}` === id);
      if (a && !a.fight && !a.health?.dead) s.fauna.provoke(a, s.game, s.rescue.folkView(r));
    }
  }

  /** The bow put by, and what they have for close work taken up. */
  private blade(inv: Inventory): boolean {
    const bow = inv.d.items.find((i) => i.loc?.at === 'hand' && defOf(i).ranged);
    if (!bow || !inv.d.items.some((i) => i !== bow && i.loc?.at !== 'hand' && defOf(i).melee && !defOf(i).melee?.block && !defOf(i).ranged)) return false;
    // (Slung on the back; or, with no room for it, held in the off hand.)
    if (!inv.put(bow, { at: 'back' }) || !inv.put(bow, { at: 'hand', hand: 'left' })) return !!readyWeapon(inv);
    return false;
  }
}
