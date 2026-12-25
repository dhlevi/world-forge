/** A colour (#rrggbb) made darker or lighter by a factor, as CSS. */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16) || 0x808080;
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
