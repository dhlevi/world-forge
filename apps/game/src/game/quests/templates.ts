/**
 * Story templates as typed data (docs/design/quests.md, Story templates; stage Q2b). Each turns a
 * premise taken from the world, and the roles bound to it, into beats; each beat becomes a part
 * (a Job of a Chapter, or the steps of a Job) with one to three tasks, made only when the wanderer
 * reaches it. The names a template may use (task types, role sources, policies, preconditions,
 * beat kinds) are fixed lists, and `checkTemplates` checks every template against them and against
 * itself when the game starts and in the tests: a mistyped name fails a test, not a quest in play.
 *
 * Words in a template's text are filled in when it is made: {giver}, {n}, {days}, a role's name
 * ({prey}, {town}), and a verb for the giver as {s:wants|want} (a notice's place, or a person's
 * own "I").
 */
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { BUILT_TYPES, LEVELS, TASK_TYPES } from './model';
import { BEAT_KINDS, ON_INVALIDATED, ON_MISSING, PRECONDITIONS, ROLE_SOURCES, turnsOf, type Template } from './template-types';
import { ESCORT, JOBS, MISSING_HERD, TIE_JOBS, TRADE_JOBS } from './tpl-jobs';
import { CREDITOR, LIFE } from './tpl-life';
import { CONTRACTS, PLACE_JOBS, PLAGUE_JOBS } from './tpl-places';
import { BELOW_JOBS, DEEP_JOBS, WAR_JOBS } from './tpl-deep';
import { ARMY_JOBS, GUILD_JOBS } from './tpl-guilds';
import { COMPANY_JOBS } from './tpl-company';
import { SEA_JOBS } from './tpl-sea';
import { DEED_JOBS } from './tpl-deeds';
import { MENACE_JOBS } from './tpl-menace';
import { FEY_JOBS } from './tpl-fey';
import { MASTER_JOBS, SERVICE_JOBS } from './tpl-service';
import { SOLDIER_JOBS } from './tpl-army';

export * from './template-types';

export const TEMPLATES: readonly Template[] = [...FEY_JOBS, ...SERVICE_JOBS, ...SOLDIER_JOBS, ...MASTER_JOBS, ...GUILD_JOBS, ...ARMY_JOBS, ...JOBS, ...TRADE_JOBS, ...TIE_JOBS, ...CONTRACTS, ...PLACE_JOBS, ESCORT, MISSING_HERD, CREDITOR, ...LIFE, ...PLAGUE_JOBS, ...WAR_JOBS, ...DEEP_JOBS, ...BELOW_JOBS, ...SEA_JOBS, ...COMPANY_JOBS, ...DEED_JOBS, ...MENACE_JOBS];
export const TEMPLATE_BY_ID: ReadonlyMap<string, Template> = new Map(TEMPLATES.map((t) => [t.id, t]));

/**
 * Checks templates against the fixed lists and against themselves: every name known, every role a
 * beat or task uses declared, every beat named exists, every way through reaches an aftermath, a
 * beat that needs an optional role has a fallback, and only the types the engine checks are used.
 * Returns the faults found (none: all is well).
 */
export function checkTemplates(list: readonly Template[] = TEMPLATES): string[] {
  const bad: string[] = [];
  const ids = new Set<string>();
  for (const t of list) {
    const at = (s: string) => bad.push(`${t.id}: ${s}`);
    if (ids.has(t.id)) at('the id is used twice');
    ids.add(t.id);
    for (const p of t.preconditions) if (!PRECONDITIONS.includes(p)) at(`unknown precondition "${p}"`);
    for (const [k, r] of Object.entries(t.roles)) {
      if (!ROLE_SOURCES.includes(r.source)) at(`role ${k}: unknown source "${r.source}"`);
      if (!ON_MISSING.includes(r.onMissing)) at(`role ${k}: unknown onMissing "${r.onMissing}"`);
      if (!ON_INVALIDATED.includes(r.onInvalidated)) at(`role ${k}: unknown onInvalidated "${r.onInvalidated}"`);
      if (r.optional && r.onMissing !== 'skip') at(`role ${k}: optional, so it must be skipped when missing`);
      if (r.source === 'giverTie' && !r.tie) at(`role ${k}: a tie to the asker, but no kind of tie named`);
      if (r.source === 'denNear' && r.near && !t.roles[r.near]) at(`role ${k}: a den near "${r.near}", which is no role`);
      if (r.source === 'fixedSpecies' && !SPECIES_BY_ID.has(r.species ?? '')) at(`role ${k}: unknown species "${r.species}"`);
    }
    if (!Object.values(t.roles).some((r) => r.source === 'giver' || r.source === 'obligationParty' || r.source === 'obligationKin')) at('no one to give it (a giver, or the person of an obligation)');
    const beats = new Map(t.beats.map((b) => [b.id, b]));
    if (beats.size !== t.beats.length) at('a beat id is used twice');
    if (!beats.has(t.start)) at(`the start beat "${t.start}" does not exist`);
    const role = (where: string, r: string | undefined) => r && !t.roles[r] && at(`${where}: undeclared role "${r}"`);
    for (const b of t.beats) {
      if (!BEAT_KINDS.includes(b.kind)) at(`beat ${b.id}: unknown kind "${b.kind}"`);
      const nexts = [b.next, b.fallback, ...turnsOf(b).map((o) => o.next), ...Object.values(b.branches ?? {})].filter((x): x is string => typeof x === 'string');
      for (const n of nexts) if (!beats.has(n)) at(`beat ${b.id}: names a beat "${n}" that does not exist`);
      if (b.next === undefined && !b.branches) at(`beat ${b.id}: no next beat and no branches`);
      if (b.next === null && b.kind !== 'aftermath') at(`beat ${b.id}: the quest ends here, but it is not an aftermath`);
      for (const o of turnsOf(b)) {
        if ((o.escalate || o.to) && !t.escalatesTo) at(`beat ${b.id}: escalates, but the template names no level to grow to`);
        if (o.to && t.escalatesTo && LEVELS.indexOf(o.to) > LEVELS.indexOf(t.escalatesTo)) at(`beat ${b.id}: grows to ${o.to}, above what the template allows`);
      }
      for (const r of b.needs ?? []) {
        role(`beat ${b.id}`, r);
        if (t.roles[r]?.optional && !b.fallback) at(`beat ${b.id}: needs the optional role ${r}, so it needs a fallback`);
      }
      for (const k of b.tasks) {
        if (!TASK_TYPES.includes(k.type)) at(`beat ${b.id}: unknown task type "${k.type}"`);
        else if (!BUILT_TYPES.has(k.type)) at(`beat ${b.id}: task type "${k.type}" is not checked by the engine yet`);
        role(`beat ${b.id}`, k.role);
        role(`beat ${b.id}`, k.deliverTo);
        role(`beat ${b.id}`, k.when);
        // Where kills count: a role's place (or the vermin's, for a vermin job), only on a defeat.
        if (k.near === 'place') {
          if (!t.pests) at(`beat ${b.id}: kills near "place", but it is not a vermin job`);
        } else role(`beat ${b.id}`, k.near);
        if ((k.near || k.nearM !== undefined) && k.type !== 'defeat') at(`beat ${b.id}: only a defeat counts kills near a place`);
        if (k.nearM !== undefined && !k.near) at(`beat ${b.id}: a distance for kills, but no place to measure it from`);
        if (k.role && t.roles[k.role]?.optional && !k.when && !k.optional && !(b.needs ?? []).includes(k.role)) at(`beat ${b.id}: a task on the optional role ${k.role} must be optional, or made only when it is filled`);
        if (k.pivot && !BUILT_TYPES.has(k.pivot.type)) at(`beat ${b.id}: pivots to "${k.pivot.type}", which is not checked yet`);
        if (k.options && k.type !== 'talk') at(`beat ${b.id}: only a talk has options`);
        role(`beat ${b.id} alsoAt`, k.alsoAt);
        // A spot held, or held by others: one of the country about, with what lies there; and what each type needs.
        role(`beat ${b.id} spot`, k.spot);
        if (k.spot && t.roles[k.spot] && (t.roles[k.spot].source !== 'struckSpot' || !k.set)) at(`beat ${b.id}: a spot at ${k.spot}, which is no spot of the country (struckSpot), or with nothing there (no \`set\`)`);
        if (k.type === 'protect' && !(k.spot && k.foes && k.hours)) at(`beat ${b.id}: a protect needs a spot, foes and hours`);
        if (k.type === 'rescue' && !(k.held === 'bound' ? k.spot && k.foes : k.held === 'hurt' && k.at)) at(`beat ${b.id}: a rescue needs one bound at a spot with foes, or hurt at a place`);
        if (k.type === 'sabotage' && !(k.spot ? k.foes && k.set === 'store' : k.item && k.role)) at(`beat ${b.id}: a sabotage needs a store with foes, or a thing to leave at someone's`);
        if ((k.type === 'perform' || k.type === 'work') && !k.skills?.length) at(`beat ${b.id}: a ${k.type} needs its skills`);
        role(`beat ${b.id} from`, k.from);
        if (k.leads === 'track' && !k.from) at(`beat ${b.id}: tracks, but from nowhere (no \`from\`)`);
        if (k.alsoAt && k.type !== 'defeat') at(`beat ${b.id}: only a defeat is waited for by night elsewhere`);
        // A place worked in must be a place on the map: a ruin or lair of the country about.
        if (k.at) {
          role(`beat ${b.id} at`, k.at);
          if (t.roles[k.at] && t.roles[k.at].source !== 'nearLair') at(`beat ${b.id}: works at ${k.at}, which is not a place of the country about (nearLair)`);
        }
        if (k.binds) {
          role(`beat ${b.id} binds`, k.binds.role);
          if (t.roles[k.binds.role] && t.roles[k.binds.role].source !== 'later') at(`beat ${b.id}: binds ${k.binds.role}, which is not a role bound later`);
        }
        for (const o of k.options ?? []) {
          if (o.needs && o.needs !== 'debt') role(`beat ${b.id} option ${o.id}`, o.needs);
          if (o.needs === 'debt' && !t.roles.debt && !t.preconditions.includes('obligation')) at(`beat ${b.id} option ${o.id}: needs the debt, but there is none`);
        }
        if (b.branches) for (const o of k.options ?? []) {
          if (!b.branches[o.id]) at(`beat ${b.id}: option ${o.id} has no branch`);
          if (o.check && !b.branches[`${o.id}:fail`]) at(`beat ${b.id}: option ${o.id} can fail, but has no branch for it`);
        }
      }
    }
    // Every way through ends in an aftermath, and every beat can be reached.
    const seen = new Set<string>(), stack = [t.start];
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const b = beats.get(id);
      if (!b) continue;
      for (const n of [b.next, b.fallback, ...turnsOf(b).map((o) => o.next), ...Object.values(b.branches ?? {})]) if (typeof n === 'string') stack.push(n);
    }
    for (const b of t.beats) if (!seen.has(b.id)) at(`beat ${b.id} cannot be reached`);
    if (!t.beats.some((b) => b.kind === 'aftermath' && b.next === null)) at('no aftermath ends it');
    if (t.escalatesTo && !t.beats.some((b) => turnsOf(b).some((o) => o.escalate || o.to))) at('it names a level to grow to, but no beat grows it');
    // A role bound later is made only when a task binds it: every beat on it needs it, with a fallback.
    for (const [k, r] of Object.entries(t.roles)) if (r.source === 'later') {
      if (!r.optional) at(`role ${k}: bound later, so it must be optional`);
      if (!t.beats.some((b) => b.tasks.some((x) => x.binds?.role === k))) at(`role ${k}: bound later, but no task binds it`);
    }
    for (const tu of t.turns ?? []) {
      if (!t.beats.some((b) => turnsOf(b).some((o) => o.ifFlag === tu.flag))) at(`turn ${tu.flag}: no beat turns on it`);
      for (const r of tu.needs ?? []) role(`turn ${tu.flag}`, r);
    }
    if (t.turns?.length && !t.escalationChance) at('it has turns, but no chance of a deeper cause to take them');
  }
  return bad;
}
