// post-deploy-reminder.mjs: nhắc kiểm bảo mật sau lệnh deploy, im lặng với lệnh thường.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'plugins', 'devkit', 'scripts', 'post-deploy-reminder.mjs');

function run(command, tool = 'Bash') {
  const r = spawnSync(process.execPath, [SCRIPT], {
    input: JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: tool, tool_input: { command }, cwd: process.cwd() }),
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput?.additionalContext ?? '' : '';
}

for (const cmd of [
  'npx wrangler pages deploy dist --project-name x',
  'wrangler deploy',
  'npx --yes wrangler@4 versions deploy',
  'vercel --prod',
  'netlify deploy --prod',
  'firebase deploy --only hosting',
  'flyctl deploy',
  'gh workflow run deploy.yml',
  'git push origin main',
  'git push -u github master',
]) {
  test(`nhắc sau: ${cmd}`, () => {
    assert.match(run(cmd), /devkit:kiem-bao-mat-deploy/);
  });
}

test('PowerShell cũng được nhắc', () => {
  assert.match(run('npx wrangler pages deploy dist', 'PowerShell'), /kiem-bao-mat-deploy/);
});

for (const cmd of ['npm run build', 'npx wrangler whoami', 'npx wrangler pages dev dist', 'git push origin feature/x', 'git status', 'npm test']) {
  test(`im lặng với: ${cmd}`, () => {
    assert.equal(run(cmd), '');
  });
}

test('đầu vào hỏng không làm hook lỗi', () => {
  const r = spawnSync(process.execPath, [SCRIPT], { input: 'not json', encoding: 'utf8' });
  assert.notEqual(r.status, 2, 'không được chặn (exit 2) vì lỗi đầu vào');
});
