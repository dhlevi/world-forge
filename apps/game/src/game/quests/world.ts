/**
 * The world's side of a quest (docs/design/quests.md, Keeping quests whole, and the world's
 * clocks): its roles checked against the world each turn and on loading, with the policy for one no
 * longer valid (Reassign, Pivot, Overtaken, Waive), and its template's clocks, which change the
 * world while the wanderer is about it (beasts left too long, a debt's interest, the creditor's men,
 * the law).
 */
import { whoOf, type Quest, type RoleRef } from './model';
import type { QuestEngine } from './engine';
import { TEMPLATE_BY_ID } from './templates';
import { moneyWords } from './words';

/**
 * Checks the roles of a quest against the world (each turn, and again after loading): a person
 * dead is followed by their household (Reassign), or the quest closes (Overtaken), or a debt with
 * no one left to claim it is waived. Returns whether the quest goes on.
 */
export function reconcile(e: QuestEngine, q: Quest): boolean {
  const t = TEMPLATE_BY_ID.get(q.template);
  if (!t) return true;
  for (const [key, r] of Object.entries(q.roles)) {
    if (!r || e.valid(q, key)) continue;
    const policy = t.roles[key]?.onInvalidated ?? 'overtaken';
    if (policy === 'ignore' || policy === 'pivot') continue;
    // The one the quest is for (a person escorted) dead: it has failed.
    if (policy === 'fail') {
      e.close(q, 'failed', `${whoOf(r)} is dead`);
      return false;
    }
    if (policy === 'reassign') {
      const heir = (r.heirs ?? []).find((h) => !e.s.people.dead.has(h.id));
      if (heir) {
        const next: RoleRef = { ...r, id: heir.id, name: heir.name, given: heir.given, heirs: r.heirs!.filter((h) => h.id !== heir.id), was: whoOf(r) };
        q.roles[key] = next;
        if (q.giver.id === r.id) q.giver = next;
        q.words[key] = whoOf(next);
        if (key === 'giver' || key === 'creditor') q.words.giver = whoOf(next);
        // The tasks name the one now in the role.
        for (const p of q.parts) for (const k of p.tasks) k.label = k.label.split(whoOf(r)).join(whoOf(next));
        e.fact(q, { act: 'reassigned', who: whoOf(next), what: whoOf(r) });
        e.s.game.say(`${whoOf(r)} is dead; ${whoOf(next)} takes up the matter of "${q.title}".`);
        continue;
      }
    }
    if (policy === 'waive' || (policy === 'reassign' && t.roles.debt)) {
      e.close(q, 'waived', `${whoOf(r)} is dead, and no one is left to claim it`);
      return false;
    }
    e.close(q, 'overtaken', `${whoOf(r)} is dead`);
    return false;
  }
  return true;
}

/** The template's clocks: beasts left too long are dead. */
export function runClocks(e: QuestEngine, q: Quest): void {
  const t = TEMPLATE_BY_ID.get(q.template);
  for (const c of t?.clocks ?? []) {
    const from = c.fromDue ? q.due : q.took;
    if (from === undefined || q.flags.includes(c.flag) || e.s.game.time - from < c.days * 86400) continue;
    if (c.ifRole && !q.roles[c.ifRole]) continue;
    const r = c.role ? q.roles[c.role] : null;
    if (c.whileState && r?.state !== c.whileState) continue;
    q.flags.push(c.flag);
    if (r && c.state) r.state = c.state;
    if (c.effect) effect(e, q, c.effect);
    else e.fact(q, { act: 'clock', what: c.flag });
  }
}

/** What a clock does to the world: a debt grows, the creditor's men come, the creditor goes to the law. */
function effect(e: QuestEngine, q: Quest, what: 'interest' | 'dun' | 'law'): void {
  const debt = q.roles.debt, who = q.roles.creditor ?? q.giver, now = e.s.game.time;
  if (what === 'interest' && debt?.count) {
    debt.count = Math.round(debt.count * 1.1);
    q.words.amount = moneyWords(debt.count);
    q.words.amountN = String(debt.count);
    for (const p of q.parts) for (const k of p.tasks) for (const o of k.options ?? []) if (o.needsCopper) {
      o.needsCopper = debt.count;
      o.label = o.label.replace(/\(([^()]*)\)$/, `(${q.words.amount})`);
    }
    e.fact(q, { act: 'interest', who: whoOf(who), what: q.words.amount });
    e.s.game.say(`What you owe ${whoOf(who)} has grown to ${q.words.amount}.`);
  } else if (what === 'dun') {
    if (who.kind === 'person') e.s.people.opinions.add(who.id, who.name, 'will not pay what is owed', -15, now, 60);
    e.fact(q, { act: 'dunned', who: whoOf(who) });
    e.s.game.say(`Word reaches you that ${whoOf(who)} has sent men asking after you, and after what you owe.`);
  } else if (what === 'law' && who.siteId) {
    e.s.law.crime({ id: who.siteId, name: who.siteName ?? '' }, 'debt', whoOf(who), 1, now, debt?.count ?? 50);
    e.fact(q, { act: 'law', who: whoOf(who), where: who.siteName });
    e.s.game.say(`${whoOf(who)} has gone to the law in ${who.siteName}: you are wanted there for a debt unpaid.`);
  }
}
