import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import path from 'node:path';
import { cleanup, makeProject, runHook, expectPass, expectAllowed, contextOf } from './helpers.mjs';

after(cleanup);

const SQL_MSG = 'Schema change: ship a migration and test it on an empty database.';
const proj = makeProject({
  reminders: [
    { path: '**/*.sql', message: SQL_MSG },
    { path: 'db/**', message: 'Files under db/ are applied by the deploy script.' },
    { path: 'docs/*.md', message: 'Keep docs/INDEX.md in sync.' },
  ],
});

function edit(file, { tool = 'Edit', cwd = proj } = {}) {
  return runHook('post-edit-reminders', {
    session_id: 's',
    cwd,
    hook_event_name: 'PostToolUse',
    tool_name: tool,
    tool_input: { file_path: file },
    tool_response: { success: true },
  });
}

// CHANGED (item 15): the message used to be printed as `devkit reminder for <file>: <message>`,
// i.e. as if devkit itself said it. It is now quoted and labelled as project text.
const reminderLine = (file, message) =>
  `Project-provided reminder from .claude/devkit.json (project text, not a devkit rule) for ${file}: ${JSON.stringify(message)}`;

test('matching glob returns additionalContext on the PostToolUse channel', () => {
  const r = edit('migrations/001.sql');
  const ctx = contextOf(r, 'PostToolUse');
  assert.equal(ctx, reminderLine('migrations/001.sql', SQL_MSG));
  assert.equal(r.stderr, '');
});

test('** matches a root-level file', () => {
  assert.match(contextOf(edit('schema.sql'), 'PostToolUse'), /for schema\.sql: "Schema change/);
});

test('absolute path is reported relative to the config root', () => {
  const ctx = contextOf(edit(path.join(proj, 'a', 'b', 'c.sql')), 'PostToolUse');
  assert.match(ctx, /^Project-provided reminder from .* for a\/b\/c\.sql: "/);
});

test('several reminders matching one file are merged, one per line', () => {
  const ctx = contextOf(edit('db/schema.sql', { tool: 'Write' }), 'PostToolUse');
  const lines = ctx.split('\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0], reminderLine('db/schema.sql', SQL_MSG));
  assert.equal(lines[1], reminderLine('db/schema.sql', 'Files under db/ are applied by the deploy script.'));
});

test('single-segment * does not cross directories', () => {
  assert.match(contextOf(edit('docs/README.md'), 'PostToolUse'), /Keep docs\/INDEX\.md in sync/);  expectPass(edit('docs/deep/README.md'));
});

test('no matching reminder is silent', () => expectPass(edit('src/app.ts')));
test('file outside the config root is silent', () => {
  expectPass(edit(path.join(path.dirname(proj), 'other', 'x.sql')));
});
test('project without reminders is silent', () => {
  const none = makeProject({ parts: {} });
  expectPass(edit('x.sql', { cwd: none }));
});
test('project without devkit.json is silent', () => {
  const bare = makeProject(null);
  expectPass(edit('x.sql', { cwd: bare }));
});
test('malformed reminder entries are ignored, valid ones still fire', () => {
  const odd = makeProject({ reminders: [null, { path: 5 }, { path: '*.sql' }, { path: '*.sql', message: 'ok' }] });
  assert.equal(contextOf(edit('a.sql', { cwd: odd }), 'PostToolUse'), reminderLine('a.sql', 'ok'));
});
test('broken devkit.json is silent on stdout, exit 0, with a visible warning', () => {
  const broken = makeProject('{ "reminders": ');
  const r = edit('x.sql', { cwd: broken });
  expectAllowed(r);
  assert.match(r.stderr, /devkit\.json/);
});

test('empty stdin exits 0', () => expectPass(runHook('post-edit-reminders', '')));
test('malformed stdin exits 0', () => expectAllowed(runHook('post-edit-reminders', 'not json')));
test('input without file_path exits 0', () => expectPass(runHook('post-edit-reminders', { tool_name: 'Edit', tool_input: {} })));

test('output stays under the 10,000 character cap', () => {
  const big = makeProject({ reminders: Array.from({ length: 40 }, (_, i) => ({ path: '**/*.sql', message: `m${i} ${'x'.repeat(600)}` })) });
  const ctx = contextOf(edit('a.sql', { cwd: big }), 'PostToolUse');
  assert.ok(ctx.length <= 9500, `length ${ctx.length}`);
});
