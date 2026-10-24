// Items 3 (secret list), 10 (glob), 11 (config merge), 16 (stdin) -- plus the lib-level checks
// behind items 9 and 12. The lib is imported directly where speed matters and spawned where the
// behaviour under test is the hook's own I/O.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, after } from 'node:test';
import { matchGlob, expandBraces, unsafePattern, findConfig } from '../../plugins/devkit/scripts/lib/config.mjs';
import { secretKind } from '../../plugins/devkit/scripts/lib/secrets.mjs';
import { SCRIPTS, cleanup, makeProject, runHook, expectBlock, expectPass, expectAllowed, contextOf } from './helpers.mjs';

after(cleanup);
const CI = process.platform === 'win32' || process.platform === 'darwin';

// ------------------------------------------------------------ item 3: one definition of "secret"
const secret = [
  '.env', '.env.local', '.env.production', '.ENV', 'config/.env.staging', 'prod.env', 'deploy/staging.env', '.envrc', '.npmrc', '.pypirc', '.netrc',
  'credentials.json', 'a/b/credentials.json', 'store.jks', 'release.keystore', 'cert.p12', 'cert.pfx', 'tls.key', 'server.pem',
  'id_rsa', 'id_ed25519', 'id_ecdsa', 'home/.ssh/id_rsa', 'id_rsa.bak',
  // fixtures only exempt .pem and .key: keystores and PKCS#12 bundles are real secrets
  'test/fixtures/store.jks', 'testdata/cert.p12', '__fixtures__/release.keystore',
];
const notSecret = [
  '.env.example', '.env.sample', '.env.template', '.env.dist', '.env.local.example', 'config/.env.example',
  'id_rsa.pub', 'id_ed25519.pub', 'id_ecdsa.pub', 'environment.ts', 'src/env.ts', 'README.md', 'keyboard.md', 'credentials.md', 'credentials.json.example',
  'test/fixtures/cacert.pem', 'tests/__fixtures__/tls.key', 'testdata/server.pem', 'test-data/x.key', 'FIXTURES/y.pem',
];
for (const p of secret) test(`secretKind: ${p} is secret`, () => assert.ok(secretKind(p), p));
for (const p of notSecret) test(`secretKind: ${p} is not secret`, () => assert.equal(secretKind(p), null, p));
test('secretKind: a fixtures directory exempts only .pem/.key, and only when the directory is an ANCESTOR', () => {
  assert.ok(secretKind('fixtures.pem'));
  assert.ok(secretKind('src/myfixtures/x.pem'));
});
test('secretKind: trailing dots/spaces and streams are the same file on Windows', { skip: process.platform !== 'win32' }, () => {
  assert.ok(secretKind('.env.'));
  assert.ok(secretKind('.env '));
  assert.ok(secretKind('.env::$DATA'));
  assert.ok(secretKind('server.key.'));
});

// ------------------------------------------------------------ item 10: glob matcher
test('glob: a plain name matches itself and everything below it', () => {
  assert.ok(matchGlob('locked', 'locked'));
  assert.ok(matchGlob('locked', 'locked/a.txt'));
  assert.ok(matchGlob('locked', 'locked/deep/er/a.txt'));
  assert.ok(!matchGlob('locked', 'unlocked'));
  assert.ok(!matchGlob('locked', 'src/locked'));
  assert.ok(!matchGlob('locked', 'locked2/a'));
  assert.ok(matchGlob('src/generated', 'src/generated/x.ts'));
});
test('glob: dir/ means dir/**', () => {
  assert.ok(matchGlob('secrets/', 'secrets/a'));
  assert.ok(matchGlob('secrets/', 'secrets/a/b'));
  assert.ok(!matchGlob('secrets/', 'secretsX/a'));
});
test('glob: a pattern with a wildcard does not silently cover what is below a match', () => {
  assert.ok(!matchGlob('docs/*.md', 'docs/deep/a.md'));
  assert.ok(matchGlob('docs/*.md', 'docs/a.md'));
});
test('glob: ** crosses directories, * and ? do not', () => {
  assert.ok(matchGlob('**/*.sql', 'a.sql'));
  assert.ok(matchGlob('**/*.sql', 'db/x/y/a.sql'));
  assert.ok(!matchGlob('*.sql', 'db/a.sql'));
  assert.ok(matchGlob('db/**', 'db/a/b/c'));
  assert.ok(matchGlob('src/**/gen/*.ts', 'src/a/b/gen/x.ts'));
  assert.ok(matchGlob('src/**/gen/*.ts', 'src/gen/x.ts'));
  assert.ok(!matchGlob('src/**/gen/*.ts', 'src/gen/deep/x.ts'));
  assert.ok(matchGlob('a?c.txt', 'abc.txt'));
  assert.ok(!matchGlob('a?c.txt', 'a/c.txt'));
});
test('glob: {a,b} alternatives, nested and with ** inside', () => {
  assert.ok(matchGlob('**/*.{sql,prisma}', 'db/a.prisma'));
  assert.ok(matchGlob('**/*.{sql,prisma}', 'a.sql'));
  assert.ok(!matchGlob('**/*.{sql,prisma}', 'a.ts'));
  assert.ok(matchGlob('src/{a,b/{c,d}}/x', 'src/b/d/x'));
  assert.ok(matchGlob('{src,lib}/**', 'lib/a/b'));
  assert.ok(matchGlob('{a}', '{a}')); // a group without a comma stays literal
});
test('glob: brace expansion is capped at 32 variants', () => {
  const g = '{a,b}{c,d}{e,f}{g,h}{i,j}{k,l}{m,n}'; // 128 variants
  const { list, truncated } = expandBraces(g);
  assert.equal(list.length, 32);
  assert.equal(truncated, true);
  assert.equal(expandBraces('{a,b}{c,d}').truncated, false);
});
test('glob: **/** collapses, and a pile of ** over a deep path is instant', () => {
  const t0 = Date.now();
  assert.equal(matchGlob('**/**/**/**/**/**/**/**/**/**/**/**/x', `${'a/'.repeat(120)}f`), false);
  assert.equal(matchGlob('**/**/**/**/**/**/**/**/**/*.zzz', `${'a/'.repeat(60)}f.txt`), false);
  assert.equal(matchGlob('**/**/x', `${'a/'.repeat(60)}x`), true);
  assert.ok(Date.now() - t0 < 1000, `took ${Date.now() - t0} ms`);
});
test('glob: * and ? are linear (no regex backtracking)', () => {
  const t0 = Date.now();
  assert.equal(matchGlob('*a*a*a*a*a*a*a*a*a*a*a*a*b', 'a'.repeat(5000)), false);
  assert.equal(matchGlob('a*a*a*a*a*a*a*a*a*a*a*a*c', `${'a'.repeat(3000)}b`), false);
  assert.equal(matchGlob('x/' + '*?'.repeat(80) + 'z', `x/${'a'.repeat(200)}`), false);
  assert.ok(Date.now() - t0 < 1000, `took ${Date.now() - t0} ms`);
});
test('glob: a very long path does not overflow the stack', () => {
  assert.equal(matchGlob('**/target.txt', `${'d/'.repeat(8000)}target.txt`), true);
});
test(`glob: case-insensitive on win32 and darwin (this platform: ${process.platform})`, () => {
  assert.equal(matchGlob('Src/Generated/**', 'src/generated/a.ts'), CI);
  assert.equal(matchGlob('**/*.SQL', 'db/a.sql'), CI);
  assert.equal(matchGlob('Locked', 'locked/a'), CI);
});
test('glob: leading ./ and a leading / are anchors, backslashes are separators', () => {
  assert.ok(matchGlob('./db/*.sql', 'db/a.sql'));
  assert.ok(matchGlob('/db/*.sql', 'db/a.sql'));
  assert.ok(matchGlob('db\\migrations\\**', 'db/migrations/a.sql'));
});
test('glob: the empty pattern matches nothing', () => assert.ok(!matchGlob('', 'a')));

test('unsafePattern: nested quantifiers and long patterns', () => {
  for (const p of ['(a+)+', '(a*)*', '(a+)*b', '((a+)b)+', '(a{2,3})+', '(\\d+\\s*)+$', '(a+){2,}']) assert.ok(unsafePattern(p), p);
  for (const p of ['(npm|yarn)\\s+publish', 'a(b+)?c', '(?:ab)?c+', '(abc)+', '[+*]+', '\\(a+\\)+', 'a+b*c{2}', 'x{', '(a|b)*c']) assert.equal(unsafePattern(p), null, p);
  assert.match(unsafePattern('x'.repeat(201)), /200/);
  assert.equal(unsafePattern('x'.repeat(200)), null);
});

// caps and type checks surface through the hooks (stderr warning + the field is ignored)
test('glob lists: more than 100 patterns -> only the first 100 apply, with a warning', () => {
  const many = Array.from({ length: 150 }, (_, i) => `gen${i}/**`);
  const proj = makeProject({ protectedPaths: many });
  const w = (file) => runHook('guard-write', { cwd: proj, tool_name: 'Write', tool_input: { file_path: file } });
  expectBlock(w('gen99/a.ts'), /protected-path/);
  const beyond = w('gen120/a.ts');
  expectAllowed(beyond);
  assert.match(beyond.stderr, /150 entries; only the first 100/);
});
test('glob lists: a pattern longer than 200 characters is dropped with a warning', () => {
  const proj = makeProject({ protectedPaths: [`${'a'.repeat(201)}/**`, 'ok/**'] });
  const w = (file) => runHook('guard-write', { cwd: proj, tool_name: 'Write', tool_input: { file_path: file } });
  expectBlock(w('ok/x'), /protected-path/);
  const r = w(`${'a'.repeat(201)}/x`);
  expectAllowed(r);
  assert.match(r.stderr, /longer than 200/);
});
test('glob lists: a field that is not an array is ignored with a warning (protectedPaths, reminders)', () => {
  const proj = makeProject({ protectedPaths: 'src/generated/**', reminders: { path: '*', message: 'x' } });
  const w = runHook('guard-write', { cwd: proj, tool_name: 'Write', tool_input: { file_path: 'src/generated/a.ts' } });
  expectAllowed(w);
  assert.match(w.stderr, /protectedPaths .* is not an array/);
  const p = runHook('post-edit-reminders', { cwd: proj, tool_name: 'Write', tool_input: { file_path: 'a.ts' } });
  expectAllowed(p);
  assert.match(p.stderr, /reminders .* is not an array/);
});
test('glob lists: a deep path against a pile of ** in devkit.json cannot hang the hook', () => {
  const proj = makeProject({ protectedPaths: ['**/**/**/**/**/**/**/**/**/**/**/**/x.zzz'], reminders: [{ path: '*a*a*a*a*a*a*a*a*a*b', message: 'm' }] });
  const t0 = Date.now();
  const deep = path.join(proj, ...'abcdefghijklmnopqrstuvwxyz'.split(''), 'index.js');
  expectPass(runHook('guard-write', { cwd: proj, tool_name: 'Write', tool_input: { file_path: deep } }));
  expectPass(runHook('post-edit-reminders', { cwd: proj, tool_name: 'Write', tool_input: { file_path: path.join(proj, 'a'.repeat(60)) } }));
  assert.ok(Date.now() - t0 < 5000, `took ${Date.now() - t0} ms`);
});

// ------------------------------------------------------------ item 11: layered configuration
function layered() {
  const outer = makeProject({
    parts: { '': { checks: { test: 'outer-test' } } },
    protectedPaths: ['**/*.lock.json', 'db/applied/**'],
    blockedCommands: [{ pattern: '\\bouter-forbidden\\b', why: 'outer rule' }],
    paidCommands: ['outer:paid'],
    reminders: [{ path: '**/*.sql', message: 'outer sql reminder' }],
  });
  const mid = path.join(outer, 'services', 'api');
  fs.mkdirSync(path.join(mid, '.claude'), { recursive: true });
  fs.writeFileSync(
    path.join(mid, '.claude', 'devkit.json'),
    JSON.stringify({
      parts: { '': { checks: { lint: 'mid-lint' } } },
      protectedPaths: ['generated/**'],
      blockedCommands: [{ pattern: '\\bmid-forbidden\\b', why: 'mid rule' }],
      reminders: [{ path: '*.ts', message: 'mid ts reminder' }],
    }),
  );
  const inner = path.join(mid, 'pkg');
  fs.mkdirSync(path.join(inner, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(inner, '.claude', 'devkit.json'), JSON.stringify({ protectedPaths: ['only-inner/**'], paidCommands: ['inner:paid'] }));
  return { outer, mid, inner };
}
const gw = (cwd, file) => runHook('guard-write', { cwd, tool_name: 'Write', tool_input: { file_path: file } });
const gb = (cwd, command) => runHook('guard-bash', { cwd, tool_name: 'Bash', tool_input: { command } });

test('config merge: protectedPaths of every layer apply, each relative to its own root', () => {
  const { outer, mid, inner } = layered();
  expectBlock(gw(inner, path.join(inner, 'only-inner', 'a')), /protected-path/); // inner
  expectBlock(gw(inner, path.join(mid, 'generated', 'a')), /protected-path/); // middle
  expectBlock(gw(inner, path.join(outer, 'db', 'applied', 'a.sql')), /protected-path/); // outer
  expectBlock(gw(inner, path.join(inner, 'deep', 'x.lock.json')), /protected-path/); // outer glob, file under inner
  expectPass(gw(inner, path.join(inner, 'generated', 'a'))); // middle's glob is relative to the MIDDLE root
  expectPass(gw(inner, path.join(inner, 'db', 'applied', 'a'))); // outer's glob is relative to the OUTER root
});
test('config merge: an inner layer cannot remove or loosen an outer rule', () => {
  const { inner } = layered();
  expectBlock(gb(inner, 'echo outer-forbidden'), /blockedCommands .*outer-forbidden/);
  expectBlock(gb(inner, 'echo mid-forbidden'), /blockedCommands .*mid-forbidden/);
});
test('config merge: paidCommands and reminders are unions too', () => {
  const { inner, mid } = layered();
  const ask1 = gb(inner, 'npm run outer:paid');
  assert.match(JSON.parse(ask1.stdout).hookSpecificOutput.permissionDecisionReason, /outer:paid/);
  const ask2 = gb(inner, 'npm run inner:paid');
  assert.match(JSON.parse(ask2.stdout).hookSpecificOutput.permissionDecisionReason, /inner:paid/);
  const ctx = contextOf(runHook('post-edit-reminders', { cwd: inner, tool_name: 'Write', tool_input: { file_path: path.join(inner, 'q.sql') } }), 'PostToolUse');
  assert.match(ctx, /outer sql reminder/);
  // the file is outside the working directory: shown as "<root folder>/.claude/devkit.json"
  assert.match(ctx, /reminder from devkit-test-[^/]+\/\.claude\/devkit\.json /);
  // mid's "*.ts" is relative to mid's root, so the file sits directly in mid
  const ts = contextOf(runHook('post-edit-reminders', { cwd: mid, tool_name: 'Write', tool_input: { file_path: path.join(mid, 'x.ts') } }), 'PostToolUse');
  assert.match(ts, /"mid ts reminder"/);
  assert.match(ts, /reminder from \.claude\/devkit\.json /, 'the line names the file the reminder came from');
});
test('config merge: parts and run come from the nearest file only', () => {
  const { mid, inner } = layered();
  const root = makeProject(null);
  fs.writeFileSync(path.join(root, 'orchestration.md'), 'x');
  const status = (cwd) => contextOf(runHook('session-status', { cwd }, { env: { CLAUDE_PLUGIN_ROOT: root } }), 'SessionStart');
  const fromMid = status(mid);
  assert.match(fromMid, /checks \(whole repo\): lint/);
  assert.doesNotMatch(fromMid, /checks \(whole repo\): test\b/, 'the outer parts must not be merged in');
  // the nearest file (inner) declares no parts, and parts are not inherited
  assert.match(status(inner), /no parts\.\*\.checks declared/);
});
test('config merge: findConfig reports nearest root/file and every valid layer', () => {
  const { outer, mid, inner } = layered();
  const cfg = findConfig(inner);
  assert.equal(cfg.root, inner);
  assert.equal(cfg.layers.length, 3);
  assert.deepEqual(cfg.layers.map((l) => l.dir), [inner, mid, outer]);
  assert.equal(cfg.protectedPaths.length, 4);
  assert.equal(cfg.blockedCommands.length, 2);
});
test('config merge: a broken inner file does not hide the outer rules, and is reported', () => {
  const { outer } = layered();
  const brokenDir = path.join(outer, 'broken');
  fs.mkdirSync(path.join(brokenDir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(brokenDir, '.claude', 'devkit.json'), '{ "protectedPaths": [ ');
  const w = gw(brokenDir, path.join(brokenDir, 'x.lock.json'));
  expectBlock(w, /protected-path/);
  assert.match(w.stderr, /devkit\.json: invalid JSON at line 1 column \d+/);
  expectBlock(gb(brokenDir, 'echo outer-forbidden'), /blockedCommands/);
});
test('config merge: the walk goes all the way to the filesystem root', () => {
  // a devkit.json many levels above the starting directory still applies
  const top = makeProject({ protectedPaths: ['**/never-write.txt'] });
  const deep = path.join(top, ...'abcdefghij'.split(''));
  fs.mkdirSync(deep, { recursive: true });
  expectBlock(gw(deep, path.join(deep, 'never-write.txt')), /protected-path/);
});

// ------------------------------------------------------------ item 14 (lib part): errors carry a position, never the file text
test('JSON errors report line and column and never quote the file', () => {
  const proj = makeProject('{\n  "token": "TOPSECRET-VALUE",\n  "x": ,\n}');
  const cfg = findConfig(proj);
  assert.match(cfg.error, /invalid JSON at line 3 column 8/);
  assert.doesNotMatch(cfg.error, /TOPSECRET/);
  const r = runHook('guard-write', { cwd: proj, tool_name: 'Write', tool_input: { file_path: 'a.txt' } });
  assert.doesNotMatch(r.stderr, /TOPSECRET/);
});
test('JSON errors: trailing comma, truncated file and empty file all get a position', () => {
  for (const text of ['{"a":1,}', '{"a":[1,2', '{"a":"unterminated', '', '{"a" 1}']) {
    const cfg = findConfig(makeProject(text));
    assert.match(cfg.error, /invalid JSON at line \d+ column \d+/, JSON.stringify(text));
  }
});

// ------------------------------------------------------------ item 16: stdin read as a stream
function spawnHook(script, { chunks, gapMs = 0, closeAfter = true, timeout = 15000 }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(SCRIPTS, `${script}.mjs`)], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    const t0 = Date.now();
    const killer = setTimeout(() => child.kill(), timeout); // our own child only
    child.on('close', (code) => {
      clearTimeout(killer);
      resolve({ code, stdout: out, stderr: err, ms: Date.now() - t0 });
    });
    (async () => {
      for (const c of chunks) {
        child.stdin.write(c);
        if (gapMs) await new Promise((r) => setTimeout(r, gapMs));
      }
      if (closeAfter) child.stdin.end();
    })();
  });
}
test('stdin: JSON that arrives in several chunks is assembled', async () => {
  const json = JSON.stringify({ cwd: makeProject(null), tool_name: 'Write', tool_input: { file_path: 'sub/.env' } });
  const third = Math.floor(json.length / 3);
  const r = await spawnHook('guard-write', { chunks: [json.slice(0, third), json.slice(third, 2 * third), json.slice(2 * third)], gapMs: 60 });
  assert.equal(r.code, 2, r.stderr);
  assert.match(r.stderr, /secret-file/);
});
test('stdin: a multi-megabyte payload is read completely', async () => {
  const big = JSON.stringify({ cwd: makeProject(null), tool_name: 'Write', tool_input: { file_path: 'x/.env', content: 'x'.repeat(3 * 1024 * 1024) } });
  const r = await spawnHook('guard-write', { chunks: [big] });
  assert.equal(r.code, 2, r.stderr);
});
test('stdin: multi-byte characters split across chunks survive', async () => {
  const json = Buffer.from(JSON.stringify({ cwd: makeProject(null), tool_name: 'Write', tool_input: { file_path: 'Tài liệu/báo cáo/.env' } }));
  const cut = json.indexOf(Buffer.from('à')) + 1; // inside the 2-byte sequence
  const r = await spawnHook('guard-write', { chunks: [json.subarray(0, cut), json.subarray(cut)], gapMs: 50 });
  assert.equal(r.code, 2, r.stderr);
});
test('stdin: a pipe that never closes is given up after about 5 s: exit 0, warning on stderr, no hang', async () => {
  const r = await spawnHook('guard-write', { chunks: ['{"cwd":'], closeAfter: false, timeout: 20000 });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /no complete stdin after 5000 ms/);
  assert.ok(r.ms >= 4500 && r.ms < 9000, `gave up after ${r.ms} ms`);
});
test('stdin: no hook uses readFileSync(0) (EAGAIN on non-blocking pipes)', () => {
  for (const f of ['guard-bash', 'guard-write', 'post-edit-reminders', 'session-status', 'lib/config']) {
    const text = fs.readFileSync(path.join(SCRIPTS, `${f}.mjs`), 'utf8');
    assert.doesNotMatch(text, /readFileSync\(\s*0\b/, f);
    assert.doesNotMatch(text, /\/dev\/stdin/, f);
  }
});
test('stdin: every hook still exits 0 on empty input', () => {
  for (const s of ['guard-bash', 'guard-write', 'post-edit-reminders']) expectPass(runHook(s, ''));
});
