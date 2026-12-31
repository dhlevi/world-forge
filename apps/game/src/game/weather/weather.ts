/**
 * The weather where the wanderer is (packages/core/src/weather/weather.ts): the sky, the wind,
 * the sun and moon, snow and mud underfoot, how much light there is, and the season; what has
 * changed (for the log); the weather in words (for the panel); and reading the sky for what is
 * coming (Survival).
 */
import { isBlizzard } from './storms';
import { hashString } from '@worldforge/core/gen/rng';
import { dayOfYear, groundAt, lightAt, moonAt, seasonAt, sunAt, sunTimes, weatherAt, type ClimatePoint, type GroundState, type Moon, type Sun, type Weather } from '@worldforge/core/weather/weather';
import { startDay, type PlaceClimate } from './calendar';
import type { Grade } from '../../actors/checks';
import { compassWord, hhmm } from '../../util';

export interface Sky {
  /** Game time (s). */
  t: number;
  w: Weather;
  sun: Sun;
  moon: Moon;
  snowCm: number;
  mud: number;
  /** Water standing in the hollows (0 to 1), and whether the ground is frozen (puddles are ice). */
  pool: number;
  frozen: boolean;
  /** Ice on still fresh water (cm; game/weather/wet.ts gives each water tile its own). */
  iceCm: number;
  /** Light out of doors, 0 dark to 1 full day. */
  light: number;
  season: 'spring' | 'summer' | 'autumn' | 'winter';
  doy: number;
}

/** What the panel's picture of the sky is drawn from (components/SkyDial.vue). */
export interface SkyPicture {
  /** The hour of the day (0 to 24), and the hours the sun rises and sets (0 and 24: it does not set; both 12: it does not rise). */
  hod: number;
  rise: number;
  set: number;
  phase: Sun['phase'];
  cloud: number;
  kind: Weather['kind'];
  fog: number;
  thunder: boolean;
  windMs: number;
  windFrom: number;
  /** The moon's phase (0 new, 0.5 full). */
  moon: number;
  /** Snow lies on the ground. */
  snow: boolean;
  season: Sky['season'];
  /** Seen from indoors. */
  inside: boolean;
  /** Below the land (a cellar, a cave, a delve): no sky, only the rock (backlog W11); `lit`, by a light carried. */
  under?: boolean;
  lit?: boolean;
  /** The air where the wanderer is, and what it feels like when that differs. */
  tempC: number;
  feltC?: number;
}

/** The wind in words (after Beaufort). */
export function windWord(ms: number): string {
  return ms < 0.5 ? 'calm' : ms < 3.3 ? 'a light breeze' : ms < 5.5 ? 'a gentle breeze' : ms < 8 ? 'a moderate breeze' : ms < 10.8 ? 'a fresh wind' : ms < 13.9 ? 'a strong wind' : ms < 17.2 ? 'a near gale' : ms < 24.5 ? 'a gale' : 'a storm';
}
const windRank = (ms: number) => (ms < 8 ? 0 : ms < 13.9 ? 1 : ms < 17.2 ? 2 : 3);

export class WeatherService {
  /** The weather's clock: day 0's day of the year, this game's (game/weather/calendar.ts `startDay`). */
  get clock(): { startDoy: number } {
    return { startDoy: startDay() };
  }
  readonly seed: number;
  private place: ClimatePoint;
  /** The place as it would be with nothing lying on the world (game/story/cataclysm.ts). */
  private own?: ClimatePoint;
  private wCache = new Map<number, Weather>();
  private gCache = new Map<number, GroundState>();

  constructor(seed: string, lon: number, lat: number) {
    this.seed = hashString(`weather|${seed}`);
    // Until the worker says, a mild middling climate.
    this.place = { lon, lat, warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.5, windV: 0 };
  }

  /** The climate where it is: the warmest and coldest months' means (°C). */
  get climate(): { warm: number; cold: number } {
    return { warm: this.place.warm, cold: this.place.cold };
  }

  /** The place and its climate, to reckon its weather by when the wanderer has gone from it (game/field/farming.ts). */
  get point(): ClimatePoint {
    return { ...(this.own ?? this.place) };
  }

  get lat(): number {
    return this.place.lat;
  }

  /** The climate where the wanderer now is. */
  setPlace(lon: number, lat: number, c: PlaceClimate, own: PlaceClimate = c): void {
    const p = this.place;
    this.own = { lon, lat, ...own };
    if (p.lon === lon && p.lat === lat && p.warm === c.warm && p.cold === c.cold && p.precipSummer === c.precipSummer) return;
    this.place = { lon, lat, ...c };
    this.wCache.clear();
    this.gCache.clear();
  }

  /** The weather at an hour of the game (whole hours, here). */
  weather(hour: number): Weather {
    const h = Math.floor(hour);
    let w = this.wCache.get(h);
    if (!w) {
      w = weatherAt(this.seed, this.place, this.clock, h);
      if (this.wCache.size > 400) this.wCache.clear();
      this.wCache.set(h, w);
    }
    // An answered prayer for the weather to hold (docs/design/religion.md, R2: game/faith/devotion.ts): no rain, no storm.
    if (this.calmAt(h * 3600)) return { ...w, rainMm: 0, thunder: false, cloud: Math.min(w.cloud, 0.5), windMs: Math.min(w.windMs, 4), fog: 0 };
    // The sky turned by a spell (docs/design/magic.md, Stage M14: game/magic/third-rank.ts).
    return this.turn(h, w);
  }

  /** The weather as spells have turned it (game/magic/third-rank.ts); as it is, by default. */
  turn: (hour: number, w: Weather) => Weather = (_h, w) => w;

  /** Whether the weather is held off at a time (game/faith/devotion.ts). */
  calmAt: (t: number) => boolean = () => false;

  private ground(hour: number): GroundState {
    const k = Math.floor(hour / 3);
    let g = this.gCache.get(k);
    if (!g) {
      g = groundAt(this.seed, this.place, this.clock, k * 3);
      if (this.gCache.size > 100) this.gCache.clear();
      this.gCache.set(k, g);
    }
    return g;
  }

  /** Everything about the sky at a game time. */
  sky(t: number): Sky {
    const hour = t / 3600;
    const w = this.weather(hour);
    const doy = dayOfYear(this.clock, hour);
    const sun = sunAt(this.place.lat, doy, hour % 24);
    const moon = moonAt(this.seed, hour);
    const g = this.ground(hour);
    return { t, w, sun, moon, snowCm: g.snowCm, mud: g.mud, pool: g.pool, frozen: g.frozen, iceCm: g.iceCm, light: lightAt(sun, moon, w, g.snowCm), season: seasonAt(this.place.lat, doy), doy };
  }

  /** Sunrise and sunset today, in words. */
  sunWords(t: number): string {
    const st = sunTimes(this.place.lat, dayOfYear(this.clock, t / 3600));
    if ('polar' in st) return st.polar === 'day' ? 'The sun does not set.' : 'The sun does not rise.';
    return `Sunrise ${hhmm(st.rise)}, sunset ${hhmm(st.set)}`;
  }

  /** The sky as the panel's picture needs it, with the air where the wanderer is. */
  picture(s: Sky, here: Pick<SkyPicture, 'inside' | 'tempC' | 'feltC' | 'under' | 'lit'>): SkyPicture {
    const st = sunTimes(this.place.lat, s.doy), w = s.w;
    const [rise, set] = 'polar' in st ? (st.polar === 'day' ? [0, 24] : [12, 12]) : [st.rise, st.set];
    return {
      hod: (((s.t / 3600) % 24) + 24) % 24, rise, set, phase: s.sun.phase, cloud: w.cloud, kind: w.kind, fog: w.fog, thunder: w.thunder,
      windMs: w.windMs, windFrom: w.windFrom, moon: s.moon.phase, snow: s.snowCm >= 2, season: s.season, ...here,
    };
  }

  // ---- In words ----------------------------------------------------------------------------------

  /** The time of day in a word. */
  static partOfDay(s: Sky): string {
    const hod = (s.t / 3600) % 24;
    if (s.sun.phase === 'dawn') return 'dawn';
    if (s.sun.phase === 'dusk') return 'dusk';
    if (s.sun.phase === 'night') return hod >= 12 && hod < 23 ? 'evening' : 'night';
    return hod < 11 ? 'morning' : hod < 14 ? 'midday' : hod < 17 ? 'afternoon' : 'evening';
  }

  /** The sky in words: "overcast, light rain", "clear and starlit, a waxing moon". */
  static skyWords(s: Sky): string {
    const w = s.w;
    const day = s.sun.phase === 'day' || s.sun.phase === 'dawn' || s.sun.phase === 'dusk';
    const cover = w.cloud < 0.15 ? (day ? 'clear' : 'clear and starlit') : w.cloud < 0.45 ? 'a few clouds' : w.cloud < 0.8 ? 'cloudy' : 'overcast';
    const fall = isBlizzard(w) ? 'a blizzard' : w.thunder ? 'a thunderstorm' : w.kind === 'none' ? '' : w.kind === 'rain' && w.rainMm < 1 ? 'light rain' : w.kind;
    const fog = w.fog > 0.5 ? 'thick fog' : w.fog > 0.2 ? 'mist' : '';
    const moon = !day && w.cloud < 0.6 && s.moon.lit > 0.1 ? `a ${s.moon.name.replace(/ moon$/, '')} moon` : '';
    return [fall ? (w.cloud > 0.8 ? fall : `${cover}, ${fall}`) : cover, fog, moon].filter(Boolean).join('; ');
  }

  static windWords(w: Weather): string {
    const word = windWord(w.windMs);
    return w.windMs < 0.5 ? 'no wind' : `${word} from the ${compassWord(w.windFrom)}`;
  }

  /** What has changed between two skies, for the log. */
  static changes(a: Sky | null, b: Sky): string[] {
    if (!a) return [];
    const out: string[] = [];
    const pa = a.sun.phase, pb = b.sun.phase;
    if (pa !== pb) {
      if (pb === 'day' && (pa === 'dawn' || pa === 'night')) out.push(b.w.cloud > 0.8 ? 'Day breaks, grey under the cloud.' : 'The sun rises.');
      else if (pb === 'dusk') out.push(b.w.cloud > 0.8 ? 'The light begins to fail.' : 'The sun sets.');
      else if (pb === 'night') out.push('Night falls.');
      else if (pb === 'dawn') out.push('The sky grows light in the east.');
    }
    const ka = a.w.kind, kb = b.w.kind;
    const snowy = (k: string) => k === 'snow' || k === 'heavy snow';
    if (ka !== kb) {
      if (kb === 'none') out.push(snowy(ka) ? 'The snow stops falling.' : ka === 'sleet' ? 'The sleet stops.' : 'The rain stops.');
      else if (ka === 'none' || (snowy(kb) && !snowy(ka)) || (kb === 'sleet' && ka !== 'sleet')) {
        out.push(kb === 'drizzle' ? 'A drizzle sets in.' : kb === 'rain' ? 'It begins to rain.' : kb === 'heavy rain' ? 'Rain pours down.' : kb === 'sleet' ? 'Sleet begins to fall.' : kb === 'snow' ? 'It begins to snow.' : 'Snow falls thick and fast.');
      } else if (kb === 'heavy rain') out.push('The rain grows heavy.');
      else if (kb === 'heavy snow') out.push('The snow comes thicker.');
      else if (ka === 'heavy rain' || ka === 'heavy snow') out.push(`The ${snowy(kb) ? 'snow' : 'rain'} eases.`);
    }
    if (b.w.thunder && !a.w.thunder) out.push('Thunder rolls overhead.');
    if (isBlizzard(b.w) && !isBlizzard(a.w)) out.push('The wind rises and drives the snow before it: a blizzard.');
    else if (!isBlizzard(b.w) && isBlizzard(a.w)) out.push('The blizzard blows itself out.');
    const ra = windRank(a.w.windMs), rb = windRank(b.w.windMs);
    if (rb > ra) out.push(`The wind rises to ${windWord(b.w.windMs)}.`);
    else if (rb < ra && rb === 0) out.push('The wind drops.');
    if (b.w.fog > 0.4 && a.w.fog <= 0.4) out.push('A fog comes down.');
    else if (b.w.fog <= 0.2 && a.w.fog > 0.4) out.push('The fog lifts.');
    if (b.snowCm >= 2 && a.snowCm < 2) out.push('Snow lies on the ground.');
    else if (b.snowCm < 2 && a.snowCm >= 2) out.push('The last of the snow has melted.');
    if (a.season !== b.season) out.push({ spring: 'Spring has come.', summer: 'It is summer now.', autumn: 'Autumn has come.', winter: 'Winter has come.' }[b.season]);
    return out;
  }

  // ---- Reading the sky --------------------------------------------------------------------------

  /**
   * A forecast from reading the sky (by a Survival grade): how far ahead it sees, and how true it is.
   * A failure guesses the timing wrongly; a fumble reads the sky the wrong way round.
   */
  forecast(t: number, g: Grade, rnd: () => number): string {
    const ahead = ({ fine: 24, success: 12, near: 6, fail: 6, fumble: 6 } as Record<Grade, number>)[g];
    const shift = g === 'fail' ? Math.round((rnd() - 0.5) * 12) : 0;
    const h0 = t / 3600;
    const now = this.weather(h0);
    const wet = (w: Weather) => w.rainMm > 0.1;
    const parts: string[] = [];
    let first: { h: number; w: Weather } | null = null, stop: { h: number } | null = null;
    for (let h = 1; h <= ahead; h++) {
      const w = this.weather(h0 + h + shift);
      if (!first && wet(w) !== wet(now)) first = { h, w };
      else if (first && !stop && wet(w) === wet(now)) stop = { h };
    }
    const when = (h: number) => {
      const hod = (h0 + h) % 24, day = Math.floor((h0 + h) / 24) - Math.floor(h0 / 24);
      const part = hod < 5 ? 'in the small hours' : hod < 12 ? 'in the morning' : hod < 17 ? 'in the afternoon' : hod < 21 ? 'in the evening' : 'tonight';
      if (h <= 2) return 'soon';
      return day === 0 ? (part === 'tonight' ? 'tonight' : `${part.replace('in the', 'this')}`) : day === 1 && hod < 12 ? `tomorrow ${part.replace('in the ', '')}` : part === 'tonight' ? 'tonight' : `by ${part.replace('in the ', '')}`;
    };
    let wetSoon = first ? wet(first.w) : wet(now);
    if (g === 'fumble') wetSoon = !wetSoon;
    if (first || g === 'fumble') {
      const kind = first && !wet(first.w) ? '' : first?.w.kind.includes('snow') || (now.tempC < 1 && !first) ? 'snow' : 'rain';
      if (wetSoon) parts.push(`${kind || 'rain'} ${first ? when(first.h) : 'soon'}${stop ? `, passing ${when(stop.h)}` : ''}`);
      else parts.push(`${wet(now) ? 'clearing' : 'fair'} ${first ? when(first.h) : 'soon'}`);
    } else parts.push(wet(now) ? `no end to the ${now.kind.includes('snow') ? 'snow' : 'rain'} yet` : 'fair weather holding');
    // The wind and the cold.
    const later = this.weather(h0 + Math.min(ahead, 8) + shift);
    if (g !== 'fumble') {
      if (later.windMs - now.windMs > 5) parts.push('the wind rising');
      if (later.tempC - now.tempC < -5) parts.push('turning colder');
      else if (later.tempC - now.tempC > 5) parts.push('turning warmer');
    }
    const sure = g === 'fine' ? 'You read the sky with confidence' : g === 'success' ? 'You read the sky' : g === 'near' ? 'You read what you can in the sky' : 'You study the sky';
    return `${sure}: ${parts.join('; ')}.`;
  }
}
