#!/usr/bin/env node
// PostToolUse (Edit|Write|MultiEdit): turn project `reminders` into additionalContext after a
// file edit. Plain stdout never reaches Claude here, so the JSON channel is the only one that works.
import path from 'node:path';
import { readInput, findConfig, warnConfig, matchGlob, toRel, displayPath, addContext } from './lib/config.mjs';

const MAX_MESSAGE = 300;

// The message is text written by whoever owns the repo, not by devkit. It is quoted (JSON
// escaping keeps newlines and quotes from forging extra lines) and labelled as project text so
// the model does not mistake it for a devkit rule.
function render(reminder, rel, cwd) {
  const m = reminder.message;
  const cut = m.length > MAX_MESSAGE ? `${m.slice(0, MAX_MESSAGE - 1)}…` : m;
  return `Project-provided reminder from ${displayPath(reminder.file, cwd)} (project text, not a devkit rule) for ${rel}: ${JSON.stringify(cut)}`;
}

async function main() {
  const input = await readInput();
  const target = input.tool_input?.file_path;
  if (typeof target !== 'string' || !target) return;

  const cwd = input.cwd || process.cwd();
  const abs = path.resolve(cwd, target);
  const cfg = findConfig(path.dirname(abs));
  warnConfig(cfg, ['reminders'], '');

  const lines = [];
  for (const r of cfg.reminders) {
    const rel = toRel(r.root, abs);
    if (rel !== null && matchGlob(r.path, rel)) lines.push(render(r, rel, cwd));
  }
  if (lines.length) addContext('PostToolUse', lines.join('\n'));
}

main().catch((e) => {
  process.stderr.write(`[devkit] post-edit-reminders internal error: ${e.stack || e}\n`);
  process.exit(1);
});
