/**
 * The small focuses of Stages M11 and M12. M11 (docs/design/magic.md, the cantrips): a person's regard (Alter with
 * Mind: Friendliness), the next deed (Sense with Time or the Spirit: Guidance), a thing's wear (Shape
 * with Time or Earth: Mending) and words (Create with Sound: Message). Held by the casting
 * (game/magic/magic.ts, `Spellcasting.cantrips`); the charms on people are saved with its data.
 */
import { Magic, Skills, Traits, type SpellData } from '../../actors/components/index';
import { ALCH_EFFECT } from '../../rules/alchemy';
import { curseInfo, LIFTS } from '../../rules/cursing';
import { ingredientOfItem, partsWords } from '../../rules/magic';
import { Inventory } from '../../actors/items/inventory';
import { defOf, itemName, makeItem, type Item } from '../../actors/items/item';
import { GUIDE_PER } from '../../actors/checks';
import { an, chebXY } from '../../util';
import { distKm } from '@worldforge/core/gen/grid';
import type { Spellcasting } from './magic';
import type { Animal } from '../../world/fauna';
import type { Resident } from '../../world/population';
import type { PlaySession } from '../session';
import type { Struck } from '../combat/struck';

/** The focuses worked here. */
export const CANTRIP_FOCUSES = new Set(['regard', 'deed', 'wear', 'words', 'voice', 'tongues', 'lore', 'food', 'familiar', 'bond', 'metal', 'trait', 'size', 'message']);
/** A trait raised (Stage M13: Heighten): by the power, at most this much. */
export const TRAIT_MOST = 6;
/** Grown or shrunk (Stage M13): strength and agility moved so; a person or beast's blows and bulk scaled so. */
export const SIZE_STRENGTH = 3, SIZE_AGILITY = 2, GROWN = 1.5, SHRUNK = 0.6;
/** A message (Stage M13): how far a beast carries word in a day (km), and the quests word answers. */
export const MESSAGE_KMD = 80;
const WORD_QUESTS = new Set(['tpl_love_waits', 'tpl_family_visit']);
/** A spell of tongues: every tongue understood and read this well (game/town/writing.ts: read fluently). */
export const TONGUES_LEVEL = 60;
/** Conjured bread is made this far aged (days of its keeping: stale in a day). */
const BREAD_AGED = 2;
/** A charm's warmth (the opinion it adds), by power; how much the one who saw through it holds it against the caster. */
export const CHARM_WARMTH = 30, CHARM_PER = 5, CHARM_RESENT = -25;
/** Mending: so much of a thing's condition (of 100) turned back, for each point of power. */
export const MEND_PER = 15;
/** A charm whose bearer is never seen again is let go after so long past its end (seconds). */
const CHARM_FORGOT_S = 7 * 86400;

/** A message on its way (Stage M13; saved): to whom (a tie's key), their name and town, when it comes, by what beast. */
export interface Message {
  key: string;
  name: string;
  town: string;
  at: number;
  by: string;
  /** Where and when it was sent, and where it goes (Stage M17: the journey shown on the travel map). */
  from?: [number, number];
  sent?: number;
  to?: [number, number];
}

/** A charm on a person (saved): who, until when, and at what power. */
export interface Charm {
  id: string;
  name: string;
  until: number;
  power: number;
}

/** The cause of a charm's warmth, in a person's opinion. */
const CHARMED = 'warmed to you by magic';

export class CantripWorks {
  charms: Charm[] = [];
  /** The thing chosen to work on (a spell of mending cast at something carried: screens/cast.ts), for this casting. */
  item: string | null = null;
  /** The one of the wanderer's people a message is sent to (screens/cast.ts), for this casting. */
  to: string | null = null;
  messages: Message[] = [];
  /** One spoken to across a distance (Message), the talk begun once the casting is told. */
  private talkTo: { r: Resident; dx: number; dy: number } | null = null;

  constructor(private readonly s: PlaySession, private readonly mc: Spellcasting) {}

  private get g() {
    return this.s.game;
  }

  /** A spell of one of these focuses: on those struck (or oneself). Returns the telling. */
  apply(sp: SpellData, power: number, struck: Struck[]): string {
    const at = struck.length ? struck : [{ kind: 'self' } as Struck];
    switch (sp.focus) {
      case 'regard': return this.charm(sp, power, at);
      case 'deed': return this.guide(sp, power, at);
      case 'wear': return this.mend(sp, power);
      case 'words': return this.words(sp, at);
      case 'voice': return this.voice(sp, power, at);
      case 'tongues': return this.tongues(sp, power);
      case 'lore': return this.lore(sp);
      case 'food': return this.food(sp, power);
      case 'familiar': return this.s.servants.familiar(sp, power, struck.filter((x) => x.kind !== 'person') as { kind: string; a?: Animal }[]);
      case 'bond': return this.bond(sp, power, struck);
      case 'metal': return this.metal(sp, power, struck);
      case 'trait': return this.raise(sp, power, struck);
      case 'size': return this.size(sp, power, struck);
      case 'message': return this.message(sp);
    }
    return `You cast ${sp.name}.`;
  }

  // ---- Friendliness --------------------------------------------------------------------------------

  private charm(sp: SpellData, power: number, struck: Struck[]): string {
    const g = this.g, told: string[] = [];
    for (const t of struck) {
      if (t.kind === 'self') {
        told.push('you think rather well of yourself for a moment');
        continue;
      }
      if (t.kind === 'beast') {
        told.push(`the ${t.a.s.name} knows nothing of regard`);
        continue;
      }
      const r = t.r, ops = this.s.people.opinions;
      if (this.mc.resists(t, power)) {
        // Resisted, they felt the magic reach for them.
        ops.add(r.p.id, r.p.name, 'tried to bewitch me', CHARM_RESENT / 2, g.time, 30);
        told.push(`${r.p.given} frowns, as if something brushed against their thoughts`);
        continue;
      }
      ops.drop(r.p.id, CHARMED);
      ops.add(r.p.id, r.p.name, CHARMED, CHARM_WARMTH + power * CHARM_PER, g.time, 3650);
      const lasts = this.mc.lasts(sp, 60);
      this.charms = [...this.charms.filter((c) => c.id !== r.p.id), { id: r.p.id, name: r.p.name, until: g.time + (lasts < 0 ? 600 : lasts), power }];
      told.push(`${r.p.given} warms to you`);
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  /**
   * As time passes: a charm whose time is up ends when its bearer is next about (Willpower against
   * its power: seen through, they resent it; else the warmth simply goes).
   */
  tick(now: number): void {
    if (!this.charms.length) return;
    for (const c of [...this.charms]) {
      if (c.until > now) continue;
      const r = [...this.s.people.everyone()].find((x) => x.p.id === c.id);
      if (!r && now - c.until < CHARM_FORGOT_S) continue;
      this.charms = this.charms.filter((x) => x !== c);
      const ops = this.s.people.opinions;
      ops.drop(c.id, CHARMED);
      if (!r) continue;
      const will = r.actor.get(Traits)?.get('willpower') ?? 10;
      // Willpower against the power: seen through, or not.
      const sees = this.g.dice.random() < Math.max(0.1, Math.min(0.9, (will * 4 - c.power * 6) / 100 + 0.3));
      if (sees) {
        ops.add(c.id, c.name, 'bewitched me', CHARM_RESENT, now, 60);
        if (r.present && chebXY(r.x, r.y, this.g.px, this.g.py) <= 12) this.s.say(`${r.p.given} gives you a hard look: they know now that it was magic, and think the worse of you for it.`);
      }
    }
  }

  // ---- Guidance -------------------------------------------------------------------------------------

  private guide(sp: SpellData, power: number, struck: Struck[]): string {
    const g = this.g, lasts = this.mc.lasts(sp, 60);
    const until = lasts < 0 ? -1 : g.time + lasts;
    const told: string[] = [];
    for (const t of struck) {
      if (t.kind === 'self') {
        this.mc.state({ kind: 'guided', until, power, spell: sp.name });
        told.push(`a glimpse of what is to come: the next thing you try will go the better for it (${power * GUIDE_PER} better)`);
      } else if (t.kind === 'person') {
        t.r.actor.get(Magic)?.add({ kind: 'guided', until, power, spell: sp.name });
        this.s.people.opinions.add(t.r.p.id, t.r.p.name, 'guided me by magic', 3, g.time, 14);
        told.push(`${t.r.p.given} has a sense of what is coming`);
      } else told.push(`the ${t.a.s.name} is none the wiser`);
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  // ---- Mending --------------------------------------------------------------------------------------

  /** The things that may be mended: worn, carried and held things that wear, the most worn first. */
  menders(): Item[] {
    const inv = this.s.player?.get(Inventory);
    return (inv?.d.items ?? []).filter((it) => defOf(it).durable !== false && it.condition < 100).sort((a, b) => a.condition - b.condition);
  }

  private mend(sp: SpellData, power: number): string {
    const list = this.menders();
    const it = (this.item ? list.find((x) => x.uid === this.item) : undefined) ?? list[0];
    this.item = null;
    if (!it) return `You cast ${sp.name}, but nothing you carry needs mending.`;
    const was = it.condition;
    it.condition = Math.min(100, it.condition + power * MEND_PER);
    this.s.player?.changed();
    return `You cast ${sp.name}: the wear runs back out of your ${itemName({ ...it, qty: 1 })}, ${it.condition >= 100 ? 'and it is as good as new' : `and it is the better for it (${Math.round(was)} to ${Math.round(it.condition)} in 100)`}.`;
  }

  // ---- Message --------------------------------------------------------------------------------------

  private words(sp: SpellData, struck: Struck[]): string {
    const g = this.g, t = struck.find((x) => x.kind === 'person');
    if (!t || t.kind !== 'person') {
      const b = struck.find((x) => x.kind === 'beast');
      return b && b.kind === 'beast' ? `You cast ${sp.name}: the ${b.a.s.name} pricks up its ears at a voice in them, and no more.` : `You cast ${sp.name}, but there is no one there to hear your words.`;
    }
    const r = t.r;
    if (r.where === 'asleep') return `You cast ${sp.name}: ${r.p.given} stirs in their sleep at your words, and sleeps on.`;
    this.talkTo = { r, dx: Math.sign(r.x - g.px), dy: Math.sign(r.y - g.py) };
    return `You cast ${sp.name}: your words come to ${r.p.given}'s ear as if you stood beside them, and no one else hears.`;
  }

  /** After a casting is told: the talk across a distance begun (Message). */
  afterCast(): void {
    const t = this.talkTo;
    this.talkTo = null;
    if (t) this.s.talking.speak(t.r, t.dx, t.dy);
  }

  // ---- Stage M12: Booming Voice, Gift of Tongues, Read a Thing, Conjure Food -------------------------

  private voice(sp: SpellData, power: number, struck: Struck[]): string {
    const lasts = this.mc.lasts(sp, 60), until = lasts < 0 ? -1 : this.g.time + lasts;
    if (!struck.some((s) => s.kind === 'self')) return `You cast ${sp.name}, but it can only fill your own voice.`;
    this.mc.state({ kind: 'voice', until, power, spell: sp.name });
    return `You cast ${sp.name}: your voice booms like a temple bell (${power * GUIDE_PER} better at Intimidation and Leadership).`;
  }

  private tongues(sp: SpellData, power: number): string {
    const lasts = this.mc.lasts(sp, 60), until = lasts < 0 ? -1 : this.g.time + lasts;
    this.mc.state({ kind: 'tongues', until, power, spell: sp.name });
    this.refreshTongues(this.g.time);
    return `You cast ${sp.name}: the words of every tongue about you, spoken and written, come clear.`;
  }

  /** A spell of tongues on the wanderer, or not: the languages' levels as it gives them (each turn: game/magic/magic.ts, tick). */
  refreshTongues(now: number): void {
    const a = this.s.player, sk = a?.get(Skills);
    if (sk) sk.tongues = a?.get(Magic)?.has('tongues', now) ? TONGUES_LEVEL : 0;
  }

  /** The things that may be known by magic (Read a Thing): carried things with a spell, a curse, a brew or an ingredient's virtues. */
  knowable(): Item[] {
    const inv = this.s.player?.get(Inventory);
    return (inv?.d.items ?? []).filter((it) => !!it.imbued || !!it.curse || !!it.potion || !!ingredientOfItem(it));
  }

  private lore(sp: SpellData): string {
    const list = this.knowable();
    const it = (this.item ? list.find((x) => x.uid === this.item) : undefined) ?? (this.item ? this.s.player?.get(Inventory)?.d.items.find((x) => x.uid === this.item) : undefined) ?? list[0];
    this.item = null;
    if (!it) return `You cast ${sp.name}, but nothing you carry has anything to tell.`;
    const name = itemName({ ...it, qty: 1 }), told: string[] = [];
    if (it.imbued) {
      const im = it.imbued;
      told.push(`${im.spell.name} is laid in it (${partsWords(im.spell)})${im.charges !== undefined ? `, with ${im.charges} charge${im.charges === 1 ? '' : 's'} left` : ''}`);
    }
    if (it.curse) {
      const c = curseInfo(it.curse.type);
      told.push(`a curse is on it: ${c?.name ?? 'a curse'}, laid by ${it.curse.by}, lifted ${LIFTS.find((l) => l.id === it.curse!.lift)?.name ?? 'by magic'}`);
    }
    if (it.potion) told.push(`it is a brew of ${it.potion.effects.map((e) => ALCH_EFFECT.get(e.id)?.name ?? e.id).join(', ') || 'nothing'}${it.potion.poison ? `, and poisonous (${it.potion.poison})` : ''}`);
    const ing = ingredientOfItem(it);
    if (ing) {
      const fresh = this.s.alchemy.teachIngredient(ing.id, 'read', ing.effects.length);
      told.push(`its virtues are ${ing.effects.map((e) => ALCH_EFFECT.get(e.id)?.name ?? e.id).join(', ')}${fresh.length ? ' (you will remember them)' : ''}`);
    }
    if (!told.length) told.push('it is only what it seems');
    return `You cast ${sp.name} on your ${name}: ${told.join('; ')}.`;
  }

  /** A Beast's Eyes: the senses of a familiar or a servant beast shared (the one struck, or the familiar). */
  private bond(sp: SpellData, power: number, struck: Struck[]): string {
    const sv = this.s.servants, b = struck.find((x) => x.kind === 'beast');
    const rec = b && b.kind === 'beast' ? sv.recOf(b.a) : sv.bondable()[0];
    if (!rec) return b && b.kind === 'beast' ? `You cast ${sp.name}, but the ${b.a.s.name} is no beast of yours: its mind slides away from yours.` : `You cast ${sp.name}, but you have no familiar or beast of your own to bond with.`;
    const lasts = this.mc.lasts(sp, 60), until = lasts < 0 ? -1 : this.g.time + lasts;
    this.mc.state({ kind: 'bond', until, power, spell: sp.name, beast: rec.id });
    this.g.refresh();
    return `You cast ${sp.name}: you see through the eyes of ${rec.name}, as well as your own.`;
  }

  private food(sp: SpellData, power: number): string {
    const inv = this.s.player?.get(Inventory);
    if (!inv) return `You cast ${sp.name}.`;
    const n = Math.max(1, power);
    for (let i = 0; i < n; i++) {
      const b = makeItem('bread');
      b.aged = BREAD_AGED;
      inv.stow(b);
    }
    this.s.player?.changed();
    return `You cast ${sp.name}: ${n > 1 ? `${n} loaves of plain bread` : 'a loaf of plain bread'}, warm as if from the oven, ${n > 1 ? 'are' : 'is'} in your hands. It will not keep long.`;
  }

  // ---- Stage M13: Searing Metal, Heighten, Enlarge/Reduce, Winged Messenger ----------------------

  private metal(sp: SpellData, power: number, struck: Struck[]): string {
    const lasts = this.mc.lasts(sp), secs = Math.min(600, Math.max(12, lasts < 0 ? 120 : lasts)), told: string[] = [];
    for (const s of struck) {
      if (!this.mc.fx.wearsMetal(s)) {
        told.push(`${this.mc.nameOf(s)} ${s.kind === 'self' ? 'wear' : 'wears'} no metal to heat`);
        continue;
      }
      this.mc.fx.ride({ do: 'dot', wound: 'burn', cause: 'heated metal', ticks: Math.round(secs / 3), share: 0.12 + power * 0.01 }, s, power, this.mc.castProps);
      if (s.kind !== 'self') this.mc.aftermath(s, true);
      told.push(`the metal on ${this.mc.nameOf(s)} glows and smokes`);
    }
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  private raise(sp: SpellData, power: number, struck: Struck[]): string {
    const trait = sp.trait ?? 'strength', lasts = this.mc.lasts(sp, 60), until = lasts < 0 ? -1 : this.g.time + lasts;
    const by = Math.min(TRAIT_MOST, power), told: string[] = [];
    for (const s of struck) {
      if (s.kind === 'self') {
        this.mc.state({ kind: 'trait', until, power: by, spell: sp.name, trait });
        told.push(`your ${trait} rises (${by} more)`);
      } else if (s.kind === 'person') {
        s.r.actor.get(Magic)?.add({ kind: 'trait', until, power: by, spell: sp.name, trait });
        this.s.people.opinions.add(s.r.p.id, s.r.p.name, 'strengthened me by magic', 4, this.g.time, 14);
        told.push(`${s.r.p.given} feels the ${trait} in them rise`);
      } else told.push(`the ${s.a.s.name} is none the different`);
    }
    this.refreshBody(this.g.time);
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  private size(sp: SpellData, power: number, struck: Struck[]): string {
    const grow = sp.dir !== 'shed', lasts = this.mc.lasts(sp, 60), secs = lasts < 0 ? 600 : lasts, told: string[] = [];
    for (const s of struck) {
      if (s.kind === 'self') {
        this.mc.state({ kind: 'size', until: lasts < 0 ? -1 : this.g.time + secs, power, spell: sp.name, dir: grow ? 'grow' : 'shed' });
        told.push(grow ? 'you swell to half as tall again, and heavy with it' : 'you shrink to half your height, light and quick');
        continue;
      }
      if (this.mc.resists(s, power)) {
        told.push(`${this.mc.nameOf(s)} stays as ${s.kind === 'person' ? 'they are' : 'it is'}`);
        continue;
      }
      this.mc.fx.resize(s, grow ? GROWN : SHRUNK, this.g.time + Math.min(1800, secs));
      if (s.kind === 'person') this.mc.aftermath(s, !grow);
      told.push(`${this.mc.nameOf(s)} ${grow ? 'swells to half as big again' : 'shrinks to half their size'}`);
    }
    this.refreshBody(this.g.time);
    return `You cast ${sp.name}: ${told.join('; ')}.`;
  }

  /** The traits as magic raises them (Stage M13): set each turn from the spells on the wanderer (game/magic/magic.ts, tick). */
  refreshBody(now: number): void {
    const a = this.s.player, t = a?.get(Traits), m = a?.get(Magic);
    if (!t) return;
    const boost: Record<string, number> = {};
    for (const st of m?.active(now) ?? []) {
      if (st.kind === 'trait' && st.trait) boost[st.trait] = Math.max(boost[st.trait] ?? 0, st.power);
      if (st.kind === 'size') {
        const g = st.dir !== 'shed' ? 1 : -1;
        boost.strength = (boost.strength ?? 0) + g * SIZE_STRENGTH;
        boost.agility = (boost.agility ?? 0) - g * SIZE_AGILITY;
      }
    }
    // The thirst of a vampire (Stage V1: game/magic/vampirism.ts).
    for (const [k, v] of Object.entries(this.mc.vamp.boost())) boost[k] = (boost[k] ?? 0) + v;
    t.boost = boost;
  }

  /** Winged Messenger: word to one of the wanderer's people, carried by the familiar or a small beast near. */
  private message(sp: SpellData): string {
    const g = this.g, key = this.to;
    this.to = null;
    const p = key ? this.s.life.people.get(key) : [...this.s.life.people.values()][0];
    if (!p) return `You cast ${sp.name}, but there is no one far off to send word to.`;
    const sv = this.s.servants, fam = sv.list.find((r) => r.kind === 'familiar' && r.away === undefined && !!sv.animalOf(r));
    const wild = fam ? null : [...this.s.fauna.all()].find((x) => !x.servant && !x.health?.dead && ['tiny', 'small'].includes(x.s.size) && !x.s.monster && g.isVisible(x.x, x.y) && chebXY(x.x, x.y, g.px, g.py) <= 12);
    if (!fam && !wild) return `You cast ${sp.name}, but there is no beast near to carry your word.`;
    const [lon, lat] = this.s.travel.party();
    const km = distKm(lon, lat, p.lon, p.lat);
    const at = g.time + 3600 + (km / MESSAGE_KMD) * 86400;
    const by = fam ? fam.name : `${an(wild!.s.name)}`;
    this.messages.push({ key: p.key, name: p.name, town: p.siteName, at, by, from: [lon, lat], sent: g.time, to: [p.lon, p.lat] });
    if (fam) sv.sendAway(fam, at + (km / MESSAGE_KMD) * 86400);
    else this.s.fauna.remove(wild!, true);
    const days = (at - g.time) / 86400;
    return `You cast ${sp.name}: you speak your word to ${by}, and it is off towards ${p.siteName}, ${Math.round(km)} km away (${days < 1 ? 'there today' : `about ${Math.round(days)} day${Math.round(days) === 1 ? '' : 's'}`}).`;
  }

  /** As time passes: messages come to those they were sent to, answering the quests that wait on word. */
  deliver(now: number): void {
    for (const m of [...this.messages]) {
      if (m.at > now) continue;
      this.messages = this.messages.filter((x) => x !== m);
      this.s.people.opinions.add(m.key, m.name, 'sent word by a beast', 8, now, 60);
      const q = this.s.quests, answered: string[] = [];
      for (const quest of q.active()) {
        if (!WORD_QUESTS.has(quest.template)) continue;
        const opt = q.optionsFor({ personId: m.key, siteId: this.s.life.people.get(m.key)?.siteId ?? null, handover: true }).find((o) => o.id.startsWith(`q:${quest.id}:`));
        if (!opt) continue;
        const said = q.choose(opt.id);
        answered.push(quest.title);
        if (said) this.s.say(said);
      }
      this.s.say(`Word from you reaches ${m.name} in ${m.town}, carried by ${m.by}${answered.length ? `: ${answered.join(', ')}` : ''}.`);
    }
  }

  exportMessages(): Message[] {
    return this.messages.map((m) => ({ ...m }));
  }

  importMessages(d: Message[] | undefined): void {
    this.messages = (d ?? []).map((m) => ({ ...m }));
  }

  export(): Charm[] {
    return this.charms.map((c) => ({ ...c }));
  }

  import(d: Charm[] | undefined): void {
    this.charms = (d ?? []).map((c) => ({ ...c }));
  }
}
