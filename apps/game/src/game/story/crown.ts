/**
 * A realm of the wanderer's own (docs/design/great-foes.md, A crown; rules/reign.ts, its numbers): begun in a town they have taken
 * (game/story/reign.ts). It is a realm like the others (game/war/campaigns.ts, game/economy/realms.ts), and is at war from its first day with
 * the one it was part of. Its army is theirs to send about (game/war/command.ts), when it has a war to have one for. Its towns pay, are kept
 * quiet or are not, and rise; and when the last of them is gone it is over.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { personName } from '@worldforge/core/lore/names';
import { moneyText } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import { dies } from '../../rules/heirs';
import * as K from '../../rules/realm';
import * as R from '../../rules/reign';
import { valuesOf, type Values } from '../../rules/values';
import { an, cap, DAY, listAnd } from '../../util';
import type { MarketNode } from '../../worker/protocol';
import type { PlaySession } from '../session';
import type { Army } from '../war/campaigns';
import type { Governor } from '../war/rule';
import type { Act, Section } from '../war/warband';

export interface CrownData {
  realm: number;
  name: string;
  since: number;
  coin: number;
  /** (As it was kept before the laws were the same for every realm: game/war/rule.ts.) */
  tax?: R.Tax;
  /** The town it is ruled from; and it has passed from one to another, and is not only the one's who took it. */
  seat?: string;
  line?: true;
  temper: Record<string, number>;
  week: number;
  /** When a peace was last asked for. */
  asked?: number;
}

export class Crown {
  d: CrownData | null = null;

  constructor(private readonly s: PlaySession) {
    s.campaigns.onCrown = (a) => this.musters(a);
  }

  private get now(): number {
    return this.s.game.time;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }
  private rnd(key: string): () => number {
    return mulberry32(hashString(`${this.s.o.settings.seed}#crown#${key}`));
  }

  /** A town made a realm. Whether it could be. */
  begins(t: MarketNode, coin: number): boolean {
    const s = this.s, name = `Kingdom of ${t.name}`, realm = s.campaigns.founds(t.id, name);
    if (realm === null) return false;
    this.d = { realm, name, since: this.now, coin, seat: t.id, temper: { [t.id]: R.TEMPER.taken }, week: this.now };
    s.soldiering.crowned(realm);
    s.law.pardon('outlawry');
    s.reputation.deed('warrior', 15, 6);
    return true;
  }
  /** An army is raised for it: it is the wanderer's to lead (game/war/campaigns.ts). */
  private musters(a: Army): void {
    if (a.realm !== this.d?.realm || this.s.passing) return;
    this.s.command.holds(a);
    this.s.soldiering.leads(a.id);
    this.s.game.say(`${cap(this.s.campaigns.name(a.realm))} has an army: ${(Math.round(a.men / 50) * 50).toLocaleString()} of them, at ${this.s.markets.at(a.at)?.name ?? 'the town'}, in a great many kinds of hat. They are waiting to be told. (Shift+J.)`);
  }
  laws(): K.Laws {
    return this.s.rule.laws(this.d?.realm ?? -1);
  }
  private towns(c: CrownData): MarketNode[] {
    return this.s.campaigns.townsOf(c.realm);
  }
  private temper(c: CrownData, id: string): number {
    return (c.temper[id] ??= R.TEMPER.taken);
  }
  /** What comes in from a town in a week, by who gathers it; and what stays with them. */
  private gets(c: CrownData, m: MarketNode): { got: number; kept: number } {
    const g = this.s.rule.governor(m), all = R.taxWeek(m.pop, this.laws().tax);
    if (!g) return { got: all * (m.id === c.seat ? K.SELF : K.NOBODY.gathers), kept: 0 };
    const in_ = all * K.gathers(g.skill), share = K.skims(g.v) * (g.warned ? 0.4 : 1);
    return { got: in_ * (1 - share), kept: in_ * share };
  }
  private net(c: CrownData): number {
    return Math.round(this.towns(c).reduce((t, m) => t + this.gets(c, m).got, 0)) - Math.round((this.s.command.army()?.men ?? 0) * R.KEEP);
  }

  sections(): Section[] {
    const c = this.d, s = this.s;
    if (!c) return [];
    const act = (id: string, label: string, why: string | null = null, sure = false): Act => ({ id: `crown:${id}`, label, why, ...(sure ? { sure } : {}) });
    const a = s.command.army(), towns = this.towns(c), here = s.justice.settlement(), away = here && towns.some((t) => t.id === here.id) ? null : 'You must be in one of your towns.', foes = s.realms.enemies(c.realm), net = this.net(c);
    const nb = (s.realms.realm(c.realm)?.nb ?? []).filter((x) => x !== c.realm && !foes.includes(x) && !s.realms.realm(x)?.gone && s.campaigns.townsOf(x).length);
    return [{
      title: c.name, lines: [
        `${towns.length === 1 ? 'One town' : `${towns.length} towns`}: ${listAnd(towns.slice(0, 8).map((t) => `${t.name} (${R.temperWord(this.temper(c, t.id))})`))}.`,
        `In the treasury there is ${c.coin >= 1 ? moneyText(Math.floor(c.coin)) : 'nothing'}. With the taxes ${this.laws().tax}, and the army to keep, it ${net >= 0 ? `gains ${moneyText(net)}` : `loses ${moneyText(-net)}`} a week${s.warband.own() ? `, before your own company is paid out of it (${moneyText(Math.round(s.warband.perDay() * 7))})` : ''}.`,
        foes.length ? `At war with ${listAnd(foes.map((x) => s.campaigns.name(x)))}.` : 'At peace.',
      ],
      acts: [
        ...(a ? [act('levy', `Call up ${R.LEVY.men} more for the army (${moneyText(R.LEVY.men * R.LEVY.coin)})`, a.men > a.full * R.LEVY.most ? 'There is nobody left to call.' : a.to || a.siege ? 'It must be at a town of yours.' : c.coin < R.LEVY.men * R.LEVY.coin ? 'The treasury has not got it.' : null)] : []),
        act('take', 'Take 500 copper out of the treasury', c.coin < 500 ? 'There is not so much.' : away), act('give', 'Put 500 copper into it', (this.inv?.money() ?? 0) < 500 ? 'You have not so much.' : away),
        ...towns.filter((t) => this.temper(c, t.id) >= 40).slice(0, 4).map((t) => act(`feast:${t.id}`, `A feast in ${t.name}, and a day's work forgiven (${moneyText(R.FEAST(t.pop))})`, c.coin < R.FEAST(t.pop) ? 'The treasury has not got it.' : null)),
      ],
    }, ...this.council(c, act, away), {
      title: 'The other realms', lines: [R.dreadWord(s.reign.d.dread)],
      acts: [
        ...foes.map((x) => act(`peace:${x}`, `Ask ${s.campaigns.name(x)} for a peace (${moneyText(R.PEACE(s.campaigns.townsOf(x).length))})`, c.asked !== undefined && this.now - c.asked < R.ASK_D * DAY ? 'You have asked, not long since.' : c.coin < R.PEACE(s.campaigns.townsOf(x).length) ? 'The treasury has not got it.' : null)),
        ...nb.slice(0, 5).map((x) => act(`war:${x}`, `Go to war with ${s.campaigns.name(x)}`, null, true)),
        act('down', 'Put the crown down, and walk out', null, true),
      ],
    }];
  }
  // ---- Those who hold the towns, and the law (docs/design/kingdoms.md) ----------------------------------------------------

  /** The town being looked at. */
  private at: string | null = null;
  private council(c: CrownData, act: (id: string, label: string, why?: string | null, sure?: boolean) => Act, away: string | null): Section[] {
    const s = this.s, towns = this.towns(c), all = towns.map((m) => ({ m, g: s.rule.governor(m) })), l = this.laws(), here = all.find((x) => x.m.id === this.at), money = (this.inv?.money() ?? 0);
    const out: Section[] = [{
      title: 'Those who hold the towns', lines: all.slice(0, 14).map(({ m, g }) => `${m.name}: ${g ? `${g.name}${g.kin ? `, your ${this.kin(g)}` : ''}. ${g.given} ${K.trueWord(g.loyal)}, and is ${K.skillWord(g.skill)}.` : m.id === c.seat ? 'you hold it yourself.' : 'nobody. Things are got in, or not.'}`),
      acts: towns.slice(0, 14).filter((m) => m.id !== this.at).map((m) => act(`look:${m.id}`, `${m.name}...`)),
    }];
    if (here) {
      const { m, g } = here, age = g ? Math.floor((this.now - g.born) / (365 * DAY)) : 0;
      out.push({
        title: m.name, lines: g ? [
          `${g.name}, ${age}, has held it for ${this.long(g.since)}.`, this.nature(g),
          g.seen ? (g.seen.share > 0.04 ? `When the books were last looked at, ${Math.round(g.seen.share * 100)} in the hundred had been lost on the way to you. It was put down to mice.` : 'When the books were last looked at, they were right. There was a note in them, apologising for a blot.') : 'The books have not been looked at.',
        ] : [m.id === c.seat ? 'You sit there yourself. Most of what is owed comes in, because they can see you.' : 'There is nobody to see to it.'],
        acts: [
          ...(g ? [act(`books:${m.id}`, `Have the books looked at (${moneyText(K.BOOKS)})`, money < K.BOOKS ? 'You have not so much.' : g.seen && this.now - g.seen.t < 20 * DAY ? 'It was done only lately.' : null), act(`gift:${m.id}`, `Send ${g.given} something (${moneyText(K.GIFT)}, from the treasury)`, c.coin < K.GIFT ? 'There is not so much.' : null), ...(g.seen && g.seen.share > 0.04 && !g.warned ? [act(`back:${m.id}`, `Have ${g.given} pay it back, and know that you know`)] : []), act(`none:${m.id}`, `Have ${g.given} give it up`, away, true)] : []),
          ...this.could(m).map((x) => act(`set:${m.id}|${x.g.id}`, `Give it to ${x.g.name}${x.as ? `, ${x.as}` : ''} (${K.skillWord(x.g.skill)})`, away)),
        ],
      });
    }
    out.push({
      title: 'The law', lines: K.LAW_IDS.map((id) => `${K.LAWS[id].name}: ${K.LAWS[id].opts[l[id]].is || 'as is usual.'}`),
      acts: K.LAW_IDS.flatMap((id) => Object.entries(K.LAWS[id].opts).filter(([o]) => o !== l[id]).map(([o, d]) => ({ ...act(`law:${id}:${o}`, d.label, null, true), says: this.opinions(all.map((x) => x.g), id, o) }))),
    });
    return out;
  }
  /** What those who hold the towns say to it. */
  private opinions(all: (Governor | null)[], id: K.LawId, o: string): string[] {
    const l = this.laws(), x = all.filter((g): g is Governor => !!g).map((g) => ({ g, x: K.thinks(g.v, id, o) - K.thinks(g.v, id, l[id]) })).sort((a, b) => Math.abs(b.x) - Math.abs(a.x)).slice(0, 4);
    return x.map(({ g, x: v }) => `${g.given} ${K.thinkWord(v)}.`);
  }
  private kin(g: Governor): string {
    return { spouse: g.female ? 'wife' : 'husband', child: g.female ? 'daughter' : 'son', sibling: g.female ? 'sister' : 'brother', parent: g.female ? 'mother' : 'father', friend: 'friend' }[g.kin!];
  }
  private nature(g: Governor): string {
    const v = g.v, l = [v.mercy > 40 ? 'is soft with them' : v.mercy < -15 ? 'is hard with them' : '', v.law > 45 ? 'goes by the book' : '', v.faith > 50 ? 'is always in the temple' : '', v.glory > 40 ? 'would like a statue' : '', v.gain > 35 ? 'dresses well' : '', v.honesty > 45 ? 'says what is so' : ''].filter(Boolean);
    return l.length ? `${g.given} ${listAnd(l)}.` : `There is not much said of ${g.given}.`;
  }
  private long(t: number): string {
    const d = Math.round((this.now - t) / DAY);
    return d < 60 ? `${Math.max(1, d)} day${d > 1 ? 's' : ''}` : d < 730 ? `${Math.round(d / 30)} months` : `${Math.floor(d / 365)} years`;
  }
  /** How good one would be at it, by what they know and what they are. */
  private able(learn: Record<string, number>, base: number): number {
    return Math.round(Math.max(10, Math.min(90, base + (learn.stewardship ?? 0) * 0.7 + (learn.leadership ?? 0) * 0.5 + (learn.law ?? 0) * 0.5 + (learn.trading ?? 0) * 0.3)));
  }
  /** Those who could be given a town: a husband or wife, grown children, brothers and sisters, the company, and one of the place. */
  private could(m: MarketNode): { g: Omit<Governor, 'since' | 'loyal'> & { loyal?: number }; as: string }[] {
    const s = this.s, out: { g: Omit<Governor, 'since' | 'loyal'> & { loyal?: number }; as: string }[] = [], x = s.marriage.spouse, of = (p: { id: string; name: string; given: string; female: boolean; age: number }, v: Values, skill: number, kin: Governor['kin'] | undefined, loyal: number): Omit<Governor, 'since'> => ({ id: p.id, name: p.name, given: p.given, female: p.female, born: this.now - p.age * 365 * DAY, v, skill, loyal: Math.round(Math.max(5, Math.min(95, loyal))), ...(kin ? { kin } : {}) });
    if (x && !x.apart) out.push({ g: of({ ...x.p, age: s.marriage.ageOf(x) }, valuesOf(x.p), this.able({}, 38 + valuesOf(x.p).law / 5), 'spouse', 88 - x.strain), as: x.p.female ? 'your wife' : 'your husband' });
    for (const c of s.children.list) if (s.children.age(c) >= 18 && !/^(given|away)$/.test(c.care.how)) out.push({ g: of({ id: c.id, name: `${c.given} ${c.family}`.trim(), given: c.given, female: c.female, age: s.children.age(c) }, c.v, this.able(c.learn, 24), 'child', 40 + c.bond * 0.5), as: c.female ? 'your daughter' : 'your son' });
    for (const q of s.kin.d?.siblings ?? []) if (s.children.age(q.c) >= 18 && !/^(against|told)$/.test(q.how ?? '')) out.push({ g: of({ id: q.c.id, name: `${q.c.given} ${q.c.family}`.trim(), given: q.c.given, female: q.c.female, age: s.children.age(q.c) }, q.c.v, this.able(q.c.learn, 24), 'sibling', q.at !== undefined && !q.how ? 25 : 62), as: q.c.female ? 'your sister' : 'your brother' });
    for (const c of s.company.list) if (c.sort !== 'spouse' && c.p.age >= 18) out.push({ g: of(c.p, valuesOf(c.p, c.drift), this.able({}, 30 + (c.p.means === 'rich' ? 15 : c.p.means === 'comfortable' ? 8 : 0) + valuesOf(c.p).law / 8), 'friend', 45 + s.people.opinions.of(c.p.id, this.now) * 0.5), as: 'who travels with you' });
    const r = this.rnd(`local#${m.id}#${Math.floor(this.now / (60 * DAY))}`), female = r() < 0.3, nm = personName(s.realms.realm(this.d!.realm)?.culture ?? 0, female, r), id = `local:${m.id}#${Math.floor(this.now / (60 * DAY))}`, v = valuesOf({ id, traits: [], trade: 'reeve' });
    out.push({ g: of({ id, name: nm.full, given: nm.given, female, age: 32 + Math.floor(r() * 24) }, v, Math.round(35 + r() * 35), undefined, K.TRUE.rests + v.loyalty * K.TRUE.loyal), as: 'whom they think well of there' });
    return out.filter((q) => s.rule.holds(q.g.id) === undefined);
  }
  private rules(what: string, n: string, c: CrownData, opt?: string): string {
    const s = this.s, [town, who] = n.split('|'), m = s.markets.at(town), g = m && s.rule.governor(m);
    if (what === 'look') {
      this.at = town;
      return '';
    }
    if (what === 'law') {
      const id = n as K.LawId, was = this.laws();
      for (const t of this.towns(c)) {
        const q = s.rule.governor(t);
        if (q) q.loyal = Math.max(0, Math.min(100, q.loyal + (K.thinks(q.v, id, opt!) - K.thinks(q.v, id, was[id])) * K.TRUE.law));
      }
      s.rule.enacts(c.realm, id, opt!);
      s.markets.stir();
      return `It is cried in the market. ${K.LAWS[id].opts[opt!].cried}`;
    }
    if (!m) return '';
    if (what === 'set') {
      const x = this.could(m).find((q) => q.g.id === who)!, comp = s.company.of(who), kid = s.children.list.find((q) => q.id === who);
      s.rule.sets(town, x.g);
      if (comp) s.company.sendsHome(comp, `has gone to hold ${m.name} for you`);
      if (kid) kid.care = { how: 'grown', name: m.name, since: this.now };
      for (const t of this.towns(c)) for (const q of [s.rule.governor(t)]) if (q && q.id !== who && x.g.kin && x.g.kin !== 'friend') q.loyal = Math.max(0, q.loyal + K.TRUE.others);
      return x.g.kin === 'friend' ? `"Me?" says ${x.g.given}. "I have slept in a ditch with you. You have seen what I do with a cup." There is a silence. "Is there a chair?" says ${x.g.given}.` : x.g.kin ? `${x.g.given} has it. In the other towns they have written to say how glad they are. They have all used the same word.` : `${x.g.name} kneels, and gets up again, and asks where the keys are. It is a good sign.`;
    }
    if (!g) return '';
    if (what === 'books') {
      this.inv?.pay(K.BOOKS);
      s.player?.changed();
      const k = this.gets(c, m), share = k.kept / Math.max(1, k.got + k.kept);
      g.seen = { t: this.now, share };
      if (share <= 0.04) g.loyal = Math.max(0, g.loyal + K.TRUE.caught / 2);
      else g.loyal = Math.max(0, g.loyal + K.TRUE.caught);
      return share > 0.04 ? `Your man is there three days. ${Math.round(share * 100)} in the hundred is not there, and has not been there for some time. ${g.given} gave him a very good dinner.` : `Your man is there three days, and finds nothing. ${g.given} gave him soup. ${g.given} would like to know what you had expected.`;
    }
    if (what === 'gift') {
      c.coin -= K.GIFT;
      g.loyal = Math.min(100, g.loyal + K.TRUE.gift * (1 - g.loyal / 130));
      return `It is a cup, with a deer on it. ${g.given} writes to say that it is just like a deer.`;
    }
    if (what === 'back') {
      g.warned = true;
      g.loyal = Math.max(0, g.loyal + K.TRUE.back);
      c.coin += Math.round(this.gets(c, m).kept * 20);
      return `It comes in a cart, by night, with a letter about the mice. ${g.given} will be more careful; or there will be fewer mice.`;
    }
    s.rule.sets(town, null);
    s.people.opinions.add(g.id, g.name, 'had my town taken from me', -35, this.now, 400);
    return `${g.given} takes down a picture, and looks at the place where it was, and goes.`;
  }

  act(id: string): string {
    const o = this.sections().flatMap((x) => x.acts).find((x) => x.id === id), c = this.d, [, what, ...rest] = id.split(':'), n = what === 'law' ? rest[0] : rest.join(':'), s = this.s;
    if (!o || !c) return '';
    if (o.why) return o.why;
    switch (what) {
      case 'look': case 'law': case 'set': case 'books': case 'gift': case 'back': case 'none': return this.rules(what, n, c, id.split(':')[3]);
      case 'take':
        c.coin -= 500;
        this.inv?.earn(500);
        s.player?.changed();
        return 'The treasurer writes it down. Under "what for" he writes nothing, and looks at it.';
      case 'give':
        this.inv?.pay(500);
        c.coin += 500;
        s.player?.changed();
        return 'The treasurer is so surprised that he writes it in the wrong column.';
      case 'levy': {
        const a = s.command.army()!;
        c.coin -= R.LEVY.men * R.LEVY.coin;
        a.spirit = Math.max(5, Math.round((a.spirit * a.men + 45 * R.LEVY.men) / (a.men + R.LEVY.men)));
        a.men += R.LEVY.men;
        for (const t of this.towns(c)) c.temper[t.id] = Math.min(100, this.temper(c, t.id) + R.LEVY.temper);
        return 'They come in by families, and are sorted into those who have shoes. In the towns there are a hundred doors with somebody standing in them.';
      }
      case 'feast': {
        const t = this.towns(c).find((x) => x.id === n)!;
        c.coin -= R.FEAST(t.pop);
        c.temper[n] = Math.max(0, this.temper(c, n) + R.TEMPER.feast);
        return `There is an ox, and a barrel for every street. In the evening they sing something about you in ${t.name}. It is not entirely rude.`;
      }
      case 'peace': return this.peace(c, Number(n));
      case 'war':
        s.realms.war(c.realm, Number(n));
        s.reign.dreads(6);
        return 'A herald goes, with a letter. It is a good letter. He asks whether there will be an answer, and you say that there will, and that he will see it from some way off.';
      case 'down':
        this.falls(`You put it on the table, and go out by the kitchen. By evening they have noticed. By the end of the week it is as if there had never been ${an(c.name)}, but for the red cloth.`, true);
        return 'You go out by the kitchen.';
    }
    return '';
  }
  private peace(c: CrownData, x: number): string {
    const s = this.s, mine = s.command.army()?.men ?? 0, theirs = s.campaigns.d.armies.filter((a) => a.realm === x).reduce((t, a) => t + a.men, 0), w = s.realms.wars.find((y) => (y.a.includes(x) && y.d.includes(c.realm)) || (y.d.includes(x) && y.a.includes(c.realm)));
    c.asked = this.now;
    c.coin -= R.PEACE(s.campaigns.townsOf(x).length);
    if (!w || this.rnd(`peace#${Math.floor(this.now)}`)() >= R.peaceFor(mine, theirs, (this.now - w.since) / (30 * DAY))) return 'Your man comes back on a different horse. They have kept the present, and the other horse, and they say no.';
    s.realms.settles(w, c.realm, x);
    s.reign.dreads(-20);
    return `It is signed in a barn on the border, on a barrel. ${cap(s.campaigns.name(x))} calls you by your title, once, and quickly, as one takes medicine. It is peace.`;
  }

  /** Each hour: the weeks gone by, and whether there is a realm still. */
  tick(): void {
    const c = this.d, s = this.s;
    if (!c || !s.markets.nodes) return;
    // (There is no charge in one's own towns: the watch is one's own.)
    for (const t of this.towns(c)) if (s.law.wanted(t.id)) s.law.served(t.id);
    while (this.d === c && this.towns(c).length && this.now - c.week >= 7 * DAY) {
      c.week += 7 * DAY;
      this.week(c);
    }
    if (this.d === c && !this.towns(c).length) this.falls(`${cap(s.campaigns.name(c.realm))} has no towns left, and you have nothing to be the head of. It was ${Math.max(1, Math.round((this.now - c.since) / DAY))} days. There have been shorter ones.`);
  }
  private week(c: CrownData): void {
    const s = this.s, r = this.rnd(`week#${Math.floor(c.week / DAY)}`), war = s.realms.atWar(c.realm), a = s.command.army();
    c.coin += this.net(c);
    // (The wanderer's own men first: they are the nearer.)
    const b = s.warband.own(), pay = b ? Math.min(Math.max(0, c.coin), s.warband.owed()) : 0;
    if (b && pay) {
      b.paidTo += (pay / Math.max(1, s.warband.perDay())) * DAY;
      c.coin -= pay;
    }
    if (c.coin < 0) {
      c.coin = 0;
      if (a) {
        a.men = Math.round(a.men * 0.94);
        a.spirit = Math.max(5, a.spirit - 6);
      }
      s.game.say(`There is nothing in the treasury of ${s.campaigns.name(c.realm)}. The army has been told that it will be paid next week. It was told that last week.`, undefined, 'hurt');
    }
    for (const t of [...this.towns(c)]) {
      const l = this.laws(), g = s.rule.governor(t), v = this.temper(c, t.id) + K.LAW_IDS.reduce((q, id) => q + K.LAWS[id].opts[l[id]].temper, 0) + (g ? K.keeps(g.v, g.skill) : t.id === c.seat ? 0 : K.NOBODY.temper) + (war ? R.TEMPER.war : 0);
      if (g && this.keeps(c, t, g, l, r)) return;
      c.temper[t.id] = Math.max(0, Math.min(100, v + (R.TEMPER.rests - v) * R.TEMPER.drift));
      // (An army lying in it keeps it quiet.)
      if (c.temper[t.id] < R.TEMPER.rises || (a && a.at === t.id && !a.to) || r() >= R.TEMPER.chance * K.COWED[l.justice]) continue;
      delete c.temper[t.id];
      return s.campaigns.rises(t);
    }
  }
  /** A week of one who holds a town: how true they are; whether they have died; and whether they have gone over, and the town with them. */
  private keeps(c: CrownData, m: MarketNode, g: Governor, l: K.Laws, r: () => number): boolean {
    const s = this.s, like = g.kin === 'friend' || g.kin === 'spouse' ? s.people.opinions.of(g.id, this.now) / 6 : 0, rests = K.TRUE.rests + g.v.loyalty * K.TRUE.loyal + K.thinksAll(g.v, l) * K.TRUE.law + (g.kin && g.kin !== 'friend' ? K.TRUE.kin : 0) + like;
    g.loyal = Math.max(0, Math.min(100, g.loyal + (rests - g.loyal) * K.TRUE.moves));
    if (s.people.dead.has(g.id) || r() < dies(Math.floor((this.now - g.born) / (365 * DAY))) / 52) {
      s.rule.sets(m.id, null);
      s.game.say(`${g.name}, who held ${m.name} for you, is dead. They would like to know who it is to be now. (Shift+J.)`);
      return false;
    }
    if (m.id === c.seat || g.loyal >= K.TRUE.turns || r() >= K.TRUE.chance) return false;
    const to = s.campaigns.d.held[m.id]?.was;
    delete s.rule.d.gov[m.id];
    delete c.temper[m.id];
    s.game.say(`${g.name} has opened the gates of ${m.name}${to !== undefined ? ` to ${s.campaigns.name(to)}` : ''}. There was a letter. It says that it was nothing to do with you, and then, for two pages, what it was.`, undefined, 'hurt');
    s.campaigns.rises(m);
    return true;
  }
  private falls(said: string, left = false): void {
    const c = this.d!, s = this.s;
    s.soldiering.uncrowned();
    if (left) for (const t of [...this.towns(c)]) s.campaigns.rises(t);
    delete s.campaigns.d.crown;
    s.rule.d.gov = {};
    this.inv?.earn(Math.floor(c.coin * 0.3));
    this.d = null;
    s.reign.d.comes = this.now + 4 * DAY;
    s.game.say(said, undefined, 'hurt');
  }

  known(): { id: string; name: string; who: string; word: string; lines: string[] }[] {
    return this.d ? [{ id: 'crown', name: this.d.name, who: 'yours', word: '', lines: this.sections()[0].lines }] : [];
  }

  export(): CrownData | undefined {
    return this.d ? (JSON.parse(JSON.stringify(this.d)) as CrownData) : undefined;
  }
  import(d: CrownData | undefined): void {
    this.d = d ? (JSON.parse(JSON.stringify(d)) as CrownData) : null;
    this.at = null;
    if (!this.d) return;
    // (From before the towns had somebody to hold them, and the laws were the same for every realm.)
    this.d.seat ??= this.s.campaigns.d.born.find((b) => b.id === this.d!.realm)?.town;
    if (this.d.tax) this.s.rule.enacts(this.d.realm, 'tax', this.d.tax);
    delete this.d.tax;
  }
}
