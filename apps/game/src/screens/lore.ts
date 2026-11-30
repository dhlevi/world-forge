/**
 * The lore windows opened from the character sheet (from play, 30 November 2026): a language the
 * wanderer speaks (its sounds, grammar, numbers, writing, words, and a translator to play with),
 * and what they know of a realm's history and law, a faith, or a land's nature (worker/lore.ts).
 * What is shown grows with what is known: each part opens as the skill or knowledge reaches it.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { LoreDoc, LoreKind } from '../worker/protocol';
import LanguageView from './views/LanguageView.vue';
import { LANG_TABS, type LangTab } from './lore-tabs';
import LoreView from './views/LoreView.vue';


/** Keys typed into a field (the translator, the word search) are the field's, Esc aside. */
const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

/** A language the wanderer has some of: by its people's index (CULTURES), with how well they speak and read it. */
export class LanguageScreen extends Screen {
  readonly view = LanguageView;
  popup = true;
  readonly state = reactive({ tab: 'overview' as LangTab, query: '', phrase: 'The old king rules the great city.' });

  constructor(readonly culture: number, readonly speak: number, readonly read: number) {
    super();
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape') {
      if (typing(e)) (e.target as HTMLElement).blur();
      else this.close();
      return true;
    }
    if (typing(e)) return false;
    const n = /^Digit([1-7])$/.exec(e.code)?.[1];
    if (n) {
      this.state.tab = LANG_TABS[Number(n) - 1][0];
      return true;
    }
    return false;
  }
}

/** What the wanderer knows of a realm, a faith or a land: the lore asked of the worker, shown as far as their knowledge reaches. */
export class LoreScreen extends Screen {
  readonly view = LoreView;
  popup = true;
  readonly state = reactive({ doc: null as LoreDoc | null, loading: true, missing: false });

  constructor(readonly kind: LoreKind, readonly of: string, readonly level: number, ask: () => Promise<LoreDoc | null>) {
    super();
    void ask().then((d) => {
      this.state.doc = d;
      this.state.loading = false;
      this.state.missing = !d;
    }).catch(() => {
      this.state.loading = false;
      this.state.missing = true;
    });
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape') {
      this.close();
      return true;
    }
    return false;
  }
}
