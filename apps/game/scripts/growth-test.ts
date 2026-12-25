/**
 * Traits that grow with use (docs/design/characters.md; actors/data/growth.ts, game/wanderer/growth.ts): labour, the road and practice raise them, by age,
 * and only of one who eats; disuse lets them go, and hunger faster; told, shown and saved; none of it for one who does nothing.
 */
import { Skills } from '../src/actors/components/index';
import { Traits } from '../src/actors/components/traits';
import { Needs } from '../src/actors/needs';
import { checkSave } from '../src/game/migrate';
import { growthTick } from '../src/game/wanderer/growth';
import type { PlaySession } from '../src/game/session';
import { dayGrown, mostGrown } from '../src/actors/data/growth';
import { finish, flatSession, FX, FY, logText, ok } from './harness';

const DAY = 86400;
ok(mostGrown(20, 10) === 2 && mostGrown(45, 10) === 1 && mostGrown(70, 10) === 0.5 && mostGrown(20, 16) < 1.5 && mostGrown(20, 16) > 0.5, 'less to be gained with the years, and by one with much already');
ok(dayGrown(0, 1, 2, { fed: true, wasting: false, body: true }) > 0 && dayGrown(0, 1, 2, { fed: false, wasting: false, body: true }) === 0 && dayGrown(0, 1, 2, { fed: false, wasting: true, body: true }) < 0 && dayGrown(1, 0, 2, { fed: true, wasting: false, body: true }) < 1, 'raised by use and food, lost by hunger and idleness');

const days = (s: PlaySession, n: number, act: 'work' | 'travel' | 'rest', h: number, load = 1, nourish = 100) => {
  for (let i = 0; i < n; i++) {
    s.player!.get(Needs)!.d.nourish = nourish;
    s.game.time += DAY;
    growthTick(s, h * 3600, act, load);
  }
};
const s = await flatSession({ at: [FX, FY] }), t = s.player!.get(Traits)!;
const s0 = t.get('strength'), c0 = t.get('constitution'), i0 = t.get('intelligence');
days(s, 1, 'rest', 1);
ok(t.get('strength') === s0 && t.grown('strength') === 0, 'nothing for nothing');
days(s, 7, 'work', 8);
const week = t.grown('strength');
ok(week > 0.05 && week < 0.4, `a week of labour: +${week.toFixed(2)} strength`);
days(s, 90, 'work', 8);
const season = t.grown('strength');
ok(season > 0.4 && season < 2 && t.grown('constitution') > 0.3 && t.get('strength') === s0 + season && t.get('intelligence') === i0, `a season of it: +${season.toFixed(2)} strength, +${t.grown('constitution').toFixed(2)} constitution, and the mind as it was`);
ok(/stronger than you were/.test(logText(s)), 'and it is felt');
const sk = s.player!.get(Skills)!, a0 = t.grown('intelligence');
for (let d = 0; d < 60; d++) {
  for (let k = 0; k < 4; k++) sk.practise('alchemy', 1, s.game.time);
  days(s, 1, 'rest', 1);
}
ok(t.grown('intelligence') > a0 + 0.3, `two months at the books: +${t.grown('intelligence').toFixed(2)} intelligence`);
ok(t.grown('strength') < season && t.grown('strength') > season * 0.5, `and the strength of the season going from idle hands: +${t.grown('strength').toFixed(2)}`);
days(s, 60, 'work', 8, 1, 5);
ok(t.grown('strength') < 0 && t.get('strength') < s0, `two months of starving: ${t.grown('strength').toFixed(2)}`);
t.boost.strength = 2;
ok(Math.abs(t.get('strength') - (s0 + t.grown('strength') + 2)) < 1e-9, 'what magic lends is over and above');
t.boost.strength = 0;
const save = JSON.parse(JSON.stringify(s.snapshot()));
checkSave(save);
const b = await flatSession({ at: [FX, FY], save: save as never, settle: null });
ok(b.player!.get(Traits)!.get('strength') === t.get('strength') && b.player!.get(Traits)!.get('constitution') === t.get('constitution') && c0 > 0, 'kept in a save');
// As the game goes: an hour's work told by the session itself.
const before = (b.player!.get(Traits) as unknown as { d: { use?: { by: { strength?: number } } } }).d.use?.by.strength ?? 0;
b.game.activity = 'work';
b.advance(3600);
const after = (b.player!.get(Traits) as unknown as { d: { use?: { by: { strength?: number } } } }).d.use?.by.strength ?? 0;
ok(after > before, 'and told as the hours go by');
b.dispose();
s.dispose();
finish('growth');
