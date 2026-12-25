/**
 * Finds the same function written in two places (docs/architecture.md, One copy of a thing): every function and method of the core, the game
 * and the atlas is reduced to its shape, with the names it gives its own parameters and variables and its types left out, and two of one
 * shape fail the check. Those too short to be worth sharing are passed over.
 *
 *   node tools/check-copies.mjs [--all]     (--all: lists those allowed too)
 *
 * One that must stay double is allowed below, with why.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const WHERE = ['packages/core/src', 'apps/game/src', 'apps/atlas/src'];
/** The least it takes to be worth sharing: so many tokens in its body. */
const LEAST = 38;
/** Copies kept on purpose: the names of a pair's functions, and why. */
const ALLOWED = new Map([]);

const files = [];
const walk = (d) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) walk(join(d, e.name));
    else if (/\.(ts|vue)$/.test(e.name)) files.push(join(d, e.name));
  }
};
for (const w of WHERE) walk(join(ROOT, w));

/** A function's shape: its tokens, its own names numbered in the order they come, its types left out. */
function shape(fn) {
  const own = new Map(), out = [];
  const declare = (n) => {
    if (ts.isIdentifier(n)) own.set(n.text, own.get(n.text) ?? `$${own.size}`);
    else for (const e of n.elements ?? []) if (e.name) declare(e.name);
  };
  const find = (n) => {
    if ((ts.isParameter(n) || ts.isVariableDeclaration(n)) && n.name) declare(n.name);
    ts.forEachChild(n, find);
  };
  find(fn);
  const put = (n) => {
    if (ts.isTypeNode(n) && !ts.isExpressionWithTypeArguments(n)) return;
    if (ts.isAsExpression(n) || ts.isNonNullExpression(n)) return put(n.expression);
    if (ts.isIdentifier(n)) {
      const property = ts.isPropertyAccessExpression(n.parent) && n.parent.name === n;
      return void out.push(property ? n.text : own.get(n.text) ?? n.text);
    }
    const kids = n.getChildren();
    if (!kids.length) return void (n.kind !== ts.SyntaxKind.SemicolonToken && n.getText() && out.push(n.getText()));
    if (ts.isJSDoc(n)) return;
    for (const k of kids) put(k);
  };
  fn.parameters.forEach((p) => put(p));
  const params = out.length;
  put(fn.body);
  return { key: out.join(' ').replace(/^(.*?)\{ return (.*) \}$/, '$1$2'), n: out.length - params };
}

const seen = new Map();
for (const f of files) {
  let text = readFileSync(f, 'utf8');
  if (f.endsWith('.vue')) {
    const m = /<script[^>]*>([\s\S]*?)<\/script>/.exec(text);
    if (!m) continue;
    text = '\n'.repeat(text.slice(0, m.index).split('\n').length - 1) + m[1];
  }
  const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true);
  const visit = (n) => {
    if ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && n.body) {
      const name = n.name?.getText() ?? (ts.isVariableDeclaration(n.parent) ? n.parent.name.getText() : null);
      if (name) {
        const { key, n: size } = shape(n);
        if (size >= LEAST) (seen.get(key) ?? seen.set(key, []).get(key)).push({ name, size, at: `${relative(ROOT, f)}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}` });
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}

let bad = 0;
for (const l of [...seen.values()].filter((x) => x.length > 1).sort((a, b) => b[0].size * b.length - a[0].size * a.length)) {
  const why = ALLOWED.get(l[0].name);
  if (why && !process.argv.includes('--all')) continue;
  if (!why) bad++;
  console.log(`${why ? 'allowed' : 'copied '} ${l[0].size} tokens: ${l.map((x) => `${x.name} (${x.at})`).join(', ')}${why ? `: ${why}` : ''}`);
}
if (bad) {
  console.log(`\n${bad} functions are written more than once: keep one, where both may use it (docs/architecture.md, One copy of a thing).`);
  process.exitCode = 1;
} else console.log(`Copies: none among the functions of ${files.length} files.`);
