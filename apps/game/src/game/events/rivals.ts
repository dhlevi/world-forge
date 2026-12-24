/**
 * Another in the trade, met (docs/design/quests.md, Rivals; game/rivals.ts, rules/rivals.ts): on the road, by a town's board, or at the very
 * place the wanderer has come to for the same work; and one who did not come back, found lying where they went.
 *
 * What may be said to one: what they are at; and of a job both are after, a wager on who is first, going in together for half the pay,
 * paying them to stand aside, sending them the wrong way (Deception), or warning them off (Intimidation). One with nothing in hand may
 * be hired. One with a score to settle does not stop to talk.
 */
import { check } from '../../actors/checks';
import { moneyText } from '../../actors/components/index';
import { healthOf } from '../../world/folk-fight';
import { Inventory } from '../../actors/items/inventory';
import { makeItem } from '../../actors/items/item';
import { ASIDE, BENTS, dayWage, HIRES, JOINS, MANNERS, MISLED_D, WAGER } from '../../rules/rivals';
import { cap, chebXY } from '../../util';
import type { Resident } from '../../world/population';
import type { QuestOption } from '../quests';
import type { EventData, EventPerson, Events } from '../events';
import type { EventKindDef } from './kind';

const DAY = 86400;
const keyOf = (e: EventData): string => e.tie ?? '';
const jobOf = (ev: Events, e: EventData) => {
  const j = ev.s.rivals.jobOf(keyOf(e));
  return j?.mine ? j : undefined;
};
/** Theirs to hand: what one of their bent goes about with. */
function arm(r: Resident, gear: string[]): void {
  const inv = r.actor.get(Inventory);
  if (!inv || inv.held('right')) return;
  for (const [i, d] of gear.entries()) {
    const it = makeItem(d, { quality: 'common' });
    if (i ? /shield/.test(d) ? inv.put(it, { at: 'hand', hand: 'left' }) : /coat|jerkin/.test(d) && !inv.worn().some((w) => w.def === d) ? inv.put(it, { at: 'worn' }) : true : inv.put(it, { at: 'hand', hand: 'right' })) inv.stow(it);
  }
}

/** One met before and not yet out of the world: in sight, they are met already; else taken up afresh. */
function already(ev: Events, id: string): boolean {
  const r = ev.resident(id), g = ev.s.game;
  if (!r) return false;
  if (r.present && !r.gone && r.z === g.z && chebXY(r.x, r.y, g.px, g.py) <= 30) return true;
  ev.s.people.drop(r);
  return false;
}

export const ADVENTURER: EventKindDef = {
  async place(ev, e, say) {
    const s = ev.s, g = s.game, rv = s.rivals, met = rv.toMeet(e.seed);
    if (!met || already(ev, rv.one(met.key).id)) return false;
    e.tie = met.key;
    const one = rv.one(met.key), k = rv.rec(met.key), x: EventPerson = { part: 'rival', p: rv.person(met.key) }, again = !!k.met;
    e.people.push(x);
    const fight = k.grudge && rv.regard(met.key) <= -10, r = ev.setDown(e, x, met.there ? 6 : 10, met.there ? 14 : 20, !met.there || fight);
    if (!r) return false;
    arm(r, BENTS[one.bent].gear);
    for (let i = 1; i < one.band; i++) {
      const m: EventPerson = { part: 'mate', p: await ev.folk('mate', BENTS[one.bent].trade, { rough: true }) };
      m.p.skill = Math.max(20, one.skill - 12);
      const rm = s.people.summon(m.p, g, { x: r.x, y: r.y, z: null }, 1, 3, () => g.dice.random());
      if (!rm) continue;
      e.people.push(m);
      m.p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at: { x: rm.x, y: rm.y, z: null } }];
      arm(rm, BENTS[one.bent].gear);
    }
    k.met = g.time;
    k.heard = true;
    s.people.opinions.learn(one.id, one.name, ['name', 'trade'], g.time);
    if (fight) {
      e.done = 'fight';
      k.grudge = undefined;
      for (const y of e.people) {
        const ry = ev.resident(y.p.id);
        if (!ry) continue;
        s.strife.start(ry, one.manner === 'grim' ? 'kill' : 'brawl', 'player', g.time);
        // (Of their beginning, not the wanderer's.)
        if (ry.fight) ry.fight.began = true;
      }
      say(`${rv.called(met.key)}, comes at you ${ev.dir(r).replace('to the', 'from the')}. "You and I have something to settle."`);
      return true;
    }
    const j = rv.jobOf(met.key), mates = one.band > 1 ? `, with ${one.band === 2 ? 'a companion' : 'two companions'}` : '';
    say(met.there ? `Somebody is here before you, ${ev.dir(r)}: ${rv.called(met.key)}${mates}. ${one.female ? 'She' : 'He'} is here for what you are here for.`
      : again ? `You know that walk. ${cap(rv.called(met.key))}${mates}, ${ev.dir(r)}, raises a hand${rv.regard(met.key) <= -12 ? ', and lowers it again on seeing who it is' : ''}.`
        : `${cap(rv.called(met.key))}, ${BENTS[one.bent].word}${mates}, is ${ev.dir(r)}, and has marked you for another in the trade.${j?.mine ? ' You are after the same work.' : ''} (Talk to ${one.given}.)`);
    return true;
  },
  tick(ev, e, near) {
    const g = ev.s.game, x = e.people[0], r = ev.resident(x.p.id), k = ev.s.rivals.rec(keyOf(e));
    if (!r) return;
    if (r.fight && r.fight.foe === 'player') {
      // (Set on by the wanderer, or come for them: if they live, it is not forgotten.)
      if (e.done !== 'fight') ev.s.rivals.thinks(keyOf(e), 'drew steel on me', -40);
      e.done = 'fight';
      return;
    }
    if (e.done === 'fight') {
      if (r.plight || !e.people.some((y) => ev.resident(y.p.id)?.fight)) {
        if (!ev.s.people.dead.has(x.p.id) && ev.s.rivals.regard(keyOf(e)) < 0) k.grudge = true;
        ev.end(e);
      }
      return;
    }
    if (!e.done && x.p.plan[0].at && near(r)) {
      e.done = 'met';
      for (const y of e.people) y.p.plan[0].at = { x: r.x, y: r.y, z: null };
    } else if (!e.done && !e.quest && x.p.home.x !== x.p.plan[0].at?.x) x.p.plan[0].at = { x: g.px, y: g.py, z: null };
  },
  options(ev, e, x): QuestOption[] {
    if (x.part !== 'rival' || e.done === 'fight') return [];
    const s = ev.s, rv = s.rivals, key = keyOf(e), one = rv.one(key), j = jobOf(ev, e), id = (w: string) => `ev:${e.id}:${w}`, money = s.player?.get(Inventory)?.money() ?? 0, v = rv.regard(key);
    const out: QuestOption[] = [{ id: id('about'), label: 'What are you at?' }], turned = e.done?.startsWith('no:') ? 'They have given you their answer.' : null;
    if (j) {
      if (!j.wager) out.push({ id: id('wager'), label: `${moneyText(WAGER)} says I am before you to it.`, why: money < WAGER ? 'You have not the coin.' : null });
      out.push({ id: id('join'), label: 'We could go in together, and halve it.', why: turned ?? (v < JOINS[one.manner] ? `${one.manner === 'proud' ? 'Too proud' : 'Not with you'}: not till they know you better.` : s.company.full()) });
      const cost = Math.max(5, Math.round(j.pay * ASIDE));
      out.push({ id: id('aside'), label: `Take ${moneyText(cost)}, and leave this one to me.`, why: money < cost ? 'You have not the coin.' : one.manner === 'proud' ? 'It is not for sale, by the look of them.' : null });
      if (!j.misled) out.push({ id: id('mislead'), label: 'They have moved off. I had it from a shepherd. (Deception)', why: turned });
      out.push({ id: id('warn'), label: 'Go home. This one is mine. (Intimidation)', why: turned });
    } else if (!rv.jobOf(key)) {
      const c = s.contracts.forOne(key);
      if (c) out.push({ id: id('mine'), label: `There is a notice of mine up, "${c.title}", for ${moneyText(c.pay)}. Will you take it?`, why: turned });
    }
    if (rv.rec(key).owes) out.push({ id: id('owes'), label: 'You have something of mine. (Intimidation)', why: turned });
    if (!j && !rv.jobOf(key)) out.push({ id: id('hire'), label: `I could use you for a week. (${moneyText(dayWage(one))} a day)`, why: v < HIRES ? 'Not with you.' : s.company.full() ?? (money < dayWage(one) * 3 ? 'You have not the coin for the first days.' : null) });
    return out;
  },
  acts: {
    about(ev, e) {
      const rv = ev.s.rivals, key = keyOf(e), one = rv.one(key), j = rv.jobOf(key), k = rv.rec(key);
      const said = j ? `"${j.title}." ${one.given} says it as if reading it off the board. "${j.state === 'on' ? `It is over at ${j.at.name}` : `${cap(j.at.name)}, when I have eaten`}.${j.mine ? ' And so are you. Well. It is a big country.' : ''}"`
        : k.won && !k.beaten ? '"Nothing just now. I have been spending what you did not get."' : k.beaten && !k.won ? '"Nothing. Somebody keeps getting there first."' : '"Nothing, till something is posted. You know how it is, or you will."';
      return `${said} (${cap(BENTS[one.bent].word)}; ${MANNERS[one.manner]}.)`;
    },
    wager(ev, e) {
      const rv = ev.s.rivals, j = jobOf(ev, e), one = rv.one(keyOf(e));
      if (!j || !rv.wager(j)) return 'Not now.';
      ev.s.player?.changed();
      rv.thinks(keyOf(e), 'put money on it like an honest thief', one.manner === 'grim' ? 0 : 5);
      return `${one.given} spits in ${one.female ? 'her' : 'his'} palm, and holds it out. "Done. Bring it to the inn, whichever of us can walk."`;
    },
    join(ev, e) {
      const s = ev.s, rv = s.rivals, key = keyOf(e), j = jobOf(ev, e), one = rv.one(key), r = ev.resident(e.people[0].p.id), q = s.quests.list.find((x) => x.id === j?.q);
      if (!j || !q || !r || s.company.full()) return 'Not now.';
      q.payFactor = (q.payFactor ?? 1) * 0.5;
      rv.drop(j);
      s.company.ally(r, q.id);
      rv.thinks(key, 'went halves with me', 10);
      ev.end(e);
      return `"Halves. And I am not carrying your pack." ${one.given} falls in beside you.`;
    },
    aside(ev, e) {
      const s = ev.s, j = jobOf(ev, e), one = s.rivals.one(keyOf(e)), cost = j ? Math.max(5, Math.round(j.pay * ASIDE)) : 0;
      if (!j || !s.player?.get(Inventory)?.pay(cost)) return 'You have not the coin.';
      s.player.changed();
      s.rivals.drop(j);
      s.rivals.thinks(keyOf(e), 'paid me to stay at home', one.manner === 'greedy' ? 8 : 3);
      return `${one.given} counts it twice. "I never saw you. I never saw the notice. I have a cousin to visit."`;
    },
    mislead(ev, e, a) {
      const s = ev.s, rv = s.rivals, key = keyOf(e), j = jobOf(ev, e), one = rv.one(key);
      if (!j) return 'Not now.';
      const r = check(a, 'deception', { difficulty: 20 + Math.round(one.skill / 2), now: s.game.time });
      if (r.ok) {
        j.end = Math.max(j.end, s.game.time) + MISLED_D * DAY;
        j.misled = true;
        e.done = 'no:mislead';
        return `"A shepherd," says ${one.given}, and thinks about it. "They do see things." ${cap(one.female ? 'she' : 'he')} goes off the wrong way, walking fast.`;
      }
      rv.thinks(key, 'lied to my face', -18);
      e.done = 'no:mislead';
      return `"A shepherd," says ${one.given}. "In what field? With what sheep?" ${cap(one.female ? 'she' : 'he')} waits. "No. I thought not."`;
    },
    warn(ev, e, a) {
      const s = ev.s, rv = s.rivals, key = keyOf(e), j = jobOf(ev, e), one = rv.one(key), res = ev.resident(e.people[0].p.id);
      if (!j) return 'Not now.';
      const r = check(a, 'intimidation', { difficulty: 25 + Math.round(one.skill / 2) + (one.manner === 'grim' ? 15 : one.manner === 'proud' ? 8 : 0), now: s.game.time });
      e.done = 'no:warn';
      rv.thinks(key, 'warned me off', r.ok ? -12 : -18);
      if (r.ok) {
        rv.drop(j);
        return `${one.given} looks at you for a while, and then at the road home. "It was never enough money anyway."`;
      }
      if (one.manner === 'grim' && res) {
        s.strife.start(res, 'brawl', 'player', s.game.time);
        if (res.fight) res.fight.began = true;
        e.done = 'fight';
        return `"Yours," says ${one.given}, and puts down ${one.female ? 'her' : 'his'} pack. "Come and show me."`;
      }
      return `${one.given} laughs, not very kindly. "I have been told to go home by better than you. One of them was my mother."`;
    },
    mine(ev, e) {
      const s = ev.s, key = keyOf(e), c = s.contracts.forOne(key), one = s.rivals.one(key), want = c ? s.contracts.wants(c, key) : null;
      if (!c || want === null) return 'Not now.';
      if (c.pay < want) {
        e.done = 'no:mine';
        return `"For ${moneyText(c.pay)}?" ${one.given} looks to see if you are joking. "${moneyText(want)}, and I will think about it."`;
      }
      if (!s.contracts.take(c, key)) return 'There is nothing in it any more.';
      ev.leave(e);
      return `"That will do." ${one.given} has you say it all twice, and goes off to do it.`;
    },
    owes(ev, e, a) {
      const s = ev.s, rv = s.rivals, key = keyOf(e), k = rv.rec(key), one = rv.one(key), res = ev.resident(e.people[0].p.id);
      if (!k.owes) return 'Not now.';
      e.done = 'no:owes';
      const r = check(a, 'intimidation', { difficulty: 20 + Math.round(one.skill / 2), now: s.game.time });
      if (r.ok) {
        const sum = k.owes;
        k.owes = undefined;
        s.player?.get(Inventory)?.earn(sum);
        s.player?.changed();
        rv.thinks(key, 'had it back out of me', -6);
        return `${one.given} looks at the ground, and then for ${one.female ? 'her' : 'his'} purse. "I sold it. This is what I got. Nearly." (${moneyText(sum)})`;
      }
      if (res && one.band > 1) {
        s.strife.start(res, 'brawl', 'player', s.game.time);
        if (res.fight) res.fight.began = true;
        e.done = 'fight';
        return `"I do not think I have," says ${one.given}, and looks round to see who is standing where.`;
      }
      return `"Prove it," says ${one.given}, pleasantly.`;
    },
    hire(ev, e) {
      const s = ev.s, key = keyOf(e), one = s.rivals.one(key), r = ev.resident(e.people[0].p.id);
      if (!r) return 'Not now.';
      const said = s.company.hire({ p: r.p, sort: one.bent === 'hunter' || one.bent === 'runner' ? 'spear' : 'sellsword', skill: one.skill, wage: dayWage(one) }, 'wage', 7);
      if (!s.company.has(one.id)) return said;
      r.kept = 'follow';
      r.path = null;
      ev.end(e);
      return `"A week. I eat what you eat, and I do not do laundry." ${said}`;
    },
  },
};

/** One who did not come back, lying hurt where they went. */
export const COMRADE: EventKindDef = {
  async place(ev, e, say) {
    const s = ev.s, rv = s.rivals, key = rv.lostNear(), l = key ? rv.rec(key).lost : undefined;
    if (!key || !l || already(ev, rv.one(key).id)) return false;
    e.tie = key;
    const x = { part: 'wounded', p: rv.person(key) }, now = s.game.time, one = rv.one(key);
    e.people.push(x);
    const r = ev.setDown(e, x, 6, 14);
    if (!r) return false;
    healthOf(r, now).hurt({ kind: 'cut', sev: 8, cause: 'what they came here for', region: 'legs', now });
    r.plight = 'down';
    r.plightAt = now;
    rv.rec(key).met = now;
    rv.rec(key).heard = true;
    s.people.opinions.learn(one.id, one.name, ['name', 'trade'], now);
    say(`Somebody is lying ${ev.dir(r)}, against a stone, watching you come. It is ${rv.called(key)}, who went after "${l.title}" and has not been seen since. "Oh," says ${one.given}. "Good. I had run out of songs." (Tend to ${one.female ? 'her' : 'him'}.)`);
    return true;
  },
  tick(ev, e) {
    const s = ev.s, key = keyOf(e), x = e.people[0], r = ev.resident(x.p.id), one = s.rivals.one(key);
    if (!r || e.done) return;
    if (s.rivals.regard(key) < 15) return;
    e.done = 'helped';
    r.plight = undefined;
    s.rivals.saved(key);
    s.game.say(`${one.given} gets up, in stages. "I will manage from here. No, I will. You go on." ${cap(one.female ? 'she' : 'he')} looks at you a moment longer than there is any need to. "I will not forget it."`);
    e.ends = Math.min(e.ends, s.game.time + 1800);
  },
};
