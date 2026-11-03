#!/usr/bin/env node
// Stop hook: keeps Claude working on a task started by /devkit:giao until its STATE.json says it
// is finished, waiting for the developer, or blocked.
//
// It reads only small state files written by the skill (docs/tasks/<slug>/STATE.json), never the
// transcript (the transcript is written late and does not show subagent work).
//
// Safety valves, so it can never trap a session:
//   - only states whose `session` equals this session id are enforced (other sessions, colleagues
//     and old tasks are ignored);
//   - states not updated for STALE_HOURS are ignored;
//   - once `round` is above `maxRounds`, it lets Claude stop;
//   - if Claude tries to stop MAX_IDLE_BLOCKS times in a row without changing the state file,
//     it lets Claude stop (no progress = do not loop);
//   - DEVKIT_STOP_GATE=off disables it; any error lets Claude stop.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readInput, warn } from './lib/config.mjs';

export const ACTIVE = new Set(['analyzing', 'building', 'verifying', 'fixing', 'accepting']);
const STALE_HOURS = 12;
const MAX_IDLE_BLOCKS = 2;
const MAX_UP = 8; // directory levels walked up from cwd
const MAX_TASKS = 200;

function emit(obj) {
  fs.writeSync(1, JSON.stringify(obj));
}

// Every docs/tasks/*/STATE.json from cwd up to MAX_UP levels above it.
function findStates(cwd) {
  const found = [];
  let dir = path.resolve(cwd);
  for (let i = 0; i <= MAX_UP; i++) {
    const tasks = path.join(dir, 'docs', 'tasks');
    let names = [];
    try {
      names = fs.readdirSync(tasks, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    } catch { /* no docs/tasks here */ }
    for (const n of names.slice(0, MAX_TASKS)) {
      const f = path.join(tasks, n, 'STATE.json');
      if (fs.existsSync(f)) found.push(f);
    }
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return found;
}

function load(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
    const s = JSON.parse(raw);
    return s && typeof s === 'object' && !Array.isArray(s) ? { s, raw } : null;
  } catch (e) {
    warn(`stop-gate: cannot read ${file} (${e.message}); ignored`);
    return null;
  }
}

function isFresh(file, s) {
  const t = Date.parse(s.updatedAt);
  const when = Number.isFinite(t) ? t : fs.statSync(file).mtimeMs;
  return Date.now() - when < STALE_HOURS * 3600 * 1000;
}

function counterFile(sessionId) {
  const base = process.env.CLAUDE_PLUGIN_DATA || path.join(os.tmpdir(), 'devkit-state');
  const safe = String(sessionId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80);
  return path.join(base, `stop-gate-${safe}.json`);
}

// Returns how many times in a row we already blocked with this exact state content.
function bumpIdle(sessionId, hash) {
  const f = counterFile(sessionId);
  let prev = {};
  try { prev = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* first time */ }
  const count = prev.hash === hash ? (prev.count || 0) + 1 : 1;
  try {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify({ hash, count }));
  } catch (e) {
    warn(`stop-gate: cannot write counter (${e.message})`);
  }
  return count;
}

function short(v, max = 160) {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function reasonFor(file, s, cwd) {
  const rel = path.relative(cwd, file).split(path.sep).join('/') || file;
  const open = Array.isArray(s.criteria)
    ? s.criteria.filter((c) => c && c.status !== 'pass').slice(0, 6).map((c) => `${short(c.id, 20)}: ${short(c.text, 100)}`)
    : [];
  const lines = [
    `[devkit] Task "${short(s.task || path.basename(path.dirname(file)), 80)}" is not finished (status ${s.status}, round ${s.round ?? 0}/${s.maxRounds ?? '?'}; state: ${rel}).`,
  ];
  if (open.length) lines.push(`Criteria not yet passing: ${open.join(' | ')}.`);
  if (s.next) lines.push(`Planned next step: ${short(s.next, 200)}.`);
  lines.push(
    'Continue with that step and update the state file. Only stop when: all criteria pass with quoted output (set status "done"), ' +
      'you need the developer (ask with AskUserQuestion, or set status "waiting-user"), or you are truly stuck (set status "blocked" with the reason and report it).',
  );
  return lines.join('\n');
}

async function main() {
  if (String(process.env.DEVKIT_STOP_GATE).toLowerCase() === 'off') return;
  const input = await readInput();
  const sessionId = input.session_id;
  if (typeof sessionId !== 'string' || !sessionId) return;
  const cwd = input.cwd || process.cwd();

  const active = [];
  for (const f of findStates(cwd)) {
    const got = load(f);
    if (!got) continue;
    const { s, raw } = got;
    if (s.session !== sessionId) continue;
    if (!ACTIVE.has(s.status)) continue;
    if (!isFresh(f, s)) continue;
    const round = Number(s.round) || 0;
    const maxRounds = Number(s.maxRounds) || 3;
    if (round > maxRounds) continue;
    active.push({ f, s, raw });
  }
  if (!active.length) return;

  const { f, s } = active[0];
  const hash = crypto.createHash('sha1').update(active.map((a) => a.raw).join('\0')).digest('hex');
  if (bumpIdle(sessionId, hash) > MAX_IDLE_BLOCKS) {
    // No progress since the last blocks: let Claude stop, but say so.
    emit({ systemMessage: `[devkit] stop-gate: task state ${path.basename(path.dirname(f))} unchanged after ${MAX_IDLE_BLOCKS} reminders; letting Claude stop.` });
    return;
  }
  emit({ decision: 'block', reason: reasonFor(f, s, cwd) });
}

main().catch((e) => {
  // Never trap the session on an internal error.
  process.stderr.write(`[devkit] stop-gate internal error: ${e.stack || e}\n`);
  process.exit(0);
});
