/**
 * People on the road with what they could carry (docs/design/quests.md, The Big Bad; game/story/menaces.ts): where a great foe has burnt their
 * villages. They may be fed, or asked what they saw: one of them has seen where some of its men camp.
 */
import type { QuestOption } from '../quests';
import type { EventPerson } from '../events';
import type { EventKindDef } from './kind';
import { cap, chebXY } from '../../util';
import { shareFood, shareOption } from './shared';

export const REFUGEES_W = 4;

export const REFUGEES: EventKindDef = {
  async place(ev, e, say) {
    const m = ev.s.menaces.flight(), g = ev.s.game;
    // (Out of the snow, where nobody has burnt them out: game/story/cataclysm.ts.)
    const c = m ? null : ev.s.cataclysm.flight();
    // (Out of a war: game/war/aftermath.ts.)
    const w = m || c ? null : ev.s.aftermath.flight();
    if (!m && !c && !w) return false;
    e.tie = m?.id ?? c?.id ?? `war:${w!.name}|${w!.realm}`;
    const from = m ? m.burnt[m.burnt.length - 1].name : c?.town.name ?? `the country about ${w!.name}`, folk: EventPerson[] = [];
    for (const [i, age] of [38, 34, 66].entries()) folk.push({ part: i ? 'kin' : 'elder', p: await ev.folk('refugee', i === 2 ? 'grandparent' : 'farmer', { rough: true, age: age + (e.seed % 6), female: i === 1 }) });
    e.people.push(folk[0]);
    const r = ev.setDown(e, folk[0], 12, 24, true);
    if (!r) return false;
    for (const x of folk.slice(1)) {
      e.people.push(x);
      if (ev.s.people.summon(x.p, g, { x: r.x, y: r.y, z: null }, 1, 3, () => g.dice.random())) x.p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at: { x: g.px, y: g.py, z: null } }];
    }
    say(`People are coming along the road ${ev.dir(r).replace('to the', 'from the')}, three of them, with a handcart. ${m || w ? 'There is a door on it, a good one' : 'There is snow on it still, and nobody has brushed it off'}. They are from ${from}, or were.`);
    return true;
  },
  tick(ev, e) {
    const g = ev.s.game, r = ev.resident(e.people[0].p.id);
    if (e.done || !r) return;
    for (const x of e.people) x.p.plan[0].at = { x: g.px, y: g.py, z: null };
    if (r.z !== g.z || chebXY(r.x, r.y, g.px, g.py) > 2) return;
    e.done = 'met';
    for (const x of e.people) x.p.plan[0].at = { x: r.x, y: r.y, z: null };
    g.say(`${r.p.given} puts down the handles of the cart. "Is it far, to anywhere?" (Talk to ${r.p.given}.)`);
  },
  options(ev, e, x): QuestOption[] {
    if (x.part !== 'elder' || !e.done || e.done === 'fight') return [];
    return [
      ...(e.done.includes('fed') ? [] : [shareOption(ev, e)]),
      ...(e.done.includes('told') ? [] : [{ id: `ev:${e.id}:saw`, label: 'What did you see?' }]),
    ];
  },
  acts: {
    feed(ev, e, a) {
      if (!shareFood(a)) return 'You have nothing to share.';
      e.done += ' fed';
      for (const x of e.people) ev.s.people.opinions.add(x.p.id, x.p.name, 'fed us on the road', 20, ev.s.game.time, 60);
      ev.s.devotion.deed('alms');
      ev.s.reputation.deed('hero', 2, 3);
      return `It goes to the old one first, then the others. ${e.people[0].p.given} says he is not hungry, and is watched until he eats.`;
    },
    saw(ev, e) {
      const m = ev.s.menaces.by(e.tie ?? ''), c = m?.camps.find((x) => x.id !== 'seat' && !x.known && x.broken === undefined);
      e.done += ' told';
      if (ev.s.cataclysm.is(e.tie ?? '')) return '"It came in under the door. We put a blanket there, and it was very patient about the blanket." ' + `${e.people[0].p.given} looks back the way they came. "There are three stones, out past the last farm. We used to have our dinner there, at haymaking."`;
      if (e.tie?.startsWith('war:')) {
        const [town, realm] = e.tie.slice(4).split('|');
        return `"${cap(realm)}. They wanted ${town}, and we were on the way to it. They took the oats and burnt the straw. I would have thought they would want the straw."`;
      }
      if (!m || m.over) return '"Smoke. And then the other thing, when it stops."';
      m.known = true;
      if (!c) return `"${m.who.by}'s men. They were quite polite. They asked us to stand further back."`;
      c.known = true;
      return `"They came at milking. They were not even angry." ${e.people[0].p.given} looks at the door on the cart. "They went off with the beasts to ${c.name}. The one in charge is called ${c.who.name}. I would know that voice." (It is on the travel map's list.)`;
    },
  },
};
