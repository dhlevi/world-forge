/**
 * The session's wiring (architecture review, 18 December 2026): the hooks by which the map
 * (`Game`) asks the session's parts what it needs (what slows the wanderer, the water, the stairs,
 * the doors, a step taken), and those that join the bubble's people, their fights and the beasts to
 * the rest. The session builds its parts, then calls these (game/session.ts, the constructor); each
 * hook is a closure, so the order among them does not matter.
 */
import { BEASTS } from './economy/train';
import { isMount } from '../rules/mounts';
import { noticeAt } from './quests/deeds';
import { dares } from '../rules/threat';
import { setHelp } from '../actors/checks';
import { TILE_M } from '@worldforge/core/local/chunk';
import { BOND_SIGHT } from './magic/servants';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { figureOf } from '../actors/figure';
import { residentLines, shownName } from './town/person-card';
import { background } from '../app/errors';
import { Body, Identity, Magic, Mood, Skills } from '../actors/components';
import { CULTURES } from '@worldforge/core/names/cultures';
import { DARK_SIGHT } from './game';
import { speech } from '../world/speech';
import { animalLines } from '../world/fauna';
import { fresh } from '../world/traps';
import { swimChance, swimMods } from '../rules/crossing';
import { folkSkills, callName, setFolkFangs, setFolkForm } from '../world/folk-fight';
import { LOUD, readTracks, takesTracks } from '../world/senses';
import { an, cap, chebXY } from '../util';
import type { PlaySession } from './session';

/** How far each light held reaches (tiles). */
export const LIGHT_REACH: Record<string, number> = { torch: 7, lantern: 6, glowcap_lamp: 4, candle: 3 };

/** A chance of keeping afloat (in a hundred) below which swimming out into deep water is warned of (water.md, W1). */
const SWIM_SAFE = 60;
/** The most letters shown in a bubble over someone speaking (the log has all of it). */
const BUBBLE_MOST = 90;

/** The map's hooks: moving, the body, the water, doors, traps underfoot, a chunk come. */
export function wireGame(ps: PlaySession): void {
  const game = ps.game;
    // The game's hooks: what slows the wanderer, what they carry for light, what happens as time passes.
    game.crawling = () => !!ps.health()?.crawling();
    game.loadSlow = (st) => {
      // In the saddle, the mount's pace, whatever its rider carries or suffers (game/travel/riding.ts).
      const ride = ps.riding.pace(st);
      return ride !== null ? ride * ps.train.slow() * ps.hauling.slow() : ps.invSlow() * ps.train.slow() * ps.hauling.slow() * (ps.needs()?.slow() ?? 1) * (ps.health()?.slow() ?? 1) * ps.footing.groundSlow() * (game.sneaking ? 1.6 : 1) * ps.magic.haste() * ps.shapes.pace() * ps.alchemy.slow();
    };
    game.mounted = () => (ps.riding.on ? BEASTS[ps.riding.on.kind].art : null);
    game.balks = (x, y, quiet) => ps.riding.balks(x, y, quiet);
    ps.train.words = (b) => (isMount(b.kind) ? ps.riding.words(b) : null);
    game.carriedLight = () => {
      const it = ps.heldLight();
      return Math.max(it ? LIGHT_REACH[it.def] ?? 3 : 0, ps.magic.light());
    };
    game.onTime = (t) => ps.tick(t);
    game.onFence = (x, y) => ps.feats.bump(x, y);
    game.climb = (metres, up, o) => ps.practice.climb(metres, up, ps.invSlow(), o);
    game.climbOdds = (metres, up) => ps.practice.climbOdds(metres, up, ps.invSlow());
    // Craft on the water (game/water/boats.ts; water.md, W2).
    game.craftAt = (x, y) => ps.boats.craftAt(x, y);
    game.craftStep = (nx, ny) => ps.boats.step(nx, ny);
    game.offCraft = (x, y) => ps.boats.steppedOff(x, y);
    // Out into deep water with poor odds: the chance of keeping afloat, and what drags (docs/design/water.md, W1).
    game.swimWarn = () => {
      const a = ps.player, n = ps.needs();
      if (!a || !n) return null;
      const o = { load: ps.invSlow(), airC: n.d.airC };
      const chance = swimChance(a, o);
      if (chance >= SWIM_SAFE) return null;
      const worst = swimMods(a, o).sort((x, y) => x.value - y.value)[0];
      return `The water is deep here. ${worst && worst.value <= -10 ? `With ${worst.why} you` : 'You'} would keep afloat only ${chance < 35 ? 'with great difficulty' : 'with difficulty'} (${chance} in a hundred each stretch)${chance < 35 ? ', and could well drown' : ''}. Walk on again to swim out.`;
    };
    const plain = game.figure();
    game.figure = () => (ps.player ? figureOf(ps.player) : plain);
    // Thorns scratch the legs (actors/health.ts): a small cut that soon clots.
    game.onScratch = () => {
      ps.player?.get(Mood)?.add({ id: 'scratched', text: 'Scratched by thorns', value: -1, until: game.time + 2 * 3600 });
      const h = ps.health();
      h?.hurt({ kind: 'cut', sev: 0.5 + game.dice.random() * 1.2, region: ['legs', 'feet'], cause: 'thorns', now: game.time });
    };
    // Stairs: a stumble when lame, worn out, laden or in the dark.
    game.onClimbed = (up) => ps.body.stairsStumble(up);
    game.beforeWay = (x, y, up) => ps.endless.beforeWay(x, y, up);
    ps.endless.load();
    game.wetAt = (x, y) => ps.footing.wetTile(x, y);
    game.onFooting = (w, running) => ps.footing.step(w, running);
    game.iceAt = (x, y) => ps.footing.iceTile(x, y);
    game.onIce = (x, y, cm, running) => ps.footing.onIce(x, y, cm, running);
    game.onChange = () => ps.redraw();
    // Locked and hidden doors, and traps underfoot (game/below/locks.ts, game/below/hidden.ts).
    game.barred = (x, y, name) => ps.aftermath.bars(x, y) ?? (ps.prison.lockedAt(x, y) ? `${name.startsWith('bars') ? 'The barred gate is locked.' : 'The door is locked and barred from without.'} (Right-click it to pick or force the lock.)` : name === 'door_secret' ? 'A stone wall blocks the way.' : name === 'door_locked' ? ps.labyrinths.bump(x, y) ?? ps.locks.bump(x, y) : name === 'door' ? ps.households.bump(x, y) : null);
    game.levitating = () => ps.magic.levitating();
    // Held and blinded by magic; a bird's form flying, a swimming beast's swimming (Stage M10).
    // (Held under guard where they stand, with no lockup to put them in: game/law/prison.ts.)
    game.heldFast = () => !!ps.player?.get(Magic)?.has('held', game.time) || ps.prison.d?.kind === 'guarded';
    game.snared = () => ps.footholds.holding();
    game.struggle = () => ps.footholds.struggle();
    game.wary = (x, y, z, quiet) => ps.footholds.warn(x, y, z, quiet);
    game.blinded = () => !!ps.player?.get(Magic)?.has('blinded', game.time);
    game.flying = () => ps.shapes.flies();
    game.seeps = () => ps.shapes.seeps();
    // The sky turned by a spell (Stage M14).
    ps.weather.turn = (h, w) => ps.magic.third.turnWeather(h, w);
    game.swimmer = () => ps.shapes.swims();
    game.onShove = (x, y) => ps.hauling.shove(x, y);
    game.onStep = (x, y, z) => {
      // Floating above the floor, the wanderer sets off no trap or glyph underfoot.
      if (!ps.magic.levitating()) {
        ps.hidden.stepped(x, y, z);
        ps.placed.stepped(x, y, z);
        ps.footholds.stepped(x, y, z);
      }
      ps.train.stepped(x, y, z);
      ps.riding.stepped(x, y);
      ps.stock.stepped(x, y, z);
      ps.hauling.stepped(x, y, z);
      if (z === null) {
        ps.wild.stepped(x, y);
        ps.fingerposts.stepped(x, y);
        ps.curses.stepped(x, y);
      }
    };
    // A cursed land heals as its chunks come, once its curse is lifted (game/below/curses.ts).
    ps.map.onAdd = (c) => {
      void ps.curses.heal(c);
      // Ash land and floods afar on the local map (game/weather/hazards.ts).
      ps.hazards.onChunk(c);
      // A besieged town's gates barred, and what is burnt (game/war/aftermath.ts).
      ps.aftermath.lay(c);
    };
}

/** The bubble: the people (seen, bumped, heard, tracked), their fights and the law, the beasts, and the marks on the map. */
export function wireBubble(ps: PlaySession): void {
  const game = ps.game;
    // A way that leads to no level: a way into the deep, or nowhere.
    game.onNowhere = (x, y, nowhere) => {
      const ask = ps.world.deepWay;
      if (!ask) {
        game.say(nowhere);
        return;
      }
      background(ask(x, y, game.z).then((w) => {
        if (w) return ps.deep.take(w);
        game.say(nowhere);
        game.updateHud();
      }), 'the deep');
    };
    // The people kept in the world beyond the worker's: those of events, and those escorted.
    ps.people.extra = () => [...ps.caravanFight.people(), ...ps.deck.people(), ...ps.events.people(), ...ps.aftermath.people(), ...ps.soldiering.people(), ...ps.battles.people(), ...ps.sieges.people(), ...ps.warband.people(), ...ps.reign.people(), ...ps.marriage.people(), ...ps.children.people(), ...ps.kin.people(), ...ps.village.people(), ...ps.village.menHere(), ...ps.quests.wards(), ...ps.menaces.people(), ...ps.cataclysm.master.people(), ...ps.fey.people(), ...ps.hands.people(), ...ps.contracts.people(), ...ps.company.people(), ...ps.neighbours.people(), ...ps.dwellers.people(), ...ps.politics.people(), ...ps.ties.people()];
    ps.people.onChange = () => {
      if (ps.state.mode === 'local') ps.redraw();
    };
    const born = (r: { p: { id: string } }) => ps.cataclysm.master.formOf(r.p.id) ?? ps.fey.formOf(r.p.id);
    game.people = () => (ps.state.mode === 'local' ? [...ps.people.all()].filter((r) => !ps.shapes.hides(r) && !born(r) && !ps.magic.third.unseen(r) && !ps.magic.high.far.isStone(r)) : []);
    game.shapeOf = () => ps.shapes.form()?.species ?? null;
    game.personAt = (x, y, z) => {
      const r = ps.state.mode === 'local' ? ps.people.at(x, y, z) : null;
      return r ? { name: shownName(r, ps.people), lines: residentLines(r, ps.people, game.time) } : null;
    };
    // The senses (world/senses.ts): the wanderer's noises heard by those about, their tracks, and walking into people.
    game.onBump = (x, y, z) => {
      const r = ps.people.at(x, y, z);
      if (!r) return null;
      // A person fighting the wanderer is struck; one yielded, fallen or bound is at their mercy.
      if (r.fight && (r.fight.foe === 'player' || (ps.company.has(r.fight.foe) && r.fight.intent !== 'arrest'))) {
        ps.fights.attack({ kind: 'person', r });
        return '';
      }
      if (r.plight === 'yielded' || r.plight === 'down' || r.plight === 'bound') {
        ps.host.mercy?.(r);
        return '';
      }
      if (r.where === 'asleep') return ps.sleepers.bump(r);
      return ps.people.bumped(game, r);
    };
    ps.people.onWoken = (rs, n) => ps.sleepers.woken(rs, n);
    game.onNoise = (kind, x, y, z, dir) => {
      const gid = game.map.groundAt(x, y, z), gd = GROUND_TILES[gid];
      // Sneaking: much quieter (more so with skill), a door eased on its hinges the most.
      const sneak = ps.player?.get(Skills)?.effective('sneak') ?? 0;
      const hush = (game.sneaking ? (kind === 'door' ? 14 + sneak / 5 : 10 + sneak / 8) : 0) + ps.magic.hush() + ps.cursing.hushAt(game.px, game.py);
      const loud = (kind === 'door' ? LOUD.door : gd?.water ? LOUD.stepWater : takesTracks(gid, true) ? LOUD.stepSoft : LOUD.stepHard) - hush;
      const n = { x, y, z, loud, kind, what: kind === 'door' ? 'a door' : 'footsteps' };
      if (ps.state.mode === 'local') {
        // A house's door opened or shut: the household shuts it again behind the wanderer (game/town/households.ts).
        if (kind === 'door' && z === null) ps.households.touched(x, y);
        ps.people.hearPlayer(game, n);
        if (z === ps.fauna.lv) ps.fauna.hearPlayer(game, n, ps.senses.presence());
        if (kind === 'step') ps.senses.stepped(x, y, z);
      }
      if (kind === 'step' && takesTracks(gid, ps.people.wet)) ps.people.tracks.add(x, y, z, { t: game.time, by: 'player', kind: ps.player?.get(Body)?.d.kind ?? 'human', dir });
      // Bleeding, the wanderer leaves a trail of blood on any ground.
      const bleed = ps.health()?.bleeding() ?? 0;
      if (kind === 'step' && bleed > 30 && game.dice.random() < Math.min(0.9, bleed / 400)) ps.people.tracks.add(x, y, z, { t: game.time, by: 'player', kind: ps.player?.get(Body)?.d.kind ?? 'human', dir, blood: true });
    };
    game.tracksText = (x, y, z) => readTracks(ps.people.tracks.at(x, y, z, game.time), game.time, ps.company.keep.eyes('tracking', ps.player?.get(Skills)?.effective('tracking') ?? 0));
    // Prints are seen by all; the faint signs on firm ground (bent grass, a scuff) by a tracker of 25
    // and over, near at hand (5 tiles, and a tile more for each 10 of Tracking).
    game.tracksOn = (x, y, z) => {
      const ts = ps.people.tracks.at(x, y, z, game.time).filter((t) => !t.blood);
      const plain = ts.filter((t) => !t.faint).length;
      if (plain || !ts.length) return plain;
      const lv = ps.hunt.level();
      return lv >= 25 && Math.hypot(x - game.px, y - game.py) <= 5 + lv / 10 ? -ts.length : 0;
    };
    ps.people.onSee = (text) => game.say(text);
    ps.strife.onStrike = (r, blow) => ps.fights.personBlow(r, blow);
    ps.strife.onSee = (text) => game.say(text);
    ps.strife.onBeast = (r, g) => ps.rescue.beastFight(r, g);
    // A were's bite at another (Stage L1), and a person in a beast's shape fighting with its claws and teeth.
    ps.strife.onFolkBlow = (r, o) => ps.magic.lycan.folk.struck(r, o);
    // A person set on by another (a were, a robber): the watch come against the attacker.
    ps.strife.noticeAt = (r) => noticeAt(ps.senses.presence(), r.p.homeId.startsWith('raid:'));
    ps.strife.lets = (r) => ps.service.lets(r);
    ps.strife.onSetUpon = (victim, by) => {
      // (One of the company answers for themselves: game/party/party-fight.ts.)
      // (Nobody cries out for a robber.)
      if (ps.company.has(victim.p.id) || victim.p.template === 'bandit') return;
      ps.folkLaw.setUpon(victim, by);
      ps.justice.callWatchOn(victim, by);
    };
    // The watch take one who set on another, yielded or fallen, to the court (game/law/folk-law.ts); those in the cells are away.
    ps.strife.onTaken = (w, r) => ps.folkLaw.taken(w, r);
    // A robber robs one who yielded or fell, as the wanderer is robbed (J7).
    ps.strife.onRobFolk = (r, victim) => ps.folkLaw.robbed(r, victim);
    // Whom each goes for, blows and arrows gone astray, and the company among them (docs/design/party.md, P2).
    ps.strife.onDone = (r) => ps.threats.next(r);
    ps.strife.onBreak = (r) => ps.company.fight.breaks(r);
    ps.strife.forgives = (r) => ps.company.mishap(r);
    ps.strife.onShoot = (r, foe) => ps.mishaps.shoot(r, foe);
    ps.strife.onHit = (whom, by) => ps.threats.hit(whom, by);
    ps.strife.onWide = (r, o, blow) => ps.mishaps.wide(r.p.id, r, o, blow, folkSkills(r).weapon);
    ps.strife.wary = (band) => ps.company.following().length > 0 && !dares(band, ps.threats.company());
    ps.fauna.onNextFoe = (a) => ps.threats.nextOf(a);
    // A companion's hand or eye in the wanderer's own work (game/party/party-keep.ts).
    setHelp((a, skill) => (a === ps.player ? ps.company.keep.help(skill) : null));
    game.onSwap = (x, y, z) => ps.company.swap(x, y, z);
    ps.people.hiredAway = (id) => ps.hands.has(id) || ps.marriage.away(id) || ps.kin.has(id) || ps.rule.holds(id) !== undefined || ps.company.has(id) || ps.company.mind.away(id) || ps.menaces.fled(id) || ps.aftermath.fled(id) || ps.cataclysm.fled(id) || ps.deck.on;
    ps.people.keptActor = (id) => ps.company.actor(id) ?? ps.ships.crew.actor(id) ?? ps.company.mind.actor(id);
    ps.people.isAway = (id, t) => ps.folkLaw.isAway(id, t);
    // Beasts set on the people as on the wanderer (Stage J6): those about answer it (game/law/rescue.ts).
    ps.fauna.folkNear = (a, reach) => ps.rescue.folkNear(a, reach);
    ps.fauna.folkAt = (id) => ps.rescue.folkAt(id);
    ps.fauna.onStrikeFolk = (a, id, blow) => ps.rescue.beastBlow(a, id, blow);
    ps.fauna.onSetOnFolk = (a, id) => ps.rescue.beastSetOn(a, id);
    ps.fauna.lets = (sp) => ps.cataclysm.master.spares(sp);
    ps.strife.fightsToDeath = (r) => ps.cataclysm.master.isMaster(r.p.id) || ps.magic.lycan.folk.frenzied(r) || ps.magic.vamp.folk.isVampire(r);
    setFolkForm((id) => ps.cataclysm.master.formOf(id) ?? ps.fey.formOf(id) ?? ps.shapes.personForm(id));
    // A higher vampire's fangs (Stage V2: game/magic/vampfolk.ts).
    setFolkFangs((id) => ps.magic.vamp.folk.fangs(id));
    ps.strife.onDied = (r) => ps.justice.personDied(r, game.isVisible(r.x, r.y) ? `${cap(callName(r, ps.people.opinions))} dies.` : null);
    ps.strife.onRob = (r) => ps.justice.robbed(r);
    // The law keeps a disguise's crimes apart, until it is seen through (game/law/outfits.ts).
    ps.law.who = () => ps.reputation.persona;
    ps.people.opinions.who = () => ps.reputation.persona;
    ps.law.onCrime = (kind, witnesses) => {
      ps.quests.onCrime();
      ps.reputation.crime(kind, witnesses);
      // The company see it, whoever else does (game/party/party-mind.ts).
      ps.did(kind === 'murder' ? 'murder' : kind === 'theft' || kind === 'burglary' || kind === 'livestock' ? 'theft' : kind === 'arson' ? 'arson' : kind === 'heresy' ? 'heresy' : kind === 'witchcraft' || kind === 'sorcery' ? 'sorcery' : 'crime');
    };
    ps.strife.onArrest = (r) => ps.justice.arrest(r);
    // The sick keep to their beds or go to a healer; a town shut keeps its people in (game/sickness/epidemics.ts).
    ps.people.goalFor = (r, T, stop, goal) => ps.epidemics.goalFor(r, T, stop, goal);
    ps.strife.onCallWatch = (r) => ps.justice.callWatch(r, 2);
    ps.strife.onPickpocket = (r) => ps.justice.pickpocket(r);
    // What people say is said in their language (world/speech.ts).
    // A person is named in the telling once they have given their name (game/town/conversation.ts).
    ps.people.voice = (r, line, name) => {
      // (The fey speak anyone's tongue: game/fey/fey.ts.)
      if (ps.fey.isFey(r.p.id)) return `${name === r.p.name ? cap(callName(r, ps.people.opinions)) : name}: "${line}"`;
      const said = speech(r, line, ps.player?.get(Skills), ps.townCulture(), name === r.p.name ? cap(callName(r, ps.people.opinions)) : name, ps.spokenWith.get(r.p.id));
      // And seen, in a bubble over them (from play, 22 December 2026), but in a talk, whose window shows it.
      if (!r.talking) ps.people.onBubble(r, /"([^"]+)"/.exec(said)?.[1] ?? '');
      return said;
    };
    ps.people.onBubble = (r, text) => {
      if (!text || ps.state.mode !== 'local' || !r.present || r.z !== game.z || !game.isVisible(r.x, r.y)) return;
      const t = text.length > BUBBLE_MOST ? `${text.slice(0, BUBBLE_MOST).replace(/\s+\S*$/, '')}...` : text;
      game.effect({ kind: 'bubble', who: r, text: t, ms: Math.min(8000, 2200 + t.length * 55) });
    };
    // The region about them, by name if they know it (game/travel/regions.ts), and the marks of their homesteads.
    game.regionName = () => ps.regions.name();
    game.homeMarks = () => (ps.homesteads.list.length || ps.homesteads.plans.length ? ps.homesteads.marks() : null);
    game.markWords = (x, y) => ps.homesteads.markWords(x, y);
    ps.fauna.personAt = (x, y) => !!ps.people.at(x, y, ps.fauna.lv);
    ps.fauna.onSee = (text) => game.say(text);
    ps.fauna.rabid = (a) => ps.zoonoses.rabid(a);
    // The places below: who lives there now, and who has died (game/below/residents.ts).
    // (A murrain on the herds of the realm thins them: H1, game/economy/realms.ts.)
    ps.fauna.shape = (groups) => ps.realms.thinHerds(ps.residents.shape(groups.some((g) => g.id.startsWith('k:stead:n')) ? groups : [...groups, ...ps.neighbours.groups()]));
    ps.fauna.onKilled = (id) => ps.residents.killed(id);
    ps.fauna.onChange = () => {
      if (ps.state.mode === 'local') ps.redraw();
    };
    // The fauna holds the beasts of one level (world/fauna.ts, lv): the wanderer meets them when on it.
    const beastAt = (x: number, y: number) => (ps.state.mode === 'local' && ps.fauna.lv === game.z ? ps.fauna.at(x, y) : null);
    ps.people.animalAt = (x, y, z) => z === ps.fauna.lv && (ps.fauna.at(x, y)?.alt ?? 1) === 0;
    ps.people.shoo = (x, y) => ps.fauna.shoo(x, y, game);
    game.animals = () => [
      ...(ps.state.mode === 'local' && ps.fauna.lv === game.z ? [...ps.fauna.all()].filter((a) => !ps.magic.third.unseenBeast(a)).map((a) => ({ x: a.x, y: a.y, alt: a.alt, perched: a.perched, facing: a.facing, species: a.s.id, moving: a.state === 'walk' || a.state === 'flee' || a.state === 'chase' || a.state === 'stalk' || a.state === 'drink', sleeping: a.state === 'sleep' })) : []),
      // The wanderer in a beast's form, and people changed into beasts (game/magic/shapes.ts).
      ...(ps.state.mode === 'local' ? ps.shapes.shown().map((b) => ({ x: b.x, y: b.y, alt: 0, perched: false, facing: b.facing, species: b.species, moving: false, sleeping: false })) : []),
      // Those who are of another shape than men (the king of the dead, the fey), and not only for a while.
      ...(ps.state.mode === 'local' ? [...ps.people.all()].filter((r) => r.z === game.z && born(r) && !ps.magic.third.unseen(r)).map((r) => ({ x: r.x, y: r.y, alt: 0, perched: false, facing: r.facing, species: born(r)!.id, moving: r.where === 'walking', sleeping: false })) : []),
      // The wanderer's own beasts and handcart (game/economy/train.ts).
      ...ps.train.shown().map((b) => ({ x: b.x, y: b.y, alt: 0, perched: false, facing: b.facing, species: b.art, moving: false, sleeping: false })),
    ];
    game.coldAt = (x, y) => !!ps.homeWorks.at(x, y);
    // A herb patch noticed, in words (game/field/herbs.ts).
    game.objectWords = (x, y) => (game.z === null ? ps.farms.words(x, y) ?? ps.homeWorks.words(x, y) ?? ps.hamlet.words(x, y) ?? ps.ships.boatWords(x, y) ?? ps.homesteads.pieces.words(x, y) ?? ps.fingerposts.words(x, y) : null) ?? ps.herbs.words(x, y) ?? ps.mining.words(x, y);
    game.animalAt = (x, y) => {
      // The wanderer's own beasts (game/economy/train.ts).
      const own = ps.train.describe(x, y);
      if (own) return own;
      // Their livestock (game/home/livestock.ts).
      const mine = ps.stock.at(x, y);
      if (mine) return ps.stockcraft.look(mine);
      const a = beastAt(x, y);
      return a ? animalLines(a, game.time, ps.zoonoses.sign(a)) : null;
    };
    game.onBumpAnimal = (x, y, quiet) => {
      const a = beastAt(x, y);
      if (!a || a.alt !== 0) return null;
      // A beast fighting the wanderer: walking into it strikes it with the standing aim and blow.
      if (a.fight) {
        if (!quiet) ps.fights.attack({ kind: 'beast', a });
        return true;
      }
      // One led by the wanderer changes places with them (game/home/livestock.ts).
      if (a.led) {
        ps.fauna.shoved(a, game.px, game.py);
        return null;
      }
      return ps.fauna.bumped(game, a);
    };
    // A beast's blow at the wanderer (game/combat.ts), and a beast dead of its wounds.
    ps.fauna.onStrike = (a, blow) => {
      ps.focus.end();
      ps.host.attacked?.(`The ${a.s.name} is on you!`);
      ps.armsDrawn.onAttacked();
      ps.fights.beastBlow(a, blow);
    };
    // Set upon by someone: back to the map at once, from any window (screens/play.ts).
    ps.strife.onAttack = (r, intent) => {
      if (ps.state.mode !== 'local') return;
      ps.focus.end();
      ps.host.attacked?.(intent === 'arrest' ? 'The watch come for you!' : intent === 'rob' ? 'You are set upon by robbers!' : 'You are attacked!');
      // (Not against the watch come to arrest: the blade stays put away.)
      if (intent !== 'arrest') ps.armsDrawn.onAttacked();
      void r;
    };
    ps.fauna.onDied = (s, x, y, seen, lodged) => {
      ps.fights.carcass(s, x, y, seen ? `The ${s.name} sinks down and dies.` : null, undefined, lodged);
      // A dangerous beast or a monster brought down near the wanderer, in sight of people: a name as a fighter (game/law/reputation.ts).
      const size = s.monster ? 2 * (s.monster.tier ?? 1) + 1 : s.diet === 'predator' && (s.size === 'large' || s.size === 'huge') ? 2 : 0;
      if (size && seen && chebXY(x, y, game.px, game.py) <= 3) ps.reputation.deed('warrior', size, ps.justice.seers(x, y, game.z).length, undefined, undefined, size >= 3 ? `killed ${an(s.name)}` : undefined);
    };
    game.bloodOn = (x, y, z) => ps.people.tracks.bloodAt(x, y, z, game.time);
    game.focus = () => ps.focus.shown();
    game.sensed = (x, y) => ps.focus.sensedAt(x, y);
    game.trailAt = (x, y) => ps.hunt.onTrail(x, y);
    ps.traps.install();
    ps.fishing.install();
    ps.shapes.install();
    ps.magic.looseEnds.install();
    // Those who walk on water by magic find their way over it (Stage M17).
    ps.people.walksWater = (r) => ps.magic.looseEnds.walksWater(r);
    ps.devotion.install();
    ps.fires.install();
    // Dark sight by the wanderer's people (docs/design/underworld.md, U1).
    let darkFor: [unknown, number] | null = null;
    game.darkSight = () => {
      const id = ps.player?.get(Identity);
      if (!id) return 0;
      if (darkFor?.[0] !== id) darkFor = [id, DARK_SIGHT[CULTURES[id.d.culture]?.id ?? ''] ?? 0];
      return Math.max(darkFor[1], ps.magic.darkSight(), ps.cataclysm.master.sight(), ps.fey.sight());
    };
    // Through a bonded beast's eyes (Stage M12: A Beast's Eyes).
    game.eyesElsewhere = () => {
      // Or an image of the wanderer (Stage M16: Send a Likeness).
      const e = ps.magic.top.imageAt() ?? ps.servants.bondEyes();
      return e ? { x: e[0], y: e[1], r: BOND_SIGHT } : null;
    };
    game.knownMarks = () => ps.whereabouts.list.map((k) => {
      const [mx, my] = ps.travel.frame.fromLL(k.lon, k.lat);
      return { x: Math.floor(mx / TILE_M), y: Math.floor(-my / TILE_M), r: k.fuzzM / TILE_M };
    });
    game.snareAt = (x, y) => {
      const sn = ps.snares.at(x, y);
      return sn ? (sn.caught ? 'caught' : fresh(sn.bait, game.time) ? 'baited' : 'set') : null;
    };
}
