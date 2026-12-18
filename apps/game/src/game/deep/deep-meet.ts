/**
 * What the party meets on the way through the deep (game/deep/deep.ts; docs/design/underworld.md, U6):
 * a city's gate and how it greets them (welcome, wary, barred: pay, slip in, fight, or be seized),
 * and the war bands, raiders and patrols of the tunnels between realms at war, met and met again.
 */
import type { Deep } from './deep';
import type { DeepMouth, DeepRealmInfo, DeepWayHit } from '../../worker/protocol';
import { Inventory } from '../../actors/items/inventory';
import { DC, chanceFor, check } from '../../actors/checks';
import { moneyWords } from '../quests/words';
import { cap } from '../../util';
import type { PlaySession } from '../session';

/** Known so well as a hero or a fighter, the wardens of a hostile city of the deep let the wanderer in by name. */
const RENOWNED = 60;

/**
 * At a way down kept by a watch or a war camp of the realm below (U8): a friend of the realm is
 * waved through; a stranger it mistrusts pays a toll or talks their way past; one it is hostile to
 * finds the way barred, to be bribed or slipped past by stealth (and, caught, seized by the
 * slave-taking peoples, or thrown back). Returns whether the way down waits on a choice (the
 * wanderer stays on the land until it is made).
 */
export function atGate(dp: Deep, w: DeepWayHit, keep: NonNullable<DeepMouth['keep']>): boolean {
  const pol = dp.s.politics, g = dp.s.game, e = w.toEntrance!;
  const side = pol?.realm(keep.realm);
  if (!pol || !side) return false;
  const { welcome, why } = pol.welcomeBy(side);
  const camp = keep.kind === 'camp';
  const who = camp ? `the soldiers of ${side.name}` : `the guards of ${side.name}`;
  if (welcome === 'welcome') {
    g.say(`At ${keep.name}, ${who} look you over and wave you through to the way down.`);
    dp.passed.add(e);
    return false;
  }
  const toll = camp ? 20 : 10, bribe = camp ? 60 : 40;
  const down = () => {
    dp.passed.add(e);
    void dp.take(w);
  };
  // (The choice is put at the head of the way down, on the travel map of the deep; turned back, the
  // wanderer is on the land again where they stood.)
  const back = (text: string) => {
    g.say(text);
    dp.at = null;
    dp.s.toLocal();
  };
  const hostile = welcome === 'hostile';
  const slavers = /shadowelf|greydwarf/.test(side.template);
  dp.choice = {
    title: cap(keep.name),
    text: hostile
      ? `${cap(who)} bar the way down: ${why}. "No surface-dweller goes down here."`
      : `${cap(who)} stop you at the way down: ${why}. "There is a toll for strangers."`,
    options: [
      ...(hostile ? [] : [{ id: 'pay', label: `Pay the toll (${moneyWords(toll)})`, ...purse(dp, toll) }, { id: 'talk', label: 'Talk your way past', note: chanceWords(dp, 'persuasion', DC.routine), ok: true }]),
      ...(hostile ? [{ id: 'bribe', label: `Bribe the captain (${moneyWords(bribe)})`, ...purse(dp, bribe) }, { id: 'sneak', label: 'Slip past them', note: chanceWords(dp, 'stealth', DC.hard), ok: true }] : []),
      { id: 'back', label: 'Turn back', ok: true },
    ],
    act: (id) => {
      const inv = dp.s.player?.get(Inventory);
      if (id === 'pay' && inv?.pay(toll)) {
        g.say(`You pay the toll of ${moneyWords(toll)}, and ${who} stand aside.`);
        down();
      } else if (id === 'bribe' && inv?.pay(bribe)) {
        g.say(`The captain weighs the coin, looks away, and the way down is yours.`);
        down();
      } else if (id === 'talk') {
        if (tries(dp, 'persuasion', DC.routine)) {
          g.say('You talk, and they hear you out; in the end they let you by without the toll.');
          down();
        } else back('They are not moved. "The toll, or go back where you came from."');
      } else if (id === 'sneak') {
        g.time += 2 * 3600;
        if (tries(dp, 'stealth', DC.hard)) {
          g.say('You wait for the watch to change, and slip down past the yard in the dark.');
          down();
        } else if (slavers) back(pol.seized(`The guards of ${side.name}`).replace('to the edge of the cavern', 'into the open, beyond the yard'));
        else back('They catch you at the edge of the hole and throw you out of the yard.');
      } else back('You turn back from the way down.');
    },
  };
  dp.at = { v: `e${e}` };
  dp.s.toDeep();
  dp.say(`${dp.choice.title}: ${dp.choice.text}`);
  dp.onChange();
  return true;
}

/** The copper a bribe or a toll asks of a wanderer, and whether they have it. */
export function purse(dp: Deep, cost: number): { ok: boolean; why?: string } {
  return dp.copper() >= cost ? { ok: true } : { ok: false, why: `you have ${moneyWords(dp.copper())}` };
}

/** The chance (in words) of a skill's check against a difficulty. */
export function chanceWords(dp: Deep, skill: string, dc: number): string {
  const a = dp.s.player;
  return a ? `${chanceFor(a, skill, { difficulty: dc }).chance}% by ${skill === 'sneak' ? 'stealth' : skill}` : '';
}

/** Rolls a skill's check for the wanderer. */
export function tries(dp: Deep, skill: string, dc: number): boolean {
  const a = dp.s.player;
  return !!a && check(a, skill, { difficulty: dc, now: dp.s.game.time }).ok;
}

/**
 * At the gates of a city of the deep whose realm is hostile to the wanderer's kind: bribe the
 * wardens, slip in unseen, fight a way in, give up, or turn back. Returns whether the gate stops
 * the party (a choice is put).
 */
export function gate(dp: Deep, node: number): boolean {
  const pol = dp.s.politics, w = pol?.welcomeAt(node);
  if (!pol || !w || w.welcome !== 'hostile' || pol.admitted.has(node)) return false;
  const n = dp.atlas?.places[node], r = w.realm;
  const site = { id: `deeptown${node}`, name: n?.city?.name ?? n?.name ?? 'the city' };
  // The wanderer's name in the realm (game/law/reputation.ts; from review, 10 December 2026): a
  // renowned hero or fighter may be let in by name; a notorious one pays half again to be let in.
  // (A part that runs without a session's reputation, as in the tests' stand-ins, takes none.)
  const rep = dp.s.reputation as PlaySession['reputation'] | undefined, realm = { id: `u${r.id}`, name: r.name }, scope = { city: site, region: realm, realm };
  const k = rep?.knownAll(scope) ?? { hero: 0, warrior: 0, villainy: 0, criminal: 0, trader: 0, academic: 0, mage: 0 };
  const byName = Math.max(k.hero, k.warrior) >= RENOWNED && Math.max(k.hero, k.warrior) > Math.max(k.villainy, k.criminal);
  const bribe = Math.round((n?.city?.kind === 'city' ? 80 : 50) * (rep?.notorious(scope) ? 1.5 : 1));
  const g = dp.s.game;
  const inside = (how: 'bribe' | 'sneak' | 'force') => {
    pol.admitted.set(node, how);
    dp.setDown();
  };
  // Thrown out at the cavern's edge: on the local map there, not in the city's view.
  const out = () => {
    pol.admitted.set(node, 'force');
    dp.setDown(() => {});
  };
  dp.choice = {
    title: `The gates of ${site.name}`,
    text: `The wardens of ${r.name} bar the gate: ${w.why}. They mean to take you.`,
    options: [
      ...(byName ? [{ id: 'name', label: `Give your name: they have heard of you (${k.hero >= k.warrior ? 'as a friend to the folk' : 'as a fighter'})`, ok: true }] : []),
      { id: 'bribe', label: `Pay the wardens to look away (${moneyWords(bribe)})`, ...purse(dp, bribe) },
      { id: 'sneak', label: 'Slip in unseen while the watch changes', note: chanceWords(dp, 'sneak', DC.hard), ok: true },
      { id: 'fight', label: 'Fight your way through the gate', ok: true },
      { id: 'yield', label: 'Give yourself up', ok: true },
      { id: 'back', label: 'Turn back into the dark', ok: true },
    ],
    act: (id) => {
      if (id === 'name') {
        g.say(`The captain of the wardens hears your name, and looks at you a long moment. "We have heard of you," he says, and waves you through.`);
        inside('bribe');
      } else if (id === 'bribe' && dp.s.player?.get(Inventory)?.pay(bribe)) {
        g.say(`The coin vanishes into a warden's glove. The gate opens a crack, and you are in; the wardens watch you go.`);
        inside('bribe');
      } else if (id === 'sneak') {
        if (tries(dp, 'sneak', DC.hard)) {
          g.say(`You wait in the shadow of the wall for the change of the watch, and slip through behind a cart of fungus.`);
          inside('sneak');
        } else {
          g.say('A warden turns at the wrong moment: "There!" They are on you before you can run.');
          g.say(pol.seized(`The wardens of ${r.name}`));
          out();
        }
      } else if (id === 'fight') {
        g.say('You draw, and go at the gate. The alarm goes up behind it.');
        inside('force');
        dp.s.law.crime(site, 'assault', 'the gate wardens', 3, g.time);
      } else if (id === 'yield') {
        g.say(pol.seized(`The wardens of ${r.name}`));
        out();
      } else g.say(`You turn back from the gates of ${site.name}.`);
      g.updateHud();
    },
  };
  dp.say(`You come to the gates of ${site.name}. ${dp.choice.text}`);
  dp.onChange();
  return true;
}

/**
 * On a stretch of a tunnel: who may be met there (its realms' patrols, raiders, war bands), and
 * the dead of its skirmishes. A meeting with a band that does not let the wanderer by stops the
 * party with a choice. Returns whether it stopped.
 */
export function meet(dp: Deep, ti: number): boolean {
  const pol = dp.s.politics, g = dp.s.game;
  if (!pol || !dp.atlas?.realms?.length) return false;
  const st = pol.strife(ti);
  const roll = g.dice.random();
  // A raiders' or slavers' camp at the stop come to (a waypoint): its band, more often than not.
  const here = dp.at && 't' in dp.at ? dp.at : null, a = dp.atlas;
  const camp = here ? a.paths[ti]?.ways?.find((x) => x.k === here.k && x.kind === 'camp') : undefined;
  let side: DeepRealmInfo | undefined, what: 'patrol' | 'raiders' | 'war band';
  if (camp && roll < 0.6) {
    const p = a.paths[ti], ends = [a.places[p.a]?.realmId, p.b >= 0 ? a.places[p.b]?.realmId : undefined].map((r) => pol.realm(r)).filter((r): r is DeepRealmInfo => !!r);
    side = ends.find((r) => /shadowelf|greydwarf/.test(r.template)) ?? ends[0] ?? a.realms.find((r) => /shadowelf|greydwarf/.test(r.template));
    what = 'raiders';
    if (side) g.say(`You come upon ${camp.name}: tents and a fire, and the ${side.people} about it see you.`);
  } else {
    if (st.strife === 'war' && roll < 0.06) {
      g.say(`You pass where a skirmish was fought: the dead of ${st.by?.people ?? 'one side'} and ${st.against?.people ?? 'the other'} lie where they fell, stripped of their arms.`);
      return false;
    }
    const chance = st.strife === 'war' ? 0.16 : st.strife === 'raids' ? 0.1 : st.strife === 'patrolled' ? 0.04 : 0;
    if (roll >= 0.06 + chance) return false;
    // At war, a war band of either side; raiders; or the realm's patrol.
    side = st.strife === 'war' && st.against && g.dice.random() < 0.5 ? st.against : st.by;
    what = st.strife === 'war' ? 'war band' : st.strife === 'raids' ? 'raiders' : 'patrol';
  }
  if (!side) return false;
  const w = pol.welcomeBy(side).welcome;
  const n = what === 'war band' ? 5 + Math.floor(g.dice.random() * 4) : 3 + Math.floor(g.dice.random() * 3);
  const hostile = what === 'raiders' || w === 'hostile';
  if (!hostile && w === 'welcome') {
    g.say(what === 'war band' ? `A war band of ${side.name} goes by toward the front, ${n} strong; they hail you as a friend.` : `A patrol of ${side.name} meets you; they look you over and let you by.`);
    return false;
  }
  dp.running = false;
  const toll = what === 'patrol' ? 15 : 40;
  const fight = () => {
    g.say(`You stand your ground against the ${what} of ${side.name}.`);
    dp.setDown(() => {
      const k = pol.summonBand(side, what, true, n);
      if (!k) g.say(`The ${what} melts back into the dark.`);
    });
  };
  // Let by: on, as before (or, at the journey's end, there).
  const leave = (text: string) => {
    g.say(text);
    dp.onChange();
    if (dp.legs.length) dp.start();
    else dp.arrive();
  };
  dp.choice = {
    title: `A ${what} of ${side.name}`,
    text: hostile ? `${n} of the ${side.people} come out of the dark, weapons ready${what === 'raiders' ? ', for slaves and plunder' : ''}.` : `A patrol of the ${side.people} stops you: strangers do not pass without leave.`,
    options: [
      ...(hostile ? [] : [{ id: 'talk', label: 'Talk your way past', note: chanceWords(dp, 'persuasion', DC.routine), ok: true }]),
      { id: 'pay', label: hostile ? `Throw them your purse (${moneyWords(dp.copper())})` : `Pay the toll (${moneyWords(toll)})`, ...(hostile ? { ok: dp.copper() > 0, why: 'you have no coin' } : purse(dp, toll)) },
      { id: 'flee', label: 'Run for it', note: chanceWords(dp, 'athletics', hostile ? DC.hard : DC.routine), ok: true },
      { id: 'fight', label: 'Fight', ok: true },
      ...(hostile ? [{ id: 'yield', label: 'Give yourself up', ok: true }] : []),
    ],
    act: (id) => {
      if (id === 'talk') {
        if (tries(dp, 'persuasion', DC.routine)) leave('You talk, and they hear you out; in the end the captain waves you on.');
        else {
          g.say('They are not moved. "The toll, or back the way you came."');
          meetAgain(dp, side, what, n, toll);
        }
      } else if (id === 'pay') {
        const inv = dp.s.player?.get(Inventory);
        if (hostile) {
          const gone = inv?.loseAll() ?? 0;
          leave(`You throw them your purse (${moneyWords(gone)}). They let you go, laughing.`);
        } else if (inv?.pay(toll)) leave(`You pay the toll of ${moneyWords(toll)}, and the patrol lets you by.`);
      } else if (id === 'flee') {
        if (tries(dp, 'athletics', hostile ? DC.hard : DC.routine)) {
          g.time += 3600;
          leave('You run, and lose them in the side passages; it is an hour before you find the way again.');
        } else {
          g.say('You run, but they are faster.');
          fight();
        }
      } else if (id === 'fight') fight();
      else if (id === 'yield') {
        g.say(pol.seized(`The ${what} of ${side.name}`));
        dp.setDown();
      }
      g.updateHud();
    },
  };
  dp.say(`${dp.choice.title}! ${dp.choice.text}`);
  return true;
}

/** The same patrol again, after talk failed: the toll, flight or a fight. */
export function meetAgain(dp: Deep, side: DeepRealmInfo, what: 'patrol' | 'raiders' | 'war band', n: number, toll: number): void {
  dp.choice = {
    title: `A ${what} of ${side.name}`,
    text: 'They wait for your answer.',
    options: [
      { id: 'pay', label: `Pay the toll (${moneyWords(toll)})`, ...purse(dp, toll) },
      { id: 'back', label: 'Go back the way you came', ok: true },
      { id: 'fight', label: 'Fight', ok: true },
    ],
    act: (id) => {
      const g = dp.s.game;
      if (id === 'pay' && dp.s.player?.get(Inventory)?.pay(toll)) {
        g.say(`You pay the toll of ${moneyWords(toll)}, and the patrol lets you by.`);
        if (dp.legs.length) dp.start();
        else dp.arrive();
      } else if (id === 'back') {
        dp.legs = [];
        dp.dest = null;
        g.say('You turn back the way you came.');
      } else if (id === 'fight') {
        g.say(`You stand your ground against the ${what} of ${side.name}.`);
        dp.setDown(() => void dp.s.politics.summonBand(side, what, true, n));
      }
      dp.onChange();
    },
  };
  dp.onChange();
}
