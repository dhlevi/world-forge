/** The plan of a settlement of the wanderer's own, drawn as the plans of other towns are (game/home/village-plan.ts says what is on it; worker/sites.ts draws theirs). */
import { LocalFrame } from '@worldforge/core/towns/plan';
import type { PlanImage } from '../../worker/protocol';
import type { Shape, VillagePlan } from '../home/village-plan';

const INK = '#3f3126', PAPER = '#e4dcbc', GRASS = '#d5d8ab', WATER = '#a9c3cc', ROCK = '#cdc4b0';
type Pen = Pick<CanvasRenderingContext2D, 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'fillRect' | 'strokeRect' | 'beginPath' | 'moveTo' | 'lineTo' | 'closePath' | 'fill' | 'stroke' | 'arc' | 'ellipse'>;
/** A number of its own for a place on the plan (0 to 1). */
const odd = (a: number, b: number): number => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

function tree(g: Pen, x: number, y: number, r: number): void {
  g.beginPath();
  g.ellipse(x + r * 0.35, y + r * 0.4, r, r * 0.8, 0, 0, Math.PI * 2);
  g.fillStyle = 'rgba(63,49,38,0.22)';
  g.fill();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = odd(x, y) < 0.5 ? '#9fae74' : '#8fa169';
  g.fill();
  g.strokeStyle = 'rgba(63,49,38,0.55)';
  g.lineWidth = Math.max(0.6, r * 0.14);
  g.stroke();
}
/** A roof from above: its two sides, the far one in shade, and a shadow on the ground. */
function roof(g: Pen, x: number, y: number, w: number, h: number, fill: string, k: number): void {
  g.fillStyle = 'rgba(63,49,38,0.28)';
  g.fillRect(x + k, y + k, w, h);
  g.fillStyle = fill;
  g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(63,49,38,0.16)';
  if (w >= h) g.fillRect(x, y + h / 2, w, h / 2);
  else g.fillRect(x + w / 2, y, w / 2, h);
  g.strokeStyle = INK;
  g.lineWidth = Math.max(0.8, k * 0.35);
  g.strokeRect(x, y, w, h);
  g.beginPath();
  if (w >= h) {
    g.moveTo(x, y + h / 2);
    g.lineTo(x + w, y + h / 2);
  } else {
    g.moveTo(x + w / 2, y);
    g.lineTo(x + w / 2, y + h);
  }
  g.stroke();
}
const ROOF: Partial<Record<Shape['kind'], string>> = { house: '#cdbd9c', byre: '#d8cfae', work: '#c9a283', own: '#c98f5f' };

/** `k`: pixels to a metre. */
export function paintVillage(g: Pen, p: VillagePlan, k: number): void {
  const px = (m: number) => (m + p.r) * k, size = 2 * p.r * k;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, size, size);
  const trees: [number, number, number][] = [], l = p.lie;
  if (l) {
    const c = size / l.n, on = (i: number, j: number) => (i < 0 || j < 0 || i >= l.n || j >= l.n ? '?' : l.cells[j * l.n + i]);
    for (let j = 0; j < l.n; j++) for (let i = 0; i < l.n; i++) {
      const q = on(i, j);
      if (q === '?') continue;
      g.fillStyle = q === 'w' ? WATER : q === 'r' ? ROCK : GRASS;
      g.fillRect(i * c - 0.5, j * c - 0.5, c + 1, c + 1);
      if (q === 't') trees.push([(i + 0.3 + odd(i, j) * 0.4) * c, (j + 0.3 + odd(j, i) * 0.4) * c, c * (0.42 + odd(i + 9, j) * 0.2)]);
    }
    // The water's edge.
    g.strokeStyle = 'rgba(63,49,38,0.5)';
    g.lineWidth = Math.max(1, k * 0.5);
    for (let j = 0; j < l.n; j++) for (let i = 0; i < l.n; i++) if (on(i, j) === 'w') for (const [a, b, x0, y0, x1, y1] of [[1, 0, 1, 0, 1, 1], [-1, 0, 0, 0, 0, 1], [0, 1, 0, 1, 1, 1], [0, -1, 0, 0, 1, 0]]) {
      if (/[w?]/.test(on(i + a, j + b))) continue;
      g.beginPath();
      g.moveTo((i + x0) * c, (j + y0) * c);
      g.lineTo((i + x1) * c, (j + y1) * c);
      g.stroke();
    }
  }
  const box = (q: Shape): [number, number, number, number] => [px(q.x0), px(q.y0), q.w * k, q.h * k], of = (...ks: Shape['kind'][]) => p.shapes.filter((q) => ks.includes(q.kind));
  for (const q of of('field', 'garden', 'pen')) {
    const [x, y, w, h] = box(q);
    g.fillStyle = q.kind === 'field' ? '#d9c88c' : q.kind === 'garden' ? '#b9c48a' : '#dcd3ae';
    g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(63,49,38,0.45)';
    g.lineWidth = Math.max(0.6, k * 0.25);
    g.strokeRect(x, y, w, h);
    if (q.kind === 'pen') continue;
    g.beginPath();
    for (let a = y + k * 1.5; a < y + h; a += k * 1.5) {
      g.moveTo(x, a);
      g.lineTo(x + w, a);
    }
    g.stroke();
  }
  // Streets: their edges first, and then all of them, so that they run into one another.
  for (const edge of [true, false]) for (const q of of('street', 'cobbles')) {
    const [x, y, w, h] = box(q), e = edge ? k * 0.5 : 0;
    g.fillStyle = edge ? 'rgba(63,49,38,0.55)' : q.kind === 'cobbles' ? '#d0c8b6' : '#e3d3a4';
    g.fillRect(x - e, y - e, w + 2 * e, h + 2 * e);
  }
  const clear = p.shapes.filter((q) => q.kind !== 'wall').map(box);
  for (const [x, y, r] of trees) if (!clear.some(([a, b, w, h]) => x > a - r && x < a + w + r && y > b - r && y < b + h + r)) tree(g, x, y, r);
  for (const q of of('byre', 'house', 'work', 'own')) roof(g, ...box(q), ROOF[q.kind]!, k * 1.1);
  for (const q of of('camp')) {
    const [x, y, w, h] = box(q);
    g.beginPath();
    g.moveTo(x + w / 2, y);
    g.lineTo(x + w, y + h);
    g.lineTo(x, y + h);
    g.closePath();
    g.fillStyle = '#efe6cc';
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = Math.max(0.8, k * 0.35);
    g.stroke();
  }
  for (const q of of('burnt')) {
    const [x, y, w, h] = box(q);
    g.fillStyle = '#6a5d52';
    g.fillRect(x, y, w, h);
    g.strokeStyle = INK;
    g.lineWidth = Math.max(1, k * 0.5);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + w, y + h);
    g.moveTo(x + w, y);
    g.lineTo(x, y + h);
    g.stroke();
  }
  // The stakes, with six paces open at the middle of each side.
  for (const q of of('wall')) {
    const [x, y, w, h] = box(q), gap = 3 * k;
    g.strokeStyle = INK;
    g.lineWidth = Math.max(2, k * 1.1);
    g.beginPath();
    for (const [ax, ay, bx, by] of [[x, y, x + w, y], [x, y + h, x + w, y + h], [x, y, x, y + h], [x + w, y, x + w, y + h]]) {
      const mx = (ax + bx) / 2, my = (ay + by) / 2, dx = Math.sign(bx - ax) * gap, dy = Math.sign(by - ay) * gap;
      g.moveTo(ax, ay);
      g.lineTo(mx - dx, my - dy);
      g.moveTo(mx + dx, my + dy);
      g.lineTo(bx, by);
    }
    g.stroke();
  }
}

/** Drawn, as the view of a town wants it. */
export function villageImage(id: string, p: VillagePlan, lon: number, lat: number): PlanImage {
  const k = 6, cv = new OffscreenCanvas(Math.ceil(2 * p.r * k), Math.ceil(2 * p.r * k)), fr = new LocalFrame(lon, lat), [west, south] = fr.toLL([-p.r, -p.r]), [east, north] = fr.toLL([p.r, p.r]);
  paintVillage(cv.getContext('2d')!, p, k);
  return { id, bitmap: cv.transferToImageBitmap(), west, south, east, north };
}
