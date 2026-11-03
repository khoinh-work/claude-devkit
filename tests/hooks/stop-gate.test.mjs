import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanup, makeProject, runHook, expectPass } from './helpers.mjs';

after(cleanup);

const dataDirs = [];
after(() => { for (const d of dataDirs) fs.rmSync(d, { recursive: true, force: true }); });

function dataDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-stopdata-'));
  dataDirs.push(d);
  return d;
}

function writeState(proj, slug, state) {
  const dir = path.join(proj, 'docs', 'tasks', slug);
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, 'STATE.json');
  fs.writeFileSync(f, typeof state === 'string' ? state : JSON.stringify(state, null, 2));
  return f;
}

const base = (over = {}) => ({
  task: 'add export button',
  session: 'S1',
  status: 'building',
  round: 1,
  maxRounds: 3,
  updatedAt: new Date().toISOString(),
  criteria: [
    { id: 'AC1', text: 'npm test exits 0', status: 'pass' },
    { id: 'AC2', text: 'GET /export returns CSV', status: 'pending' },
  ],
  next: 'run verifier on AC2',
  ...over,
});

function stop(cwd, { session = 'S1', env = {} } = {}) {
  return runHook('stop-gate', { session_id: session, cwd, hook_event_name: 'Stop', stop_hook_active: false }, { env: { CLAUDE_PLUGIN_DATA: dataDir(), ...env } });
}

function expectStopBlock(r, re) {
  assert.equal(r.code, 0, `stderr=${r.stderr}`);
  const out = JSON.parse(r.stdout);
  assert.equal(out.decision, 'block');
  if (re) assert.match(out.reason, re);
  return out.reason;
}

test('no docs/tasks → Claude may stop, silently', () => {
  expectPass(stop(makeProject()));
});

test('active task of THIS session → block with open criteria and next step', () => {
  const p = makeProject();
  writeState(p, 'export-btn', base());
  const reason = expectStopBlock(stop(p), /not finished \(status building, round 1\/3/);
  assert.match(reason, /AC2: GET \/export returns CSV/);
  assert.doesNotMatch(reason, /AC1/, 'passing criteria are not listed');
  assert.match(reason, /Planned next step: run verifier on AC2/);
});

test('found from a sub-directory of the project', () => {
  const p = makeProject();
  writeState(p, 'export-btn', base());
  const sub = path.join(p, 'src', 'deep');
  fs.mkdirSync(sub, { recursive: true });
  expectStopBlock(stop(sub));
});

test('another session, finished/waiting/blocked status, or missing session → no block', () => {
  for (const over of [{ session: 'OTHER' }, { status: 'done' }, { status: 'waiting-user' }, { status: 'blocked' }, { status: 'cancelled' }, { session: undefined }]) {
    const p = makeProject();
    writeState(p, 't', base(over));
    expectPass(stop(p));
  }
});

test('round above maxRounds or stale state → no block', () => {
  let p = makeProject();
  writeState(p, 't', base({ round: 4, maxRounds: 3 }));
  expectPass(stop(p));
  p = makeProject();
  writeState(p, 't', base({ updatedAt: new Date(Date.now() - 13 * 3600 * 1000).toISOString() }));
  expectPass(stop(p));
});

test('no progress: after 2 blocks with an unchanged state file, Claude may stop', () => {
  const p = makeProject();
  const f = writeState(p, 't', base());
  const env = { CLAUDE_PLUGIN_DATA: dataDir() };
  expectStopBlock(runHook('stop-gate', { session_id: 'S1', cwd: p }, { env }));
  expectStopBlock(runHook('stop-gate', { session_id: 'S1', cwd: p }, { env }));
  const third = runHook('stop-gate', { session_id: 'S1', cwd: p }, { env });
  assert.equal(third.code, 0);
  assert.equal(JSON.parse(third.stdout).decision, undefined, 'third time: allowed');
  assert.match(JSON.parse(third.stdout).systemMessage, /unchanged after 2 reminders/);
  // Progress (state changed) re-arms the gate.
  fs.writeFileSync(f, JSON.stringify(base({ round: 2, next: 'fix AC2' })));
  expectStopBlock(runHook('stop-gate', { session_id: 'S1', cwd: p }, { env }), /Planned next step: fix AC2/);
});

test('switch off, broken state JSON, garbage stdin → never blocks, exit 0', () => {
  const p = makeProject();
  writeState(p, 't', base());
  expectPass(stop(p, { env: { DEVKIT_STOP_GATE: 'off' } }));

  const q = makeProject();
  writeState(q, 't', '{not json');
  const r = stop(q);
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /cannot read/);

  const g = runHook('stop-gate', 'garbage', { env: { CLAUDE_PLUGIN_DATA: dataDir() } });
  assert.equal(g.code, 0);
  assert.equal(g.stdout, '');
});
