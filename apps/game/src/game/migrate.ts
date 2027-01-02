/**
 * Bringing saved games up to date, and checking them (game/save.ts).
 *
 * - **Upgrades** are one step per version, on the save as plain JSON, in order: a save of
 *   version 1 goes through step 1 (to version 2), and so on to SAVE_VERSION. Each step is written
 *   once, when the format changes, and never edited after: so that a save from any version comes
 *   out the same. When the format changes, add the next step, raise SAVE_VERSION, and add a
 *   fixture of the old format to scripts/fixtures/ (scripts/save-test.ts runs them all).
 * - **The check** comes after the upgrades: the save must have the shape this game reads, or it is
 *   refused with a plain message naming what is wrong, rather than failing somewhere in the game.
 *   A save comes from the player's own files, but may be damaged, edited, or from somewhere else.
 *
 * Components keep their own small defaults for fields that are filled in lazily (the dice, when a
 * skill was last used); those are not upgrades, and stay with the components.
 */
import { renameSpells } from '../rules/spell-names';
import { startingInventory } from '../actors/items/inventory';
import { Needs } from '../actors/needs';
import { Health } from '../actors/health';
import { ITEM } from '../actors/items/defs';
import { SMALL_SHARE } from '../actors/items/item';
import { smallFolk } from '../actors/items/fit';
import { BEASTS } from './economy/train';

/** The version saves are written at. Raise it with each new upgrade step. */
export const SAVE_VERSION = 8;

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The upgrade from each version to the next. */
const STEPS: Record<number, (s: Json) => void> = {
  /**
   * 1 to 2: everything saved before versions were counted (the prototype's saves, all marked 1),
   * whatever they held: the lists the game keeps filled in, and the character's components as
   * they are now (belongings as items rather than names, and needs).
   */
  1: (s) => {
    s.changes ??= [];
    s.seen ??= {};
    s.log ??= [];
    s.ground ??= [];
    s.camps ??= [];
    const ch = s.character;
    if (!isObj(ch) || !isObj(ch.components)) return;
    const c = ch.components;
    // Belongings saved as a list of names: dress and pack the character again from them.
    const inv = c.inventory;
    if (isObj(inv) && Array.isArray(inv.items) && inv.items.length && isObj(inv.items[0]) && typeof inv.items[0].uid !== 'string') {
      const names = (inv.items as Json[]).map((x) => String(x.name ?? ''));
      const female = isObj(c.identity) && c.identity.female === true;
      c.inventory = startingInventory(names, isNum(inv.copper) ? inv.copper : 0, { female }).toJSON();
    } else if (isObj(inv)) inv.animals ??= [];
    // Characters from before needs were kept begin fed and rested.
    if (!isObj(c.needs)) c.needs = Needs.fresh();
  },
  /**
   * 2 to 3: floors above and below the ground (local-map version 6). The wanderer stood on the
   * ground (no floor), and nothing had been changed or left on another floor.
   */
  2: (s) => {
    s.floors = { changes: [], ground: [] };
  },
  /**
   * 3 to 4: health (actors/health.ts; combat.md, stage 1). The wanderer begins it whole, with the
   * blood their weight gives them.
   */
  3: (s) => {
    const ch = s.character;
    if (!isObj(ch) || !isObj(ch.components)) return;
    const c = ch.components;
    const kg = isObj(c.body) && isNum(c.body.weightKg) ? c.body.weightKg : 70;
    if (!isObj(c.health)) c.health = Health.fresh(kg);
  },
  /**
   * 4 to 5: clothes and armour cut to a body (backlog C3; actors/items/fit.ts). The wanderer's own
   * were fitted to them near enough, as their clothes always had been.
   */
  4: (s) => {
    const ch = s.character;
    if (!isObj(ch) || !isObj(ch.components)) return;
    const c = ch.components, b = c.body, inv = c.inventory;
    if (!isObj(b) || !isNum(b.heightCm) || !isNum(b.weightKg) || !isObj(inv) || !Array.isArray(inv.items)) return;
    for (const it of inv.items as Json[]) {
      const d = ITEM.get(String(it.def));
      const layer = d?.wear?.layer;
      if (d && (d.kind === 'clothing' || d.kind === 'armour') && layer && layer !== 'under' && layer !== 'cloak' && !it.fit) it.fit = { h: b.heightCm, kg: b.weightKg, rough: true };
    }
  },
  /**
   * 5 to 6: things made in two sizes (actors/items/fit.ts). One of the small folk (halflings, deep
   * gnomes) always had their clothes, armour, weapons and tools made to their size: now marked so.
   */
  5: (s) => {
    const ch = s.character;
    if (!isObj(ch) || !isObj(ch.components)) return;
    const c = ch.components, id = c.identity, inv = c.inventory;
    if (!isObj(id) || !smallFolk(String(id.folk ?? '')) || !isObj(inv) || !Array.isArray(inv.items)) return;
    for (const it of inv.items as Json[]) {
      const d = ITEM.get(String(it.def));
      if (d && SMALL_SHARE[d.kind] !== undefined && !d.wear?.jewel) it.small = true;
    }
  },
  /**
   * 6 to 7: the game's parts each in a section of its own (game/save.ts, `SaveParts`), where all
   * had been kept under `people`: the people (opinions, tracks, the dead, whereabouts, tongues);
   * the wild (snares, pits, set lines, beasts gone or wounded); the law; the story (quests and
   * events); the places (below, sites, curses); the deep; sickness (epidemics, vermin); and the
   * economy (markets, realms, the train).
   */
  6: (s) => {
    const p = s.people;
    if (!isObj(p)) return;
    const take = (keys: string[]): Json | undefined => {
      const out: Json = {};
      for (const k of keys) if (p[k] !== undefined) out[k] = p[k];
      return Object.keys(out).length ? out : undefined;
    };
    const sections: Record<string, Json | undefined> = {
      wild: take(['snares', 'pits', 'lines', 'gone', 'wounded']),
      story: take(['quests', 'events']),
      places: take(['below', 'sites', 'curses']),
      sickness: take(['epidemics', 'pests']),
      economy: take(['markets', 'realms', 'train']),
    };
    for (const [k, v] of Object.entries(sections)) if (v) s[k] = v;
    if (p.law !== undefined) s.law = p.law;
    if (p.deep !== undefined) s.deep = p.deep;
    s.people = { opinions: p.opinions ?? {}, tracks: p.tracks ?? [], ...take(['dead', 'whereabouts', 'tongues']) };
  },
  /** 7 to 8: spells renamed (rules/spell-names.ts): those known, written in books, laid in things and at work. */
  7: (s) => renameSpells(s),
};

/** Brings a save (plain JSON) up to SAVE_VERSION; returns it, changed in place. */
export function migrateSave(s: Json): Json {
  let v = isNum(s.version) && s.version >= 1 ? Math.floor(s.version) : 1;
  while (v < SAVE_VERSION) {
    const step = STEPS[v];
    if (!step) throw new Error(`There is no way to bring a save of version ${v} up to date.`);
    step(s);
    v++;
    s.version = v;
  }
  return s;
}

/** What is wrong with a save's shape (after upgrading), or an empty list. */
export function checkSave(s: Json): string[] {
  const bad: string[] = [];
  const need = (cond: boolean, what: string) => {
    if (!cond) bad.push(what);
  };
  need(typeof s.id === 'string' && s.id.length > 0, 'it has no id');
  need(isObj(s.settings) && typeof s.settings.seed === 'string', 'its world settings are missing');
  need(isObj(s.start) && typeof s.start.siteId === 'string', 'where the game began is missing');
  need(isObj(s.player) && isNum(s.player.x) && isNum(s.player.y) && (s.player.z === undefined || isNum(s.player.z)), 'where the wanderer stands is missing');
  const fl = s.floors;
  need(isObj(fl) && Array.isArray(fl.changes) && fl.changes.every((x) => Array.isArray(x) && x.length === 4 && x.every(isNum))
    && Array.isArray(fl.ground) && fl.ground.every((x) => Array.isArray(x) && isNum(x[0]) && isNum(x[1]) && isNum(x[2]) && Array.isArray(x[3])), 'the floors above and below the ground are damaged');
  need(isNum(s.time) && s.time >= 0, 'the game time is missing');
  need(Array.isArray(s.changes) && s.changes.every((x) => Array.isArray(x) && x.length === 3 && x.every(isNum)), 'the changes to the map are damaged');
  need(isObj(s.seen) && Object.values(s.seen).every((x) => typeof x === 'string'), 'what has been seen is damaged');
  need(Array.isArray(s.log), 'the message log is damaged');
  need(s.discovered === undefined || (Array.isArray(s.discovered) && s.discovered.every(isNum)), 'what has been discovered is damaged');
  need(Array.isArray(s.ground) && s.ground.every((x) => Array.isArray(x) && isNum(x[0]) && isNum(x[1]) && Array.isArray(x[2])), 'the things left on the ground are damaged');
  need(Array.isArray(s.camps) && s.camps.every((c) => isObj(c) && isNum(c.x) && isNum(c.y) && isObj(c.fire) && Array.isArray(c.placed)), 'the camps are damaged');
  need(s.dice === undefined || isNum(s.dice), "the game's dice are damaged");
  need(s.roofs === undefined || s.roofs === 'off' || s.roofs === 'on' || s.roofs === 'auto', 'the roofs setting is damaged');
  if (s.character !== undefined) {
    const ch = s.character;
    if (!isObj(ch) || !isObj(ch.components)) bad.push('the character is damaged');
    else {
      const c = ch.components;
      need(isObj(c.identity) && typeof c.identity.full === 'string', "the character's name is missing");
      need(isObj(c.inventory) && Array.isArray(c.inventory.items) && (c.inventory.items as unknown[]).every((i) => isObj(i) && typeof i.uid === 'string' && typeof i.def === 'string'), "the character's belongings are damaged");
      need(isObj(c.needs) && isNum(c.needs.fatigue), "the character's needs are damaged");
      need(isObj(c.health) && isNum(c.health.blood) && Array.isArray(c.health.wounds), "the character's health is damaged");
      need(c.skills === undefined || (isObj(c.skills) && isObj(c.skills.levels)), "the character's skills are damaged");
      const inv = c.inventory;
      need(!isObj(inv) || inv.purse === undefined || (isObj(inv.purse) && Object.values(inv.purse).every(isNum)), "the character's purse is damaged");
    }
  }
  need(s.content === undefined || (isObj(s.content) && Object.values(s.content).every((x) => typeof x === 'boolean' || isNum(x))), 'what the game includes is damaged');
  const sh = s.ships;
  need(sh === undefined || (isObj(sh) && Array.isArray(sh.own) && sh.own.every((x) => isObj(x) && typeof x.id === 'string' && isNum(x.sound) && isNum(x.since) && isObj(x.at) && isNum(x.at.lon) && isNum(x.at.lat))), 'your ships are damaged');
  const pc = s.piracy;
  need(pc === undefined || (isObj(pc) && isObj(pc.heads) && Array.isArray(pc.havens) && (pc.sail === undefined || (isObj(pc.sail) && Array.isArray(pc.sail.lots) && isNum(pc.sail.gap)))), 'the piracy is damaged');
  need(s.contracts === undefined || (isObj(s.contracts) && Array.isArray(s.contracts.list)), 'the notices of your own are damaged');
  const so = s.soldiering;
  need(so === undefined || (isObj(so) && Array.isArray(so.past) && isObj(so.camps) && Array.isArray(so.struck) && (so.v === null || (isObj(so.v) && typeof so.v.army === 'string' && isNum(so.v.realm) && isNum(so.v.until) && isNum(so.v.rank)))), 'your service in the army is damaged');
  const wb = s.warband;
  need(wb === undefined || (isObj(wb) && Array.isArray(wb.grudges) && isObj(wb.taken) && (wb.b === null || (isObj(wb.b) && isNum(wb.b.men) && isNum(wb.b.food) && isNum(wb.b.paidTo) && Array.isArray(wb.b.officers) && Array.isArray(wb.b.hurt) && isObj(wb.b.at)))), 'your company of soldiers is damaged');
  need(s.command === undefined || (isObj(s.command) && isNum(s.command.trust)), 'your command of the army is damaged');
  const mr = s.marriage;
  need(mr === undefined || (isObj(mr) && (mr.suits === undefined || isObj(mr.suits)) && (mr.spouse === undefined || (isObj(mr.spouse) && isObj(mr.spouse.p) && isNum(mr.spouse.strain) && isNum(mr.spouse.seen) && isNum(mr.spouse.jar)))), 'your marriage is damaged');
  const ch = s.children;
  need(ch === undefined || (isObj(ch) && (ch.list === undefined || (Array.isArray(ch.list) && ch.list.every((c) => isObj(c) && isNum(c.born) && isNum(c.bond) && isObj(c.v) && isObj(c.care) && Array.isArray(c.ways) && Array.isArray(c.asked))))), 'your children are damaged');
  const kn = s.kin;
  need(kn === undefined || (isObj(kn) && Array.isArray(kn.line) && kn.line.length > 0 && Array.isArray(kn.elders) && kn.elders.every((e) => isObj(e) && isObj(e.p) && isNum(e.born)) && Array.isArray(kn.siblings)), 'your people are damaged');
  const rl = s.rule;
  need(rl === undefined || (isObj(rl) && isNum(rl.month) && isObj(rl.by) && isObj(rl.gov) && Object.values(rl.gov).every((g) => g === null || (isObj(g) && isObj(g.v) && isNum(g.loyal) && isNum(g.born)))), 'who rules the realms is damaged');
  const cn = s.conscience;
  need(cn === undefined || (isObj(cn) && isObj(cn.v) && isNum(cn.v.mercy) && Array.isArray(cn.quiet)), 'your conscience is damaged');
  const rg = s.reign, cw = s.crown;
  need(rg === undefined || (isObj(rg) && isNum(rg.dread) && isNum(rg.chest) && Array.isArray(rg.near) && Array.isArray(rg.paying)), 'what you hold is damaged');
  need(cw === undefined || (isObj(cw) && isNum(cw.realm) && isNum(cw.coin) && isNum(cw.week) && isObj(cw.temper)), 'your realm is damaged');
  const bt = s.battle;
  need(bt === undefined || (isObj(bt) && isNum(bt.turn) && typeof bt.stage === 'string' && Array.isArray(bt.log) && isObj(bt.town) && Array.isArray(bt.score)), 'the battle you are in is damaged');
  need(s.sieges === undefined || (isObj(s.sieges) && isNum(s.sieges.worked) && isObj(s.sieges.stood)), 'what you have done in sieges is damaged');
  const am = s.aftermath;
  need(am === undefined || (isObj(am) && Array.isArray(am.uprooted) && am.uprooted.every((u) => isObj(u) && typeof u.was === 'string' && typeof u.id === 'string' && isNum(u.arrives) && isObj(u.to) && typeof u.to.id === 'string')), 'those driven out by the wars are damaged');
  const cp = s.campaigns;
  need(cp === undefined || (isObj(cp) && isNum(cp.day) && Array.isArray(cp.armies) && cp.armies.every((a) => isObj(a) && typeof a.id === 'string' && typeof a.at === 'string' && isNum(a.realm) && isNum(a.men))
    && isObj(cp.held) && Object.values(cp.held).every((h) => isObj(h) && isNum(h.realm) && isNum(h.was)) && Array.isArray(cp.born) && Array.isArray(cp.news)), 'the armies are damaged');
  need(s.menaces === undefined || (isObj(s.menaces) && Array.isArray(s.menaces.list)), 'the great foes are damaged');
  need(s.traces === undefined || Array.isArray(s.traces), 'what has been left on the roads is damaged');
  need(s.living === undefined || (isObj(s.living) && isObj(s.living.did)), 'how you have been living is damaged');
  need(s.survey === undefined || (isObj(s.survey) && Array.isArray(s.survey.cells) && s.survey.cells.every(isNum)), 'what has been surveyed is damaged');
  need(s.fey === undefined || (isObj(s.fey) && Array.isArray(s.fey.deals)), 'what the fey courts hold against you is damaged');
  need(s.cataclysm === undefined || (isObj(s.cataclysm) && Array.isArray(s.cataclysm.past)), 'what is to end the world is damaged');
  need(s.rivals === undefined || (isObj(s.rivals) && isObj(s.rivals.by)), 'the others in the trade are damaged');
  need((s.rovers === undefined || (isObj(s.rovers) && isObj(s.rovers.by))) && (s.marque === undefined || (isObj(s.marque) && isNum(s.marque.realm) && isNum(s.marque.owed))) && (s.raids === undefined || (isObj(s.raids) && isNum(s.raids.day))), 'the pirates are damaged');
  // What was going on about the wanderer (game/scene.ts).
  const sc = s.scene;
  need(sc === undefined || (isObj(sc) && Array.isArray(sc.folk) && sc.folk.every((f) => isObj(f) && isObj(f.p) && typeof f.p.id === 'string' && isNum(f.x) && isNum(f.y)) && Array.isArray(sc.herds) && sc.herds.every((h) => isObj(h) && typeof h.id === 'string' && Array.isArray(h.members))), 'what was going on is damaged');
  // The party (game/party/party.ts): each companion a person of their own, with their terms.
  const pt = s.party;
  need(pt === undefined || (isObj(pt) && Array.isArray(pt.list) && pt.list.every((c) => isObj(c) && isObj(c.p) && typeof c.p.id === 'string' && isObj(c.actor) && isObj(c.actor.components) && isNum(c.wage) && isNum(c.paidTo) && isNum(c.payAt) && (c.mode === 'follow' || c.mode === 'wait'))), 'the party is damaged');
  // The game's parts (game/save.ts, `SaveParts`): each a section of its own, of the right shape.
  for (const k of ['wild', 'story', 'places', 'sickness']) need(s[k] === undefined || isObj(s[k]), `its ${k} section is damaged`);
  const pe = s.people;
  need(pe === undefined || (isObj(pe) && isObj(pe.opinions) && Array.isArray(pe.tracks) && (pe.dead === undefined || (Array.isArray(pe.dead) && pe.dead.every((x) => typeof x === 'string')))), 'the people of the game are damaged');
  need(s.law === undefined || isObj(s.law), "the law's record is damaged");
  need(s.deep === undefined || isObj(s.deep), 'what is known of the deep is damaged');
  const vc = s.vice;
  need(vc === undefined || (isObj(vc) && Array.isArray(vc.debts) && vc.debts.every((d) => isObj(d) && typeof d.placeId === 'string' && typeof d.siteId === 'string' && isNum(d.owed) && isNum(d.due))
    && isObj(vc.barred) && Object.values(vc.barred).every(isNum) && (vc.luckAt === undefined || isNum(vc.luckAt))), 'the debts to the houses are damaged');
  // The arenas and the endless dungeons (game/below/arena.ts, game/below/endless.ts).
  const ar = s.arena;
  need(ar === undefined || (isObj(ar) && (ar.arenas === undefined || (isObj(ar.arenas) && Object.values(ar.arenas).every(isObj))) && (ar.bets === undefined || (Array.isArray(ar.bets) && ar.bets.every(isObj)))), 'the arenas are damaged');
  const en = s.endless;
  need(en === undefined || (isObj(en) && (en.sites === undefined || (isObj(en.sites) && Object.values(en.sites).every(isObj))) && (en.current === undefined || en.current === null || isObj(en.current))), 'the endless dungeons are damaged');
  // The wanderer's name (world/reputation.ts): by persona, by place, each type's standing a number.
  const rp = s.reputation;
  const entry = (e: unknown) => isObj(e) && isObj(e.v) && Object.values(e.v).every(isNum) && isNum(e.t);
  const listOf = (v: unknown) => v === undefined || (Array.isArray(v) && v.every(isObj));
  const repOk = isObj(rp) && isObj(rp.who) && Object.values(rp.who).every((m) => isObj(m) && Object.values(m).every(entry)) && listOf(rp.pending) && listOf(rp.told);
  need(rp === undefined || repOk, 'the reputation is damaged');
  // The factions (world/factions.ts): standings, each with its deeds; memberships, each of a kind.
  const fc = s.factions;
  const deed = (d: unknown) => isObj(d) && isNum(d.value) && isNum(d.t);
  const standing = (x: unknown) => isObj(x) && typeof x.kind === 'string' && Array.isArray(x.deeds) && x.deeds.every(deed);
  const facOk = isObj(fc) && isObj(fc.standings) && Object.values(fc.standings).every(standing) && isObj(fc.members) && Object.values(fc.members).every((x) => isObj(x) && typeof x.kind === 'string') && (fc.work === undefined || (isObj(fc.work) && Object.values(fc.work).every(isNum)));
  need(fc === undefined || facOk, 'the factions are damaged');
  // A deserter's flight (game/law/desertion.ts).
  const ds = s.desertion;
  need(ds === undefined || (isObj(ds) && isObj(ds.realm) && typeof ds.realm.id === 'string' && typeof ds.realm.name === 'string' && isNum(ds.since) && ['wanted', 'fled', 'cleared'].includes(ds.state as string)), 'the desertion is damaged');
  // The economy (docs/design/economy.md): the markets moved, the realms in play, the pack beasts.
  const pp = s.economy;
  need(pp === undefined || isObj(pp), 'the economy is damaged');
  if (isObj(pp)) {
    const mk = pp.markets;
    need(mk === undefined || (isObj(mk) && isNum(mk.day) && isObj(mk.moved)
      && Object.values(mk.moved).every((v) => (Array.isArray(v) ? v.every(isNum) : isObj(v) && Object.values(v).every(isNum)))
      && (mk.known === undefined || (isObj(mk.known) && Object.values(mk.known).every((k) => isObj(k) && isNum(k.day) && Array.isArray(k.f) && k.f.every(isNum))))), 'the markets are damaged');
    const rl = pp.realms;
    need(rl === undefined || (isObj(rl) && isNum(rl.month) && isObj(rl.rel) && Array.isArray(rl.news)
      && Array.isArray(rl.wars) && rl.wars.every((w) => isObj(w) && typeof w.id === 'string' && Array.isArray(w.a) && w.a.every(isNum) && Array.isArray(w.d) && w.d.every(isNum) && isNum(w.since))
      && (rl.fine === undefined || (isObj(rl.fine) && Object.values(rl.fine).every(isNum)))), "the realms' wars and peace are damaged");
    const dl = pp.dealings;
    need(dl === undefined || (isObj(dl) && isNum(dl.day) && isObj(dl.grades) && Object.values(dl.grades).every((g) => typeof g === 'string')), "the day's dealings are damaged");
    const ea = pp.earning;
    need(ea === undefined || (isObj(ea) && isNum(ea.day) && Array.isArray(ea.worked) && ea.worked.every((k) => typeof k === 'string')), "the day's work is damaged");
    const bk = pp.bank;
    need(bk === undefined || (isObj(bk) && isObj(bk.held) && Object.values(bk.held).every(isNum)), "the counting houses' ledgers are damaged");
    need(!isObj(mk) || mk.barters === undefined || (isObj(mk.barters) && Object.values(mk.barters).every((b) => isObj(b) && isNum(b.paid) && isNum(b.credit))), "the day's barter is damaged");
    const tr = pp.train;
    need(tr === undefined || (isObj(tr) && Array.isArray(tr.beasts)
      && tr.beasts.every((b) => isObj(b) && typeof b.kind === 'string' && Object.hasOwn(BEASTS, b.kind) && isNum(b.x) && isNum(b.y) && Array.isArray(b.cargo) && b.cargo.every((i) => isObj(i) && typeof i.uid === 'string' && typeof i.def === 'string'))), 'the pack beasts are damaged');
  }
  return bad;
}

/**
 * Leaves out things of kinds this game does not know (from a mod no longer installed, or a newer
 * game): carried, on the ground, or a pitched tent. Returns what was left out, in words.
 */
export function pruneUnknown(s: Json, known: (id: string) => boolean): string[] {
  const gone = new Map<string, number>();
  const note = (id: string) => gone.set(id, (gone.get(id) ?? 0) + 1);
  let inside = 0;
  /** Keeps the items whose kind is known; what was inside or strapped to an unknown one goes with it. */
  const keep = (items: Json[]): Json[] => {
    const dropped = new Set<string>();
    for (const it of items) if (!known(String(it.def))) {
      dropped.add(String(it.uid));
      note(String(it.def));
    }
    // What was inside or strapped to a dropped thing goes with it.
    let more = true;
    while (more) {
      more = false;
      for (const it of items) {
        const loc = it.loc as Json | undefined;
        if (!dropped.has(String(it.uid)) && loc && (loc.at === 'in' || loc.at === 'strap') && dropped.has(String(loc.parent))) {
          dropped.add(String(it.uid));
          inside++;
          more = true;
        }
      }
    }
    return items.filter((it) => !dropped.has(String(it.uid)));
  };
  const party = isObj(s.party) && Array.isArray(s.party.list) ? (s.party.list as Json[]).map((c) => c.actor) : [];
  for (const ch of [s.character, ...party]) if (isObj(ch) && isObj(ch.components) && isObj(ch.components.inventory) && Array.isArray(ch.components.inventory.items)) {
    ch.components.inventory.items = keep(ch.components.inventory.items as Json[]);
  }
  if (Array.isArray(s.ground)) {
    s.ground = (s.ground as [number, number, Json[]][]).map(([x, y, items]) => [x, y, keep(items)] as [number, number, Json[]]).filter(([, , items]) => items.length);
  }
  if (isObj(s.floors) && Array.isArray(s.floors.ground)) {
    s.floors.ground = (s.floors.ground as [number, number, number, Json[]][]).map(([x, y, z, items]) => [x, y, z, keep(items)] as [number, number, number, Json[]]).filter(([, , , items]) => items.length);
  }
  if (Array.isArray(s.camps)) {
    for (const c of s.camps as Json[]) {
      const sh = c.shelter as Json | undefined;
      if (isObj(sh) && isObj(sh.tent) && !known(String(sh.tent.def))) {
        note(String(sh.tent.def));
        delete sh.tent;
      }
    }
  }
  if (!gone.size) return [];
  const list = [...gone].map(([id, n]) => (n > 1 ? `${n} of "${id}"` : `"${id}"`)).join(', ');
  const within = inside ? ` (and ${inside === 1 ? 'one thing' : `${inside} things`} inside or strapped to them)` : '';
  return [`Some things in this game are of kinds this game does not know (perhaps from a mod no longer installed), and were left out: ${list}${within}.`];
}
