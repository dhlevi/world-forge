/**
 * Arms drawn and put away (from play, 15 December 2026): Shift+D draws the wanderer's best weapon,
 * or puts away what is drawn; one set upon draws at once (as a strike would). In a settlement, a
 * blade carried bare is a threat: those who see it think the worse of the wanderer (once an hour
 * each); one of the watch tells them to put it away, and, ignored a minute and more, the town
 * thinks the worse of them too and the watch say so again, sharper. Tools in hand (a pick, a
 * hatchet at work) are not weapons drawn: only a thing whose kind is a weapon, held to fight.
 *
 * Proposed numbers, to tune in play.
 */
import { defOf, itemName, type Item } from '../../actors/items/item';
import { Inventory } from '../../actors/items/inventory';
import { readyWeapon } from '../../rules/combat';
import { callName, isWatch } from '../../world/folk-fight';
import type { PlaySession } from '../session';
import { cap, cheb } from '../../util';

/** Within this many tiles, and in sight, folk notice a blade drawn. */
const NOTICE = 8;
/** What one who sees it thinks of it, once an hour each; and the town, ignoring the watch. */
const SEEN_REGARD = -3, IGNORED_TOWN = -4;
/** Seconds the watch give to put it away before they speak again, sharper. */
const WATCH_GRACE = 60;

/** Whether a thing held is a weapon drawn (not a shield, a tool or a torch). */
export function isDrawn(it: Item): boolean {
  const d = defOf(it);
  return it.loc?.at === 'hand' && d.kind === 'weapon' && !!d.melee && !d.melee.block;
}

export class ArmsDrawn {
  /** People who have taken note of the blade, by id: when. */
  private noted = new Map<string, number>();
  /** When the watch last told the wanderer to put it away (-1: not since it was drawn). */
  private warnedAt = -1;

  constructor(private readonly s: PlaySession) {}

  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }

  /** The weapons drawn now. */
  drawn(): Item[] {
    return this.inv?.d.items.filter(isDrawn) ?? [];
  }

  /** Shift+D: puts away what is drawn, or draws the best weapon carried. */
  toggle(): void {
    const g = this.s.game, inv = this.inv;
    if (!inv || this.s.shapes.form()) return void g.say('You have no weapon to draw in this form.');
    const out = this.drawn();
    if (out.length) {
      for (const it of out) {
        if (inv.stow(it)) return void g.say(`You have nowhere to put your ${itemName(it)}.`);
      }
      g.time += 2;
      g.say(`You put away your ${out.map((i) => itemName(i)).join(' and ')}.`);
      this.warnedAt = -1;
    } else {
      const r = readyWeapon(inv);
      if (!r) return void g.say('You have no weapon to draw.');
      g.time += r.seconds;
      g.say(r.text);
    }
    this.s.player?.changed();
    this.s.advance(0);
  }

  /** Set upon: the best weapon drawn at once, if none is in hand (and not in a beast's form). */
  onAttacked(): void {
    const g = this.s.game, inv = this.inv;
    if (!inv || this.s.shapes.form() || this.drawn().length || this.s.state.bound) return;
    const r = readyWeapon(inv);
    if (!r) return;
    g.time += r.seconds;
    g.say(r.text);
    this.s.player?.changed();
  }

  /** Each turn on the local map, in a settlement: those about take note of a blade drawn; the watch speak up. */
  run(): void {
    const g = this.s.game;
    if (this.s.state.mode !== 'local' || !g.hud.settlement) return;
    const out = this.drawn();
    if (!out.length) {
      this.warnedAt = -1;
      return;
    }
    // In a fight, or the arena's sand, a blade is expected.
    if ([...this.s.people.all()].some((r) => r.fight?.foe === 'player')) return;
    const what = itemName(out[0]);
    const seen = [...this.s.people.all()].filter((r) => r.present && !r.fight && !r.plight && r.where !== 'asleep' && r.z === g.z && cheb(r, g.px, g.py) <= NOTICE && g.isVisible(r.x, r.y));
    // Each who sees it thinks the worse, once an hour; now and then one steps out of the way.
    for (const r of seen) {
      if (g.time - (this.noted.get(r.p.id) ?? -1e9) < 3600) continue;
      this.noted.set(r.p.id, g.time);
      this.s.people.opinions.add(r.p.id, r.p.name, `walked about with ${/^[aeiou]/.test(what) ? 'an' : 'a'} ${what} drawn`, SEEN_REGARD, g.time, 3, false);
      if (!isWatch(r) && this.noted.size % 3 === 1) g.say(`${cap(callName(r, this.s.people.opinions))} eyes your ${what} and steps out of your way.`);
    }
    // The watch: told to put it away; ignored a minute and more, told again, and the town thinks the worse.
    const w = seen.find((r) => isWatch(r));
    if (w) {
      const name = cap(callName(w, this.s.people.opinions));
      if (this.warnedAt < 0) {
        this.warnedAt = g.time;
        g.say(this.s.people.voice(w, `Put that ${what} away. No blades bare in the streets.`, name));
      } else if (g.time - this.warnedAt >= WATCH_GRACE) {
        this.warnedAt = g.time;
        const place = this.s.justice.settlement();
        if (place) this.s.law.deed(place, 'went armed in the streets against the watch\'s word', IGNORED_TOWN, g.time);
        g.say(this.s.people.voice(w, 'I told you once. Sheathe it, or we will sheathe it for you.', name));
      }
    }
    if (this.noted.size > 400) this.noted.clear();
  }
}
