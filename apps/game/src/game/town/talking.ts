/**
 * Talking with the people about, and looking them over (docs/design/npcs.md, Talking with people):
 * a talk begun with the one beside the wanderer (game/town/conversation.ts, on its screen), the watch who
 * know a wanted face, what first impressions cost (filth and blood), the rumours people tell, and
 * the card of a person looked over. Reached through the session (`session.talking.to(dx, dy)`).
 */
import { seaNews } from '../water/sea-news';
import { clothesLook } from '../../actors/items/soil';
import { residentCard, type PersonCard } from './person-card';
import { background } from '../../app/errors';
import { Identity } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { Conversation } from './conversation';
import { isWatch } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import { LOUD } from '../../world/senses';
import { greeting, lineOf } from '../../world/talk';
import { bearing, cap, compassWord, pickOf } from '../../util';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { TILE_M } from '@worldforge/core/local/chunk';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { FOLK_BY_ID } from '../below/dwellers';
import type { PlaySession } from '../session';

/** What the folk of the deep say in place of the weather (they have none). */
const DEEP_TALK = [
  'Weather? Down here it is always the same: warm, still, and dark. You get used to it.',
  'The air has a damp in it today; the caps will grow well.',
  'They say the surface has rain that falls from nowhere. I would not care for that.',
  'The glowcaps are dim this week. Someone says it means bad luck; I say it means they want water.',
  'Quiet in the tunnels lately. Too quiet, my father would have said.',
]

/** Who tells the news in an inn's common room, and in a tavern's (`Talking.roomTalk`). */
const ROAD_FOLK = ['A carter', 'A drover', 'A pedlar', 'A pilgrim', 'A merchant\'s factor', 'A tinker', 'A courier'];
const LOCAL_FOLK = ['A man at the bar', 'A woman by the fire', 'An old man in the corner', 'A labourer', 'The tapster'];

export class Talking {
  constructor(private readonly s: PlaySession) {}

  /** How often the wanderer has talked to each person today (for varying their lines). */
  private talks = new Map<string, number>();

  /** The lairs and ruins of the country about (the worker's travel area), by tenth of a degree. */
  private lairCache = new Map<string, { name: string; kind?: string; lon: number; lat: number }[]>();

  /**
   * What is said of the places the wanderer has been (game/below/sites.ts), within 30 km: who has moved
   * in, that one was cleared out, that its dead rest now (from play, 30 November 2026).
   */
  placeNews(): string[] {
    const g = this.s.game, out: string[] = [];
    const rooms = [...this.s.sites.rooms.entries()];
    for (const [id, p] of this.s.sites.places) {
      if (!p.title || p.x === undefined || p.y === undefined) continue;
      const dx = (p.x - g.px) * TILE_M, dy = -(p.y - g.py) * TILE_M, km = Math.round(Math.hypot(dx, dy) / 1000);
      if (km > 30) continue;
      const where = km < 1 ? 'close by' : `out ${compassWord(bearing(dx, dy))}, ${km} km or so`;
      const mine = rooms.filter(([k]) => k.split(':')[1] === id).map(([, d]) => d);
      const moved = mine.find((d) => d.wave && d.clearedAt === undefined);
      const title = p.title;
      if (moved) {
        const folk = FOLK_BY_ID.get(moved.species.replace(/^folk:/, '')), sp = SPECIES_BY_ID.get(moved.species);
        const who = folk ? folk.many : sp ? sp.plural : 'things';
        out.push(`They say ${who} have moved into ${title}, ${where}. I would not go near it.`);
      } else if (p.cleansed) out.push(p.cursed ? `They say the curse on ${title} is lifted. The birds have come back, folk say.` : `They say the dead of ${title} rest easy now. Somebody saw to it.`);
      else if (mine.length && mine.every((d) => d.clearedAt !== undefined)) out.push(`Somebody cleared out ${title}, ${where}, they say. It will not stay empty long, mark me.`);
    }
    return out.slice(0, 3);
  }

  /**
   * What people talk of (game/town/conversation.ts): the lairs and ruins of the country about, the law's
   * hunt for the wanderer, what the person's neighbours are about (their ties), and the weather and
   * the season. Shuffled for each person and day.
   */
  rumours(r: { p: Pick<Resident['p'], 'id' | 'trade' | 'ties'> }): string[] {
    const g = this.s.game, [lon, lat] = this.s.travel.party(), out: string[] = [];
    const key = `${Math.round(lon * 10)},${Math.round(lat * 10)}`;
    const lairs = this.lairCache.get(key);
    if (!lairs && this.s.world.requestArea) {
      this.lairCache.set(key, []);
      const box = { west: lon - 0.2, east: lon + 0.2, south: lat - 0.15, north: lat + 0.15 };
      background(this.s.world.requestArea(box, true).then((a) => this.lairCache.set(key, a.places.filter((p) => p.tier === 'lair').map((p) => ({ name: p.name, kind: p.kind, lon: p.lon, lat: p.lat })))), 'the game');
    }
    const cosLat = Math.cos((lat * Math.PI) / 180);
    for (const l of (lairs ?? []).slice(0, 6)) {
      const dx = (l.lon - lon) * 111320 * cosLat, dy = (l.lat - lat) * 110540, km = Math.max(1, Math.round(Math.hypot(dx, dy) / 1000));
      const what = l.kind === 'cave' || l.kind === 'deep' ? 'caves' : 'an old place';
      out.push(`They say there are ${what} out ${compassWord(bearing(dx, dy))}, ${km} km or so: ${l.name}. Folk keep away from it, and with reason.`);
    }
    out.push(...this.placeNews());
    // A great foe at work about (game/story/menaces.ts).
    out.push(...this.s.menaces.news(...this.s.travel.party()));
    // The realms' wars about: battles, sieges, towns taken (game/war/campaigns.ts).
    out.push(...this.s.campaigns.news(...this.s.travel.party()).slice(0, 2));
    // What is to end the world (game/story/cataclysm.ts).
    out.push(...this.s.cataclysm.news());
    // What has been left lying about the country (game/events/traces.ts).
    out.push(...this.s.traces.news());
    // Others in the trade (game/story/rivals.ts).
    out.push(...this.s.rivals.news(...this.s.travel.party()).slice(0, 2));
    // Sickness in the towns about (game/sickness/epidemics.ts).
    out.push(...this.s.epidemics.news(...this.s.travel.party()));
    // Prices in the markets about (game/economy/markets.ts): a trader knows more of them than most.
    const trader = /merchant|trader|peddler|pedlar|carter|chandler|factor|innkeeper|broker|caravan/i.test(r.p.trade);
    if (g.z === null || g.z > -60) {
      out.push(...this.s.markets.news(this.s.markets.here(), lon, lat, trader ? 3 : 1, r.p.id));
      // The realms' wars and harvests, and bandits on the roads (E4: game/economy/realms.ts, game/economy/markets.ts).
      out.push(...this.s.realms.talk(lon, lat), ...this.s.markets.banditNews(lon, lat));
    }
    // Deeds told of lately (game/law/reputation.ts), the wanderer's own among them.
    out.push(...this.s.reputation.rumours());
    const place = this.s.justice.settlement();
    // In a port, the news the ships bring from the ports on its lanes (game/water/sea-news.ts; water.md,
    // W5): seafolk and traders hear all of it, others a little.
    const sea = seaNews(this.s, place?.id), seafolk = /sailor|mariner|boatswain|ship|dockhand|stevedore|fisher|net-mender|harbour|merchant|trader|factor|chandler|innkeeper|tapster/i.test(r.p.trade);
    out.push(...sea.slice(0, seafolk ? 4 : 1), ...this.s.rovers.news(place?.id).slice(0, seafolk ? 2 : 1));
    // Fires and floods about (game/weather/hazards.ts; X5c).
    out.push(...this.s.hazards.rumours().slice(0, 2));
    // Pale sleepers: a vampire hidden in the town (Stage V2).
    out.push(...this.s.magic.vamp.folk.rumours());
    // Vampires and weres seen, here and in the towns about (game/magic/sightings.ts).
    out.push(...this.s.magic.sightings.rumours());
    if (place && this.s.law.wanted(place.id)) out.push('The watch are asking after someone of your look. I would keep my head down, if I were them.');
    for (const tie of r.p.ties.filter((x) => /feud|rival|debt|owe|quarrel/.test(`${x.kind} ${x.text}`)).slice(0, 2)) {
      const t = `${tie.text.charAt(0).toLowerCase()}${tie.text.slice(1)}`;
      out.push(`Between ourselves, ${/^(in|at|on|owed|owing) /.test(t) ? `I am ${t}` : t}`);
    }
    const sky = this.s.skyNow;
    // Below the land there is no weather, and the seasons hardly reach (from play, 4 December 2026).
    if (g.z !== null && g.z <= -60) out.push(pickOf(mulberry32(hashString(`${r.p.id}#deepsky#${Math.floor(g.time / 86400)}`)), DEEP_TALK));
    else {
      out.push(`The weather? ${cap(this.s.weather.forecast(g.time, 'success', () => 0.5).replace(/^You read the sky:\s*/, ''))}`);
      if (sky.season === 'winter') out.push('Wood and bread are dear this winter; folk are going hungry in the poorer streets.');
      else if (sky.season === 'autumn') out.push('The harvest is in, mostly. Prices should ease for a while.');
    }
    // A different order for each person and day.
    const rnd = mulberry32(hashString(`${r.p.id}#rumours#${Math.floor(g.time / 86400)}`));
    return out.map((x) => ({ x, k: rnd() })).sort((a, b) => a.k - b.k).map((x) => x.x);
  }

  /** What the wanderer has heard in a place's common room today (`roomTalk`): by place, for the day. */
  private roomHeard = new Map<string, { day: number; heard: Set<string> }>();

  /**
   * The talk of an inn's or a tavern's common room (screens/place-scene.ts): the rumours (`rumours`)
   * as travellers tell them (who know the markets of the road), or as the locals do, a few at a time,
   * and not told twice in a day. Talk of prices is kept in mind (game/economy/markets.ts).
   */
  roomTalk(placeId: string, travellers: boolean): string {
    const g = this.s.game, day = Math.floor(g.time / 86400);
    let seen = this.roomHeard.get(placeId);
    if (!seen || seen.day !== day) this.roomHeard.set(placeId, (seen = { day, heard: new Set() }));
    const pool = this.rumours({ p: { id: `room:${placeId}`, trade: travellers ? 'merchant' : 'labourer', ties: [] } }).filter((x) => !seen.heard.has(x));
    const told = pool.slice(0, travellers ? 3 : 2);
    if (!told.length) return travellers ? 'The travellers have nothing new to tell today; the talk goes round to what you have heard already.' : 'The talk goes round to what you have heard already.';
    const rnd = mulberry32(hashString(`${placeId}#room#${day}#${seen.heard.size}`));
    const who = travellers ? ROAD_FOLK : LOCAL_FOLK;
    const lines: string[] = [];
    for (const t of told) {
      seen.heard.add(t);
      this.s.markets.heard(t);
      lines.push(`${pickOf(rnd, who)}: "${t}"`);
    }
    return lines.join(' ');
  }

  /** Talks to the one beside the wanderer: at once if there is one, else asks which way. */
  start(): void {
    const g = this.s.game;
    // In a beast's form (game/magic/shapes.ts) there is no speech.
    const no = this.s.shapes.handsWhy();
    if (no) {
      g.say(no);
      return;
    }
    const beside: [number, number][] = [];
    for (const [dx, dy] of [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]] as [number, number][]) if (this.s.people.at(g.px + dx, g.py + dy, g.z)) beside.push([dx, dy]);
    if (!beside.length) {
      g.say('There is nobody beside you to talk to.');
      return;
    }
    if (beside.length === 1) {
      this.to(beside[0][0], beside[0][1]);
      return;
    }
    this.s.hud.mode = 'talk';
    g.say('Talk to whom? (a direction)');
  }

  /** Talks to the person beside the wanderer in a direction: a greeting, and a line. */
  to(dx: number, dy: number): void {
    const g = this.s.game, r = this.s.people.at(g.px + dx, g.py + dy, g.z);
    if (!r) {
      g.say('There is nobody there.');
      return;
    }
    this.speak(r, dx, dy);
  }

  /** Talks with a person: beside the wanderer, or (Stage M11: Message) across a distance by magic, the way to them (dx, dy) for their facing. */
  speak(r: Resident, dx: number, dy: number): void {
    const g = this.s.game;
    // A person changed into a beast by magic (game/magic/shapes.ts) cannot answer.
    const beast = this.s.shapes.personForm(r.p.id);
    if (beast && !this.s.fey.isFey(r.p.id)) {
      g.say(`The ${beast.name} looks at you with ${r.p.given}'s eyes, but cannot answer.`);
      return;
    }
    const ops = this.s.people.opinions, t = g.time;
    g.time += 6;
    if (r.where === 'asleep') {
      g.say(`${r.p.given} is asleep. (Right-click to wake ${r.p.female ? 'her' : 'him'}.)`);
      return;
    }
    // A close look at a disguise (game/law/outfits.ts): it may be seen through, before anything is said.
    this.s.outfits.closeLook(r);
    const met = ops.knows(r.p.id);
    const place = this.s.justice.settlement();
    // What they think of the wanderer: their own dealings, and what the place says of them (game/law/reputation.ts).
    const opinion = ops.of(r.p.id, t) + this.s.reputation.attitude(r);
    r.facing = dx > 0 ? 'w' : dx < 0 ? 'e' : dy > 0 ? 'n' : 's';
    // The watch know a wanted face when it speaks to them.
    if (place && isWatch(r) && !r.fight && this.s.law.wanted(place.id)) {
      const why = this.s.law.wantedIn().find((x) => x.id === place.id)?.for ?? 'your crimes';
      g.say(`${this.s.people.voice(r, `I know your face. You are wanted in ${place.name}, for ${why}. Come quietly.`, r.p.name)} (Yield to go with them.)`);
      this.s.strife.start(r, 'arrest', 'player', t);
      r.fight!.warned = true;
      r.fight!.said = t;
      return;
    }
    // One who knows the wanderer's name here speaks of it (game/law/reputation.ts).
    const spoke = this.s.reputation.mention(r);
    if (spoke) g.say(spoke);
    // A fellow of a secret faction makes its sign; or its members ask the wanderer in (game/law/factions.ts).
    const sign = this.s.factions.meet(r);
    if (sign) g.say(sign);
    const tk = `${r.p.id}#${Math.floor(t / 86400)}`, said = this.talks.get(tk) ?? 0;
    if (!said && this.talks.size > 500) this.talks.clear();
    this.talks.set(tk, said + 1);
    // A conversation (game/town/conversation.ts): the greeting, then what the wanderer asks, on its screen;
    // with no screen to show it (the tests), the greeting and a line in the log, as before.
    const conv = new Conversation(this.s, r);
    // They stop for it, and stand till it is done (screens/talk.ts ends it).
    if (this.s.host.converse) r.talking = true;
    conv.begin(said);
    if (this.s.host.converse) {
      if (conv.lines[0]) g.say(conv.lines[0].text);
      this.s.host.converse(conv);
    } else {
      const me = this.s.player?.get(Identity)?.d.given ?? 'traveller';
      g.say(this.s.people.voice(r, `${greeting(r, opinion, met, (t % 86400) / 3600, me, Math.floor(t / 86400), said)} ${lineOf(r, Math.floor(t / 86400), said, this.s.people.raining && !(g.z !== null && g.z <= -60))}`, r.p.name));
    }
    // A civil word warms a little (no more than once a day); being pestered cools.
    if (said >= 4) ops.add(r.p.id, r.p.name, 'pestered me', -1, t, 1);
    else if (!met || ops.recent(r.p.id, 'spoke civilly', t, 86400) === 0) ops.add(r.p.id, r.p.name, 'spoke civilly', 3, t, 5);
    // Filth and blood put people off (backlog C5): the well-to-do most, the poor and the rough hardly.
    const look = this.s.player?.get(Inventory) ? clothesLook(this.s.player.get(Inventory)!) : '';
    const clean = look === 'bloodied' ? 'Bloodied' : look === 'filthy' ? 'Filthy' : this.s.needs()?.words().clean;
    if ((clean === 'Filthy' || clean === 'Bloodied') && ops.recent(r.p.id, 'you were filthy', t, 86400) === 0) {
      const fussy = r.p.means === 'rich' || r.p.means === 'comfortable' ? 2 : r.p.means === 'destitute' || r.p.template === 'bandit' ? 0 : 1;
      if (fussy) {
        ops.add(r.p.id, r.p.name, 'you were filthy', -2 * fussy, t, 3);
        g.say(`${r.p.given} ${clean === 'Bloodied' ? 'eyes the blood on you, and keeps a step back' : 'wrinkles their nose at the state of you'}.`);
      }
    }
    // Drawn to the wanderer's looks, or put off by them (C6, C7: game/town/attraction.ts): an impression that lasts, and shows where it is strong.
    const struck = this.s.attraction.impression(r, ops, t);
    if (struck) g.say(struck);
    this.s.people.noises.push({ x: g.px, y: g.py, z: g.z, loud: LOUD.speech, kind: 'speech', by: 'player', what: 'voices' });
    this.s.redraw();
  }

  /** A person on a tile in sight, looked over (Shift+I, or a click on them): what can be told of them, or null if no one is seen there. */
  inspect(x: number, y: number): PersonCard | null {
    const g = this.s.game;
    const r = this.s.state.mode === 'local' && g.isVisible(x, y) ? this.s.people.at(x, y, g.z) : null;
    if (!r) return null;
    // The law's brand on them, if they bear one (game/law/folk-law.ts).
    const drawn = this.s.attraction.cardLines(r, this.s.people.opinions.knows(r.p.id, 'self')), brand = this.s.folkLaw.brandLooks(r.p.id);
    return residentCard(r, this.s.people, g.time, brand ? { ...drawn, looks: [brand, ...drawn.looks] } : drawn);
  }

  /** The tile of the person nearest the wanderer in sight, if anyone is. */
  nearestPerson(): [number, number] | null {
    const g = this.s.game;
    let best: [number, number] | null = null, bd = Infinity;
    if (this.s.state.mode === 'local') for (const r of this.s.people.all()) {
      const d = Math.hypot(r.x - g.px, r.y - g.py);
      if (r.z === g.z && d < bd && g.isVisible(r.x, r.y)) {
        bd = d;
        best = [r.x, r.y];
      }
    }
    return best;
  }
}
