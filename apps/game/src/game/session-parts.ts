/**
 * The game's parts in a save (docs/architecture.md, Saving): each part's own section of the save
 * (`SaveParts`, game/save.ts), gathered from the parts and given back to them on loading. Kept apart
 * from the session (game/session.ts), which only calls these.
 */
import { background } from '../app/errors';
import type { SaveParts } from './save';
import type { PlaySession } from './session';

/** Each part's state, in its section. */
export function exportParts(s: PlaySession): SaveParts {
  return {
    people: { opinions: s.people.opinions.export(), tracks: s.people.tracks.export(), dead: [...s.people.dead], whereabouts: s.whereabouts.export(), tongues: Object.fromEntries([...s.spokenWith].slice(-500)) },
    wild: { snares: s.snares.export(), pits: s.pits.export(), lines: s.lines.export(), gone: [...s.fauna.gone].slice(-500), wounded: s.fauna.exportWounded(), herbs: s.herbs.export(), mining: s.mining.export(), boats: s.boats.export(), diving: s.diving.export(), fires: s.fires.export(), digging: s.digging.export() },
    law: s.law.export(),
    story: { quests: s.quests.export(), events: s.events.export() },
    places: { below: s.below.export(), sites: s.sites.export(), curses: s.curses.export(), labyrinths: s.labyrinths.export(), households: s.households.export(), regions: s.regions.export(), topics: s.topics.export(), ...(s.footholds.held ? { held: { ...s.footholds.held } } : {}) },
    deep: { ...s.deep.export(), ...(s.state.mode === 'deep' ? { onMap: true } : {}) },
    sickness: { epidemics: s.epidemics.export(), pests: s.pests.export() },
    economy: { markets: s.markets.export(), realms: s.realms.export(), train: s.train.export(), dealings: s.dealings.export(), earning: s.earning.export(), bank: s.bank.export(), crafting: s.crafting.export() },
    magic: { ...s.magic.export(), ...s.imbuing.export(), placed: s.placed.export(), cursing: s.cursing.export(), servants: s.servants.export(), body: s.bodyMagic.export(), sigils: s.sigils.export(), shapes: s.shapes.export() },
    vice: s.vice.export(),
    arena: s.arenas.export(),
    endless: s.endless.export(),
    reputation: s.reputation.export(),
    factions: s.factions.export(),
    desertion: s.desertion.export(),
    voyage: s.voyages.export(),
    scene: s.scene.export(),
    cargo: s.cargo.export(),
    ships: s.ships.export(),
    piracy: s.piracy.export(),
    rovers: s.rovers.export(),
    rivals: s.rivals.export(),
    menaces: s.menaces.export(),
    campaigns: s.campaigns.export(),
    aftermath: s.aftermath.export(),
    soldiering: s.soldiering.export(),
    battle: s.battles.export(),
    sieges: s.sieges.export(),
    warband: s.warband.export(),
    command: s.command.export(),
    reign: s.reign.export(),
    crown: s.crown.export(),
    rule: s.rule.export(),
    conscience: s.conscience.export(),
    marriage: s.marriage.export(),
    children: s.children.export(),
    kin: s.kin.export(),
    cataclysm: s.cataclysm.export(),
    fey: s.fey.export(),
    survey: s.survey.export(),
    traces: s.traces.export(),
    living: s.living.export(),
    contracts: s.contracts.export(),
    marque: s.marque.export(),
    raids: s.raids.export(),
    party: s.company.export(),
    prison: s.prison.export(),
    folkLaw: s.folkLaw.export(),
    homestead: { ...s.homesteads.export(), ...s.hands.export(), ...s.farms.export(), ...s.stock.export(), ...s.homeWorld.export(), ...s.neighbours.export() },
  };
}

/** Each part's state given back from its section of a save (none for a new game). */
export function importParts(s: PlaySession, r: SaveParts | undefined): void {
  if (r?.people) {
    s.people.opinions.import(r.people.opinions);
    for (const id of r.people.dead ?? []) s.people.dead.add(id);
    for (const [id, c] of Object.entries(r.people.tongues ?? {})) s.spokenWith.set(id, c);
    s.whereabouts.import(r.people.whereabouts);
    s.people.tracks.import(r.people.tracks);
  }
  if (r?.wild) {
    s.snares.import(r.wild.snares);
    s.herbs.import(r.wild.herbs);
    s.mining.import(r.wild.mining);
    s.boats.import(r.wild.boats);
    s.diving.import(r.wild.diving);
    s.fires.import(r.wild.fires);
    s.digging.import(r.wild.digging);
    s.pits.import(r.wild.pits);
    s.lines.import(r.wild.lines);
    for (const id of r.wild.gone ?? []) s.fauna.gone.add(id);
    s.fauna.importWounded(r.wild.wounded);
  }
  s.voyages.import(r?.voyage);
  s.cargo.import(r?.cargo);
  s.ships.import(r?.ships);
  s.piracy.import(r?.piracy);
  s.rovers.import(r?.rovers);
  s.rivals.import(r?.rivals);
  s.menaces.import(r?.menaces);
  s.campaigns.import(r?.campaigns);
  s.aftermath.import(r?.aftermath);
  s.soldiering.import(r?.soldiering);
  s.battles.import(r?.battle);
  s.sieges.import(r?.sieges);
  s.warband.import(r?.warband);
  s.command.import(r?.command);
  s.reign.import(r?.reign);
  s.rule.import(r?.rule);
  s.crown.import(r?.crown);
  s.conscience.import(r?.conscience);
  s.marriage.import(r?.marriage);
  s.children.import(r?.children);
  s.kin.import(r?.kin);
  s.cataclysm.import(r?.cataclysm);
  s.fey.import(r?.fey);
  s.survey.import(r?.survey);
  s.traces.import(r?.traces);
  s.living.import(r?.living);
  s.contracts.import(r?.contracts);
  s.marque.import(r?.marque);
  s.raids.import(r?.raids);
  s.prison.import(r?.prison);
  s.folkLaw.import(r?.folkLaw);
  s.homesteads.import(r?.homestead);
  s.hands.import(r?.homestead);
  s.company.import(r?.party);
  s.farms.import(r?.homestead);
  s.stock.import(r?.homestead);
  s.homeWorld.import(r?.homestead);
  s.neighbours.import(r?.homestead);
  if (r?.law) s.law.import(r.law);
  if (r?.story) {
    s.quests.import(r.story.quests);
    s.events.import(r.story.events);
  }
  if (r?.places) {
    s.below.import(r.places.below);
    s.sites.import(r.places.sites);
    s.curses.import(r.places.curses);
    s.labyrinths.import(r.places.labyrinths);
    s.households.import(r.places.households);
    s.topics.import(r.places.topics);
    s.regions.import(r.places.regions);
    s.footholds.held = r.places.held ? { ...r.places.held } : null;
  }
  if (r?.deep) {
    s.deep.import(r.deep);
    // Saved on the travel map of the deep: back on it.
    if (r.deep.onMap) background(s.deep.load().then(() => s.toDeep()), 'the deep');
  }
  if (r?.sickness) {
    s.epidemics.import(r.sickness.epidemics);
    s.pests.import(r.sickness.pests);
  }
  s.vice.import(r?.vice);
  s.arenas.import(r?.arena);
  s.endless.import(r?.endless);
  s.reputation.import(r?.reputation);
  s.factions.import(r?.factions);
  s.desertion.import(r?.desertion);
  if (r?.economy) {
    s.realms.import(r.economy.realms);
    s.markets.import(r.economy.markets);
    s.train.import(r.economy.train);
    s.dealings.import(r.economy.dealings);
    s.earning.import(r.economy.earning);
    s.bank.import(r.economy.bank);
  }
  s.crafting.import(r?.economy?.crafting);
  s.magic.import(r?.magic);
  s.imbuing.import(r?.magic);
  s.placed.import(r?.magic?.placed);
  s.cursing.import(r?.magic?.cursing);
  s.servants.import(r?.magic?.servants);
  s.bodyMagic.import(r?.magic?.body);
  s.sigils.import(r?.magic?.sigils);
  s.shapes.import(r?.magic?.shapes);
  // The ship under one's feet, and then whatever was going on (game/scene.ts), as it stood.
  s.deck.resume();
  s.scene.import(r?.scene);
  s.deck.boarding.resume(r?.scene?.folk.map((f) => f.p) ?? []);
  s.caravanFight.restore(r?.scene?.folk.map((f) => f.p) ?? []);
  s.battles.restore(r?.scene?.folk.map((f) => f.p) ?? []);
}
