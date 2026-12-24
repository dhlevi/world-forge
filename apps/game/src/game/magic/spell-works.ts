/**
 * Each spell effect's own work (docs/design/magic.md): what Harm, Create, Shape, Protect, Sense,
 * Alter, Bind, Unbind, Heal and Cleanse do to those struck and the tiles reached, before the
 * properties' additions (game/magic/spell-effects.ts). Split from the casting (game/magic/magic.ts,
 * `Spellcasting`), which reaches, pays and calls `work` (architecture review, 18 December 2026).
 */
import { GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { Magic, Pools, type SpellData } from '../../actors/components/index';
import { type WoundKind } from '../../actors/health';
import { Illness } from '../../actors/illness';
import { defOf, itemName } from '../../actors/items/item';
import { compoundOf } from '../../rules/magic';
import { lingers } from '../../rules/spell-effects';
import { spoilStage } from '../../actors/items/spoil';
import { callName } from '../../world/folk-fight';
import { spellbound } from '../../world/population';
import { opinionWords } from '../../world/opinions';
import { chebXY } from '../../util';
import { FieldWork } from '../field/fieldwork';
import { Cursing } from './cursing';
import type { Spellcasting, Struck } from './magic';
import type { PlaySession } from '../session';

/** Short Step (Stage M13): so many paces, and one more a point of power. */
export const MISTY_PACES = 3;

/** Jump (Stage M12): so many paces, and one more for each two points of power. */
export const JUMP_PACES = 2;

/** Where a struck creature stands. */
export function posOf(s: Struck, px: number, py: number): [number, number] {
  return s.kind === 'self' ? [px, py] : s.kind === 'beast' ? [s.a.x, s.a.y] : [s.r.x, s.r.y];
}

export class SpellWorks extends FieldWork {
  constructor(s: PlaySession, private readonly mc: Spellcasting) {
    super(s);
  }

  /** An effect's own work (the branches below), before Stage M9's additions. */
  work(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number], props: Set<string>): string {
    switch (sp.effect) {
      case 'harm': return this.harm(sp, power, struck, props);
      case 'create': return this.create(sp, power, struck, tiles, at, props);
      case 'shape': return this.shape(sp, power, struck, at, props);
      case 'protect': return this.protect(sp, power, struck, props);
      case 'sense': return this.sense(sp, power, struck, at, props);
      case 'alter': return this.alter(sp, power, struck, at, props, tiles);
      case 'bind': return sp.curse && props.has('accursed') ? this.s.cursing.lay(sp, power, struck, at) : this.bind(sp, power, struck, props);
      case 'unbind': return this.unbind(sp, power, struck, tiles, props);
    }
    return `You cast ${sp.name}.`;
  }

  harm(sp: SpellData, power: number, struck: Struck[], props: Set<string>): string {
    const g = this.g;
    if (!struck.length) return `You cast ${sp.name}, but it strikes nothing.`;
    const told: string[] = [];
    for (const s of struck) {
      // The mind: fear and anguish, not wounds.
      if (props.has('mental') && props.size <= 2) {
        if (s.kind === 'self') {
          const P = this.s.player?.get(Pools);
          if (P) P.d.mentBurst.value = Math.max(0, P.d.mentBurst.value - power * 6);
          told.push('your thoughts reel');
        } else if (this.mc.resists(s, power)) told.push(`${this.mc.nameOf(s)} shrugs it off`);
        else {
          if (s.kind === 'beast') this.s.fauna.scare(s.a, g);
          else this.s.strife.flee(s.r, g);
          told.push(`${this.mc.nameOf(s)} reels and flees`);
          this.mc.aftermath(s, s.kind === 'person');
        }
        continue;
      }
      const h = this.mc.healthOf(s);
      if (!h) continue;
      // A ward against spells of these properties (Stage M9, Protect of a property).
      const share = this.mc.fx.wardShare(s, [...props]);
      let wounds = this.mc.woundsFor(props, power, s).map((w) => ({ ...w, sev: w.sev * share }));
      if (s.kind === 'beast' && s.a.s.monster) {
        const m = s.a.s.monster;
        const bane = props.has('hot') && m.weak.includes('fire');
        wounds = wounds.map((w) => ({ ...w, sev: w.sev * (bane ? 2 : m.warded ? 0.5 : 1) }));
        if (bane) s.a.baned = g.time;
      }
      if (!wounds.length) {
        told.push(`${this.mc.nameOf(s)} seems untouched`);
        continue;
      }
      const made = wounds.flatMap((w) => h.hurt({ kind: w.kind, sev: w.sev, cause: w.cause, now: g.time }));
      const [x, y] = posOf(s, g.px, g.py);
      if (made.length && s.kind !== 'self') g.effect({ kind: 'flash', x, y, color: 0xc0a0ff });
      told.push(made.length ? `${this.mc.nameOf(s)} ${s.kind === 'self' ? 'are' : 'is'} struck (${h.partOf(made[0].part)?.name ?? 'body'}: ${wounds[0].cause})` : `${this.mc.nameOf(s)} is unharmed`);
      this.mc.aftermath(s, true);
    }
    // Each property's rider (Stage M9; rules/spell-effects.ts).
    const riders = props.has('mental') && props.size <= 2 ? [] : this.mc.fx.harmRiders(sp, power, struck);
    return `You cast ${sp.name}: ${[...told, ...riders].join('; ')}.`;
  }

  create(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], at: [number, number], props: Set<string>): string {
    const g = this.g, now = g.time, lasts = this.mc.lasts(sp);
    const until = lasts < 0 ? now + 600 : now + lasts;
    const self = struck.some((s) => s.kind === 'self') || at[0] === g.px && at[1] === g.py;
    if (props.has('living')) return this.heal(sp, power, struck.length ? struck : [{ kind: 'self' }]);
    // An Illusion made (Stage M12): an image, its phantom (the compound's own work), not a light.
    if (compoundOf(sp)?.id === 'illusion') return `You cast ${sp.name}: an image of your making takes shape.`;
    if (props.has('bright')) {
      // About the caster, unless it was sent over an area (a burst or a ball of light: motes on its tiles).
      if (self && tiles.length <= 1) {
        this.mc.state({ kind: 'light', until: lasts < 0 ? -1 : until, power, spell: sp.name });
        return `You cast ${sp.name}: a soft light gathers about you.`;
      }
      // Held (Stage M11: Wisp Lights), they keep their places about the caster as they go, until let go.
      const held = lasts < 0;
      if (held) this.mc.state({ kind: 'lights', until: -1, power, spell: sp.name });
      const n = (tiles.length ? tiles : [at]).filter(([x, y]) => {
        if (!this.mc.place(x, y, 'mote', held ? now + 86400 : until)) return false;
        if (held) this.mc.made[this.mc.made.length - 1].dance = true;
        return true;
      }).length;
      return n ? `You cast ${sp.name}: ${n > 1 ? `${n} points of light hang` : 'a point of light hangs'} where you sent ${n > 1 ? 'them' : 'it'}${held ? ', and will keep their places about you as you go while you hold the spell' : ''}.` : `You cast ${sp.name}, but the light finds nowhere to rest.`;
    }
    // Frozen water made over an area that is not a wall (Stage M12: Grease): slick ice on the ground, not walls.
    if (props.has('solid') && props.has('cold') && !props.has('hot') && tiles.length > 1 && sp.emit !== 'wall') {
      if (!lingers(sp)) this.mc.fx.lay('rime', tiles, power, Math.max(60, lasts));
      return `You cast ${sp.name}: slick ice spreads over the ground.`;
    }
    if (props.has('solid') && !props.has('hot') && !props.has('airy')) {
      const obj = props.has('cold') ? 'ice_wall' : 'earth_wall';
      const n = (tiles.length ? tiles : [at]).filter(([x, y]) => this.mc.place(x, y, obj, until)).length;
      return n ? `You cast ${sp.name}: ${obj === 'ice_wall' ? 'ice' : 'earth and stone'} heave${obj === 'ice_wall' ? 's' : ''} up in a wall ${n} paces long.` : `You cast ${sp.name}, but there is no room for it there.`;
    }
    // Mist (Stage M12: Raise Fog): a fog, not a gust.
    if (props.has('liquid') && props.has('airy') && !props.has('hot') && !props.has('forceful')) {
      if (!lingers(sp)) this.mc.fx.lay('fog', tiles.length ? tiles : [at], power, Math.max(60, lasts));
      return `You cast ${sp.name}: a mist gathers into a fog.`;
    }
    if (props.has('liquid') && !props.has('airy')) {
      let filled = 0;
      if (self || chebXY(at[0], at[1], g.px, g.py) <= 1) {
        for (const it of this.inv?.d.items ?? []) {
          const d = defOf(it);
          if (it.def === 'waterskin' && d.uses && (it.uses ?? 0) < d.uses) {
            it.uses = d.uses;
            it.foul = undefined;
            filled++;
          }
        }
      }
      const doused = this.mc.douse(at[0], at[1]);
      return `You cast ${sp.name}: clear water wells up${filled ? `, and you fill ${filled > 1 ? 'your waterskins' : 'your waterskin'}` : ''}${doused ? ', and puts out the fire' : ''}.`;
    }
    if (props.has('hot')) {
      const burnt = struck.filter((s) => s.kind !== 'self');
      const lit = this.mc.kindle(at[0], at[1]);
      const harmed = burnt.length ? ` ${this.harm({ ...sp, effect: 'harm' }, Math.max(1, Math.round(power / 2)), burnt, props)}` : '';
      return `You cast ${sp.name}: flames leap up${lit ? ' and catch in the fire laid there' : ''}.${harmed}`;
    }
    if (props.has('airy')) {
      const pushed = struck.filter((s) => s.kind !== 'self').map((s) => this.mc.push(s, 1 + Math.floor(power / 3))).filter(Boolean).length;
      return `You cast ${sp.name}: a gust tears across${pushed ? ', and throws back what it strikes' : ''}.`;
    }
    if (props.has('sonic')) return this.mc.noiseAt(sp, at);
    return `You cast ${sp.name}; it takes, but nothing comes of it that you can see.`;
  }

  shape(sp: SpellData, power: number, struck: Struck[], at: [number, number], props: Set<string>): string {
    const g = this.g;
    // Rising from the ground (Stage M5): over water, pits and what lies on the floor, for a time.
    if (props.has('forceful') && !props.has('solid') && struck.length === 1 && struck[0].kind === 'self') {
      const lasts = this.mc.lasts(sp);
      this.mc.state({ kind: 'levitate', until: lasts < 0 ? -1 : g.time + Math.max(30, Math.min(lasts, 600)), power, spell: sp.name });
      return `You cast ${sp.name}: your feet leave the ground, and you float a hand's breadth above it.`;
    }
    // Shaping the ground (Stage M5): rubble and stones cleared, or a pit dug in bare earth.
    if (props.has('solid') && !props.has('hot') && !props.has('airy') && !props.has('cold')) {
      const [x, y] = at, on = OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name ?? 'none';
      if (['rubble', 'stones', 'boulder', 'scree'].includes(on)) {
        g.map.setObjectAt(x, y, g.z, 0);
        g.refresh();
        return `You cast ${sp.name}: the ${on === 'boulder' ? 'boulder sinks' : `${on} sink`} into the ground, and the way is clear.`;
      }
      if ((on === 'none' || g.map.objectAt(x, y, g.z) === 0) && g.map.passableAt(x, y, g.z) && !this.mc.foeAt(x, y)) {
        g.map.setObjectAt(x, y, g.z, objectId('pit_dug')!);
        g.refresh();
        return `You cast ${sp.name}: the earth draws back from the spot, leaving a pit.`;
      }
      return `You cast ${sp.name}, but the ground there will not be shaped.`;
    }
    if (props.has('spatial')) {
      const [x, y] = at;
      if (x === g.px && y === g.py) return `You cast ${sp.name}, and stay where you are.`;
      const rift = compoundOf(sp)?.id === 'rift' && chebXY(x, y, g.px, g.py) <= 3;
      if (!g.map.passable(x, y) || this.mc.foeAt(x, y) || (!g.isVisible(x, y) && !rift)) return `You cast ${sp.name}, but there is no room to step to there.`;
      const paces = Math.round(Math.hypot(x - g.px, y - g.py));
      g.px = x;
      g.py = y;
      g.refresh();
      return `You cast ${sp.name}: the world folds, and you step out ${paces} paces away.`;
    }
    if (props.has('hot') || props.has('liquid')) {
      if (props.has('liquid') && !props.has('corrosive') && this.mc.douse(at[0], at[1])) return `You cast ${sp.name}: the water rises and drowns the fire.`;
      if (props.has('hot') && this.mc.douse(at[0], at[1])) return `You cast ${sp.name}: the flames bend away and die.`;
      if (props.has('hot') && this.mc.kindle(at[0], at[1])) return `You cast ${sp.name}: the laid fire catches.`;
      // Move Fire (Stage M11): the nearest fire within reach drawn to a place with none.
      if (props.has('hot') && !props.has('liquid') && !(at[0] === g.px && at[1] === g.py)) {
        const moved = this.mc.moveFire(sp, power, at);
        if (moved) return moved;
      }
    }
    // Short Step (Stage M13): mist alone, at a place in sight within reach: a step through it, and fog left behind.
    if (props.has('liquid') && props.has('airy') && !props.has('forceful') && !props.has('hot') && !(at[0] === g.px && at[1] === g.py) && !struck.some((s) => s.kind !== 'self')) {
      const far = MISTY_PACES + power;
      if (chebXY(at[0], at[1], g.px, g.py) > far) return `You cast ${sp.name}, but the mist will carry you only ${far} paces.`;
      if (!g.map.passable(at[0], at[1]) || this.mc.foeAt(at[0], at[1]) || !g.isVisible(at[0], at[1])) return `You cast ${sp.name}, but there is nowhere to step out there.`;
      const from: [number, number] = [g.px, g.py];
      g.px = at[0];
      g.py = at[1];
      this.mc.fx.lay('fog', [from], power, 30);
      g.refresh();
      return `You cast ${sp.name}: you fold into a silver mist, and step out of it some paces off; the mist lingers where you were.`;
    }
    // Levitating another (Stage M13): force alone, for a set time, lifts them helpless into the air.
    if (props.has('forceful') && !props.has('solid') && !props.has('airy') && !['instant', 'lasting'].includes(sp.duration) && struck.some((s) => s.kind !== 'self')) {
      const secs = Math.min(600, Math.max(10, this.mc.lasts(sp) < 0 ? 600 : this.mc.lasts(sp)));
      const told: string[] = [];
      for (const s of struck) {
        if (s.kind === 'self') continue;
        if (this.mc.resists(s, power)) {
          told.push(`${this.mc.nameOf(s)} keeps ${s.kind === 'person' ? 'their' : 'its'} feet`);
          continue;
        }
        if (s.kind === 'beast') s.a.spell = { kind: 'held', until: g.time + secs };
        else {
          s.r.spellbound = { kind: 'held', until: g.time + secs };
          s.r.fight = null;
        }
        this.mc.aftermath(s, true);
        told.push(`${this.mc.nameOf(s)} is lifted off the ground, and hangs there helpless`);
      }
      return told.length ? `You cast ${sp.name}: ${told.join('; ')}.` : `You cast ${sp.name}, but there is nothing there to lift.`;
    }
    // Jump (Stage M12): Wind alone, cast at an empty place a few paces off: a leap there, over what lies between.
    if (sp.elements.length === 1 && sp.elements[0] === 'wind' && !(at[0] === g.px && at[1] === g.py) && !struck.some((s) => s.kind !== 'self')) {
      const far = JUMP_PACES + Math.ceil(power / 2), d = chebXY(at[0], at[1], g.px, g.py);
      if (d > far) return `You cast ${sp.name}, but it will carry you only ${far} paces.`;
      if (!g.map.passable(at[0], at[1]) || this.mc.foeAt(at[0], at[1]) || !g.isVisible(at[0], at[1])) return `You cast ${sp.name}, but there is nowhere to land there.`;
      g.px = at[0];
      g.py = at[1];
      g.refresh();
      return `You cast ${sp.name}: the wind takes you up, and you leap ${d} pace${d > 1 ? 's' : ''}, landing lightly.`;
    }
    if (props.has('forceful') || props.has('airy')) {
      const others = struck.filter((s) => s.kind !== 'self');
      // On oneself, the forces have nothing to throw (Stage M9: the table's cell answers).
      if (!others.length) return `You cast ${sp.name}; it takes, but nothing comes of it that you can see.`;
      const moved = others.filter((s) => this.mc.push(s, 1 + Math.floor(power / 3)));
      return moved.length ? `You cast ${sp.name}: ${moved.map((s) => this.mc.nameOf(s)).join(' and ')} ${moved.length > 1 ? 'are' : 'is'} ${sp.toward ? 'drawn towards you' : 'thrown back'}.` : `You cast ${sp.name}, but nothing moves.`;
    }
    return `You cast ${sp.name}; it takes, but nothing comes of it that you can see.`;
  }

  protect(sp: SpellData, power: number, struck: Struck[], props: Set<string>): string {
    const now = this.g.time, lasts = this.mc.lasts(sp);
    const until = lasts < 0 ? -1 : now + lasts;
    const wounds: WoundKind[] = [];
    if (props.has('hot')) wounds.push('burn');
    if (props.has('cold')) wounds.push('frostbite');
    if (props.has('corrosive') && !wounds.includes('burn')) wounds.push('burn');
    if (props.has('solid') || props.has('forceful')) wounds.push('bruise', 'crush', 'cut', 'stab');
    // Wards on others (Stage M5): a person bears them as the wanderer does; a beast's body (a servant's) holds a ward against wounds.
    const others = struck.filter((s) => s.kind !== 'self');
    if (others.length) {
      const told: string[] = [];
      for (const s of others) {
        if (s.kind === 'person') {
          const m = s.r.actor.get(Magic) ?? s.r.actor.add(new Magic(Magic.empty()));
          if (props.has('mental')) m.add({ kind: 'mindward', until, power, spell: sp.name });
          if (wounds.length) m.add({ kind: 'ward', until, power, spell: sp.name, wounds });
          if (props.has('living')) m.add({ kind: 'regen', until, power, spell: sp.name });
          this.s.people.opinions.add(s.r.p.id, s.r.p.name, 'laid a ward on them', 4, now, 14);
        } else if (s.kind === 'beast' && wounds.length) {
          const h = this.s.fauna.healthOf(s.a, now);
          h.wards = [...(h.wards ?? []).filter((w) => w.until < 0 || w.until > now), { wounds, power, until }];
        }
        told.push(this.mc.nameOf(s));
      }
      if (!struck.some((s) => s.kind === 'self')) return `You cast ${sp.name}: a ward settles on ${told.join(' and ')}.`;
    }
    if (props.has('mental')) this.mc.state({ kind: 'mindward', until, power, spell: sp.name });
    if (props.has('living')) this.mc.state({ kind: 'regen', until, power, spell: sp.name });
    if (props.has('cold') || props.has('hot')) this.mc.state({ kind: 'warm', until, power, spell: sp.name });
    if (wounds.length) this.mc.state({ kind: 'ward', until, power, spell: sp.name, wounds });
    if (!wounds.length && !props.has('mental') && !props.has('living')) return `You cast ${sp.name}; a ward settles on you, but against nothing the world yet throws.`;
    return `You cast ${sp.name}: a ward settles on you${lasts < 0 ? ' while you hold it' : ''}.`;
  }

  sense(sp: SpellData, power: number, struck: Struck[], at: [number, number], props: Set<string>): string {
    const g = this.g, r = 10 + power * 4;
    const dirWord = (x: number, y: number) => {
      const dx = x - g.px, dy = y - g.py;
      const ns = dy < -Math.abs(dx) / 2 ? 'north' : dy > Math.abs(dx) / 2 ? 'south' : '';
      const ew = dx > Math.abs(dy) / 2 ? 'east' : dx < -Math.abs(dy) / 2 ? 'west' : '';
      return `${ns}${ns && ew ? '-' : ''}${ew}` || 'here';
    };
    if (props.has('dead') && !props.has('living')) {
      const [x, y] = at;
      const dead = [...g.ground.at(x, y), ...g.ground.at(g.px, g.py)].find((i) => i.def === 'carcass' || i.def === 'corpse');
      if (!dead) return `You cast ${sp.name}, but there are no dead here to speak with.`;
      return `You cast ${sp.name}: ${itemName(dead, true)} stirs, and a thin voice tells of how it died${dead.name ? `: ${dead.name.replace(/^dead /, 'a ')} that met its end here` : ''}, then is still.`;
    }
    if (props.has('living') || props.has('hot')) {
      const seen: string[] = [];
      for (const a of this.s.fauna.all()) if (!a.health?.dead && chebXY(a.x, a.y, g.px, g.py) <= r) seen.push(`${a.s.name} (${Math.round(Math.hypot(a.x - g.px, a.y - g.py) * 1.5)} m ${dirWord(a.x, a.y)})`);
      for (const p of this.s.people.all()) if (p.z === g.z && chebXY(p.x, p.y, g.px, g.py) <= r) seen.push(`a person (${Math.round(Math.hypot(p.x - g.px, p.y - g.py) * 1.5)} m ${dirWord(p.x, p.y)})`);
      return seen.length ? `You cast ${sp.name}, and feel the life about you: ${seen.slice(0, 8).join(', ')}${seen.length > 8 ? `, and ${seen.length - 8} more` : ''}.` : `You cast ${sp.name}, and feel no life near but your own.`;
    }
    if (props.has('solid') || props.has('spatial')) {
      const n = this.s.hidden.reveal(2 + Math.floor(power / 2));
      return n ? `You cast ${sp.name}, and what was hidden shows itself to you.` : `You cast ${sp.name}, and sense nothing hidden near.`;
    }
    if (props.has('spiritual')) {
      const m = this.mc.magic(), now = g.time;
      const mine = m?.active(now).map((s) => s.spell) ?? [];
      let others = 0;
      for (const a of this.s.fauna.all()) if (a.spell && a.spell.until > now) others++;
      for (const p of this.s.people.all()) if (spellbound(p, now)) others++;
      const curse = this.s.curses.noForage?.(g.px, g.py) ?? null;
      // Spells set about (game/magic/placed.ts), and the curses on the wanderer and their things (game/magic/cursing.ts).
      const placed = this.s.placed.reveal(4 + power * 2);
      const cursed = this.s.cursing.onWanderer().map((x) => `${x.item ? `on your ${itemName(x.item)}` : 'on you'}, ${Cursing.words(x.c)}`);
      const bits = [...(placed ? [`${placed} spell${placed > 1 ? 's' : ''} set about, now marked`] : []), ...cursed.map((c) => `a curse ${c}`), ...(mine.length ? [`on you: ${mine.join(', ')}`] : []), ...(others ? [`${others} spell${others > 1 ? 's' : ''} on those about`] : []), ...(this.mc.made.length ? [`${this.mc.made.length} thing${this.mc.made.length > 1 ? 's' : ''} made by magic near`] : []), ...(curse ? ['a curse on this land'] : [])];
      return bits.length ? `You cast ${sp.name}, and sense magic: ${bits.join('; ')}.` : `You cast ${sp.name}, and sense no magic at work.`;
    }
    if (props.has('airy')) {
      this.s.readSky();
      return `You cast ${sp.name}, and the winds tell you what is coming.`;
    }
    if (props.has('dark') || props.has('bright')) {
      const lasts = this.mc.lasts(sp, 600);
      this.mc.state({ kind: 'darksight', until: lasts < 0 ? -1 : g.time + lasts, power, spell: sp.name });
      return `You cast ${sp.name}: the dark opens to your eyes.`;
    }
    if (props.has('mental')) {
      const s = struck.find((x) => x.kind === 'person');
      if (s && s.kind === 'person') return `You cast ${sp.name}, and touch ${callName(s.r, this.s.people.opinions)}'s thoughts: they are ${opinionWords(this.s.people.opinions.of(s.r.p.id, g.time))}.`;
    }
    if (props.has('temporal')) {
      const tr = g.tracksText(g.px, g.py, g.z);
      return tr ? `You cast ${sp.name}, and glimpse who passed here: ${tr}` : `You cast ${sp.name}, and glimpse the place a little while ago: no one passed.`;
    }
    return `You cast ${sp.name}; it takes, but shows you nothing.`;
  }

  alter(sp: SpellData, power: number, struck: Struck[], at: [number, number], props: Set<string>, tiles: [number, number][] = []): string {
    const g = this.g, now = g.time, lasts = this.mc.lasts(sp);
    const until = lasts < 0 ? -1 : now + lasts;
    const self = struck.some((s) => s.kind === 'self');
    const others = struck.filter((s) => s.kind !== 'self');
    if (props.has('living')) return this.heal(sp, power, struck.length ? struck : [{ kind: 'self' }]);
    // Falling slowly (Stage M5): the wind holds the caster up.
    if (props.has('airy') && self && !props.has('liquid') && !props.has('solid')) {
      this.mc.state({ kind: 'featherfall', until: lasts < 0 ? -1 : now + Math.max(60, lasts), power, spell: sp.name });
      return `You cast ${sp.name}: you feel light, as if the air would catch you if you fell.`;
    }
    // Stone to mud (Stage M5): stone and earth underfoot soften to mud for a time, and those in it are held.
    if (props.has('solid') && !props.has('cold') && !props.has('hot') && !props.has('airy')) {
      const mud = GROUND_TILES.findIndex((t) => t.name === 'mud');
      let n = 0;
      for (const [x, y] of tiles.length ? tiles : [at]) {
        const gr = GROUND_TILES[g.map.ground(x, y)]?.name ?? '';
        if (g.z !== null || !/rock|gravel|scree|cobbles|flagstones|dirt|dry_earth|road|track|path|yard|sandstone/.test(gr)) continue;
        const was = g.map.setGroundAt(x, y, mud);
        if (was < 0) continue;
        this.mc.softened.push({ x, y, was, until: now + Math.max(300, lasts < 0 ? 600 : lasts) });
        n++;
      }
      for (const s of others) {
        if (s.kind === 'beast') s.a.spell = { kind: 'slowed', until: now + 60 };
        else if (s.kind === 'person' && !s.r.fight) s.r.spellbound = { kind: 'held', until: now + 8 };
      }
      g.refresh();
      return n ? `You cast ${sp.name}: the ground softens to sucking mud${others.length ? `, and ${others.map((s) => this.mc.nameOf(s)).join(' and ')} ${others.length > 1 ? 'are' : 'is'} caught in it` : ''}.` : `You cast ${sp.name}, but there is no stone or hard earth there to soften.`;
    }
    // Shimmer (Stage M13): an Illusion on oneself makes the caster hard to strike, not asleep.
    if (compoundOf(sp)?.id === 'illusion' && self && !others.length) {
      this.mc.state({ kind: 'blur', until, power, spell: sp.name });
      return `You cast ${sp.name}: your outline swims and doubles, and blows at you will go astray.`;
    }
    if (props.has('mental')) {
      if (!others.length) return `You cast ${sp.name}, but there is no mind there to touch.`;
      const told: string[] = [];
      for (const s of others) {
        if (this.mc.resists(s, power)) {
          told.push(`${this.mc.nameOf(s)} shakes it off`);
          if (s.kind === 'person') this.mc.aftermath(s, true);
          continue;
        }
        const end = now + Math.max(60, lasts < 0 ? 600 : lasts);
        if (s.kind === 'beast') {
          s.a.spell = { kind: 'asleep', until: end };
          s.a.fight = null;
          s.a.state = 'sleep';
        } else if (s.kind === 'person') {
          s.r.spellbound = { kind: 'asleep', until: end };
          s.r.fight = null;
          this.mc.aftermath(s, false);
          this.s.justice.struckPerson(s.r);
        }
        told.push(`${this.mc.nameOf(s)} sinks into sleep`);
      }
      return `You cast ${sp.name}: ${told.join('; ')}.`;
    }
    if ((props.has('bright') || props.has('dark')) && self) {
      this.mc.state({ kind: 'unseen', until, power, spell: sp.name });
      return `You cast ${sp.name}: the light slides off you, and you are hard to see.`;
    }
    if (props.has('sonic')) {
      if (self && tiles.length <= 1) {
        this.mc.state({ kind: 'silence', until, power, spell: sp.name });
        return `You cast ${sp.name}: a hush falls about you, and your steps make no sound.`;
      }
      // Silence (Stage M13): over an area, a zone where no sound is made; on another, their voice taken.
      const secs = Math.max(30, lasts < 0 ? 600 : lasts);
      if (tiles.length > 1) {
        this.mc.fx.lay('hush', tiles, power, secs);
        return `You cast ${sp.name}: a deep silence settles over the place.`;
      }
      const told: string[] = [];
      for (const s of others) {
        if (s.kind !== 'person') continue;
        if (this.mc.resists(s, power)) {
          told.push(`${this.mc.nameOf(s)} clears ${s.r.p.female ? 'her' : 'his'} throat, and the spell slides off`);
          continue;
        }
        s.r.hushed = now + secs;
        this.mc.aftermath(s, true);
        told.push(`${this.mc.nameOf(s)}'s voice is gone: not a cry, not a word of power`);
      }
      return told.length ? `You cast ${sp.name}: ${told.join('; ')}.` : this.mc.noiseAt(sp, at);
    }
    if (props.has('temporal')) {
      if (self) {
        this.mc.state({ kind: 'haste', until, power, spell: sp.name });
        return `You cast ${sp.name}: the world slows about you, and you move through it quickly.`;
      }
      const told: string[] = [];
      for (const s of others) {
        const end = now + Math.max(60, lasts < 0 ? 300 : lasts);
        if (s.kind === 'beast') s.a.spell = { kind: 'slowed', until: end };
        else if (s.kind === 'person') {
          s.r.spellbound = { kind: 'held', until: now + Math.round((end - now) / 3) };
          this.mc.aftermath(s, true);
        }
        told.push(`${this.mc.nameOf(s)} slows as if wading through honey`);
      }
      return told.length ? `You cast ${sp.name}: ${told.join('; ')}.` : `You cast ${sp.name}, but there is nothing there to slow.`;
    }
    if ((props.has('hot') || props.has('cold')) && self) {
      this.mc.state({ kind: 'warm', until, power, spell: sp.name });
      return `You cast ${sp.name}: a warmth spreads through you, and the weather troubles you less.`;
    }
    if (props.has('bright') || props.has('dark')) return `You cast ${sp.name}; the light about it shivers, but no more comes of it yet.`;
    return `You cast ${sp.name}; it takes, but nothing comes of it that you can see.`;
  }

  bind(sp: SpellData, power: number, struck: Struck[], props: Set<string>): string {
    const g = this.g, now = g.time, lasts = this.mc.lasts(sp);
    const others = struck.filter((s) => s.kind !== 'self');
    if (!others.length) return `You cast ${sp.name}, but there is nothing there to bind.`;
    const end = now + Math.max(30, lasts < 0 ? 120 : lasts);
    const told: string[] = [];
    for (const s of others) {
      if (this.mc.resists(s, power)) {
        told.push(`${this.mc.nameOf(s)} breaks free of it`);
        if (s.kind === 'person') this.mc.aftermath(s, true);
        continue;
      }
      if (props.has('living') && props.has('mental')) {
        if (s.kind === 'beast') s.a.spell = { kind: 'calmed', until: end };
        else if (s.kind === 'person') s.r.fight = null;
        told.push(`${this.mc.nameOf(s)} grows calm`);
      } else if (props.has('forceful')) {
        if (s.kind === 'beast') s.a.spell = { kind: 'held', until: end };
        else if (s.kind === 'person') {
          s.r.spellbound = { kind: 'held', until: end };
          this.mc.aftermath(s, true);
        }
        told.push(`${this.mc.nameOf(s)} is held fast`);
      } else if (props.has('mental')) {
        if (s.kind === 'beast') this.s.fauna.scare(s.a, g);
        else if (s.kind === 'person') {
          this.s.strife.flee(s.r, g);
          this.s.justice.struckPerson(s.r);
        }
        told.push(`${this.mc.nameOf(s)} is seized with terror and runs`);
      } else told.push(`${this.mc.nameOf(s)} is touched by it, but no more`);
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  unbind(sp: SpellData, power: number, struck: Struck[], tiles: [number, number][], props: Set<string>): string {
    const g = this.g, now = g.time;
    if (props.has('living')) return this.cleanse(sp, power, struck.length ? struck : [{ kind: 'self' }]);
    if (props.has('liquid') && !props.has('spiritual') && !props.has('corrosive')) {
      let n = 0, food = 0;
      for (const it of this.inv?.d.items ?? []) {
        if (it.foul) {
          it.foul = undefined;
          n++;
        }
        // The food carried made sound again (Stage M12: Cleanse Food and Drink).
        if (spoilStage(it.def, it.aged) !== 'fresh') {
          it.aged = 0;
          food++;
        }
      }
      if (food) this.s.player?.changed();
      return n || food ? `You cast ${sp.name}: ${[...(n ? ['the water you carry runs clear and sweet'] : []), ...(food ? ['the food you carry is sound and fresh again'] : [])].join(', and ')}.` : `You cast ${sp.name}, but the food and water you carry are clean already.`;
    }
    // A counterspell held ready (Stage M5): Unbind of the Spirit on oneself, lasting a while.
    if (props.has('spiritual') && sp.duration !== 'instant' && struck.length === 1 && struck[0].kind === 'self') {
      const lasts = this.mc.lasts(sp);
      this.mc.state({ kind: 'counter', until: lasts < 0 ? -1 : now + lasts, power, spell: sp.name });
      return `You cast ${sp.name}, and hold it ready to unmake the next spell cast at you${lasts < 0 ? ' while you keep your mind on it' : ''}.`;
    }
    if (props.has('spiritual')) {
      let n = 0, held = 0;
      // Power against power (Stage M14: Unravel Magic): a spell of no greater power comes undone; a
      // stronger one only by chance (one in two, less a tenth for each point it is the stronger).
      const beats = (p?: number) => {
        const ok = p === undefined || p <= power || g.dice.random() < Math.max(0, 0.5 - 0.1 * (p - power));
        if (!ok) held++;
        return ok;
      };
      for (const s of struck) {
        if (s.kind === 'self') {
          const m = this.mc.magic();
          if (m) {
            const before = m.d.states.length;
            m.d.states = m.d.states.filter((st) => !beats(st.power));
            if (m.d.states.length !== before) {
              n += before - m.d.states.length;
              this.s.player?.changed();
            }
          }
          // A beast's form (Stage M8) comes undone too.
          const back = this.s.shapes.revert('dispel');
          if (back) n++;
          // A face of one's own making (Stage M6) comes undone too.
          if (this.s.outfits.glamour) {
            this.s.outfits.glamour = null;
            n++;
          }
        }
        else if (s.kind === 'beast' && s.a.spell && s.a.spell.until > now) {
          s.a.spell = undefined;
          n++;
        } else if (s.kind === 'person' && spellbound(s.r, now)) {
          s.r.spellbound = undefined;
          n++;
        }
      }
      const at = new Set(tiles.map(([x, y]) => `${x},${y}`));
      for (const m of [...this.mc.made]) if (at.has(`${m.x},${m.y}`) && beats(m.zone?.power)) {
        this.mc.unmake(m);
        n++;
      }
      // Spells set on those tiles (game/magic/placed.ts).
      n += this.s.placed.dispel(tiles, beats);
      const stood = held ? ` ${held > 1 ? `${held} spells stronger than yours hold` : 'A spell stronger than yours holds'}.` : '';
      return n ? `You cast ${sp.name}: the magic there comes apart.${stood}` : `You cast ${sp.name}, but ${held ? 'the magic there is too strong for it' : 'there is no magic there to undo'}.`;
    }
    if (props.has('accursed')) {
      const t = this.s.cursing.lift(power, struck, tiles.length ? tiles : [[g.px, g.py]]);
      return t ? `You cast ${sp.name}: ${t}` : `You cast ${sp.name}, but there is no curse there to lift.`;
    }
    return `You cast ${sp.name}; it takes, but there is nothing of that kind there to undo.`;
  }

  /** Healing by magic (Restoration): wounds closed by the power, bleeding stopped, infection eased. */
  heal(sp: SpellData, power: number, struck: Struck[]): string {
    const told: string[] = [];
    for (const s of struck) {
      const h = this.mc.healthOf(s);
      if (!h) continue;
      // A touch of cold (Stage M17): no healing for a while.
      if ((h.d.noMendUntil ?? 0) > this.g.time) {
        told.push(`${this.mc.nameOf(s)} ${s.kind === 'self' ? 'are' : 'is'} cold to the healing, and it will not take`);
        continue;
      }
      let left = power * 4;
      const wounds = [...h.d.wounds].sort((a, b) => b.sev - a.sev);
      for (const w of wounds) {
        if (left <= 0) break;
        const take = Math.min(w.sev, left);
        w.sev -= take;
        left -= take;
        w.bandaged = 1;
        if (w.infection) w.infection = Math.max(0, w.infection - power * 0.1);
      }
      h.d.wounds = h.d.wounds.filter((w) => w.sev > 0.2 || w.ruin);
      told.push(wounds.length ? `${s.kind === 'self' ? 'your' : `${this.mc.nameOf(s)}'s`} wounds close${left > 0 ? '' : ' a little'}` : `${this.mc.nameOf(s)} ${s.kind === 'self' ? 'have' : 'has'} no wounds to close`);
      if (s.kind === 'self') this.s.player?.changed();
    }
    return `You cast ${sp.name}: ${told.join('; ') || 'there is no one there to heal'}.`;
  }

  /** Cleansing by magic (Restoration): an illness beaten back, venom drawn, a wound's infection cleaned. */
  cleanse(sp: SpellData, power: number, struck: Struck[]): string {
    const told: string[] = [];
    for (const s of struck) {
      const actor = s.kind === 'self' ? this.s.player : s.kind === 'person' ? s.r.actor : null;
      const h = this.mc.healthOf(s);
      let n = 0;
      const ill = actor?.get(Illness);
      for (const c of ill?.d.cases ?? []) {
        c.immunity = Math.min(1, (c.immunity ?? 0) + power * 0.12);
        n++;
      }
      if (h) {
        if (h.d.cond.venom) {
          h.d.cond.venom = Math.max(0, h.d.cond.venom - power * 0.12);
          h.d.venomLeft = Math.max(0, (h.d.venomLeft ?? 0) - power * 2);
          n++;
        }
        for (const w of h.d.wounds) if (w.infection) {
          w.infection = Math.max(0, w.infection - power * 0.15);
          n++;
        }
      }
      told.push(n ? `${s.kind === 'self' ? 'you feel' : `${this.mc.nameOf(s)} looks`} cleaner of what ailed ${s.kind === 'self' ? 'you' : 'them'}` : `${this.mc.nameOf(s)} ${s.kind === 'self' ? 'have' : 'has'} nothing to be cleansed of`);
      actor?.changed();
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }
}
