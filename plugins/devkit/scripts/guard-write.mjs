#!/usr/bin/env node
// PreToolUse (Edit|Write|NotebookEdit|MultiEdit): refuse writes to secrets, .git internals and
// project-declared protectedPaths. The rules live in lib/secrets.mjs, shared with guard-bash.
import path from 'node:path';
import { readInput, findConfig, warnConfig, block, warn } from './lib/config.mjs';
import { checkWriteTarget, loadSecretAllow } from './lib/secrets.mjs';
import { toNativePath } from './lib/paths.mjs';

async function main() {
  const input = await readInput();
  const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
  if (typeof target !== 'string' || !target) return;

  const cwd = input.cwd || process.cwd();
  const abs = path.resolve(cwd, toNativePath(target));
  const cfg = findConfig(path.dirname(abs));
  warnConfig(cfg, ['protectedPaths']);

  const v = checkWriteTarget(target, {
    cwd,
    protectedPaths: cfg.protectedPaths,
    literal: true,
    // User-listed .env files (~/.claude/devkit-secret-allow.json). Edit/Write only, never shell.
    // Read only when the target is a secret, so a broken list does not warn on every edit.
    secretAllow: () => loadSecretAllow(warn),
  });
  if (v) block(v.rule, v.why, v.instead);
}

main().catch((e) => {
  // Exit 1 is non-blocking: the bug is visible but does not stop the session.
  process.stderr.write(`[devkit] guard-write internal error: ${e.stack || e}\n`);
  process.exit(1);
});
