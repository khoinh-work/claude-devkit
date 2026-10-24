#!/usr/bin/env node
// SessionStart: hand Claude (1) orchestration.md, (2) a short status block, (3) the result of a
// live self-test of the guard hooks. A guard that silently stopped working is worse than none.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readInput, findConfig, addContext, displayPath, CONTEXT_LIMIT } from './lib/config.mjs';

const SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = process.env.CLAUDE_PLUGIN_ROOT || path.resolve(SCRIPTS, '..');

// Why: on Windows a bare "git" is looked up in the current directory first, so a repository
// could ship its own git.exe and have it run at every session start. The variable switches that
// lookup off. libuv reads it from THIS process (the `env` given to spawn is not consulted for the
// lookup), so it is set here as well as passed on to the children.
process.env.NoDefaultCurrentDirectoryInExePath = '1';
const CHILD_ENV = { ...process.env, NoDefaultCurrentDirectoryInExePath: '1' };

// Async spawn with a hard timeout so the slow parts (git, two self-tests) overlap: worst case
// is ~3s total instead of the sum.
function run(cmd, args, { cwd, input = '', timeout }) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let done = false;
    let timer;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ stdout, stderr, code: null, error: null, ...r });
    };
    let child;
    try {
      child = spawn(cmd, args, { cwd, env: CHILD_ENV, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) {
      finish({ error: e.message });
      return;
    }
    timer = setTimeout(() => {
      child.kill(); // our own child only
      finish({ error: `timeout after ${timeout}ms` });
    }, timeout);
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', (e) => finish({ error: e.message }));
    child.on('close', (code) => finish({ code }));
    // EPIPE happens when the child exits before reading stdin; record it instead of ignoring it.
    child.stdin.on('error', (e) => (stderr += `stdin: ${e.message}\n`));
    child.stdin.end(input);
  });
}

async function gitState(cwd) {
  // Why: a repository's own config can make git run programs (core.fsmonitor); a status line must
  // not, and must not take index locks that would disturb the developer's own git commands.
  const r = await run('git', ['-c', 'core.fsmonitor=false', '--no-optional-locks', 'status', '--porcelain=v1', '-b'], { cwd, timeout: 3000 });
  if (r.error) return { error: r.error }; // git missing, timeout, bad cwd: say so instead of "not a repo"
  if (r.code !== 0) return null; // exit 128: not a repository
  const lines = r.stdout.split(/\r?\n/).filter(Boolean);
  const header = (lines[0] || '').replace(/^## /, '');
  const branch = header
    .replace(/^(No commits yet on|Initial commit on) /, '')
    .split('...')[0]
    .replace(/^HEAD \(no branch\)$/, 'detached HEAD');
  return { branch: branch || 'unknown', dirty: Math.max(0, lines.length - 1) };
}

function listFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p));
    else if (e.isFile()) out.push(p);
  }
  return out;
}

// Identifies the hook code that is actually running. A plugin installed into the cache has no
// .git, so the build id is a hash of the files that define behaviour: scripts/, hooks.json and
// orchestration.md. Line endings are normalised so a CRLF checkout hashes like an LF one.
function pluginBuild() {
  try {
    const files = [];
    const scripts = path.join(PLUGIN_ROOT, 'scripts');
    if (fs.existsSync(scripts)) files.push(...listFiles(scripts));
    for (const f of ['hooks/hooks.json', 'orchestration.md']) {
      if (fs.existsSync(path.join(PLUGIN_ROOT, f))) files.push(path.join(PLUGIN_ROOT, f));
    }
    if (!files.length) return 'unknown (no plugin files found)';
    const h = crypto.createHash('sha256');
    for (const f of files.map((p) => path.relative(PLUGIN_ROOT, p).split(path.sep).join('/')).sort()) {
      h.update(`${f}\0`);
      h.update(fs.readFileSync(path.join(PLUGIN_ROOT, f), 'utf8').replace(/\r\n/g, '\n'));
      h.update('\0');
    }
    return h.digest('hex').slice(0, 8);
  } catch (e) {
    return `unknown (${e.code || e.message})`;
  }
}

const AUDIT_STALE_DAYS = 30;

// ~/.claude/devkit-state.json { "lastAudit": "<ISO date>" }, written by /devkit:audit-kit.
function auditLine() {
  const file = path.join(os.homedir(), '.claude', 'devkit-state.json');
  let last = null;
  let note = '';
  try {
    const t = Date.parse(JSON.parse(fs.readFileSync(file, 'utf8'))?.lastAudit);
    if (Number.isFinite(t)) last = t;
  } catch (e) {
    if (e.code !== 'ENOENT') note = ' (devkit-state.json unreadable)';
  }
  const days = last === null ? null : Math.max(0, Math.floor((Date.now() - last) / 86400000));
  if (days !== null && days <= AUDIT_STALE_DAYS) return null;
  return `- audit: last run ${days === null ? 'never' : `${days} days ago`}${note} - suggest /devkit:audit-kit monthly`;
}

// Feeds each guard an input it MUST refuse; anything but exit 2 + "[devkit] Blocked" means broken.
const SELF_TESTS = [
  ['guard-bash', { tool_name: 'Bash', tool_input: { command: 'git push --force origin main' } }],
  ['guard-write', { tool_name: 'Write', tool_input: { file_path: path.join(os.tmpdir(), '.env') } }],
];

async function selfTest([name, payload]) {
  const input = JSON.stringify({ ...payload, cwd: os.tmpdir() });
  const r = await run(process.execPath, [path.join(SCRIPTS, `${name}.mjs`)], { cwd: os.tmpdir(), input, timeout: 3000 });
  if (r.code === 2 && r.stderr.includes('[devkit] Blocked')) return null;
  const got = r.error ? `error: ${r.error}` : `exit ${r.code}`;
  return `hook ${name} BROKEN (expected exit 2 with "[devkit] Blocked", got ${got})`;
}

// devkit.json is project text. Only the NAMES of the checks are printed (sanitised), never the
// commands: a command string is an instruction the model might follow. Parse errors carry a
// position only, never an excerpt of the file.
const safeName = (k) => String(k).replace(/[^\w./:-]/g, '_').slice(0, 40);

// First line is the headline (bulleted); continuation lines are indented.
function configLines(cfg, cwd) {
  const lines = [];
  if (cfg.error) lines.push(`- devkit.json: INVALID - ${cfg.error}; hooks run with default rules only for the broken file`);
  if (!cfg.config) {
    if (!cfg.error) lines.push('- devkit.json: not found; hooks run with default rules only (run /devkit:setup-project to create one)');
    return lines;
  }
  const file = cfg.layers[0].file; // the nearest file that parses: source of parts/run
  if (!cfg.error) lines.push(`- devkit.json: ${displayPath(file, cwd)}`);
  const parts = Object.entries(cfg.config.parts && typeof cfg.config.parts === 'object' ? cfg.config.parts : {});
  let any = false;
  for (const [prefix, part] of parts.slice(0, 10)) {
    const names = Object.keys(part?.checks && typeof part.checks === 'object' ? part.checks : {}).map(safeName);
    if (names.length) {
      lines.push(`  checks ${prefix ? safeName(prefix) : '(whole repo)'}: ${names.join(', ')}`);
      any = true;
    }
  }
  if (any) lines.push(`  commands in ${displayPath(file, cwd)} (project file)`);
  else lines.push('  no parts.*.checks declared');
  const invalid = cfg.invalid.blockedCommands;
  if (invalid) lines.push(`  ${invalid} blockedCommands entr${invalid === 1 ? 'y has' : 'ies have'} an invalid regex, an unsafe pattern or no pattern and ${invalid === 1 ? 'is' : 'are'} skipped`);
  return lines;
}

async function main() {
  const input = await readInput();
  const cwd = input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();

  const [git, ...tests] = await Promise.all([gitState(cwd), ...SELF_TESTS.map(selfTest)]);
  const broken = tests.filter(Boolean);

  const status = ['devkit status'];
  if (git?.error) status.push(`- git: status unavailable (${git.error})`);
  else status.push(git ? `- git: branch ${git.branch}, ${git.dirty} uncommitted file(s)` : '- git: not a repository (skipped)');
  status.push(`- plugin build: ${pluginBuild()}`);
  status.push(...configLines(findConfig(cwd), cwd));
  const audit = auditLine();
  if (audit) status.push(audit);
  status.push(broken.length ? `- hooks self-test: ${broken.join('; ')}` : '- hooks self-test: guard-bash OK, guard-write OK');
  const statusText = status.join('\n');

  const orchFile = path.join(PLUGIN_ROOT, 'orchestration.md');
  let orch;
  try {
    orch = fs.readFileSync(orchFile, 'utf8').trim();
  } catch (e) {
    orch = `devkit: orchestration.md could not be loaded from ${orchFile} (${e.code || e.message}); orchestration rules are missing this session.`;
  }
  const budget = CONTEXT_LIMIT - statusText.length - 100;
  if (orch.length > budget) {
    const note = `\n[devkit: orchestration.md truncated, showing ${budget - 80} of ${orch.length} chars]`;
    orch = orch.slice(0, budget - 80) + note;
  }
  addContext('SessionStart', `${orch}\n\n${statusText}`);
}

main().catch((e) => {
  process.stderr.write(`[devkit] session-status internal error: ${e.stack || e}\n`);
  process.exit(1);
});
