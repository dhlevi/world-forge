/**
 * Fieldcraft on the local map (docs/design/fieldcraft.md, stage 1): the skill menu, a fire
 * anywhere, and roasting.
 *
 * - **The skill menu.** A right-click on the local map asks what can be done at that tile, each
 *   thing with the skill it uses and, where it cannot be done, why not. Choosing a thing out of
 *   reach walks there first, round what is in the way, stopping if something comes up.
 * - **A fire anywhere** (Survival): on open ground out of doors, with flint and steel and wood: the
 *   firewood and sticks carried, else kindling and deadwood gathered about (a quarter of an hour;
 *   none where nothing grows). A fire is a small camp (game/camping/camp.ts): it burns its fuel, warms,
 *   cooks, and can be made into a full camp (the camp screen tends it).
 * - **Roasting** (Cooking): beside a fire, the raw meat and game carried are roasted whole to carry
 *   and eat later; a fine roasting is a fine dish, a poor one charred, a failure half burnt away,
 *   and a fumble burnt to nothing.
 *
 * Proposed numbers, to tune in play.
 */
import { Riding } from '../travel/riding';
import { Aftermath } from '../war/aftermath';
import { Cataclysms } from '../story/cataclysm';
import { Courts } from '../fey/courts';
import { Traces } from '../events/traces';
import type { DrinkKind } from '../../rules/vampirism';
import { Servants } from '../magic/servants';
import { HighRank } from '../magic/high-rank';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { check, DC, type Grade } from '../../actors/checks';
import { Health } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { Needs } from '../../actors/needs';
import { Traits } from '../../actors/components/index';
import { defOf, itemName, makeItem, type Item } from '../../actors/items/item';
import { findPath } from '../../world/paths';
import { ARMFUL_KG, CAMP_R, campable, inTheDeep, openGround, rateSite, townAt, type CampData } from '../camping/camp';
import { bankFire, feedFire, lightFire, rakeFire } from '../camping/fire';
import { stackFirewood } from '../camping/pitch';
import type { CampCtx } from '../camping/context';
import { FISH } from '../../actors/data/fish';
import { fishIds } from '../../actors/items/defs';
import { carriedAge } from '../../actors/items/spoil';
import type { PlaySession } from '../session';
import { Trapping } from './trapping';
import { Climbing } from './climbing';
import { Feats } from '../combat/feats';
import { shownName } from '../town/person-card';
import { cap, chebXY } from '../../util';
import { Locks } from '../below/locks';
import { Households } from '../town/households';
import { Labyrinths } from '../below/labyrinth';
import { Hidden } from '../below/hidden';
import { GroundHazards } from '../below/ground-hazards';
import { Residents } from '../below/residents';
import { Woodcraft } from './woodcraft';
import { Herbs } from './herbs';
import { Mining } from './mining';
import { Boats } from '../water/boats';
import { Ferries } from '../water/ferries';
import { Diving } from './diving';
import { Devotions } from '../faith/devotion';
import { Fires } from '../weather/fires';
import { Digging } from '../weather/digging';
import { Fishing } from './fishing';
import { Preserving } from './preserving';
import { Earthwork } from './earthwork';
import { Hauling } from './hauling';
import { Farming } from './farming';
import { Stockcraft } from './stockcraft';
import { HomeWorks } from '../home/home-works';
import { Crafting } from '../crafting';
import { COOK_FIRES } from '../../rules/fires';

/** A thing that can be done at a tile, and why not, if it cannot. */
export interface TileAction {
  id: string;
  label: string;
  why?: string | null;
}

/** What each raw food roasts into. */
export const ROASTS: Readonly<Record<string, string>> = {
  raw_meat: 'roast_meat',
  rabbit: 'roast_rabbit',
  // Fish (stage 4): gutted, or roasted whole and the poorer for it.
  ...Object.fromEntries(FISH.flatMap((f) => { const ids = fishIds(f.id); return [[ids.gutted, ids.roast], [ids.raw, ids.roast]]; })),
};

/** Minutes to roast: to set up the spit, and for each piece. */
const ROAST_MIN = 20, ROAST_EACH_MIN = 10;

/** How a roasting turns out: the dish's quality, and the share of it left. */
const ROASTED: Record<Grade, { quality: Item['quality']; keep: number; text: string }> = {
  fine: { quality: 'fine', keep: 1, text: 'roasted to a turn, crisp and juicy' },
  success: { quality: 'common', keep: 1, text: 'roasted through' },
  near: { quality: 'poor', keep: 1, text: 'roasted, if somewhat charred' },
  fail: { quality: 'poor', keep: 0.5, text: 'half burnt away before it is done' },
  fumble: { quality: 'poor', keep: 0, text: 'burnt to cinders' },
};

/** Kilograms of firewood a stout stick gives. */
const STICK_KG = 0.6;

export class Fieldcraft {
  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }

  /** The camp's context for the camping rules (game/camping/). */
  private ctx(): CampCtx | null {
    const a = this.s.player;
    if (!a) return null;
    return {
      game: this.g,
      actor: a,
      say: (t) => this.s.say(t),
      mood: (m, hours) => this.s.world.bus.send('actor.moodlet', { ...m, until: this.g.time + hours * 3600 }, { to: a.id }),
      season: () => (this.s.sky.snowCm >= 10 ? 'winter' : this.s.sky.season),
      herbs: (skill, season, grade, rnd) => this.s.alchemy.gather(skill, season, grade, rnd),
      sleep: (hours, quality, onHour) => this.s.body.sleep(hours, quality, { onHour }),
      familiarWatch: () => this.s.servants.watching(),
      company: { hands: () => this.s.company.keep.hands(), watched: () => this.s.company.keep.watched(), words: () => this.s.company.keep.watchWords(), supper: () => this.s.company.keep.supper(), fireside: (n) => this.s.company.mind.fireside(n), camped: (fire) => this.s.company.mind.saw(fire ? 'fireside' : 'coldcamp', fire ? 0.5 : 1) },
    };
  }

  /** Steps from the wanderer to a tile (king's moves). */
  private dist(x: number, y: number): number {
    return chebXY(x, y, this.g.px, this.g.py);
  }

  private objName(x: number, y: number): string {
    return this.g.map.objectName(x, y, this.g.z);
  }

  /** A lit fire at a tile or beside the wanderer. */
  private fireBeside(): [number, number] | null {
    const g = this.g;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (COOK_FIRES.has(this.objName(g.px + dx, g.py + dy)) && !this.s.homeWorks.at(g.px + dx, g.py + dy)) return [g.px + dx, g.py + dy];
    return null;
  }

  /** The raw food carried that can be roasted. */
  roastable(): Item[] {
    return (this.inv?.d.items ?? []).filter((i) => ROASTS[i.def]);
  }

  /** What can be done at a tile, for the skill menu. */
  actions(x: number, y: number): TileAction[] {
    const g = this.g, s = this.s;
    if (s.state.mode !== 'local' || !g.map.loaded(x, y)) return [];
    const out: TileAction[] = this.whoActions(x, y);
    const d = this.dist(x, y);
    const gd = GROUND_TILES[g.map.groundAt(x, y, g.z)];
    const on = this.objName(x, y);
    // Out of doors on the land, or on the natural floor of the deep (game/camping/camp.ts, openGround).
    const outdoors = !!gd && openGround(g, x, y);
    const seen = g.isVisible(x, y);
    if (d > 0 && g.map.passable(x, y)) out.push({ id: 'walk', label: 'Walk here' });
    // Fire: a camp's fire there, or a new one.
    const camp = g.z === null || inTheDeep(g) ? g.camps.at(x, y) : undefined;
    if (camp && camp.x === x && camp.y === y) {
      if (camp.fire.banked) out.push({ id: 'rake', label: 'Rake up the banked fire' });
      else if (camp.fire.lit) {
        out.push({ id: 'feed', label: 'Build up the fire', why: camp.wood < 0.5 && !this.fuelCarried() ? 'There is no wood stacked, and you carry none.' : null });
        out.push({ id: 'bank', label: 'Bank the fire' });
      }
      else out.push({ id: 'relight', label: 'Light the fire (Survival)', why: this.whyNoFireKit() });
      out.push({ id: 'camp', label: 'Tend the camp' });
    } else if (outdoors && !gd.water) {
      out.push({ id: 'fire', label: 'Light a fire here (Survival)', why: this.whyNoNewFire(x, y) });
    }
    // Roasting beside a fire.
    if ((COOK_FIRES.has(on) && !s.homeWorks.at(x, y)) || (camp && camp.x === x && camp.y === y && camp.fire.lit)) {
      const n = this.roastable().length;
      out.push({ id: 'roast', label: 'Roast the raw meat and game you carry (Cooking)', why: n ? null : 'You carry nothing raw to roast.' });
    }
    // Gathering about it, tracks on it, a snare on it, water.
    if (outdoors) out.push({ id: 'gather', label: 'Gather sticks and stones (Survival)' });
    if (seen && g.tracksText(x, y, g.z)) out.push({ id: 'tracks', label: 'Read the tracks (Tracking)' });
    if (seen && s.hunt.beastTrack(x, y)) out.push({ id: 'follow', label: 'Follow the trail (Tracking)' });
    if (outdoors && !gd.water && g.map.passable(x, y)) out.push({ id: 'snare', label: s.snares.at(x, y) ? 'Take up the snare' : 'Set a snare here (Trapping)', why: s.snares.at(x, y) || this.inv?.d.items.some((i) => i.def === 'snares') ? null : 'You have no snare wire.' });
    if (on === 'notice_board') {
      const site = s.settlementSite();
      out.push({ id: 'notices', label: 'Look at the notice board', why: !site ? 'You are still looking it over. Try again in a moment.' : null });
    }
    if (gd?.water || on === 'well' || on === 'fountain') {
      out.push({ id: 'drink', label: 'Drink, and fill your waterskins' });
      out.push({ id: 'wash', label: 'Wash' });
    } else if (outdoors && g.wetAt(x, y) === 'puddle') out.push({ id: 'drink', label: 'Drink from the puddle', why: d > 1 ? 'Go to the puddle first.' : null });
    // Felling and stakes (game/field/woodcraft.ts), pits and fences (game/field/trapping.ts; stage 3).
    out.push(...s.climbing.actions(x, y), ...s.feats.actions(x, y), ...s.locks.actions(x, y), ...s.households.actions(x, y), ...s.labyrinths.actions(x, y), ...s.hidden.actions(x, y), ...s.footholds.actions(x, y), ...s.servants.actions(x, y), ...s.magic.high.actions(x, y), ...s.residents.actions(x, y), ...s.cataclysm.actions(x, y), ...s.fey.courts.actions(x, y), ...s.traces.actions(x, y), ...s.aftermath.actions(x, y), ...s.riding.actions(x, y), ...s.wood.actions(x, y), ...s.herbs.actions(x, y), ...s.mining.actions(x, y), ...s.boats.actions(x, y), ...s.ferries.actions(x, y), ...s.diving.actions(x, y), ...s.devotion.actions(x, y), ...s.fires.actions(x, y), ...s.digging.actions(x, y), ...s.traps.actions(x, y), ...s.fishing.actions(x, y), ...s.preserve.actions(x, y), ...s.homesteads.actions(x, y), ...s.earthwork.actions(x, y), ...s.stockcraft.actions(x, y), ...s.homeWorks.actions(x, y), ...s.farms.actions(x, y), ...s.hauling.actions(x, y), ...s.crafting.actions(x, y), ...(x === s.game.px && y === s.game.py ? s.quests.fieldActions() : []));
    return out;
  }

  /**
   * What can be done to the person (or beast) on a tile (from play, 30 November 2026): talk, look
   * them over, try their purse (Sleight of hand), fight them, or, at the wanderer's mercy, choose
   * what becomes of them. First in the skill menu.
   */
  private whoActions(x: number, y: number): TileAction[] {
    const g = this.g, s = this.s, out: TileAction[] = [];
    if (x === g.px && y === g.py) return out;
    const r = s.people.at(x, y, g.z);
    if (r) {
      // "the old woman" mid-sentence, or their name once known.
      const nm = shownName(r, s.people), name = /^(A|An|The) /.test(nm) ? `${nm.charAt(0).toLowerCase()}${nm.slice(1)}` : nm;
      const mercy = r.plight === 'yielded' || r.plight === 'down' || r.plight === 'bound';
      if (mercy) out.push({ id: 'p:mercy', label: `Deal with ${name} (at your mercy)` });
      else out.push({ id: 'p:talk', label: `Talk to ${name}`, why: r.where === 'asleep' ? 'They are asleep.' : null });
      if (!mercy && r.where === 'asleep') out.push({ id: 'p:wake', label: `Wake ${name}` });
      out.push({ id: 'p:look', label: `Look ${name} over` });
      if (!mercy) out.push({ id: 'p:pick', label: `Pick ${name}'s pocket (Sleight of hand: ${s.justice.pickChance(r)} in 100)`, why: s.justice.whyNoPick(r) });
      // A child is spared harm unless the game's content says otherwise (game/content.ts).
      const spare = s.spared(r) ? 'You will not raise a hand to a child.' : null;
      if (!mercy) out.push({ id: 'p:fight', label: r.fight?.foe === 'player' ? `Fight ${name}` : `Strike ${name} (an assault, if seen)`, why: spare });
      // One of the cursed the wanderer knows for what they are: cried out to all about (game/magic/sightings.ts).
      const ck = s.magic.sightings.kindOf(r);
      if (ck && !s.magic.sightings.outed(r.p.id, ck) && (ck === 'vampire' ? s.magic.vamp.folk.known(r) : s.magic.lycan.folk.known(r)) && s.justice.settlement()) {
        out.push({ id: 'p:cry', label: `Cry out that ${name} is ${ck === 'vampire' ? 'a vampire' : 'a were'}` });
      }
      // A vampire known for one, asleep: the stake (Stage V2).
      if (!mercy && r.where === 'asleep' && s.magic.vamp.folk.known(r)) out.push({ id: 'p:stake', label: `Drive a stake through ${name}'s heart`, why: s.magic.vamp.folk.whyNoStake(r) });
      // A vampire's drinking (Stage V1): of the sleeping, and asking the willing.
      if (s.magic.vamp.vampire() && !mercy) {
        if (r.where === 'asleep') for (const o of s.magic.vamp.options(r)) out.push({ id: `p:v-${o.act}`, label: `${o.label} as ${r.p.female ? 'she' : 'he'} sleeps`, why: o.why ?? spare });
        else out.push({ id: 'p:v-ask', label: `Ask ${name} to let you drink`, why: s.magic.vamp.willing(r) ?? spare });
      }
      // One of the company (game/party/party.ts), hurt: tended; a foe: the company set on them.
      if (s.company.has(r.p.id) && r.actor.get(Health)?.d.wounds.length && !mercy) out.push({ id: 'p:tend', label: `Tend ${name}'s wounds (Medicine)` });
      if (s.company.following().some((c) => c.p.id !== r.p.id) && (s.company.has(r.p.id) || s.quests.companions().some((p) => p.id === r.p.id))) out.push({ id: 'p:guard', label: `Have your company guard ${name}` });
      if (s.company.following().length && !s.company.has(r.p.id) && !mercy) out.push({ id: 'p:seton', label: `Set your company on ${name}`, why: s.company.fight.whyNot(r.p.id) });
      // A shove (game/combat/feats.ts): off a ledge, into the water, or only back a step.
      if (!spare && (!mercy || r.plight === 'down')) out.push({ id: 'p:shove', label: `Shove ${name}${r.fight?.foe === 'player' ? '' : ' (an assault, if seen)'} (Athletics: ${s.feats.shoveChance({ kind: 'person', r })} in 100)` });
      return out;
    }
    const a = s.fauna.at(x, y);
    if (a && !a.health?.dead && g.isVisible(x, y)) {
      if (g.z === null) out.push({ id: 'b:fight', label: `Fight the ${a.s.name}` });
      const f = { kind: 'beast' as const, a };
      if (s.company.following().length) out.push({ id: 'b:seton', label: `Set your company on the ${a.s.name}` });
      out.push({ id: 'b:shove', label: `Shove the ${a.s.name} (Athletics: ${s.feats.shoveChance(f)} in 100)`, why: s.feats.whyNoShove(f) });
    }
    return out;
  }

  /** Does one of `whoActions`, walking beside them first (but to look them over). */
  private async whoAct(id: string, x: number, y: number): Promise<void> {
    const s = this.s, g = this.g;
    if (id === 'p:guard') {
      const r = s.people.at(x, y, g.z);
      if (r) s.company.fight.give('defend', undefined, r.p.id);
      g.refresh();
      return;
    }
    if (id === 'b:seton' || id === 'p:seton') {
      const a = id === 'b:seton' ? s.fauna.at(x, y) : null, o = a ? null : s.people.at(x, y, g.z), who = a ? `b:${a.id}` : o?.p.id;
      if (!who) return g.say('There is nothing there now.');
      s.company.fight.give('attack', undefined, who);
      g.refresh();
      return;
    }
    if (id === 'b:fight' || id === 'b:shove') {
      const a = s.fauna.at(x, y);
      if (!a || !(await this.reach(x, y, false))) return;
      if (id === 'b:fight') s.host.fight?.({ kind: 'beast', a });
      else s.feats.shove({ kind: 'beast', a });
      return;
    }
    const r = s.people.at(x, y, g.z);
    if (!r) return g.say('There is nobody there now.');
    if (id === 'p:look') return s.host.lookAt?.(x, y);
    if (!(await this.reach(x, y, false))) return;
    // They may have moved while the wanderer came.
    if (r.z !== g.z || chebXY(r.x, r.y, g.px, g.py) > 1) return g.say(`${cap(shownName(r, s.people))} has moved off.`);
    if (id === 'p:talk') s.talking.to(r.x - g.px, r.y - g.py);
    else if (id === 'p:wake') s.sleepers.wake(r);
    else if (id === 'p:pick') s.justice.pickPocket(r);
    else if (id === 'p:mercy') s.host.mercy?.(r);
    else if (id === 'p:tend') {
      g.say(s.justice.mercy(r, 'tend'));
      g.refresh();
    }
    else if (id === 'p:stake') g.say(s.magic.vamp.folk.stake(r));
    else if (id === 'p:cry') {
      const ck = s.magic.sightings.kindOf(r);
      if (ck) s.magic.sightings.out(r, ck, `is named by you before all`);
    }
    else if (id === 'p:v-ask') g.say(s.magic.vamp.ask(r));
    else if (id.startsWith('p:v-')) g.say(s.magic.vamp.drink(r, id.slice(4) as DrinkKind));
    else if (id === 'p:fight') s.host.fight?.({ kind: 'person', r });
    else if (id === 'p:shove') s.feats.shove({ kind: 'person', r });
  }

  /** Does a thing at a tile, walking there first if need be. */
  async act(id: string, x: number, y: number): Promise<void> {
    const s = this.s, g = this.g;
    if (id.startsWith('p:') || id.startsWith('b:')) {
      await this.whoAct(id, x, y);
      g.updateHud();
      g.refresh();
      s.redraw();
      return;
    }
    // Onto the tile itself for a snare or a walk; beside it for the rest.
    const onto = id === 'walk' || id === 'snare' || id === 'stakes' || id === 'gut' || id === 'fishspear' || id === 'salt' || id === 'rack';
    if (id !== 'tracks' && id !== 'follow' && id !== 'lookout' && id !== 'search' && id !== 'home:manage' && id !== 'home:build' && id !== 'home:where' && id !== 'leap' && !Servants.IDS.has(id) && !HighRank.IDS.has(id) && !(await this.reach(x, y, onto))) return;
    if (Servants.IDS.has(id)) await s.servants.act(id, x, y);
    if (HighRank.IDS.has(id)) await s.magic.high.act(id, x, y);
    if (Climbing.IDS.has(id)) await s.climbing.act(id, x, y);
    if (Feats.IDS.has(id)) await s.feats.act(id, x, y);
    if (Locks.IDS.has(id)) await s.locks.act(id, x, y);
    if (Households.IDS.has(id)) await s.households.act(id, x, y);
    if (Labyrinths.IDS.has(id)) await s.labyrinths.act(id, x, y);
    if (Hidden.IDS.has(id)) await s.hidden.act(id, x, y);
    if (GroundHazards.IDS.has(id)) await s.footholds.act(id, x, y);
    if (Residents.IDS.has(id)) await s.residents.act(id, x, y);
    if (Cataclysms.IDS.has(id)) await s.cataclysm.act(id);
    if (Courts.IDS.has(id)) s.fey.courts.act(id);
    if (Traces.IDS.has(id)) await s.traces.act(id, x, y);
    if (Riding.IDS.has(id)) await s.riding.act(id, x, y);
    if (Aftermath.IDS.has(id)) s.aftermath.act(id, x, y);
    if (Woodcraft.IDS.has(id)) await s.wood.act(id, x, y);
    if (Herbs.IDS.has(id)) await s.herbs.act(id, x, y);
    if (Mining.IDS.has(id)) await s.mining.act(id, x, y);
    if (Boats.IDS.has(id)) await s.boats.act(id, x, y);
    if (Ferries.IDS.has(id)) await s.ferries.act(id, x, y);
    if (Diving.IDS.has(id)) await s.diving.act(id, x, y);
    if (Devotions.IDS.has(id)) s.devotion.act(id);
    if (Fires.IDS.has(id)) s.fires.act(id, x, y);
    if (Digging.IDS.has(id)) await s.digging.act(id, x, y);
    if (Trapping.IDS.has(id)) await s.traps.act(id, x, y);
    if (Fishing.IDS.has(id)) await s.fishing.act(id, x, y);
    if (Preserving.IDS.has(id)) await s.preserve.act(id, x, y);
    if (id.startsWith('home:')) await s.homesteads.act(id, x, y);
    if (Stockcraft.PREFIXES.test(id)) await s.stockcraft.act(id, x, y);
    if (id.startsWith(HomeWorks.PREFIX)) await s.homeWorks.act(id, x, y);
    if (id.startsWith(Farming.PREFIX)) await s.farms.act(id, x, y);
    if (Hauling.IDS.has(id)) await s.hauling.act(id, x, y);
    if (Earthwork.IDS.has(id)) await s.earthwork.act(id, x, y);
    if (Crafting.IDS.has(id)) await s.crafting.act(id, x, y);
    if (id.startsWith('quest:')) await s.quests.fieldAct(id);
    if (id === 'notices') {
      const site = s.settlementSite();
      if (site) s.host.notices?.(site);
    }
    switch (id) {
      case 'walk':
        break;
      case 'fire':
        await this.newFire(x, y);
        break;
      case 'relight':
      case 'feed': {
        const c = this.ctx(), camp = g.camps.at(x, y);
        if (!c || !camp) return;
        stackFirewood(c, camp);
        this.burnSticks(camp);
        if (id === 'relight') this.layWood(camp);
        s.say((id === 'feed' ? feedFire(c, camp) : lightFire(c, camp)).text);
        break;
      }
      case 'camp':
        s.host.showCamp?.();
        break;
      case 'bank':
      case 'rake': {
        const c = this.ctx(), camp = g.camps.at(x, y);
        if (!c || !camp) return;
        s.say((id === 'bank' ? bankFire(c, camp) : rakeFire(c, camp)).text);
        break;
      }
      case 'roast':
        await this.roast();
        break;
      case 'gather':
        await s.gather();
        break;
      case 'follow':
        await s.hunt.follow(x, y);
        break;
      case 'tracks':
        s.say(g.tracksText(x, y, g.z) || 'You make out no tracks there.');
        break;
      case 'snare':
        s.snareHere();
        break;
      case 'drink':
        s.body.drinkHere();
        break;
      case 'wash':
        s.body.washHere();
        break;
    }
    g.updateHud();
    g.refresh();
    s.redraw();
  }

  /**
   * Walks to a tile (`onto`) or beside it, on a way found round what is in the way: step by step,
   * stopping if a step cannot be taken. Returns whether the wanderer got there.
   */
  /** A walk under way (the skill menu's): stopped by any key or click. */
  private walking: { cancel: boolean } | null = null;
  /** Milliseconds between the steps of a walk, so that each is seen (none in the tests). */
  stepMs = 110;

  /** Whether a walk or a spell of work is under way. */
  get busy(): boolean {
    return !!this.walking;
  }

  /**
   * Runs in a direction (from play, 27 November 2026): a step at a time, each shown, faster for a
   * nimble wanderer (agility), stopping as a run does (game/game.ts, runStep), when a beast or a
   * person comes into sight that was not in sight before, on danger, or at any key or click.
   */
  async run(dx: number, dy: number): Promise<void> {
    const g = this.g, s = this.s;
    this.cancelWalk();
    const job = { cancel: false };
    this.walking = job;
    const seen = (): Set<string> => {
      const out = new Set<string>();
      for (const a of s.fauna.all()) if (g.z === null && g.isVisible(a.x, a.y)) out.add(a.id);
      for (const r of s.people.all()) if (r.z === g.z && g.isVisible(r.x, r.y)) out.add(r.p.id);
      return out;
    };
    const before = seen();
    const agility = s.player?.get(Traits)?.get('agility') ?? 10;
    const ms = this.stepMs > 0 ? Math.max(35, Math.min(110, 75 - (agility - 10) * 4)) : 0;
    try {
      for (let n = 0; n < 60; n++) {
        if (!g.runStep(dx, dy, n)) break;
        g.refresh();
        s.redraw();
        const now = seen();
        if ([...now].some((id) => !before.has(id))) break;
        if (this.danger() || job.cancel || s.state.dead) break;
        if (ms) await new Promise((r) => setTimeout(r, ms));
        if (job.cancel) break;
      }
    } finally {
      if (this.walking === job) this.walking = null;
      g.refresh();
      s.redraw();
    }
  }

  /** Game seconds a step of work (longer for a long spell, so that it does not drag), and the least milliseconds a step is shown (none when walks take none: the tests). */
  static stepFor(seconds: number): number {
    return seconds > 4 * 3600 ? 300 : seconds > 90 * 60 ? 120 : 60;
  }
  workMs = 35;
  /** Work begun and stopped part way, to go on with (by what and where: "dig:12,40"), in game seconds done. */
  readonly progress = new Map<string, number>();

  /**
   * A spell of work taking game time (fieldcraft.md, from play, 27 November 2026): a minute at a
   * time (two or five in a long spell), the world going on about the wanderer and shown, until it is done, `each` says to stop,
   * the player stops it (any key or click), or danger does (a beast or a person set on harm close
   * by, hunger, thirst, cold or weariness past bearing, bleeding, falling senseless). Work with a
   * `key` stopped part way is kept, to go on with later from where it was left.
   */
  async work(seconds: number, label: string, o: { key?: string; each?: (done: number) => boolean | void } = {}): Promise<{ done: boolean; spent: number; why: string | null }> {
    const g = this.g, s = this.s;
    this.cancelWalk();
    const job = { cancel: false };
    this.walking = job;
    const from = o.key ? Math.min(seconds, this.progress.get(o.key) ?? 0) : 0;
    let done = from, why: string | null = null, stopped = false;
    g.hud.task = label;
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const pause = (ms: number) => new Promise<void>((r) => (this.stepMs > 0 && ms > 0 ? setTimeout(r, ms) : this.stepMs > 0 ? setTimeout(r, 0) : r()));
    const per = Fieldcraft.stepFor(seconds);
    try {
      while (done < seconds) {
        const t0 = now();
        const step = Math.min(per, seconds - done);
        g.time += step;
        g.activity = 'work';
        done += step;
        g.updateHud();
        s.redraw();
        if (o.each?.(done) === false) {
          stopped = true;
          break;
        }
        why = this.danger();
        if (why || job.cancel || s.state.dead) break;
        // Shown at least so long; a step that took longer to work out is not held back more.
        await pause(this.workMs - (now() - t0));
        if (job.cancel) break;
      }
    } finally {
      if (this.walking === job) this.walking = null;
      g.hud.task = null;
    }
    const finished = done >= seconds || stopped;
    if (o.key) {
      if (finished) this.progress.delete(o.key);
      else this.progress.set(o.key, done);
    }
    if (!finished) {
      const mins = Math.round((done - from) / 60);
      s.say(`${why ? `${why} ` : ''}You stop after ${mins >= 90 ? `${Math.round(mins / 30) / 2} hours` : `${mins} minute${mins === 1 ? '' : 's'}`}${o.key ? '; the work can be taken up again where you left it' : ''}.`);
    }
    return { done: finished, spent: done - from, why };
  }

  /**
   * What makes the wanderer stop work: a beast fighting or one that could hurt them close by and
   * seen, a person fighting them, hunger, thirst, cold or weariness past bearing, bad bleeding.
   */
  danger(): string | null {
    const g = this.g, s = this.s;
    if ([...s.people.all()].some((r) => r.fight?.foe === 'player' && chebXY(r.x, r.y, g.px, g.py) <= 12)) return 'You are set upon!';
    if (g.z === null) for (const b of s.fauna.all()) {
      const d = Math.hypot(b.x - g.px, b.y - g.py);
      if (b.fight || (d <= 10 && g.isVisible(b.x, b.y) && !b.health?.dead && (b.s.temper === 'aggressive' || (b.s.diet === 'predator' && b.s.size !== 'small' && b.s.size !== 'tiny')))) return `A ${b.s.name} is close by.`;
    }
    // An alarm the wanderer set has rung (game/magic/placed.ts).
    const alarm = s.placed.takeAlarm();
    if (alarm) return alarm;
    const n = s.player?.get(Needs), h = s.player?.get(Health);
    if (h && (h.bleeding() > 150 || h.senseless())) return 'You are bleeding badly.';
    if (n) {
      if (n.d.fatigue >= 95) return 'You are worn out.';
      if (n.d.heat <= -45) return 'You are chilled through.';
      if (n.d.hydrated < 15) return 'You are parched.';
      if (n.d.nourish < 15 && n.d.stomachKcal < 50) return 'You are faint with hunger.';
    }
    return null;
  }

  /** Stops a walk under way (a key pressed, a click). */
  cancelWalk(): void {
    if (this.walking) this.walking.cancel = true;
  }

  /**
   * Walks to a tile (`onto`) or beside it, on a way found round what is in the way: a step at a
   * time, each shown, stopping if a step cannot be taken, `stop` says so, or the player stops it.
   * Returns whether the wanderer got there.
   */
  async reach(x: number, y: number, onto: boolean, stop?: () => boolean): Promise<boolean> {
    const g = this.g;
    const there = () => (onto ? g.px === x && g.py === y : this.dist(x, y) <= 1);
    if (there()) return true;
    this.cancelWalk();
    // The tile itself, or the open tiles about it, nearest the wanderer first.
    const goals: [number, number][] = [];
    if (g.map.passableAt(x, y, g.z)) goals.push([x, y]);
    if (!onto) {
      const about: [number, number, number][] = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && g.map.passableAt(x + dx, y + dy, g.z)) about.push([x + dx, y + dy, Math.hypot(x + dx - g.px, y + dy - g.py)]);
      goals.push(...about.sort((a, b) => a[2] - b[2]).map(([a, b]): [number, number] => [a, b]));
    }
    const job = { cancel: false };
    this.walking = job;
    const pause = () => new Promise<void>((r) => (this.stepMs > 0 ? setTimeout(r, this.stepMs) : r()));
    try {
      for (const [gx, gy] of goals.slice(0, 4)) {
        const path = findPath(g.map, { x: g.px, y: g.py, z: g.z }, { x: gx, y: gy, z: g.z }, 4000);
        if (!path) continue;
        for (const st of path) {
          if (st.z !== g.z || job.cancel || this.s.state.dead) break;
          const dx = st.x - g.px, dy = st.y - g.py;
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== 1) break;
          // A shut door on the way is opened by walking into it, and then walked through.
          if (!g.move(dx, dy)) break;
          if (g.px !== st.x || g.py !== st.y) {
            if (!g.move(dx, dy) || g.px !== st.x || g.py !== st.y) break;
          }
          g.refresh();
          this.s.redraw();
          if (there() || stop?.()) break;
          await pause();
        }
        if (there() || stop?.() || job.cancel) return there();
        break;
      }
      if (!there()) g.say('You cannot find a way there.');
      return there();
    } finally {
      if (this.walking === job) this.walking = null;
    }
  }

  // ---- Fire ----------------------------------------------------------------------------------------

  private fuelCarried(): boolean {
    return !!this.inv?.d.items.some((i) => i.def === 'firewood' || i.def === 'stick');
  }

  private whyNoFireKit(): string | null {
    return this.inv?.d.items.some((i) => i.def === 'flint') ? null : 'You have nothing to light a fire with.';
  }

  /** Why a new fire cannot be made at a tile, or null. */
  whyNoNewFire(x: number, y: number): string | null {
    const g = this.g;
    if (g.z !== null && !inTheDeep(g)) return 'Fires are for making out of doors, on the ground.';
    if (!openGround(g, x, y)) return 'A fire needs open ground: bare rock or earth, not a floor.';
    const town = townAt(g, x, y);
    if (town) return `No fires are made in the streets of ${town.name}: go beyond its walls.`;
    if (!campable(g, x, y)) return 'There is no room for a fire there: it needs open, dry ground off the road.';
    if (g.camps.list.some((c) => (c.z ?? null) === g.z && chebXY(c.x, c.y, x, y) <= CAMP_R)) return 'You have a fire-place close by already.';
    const kit = this.whyNoFireKit();
    if (kit) return kit;
    if (!this.fuelCarried() && !this.s.burnables.woodAt(x, y) && rateSite(g, x, y).wood < 0.05) return 'There is nothing here to burn, and you carry no wood.';
    return null;
  }

  /** Puts the sticks carried on a camp's woodpile. */
  private burnSticks(camp: CampData): void {
    const inv = this.inv;
    if (!inv) return;
    for (const it of [...inv.d.items]) if (it.def === 'stick') {
      camp.wood += STICK_KG * it.qty;
      inv.drop(it.uid);
    }
    this.g.camps.showWood(this.g, camp);
  }

  /** Wood already lying where the fire is laid goes to making it (the rest of the heap burns once it is lit: game/field/burnables.ts). */
  private layWood(camp: CampData): void {
    if (camp.wood < ARMFUL_KG) camp.wood += this.s.burnables.takeWood(camp.x, camp.y, ARMFUL_KG - camp.wood);
    this.g.camps.showWood(this.g, camp);
  }

  /** Makes a fire at a tile: a small camp, with the wood carried or gathered about, and lights it. */
  private async newFire(x: number, y: number): Promise<void> {
    const why = this.whyNoNewFire(x, y), c = this.ctx();
    if (why || !c) {
      if (why) this.s.say(why);
      return;
    }
    const g = this.g;
    const site = rateSite(g, x, y);
    // Kindling and deadwood from about the place, first, if too little is carried.
    const carried = (this.inv?.d.items ?? []).reduce((kg, i) => kg + (i.def === 'firewood' ? 3 * i.qty : i.def === 'stick' ? STICK_KG * i.qty : 0), 0) + this.s.burnables.woodAt(x, y);
    const gather = carried < 2 && site.wood >= 0.05;
    if (gather && !(await this.work(15 * 60, 'Gathering kindling and deadwood')).done) return;
    const camp = g.camps.make(g, x, y, site);
    stackFirewood(c, camp);
    this.burnSticks(camp);
    this.layWood(camp);
    if (gather) {
      const r = check(c.actor, 'survival', { difficulty: DC.trivial + Math.round((1 - site.wood) * 20), now: g.time });
      const kg = Math.round(({ fine: 4, success: 3, near: 2, fail: 1.2, fumble: 0.6 } as Record<Grade, number>)[r.grade] * (0.4 + 0.6 * site.wood) * 10) / 10;
      camp.wood += kg;
      g.camps.showWood(g, camp);
    }
    const r = lightFire(c, camp);
    this.s.say(r.ok ? `You make a fire here. ${r.text}` : `You lay a fire here, but cannot get it to light. ${r.text}`);
  }

  // ---- Roasting --------------------------------------------------------------------------------------

  /** Roasts the raw food carried at a fire beside: each piece by a Cooking check. */
  async roast(): Promise<void> {
    const g = this.g, a = this.s.player, inv = this.inv;
    if (!a || !inv) return;
    if (!this.fireBeside() && !g.camps.at(g.px, g.py)?.fire.lit) {
      g.say('You need a fire to roast over.');
      return;
    }
    const list = this.roastable();
    if (!list.length) {
      g.say('You carry nothing raw to roast.');
      return;
    }
    const pieces = list.reduce((n, it) => n + it.qty, 0);
    if (!(await this.work((ROAST_MIN + ROAST_EACH_MIN * Math.min(pieces, 10)) * 60, 'Roasting at the fire')).done) return;
    const said: string[] = [];
    for (const it of list) {
      const r = check(a, 'cooking', { difficulty: DC.easy, now: g.time });
      const how = ROASTED[r.grade];
      const name = itemName(it);
      inv.drop(it.uid);
      const keep = how.keep >= 1 ? it.qty : Math.floor(it.qty * how.keep);
      const uses = it.uses ?? defOf(it).uses;
      if (keep > 0 || (how.keep > 0 && (uses ?? 1) > 1)) {
        // A fish roasted ungutted is the poorer for it.
        const whole = /^fish_/.test(it.def);
        const out = makeItem(ROASTS[it.def], { qty: Math.max(1, keep), quality: whole && how.quality !== 'poor' ? (how.quality === 'fine' ? 'common' : 'poor') : how.quality });
        if (it.kg !== undefined) out.kg = Math.round(it.kg * 0.75 * 100) / 100;
        // Roasting does not make old meat new: the roast is as far on as what went on the fire.
        const aged = carriedAge(it.def, it.aged, out.def);
        if (aged !== undefined) out.aged = aged;
        if (it.qty === 1 && how.keep < 1 && uses) out.uses = Math.max(1, Math.floor(uses * how.keep));
        else if (uses !== undefined && it.qty === 1) out.uses = uses;
        if (inv.stow(out)) g.ground.put(g.px, g.py, [out]);
      }
      said.push(`the ${name}, ${how.text}`);
    }
    this.s.say(`You roast ${said.join('; ')}.`);
    this.s.player?.changed();
  }
}
