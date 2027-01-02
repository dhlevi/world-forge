/**
 * Trying things out (from play, 31 December 2026: "not sure it'd be quick unless there's a manual trigger"): what comes slowly, or far off,
 * brought about at once, for the window of screens/testing.ts (F8). It changes the game it is used in, for good.
 */
import { Health } from '../actors/health';
import { Inventory } from '../actors/items/inventory';
import { itemName, makeItem, type Item } from '../actors/items/item';
import { FEY, type FeyKind } from '../rules/fey';
import { CALLS, LIVINGS } from '../rules/livings';
import { TRACES, type TraceKind } from '../rules/traces';
import { background } from '../app/errors';
import type { EventKind } from './events';
import { KINDS } from '../rules/menace';
import { KEYS } from '../rules/cataclysm';
import type { CataclysmKind } from '../rules/cataclysm-kinds';
import { cap, DAY } from '../util';
import { needsMet, passDays } from './meanwhile';
import type { PlaySession } from './session';
import type { Menace } from './story/menaces';
import type { Seen } from '../rules/values';

export interface Trial {
  id: string;
  label: string;
  why?: string | null;
}
export interface TrialGroup {
  name: string;
  now: string;
  trials: Trial[];
}
/** Set down so far (degrees of latitude, some sixty metres) south of a place, not upon it. */
const SHORT = 0.0006;

export class Testing {
  constructor(private readonly s: PlaySession) {}

  private get warlord(): Menace | undefined {
    const [lon, lat] = this.s.travel.party();
    return this.s.menaces.active().filter((m) => !m.mine).sort((a, b) => Math.hypot(a.town.lon - lon, a.town.lat - lat) - Math.hypot(b.town.lon - lon, b.town.lat - lat))[0];
  }

  groups(): TrialGroup[] {
    const s = this.s, c = s.cataclysm.d.now, m = this.warlord, none = 'There is none yet.', nodes = s.markets.nodes ? null : 'The towns of the world are still being reckoned.';
    const stages = (kind: CataclysmKind, name: string): Trial[] => [1, 2, 3, 4, 5].map((n) => ({ id: `end:${kind}:${n}`, label: `${name}, stage ${n}`, why: nodes }));
    return [
      {
        name: 'The end of the world', now: c ? `${cap(c.name)}, by ${c.town.name}: stage ${c.stage + 1} of 5, reaching ${Math.round(s.cataclysm.reach(c))} km. You know ${s.cataclysm.keys(c)} of its five keys.` : `None at work.${s.cataclysm.d.next !== undefined ? ` The next is due in ${Math.max(0, Math.round(s.cataclysm.d.next - s.game.time / DAY))} days.` : ''}`,
        trials: [...stages('winter', 'Endless winter'), ...stages('dead', 'Empire of the dead'), ...stages('blight', 'Blight'), ...stages('god', 'Waking god'),
          { id: 'end:keys', label: 'Know all five keys', why: c ? null : none }, { id: 'end:heart', label: 'Go to its heart', why: !c ? none : c.stage < 1 ? 'There is nothing there in the first stage.' : null }, { id: 'end:town', label: 'Go to the town by it', why: c ? null : none },
          { id: 'end:fell', label: 'Go to a town that has fallen', why: c?.fallen?.length ? null : 'None has. (From stage 4, one every twelve days; or make the town by it fall.)' }, { id: 'end:falls', label: 'Make the town by it fall', why: c ? null : none },
          { id: 'end:over', label: 'End it, as if you had', why: c ? null : none }],
      },
      {
        name: 'Right and wrong', now: s.conscience.words().join(' '),
        trials: ([['theft', 'A theft'], ['cruelty', 'A prisoner killed'], ['burning', 'A village burnt'], ['betrayal', 'A friend betrayed'], ['mercy', 'A man let live']] as const).map(([id, label]) => ({ id: `values:${id}`, label: `${label}, as they would all take it` })),
      },
      {
        name: 'Love and marriage', now: s.marriage.words() ?? 'You are not married.',
        trials: [{ id: 'mr:love', label: 'Somebody near is taken with you' }, { id: 'mr:wed', label: 'Married, to somebody near', why: s.marriage.spouse ? 'You are married.' : null }, ...([['away', 'Forty days away from them'], ['other', 'They have found somebody else'], ['leave', 'They have had enough']] as const).map(([id, label]) => ({ id: `mr:${id}`, label, why: s.marriage.spouse ? null : 'You are not married.' }))],
      },
      {
        name: 'Children', now: s.children.words() ?? 'You have none.',
        trials: ([['carry', 'One on the way'], ['born', 'It comes'], ['child', 'A child of five, taken in'], ['older', 'Three years older'], ['ask', 'Something to ask'], ['back', 'One given up comes to find you'], ['sore', 'A brother or sister comes about it']] as const).map(([id, label]) => ({ id: `ch:${id}`, label })),
      },
      {
        name: 'Who rules here', now: s.rule.trial('who'),
        trials: ([['dies', 'The ruler of this country dies'], ['two', 'Two who would rule it, and a war']] as const).map(([id, label]) => ({ id: `rl:${id}`, label, why: nodes })),
      },
      {
        name: 'A settlement', now: ((h) => (h ? `${s.village.name(h)}: ${s.neighbours.of(h.id).length} households; the land would keep ${s.village.keeps(h)}.` : 'You have no homestead.'))(s.village.here() ?? s.homesteads.list[0]),
        trials: ([['grow', 'Three more households'], ['build', 'What is being built is done'], ['town', 'A town, at once'], ['box', 'Eight hundred in the box'], ['rival', 'Merchants come about prices'], ['wall', 'They talk of a wall'], ['temple', 'A priest asks for ground'], ['claim', 'The realm asks whose it is'], ['men', 'The realm\'s men, for one who refused']] as const).map(([id, label]) => ({ id: `vl:${id}`, label, why: s.homesteads.list.length ? null : 'You have no homestead.' })),
      },
      {
        name: 'A warlord', now: m ? `${m.who.name}, called ${m.who.by}, about ${m.town.name}: ${s.menaces.step(m).word}. Strength ${Math.round(m.strength)}.${m.serve && !m.serve.over ? ` You serve him: trust ${m.serve.trust}.` : ''}` : 'None at work near you.',
        trials: [
          { id: 'war:begin', label: 'One rises near here', why: nodes ?? (m ? 'There is one already.' : null) }, { id: 'war:step', label: 'On to the next step', why: !m ? none : m.step >= KINDS[m.kind].steps.length ? 'He has the town.' : null },
          { id: 'war:camp', label: 'Go to a captain\'s camp', why: m?.camps.some((x) => x.id !== 'seat' && x.broken === undefined) ? null : none }, { id: 'war:seat', label: 'Go to his hold', why: m ? null : none },
          { id: 'war:ask', label: 'Have his men let you by', why: m ? null : none }, ...[30, 65, 90].map((n) => ({ id: `war:trust:${n}`, label: `Trusted ${n} (${n === 30 ? 'sworn' : n === 65 ? 'captain' : 'right hand'})`, why: m?.serve && !m.serve.over ? null : 'You are not in his service.' })),
        ],
      },
      {
        name: 'The realms at war', now: `${s.campaigns.d.armies.length} armies in the field in the world; ${Object.keys(s.campaigns.d.held).length} towns have changed hands. ${s.campaigns.known().map((x) => x.name).join('; ') || 'No war here'}.`,
        trials: [{ id: 'realm:war', label: 'War with a neighbour', why: nodes }, { id: 'realm:siege', label: 'The nearest town besieged', why: nodes }, { id: 'realm:fall', label: 'It falls', why: nodes }, { id: 'realm:sack', label: 'It falls, and is sacked', why: nodes }, { id: 'serve:camp', label: 'Go to the nearest army\'s camp', why: s.campaigns.d.armies.length ? null : 'There is no army.' }, { id: 'serve:join', label: 'A soldier in that army', why: s.campaigns.d.armies.length ? null : 'There is no army.' }, { id: 'serve:joins', label: 'A sergeant in it', why: s.campaigns.d.armies.length ? null : 'There is no army.' }, { id: 'serve:captain', label: 'A captain in it, with a company', why: s.campaigns.d.armies.length ? null : 'There is no army.' }, { id: 'serve:marshal', label: 'Its marshal', why: s.campaigns.d.armies.length ? null : 'There is no army.' }, { id: 'serve:company', label: 'A company of your own, 40 men', why: s.warband.b ? 'You have one.' : null }, { id: 'serve:wagons', label: 'Its wagons due tomorrow', why: s.warband.b?.wagons ? null : 'No realm feeds your company.' }, { id: 'serve:unpaid', label: 'Ten weeks unpaid', why: s.warband.b ? null : 'You have no company.' }, { id: 'serve:grudge', label: 'Those who were not paid come now', why: s.warband.d.grudges.length ? null : 'There are none.' }, { id: 'reign:offer', label: 'The warlord\'s men come to you', why: s.menaces.active().some((x) => !x.mine) ? null : none }, { id: 'reign:town', label: 'The town you are upon is yours', why: s.reign.mine() ? null : 'You hold no roads.' }, { id: 'reign:sent', label: 'Somebody comes for the price on you' }, { id: 'reign:column', label: 'Everybody comes for you, soldiers too', why: s.reign.mine() ? null : 'You hold no roads.' }, { id: 'reign:betray', label: 'One of those nearest you turns', why: s.reign.d.near.length ? null : 'There is nobody near you.' }, { id: 'serve:battle', label: 'A battle, now', why: s.soldiering.d.v ? null : 'You are in no army.' }, { id: 'serve:storm', label: 'The nearest besieged town stormed, now' }, { id: 'serve:merit', label: 'Deeds and good opinion in it', why: s.soldiering.d.v ? null : 'You are in no army.' }, { id: 'serve:away', label: 'Six days gone without leave', why: s.soldiering.d.v ? null : 'You are in no army.' }],
      },
      {
        name: 'The fey', now: !s.fey.here ? 'There are none in a world of humankind alone.' : `Seelie ${Math.round(s.fey.d.seelie)}, Unseelie ${Math.round(s.fey.d.unseelie)}. Bargains: ${s.fey.d.deals.length}.`,
        trials: !s.fey.here ? [] : [...(Object.keys(FEY) as FeyKind[]).map((k) => ({ id: `fey:${k}`, label: `Meet ${/^[aeiou]/.test(k) ? 'an' : 'a'} ${s.fey.formOf(`fey:${k}`)!.name}`, why: s.state.mode === 'local' ? null : 'Go down to the ground first.' })),
          ...(['seelie', 'unseelie'] as const).flatMap((c) => [50, 0, -50].map((n) => ({ id: `fey:${c}:${n}`, label: `${cap(c)} regard ${n}` }))), ...(['seelie', 'unseelie'] as const).map((c) => ({ id: `fey:hall:${c}`, label: `A village of the ${cap(c)}, about you`, why: s.state.mode === 'local' && s.game.z === null ? null : 'Go down to the open ground first.' })), { id: 'fey:kept', label: 'Let a year and a day be up', why: s.fey.d.deals.some((x) => !x.over) ? null : 'You have no word to keep.' }],
      },
      {
        name: 'Maps', now: `${Math.round(s.survey.about(30).km2)} km² surveyed within thirty kilometres of you.`,
        trials: [{ id: 'map:case', label: 'A mapmaker\'s case' }, ...[8, 20, 45].map((n) => ({ id: `map:survey:${n}`, label: `The country surveyed, ${n} km about` })), ...(['guild', 'library'] as const).map((x) => ({ id: `map:copy:${x}`, label: `Copies such as a ${x} sells` })), { id: 'map:old', label: 'An old map' }],
      },
      {
        name: 'Events, and what they leave', now: `You live by ${s.living.by().map((k) => LIVINGS[k].name).join(', ') || 'nothing in particular, so far'}. ${s.traces.list.length} things left about the country.`,
        trials: [...(Object.keys(TRACES) as TraceKind[]).map((k) => ({ id: `left:${k}`, label: cap(TRACES[k].name), why: s.state.mode === 'local' && s.game.z === null ? null : 'Go down to the open ground first.' })), ...(['cart', 'fire', 'wounded', 'wolfboy', ...Object.values(CALLS).map((c) => c.kind)] as const).map((k) => ({ id: `ev:${k}`, label: `Event: ${k}`, why: s.state.mode !== 'local' ? 'Go down to the ground first.' : s.events.pressing() ? 'There is one on already.' : null })), { id: 'ev:over', label: 'Have it end now, unanswered', why: s.events.pressing() ? null : 'There is none on.' }],
      },
      { name: 'You, and time', now: `Day ${Math.floor(s.game.time / DAY) + 1}.`, trials: [{ id: 'you:well', label: 'Fed, rested and whole' }, { id: 'you:coin', label: '500 copper' }, ...(['horse', 'pony', 'camel', 'reindeer'] as const).map((k) => ({ id: `mount:${k}`, label: `A ${k}, saddled`, why: s.state.mode === 'local' && s.game.z === null ? null : 'Go down to the open ground first.' })), ...[1, 7, 30, 120].map((n) => ({ id: `you:days:${n}`, label: n === 1 ? 'A day passes' : `${n} days pass` })), ...[30, 65, 90].map((n) => ({ id: `you:grave:${n}`, label: `The one behind it trusts you ${n}`, why: s.cataclysm.master.serving() ? null : 'You are not in his service.' }))] },
    ];
  }

  /** Does one. Returns what came of it. */
  run(id: string): string {
    const s = this.s, t = this.groups().flatMap((g) => g.trials).find((x) => x.id === id), [what, a, b] = id.split(':'), c = s.cataclysm.d.now, m = this.warlord;
    if (!t || t.why) return t?.why ?? '';
    if (what === 'realm') return s.campaigns.trial(a);
    if (what === 'reign') return s.reign.trial(a);
    if (what === 'vl') return s.village.trial(a);
    if (what === 'mr') return s.marriage.trial(a);
    if (what === 'rl') return s.rule.trial(a);
    if (what === 'ch') return s.children.trial(a);
    if (what === 'values') {
      // (Nothing is done but what people make of it; the six hours between are let go by.)
      s.game.time += 6 * 3600 + 1;
      s.did(a as Seen);
      return 'As if it were done. See what is said.';
    }
    if (what === 'serve') return s.soldiering.trial(a);
    if (what === 'mount') return `${s.riding.words(s.train.add(a as 'horse')).join(' ')} (Shift+T to ride.)`;
    if (what === 'end') {
      if (b) return s.cataclysm.to(Number(b), a as CataclysmKind);
      if (!c) return '';
      switch (a) {
        case 'keys': return (s.cataclysm.shown(c, KEYS), 'You know all there is to know of it.');
        case 'heart': return this.go(c.heart.lon, c.heart.lat, `the heart of ${c.name}`);
        case 'town': return this.go(c.town.lon, c.town.lat, c.town.name);
        case 'falls': return (s.cataclysm.falls(c, c.town), `${c.town.name} has fallen.`);
        case 'fell': return this.go(c.fallen![c.fallen!.length - 1].lon, c.fallen![c.fallen!.length - 1].lat, c.fallen![c.fallen!.length - 1].name);
        case 'over': return (s.cataclysm.end(c, 'you', 'you'), 'It is over.');
      }
    }
    if (what === 'map') {
      const put = (list: Item[]): string => (s.game.ground.put(s.game.px, s.game.py, list), `At your feet: ${list.map((i) => itemName(i, true)).join(', ')}.`);
      if (a === 'survey') return (s.survey.trial(Number(b)), 'It is set down.');
      if (a === 'copy') return put(s.survey.wares(b as 'guild', () => s.game.dice.random()));
      return put([makeItem(a === 'old' ? 'old_map' : 'mapmakers_case')]);
    }
    if (what === 'left') return (s.traces.leave(a as TraceKind, { x: s.game.px + 6, y: s.game.py }, { known: true, who: 'Arn' }), 'There, a few paces to the east, and on the travel map.');
    if (what === 'ev') {
      if (a === 'over') return ((s.events.end(s.events.pressing()!), s.redraw()), 'They have gone.');
      background(s.events.sendFor(a as EventKind, s.events.where()), 'an event');
      return 'They are on their way.';
    }
    if (what === 'fey') {
      if (a === 'kept') {
        for (const x of s.fey.d.deals) if (!x.over) x.until = s.game.time;
        return (s.fey.tick(s.game.time), 'It is up.');
      }
      if (a === 'hall') return s.fey.courts.trial(b as 'seelie');
      if (b !== undefined) return ((s.fey.d[a as 'seelie'] = Number(b)), (s.fey.d.known = true), `So they think of you.`);
      const g = s.game, r = s.fey.bring(`fey:${a}:trial${Math.floor(g.time)}`, { x: g.px, y: g.py, z: g.z }, 2, 4);
      return r ? `There is one beside you. (${cap(s.fey.courtOf(r.p.id))}.)` : 'There is no room for one here.';
    }
    if (what === 'war') {
      if (a === 'begin') {
        const x = s.menaces.begin() ?? s.menaces.begin([0, 500]);
        return x ? `${x.who.name}, called ${x.who.by}, about ${x.town.name}.` : 'There is no town near enough.';
      }
      if (!m) return '';
      switch (a) {
        case 'step': return ((m.next = s.game.time), s.menaces.tick(s.game.time), m.over ? 'That was the end of him.' : `Now: ${s.menaces.step(m).word}.`);
        case 'camp': {
          const x = m.camps.find((y) => y.id !== 'seat' && y.broken === undefined)!;
          return this.go(x.lon, x.lat, x.name);
        }
        case 'seat': return this.go(m.camps[0].lon, m.camps[0].lat, m.camps[0].name);
        case 'ask': return ((m.asked = s.game.time), (m.known = true), 'For ten days they will let you up to their fires.');
        case 'trust': return ((m.serve!.trust = Number(b)), `Trust ${b}. (The rank is told with the next work done.)`);
      }
    }
    switch (a) {
      case 'well': return (this.well(), 'You are as well as you have ever been.');
      case 'coin': return (s.player?.get(Inventory)?.earn(500), s.player?.changed(), 'It is in your purse.');
      case 'grave': return ((s.cataclysm.master.serving()!.trust = Number(b)), `Trust ${b}. (The rank is told with the next work done.)`);
      case 'days':
        // (The world's clocks a day at a time; the wanderer none the worse for it.)
        passDays(s, Number(b), () => this.well());
        return `It is day ${Math.floor(s.game.time / DAY) + 1}.`;
    }
    return '';
  }
  private well(): void {
    const s = this.s, p = s.player, h = p?.get(Health);
    if (!p) return;
    needsMet(s);
    if (h) h.d = Health.fresh(h.d.kg ?? 70);
    h?.setNow(s.game.time);
    s.cast.setClock(s.game.time);
    p.changed();
  }
  private go(lon: number, lat: number, name: string): string {
    const s = this.s, held = s.heldWhy();
    if (held) return held;
    s.toTravelAt(lon, lat - SHORT, { quiet: true });
    s.toLocalAt(lon, lat - SHORT);
    return `You are by ${name}, a little to the south of it.`;
  }
}
