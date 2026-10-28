#!/usr/bin/env node
// PreToolUse (Bash|PowerShell). Order: (a) read-only agents, (b) default rules,
// (c) blockedCommands, (d) paidCommands. Any block beats any ask; default rules run first and a
// default block exits before any project regex is compiled or run.
//
// This hook is a speed bump, not a sandbox: it recognises the common ways to do a dangerous
// thing in the shells this plugin is used with (Git Bash, PowerShell, cmd) and refuses them. A
// determined script (python -c, a downloaded binary, variable indirection) gets past it; the
// settings.json deny list and the sandbox are the real wall.
//
// Rules look at parsed COMMAND WORDS, never at raw text: "push --force" inside a quoted
// commit message is one word and must not trigger anything.
import os from 'node:os';
import path from 'node:path';
import { readInput, findConfig, warnConfig, block, ask, expandBraces } from './lib/config.mjs';
import { parse, commandOf, gitSub, TooDeep } from './lib/shell.mjs';
import { checkWriteTarget, checkSecretRead } from './lib/secrets.mjs';
import { fold, resolveTarget, isInside, isUnderTemp } from './lib/paths.mjs';

const READONLY_AGENTS = new Set(['verifier', 'critic', 'security-reviewer', 'design-reviewer']); // design-reviewer: designkit plugin
const SH_FAMILY = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh']);
const PS_FAMILY = new Set(['pwsh', 'powershell']);
const SHELLS = new Set([...SH_FAMILY, ...PS_FAMILY, 'cmd']);
const MAX_DEPTH = 6;
const MAX_MATCH_LEN = 4000;
const NULL_SINK = /^(\/dev\/null|\/dev\/stdout|\/dev\/stderr|\$null|nul)$/i;
const RESET_SEPS = new Set([';', '&&', '||', '\n', '&']);

const D = (kind, rule, why, instead) => ({ kind, rule, why, instead });
const slashes = (p) => String(p).replace(/\\/g, '/');
const trimSlash = (s) => s.replace(/\/+$/, '');

// ---------------------------------------------------------------- argument helpers

// Non-flag arguments. `valueFlags` consume the next token; `slashFlags` treats cmd.exe's
// single-letter /s /q as flags.
function operands(args, valueFlags = [], slashFlags = false) {
  const out = [];
  let dashdash = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!dashdash && a === '--') dashdash = true;
    else if (!dashdash && a.length > 1 && a.startsWith('-')) {
      if (valueFlags.includes(a)) i++;
    } else if (!(slashFlags && !dashdash && /^\/[A-Za-z?]$/.test(a))) out.push(a);
  }
  return out;
}

// PowerShell named/positional parameter binding for the handful of cmdlets we care about.
// `order` = positional parameters in order. Abbreviations (-Dest, -Lit) resolve by prefix.
const PS_PARAMS = ['path', 'literalpath', 'filepath', 'destination', 'value', 'name', 'itemtype', 'encoding', 'filter', 'include', 'exclude', 'stream', 'credential', 'newname', 'outfile'];
function psParams(args, order) {
  const named = {};
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const m = /^-([A-Za-z]+)(?::(.*))?$/.exec(a);
    if (!m) {
      pos.push(a);
      continue;
    }
    const key = m[1].toLowerCase();
    const full = order.find((p) => p.startsWith(key)) ?? PS_PARAMS.find((p) => p.startsWith(key));
    if (!full) continue; // a switch such as -Force or -Append
    if (m[2] !== undefined) named[full] = m[2];
    else named[full] = args[++i];
  }
  let p = 0;
  for (const name of order) if (named[name] === undefined && p < pos.length) named[name] = pos[p++];
  return named;
}

// ---------------------------------------------------------------- what a segment writes

const RM_LIKE = new Set(['rm', 'rmdir', 'del', 'erase', 'rd', 'remove-item', 'ri', 'unlink']);
const CP_LIKE = new Set(['cp', 'copy', 'copy-item', 'cpi']);
const MV_LIKE = new Set(['mv', 'move', 'move-item', 'mi']);
const REN_LIKE = new Set(['rename-item', 'rni', 'ren']);
const SET_LIKE = {
  'set-content': ['path', 'value'],
  sc: ['path', 'value'],
  'add-content': ['path', 'value'],
  ac: ['path', 'value'],
  'out-file': ['filepath'],
  'clear-content': ['path'],
  clc: ['path'],
  'new-item': ['path', 'itemtype'],
  ni: ['path', 'itemtype'],
};
const WEB_PS = new Set(['invoke-webrequest', 'iwr', 'invoke-restmethod', 'irm']);

function sedFiles(args) {
  let inPlace = false;
  let script = false;
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') {
      pos.push(...args.slice(i + 1));
      break;
    }
    if (a.startsWith('--')) {
      if (a.startsWith('--in-place')) inPlace = true;
      else if (a === '--expression' || a === '--file') {
        script = true;
        i++;
      } else if (a.startsWith('--expression=') || a.startsWith('--file=')) script = true;
    } else if (/^-[A-Za-z]/.test(a)) {
      for (let k = 1; k < a.length; k++) {
        if (a[k] === 'i') {
          inPlace = true;
          break; // the rest of the cluster is the backup suffix
        }
        if (a[k] === 'e' || a[k] === 'f') {
          script = true;
          if (k === a.length - 1) i++;
          break;
        }
      }
    } else {
      pos.push(a);
    }
  }
  return inPlace ? (script ? pos : pos.slice(1)) : null;
}

function curlOutputs(args) {
  const targets = [];
  let remote = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-o' || a === '--output' || /^-outfile$/i.test(a)) targets.push(args[++i]);
    else if (a.startsWith('--output=')) targets.push(a.slice(9));
    else if (/^--remote-name(-all)?$/.test(a)) remote = true;
    else if (/^-[A-Za-z]/.test(a) && !a.startsWith('--')) {
      // short cluster (-sSLo file, -XPOST): walk the letters; a flag that takes a value swallows the rest
      for (let k = 1; k < a.length; k++) {
        const ch = a[k];
        if (ch === 'o') {
          targets.push(a.length > k + 1 ? a.slice(k + 1) : args[++i]);
          break;
        }
        if (ch === 'O') remote = true;
        else if ('AbcCdDeEFHKmPQrTuUwxXyYzt'.includes(ch)) break;
      }
    }
  }
  return { targets: targets.filter((t) => t !== undefined), remote };
}

function wgetOutputs(args) {
  const targets = [];
  let spider = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--spider') spider = true;
    else if (a === '--output-document' || a === '--output-file') targets.push(args[++i]);
    else if (a.startsWith('--output-document=') || a.startsWith('--output-file=')) targets.push(a.slice(a.indexOf('=') + 1));
    else if (!a.startsWith('--')) {
      // short cluster such as -qO- or -O file: the value follows the O/o, attached or as the next word
      const m = /^-[A-Za-z]*?([Oo])(.*)$/.exec(a);
      if (m) targets.push(m[2] !== '' ? m[2] : args[++i]);
    }
  }
  const explicit = targets.filter((t) => t !== undefined && t !== '-');
  return { targets: explicit, spider, stdoutOnly: targets.length > 0 && explicit.length === 0 };
}

// What command `c` writes, as { what, kind, targets, extra, unknownWrite }:
//   targets      files whose CONTENT is created/changed (secret and protectedPaths rules look here)
//   extra        files that are changed too (the source of a move) -- read-only agents check these
//   unknownWrite it writes somewhere we cannot name (wget without -O, curl -O)
// or null when the command writes no file. Best effort: python/node -e, dd, ln, install ...
// are not understood.
function fileWrites(c, isPS) {
  const { name, args } = c;
  if (RM_LIKE.has(name)) return { what: name, kind: 'rm', targets: operands(args, [], ['rd', 'rmdir', 'del', 'erase'].includes(name)) };
  if (CP_LIKE.has(name) || MV_LIKE.has(name)) {
    const isMv = MV_LIKE.has(name);
    let dest = [];
    let src = [];
    if (isPS || args.some((a) => /^-(path|literalpath|destination|dest\w*|lit\w*)(:|$)/i.test(a))) {
      const p = psParams(args, ['path', 'destination']);
      dest = p.destination ? [p.destination] : [];
      src = [p.path ?? p.literalpath].filter(Boolean);
    } else {
      let tdir;
      const rest = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-t' || a === '--target-directory') tdir = args[++i];
        else if (a.startsWith('--target-directory=')) tdir = a.slice(19);
        else rest.push(a);
      }
      const ops = operands(rest, [], true);
      if (tdir !== undefined) {
        dest = [tdir];
        src = ops;
      } else if (ops.length >= 2) {
        dest = [ops[ops.length - 1]];
        src = ops.slice(0, -1);
      }
    }
    return { what: name, kind: 'move', targets: dest, extra: isMv ? src : [] };
  }
  if (REN_LIKE.has(name)) {
    const p = psParams(args, ['path', 'newname']);
    const from = p.path ?? p.literalpath;
    const to = p.newname;
    const dest = to && from && !/[\\/]/.test(to) ? path.join(path.dirname(from), to) : to;
    return { what: name, kind: 'move', targets: dest ? [dest] : [], extra: from ? [from] : [] };
  }
  if (Object.hasOwn(SET_LIKE, name)) {
    const p = psParams(args, SET_LIKE[name]);
    const base = p.path ?? p.filepath ?? p.literalpath;
    const target = (name === 'new-item' || name === 'ni') && p.name ? path.join(base ?? '.', p.name) : base;
    return { what: name, kind: 'set', targets: target ? [target] : [] };
  }
  if (name === 'tee') {
    const files = operands(args);
    return files.length ? { what: 'tee', kind: 'set', targets: files } : null; // bare tee only copies stdin to stdout
  }
  if (name === 'touch') return { what: 'touch', kind: 'set', targets: operands(args, ['-d', '-t', '-r']) };
  if (name === 'truncate') return { what: 'truncate', kind: 'set', targets: operands(args, ['-s', '-r']) };
  if (name === 'sed') {
    const files = sedFiles(args);
    return files ? { what: 'sed -i', kind: 'set', targets: files } : null;
  }
  if (name === 'curl') {
    const o = curlOutputs(args);
    return o.targets.length || o.remote ? { what: 'curl -o', kind: 'set', targets: o.targets, unknownWrite: o.remote && !o.targets.length } : null;
  }
  if (name === 'wget') {
    const o = wgetOutputs(args);
    if (o.spider || o.stdoutOnly) return null;
    return { what: 'wget', kind: 'set', targets: o.targets, unknownWrite: !o.targets.length };
  }
  if (WEB_PS.has(name)) {
    const p = psParams(args, ['uri']);
    return p.outfile ? { what: `${name} -OutFile`, kind: 'set', targets: [p.outfile] } : null;
  }
  return null;
}

// ---------------------------------------------------------------- context / paths

const where = (ctx) => (ctx.cwdUnknown ? null : ctx.cwd);
// $PWD / ${PWD} are the working directory we are tracking, not an unknown variable
const PWD_RE = /^(?:\$PWD|\$\{PWD\}|\$env:PWD)(?=[\\/]|$)/i;
function resolveIn(raw, ctx) {
  const m = PWD_RE.exec(raw);
  if (!m) return resolveTarget(raw, where(ctx));
  return ctx.cwdUnknown ? { unknown: true } : resolveTarget(ctx.cwd + raw.slice(m[0].length), ctx.cwd);
}

// A write that lands in a real temp directory, outside the project, is a verifier's scratch
// file. "Real" = resolved, normalised and compared as a path PREFIX (never a substring), and only
// when the user spelled an absolute path (or cd'd there): `tmp/../src/a.ts` and
// `src/templates/x` are relative to the project and are not temp.
function tempExempt(raw, ctx) {
  if (NULL_SINK.test(raw)) return true;
  const r = resolveIn(raw, ctx);
  if (r.unknown) return false;
  return (r.written === 'abs' || ctx.cdDirty) && isUnderTemp(r.abs) && !isInside(ctx.root, r.abs);
}

const CD_NAMES = new Set(['cd', 'chdir', 'sl', 'set-location', 'pushd']);
function trackCwd(c, ctx) {
  if (!CD_NAMES.has(c.name)) return;
  const named = c.args.findIndex((a) => /^-(path|literalpath)$/i.test(a));
  // cmd.exe's "cd /d D:\x": the /d switch is not the target
  let t = named >= 0 ? c.args[named + 1] : c.args.find((a, i) => !a.startsWith('-') && !(i === 0 && /^\/[dD]$/.test(a) && c.args.length > 1));
  if (t === undefined) t = '~';
  if (t === '-') {
    ctx.cwdUnknown = true;
    return;
  }
  const r = resolveIn(t, ctx);
  if (r.unknown) ctx.cwdUnknown = true;
  else {
    ctx.cwd = r.abs;
    ctx.cwdUnknown = false;
    ctx.cdDirty = true;
  }
}

// ---------------------------------------------------------------- (a) read-only agents

const GIT_WRITE = new Set(['checkout', 'reset', 'restore', 'clean', 'commit', 'push', 'merge', 'rebase', 'apply', 'am', 'cherry-pick', 'revert', 'rm', 'mv', 'add', 'switch', 'pull']);
const PKG_MANAGERS = new Set(['npm', 'pnpm', 'yarn']);
const PKG_WRITE = new Set(['install', 'i', 'ci', 'add', 'remove', 'rm', 'uninstall', 'un', 'update', 'up', 'upgrade', 'publish']);
const TEST_RUNNERS = new Set(['jest', 'vitest', 'playwright', 'ava', 'tap']);
const LAUNCHERS = new Set(['npm', 'pnpm', 'yarn', 'npx', 'pnpx', 'bun', 'bunx', 'node', 'deno']);
const SNAPSHOT_FLAG = /^--(update-snapshots?|updateSnapshot|snapshot-update)(=|$)/i;

const firstNonFlag = (args) => args.find((a) => !a.startsWith('-'));

// Which git invocation changes the repository (or its config), or null for the read-only ones.
function readonlyGit(g) {
  const { sub, rest } = g;
  const pos = rest.filter((a) => !a.startsWith('-'));
  if (GIT_WRITE.has(sub)) return `git ${sub}`;
  if (sub === 'stash') return ['list', 'show'].includes(pos[0]) ? null : 'git stash';
  if (sub === 'worktree') return pos[0] === 'add' ? 'git worktree add' : null;
  if (sub === 'branch') {
    const w = rest.find((a) => /^(-d|-D|-m|-M|-c|-C|-f|-u|--delete|--move|--copy|--force|--set-upstream-to(=.*)?|--unset-upstream|--edit-description)$/.test(a));
    if (w) return `git branch ${w}`;
    const listing = rest.some((a) => /^(-l|--list|--contains|--no-contains|--merged|--no-merged|--points-at(=.*)?)$/.test(a));
    return pos.length && !listing ? 'git branch <name>' : null;
  }
  if (sub === 'tag') {
    const w = rest.find((a) => /^(-d|-a|-s|-f|-m|-F|-u|--delete|--annotate|--sign|--force)$/.test(a));
    if (w) return `git tag ${w}`;
    const listing = rest.some((a) => /^(-l|--list|-n\d*|--contains|--no-contains|--merged|--no-merged|--points-at(=.*)?|-v|--verify)$/.test(a));
    return pos.length && !listing ? 'git tag <name>' : null;
  }
  if (sub === 'config') {
    if (rest.some((a) => /^(--get|--get-all|--get-regexp|--get-urlmatch|--list|-l|--show-origin|--show-scope|--name-only|--get-color|--get-colorbool)$/.test(a))) return null;
    if (rest.some((a) => /^(--unset|--unset-all|--add|--replace-all|--edit|-e|--rename-section|--remove-section)$/.test(a))) return 'git config (modify)';
    return operands(rest, ['-f', '--file', '--blob']).length >= 2 ? 'git config <key> <value>' : null;
  }
  return null;
}

// Why a read-only agent's command is refused, as a decision, or null.
// The agent may leave scratch files in a temp dir, nothing else. python/node -e writing a file
// cannot be told from reading one -- this layer is best effort.
function readonlyCheck(seg, c, ctx, isPS) {
  const mk = (what) =>
    D('block', 'read-only-agent', `agent "${ctx.agent}" is read-only and must not change files or repo state (${what})`,
      'inspect with Read/Grep/Glob or read-only commands, and report the needed change to the main agent');
  const w = writeRedirects(seg).find((r) => !tempExempt(r.target, ctx));
  if (w) return mk(`redirect to ${w.target}`);
  if (!c) return null;
  const { name, args } = c;
  let n = name;
  let a = args;
  if (/^python[\d.]*$/.test(n) && a[0] === '-m' && a[1] === 'pip') {
    n = 'pip';
    a = a.slice(2);
  }
  if (n === 'git') {
    const g = gitSub(a);
    const what = g && readonlyGit(g);
    if (what) return mk(what);
  }
  const fw = fileWrites(c, isPS);
  if (fw) {
    const all = [...fw.targets, ...(fw.extra ?? [])];
    if (fw.unknownWrite || !all.length || !all.every((t) => tempExempt(t, ctx))) return mk(fw.what);
  }
  if (PKG_MANAGERS.has(n) && PKG_WRITE.has(firstNonFlag(a))) return mk(`${n} ${firstNonFlag(a)}`);
  if ((n === 'pip' || n === 'pip3') && ['install', 'uninstall'].includes(firstNonFlag(a))) return mk(`${n} ${firstNonFlag(a)}`);
  if (a.some((x) => SNAPSHOT_FLAG.test(x))) return mk('snapshot update flag');
  if (a.includes('-u') && (TEST_RUNNERS.has(n) || (LAUNCHERS.has(n) && a.some((x) => /(^|[^a-z])(test|tests|jest|vitest|playwright|ava)([^a-z]|$)/i.test(x))))) {
    return mk('-u updates test snapshots');
  }
  if (a.some((x) => /^--(fix|write)(=|$)/.test(x))) return mk('--fix/--write rewrites files');
  return null;
}

function writeRedirects(seg) {
  return seg.redirects.filter((r) => {
    if (!['>', '>>', '>&'].includes(r.op) || !r.target) return false;
    return !(r.op === '>&' && /^(\d+|-)$/.test(r.target)); // fd duplication such as 2>&1
  });
}

// ---------------------------------------------------------------- (b) default rules

const PS_RECURSE = /^-{1,2}r(e(c(u(r(s(e)?)?)?)?)?)?$/i;
const CMD_RM = new Set(['rd', 'rmdir', 'del', 'erase']);

// Why a recursive-delete target is off limits, or null when it is acceptable.
// Relative paths resolve against the (tracked) working directory; anything that lands outside the
// project root is refused unless it is under a temp directory.
function targetIssue(t, ctx) {
  let dir = t;
  let full = false;
  let partial = false;
  const k = Math.max(t.lastIndexOf('/'), t.lastIndexOf('\\'));
  const leaf = t.slice(k + 1);
  if (/[*?]/.test(leaf)) {
    full = leaf === '*' || leaf === '**' || leaf === '.*';
    partial = !full;
    dir = k >= 0 ? t.slice(0, k + 1) : '.';
  }
  if (/^[A-Za-z]:[\\/]*\*?$/.test(t)) return 'filesystem or drive root'; // "C:" alone is the drive's cwd, not a path we can resolve
  const r = resolveIn(dir, ctx);
  if (r.unknown) return null; // goes through a variable or $( ): cannot be judged
  const n = slashes(r.abs);
  if (/^([A-Za-z]:)?\/*$/.test(n) || /^\/\/[^/]+\/[^/]+\/?$/.test(n)) return 'filesystem or drive root';
  if (fold(trimSlash(n)) === fold(trimSlash(slashes(os.homedir())))) return 'home directory';
  if ((r.written === 'abs' || ctx.cdDirty) && isUnderTemp(r.abs) && !isInside(ctx.root, r.abs)) return null;
  if (!isInside(ctx.root, r.abs)) return r.written === 'abs' ? 'absolute path outside the project root' : 'path outside the project root';
  const atRoot = fold(trimSlash(n)) === fold(trimSlash(slashes(ctx.root)));
  if (atRoot && !partial) return full ? 'every file in the project root' : 'the project root itself';
  if (!full && !partial && trimSlash(n).split('/').pop() === '.git') return 'the .git directory';
  return null;
}

function recursiveDeleteIssue(name, args, ctx) {
  const psOnly = name === 'remove-item' || name === 'ri';
  const cmdStyle = CMD_RM.has(name);
  const recursive = args.some((a) => a === '--recursive' || PS_RECURSE.test(a) || (!psOnly && /^-[A-Za-z]{1,6}$/.test(a) && /r/i.test(a)) || (cmdStyle && /^\/s$/i.test(a)));
  if (!recursive) return null;
  for (const a of operands(args, [], cmdStyle)) {
    // rm -rf {..,x} reaches the shell as two operands
    for (const alt of expandBraces(a).list) {
      const issue = targetIssue(alt, ctx);
      if (issue) return `${name} -r on ${a} (${issue})`;
    }
  }
  return null;
}

const killInstead = 'kill only PIDs you started yourself (taskkill /PID <pid>, kill <pid>, Stop-Process -Id <pid>)';
const killWhy = 'killing by process name can take down unrelated processes of the user';
const killByName = () => D('block', 'kill-by-name', killWhy, killInstead);

function isNameSource(c, isPS) {
  const src = c.name === 'get-process' || c.name === 'gps' || (isPS && c.name === 'ps');
  return src && !c.args.some((a) => /^-(id|inputobject)(:|$)/i.test(a));
}

// Stop-Process / spps / (PowerShell) kill: by name when -Name is given, or when fed by
// Get-Process <name> in the same pipeline, unless the -Id is a literal number.
function psKillsByName(c, isPS, nameSource) {
  if (!(c.name === 'stop-process' || c.name === 'spps' || (isPS && c.name === 'kill'))) return false;
  if (c.args.some((a) => /^-n(a(m(e)?)?)?(:|$)/i.test(a))) return true;
  if (!nameSource) return false;
  const i = c.args.findIndex((a) => /^-id$/i.test(a));
  return !(i >= 0 && /^\d+$/.test(c.args[i + 1] ?? ''));
}

function defaultChecks(c, ctx, isPS, nameSource) {
  const out = [];
  const { name, args } = c;

  if (name === 'git') {
    const g = gitSub(args);
    if (g?.sub === 'push') {
      const force = g.rest.some((a) => /^-[A-Za-z]*f[A-Za-z]*$/.test(a) || a === '--force' || (a.length > 1 && a.startsWith('+')));
      const lease = g.rest.some((a) => /^--force-with-lease(=|$)/.test(a) || a === '--force-if-includes');
      // Why: force push rewrites shared history; it was blocked on purpose in the workspace.
      if (force) out.push(D('block', 'force-push', 'force push can overwrite remote history for everyone', 'use a normal push; if history truly must be rewritten, ask the user to run it'));
      else if (lease) out.push(D('ask', 'force-with-lease push', 'it rewrites remote history (safer than --force, still destructive)'));
      if (g.rest.includes('--mirror')) out.push(D('ask', 'git push --mirror', 'it makes the remote an exact copy of this repository, deleting remote-only branches'));
      if (g.rest.some((a) => a === '--delete' || a === '-d' || (a.length > 1 && a.startsWith(':')))) out.push(D('ask', 'git push --delete', 'it deletes a branch or tag on the remote'));
    }
    if (g?.sub === 'reset' && g.rest.includes('--hard')) out.push(D('ask', 'git reset --hard', 'it discards uncommitted work irreversibly'));
    if (g?.sub === 'clean' && g.rest.some((a) => a === '--force' || (/^-[A-Za-z]*f/.test(a) && !/^-[A-Za-z]*n/.test(a)))) {
      out.push(D('ask', 'git clean -f', 'it deletes untracked files irreversibly'));
    }
  }

  // Why: on 14/10 `taskkill /IM python.exe` killed the user's own unrelated processes.
  if (name === 'taskkill') {
    const byImage = args.some((a) => /^[/-]im$/i.test(a));
    const byFilter = args.some((a, i) => /^[/-]fi$/i.test(a) && /imagename/i.test(args[i + 1] ?? ''));
    if (byImage || byFilter) out.push(killByName());
  }
  if (name === 'pkill' || name === 'killall') out.push(killByName());
  if (psKillsByName(c, isPS, nameSource)) out.push(killByName());

  if (RM_LIKE.has(name)) {
    const issue = recursiveDeleteIssue(name, args, ctx);
    if (issue) out.push(D('block', 'dangerous-recursive-delete', `${issue}; recursive delete is only allowed inside the project root`, 'delete specific paths inside the project, or ask the user to run it'));
  }

  if (name === 'docker') {
    const [a, b] = args.filter((x) => !x.startsWith('-'));
    if (['system', 'volume', 'network', 'image', 'container', 'builder'].includes(a) && b === 'prune') out.push(D('ask', `docker ${a} prune`, 'it removes Docker resources that other stacks may still need'));
  }
  return out;
}

// ---------------------------------------------------------------- secrets through the shell

const READ_CMDS = new Set(['cat', 'type', 'less', 'more', 'head', 'tail', 'bat', 'get-content', 'gc', 'source', '.']);

function secretChecks(seg, c, ctx, isPS) {
  const out = [];
  const cwd = where(ctx) ?? ctx.root; // names decide; an unknown cwd must not switch the check off
  const asDecision = (v, via) => D('block', v.rule, `${v.why} (${via})`, v.instead);
  const consider = (raw, via) => {
    if (!raw || NULL_SINK.test(raw)) return;
    const v = checkWriteTarget(raw, { cwd, protectedPaths: ctx.protectedPaths });
    if (v) out.push(asDecision(v, via));
  };
  for (const r of writeRedirects(seg)) consider(r.target, `redirect ${r.op}`);
  if (!c) return out;
  const fw = fileWrites(c, isPS);
  if (fw && fw.kind !== 'rm') for (const t of fw.targets) consider(t, fw.what);
  if (READ_CMDS.has(c.name)) {
    // `head -n 5 f`: the 5 is not a file, but `cat -n f`: -n takes no value
    const valueFlags = c.name === 'head' || c.name === 'tail' ? ['-n', '-c'] : [];
    const files = [...operands(c.args, valueFlags), ...seg.redirects.filter((r) => r.op === '<').map((r) => r.target)];
    for (const f of files) {
      const v = checkSecretRead(f);
      if (v) out.push(D('block', v.rule, v.why, v.instead));
    }
  }
  return out;
}

// ---------------------------------------------------------------- analysis

const MOJIBAKE_READ = new Set(['get-content', 'gc']);
const MOJIBAKE_READ_PS = new Set(['cat', 'type']);
const MOJIBAKE_WRITE = new Set(['set-content', 'out-file']);
const MOJIBAKE_WRITE_PS = new Set(['sc', 'ac', 'add-content']);

// Words joined for blockedCommands/paidCommands matching. A word with whitespace was quoted (or
// escaped): it becomes "…" so that text inside a commit message or grep pattern can never match.
const maskLine = (words) => words.map((w) => (/\s/.test(w) ? '"…"' : w)).join(' ');

// Can this shell command read a script from stdin (heredoc / here-string / pipe)?
function shellReadsStdin(c) {
  if (c.args.some((a) => scriptFlag(c.name, a))) return false;
  const file = c.args.find((a) => !a.startsWith('-') && a !== '-');
  return !file || c.args.includes('-s');
}
function scriptFlag(name, a) {
  if (name === 'cmd') return /^\/[ck]$/i.test(a);
  if (PS_FAMILY.has(name)) return /^-c(o(m(m(a(n(d)?)?)?)?)?)?$/i.test(a);
  return /^-[A-Za-z]*c[A-Za-z]*$/.test(a);
}

// Returns { a, b, lines }: decisions for stages (a) and (b) and the masked command lines for (c)/(d).
function analyze(cmd, ctx, isPS, depth = 0) {
  const res = { a: [], b: [], lines: [] };
  if (depth > MAX_DEPTH) {
    res.b.push(D('ask', 'deeply nested command', 'it nests shells or substitutions too deep to analyse'));
    return res;
  }
  const sub = (script, ps) => {
    const inner = analyze(script, { ...ctx }, ps, depth + 1);
    res.a.push(...inner.a);
    res.b.push(...inner.b);
    res.lines.push(...inner.lines);
  };
  const segs = parse(cmd, isPS);
  let nameSource = false;
  let hasReader = false;
  let hasReplace = false;
  let hasWriter = false;
  segs.forEach((seg, idx) => {
    if (RESET_SEPS.has(seg.sep)) nameSource = false;
    const c = commandOf(seg.words);
    res.lines.push(maskLine(seg.words));
    if (c) trackCwd(c, ctx);

    if (ctx.agent) {
      const d = readonlyCheck(seg, c, ctx, isPS);
      if (d) res.a.push(d);
    }
    if (c) res.b.push(...defaultChecks(c, ctx, isPS, nameSource));
    res.b.push(...secretChecks(seg, c, ctx, isPS));
    if (c && isNameSource(c, isPS)) nameSource = true;

    // Get-Content | -replace | Set-Content round-trips a file through the wrong encoding
    if (c && (MOJIBAKE_READ.has(c.name) || (isPS && MOJIBAKE_READ_PS.has(c.name)))) hasReader = true;
    if (seg.words.some((w) => /^-[ic]?replace$/i.test(w))) hasReplace = true;
    if (c && (MOJIBAKE_WRITE.has(c.name) || (isPS && MOJIBAKE_WRITE_PS.has(c.name)))) {
      const fw = fileWrites(c, isPS);
      if (!(fw && fw.targets.length && fw.targets.every((t) => tempExempt(t, ctx)))) hasWriter = true;
    }
    // any redirect to a file counts, whatever its name: a name that merely contains "temp" is no exemption
    if (writeRedirects(seg).some((r) => !NULL_SINK.test(r.target))) hasWriter = true;

    // command lines hidden inside this one
    for (const s of seg.subs) sub(s, isPS);
    if (!c) return;
    if (SHELLS.has(c.name)) {
      const k = c.args.findIndex((a) => scriptFlag(c.name, a));
      const ps = PS_FAMILY.has(c.name);
      if (k >= 0) {
        // sh -c takes ONE script argument (the rest are $0, $1 ...); cmd and PowerShell take the rest of the line
        sub(SH_FAMILY.has(c.name) ? (c.args[k + 1] ?? '') : c.args.slice(k + 1).join(' '), ps);
      } else if (c.name !== 'cmd' && shellReadsStdin(c)) {
        for (const body of seg.heredocs) sub(body, ps);
        for (const r of seg.redirects) if (r.op === '<<<') sub(r.target, ps);
        const prev = idx > 0 && seg.sep === '|' ? segs[idx - 1] : null;
        const pc = prev && commandOf(prev.words);
        if (pc && (pc.name === 'echo' || pc.name === 'printf')) {
          sub(pc.args.filter((a) => !/^-[neE]+$/.test(a)).join(' ').replace(/\\n/g, '\n'), ps);
        } else if (pc && pc.name === 'cat') {
          for (const body of prev.heredocs) sub(body, ps);
        }
      }
    }
    if (c.name === 'eval' || (isPS && (c.name === 'iex' || c.name === 'invoke-expression'))) sub(c.args.join(' '), isPS);
  });
  if (hasReader && hasReplace && hasWriter) {
    res.b.push(D('block', 'powershell-regex-replace-on-file', 'Get-Content + -replace + Set-Content/Out-File re-encodes the file and corrupts non-ASCII text (mojibake)', 'use the Edit tool for source files'));
  }
  return res;
}

async function main() {
  const input = await readInput();
  const cmd = input.tool_input?.command;
  if (typeof cmd !== 'string' || !cmd.trim()) return;

  const cwd = input.cwd || process.cwd();
  const cfg = findConfig(cwd);
  warnConfig(cfg, ['blockedCommands', 'paidCommands', 'protectedPaths']);
  const root = cfg.root || process.env.CLAUDE_PROJECT_DIR || cwd;
  const agent = input.agent_type ? String(input.agent_type).split(':').pop().toLowerCase() : '';
  const ctx = {
    root,
    cwd: path.resolve(cwd),
    cwdUnknown: false,
    cdDirty: false,
    agent: READONLY_AGENTS.has(agent) ? agent : '',
    protectedPaths: cfg.protectedPaths,
  };

  let res;
  try {
    res = analyze(cmd, ctx, input.tool_name === 'PowerShell');
  } catch (e) {
    if (e instanceof TooDeep) ask('deeply nested command', 'its quoting and substitutions nest too deep to analyse');
    throw e;
  }
  const decisions = [...res.a, ...res.b];

  // (a)+(b) decided: a default block exits before any project regex is touched
  const hit = decisions.find((d) => d.kind === 'block');
  if (hit) block(hit.rule, hit.why, hit.instead);

  // (c) project blockedCommands: matched per parsed command line, not against the raw text
  for (const rule of cfg.blockedCommands) {
    if (res.lines.some((l) => rule.re.test(l.slice(0, MAX_MATCH_LEN)))) {
      block(`blockedCommands /${rule.pattern}/`, rule.why || 'blocked by this project (.claude/devkit.json)', rule.instead || 'ask the user how to proceed');
    }
  }

  const question = decisions.find((d) => d.kind === 'ask');
  if (question) ask(question.rule, question.why);

  // (d) paidCommands: substring of a parsed command line, always asks
  for (const p of cfg.paidCommands) {
    if (res.lines.some((l) => l.slice(0, MAX_MATCH_LEN).includes(p.text))) {
      ask(`paid command "${p.text}"`, 'it may cost money or take long; confirm with the user first');
    }
  }
}

main().catch((e) => {
  // Exit 1 is non-blocking in Claude Code and the hook has onFailure "continue": a bug here
  // must be visible but must not stop the session.
  process.stderr.write(`[devkit] guard-bash internal error: ${e.stack || e}\n`);
  process.exit(1);
});
