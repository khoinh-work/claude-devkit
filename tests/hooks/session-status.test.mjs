import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test, after } from 'node:test';
import { SCRIPTS, cleanup, makeProject, runHook, contextOf } from './helpers.mjs';

after(cleanup);

// Fake plugin root holding an orchestration.md (the real one is written by someone else).
function makePluginRoot(orchestration) {
  const dir = makeProject(null);
  if (orchestration !== undefined) fs.writeFileSync(path.join(dir, 'orchestration.md'), orchestration);
  return dir;
}

function session(cwd, pluginRoot, extra = {}) {
  return runHook('session-status', { session_id: 's', cwd, hook_event_name: 'SessionStart', source: 'startup' }, {
    env: { CLAUDE_PLUGIN_ROOT: pluginRoot },
    ...extra,
  });
}

const git = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8' });

test('SessionStart context carries orchestration.md and the status block', () => {
  const root = makePluginRoot('# RULES\nMARKER-ORCHESTRATION-LINE');
  const proj = makeProject({ parts: { '': { checks: { test: 'npm test', lint: 'npm run lint' } }, 'backend/': { checks: { test: 'pytest -q' } } } });
  const r = session(proj, root);
  const ctx = contextOf(r, 'SessionStart');
  assert.match(ctx, /MARKER-ORCHESTRATION-LINE/);
  assert.match(ctx, /devkit status/);
  assert.match(ctx, /devkit\.json: .*devkit\.json/);
  // CHANGED (item 14): only the NAMES of the checks are printed, never the commands.
  assert.match(ctx, /checks \(whole repo\): test, lint/);
  assert.match(ctx, /checks backend\/: test\b/);
  assert.doesNotMatch(ctx, /npm test|npm run lint|pytest/);
  assert.match(ctx, /commands in .*devkit\.json \(project file\)/);
  assert.match(ctx, /hooks self-test: guard-bash OK, guard-write OK/);
  assert.match(ctx, /plugin build: [0-9a-f]{8}\b/);
  assert.ok(ctx.indexOf('MARKER-ORCHESTRATION-LINE') < ctx.indexOf('devkit status'), 'orchestration comes first');
  assert.equal(r.stderr, '');
});

test('missing orchestration.md is reported in one line, hook still succeeds', () => {
  const root = makePluginRoot(undefined);
  const ctx = contextOf(session(makeProject(null), root), 'SessionStart');
  assert.match(ctx, /orchestration\.md could not be loaded/);
  assert.match(ctx, /devkit status/);
});

test('no devkit.json suggests /devkit:setup-project', () => {
  const ctx = contextOf(session(makeProject(null), makePluginRoot('x')), 'SessionStart');
  assert.match(ctx, /devkit\.json: not found/);
  assert.match(ctx, /\/devkit:setup-project/);
});

test('broken devkit.json is reported as INVALID, not silently skipped', () => {
  const ctx = contextOf(session(makeProject('{ "parts": '), makePluginRoot('x')), 'SessionStart');
  assert.match(ctx, /devkit\.json: INVALID/);
  assert.match(ctx, /default rules only/);
});

test('invalid blockedCommands regex is counted in the status', () => {
  const proj = makeProject({ blockedCommands: [{ pattern: '(' }, { pattern: 'ok' }] });
  assert.match(contextOf(session(proj, makePluginRoot('x')), 'SessionStart'), /1 blockedCommands entry has an invalid regex/);
});

test('git repository: branch and uncommitted file count', () => {
  const proj = makeProject({});
  git(proj, 'init', '-q');
  git(proj, 'symbolic-ref', 'HEAD', 'refs/heads/feat-x');
  fs.writeFileSync(path.join(proj, 'a.txt'), 'a');
  fs.writeFileSync(path.join(proj, 'b.txt'), 'b');
  const ctx = contextOf(session(proj, makePluginRoot('x')), 'SessionStart');
  assert.match(ctx, /git: branch feat-x, 3 uncommitted file\(s\)/); // a.txt, b.txt and .claude/
});

test('not a git repository: git line says skipped', () => {
  const ctx = contextOf(session(makeProject(null), makePluginRoot('x')), 'SessionStart');
  assert.match(ctx, /git: not a repository \(skipped\)/);
});

test('git that cannot run (bad cwd) is reported as unavailable, not as "not a repository"', () => {
  const ctx = contextOf(session(path.join(makeProject(null), 'does-not-exist'), makePluginRoot('x')), 'SessionStart');
  assert.match(ctx, /git: status unavailable/);
});

// CHANGED (item 14): "plugin commit" needed a .git directory, which a plugin installed into the
// cache does not have. It is replaced by "plugin build", a hash of the files that define behaviour.
test('plugin build is a stable 8-hex hash that needs no .git directory', () => {
  const root = makePluginRoot('x');
  const a = contextOf(session(makeProject(null), root), 'SessionStart').match(/plugin build: ([0-9a-f]{8})\b/);
  assert.ok(a, 'plugin build line');
  const b = contextOf(session(makeProject(null), root), 'SessionStart').match(/plugin build: ([0-9a-f]{8})\b/);
  assert.equal(a[1], b[1]);
});

test('plugin build changes when scripts/, hooks.json or orchestration.md change', () => {
  const buildOf = (root) => contextOf(session(makeProject(null), root), 'SessionStart').match(/plugin build: ([0-9a-f]{8})\b/)[1];
  const root = makePluginRoot('rules v1');
  fs.mkdirSync(path.join(root, 'scripts', 'lib'), { recursive: true });
  fs.mkdirSync(path.join(root, 'hooks'));
  fs.writeFileSync(path.join(root, 'scripts', 'lib', 'a.mjs'), 'one');
  fs.writeFileSync(path.join(root, 'hooks', 'hooks.json'), '{}');
  const base = buildOf(root);
  fs.writeFileSync(path.join(root, 'scripts', 'lib', 'a.mjs'), 'two');
  const afterScript = buildOf(root);
  fs.writeFileSync(path.join(root, 'hooks', 'hooks.json'), '{"x":1}');
  const afterHooks = buildOf(root);
  fs.writeFileSync(path.join(root, 'orchestration.md'), 'rules v2');
  const afterOrch = buildOf(root);
  assert.equal(new Set([base, afterScript, afterHooks, afterOrch]).size, 4, 'each change must produce a new build id');
});

test('plugin build ignores CRLF vs LF differences', () => {
  const buildOf = (root) => contextOf(session(makeProject(null), root), 'SessionStart').match(/plugin build: ([0-9a-f]{8})\b/)[1];
  const lf = makePluginRoot('a\nb\n');
  const crlf = makePluginRoot('a\r\nb\r\n');
  assert.equal(buildOf(lf), buildOf(crlf));
});

test('the real plugin has a build id (no .git needed)', () => {
  const r = runHook('session-status', { cwd: makeProject(null) });
  assert.match(contextOf(r, 'SessionStart'), /plugin build: [0-9a-f]{8}\b/);
});

test('oversized orchestration.md is truncated with a note; total stays under 9,500 chars', () => {
  const root = makePluginRoot('Z'.repeat(40000));
  const ctx = contextOf(session(makeProject({ parts: { '': { checks: { test: 'npm test' } } } }), root), 'SessionStart');
  assert.ok(ctx.length < 9500, `length ${ctx.length}`);
  assert.match(ctx, /orchestration\.md truncated/);
  assert.match(ctx, /devkit status/, 'status block must survive truncation');
});

test('a broken guard-bash is reported as BROKEN (N3: the self-test can go red)', () => {
  const copy = path.join(makeProject(null), 'scripts');
  fs.cpSync(SCRIPTS, copy, { recursive: true });
  fs.writeFileSync(path.join(copy, 'guard-bash.mjs'), 'process.exit(0);\n');
  const ctx = contextOf(session(makeProject(null), makePluginRoot('x'), { scriptsDir: copy }), 'SessionStart');
  assert.match(ctx, /hook guard-bash BROKEN/);
  assert.doesNotMatch(ctx, /hook guard-write BROKEN/);
});

test('a crashing guard-write is reported as BROKEN', () => {
  const copy = path.join(makeProject(null), 'scripts');
  fs.cpSync(SCRIPTS, copy, { recursive: true });
  fs.writeFileSync(path.join(copy, 'guard-write.mjs'), 'throw new Error("boom");\n');
  const ctx = contextOf(session(makeProject(null), makePluginRoot('x'), { scriptsDir: copy }), 'SessionStart');
  assert.match(ctx, /hook guard-write BROKEN/);
  assert.doesNotMatch(ctx, /hook guard-bash BROKEN/);
});

test('a missing guard script is reported as BROKEN', () => {
  const copy = path.join(makeProject(null), 'scripts');
  fs.cpSync(SCRIPTS, copy, { recursive: true });
  fs.rmSync(path.join(copy, 'guard-bash.mjs'));
  const ctx = contextOf(session(makeProject(null), makePluginRoot('x'), { scriptsDir: copy }), 'SessionStart');
  assert.match(ctx, /hook guard-bash BROKEN/);
});

test('completes well within the 20s hook timeout', () => {
  const t0 = Date.now();
  contextOf(session(makeProject(null), makePluginRoot('x')), 'SessionStart');
  assert.ok(Date.now() - t0 < 5000, `took ${Date.now() - t0}ms`);
});

test('empty stdin still exits 0 and emits context', () => {
  const r = runHook('session-status', '', { env: { CLAUDE_PLUGIN_ROOT: makePluginRoot('ROOTMARK') } });
  assert.match(contextOf(r, 'SessionStart'), /ROOTMARK/);
});
test('malformed stdin exits 0 and still emits context', () => {
  const r = runHook('session-status', '{{', { env: { CLAUDE_PLUGIN_ROOT: makePluginRoot('ROOTMARK') } });
  assert.match(contextOf(r, 'SessionStart'), /ROOTMARK/);
});

test('without CLAUDE_PLUGIN_ROOT the script falls back to its own plugin directory', () => {
  const r = runHook('session-status', { cwd: makeProject(null) });
  const ctx = contextOf(r, 'SessionStart');
  assert.match(ctx, /devkit status/);
  assert.match(ctx, /guard-bash OK/);
});
