/**
 * Curses laid and lifted by magic (docs/design/magic.md, Stage M4; the rules: rules/cursing.ts).
 *
 * - **Laying** (Bind with Curse, game/magic/magic.ts): on the wanderer or a person struck, on a thing
 *   lying where it is cast, or else on the place (an area about the spot, three tiles for each
 *   point of power). The one cursed thinks the worse of the caster; a curse seen laid on a person is
 *   an assault (game/law/justice.ts) and is regarded as the place regards the school (game/magic/magic.ts).
 * - **On the wanderer** (and from the things they carry): the Evil Eye, the Grave-Rot, the Wasting
 *   and the Whispering weigh on their checks (actors/checks.ts); the Stolen Voice takes their spoken
 *   spells (rules/magic.ts); the Wasting tires them; the Whispering lowers their spirits; the Iron
 *   Rust eats the metal they wear and hold (and a rusting thing, itself); the Sleepless Doom keeps
 *   sleep from resting them.
 * - **On a place:** the Withering lets nothing be gathered (game/below/curses.ts, `noForage`); the Stolen
 *   Voice hushes every sound; the Grave-Rot lowers the spirits.
 * - **On people:** the Evil Eye, the Wasting and the Sleepless Doom weaken them in a fight
 *   (world/folk-fight.ts); a curse by blessing or gift lifts, one day in seven or so.
 * - **Lifting:** by Unbind with Curse at twice the curse's severity in power (a cursed land's at
 *   its heart, game/below/curses.ts); or by its condition: at the next full moon (laid a day or more
 *   before), a gift to the one who laid it (talking to them), a blessing at a temple, or the death
 *   of the one who laid it.
 * - **Hostile mages** (a mage or a witch fighting the wanderer, near and in sight) may lay the Evil
 *   Eye, or an archmage the Wasting, once a day each.
 *
 * Proposed numbers, to tune in play.
 */
import { curseType } from '@worldforge/core/nature/curses';
import { Magic, Mood, moneyText, type CurseOn, type SpellData } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { defOf, itemName, type Item } from '../../actors/items/item';
import { Needs } from '../../actors/needs';
import { curseInfo, CURSE_DOES, LAYABLE, LIFTS, type CurseOnKind } from '../../rules/cursing';
import { callName, healthOf } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import type { Animal } from '../../world/fauna';
import type { PlaySession } from '../session';
import { cap, cheb } from '../../util';

/** A curse laid on a place: its middle, its reach (tiles), and the curse. */
export interface PlaceCurse {
  x: number;
  y: number;
  z: number | null;
  r: number;
  curse: CurseOn;
}

export interface CursingSaveData {
  people?: [string, CurseOn][];
  places?: PlaceCurse[];
}

/** A blessing's fee at a temple (copper), a gift's, and the chance a day a person finds their blessing or gives their gift. */
export const BLESSING_FEE = 30, GIFT_FEE = 20;
const NPC_LIFT_DAY = 0.15;
/** The curses that can be laid on a beast. */
const BEAST_CURSES = ['ill-luck', 'wasting', 'sleepless', 'madness'];
/** How near a hostile mage curses the wanderer (tiles), and the chance when they first can each day. */
const HOSTILE_NEAR = 10, HOSTILE_PCT = 0.35, HOSTILE_CAST_S = 12;
/** What a hostile mage casts at the wanderer. */
const HOSTILE_SPELLS: SpellData[] = [
  { name: 'Firebolt', effect: 'harm', elements: ['fire'], emit: 'target', duration: 'instant', power: 3, components: ['verbal', 'signs'] },
  { name: 'Frost Dart', effect: 'harm', elements: ['water'], form: 'frozen', emit: 'target', duration: 'instant', power: 3, components: ['verbal', 'signs'] },
  // At the mind (backlog N52): a ward on it, or a strong will, keeps them out.
  { name: 'Reeling Word', effect: 'harm', elements: ['mind'], emit: 'target', duration: 'instant', power: 3, components: ['verbal', 'signs'] },
  { name: 'False Shapes', effect: 'alter', elements: ['light', 'mind'], emit: 'target', duration: 'instant', power: 3, components: ['verbal', 'signs'] },
];

export class Cursing {
  /** The people the wanderer has cursed, by id. */
  readonly people = new Map<string, CurseOn>();
  places: PlaceCurse[] = [];
  private lastDay = -1;
  private tried = new Set<string>();
  /** When each hostile mage last cast at the wanderer. */
  private castAt = new Map<string, number>();
  /** The mages who have veiled themselves (once each, Stage M14). */
  private veiled = new Set<string>();

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  // ---- Laying -----------------------------------------------------------------------------------

  /** A curse's words ("The Evil Eye (everything goes a little wrong), lifted by a gift to the one who laid it"). */
  static words(c: CurseOn): string {
    const name = curseInfo(c.type)?.name ?? c.type;
    const lift = LIFTS.find((l) => l.id === c.lift)?.name ?? '';
    return `${name} (${CURSE_DOES[c.type] ?? 'a curse'})${lift ? `, lifted ${lift.replace(/^by /, 'by ').replace(/^until /, 'at ')}` : ''}`;
  }

  /**
   * Lays a curse (game/magic/magic.ts, Bind with Curse): on the wanderer or a person struck, else a thing
   * lying on the tile, else the place about it. Returns the telling.
   */
  lay(sp: SpellData, power: number, struck: { kind: string; r?: Resident }[], at: [number, number]): string {
    const g = this.g, t = sp.curse;
    const info = t ? curseInfo(t.type) : null;
    if (!t || !info) return `You cast ${sp.name}, but no curse is named in it.`;
    const curse: CurseOn = { type: t.type, lift: t.lift, by: this.s.magic.casterName(), byId: 'player', at: g.time };
    const may = (k: CurseOnKind) => LAYABLE[t.type]?.includes(k);
    // On a beast (Stage M5): the weakening curses slow it; the Whispering drives it off.
    const beast = (struck as { kind: string; a?: Animal }[]).find((x) => x.kind === 'beast')?.a ?? null;
    if (beast) {
      if (!BEAST_CURSES.includes(t.type)) return `You cast ${sp.name}, but ${info.name} is not laid on a beast.`;
      if (t.type === 'madness') {
        this.s.fauna.scare(beast, g);
        return `You cast ${sp.name}: the ${beast.s.name} shies at voices only it can hear, and bolts.`;
      }
      beast.cursed = t.type;
      beast.spell = { kind: 'slowed', until: g.time + 3600 };
      return `You cast ${sp.name}: ${info.name} settles on the ${beast.s.name}, which falters and goes slowly.`;
    }
    const person = struck.find((x) => x.kind === 'person')?.r ?? null;
    const self = struck.some((x) => x.kind === 'self');
    if (person || self) {
      if (!may('person')) return `You cast ${sp.name}, but ${info.name} is not laid on a person.`;
      if (self) {
        this.onPlayer(curse);
        return `You cast ${sp.name} on yourself, and ${info.name} settles on you.`;
      }
      this.people.set(person!.p.id, curse);
      person!.cursed = t.type;
      this.s.people.opinions.add(person!.p.id, person!.p.name, 'laid a curse on them', -40, g.time, 60, false);
      this.s.justice.struckPerson(person!);
      return `You cast ${sp.name}: ${info.name} settles on ${callName(person!, this.s.people.opinions)}, who shudders.`;
    }
    const thing = g.ground.at(at[0], at[1]).find((i) => !i.curse && !defOf(i).stack);
    if (thing && may('thing')) {
      thing.curse = curse;
      return `You cast ${sp.name}: ${info.name} sinks into the ${itemName(thing)}.`;
    }
    if (!may('place')) return `You cast ${sp.name}, but ${info.name} is laid on a person${may('thing') ? ' or a thing' : ''}, not on a place.`;
    this.places.push({ x: at[0], y: at[1], z: g.z, r: Math.max(2, power * 3), curse });
    return `You cast ${sp.name}: ${info.name} spreads into the ground about the spot.`;
  }

  /** A curse laid on the wanderer. */
  onPlayer(c: CurseOn): void {
    const m = this.s.magic.magic();
    if (!m) return;
    // A ward against curses (Stage M9, Protect of a curse) may turn another's curse aside.
    if (c.byId !== 'player' && this.g.dice.random() > this.s.magic.fx.wardShare({ kind: 'self' }, ['accursed'])) {
      this.s.say(`A curse reaches for you from ${c.by}, and your ward turns it aside.`);
      return;
    }
    m.d.curses = [...(m.d.curses ?? []).filter((x) => x.type !== c.type), c];
    this.s.player?.changed();
  }

  /** The curses on the wanderer: their own, and those of the things they carry. */
  onWanderer(): { c: CurseOn; item?: Item }[] {
    const a = this.s.player;
    const out: { c: CurseOn; item?: Item }[] = (a?.get(Magic)?.d.curses ?? []).map((c) => ({ c }));
    for (const it of a?.get(Inventory)?.d.items ?? []) if (it.curse) out.push({ c: it.curse, item: it });
    return out;
  }

  // ---- Lifting ----------------------------------------------------------------------------------

  /** Unbind with Curse at a power: the curses it reaches that are no stronger than half of it are lifted. Returns the telling, or ''. */
  lift(power: number, struck: { kind: string; r?: Resident }[], tiles: [number, number][]): string {
    const g = this.g, out: string[] = [];
    // Lycanthropy (Stage L1) is lifted only at power 9.
    const weak = (c: CurseOn) => (c.type === 'lycanthropy' ? this.s.magic.lycan.liftsAt(power) : c.type === 'vampirism' ? this.s.magic.vamp.liftsAt(power) : (curseInfo(c.type)?.severity ?? 1) * 2 <= power);
    const strong: string[] = [];
    for (const s of struck) {
      if (s.kind === 'self') {
        const m = this.s.player?.get(Magic);
        for (const c of [...(m?.d.curses ?? [])]) {
          if (weak(c)) {
            this.liftPlayer(c, null);
            out.push(`${curseInfo(c.type)?.name} is lifted from you`);
          } else strong.push(curseInfo(c.type)?.name ?? c.type);
        }
      } else if (s.kind === 'beast' && (s as { a?: Animal }).a?.cursed) {
        const a = (s as unknown as { a: Animal }).a;
        if ((curseInfo(a.cursed!)?.severity ?? 1) * 2 <= power) {
          out.push(`the curse on the ${a.s.name} is lifted`);
          a.cursed = undefined;
          a.spell = undefined;
        } else strong.push(curseInfo(a.cursed!)?.name ?? '');
      } else if (s.kind === 'person' && s.r) {
        const c = this.people.get(s.r.p.id);
        if (c && weak(c)) {
          this.people.delete(s.r.p.id);
          delete s.r.cursed;
          out.push(`${curseInfo(c.type)?.name} is lifted from ${callName(s.r, this.s.people.opinions)}`);
        } else if (c) strong.push(curseInfo(c.type)?.name ?? c.type);
      }
    }
    for (const [x, y] of tiles) {
      for (const it of g.ground.at(x, y)) if (it.curse) {
        if (weak(it.curse)) {
          out.push(`the curse on the ${itemName(it)} is broken`);
          delete it.curse;
        } else strong.push(curseInfo(it.curse.type)?.name ?? '');
      }
      for (const pc of [...this.places]) if (pc.z === g.z && Math.hypot(pc.x - x, pc.y - y) <= pc.r) {
        if (weak(pc.curse)) {
          this.places = this.places.filter((q) => q !== pc);
          out.push(`${curseInfo(pc.curse.type)?.name} on this place is lifted`);
        } else strong.push(curseInfo(pc.curse.type)?.name ?? '');
      }
      // A cursed land of the world, at its heart.
      const land = this.s.curses.at(x, y);
      if (land) {
        const sev = (() => {
          try {
            return curseType(land.type)?.severity ?? 3;
          } catch {
            return 3;
          }
        })();
        if (sev * 2 > power) strong.push(curseType(land.type)?.name ?? 'the curse on this land');
        else if (!this.s.curses.liftAt(x, y)) out.push('the curse on this land has its heart elsewhere, and does not answer');
      }
    }
    // The carried things, when cast on oneself.
    if (struck.some((s) => s.kind === 'self')) for (const it of this.s.player?.get(Inventory)?.d.items ?? []) if (it.curse && weak(it.curse)) {
      out.push(`the curse on your ${itemName(it)} is broken`);
      delete it.curse;
    }
    if (!out.length && !strong.length) return '';
    const said = out.length ? `${cap(out.join('; '))}.` : '';
    return `${said}${strong.length ? `${said ? ' ' : ''}${strong.filter(Boolean).join(' and ')} ${strong.length > 1 ? 'are' : 'is'} too strong for the spell.` : ''}`;
  }

  /** Lifts a curse from the wanderer (and tells it, with why). */
  liftPlayer(c: CurseOn, why: string | null): void {
    const m = this.s.player?.get(Magic);
    if (!m) return;
    m.d.curses = (m.d.curses ?? []).filter((x) => x !== c);
    if (why) this.s.say(`${why}: ${curseInfo(c.type)?.name ?? 'the curse'} is lifted from you.`);
    this.s.player?.changed();
  }

  /** A blessing at a temple (screens/place-scene.ts): the curses on the wanderer that a blessing lifts. */
  blessable(): CurseOn[] {
    return (this.s.player?.get(Magic)?.d.curses ?? []).filter((c) => c.lift === 'blessing');
  }

  bless(): string {
    const inv = this.s.player?.get(Inventory), cs = this.blessable();
    if (!cs.length || !inv) return '';
    if (!inv.pay(BLESSING_FEE)) return `The priest asks ${moneyText(BLESSING_FEE)} for the rite.`;
    for (const c of cs) this.liftPlayer(c, null);
    return `The priest blesses you with water and smoke and old words. ${cs.map((c) => curseInfo(c.type)?.name).join(' and ')} ${cs.length > 1 ? 'are' : 'is'} lifted from you.`;
  }

  /** The curse a person laid on the wanderer that a gift to them lifts (game/town/conversation.ts). */
  giftable(r: Resident): CurseOn | null {
    return (this.s.player?.get(Magic)?.d.curses ?? []).find((c) => c.lift === 'gift' && c.byId === r.p.id) ?? null;
  }

  gift(r: Resident): string {
    const c = this.giftable(r), inv = this.s.player?.get(Inventory);
    if (!c || !inv) return '';
    if (!inv.pay(GIFT_FEE)) return 'You have not the coin to give.';
    this.liftPlayer(c, null);
    this.s.people.opinions.add(r.p.id, r.p.name, 'gave a gift to lift a curse', 10, this.g.time, 14);
    return `You press ${moneyText(GIFT_FEE)} into their hand. They weigh it, and nod: "Freely given. Go, then." ${curseInfo(c.type)?.name ?? 'The curse'} is lifted from you.`;
  }

  // ---- At work ----------------------------------------------------------------------------------

  /** Whether nothing can be gathered on a tile (the Withering laid there). */
  blightAt(x: number, y: number): boolean {
    return this.placeAt(x, y, 'blight');
  }

  /** How much a place's Stolen Voice hushes the wanderer's noise. */
  hushAt(x: number, y: number): number {
    return this.placeAt(x, y, 'silence') ? 40 : 0;
  }

  private placeAt(x: number, y: number, type: string): boolean {
    const z = this.g.z;
    return this.places.some((p) => p.curse.type === type && p.z === z && Math.hypot(p.x - x, p.y - y) <= p.r);
  }

  /** As time passes (dt seconds): the curses do their work, and those whose time has come are lifted. */
  tick(now: number, dt: number): void {
    const a = this.s.player, g = this.g;
    if (!a) return;
    const mine = this.onWanderer();
    const kinds = new Set(mine.map((x) => x.c.type));
    const n = a.get(Needs);
    if (n && dt > 0) {
      if (kinds.has('wasting')) n.d.fatigue = Math.min(100, n.d.fatigue + (dt / 3600) * 2);
      if (kinds.has('sleepless') && g.activity === 'sleep') n.d.fatigue = Math.max(n.d.fatigue, 40);
    }
    const mood = a.get(Mood);
    if (mood && kinds.has('madness')) mood.add({ id: 'curse-whispering', text: 'Whispers no one else hears', value: -8, until: now + 3600 });
    if (mood && this.placeAt(g.px, g.py, 'corpse-stench')) mood.add({ id: 'curse-stench', text: 'A stink of the grave', value: -4, until: now + 1800 });
    // The Iron Rust: metal worn or held (a person), or the thing itself.
    if (dt > 0) for (const { c, item } of mine) {
      if (c.type !== 'rust-rot') continue;
      const inv = a.get(Inventory);
      const eaten = item ? [item] : (inv?.d.items ?? []).filter((i) => (i.loc?.at === 'worn' || i.loc?.at === 'hand') && defOf(i).mend?.skill === 'smithing');
      for (const it of eaten) it.condition = Math.max(0, it.condition - (dt / 86400) * (item ? 10 : 5));
    }
    // Those cursed among the people about wear it.
    for (const r of this.s.people.all()) {
      const c = this.people.get(r.p.id);
      if (c) r.cursed = c.type;
    }
    this.lifting(now);
    this.hostile(now);
  }

  /** The curses whose condition has come: the full moon, the death of the one who laid them, and (for people) a blessing found or a gift given. */
  private lifting(now: number): void {
    const moon = this.s.weather.sky(now).moon.phase, full = moon >= 0.47 && moon <= 0.53;
    const dead = (c: CurseOn) => c.lift === 'death' && c.byId && c.byId !== 'player' && this.s.people.dead.has(c.byId);
    const due = (c: CurseOn) => (c.lift === 'moon' && full && now - c.at > 86400) || dead(c) || (c.until !== undefined && now >= c.until);
    for (const { c, item } of this.onWanderer()) {
      if (!due(c)) continue;
      if (item) {
        delete item.curse;
        this.s.say(`The curse on your ${itemName(item)} is gone${c.lift === 'moon' ? ' with the full moon' : ''}.`);
      } else this.liftPlayer(c, c.until !== undefined && now >= c.until ? 'It passes' : c.lift === 'moon' ? 'The full moon rises' : `${c.by} is dead`);
    }
    for (const [id, c] of [...this.people]) if (due(c)) this.people.delete(id);
    this.places = this.places.filter((p) => !due(p.curse));
    const day = Math.floor(now / 86400);
    if (day === this.lastDay) return;
    this.lastDay = day;
    this.tried.clear();
    for (const [id, c] of [...this.people]) if ((c.lift === 'blessing' || c.lift === 'gift') && this.g.dice.random() < NPC_LIFT_DAY) this.people.delete(id);
    for (const r of this.s.people.all()) if (r.cursed && !this.people.has(r.p.id)) delete r.cursed;
  }

  /** A mage or a witch fighting the wanderer, near and in sight, may curse them (once a day each). */
  private hostile(now: number): void {
    const g = this.g;
    if (this.s.state.mode !== 'local') return;
    for (const r of this.s.people.all()) {
      if (r.fight?.foe !== 'player' || r.plight || !/\bmage\b|archmage|witch|warlock|sorcer/.test(r.p.trade.toLowerCase())) continue;
      // Their magic hushed by the wanderer's spell (Stage M9).
      if ((r.hushed ?? 0) > now) continue;
      if (cheb(r, g.px, g.py) > HOSTILE_NEAR || !g.isVisible(r.x, r.y)) continue;
      // Hurt, a mage veils themself (Stage M14: Invisibility in others' hands), once in a fight.
      if (!this.veiled.has(r.p.id) && healthOf(r, now).d.wounds.length && g.dice.random() < 0.5) {
        this.veiled.add(r.p.id);
        r.unseen = now + 60;
        this.s.say(`${cap(callName(r, this.s.people.opinions))} speaks a word and fades from sight.`);
      }
      // A spell cast at the wanderer, every twelve seconds or so (game/magic/magic.ts, `castAt`: a counterspell may answer it).
      if (now - (this.castAt.get(r.p.id) ?? -1e9) >= HOSTILE_CAST_S && g.dice.random() < 0.5) {
        this.castAt.set(r.p.id, now);
        const great = /archmage/.test(r.p.trade.toLowerCase());
        // (No second phantasm while one lies on them.)
        const list = this.s.player?.get(Magic)?.has('phantasm', now) ? HOSTILE_SPELLS.slice(0, -1) : HOSTILE_SPELLS;
        const sp = list[Math.floor(g.dice.random() * list.length)];
        this.s.say(this.s.magic.castAt(sp, great ? 5 : 3, callName(r, this.s.people.opinions)));
      }
      if (this.tried.has(r.p.id)) continue;
      this.tried.add(r.p.id);
      if (g.dice.random() >= HOSTILE_PCT) continue;
      const type = /archmage/.test(r.p.trade.toLowerCase()) && g.dice.random() < 0.5 ? 'wasting' : 'ill-luck';
      const lifts: CurseOn['lift'][] = ['gift', 'moon', 'blessing', 'death'];
      const c: CurseOn = { type, lift: lifts[Math.floor(g.dice.random() * lifts.length)], by: r.p.name, byId: r.p.id, at: now };
      this.onPlayer(c);
      this.s.say(`${cap(callName(r, this.s.people.opinions))} points at you and spits a word of cursing. ${Cursing.words(c)}: it lies on you now.`);
    }
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): CursingSaveData {
    return { ...(this.people.size ? { people: [...this.people] } : {}), ...(this.places.length ? { places: this.places.map((p) => ({ ...p })) } : {}) };
  }

  import(d: CursingSaveData | undefined): void {
    this.people.clear();
    for (const [k, v] of d?.people ?? []) this.people.set(k, v);
    this.places = (d?.places ?? []).map((p) => ({ ...p }));
  }
}
