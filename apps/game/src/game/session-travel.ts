/**
 * The road as the session plays it (docs/design/navigation.md): each step on the travel map (the
 * skill it takes, robbers and events by the way, the hunt, a curse's maze), how far the party sees,
 * a deep river crossed, and arriving at a place (a town shut by sickness, the welcome of one from
 * the deep, the city view opened). Wired once when the session is made; kept apart from it.
 */
import { background } from '../app/errors';
import { crossRiver } from '../rules/crossing';
import { Magic } from '../actors/components';
import { isBlizzard } from './weather/storms';
import type { PlaySession, SessionHost, SessionWorld } from './session';

export function wireTravel(s: PlaySession, world: SessionWorld, host: SessionHost): void {
  const game = s.game;
  const travel = s.travel;
  travel.requestSite = world.site;
  // At sea, the map can be looked at, and the way ashore planned, but not walked.
  travel.overRivers = () => (s.shapes.flies() || !!s.player?.get(Magic)?.has('levitate', s.game.time) ? 'fly' : s.shapes.swims() ? 'swim' : null);
  travel.sails = () => !!s.voyages.v?.own;
  travel.heldBy = () => (s.voyages.active ? (s.voyages.v?.kind === 'caravan' ? 'You are with a caravan: the way can be planned, but not walked until it comes in.' : 'You are at sea: the way can be planned, but not walked until the ship comes in.') : s.heldWhy());
  travel.onStep = (st) => {
    // (In the saddle, it is the mount that goes: game/travel/riding.ts.)
    const extra = s.riding.on ? s.riding.travelStep(st) : s.practice.travelStep(st, s.invSlow());
    s.justice.roadside(st);
    s.events.roadside(st);
    s.traces.passed();
    const tracking = s.hunt.onTravelStep(st);
    s.ferries.travelStep(st);
    // At the slowest one's pace (game/party/party-keep.ts).
    return extra + s.company.keep.slow(st.min) + s.warband.step(st.min) + tracking + s.curses.travelStep(st) + s.storms.lostWay(st) + s.hazards.travelStep(st) + s.survey.step(st);
  };
  // The lines about a besieged town (game/war/sieges.ts): gone round, or come up to and left for the ground.
  travel.stopped = (lon, lat) => s.sieges.bars(lon, lat);
  travel.avoid = () => s.sieges.areas();
  travel.onStopped = () => s.toLocal();
  travel.sightFactor = () => {
    const sky = s.skyNow, w = sky.w;
    return Math.max(0.1, Math.min(1, 0.15 + sky.light)) * (1 - w.fog * 0.7) * (isBlizzard(w) ? 0.2 : w.rainMm > 3 ? 0.5 : w.kind.includes('snow') ? 0.6 : 1);
  };
  // Arriving at a town or city opens its city view; a village opens straight onto the local map.
  // A deep river on the way: swum or rafted (rules/crossing.ts).
  travel.onCross = (by, st) => {
    const a = s.player;
    if (!a) return { ok: false, seconds: 0, text: '' };
    game.activity = by === 'swim' ? 'swim' : 'work';
    return crossRiver(a, by, { now: game.time, load: s.invSlow(), biome: st.biome, airC: s.skyNow.w.tempC, random: () => game.dice.random() });
  };
  const arrive = (site: Parameters<typeof travel.onArrive>[0]): void => {
    // A town shut by a quarantine (game/sickness/epidemics.ts): its gates barred; the party waits outside them.
    if (site && s.epidemics.isShut(site.id)) {
      game.say(`The gates of ${site.name} are shut against the sickness within. The watch on the wall call down to you to keep away: no one comes in until it has passed.`);
      s.toLocal();
      return;
    }
    // A town fallen to what lies on the world (game/story/cataclysm.ts): walked into, and what is there is seen on foot.
    if (site && s.cataclysm.fallen(site.id)) {
      s.toLocal();
      return;
    }
    // One of the deep at a surface town (U7): feared peoples are turned away at some gates; all are watched.
    const sw = s.politics.surfaceWelcome();
    if (site && sw && (site.tier === 'town' || site.tier === 'city' || site.tier === 'village')) {
      if (sw.feared && site.tier !== 'village' && s.politics.shutTo(site.id)) {
        game.say(`The gate watch of ${site.name} lower their spears at the sight of you: none of your kind comes in. You are left outside the walls (on foot, you might yet find a way in unseen).`);
        s.toLocal();
        return;
      }
      game.say(sw.feared ? `Folk in ${site.name} stare, and mothers pull their children away; the watch keeps an eye on you, and traders ask a stranger's price.` : `Folk in ${site.name} eye you warily, and traders ask a little more of one from below.`);
    }
    // In a town or city, by its gate or anywhere within it, the city view opens (docs/backlog.md, I1),
    // the party where it stands, not moved to a gate (from play, 15 December 2026).
    if (site && (site.tier === 'town' || site.tier === 'city')) {
      const [lon, lat] = s.party();
      background(host.openCity(site.id, { lon, lat }, true), 'the game');
    } else if (!site && game.hud.town) background(host.openCity(game.hud.town.id, undefined, true), 'the game');
    else if (site) s.toLocal();
  };
  // A town with an army before it (game/war/aftermath.ts): its gates are barred.
  travel.onArrive = (site) => {
    if (site && s.campaigns.besieger(site.id)) background(s.aftermath.comesTo(site, () => arrive(site)), 'the war');
    else arrive(site);
  };
}
