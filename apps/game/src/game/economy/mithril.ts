/**
 * Mithril from the dwarves (docs/design/crafting.md, The metals, as completed): the one way to buy
 * it. A dwarven smith, or a merchant of the dwarves' halls, met at work may keep a little (one in four of them, always the same ones), and
 * shows it only to one they count a close friend, or a good friend whose name stands well in their
 * town; to anyone else, a hint that something is kept back. What they part with, a billet now and
 * then and seldom a finished piece, is dear: half again over its worth.
 *
 * **The elves** (from play, 17 December 2026) treasure it too: an elven smith, jeweller, silversmith
 * or merchant may keep a little (one in five), on the same terms of trust; they part with finished
 * pieces, jewellery and fine blades above all, more often than a dwarf and seldom with a bare billet.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { makeItem, type Item } from '../../actors/items/item';
import type { Resident } from '../../world/population';
import type { PlaySession } from '../session';

/** One dwarven smith in so many keeps mithril. */
const KEEPERS = 4;
/** The smith's regard that opens the chest: a close friend's; or a good friend's, with the town's standing besides. */
export const MITHRIL_FRIEND = 60, MITHRIL_GOOD = 40, MITHRIL_TOWN = 40;
/** What they ask over its worth. */
export const MITHRIL_DEAR = 1.5;
/** The pieces a dwarven smith may have finished in mithril. */
const PIECES = ['ring', 'dagger', 'mail_coif', 'helm', 'chain_shirt', 'sword', 'axe'];
/** One elven keeper in so many keeps mithril, and the pieces they part with (jewellery and fine blades). */
const ELF_KEEPERS = 5;
const ELF_PIECES = ['ring', 'circlet', 'necklace', 'bracelet', 'brooch', 'dagger', 'sword', 'chain_shirt'];

/** Whether a person is a smith of the dwarves (a smith, armourer, weaponsmith or founder), or a merchant of their halls (game/economy/hall-trade.ts). */
export function dwarvenSmith(r: Resident | undefined): boolean {
  const t = r?.p.trade.toLowerCase() ?? '';
  return !!r && r.p.look?.kind === 'dwarf' && ((/smith|armourer|founder/.test(t) && !/goldsmith|silversmith/.test(t)) || /ironmonger|gem merchant|hall trader/.test(t));
}

/** Whether a person is an elven craftsman or merchant who might keep mithril (a smith, jeweller, silversmith, goldsmith, merchant or trader). */
export function elvenKeeper(r: Resident | undefined): boolean {
  return !!r && r.p.look?.kind === 'elf' && /smith|jeweller|merchant|trader|armourer/.test(r.p.trade.toLowerCase());
}

/** Whether a dwarven smith, or an elven craftsman, keeps mithril at all (the same ones always). */
export function keepsMithril(r: Resident | undefined): boolean {
  if (dwarvenSmith(r)) return hashString(`mithril|${r!.p.id}`) % KEEPERS === 0;
  return elvenKeeper(r) && hashString(`mithril|${r!.p.id}`) % ELF_KEEPERS === 0;
}

/** Whether they would show it to the wanderer now. */
export function showsMithril(s: PlaySession, r: Resident): boolean {
  if (!keepsMithril(r)) return false;
  const regard = s.people.opinions.of(r.p.id, s.game.time);
  if (regard >= MITHRIL_FRIEND) return true;
  const town = s.justice.settlement();
  const standing = town ? s.factions.book.standing(`town:${town.id}`, s.game.time) : 0;
  return regard >= MITHRIL_GOOD && standing >= MITHRIL_TOWN;
}

/** What they part with today: a dwarf a billet (half the days), and seldom a finished piece; an elf a finished piece more often, and seldom a billet. */
export function mithrilWares(rnd: () => number, elf = false): { item: Item; left: number }[] {
  const out: { item: Item; left: number }[] = [];
  if (elf) {
    if (rnd() < 0.12) out.push({ item: makeItem('billet', { stuff: 'mithril' }), left: 1 });
    if (rnd() < 0.4) out.push({ item: makeItem(ELF_PIECES[Math.floor(rnd() * ELF_PIECES.length)], { stuff: 'mithril', quality: rnd() < 0.4 ? 'fine' : 'masterwork' }), left: 1 });
    return out;
  }
  if (rnd() < 0.5) out.push({ item: makeItem('billet', { stuff: 'mithril' }), left: 1 });
  if (rnd() < 0.15) out.push({ item: makeItem(PIECES[Math.floor(rnd() * PIECES.length)], { stuff: 'mithril', quality: rnd() < 0.5 ? 'fine' : 'masterwork' }), left: 1 });
  return out;
}

/** The hint to one not trusted with it. */
export function mithrilHint(r: Resident): string {
  if (elvenKeeper(r)) return `${r.p.given} wears a ring that shines like moonlight on water. Asked of it, ${r.p.female ? 'she' : 'he'} smiles and speaks of other things: the elves keep such things for friends.`;
  return `${r.p.given} glances once at an iron-bound chest under the bench, and says nothing of it. Some things a dwarf keeps for friends.`;
}
