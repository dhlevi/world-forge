/**
 * The hedge mage of the company (docs/design/party.md, P5): a few small spells, cast from behind the others: a dart of fire,
 * and a word that holds a foe where they stand. Every eight seconds or so; now and then one goes wrong, and harms
 * whoever is nearest. Those of the company who mistrust sorcery like it no better for being on their side.
 */
import { cap, cheb } from '../../util';
import type { Resident } from '../../world/population';
import type { Companion, Party } from './party';
import type { PlaySession } from '../session';
import type { Fighter } from '../combat/threats';

/** Tiles they cast over, and the seconds between. */
export const CAST_R = 9;
const CAST_S = 8, HELD_S = 6;

export class PartyArts {
  constructor(private readonly s: PlaySession, private readonly party: Party) {}

  /** A spell at a foe, if it is time for one and the way is clear. Returns whether one was cast. */
  cast(c: Companion, r: Resident, e: Fighter, now: number): boolean {
    const s = this.s, g = s.game, d = cheb(r, e.x, e.y);
    if (c.sort !== 'mage' || now - (c.castAt ?? -1e9) < CAST_S || d > CAST_R || (r.hushed ?? 0) > now || !g.isVisible(e.x, e.y)) return false;
    const was = c.castAt ?? -1e9;
    c.castAt = now;
    const them = e.r ? s.threats.name(e.r) : `the ${e.a?.s.name}`, skill = c.p.skill ?? 20;
    s.people.onBubble(r, 'Ignis!');
    // (Those who mistrust sorcery like the mage no better for it.)
    if (now - was > 600) for (const o of this.party.following()) if (o !== c && this.party.mind.cares(o).includes('plain')) this.party.mind.stir(o, c, -3);
    if (g.dice.random() < 0.04) {
      const near = this.party.following().map((x) => s.people.person(x.p.id)).filter((x): x is Resident => !!x?.present && x !== r && cheb(x, r.x, r.y) <= 2);
      s.mishaps.land(near.length ? near[Math.floor(g.dice.random() * near.length)].p.id : r.p.id, r.p.id, { name: 'spell', kind: 'burn', sev: 3 }, `${c.p.given}'s spell goes wrong in ${c.p.female ? 'her' : 'his'} hands`);
      return true;
    }
    // One at close quarters with the wanderer is held; else fire.
    const held = e.r ? (e.r.spellbound?.until ?? 0) > now : (e.a?.spell?.until ?? 0) > now;
    if (!held && cheb(e, g.px, g.py) <= 2 && g.dice.random() < 0.45) {
      if (g.dice.random() < 0.6 + skill / 250) {
        if (e.r) e.r.spellbound = { kind: 'held', until: now + HELD_S };
        else if (e.a) e.a.spell = { kind: 'held', until: now + HELD_S };
        g.say(`${c.p.given} speaks a word, and ${them} ${e.r ? 'stands' : 'stops'} as if nailed to the ground.`);
      } else g.say(`${c.p.given} speaks a word at ${them}, who shakes it off.`);
      return true;
    }
    g.effect({ kind: 'shot', from: [r.x, r.y], to: [e.x, e.y], ms: Math.max(120, d * 30) });
    if (g.dice.random() < 0.62 + skill / 250) {
      s.threats.hit(e.id, r.p.id);
      if (e.r) e.r.harmedBy = r.p.id;
      s.mishaps.land(e.id, r.p.id, { name: 'dart of fire', kind: 'burn', sev: 4 + skill / 14 }, `${cap(c.p.given)}'s dart of fire flies true`);
    } else g.say(`${c.p.given}'s dart of fire goes past ${them}, and dies in the air.`, undefined, 'miss');
    return true;
  }
}
