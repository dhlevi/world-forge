/**
 * The lore windows (screens/lore.ts; worker/lore.ts): what the world's lore says of a realm's
 * history and law, a faith, and a land's nature, in sections opened by knowledge; and the language
 * window's parts (core lang/describe.ts) for every people with a language.
 * npx tsx apps/game/scripts/lore-test.ts (exits non-zero on a failure).
 */
import { generateWorld } from '@worldforge/core/gen/world';
import { CULTURES } from '@worldforge/core/names/cultures';
import { worldLore } from '@worldforge/core/lore/current';
import { grammarNotes, numberTable, pronounTable, spellingNotes } from '@worldforge/core/lang/describe';
import { translateText } from '@worldforge/core/lang/translate';
import { scriptOf, textSvg } from '@worldforge/core/lang/script';
import { loreDoc } from '../src/worker/lore';
import { cultureOf, tonguesNear } from '../src/worker/catalogue';
import { languageLesson, languagesTaughtAt } from '../src/actors/learning';
import { Skills } from '../src/actors/components';
import '../src/actors/cast';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 256 } as never, () => {});
const realm = w.politics.units.filter((u) => u.parent < 0).sort((a, b) => b.people - a.people)[0];
const words = (d: ReturnType<typeof loreDoc>) => (d?.sections ?? []).flatMap((s) => [s.title, ...(s.paras ?? []), ...(s.rows ?? []).flat(), ...(s.list ?? [])]);
const unfilled = (d: ReturnType<typeof loreDoc>) => words(d).filter((t) => /undefined|NaN|\[object|\{/.test(t));

const hist = loreDoc(w, 'history', realm.name);
ok(!!hist && hist.sections.length >= 6 && hist.sections.some((s) => s.need === 0) && hist.sections.some((s) => s.need >= 40), `the history of ${realm.name}: ${hist?.sections.map((s) => `${s.title} (${s.need})`).join(', ')}`);
ok(!!hist?.sections.find((s) => s.chronicle)?.rows?.length, 'with its chronicle, the latest first');
ok(unfilled(hist).length === 0, `in plain words${unfilled(hist).length ? `: ${unfilled(hist).slice(0, 2).join(' | ')}` : ''}`);
const law = loreDoc(w, 'law', realm.name);
ok(!!law && law.culture === realm.culture && law.sections.length >= 2 && unfilled(law).length === 0, `its law: ${law?.sections.map((s) => s.title).join(', ')}`);

const faith = worldLore(w).L.faiths.faiths.find((f) => f.cultures.length)!;
const fd = loreDoc(w, 'theology', faith.name);
ok(!!fd && fd.sections.length >= 8 && fd.sections.some((s) => /gods/i.test(s.title)) && unfilled(fd).length === 0, `${faith.name}: ${fd?.sections.map((s) => `${s.title} (${s.need})`).join(', ')}`);

const region = w.labels.features.find((f) => f.geometry.type === 'Point' && /range|forest|plain|hills|mountains|wood|marsh/i.test(String(f.properties.kind)))!;
const nd = loreDoc(w, 'nature', region.properties.name);
ok(!!nd && nd.sections.length >= 3 && nd.sections.some((s) => /beasts/i.test(s.title)) && unfilled(nd).length === 0, `the nature of ${region.properties.name}: ${nd?.sections.map((s) => `${s.title} (${s.need})`).join(', ')}`);
ok(!!loreDoc(w, 'nature', 'Nowhere at all', { lon: realm.lon ?? 0, lat: realm.lat ?? 0 }), 'a land not found by name is told of where the wanderer is');
ok(loreDoc(w, 'history', 'No Such Realm') === null && loreDoc(w, 'theology', 'no such faith') === null, 'nothing is made up for what the world does not have');

// The language window's parts, for every people with a language.
let langs = 0, bad = 0;
for (const c of CULTURES) {
  const L = c.language;
  if (!L) continue;
  langs++;
  try {
    const parts = [grammarNotes(L).length, numberTable(L).length, pronounTable(L).length];
    spellingNotes(L);
    const t = translateText(L, 'The old king rules the great city.');
    const svg = textSvg(scriptOf(L), t.map((x) => x.form).join(' '), { size: 30, maxWidth: 520 });
    if (parts.some((n) => n === 0) || !t.length || !svg.startsWith('<svg')) {
      bad++;
      console.log(`  ${c.name}: ${parts.join(',')} ${t.length} ${svg.slice(0, 10)}`);
    }
  } catch {
    bad++;
  }
}
ok(langs > 5 && bad === 0, `every language can be shown and translated into (${langs} languages${bad ? `, ${bad} not` : ''})`);

// Language lessons (actors/learning.ts): the town's letters, and in a city the tongues about.
{
  const city = w.settlements.find((x) => x.tier === 'city')!;
  const own = cultureOf(w, city);
  const tongues = tonguesNear(w, city, own);
  ok(tongues.length >= 1 && !tongues.includes(own!) && tongues.every((c) => !!CULTURES[c]?.language), `the tongues heard in ${city.name}: ${tongues.map((c) => CULTURES[c].name).join(', ')}`);
  const uni = languagesTaughtAt('university', undefined, 'city', own, tongues);
  ok(uni.some((c) => c.culture === own && c.mode === 'read') && uni.some((c) => c.culture === tongues[0] && c.mode === 'speak') && uni.some((c) => c.culture === tongues[0] && c.mode === 'read'), 'a city\'s university teaches its own letters, and the tongues about spoken and written');
  ok(languagesTaughtAt('dock', undefined, 'city', own, tongues).every((c) => c.mode === 'speak') && languagesTaughtAt('temple', undefined, 'town', own, tongues).length === 1 && languagesTaughtAt('inn', undefined, 'town', own, tongues).length === 0, 'the docks teach sailors\' tongues; a town\'s temple only its own letters');
  const sk = new Skills(Skills.empty());
  const t = tongues[0], name = CULTURES[t].name;
  let n = 0;
  while (languageLesson(sk, { culture: t, mode: 'speak' }, name, 50).gained > 0 && n < 200) n++;
  ok(Math.abs(sk.d.languages[String(t)].speak - 50) < 0.1 && n > 20 && n < 120, `speaking ${name} from nothing to the teacher's limit, 50, in ${n} hours of lessons`);
  const sk2 = new Skills(Skills.empty());
  for (let i = 0; i < 200; i++) languageLesson(sk2, { culture: t, mode: 'read' }, name, 50);
  ok(Math.abs(sk2.d.languages[String(t)].read - 25) < 0.1 && !!languageLesson(sk2, { culture: t, mode: 'read' }, name, 50).why, 'reading it runs no more than 25 past speaking it');
}

console.log(failures ? `\n${failures} failed` : '\nall ok');
process.exit(failures ? 1 : 0);
