/**
 * Ways through a town's houses (from play, 8 December 2026): houses packed along the blocks could
 * close off a yard, or a gap between them, with no way in but over the roofs, and the back doors on
 * it with it. A town's buildings as the tiles lay them (turned square to the grid, a tile built on
 * where its middle falls in one: local/chunk.ts); the open ground not reached from the edge of the
 * town is a pocket, and each pocket of some size is opened by taking away the smallest ordinary
 * house between it and the ground that is reached (or, deeper in, the smallest about it), until none
 * is left. Named and notable buildings stay.
 */

/** The least pocket opened (tiles). */
const CELL = 1, LEAST = 4;

/** A building as the tiles lay it: its ring in tile units (x east, y south), and whether it may be taken away. */
export interface PocketBuilding {
  q: [number, number][];
  free: boolean;
}

/**
 * The buildings (by index) to take away so that no pocket of open ground is left closed in, and the
 * tiles of the small pockets left (no door should open onto them), as "x,y" in tiles. A town's walls
 * are put in as buildings that stay, and `gates` are the tiles where one may walk through them.
 */
export function pocketHouses(input: PocketBuilding[], gates: readonly [number, number][] = []): { drop: Set<number>; closed: Set<string> } {
  const builds = input.map((b) => {
    let a = 0;
    const q = b.q;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) a += (q[j][0] + q[i][0]) * (q[j][1] - q[i][1]);
    return { q, free: b.free, area: Math.abs(a) / 2 };
  });
  if (builds.length < 4) return { drop: new Set(), closed: new Set() };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of builds) for (const v of b.q) {
    x0 = Math.min(x0, v[0]); y0 = Math.min(y0, v[1]); x1 = Math.max(x1, v[0]); y1 = Math.max(y1, v[1]);
  }
  x0 = Math.floor(x0) - 4; y0 = Math.floor(y0) - 4; x1 += 4; y1 += 4;
  const W = Math.ceil((x1 - x0) / CELL), H = Math.ceil((y1 - y0) / CELL), N = W * H;
  // Which building each tile is (0: open ground).
  const owner = new Int32Array(N);
  const cellsOf: number[][] = builds.map(() => []);
  builds.forEach((b, bi) => {
    const q = b.q;
    let ylo = Infinity, yhi = -Infinity;
    for (const v of q) {
      ylo = Math.min(ylo, v[1]);
      yhi = Math.max(yhi, v[1]);
    }
    const r0 = Math.max(0, Math.floor((ylo - y0) / CELL)), r1 = Math.min(H - 1, Math.ceil((yhi - y0) / CELL));
    for (let r = r0; r <= r1; r++) {
      const y = y0 + (r + 0.5) * CELL, xs: number[] = [];
      for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
        const [ax, ay] = q[i], [bx, by] = q[j];
        if ((ay > y) !== (by > y)) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, c) => a - c);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil((xs[k] - x0) / CELL - 0.5)), c1 = Math.min(W - 1, Math.floor((xs[k + 1] - x0) / CELL - 0.5));
        for (let c = c0; c <= c1; c++) {
          owner[r * W + c] = bi + 1;
          cellsOf[bi].push(r * W + c);
        }
      }
    }
  });
  for (const [x, y] of gates) if (x >= x0 && y >= y0 && x < x0 + W && y < y0 + H) owner[(y - y0) * W + x - x0] = 0;
  // The ground reached from the plan's edge (walking on the open ground).
  const reached = new Uint8Array(N);
  const stack: number[] = [];
  const spread = () => {
    while (stack.length) {
      const k = stack.pop()!, x = k % W, y = (k / W) | 0;
      if (x > 0) visit(k - 1);
      if (x < W - 1) visit(k + 1);
      if (y > 0) visit(k - W);
      if (y < H - 1) visit(k + W);
    }
  };
  const visit = (k: number) => {
    if (reached[k] || owner[k]) return;
    reached[k] = 1;
    stack.push(k);
  };
  for (let x = 0; x < W; x++) {
    visit(x);
    visit((H - 1) * W + x);
  }
  for (let y = 0; y < H; y++) {
    visit(y * W);
    visit(y * W + W - 1);
  }
  spread();
  const gone = new Set<number>();
  // The pockets, one at a time: each opened by the smallest house that lets it out.
  const comp = new Int32Array(N);
  let id = 0;
  for (let k0 = 0; k0 < N; k0++) {
    if (reached[k0] || owner[k0] || comp[k0]) continue;
    // The pocket's tiles.
    id++;
    const cells = [k0];
    comp[k0] = id;
    for (let i = 0; i < cells.length; i++) {
      const k = cells[i], x = k % W, y = (k / W) | 0;
      for (const n of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, y > 0 ? k - W : -1, y < H - 1 ? k + W : -1]) {
        if (n < 0 || owner[n] || reached[n] || comp[n]) continue;
        comp[n] = id;
        cells.push(n);
      }
    }
    if (cells.length < LEAST) continue;
    // Open it: up to a few houses deep, the smallest about it each time (one reaching the open ground first).
    let open = false;
    for (let tries = 0; tries < 4 && !open; tries++) {
      const about = new Map<number, boolean>();
      for (const k of cells) {
        const x = k % W, y = (k / W) | 0;
        for (const n of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, y > 0 ? k - W : -1, y < H - 1 ? k + W : -1]) {
          if (n < 0 || !owner[n]) continue;
          const bi = owner[n] - 1;
          if (!builds[bi].free || about.has(bi)) continue;
          about.set(bi, touches(bi + 1));
        }
      }
      if (!about.size) break;
      const pick = [...about].sort((a, b) => Number(b[1]) - Number(a[1]) || builds[a[0]].area - builds[b[0]].area)[0][0];
      gone.add(pick);
      // Its tiles are open ground now, part of the pocket.
      for (const k of cellsOf[pick]) {
        if (owner[k] !== pick + 1) continue;
        owner[k] = 0;
        comp[k] = id;
        cells.push(k);
      }
      // Reached, if it touches the reached ground: the pocket is let out.
      if (cells.some((k) => neighbourReached(k))) {
        for (const k of cells) visit(k);
        spread();
        open = true;
      }
    }
  }
  // What is still closed in: the small pockets.
  const closed = new Set<string>();
  for (let k = 0; k < N; k++) if (!reached[k] && !owner[k]) closed.add(`${x0 + (k % W)},${y0 + ((k / W) | 0)}`);
  return { drop: gone, closed };

  function touches(o: number): boolean {
    return cellsOf[o - 1].some((k) => owner[k] === o && neighbourReached(k));
  }
  function neighbourReached(k: number): boolean {
    const x = k % W, y = (k / W) | 0;
    return (x > 0 && !!reached[k - 1]) || (x < W - 1 && !!reached[k + 1]) || (y > 0 && !!reached[k - W]) || (y < H - 1 && !!reached[k + W]);
  }
}
