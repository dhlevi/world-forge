/**
 * A starting scenario put into play (docs/backlog.md, C1; actors/creation/scenarios.ts): where the
 * wanderer begins, what they carry, the state they are in, and their first aim, told in the log.
 * Applied once, when a new game begins (game/session.ts).
 *
 * - **Arriving:** as before: in the home town, as the life left them.
 * - **Robbed:** on the road out toward the nearest town (about 2.5 km out), purse empty, everything
 *   but their clothes gone, cut and bruised.
 * - **Lost:** some 6 km from town, off in a direction of its own; hungry and tired, with little food.
 * - **Shipwrecked** (a coastal home): in the town, soaked and chilled, with nothing but their clothes
 *   and a few coins.
 * - **Out hunting:** about 3 km out, with a hunting bow, arrows, snares, a knife and a waterskin.
 * - **A fisher:** in the town, with a rod, set lines and a fish spear.
 * - **A monster hunter:** in the town, with a silvered dagger and torches.
 * - **An explorer:** on the road out (about 4 km), with an old map, a rope and bread, and the country
 *   about known farther (the travel map shows 20 km about).
 * - **A deserter** (a soldier last): on the road out (about 8 km), with a spear, bread and water,
 *   wanted for desertion in the realm (game/law/desertion.ts).
 */
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { isCoin } from '../../actors/items/coin';
import { makeItem, type Item } from '../../actors/items/item';
import { isSmall } from '../../actors/items/fit';
import { Mood } from '../../actors/components';
import { Needs } from '../../actors/needs';
import { History } from '../../actors/components/history';
import { SCENARIO_BY_ID, type ScenarioId } from '../../actors/creation/scenarios';
import { offset } from '../quests/geo';
import { compassWord } from '../../util';
import type { PlaySession } from '../session';

/** What each scenario adds to the pack. */
const GEAR: Partial<Record<ScenarioId, [string, number][]>> = {
  huntsman: [['hunting_bow', 1], ['arrows', 20], ['snares', 3], ['knife', 1], ['waterskin', 1]],
  fisher: [['fishing_rod', 1], ['set_line', 2], ['fish_spear', 1]],
  hunter: [['silver_dagger', 1], ['torch', 2]],
  explorer: [['old_map', 1], ['rope', 1], ['bread', 3], ['waterskin', 1]],
  deserter: [['spear', 1], ['bread', 2], ['waterskin', 1]],
};

/** Whether a scenario takes everything but the clothes worn (and how much of the purse is left). */
const STRIPPED: Partial<Record<ScenarioId, number>> = { robbed: 0, shipwrecked: 0.1 };

/** Puts a new game's scenario into play; returns whether it moved the wanderer out of town. */
export async function applyScenario(s: PlaySession): Promise<boolean> {
  const a = s.player, g = s.game;
  const id = (a?.get(History)?.d.scenario ?? 'arrive') as ScenarioId;
  const sc = SCENARIO_BY_ID.get(id);
  // A people of the deep begins below, in their city; or, an exile, under the open sky by a way down (U7).
  const deepHome = /^deeptown(\d+)$/.exec(s.o.site.id);
  if (a && deepHome && id === 'exile') {
    const where = await s.deep.exileFrom(Number(deepHome[1]));
    a.get(Mood)?.add({ id: 'exiled', text: 'Exiled from home', value: -4, until: g.time + 5 * 86400 });
    g.say(where ? `You stand under the open sky by ${where}. ${s.o.site.name} lies far below; the light is hard on your eyes.` : `You stand under the open sky, far from ${s.o.site.name} below; the light is hard on your eyes.`);
    g.say('Your first aim: find your way among the surface folk, who will not trust you; or find your way home.');
    return true;
  }
  if (a && deepHome) {
    const inv = a.get(Inventory);
    for (const [def, n] of GEAR[id] ?? []) {
      const it: Item = makeItem(def, { qty: n, small: !!a && isSmall(a) });
      if (inv?.stow(it)) g.ground.put(g.px, g.py, [it]);
    }
    await s.deep.beginIn(Number(deepHome[1]));
    if (id === 'hunter') g.say(`You begin in ${s.o.site.name} with a silvered dagger and torches. Contracts on monsters are posted on the notice boards.`);
    return true;
  }
  if (!a || !sc || id === 'arrive') return false;
  const inv = a.get(Inventory), needs = a.get(Needs), h = a.get(Health), mood = a.get(Mood), now = g.time;
  const home = s.o.site.name;
  // What is lost: all but the clothes worn, and the purse (or most of it).
  const left = STRIPPED[id];
  if (inv && left !== undefined) {
    for (const it of [...inv.d.items]) if (it.loc?.at !== 'worn' && !isCoin(it)) inv.drop(it.uid);
    inv.lose(inv.money() - Math.floor(inv.money() * left));
  }
  for (const [def, n] of GEAR[id] ?? []) {
    const it: Item = makeItem(def, { qty: n, small: !!a && isSmall(a) });
    if (inv?.stow(it)) g.ground.put(g.px, g.py, [it]);
  }
  a.changed();
  // Where: out of town, by the road, or off in the country.
  const [lon, lat] = s.travel.party();
  const away = async (km: number, byRoad: boolean): Promise<{ where: string; back: string }> => {
    let at: { lon: number; lat: number } | null = null, toward = '';
    if (byRoad) {
      const c = await s.quests.prepare(s.quests.hereKey().key, lon, lat);
      const town = c?.towns[0];
      if (town) {
        const from: [number, number] = [Math.floor(g.px / 64), Math.floor(g.py / 64)];
        const r = await s.world.requestRoute(from, [town.lon, town.lat], {}).catch(() => null);
        const steps = r?.steps ?? [];
        const step = steps[Math.min(steps.length - 1, Math.round((km * 1000) / 96))];
        if (step) {
          const [slon, slat] = s.travel.chunkLL(step.cx, step.cy);
          at = { lon: slon, lat: slat };
          toward = town.name;
        }
      }
    }
    const bearing = hashBearing(s.o.gameId) % 360;
    at ??= offset({ lon, lat }, bearing, km * 1000);
    s.toLocalAt(at.lon, at.lat);
    const back = (bearing + 180) % 360;
    return { where: toward ? `on the road to ${toward}` : `out ${compassWord(bearing)} of ${home}`, back: compassWord(back) };
  };
  switch (id) {
    case 'robbed': {
      const { where } = await away(2.5, true);
      h?.hurt({ kind: 'cut', sev: 6, cause: 'robbers on the road', region: 'arms', now });
      h?.hurt({ kind: 'bruise', sev: 5, cause: 'robbers on the road', region: 'head', now });
      mood?.add({ id: 'robbed', text: 'Robbed of everything', value: -6, until: now + 3 * 86400 });
      g.say(`You come to by the way, ${where}, your head ringing. The robbers took everything but the clothes on your back. ${home} is behind you, an hour's walk.`);
      g.say('Your first aim: get back on your feet. Find work, or find the robbers.');
      return true;
    }
    case 'lost': {
      const dir = (await away(6, false)).back;
      if (needs) Object.assign(needs.d, { nourish: Math.min(needs.d.nourish, 35), stomachKcal: 0, fatigue: Math.max(needs.d.fatigue, 55) });
      if (inv) for (const it of [...inv.d.items]) if (/^(bread|cheese|ration|jerky|dried_meat|apples|sausage)$/.test(it.def) && it.qty > 1) it.qty = 1;
      g.say(`You are lost. ${home} lies somewhere to the ${dir}, a few hours' walk, if you can find the way.`);
      g.say('Your first aim: find your way back to town (the travel map, T, shows what you know of the country).');
      return true;
    }
    case 'shipwrecked': {
      if (needs) needs.d.heat = Math.min(needs.d.heat, -35);
      mood?.add({ id: 'soaked', text: 'Soaked to the bone', value: -3, until: now + 6 * 3600 });
      mood?.add({ id: 'wrecked', text: 'Lost everything at sea', value: -6, until: now + 4 * 86400 });
      g.say(`Your ship went down off the coast. Fisherfolk pulled you from the sea and set you down in ${home}, soaked and shaking, with nothing but what you wore.`);
      g.say('Your first aim: get warm, and find a way to make a living.');
      return false;
    }
    case 'huntsman': {
      await away(3, false);
      g.say(`You are out on the hunt, a morning's walk from ${home}, with your bow and snares.`);
      g.say('Your first aim: bring home game, and sell the meat and the hides in town.');
      return true;
    }
    case 'fisher':
      g.say(`You begin in ${home} with your rod and lines. Fresh fish sells at the inns and the market.`);
      return false;
    case 'hunter':
      g.say(`You begin in ${home} with a silvered dagger and torches. Contracts on monsters are posted on the notice boards.`);
      g.say('Your first aim: find a contract, and learn what the beast fears.');
      return false;
    case 'deserter': {
      // On the road, a day out of the camp run from (game/law/desertion.ts): wanted in the realm.
      const { where } = await away(8, true);
      mood?.add({ id: 'deserted', text: 'On the run from the army', value: -3, until: now + 5 * 86400 });
      s.desertion.begin();
      const realm = s.desertion.d?.realm.name ?? 'the realm';
      g.say(`You are ${where}, a day out of the camp you ran from. The army of ${realm} hangs deserters, or worse, and its towns will have your description.`);
      g.say(`Your first aim: clear your name (a pardon, or your term served), or get out of ${realm} for good. Keep away from its soldiers meanwhile.`);
      return true;
    }
    case 'explorer': {
      await away(4, true);
      g.discovery.reveal(g.px, g.py, 20000);
      g.say(`You are on the road out of ${home} with an old map, and the country about is better known to you (the travel map, T).`);
      return true;
    }
  }
  return false;
}

/** A bearing (degrees) of a game's own, the same each time. */
function hashBearing(id: string): number {
  let x = 2166136261;
  for (let i = 0; i < id.length; i++) x = Math.imul(x ^ id.charCodeAt(i), 16777619) >>> 0;
  return x;
}
