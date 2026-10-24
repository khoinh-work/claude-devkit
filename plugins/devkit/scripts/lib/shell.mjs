// Shell command-line parsing for guard-bash. Not a full shell: it splits a command line into
// segments of words and redirects, keeps quoted text as data, and surfaces the places where a
// command line can hide ANOTHER command line ($( ), backticks, heredoc fed to a shell, here-string).
const MAX_NEST = 40;

export class TooDeep extends Error {}

// Heredoc delimiter after "<<": returns { delim, next } or null.
function heredocDelim(s, i) {
  let j = i + 2;
  if (s[j] === '-') j++;
  while (s[j] === ' ' || s[j] === '\t') j++;
  const m = /^(?:'([^'\n]*)'|"([^"\n]*)"|\\?([^\s;&|<>()]+))/.exec(s.slice(j));
  return m ? { delim: m[1] ?? m[2] ?? m[3], next: j + m[0].length } : null;
}

// Heredoc body starting at s[i]: { body, end } where end is just after the delimiter line.
function readBody(s, i, delim) {
  const start = i;
  let bodyEnd = i;
  while (i < s.length) {
    let e = s.indexOf('\n', i);
    if (e < 0) e = s.length;
    const line = s.slice(i, e).replace(/\r$/, '');
    const lineStart = i;
    i = Math.min(e + 1, s.length);
    if (line.trim() === delim) {
      bodyEnd = lineStart;
      return { body: s.slice(start, bodyEnd), end: i };
    }
  }
  return { body: s.slice(start), end: s.length };
}

// Backtick substitution (bash): s[i] === '`'. inner is the command text between the backticks.
function readBacktick(s, i) {
  let j = i + 1;
  while (j < s.length && s[j] !== '`') j += s[j] === '\\' ? 2 : 1;
  const end = Math.min(j, s.length);
  return { inner: s.slice(i + 1, end), next: Math.min(j + 1, s.length) };
}

// s[i] === '(' of a "$(": { end, closed } where end is the index after the matching ")".
function skipSubst(s, i, esc, nest) {
  if (nest > MAX_NEST) throw new TooDeep();
  let depth = 0;
  const pending = [];
  while (i < s.length) {
    const c = s[i];
    if (c === "'") {
      const e = s.indexOf("'", i + 1);
      i = e < 0 ? s.length : e + 1;
    } else if (c === '"') {
      i = readDq(s, i, esc, [], nest + 1).next;
    } else if (c === esc) {
      i += 2;
    } else if (c === '<' && s[i + 1] === '<' && s[i + 2] !== '<') {
      const h = heredocDelim(s, i);
      if (h) pending.push(h.delim);
      i = h ? h.next : i + 2;
    } else if (c === '\n' && pending.length) {
      i++;
      while (pending.length) i = readBody(s, i, pending.shift()).end;
    } else {
      if (c === '(') depth++;
      else if (c === ')' && --depth === 0) return { end: i + 1, closed: true };
      i++;
    }
  }
  return { end: s.length, closed: false };
}

// Double-quoted string starting at s[i]. Text is data, but "$( ... )" and `...` inside it are
// COMMANDS: their source goes to `subs` for recursive analysis, and the text keeps a "$()" marker.
function readDq(s, i, esc, subs, nest) {
  if (nest > MAX_NEST) throw new TooDeep();
  let j = i + 1;
  let text = '';
  while (j < s.length && s[j] !== '"') {
    const d = s[j];
    if (d === esc && j + 1 < s.length && '"\\$`'.includes(s[j + 1])) {
      text += s[j + 1];
      j += 2;
    } else if (d === '$' && s[j + 1] === '(') {
      const k = skipSubst(s, j + 1, esc, nest + 1);
      subs.push(s.slice(j + 2, k.closed ? k.end - 1 : k.end));
      text += '$()';
      j = k.end;
    } else if (d === '`' && esc === '\\') {
      const b = readBacktick(s, j);
      subs.push(b.inner);
      text += '$()';
      j = b.next;
    } else {
      text += d;
      j++;
    }
  }
  return { text, next: j + 1 };
}

const newSeg = (sep) => ({ sep, words: [], redirects: [], subs: [], heredocs: [] });

// Splits a command line into segments { sep, words, redirects, subs, heredocs }. `sep` is the
// operator that precedes the segment ('|', '&&', ';', ...). Quote characters are removed from
// words. `subs` = sources of command substitutions found in the segment; `heredocs` = bodies of
// heredocs attached to it (data, unless the segment feeds them to a shell).
export function parse(cmd, isPS) {
  const esc = isPS ? '`' : '\\';
  const segs = [];
  let seg = newSeg('');
  let word = null;
  let redir = null;
  const heredocs = [];
  const add = (s) => {
    word = (word ?? '') + s;
  };
  const pushWord = () => {
    if (word === null) return;
    if (redir) {
      redir.target = word;
      seg.redirects.push(redir);
      redir = null;
    } else {
      seg.words.push(word);
    }
    word = null;
  };
  const endSeg = (sep) => {
    pushWord();
    if (redir) {
      seg.redirects.push(redir);
      redir = null;
    }
    if (seg.words.length || seg.redirects.length) segs.push(seg);
    seg = newSeg(sep);
  };
  const n = cmd.length;
  let i = 0;
  while (i < n) {
    const c = cmd[i];
    if (c === "'") {
      let j = i + 1;
      let buf = '';
      while (j < n) {
        if (cmd[j] === "'") {
          if (cmd[j + 1] === "'") {
            buf += "'";
            j += 2;
            continue;
          }
          break;
        }
        buf += cmd[j++];
      }
      add(buf);
      i = j + 1;
    } else if (c === '"') {
      const q = readDq(cmd, i, esc, seg.subs, 0);
      add(q.text);
      i = q.next;
    } else if (c === '$' && cmd[i + 1] === '(') {
      const k = skipSubst(cmd, i + 1, esc, 0);
      seg.subs.push(cmd.slice(i + 2, k.closed ? k.end - 1 : k.end));
      add('$()');
      i = k.end;
    } else if (c === '`' && !isPS) {
      const b = readBacktick(cmd, i);
      seg.subs.push(b.inner);
      add('$()');
      i = b.next;
    } else if (c === esc && i + 1 < n) {
      const d = cmd[i + 1];
      if (d === '\n') {
        i += 2;
      } else if (isPS || ' \t"\'\\;&|<>()#$`'.includes(d)) {
        add(d);
        i += 2;
      } else {
        add(c); // keep backslashes of Windows paths (C:\proj\x)
        i++;
      }
    } else if (c === '#' && word === null) {
      while (i < n && cmd[i] !== '\n') i++;
    } else if (c === ' ' || c === '\t' || c === '\r') {
      pushWord();
      i++;
    } else if (c === '\n') {
      endSeg('\n');
      i++;
      while (heredocs.length) {
        const h = heredocs.shift();
        const b = readBody(cmd, i, h.delim);
        h.seg.heredocs.push(b.body);
        i = b.end;
      }
    } else if (c === ';') {
      endSeg(';');
      i++;
    } else if (c === '|') {
      if (cmd[i + 1] === '|') {
        endSeg('||');
        i += 2;
      } else {
        endSeg('|');
        i += cmd[i + 1] === '&' ? 2 : 1;
      }
    } else if (c === '&') {
      if (cmd[i + 1] === '&') {
        endSeg('&&');
        i += 2;
      } else if (cmd[i + 1] === '>') {
        pushWord(); // "&>file": the '>' branch handles the rest
        i++;
      } else {
        endSeg('&');
        i++;
      }
    } else if (c === '(' || c === ')') {
      endSeg(c);
      i++;
    } else if ((c === '{' || c === '}') && word === null && (i + 1 >= n || /[\s;)&|]/.test(cmd[i + 1]))) {
      endSeg(c);
      i++;
    } else if ((c === '<' || c === '>') && seg.words.includes('[[') && !seg.words.includes(']]')) {
      add(c); // comparison inside [[ ... ]], not a redirect
      i++;
    } else if (c === '<') {
      if (cmd.startsWith('<<<', i)) {
        pushWord();
        redir = { op: '<<<', target: '' }; // here-string: the next word is a script when fed to a shell
        i += 3;
      } else if (cmd[i + 1] === '<' && heredocDelim(cmd, i)) {
        const h = heredocDelim(cmd, i);
        heredocs.push({ delim: h.delim, seg });
        i = h.next;
      } else {
        pushWord();
        redir = { op: '<', target: '' };
        i++;
      }
    } else if (c === '>') {
      if (word !== null && /^\d+$/.test(word)) word = null; // fd prefix of "2>"
      else pushWord();
      let op = '>';
      i++;
      if (cmd[i] === '>') {
        op = '>>';
        i++;
      } else if (cmd[i] === '&') {
        op = '>&';
        i++;
      } else if (cmd[i] === '|') {
        i++;
      }
      redir = { op, target: '' };
    } else if (c === '@' && (cmd[i + 1] === "'" || cmd[i + 1] === '"') && /^@(['"])[ \t]*\r?\n/.test(cmd.slice(i))) {
      // PowerShell here-string: body is data
      const q = cmd[i + 1];
      const start = cmd.indexOf('\n', i);
      const end = cmd.indexOf(`\n${q}@`, start);
      add('<here-string>');
      i = end < 0 ? n : end + 3;
    } else {
      add(c);
      i++;
    }
  }
  endSeg('');
  return segs;
}

// ---------------------------------------------------------------- command words

const ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*=/;
const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!']);

// Wrappers that run the next command word. `arg` = options that consume the following token,
// `pos` = positional tokens before the command (timeout DURATION).
const WRAPPERS = {
  sudo: { arg: ['-u', '-g', '-h', '-p', '-C', '-D', '-r', '-t', '-U', '-R', '-T'], pos: 0 },
  env: { arg: ['-u', '-C', '-S'], pos: 0 },
  command: { arg: [], pos: 0 },
  time: { arg: [], pos: 0 },
  nohup: { arg: [], pos: 0 },
  exec: { arg: ['-a'], pos: 0 },
  builtin: { arg: [], pos: 0 },
  call: { arg: [], pos: 0 },
  nice: { arg: ['-n'], pos: 0 },
  timeout: { arg: ['-s', '-k'], pos: 1 },
  stdbuf: { arg: ['-i', '-o', '-e'], pos: 0 },
  xargs: { arg: ['-n', '-I', '-P', '-d', '-L', '-E', '-s', '-a'], pos: 0 },
};

// Windows tools whose /X flags arrive as //X from Git Bash (MSYS keeps "//" so that it is not
// converted into a path).
const WIN_TOOLS = new Set(['taskkill', 'cmd', 'rd', 'rmdir', 'del', 'erase', 'wmic']);

export const norm = (w) => w.split(/[\\/]/).pop().toLowerCase().replace(/\.(exe|cmd|bat|ps1|com)$/, '');

// Command name + args of a segment, skipping VAR=x prefixes and wrappers like sudo/env/timeout.
// Returns { name, args } or null.
export function commandOf(words) {
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    if (ASSIGN.test(w) || KEYWORDS.has(w)) {
      i++;
      continue;
    }
    const wname = norm(w);
    const spec = Object.hasOwn(WRAPPERS, wname) ? WRAPPERS[wname] : null;
    if (!spec) break;
    i++;
    const optStart = i;
    while (i < words.length) {
      const a = words[i];
      if (a === '--') {
        i++;
        break;
      }
      if (!a.startsWith('-') || a === '-') break;
      i += spec.arg.includes(a) ? 2 : 1;
    }
    // `command -v git` only looks the command up
    if (wname === 'command' && words.slice(optStart, i).some((a) => a === '-v' || a === '-V')) return null;
    for (let k = 0; k < spec.pos && i < words.length; k++) i++;
  }
  if (i >= words.length) return null;
  const name = norm(words[i]);
  let args = words.slice(i + 1);
  if (WIN_TOOLS.has(name)) args = args.map((a) => (/^\/\/[A-Za-z?][A-Za-z0-9?]*$/.test(a) ? a.slice(1) : a));
  return { name, args };
}

// git global options (-C path, -c k=v, ...) come before the subcommand.
export function gitSub(args) {
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (['-C', '-c', '--git-dir', '--work-tree', '--namespace'].includes(a)) i++;
    else if (!a.startsWith('-')) return { sub: a, rest: args.slice(i + 1) };
  }
  return null;
}
