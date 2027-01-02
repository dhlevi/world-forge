/**
 * Builds the atlas and the game side by side, with a front page to choose between them, into
 * release/site: what the desktop app holds (apps/desktop/scripts/renderer.mjs) and what itch.io is
 * given. Every address in it is relative, so it runs from any folder of any site.
 *
 *   node tools/build-site.mjs [--zip]     (--zip: also release/world-forge-web.zip, for itch.io)
 */
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const root = fileURLToPath(new URL('..', import.meta.url)), release = join(root, 'release'), out = join(release, 'site');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const [name, folder, env] of [['atlas', 'atlas', { VITE_GAME_URL: '../play/index.html' }], ['game', 'play', { VITE_ATLAS_URL: '../atlas/index.html' }]]) {
  execSync(`npx vite build --outDir "${join(out, folder)}" --emptyOutDir`, { cwd: join(root, 'apps', name), stdio: 'inherit', env: { ...process.env, ...env, BASE_PATH: './' } });
  if (!existsSync(join(out, folder, 'index.html'))) throw new Error(`The ${name} build left no index.html.`);
}
// The tileset's template is for those who draw the tiles, not for players.
for (const f of ['tileset-template.png', 'tileset-template-key.png', 'tileset-template.json']) rmSync(join(out, 'play/tileset', f), { force: true });
cpSync(join(root, 'tools/front'), out, { recursive: true });

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
const all = files(out).filter((f) => !f.endsWith('.DS_Store'));
console.log(`${all.length} files in ${relative(root, out)}`);
if (process.argv.includes('--zip')) {
  const zip = join(release, 'world-forge-web.zip');
  writeFileSync(zip, zipSync(Object.fromEntries(all.map((f) => [relative(out, f).split(sep).join('/'), new Uint8Array(readFileSync(f))])), { level: 9 }));
  console.log(`${relative(root, zip)}: ${(readFileSync(zip).length / 1e6).toFixed(1)} MB`);
}
