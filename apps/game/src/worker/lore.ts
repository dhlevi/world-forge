/**
 * What the world's lore says of a realm, a faith or a land (docs/design/characters.md, Knowledge;
 * the atlas's realm, faith and region windows), for the character sheet's lore window
 * (screens/views/LoreView.vue). Each section has the knowledge it needs (0 to 100): the window
 * shows those the wanderer knows enough for, and names the rest as still to learn. Made here, in
 * the worker, which holds the world.
 */
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { worldLore } from '@worldforge/core/lore/current';
import { realmDetails, fmtPeople, listAnd } from '@worldforge/core/lore/realm';
import { cultureInfo } from '@worldforge/core/lore/culture';
import { blazon } from '@worldforge/core/heraldry/arms';
import { CULTURES, FAMILIES } from '@worldforge/core/names/cultures';
import { DOCTRINES, TENETS, type DoctrineGroup } from '@worldforge/core/lore/faiths';
import { faithMyths } from '@worldforge/core/lore/myths';
import { scriptureVerses } from '@worldforge/core/lore/scripture';
import { faithHeads } from '@worldforge/core/lore/faith-heads';
import { HABITAT_LABEL, regionAt } from '@worldforge/core/nature/habitat';
import { DANGER_WORD, bestiary } from '@worldforge/core/nature/bestiary';
import { floraOf } from '@worldforge/core/nature/flora';
import type { LocalPlant, LoreDoc, LoreKind, LoreSection } from './protocol';
import { an, cap } from '../util';

const yr = (y: number) => (y < 0 ? `${-y} before the reckoning` : `the year ${y}`);
const GROUP_LABEL: Record<DoctrineGroup, string> = { head: 'Head of faith', clergy: 'Clergy', conversion: 'Conversion', others: 'Other faiths', death: 'The dead', marriage: 'Marriage' };

/** The lore of a kind of knowledge (history, law, theology, nature) of a realm, faith or land, by its name. */
export function loreDoc(w: GeneratedWorld, kind: LoreKind, of: string, near?: { lon: number; lat: number }): LoreDoc | null {
  switch (kind) {
    case 'history':
    case 'law':
      return realmLore(w, kind, of);
    case 'theology':
      return faithLore(w, of);
    case 'nature':
      return natureLore(w, of, near);
  }
}

function realmLore(w: GeneratedWorld, kind: 'history' | 'law', of: string): LoreDoc | null {
  const units = w.politics.units;
  const u = units.find((x) => x.name === of && x.parent < 0) ?? units.find((x) => x.name === of);
  if (!u) return null;
  const ctx = worldLore(w);
  const d = realmDetails(ctx, u.id);
  const name = (id: number) => units[id]?.name ?? 'another realm';
  const out: LoreSection[] = [];
  if (kind === 'history') {
    out.push({ title: 'The realm', need: 0, paras: [d.overview, `It was founded in ${yr(d.founded)}; it is now ${yr(d.year)}, in ${d.era}.`] });
    out.push({ title: 'Its arms', need: 10, arms: d.top.arms, paras: [`The arms of ${d.top.name}: ${blazon(d.top.arms)}.`, ...(d.nativeName ? [`In its rulers' tongue it is ${d.nativeName}.`] : [])] });
    if (d.ruler) {
      const r = d.ruler;
      out.push({ title: 'Who rules', need: 15, paras: [`${r.styled} (${r.full}), ${r.title}, rules since ${yr(r.since)}${r.house ? `, of ${r.house.name}` : ''}; ${r.female ? 'she' : 'he'} is ${r.age}${r.traits.length ? `, and known as ${listAnd(r.traits.map((t) => t.toLowerCase()))}` : ''}.${r.spouse ? ` Married to ${r.spouse}.` : ''}${r.heir ? ` The heir is ${r.heir}.` : ''}`] });
    }
    if (d.reigns.length) out.push({ title: 'The line of rulers', need: 25, rows: d.reigns.slice(-12).reverse().map((g) => [g.styled, `${g.from}${g.to ? `–${g.to}` : ' on'}; ${g.how}${g.end ? `; ${g.end}` : ''}`]) });
    if (d.houses.length) out.push({ title: 'Ruling houses', need: 30, rows: d.houses.map((h) => [h.house.name, `${h.from}${h.to ? `–${h.to}` : ' on'}, ${h.how}`]) });
    if (d.chronicle.length) {
      // The chronicle: the latest first; more of it the more is known.
      out.push({ title: 'The chronicle', need: 35, chronicle: true, rows: [...d.chronicle].reverse().map((c) => [String(c.year), c.text]) });
    }
    const rel = (xs: { id: number; rel: { note: string } }[]) => xs.map((x) => `${name(x.id)}${x.rel.note ? ` (${x.rel.note})` : ''}`);
    const neighbours = [
      ...(d.allies.length ? [`Allies: ${listAnd(rel(d.allies))}.`] : []),
      ...(d.friends.length ? [`Friends: ${listAnd(rel(d.friends))}.`] : []),
      ...(d.rivals.length ? [`Rivals: ${listAnd(rel(d.rivals))}.`] : []),
      ...(d.truces.length ? [`At truce with ${listAnd(rel(d.truces))}.`] : []),
    ];
    if (neighbours.length) out.push({ title: 'Friends and foes', need: 40, paras: neighbours });
    const wars = [...d.wars, ...d.pastWars];
    if (wars.length) out.push({ title: 'Wars', need: 45, rows: wars.slice(0, 12).map((x) => [x.war.name, `${x.war.start}${x.war.end ? `–${x.war.end}` : ', still fought'}: ${x.war.cause}${x.outcome ? `; ${x.outcome}` : ''}`]) });
    if (d.claims.length || d.claimsOn.length) out.push({ title: 'Claims', need: 60, paras: [...d.claims.map((c) => c.text), ...d.claimsOn.map((c) => c.text)] });
    const p = d.people;
    out.push({ title: 'Its people', need: 20, paras: [`About ${fmtPeople(p.total)} people, in ${p.nCities} cities, ${p.nTowns} towns and ${p.nVillages} villages: ${listAnd(p.cultures.slice(0, 4).map((c) => `${c.name} (${Math.round(c.pct)} in 100)`))}.`, `Its land is ${listAnd(d.land.terrain.slice(0, 3).map((t) => t.name.toLowerCase()))}; ${d.land.climate}.`] });
    out.push({ title: 'Its wealth and arms', need: 50, paras: [`It sells ${listAnd(d.economy.exports.slice(0, 5))} and buys ${listAnd(d.economy.imports.slice(0, 5))}; its coin is the ${d.economy.coin}, and it is ${d.economy.word}.`, `It can raise about ${d.military.levy.toLocaleString('en')} in levies and keeps ${d.military.standing.toLocaleString('en')} under arms${d.military.ships ? `, with ${d.military.ships} ships` : ''}; ${d.military.style}.`] });
  } else {
    out.push({ title: 'Who makes the law', need: 0, paras: [`${cap(d.top.name)} is ${d.government.replace(/^(An?|The) /, (x) => x.toLowerCase()).replace(/\.$/, '')}.${d.ruler ? ` The law is the ${d.ruler.title}'s, ${d.ruler.styled}.` : ''}`] });
    if (d.vassals.length || d.members.length) out.push({ title: 'Lords and their lands', need: 20, paras: [`${d.members.length ? `It holds ${d.members.length} lordships under its crown` : 'It has no great vassals'}; each lord does justice in their own lands, and answers to the crown for the gravest crimes.`] });
    out.push({ title: 'The faith and the law', need: 30, paras: [`The realm keeps ${d.faith.faith.name} (${d.faith.sect.name}); it is ${d.faith.tolerance}.`] });
    if (d.claims.length || d.claimsOn.length) out.push({ title: 'Claims at law', need: 55, paras: [...d.claims.map((c) => c.text), ...d.claimsOn.map((c) => c.text)] });
  }
  return { kind, of, title: kind === 'history' ? `The history of ${d.top.name}` : `The law of ${d.top.name}`, culture: u.culture, sections: out };
}

function faithLore(w: GeneratedWorld, of: string): LoreDoc | null {
  const ctx = worldLore(w);
  const f = ctx.L.faiths.faiths.find((x) => x.name === of || x.name.replace(/^the /, '') === of.replace(/^the /, ''));
  if (!f) return null;
  const peoples = (f.cultures.length ? f.cultures : f.former).map((k) => CULTURES[k]?.name ?? '');
  const people = f.cultures.reduce((s, k) => s + cultureInfo(ctx, k).people, 0);
  const fam = FAMILIES[f.langFamily];
  const birth = f.missionary
    ? `${cap(f.name)} is ${an(f.kind)}, founded by the prophet ${f.prophet} in ${yr(f.founded)}.`
    : `${cap(f.name)} is the ancient ${f.kind} of the ${fam && fam.members.length > 1 ? `${fam.name} peoples` : peoples[0] ?? ''}, older than their memory; its holy words are in ${f.tongue}.`;
  const out: LoreSection[] = [];
  out.push({ title: 'The faith', need: 0, paras: [birth, f.cultures.length ? `It is kept by the ${listAnd(f.cultures.map((k) => CULTURES[k]?.name ?? ''))}, about ${fmtPeople(people)} souls. Its faithful call themselves ${f.adherents}; its priests are ${f.clergy}, its houses of worship ${f.temple}, its book ${f.scripture}, its sign ${f.symbol}.` : 'None of its peoples keep it now.', ...f.beliefs.slice(0, 2)] });
  if (f.deities.length) out.push({ title: 'The gods', need: 10, rows: f.deities.map((g) => [g.name, g.domain]) });
  out.push({ title: 'Doctrine', need: 15, rows: (Object.keys(f.doctrines) as DoctrineGroup[]).map((g) => [GROUP_LABEL[g], DOCTRINES[g]?.[f.doctrines[g]]?.text ?? f.doctrines[g]]) });
  out.push({ title: 'Tenets', need: 20, rows: f.tenets.map((t) => [TENETS[t]?.name ?? t, TENETS[t]?.text ?? '']) });
  const myths = faithMyths(f, peoples);
  out.push({ title: myths.creation.title, need: 25, paras: myths.creation.paragraphs });
  if (myths.gods.length) out.push({ title: 'Stories of the gods', need: 35, rows: myths.gods.map((g) => [g.name, g.story]) });
  out.push({ title: myths.afterlife.title, need: 30, paras: myths.afterlife.paragraphs });
  for (const [i, l] of myths.legends.entries()) out.push({ title: l.title, need: 40 + i * 8, paras: l.paragraphs });
  out.push({ title: myths.end.title, need: 55, paras: myths.end.paragraphs });
  const verses = scriptureVerses(f);
  if (verses.length) out.push({ title: `From ${f.scripture}`, need: 30, rows: verses.map((v) => [v.cite, `${v.en} (${v.about})`]) });
  if (f.holySites.length) out.push({ title: 'Holy places', need: 35, list: f.holySites.map((h) => h.name) });
  const heads = faithHeads(ctx, f);
  if (heads.heads.length) out.push({ title: `The line of its heads (${f.head.title})`, need: 50, rows: [...heads.heads].reverse().slice(0, 15).map((h) => [h.name, `${h.from}${h.to ? `–${h.to}` : ' on'}; ${h.how}`]) });
  if (f.sects.length > 1) out.push({ title: 'Sects', need: 45, rows: f.sects.map((s) => [s.name, `from ${s.originName}`]) });
  return { kind: 'theology', of, title: cap(f.name), sections: out };
}

function natureLore(w: GeneratedWorld, of: string, near?: { lon: number; lat: number }): LoreDoc | null {
  const f = w.labels.features.find((x) => x.properties.name === of || x.properties.en === of);
  const at = f ? (f.geometry.type === 'Point' ? f.geometry.coordinates : f.geometry.coordinates[Math.floor(f.geometry.coordinates.length / 2)]) : near ? [near.lon, near.lat] : null;
  if (!at) return null;
  const region = regionAt(w.raster, at[0], at[1]);
  const beasts = bestiary(w.raster.seed, region);
  const plants = floraOf(w.raster.seed, region);
  const out: LoreSection[] = [];
  out.push({ title: 'The land', need: 0, paras: [`${of} is ${listAnd(region.main.map((h) => HABITAT_LABEL[h]))}.`] });
  const line = (c: (typeof beasts)[number]) => [cap(c.name), `${c.text} ${cap(DANGER_WORD[c.danger] ?? '')}; seen ${c.seen}.${c.traits.length ? ` Marks: ${listAnd(c.traits)}.` : ''}`] as [string, string];
  const common = beasts.filter((c) => c.rarity === 'common'), uncommon = beasts.filter((c) => c.rarity === 'uncommon');
  const rare = beasts.filter((c) => c.rarity === 'rare'), legend = beasts.filter((c) => c.rarity === 'legendary');
  if (common.length) out.push({ title: 'Common beasts', need: 5, rows: common.map(line) });
  const pc = plants.filter((p) => p.rarity === 'common'), pu = plants.filter((p) => p.rarity !== 'common');
  if (pc.length) out.push({ title: 'Common plants', need: 15, rows: pc.map((p) => [cap(p.name), `${p.text}${p.season ? ` Gathered ${p.season}.` : ''}`]) });
  if (uncommon.length) out.push({ title: 'Less often seen', need: 25, rows: uncommon.map(line) });
  if (pu.length) out.push({ title: 'Rarer plants', need: 35, rows: pu.map((p) => [cap(p.name), `${p.text} It is ${p.found === 'rare' ? 'rarely found' : `found ${p.found}`}.`]) });
  if (rare.length) out.push({ title: 'Seldom seen', need: 45, rows: rare.map(line) });
  if (legend.length) out.push({ title: 'In the tales', need: 60, rows: legend.map(line) });
  return { kind: 'nature', of, title: `The nature of ${of}`, sections: out };
}

/** The plants of the region about a place (docs/design/alchemy.md, Stage A1): for gathering by Herbalism. */
export function localFlora(w: GeneratedWorld, lon: number, lat: number): LocalPlant[] {
  return floraOf(w.raster.seed, regionAt(w.raster, lon, lat)).map((p) => ({ name: p.name, found: p.found, kind: p.kind, ...(p.season ? { season: p.season } : {}) }));
}
