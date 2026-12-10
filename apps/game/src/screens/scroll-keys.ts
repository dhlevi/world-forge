/**
 * Scrolling a popup's long list or text from the keyboard (from play, 9 December 2026): the arrows a
 * line at a time, Page Up and Page Down (and Space, Shift+Space) a page, Home and End to either end.
 * The popups take every key while on top (engine/screens.ts), so the browser's own scrolling never
 * reaches them; each scrollable popup passes its keys here first.
 */

/** The element of a popup that scrolls, found by its class among the popups shown (the topmost last). */
export function scroller(selector: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const all = document.querySelectorAll<HTMLElement>(selector);
  return all.length ? all[all.length - 1] : null;
}

/** Scrolls an element for a key, if it is a scrolling key. Returns whether the key was used. */
export function scrollKeys(e: KeyboardEvent, el: HTMLElement | null): boolean {
  if (!el || e.ctrlKey || e.metaKey || e.altKey) return false;
  const line = 48, page = Math.max(line, el.clientHeight * 0.85);
  const by: Record<string, number> = {
    ArrowDown: line, ArrowUp: -line, PageDown: page, PageUp: -page,
    Space: e.shiftKey ? -page : page, Home: -el.scrollHeight, End: el.scrollHeight,
  };
  const d = by[e.code];
  if (d === undefined) return false;
  el.scrollBy({ top: d, behavior: 'smooth' });
  return true;
}
