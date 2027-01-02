/**
 * What a place of a town or village offers, as a scene (docs/design/navigation.md, Cities and
 * towns; backlog I5 and I8): its description and its deeds (a meal, a room or a bath at an inn, a
 * drink and the talk at a tavern, prayer, the goods of a market or shop, the bathhouse and its
 * barber, playing for coin, lessons, asking after people, the notice board, work to hand in; and
 * where the game includes the seedier side, dice, company and a house's gossip: game/town/vice.ts), and
 * what the deeds do. One scene serves the city view, where it opens over the plan, and the local
 * map, where it opens on foot in the place itself (screens/scene.ts shows it); the city view adds
 * walking in and leaving by a gate.
 */
import { an } from '../util';
import { DRINK_OF } from '../game/alchemy/alchemy';
import { moneyText, Skills, type Moodlet } from '../actors/components';
import { Inventory } from '../actors/items/inventory';
import { Needs } from '../actors/needs';
import { check, DC, type Grade } from '../actors/checks';
import { defOf, itemName, type Item } from '../actors/items/item';
import { languagesTaughtAt, taughtAt } from '../actors/learning';
import type { Screen } from '../engine/screens';
import { tidy } from '../game/wanderer/grooming';
import { BOWL, buyProvisions, DRINK, FILL, localPrice, needsChange, needWords, PROVISION_DAYS, provisionsPrice, servesFood, tavernDrink } from '../game/town/hospitality';
import { Hospital, type HospitalAction } from '../game/town/hospital';
import { jobsAt, whyNot as whyNotJob } from '../game/economy/earning';
import { signLine } from '../game/draw/signs';
import { fitAll, fitFee, toFit, type Fitter } from '../game/wanderer/fitting';
import { BOARD_KINDS, HANDOVER_KINDS } from '../game/quests';
import type { SiteInfo, SitePlace } from '../worker/protocol';
import { LessonsScreen } from './lessons';
import { BankScreen } from './bank';
import { ArtificerScreen } from './artificer';
import { ShipScreen } from './ship';
import { VoyageScreen } from './voyage';
import { BLESSING_FEE } from '../game/magic/cursing';
import { NoticesScreen } from './notices';
import type { PlayScreen } from './play';
import { ShopScreen } from './shop';
import { DiceScreen } from './dice';
import { ArenaScreen } from './arena';
import { HireScreen } from './party';
import { hiresAt } from '../rules/party';
import { ADOPT } from '../rules/children';
import { HALLS } from '../game/law/factions';
import { BENCH_HOURS } from '../game/crafting';
import { BENCHES } from '../rules/crafting';

/** What asking for a better price at an inn does (Persuasion, once a day). */
const INN_FACTOR: Record<Grade, number> = { fine: 0.7, success: 0.85, near: 1, fail: 1, fumble: 1.2 };
/** What a bath costs (copper): at a bathhouse, and drawn at an inn; and the bathhouse's barber. */
const BATH = 3, INN_BATH = 4, BARBER = 2;


export interface SceneAction {
  id: string;
  label: string;
  disabled?: string;
}

/** Where a scene is set, and what its host lets it do beyond the place's own deeds. */
export interface SceneHost {
  play: PlayScreen;
  site: SiteInfo;
  /** Opens a screen over the scene (a shop, lessons, the notice board). */
  push(s: Screen): void;
  /** The city view only: walking in on the local map here (also calling at a home known of). */
  walkIn?(p: SitePlace): void;
  /** The city view only: leaving the town by this gate. */
  leave?(): void;
  /** What is known of where people live has changed (the plan redrawn). */
  onKnown?(): void;
}

/** Metres between two points (lon/lat), near enough for a town. */
function metresLL(alon: number, alat: number, blon: number, blat: number): number {
  const cos = Math.cos((((alat + blat) / 2) * Math.PI) / 180);
  return Math.hypot((alon - blon) * 111320 * cos, (alat - blat) * 110540);
}

/** Who serves the wanderer face to face at a place, by its kind. */
const KEEPERS: Partial<Record<string, string>> = { inn: 'The innkeeper', tavern: 'The tapster', den: 'The keeper of the house', shop: 'The shopkeeper' };

export class PlaceScene {
  /** The scene's lines: the place, and what came of the last deed. */
  lines: string[];

  constructor(private readonly h: SceneHost, readonly place: SitePlace) {
    this.lines = this.describe(place);
    // Served face to face (an inn, a tavern, a den): a disguise is looked over (game/law/outfits.ts).
    const keeper = KEEPERS[place.kind];
    if (keeper && this.play.session.outfits.closeLookAt(place.id, keeper)) this.lines.push(`${keeper} looks at you hard, and knows you for who you are.`);
  }

  private get play(): PlayScreen {
    return this.h.play;
  }

  private bankAction(what: string): SceneAction {
    const held = this.play.session.bank.total();
    return { id: 'bank', label: `${what}: leave coin, draw it, or change it${held ? ` (you have ${moneyText(held)} on account)` : ''}` };
  }

  /** Whether a notice board stands at a place (within 80 m of it); by its kind if the plan gave none. */
  boardAt(p: SitePlace): boolean {
    const boards = this.h.site.boards;
    if (p.kind === 'home') return false;
    if (!boards) return BOARD_KINDS.has(p.kind);
    return boards.some((b) => metresLL(p.lon, p.lat, b.lon, b.lat) < 80);
  }

  describe(p: SitePlace): string[] {
    const where = p.quarter ? ` in ${p.quarter}` : '';
    const lines = [`${p.name}${where}.`, p.about];
    if (p.kind === 'market') lines.push('Stallholders cry their wares; the crowd presses close.');
    if (p.kind === 'gate') lines.push(this.h.site.walls ? 'Guards watch who comes and goes.' : 'The road runs on into the country.');
    // Its sign over the door, read as well as the wanderer reads the town's tongue (backlog B3).
    const sign = signLine(p, this.h.site.cultureIndex, this.play.player);
    if (sign) lines.push(sign);
    return lines.filter(Boolean);
  }

  // ---- What a place offers -------------------------------------------------------------------

  private copper(): number {
    return this.play.player?.get(Inventory)?.money() ?? 0;
  }

  /** Provisions for the road, for a day, three or five (game/town/hospitality.ts). */
  private provisionActions(turned: string | undefined, broke: (c: number) => string | undefined): SceneAction[] {
    return PROVISION_DAYS.map((d) => {
      const c = provisionsPrice(this.play.session, d);
      return { id: `provisions-${d}`, label: `Buy provisions for the road: ${d === 1 ? 'a day' : `${d} days`} (${moneyText(c)})`, disabled: turned ?? broke(c) };
    });
  }

  private pay(c: number): boolean {
    return this.play.player?.get(Inventory)?.pay(c) ?? false;
  }

  private mood(m: Moodlet): void {
    const p = this.play.player;
    if (p) this.play.app.bus.send('actor.moodlet', m, { to: p.id });
  }

  /** A check that holds at a place for the day (asking a better price), if made yet. */
  private dealing(p: SitePlace, what: string): Grade | undefined {
    return this.play.session.dealings.get(this.play.now(), p.id, what);
  }

  /** What things cost here, by the town's market (game/town/hospitality.ts). */
  local(base: number, what: 'food' | 'service'): number {
    return localPrice(this.play.session, base, what);
  }

  /** The inn's price for a thing today (the town's prices, and what asking for better did). */
  innPrice(p: SitePlace, base: number, what: 'food' | 'service' = 'service'): number {
    const g = this.dealing(p, 'persuasion');
    return Math.max(1, Math.round(this.local(base, what) * (g ? INN_FACTOR[g] : 1)));
  }

  /** How many sleep at an inn: the wanderer, and those who travel with them. */
  private heads(): number {
    return 1 + this.play.session.company.following().length + this.play.session.quests.companions().length;
  }
  /** A room, and a bed in the common room (six in ten of its price) for each of the company. */
  private beds(p: SitePlace): number {
    return this.innPrice(p, 10) + (this.heads() - 1) * this.innPrice(p, 6);
  }

  servesFood(p: SitePlace): boolean {
    return servesFood(p);
  }

  private needWords(): Record<string, string> {
    return needWords(this.play.session);
  }

  private needsChange(before: Record<string, string>): string {
    return needsChange(this.play.session, before);
  }

  /** An instrument carried, to play for coin. */
  private instrument(): Item | undefined {
    return this.play.player?.get(Inventory)?.d.items.find((i) => defOf(i).kind === 'music');
  }

  actions(): SceneAction[] {
    const p = this.place;
    const broke = (c: number) => (this.copper() < c ? `You have ${moneyText(this.copper())}.` : undefined);
    const out: SceneAction[] = [];
    // An innkeeper or a tapster will not serve a known villain (game/law/reputation.ts; from review, 10 December 2026).
    const rep = this.play.session.reputation, shunned = rep.shunned(rep.scopeOf(this.h.site.id));
    const turned = shunned ? `${p.kind === 'inn' ? 'The innkeeper' : 'The tapster'} will not serve ${shunned}.` : undefined;
    if (p.kind === 'inn') {
      const meal = this.innPrice(p, 4, 'food'), room = this.beds(p), bath = this.innPrice(p, INN_BATH);
      out.push({ id: 'meal', label: `Take a hot meal (${moneyText(meal)})`, disabled: turned ?? broke(meal) });
      const co = this.play.session.company.following().length;
      if (co) out.push({ id: 'treat', label: `Stand your company a hot meal, and eat with them (${moneyText(meal * (co + 1))})`, disabled: turned ?? broke(meal * (co + 1)) });
      out.push({ id: 'room', label: `Take a room for the night${this.heads() > 1 ? `, and beds for ${this.heads() - 1} more` : ''} (${moneyText(room)})`, disabled: turned ?? broke(room) });
      out.push({ id: 'bath', label: `Have a bath drawn (${moneyText(bath)})`, disabled: turned ?? broke(bath) });
      // Provisions for the road (from play, 21 December 2026: game/town/hospitality.ts).
      out.push(...this.provisionActions(turned, broke));
      if (!this.dealing(p, 'persuasion')) out.push({ id: 'haggle', label: 'Ask for a better price' });
      out.push({ id: 'news', label: 'Ask the travellers for news' });
      out.push({ id: 'tale', label: 'Tell a tale by the fire' });
    } else if (p.kind === 'tavern') {
      const drink = this.local(DRINK, 'food'), fill = this.local(FILL, 'food'), bowl = this.local(BOWL, 'food');
      out.push({ id: 'drink', label: `Buy a tankard of ale (${moneyText(drink)})`, disabled: turned ?? broke(drink) });
      out.push({ id: 'drink-fill', label: `Drink your fill: ale, small beer and water (${moneyText(fill)})`, disabled: turned ?? broke(fill) });
      if (this.servesFood(p)) out.push({ id: 'bowl', label: `A bowl of pottage and bread (${moneyText(bowl)})`, disabled: turned ?? broke(bowl) });
      if (this.servesFood(p)) out.push(...this.provisionActions(turned, broke));
      out.push({ id: 'news', label: 'Listen to the talk' });
      out.push({ id: 'tale', label: 'Tell a tale' });
    } else if (p.kind === 'temple') {
      const dv = this.play.session.devotion, own = !!dv.faithName() && this.play.session.factions.townFaith() === dv.faithName();
      const shut = own ? null : dv.unwelcome();
      out.push({ id: 'pray', label: own || !dv.faithName() ? 'Pray a while' : 'Kneel at their rites a while', disabled: shut ?? undefined });
      // Calling on the gods, and choosing a patron (docs/design/religion.md, R2: screens/prayer.ts).
      if (own) out.push({ id: 'prayers', label: 'Call on the gods, choose a patron, make an offering, learn a prayer or vow a pilgrimage' });
      // Another faith's temple (R5): instruction in its ways, and being received into it.
      const ins = own ? null : dv.instruction();
      if (ins) {
        out.push({ id: 'instruct', label: `Ask the priest to instruct you in ${ins.faith} (an hour)`, disabled: (shut ?? ins.why) ?? undefined });
        if (ins.ready) out.push({ id: 'convert', label: `Be received into ${ins.faith}, and turn from your own faith`, disabled: shut ?? undefined });
      }
      // Those the temple looks after, who have nobody (game/home/children.ts).
      const kids = this.play.session.children;
      for (const w of kids.waiting(this.h.site.id, this.h.site.cultureIndex ?? 0)) out.push({ id: `adopt:${w.key}`, label: `Take in ${w.given}, ${w.years === 1 ? 'a year' : `${w.years} years`} old, who ${w.about} (${moneyText(ADOPT.gift)})`, disabled: kids.whyNotAdopt() ?? undefined });
      // A blessing against a curse that a blessing lifts (game/magic/cursing.ts).
      if (this.play.session.cursing.blessable().length) out.push({ id: 'bless', label: `Ask the priest for a blessing against your curse (${moneyText(BLESSING_FEE)})`, disabled: (this.play.session.devotion.clergyRefuse() ?? shut) ?? undefined });
    } else if (p.kind === 'market' || p.kind === 'shop' || p.role === 'guild:alchemists') {
      // (The guild of alchemists sells its potions, ingredients and rare minerals: alchemy.md, Stage A4b.)
      out.push({ id: 'trade', label: 'Look over the goods (buy)' });
      // The counting houses' own table, in a city that has none of its own (docs/design/economy.md, Coin carried).
      if (p.kind === 'market' && this.h.site.tier === 'city' && !this.h.site.places.some((x) => x.role === 'countinghouse')) out.push(this.bankAction('Go to the counting houses\' table under the arcade'));
      // A caravan by road to the towns about (docs/design/economy.md, E6: game/water/voyages.ts).
      if (p.kind === 'market' && this.h.site.tier !== 'village') out.push({ id: 'caravan', label: 'Ask after the caravans: travel with one, or hire on as a guard' });
    } else if (p.role === 'guild:smiths') {
      // The smiths' stores: fine tools and smithwork, for its journeymen (docs/design/factions.md, Stage F3).
      out.push({ id: 'trade', label: "Look over the guild's stores (fine tools)", disabled: this.play.session.factions.hallRank(p) < 1 ? 'Only the guild\'s journeymen may buy from its stores.' : undefined });
    } else if (p.role === 'guild:cartographers' || p.role === 'library') {
      // Maps of the country about, and what they are drawn with (game/travel/survey.ts).
      out.push({ id: 'trade', label: p.role === 'library' ? 'Ask for a copy of a map' : 'Look over the maps (buy and sell)' });
    } else if (p.kind === 'gate' && this.h.leave) {
      out.push({ id: 'leave', label: 'Leave the town by this way' });
    } else if (p.role === 'hospital') {
      out.push(...new Hospital(this.play.session, p.name).actions());
    } else if (p.kind === 'dock') {
      // Passage by sea to the ports on its lanes (water.md, W4: game/water/voyages.ts).
      out.push(this.play.session.voyages.dockOffer(this.h.site.id));
      // A ship of one's own (W6c: game/water/ships.ts).
      const lying = this.play.session.ships.at(this.h.site.id);
      out.push({ id: 'ships', label: lying.length ? `Go down to ${lying.map((x) => x.name).join(' and ')}, or see the shipwright` : 'See the shipwright about a ship of your own' });
    } else if (p.role === 'countinghouse') {
      out.push(this.bankAction('See the clerks'));
    } else if (p.role === 'bathhouse') {
      const bath = this.local(BATH, 'service'), barber = this.local(BARBER, 'service');
      out.push({ id: 'bath', label: `Bathe (${moneyText(bath)})`, disabled: broke(bath) });
      out.push({ id: 'barber', label: `See the barber: hair and beard (${moneyText(barber)})`, disabled: broke(barber) });
    }
    // The seedier side, where the game includes it (N5: game/town/vice.ts).
    out.push(...this.viceActions(p, broke));
    // Clothes fitted at a tailor's, armour at an armourer's or a smith's (backlog C3).
    const fitter: Fitter | null = p.role === 'tailor' ? 'tailor' : p.role === 'smithy' ? 'armourer' : null;
    const a = this.play.player, inv = a?.get(Inventory);
    if (fitter && a && inv) {
      const items = toFit(a, inv, fitter), fee = items.reduce((t, i) => t + fitFee(i), 0);
      if (items.length) out.push({ id: `fit-${fitter}`, label: `Have your ${fitter === 'tailor' ? 'clothes' : 'armour'} fitted to you: ${items.map((i) => itemName(i)).join(', ')} (${moneyText(fee)})`, disabled: broke(fee) });
    }
    if (p.kind === 'market' || p.kind === 'tavern' || p.kind === 'inn') {
      const ins = this.instrument();
      out.push({ id: 'busk', label: ins ? `Play your ${itemName(ins)} for coin (an hour)` : 'Play for coin (you have no instrument)', disabled: ins ? undefined : 'You carry no instrument.' });
    }
    // A day's work here (E6: game/economy/earning.ts).
    const earning = this.play.session.earning, me = this.play.player;
    if (me) for (const job of jobsAt(p.kind, p.role)) {
      const why = whyNotJob(me, job) ?? (earning.hasWorked(`${p.id}|${job.id}`) ? 'You have worked here today already.' : undefined);
      for (const h of [4, 8]) out.push({ id: `job:${job.id}:${h}`, label: earning.offerLabel(job, h), disabled: why });
    }
    // The arena (D4: game/below/arena.ts): the games, and a bout on the sand.
    if (p.role === 'arena') out.push(...this.arenaActions());
    // An artificer's workshop at a mages' tower or college (docs/design/magic.md, Stage M3).
    if (this.play.session.imbuing.artificerAt(p)) out.push({ id: 'artificer', label: 'Visit the artificer' });
    if (taughtAt(p.kind, p.role).length || languagesTaughtAt(p.kind, p.role, this.h.site.tier, this.h.site.cultureIndex, this.h.site.tongues).length) out.push({ id: 'lessons', label: 'Seek someone to teach you' });
    // Finding people: asking where they live, and calling at a home known of.
    if (p.kind === 'inn' || p.kind === 'tavern' || p.kind === 'market') {
      for (const x of this.play.session.whereabouts.soughtIn(this.h.site.id).slice(0, 4)) out.push({ id: `ask:${x.id}`, label: `Ask after ${x.given} (${x.why})` });
    }
    if (p.kind === 'home' && this.h.walkIn) {
      const k = this.play.session.whereabouts.of(p.id.slice(4));
      if (k) out.push({ id: 'call', label: k.fuzzM ? `Look about for ${k.given} here (the local map)` : `Call at the house, and ask for ${k.given} (the local map)` });
    }
    // Work: the town's notice board, work to hand in here, and a letter carried to this town.
    const quests = this.play.session.quests;
    if (this.boardAt(p)) out.push({ id: 'notices', label: 'Look at the notice board' });
    for (const o of quests.optionsFor({ placeId: p.id, siteId: this.h.site.id, handover: HANDOVER_KINDS.has(p.kind) })) out.push({ id: o.id, label: o.label, disabled: o.why ?? undefined });
    // Joining what the place stands for: its guild, its order, the faith of its temple, the town (game/law/factions.ts).
    for (const j of this.play.session.factions.joinOptions(p)) out.push({ id: j.id, label: j.label, disabled: j.why });
    // A guild hall (docs/design/factions.md, Stage F3): its benches (free to its members), and a gift toward a rank.
    const hall = this.play.session.factions.hallOf(p);
    if (hall) {
      const cr = this.play.session.crafting, money = this.play.player?.get(Inventory)?.money() ?? 0;
      for (const bk of HALLS[hall].benches) {
        const fee = cr.benchFee(bk), name = BENCHES[bk].name.replace(/^an? /, '');
        out.push({ id: `hallbench:${bk}`, label: `Work at the guild's ${name} (${fee ? `${moneyText(fee)} for ${BENCH_HOURS} hours` : `free to members, ${BENCH_HOURS} hours`})`, disabled: money < fee ? 'You have not the coin.' : undefined });
      }
      const gift = this.play.session.factions.giftOption(p);
      for (const m of this.play.session.survey.gifts(p)) out.push(m);
      if (gift) out.push({ id: 'guildgift', label: gift.label, disabled: gift.why ?? undefined });
    }
    // A deserter's name cleared at a court of the realm (game/law/desertion.ts).
    for (const j of this.play.session.desertion.optionsAt(p)) out.push({ id: j.id, label: j.label, disabled: j.why });
    // The coin of a realm at war (game/war/soldiering.ts).
    for (const j of [...this.play.session.sieges.optionsAt(p, this.h.site.id), ...this.play.session.soldiering.optionsAt(p)]) out.push({ id: j.id, label: j.label, disabled: j.why });
    // The bounty on pirates taken, and a pardon for one's own piracy (game/water/piracy.ts); and letters of marque (game/water/marque.ts).
    for (const j of [...this.play.session.piracy.optionsAt(p, this.h.site.id), ...this.play.session.marque.optionsAt(p, this.h.site.id)]) out.push({ id: j.id, label: j.label, disabled: j.why });
    // The stables (game/travel/riding.ts): mounts hired, kept, tended and bought.
    for (const j of this.play.session.riding.optionsAt(p, this.h.site)) out.push({ id: j.id, label: j.label, disabled: j.why });
    // Swords and porters for hire (game/party/party.ts).
    if (hiresAt(p) && this.play.session.state.content.companions) out.push({ id: 'hire', label: 'Ask who is looking for work, to travel with you' });
    out.push({ id: 'look', label: 'Look around' });
    if (this.h.walkIn) out.push({ id: 'walk', label: 'Walk in (the local map)' });
    return out;
  }

  /** At an arena's school (D4): the games watched and bet on, and a bout on the sand, or one to the death. */
  private arenaActions(): SceneAction[] {
    const a = this.play.session.arenas, site = this.h.site, out: SceneAction[] = [];
    const on = a.gamesOn(site.id, Math.floor(this.play.now() / 86400));
    out.push({ id: 'arena-card', label: on.games ? `${on.grand ? 'The grand games' : 'The games'} today: watch the bouts, and bet on them` : 'Look at the board of the gladiators, and the next games' });
    const o = a.offer(site);
    out.push('why' in o ? { id: 'arena-fight', label: 'Fight in the games', disabled: o.why } : { id: 'arena-fight', label: `Fight in the games: against ${o.foe.name}, ${an(o.rank)} (${o.foe.wins} won, ${o.foe.losses} lost), for ${moneyText(o.prize)}` });
    if (on.grand) {
      const d = a.offer(site, true);
      out.push('why' in d ? { id: 'arena-death', label: 'Fight a bout to the death', disabled: d.why } : { id: 'arena-death', label: `Fight a bout to the death: against ${d.foe.name} (${d.foe.wins} won, ${d.foe.kills} killed), for ${moneyText(d.prize)}` });
    }
    return out;
  }

  /** Dice, company, the house's gossip and a debt to it (N5: game/town/vice.ts). */
  private viceActions(p: SitePlace, broke: (c: number) => string | undefined): SceneAction[] {
    const vice = this.play.session.vice, offers = vice.offers(this.h.site, p), out: SceneAction[] = [];
    if (!offers.length) return out;
    const barred = vice.barredUntil(p.id);
    const shut = barred ? `The house has barred you, for ${Math.max(1, Math.ceil((barred - this.play.now()) / 86400))} more day${Math.ceil((barred - this.play.now()) / 86400) > 1 ? 's' : ''}.` : undefined;
    if (offers.includes('dice')) out.push({ id: 'dice', label: p.kind === 'den' ? 'Sit down to Three Bones' : 'Join the dice in the back room (Three Bones)', disabled: shut });
    if (offers.includes('company')) {
      const c = vice.companion(), eve = vice.companyPrice(p, false), night = vice.companyPrice(p, true);
      const where = p.kind === 'den' ? '' : ' upstairs';
      out.push({ id: 'company', label: c.talk ? `An evening of talk and wine in company${where} (${moneyText(eve)})` : `Spend the evening in company${where} (${moneyText(eve)})`, disabled: shut ?? broke(eve) });
      out.push({ id: 'company-night', label: `Spend the night in company${where} (${moneyText(night)})`, disabled: shut ?? broke(night) });
    }
    if (p.kind === 'den') out.push({ id: 'gossip', label: 'Ask the house what it has heard (1 copper)', disabled: shut ?? broke(1) });
    const debt = vice.debtTo(p.id);
    if (debt) out.push({ id: 'pay-debt', label: `Pay your debt to the house (${moneyText(debt.owed)}${debt.due < this.play.now() ? ', overdue' : `, due in ${Math.max(1, Math.ceil((debt.due - this.play.now()) / 86400))} days`})`, disabled: broke(1) });
    return out;
  }

  act(id: string): void {
    const p = this.place;
    const now = this.play.now();
    const say = (t: string) => {
      this.lines = [...this.describe(p), t];
      this.play.say(t);
    };
    // Joining the place's faction (game/law/factions.ts).
    if (id.startsWith('join:')) {
      const t = this.play.session.factions.joinAt(p, id);
      if (t) say(t);
      return;
    }
    if (id.startsWith('hallbench:')) {
      const bk = id.slice(10);
      if (!this.play.session.crafting.hire(bk)) return say('You cannot have the bench now.');
      say(`The bench is yours for ${BENCH_HOURS} hours.`);
      if (bk === 'alchemist') this.play.showBrewing();
      else this.play.showCrafting();
      return;
    }
    if (id.startsWith('adopt:')) return say(this.play.session.children.adopt(this.h.site.id, this.h.site.cultureIndex ?? 0, id.slice(6)));
    if (id.startsWith('mapgift:')) return say(this.play.session.survey.give(p, id.slice(8)));
    if (id === 'guildgift') {
      const t = this.play.session.factions.gift(p);
      if (t) say(t);
      return;
    }
    if (id.startsWith('pirate:')) {
      const t = this.play.session.piracy.act(id, this.h.site.id);
      if (t) say(t);
      return;
    }
    if (id.startsWith('stables:')) {
      const t = this.play.session.riding.actAt(id, this.h.site);
      if (t) say(t);
      return;
    }
    if (id.startsWith('marque:')) {
      const t = this.play.session.marque.act(id, this.h.site.id);
      if (t) say(t);
      return;
    }
    if (id.startsWith('wall:')) {
      const t = this.play.session.sieges.act(id, this.h.site);
      if (t) say(t);
      return;
    }
    if (id.startsWith('muster:')) {
      const t = this.play.session.soldiering.act(id);
      if (t) say(t);
      return;
    }
    if (id.startsWith('desert:')) {
      const t = this.play.session.desertion.act(id);
      if (t) say(t);
      return;
    }
    if (id.startsWith('job:')) {
      const [, jid, hours] = id.split(':');
      const job = jobsAt(p.kind, p.role).find((j) => j.id === jid);
      const r = job && this.play.session.earning.work(job, Number(hours), `${p.id}|${job.id}`);
      if (r) say(r.text);
      return;
    }
    if (id.startsWith('provisions-')) {
      say(buyProvisions(this.play.session, Number(id.slice('provisions-'.length))));
      this.play.advance(5 * 60);
      return;
    }
    switch (id) {
      case 'hire':
        this.h.push(new HireScreen(this.play, this.h.site, p));
        break;
      case 'meal': {
        if (!this.pay(this.innPrice(p, 4, 'food'))) return;
        const before = this.needWords();
        this.play.player?.get(Needs)?.eat(800, 0.6);
        this.play.advance(45 * 60);
        this.mood({ id: 'hot-meal', text: 'Had a hot meal', value: 2, until: now + 6 * 3600 });
        say(`A bowl of stew, bread and small beer, eaten by the fire.${this.needsChange(before)}`);
        break;
      }
      case 'treat': {
        const co = this.play.session.company;
        if (!this.pay(this.innPrice(p, 4, 'food') * (co.following().length + 1))) return;
        const before = this.needWords();
        this.play.player?.get(Needs)?.eat(800, 0.6);
        co.keep.treat();
        this.play.advance(75 * 60);
        this.mood({ id: 'hot-meal', text: 'A hot meal in good company', value: 3, until: now + 8 * 3600 });
        say(`You take a table together, and stew and small beer go round until the bowls are wiped clean.${this.needsChange(before)}`);
        break;
      }
      case 'bowl': {
        if (!this.pay(this.local(BOWL, 'food'))) return;
        const before = this.needWords();
        this.play.player?.get(Needs)?.eat(450, 0.2);
        this.play.advance(30 * 60);
        say(`A bowl of pottage and a heel of bread, eaten at the bench: plain, but it fills a gap.${this.needsChange(before)}`);
        break;
      }
      case 'room': {
        if (!this.pay(this.beds(p))) return;
        // Sleep in a bed until seven in the morning (at least six hours).
        const day = 86400, seven = 7 * 3600;
        let wake = Math.floor(now / day) * day + seven;
        while (wake < now + 6 * 3600) wake += day;
        const before = this.needWords();
        this.play.session.body.sleep(Math.round((wake - now) / 3600), 1);
        say(`You sleep in a narrow bed under the eaves.${this.needsChange(before)}`);
        break;
      }
      case 'bath': {
        // Hot water and soap: clean to the skin (actors/needs.ts, Keeping clean).
        const inn = p.kind === 'inn';
        if (!this.pay(inn ? this.innPrice(p, INN_BATH) : this.local(BATH, 'service'))) return;
        this.play.player?.get(Needs)?.wash(0);
        this.play.advance(45 * 60);
        this.mood({ id: 'bathed', text: 'A hot bath', value: 3, until: now + 8 * 3600 });
        say(inn ? 'A tub is filled by the fire in a back room. You soak until the water cools, and the road comes off you.' : 'You scrub down and soak in the hot pool, steam rising to the rafters, until the road has come off you.');
        break;
      }
      case 'barber': {
        // Combed and trimmed for the price, and then cut or shaved as asked (screens/groom.ts).
        const a = this.play.player;
        if (!a || !this.pay(this.local(BARBER, 'service'))) return;
        const r = tidy(a, now, true);
        this.play.advance(r.seconds);
        this.mood({ id: 'barbered', text: 'Fresh from the barber', value: 1, until: now + 86400 });
        say(r.text);
        this.play.showGroom(true);
        break;
      }
      case 'drink':
      case 'drink-fill': {
        // A tankard is most of a pint; drinking one's fill, all there is room for (from play, 8 December 2026).
        if (!this.pay(this.local(id === 'drink' ? DRINK : FILL, 'food'))) return;
        const before = this.needWords();
        tavernDrink(this.play.session, id === 'drink-fill');
        this.play.advance(id === 'drink' ? 30 * 60 : 60 * 60);
        this.mood({ id: 'drink', text: 'A drink in good company', value: 1, until: now + 3 * 3600 });
        // The ale tells (docs/design/alchemy.md, Stage A2): a tankard is a draught; one's fill, three (the rest small beer and water).
        const tipsy = this.play.session.alchemy.addDrink(DRINK_OF.ale * (id === 'drink' ? 1 : 3));
        say(`${id === 'drink' ? 'The ale is thin but welcome.' : 'Ale, then small beer, then water from the jug, until you can drink no more.'}${this.needsChange(before)}${tipsy ? ` ${tipsy}` : ''}`);
        break;
      }
      case 'news':
        this.play.advance(30 * 60);
        say(this.play.session.talking.roomTalk(p.id, p.kind === 'inn'));
        break;
      case 'haggle': {
        const a = this.play.player;
        if (!a) return;
        this.play.advance(5 * 60);
        const g = check(a, 'persuasion', { difficulty: DC.routine, now: this.play.now() }).grade;
        this.play.session.dealings.set(this.play.now(), p.id, 'persuasion', g);
        say({ fine: 'The innkeeper laughs and knocks a good deal off.', success: 'The innkeeper agrees to something off, for you.', near: 'The innkeeper hears you out, but the price stands.', fail: 'The innkeeper shakes their head: the price is the price.', fumble: 'You give offence; the innkeeper decides your price has gone up.' }[g]);
        break;
      }
      case 'tale': {
        const a = this.play.player;
        if (!a) return;
        this.play.advance(30 * 60);
        const g = check(a, 'storytelling', { difficulty: p.kind === 'inn' ? DC.routine : DC.easy + 10, now: this.play.now() }).grade;
        if (g === 'fine') {
          this.play.player?.get(Needs)?.drink(0.4);
          const inv = this.play.player?.get(Inventory);
          inv?.earn(3);
          this.mood({ id: 'tale', text: 'Held the room with a tale', value: 3, until: now + 8 * 3600 });
          say('The room hangs on your every word. Someone buys you a drink, and a few coins come your way.');
        } else if (g === 'success') {
          this.mood({ id: 'tale', text: 'Told a good tale', value: 1, until: now + 6 * 3600 });
          say('Your tale goes down well; there is laughter and a raised cup or two.');
        } else if (g === 'near') say('Your tale is heard out politely.');
        else if (g === 'fail') say('Your tale wanders, and the talk drifts back to other things.');
        else {
          this.mood({ id: 'tale', text: 'Made a fool of myself', value: -2, until: now + 8 * 3600 });
          say('You lose the thread entirely, and someone jeers.');
        }
        break;
      }
      case 'busk': {
        const a = this.play.player, ins = this.instrument();
        if (!a || !ins) return;
        this.play.advance(3600);
        const qual = { poor: -5, common: 0, fine: 5, masterwork: 10 }[ins.quality];
        const g = check(a, 'music', { difficulty: DC.routine, mods: qual ? [{ why: `${an(ins.quality)} instrument`, value: qual }] : [], now: this.play.now() }).grade;
        const crowd = Math.max(1, Math.min(6, this.h.site.population / 2500));
        const s = a.need(Skills);
        // (What folk give follows what work fetches here: E6.)
        const m = this.play.session.markets.here(), lab = m ? this.play.session.markets.labour(m) : 1;
        const coin = Math.round(crowd * lab * { fine: 6, success: 3, near: 1, fail: 0, fumble: 0 }[g] * (0.7 + 0.6 * s.random()));
        const inv = a.get(Inventory);
        inv?.earn(coin);
        if (g === 'fine') this.mood({ id: 'busk', text: 'Played to a crowd', value: 2, until: now + 6 * 3600 });
        if (g === 'fumble') this.mood({ id: 'busk', text: 'Played badly in public', value: -1, until: now + 6 * 3600 });
        const how = { fine: 'A crowd gathers to hear you play', success: 'You play an hour, and people stop to listen', near: 'You play an hour; a few stop', fail: 'You play an hour, but few pay any heed', fumble: 'Your fingers will not do as they are told, and people hurry past' }[g];
        say(`${how}${coin ? `: ${moneyText(coin)} in your hat.` : '.'}`);
        break;
      }
      case 'bank':
        this.h.push(new BankScreen(this.play, p.role === 'countinghouse' ? p.name : 'the counting houses\' table'));
        break;
      case 'artificer':
        this.h.push(new ArtificerScreen(this.play, p));
        break;
      case 'passage':
        this.h.push(new VoyageScreen(this.play, this.h.site.id));
        break;
      case 'ships':
        this.h.push(new ShipScreen(this.play, this.h.site.id, this.h.site.name));
        break;
      case 'caravan':
        this.h.push(new VoyageScreen(this.play, this.h.site.id, true));
        break;
      case 'lessons':
        this.h.push(new LessonsScreen(this.play, p, this.h.site));
        break;
      case 'dice':
        this.h.push(new DiceScreen(this.play.session, this.h.site, p));
        break;
      case 'arena-card':
        this.h.push(new ArenaScreen(this.play.session, this.h.site));
        break;
      case 'arena-fight':
      case 'arena-death': {
        // Out onto the sand of the local map (from the city view, the view is closed for it).
        const site = this.h.site, death = id === 'arena-death';
        if (this.h.walkIn) this.h.walkIn({ ...p, lon: site.arena?.lon ?? p.lon, lat: site.arena?.lat ?? p.lat });
        // (After the city view has handed over to the local map.)
        setTimeout(() => void this.play.session.arenas.goOut(site, death).then((ok) => {
          if (ok) this.play.session.redraw();
        }), this.h.walkIn ? 20 : 0);
        say(death ? 'You go out to fight to the death.' : 'You go out onto the sand.');
        break;
      }
      case 'company':
      case 'company-night': {
        const lines = this.play.session.vice.company(this.h.site, p, id === 'company-night');
        if (!lines) return;
        for (const l of lines.slice(0, -1)) this.play.say(l);
        if (lines.length) say(lines[lines.length - 1]);
        break;
      }
      case 'gossip':
        if (!this.pay(1)) return;
        say(this.play.session.vice.gossip(this.h.site, p));
        this.h.onKnown?.();
        break;
      case 'pay-debt': {
        const left = this.play.session.vice.debtTo(p.id)?.owed ?? 0;
        const paid = this.play.session.vice.pay(p.id);
        say(paid >= left ? `You pay the house ${moneyText(paid)}, and your name is struck from its book.` : `You pay the house ${moneyText(paid)}; ${moneyText(left - paid)} is still owed.`);
        break;
      }
      case 'fit-tailor':
      case 'fit-armourer': {
        const a = this.play.player, inv = a?.get(Inventory);
        if (!a || !inv) return;
        const items = toFit(a, inv, id === 'fit-tailor' ? 'tailor' : 'armourer');
        if (!items.length || !this.pay(items.reduce((t, i) => t + fitFee(i), 0))) return;
        const hours = fitAll(a, items);
        this.play.advance(Math.round(hours * 3600));
        say(id === 'fit-tailor'
          ? `The tailor measures you with a knotted cord and chalks the cloth, then sets to work: by the time you come back, your ${items.map((i) => itemName(i)).join(', ')} fit${items.length === 1 ? 's' : ''} you as if made for you.`
          : `The armourer has you stand in your ${items.map((i) => itemName(i)).join(', ')} while straps are moved and plates bent to you. It sits close now, and moves with you.`);
        break;
      }
      case 'h-look':
      case 'h-wounds':
      case 'h-bed':
      case 'h-alms': {
        const told = new Hospital(this.play.session, p.name).act(id as HospitalAction['id']);
        if (!told) return;
        if (id === 'h-alms') this.mood({ id: 'alms', text: 'Gave alms', value: 1, until: now + 86400 });
        if (id === 'h-alms') this.play.session.devotion.deed('alms');
        say(told);
        break;
      }
      case 'bless':
        say(this.play.session.cursing.bless());
        break;
      case 'pray': {
        // A temple of the wanderer's own faith counts as one (game/faith/devotion.ts); another's is a quiet place to kneel.
        const dv = this.play.session.devotion, own = !!dv.faithName() && this.play.session.factions.townFaith() === dv.faithName();
        if (!dv.faithName()) {
          this.play.advance(20 * 60);
          this.mood({ id: 'prayed', text: 'Prayed', value: 1, until: now + 86400 });
          say('You kneel a while in the quiet.');
          break;
        }
        if (!own) {
          say(dv.feign());
          break;
        }
        dv.atTemple = p.name;
        say(dv.pray());
        dv.atTemple = null;
        break;
      }
      case 'instruct':
        say(this.play.session.devotion.instruct());
        break;
      case 'convert':
        say(this.play.session.devotion.convert());
        break;
      case 'prayers': {
        const dv = this.play.session.devotion, own = this.play.session.factions.townFaith() === dv.faithName();
        this.play.showPrayer(own ? p.name : null);
        break;
      }
      case 'trade':
        this.play.advance(5 * 60);
        this.h.push(new ShopScreen(this.play, p, this.h.site.culture));
        break;
      case 'look':
        this.play.advance(5 * 60);
        say(this.lookAround(p));
        break;
      case 'call':
        this.h.walkIn?.(p);
        break;
      case 'notices':
        this.play.advance(5 * 60);
        this.h.push(new NoticesScreen(this.play, this.h.site, p));
        break;
      case 'walk':
        this.h.walkIn?.(p);
        break;
      case 'leave':
        this.h.leave?.();
        break;
      default:
        if (id.startsWith('ask:')) {
          const x = this.play.session.whereabouts.soughtIn(this.h.site.id).find((y) => y.id === id.slice(4));
          if (!x) break;
          this.play.advance(10 * 60);
          const r = this.play.session.whereabouts.askAt(p, x);
          this.h.onKnown?.();
          say(r.said);
          break;
        }
        if (id.startsWith('q:')) {
          this.play.advance(10 * 60);
          const said = this.play.session.quests.choose(id);
          if (said) say(said);
        }
        break;
    }
  }

  private lookAround(p: SitePlace): string {
    const near = this.h.site.places.filter((q) => q.id !== p.id && metresLL(p.lon, p.lat, q.lon, q.lat) < 250).slice(0, 4).map((q) => q.name);
    return near.length ? `Nearby: ${near.join(', ')}.` : 'Nothing else of note stands close by.';
  }
}
