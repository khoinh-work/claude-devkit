// Shared test helpers: spawn the REAL hook scripts with stdin JSON, build temp projects.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PLUGIN = path.resolve(here, '..', '..', 'plugins', 'devkit');
export const SCRIPTS = path.join(PLUGIN, 'scripts');

const made = [];

export function cleanup() {
  for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true });
}

// A temp project. `config` is an object (written as JSON), a raw string (written as is,
// used to simulate broken JSON), or null (no .claude/devkit.json at all).
export function makeProject(config = null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-test-'));
  made.push(dir);
  if (config !== null) {
    fs.mkdirSync(path.join(dir, '.claude'));
    const text = typeof config === 'string' ? config : JSON.stringify(config, null, 2);
    fs.writeFileSync(path.join(dir, '.claude', 'devkit.json'), text);
  }
  return dir;
}

// Runs scripts/<script>.mjs. CLAUDE_* variables of the outer session are removed so results
// do not depend on where the tests are launched from.
export function runHook(script, input, { env = {}, scriptsDir = SCRIPTS } = {}) {
  const stdin = typeof input === 'string' ? input : JSON.stringify(input);
  const childEnv = { ...process.env };
  for (const k of ['CLAUDE_PROJECT_DIR', 'CLAUDE_PLUGIN_ROOT', 'CLAUDE_PLUGIN_DATA']) delete childEnv[k];
  const r = spawnSync(process.execPath, [path.join(scriptsDir, `${script}.mjs`)], {
    input: stdin,
    env: { ...childEnv, ...env },
    encoding: 'utf8',
    timeout: 30000,
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

export function expectBlock(r, ruleRe) {
  assert.equal(r.code, 2, `expected exit 2, got ${r.code}; stdout=${r.stdout} stderr=${r.stderr}`);
  assert.match(r.stderr, /\[devkit\] Blocked: .+\. Why: .+\. Instead: /);
  if (ruleRe) assert.match(r.stderr, ruleRe);
  assert.equal(r.stdout, '', 'a block must not also print on stdout');
}

// Allowed silently: exit 0 and nothing on either channel.
export function expectPass(r) {
  assert.equal(r.code, 0, `expected exit 0, got ${r.code}; stderr=${r.stderr}`);
  assert.equal(r.stdout, '', `unexpected stdout: ${r.stdout}`);
  assert.equal(r.stderr, '', `unexpected stderr: ${r.stderr}`);
}

// Allowed, but a warning on stderr is acceptable (broken config / bad stdin).
export function expectAllowed(r) {
  assert.equal(r.code, 0, `expected exit 0, got ${r.code}; stderr=${r.stderr}`);
  assert.equal(r.stdout, '', `unexpected stdout: ${r.stdout}`);
}

export function expectAsk(r, reasonRe) {
  assert.equal(r.code, 0, `ask must exit 0, got ${r.code}; stderr=${r.stderr}`);
  const out = JSON.parse(r.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(out.hookSpecificOutput.permissionDecision, 'ask');
  assert.match(out.hookSpecificOutput.permissionDecisionReason, reasonRe ?? /\[devkit\] Confirm: /);
  assert.equal(r.stderr, '');
}

export function contextOf(r, eventName) {
  assert.equal(r.code, 0, `expected exit 0, got ${r.code}; stderr=${r.stderr}`);
  const out = JSON.parse(r.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, eventName);
  assert.equal(typeof out.hookSpecificOutput.additionalContext, 'string');
  return out.hookSpecificOutput.additionalContext;
}
