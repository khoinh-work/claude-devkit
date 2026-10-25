// User allowlist for secret files: ~/.claude/devkit-secret-allow.json. Each test uses its own
// temp HOME so the developer's real allowlist never affects the result.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, after } from 'node:test';
import { cleanup, makeProject, runHook, expectBlock, expectPass } from './helpers.mjs';

after(cleanup);

const homes = [];
after(() => {
  for (const h of homes) fs.rmSync(h, { recursive: true, force: true });
});

const WIN = process.platform === 'win32';

// A temp HOME whose ~/.claude/devkit-secret-allow.json holds `allow` (object, raw string, or null = no file).
function makeHome(allow) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-home-'));
  homes.push(home);
  fs.mkdirSync(path.join(home, '.claude'));
  if (allow !== null) {
    const text = typeof allow === 'string' ? allow : JSON.stringify(allow);
    fs.writeFileSync(path.join(home, '.claude', 'devkit-secret-allow.json'), text);
  }
  return home;
}

const envFor = (home) => ({ HOME: home, USERPROFILE: home });

function write(file, home, { cwd, tool = 'Edit' } = {}) {
  const input = { session_id: 's', cwd, hook_event_name: 'PreToolUse', tool_name: tool, tool_input: { file_path: file } };
  return runHook('guard-write', input, { env: envFor(home) });
}

function bash(command, home, cwd) {
  const input = { session_id: 's', cwd, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } };
  return runHook('guard-bash', input, { env: envFor(home) });
}

function project() {
  const proj = makeProject({ protectedPaths: ['locked/**'] });
  fs.writeFileSync(path.join(proj, '.env'), 'A=1\n');
  fs.writeFileSync(path.join(proj, '.env.local'), 'B=1\n');
  fs.writeFileSync(path.join(proj, 'server.pem'), 'x');
  fs.mkdirSync(path.join(proj, 'locked'));
  fs.writeFileSync(path.join(proj, 'locked', '.env'), 'C=1\n');
  return proj;
}

test('without an allowlist file, .env stays blocked', () => {
  const proj = project();
  expectBlock(write(path.join(proj, '.env'), makeHome(null), { cwd: proj }), /secret-file/);
});

test('a listed .env can be written with Edit/Write (absolute and relative path)', () => {
  const proj = project();
  const home = makeHome({ allow: [path.join(proj, '.env')] });
  expectPass(write(path.join(proj, '.env'), home, { cwd: proj }));
  expectPass(write('.env', home, { cwd: proj, tool: 'Write' }));
});

test('the block message points to the allowlist', () => {
  const proj = project();
  const r = write(path.join(proj, '.env'), makeHome(null), { cwd: proj });
  expectBlock(r, /devkit-secret-allow\.json/);
});

test('only the exact listed file: a sibling .env.local stays blocked', () => {
  const proj = project();
  const home = makeHome({ allow: [path.join(proj, '.env')] });
  expectBlock(write(path.join(proj, '.env.local'), home, { cwd: proj }), /secret-file/);
});

test('listing a directory does not allow the .env inside it', () => {
  const proj = project();
  const home = makeHome({ allow: [proj] });
  expectBlock(write(path.join(proj, '.env'), home, { cwd: proj }), /secret-file/);
});

test('key files are never allowed, even when listed', () => {
  const proj = project();
  const home = makeHome({ allow: [path.join(proj, 'server.pem')] });
  expectBlock(write(path.join(proj, 'server.pem'), home, { cwd: proj }), /key-file/);
});

test('protectedPaths still apply to a listed .env', () => {
  const proj = project();
  const home = makeHome({ allow: [path.join(proj, 'locked', '.env')] });
  expectBlock(write(path.join(proj, 'locked', '.env'), home, { cwd: proj }), /protected-path/);
});

test('shell writes to a listed .env stay blocked', () => {
  const proj = project();
  const home = makeHome({ allow: [path.join(proj, '.env')] });
  expectBlock(bash('echo A=2 > .env', home, proj), /secret-file/);
});

test('agents cannot write the allowlist itself (Edit/Write and shell)', () => {
  const proj = project();
  const home = makeHome({ allow: [] });
  const list = path.join(home, '.claude', 'devkit-secret-allow.json');
  expectBlock(write(list, home, { cwd: proj }), /secret-allowlist/);
  expectBlock(write(list, home, { cwd: proj, tool: 'Write' }), /secret-allowlist/);
  expectBlock(bash(`echo '{"allow":[]}' > "${list.replace(/\\/g, '/')}"`, home, proj), /secret-allowlist/);
  expectBlock(bash(`cp x.json ~/.claude/devkit-secret-allow.json`, home, proj), /secret-allowlist/);
});

test('an allowlist that does not exist yet cannot be created by an agent', () => {
  const proj = project();
  const home = makeHome(null);
  expectBlock(write(path.join(home, '.claude', 'devkit-secret-allow.json'), home, { cwd: proj, tool: 'Write' }),
    /secret-allowlist/);
});

for (const [name, content] of [
  ['broken JSON', '{"allow": ['],
  ['wrong shape', '["/x/.env"]'],
]) {
  test(`a ${name} allowlist allows nothing and says why`, () => {
    const proj = project();
    const r = write(path.join(proj, '.env'), makeHome(content), { cwd: proj });
    assert.equal(r.code, 2);
    assert.match(r.stderr, /devkit-secret-allow\.json/);
    assert.match(r.stderr, /Blocked: secret-file/);
  });
}

test('relative entries are ignored with a warning', () => {
  const proj = project();
  const r = write(path.join(proj, '.env'), makeHome({ allow: ['.env'] }), { cwd: proj });
  assert.equal(r.code, 2);
  assert.match(r.stderr, /not an absolute path/);
});

test('a broken allowlist does not warn on ordinary edits', () => {
  const proj = project();
  expectPass(write(path.join(proj, 'src.js'), makeHome('{oops'), { cwd: proj }));
});

test('a listed name that links to a key file stays blocked', (t) => {
  const proj = project();
  const link = path.join(proj, 'linked.env');
  try {
    fs.symlinkSync(path.join(proj, 'server.pem'), link);
  } catch {
    t.skip('symlinks need extra rights on this machine');
    return;
  }
  const home = makeHome({ allow: [link, path.join(proj, 'server.pem')] });
  expectBlock(write(link, home, { cwd: proj }), /secret-file|key-file/);
});

// The agent swaps a directory on the listed path for a junction to another project.
test('a junction on the listed path does not move the permission to another .env', () => {
  const proj = project();
  const other = project();
  fs.mkdirSync(path.join(proj, 'sub'));
  const listed = path.join(proj, 'sub', '.env');
  const home = makeHome({ allow: [listed] });
  fs.rmSync(path.join(proj, 'sub'), { recursive: true });
  fs.symlinkSync(other, path.join(proj, 'sub'), 'junction');
  expectBlock(write(path.join(other, '.env'), home, { cwd: proj }), /secret-file/);
  expectBlock(write(listed, home, { cwd: proj }), /secret-file/); // writes through to other/.env
});

test('a missing listed file under a junctioned parent stays blocked', () => {
  const proj = project();
  const other = makeProject(null);
  const listed = path.join(proj, 'gone', '.env');
  const home = makeHome({ allow: [listed] });
  fs.symlinkSync(other, path.join(proj, 'gone'), 'junction');
  expectBlock(write(listed, home, { cwd: proj, tool: 'Write' }), /secret-file/);
});

test('a missing listed file can be created when its directory is real', () => {
  const proj = makeProject(null);
  const home = makeHome({ allow: [path.join(proj, '.env')] });
  expectPass(write(path.join(proj, '.env'), home, { cwd: proj, tool: 'Write' }));
});

test('a listed .env that is a hard link to another file stays blocked', () => {
  const proj = project();
  const listed = path.join(proj, 'hl', '.env');
  fs.mkdirSync(path.join(proj, 'hl'));
  fs.linkSync(path.join(proj, 'server.pem'), listed);
  const home = makeHome({ allow: [listed] });
  expectBlock(write(listed, home, { cwd: proj }), /secret-file/);
});

test('Git Bash style entries (/c/...) are understood', { skip: !WIN }, () => {
  const proj = project();
  const abs = path.join(proj, '.env');
  const gitBash = `/${abs[0].toLowerCase()}${abs.slice(2).replace(/\\/g, '/')}`;
  expectPass(write(abs, makeHome({ allow: [gitBash] }), { cwd: proj }));
});

test('reading the allowlist through the shell is allowed (it holds paths, not secrets)', () => {
  const proj = project();
  const home = makeHome({ allow: [] });
  const r = bash(`cat "${path.join(home, '.claude', 'devkit-secret-allow.json').replace(/\\/g, '/')}"`, home, proj);
  assert.equal(r.code, 0, r.stderr);
});

test('Windows: the listed path matches regardless of case and slash style', { skip: !WIN }, () => {
  const proj = project();
  const home = makeHome({ allow: [path.join(proj, '.env').toUpperCase().replace(/\\/g, '/')] });
  expectPass(write(path.join(proj, '.env'), home, { cwd: proj }));
});
