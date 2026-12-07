/**
 * Runs the game's test scripts side by side (docs/architecture.md, Tests): the scripts named in
 * `test:serial` of package.json, so many at once (TEST_JOBS, else the machine's cores, at most six:
 * each may make a world of its own, a gigabyte or so), the slowest first by their last times. Each
 * script's output is kept and shown in full if it fails; one line is printed for each as it ends.
 * Exits non-zero if any failed.
 *
 *   node apps/game/scripts/run-all.mjs [names...]   (names: only the scripts whose name has one)
 */
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, '..');
const pkg = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'));
const want = process.argv.slice(2);
const scripts = [...pkg.scripts['test:serial'].matchAll(/tsx (scripts\/[\w-]+\.ts)/g)].map((m) => m[1]).filter((f) => !want.length || want.some((w) => f.includes(w)));
const tsx = join(dirname(createRequire(import.meta.url).resolve('tsx/package.json')), 'dist/cli.mjs');
const jobs = Math.max(1, Number(process.env.TEST_JOBS) || Math.min(6, availableParallelism()));

// The last times (kept out of the repository, with the other caches), the slowest first.
const cacheDir = join(app, 'node_modules/.cache');
const cacheFile = join(cacheDir, 'worldforge-test-times.json');
let times = {};
try {
  times = JSON.parse(readFileSync(cacheFile, 'utf8'));
} catch {
  times = {};
}
const queue = [...scripts].sort((a, b) => (times[b] ?? 60) - (times[a] ?? 60));

const t0 = Date.now();
const failed = [];
let slow = 0;
const run = (file) => new Promise((resolve) => {
  const start = Date.now();
  const child = spawn(process.execPath, [tsx, file], { cwd: app, env: process.env });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  child.on('close', (code) => {
    const s = (Date.now() - start) / 1000;
    times[file] = Math.round(s);
    const nSlow = (out.match(/^SLOW /gm) ?? []).length;
    slow += nSlow;
    console.log(`${code === 0 ? 'pass' : 'FAIL'} ${file} (${s.toFixed(0)} s)${nSlow ? `, ${nSlow} timing${nSlow > 1 ? 's' : ''} over budget` : ''}`);
    if (code !== 0) failed.push({ file, out });
    resolve();
  });
});

console.log(`${scripts.length} test scripts, ${jobs} at a time`);
const workers = Array.from({ length: jobs }, async () => {
  while (queue.length) await run(queue.shift());
});
await Promise.all(workers);

try {
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(cacheFile, JSON.stringify(times, null, 1));
} catch {
  // (No cache: the next run orders them as listed.)
}
for (const f of failed) console.log(`\n==== ${f.file} ====\n${f.out}`);
const all = ((Date.now() - t0) / 1000).toFixed(0);
console.log(failed.length ? `\n${failed.length} of ${scripts.length} scripts failed (${all} s): ${failed.map((f) => f.file).join(', ')}` : `\nAll ${scripts.length} scripts passed (${all} s)${slow ? `; ${slow} timings over budget (STRICT_TIMING=1 fails on them)` : ''}.`);
process.exit(failed.length ? 1 : 0);
