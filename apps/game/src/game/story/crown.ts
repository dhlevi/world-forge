/**
 * A realm of the wanderer's own (docs/design/great-foes.md, A crown; rules/reign.ts, its numbers): begun in a town they have taken
 * (game/story/reign.ts). It is a realm like the others (game/war/campaigns.ts, game/economy/realms.ts), and is at war from its first day with
 * the one it was part of. Its army is theirs to send about (game/war/command.ts), when it has a war to have one for. Its towns pay, are kept
 * quiet or are not, and rise; and when the last of them is gone it is over.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { moneyText } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import * as R from '../../rules/reign';
import { cap, DAY, listAnd } from '../../util';
import type { MarketNode } from '../../worker/protocol';
import type { PlaySession } from '../session';
import type { Army } from '../war/campaigns';
import type { Act, Section } from '../war/warband';

export interface CrownData {
  realm: number;
  name: string;
  since: number;
  coin: number;
  tax: R.Tax;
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
    this.d = { realm, name, since: this.now, coin, tax: 'fair', temper: { [t.id]: R.TEMPER.taken }, week: this.now };
    s.soldiering.crowned(realm);
    s.law.pardon('outlawry');
    s.reputation.deed('warrior', 15, 6);
    return true;
  }
  /** An army is raised for it: it is the wanderer's to lead (game/war/campaigns.ts). */
  private musters(a: Army): void {
    if (a.realm !== this.d?.realm) return;
    this.s.command.holds(a);
    this.s.soldiering.leads(a.id);
    this.s.game.say(`${cap(this.s.campaigns.name(a.realm))} has an army: ${(Math.round(a.men / 50) * 50).toLocaleString()} of them, at ${this.s.markets.at(a.at)?.name ?? 'the town'}, in a great many kinds of hat. They are waiting to be told. (Shift+J.)`);
  }
  private towns(c: CrownData): MarketNode[] {
    return this.s.campaigns.townsOf(c.realm);
  }
  private temper(c: CrownData, id: string): number {
    return (c.temper[id] ??= R.TEMPER.taken);
  }
  private net(c: CrownData): number {
    return this.towns(c).reduce((t, m) => t + R.taxWeek(m.pop, c.tax), 0) - Math.round((this.s.command.army()?.men ?? 0) * R.KEEP);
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
        `In the treasury there is ${c.coin >= 1 ? moneyText(Math.floor(c.coin)) : 'nothing'}. With the taxes ${c.tax}, and the army to keep, it ${net >= 0 ? `gains ${moneyText(net)}` : `loses ${moneyText(-net)}`} a week${s.warband.own() ? `, before your own company is paid out of it (${moneyText(Math.round(s.warband.perDay() * 7))})` : ''}.`,
        foes.length ? `At war with ${listAnd(foes.map((x) => s.campaigns.name(x)))}.` : 'At peace.',
      ],
      acts: [
        ...(['light', 'fair', 'hard'] as const).filter((t) => t !== c.tax).map((t) => act(`tax:${t}`, `Make the taxes ${t}`)),
        ...(a ? [act('levy', `Call up ${R.LEVY.men} more for the army (${moneyText(R.LEVY.men * R.LEVY.coin)})`, a.men > a.full * R.LEVY.most ? 'There is nobody left to call.' : a.to || a.siege ? 'It must be at a town of yours.' : c.coin < R.LEVY.men * R.LEVY.coin ? 'The treasury has not got it.' : null)] : []),
        act('take', 'Take 500 copper out of the treasury', c.coin < 500 ? 'There is not so much.' : away), act('give', 'Put 500 copper into it', (this.inv?.money() ?? 0) < 500 ? 'You have not so much.' : away),
        ...towns.filter((t) => this.temper(c, t.id) >= 40).slice(0, 4).map((t) => act(`feast:${t.id}`, `A feast in ${t.name}, and a day's work forgiven (${moneyText(R.FEAST(t.pop))})`, c.coin < R.FEAST(t.pop) ? 'The treasury has not got it.' : null)),
      ],
    }, {
      title: 'The other realms', lines: [R.dreadWord(s.reign.d.dread)],
      acts: [
        ...foes.map((x) => act(`peace:${x}`, `Ask ${s.campaigns.name(x)} for a peace (${moneyText(R.PEACE(s.campaigns.townsOf(x).length))})`, c.asked !== undefined && this.now - c.asked < R.ASK_D * DAY ? 'You have asked, not long since.' : c.coin < R.PEACE(s.campaigns.townsOf(x).length) ? 'The treasury has not got it.' : null)),
        ...nb.slice(0, 5).map((x) => act(`war:${x}`, `Go to war with ${s.campaigns.name(x)}`, null, true)),
        act('down', 'Put the crown down, and walk out', null, true),
      ],
    }];
  }
  act(id: string): string {
    const o = this.sections().flatMap((x) => x.acts).find((x) => x.id === id), c = this.d, [, what, n] = id.split(':'), s = this.s;
    if (!o || !c) return '';
    if (o.why) return o.why;
    switch (what) {
      case 'tax':
        c.tax = n as R.Tax;
        return `It is cried in the market. ${n === 'light' ? 'There is some cheering, and then somebody asks what the catch is.' : n === 'hard' ? 'Nobody says anything. They are all looking at the crier, who is not paid for this.' : 'Everybody complains, and nobody means it.'}`;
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
        this.falls(`You put it on the table, and go out by the kitchen. By evening they have noticed. By the end of the week it is as if there had never been a ${c.name}, but for the red cloth.`, true);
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
      const v = this.temper(c, t.id) + R.TAX[c.tax].temper + (war ? R.TEMPER.war : 0);
      c.temper[t.id] = Math.max(0, Math.min(100, v + (R.TEMPER.rests - v) * R.TEMPER.drift));
      // (An army lying in it keeps it quiet.)
      if (c.temper[t.id] < R.TEMPER.rises || (a && a.at === t.id && !a.to) || r() >= R.TEMPER.chance) continue;
      delete c.temper[t.id];
      return s.campaigns.rises(t);
    }
  }
  private falls(said: string, left = false): void {
    const c = this.d!, s = this.s;
    s.soldiering.uncrowned();
    if (left) for (const t of [...this.towns(c)]) s.campaigns.rises(t);
    delete s.campaigns.d.crown;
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
  }
}
