/**
 * The deep's ties to the land (from 4 December 2026; docs/design/underworld.md): in a town of the
 * land within some 60 km of a way down (a delve's deep road, a lava tube, a sinkhole),
 *
 * - **traders from below** at its market by day: one or two of the people of the nearest city of the
 *   deep, selling the goods of the deep (glowcap lamps, mushroom bread, spider-silk) from their packs;
 * - **word of the deep** on its notice board: lights and voices in the way down, the traders, and
 *   the war of the realms below when the nearest city of the deep is at war;
 * - **work below** (game/quests/templates.ts, below_goods and below_word): goods carried down to the
 *   nearest city of the deep, and word of one who went down and did not come back.
 *
 * Nothing here is saved: it is the same through a day (the traders) or a week (the board).
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { CULTURES } from '@worldforge/core/names/cultures';
import { personName } from '@worldforge/core/lore/names';
import { TILE_M } from '@worldforge/core/local/chunk';
import { lookFor } from '../worker/people';
import { background } from '../app/errors';
import type { DeepMouth, DeepPlace, PlacedPerson } from '../worker/protocol';
import type { PlaySession } from './session';

/** How near a way down a town is for the deep's ties (km); and its city of the deep at most this far beyond it. */
const NEAR_KM = 60, CITY_KM = 400;

const kmBetween = (a: { lon: number; lat: number }, b: { lon: number; lat: number }) => {
  const k = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot((a.lon - b.lon) * k, a.lat - b.lat) * 111.2;
};

export interface WayNear {
  mouth: DeepMouth;
  km: number;
  /** The nearest city of the deep to the way down, if any within reach, and its realm's people and culture. */
  city?: DeepPlace;
  people?: string;
  culture?: number;
}

export class DeepTies {
  private traders: { key: string; list: PlacedPerson[] } | null = null;

  constructor(private readonly s: PlaySession) {}

  /** The way down nearest a place within 60 km, with the city of the deep nearest it (null: none, or the deep not yet known). */
  wayNear(lon: number, lat: number): WayNear | null {
    const a = this.s.deep.atlas;
    if (!a) {
      if (this.s.world.deepAtlas) background(this.s.deep.load(), 'the deep');
      return null;
    }
    let best: { mouth: DeepMouth; km: number } | null = null;
    for (const m of a.mouths) {
      const km = kmBetween(m, { lon, lat });
      if (km <= NEAR_KM && (!best || km < best.km)) best = { mouth: m, km };
    }
    if (!best) return null;
    const below = a.places[best.mouth.node];
    const city = a.places.filter((p) => p.city && below && kmBetween(p, below) <= CITY_KM).sort((x, y) => kmBetween(x, below!) - kmBetween(y, below!))[0];
    const realm = city?.realmId !== undefined ? a.realms[city.realmId] : undefined;
    return { ...best, ...(city ? { city, people: city.city!.people, culture: realm?.culture ?? 0 } : {}) };
  }

  /** The town of the land last heard about its way down (so it is told once a visit). */
  private heardIn = '';

  /**
   * After each action (game/session.ts): in a town of the land near a way down not yet known, its
   * folk speak of it, and it is known (marked on the travel map, its tunnel down on the deep's).
   */
  hear(): void {
    const s = this.s, g = s.game, town = g.hud.town;
    if (!town || /^deeptown/.test(town.id) || g.z !== null || town.id === this.heardIn) return;
    const a = s.deep.atlas;
    const [lon, lat] = s.travel.party();
    const w = this.wayNear(lon, lat);
    if (!a) return;
    this.heardIn = town.id;
    if (!w) return;
    const i = a.mouths.indexOf(w.mouth);
    if (i < 0 || !s.deep.knowMouth(i)) return;
    const k = Math.cos((lat * Math.PI) / 180), dx = (w.mouth.lon - lon) * k, dy = w.mouth.lat - lat;
    const dir = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'][((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];
    const what = w.mouth.kind === 'delve' ? `the deep road of ${w.mouth.name}, that goes down from its deeps` : w.mouth.kind === 'vent' ? `${w.mouth.name}, an old lava tube that goes down into the dark` : `${w.mouth.name}, a sinkhole that goes down into the dark`;
    const kept = w.mouth.keep ? ` ${w.mouth.keep.kind === 'post' ? 'There is a trade post at its mouth' : w.mouth.keep.kind === 'camp' ? 'An army of the deep is camped by it' : 'The folk below keep a watch on it'}, ${w.mouth.keep.name}.` : '';
    g.say(`Folk in ${town.name} speak of ${what}, ${Math.max(1, Math.round(w.km))} km to the ${dir}: a way down into the deep${w.city ? `, toward ${w.city.city!.name} of the ${w.people}` : ''}.${kept} It is marked on your map.`);
  }

  /** Word of the deep on a land town's board (title, text, by), the same through a week. */
  gossip(lon: number, lat: number, key: string): [string, string, string][] {
    const w = this.wayNear(lon, lat);
    if (!w) return [];
    const week = Math.floor(this.s.game.time / (7 * 86400));
    const r = mulberry32(hashString(`${this.s.o.settings.seed}#deepword#${key}#${week}`));
    const out: [string, string, string][] = [];
    const way = w.mouth.kind === 'delve' ? `the deep road of ${w.mouth.name}` : w.mouth.name;
    if (r() < 0.6) out.push(['Lights below', `Lights were seen far down in ${way} three nights running, and a shepherd swears he heard singing in no tongue of ours. Keep the children from it.`, 'a well-wisher']);
    if (w.city && r() < 0.7) out.push(['Traders from below', `${cap(w.people ?? 'folk of the deep')} of ${w.city.city!.name} come up by ${way}${w.mouth.keep?.kind === 'post' ? `, to ${w.mouth.keep.name} at its mouth,` : ''} to trade: glowcap lamps, spider-silk and dried caps for grain and wine. Fair dealers, mostly, if you count your change.`, 'the market reeve']);
    // A watch or a war camp of the realm below at the way down (U8).
    if (w.mouth.keep && w.mouth.keep.kind !== 'post' && r() < 0.7) {
      out.push(w.mouth.keep.kind === 'camp'
        ? ['Soldiers at the hole', `There is an army camped by ${way} now, ${w.people ?? 'folk of the deep'} under arms, and more come up every week. Whose war it is, nobody here can say.`, 'a carter']
        : ['The watch below', `${cap(w.people ?? 'folk of the deep')} have walled the mouth of ${way} and keep a watch on it. They let nobody down without leave, and some not at all.`, 'a well-wisher']);
    }
    if (w.city?.realmId !== undefined && this.s.politics.atWar(w.city.realmId)) {
      const foe = this.s.politics.foes(w.city.realmId)[0];
      if (foe) out.push(['War below', `The ${w.people ?? 'folk'} of ${w.city.city!.name} say their realm is at ${foe.stance} with ${foe.realm.name}, down in the dark. Pray it stays down there.`, 'a traveller']);
    }
    return out;
  }

  /**
   * Traders from below at the market of a land town near a way down (the session's people): one or
   * two of the people of its city of the deep, there by day, the same through a day.
   */
  people(): PlacedPerson[] {
    const s = this.s, g = s.game, town = g.hud.town;
    if (s.state.mode !== 'local' || !town || g.z !== null || /^deeptown/.test(town.id)) return [];
    const [lon, lat] = s.travel.party();
    const day = Math.floor(g.time / 86400), key = `${town.id}#${day}`;
    if (this.traders?.key === key) return this.traders.list;
    const w = this.wayNear(lon, lat);
    const market = (s.townPlacesFor({ lon, lat }) ?? []).find((p) => p.kind === 'market');
    if (!w?.city || !market) {
      this.traders = { key, list: [] };
      return [];
    }
    const seed = s.o.settings.seed, r = mulberry32(hashString(`${seed}#tradersbelow#${town.id}#${day}`));
    const list: PlacedPerson[] = [];
    // Not every day: two days in three.
    if (r() < 0.67) {
      const [mx, my] = s.travel.frame.fromLL(market.lon, market.lat);
      const at = { x: Math.floor(mx / TILE_M), y: Math.floor(-my / TILE_M), z: null };
      const ci = w.culture ?? 0, n = 1 + Math.floor(r() * 2);
      for (let i = 0; i < n; i++) {
        const female = r() < 0.4, nm = personName(ci, female, r), age = 24 + Math.floor(r() * 40);
        const spot = { x: at.x + i * 2, y: at.y + 1, z: null };
        list.push({
          id: `below:${town.id}:${day}#${i}`, name: nm.full, given: nm.given, female, age, culture: ci, people: CULTURES[ci]?.people ?? w.people ?? 'deep folk',
          trade: 'trader from below', role: 'member', traits: [], means: 'middling', household: `traders of ${w.city.city!.name}`, homeId: `below:${w.city.id}`,
          homeName: `${w.city.city!.name}, in the deep`, ties: [], template: 'merchant', day: 0,
          plan: [{ from: 0, to: 8, act: 'sleep', place: 'bed', at: spot }, { from: 8, to: 19, act: 'work', place: 'out', at: spot }, { from: 19, to: 24, act: 'sleep', place: 'bed', at: spot }],
          home: spot, at: spot, facing: 's', look: lookFor(seed, ci, { female, age }, 'plain', r),
        });
      }
    }
    this.traders = { key, list };
    return list;
  }
}

const cap = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);
