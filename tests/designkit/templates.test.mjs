// The shipped templates must satisfy the kit's own rules — otherwise the rules are not satisfiable
// or the examples are lying. Includes a drift guard: tokens.css is generated, never hand-edited.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const DESIGN = path.join(root, 'plugins/designkit/skills/design');
const T = path.join(DESIGN, 'templates');
const imp = (p) => import(new URL(`file:///${p.replace(/\\/g, '/')}`));
const { parseFrontMatter, toCss } = await imp(path.join(DESIGN, 'scripts/tokens.mjs'));
const { lintPaths } = await imp(path.join(DESIGN, 'scripts/designlint.mjs'));

test('templates/tokens.css is exactly what DESIGN.template.md generates (no drift)', () => {
  const generated = toCss(parseFrontMatter(fs.readFileSync(path.join(T, 'DESIGN.template.md'), 'utf8')));
  assert.equal(fs.readFileSync(path.join(T, 'tokens.css'), 'utf8').replace(/\r\n/g, '\n'), generated, 'run: node scripts/tokens.mjs css templates/DESIGN.template.md --out templates/tokens.css');
});

test('every shipped template and the Operate example pass designlint with zero findings', () => {
  const r = lintPaths([path.join(T, 'base.css'), path.join(T, 'tokens.css'), path.join(T, 'operate-example.html')]);
  assert.deepEqual(r.findings, []);
});

test('base.css uses only variables that tokens.css defines', () => {
  const css = fs.readFileSync(path.join(T, 'base.css'), 'utf8') + fs.readFileSync(path.join(T, 'operate-example.html'), 'utf8');
  const defined = new Set([...fs.readFileSync(path.join(T, 'tokens.css'), 'utf8').matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  const used = [...css.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]);
  const missing = [...new Set(used)].filter((v) => !defined.has(v));
  assert.deepEqual(missing, [], `variables used but never defined: ${missing.join(', ')}`);
});
