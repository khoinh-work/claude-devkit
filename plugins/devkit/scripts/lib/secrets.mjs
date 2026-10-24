// One definition of "secret file" and "protected write target", used by guard-write (Edit/Write
// tools) and guard-bash (redirects, tee, cp, sed -i ...). Two definitions would drift apart.
import path from 'node:path';
import { toRelLoose, matchGlob } from './config.mjs';
import { WIN, fold, segmentsOf, resolveTarget, resolveShortNames } from './paths.mjs';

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
};
const SECRET_INSTEAD = {
  'secret-file': 'edit the matching .env.example and tell the user to apply the change to the real file themselves',
  'key-file': 'never write key material; ask the user to provision it',
};

// Reading a secret into the conversation is as irreversible as leaking it.
export function checkSecretRead(p) {
  const k = secretKind(p);
  if (!k) return null;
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
export function checkWriteTarget(rawTarget, { cwd, protectedPaths = [], literal = false }) {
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
  if (secret) return { rule: secret.rule, why: SECRET_WHY[secret.rule](secret.name), instead: SECRET_INSTEAD[secret.rule] };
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
