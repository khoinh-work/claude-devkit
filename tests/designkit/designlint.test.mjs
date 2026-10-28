// designlint: every rule must fire on the bad fixture AND stay quiet on near-miss code.
// A rule that only fires (or never fires) is as broken as one with no test.
import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const SCRIPT = path.join(root, 'plugins/designkit/skills/design/scripts/designlint.mjs');
const BAD = path.join(root, 'tests/fixtures/design/bad');
const GOOD = path.join(root, 'tests/fixtures/design/good');
const { lintPaths } = await import(new URL(`file:///${SCRIPT.replace(/\\/g, '/')}`));

const tmps = [];
after(() => tmps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
function tmpWith(files) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'designlint-'));
  tmps.push(d);
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(d, name), content);
  return d;
}
const rulesOf = (dir, opts) => lintPaths([dir], opts).findings.map((f) => f.rule);
const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

const EXPECTED_ON_BAD = [
  'transition-all', 'animate-layout', 'gradient-text', 'purple-blue-gradient', 'lorem-filler', 'img-no-alt',
  'no-focus-visible', 'no-reduced-motion', 'ai-indigo', 'emoji-icon', 'outline-none', 'viewport-100vw',
  'side-stripe-border', 'glass-blur', 'tiny-text', 'tight-leading', 'deep-tracking', 'tracked-caps',
  'hard-shadow', 'raw-hex-sprawl', 'placeholder-cdn', 'no-vn-font', 'locale-default', 'ease-in-ui',
  'scale-zero', 'click-on-div', 'eyebrow', 'long-duration', 'hover-no-media',
];

test('bad fixture triggers every rule', () => {
  const got = new Set(rulesOf(BAD));
  const missing = EXPECTED_ON_BAD.filter((r) => !got.has(r));
  assert.deepEqual(missing, [], `rules that never fired: ${missing.join(', ')}`);
});

test('good fixture is clean, exit 0', () => {
  const r = lintPaths([GOOD]);
  assert.deepEqual(r.findings, []);
  assert.equal(cli(GOOD).status, 0);
});

test('exit codes: FAIL=1, --no-fail=0, missing path=2, --strict turns WARN into 1', () => {
  assert.equal(cli(BAD).status, 1);
  assert.equal(cli(BAD, '--no-fail').status, 0);
  assert.equal(cli(path.join(BAD, 'nope')).status, 2);
  const warnOnly = tmpWith({ 'a.css': ':root{--a:#000} .x{ font-size: 10px; } :focus-visible{outline:1px solid} @media (prefers-reduced-motion: reduce){*{animation:none}}' });
  assert.equal(cli(warnOnly).status, 0);
  assert.equal(cli(warnOnly, '--strict').status, 1);
});

test('--json is parseable and carries a summary', () => {
  const out = JSON.parse(cli(BAD, '--json', '--no-fail').stdout);
  assert.ok(out.summary.fail > 0 && out.summary.warn > 0);
  assert.ok(out.findings[0].file && out.findings[0].line > 0);
});

test('finding line numbers point at the offending line', () => {
  const f = lintPaths([BAD]).findings;
  assert.equal(f.find((x) => x.rule === 'tracked-caps' && x.file.endsWith('bad.css')).line, 9);
  assert.equal(f.find((x) => x.rule === 'hover-no-media').line, 6);
  assert.equal(f.filter((x) => x.rule === 'lorem-filler').length, 1, 'one finding per line, not per pattern');
});

test('near-misses stay quiet (no false positives)', () => {
  const d = tmpWith({
    'ok.css': `
:root { --ease: cubic-bezier(0.23, 1, 0.32, 1); }
.a { transition: transform 200ms ease-in-out, opacity 150ms var(--ease); max-width: 100%; }
.b { transition-property: opacity; line-height: 1.5; font-size: 0.875rem; letter-spacing: -0.02em; }
.c { transition: max-width 200ms; }
.d { outline: 2px solid currentColor; }
.e { font-family: 'Be Vietnam Pro', system-ui, sans-serif; border-left: 1px solid #ccc; }
.f { box-shadow: 0 1px 2px rgba(0,0,0,.2); }
.g:focus-visible { outline: 2px solid; }
@media (prefers-reduced-motion: reduce) { .a { transition: none; } }
`,
    'ok.html': '<footer>© 2026 iERP — Điều khoản → Chính sách ✓</footer><img src="x.png" alt="Logo"><img\n src="y.png"\n alt="">',
  });
  assert.deepEqual(rulesOf(d), []);
});

test('CSS comments that merely mention a banned pattern are not findings; real code next to them still is; line numbers stay right', () => {
  const d = tmpWith({ 'c.css': '/* nói về `outline: none` và transition: all trong chú thích */\n/* nhiều dòng\n   background-clip: text */\n.x { transition: all 1s; }\n' });
  const f = lintPaths([d]).findings.filter((x) => x.rule !== 'no-reduced-motion');
  // transition-all (FAIL) and long-duration (INFO, 1s) both belong to the real rule on line 4; nothing from the comments.
  assert.deepEqual(f.map((x) => `${x.rule}@${x.line}`), ['transition-all@4', 'long-duration@4']);
});

test('Tailwind-style class strings are covered', () => {
  const d = tmpWith({ 'c.tsx': 'export const C = () => <div className="transition-all duration-300 bg-gradient-to-r from-indigo-500 to-blue-500 text-[10px] backdrop-blur-md border-l-4 w-screen"/>;' });
  const got = new Set(rulesOf(d));
  for (const r of ['transition-all', 'purple-blue-gradient', 'tiny-text', 'glass-blur', 'side-stripe-border', 'viewport-100vw', 'ai-indigo']) assert.ok(got.has(r), `missing ${r}`);
});

test('waiver needs a reason: with reason it silences, without it warns and does not', () => {
  const withReason = tmpWith({ 'a.css': '/* designkit-ignore: ai-indigo -- màu thương hiệu của khách */\n.x { color: #6366f1; }' });
  assert.deepEqual(rulesOf(withReason), []);
  const noReason = tmpWith({ 'a.css': '/* designkit-ignore: ai-indigo */\n.x { color: #6366f1; }' });
  const got = rulesOf(noReason);
  assert.ok(got.includes('ai-indigo') && got.includes('waiver-no-reason'));
});

test('--lang en switches off Vietnamese-only rules', () => {
  const d = tmpWith({ 'a.css': "body { font-family: 'DM Sans', sans-serif; }", 'a.html': '<script>n.toLocaleString()</script>' });
  assert.ok(rulesOf(d).includes('no-vn-font') && rulesOf(d).includes('locale-default'));
  assert.deepEqual(rulesOf(d, { lang: 'en' }), []);
});

test('project-level checks pass when the project does define focus-visible and reduced-motion elsewhere', () => {
  const d = tmpWith({
    'a.css': 'a:focus { outline: none; } .x { animation: spin 1s linear infinite; }',
    'b.css': 'a:focus-visible { outline: 2px solid; } @media (prefers-reduced-motion: reduce) { .x { animation: none; } }',
  });
  const got = rulesOf(d);
  assert.ok(!got.includes('no-focus-visible') && !got.includes('no-reduced-motion'));
});

test('node_modules, dist and minified files are skipped', () => {
  const d = tmpWith({ 'min.min.css': '.x{transition:all 1s}' });
  fs.mkdirSync(path.join(d, 'node_modules'));
  fs.writeFileSync(path.join(d, 'node_modules', 'a.css'), '.x{transition:all 1s}');
  assert.deepEqual(rulesOf(d), []);
});
