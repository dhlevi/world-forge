/**
 * Deeds and days of work done for a quest (docs/design/quests.md, the task types; stage N49.3), at
 * the place or with the person they are for:
 *
 * - **Perform:** a thing done before people at its hour (an evening's music at an inn, words over
 *   the dead at a temple), by whichever of its skills the wanderer chooses.
 * - **Work:** so many shifts of a labour (a shop minded, a harvest brought in, a wall watched), one
 *   a day, at its hours.
 *
 * Each is one check, learnt from by the hour. It is always done; how well sets the pay (the mean of
 * the shifts), and all of it done well is its Thorough mark. Proposed numbers, to tune in play.
 */
import { check, DC, type Grade } from '../../actors/checks';
import { Skills } from '../../actors/components';
import { SKILL } from '../../actors/data/skills';
import { cap } from '../../util';
import type { Handover } from './checks';
import { inHours } from './deeds';
import { isRole, whoOf, type QTask } from './model';
import { hourWords, num } from './words';

/** The share of the pay each way it goes earns. */
export const DONE_PAYS: Record<Grade, number> = { fine: 1.2, success: 1, near: 0.85, fail: 0.6, fumble: 0.35 };

const PERFORMED: Record<Grade, string> = {
  fine: 'It goes better than you dared hope: nobody stirs until it is over, and then they will not let you go.',
  success: 'It goes well, and they tell you so.',
  near: 'It goes well enough, for all that you stumble once or twice.',
  fail: 'It does not go well. Some of them talk through it.',
  fumble: 'It goes badly, and everyone there knows it.',
};
const WORKED: Record<Grade, string> = {
  fine: 'It is work to be proud of.', success: 'It is good work.', near: 'It will do.', fail: 'It is poorly done, and some of it must be done again.', fumble: 'It is a bad day, and you are more hindrance than help.',
};

const day = (t: number) => Math.floor(t / 86400);

/** Why it cannot be begun now, if it cannot. */
function whyNot(k: QTask, now: number): string | null {
  if (k.lastDay !== undefined && day(now) <= k.lastDay) return 'You have done today\'s work. Come back tomorrow.';
  return inHours(now, k.between) ? null : `Come between ${hourWords(k.between![0])} and ${hourWords(k.between![1])}.`;
}

/** What a skill of a performance is offered as. */
const AS: Record<string, string> = { music: 'Play and sing for them', storytelling: 'Tell them a tale', dance: 'Dance for them', persuasion: 'Speak from the heart', leadership: 'Speak to them plainly and gravely' };

export const labour: Handover = {
  offer(e, q, k, who, id) {
    if (!isRole(q.roles[k.role ?? 'giver'], who)) return [];
    const why = whyNot(k, e.s.game.time), hours = k.shift ?? 2, long = ` (${num(hours)} hour${hours === 1 ? '' : 's'})`;
    if (k.type === 'work') return [{ id, label: `${k.label}${long}${(k.count ?? 1) > 1 ? `, day ${(k.got ?? 0) + 1} of ${k.count}` : ''}`, why }];
    return (k.skills ?? []).map((s) => ({ id: `${id}:${s}`, label: `${k.as?.[s] ?? AS[s] ?? k.label} (${SKILL.get(s)?.name ?? s})${long}`, why }));
  },
  act(e, q, k, opt) {
    const a = e.s.player, g = e.s.game, no = whyNot(k, g.time);
    if (!a || no) return no ?? '';
    const lv = a.get(Skills), all = k.skills ?? ['athletics'];
    const skill = k.type === 'perform' ? all.find((s) => s === opt) : [...all].sort((x, y) => (lv?.effective(y) ?? 0) - (lv?.effective(x) ?? 0))[0];
    if (!skill) return '';
    const hours = k.shift ?? 2, began = g.time;
    // (A shift through the night is the day's it began on.)
    k.lastDay = day(began);
    g.activity = 'work';
    e.s.advance(hours * 3600);
    // The world may have ended the matter in that time (the giver dead, the wanderer fallen).
    if (q.state !== 'active' || e.s.state.dead) return 'It comes to nothing.';
    const r = check(a, skill, { difficulty: k.dc ?? DC.easy, now: g.time, learn: Math.max(1, hours / 2) });
    k.got = (k.got ?? 0) + 1;
    k.score = (k.score ?? 0) + DONE_PAYS[r.grade];
    if (!r.ok) k.poor = true;
    const last = k.got >= (k.count ?? 1);
    e.say(`${k.said ? `${cap(k.said)}. ` : ''}${(k.type === 'perform' ? PERFORMED : WORKED)[r.grade]}${last ? '' : ` ${cap(num((k.count ?? 1) - k.got))} more to do: come back tomorrow.`}`);
    a.changed();
    if (last) {
      k.done = true;
      q.payFactor = (q.payFactor ?? 1) * (k.score / k.got);
      e.fact(q, { act: k.type === 'perform' ? 'performed' : 'worked', who: whoOf(q.roles[k.role ?? 'giver']), what: k.label, n: k.got, why: k.poor ? 'poor' : 'well' });
    }
    return null;
  },
};
