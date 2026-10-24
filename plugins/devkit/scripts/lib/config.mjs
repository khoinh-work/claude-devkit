// Shared helpers for devkit hooks. Node built-ins only (no npm dependencies).
import fs from 'node:fs';
import path from 'node:path';
import { CI, realpathOr } from './paths.mjs';

// Hook output must be synchronous: process.exit right after a buffered write can lose data.
function writeFd(fd, text) {
  fs.writeSync(fd, text);
}

export function warn(message) {
  writeFd(2, `[devkit] warn: ${message}\n`);
}

// ---------------------------------------------------------------- stdin

export const STDIN_TIMEOUT_MS = 5000;

function parseInput(raw) {
  const text = raw.replace(/^﻿/, '');
  if (!text.trim()) return {};
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch (e) {
    warn(`stdin is not valid JSON (${e.message}); hook did nothing`);
    return {};
  }
}

// Reads the hook's stdin JSON with the stream API. A synchronous read of fd 0 throws EAGAIN on a
// non-blocking pipe (Linux/macOS), the stream does not. Empty, malformed or missing input
// yields {} so every hook degrades to "allow" (a broken hook must never wedge the session).
export function readInput() {
  return new Promise((resolve) => {
    const chunks = [];
    let done = false;
    let timer;
    const finish = (raw) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      process.stdin.removeAllListeners('data');
      process.stdin.removeAllListeners('end');
      process.stdin.removeAllListeners('error');
      process.stdin.on('error', (e) => warn(`stdin error after the read finished: ${e.message}`)); // a late error must not crash the hook
      process.stdin.destroy(); // otherwise an open pipe keeps the process alive
      resolve(parseInput(raw));
    };
    timer = setTimeout(() => {
      warn(`no complete stdin after ${STDIN_TIMEOUT_MS} ms; hook did nothing`);
      finish('');
    }, STDIN_TIMEOUT_MS);
    process.stdin.on('data', (c) => chunks.push(c));
    process.stdin.on('end', () => finish(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', (e) => {
      warn(`cannot read stdin: ${e.message}`);
      finish('');
    });
  });
}

// ---------------------------------------------------------------- glob (no regex, no backtracking)

export const MAX_LIST = 100;
export const MAX_PATTERN = 200;
const MAX_VARIANTS = 32;

// {a,b} expansion. A group without a top-level comma stays literal. Nested groups expand through
// the recursion. At most MAX_VARIANTS results; `truncated` says the cap was hit.
export function expandBraces(glob) {
  const out = [];
  let truncated = false;
  const expand = (s) => {
    if (out.length >= MAX_VARIANTS) {
      truncated = true;
      return;
    }
    let depth = 0;
    let start = -1;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '{') {
        if (depth++ === 0) start = i;
      } else if (s[i] === '}' && depth > 0 && --depth === 0) {
        const parts = [];
        let d = 0;
        let from = start + 1;
        for (let k = start + 1; k < i; k++) {
          if (s[k] === '{') d++;
          else if (s[k] === '}') d--;
          else if (s[k] === ',' && d === 0) {
            parts.push(s.slice(from, k));
            from = k + 1;
          }
        }
        if (parts.length) {
          parts.push(s.slice(from, i));
          for (const p of parts) expand(s.slice(0, start) + p + s.slice(i + 1));
          return;
        }
      }
    }
    if (out.length >= MAX_VARIANTS) truncated = true;
    else out.push(s);
  };
  expand(String(glob));
  return { list: out, truncated };
}

// Linear-time wildcard match of one path segment: `*` any run, `?` one char.
function segMatch(pat, str) {
  let p = 0;
  let s = 0;
  let star = -1;
  let mark = 0;
  while (s < str.length) {
    if (p < pat.length && (pat[p] === '?' || pat[p] === str[s])) {
      p++;
      s++;
    } else if (p < pat.length && pat[p] === '*') {
      star = p++;
      mark = s;
    } else if (star >= 0) {
      p = star + 1;
      s = ++mark;
    } else {
      return false;
    }
  }
  while (p < pat.length && pat[p] === '*') p++;
  return p === pat.length;
}

// pattern segments x path segments, `**` = zero or more whole segments. Iterative DP with two
// rolling rows: O(P*S) time, no recursion (long paths cannot overflow the stack).
function segsMatch(P, S) {
  let next = new Uint8Array(S.length + 1);
  next[S.length] = 1;
  for (let i = P.length - 1; i >= 0; i--) {
    const cur = new Uint8Array(S.length + 1);
    for (let j = S.length; j >= 0; j--) {
      if (P[i] === '**') cur[j] = next[j] || (j < S.length && cur[j + 1]) ? 1 : 0;
      else cur[j] = j < S.length && next[j + 1] && segMatch(P[i], S[j]) ? 1 : 0;
    }
    next = cur;
  }
  return next[0] === 1;
}

const fold = (s) => (CI ? s.toLowerCase() : s);
const globCache = new Map();

function compileGlob(glob) {
  let c = globCache.get(glob);
  if (c) return c;
  const g = String(glob).replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  c = [];
  for (let v of expandBraces(g).list) {
    v = v.replace(/\/{2,}/g, '/');
    if (!v) continue;
    // `dir/` => `dir/**`; a pattern without wildcards covers itself and everything below it
    if (v.endsWith('/')) v += '**';
    else if (!/[*?]/.test(v)) v += '/**';
    const segs = [];
    for (const s of fold(v).split('/')) if (!(s === '**' && segs[segs.length - 1] === '**')) segs.push(s);
    c.push(segs);
  }
  globCache.set(glob, c);
  return c;
}

// `relPath` is root-relative with "/" separators.
export function matchGlob(glob, relPath) {
  const S = fold(String(relPath)).split('/').filter(Boolean);
  return compileGlob(glob).some((P) => segsMatch(P, S));
}

// ---------------------------------------------------------------- JSON error position

// First syntax error of a JSON text as an index, or -1 when the text is valid. V8's own message
// quotes a slice of the file; we only ever want to print a position.
function jsonErrorIndex(t) {
  let i = 0;
  const ws = () => {
    while (i < t.length && ' \t\r\n'.includes(t[i])) i++;
  };
  const lit = (w) => (t.startsWith(w, i) ? ((i += w.length), true) : false);
  const str = () => {
    i++;
    while (i < t.length && t[i] !== '"') {
      if (t[i] === '\\') i++;
      else if (t.charCodeAt(i) < 32) return false;
      i++;
    }
    if (i >= t.length) return false;
    i++;
    return true;
  };
  const num = () => {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(t.slice(i, i + 64));
    if (!m) return false;
    i += m[0].length;
    return true;
  };
  const value = (depth) => {
    ws();
    if (depth > 200) return false;
    const c = t[i];
    if (c === '"') return str();
    if (c === '{') {
      i++;
      ws();
      if (t[i] === '}') return i++, true;
      for (;;) {
        ws();
        if (t[i] !== '"' || !str()) return false;
        ws();
        if (t[i] !== ':') return false;
        i++;
        if (!value(depth + 1)) return false;
        ws();
        if (t[i] === ',') {
          i++;
          continue;
        }
        if (t[i] !== '}') return false;
        i++;
        return true;
      }
    }
    if (c === '[') {
      i++;
      ws();
      if (t[i] === ']') return i++, true;
      for (;;) {
        if (!value(depth + 1)) return false;
        ws();
        if (t[i] === ',') {
          i++;
          continue;
        }
        if (t[i] !== ']') return false;
        i++;
        return true;
      }
    }
    return lit('true') || lit('false') || lit('null') || num();
  };
  if (!value(0)) return Math.min(i, t.length);
  ws();
  return i < t.length ? i : -1;
}

function describeJsonError(text) {
  const idx = jsonErrorIndex(text);
  if (idx < 0) return 'invalid JSON (position unknown)';
  const before = text.slice(0, idx);
  const line = before.split('\n').length;
  const col = idx - before.lastIndexOf('\n');
  return `invalid JSON at line ${line} column ${col}`;
}

// ---------------------------------------------------------------- config (layered)

const MAX_CONFIG_BYTES = 1024 * 1024;

// A regex is refused when it could be exploited for catastrophic backtracking: too long, or a
// group that contains a quantifier and is itself quantified, e.g. (a+)+ or (a*){2,}.
export function unsafePattern(src) {
  if (src.length > MAX_PATTERN) return `longer than ${MAX_PATTERN} characters`;
  const stack = [];
  const n = src.length;
  let i = 0;
  while (i < n) {
    const c = src[i];
    if (c === '\\') {
      i += 2;
    } else if (c === '[') {
      i++;
      while (i < n && src[i] !== ']') i += src[i] === '\\' ? 2 : 1;
      i++;
    } else if (c === '(') {
      stack.push(false);
      i++;
    } else if (c === ')') {
      const had = stack.pop() === true;
      i++;
      const quantified = src[i] === '+' || src[i] === '*' || /^\{\d+(?:,\d*)?\}/.test(src.slice(i, i + 24));
      if (had && quantified) return 'nested quantifier (catastrophic backtracking risk)';
      if (had && stack.length) stack[stack.length - 1] = true;
    } else {
      if ((c === '+' || c === '*' || (c === '{' && /^\{\d+(?:,\d*)?\}/.test(src.slice(i, i + 24)))) && stack.length) {
        stack[stack.length - 1] = true;
      }
      i++;
    }
  }
  return null;
}

// Every list read from devkit.json is untrusted input: cap the count and the length, and say
// out loud what was dropped.
function takeList(raw, field, file, warnings) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    warnings.push({ field, message: `${field} in ${file} is not an array; ignored` });
    return [];
  }
  if (raw.length > MAX_LIST) warnings.push({ field, message: `${field} in ${file} has ${raw.length} entries; only the first ${MAX_LIST} are used` });
  return raw.slice(0, MAX_LIST);
}

function takeGlob(value, field, file, warnings) {
  if (typeof value !== 'string' || !value) {
    warnings.push({ field, message: `${field} entry in ${file} is not a non-empty string; ignored` });
    return null;
  }
  if (value.length > MAX_PATTERN) {
    warnings.push({ field, message: `${field} entry in ${file} is longer than ${MAX_PATTERN} characters; ignored` });
    return null;
  }
  if (expandBraces(value).truncated) warnings.push({ field, message: `${field} entry ${JSON.stringify(value.slice(0, 60))} in ${file} expands to more than 32 variants; only the first 32 apply` });
  return value;
}

function readLayer(dir, out) {
  const file = path.join(dir, '.claude', 'devkit.json');
  let text;
  try {
    const st = fs.statSync(file);
    if (st.size > MAX_CONFIG_BYTES) {
      out.errors.push(`${file}: larger than 1 MB; ignored`);
      return { dir, file, broken: true };
    }
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    // ENOENT/ENOTDIR just mean "not at this level"; anything else is a real problem to surface.
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null;
    out.errors.push(`cannot read ${file}: ${e.message}`);
    return { dir, file, broken: true };
  }
  text = text.replace(/^﻿/, '');
  let config;
  try {
    config = JSON.parse(text);
  } catch (e) {
    out.errors.push(`${file}: ${describeJsonError(text)}`);
    return { dir, file, broken: true };
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    out.errors.push(`${file}: top level must be a JSON object`);
    return { dir, file, broken: true };
  }
  return { dir, file, config };
}

function addLayerRules(layer, out) {
  const { dir: root, file, config } = layer;
  const w = out.warnings;
  for (const g of takeList(config.protectedPaths, 'protectedPaths', file, w)) {
    const glob = takeGlob(g, 'protectedPaths', file, w);
    if (glob) out.protectedPaths.push({ glob, root, file });
  }
  for (const p of takeList(config.paidCommands, 'paidCommands', file, w)) {
    if (typeof p === 'string' && p) out.paidCommands.push({ text: p, file });
    else w.push({ field: 'paidCommands', message: `paidCommands entry in ${file} is not a non-empty string; ignored` });
  }
  for (const r of takeList(config.reminders, 'reminders', file, w)) {
    const glob = r && typeof r === 'object' ? takeGlob(r.path, 'reminders', file, w) : null;
    if (!glob) {
      if (!r || typeof r !== 'object') w.push({ field: 'reminders', message: `reminders entry in ${file} is not an object; ignored` });
      continue;
    }
    if (typeof r.message === 'string') out.reminders.push({ path: glob, message: r.message, root, file });
    else w.push({ field: 'reminders', message: `reminders entry for ${JSON.stringify(glob)} in ${file} has no string message; ignored` });
  }
  for (const b of takeList(config.blockedCommands, 'blockedCommands', file, w)) {
    const bad = (why) => {
      out.invalid.blockedCommands++;
      w.push({ field: 'blockedCommands', message: why });
    };
    if (!b || typeof b.pattern !== 'string') {
      bad(`blockedCommands entry without a string "pattern" ignored (${file})`);
      continue;
    }
    if (b.flags !== undefined && (typeof b.flags !== 'string' || !/^[imsu]*$/.test(b.flags))) {
      bad(`blockedCommands: flags ${JSON.stringify(b.flags)} not allowed (only i, m, s, u); rule ${JSON.stringify(b.pattern.slice(0, 60))} skipped`);
      continue;
    }
    const unsafe = unsafePattern(b.pattern);
    if (unsafe) {
      bad(`blockedCommands: unsafe pattern ${JSON.stringify(b.pattern.slice(0, 60))} (${unsafe}); rule skipped`);
      continue;
    }
    let re;
    try {
      re = new RegExp(b.pattern, b.flags || '');
    } catch (e) {
      bad(`blockedCommands: invalid regex ${JSON.stringify(b.pattern)} (${e.message}); rule skipped`);
      continue;
    }
    out.blockedCommands.push({ re, pattern: b.pattern, why: b.why, instead: b.instead, root, file });
  }
}

// Collects EVERY .claude/devkit.json from `startPath` up to the filesystem root. A child layer
// cannot cancel a parent's rules: protectedPaths, blockedCommands, paidCommands and reminders are
// the union of all layers (each glob is relative to the root of the file that declares it).
// `parts` and `run` come from the nearest layer that parses. A broken layer is reported in
// `error` and skipped; it never hides the layers above it.
//
// Returns { root, file, error, config, layers, protectedPaths, blockedCommands, paidCommands,
//           reminders, warnings, invalid }.  root/file = nearest layer (even a broken one).
export function findConfig(startPath) {
  const out = {
    root: null,
    file: null,
    error: null,
    config: null,
    layers: [],
    protectedPaths: [],
    blockedCommands: [],
    paidCommands: [],
    reminders: [],
    warnings: [],
    invalid: { blockedCommands: 0 },
    errors: [],
  };
  let dir = path.resolve(startPath || process.cwd());
  for (;;) {
    const layer = readLayer(dir, out);
    if (layer) {
      if (out.root === null) {
        out.root = layer.dir;
        out.file = layer.file;
      }
      if (!layer.broken) {
        out.layers.push(layer);
        if (out.config === null) out.config = layer.config;
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  for (const layer of out.layers) addLayerRules(layer, out);
  out.error = out.errors.length ? out.errors.join('; ') : null;
  return out;
}

// Warns about everything wrong with the config that concerns the caller's fields.
export function warnConfig(cfg, fields, suffix = 'default rules only') {
  if (cfg.error) warn(`${cfg.error}${suffix ? ` (${suffix})` : ''}`);
  for (const w of cfg.warnings) if (fields.includes(w.field)) warn(w.message);
}

// devkit.json path as shown to the model: relative to the working directory when it lies below
// it, otherwise "<root folder>/.claude/devkit.json".
export function displayPath(file, cwd) {
  const rel = path.relative(path.resolve(cwd || process.cwd()), file);
  if (!rel || path.isAbsolute(rel) || /^\.\.([\\/]|$)/.test(rel)) return `${path.basename(path.dirname(path.dirname(file)))}/.claude/devkit.json`;
  return rel.replace(/\\/g, '/');
}

// Path relative to `root` with "/" separators, or null when the file lies outside root.
export function toRel(root, file, cwd) {
  const abs = path.resolve(cwd || root, file);
  const rel = path.relative(root, abs);
  if (path.isAbsolute(rel) || /^\.\.([\\/]|$)/.test(rel)) return null;
  return rel.replace(/\\/g, '/');
}

// Like toRel, but also tries the root's real (long-name, symlink-free) spelling, because
// resolved 8.3 paths no longer share a prefix with a root given in short form.
export function toRelLoose(root, abs) {
  const rel = toRel(root, abs);
  if (rel !== null) return rel;
  const real = realpathOr(root, root);
  return real === root ? null : toRel(real, abs);
}

export function basename(p) {
  return String(p).split(/[\\/]/).pop();
}

const trimDot = (s) => String(s).replace(/[.\s]+$/, '');

// Block: exit 2, reason on stderr (Claude sees it and can adapt).
export function block(rule, why, instead) {
  writeFd(2, `[devkit] Blocked: ${trimDot(rule)}. Why: ${trimDot(why)}. Instead: ${trimDot(instead)}\n`);
  process.exit(2);
}

function emit(obj) {
  writeFd(1, JSON.stringify(obj));
  process.exit(0);
}

// Ask: exit 0 + permissionDecision "ask" (the user confirms in the UI).
export function ask(rule, why) {
  emit({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'ask',
      permissionDecisionReason: `[devkit] Confirm: ${trimDot(rule)}. Why: ${trimDot(why)}`,
    },
  });
}

export const CONTEXT_LIMIT = 9500; // official cap is 10,000 chars; keep headroom

export function clip(text, max = CONTEXT_LIMIT) {
  return text.length <= max ? text : `${text.slice(0, max - 40)}\n[devkit: output truncated]`;
}

// PostToolUse / SessionStart: hand text to Claude via additionalContext.
export function addContext(hookEventName, text) {
  emit({ hookSpecificOutput: { hookEventName, additionalContext: clip(text) } });
}
