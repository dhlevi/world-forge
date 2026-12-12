/**
 * Things learnt that are not skills (docs/design/magic.md, Stage M2; crafting.md, Learning): the
 * crafts' taught recipes, and how far along each piece of study is (a part of magic from a
 * treatise, a found spell being decoded, a recipe being worked out). The parts of magic themselves
 * are kept with the rest of a mage's magic (components/magic.ts).
 */
import { Component } from '../actor';

export interface LearntData {
  /** Taught recipes learnt, by id. */
  recipes: string[];
  /** Study under way: seconds done, by what ("part:element:fire", "decode:Burning Ray", "recipe:carve_jug"). */
  progress: Record<string, number>;
  /** The places whose masters have taken the wanderer as a pupil (a tower's master, a true witch), by place id. */
  accepted?: string[];
}

export class Learnt extends Component {
  static readonly key = 'learnt';
  constructor(public d: LearntData) {
    super();
  }

  static empty(): LearntData {
    return { recipes: [], progress: {} };
  }

  knowsRecipe(id: string): boolean {
    return this.d.recipes.includes(id);
  }

  learnRecipe(id: string): void {
    if (!this.d.recipes.includes(id)) this.d.recipes.push(id);
    delete this.d.progress[`recipe:${id}`];
    this.touched();
  }

  /** Whether a place's master has taken the wanderer as a pupil. */
  isAccepted(placeId: string): boolean {
    return !!this.d.accepted?.includes(placeId);
  }

  accept(placeId: string): void {
    this.d.accepted = [...new Set([...(this.d.accepted ?? []), placeId])];
    this.touched();
  }

  /** Study done on a thing (seconds). */
  done(key: string): number {
    return this.d.progress[key] ?? 0;
  }

  /** Adds study to a thing; returns the total. */
  study(key: string, seconds: number): number {
    this.d.progress[key] = (this.d.progress[key] ?? 0) + seconds;
    this.touched();
    return this.d.progress[key];
  }

  /** Study finished (or given up): forgotten. */
  clear(key: string): void {
    delete this.d.progress[key];
    this.touched();
  }

  toJSON(): LearntData {
    return JSON.parse(JSON.stringify(this.d));
  }

  static fromJSON(d: LearntData): Learnt {
    return new Learnt({ ...Learnt.empty(), ...(d ?? {}) });
  }
}
