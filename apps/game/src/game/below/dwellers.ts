/**
 * People who live in the places below and about (from play, 30 November 2026; backlog L1 and L2;
 * docs/design/monsters.md, People in the places): the keys of towers, ruins, camps, prisons,
 * schools, commanderies and retreats name people as often as beasts ("three bandits have made a
 * camp here", "a hermit lives here", "a chaplain copying the order's rule"). Those are placed in
 * their rooms as people (world/population.ts, `extra`), standing about their room.
 *
 * - **Who:** a note is read for the people it names and how many: outlaws and bandits, deserters
 *   and mercenaries, cultists and smugglers (hostile: they set on the wanderer as a band, and rob
 *   them); hermits, scholars and apprentices, hedge witches, witch hunters, brothers and priests,
 *   knights and soldiers, turnkeys, hunters, pilgrims and prisoners (not hostile, and to be talked
 *   to). A note that names a beast the game has is the fauna's (worker/denizens.ts).
 * - **Killed for good:** they keep their ids; the dead stay dead (world/population.ts, `dead`), and
 *   the room is cleared with the last of them (game/below/residents.ts fills it again in time).
 * - **Moved in:** a room of a tower, a ruin or a camp filled again may be taken by people: bandits
 *   most often far from the towns, deserters, cultists in towers and crypts (game/below/residents.ts).
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { CULTURES } from '@worldforge/core/names/cultures';
import { personName } from '@worldforge/core/lore/names';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import { lookFor } from '../../worker/people';
import { creatureOf } from '../../worker/denizens';
import type { PlaceRoom, PlacedPerson, Spot } from '../../worker/protocol';
import type { PlaySession } from '../session';

/** A kind of people who live in a place: their words, their trade, the day they keep, and whether they set on strangers. */
export interface Folk {
  id: string;
  one: string;
  many: string;
  trade: string;
  template: string;
  hostile: boolean;
  dress: 'fine' | 'plain' | 'rough';
}

const F = (id: string, one: string, many: string, trade: string, template: string, hostile: boolean, dress: Folk['dress'] = 'plain'): Folk => ({ id, one, many, trade, template, hostile, dress });

/** The people a note names (first match wins; more particular words first). */
export const FOLK: [RegExp, Folk][] = [
  [/witch[- ]?(hunter|finder)|mage-hunter/, F('witchhunter', 'witch hunter', 'witch hunters', 'witch hunter', 'idle', false, 'rough')],
  [/bandit|outlaw|brigand|cutthroat|robber/, F('bandits', 'bandit', 'bandits', 'outlaw', 'bandit', true, 'rough')],
  [/mercenar|sellsword|straggler|deserter|routed/, F('deserters', 'deserter', 'deserters', 'deserter', 'bandit', true, 'rough')],
  [/cultist|cult of|acolytes? of|dark rite/, F('cultists', 'cultist', 'cultists', 'cultist', 'bandit', true, 'rough')],
  [/smuggler|poacher/, F('smugglers', 'smuggler', 'smugglers', 'smuggler', 'bandit', true, 'rough')],
  [/hermit/, F('hermit', 'hermit', 'hermits', 'hermit', 'idle', false, 'rough')],
  [/\bhag\b|hedge-?witch|\bwitch\b/, F('witch', 'hedge witch', 'hedge witches', 'hedge witch', 'idle', false, 'rough')],
  [/apprentice|scholar|astrologer|alchemist|herbalist|physician/, F('scholar', 'scholar', 'scholars', 'scholar', 'craft', false)],
  [/chaplain|priest|brother|monk|novice|abbot|pilgrim/, F('brothers', 'brother', 'brothers', 'lay brother', 'priest', false)],
  [/knight|marshal|master-at-arms/, F('knights', 'knight of the order', 'knights of the order', 'knight of the order', 'idle', false, 'fine')],
  [/soldier|sergeant|recruiting|paymaster|captain/, F('soldiers', 'soldier', 'soldiers', 'soldier of the company', 'idle', false, 'rough')],
  [/turnkey|guard|gaoler|warden/, F('turnkeys', 'turnkey', 'turnkeys', 'turnkey', 'idle', false, 'rough')],
  [/prisoner|trusty|informer|serf/, F('prisoners', 'prisoner', 'prisoners', 'prisoner', 'idle', false, 'rough')],
  [/hunters?\b|trainee/, F('hunters', 'hunter', 'hunters', 'monster hunter', 'idle', false, 'rough')],
  [/necromancer|cult follower/, F('cultists', 'cultist', 'cultists', 'cultist', 'bandit', true, 'rough')],
  [/thieves|\bthief\b|assassin/, F('bandits', 'bandit', 'bandits', 'outlaw', 'bandit', true, 'rough')],
  [/deserting/, F('deserters', 'deserter', 'deserters', 'deserter', 'bandit', true, 'rough')],
  [/miners?\b|prospector|overseer|masons?\b/, F('miners', 'miner', 'miners', 'miner', 'craft', false, 'rough')],
  [/rangers?\b|wood-cutter/, F('rangers', 'forester', 'foresters', 'forester', 'idle', false, 'rough')],
  [/hedge-(mage|wizard)|druid|alchemical outcast/, F('hedgemages', 'hedge mage', 'hedge mages', 'hedge mage', 'craft', false, 'rough')],
  [/merchant|loremaster|delegation|tunnel-scavenger|refugee|peasant|relic-monger|catacomb-guide|rat-catcher|sewer worker|adventurer|bond-servant|goat-herder|traveller/, F('folk', 'traveller', 'travellers', 'traveller', 'idle', false)],
  [/farmer|banker|camp follower|farrier|lord of the house/, F('folk', 'traveller', 'travellers', 'traveller', 'idle', false)],
];
export const FOLK_BY_ID = new Map(FOLK.map(([, f]) => [f.id, f]));

const WORD_N: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, pair: 2, three: 3, four: 4, five: 5, six: 6, band: 4, gang: 4, company: 5, group: 3 };

/** The people a note names, and how many (none if it names a beast the game has, or no people). */
export function folkOf(text: string): { folk: Folk; n: number } | null {
  if (creatureOf(text)) return null;
  const t = text.toLowerCase();
  for (const [re, folk] of FOLK) {
    const mm = re.exec(t);
    if (!mm) continue;
    // "Three bandits", "a band of outlaws", or the word itself in the plural ("soldiers dicing").
    const counted = [...t.matchAll(/\b(a|an|one|two|pair|three|four|five|six|band|gang|company|group)\b/g)].map((x) => WORD_N[x[1]] ?? 1).find((v) => v > 1) ?? 1;
    const plural = t[mm.index + mm[0].length] === 's';
    const n = counted > 1 ? counted : plural ? 3 : 1;
    return { folk, n: Math.max(1, Math.min(6, n)) };
  }
  return null;
}

/** A room's key in the record (as game/below/residents.ts keeps it): its place, level, number and note. */
export const roomKey = (r: PlaceRoom, note: number) => `r:${r.place}:${r.z ?? 'g'}:${r.n}:${note}`;

export class Dwellers {
  /** The people made for each room's group, by their key and wave. */
  private made = new Map<string, PlacedPerson[]>();

  constructor(private readonly s: PlaySession) {}

  /** The open tiles of a room, from its middle outward. */
  private spots(r: PlaceRoom): Spot[] {
    const g = this.s.game, out: Spot[] = [];
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      if (g.map.loaded(x, y) && g.map.passableAt(x, y, r.z) && OBJECT_TILES[g.map.objectAt(x, y, r.z)]?.name === 'none') out.push({ x, y, z: r.z });
    }
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    return out.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy) || a.x - b.x || a.y - b.y);
  }

  /** Makes a room group's people: named, dressed by their part, standing about the room. */
  private make(r: PlaceRoom, key: string, folk: Folk, n: number, wave: number): PlacedPerson[] {
    const s = this.s, seed = s.o.settings.seed;
    const tiles = this.spots(r);
    if (!tiles.length) return [];
    const ci = s.townCulture() ?? [...s.people.all()][0]?.p.culture ?? 0;
    const rnd = mulberry32(hashString(`${seed}#dwellers#${key}#${wave}`));
    const out: PlacedPerson[] = [];
    for (let i = 0; i < n; i++) {
      const female = rnd() < (folk.id === 'witch' ? 0.9 : folk.id === 'knights' || folk.id === 'soldiers' ? 0.1 : 0.35);
      const nm = personName(ci, female, rnd);
      const age = 18 + Math.floor(rnd() * (folk.id === 'hermit' || folk.id === 'witch' ? 60 : 35));
      const at = tiles[(i * 2) % tiles.length];
      const id = `${key}:w${wave}:${i}`;
      out.push({
        id, name: nm.full, given: nm.given, female, age, culture: ci, people: CULTURES[ci]?.people ?? 'the folk', trade: folk.trade, role: i === 0 ? 'head' : 'member', traits: [],
        means: folk.hostile ? 'poor' : 'middling', household: `the ${folk.many} of ${r.title}`,
        // A hostile band shares a band's home (world/strife.ts, `bandSees`): they set on the wanderer together.
        homeId: folk.hostile ? `band:${key}:w${wave}` : `dw:${key}:w${wave}`, homeName: r.title, ties: [], template: folk.template, day: 0,
        plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: (['n', 'e', 's', 'w'] as const)[Math.floor(rnd() * 4)],
        look: lookFor(seed, ci, { female, age }, folk.dress, mulberry32(hashString(`${seed}#looks#${id}`))),
      });
    }
    return out;
  }

  /**
   * The people of the rooms about (world/population.ts, `extra`): for each note that names people,
   * those living there now (by the record), but not the dead.
   */
  people(): PlacedPerson[] {
    const s = this.s, out: PlacedPerson[] = [];
    for (const r of s.below.roomsAbout()) {
      for (const [i, note] of r.notes.entries()) {
        if (note.label !== 'Creature' && note.label !== 'Who is here') continue;
        const key = roomKey(r, i);
        let d = s.sites.rooms.get(key);
        const named = folkOf(note.text);
        if (!d) {
          if (!named) continue;
          s.sites.rooms.set(key, (d = { species: `folk:${named.folk.id}`, n: named.n, dead: 0, since: 0 }));
          const swept = s.sites.sweptAt(key);
          if (swept !== undefined) Object.assign(d, { dead: d.n, clearedAt: swept });
        }
        if (d.clearedAt !== undefined) {
          const next = s.residents.refill(key, d, r.kind);
          if (!next) continue;
          d = next;
        }
        if (!d.species.startsWith('folk:')) continue;
        const folk = FOLK_BY_ID.get(d.species.slice(5));
        if (!folk) continue;
        const mk = `${key}:w${d.wave ?? 0}`;
        let list = this.made.get(mk);
        if (!list) this.made.set(mk, (list = this.make(r, key, folk, d.n, d.wave ?? 0)));
        // The dead counted; the room cleared with the last.
        const dead = list.filter((p) => s.people.dead.has(p.id)).length;
        if (dead > d.dead) {
          d.dead = dead;
          if (d.dead >= d.n) {
            d.clearedAt = s.game.time;
            s.below.forget(key);
            continue;
          }
        }
        for (const p of list) if (!s.people.dead.has(p.id)) out.push(p);
      }
    }
    // A vampire's tower (Stage V2: game/magic/vampfolk.ts): its master and thralls in the topmost room.
    out.push(...s.magic.vamp.folk.towerPeople());
    return out;
  }

  /** Counts the dead of the rooms about (each turn: the room is cleared as soon as the last falls). */
  run(): void {
    const s = this.s, g = s.game;
    if (s.state.mode !== 'local') return;
    const here = this.people();
    if (!here.length) return;
    // Those not yet set down (their rooms came after the people were last asked for), out of sight.
    const known = new Set([...s.people.everyone()].map((r) => r.p.id));
    for (const p of here) {
      if (known.has(p.id) || !p.at || p.at.z !== g.z || g.isVisible(p.at.x, p.at.y)) continue;
      s.people.bring(p, g, p.at, 0, 1, () => g.dice.random());
    }
  }
}
