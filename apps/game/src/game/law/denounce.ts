/**
 * Denouncing witches and sorcerers (docs/design/justice.md, J10; from play, 21 December 2026;
 * decided with the user: the wanderer, and the folk too). In a settlement whose people forbid
 * witchcraft or sorcery (its magic: game/magic/magic.ts, `regard`), some go to the watch or the
 * witch-finders:
 *
 * - **The wanderer**, by those who saw them work it (an opinion "saw you work witchcraft") or know
 *   them here for a worker of magic (a mage's name of 15 or more): once a day a chance (more for
 *   more who know), the charge laid with the law (seen by the one who told; the rope where the faith
 *   is zealous), the wanderer told of the whispering, and the witch-finders (or mage-hunters) sent
 *   for: a company comes to the town while the wanderer is in it (game/events/slayers.ts).
 * - **The folk:** once a day a chance that one of the town is named: one of a wise woman's trades (a
 *   herbalist, a midwife, an astrologer), or now and then an innocent. The watch come to take them
 *   (game/law/folk-law.ts: the court, a fine and the cells, or the fire where the faith is zealous).
 *
 * Proposed numbers, to tune in play.
 */
import { PRACTICE } from '../../rules/teaching';
import { isWatch, callName } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import type { PlaySession } from '../session';
import { cap, chebXY } from '../../util';

/** A day's chance of the wanderer being named (and more for each who saw, up to the most). */
export const NAMED_BASE = 0.2, NAMED_PER = 0.1, NAMED_MOST = 0.7;
/** A day's chance one of the town is named; and that the one named is an innocent, not a wise woman's kind. */
export const FOLK_NAMED = 0.15, INNOCENT = 0.3;
/** The trades the folk suspect. */
const SUSPECT = /wise woman|herbalist|midwife|astrologer|hedge|healer|apothecary|fortune|charm/i;

export class Denounce {
  /** The last day each settlement was looked at. */
  private day = new Map<string, number>();

  constructor(private readonly s: PlaySession) {}

  /** The practices forbidden here ('witchcraft', 'sorcery'), from the place's stance on magic. */
  forbidden(): ('witchcraft' | 'sorcery')[] {
    const out: ('witchcraft' | 'sorcery')[] = [];
    for (const [school, stance] of Object.entries(this.s.settlementSite()?.magic ?? {})) {
      if (stance !== 'forbidden') continue;
      const w = PRACTICE[school];
      if ((w === 'witchcraft' || w === 'sorcery') && !out.includes(w)) out.push(w);
    }
    return out;
  }

  /** Each turn on the local map in a settlement: once a day, whether anyone is named. */
  tick(now: number): void {
    const s = this.s;
    if (s.state.mode !== 'local' || s.state.dead) return;
    const place = s.justice.settlement();
    if (!place) return;
    const day = Math.floor(now / 86400);
    if (this.day.get(place.id) === day) return;
    this.day.set(place.id, day);
    const kinds = this.forbidden();
    if (!kinds.length) return;
    this.wanderer(kinds, now);
    this.folk(kinds, now);
  }

  /** Those here who saw the wanderer work a forbidden practice, or know them for a mage, may name them. */
  wanderer(kinds: ('witchcraft' | 'sorcery')[], now: number): boolean {
    const s = this.s, g = s.game, place = s.justice.settlement()!, ops = s.people.opinions;
    const saw = kinds.flatMap((k) => [...s.people.all()].filter((r) => ops.recent(r.p.id, `saw you work ${k}`, now, 30 * 86400) !== 0).map((r) => ({ r, k })));
    const known = s.reputation.known('mage') >= 15;
    if (!saw.length && !known) return false;
    const kind = saw[0]?.k ?? kinds[0];
    if (s.law.charged(place.id, kind)) return false;
    const chance = Math.min(NAMED_MOST, NAMED_BASE + NAMED_PER * saw.length + (known ? 0.1 : 0));
    if (g.dice.random() >= chance) return false;
    s.law.crime(place, kind, 'the faith', 1, now, s.settlementSite()?.zealous ? 1 : undefined);
    g.say(`You notice folk whispering behind their hands as you pass, and a door shut in your face: someone has named you to the watch for ${kind}.`, undefined, 'hurt');
    // The witch-finders (or mage-hunters) sent for: a company comes to the town.
    void s.events.sendFor('slayers', 'town');
    return true;
  }

  /** One of the town named: a wise woman's kind, or now and then an innocent; the watch come to take them. */
  folk(kinds: ('witchcraft' | 'sorcery')[], now: number): Resident | null {
    const s = this.s, g = s.game;
    if (g.dice.random() >= FOLK_NAMED) return null;
    const folk = [...s.people.all()].filter((r) => r.present && !r.fight && !r.plight && !isWatch(r) && r.p.template !== 'bandit' && r.p.age >= 16 && !s.strife.spared(r.p.id));
    if (!folk.length) return null;
    const suspects = folk.filter((r) => SUSPECT.test(r.p.trade));
    const pool = suspects.length && g.dice.random() >= INNOCENT ? suspects : folk;
    const r = pool[Math.floor(g.dice.random() * pool.length)];
    const kind = kinds[0];
    s.folkLaw.crime(r.p.id, r.p.name, kind, 'the faith', 1, s.settlementSite()?.zealous ? 1 : undefined);
    // The watch near come for them; else the record waits for the watch to know them (game/law/folk-law.ts, `tick`).
    const w = [...s.people.all()].filter((x) => isWatch(x) && !x.fight && !x.plight && x.where !== 'asleep' && x.z === r.z).sort((a, b) => chebXY(a.x, a.y, r.x, r.y) - chebXY(b.x, b.y, r.x, r.y))[0];
    if (w && chebXY(w.x, w.y, r.x, r.y) <= 60) s.strife.start(w, 'arrest', r.p.id, now);
    if (g.isVisible(r.x, r.y) || (w && g.isVisible(w.x, w.y))) g.say(`"${kind === 'witchcraft' ? 'Witch' : 'Sorcerer'}!" someone cries, pointing at ${callName(r, s.people.opinions)}.${w ? ` ${cap(callName(w, s.people.opinions))} comes to take them.` : ''}`, undefined, 'hurt');
    else g.say(`Talk in the street: ${r.p.given} the ${r.p.trade} has been named to the watch for ${kind}.`);
    return r;
  }

  export(): Record<string, number> {
    return Object.fromEntries(this.day);
  }

  import(d: Record<string, number> | undefined): void {
    this.day = new Map(Object.entries(d ?? {}));
  }
}
