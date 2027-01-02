/**
 * Words: a thing with its article, a realm as it is spoken of, and that no people's list of given
 * names has a famous person of history in it (the woodland and jungle peoples' once did).
 * npx tsx apps/game/scripts/words-test.ts (exits non-zero on a failure).
 */
import { CULTURES } from '@worldforge/core/names/cultures';
import { givenName } from '@worldforge/core/lore/names';
import { mulberry32 } from '@worldforge/core/gen/rng';
import { an, spoken } from '../src/util';
import { finish, ok } from './harness';

console.log('articles');
for (const [w, said] of [['axe', 'an axe'], ['otter', 'an otter'], ['iron hold', 'an iron hold'], ['sword', 'a sword'], ['unicorn', 'a unicorn'], ['uninvited guest', 'an uninvited guest'], ['ewe', 'a ewe'], ['usurper', 'a usurper'], ['urn', 'an urn'], ['hour', 'an hour'], ['heir', 'an heir'], ['hound', 'a hound'], ['one-eyed man', 'a one-eyed man'], ['onion', 'an onion']]) ok(an(w) === said, `${said} (${an(w)})`);

console.log('realms');
for (const [n, said] of [['Kingdom of Ash', 'the Kingdom of Ash'], ['the Free Commons of Holt', 'the Free Commons of Holt'], ['The Grey Horde', 'The Grey Horde'], ['Ruchsolek Raj', 'Ruchsolek Raj']]) ok(spoken(n) === said, `${said} (${spoken(n)})`);

console.log('names');
const FAMOUS = new Set(['Geronimo', 'Pontiac', 'Chief Joseph', 'Sitting Bull', 'Red Cloud', 'Crazy Horse', 'Tecumseh', 'Sacagawea', 'Pocahontas', 'Moctezuma', 'Nezahualcoyotl', 'Itzcoatl', 'Cuitlahuac', 'Ahuitzotl', 'Pakal', 'Bird Jaguar', 'Shield Jaguar', 'Lady Six Sky', 'Tlaloc', 'Coatlicue']);
const found: string[] = [];
CULTURES.forEach((c, ci) => {
  const r = mulberry32(ci + 1);
  for (let i = 0; i < 1500; i++) {
    const n = givenName(ci, i % 2 === 0, r);
    if (FAMOUS.has(n)) found.push(`${n} (${c.id})`);
  }
});
ok(!found.length, `nobody is given a famous person's name: ${[...new Set(found)].join(', ') || 'none'}`);
finish('words');
