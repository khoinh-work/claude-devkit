import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const SCRIPT = path.join(root, 'plugins/designkit/skills/design/scripts/tokens.mjs');
const TEMPLATE = path.join(root, 'plugins/designkit/skills/design/templates/DESIGN.template.md');
const { parseFrontMatter, toCss, check, contrast } = await import(new URL(`file:///${SCRIPT.replace(/\\/g, '/')}`));

const tmps = [];
after(() => tmps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const write = (text) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'tokens-'));
  tmps.push(d);
  const f = path.join(d, 'DESIGN.md');
  fs.writeFileSync(f, text);
  return f;
};
const cli = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: 'utf8' });
const rules = (text) => check(parseFrontMatter(text)).map((x) => x.rule);

const BAD = `---
name: Hỏng
colors:
  primary: "#BBBBBB"
  on-primary: "#FFFFFF"
  ink: "#1B2430"
  muted: "#CCCCCC"
  surface: "#FFFFFF"
typography:
  body:
    fontFamily: DM Sans
    fontSize: 11px
    lineHeight: 1.1
    letterSpacing: -0.08em
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    padding: 10px 16px
  button-primary-hover:
    backgroundColor: "{colors.khong-co}"
omitted:
  - elevation
  - shapes
---
# body
`;

test('the shipped template is clean under its own checker and parses', () => {
  const doc = parseFrontMatter(fs.readFileSync(TEMPLATE, 'utf8'));
  assert.equal(doc.colors.primary, '#0B6E4F');
  assert.equal(doc.typography.numeric.fontFeature, '"tnum" 1');
  assert.deepEqual(check(doc), []);
  assert.equal(cli('check', TEMPLATE).status, 0);
});

test('bad document triggers every check it was built to trigger', () => {
  const got = new Set(rules(BAD));
  for (const r of ['broken-ref', 'contrast-ratio', 'padding-not-dimension', 'no-vn-font', 'tight-leading', 'tight-body-leading', 'deep-tracking', 'tiny-text', 'no-tabular-numerals']) {
    assert.ok(got.has(r), `missing ${r}; got ${[...got]}`);
  }
  const msgs = check(parseFrontMatter(BAD)).filter((x) => x.rule === 'contrast-ratio').map((x) => x.message);
  assert.ok(msgs.some((m) => m.includes('components.button-primary')), 'component pair #FFFFFF on #BBBBBB must be flagged on its own');
  assert.ok(msgs.some((m) => m.includes('colors.muted')), 'page-surface pair must be flagged on its own');
});

test('exit codes: error → 1, warnings only → 0 unless --strict, unreadable → 2', () => {
  const bad = write(BAD);
  assert.equal(cli('check', bad).status, 1, 'broken-ref is an error');
  const warnOnly = write(BAD.replace('{colors.khong-co}', '{colors.primary}'));
  assert.equal(cli('check', warnOnly).status, 0);
  assert.equal(cli('check', warnOnly, '--strict').status, 1);
  assert.equal(cli('check', path.join(os.tmpdir(), 'no-such-DESIGN.md')).status, 2);
  assert.equal(cli('check', write('chỉ là văn bản, không có front matter')).status, 2);
});

test('hover variant inherits the missing half from its base component before judging contrast', () => {
  const ok = `---\nname: x\ncolors:\n  primary: "#0B6E4F"\n  on-primary: "#FFFFFF"\n  hover: "#095A40"\ncomponents:\n  btn:\n    backgroundColor: "{colors.primary}"\n    textColor: "{colors.on-primary}"\n  btn-hover:\n    backgroundColor: "{colors.hover}"\n---\n`;
  assert.ok(!rules(ok).includes('contrast-ratio'));
  const low = ok.replace('"#095A40"', '"#DDDDDD"');
  assert.ok(rules(low).includes('contrast-ratio'), 'a light hover background under white text must be caught');
});

test('contrast() matches known WCAG values', () => {
  assert.ok(Math.abs(contrast('#000000', '#FFFFFF') - 21) < 0.01);
  assert.ok(Math.abs(contrast('#777777', '#FFFFFF') - 4.48) < 0.02);
  assert.equal(contrast('oklch(60% 0.1 200)', '#fff'), null, 'non-hex colours are skipped, not guessed');
});

test('css output: variables, quoted font stack with fallback, deterministic', () => {
  const doc = parseFrontMatter(fs.readFileSync(TEMPLATE, 'utf8'));
  const css = toCss(doc);
  assert.match(css, /--color-primary: #0B6E4F;/);
  assert.match(css, /--text-body-family: "Inter", system-ui, 'Segoe UI', Roboto, sans-serif;/);
  assert.match(css, /--text-numeric-feature: "tnum" 1;/);
  assert.match(css, /--radius-md: 8px;/);
  assert.match(css, /--space-lg: 24px;/);
  assert.equal(toCss(doc), css);
  const out = write('x');
  const target = path.join(path.dirname(out), 'tokens.css');
  assert.equal(cli('css', TEMPLATE, '--out', target).status, 0);
  assert.equal(fs.readFileSync(target, 'utf8'), css);
});

test('--scope emits a per-brand block; a scope that could inject CSS is refused', () => {
  const r = cli('css', TEMPLATE, '--scope', '[data-brand="acme"]');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^\/\*[^\n]*\*\/\n\[data-brand="acme"\] \{\n {2}--color-primary: #0B6E4F;/);
  assert.ok(!r.stdout.includes(':root'));
  const bad = cli('css', TEMPLATE, '--scope', 'a{} body{display:none');
  assert.equal(bad.status, 2);
  assert.equal(bad.stdout, '');
});

test('list values parse into arrays; mixing list and keys is rejected', () => {
  const doc = parseFrontMatter(BAD);
  assert.deepEqual(doc.omitted, ['elevation', 'shapes']);
  assert.throws(() => parseFrontMatter('---\nname: x\nthing:\n  a: 1\n  - b\n---\n'), /trộn danh sách/);
});
