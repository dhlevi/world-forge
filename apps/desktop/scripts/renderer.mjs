/**
 * Builds the front page, the atlas and the game (tools/build-site.mjs) and copies them into
 * renderer/, which the desktop app serves.
 */
import { execSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const out = path.resolve(here, '../renderer');
execSync('node tools/build-site.mjs', { cwd: root, stdio: 'inherit' });
rmSync(out, { recursive: true, force: true });
cpSync(path.join(root, 'release/site'), out, { recursive: true });
console.log(`Copied the site into ${out}`);
