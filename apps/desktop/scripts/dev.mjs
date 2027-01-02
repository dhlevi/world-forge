/**
 * Development: starts the Vite dev servers of the game and the atlas, waits for them, then opens the
 * game in Electron (with the main process freshly compiled; the Go menu changes to the atlas). Edits
 * to either reload in the window as in a browser.
 */
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const desktop = path.resolve(here, '..');
const GAME = { name: 'game', port: 5180, url: 'http://localhost:5180/' }, ATLAS = { name: 'atlas', port: 5173, url: 'http://localhost:5173/' };

execSync('npx tsc -p tsconfig.json', { cwd: desktop, stdio: 'inherit' });
const env = { ...process.env, VITE_ATLAS_URL: ATLAS.url, VITE_GAME_URL: GAME.url };
const servers = [GAME, ATLAS].map((x) => spawn('npm', ['run', 'dev', '-w', `@worldforge/${x.name}`, '--', '--port', String(x.port), '--strictPort'], { cwd: root, stdio: 'inherit', env, shell: process.platform === 'win32' }));

async function waitFor(url, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`The dev server did not start at ${url}`);
}

await Promise.all([GAME, ATLAS].map((x) => waitFor(x.url, 60000)));
const electron = createRequire(import.meta.url)('electron');
const app = spawn(electron, ['.'], { cwd: desktop, stdio: 'inherit', env: { ...process.env, WF_DEV_URL: GAME.url, WF_DEV_ATLAS_URL: ATLAS.url } });
const stop = () => {
  for (const x of servers) x.kill();
  app.kill();
};
app.on('exit', () => {
  for (const x of servers) x.kill();
  process.exit(0);
});
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
