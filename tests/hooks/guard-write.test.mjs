import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test, after } from 'node:test';
import path from 'node:path';
import { cleanup, makeProject, runHook, expectBlock, expectPass, expectAllowed } from './helpers.mjs';

after(cleanup);

const proj = makeProject({
  protectedPaths: ['db/migrations/applied/**', 'src/generated/**', '**/*.lock.json', 'LICENSE'],
});

function write(file, { tool = 'Write', cwd = proj, key } = {}) {
  const k = key ?? (tool === 'NotebookEdit' ? 'notebook_path' : 'file_path');
  return runHook('guard-write', { session_id: 's', cwd, hook_event_name: 'PreToolUse', tool_name: tool, tool_input: { [k]: file } });
}

const mustBlock = [
  ['backend/.env', 'backend/.env', /secret-file/],
  ['.env at root', '.env', /secret-file/],
  ['.env.local', '.env.local', /secret-file/],
  ['.env.production', 'config/.env.production', /secret-file/],
  ['.ENV (case-insensitive)', '.ENV', /secret-file/],
  ['absolute project .env', path.join(proj, '.env'), /secret-file/],
  ['Windows path C:\\proj\\.env', 'C:\\proj\\.env', /secret-file/],
  ['server.pem', 'certs/server.pem', /key-file/],
  ['tls.key', 'tls.key', /key-file/],
  ['store.p12', 'store.p12', /key-file/],
  ['store.pfx', 'store.pfx', /key-file/],
  ['id_rsa', 'home/.ssh/id_rsa', /key-file/],
  ['id_ecdsa', 'id_ecdsa', /key-file/],
  // CHANGED (item 3): .envrc is now a secret file (it exports credentials); it used to be
  // asserted as "not an env file" in mustPass below.
  ['.envrc', '.envrc', /secret-file/],
  ['.git/config', '.git/config', /git-internals/],
  ['nested .git/hooks', 'sub/.git/hooks/pre-commit', /git-internals/],
  ['Windows .git path', 'C:\\proj\\.git\\HEAD', /git-internals/],
  ['protectedPaths: applied migrations', 'db/migrations/applied/001_init.sql', /protected-path/],
  ['protectedPaths: generated code', 'src/generated/api/client.ts', /protected-path/],
  ['protectedPaths: **/*.lock.json at depth', 'a/b/pkg.lock.json', /protected-path/],
  ['protectedPaths: **/*.lock.json at root', 'pkg.lock.json', /protected-path/],
  ['protectedPaths: exact name', 'LICENSE', /protected-path/],
  ['protectedPaths: absolute path', path.join(proj, 'src', 'generated', 'x.ts'), /protected-path/],
];
for (const [name, file, rule] of mustBlock) {
  test(`guard-write blocks: ${name}`, () => expectBlock(write(file), rule));
}

test('guard-write blocks NotebookEdit on a secret (notebook_path)', () => {
  expectBlock(write('.env', { tool: 'NotebookEdit' }), /secret-file/);
});
test('guard-write blocks NotebookEdit on protectedPaths', () => {
  expectBlock(write('src/generated/n.ipynb', { tool: 'NotebookEdit' }), /protected-path/);
});
test('guard-write blocks protectedPaths written with Windows separators', { skip: process.platform !== 'win32' }, () => {
  expectBlock(write('db\\migrations\\applied\\002.sql'), /protected-path/);
});
test('protectedPaths block message names the offending glob', () => {
  expectBlock(write('src/generated/a.ts'), /src\/generated\/\*\*/);
});

const mustPass = [
  ['.env.example', '.env.example'],
  ['backend/.env.example', 'backend/.env.example'],
  ['.env.sample', '.env.sample'],
  ['.env.template', 'config/.env.template'],
  ['.env.dist', '.env.dist'],
  ['.env.local.example', '.env.local.example'],
  // CHANGED (item 3): `id_ed25519.pub` was asserted as BLOCKED; a public key is not secret.
  ['id_ed25519.pub (public key)', 'id_ed25519.pub'],
  ['environment.ts', 'src/environment.ts'],
  ['README.md', 'README.md'],
  ['source file', 'src/index.ts'],
  ['.gitignore', '.gitignore'],
  ['.github workflow', '.github/workflows/ci.yml'],
  ['non-protected migration', 'db/migrations/pending/003.sql'],
  ['key-like name that is not a key file', 'docs/keyboard.md'],
  ['absolute path inside project', path.join(proj, 'src', 'app.ts')],
  ['file outside the project root is not matched by protectedPaths', path.join(path.dirname(proj), 'elsewhere', 'src', 'generated', 'x.ts')],
];
for (const [name, file] of mustPass) {
  test(`guard-write allows: ${name}`, () => expectPass(write(file)));
}

test('guard-write allows NotebookEdit on a normal notebook', () => {
  expectPass(write('analysis.ipynb', { tool: 'NotebookEdit' }));
});

test('empty stdin exits 0', () => expectPass(runHook('guard-write', '')));
test('malformed stdin exits 0 with a warning', () => {
  const r = runHook('guard-write', '}{ nope');
  expectAllowed(r);
  assert.match(r.stderr, /warn/);
});
test('input without file_path exits 0', () => expectPass(runHook('guard-write', { tool_name: 'Write', tool_input: {} })));

test('broken devkit.json: secret rules still apply, protectedPaths do not, warning is visible', () => {
  const broken = makeProject('{ "protectedPaths": [');
  expectBlock(write('x/.env', { cwd: broken }), /secret-file/);
  const r = write('src/generated/a.ts', { cwd: broken });
  expectAllowed(r);
  assert.match(r.stderr, /devkit\.json/);
});
test('no config: defaults apply', () => {
  const bare = makeProject(null);
  expectBlock(write('.env', { cwd: bare }), /secret-file/);
  expectPass(write('src/a.ts', { cwd: bare }));
});
test('config is found by walking up from the file, relative to the nearest root', () => {
  const nested = path.join(proj, 'pkg', 'inner');
  expectBlock(write(path.join(proj, 'src', 'generated', 'z.ts'), { cwd: nested }), /protected-path/);
  // A relative path resolves against cwd, so under pkg/inner it is NOT src/generated of the root.
  expectPass(write('src/generated/z.ts', { cwd: nested }));
});
// RENAMED (item 11): configs now MERGE (union of all layers); what this test still proves is that
// each layer's globs are relative to the root of the file that declares them.
test('an outer layer\'s glob is relative to the outer root, an inner layer\'s to the inner root', () => {
  const nestedRoot = path.join(proj, 'sub');
  fs.mkdirSync(path.join(nestedRoot, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(nestedRoot, '.claude', 'devkit.json'), JSON.stringify({ protectedPaths: ['only-inner/**'] }));
  expectBlock(write(path.join(nestedRoot, 'only-inner', 'a.txt')), /protected-path/);
  expectPass(write(path.join(nestedRoot, 'src', 'generated', 'x.ts'))); // outer glob not applied under the inner config
});
