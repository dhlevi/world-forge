/**
 * Factions in play (docs/design/factions.md, stage F1): who belongs to what, what each thinks of
 * the wanderer, their rivalries and wars, joining them, and what comes of it. The book of standings
 * and memberships is world/factions.ts.
 *
 * - **Who belongs to what** (`of`): a person's social standing (by their means), their profession
 *   and, in a town or city, its guild; the town, region and realm they live in; their people's
 *   faith; the order whose house they live in; the watch, the beggars and the thieves of a town; the
 *   outlaws of a region; and, secretly, a hidden cult of a city (one in a hundred grown folk) and the
 *   rebels of a realm that has them (more where there is more unrest).
 * - **What they think of the wanderer** (`view`): their factions' standings with the wanderer,
 *   weighed by kind (a cult or an order counts most; a region least); fellowship where the wanderer
 *   belongs to one of their factions (a secret one only among its members); and worse where the
 *   wanderer is known to belong to a faction at war with one of theirs, or a rival.
 * - **Rivalries and wars** (`relation`): the watch against the thieves, the outlaws, the rebels and
 *   the cults; a realm against its rebels, and against the realms it is at war with (or rivals);
 *   knights against assassins and thieves; the nobility against the rebels; a cult against the faith
 *   of its city; some guilds of a town against one another.
 * - **Hostility:** one of a faction at war with one the wanderer is known to belong to, who thinks
 *   them hateful (-60 or worse), comes at them on sight (the watch to arrest; soldiers, orders of arms,
 *   rebels and outlaws to kill; the rest with fists), once a day each.
 * - **Joining:** born into the wanderer's standing, home town, region, realm, faith and the trades
 *   of their past; by asking at a guildhall, a temple, an order's house or the town hall, on its
 *   terms (a fee, a skill, a standing); secret factions only by invitation (the thieves of a town
 *   to one known as a criminal, a cult or the rebels to one their members think well of); and by
 *   work: three pieces of work for a faction and a standing of 25 bring an invitation.
 * - **The guild halls** (docs/design/factions.md, Stage F3): each hall of a town (core
 *   towns/naming.ts, `GUILDS`: the smiths', masons', weavers', alchemists', physicians',
 *   cartographers', warriors', adventurers') is a guild of its own (`HALLS`), joined there on its
 *   craft's terms; the townsfolk of its craft are its fellows (the rest keep their trade's guild). A
 *   member may make the guild a gift toward a rank; a warden's name is known for the craft.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { History, Identity, Skills } from '../actors/components';
import { Inventory } from '../actors/items/inventory';
import { SKILL } from '../actors/data/skills';
import { callName, isWatch } from '../world/folk-fight';
import type { Resident } from '../world/population';
import { FactionBook, WEIGHT, rankName, standingWord, type Faction, type FactionKind, type FactionsData } from '../world/factions';
import { itemName, itemValue, makeItem, type Item } from '../actors/items/item';
import { RECIPES } from '../rules/crafting';
import { poisonous } from '../rules/oils';
import { plantIngredientId } from '../rules/alchemy';
import type { SitePlace } from '../worker/protocol';
import type { PlaySession } from './session';
import { cap } from '../util';
import { whyNotBegin } from '../rules/teaching';
import type { RepType } from '../world/reputation';

/** The professions, by trade (a pattern), with the skills that show the craft (for a guild's terms) and whether a town has a guild of them. */
export const TRADES: { id: string; name: string; re: RegExp; skills: string[]; guild: boolean }[] = [
  { id: 'clergy', name: 'the clergy', re: /priest|monk|nun|friar|acolyte|cleric|abbot|prior|chaplain|deacon/, skills: ['theology'], guild: false },
  { id: 'scholars', name: 'scholars and clerks', re: /scholar|scribe|librarian|teacher|tutor|student|sage|notary|lawyer|clerk|alderman|mage|wizard|astrologer/, skills: ['history', 'cartography', 'stewardship'], guild: true },
  { id: 'healers', name: 'healers', re: /physician|herbalist|apothecary|midwife|surgeon|healer|wise woman/, skills: ['medicine', 'herbalism'], guild: true },
  { id: 'merchants', name: 'merchants and traders', re: /merchant|trader|money-lender|shipowner|chandler|grocer|draper|broker|factor|pedlar|peddler|hawker|goldsmith|spice/, skills: ['trading'], guild: true },
  { id: 'craftsfolk', name: 'craftsfolk', re: /smith|founder|cutler|locksmith|armourer|mason|carpenter|joiner|thatcher|brickmaker|weaver|tailor|seamstress|dyer|fuller|spinner|glover|hatter|cobbler|tanner|saddler|cooper|potter|fletcher|bookbinder|candlemaker|tinker|ropemaker|shipwright|sailmaker|jeweller/, skills: ['smithing', 'carpentry', 'masonry', 'tailoring', 'hideworking', 'jewelsmith', 'artistry'], guild: true },
  { id: 'victuallers', name: 'victuallers', re: /baker|brewer|butcher|innkeeper|tapster|cook|miller|vintner|alewife/, skills: ['cooking'], guild: true },
  { id: 'soldiers', name: 'soldiers', re: /soldier|man-at-arms|woman-at-arms|sergeant|captain|knight|squire|archer|mercenary|gladiator/, skills: ['longblades', 'polearms'], guild: false },
  { id: 'farmers', name: 'farmers and herders', re: /farmer|ploughman|cottar|shepherd|swineherd|herd|beekeeper|hedger|gardener|peasant|drover/, skills: ['agriculture', 'animals'], guild: false },
  { id: 'seafolk', name: 'seafolk', re: /sailor|fisher|dockhand|net-mender|stevedore|boatman|ferryman|mariner/, skills: ['sailing', 'swimming'], guild: true },
  { id: 'labourers', name: 'labourers', re: /labourer|porter|carter|washerwoman|night-soil|sweeper|rag-picker|rat-catcher|mudlark|charcoal/, skills: [], guild: false },
  { id: 'players', name: 'players and minstrels', re: /bard|minstrel|player|musician|juggler|tumbler|singer|dancer/, skills: ['musicianship', 'storytelling'], guild: true },
  { id: 'hunters', name: 'hunters and foresters', re: /hunter|trapper|woodsman|forester|furrier|warden of the woods/, skills: ['survival', 'tracking'], guild: false },
];
/**
 * The guild halls of the towns (Stage F3): each its own guild, by its role (`guild:<id>`). Its name,
 * the trades of its fellows (a pattern), the skills its terms ask (20 in one), the benches it keeps
 * (game/crafting.ts), and the name a warden of it has (game/reputation.ts).
 */
export const HALLS: Record<string, { name: string; re: RegExp; skills: string[]; benches: string[]; rep: RepType }> = {
  alchemists: { name: "alchemists' guild", re: /alchemist|apothecary/, skills: ['alchemy', 'herbalism'], benches: ['alchemist'], rep: 'academic' },
  smiths: { name: "smiths' guild", re: /smith|founder|cutler|armourer|farrier|smelter|jeweller|lapidary/, skills: ['smithing', 'armorsmith', 'weaponsmith', 'jewelsmith'], benches: ['forge', 'jeweller'], rep: 'trader' },
  masons: { name: "masons' guild", re: /mason|stonecutter|quarr|sculptor|carpenter|joiner/, skills: ['masonry', 'carpentry'], benches: ['mason', 'carpenter'], rep: 'trader' },
  weavers: { name: "weavers' guild", re: /weaver|tailor|seamstress|draper|clothier|dyer|fuller|spinner|glover|tanner/, skills: ['tailoring', 'hideworking'], benches: ['loom'], rep: 'trader' },
  physicians: { name: "physicians' guild", re: /physician|surgeon|barber|herbalist|healer|midwife/, skills: ['medicine', 'herbalism'], benches: [], rep: 'academic' },
  cartographers: { name: "cartographers' guild", re: /cartographer|map-?maker|surveyor/, skills: ['cartography'], benches: [], rep: 'academic' },
  warriors: { name: "warriors' guild", re: /mercenary|gladiator|sword|fencing|man-at-arms|woman-at-arms/, skills: ['longblades', 'shortblades', 'shield', 'polearms', 'unarmed', 'dodge'], benches: [], rep: 'warrior' },
  adventurers: { name: "adventurers' guild", re: /adventurer|sellsword|explorer|guide/, skills: ['survival', 'climbing', 'athletics', 'tracking'], benches: [], rep: 'hero' },
};
/** What a gift to a guild costs, by the rank held (apprentice, journeyman, master): dear, and dearer up the ranks (Stage F3). */
export const GUILD_GIFT = [150, 600, 2000];
/** What a gift adds to the guild's regard. */
const GIFT_REGARD = 5;
/** A master's pay for the guild's work, and what a thing bearing their mark sells for (Stage F3). */
const MASTER_PAY = 1.5, MASTER_MARK = 1.1;
/** A hall's guild puts out a member whose standing with it falls this low. */
const EXPELLED = -30;

/** The trades of the wanderer's past (actors/data/occupations.ts, the tracks). */
const TRACK_TRADE: Record<string, string> = {
  military: 'soldiers', civil: 'scholars', religion: 'clergy', academia: 'scholars', trades: 'merchants', craft: 'craftsfolk', woodland: 'hunters', seafaring: 'seafolk', performance: 'players', healing: 'healers', farming: 'farmers', magic: 'scholars',
};
/** Social standing by means, and by the wanderer's birth. */
const STATUS: Record<string, [string, string]> = {
  destitute: ['poor', 'the destitute'], poor: ['common', 'the common folk'], middling: ['common', 'the common folk'], comfortable: ['burghers', 'the well-to-do'], rich: ['nobility', 'the gentry and nobility'],
};
const BIRTH: Record<string, string> = { peasant: 'poor', townsfolk: 'common', craftsman: 'common', merchant: 'burghers', clergy: 'common', minor: 'nobility', noble: 'nobility' };
/** Orders that fight. */
const ARMED_ORDERS = new Set(['knights', 'mercenaries', 'assassins', 'hunters']);
/** Fellowship with one of a person's own factions, and the most it adds. */
const FELLOW = 12, FELLOW_MAX = 25;
/** What a war, or a rivalry, with one of the wanderer's known factions costs. */
const AT_WAR = 35, RIVAL = 10;
/** Hated so much (and at war), a faction's people come at the wanderer. */
const HATED = -60;
/** What joining asks: a fee (copper), and the standing that waives it (work done). */
const FEE = { guild: 50, town: 100, order: 80, faith: 10 };
const WAIVED = 25;
/** A harvest this poor or worse is a failed one (game/realms.ts): the hungry join the rebels. */
const HUNGRY = 0.8;
/** How near the wanderer the factions' quarrels break out (tiles); their chance an hour: a rival guilds' brawl; the rebels striking, at full unrest. */
const INCIDENT_NEAR = 25, GUILD_BRAWL = 0.08, REBEL_STRIKE = 0.12;
/** In a hundred grown folk of a city: hidden cultists; and rebels, at full unrest. */
const CULT_PCT = 1, REBEL_PCT = 6;

export class Factions {
  readonly book = new FactionBook();
  /** People who have come at the wanderer for a faction today, and secret signs exchanged. */
  private attacked = new Set<string>();
  private signed = new Set<string>();
  /** When the wanderer's home was first looked for (the memberships of their life wait a minute for it). */
  private waitFrom = -1;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  // ---- Who belongs to what --------------------------------------------------------------------

  /** A profession by trade. */
  static tradeOf(trade: string): (typeof TRADES)[number] | undefined {
    const t = trade.toLowerCase();
    return TRADES.find((x) => x.re.test(t));
  }

  // ---- The guild halls (Stage F3) ---------------------------------------------------------------

  /** The guild halls of the settlement about the wanderer (their ids: "smiths"), as its places are known. */
  hallsHere(): Set<string> {
    const site = this.s.settlementSite();
    return new Set((site?.places ?? []).map((p) => p.role ?? '').filter((r) => r.startsWith('guild:') && HALLS[r.slice(6)]).map((r) => r.slice(6)));
  }

  /** The hall a trade's people belong to, where the town about has it. */
  hallFor(trade: string): string | null {
    const t = trade.toLowerCase(), here = this.hallsHere();
    return Object.keys(HALLS).find((h) => here.has(h) && HALLS[h].re.test(t)) ?? null;
  }

  /** A hall's guild in a town, as a faction. */
  hallGuild(hall: string, town: { id: string; name: string }): Faction {
    return { id: `guild:${hall}@${town.id}`, kind: 'guild', name: `the ${HALLS[hall].name} of ${town.name}` };
  }

  /** The hall a place is (its id: "smiths"), if it is one. */
  hallOf(p: SitePlace): string | null {
    const role = p.role ?? '';
    return role.startsWith('guild:') && HALLS[role.slice(6)] ? role.slice(6) : null;
  }

  /** The wanderer's rank in a hall's guild (0 apprentice to 3 warden), or -1 for none (not a member, or not a hall). */
  hallRank(p: SitePlace): number {
    const hall = this.hallOf(p), town = this.town();
    if (!hall || !town) return -1;
    const id = `guild:${hall}@${town.id}`;
    return this.book.isMember(id) ? this.book.rank(id) : -1;
  }

  /** The wanderer's rank in the guild of a person's hall (as `hallRank`), for the work they give and the goods they buy. */
  fellowRank(r: Resident): number {
    const g = this.of(r).find((f) => f.kind === 'guild' && Object.keys(HALLS).some((h) => f.id.startsWith(`guild:${h}@`)));
    return g && this.book.isMember(g.id) ? this.book.rank(g.id) : -1;
  }

  /** The craft (a skill) a thing of the wanderer's making was made by: its recipe's, or alchemy for a brew; null where not theirs. */
  craftOf(it: Item): string | null {
    const me = this.s.player?.get(Identity)?.name;
    if (!me || it.maker !== me) return null;
    if (it.def === 'brew') return 'alchemy';
    return RECIPES.find((r) => r.outputs.some((o) => o.item === it.def))?.skill ?? null;
  }

  /** A master's mark (Stage F3): a thing of the wanderer's own making in a craft whose guild of this town has them as a master sells for a tenth more. */
  markFactor(it: Item): number {
    const town = this.town(), craft = this.craftOf(it);
    if (!town || !craft) return 1;
    return Object.keys(HALLS).some((h) => HALLS[h].skills.includes(craft) && this.book.isMember(`guild:${h}@${town.id}`) && this.book.rank(`guild:${h}@${town.id}`) >= 2) ? MASTER_MARK : 1;
  }

  /** What work for a hall's guild pays a master of it (Stage F3): half again; else 1. */
  payFactor(who: Resident | null, place: SitePlace | null): number {
    const rank = place ? this.hallRank(place) : who ? this.fellowRank(who) : -1;
    return rank >= 2 ? MASTER_PAY : 1;
  }

  /** Whether a bench is the wanderer's free here: a hall of this town keeps it, and they belong to its guild. */
  freeBench(kind: string): boolean {
    const town = this.town();
    return !!town && Object.keys(HALLS).some((h) => HALLS[h].benches.includes(kind) && this.book.isMember(`guild:${h}@${town.id}`));
  }

  /** A gift that may be made to a hall's guild: its cost, and why not. Null where not a member, or a warden already. */
  giftOption(p: SitePlace): { label: string; cost: number; why: string | null } | null {
    const rank = this.hallRank(p);
    if (rank < 0 || rank >= GUILD_GIFT.length) return null;
    const cost = GUILD_GIFT[rank], inv = this.s.player?.get(Inventory);
    return { label: `Make the guild a gift (${cost} copper; it counts toward your next rank)`, cost, why: (inv?.money() ?? 0) < cost ? `It costs ${cost} copper.` : null };
  }

  /** Makes a hall's guild a gift: paid, the guild the better for it, and a piece of work toward a rank. Returns what was said. */
  gift(p: SitePlace): string {
    const o = this.giftOption(p), hall = this.hallOf(p), town = this.town(), inv = this.s.player?.get(Inventory);
    if (!o || !hall || !town || !inv) return '';
    if (o.why || !inv.pay(o.cost)) return o.why ?? `It costs ${o.cost} copper.`;
    const f = this.hallGuild(hall, town);
    this.book.deed(f, 'a gift', GIFT_REGARD, this.g.time);
    this.book.work.set(f.id, (this.book.work.get(f.id) ?? 0) + 1);
    this.s.player?.changed();
    const said = `The warden of the hall takes your gift of ${o.cost} copper with thanks, and has it written in the guild's book.`;
    this.promote(f.id);
    return said;
  }

  /** The settlement about the wanderer: its id and name, and whether it is a town or city (with guilds). */
  private town(): { id: string; name: string; big: boolean } | null {
    const t = this.g.hud.settlement;
    return t ? { id: t.id, name: t.name, big: t.tier === 'town' || t.tier === 'city' } : null;
  }

  /** The realm about the wanderer (its node in game/realms.ts), from the settlements' realms. */
  private realmNode() {
    const id = this.s.reputation.here().realm?.id;
    const n = id && /^k\d+$/.test(id) ? Number(id.slice(1)) : NaN;
    return Number.isFinite(n) ? this.s.realms.realm(n) : undefined;
  }

  /** The factions a person belongs to. */
  of(r: Resident): Faction[] {
    const out: Faction[] = [], p = r.p, town = this.town(), here = this.s.reputation.here();
    const add = (f: Faction) => out.push(f);
    // Robbers and the like: outlaws of the region, nothing more.
    if (p.template === 'bandit' || /^(brigands|footpads|band|ruin):/.test(p.homeId)) {
      const reg = here.region ?? here.realm;
      add({ id: `outlaws:${reg?.id ?? 'wild'}`, kind: 'outlaws', name: `the outlaws of ${reg?.name ?? 'the wilds'}` });
      return out;
    }
    const st = STATUS[p.means];
    if (st) add({ id: `status:${st[0]}`, kind: 'status', name: st[1] });
    const tr = Factions.tradeOf(p.trade);
    if (tr) {
      add({ id: `trade:${tr.id}`, kind: 'trade', name: tr.name });
      // Their craft's hall's guild, where the town has the hall (Stage F3); else their trade's.
      const hall = town?.big ? this.hallFor(p.trade) : null;
      if (hall && town) add(this.hallGuild(hall, town));
      else if (tr.guild && town?.big) add({ id: `guild:${tr.id}@${town.id}`, kind: 'guild', name: `the guild of ${tr.name} of ${town.name}` });
    } else {
      const hall = town?.big ? this.hallFor(p.trade) : null;
      if (hall && town) add(this.hallGuild(hall, town));
    }
    if (here.city) add({ id: `town:${here.city.id}`, kind: 'town', name: `the people of ${here.city.name}` });
    if (here.region && here.region.id !== here.realm?.id) add({ id: `region:${here.region.id}`, kind: 'region', name: here.region.name });
    if (here.realm) add({ id: `realm:${here.realm.id}`, kind: 'realm', name: here.realm.name });
    if (p.faith) add({ id: `faith:${p.faith}`, kind: 'faith', name: p.faith });
    if (p.order) add({ id: `order:${p.order.key}`, kind: 'order', name: p.order.name, ...(p.order.secret ? { secret: true } : {}) });
    if (town) {
      if (isWatch(r)) add({ id: `watch:${town.id}`, kind: 'watch', name: `the watch of ${town.name}` });
      if (/beggar|rag-picker|mudlark/.test(p.trade.toLowerCase()) || (p.means === 'destitute' && p.homeId.startsWith('street'))) add({ id: `beggars:${town.id}`, kind: 'beggars', name: `the beggars of ${town.name}` });
      if (p.template === 'thief' || /thief|cutpurse|fence|smuggler/.test(p.trade.toLowerCase()) || /fences stolen goods|runs with the smugglers|picks pockets/.test(p.note ?? '')) add(this.thieves(town));
      const h = hashString(`faction#${p.id}`) % 100;
      if (town.big && p.age >= 18 && h < CULT_PCT) add(this.cult(town));
      const rb = this.unrest();
      if (rb && p.age >= 16 && (p.means === 'poor' || p.means === 'middling' || p.means === 'destitute') && (h + 37) % 100 < Math.round(REBEL_PCT * rb.unrest)) add(this.rebels()!);
    }
    return out;
  }

  /** The thieves of a town (secret). */
  private thieves(town: { id: string; name: string }): Faction {
    return { id: `thieves:${town.id}`, kind: 'thieves', name: `the thieves of ${town.name}`, secret: true };
  }

  /** A city's hidden cult (secret). */
  private cult(town: { id: string; name: string }): Faction {
    return { id: `cult:${town.id}`, kind: 'cult', name: `the Hidden Ones of ${town.name}`, secret: true };
  }

  /** The rebels of the realm about the wanderer, if it has them (secret). */
  private rebels(): Faction | null {
    const n = this.realmNode(), u = this.unrest();
    return n && u ? { id: `rebels:${n.id}`, kind: 'rebels', name: u.name, secret: true } : null;
  }

  /**
   * The unrest of the realm about the wanderer now (stage F2): its rebels' cause from its history
   * (worker/realms.ts), raised by a failed harvest (a fifth) and by a war going on (a tenth). A realm
   * with no rebels at the start gets them ("the Hungry") when a failed harvest and a war raise its
   * unrest to a quarter. Null: no rebels.
   */
  unrest(): { name: string; cause: string; unrest: number } | null {
    const n = this.realmNode();
    if (!n) return null;
    const hungry = this.s.realms.harvest(n.id) < HUNGRY ? 0.2 : 0, war = this.s.realms.atWar(n.id) ? 0.1 : 0;
    const base = n.rebels?.unrest ?? 0, u = Math.min(1, base + hungry + war);
    if (n.rebels) return { ...n.rebels, unrest: u };
    return u >= 0.25 ? { name: 'the Hungry', cause: 'bread, and an end to the lords\' taxes', unrest: u } : null;
  }

  // ---- Rivalries and wars ---------------------------------------------------------------------

  /** How two factions stand: at war, rivals, allies, or neither. */
  relation(a: Faction, b: Faction): 'war' | 'rival' | 'allied' | 'neutral' {
    if (a.id === b.id) return 'allied';
    const pair = (x: FactionKind, y: FactionKind) => (a.kind === x && b.kind === y) || (a.kind === y && b.kind === x);
    const other = (k: FactionKind) => (a.kind === k ? b : a);
    if (pair('watch', 'thieves') || pair('watch', 'outlaws') || pair('watch', 'rebels') || pair('watch', 'cult')) return 'war';
    // (`other(k)`: the one of the two that is not of kind k.) A realm and its own rebels.
    if (pair('realm', 'rebels')) return other('rebels').id === `realm:k${other('realm').id.split(':')[1]}` ? 'war' : 'neutral';
    if (pair('status', 'rebels')) return other('rebels').id === 'status:nobility' ? 'war' : 'neutral';
    if (pair('cult', 'faith')) return 'rival';
    if (a.kind === 'realm' && b.kind === 'realm') {
      const x = Number(a.id.split(':k')[1]), y = Number(b.id.split(':k')[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return 'neutral';
      const k = this.s.realms.kind(x, y);
      return k === 'war' ? 'war' : k === 'rival' ? 'rival' : k === 'alliance' || k === 'league' ? 'allied' : 'neutral';
    }
    if (a.kind === 'order' && b.kind === 'order') {
      const ka = a.name.toLowerCase(), kb = b.name.toLowerCase();
      if ((/knight/.test(ka) && /assassin|thie/.test(kb)) || (/knight/.test(kb) && /assassin|thie/.test(ka))) return 'war';
    }
    if (a.kind === 'guild' && b.kind === 'guild' && a.id.split('@')[1] === b.id.split('@')[1]) return hashString(`rival#${[a.id, b.id].sort().join('|')}`) % 6 === 0 ? 'rival' : 'neutral';
    if (pair('thieves', 'guild') && other('guild').id.startsWith('guild:merchants')) return 'rival';
    if (a.kind === 'town' && b.kind === 'town') return hashString(`rival#${[a.id, b.id].sort().join('|')}`) % 10 === 0 ? 'rival' : 'neutral';
    return 'neutral';
  }

  // ---- What they think of the wanderer --------------------------------------------------------

  /** A faction the wanderer belongs to, as a Faction. */
  private mine(): Faction[] {
    return [...this.book.members].map(([id, m]) => ({ id, kind: m.kind, name: m.name, ...(m.secret ? { secret: true } : {}) }));
  }

  /**
   * What a person thinks of the wanderer for their factions: their factions' standings weighed by
   * kind, fellowship where they share one, and worse where the wanderer is known to belong to one at
   * war with (or a rival of) theirs. With whether there is a war between them, and what they share.
   */
  view(r: Resident): { value: number; war: Faction | null; fellow: Faction[] } {
    const t = this.g.time, theirs = this.of(r), mine = this.mine();
    let sum = 0, wsum = 0;
    for (const f of theirs) {
      const w = WEIGHT[f.kind];
      sum += w * this.book.standing(f.id, t);
      wsum += w;
    }
    let value = wsum ? sum / wsum : 0;
    const fellow = theirs.filter((f) => this.book.isMember(f.id) && f.kind !== 'region' && f.kind !== 'realm' && f.kind !== 'status');
    value += Math.min(FELLOW_MAX, fellow.length * FELLOW);
    let war: Faction | null = null;
    for (const f of theirs) for (const m of mine) {
      // A secret membership is unknown to outsiders, unless exposed.
      if (!this.book.known(m.id)) continue;
      const rel = this.relation(f, m);
      if (rel === 'war') {
        value -= AT_WAR;
        war ??= m;
      } else if (rel === 'rival') value -= RIVAL;
    }
    return { value: Math.max(-100, Math.min(100, value)), war, fellow };
  }

  // ---- Deeds ----------------------------------------------------------------------------------

  /**
   * A deed for or against a person: their factions think the better or worse of the wanderer (the
   * close ones in full, their profession, standing and town by half, their region and realm by a
   * quarter), and the factions at war with theirs the opposite way, by half.
   */
  toward(r: Resident, value: number, why: string): void {
    const t = this.g.time, theirs = this.of(r);
    const share: Record<FactionKind, number> = { status: 0.5, trade: 0.5, guild: 1, order: 1, town: 0.5, region: 0.25, realm: 0.25, rebels: 1, faith: 0.5, cult: 1, beggars: 1, thieves: 1, watch: 1, outlaws: 1 };
    for (const f of theirs) this.book.deed(f, why, value * share[f.kind], t);
    // The enemies of their factions (those of the wanderer's own about): the watch for thieves and outlaws, a realm for its rebels.
    if (value < 0) {
      const town = this.town();
      if (town && theirs.some((f) => f.kind === 'thieves' || f.kind === 'outlaws' || f.kind === 'cult')) this.book.deed({ id: `watch:${town.id}`, kind: 'watch', name: `the watch of ${town.name}` }, `against ${why}`, -value * 0.3, t);
    }
  }

  /** A deed for or against a faction itself. */
  forFaction(f: Faction, value: number, why: string): void {
    this.book.deed(f, why, value, this.g.time);
  }

  /** Work done for a person or a place: their factions think the better of the wanderer, and it counts toward being asked to join. */
  workFor(r: Resident | null, place: SitePlace | null, value: number): void {
    const fs = r ? this.of(r) : place ? this.placeFactions(place) : [];
    if (r) this.toward(r, value, 'work done');
    else for (const f of fs) this.book.deed(f, 'work done', value, this.g.time);
    for (const f of fs) {
      if (f.kind === 'region' || f.kind === 'realm' || f.kind === 'status') continue;
      this.book.work.set(f.id, (this.book.work.get(f.id) ?? 0) + 1);
      this.mayInvite(f, 'work');
      this.promote(f.id);
    }
  }

  /** A rank earned in a faction the wanderer belongs to (stage F2): told, and what it gives. */
  promote(id: string): void {
    const r = this.book.earned(id, this.g.time), m = this.book.members.get(id);
    if (r === null || !m) return;
    this.g.say(`You are made ${/^[aeiou]/.test(rankName(m.kind, r)) ? 'an' : 'a'} ${rankName(m.kind, r)} of ${m.name}.`);
    // A warden of a hall's guild is known for the craft (Stage F3).
    const hall = Object.keys(HALLS).find((h) => id.startsWith(`guild:${h}@`));
    if (hall && r >= 3) {
      this.s.reputation.deed(HALLS[hall].rep, 8, 3);
      this.g.say(`Word goes about that you are a warden of ${m.name}.`);
    }
    // An order of arms arms its officers.
    if (m.kind === 'order' && r === 2 && !m.secret) {
      const inv = this.s.player?.get(Inventory);
      const arms = makeItem('sword', { quality: 'fine', name: `sword of ${m.name.replace(/^the /, '')}` });
      if (inv && inv.stow(arms)) this.g.ground.put(this.g.px, this.g.py, [arms]);
      this.g.say(`${cap(m.name)} give you their arms: a fine sword, with their mark on the blade.`);
    }
  }

  /** The factions a place stands for: a guildhall its guild, a temple the faith of the town, an order's house its order, a town hall the town. */
  placeFactions(p: SitePlace): Faction[] {
    const town = this.town(), out: Faction[] = [];
    const role = p.role ?? '';
    // A college of mages (docs/design/magic.md, Stage M2): joined as a guild, its ranks opening its teaching (game/teaching.ts).
    if (role === 'guild:mages' || (role === 'magetower' && p.college)) out.push({ id: `college:${p.id}`, kind: 'guild', name: role === 'guild:mages' ? `the college of mages of ${town?.name ?? 'the town'}` : `the college of ${p.name.replace(/^The /, 'the ')}` });
    else if (role.startsWith('guild:') && town && HALLS[role.slice(6)]) out.push(this.hallGuild(role.slice(6), town));
    else if (role.startsWith('guild:') && town) {
      const tr = Factions.tradeOf(role.slice(6)) ?? Factions.tradeOf(p.name);
      if (tr) out.push({ id: `guild:${tr.id}@${town.id}`, kind: 'guild', name: `the guild of ${tr.name} of ${town.name}` });
    }
    if (role.startsWith('order:') && p.order) out.push({ id: `order:${p.order}`, kind: 'order', name: p.name.replace(/^(The )?/, 'the '), ...(/thieves|assassins/.test(role) ? { secret: true } : {}) });
    if (p.kind === 'temple' || role === 'temple' || role === 'shrine') {
      const f = this.townFaith();
      if (f) out.push({ id: `faith:${f}`, kind: 'faith', name: f });
    }
    if (role === 'townhall' && town) out.push({ id: `town:${town.id}`, kind: 'town', name: `the people of ${town.name}` });
    return out;
  }

  /** The faith most of the people about keep. */
  private townFaith(): string | null {
    const n = new Map<string, number>();
    for (const r of this.s.people.all()) if (r.p.faith) n.set(r.p.faith, (n.get(r.p.faith) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  // ---- Joining --------------------------------------------------------------------------------

  /** The memberships of the wanderer's life: their standing, home town, its region and realm, their faith, the trades of their past (once). */
  private bornInto(): void {
    const a = this.s.player, id = a?.get(Identity)?.d;
    if (!a || !id || this.book.born) return;
    const home = this.g.sites.find((x) => x.id === id.homeId);
    // (Wait for the home town's place to be known, if it is near; a wanderer far from home takes what can be known.)
    if (this.waitFrom < 0) this.waitFrom = this.g.time;
    if (!home && this.g.time - this.waitFrom < 60) return;
    this.book.born = true;
    const t = this.g.time, st = BIRTH[id.standing] ?? 'common';
    this.book.join({ id: `status:${st}`, kind: 'status', name: Object.values(STATUS).find(([k]) => k === st)![1] }, 'born', t);
    this.book.join({ id: `town:${id.homeId}`, kind: 'town', name: `the people of ${id.homeName}` }, 'born', t);
    if (home?.region && home.region.id !== home.realm?.id) this.book.join({ id: `region:${home.region.id}`, kind: 'region', name: home.region.name }, 'born', t);
    if (home?.realm) this.book.join({ id: `realm:${home.realm.id}`, kind: 'realm', name: home.realm.name }, 'born', t);
    if (id.faith) this.book.join({ id: `faith:${id.faith}`, kind: 'faith', name: id.faith }, 'born', t);
    for (const track of Object.keys(a.get(History)?.d.ranks ?? {})) {
      const tr = TRADES.find((x) => x.id === TRACK_TRADE[track]);
      if (tr) this.book.join({ id: `trade:${tr.id}`, kind: 'trade', name: tr.name }, 'born', t);
      if (track === 'thief') this.book.join({ ...this.thieves({ id: id.homeId, name: id.homeName }) }, 'born', t);
    }
  }

  /** An invitation to join (a secret faction's, or one earned by work), told once. */
  private mayInvite(f: Faction, how: 'work' | 'invited'): void {
    if (this.book.isMember(f.id) || this.book.offers.has(f.id)) return;
    const t = this.g.time;
    if (how === 'work' && ((this.book.work.get(f.id) ?? 0) < 3 || this.book.standing(f.id, t) < WAIVED)) return;
    this.book.offers.set(f.id, { name: f.name, kind: f.kind, ...(f.secret ? { secret: true } : {}), t });
    this.g.say(how === 'work' ? `Word comes that ${f.name} would have you as one of their own, for the work you have done. (The journal: Your name.)` : `You are asked, quietly, whether you would join ${f.name}. (The journal: Your name.)`);
  }

  /** Accepts an invitation. */
  accept(id: string): string {
    const o = this.book.offers.get(id);
    if (!o) return '';
    this.book.join({ id, kind: o.kind, name: o.name, ...(o.secret ? { secret: true } : {}) }, o.secret ? 'invited' : 'work', this.g.time);
    return o.secret ? `You are one of ${o.name} now. Its members will know you by its signs; others must not.` : `You are one of ${o.name} now.`;
  }

  decline(id: string): void {
    this.book.offers.delete(id);
  }

  /** A hall's guild puts out a member who has fallen so far in its regard (Stage F3): their rank and work are gone with them. */
  expel(): void {
    const t = this.g.time;
    for (const [id, m] of [...this.book.members]) {
      if (!Object.keys(HALLS).some((h) => id.startsWith(`guild:${h}@`)) || this.book.standing(id, t) > EXPELLED) continue;
      this.book.members.delete(id);
      this.book.work.delete(id);
      this.g.say(`Word reaches you that ${m.name} has struck your name from its book: you are no longer of the guild.`);
    }
  }

  /** Leaves a faction. */
  leave(id: string): string {
    const m = this.book.members.get(id);
    if (!m) return '';
    this.book.leave(id, this.g.time);
    return `You are no longer one of ${m.name}.`;
  }

  /** What can be asked at a place to join its faction: the label, why not (if not), and what it costs. */
  joinOptions(p: SitePlace): { id: string; label: string; why?: string; fee: number }[] {
    const out: { id: string; label: string; why?: string; fee: number }[] = [];
    const t = this.g.time, a = this.s.player, inv = a?.get(Inventory), sk = a?.get(Skills);
    for (const f of this.placeFactions(p)) {
      if (this.book.isMember(f.id)) continue;
      if (f.secret) continue;
      const st = this.book.standing(f.id, t), waived = st >= WAIVED;
      const kind = f.kind === 'guild' ? 'guild' : f.kind === 'town' ? 'town' : f.kind === 'order' ? 'order' : 'faith';
      const fee = waived ? 0 : FEE[kind];
      let why: string | undefined;
      if (st < 0) why = `${cap(f.name)} think too little of you (${standingWord(st)}).`;
      else if (f.id.startsWith('college:')) why = a ? whyNotBegin(a) ?? undefined : undefined;
      else if (f.kind === 'guild' && !waived) {
        const hall = Object.keys(HALLS).find((h) => f.id.startsWith(`guild:${h}@`));
        const skills = hall ? HALLS[hall].skills : TRADES.find((x) => f.id.startsWith(`guild:${x.id}@`))?.skills ?? [];
        const best = Math.max(0, ...skills.map((k) => sk?.effective(k) ?? 0));
        if (skills.length && best < 20) why = `The guild takes only those who know the craft (${skills.map((k) => SKILL.get(k)?.name ?? k).join(', ')}), or have worked for it.`;
      } else if (f.kind === 'town' && st < 10 && !waived) why = `The town makes burgesses only of those it knows well (${standingWord(st)}).`;
      else if (f.kind === 'faith') {
        const other = [...this.book.members].find(([, m]) => m.kind === 'faith');
        if (other) why = `You keep ${other[1].name}: forsake it first (the journal).`;
      }
      if (!why && (inv?.money() ?? 0) < fee) why = `It costs ${fee} copper to join.`;
      const verb = f.kind === 'faith' ? `Take the faith of ${f.name}` : f.kind === 'town' ? `Become a burgess of ${f.name.replace(/^the people of /, '')}` : `Ask to join ${f.name}`;
      out.push({ id: `join:${f.id}`, label: `${verb}${fee ? ` (${fee} copper)` : ''}`, ...(why ? { why } : {}), fee });
    }
    return out;
  }

  /** Joins a place's faction (its terms met). */
  joinAt(p: SitePlace, id: string): string {
    const o = this.joinOptions(p).find((x) => x.id === id);
    const f = this.placeFactions(p).find((x) => `join:${x.id}` === id);
    if (!o || !f || o.why) return o?.why ?? '';
    if (o.fee) this.s.player?.get(Inventory)?.pay(o.fee);
    this.book.join(f, (this.book.work.get(f.id) ?? 0) >= 3 ? 'work' : 'asked', this.g.time);
    return f.kind === 'faith' ? `You take the faith of ${f.name}.` : f.kind === 'town' ? `Your name is written in the roll of burgesses of ${f.name.replace(/^the people of /, '')}.` : `You are made one of ${f.name}.`;
  }

  // ---- Each turn ------------------------------------------------------------------------------

  /**
   * Each turn on the local map: the memberships of the wanderer's life given (once); those of a
   * faction at war with the wanderer's who hate them come at them; a secret faction's member who
   * thinks well of the wanderer (or the thieves, of one known as a criminal) may ask them to join.
   */
  run(): void {
    this.bornInto();
    this.expel();
    if (this.s.state.mode !== 'local') return;
    this.incidents();
    const g = this.g, day = Math.floor(g.time / 86400);
    for (const r of this.s.people.all()) {
      if (r.fight || r.plight || r.where === 'asleep' || r.z !== g.z || r.p.age < 16 || this.s.spared(r)) continue;
      if (Math.max(Math.abs(r.x - g.px), Math.abs(r.y - g.py)) > 8 || !g.isVisible(r.x, r.y)) continue;
      const key = `${r.p.id}#${day}`;
      if (this.attacked.has(key)) continue;
      const v = this.view(r);
      if (!v.war || v.value > HATED) continue;
      this.attacked.add(key);
      if (this.attacked.size > 300) this.attacked.clear();
      const theirs = this.of(r);
      const intent = isWatch(r) ? 'arrest' : theirs.some((f) => f.kind === 'rebels' || f.kind === 'outlaws' || f.kind === 'cult' || (f.kind === 'order' && ARMED_ORDERS.has(r.p.order?.kind ?? '')) || f.id === 'trade:soldiers') ? 'kill' : 'brawl';
      this.s.strife.start(r, intent, 'player', g.time);
      const f = r.fight as { began?: boolean } | null | undefined;
      if (f) f.began = true;
      g.say(`${this.s.people.voice(r, intent === 'arrest' ? `You are one of ${v.war.name}. You will come with me.` : `One of ${v.war.name}! You will not walk here.`, cap(callName(r, this.s.people.opinions)))} ${r.p.female ? 'She' : 'He'} comes at you.`);
      return;
    }
  }

  // ---- Stage F2: the factions about their own quarrels -----------------------------------------

  /**
   * Once an hour about the wanderer in a settlement (stage F2): a brawl between people of two rival
   * guilds; the rebels striking at the watch, a soldier or one of the nobility (more where there is
   * more unrest); and the rebels' marks on the walls, once a day. Each side's fellows near by (one
   * each) may join in.
   */
  private incidents(): void {
    const g = this.g, town = this.town(), hour = Math.floor(g.time / 3600);
    if (!town || hour === this.lastHour) return;
    this.lastHour = hour;
    const near = [...this.s.people.all()].filter((r) => !r.fight && !r.plight && r.where !== 'asleep' && r.z === g.z && r.p.age >= 16 && !this.s.spared(r)
      && Math.max(Math.abs(r.x - g.px), Math.abs(r.y - g.py)) <= INCIDENT_NEAR);
    const roll = (k: string) => (hashString(`incident#${k}#${town.id}#${hour}`) % 1000) / 1000;
    // Rival guilds.
    if (roll('guild') < GUILD_BRAWL) {
      for (const a of near) {
        const ga = this.of(a).find((f) => f.kind === 'guild');
        if (!ga) continue;
        const b = near.find((x) => x !== a && Math.max(Math.abs(x.x - a.x), Math.abs(x.y - a.y)) <= 10 && this.of(x).some((f) => f.kind === 'guild' && this.relation(ga, f) === 'rival'));
        if (!b) continue;
        const gb = this.of(b).find((f) => f.kind === 'guild')!;
        this.clash(a, b, near, `${cap(callName(a, this.s.people.opinions))} and ${callName(b, this.s.people.opinions)} fall to blows: an old quarrel between ${ga.name} and ${gb.name}.`);
        return;
      }
    }
    // The rebels.
    const u = this.unrest();
    if (u && roll('rebels') < REBEL_STRIKE * u.unrest) {
      const rebels = near.filter((r) => this.of(r).some((f) => f.kind === 'rebels'));
      for (const a of rebels) {
        const b = near.find((x) => x !== a && (isWatch(x) || x.p.means === 'rich' || Factions.tradeOf(x.p.trade)?.id === 'soldiers') && Math.max(Math.abs(x.x - a.x), Math.abs(x.y - a.y)) <= 12);
        if (!b) continue;
        this.clash(a, b, near, `${cap(callName(a, this.s.people.opinions))} falls on ${callName(b, this.s.people.opinions)}, crying "For ${u.name}!"`);
        return;
      }
    }
    const day = Math.floor(g.time / 86400);
    if (u && this.marked !== `${town.id}#${day}` && roll('marks') < u.unrest * 0.5 && hour % 24 >= 6 && hour % 24 < 10) {
      this.marked = `${town.id}#${day}`;
      g.say(`Overnight someone has chalked words on the walls of ${town.name}: "${cap(u.cause)}." The watch are scrubbing them off.`);
    }
  }
  private lastHour = -1;
  private marked = '';

  /** Two set on each other (people fight one another with fists: world/strife.ts), and one fellow of each side near by joining in. */
  private clash(a: Resident, b: Resident, near: Resident[], said: string): void {
    const g = this.g;
    this.s.strife.start(a, 'brawl', b.p.id, g.time);
    this.s.strife.start(b, 'brawl', a.p.id, g.time);
    const fa = this.of(a).filter((f) => f.kind !== 'region' && f.kind !== 'realm' && f.kind !== 'status' && f.kind !== 'town' && f.kind !== 'faith');
    const fb = this.of(b).filter((f) => f.kind !== 'region' && f.kind !== 'realm' && f.kind !== 'status' && f.kind !== 'town' && f.kind !== 'faith');
    const help = (side: Faction[], foe: Resident, not: Resident) => near.find((x) => x !== not && x !== foe && !x.fight && this.of(x).some((f) => side.some((y) => y.id === f.id)) && Math.max(Math.abs(x.x - not.x), Math.abs(x.y - not.y)) <= 8);
    const ha = help(fa, b, a), hb = help(fb, a, b);
    if (ha) this.s.strife.start(ha, 'brawl', b.p.id, g.time);
    if (hb) this.s.strife.start(hb, 'brawl', a.p.id, g.time);
    if (g.isVisible(a.x, a.y) || g.isVisible(b.x, b.y)) g.say(`${said}${ha || hb ? ' Others join in.' : ''}`);
  }

  /**
   * The wanderer strikes one of two people fighting (game/justice.ts): they have taken a side. The
   * other's factions think the better of them, the struck one's the worse (the crime itself aside).
   */
  tookSide(struck: Resident): void {
    const foeId = struck.fight?.foe;
    if (!foeId || foeId === 'player') return;
    const other = [...this.s.people.all()].find((r) => r.p.id === foeId);
    if (other) this.toward(other, 8, 'took our side');
  }

  // ---- Stage F2: fences ----------------------------------------------------------------------

  /** Whether a person will buy stolen goods of the wanderer: one who fences them, or a fellow of the thieves (to a hand or better). */
  fences(r: Resident): boolean {
    if (/fences stolen goods/.test(r.p.note ?? '')) return true;
    const th = this.of(r).find((f) => f.kind === 'thieves');
    return !!th && this.book.isMember(th.id) && this.book.rank(th.id) >= 1;
  }

  /**
   * Sells to a fence: the stolen goods carried at two fifths of their worth (more for a fingersmith
   * of the thieves), and the poisons (potions and oils of poison: docs/design/alchemy.md, Stage A4b)
   * at their full worth. Returns what was said.
   */
  fence(r: Resident): string {
    const inv = this.s.player?.get(Inventory);
    if (!inv || !this.fences(r)) return '';
    const hot = inv.d.items.filter((i) => i.stolen && !inv.descendants(i.uid).length);
    const poisons = inv.d.items.filter((i) => !i.stolen && poisonous(i) && !i.loc?.at?.startsWith('worn'));
    if (!hot.length && !poisons.length) return 'You have nothing they would want.';
    const th = this.of(r).find((f) => f.kind === 'thieves');
    const share = th && this.book.rank(th.id) >= 2 ? 0.55 : 0.4;
    const forHot = Math.floor(hot.reduce((n, i) => n + itemValue(i), 0) * share), forPoison = poisons.reduce((n, i) => n + itemValue(i), 0);
    const pay = Math.max(1, forHot + forPoison);
    for (const it of [...hot, ...poisons]) inv.drop(it.uid);
    inv.earn(pay);
    this.s.player?.changed();
    if (th) this.book.deed(th, 'brought goods to fence', 2, this.g.time);
    this.s.reputation.deed('criminal', 1, 1);
    const said = [
      ...(hot.length ? [`${Math.round(share * 100)} in a hundred of what they are worth${poisons.length ? ` for the goods (${forHot})` : ''}`] : []),
      ...(poisons.length ? [`the full worth of the poison (${forPoison}), and no questions`] : []),
    ];
    return `They look the things over without a word, and count out ${pay} copper: ${said.join('; ')}.`;
  }

  /** What a fence asks for a draught of poison, over its worth. */
  static readonly POISON_MARKUP = 1.5;

  /** A draught of poison a fence will sell (Stage A4b), and its price; none if they have none to hand. */
  poisonFor(r: Resident): { item: ReturnType<typeof makeItem>; price: number } | null {
    if (!this.fences(r)) return null;
    const day = Math.floor(this.g.time / 86400);
    let k = hashString(`poison|${r.p.id}|${day}`);
    const rnd = () => ((k = (Math.imul(k, 1103515245) + 12345) >>> 0) / 4294967296);
    const local = new Set((this.s.alchemy.localPlants() ?? []).map((p) => plantIngredientId(p.name)));
    const p = this.s.alchemy.shopBrew('toxin', local, rnd);
    if (!p) return null;
    const item = makeItem('brew', { qty: 1 });
    item.potion = p;
    return { item, price: Math.max(1, Math.round(itemValue(item) * Factions.POISON_MARKUP)) };
  }

  /** Buys a draught of poison from a fence. Returns what was said. */
  buyPoison(r: Resident): string {
    const inv = this.s.player?.get(Inventory), o = this.poisonFor(r);
    if (!inv || !o) return 'They shake their head: nothing of that kind to be had today.';
    if (!inv.pay(o.price)) return `It would cost you ${o.price} copper, and you have not got it.`;
    const why = inv.stow(o.item);
    if (why) this.g.ground.put(this.g.px, this.g.py, [o.item]);
    this.s.player?.changed();
    this.s.reputation.deed('criminal', 1, 1);
    return `They slip you ${itemName(o.item, true)}, wrapped in a rag, for ${o.price} copper. "You did not have it from me."`;
  }

  /**
   * Meeting someone face to face (game/talking.ts): a fellow of a secret faction makes its sign
   * (once); and a member of a secret faction who thinks well of the wanderer (or the thieves, of one
   * known as a criminal) asks them to join. Returns what was said, if anything.
   */
  meet(r: Resident): string | null {
    const theirs = this.of(r).filter((f) => f.secret);
    if (!theirs.length) return null;
    const name = cap(callName(r, this.s.people.opinions));
    for (const f of theirs) {
      if (this.book.isMember(f.id)) {
        if (this.signed.has(`${r.p.id}#${f.id}`)) continue;
        this.signed.add(`${r.p.id}#${f.id}`);
        return `${name} makes a small sign, one only ${f.name} know, and you answer it.`;
      }
      const t = this.g.time, like = this.s.people.opinions.of(r.p.id, t);
      const crim = f.kind === 'thieves' && this.s.reputation.known('criminal') >= 30;
      if (crim || this.book.standing(f.id, t) >= 30 || like >= 50) {
        this.mayInvite(f, 'invited');
        if (this.book.offers.has(f.id)) return `${name} draws you aside, and speaks low: there are friends here who could use one like you.`;
      }
    }
    return null;
  }

  /** A secret membership exposed (the watch finding contraband on a thief, say): its enemies will know. */
  expose(kind: FactionKind): void {
    for (const [id, m] of this.book.members) if (m.kind === kind && this.book.expose(id)) this.g.say(`It will be known now that you are one of ${m.name}.`);
  }

  /** The shops' price factor for a keeper (or a place): a fellow guild member pays a tenth less; the merchants' regard moves it a little more. */
  priceFactor(keeper?: Resident | null): number {
    const t = this.g.time, town = this.town();
    let f = 1 - this.book.standing('trade:merchants', t) / 1000;
    const fellow = keeper ? this.of(keeper).find((x) => x.kind === 'guild' && this.book.isMember(x.id)) : undefined;
    if (fellow) f *= this.book.rank(fellow.id) >= 2 ? 0.85 : 0.9;
    else if (town && this.book.isMember(`guild:merchants@${town.id}`)) f *= this.book.rank(`guild:merchants@${town.id}`) >= 2 ? 0.9 : 0.95;
    return f;
  }

  /** A sentence's factor by the watch's regard here: up to a quarter lighter, or heavier. */
  sentenceFactor(): number {
    const town = this.town();
    return town ? 1 - this.book.standing(`watch:${town.id}`, this.g.time) / 400 : 1;
  }

  /** The memberships and standings of note, for the character sheet and the journal. */
  lines(): { members: { id: string; name: string; kind: string; how: string; secret: boolean; exposed: boolean; standing: string; rank: string }[]; standings: { id: string; name: string; kind: string; word: string; v: number }[]; offers: { id: string; name: string; secret: boolean }[] } {
    const t = this.g.time;
    return {
      members: [...this.book.members].map(([id, m]) => ({ id, name: m.name, kind: m.kind, how: m.how, secret: !!m.secret, exposed: !!m.exposed, standing: standingWord(this.book.standing(id, t)), rank: rankName(m.kind, m.rank ?? 0) })),
      standings: this.book.list(t).filter((x) => !this.book.isMember(x.id)).slice(0, 20).map((x) => ({ ...x, word: standingWord(x.v), v: Math.round(x.v) })),
      offers: [...this.book.offers].map(([id, o]) => ({ id, name: o.name, secret: !!o.secret })),
    };
  }

  export(): FactionsData {
    return this.book.export();
  }

  import(d: FactionsData | undefined): void {
    this.book.import(d);
    this.attacked.clear();
    this.signed.clear();
  }
}
