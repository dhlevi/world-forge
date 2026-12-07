/** Money in words. */
// ---- Belongings ----------------------------------------------------------------------------------

/**
 * Money in words: "3 gold, 4 silver and 7 copper". A poor realm mints only copper and silver
 * (`metals` 2: docs/design/economy.md, E5): its coin is told in those alone ("347 silver and 2 copper").
 */
export function moneyText(copper: number, metals: 2 | 4 = 4): string {
  if (metals === 2) {
    const s2 = Math.floor(copper / 10), c2 = Math.floor(copper % 10);
    const p2 = [s2 && `${s2} silver`, c2 && `${c2} copper`].filter(Boolean) as string[];
    return p2.length ? p2.join(' and ') : 'no money';
  }
  const p = Math.floor(copper / 1000), g = Math.floor((copper % 1000) / 100), s = Math.floor((copper % 100) / 10), c = Math.floor(copper % 10);
  const parts = [p && `${p} platinum`, g && `${g} gold`, s && `${s} silver`, c && `${c} copper`].filter(Boolean) as string[];
  if (!parts.length) return 'no money';
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
