// One definition of "secret file" and "protected write target", used by guard-write (Edit/Write
// tools) and guard-bash (redirects, tee, cp, sed -i ...). Two definitions would drift apart.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { toRelLoose, matchGlob, MAX_LIST } from './config.mjs';
import { WIN, fold, segmentsOf, resolveTarget, resolveShortNames, realpathOr, toNativePath } from './paths.mjs';

// ---------------------------------------------------------------- user allowlist for secret files

// Exact .env-like files the USER allows agents to write with Edit/Write. It lives in the user's
// home, outside every repository. Edit/Write to it is always refused (rule secret-allowlist);
// guard-bash refuses the direct shell writes it can parse, but like every shell check here that
// is best effort (node -e, archives, globbed names ... are not parsed). Key files are never allowed.
export const ALLOW_FILE_NAME = 'devkit-secret-allow.json';
export const allowFilePath = () => path.join(os.homedir(), '.claude', ALLOW_FILE_NAME);

// Returns the allowed files as folded absolute paths, exactly as the user wrote them (links are NOT
// followed here: a link the agent creates later must not change which file is allowed). Problems
// are reported through `warnFn` and the broken part is ignored (fail closed).
export function loadSecretAllow(warnFn = () => {}) {
  const file = allowFilePath();
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') warnFn(`cannot read ${file}: ${e.message}; no secret file is allowed`);
    return [];
  }
  let data;
  try {
    data = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    warnFn(`${file} is not valid JSON; no secret file is allowed`);
    return [];
  }
  const list = data && typeof data === 'object' && Array.isArray(data.allow) ? data.allow : null;
  if (!list) {
    warnFn(`${file} must look like {"allow": ["<absolute path>"]}; no secret file is allowed`);
    return [];
  }
  const out = [];
  for (const entry of list.slice(0, MAX_LIST)) {
    const native = typeof entry === 'string' ? toNativePath(entry) : ''; // accepts Git Bash /c/... too
    if (!native || !path.isAbsolute(native)) {
      warnFn(`${file}: entry ${JSON.stringify(entry)} is not an absolute path; ignored`);
      continue;
    }
    out.push(fold(path.resolve(native)));
  }
  return out;
}

// Real path of `abs`; for a file that does not exist yet, the real parent plus the name.
function realTarget(abs) {
  const real = realpathOr(abs, null);
  if (real) return real;
  return path.join(realpathOr(path.dirname(abs), path.dirname(abs)), path.basename(abs));
}

// True only when the written path and its real path (links followed) are BOTH exactly a listed
// entry. Any symlink/junction on the way, or a file with extra hard links (it could be a key file
// under another name), is refused.
function isAllowedSecret(abs, secretAllow) {
  const allowed = typeof secretAllow === 'function' ? secretAllow() : secretAllow;
  if (!allowed.length) return false;
  const wanted = fold(path.resolve(abs));
  if (!allowed.includes(wanted) || fold(realTarget(abs)) !== wanted) return false;
  try {
    if (fs.lstatSync(abs).nlink > 1) return false;
  } catch (e) {
    if (e.code !== 'ENOENT') return false;
  }
  return true;
}

const TEMPLATE = /\.(example|sample|template|dist)$/; // documented placeholders, safe to edit
const ENV_LIKE = /^\.env(\..+)?$|\.env$/; // .env, .env.local, prod.env
const SECRET_NAMES = new Set(['.envrc', '.npmrc', '.pypirc', '.netrc', '_netrc', 'credentials.json']);
const KEY_EXT = /\.(pem|key|p12|pfx|jks|keystore)$/;
const FIXTURE_KEY_EXT = /\.(pem|key)$/; // test certificates; p12/jks/keystore are never test data
const FIXTURE_DIRS = new Set(['fixtures', '__fixtures__', 'testdata', 'test-data']);
const SSH_KEY = /^id_(rsa|ed25519|ecdsa)/;

// Windows ignores trailing dots/spaces in a name and lets ".env::$DATA" reach ".env".
const cleanName = (n) => (WIN ? n.replace(/:.*$/, '').replace(/[. ]+$/, '') : n);

// { rule, name } when `p` names a secret, else null. Pure string logic: the file need not exist.
export function secretKind(p) {
  const segs = segmentsOf(p);
  if (!segs.length) return null;
  const raw = segs[segs.length - 1];
  const name = cleanName(raw).toLowerCase();
  if (!name) return null;
  if (name === ALLOW_FILE_NAME) return { rule: 'secret-allowlist', name: raw };
  if (ENV_LIKE.test(name) && !TEMPLATE.test(name)) return { rule: 'secret-file', name: raw };
  if (SECRET_NAMES.has(name)) return { rule: 'secret-file', name: raw };
  if (KEY_EXT.test(name)) {
    const inFixtures = segs.slice(0, -1).some((s) => FIXTURE_DIRS.has(s.toLowerCase()));
    if (!(inFixtures && FIXTURE_KEY_EXT.test(name))) return { rule: 'key-file', name: raw };
  }
  if (SSH_KEY.test(name) && !name.endsWith('.pub')) return { rule: 'key-file', name: raw };
  return null;
}

const SECRET_WHY = {
  'secret-file': (n) => `${n} holds real credentials`,
  'key-file': (n) => `${n} is a private key or certificate`,
  'secret-allowlist': (n) => `${n} decides which secret files agents may write; only the user edits it`,
};
const SECRET_INSTEAD = {
  'secret-file': `edit the matching .env.example and tell the user to apply the change to the real file themselves, or ask the user to list this exact file in ~/.claude/${ALLOW_FILE_NAME} (then use Edit/Write)`,
  'key-file': 'never write key material; ask the user to provision it',
  'secret-allowlist': 'tell the user which absolute path to add and let them edit the file by hand',
};

// Reading a secret into the conversation is as irreversible as leaking it.
export function checkSecretRead(p) {
  const k = secretKind(p);
  if (!k || k.rule === 'secret-allowlist') return null; // the allowlist holds paths, not secrets
  return {
    rule: 'secret-read',
    why: `reading ${k.name} would put secret values into the conversation`,
    instead: 'read the .env.example template, or ask the user which variable you need and have them tell you the non-secret part',
  };
}

// Why writing to `rawTarget` is refused, or null.  Order: secret, key, Windows name tricks,
// .git internals, protectedPaths.  `literal` = the path came from a tool field (Write/Edit),
// not from shell text, so "$" and "%" are ordinary characters.
// `protectedPaths` = [{ glob, root }] from every config layer.
// `secretAllow` = loadSecretAllow() result, or a function returning it (called only for a secret
// target); only guard-write passes it, so shell writes to secrets stay blocked.
export function checkWriteTarget(rawTarget, { cwd, protectedPaths = [], literal = false, secretAllow = [] }) {
  const r = resolveTarget(rawTarget, cwd, { literal });
  if (r.unknown) {
    // The directory goes through a variable or $( ) we cannot expand, but the file NAME is
    // usually literal ("$OUT/.env"): names and .git segments can still be judged.
    const secret = secretKind(rawTarget);
    if (secret) return { rule: secret.rule, why: SECRET_WHY[secret.rule](secret.name), instead: SECRET_INSTEAD[secret.rule] };
    return segmentsOf(rawTarget).some((s) => fold(s) === '.git')
      ? { rule: 'git-internals', why: 'files inside .git/ are repository internals', instead: 'use git commands (and only when the user asked for them)' }
      : null;
  }
  let abs = r.abs;

  if (WIN) {
    // C:\proj\.env::$DATA and x.key:stream reach the file through an NTFS alternate data stream.
    const afterDrive = abs.replace(/^[\\/]{2}[?.][\\/]/, '').replace(/^[A-Za-z]:/, '');
    if (afterDrive.includes(':')) {
      return {
        rule: 'windows-stream-path',
        why: 'a ":" after the drive letter is an NTFS alternate data stream and can reach a protected file under another name',
        instead: 'use the plain file name without ":stream"',
      };
    }
    // 8.3 short names (SECRET~1.ENV) hide the real name from every check below.
    if (/~\d/.test(abs.slice(path.parse(abs).root.length))) {
      const real = resolveShortNames(abs);
      if (!real) {
        return {
          rule: 'short-name-path',
          why: 'an 8.3 short name (~1) cannot be resolved to the real file name, so it cannot be checked',
          instead: 'use the full file name',
        };
      }
      abs = real;
    }
  }

  const segs = segmentsOf(abs).map((s) => (WIN ? s.replace(/[. ]+$/, '') || s : s));
  const secret = secretKind(segs.join('/'));
  if (secret && !(secret.rule === 'secret-file' && isAllowedSecret(abs, secretAllow))) {
    return { rule: secret.rule, why: SECRET_WHY[secret.rule](secret.name), instead: SECRET_INSTEAD[secret.rule] };
  }
  if (segs.some((s) => fold(s) === '.git')) {
    return { rule: 'git-internals', why: 'files inside .git/ are repository internals', instead: 'use git commands (and only when the user asked for them)' };
  }
  for (const { glob, root } of protectedPaths) {
    const rel = toRelLoose(root, abs);
    if (rel !== null && matchGlob(glob, rel)) {
      return {
        rule: `protected-path ${glob}`,
        why: `${rel} is listed in protectedPaths of .claude/devkit.json`,
        instead: 'ask the user to change it, or edit the generator/source that produces it',
      };
    }
  }
  return null;
}
