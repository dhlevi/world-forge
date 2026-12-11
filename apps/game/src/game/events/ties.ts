/**
 * The events of the wanderer's own life (game/events.ts, game/life.ts): a rival met away from home,
 * men of a feuding house, and a messenger with a letter.
 */
import { mulberry32 } from '@worldforge/core/gen/rng';
import { Skills } from '../../actors/components';
import type { EventData, Events } from '../events';
import type { EventKindDef } from './kind';

/** The messenger hands over the letter: what it says, and what follows from it. */
export function deliver(ev: Events, e: EventData): void {
  const g = ev.s.game;
  e.done = 'delivered';
  const letter = (e as EventData & { letter?: { from: string; text: string } }).letter;
  const reads = !!ev.s.player?.get(Skills)?.literate();
  const x = e.people[0];
  if (letter) g.say(`${x.p.given} hands you a letter from ${letter.from}.${reads ? '' : ' You cannot read it, so the messenger reads it to you.'} "${letter.text}"`);
  const then = ev.letters.get(e.id);
  ev.letters.delete(e.id);
  const q = then?.();
  if (q) {
    e.quest = q.id;
    g.say(`It is in your journal (Shift+Q): ${q.title}.`);
  }
  x.p.plan[0].at = x.p.home;
  e.ends = Math.min(e.ends, g.time + 1800);
}

export const RIVAL: EventKindDef = {
  async place(ev, e, say) {
      const foe = ev.rivalAway();
      if (!foe) return false;
      const w = foe.t.who;
      const p = await ev.folk('rival', foe.at.trade, { id: foe.at.key, name: foe.at.name, female: w?.female, age: w?.age });
      if (w) p.look = { ...p.look, skin: w.skin, hair: w.hair, hairStyle: w.hairStyle, beard: w.beard, cloth: [w.cloth, p.look.cloth[1], p.look.cloth[2]] };
      p.tie = 'rival';
      e.people.push({ part: 'rival', p });
      e.tie = foe.at.key;
      const r = ev.setDown(e, e.people[0], 14, 24, true);
      if (!r) return false;
      const q = ev.s.life.enmity(foe.t, ', and has come looking for me');
      if (q) e.quest = q.id;
      say(`${foe.at.given} is on the way ${ev.dir(r)}, and has seen you. There is no avoiding it.`);
      return true;
  },
  tick(ev, e, near) {
    const g = ev.s.game;
      const x = e.people[0], r = ev.resident(x.p.id);
      if (r && !e.done) x.p.plan[0].at = { x: g.px, y: g.py, z: null };
      if (!e.done && near(r)) {
        e.done = 'met';
        g.say(`${x.p.given} stops in front of you. "So. We meet again, away from home." (Talk to ${x.p.given}.)`);
        x.p.plan[0].at = { x: r!.x, y: r!.y, z: null };
      }
      const q = e.quest ? ev.s.quests.list.find((y) => y.id === e.quest) : undefined;
      if (q && q.state !== 'active') ev.end(e);
      return;
  },
};

export const FEUD: EventKindDef = {
  async place(ev, e, say) {
    const now = ev.s.game.time;
      const foe = ev.feudAway();
      if (!foe) return false;
      e.tie = foe.at.key;
      const house = foe.at.household;
      for (let i = 0; i < 2; i++) {
        const x = { part: 'avenger', p: await ev.folk('avenger', 'labourer', { rough: true, female: false }) };
        x.p.household = house;
        e.people.push(x);
        const r = ev.setDown(e, x, 12, 22, true);
        if (r) {
          ev.s.strife.start(r, 'brawl', 'player', now);
          if (r.fight) r.fight.began = true;
        }
      }
      if (!e.people.some((x) => ev.resident(x.p.id))) return false;
      say(`Two men of ${house} come at you: "This is for what your family did!"`);
      return true;
  },
  tick(ev, e) {
      if (e.people.every((x) => {
        const r = ev.resident(x.p.id);
        return !r || !r.fight;
      })) ev.end(e);
      return;
  },
};

export const MESSENGER: EventKindDef = {
  async place(ev, e, say) {
      const letter = ev.s.life.letter(mulberry32(e.seed));
      if (!letter) return false;
      const x = { part: 'messenger', p: await ev.folk('messenger', 'messenger') };
      e.people.push(x);
      (e as EventData & { letter?: { from: string; text: string } }).letter = { from: letter.from, text: letter.text };
      ev.letters.set(e.id, letter.then);
      const r = ev.setDown(e, x, 14, 26, true);
      if (!r) return false;
      say(`Someone ${ev.dir(r)} calls your name, and hurries toward you.`);
      return true;
  },
  tick(ev, e, near) {
    const g = ev.s.game;
      const x = e.people[0], r = ev.resident(x.p.id);
      if (r && !e.done) x.p.plan[0].at = { x: g.px, y: g.py, z: null };
      if (!e.done && near(r)) deliver(ev, e);
      return;
  },
};
