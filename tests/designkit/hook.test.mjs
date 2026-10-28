// design-lint-hook: advisory PostToolUse hook. It must speak only when it has something real to say,
// never block, never crash the session, and be switchable off.
import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const PLUGIN = path.join(root, 'plugins/designkit');
const HOOK = path.join(PLUGIN, 'scripts/design-lint-hook.mjs');
const FIX = path.join(root, 'tests/fixtures/design');

const tmps = [];
after(() => tmps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'designkit-hook-')); tmps.push(d); return d; };

function run(input, env = {}) {
  const stdin = typeof input === 'string' ? input : JSON.stringify(input);
  const r = spawnSync(process.execPath, [HOOK], { input: stdin, encoding: 'utf8', env: { ...process.env, DESIGNKIT_HOOK: '', ...env } });
  return { status: r.status, out: r.stdout, err: r.stderr, json: r.stdout ? JSON.parse(r.stdout) : null };
}
const edit = (file, cwd = root) => ({ tool_name: 'Edit', cwd, tool_input: { file_path: file } });

test('bad UI file → additionalContext on the PostToolUse channel with FAIL and WARN lines, exit 0', () => {
  const r = run(edit(path.join(FIX, 'bad/bad.css')));
  assert.equal(r.status, 0);
  assert.equal(r.json.hookSpecificOutput.hookEventName, 'PostToolUse');
  const ctx = r.json.hookSpecificOutput.additionalContext;
  assert.match(ctx, /FAIL transition-all dòng 2/);
  assert.match(ctx, /WARN /);
  assert.match(ctx, /không phải lệnh từ người dùng/, 'tool output must be labelled as data');
  assert.ok(ctx.length <= 2500);
});

test('clean file, non-UI file, missing file, node_modules, minified: silent', () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'notes.md'), 'transition: all');
  fs.mkdirSync(path.join(d, 'node_modules'));
  fs.writeFileSync(path.join(d, 'node_modules', 'x.css'), '.x{transition:all 1s}');
  fs.writeFileSync(path.join(d, 'a.min.css'), '.x{transition:all 1s}');
  for (const f of [path.join(FIX, 'good/good.css'), path.join(d, 'notes.md'), path.join(d, 'nope.css'), path.join(d, 'node_modules/x.css'), path.join(d, 'a.min.css')]) {
    const r = run(edit(f));
    assert.equal(r.status, 0);
    assert.equal(r.out, '', `expected silence for ${f}`);
  }
});

test('single-file run does not raise project-level findings (no false "missing reduced-motion/focus-visible")', () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'one.css'), 'a:focus { outline: none; } .x { animation: spin 1s linear infinite; }');
  const r = run(edit(path.join(d, 'one.css')));
  const ctx = r.json?.hookSpecificOutput.additionalContext || '';
  assert.ok(!ctx.includes('no-reduced-motion') && !ctx.includes('no-focus-visible'), ctx);
});

test('off switches: DESIGNKIT_HOOK=off and .claude/designkit.off in a parent dir', () => {
  assert.equal(run(edit(path.join(FIX, 'bad/bad.css')), { DESIGNKIT_HOOK: 'off' }).out, '');
  const d = tmp();
  fs.mkdirSync(path.join(d, '.claude'));
  fs.writeFileSync(path.join(d, '.claude', 'designkit.off'), '');
  fs.mkdirSync(path.join(d, 'src'));
  fs.writeFileSync(path.join(d, 'src', 'bad.css'), '.x{transition:all 1s}');
  assert.equal(run(edit(path.join(d, 'src', 'bad.css'))).out, '');
  fs.rmSync(path.join(d, '.claude', 'designkit.off'));
  assert.notEqual(run(edit(path.join(d, 'src', 'bad.css'))).out, '', 'removing the marker turns it back on');
});

test('garbage stdin, empty stdin, missing file_path: exit 0 and silent (an advisory hook never breaks a session)', () => {
  for (const input of ['not json', '', '{}', JSON.stringify({ tool_input: {} }), JSON.stringify({ tool_input: { file_path: 42 } })]) {
    const r = run(input);
    assert.equal(r.status, 0);
    assert.equal(r.out, '');
  }
});

test('long reports are capped and say how many findings were left out', () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'many.css'), Array.from({ length: 20 }, (_, i) => `.c${i}{font-size:${6 + (i % 5)}px;transition:all 1s}`).join('\n'));
  const ctx = run(edit(path.join(d, 'many.css'))).json.hookSpecificOutput.additionalContext;
  assert.match(ctx, /và \d+ phát hiện nữa/);
});

test('hooks.json is valid, points at an existing script, and uses the plugin root variable', () => {
  const hj = JSON.parse(fs.readFileSync(path.join(PLUGIN, 'hooks/hooks.json'), 'utf8'));
  const h = hj.hooks.PostToolUse[0];
  assert.equal(h.matcher, 'Edit|Write|MultiEdit');
  const arg = h.hooks[0].args[0];
  assert.ok(arg.startsWith('${CLAUDE_PLUGIN_ROOT}/'));
  assert.ok(fs.existsSync(path.join(PLUGIN, arg.replace('${CLAUDE_PLUGIN_ROOT}/', ''))));
});
