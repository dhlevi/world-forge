/** The words of building on a homestead: materials, tools and skills (game/home/homestead.ts, game/home/home-pieces.ts). */
import { itemDef } from '../../actors/items/defs';
import { altsOf } from '../../rules/homestead';
import { cap } from '../../util';

/** "a log cabin", "an adze". */
export const an = (s: string): string => `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s}`;

/** A material by its key, for so many: "logs", "bundles of reeds or bundles of dry grass". */
export function materialName(key: string, n: number): string {
  return altsOf(key).map((id) => {
    const d = itemDef(id);
    return n === 1 ? d.name : d.plural ?? `${d.name}s`;
  }).join(' or ');
}

/** "12 logs, 6 poles". */
export const needWords = (needs: Record<string, number>): string => Object.entries(needs).map(([key, n]) => `${n} ${materialName(key, n)}`).join(', ');

/** "an axe or a hatchet". */
export const toolWords = (tools: [string, number][]): string => tools.map(([id]) => an(itemDef(id).name)).join(' or ');

export const skillWord = (skill: string): string => cap(skill);
