/**
 * What a spell's properties add to what it does (docs/design/magic.md, Stage M9), done in the world:
 * the riders a harming spell carries (rules/spell-effects.ts `HARM_RIDERS`), the lingering areas a
 * spell over an area leaves for its time (`ZONES`), each compound of two's own work (`SIGNATURES`),
 * the cells where an effect's own work has nothing for a property (`CELLS`), Unbind of a property,
 * and the wards against spells of a property (`PROTECTS`).
 *
 * The casting (game/magic/magic.ts, `Spellcasting`) does its own work first and calls here; what is
 * done here is told back as phrases to join to its telling.
 */
import { GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { Magic, Pools, Traits, type SpellData, type SpellState } from '../../actors/components/index';
import { Health, type WoundKind } from '../../actors/health';
import { Inventory } from '../../actors/items/inventory';
import { itemName } from '../../actors/items/item';
import { spoilStage } from '../../actors/items/spoil';
import { emit } from '../../rules/magic';
import { cellsOf, HAZE_RIDERS, lingers, ownWorkOf, PROTECTS, reelSeconds, riderSeconds, ridersOf, signatureOf, zoneOf, ZONES, type Cell, type Deed, type Rider, type Work } from '../../rules/spell-effects';
import { harmSev } from '../../rules/spell-words';
import { callName, healthOf, isWatch } from '../../world/folk-fight';
import { spellbound, type Resident } from '../../world/population';
import { cap, chebXY } from '../../util';
import type { Made, Spellcasting, Struck } from './magic';
import type { PlaySession } from '../session';

/** How often a lingering area and a lingering wound act (game seconds). */
const TICK_S = 3;
/** The longest a lingering area lasts, whatever the spell's time (game seconds). */
const ZONE_MAX_S = 1800;

/** A wound that goes on eating a few turns more (burning, rot, withering). */
interface Lingering {
  s: Struck;
  wound: 'burn' | 'bruise' | 'frostbite' | 'bite';
  cause: string;
  sev: number;
  left: number;
  next: number;
  props: string[];
}

/** Arms of metal (Stage M13: Searing Metal), by their kind. */
const METAL_ARMS = /sword|sabre|axe|knife|dagger|mace|spear|halberd|hammer|pick|falchion|scimitar|mail|plate|helm/;

/** Venom's blood poison, a point of power (Stage M12; as an oil's dose: rules/oils.ts). */
const VENOM_DOSE = 0.04;

/** A creature's key among those staggering. */
const reelKey = (s: Struck): string => (s.kind === 'person' ? `p:${s.r.p.id}` : s.kind === 'beast' ? `b:${s.a.id}` : 'self');

/** Where a creature stands. */
function posOf(s: Struck, px: number, py: number): [number, number] {
  return s.kind === 'self' ? [px, py] : s.kind === 'beast' ? [s.a.x, s.a.y] : [s.r.x, s.r.y];
}

const isRider = (w: Rider | Deed): w is Rider => typeof w === 'object';
const emitKind = (sp: SpellData) => emit(sp.emit)?.kind ?? '';

export class SpellEffects {
  private lingering: Lingering[] = [];
  private zoneAt = 0;
  /** Those staggering under a Vertigo (Stage M11), until when: by "p:" a person's id, "b:" a beast's (not saved: short). */
  private reeling = new Map<string, { s: Struck; until: number }>();

  constructor(private readonly s: PlaySession, private readonly mc: Spellcasting) {}

  private get g() {
    return this.s.game;
  }

  // ---- Riders ------------------------------------------------------------------------------------

  /** A harming spell's riders on those it struck (on the caster only what lingers). Returns phrases to tell. */
  harmRiders(sp: SpellData, power: number, struck: Struck[]): string[] {
    const riders = ridersOf(sp), props = this.mc.castProps, told: string[] = [];
    for (const s of struck) {
      const h = this.healthOf(s);
      if (!h || h.dead) continue;
      const mine = s.kind === 'self' ? riders.filter((r) => ['dot', 'slow', 'expose', 'soak', 'hold', 'stun', 'blind'].includes(r.do)) : riders;
      for (const r of mine) {
        const t = this.ride(r, s, power, props);
        if (t) told.push(t);
      }
    }
    return [...new Set(told)];
  }

  /** One rider on one creature; the phrase, if anything came of it. */
  ride(r: Rider, s: Struck, power: number, props: string[]): string | null {
    const g = this.g, now = g.time, who = this.mc.nameOf(s);
    if (this.warded(s, props)) return null;
    switch (r.do) {
      case 'dot': {
        // Water on it puts burning out at once.
        if (r.cause === 'burning' && props.includes('liquid')) return null;
        const sev = harmSev(power) * r.share;
        const was = this.lingering.find((l) => same(l.s, s) && l.cause === r.cause);
        if (was) was.left = Math.max(was.left, r.ticks);
        else this.lingering.push({ s, wound: r.wound, cause: r.cause, sev, left: r.ticks, next: now + TICK_S, props });
        return r.cause === 'burning' ? `${who} ${s.kind === 'self' ? 'are' : 'is'} burning` : `${r.cause === 'rot' ? 'a rot' : 'a withering'} eats at ${who}`;
      }
      case 'slow': {
        const until = now + riderSeconds(r.s, power);
        if (s.kind === 'self') this.mc.state({ kind: 'slowed', until, power, spell: 'slowed' });
        else if (s.kind === 'beast') s.a.spell = { kind: 'slowed', until: Math.max(until, s.a.spell?.until ?? 0) };
        else if (!s.r.fight) s.r.spellbound = { kind: 'held', until: now + Math.round((until - now) / 3) };
        return `${who} ${s.kind === 'self' ? 'are' : 'is'} slowed`;
      }
      case 'hold':
      case 'stun': {
        // The wanderer held fast (Stage M10): no step, a while.
        if (s.kind === 'self') {
          this.mc.state({ kind: 'held', until: now + (r.do === 'stun' ? 3 : Math.min(30, riderSeconds(r.s, power))), power, spell: r.do === 'stun' ? 'stunned' : 'held fast' });
          return r.do === 'stun' ? 'you are stunned' : 'you are held fast';
        }
        if (this.mc.resists(s, power + 2)) return `${who} shakes it off`;
        const until = now + (r.do === 'stun' ? 3 : riderSeconds(r.s, power));
        if (s.kind === 'beast') s.a.spell = { kind: 'held', until };
        else s.r.spellbound = { kind: 'held', until };
        return r.do === 'stun' ? `${who} is stunned` : `${who} is held fast`;
      }
      case 'blind': {
        // The wanderer blinded (Stage M10): only what is beside them is seen, a while.
        if (s.kind === 'self') {
          this.mc.state({ kind: 'blinded', until: now + Math.min(30, riderSeconds(r.s, power)), power, spell: 'blinded' });
          this.g.refresh();
          return 'you are blinded';
        }
        const until = now + riderSeconds(r.s, power);
        if (s.kind === 'beast') {
          s.a.spell = { kind: 'calmed', until };
          s.a.fight = null;
        } else {
          s.r.fight = null;
          s.r.spellbound = { kind: 'held', until: now + Math.round((until - now) / 2) };
        }
        return `${who} is blinded`;
      }
      case 'fear': {
        if (s.kind === 'self' || this.mc.resists(s, power)) return null;
        if (s.kind === 'beast') this.s.fauna.scare(s.a, g);
        else this.s.strife.flee(s.r, g);
        return `${who} flees in fear`;
      }
      case 'push':
        return s.kind !== 'self' && this.mc.push(s, r.n + Math.floor(power / 4)) ? `${who} is ${this.mc.castToward ? 'drawn towards you' : 'thrown back'}` : null;
      case 'knockdown': {
        if (s.kind === 'self' || power < r.from) return null;
        if (s.kind === 'beast' && ['large', 'huge'].includes(s.a.s.size)) return null;
        if (s.kind === 'beast') s.a.spell = { kind: 'held', until: now + 3 };
        else s.r.spellbound = { kind: 'held', until: now + 3 };
        return `${who} is knocked down`;
      }
      case 'displace':
        return s.kind !== 'self' && this.displace(s, r.n) ? `${who} is torn away and set down elsewhere` : null;
      case 'expose': {
        const h = this.healthOf(s);
        if (!h) return null;
        h.exposed = [...(h.exposed ?? []), { by: r.by, until: now + riderSeconds(r.s, power) }];
        return props.includes('corrosive') ? `${s.kind === 'self' ? 'your' : `${who}'s`} armour is eaten` : `${who} ${s.kind === 'self' ? 'are' : 'is'} left open to wounds`;
      }
      case 'drain': {
        if (s.kind === 'self') return null;
        if (s.kind === 'person') {
          const P = s.r.actor.get(Pools);
          if (P) {
            const pool = r.pool === 'mind' ? P.d.mentBurst : P.d.physBurst;
            pool.value = Math.max(0, pool.value - power * 6);
          }
        }
        return `${who} is left gasping`;
      }
      case 'leech': {
        if (s.kind === 'self') return null;
        const h = this.s.health();
        const w = h?.d.wounds.filter((x) => !x.ruin).sort((a, b) => b.sev - a.sev)[0];
        if (!h || !w) return null;
        w.sev = Math.max(0, w.sev - harmSev(power) * 0.3);
        h.d.wounds = h.d.wounds.filter((x) => x.sev > 0.2 || x.ruin);
        return 'some of the life it takes flows back into you';
      }
      case 'dispel':
        return this.dispelOn(s) ? `the magic on ${who} comes apart` : null;
      case 'trip': {
        if (this.g.dice.random() >= r.p) return null;
        if (s.kind === 'self') {
          this.mc.state({ kind: 'held', until: now + 2, power, spell: 'fallen' });
          return 'you slip and fall';
        }
        if (s.kind === 'beast' && ['large', 'huge'].includes(s.a.s.size)) return null;
        if (s.kind === 'beast') s.a.spell = { kind: 'held', until: now + 3 };
        else s.r.spellbound = { kind: 'held', until: now + 3 };
        return `${who} slips and falls`;
      }
      case 'soak': {
        const n = this.lingering.length;
        this.lingering = this.lingering.filter((l) => !(same(l.s, s) && l.cause === 'burning'));
        return this.lingering.length < n ? `the fire on ${who} goes out` : null;
      }
    }
  }

  /** Whether a ward against spells of these properties turns a rider aside (Stage M9: Protect of a property). */
  private warded(s: Struck, props: string[]): boolean {
    const share = this.wardShare(s, props);
    return share < 1 && this.g.dice.random() > share;
  }

  /** How much of a spell of these properties gets through the wards on a creature (1: all). */
  wardShare(s: Struck, props: string[]): number {
    const m = s.kind === 'self' ? this.s.player?.get(Magic) : s.kind === 'person' ? s.r.actor.get(Magic) : undefined;
    let share = 1;
    for (const st of m?.active(this.g.time) ?? []) {
      if (st.kind !== 'spellward') continue;
      const against = st.props ?? [];
      if (against.includes('*')) share = Math.min(share, Math.max(0.6, 1 - st.power * 0.03));
      else if (against.some((p) => props.includes(p))) share = Math.min(share, Math.max(0.2, 1 - st.power * 0.08));
    }
    return share;
  }

  /** Sets a creature down at a free tile some way off (up to n paces); whether it moved. */
  private displace(s: Struck, n: number): boolean {
    const g = this.g, [x0, y0] = posOf(s, g.px, g.py);
    for (let i = 0; i < 12; i++) {
      const x = x0 + Math.round((g.dice.random() * 2 - 1) * n), y = y0 + Math.round((g.dice.random() * 2 - 1) * n);
      if ((x === x0 && y === y0) || (x === g.px && y === g.py) || !g.map.passable(x, y) || this.s.people.at(x, y, g.z) || this.s.fauna.at(x, y)) continue;
      if (s.kind === 'beast') this.s.fauna.shoved(s.a, x, y);
      else if (s.kind === 'person') this.s.people.shoved(s.r, { x, y, z: s.r.z });
      else {
        g.px = x;
        g.py = y;
      }
      return true;
    }
    return false;
  }

  /** Ends the spells on a creature; whether there were any. */
  dispelOn(s: Struck): boolean {
    const now = this.g.time;
    if (s.kind === 'self') return (this.mc.magic()?.end() ?? 0) > 0;
    if (s.kind === 'beast') {
      if (!s.a.spell || s.a.spell.until <= now) return false;
      s.a.spell = undefined;
      return true;
    }
    const m = s.r.actor.get(Magic);
    const had = spellbound(s.r, now) || !!m?.active(now).length;
    s.r.spellbound = undefined;
    m?.end();
    return had;
  }

  private healthOf(s: Struck): Health | null {
    if (s.kind === 'self') return this.s.health() ?? null;
    if (s.kind === 'beast') return this.s.fauna.healthOf(s.a, this.g.time);
    return healthOf(s.r, this.g.time);
  }

  // ---- Lingering areas ---------------------------------------------------------------------------

  /**
   * A harming or creating spell over an area for a set time leaves a lingering area on each open
   * tile it reached (an aura: one that moves with the caster). Returns the telling, or null.
   */
  linger(sp: SpellData, power: number, tiles: [number, number][], at: [number, number]): string | null {
    if (!lingers(sp)) return null;
    const props = this.mc.castProps, z = zoneOf(props);
    if (!z) return null;
    const g = this.g, lasts = this.mc.lasts(sp);
    // A fire made on one place (Stage M11) is never made under the caster.
    const one = ['target', 'touch'].includes(emit(sp.emit)?.kind ?? '');
    if (one && at[0] === g.px && at[1] === g.py) return null;
    const until = g.time + Math.min(ZONE_MAX_S, lasts < 0 ? 600 : Math.max(30, lasts));
    // An aura: the caster bears it, and it strikes those beside them each turn.
    if (sp.emit === 'aura') {
      this.mc.state({ kind: 'aura', until: lasts < 0 ? -1 : until, power, spell: sp.name, props });
      return `It clings about you: ${z.says.replace(/^leaves /, '')}, striking those beside you.`;
    }
    let n = 0;
    for (const [x, y] of tiles.length ? tiles : [at]) if (this.mc.place(x, y, z.obj, until, { under: true, zone: { id: z.id, power, props } })) n++;
    if (!n) return null;
    this.g.refresh();
    return `${cap(z.says)}.`;
  }

  /** Those grown or shrunk by magic (Stage M13), by "p:" a person's id, "b:" a beast's: the scale, and until when (not saved: short). */
  private sized = new Map<string, { k: number; until: number }>();

  /** Grows or shrinks a person or beast for a time. */
  resize(s: Struck, k: number, until: number): void {
    if (s.kind !== 'self') this.sized.set(reelKey(s), { k, until });
  }

  /** How a person or beast is scaled now (1: as they are). */
  sizeOf(kind: 'person' | 'beast', id: string): number {
    const r = this.sized.get(`${kind === 'person' ? 'p' : 'b'}:${id}`);
    return r && r.until > this.g.time ? r.k : 1;
  }

  /** Whether one wears or holds metal (Stage M13: Searing Metal; the Storm's armour too). */
  wearsMetal(s: Struck): boolean {
    if (s.kind === 'beast') return false;
    const inv = s.kind === 'self' ? this.s.player?.get(Inventory) : s.r.actor.get(Inventory);
    const blade = (inv?.d.items ?? []).some((i) => (i.loc?.at === 'hand' || i.loc?.at === 'worn' || i.loc?.at === 'belt') && METAL_ARMS.test(i.def));
    return this.metal(s) || blade;
  }

  /** Whether a tile lies in a silence laid by magic (Stage M13). */
  hushedAt(x: number, y: number): boolean {
    const g = this.g;
    return this.mc.made.some((m) => m.zone?.id === 'hush' && m.x === x && m.y === y && m.z === g.z);
  }

  /** Lays a lingering area of a kind on tiles (Stage M12: slick ice, a fog made at once). Returns how many. */
  lay(id: string, tiles: [number, number][], power: number, seconds: number): number {
    let n = 0;
    for (const [x, y] of tiles) n += this.zoneAbout(id, x, y, power, seconds, 0);
    return n;
  }

  /** Lays a lingering area of a kind about a tile (a deed's: brambles, darkness, miasma, a warp). Returns how many tiles. */
  private zoneAbout(id: string, x: number, y: number, power: number, seconds: number, r = 1): number {
    const z = ZONES.find((k) => k.id === id) ?? ZONES[ZONES.length - 1];
    const until = this.g.time + Math.min(ZONE_MAX_S, Math.max(30, seconds));
    let n = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx === 0 && dy === 0 && x === this.g.px && y === this.g.py && id !== 'dark' && id !== 'fog') continue;
      if (this.mc.place(x + dx, y + dy, z.obj, until, { under: true, zone: { id: z.id, power, props: this.mc.castProps } })) n++;
    }
    this.g.refresh();
    return n;
  }

  /** As time passes: lingering wounds eat on, lingering areas strike those in them, auras those beside. */
  tick(now: number): void {
    const g = this.g;
    this.restore();
    for (const l of [...this.lingering]) {
      if (now < l.next) continue;
      const h = this.healthOf(l.s);
      if (!h || h.dead || (l.s.kind === 'beast' && l.s.a.health?.dead)) {
        this.lingering = this.lingering.filter((x) => x !== l);
        continue;
      }
      h.hurt({ kind: l.wound, sev: l.sev * this.wardShare(l.s, l.props), cause: l.cause, now });
      if (l.s.kind === 'self' && l.cause === 'burning') this.s.say('You burn.');
      this.mc.aftermath(l.s, l.s.kind !== 'self');
      l.left--;
      l.next = now + TICK_S;
      if (l.left <= 0) this.lingering = this.lingering.filter((x) => x !== l);
    }
    if (now - this.zoneAt < TICK_S) return;
    this.zoneAt = now;
    this.stagger(now);
    const told = new Set<string>();
    for (const m of this.mc.made) {
      if (!m.zone || m.z !== g.z) continue;
      for (const s of this.standing(m.x, m.y)) {
        const t = this.zoneOn(m.zone.id, m.zone.power, m.zone.props, s);
        if (t && s.kind === 'self') told.add(t);
      }
    }
    // A harming aura (Stage M9): those beside the caster.
    const aura = this.s.player?.get(Magic)?.active(now).filter((x) => x.kind === 'aura') ?? [];
    for (const a of aura) {
      const z = zoneOf(a.props ?? []);
      if (!z) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        for (const s of this.standing(g.px + dx, g.py + dy)) this.zoneOn(z.id, a.power, a.props ?? [], s);
      }
    }
    if (told.size) this.s.say([...told].join(' '));
  }

  /** The creatures on a tile (the wanderer, a person, a beast). */
  private standing(x: number, y: number): Struck[] {
    const g = this.g, out: Struck[] = [];
    if (x === g.px && y === g.py && !this.mc.levitating()) out.push({ kind: 'self' });
    const r = this.s.people.at(x, y, g.z);
    if (r) out.push({ kind: 'person', r });
    const a = g.z === this.s.fauna.lv ? this.s.fauna.at(x, y) : null;
    if (a && !a.health?.dead && !a.servant) out.push({ kind: 'beast', a });
    return out;
  }

  /** A lingering area's work on one in it, at half the spell's power; the telling for the wanderer. */
  private zoneOn(id: string, power: number, props: string[], s: Struck): string | null {
    const z = ZONES.find((k) => k.id === id);
    if (!z) return null;
    const half = Math.max(1, Math.round(power / 2)), h = this.healthOf(s);
    if (!h || h.dead) return null;
    // A silence (Stage M13): those in it make no sound, and cast no spoken spell.
    if (z.id === 'hush') {
      if (s.kind === 'person') s.r.hushed = Math.max(s.r.hushed ?? 0, this.g.time + 4);
      return null;
    }
    const share = this.wardShare(s, props);
    let hurt = false;
    if (z.wound && share > 0) {
      const undead = s.kind === 'beast' && s.a.s.monster?.kind === 'undead';
      hurt = h.hurt({ kind: z.wound.kind, sev: harmSev(half) * z.wound.share * share, cause: z.wound.cause, now: this.g.time }).length > 0;
      this.mc.aftermath(s, s.kind !== 'self');
      void undead;
    }
    if (z.id === 'radiance' && s.kind === 'beast' && s.a.s.monster?.kind === 'undead') {
      h.hurt({ kind: 'burn', sev: harmSev(half) * 0.5, cause: 'searing light', now: this.g.time });
      this.mc.aftermath(s, true);
    }
    const riders = z.id === 'haze' ? HAZE_RIDERS[props.find((p) => HAZE_RIDERS[p]) ?? ''] ?? [] : z.riders;
    let fell: string | null = null;
    for (const r of riders) if (s.kind !== 'self' || ['slow', 'expose', 'hold', 'stun', 'blind', 'trip'].includes(r.do)) {
      const t = this.ride(r, s, half, props);
      if (r.do === 'trip' && t) fell = t;
    }
    if (s.kind !== 'self') return null;
    if (fell) return `${cap(fell)} on the ice.`;
    return hurt ? `${cap(z.wound!.cause)} ${z.wound!.cause.startsWith('acid') ? 'burns' : 'hurts'} you.` : null;
  }

  // ---- The compounds of two with work of their own (Stage M11) ------------------------------------

  /** A compound's own work, in place of the parts' (Vertigo, Swarm); null if it has none for the spell. */
  ownWork(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number]): string | null {
    const c = ownWorkOf(sp);
    if (!c) return null;
    const g = this.g, now = g.time, others = struck.filter((s) => s.kind !== 'self'), told: string[] = [];
    if (c === 'vertigo') {
      const secs = reelSeconds(power, sp.effect === 'harm' ? 0 : this.mc.lasts(sp));
      if (struck.some((s) => s.kind === 'self')) {
        this.mc.state({ kind: 'slowed', until: now + Math.min(30, secs), power, spell: sp.name });
        told.push('your own head spins');
      }
      for (const s of others) {
        if (this.mc.resists(s, power)) {
          told.push(`${this.mc.nameOf(s)} keeps ${s.kind === 'person' ? 'their' : 'its'} feet`);
          continue;
        }
        this.reeling.set(reelKey(s), { s, until: now + secs });
        this.mc.aftermath(s, s.kind === 'person');
        told.push(`${this.mc.nameOf(s)} reels as the ground tilts`);
      }
      return told.length ? `You cast ${sp.name}: ${told.join('; ')}.` : `You cast ${sp.name}, but it strikes nothing.`;
    }
    // Fury (Stage M13): the struck set on whoever is nearest them; beasts bolt.
    if (c === 'fury') {
      for (const s of others) {
        if (this.mc.resists(s, power)) {
          told.push(`${this.mc.nameOf(s)} masters the rage`);
          continue;
        }
        if (s.kind === 'beast') {
          this.s.fauna.scare(s.a, g);
          told.push(`the ${s.a.s.name} bolts, wild-eyed`);
          continue;
        }
        const r = s.r;
        const near = [...this.s.people.all()].filter((o) => o !== r && o.present && o.z === r.z && !o.plight && chebXY(o.x, o.y, r.x, r.y) <= 8).sort((a, b) => chebXY(a.x, a.y, r.x, r.y) - chebXY(b.x, b.y, r.x, r.y))[0];
        if (near) {
          this.s.strife.start(r, 'brawl', near.p.id, now);
          this.s.strife.start(near, 'defend', r.p.id, now);
          told.push(`${this.mc.nameOf(s)} turns on ${callName(near, this.s.people.opinions)} in a red rage`);
        } else {
          this.s.strife.start(r, 'brawl', 'player', now);
          told.push(`${this.mc.nameOf(s)} flies at you in a red rage`);
        }
      }
      return told.length ? `You cast ${sp.name}: ${told.join('; ')}.` : `You cast ${sp.name}, but there is no one there to madden.`;
    }
    // Rapture (Stage M13): rapt, seeing nothing else; not taken for an attack.
    if (c === 'rapture') {
      const lasts = this.mc.lasts(sp), until = now + Math.min(600, Math.max(30, lasts < 0 ? 600 : lasts));
      for (const s of others) {
        if (this.mc.resists(s, power)) {
          told.push(`${this.mc.nameOf(s)} shakes off the spell`);
          continue;
        }
        if (s.kind === 'beast') {
          s.a.spell = { kind: 'calmed', until };
          s.a.fight = null;
        } else {
          s.r.spellbound = { kind: 'held', until };
          s.r.fight = null;
        }
        told.push(`${this.mc.nameOf(s)} stands rapt`);
      }
      return told.length ? `You cast ${sp.name}: ${told.join('; ')}.` : `You cast ${sp.name}, but there is no one there to hear it.`;
    }
    // Venom (Stage M12): a burn, and a blood poison.
    if (c === 'venom') {
      for (const s of struck) {
        const h = this.healthOf(s);
        if (!h || h.dead) continue;
        const share = this.wardShare(s, this.mc.castProps);
        h.hurt({ kind: 'burn', sev: harmSev(power) * 0.3 * share, cause: 'venom', now });
        const took = h.poison('blood', VENOM_DOSE * power * share) > 0;
        this.mc.aftermath(s, s.kind !== 'self');
        told.push(`${this.mc.nameOf(s)} ${s.kind === 'self' ? 'are' : 'is'} splashed with venom${took ? ', and it gets into the blood' : ''}`);
      }
      return told.length ? `You cast ${sp.name}: ${told.join('; ')}.` : `You cast ${sp.name}, but it strikes nothing.`;
    }
    // Thorns (Stage M12): stabbing thorns, and brambles where the struck stand; made, a thicket.
    if (c === 'thorns') {
      const lasts = this.mc.lasts(sp), secs = lasts > 0 ? lasts : 30 + power * 15;
      if (sp.effect === 'create') {
        const where = (tiles.length ? tiles : [at]).filter(([x, y]) => x !== g.px || y !== g.py);
        const n = this.lay('brambles', where, power, secs);
        return n ? `You cast ${sp.name}: a thicket of thorns springs up.` : `You cast ${sp.name}, but there is no ground for the thorns.`;
      }
      for (const s of struck) {
        const h = this.healthOf(s);
        if (!h || h.dead) continue;
        h.hurt({ kind: 'stab', sev: harmSev(power) * 0.8 * this.wardShare(s, this.mc.castProps), cause: 'thorns', now });
        this.mc.aftermath(s, s.kind !== 'self');
        if (s.kind !== 'self') {
          const [x, y] = posOf(s, g.px, g.py);
          this.zoneAbout('brambles', x, y, power, secs, 0);
        }
        told.push(`thorns tear into ${this.mc.nameOf(s)}`);
      }
      return told.length ? `You cast ${sp.name}: ${told.join('; ')}, and brambles spring up about ${others.length > 1 ? 'them' : others.length ? this.mc.nameOf(others[0]) : 'you'}.` : `You cast ${sp.name}, but it strikes nothing.`;
    }
    // A Swarm: mites on those struck (the caster too, if it falls on them), and a cloud where it is sent over an area or made.
    for (const s of struck) {
      const h = this.healthOf(s);
      if (!h || h.dead) continue;
      const share = this.wardShare(s, this.mc.castProps);
      h.hurt({ kind: 'bite', sev: harmSev(power) * 0.4 * share, cause: 'stinging mites', now });
      this.ride({ do: 'dot', wound: 'bite', cause: 'stinging', ticks: 3, share: 0.12 }, s, power, this.mc.castProps);
      if (s.kind !== 'self' && !(s.kind === 'beast' && ['large', 'huge'].includes(s.a.s.size))) this.displace(s, 1);
      this.mc.aftermath(s, s.kind !== 'self');
      told.push(s.kind === 'self' ? 'the mites are on you too' : `${this.mc.nameOf(s)} is stung all over, and lurches aside`);
    }
    // Made (Create), it clings to the place for its time, even sent at one.
    if (sp.effect === 'create' && !lingers(sp)) {
      const lasts = this.mc.lasts(sp);
      const [x, y] = at;
      if (!(x === g.px && y === g.py) && this.zoneAbout('swarm', x, y, power, lasts > 0 ? lasts : 60, 0)) told.push('a cloud of mites hangs where you sent it');
    }
    void tiles;
    return told.length ? `You cast ${sp.name}: ${told.join('; ')}.` : `You cast ${sp.name}: a cloud of mites rises, and finds no one to bite.`;
  }

  /** Whether one is staggering under a Vertigo now (game/fights.ts: their blows go wide). */
  reels(kind: 'person' | 'beast', id: string): boolean {
    const r = this.reeling.get(`${kind === 'person' ? 'p' : 'b'}:${id}`);
    return !!r && r.until > this.g.time;
  }

  /** Those staggering stumble a pace astray now and then (each three seconds, one time in two). */
  private stagger(now: number): void {
    for (const [k, r] of [...this.reeling]) {
      const h = this.healthOf(r.s);
      if (r.until <= now || !h || h.dead) {
        this.reeling.delete(k);
        continue;
      }
      if (this.g.dice.random() < 0.5) this.displace(r.s, 1);
    }
  }

  // ---- The compounds of two ----------------------------------------------------------------------

  /** A compound of two's own work, after the parts' (Stage M9). Returns phrases to tell. */
  signature(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number]): string[] {
    const sig = signatureOf(sp);
    if (!sig) return [];
    const g = this.g, now = g.time, others = struck.filter((s) => s.kind !== 'self'), out: string[] = [];
    const lasts = this.mc.lasts(sp), seconds = lasts < 0 ? 600 : Math.max(60, lasts);
    const where = tiles.length ? tiles : [at];
    switch (sig.id) {
      case 'magma': {
        let n = 0;
        for (const [x, y] of sp.effect === 'harm' ? others.map((s) => posOf(s, g.px, g.py)) : where) n += this.zoneAbout('flames', x, y, power, power * 30, 0);
        if (n) out.push('molten rock spatters and burns on where it fell');
        break;
      }
      case 'storm':
        for (const s of others) {
          if (!this.metal(s)) continue;
          this.healthOf(s)?.hurt({ kind: 'burn', sev: harmSev(power) * 0.5, cause: 'lightning through metal', now });
          this.mc.aftermath(s, true);
          out.push(`the lightning finds ${this.mc.nameOf(s)}'s armour`);
        }
        for (const s of others) this.ride({ do: 'stun' }, s, power, this.mc.castProps);
        break;
      case 'blizzard': {
        let n = 0;
        for (const [x, y] of where) n += this.zoneAbout('rime', x, y, power, seconds, 0);
        for (const s of others) this.ride({ do: 'blind', s: 6 }, s, power, this.mc.castProps);
        out.push(n ? 'the ground rimes over, and the snow blinds' : 'the snow blinds');
        break;
      }
      case 'sandstorm':
        for (const s of others) {
          this.ride({ do: 'blind', s: 8 }, s, power, this.mc.castProps);
          this.ride({ do: 'expose', by: 0.2, s: 60 }, s, power, this.mc.castProps);
        }
        if (others.length) out.push('the sand blinds and scours');
        break;
      case 'illusion': {
        const n = this.phantom(at, power);
        out.push(n ? `a phantom of you draws ${n === 1 ? 'a foe' : `${n} foes`} away` : 'a phantom of you stands there, and fools no one yet');
        break;
      }
      case 'dread':
        for (const s of others) {
          if (this.mc.resists(s, power)) continue;
          if (s.kind === 'person') this.s.strife.yieldUp(s.r, g);
          else if (s.kind === 'beast') this.s.fauna.scare(s.a, g);
          out.push(s.kind === 'person' ? `${this.mc.nameOf(s)} yields in despair` : `${this.mc.nameOf(s)} flees`);
        }
        break;
      case 'rot':
        for (const s of others.slice(0, 1)) {
          const [x, y] = posOf(s, g.px, g.py);
          const next = this.beside(x, y).find((o) => !others.some((k) => same(k, o)));
          if (next) {
            this.ride({ do: 'dot', wound: 'bruise', cause: 'rot', ticks: 3, share: 0.15 }, next, power, this.mc.castProps);
            out.push(`the rot spreads to ${this.mc.nameOf(next)}`);
          }
        }
        break;
      case 'withering':
        for (const s of others) {
          const l = this.lingering.find((x) => same(x.s, s) && x.cause === 'withering');
          if (l) {
            l.left = 10;
            l.props = [];
          }
        }
        if (others.length) out.push('the withering will linger long');
        break;
      case 'steam': {
        let n = 0;
        for (const [x, y] of where) n += this.zoneAbout('steam', x, y, power, sp.effect === 'harm' ? power * 20 : seconds, sp.effect === 'harm' ? 0 : 1);
        if (n) out.push('scalding fog hangs where it struck');
        break;
      }
      case 'lightning':
        for (const s of others.slice(0, 1)) {
          const [x, y] = posOf(s, g.px, g.py);
          const next = this.near(x, y, 3).find((o) => !others.some((k) => same(k, o)));
          if (next) {
            this.healthOf(next)?.hurt({ kind: 'burn', sev: harmSev(Math.max(1, power - 1)), cause: 'lightning', now });
            this.mc.aftermath(next, true);
            out.push(`it leaps on to ${this.mc.nameOf(next)}`);
          }
        }
        break;
      case 'blight': {
        for (const s of others) if (s.kind === 'person' && !this.mc.resists(s, power)) {
          this.s.epidemics.sick.set(s.r.p.id, { id: 'flux', since: now });
          out.push(`${this.mc.nameOf(s)} sickens`);
        }
        let n = 0;
        for (const [x, y] of where) {
          const gr = GROUND_TILES[g.map.ground(x, y)]?.name ?? '';
          if (!/grass|field|crop|meadow|scrub|heath/.test(gr)) continue;
          const dry = GROUND_TILES.findIndex((t) => t.name === 'dry_earth');
          const was = g.map.setGroundAt(x, y, dry);
          if (was < 0) continue;
          this.mc.softened.push({ x, y, was, until: now + Math.max(600, seconds) });
          n++;
        }
        if (n) {
          g.refresh();
          out.push('the grass withers grey where it fell');
        }
        break;
      }
      case 'shadowstep':
        this.mc.state({ kind: 'unseen', until: now + 10 + power * 3, power, spell: sp.name });
        out.push('you come out of the shadow unseen');
        break;
    }
    return out;
  }

  /**
   * A Storm sent at one creature or a place strikes the tallest within three paces of it (Stage M10):
   * by size, a person in metal armour counting as taller, and higher ground higher still.
   */
  stormTarget(sp: SpellData, struck: Struck[], at: [number, number]): Struck[] {
    if (signatureOf(sp)?.id !== 'storm' || sp.effect !== 'harm' || emitKind(sp) !== 'target') return struck;
    const g = this.g;
    const cands = [...struck.filter((s) => s.kind !== 'self'), ...this.near(at[0], at[1], 3)];
    if (struck.length === 0 || struck.some((s) => s.kind === 'self')) {
      const r = this.s.people.at(at[0], at[1], g.z), a = g.z === this.s.fauna.lv ? this.s.fauna.at(at[0], at[1]) : null;
      if (r) cands.push({ kind: 'person', r });
      if (a && !a.servant) cands.push({ kind: 'beast', a });
    }
    const RANK: Record<string, number> = { tiny: 0, small: 1, medium: 2, large: 3, huge: 4 };
    const tall = (s: Struck) => {
      const [x, y] = posOf(s, g.px, g.py);
      const size = s.kind === 'beast' ? RANK[s.a.s.size] ?? 2 : 2;
      return size + (this.metal(s) ? 1 : 0) + (g.z === null ? g.map.elev(x, y) / 3 : 0);
    };
    const best = cands.filter((s) => s.kind !== 'self' && !(s.kind === 'beast' && s.a.health?.dead)).sort((a, b) => tall(b) - tall(a))[0];
    return best ? [best] : struck;
  }

  /** Whether a creature wears metal armour (the watch, or the wanderer in mail or plate). */
  private metal(s: Struck): boolean {
    if (s.kind === 'beast') return false;
    if (s.kind === 'person') return isWatch(s.r) || /gladiator|knight|soldier|man-at-arms/.test(s.r.p.trade);
    return (this.s.player?.get(Inventory)?.d.items ?? []).some((i) => i.loc?.at === 'worn' && /mail|coif|helm|plate|gauntlet|greave|brigandine|cuirass/.test(i.def));
  }

  /** The creatures beside a tile (not the wanderer). */
  private beside(x: number, y: number): Struck[] {
    return this.near(x, y, 1);
  }

  /** The creatures within some paces of a tile (not the wanderer), in sight. */
  private near(x: number, y: number, r: number): Struck[] {
    const g = this.g, out: Struck[] = [];
    for (const p of this.s.people.all()) if (p.z === g.z && chebXY(p.x, p.y, x, y) <= r && !(p.x === x && p.y === y) && g.isVisible(p.x, p.y)) out.push({ kind: 'person', r: p });
    if (g.z === this.s.fauna.lv) for (const a of this.s.fauna.all()) if (!a.health?.dead && !a.servant && chebXY(a.x, a.y, x, y) <= r && !(a.x === x && a.y === y) && g.isVisible(a.x, a.y)) out.push({ kind: 'beast', a });
    return out;
  }

  /** A phantom at a tile: those fighting the wanderer within ten paces leave off for it; how many. */
  private phantom(at: [number, number], power: number): number {
    const g = this.g, now = g.time;
    let n = 0;
    for (const s of this.near(g.px, g.py, 10)) {
      if (s.kind === 'beast' && s.a.fight) {
        s.a.fight = null;
        s.a.spell = { kind: 'calmed', until: now + 10 + power * 4 };
        this.s.fauna.shoved(s.a, s.a.x, s.a.y);
        n++;
      } else if (s.kind === 'person' && s.r.fight?.foe === 'player' && !this.mc.resists(s, power)) {
        s.r.fight = null;
        s.r.spellbound = { kind: 'held', until: now + 4 + power };
        n++;
      }
    }
    if (objectId('mote') !== undefined) this.mc.place(at[0], at[1], 'mote', now + 10 + power * 4);
    return n;
  }

  // ---- The cells ---------------------------------------------------------------------------------

  /**
   * What an effect does with a property where its own work had nothing (Stage M9, `CELLS`): on
   * those struck, the caster, or the place. Returns the telling, or null if the table has nothing.
   */
  fill(effect: string, sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number]): string | null {
    const props = this.mc.castProps;
    if (effect === 'unbind') return this.unbindProp(sp, power, struck, tiles, at);
    const cells = cellsOf(effect, props);
    if (!cells.length) return null;
    // The first property's cell that comes to something; if none does, what the first one says.
    let first: string | null = null;
    for (const c of cells) {
      const t = this.fillCell(c, effect, sp, power, struck, tiles, at);
      if (!/^You cast [^:]*, but /.test(t)) return t;
      first ??= t;
    }
    return first;
  }

  /** One cell's work (`fill`); the telling. */
  private fillCell(c: { prop: string; cell: Cell }, effect: string, sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number]): string {
    const props = this.mc.castProps;
    const g = this.g, others = struck.filter((s) => s.kind !== 'self');
    const self = struck.some((s) => s.kind === 'self') || (!others.length && at[0] === g.px && at[1] === g.py);
    const told: string[] = [];
    if (others.length && c.cell.other) {
      for (const s of others) for (const w of c.cell.other) {
        const t = isRider(w) ? this.ride(w, s, power, props) : this.deed(w, sp, power, s, at, tiles);
        if (t) told.push(t);
      }
      if (effect !== 'protect') for (const s of others) this.mc.aftermath(s, effect !== 'sense');
    } else if (self && c.cell.self) {
      for (const w of c.cell.self) {
        const t = isRider(w) ? this.ride(w, { kind: 'self' }, power, props) : this.deed(w, sp, power, { kind: 'self' }, at, tiles);
        if (t) told.push(t);
      }
    } else if (c.cell.place) {
      for (const w of c.cell.place) {
        const t = isRider(w) ? null : this.deed(w, sp, power, null, at, tiles);
        if (t) told.push(t);
      }
    } else if (c.cell.other) {
      return `You cast ${sp.name}, but there is no one there for it to work on.`;
    } else if (c.cell.self) {
      return `You cast ${sp.name}, but it works only on you: cast it on yourself.`;
    }
    const said = [...new Set(told)];
    return said.length ? `You cast ${sp.name}: ${said.join('; ')}.` : `You cast ${sp.name}, but there is nothing there for it to work on.`;
  }

  /** A named deed of a cell (rules/spell-effects.ts `Deed`); the phrase, or null. `on`: the creature, or null for the place. */
  private deed(d: Deed, sp: SpellData, power: number, on: Struck | null, at: [number, number], tiles: [number, number][]): string | null {
    const g = this.g, now = g.time, mc = this.mc, lasts = mc.lasts(sp);
    const until = lasts < 0 ? -1 : now + Math.max(60, lasts);
    const spell = sp.name, who = on ? mc.nameOf(on) : '';
    const [ax, ay] = on && on.kind !== 'self' ? posOf(on, g.px, g.py) : at;
    switch (d) {
      case 'warm':
        mc.state({ kind: 'warm', until, power, spell });
        return 'warmth gathers in you';
      case 'waterwalk':
        mc.state({ kind: 'levitate', until: lasts < 0 ? -1 : now + Math.min(600, Math.max(60, lasts)), power, spell });
        return 'the water will bear you up';
      case 'ice-bridge': {
        const ice = GROUND_TILES.findIndex((t) => t.name === 'ice');
        let n = 0;
        for (const [x, y] of tiles.length ? tiles : [at, [at[0] + 1, at[1]], [at[0] - 1, at[1]], [at[0], at[1] + 1], [at[0], at[1] - 1]] as [number, number][]) {
          if (!GROUND_TILES[g.map.ground(x, y)]?.water) continue;
          const was = g.map.setGroundAt(x, y, ice);
          if (was < 0) continue;
          mc.softened.push({ x, y, was, until: now + Math.max(300, lasts < 0 ? 600 : lasts) });
          n++;
        }
        if (n) g.refresh();
        return n ? `the water freezes hard (${n} pace${n > 1 ? 's' : ''} of ice to walk on)` : 'there is no water there to freeze';
      }
      case 'rime-armour':
        mc.state({ kind: 'ward', until, power: Math.max(1, Math.round(power * 0.6)), spell, wounds: ['cut', 'stab', 'bruise'] });
        return 'rime hardens over you like mail';
      case 'fog':
        return this.zoneAbout('fog', ax, ay, power, lasts < 0 ? 600 : lasts) ? 'a fog gathers there' : null;
      case 'unseen':
        mc.state({ kind: 'unseen', until, power, spell });
        return 'you fade from sight';
      case 'darkness':
        return this.zoneAbout('dark', ax, ay, power, lasts < 0 ? 600 : lasts) ? 'a darkness pools there' : null;
      case 'mote':
        return mc.place(ax, ay, 'mote', until < 0 ? now + 600 : until) ? 'a point of light gathers there' : null;
      case 'dissolve': {
        const spots: [number, number][] = on?.kind === 'self' ? [[g.px, g.py - 1], [g.px + 1, g.py], [g.px, g.py + 1], [g.px - 1, g.py]] : [[ax, ay]];
        for (const [x, y] of spots) {
          const name = OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name ?? 'none';
          const to = name === 'door_locked' ? 'door' : /^(rubble|stones|boulder|web|cobweb|spider_web|bars)$/.test(name) ? 'none' : null;
          if (!to) continue;
          g.map.setObjectAt(x, y, g.z, to === 'none' ? 0 : objectId(to)!);
          g.refresh();
          return name === 'door_locked' ? 'the acid eats the lock away, and the door stands unlocked' : `the ${name.replace(/_/g, ' ')} smokes and runs away to nothing`;
        }
        return 'there is nothing beside you for the acid to eat';
      }
      case 'forget': {
        if (!on || on.kind === 'self') return null;
        if (mc.resists(on, power)) return `${who} holds on to what they know`;
        if (on.kind === 'beast') {
          on.a.fight = null;
          on.a.spell = { kind: 'calmed', until: now + 60 + power * 20 };
          return `${who} forgets its quarrel`;
        }
        const n = this.s.people.opinions.forget(on.r.p.id, now - 3600);
        on.r.fight = null;
        return n ? `${who} forgets what you did in the last hour` : `${who} has nothing of yours to forget`;
      }
      case 'clear-mind': {
        const P = this.s.player?.get(Pools);
        if (!P) return null;
        const take = Math.min(P.d.mentDay.value, power * 6, P.d.mentBurst.max - P.d.mentBurst.value);
        P.d.mentBurst.value += take;
        P.d.mentDay.value -= take;
        return take > 0 ? 'your thoughts settle and clear' : 'your mind is clear already';
      }
      case 'mend': {
        const h = on ? this.healthOf(on) : null;
        if (!h) return null;
        const w = h.d.wounds.filter((x) => !x.ruin && x.at >= now - 60 * power).sort((a, b) => b.at - a.at)[0];
        if (!w) return `no wound on ${who} is fresh enough to undo`;
        h.d.wounds = h.d.wounds.filter((x) => x !== w);
        return `${on!.kind === 'self' ? 'your' : `${who}'s`} newest wound runs backward and is gone`;
      }
      case 'curse-turn': {
        const m = this.s.player?.get(Magic);
        const c = m?.d.curses?.[0];
        if (!c) return 'there is no curse on you to turn';
        if (!on || on.kind !== 'person') return 'cast it at another, to turn your curse onto them';
        if (mc.resists(on, power)) return `${who} throws it back`;
        m!.d.curses = m!.d.curses!.filter((x) => x !== c);
        this.s.cursing.people.set(on.r.p.id, { ...c, by: mc.casterName(), byId: 'player', at: now });
        on.r.cursed = c.type;
        this.s.justice.struckPerson(on.r);
        return `the curse on you passes to ${who}`;
      }
      case 'brambles':
        return this.zoneAbout('brambles', ax, ay, power, lasts < 0 ? 600 : lasts) ? 'brambles tear up out of the ground' : null;
      case 'dust': {
        for (const [x, y] of [[ax, ay], [g.px, g.py]] as [number, number][]) {
          const dead = g.ground.at(x, y).find((i) => i.def === 'corpse' || i.def === 'carcass');
          if (!dead) continue;
          g.ground.take(x, y, dead.uid);
          g.refresh();
          return `${itemName(dead, true)} crumbles to dust`;
        }
        if (on && on.kind === 'beast' && on.a.s.monster?.kind === 'undead') {
          this.healthOf(on)?.hurt({ kind: 'bruise', sev: harmSev(power) * 1.5, cause: 'crumbling', now });
          mc.aftermath(on, true);
          return `${who} begins to crumble`;
        }
        return 'there is no body there to crumble';
      }
      case 'feign': {
        let n = 0;
        for (const s of this.near(g.px, g.py, 12)) {
          if (s.kind === 'beast' && s.a.fight) {
            s.a.fight = null;
            s.a.spell = { kind: 'calmed', until: now + 20 * power };
            n++;
          } else if (s.kind === 'person' && s.r.fight?.foe === 'player') {
            s.r.fight = null;
            n++;
          }
        }
        mc.state({ kind: 'unseen', until: now + 10 + power * 4, power, spell });
        return n ? `you fall as if dead, and ${n === 1 ? 'your foe loses' : `${n} foes lose`} interest` : 'you fall as if dead';
      }
      case 'silence':
        mc.state({ kind: 'silence', until, power, spell });
        return 'a hush falls about you';
      case 'noise':
        return mc.noiseAt(sp, [ax, ay]).replace(/^You cast [^:]+: /, '').replace(/\.$/, '');
      case 'draw-out': {
        const m = this.s.player?.get(Magic);
        const st = m?.active(now).filter((x) => x.until > 0) ?? [];
        for (const x of st) x.until = Math.round(x.until + (x.until - now) * power * 0.1);
        return st.length ? `the spells on you are drawn out (${st.length})` : 'there are no spells on you to draw out';
      }
      case 'shorten': {
        if (!on || on.kind === 'self') return null;
        if (on.kind === 'beast' && on.a.spell && on.a.spell.until > now) on.a.spell.until = now + Math.round((on.a.spell.until - now) / 2);
        else if (on.kind === 'person' && on.r.spellbound) on.r.spellbound.until = now + Math.round((on.r.spellbound.until - now) / 2);
        else return `there is no spell on ${who} to cut short`;
        return `the spell on ${who} frays`;
      }
      case 'wash':
        return this.s.needs()?.wash(0) ? 'water runs over you and leaves you clean' : 'you are clean already';
      case 'lighten':
        mc.state({ kind: 'lighten', until, power, spell });
        return 'your burden grows light';
      case 'mark': {
        if (!on || on.kind === 'self') return null;
        this.ride({ do: 'expose', by: 0.2, s: 120 }, on, power, ['bright']);
        return `${who} glows, plain to see and open to wounds`;
      }
      case 'burn-out': {
        const t = mc.cleanse(sp, power, [{ kind: 'self' }]).replace(/^You cast [^:]+: ?/, '').replace(/\.$/, '');
        this.s.health()?.hurt({ kind: 'burn', sev: 1.5, cause: 'acid in the blood', now });
        return `it burns as it goes${t ? `: ${t}` : ''}`;
      }
      case 'ill-luck': {
        if (!on || on.kind === 'self') return null;
        if (mc.resists(on, power)) return `${who} shrugs off the ill luck`;
        this.ride({ do: 'expose', by: 0.2, s: 300 }, on, power, ['accursed']);
        this.ride({ do: 'slow', s: 60 }, on, power, ['accursed']);
        return `ill luck settles on ${who}`;
      }
      case 'deathsleep': {
        if (!on || on.kind === 'self') return null;
        if (mc.resists(on, power)) return `${who} fights off the cold`;
        const end = now + Math.max(60, lasts < 0 ? 600 : lasts);
        if (on.kind === 'beast') {
          on.a.spell = { kind: 'asleep', until: end };
          on.a.fight = null;
          on.a.state = 'sleep';
        } else {
          on.r.spellbound = { kind: 'asleep', until: end };
          on.r.fight = null;
          this.s.justice.struckPerson(on.r);
        }
        return `${who} falls into a cold sleep, as still as the dead`;
      }
      case 'haste':
        mc.state({ kind: 'haste', until: sp.effect === 'create' ? now + 20 + power * 6 : until, power, spell });
        return 'the world slows about you';
      case 'hush-magic': {
        if (!on || on.kind !== 'person') return on?.kind === 'beast' ? `${who} has no magic to hush` : null;
        if (mc.resists(on, power)) return `${who}'s magic holds`;
        on.r.hushed = now + Math.max(60, lasts < 0 ? 600 : lasts);
        return `${who}'s magic falls silent`;
      }
      case 'spirit-sight': {
        mc.state({ kind: 'darksight', until, power, spell });
        // And the unseen seen (Stage M14: See the Unseen).
        mc.state({ kind: 'spiritsight', until, power, spell });
        const n = this.s.placed.reveal(4 + power * 2);
        return `your eyes open to spirits and the dark${n ? `, and ${n} spell${n > 1 ? 's' : ''} set about show themselves` : ''}`;
      }
      case 'phantom': {
        const n = this.phantom([ax, ay], power);
        return n ? `a phantom of you draws ${n === 1 ? 'a foe' : `${n} foes`} away` : 'a phantom of you stands there';
      }
      case 'force-wall': {
        const dx = Math.sign(ax - g.px), dy = Math.sign(ay - g.py);
        const [px, py] = dx && dy ? [dx, -dy] : [dy === 0 ? 0 : 1, dx === 0 ? 0 : 1];
        const line: [number, number][] = tiles.length > 1 ? tiles : [-1, 0, 1].map((i) => [ax + px * i, ay + py * i] as [number, number]);
        const n = line.filter(([x, y]) => !(x === g.px && y === g.py) && mc.place(x, y, 'force_wall', until < 0 ? now + 600 : until)).length;
        if (n) g.refresh();
        return n ? `the air hardens into an unseen wall ${n} pace${n > 1 ? 's' : ''} long` : 'there is no room there for a wall';
      }
      case 'miasma':
        return this.zoneAbout('miasma', ax, ay, power, lasts < 0 ? 600 : lasts) ? 'a grave-smelling miasma rises there' : null;
      case 'warp':
        return this.zoneAbout('haze', ax, ay, power, lasts < 0 ? 600 : lasts, ax === g.px && ay === g.py ? 1 : 0) ? 'the air there twists: whoever walks in will be set down elsewhere' : null;
      case 'wisp': {
        mc.place(ax, ay, 'mote', now + 120 + power * 30);
        const n = this.s.hidden.reveal(2 + Math.floor(power / 2));
        return `a wisp drifts out${n ? ', and what was hidden near shows itself' : ', and finds nothing hidden near'}`;
      }
      case 'find-water': {
        const r = 20 + power * 4;
        let best: [number, number, number] | null = null;
        for (let y = g.py - r; y <= g.py + r; y++) for (let x = g.px - r; x <= g.px + r; x++) {
          if (!g.map.loaded(x, y)) continue;
          const wet = GROUND_TILES[g.map.ground(x, y)]?.water || /^(well|fountain|trough)$/.test(OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name ?? '');
          const d = Math.hypot(x - g.px, y - g.py);
          if (wet && (!best || d < best[2])) best = [x, y, d];
        }
        return best ? `water lies ${Math.round(best[2] * 1.5)} m ${dirWord(best[0] - g.px, best[1] - g.py)}` : 'no water lies within reach';
      }
      case 'weigh': {
        if (on?.kind === 'person') {
          const coin = on.r.actor.get(Inventory)?.money() ?? 0;
          return `${who}'s purse weighs ${coin > 2000 ? 'heavy with silver' : coin > 300 ? 'a good handful' : coin > 0 ? 'a few coins' : 'nothing at all'}`;
        }
        const n = this.s.hidden.reveal(2 + Math.floor(power / 2));
        return n ? 'you feel the weight of what is hidden, and find it' : 'you feel the weight of nothing hidden near';
      }
      case 'find-foul': {
        const bad = (this.s.player?.get(Inventory)?.d.items ?? []).filter((i) => i.foul || ['spoiling', 'rotten'].includes(spoilStage(i.def, i.aged)));
        return bad.length ? `foul or poisoned: ${[...new Set(bad.map((i) => itemName(i)))].slice(0, 5).join(', ')}` : 'nothing you carry is foul or poisoned';
      }
      case 'find-curses': {
        const mine = this.s.cursing.onWanderer().length;
        const land = this.s.curses.noForage?.(g.px, g.py) ? 1 : 0;
        const folk = this.near(g.px, g.py, 12).filter((s) => s.kind === 'person' && this.s.cursing.people.has(s.r.p.id)).length;
        const bits = [mine ? `${mine} on you or your things` : '', land ? 'one on this land' : '', folk ? `${folk} on those about` : ''].filter(Boolean);
        return bits.length ? `curses: ${bits.join('; ')}` : 'no curse lies near';
      }
      case 'hear-far': {
        const r = 2 * (10 + power * 4);
        let beasts = 0, folk = 0;
        for (const a of this.s.fauna.all()) if (!a.health?.dead && chebXY(a.x, a.y, g.px, g.py) <= r) beasts++;
        for (const p of this.s.people.all()) if (p.z === g.z && chebXY(p.x, p.y, g.px, g.py) <= r) folk++;
        return beasts || folk ? `you hear ${folk ? `${folk} ${folk > 1 ? 'people' : 'person'}` : ''}${folk && beasts ? ' and ' : ''}${beasts ? `${beasts} beast${beasts > 1 ? 's' : ''}` : ''} within ${Math.round(r * 1.5)} m` : `you hear nothing alive within ${Math.round(r * 1.5)} m`;
      }
      case 'read-hostile': {
        const foes = [...this.s.people.all()].filter((p) => p.z === g.z && chebXY(p.x, p.y, g.px, g.py) <= 20 && (p.fight?.foe === 'player' || this.s.people.opinions.of(p.p.id, now) <= -12));
        return foes.length ? `ill will toward you: ${foes.slice(0, 5).map((p) => callName(p, this.s.people.opinions)).join(', ')}` : 'no one about means you harm';
      }
      case 'refresh-body': {
        const P = this.s.player?.get(Pools);
        if (!P) return null;
        P.d.physBurst.value = Math.min(P.d.physBurst.max, P.d.physBurst.value + power * 8);
        return 'strength flows back into your limbs';
      }
      case 'ring-of-fire': {
        if (!on || on.kind === 'self') return null;
        this.ride({ do: 'hold', s: 12 }, on, power, ['hot']);
        this.zoneAbout('flames', ax, ay, power, power * 20, 1);
        return `a ring of fire pens ${who} in`;
      }
      case 'turn-undead': {
        if (!on || on.kind !== 'beast' || on.a.s.monster?.kind !== 'undead') return null;
        this.healthOf(on)?.hurt({ kind: 'burn', sev: harmSev(power) * 1.2, cause: 'laid to rest', now });
        on.a.spell = { kind: 'held', until: now + riderSeconds(20, power) };
        mc.aftermath(on, true);
        return `${who} is held, and burns with the spirit's fire`;
      }
      case 'spell-ward': {
        const against = [...new Set(this.mc.castProps.flatMap((p) => PROTECTS[p] ?? []))];
        if (!against.length) return null;
        const st = { kind: 'spellward' as const, until, power, spell, props: against };
        if (!on || on.kind === 'self') mc.state(st);
        else if (on.kind === 'person') (on.r.actor.get(Magic) ?? on.r.actor.add(new Magic(Magic.empty()))).add(st);
        else return `${who} takes no ward of that kind`;
        return `a ward against ${against.includes('*') ? 'all spells' : wardWords(against)} settles on ${on && on.kind !== 'self' ? who : 'you'}`;
      }
      case 'kindle':
        return mc.kindle(ax, ay) ? 'the laid fire catches' : this.zoneAbout('flames', ax, ay, power, power * 20, 0) ? 'flames spring up there' : null;
      case 'douse':
        return mc.douse(ax, ay) ? 'the fire there is drowned' : 'water spills over the ground';
    }
  }

  // ---- Unbind of a property ----------------------------------------------------------------------

  /**
   * Unbind of a property (Stage M9): what that property made and laid is undone: things made, lingering
   * areas and wounds, the states on the caster, and the spells on those struck that are of its kind.
   */
  unbindProp(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number]): string | null {
    const g = this.g, now = g.time, mc = this.mc, props = mc.castProps, told: string[] = [];
    const of = (p?: string[]) => !!p?.some((x) => props.includes(x));
    const reach = new Set((tiles.length ? tiles : [at]).map(([x, y]) => `${x},${y}`));
    const near = (x: number, y: number) => reach.has(`${x},${y}`) || chebXY(x, y, at[0], at[1]) <= 1 + Math.floor(power / 4);
    // Things made and lingering areas of the property, there.
    let made = 0;
    for (const m of [...mc.made]) if (m.z === g.z && near(m.x, m.y) && (of(m.props) || this.madeOfOld(m))) {
      mc.unmake(m);
      made++;
    }
    if (made) told.push(`${made} thing${made > 1 ? 's' : ''} made by such magic come${made > 1 ? '' : 's'} undone`);
    // Ground set back (ice, mud, withered grass).
    if (props.some((p) => ['cold', 'solid', 'living', 'dead'].includes(p))) {
      const back = mc.softened.filter((x) => near(x.x, x.y));
      for (const x of back) g.map.setGroundAt(x.x, x.y, x.was);
      if (back.length) {
        mc.softened = mc.softened.filter((x) => !back.includes(x));
        told.push('the ground comes back as it was');
      }
    }
    // Fires put out.
    if (props.includes('hot') && mc.douse(at[0], at[1])) told.push('the fire goes out');
    // Lingering wounds of the kind, on those struck.
    const n0 = this.lingering.length;
    this.lingering = this.lingering.filter((l) => !(struck.some((s) => same(s, l.s)) && (of(l.props) || (props.includes('hot') && l.cause === 'burning'))));
    if (this.lingering.length < n0) told.push(`what burned or ate at ${struck.every((s) => s.kind === 'self') ? 'you' : 'them'} stops`);
    // States on the caster of the property.
    if (struck.some((s) => s.kind === 'self')) {
      const m = this.s.player?.get(Magic);
      const ending = m?.d.states.filter((s) => of(s.props)) ?? [];
      if (m && ending.length) {
        m.d.states = m.d.states.filter((s) => !ending.includes(s));
        this.s.player?.changed();
        told.push(`${ending.map((s) => s.spell).join(', ')} ${ending.length > 1 ? 'end' : 'ends'}`);
      }
    }
    // Spells of the kind on beasts and people struck.
    const KINDS: Record<string, string[]> = { cold: ['held', 'slowed'], forceful: ['held'], temporal: ['slowed', 'held'], mental: ['asleep', 'calmed'], dark: ['calmed'], spatial: ['held'], dead: ['asleep'] };
    const kinds = new Set(props.flatMap((p) => KINDS[p] ?? []));
    for (const s of struck) {
      if (s.kind === 'beast' && s.a.spell && kinds.has(s.a.spell.kind)) {
        s.a.spell = undefined;
        told.push(`${mc.nameOf(s)} is freed`);
      } else if (s.kind === 'person' && s.r.spellbound && kinds.has(s.r.spellbound.kind)) {
        s.r.spellbound = undefined;
        told.push(`${mc.nameOf(s)} is freed`);
      }
      // The dead laid to rest.
      if (props.includes('dead') && s.kind === 'beast' && s.a.s.monster?.kind === 'undead') {
        this.healthOf(s)?.hurt({ kind: 'bruise', sev: harmSev(power) * 1.5, cause: 'laid to rest', now });
        mc.aftermath(s, true);
        told.push(`${mc.nameOf(s)} shudders as the spell that holds it together loosens`);
      }
      // The mind's fears quieted.
      if (props.includes('mental') && s.kind === 'person' && s.r.plight === 'fleeing') {
        s.r.plight = undefined;
        told.push(`${mc.nameOf(s)} stops running`);
      }
    }
    const said = [...new Set(told)];
    return said.length ? `You cast ${sp.name}: ${said.join('; ')}.` : `You cast ${sp.name}, but there is no magic of that kind there to undo.`;
  }

  /** A thing made before Stage M9 (no properties kept): known by what it is. */
  private madeOfOld(m: Made): boolean {
    if (m.props) return false;
    const name = OBJECT_TILES[m.obj]?.name ?? '';
    const props = this.mc.castProps;
    return (name === 'ice_wall' && props.includes('cold')) || (name === 'earth_wall' && props.includes('solid')) || (name === 'mote' && props.includes('bright'));
  }

  // ---- Saving (Stage M10) ------------------------------------------------------------------------

  /** What was saved for people not here yet: put back on them when they come (by id). */
  private pending: SpellEffectsSave['people'] = {};
  private pendingWounds: NonNullable<SpellEffectsSave['lingering']> = [];
  private pendingExposed: { by: number; until: number }[] | null = null;

  /** Puts back what was saved on those now here. */
  private restore(): void {
    const now = this.g.time;
    if (this.pendingExposed) {
      const h = this.s.health();
      if (h) {
        h.exposed = this.pendingExposed.filter((x) => x.until > now);
        this.pendingExposed = null;
      }
    }
    if (!Object.keys(this.pending ?? {}).length && !this.pendingWounds.length) return;
    for (const r of this.s.people.all()) {
      const p = this.pending?.[r.p.id];
      if (p) {
        if (p.spellbound && p.spellbound.until > now) r.spellbound = { ...p.spellbound };
        if ((p.hushed ?? 0) > now) r.hushed = p.hushed;
        if (p.states?.length) {
          const m = r.actor.get(Magic) ?? r.actor.add(new Magic(Magic.empty()));
          for (const st of p.states) if (st.until < 0 || st.until > now) m.add(st);
        }
        if (p.exposed?.length) healthOf(r, now).exposed = p.exposed.filter((x) => x.until > now);
        delete this.pending![r.p.id];
      }
      for (const w of this.pendingWounds.filter((x) => x.who === `p:${r.p.id}`)) {
        this.lingering.push({ s: { kind: 'person', r }, wound: w.wound, cause: w.cause, sev: w.sev, left: w.left, next: w.next, props: w.props });
        this.pendingWounds = this.pendingWounds.filter((x) => x !== w);
      }
    }
  }

  export(): SpellEffectsSave {
    const now = this.g.time, people: NonNullable<SpellEffectsSave['people']> = { ...(this.pending ?? {}) };
    for (const r of this.s.people.all()) {
      const sb = r.spellbound && r.spellbound.until > now ? { ...r.spellbound } : undefined;
      const hushed = (r.hushed ?? 0) > now ? r.hushed : undefined;
      const states = r.actor.get(Magic)?.active(now).map((x) => ({ ...x })) ?? [];
      const exposed = healthOf(r, now).exposed?.filter((x) => x.until > now);
      if (sb || hushed || states.length || exposed?.length) people[r.p.id] = { ...(sb ? { spellbound: sb } : {}), ...(hushed ? { hushed } : {}), ...(states.length ? { states } : {}), ...(exposed?.length ? { exposed } : {}) };
    }
    const lingering = [
      ...this.lingering.filter((l) => l.s.kind !== 'beast').map((l) => ({ who: l.s.kind === 'self' ? 'self' : `p:${(l.s as { r: { p: { id: string } } }).r.p.id}`, wound: l.wound, cause: l.cause, sev: l.sev, left: l.left, next: l.next, props: l.props })),
      ...this.pendingWounds,
    ];
    const exposed = this.s.health()?.exposed?.filter((x) => x.until > now);
    return { ...(Object.keys(people).length ? { people } : {}), ...(lingering.length ? { lingering } : {}), ...(exposed?.length ? { exposed } : {}) };
  }

  import(d: SpellEffectsSave | undefined): void {
    this.lingering = [];
    this.pending = { ...(d?.people ?? {}) };
    this.pendingWounds = (d?.lingering ?? []).filter((w) => w.who !== 'self');
    for (const w of d?.lingering ?? []) if (w.who === 'self') this.lingering.push({ s: { kind: 'self' }, wound: w.wound, cause: w.cause, sev: w.sev, left: w.left, next: w.next, props: w.props });
    this.pendingExposed = d?.exposed ?? null;
  }

  /** Forgets the lingering wounds (the local map left). */
  clear(): void {
    this.lingering = [];
    this.reeling.clear();
    this.sized.clear();
  }
}

/** What is saved of the short spells (Stage M10): on people (by id), the lingering wounds (on the wanderer and people), the wanderer's exposure. */
export interface SpellEffectsSave {
  people?: Record<string, { spellbound?: Resident['spellbound']; hushed?: number; states?: SpellState[]; exposed?: { by: number; until: number }[] }>;
  lingering?: { who: string; wound: 'burn' | 'bruise' | 'frostbite' | 'bite'; cause: string; sev: number; left: number; next: number; props: string[] }[];
  exposed?: { by: number; until: number }[];
}

/** Whether two struck are the same creature. */
function same(a: Struck, b: Struck): boolean {
  if (a.kind === 'self' || b.kind === 'self') return a.kind === b.kind;
  if (a.kind === 'beast' && b.kind === 'beast') return a.a === b.a;
  if (a.kind === 'person' && b.kind === 'person') return a.r === b.r;
  return false;
}

/** A way, in words (north, south-east). */
function dirWord(dx: number, dy: number): string {
  const ns = dy < -Math.abs(dx) / 2 ? 'north' : dy > Math.abs(dx) / 2 ? 'south' : '';
  const ew = dx > Math.abs(dy) / 2 ? 'east' : dx < -Math.abs(dy) / 2 ? 'west' : '';
  return `${ns}${ns && ew ? '-' : ''}${ew}` || 'here';
}

/** What a spell ward is against, in words. */
function wardWords(props: string[]): string {
  const W: Record<string, string> = { hot: 'fire', bright: 'light', dark: 'the dark', temporal: 'slowing', accursed: 'curses', dead: 'withering and rot', sonic: 'sound', spatial: 'being displaced' };
  return [...new Set(props.map((p) => W[p] ?? p))].join(' and ');
}

/** For tests: the kinds of a wound, kept here so the import is used where the types need it. */
export type { WoundKind, Work, Traits };
