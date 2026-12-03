/**
 * Coats of arms as images for the atlas: the drawing itself is the core's (render/heraldry.ts).
 */
import type { Arms } from '@worldforge/core/heraldry/arms';
import { drawArms } from '@worldforge/core/render/heraldry';

export * from '@worldforge/core/render/heraldry';

const urls = new Map<string, string>();

/** The arms as a PNG data URL, `w` CSS pixels wide (cached by key). */
export function armsImage(a: Arms, w: number, key: string): string {
  const k = `${key}:${w}`;
  let u = urls.get(k);
  if (!u) {
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * dpr);
    c.height = Math.ceil(w * (a.crowned ? 1.44 : 1.22) * dpr);
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    drawArms(g, a, 0, 1, w);
    u = c.toDataURL('image/png');
    urls.set(k, u);
    if (urls.size > 400) urls.delete(urls.keys().next().value!);
  }
  return u;
}

/** Raw pixels for a map icon. */
export function armsImageData(a: Arms, w: number, pixelRatio = 2): ImageData {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * pixelRatio);
  c.height = Math.ceil(w * (a.crowned ? 1.44 : 1.22) * pixelRatio);
  const g = c.getContext('2d')!;
  g.scale(pixelRatio, pixelRatio);
  drawArms(g, a, 0, 1, w);
  return g.getImageData(0, 0, c.width, c.height);
}

