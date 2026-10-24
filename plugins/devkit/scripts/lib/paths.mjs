// Path helpers shared by the guards. Node built-ins only.
//
// The hooks see paths the way the user's shell wrote them: Git Bash style (/c/Users/x), Windows
// style (C:\Users\x), "~", $HOME, %USERPROFILE%, $env:TEMP ... Everything here maps those to one
// absolute native path or says "unknown" -- never guesses.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const WIN = process.platform === 'win32';
// Filesystems that are case-insensitive by default on the platforms we ship for.
export const CI = WIN || process.platform === 'darwin';
export const fold = (s) => (CI ? String(s).toLowerCase() : String(s));
export const segmentsOf = (p) => String(p).split(/[\\/]+/).filter(Boolean);

const slashes = (p) => path.posix.normalize(String(p).replace(/\\/g, '/'));

// realpath that reports "cannot resolve" as the caller's fallback instead of throwing. Used only
// where the unresolved spelling is a safe answer (temp roots, config roots); the 8.3 check has
// its own stricter loop below.
function realpathOr(p, fallback) {
  try {
    return fs.realpathSync.native(p);
  } catch (e) {
    return fallback;
  }
}

// ---------------------------------------------------------------- native path

// Git Bash spellings -> native Windows paths (/c/Users -> C:/Users, /tmp -> %TEMP%).
export function toNativePath(p) {
  let t = String(p);
  if (!WIN) return t;
  const drive = /^\/([A-Za-z])(?=\/|$)/.exec(t);
  if (drive) return `${drive[1].toUpperCase()}:${t.slice(2) || '/'}`;
  if (/^\/tmp(?=\/|$)/.test(t)) return os.tmpdir() + t.slice(4);
  return t;
}

export const tempDir = () => process.env.TMPDIR || os.tmpdir();

const VARS = [
  [/^(?:~|\$HOME|\$\{HOME\}|\$env:HOME|\$env:USERPROFILE|\$USERPROFILE|\$\{USERPROFILE\}|%USERPROFILE%)(?=[\\/]|$)/i, () => os.homedir()],
  [/^(?:\$APPDATA|\$\{APPDATA\}|\$env:APPDATA|%APPDATA%)(?=[\\/]|$)/i, () => process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')],
  [/^(?:\$LOCALAPPDATA|\$\{LOCALAPPDATA\}|\$env:LOCALAPPDATA|%LOCALAPPDATA%)(?=[\\/]|$)/i, () => process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')],
  [/^(?:\$TMPDIR|\$\{TMPDIR\}|\$TEMP|\$TMP|\$env:TMPDIR|\$env:TEMP|\$env:TMP|%TEMP%|%TMP%)(?=[\\/]|$)/i, tempDir],
];

// Resolves a path as written in a command. Returns
//   { unknown: true }                                  unresolved variable / substitution
//   { abs, written: 'abs' | 'rel', foreign?: true }    otherwise
// `written` records whether the user spelled an absolute path (or a known variable such as
// $TMPDIR): the temp-dir exemption is only granted to those, never to "relative path that
// happens to land in a temp dir".  `cwd` null means the working directory is unknown.
// `literal` (Write/Edit tools) skips variable expansion: those paths are exactly what they say.
export function resolveTarget(raw, cwd, { literal = false } = {}) {
  let t = String(raw);
  if (!literal) {
    for (const [re, dir] of VARS) {
      const m = re.exec(t);
      if (m) {
        t = dir() + t.slice(m[0].length);
        break;
      }
    }
    if (/[$`]|%[A-Za-z_]\w*%/.test(t)) return { unknown: true };
  }
  t = toNativePath(t);
  if (!WIN && /^[A-Za-z]:[\\/]/.test(t)) return { abs: slashes(t), written: 'abs', foreign: true };
  const rooted = path.isAbsolute(t) || /^[A-Za-z]:[\\/]/.test(t);
  if (!rooted) {
    if (!cwd) return { unknown: true };
    return { abs: path.resolve(cwd, t), written: 'rel' };
  }
  let abs = t;
  // "\foo" or "/foo" without a drive: the drive of the working directory
  if (WIN && /^[\\/](?![\\/])/.test(t) && cwd && /^[A-Za-z]:/.test(cwd)) abs = cwd.slice(0, 2) + t;
  return { abs: path.resolve(abs), written: 'abs' };
}

// ---------------------------------------------------------------- containment / temp

const trimSlash = (s) => s.replace(/\/+$/, '');

export function isInside(root, abs) {
  const r = trimSlash(fold(slashes(root)));
  const n = fold(slashes(abs));
  return n === r || n.startsWith(`${r}/`);
}

const TEMP_ROOTS = (() => {
  const roots = new Set();
  const add = (r) => r && roots.add(trimSlash(fold(slashes(path.resolve(r)))));
  add(os.tmpdir());
  add(realpathOr(os.tmpdir(), null));
  if (!WIN) ['/tmp', '/var/tmp', '/private/tmp'].forEach(add);
  return [...roots];
})();

// Git Bash form of a user temp dir for ANY user (/c/Users/<name>/AppData/Local/Temp), as the
// tests and the agents' scratchpads use it, plus %SystemRoot%\Temp.
const WIN_TEMP = [/^[a-z]:\/users\/[^/]+\/appdata\/local\/temp\/./i, /^[a-z]:\/windows\/temp\/./i];

// Strictly UNDER a temp directory (the temp directory itself does not count: `rm -rf /tmp`
// must still be refused). `abs` must already be normalised (dot segments resolved).
export function isUnderTemp(abs) {
  const n = fold(slashes(abs));
  if (TEMP_ROOTS.some((r) => n.startsWith(`${r}/`) && n.length > r.length + 1)) return true;
  return WIN_TEMP.some((re) => re.test(n));
}

// ---------------------------------------------------------------- Windows name tricks

// Walks up to the nearest existing ancestor, asks the OS for its real name, re-appends the rest.
// Returns null when the path cannot be resolved or the non-existing rest still has a ~N segment.
export function resolveShortNames(abs) {
  let head = abs;
  const tail = [];
  for (;;) {
    try {
      const real = fs.realpathSync.native(head);
      if (tail.some((seg) => /~\d/.test(seg))) return null;
      return path.join(real, ...tail.reverse());
    } catch (e) {
      if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') return null;
      const parent = path.dirname(head);
      if (parent === head) return null;
      tail.push(path.basename(head));
      head = parent;
    }
  }
}

export { realpathOr };
