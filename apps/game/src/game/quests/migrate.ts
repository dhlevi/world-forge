/**
 * Quests saved before the story templates (stage Q2), brought into the shape of the engine now
 * (docs/architecture.md, Saving): read when a game is loaded.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { cap } from '../../util';
import { whoOf, type QTask, type Quest, type RoleRef } from './model';
import { TEMPLATE_BY_ID, type BeatSpec } from './templates';

/** A quest saved before the templates (stage Q2) in the shape of the engine now. */
export function migrate(q: Quest & { kind?: string; tasks?: { type: string; what: string; match?: string; count?: number; species?: string[]; got?: number; lon?: number; lat?: number; radiusM?: number; siteId?: string; done?: boolean }[] }): Quest | null {
  if (Array.isArray(q.parts)) return q;
  if (!q.kind || !Array.isArray(q.tasks)) return null;
  const t = TEMPLATE_BY_ID.get(`job_${q.kind}`);
  if (!t) return null;
  const old = q.giver as RoleRef & { placeId?: string };
  const giver: RoleRef = old.kind === 'place' ? { ...old, id: old.placeId ?? old.id ?? old.name } : old;
  const types: Record<string, QTask['type']> = { bring: 'collect', reach: 'explore', deliver: 'deliver', defeat: 'defeat' };
  const beat: BeatSpec = t.beats.find((b) => b.id === t.start)!;
  const tasks: QTask[] = q.tasks.map((k, i) => ({
    id: `${beat.id}.${i}`, type: types[k.type] ?? 'collect', label: cap(k.what), ...(k.match ? { match: k.match } : {}), ...(k.count ? { count: k.count } : {}),
    ...(k.species ? { species: k.species, got: k.got ?? 0 } : {}), ...(k.lon !== undefined ? { lon: k.lon, lat: k.lat, radiusM: k.radiusM ?? 150 } : {}),
    ...(k.type === 'bring' ? { deliverTo: 'giver' } : {}), ...(k.type === 'deliver' ? { role: 'town', siteId: k.siteId } : {}), ...(k.done ? { done: true } : {}),
  }));
  const deliverSite = q.tasks.find((k) => k.type === 'deliver');
  return {
    id: q.id, template: t.id, level: 'job', title: q.title, text: q.text, giver, roles: { giver, ...(deliverSite ? { town: { kind: 'site', id: deliverSite.siteId ?? '', name: deliverSite.what.replace(/^the letter carried to /, ''), siteId: deliverSite.siteId } } : {}) },
    parts: [{ beat: beat.id, level: 'task', title: beat.title, tasks, state: q.state === 'active' ? 'active' : 'done', began: q.took ?? q.posted }],
    beat: q.state === 'active' ? beat.id : null, flags: [], state: q.state, posted: q.posted, took: q.took, deadline: q.deadline, reward: q.reward, spoilt: [],
    facts: (q.facts ?? []).map((f) => (f.act === 'took' ? { ...f, who: f.who ?? f.where, what: q.title } : f)), seed: hashString(q.id), n: 1, deep: false, words: { giver: whoOf(giver) },
  };
}
