/**
 * News over the sea (docs/design/water.md, W5): what the ships bring into a port from the ports on
 * its lanes (worker/markets.ts), in days, not the weeks news takes by road: sickness there and a
 * quarantine; a war of its realm, or a dearth; the stranger wanted there (once a ship has had time
 * to bring the word: the lane's days after the crime); and what sells well there. Told in a port's
 * talk (game/town/talking.ts) and pinned on its boards (game/town/gossip.ts).
 */
import { ILLNESS_BY_ID } from '../../actors/illness';
import { GOODS } from '../../actors/data/goods';
import { CRIME_WORDS } from '../../world/law';
import type { PlaySession } from '../session';

/** The news the ships bring into a port, a line each (none for a town not a port). */
export function seaNews(s: PlaySession, siteId: string | null | undefined): string[] {
  if (!siteId || !s.voyages.isPort(siteId)) return [];
  const mk = s.markets, here = mk.at(siteId), out: string[] = [];
  if (!here) return [];
  for (const p of s.voyages.passages(siteId)) {
    const n = mk.at(p.to);
    if (!n) continue;
    const from = `the ships from ${n.name}`;
    // Sickness there, and its quarantine.
    if (s.epidemics.isShut(n.id)) out.push(`${n.name} is shut against a sickness: no ship puts in there, and the harbour master turns away any that comes from it.`);
    else {
      const ill = s.epidemics.outbreaksIn(n.id)[0], name = ill ? ILLNESS_BY_ID.get(ill)?.name : undefined;
      if (ill === 'plague') out.push(`The plague is in ${n.name}, ${from} say. The harbour master looks hard at every ship that comes in from there.`);
      else if (name) out.push(`There is ${name} going about ${n.name}, by what ${from} say.`);
    }
    // Its realm's war, or a dearth.
    const r = n.realm, realm = r >= 0 ? s.realms.realm(r) : undefined;
    if (realm && r !== here.realm && s.realms.atWar(r)) {
      const foe = s.realms.realm(s.realms.enemies(r)[0] ?? -1);
      out.push(`${realm.name} is at war${foe ? ` with ${foe.name}` : ''}, ${from} say: they have seen the levies drilling on the quays at ${n.name}.`);
    }
    if (realm && s.realms.harvest(r) < 0.65) out.push(`The harvest failed about ${n.name}: grain fetches a famine's price there, and every master who can is loading it.`);
    // The stranger wanted there, once a ship has had time to bring the word of it.
    const crimes = s.law.unserved(n.id).filter((c) => c.at + p.hours * 3600 <= s.game.time);
    if (s.law.wanted(n.id) && crimes.length) out.push(`Sailors in from ${n.name} talk of a stranger wanted there for ${[...new Set(crimes.map((c) => CRIME_WORDS[c.kind]))].join(' and ')}.`);
    // What sells well there.
    let best = -1, ratio = 1.3;
    for (let k = 0; k < GOODS.length; k++) {
      const a = mk.silverFactor(here, k), b = mk.silverFactor(n, k);
      if (a > 0 && b > 0 && b / a > ratio) {
        ratio = b / a;
        best = k;
      }
    }
    if (best >= 0) out.push(`${GOODS[best].name.charAt(0).toUpperCase()}${GOODS[best].name.slice(1)} fetches a good price in ${n.name}, they say on the quays: a ship could do well to carry it there.`);
  }
  return out;
}
