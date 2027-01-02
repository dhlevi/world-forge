/**
 * The bubble's and the body's part of a turn (game/session.ts, `tick`; the order in game/turn.ts):
 * the people and animals about the wanderer, the law, the quests, the places below and the traps;
 * then the camps and fires, the air and the weather on the wanderer, needs and health, the light
 * carried, and death. Kept apart from the session, which calls them.
 */
import { an } from '../util';
import type { PlaySession } from './session';
import { background } from '../app/errors';
import { FOOT_SIGHT_M } from './discovery';
import { Body, Magic, Skills } from '../actors/components';
import { SHELTERS } from './camping/camp';
import { growthTick } from './wanderer/growth';
import { isBlizzard } from './weather/storms';
import { DEEP_Z } from '@worldforge/core/local/deep';
import { Illness } from '../actors/illness';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { sunTimes } from '@worldforge/core/weather/weather';
import { WeatherService } from './weather/weather';

/** The people and animals about the wanderer on the local map, the law, the quests, the places below, traps (game/turn.ts). */
export function bubbleTurn(ps: PlaySession, t: number): void {
  const game = ps.game;
  // The people about: the day's light for their plans, and the rain that sends them indoors.
  const sky = ps.weather.sky(t), st = sunTimes(ps.o.site.lat, sky.doy);
  ps.people.sun = 'polar' in st ? (st.polar === 'day' ? { rise: 4, set: 22 } : { rise: 9, set: 15 }) : { rise: st.rise, set: st.set };
  ps.people.raining = sky.w.rainMm > 0.5;
  ps.people.wet = ps.people.raining || sky.mud > 0.2 || sky.snowCm > 0;
  ps.people.tracks.snowy = sky.snowCm >= 2;
  ps.people.update(game);
  // People in fights, the fallen and the fleeing; the watch who know a wanted wanderer.
  const hh = ps.health();
  // Those about come to the aid of a wanderer set on unprovoked (game/law/rescue.ts).
  ps.rescue.run();
  // Those in a fight think again whom they are at (game/combat/threats.ts).
  ps.threats.run();
  if (ps.strife.run(game, { helpless: game.activity === 'sleep' || !!hh?.senseless() || ps.state.bound || ps.footholds.numb(), yielded: ps.state.yielded, struckAt: ps.justice.struckAt, hide: (game.sneaking ? 0.6 : 1) * ps.magic.veil() })) ps.redraw();
  ps.outfits.run();
  ps.justice.recognise();
  ps.reputation.watchLooks();
  ps.justice.watchArrives();
  ps.folkLaw.tick(t);
  ps.justice.purseNotice();
  // Work taken up: places reached, time run out, givers dead; and the country about asked after.
  ps.quests.run();
  // What happens about the wanderer, as the storyteller paces it.
  // (At sea on a ship's deck there is only the ship: game/water/deck.ts.)
  const aboard = ps.deck.on;
  if (!aboard) {
    ps.rivals.turn();
    ps.menaces.turn();
    ps.cataclysm.turn();
    ps.fey.turn();
    ps.riding.turn();
    ps.traces.turn();
    ps.aftermath.turn();
    ps.soldiering.turn();
    ps.warband.turn();
    ps.sieges.turn();
    ps.battles.turn();
    ps.events.run();
  }
  const asking = aboard ? null : ps.quests.prepareHere();
  if (asking) background(asking, 'the game');
  // The numbered places of caves, dungeons and groves about: told, and their treasure laid.
  ps.below.run();
  ps.labyrinths.run();
  // Other people's houses: what is kept there, taken, and an intruder found (game/town/households.ts).
  ps.households.run();
  ps.armsDrawn.run();
  ps.concern.run();
  ps.modesty.run();
  ps.denounce.tick(t);
  ps.caravanFight.tick(t);
  ps.deck.tick(t);
  ps.scene.run();
  // The factions: the wanderer's birth, and those at war with theirs (game/law/factions.ts).
  ps.factions.run();
  ps.desertion.run();
  ps.piracy.run();
  ps.marque.run();
  ps.raids.run();
  ps.arenas.run();
  ps.endless.run();
  ps.hidden.run();
  ps.dwellers.run();
  if (!aboard) ps.wild.run();
  // The animals, and the snares set for them.
  if (!aboard) ps.fauna.update(game, ps.senses.presence());
  if (!aboard) ps.powers.run();
  ps.hunt.update();
  // Herb patches near by noticed, and those noticed shown as they stand (game/field/herbs.ts).
  ps.herbs.run();
  // Outcrops near by noticed (game/field/mining.ts).
  ps.mining.run();
  // The ground about set down, surveying on foot (game/travel/survey.ts).
  if (game.z === null && !aboard) ps.survey.from(game.px, game.py, FOOT_SIGHT_M, 5);
  const sk = ps.player?.get(Skills);
  for (const sn of ps.snares.run(ps.fauna, game, Math.max(sk?.effective('trapping') ?? 0, (sk?.effective('survival') ?? 0) * 0.6), (x, y) => ps.traps.fenceBoost(x, y))) {
    if (game.isVisible(sn.x, sn.y) && game.z === null) game.say(`Your snare catches ${an(SPECIES_BY_ID.get(sn.caught ?? '')?.name ?? 'beast')}.`);
  }
  // Bait taken from a snare in sight is seen taken.
  for (const sn of ps.snares.list) if (sn.baitTaken && game.time - sn.baitTaken.at < 5 && game.isVisible(sn.x, sn.y)) {
    game.say(`The ${SPECIES_BY_ID.get(sn.baitTaken.by ?? '')?.name ?? 'beast'} takes the bait from your snare and slips away.`);
    sn.baitTaken = undefined;
  }
  ps.traps.run();
  ps.fishing.run();
  ps.senses.listen();
  ps.focus.run();
  // Rain and falling snow wash out (or cover) the older tracks; the rest fade in time.
  if (Math.floor(t / 600) !== Math.floor(ps.lastTracksAt / 600)) {
    ps.lastTracksAt = t;
    ps.people.tracks.weather(t, sky.w.rainMm > 1 || (sky.w.kind.includes('snow') && sky.w.rainMm > 0.2));
    ps.people.opinions.prune(t);
  }
}

/** Camps and fires, the air and the weather on the wanderer, needs and health, the light carried, and death (game/turn.ts). */
export function bodyTurn(ps: PlaySession, t: number): void {
  const game = ps.game;
  const dt = Math.max(0, t - ps.lastT);
  ps.lastT = t;
  const s = ps.weather.sky(t);
  const w = s.w;
  const inside = ps.indoors();
  const camp = game.camps.at(game.px, game.py);
  // Camp fires burn down (game/camping/camp.ts); heavy rain puts out an open fire.
  for (const c of game.camps.burn(game, dt)) {
    if (camp === c) game.say('Your fire has burnt down to ashes.');
    else (c.news ??= []).push('Your fire burnt out while you were away.');
  }
  // Camps left behind (game/camping/away.ts): what happens while the wanderer is away.
  ps.campsAway.run();
  if (!inside && w.rainMm > 2 && !w.kind.includes('snow')) {
    for (const c of game.camps.list) if ((c.z ?? null) === null && c.fire.lit && !c.fire.banked && Math.hypot(c.x - game.px, c.y - game.py) < 400) {
      game.camps.setFire(game, c, false);
      c.fire.fuelH = 0;
      if (c === camp) game.say('The rain puts out your fire.');
    }
  }
  // The air, out of doors or in; a camp's fire and shelter warm it.
  // Below the land the rock keeps the air near the year's mean (about 11°C), whatever the weather above.
  // The deep is warmer, by the heat of the earth (docs/design/underworld.md): about 18°C in the
  // upper deep, 27°C in the lower.
  const deepZ = ps.state.mode === 'deep' ? DEEP_Z[0] : game.z !== null && game.z <= DEEP_Z[0] + 40 ? game.z : null;
  // In a house of the wanderer's own, by its walls and its hearth (game/home/home-pieces.ts).
  const home = inside ? ps.homesteads.pieces.airC(w.tempC) : null;
  const air = deepZ !== null ? (deepZ <= DEEP_Z[1] + 40 ? 27 : 18) : ps.belowLand() ? 11 + (w.tempC - 11) * 0.1 : home !== null ? home : inside ? w.tempC + (16 - w.tempC) * 0.6 : w.tempC;
  const resting = game.activity === 'sleep' || game.activity === 'rest';
  const shelter = camp?.shelter && resting ? SHELTERS[camp.shelter.kind] : null;
  // The weather kept off by a spell (docs/design/magic.md, Stage M14: Weather Ward).
  const warded = !!ps.player?.get(Magic)?.has('weatherward', t);
  const cover = inside || warded ? 1 : shelter?.rain ? 0.95 : 0;
  const windCover = inside || warded ? 1 : shelter ? (shelter.rain ? 0.9 : 0.6) : camp ? camp.site.shelter * 0.5 : 0;
  const sun = !inside && s.sun.altitude > 0 ? (1 - w.cloud) * Math.min(1, s.sun.altitude / 40) : 0;
  const fireBy = !!camp?.fire.lit || (inside && !!game.besideObject(['hearth', 'forge', 'oven'], 2));
  ps.cast.clock(t, {
    activity: game.activity, ambientC: air + game.camps.warmth(game.px, game.py, air), loadSlow: ps.invSlow(), sleepQuality: game.sleepQuality,
    weather: inside ? undefined : { rainMm: w.rainMm, snow: w.kind.includes('snow'), windMs: w.windMs, sun }, cover, windCover, fire: fireBy, mud: inside ? 0 : s.mud,
  });
  // Weather in the log (not while asleep, but a season or snow noticed on waking).
  const changed = WeatherService.changes(ps.lastSky, s);
  ps.lastSky = s;
  // (Below the land the sky is not seen: only the season, by the reckoning of days.)
  const seasonOnly = ps.belowLand();
  if (game.activity !== 'sleep' && !ps.placing) for (const line of changed) if (!seasonOnly || /has come|summer now/.test(line)) game.say(line);
  // A storm stops a journey (a blizzard too: docs/design/weather-and-world.md, X5a).
  const travel = ps.travel;
  if (travel.running && (w.windMs >= 20 || (w.thunder && w.rainMm > 3) || w.kind === 'heavy snow' || isBlizzard(w))) {
    travel.stop();
    game.say(isBlizzard(w) ? 'A blizzard: the snow drives sideways on the gale, and you cannot see your hand before you. You stop and take what shelter you can.' : w.kind === 'heavy snow' ? 'The snow is too thick to go on in; you stop.' : 'The storm is too fierce to travel in; you stop and take what shelter you can.');
  }
  // Lightning and hail on one out in them (game/weather/storms.ts).
  ps.storms.tick(t, dt, w);
  // A torch held by night, or below the land, burns down.
  const lamp = ps.heldLight();
  if (lamp && (s.light < 0.5 || (game.z !== null && game.z < game.map.level(game.px, game.py)))) {
    ps.torchS += dt;
    while (ps.torchS >= 3600 && (lamp.uses ?? 0) > 0) {
      ps.torchS -= 3600;
      lamp.uses = (lamp.uses ?? 1) - 1;
      if (lamp.uses <= 0) game.say(`Your ${lamp.def === 'torch' ? 'torch gutters out' : lamp.def === 'lantern' ? 'lantern burns dry' : lamp.def === 'glowcap_lamp' ? 'glowcap lamp fades: the caps in it have died' : 'candle burns down'}.`);
    }
  }
  // Skills at work: swimming, hard going, wear on the feet (game/wanderer/practice.ts).
  ps.practice.time(dt, game.activity, ps.invSlow());
  growthTick(ps, dt, game.activity, ps.invSlow());
  ps.practice.flush();
  game.activity = 'rest';
  ps.describe(t);
  ps.applySky(s);
  // Health (actors/health.ts): what has changed, death, and fainting.
  const h = ps.health();
  if (h) {
    for (const note of h.takeNotes()) {
      if (note.text === 'You die.') continue;
      game.say(note.text);
      if (note.bad) {
        ps.body.alarm = true;
        if (travel.running) {
          travel.stop();
          game.say('You stop.');
        }
      }
    }
    if (h.dead) {
      ps.body.die();
      return;
    }
    if (h.senseless() && !ps.body.collapsing) {
      ps.body.collapsing = true;
      // Knocked senseless where people are: a disguise is given away (game/law/outfits.ts).
      if (ps.state.mode === 'local' && ps.reputation.seen()) ps.outfits.givenAway('One of those who come to look at you as you lie there');
      setTimeout(() => ps.body.faint(), 0);
    }
  }
  const n = ps.needs();
  if (!n) return;
  // Hair and beard as they grow (actors/components/body.ts).
  for (const text of ps.player?.get(Body)?.takeNotes() ?? []) game.say(text);
  // Illness: its stages as they come and go (actors/illness.ts); a worse one stops a journey.
  for (const note of ps.player?.get(Illness)?.takeNotes() ?? []) {
    game.say(note.text);
    if (note.worse && travel.running) {
      travel.stop();
      game.say('You stop.');
    }
  }
  for (const note of n.takeNotes()) {
    game.say(note.text);
    // A need growing worse stops a journey, as dusk does (not being winded, or the road's dirt).
    if (note.worse && travel.running && note.word !== 'Winded' && note.need !== 'clean') {
      travel.stop();
      game.say('You stop.');
    }
  }
  if (n.collapse && !ps.body.collapsing && !ps.state.dead) {
    ps.body.collapsing = true;
    setTimeout(() => ps.body.collapse(), 0);
  }
}
