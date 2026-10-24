#!/usr/bin/env node
// devkit audit: usage counts, instruction sizes, permission hygiene, hook self-test.
// Read-only. Usage: node audit.mjs --project <root> [--days N]
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const project = resolve(opt('project', process.cwd()));
const daysRaw = Number(opt('days', '21'));
const days = Number.isFinite(daysRaw) && daysRaw > 0 ? Math.min(daysRaw, 365) : 21;
const since = Date.now() - days * 86400_000;
const claudeHome = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const out = [];
const say = (s = '') => out.push(s);

// ---------- 1. Usage ----------
function walkJsonl(dir, acc = []) {
  let entries = [];
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return acc; }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walkJsonl(p, acc);
    else if (e.name.endsWith('.jsonl')) acc.push(p);
  }
  return acc;
}

function countUsage(dirs) {
  const counts = new Map();
  const bump = (k) => counts.set(k, (counts.get(k) || 0) + 1);
  for (const dir of dirs) {
    for (const file of walkJsonl(dir)) {
      try { if (statSync(file).mtimeMs < since) continue; } catch { continue; }
      let text = '';
      try { text = readFileSync(file, 'utf8'); } catch { continue; }
      for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        let rec;
        try { rec = JSON.parse(line); } catch { continue; }
        const ts = Date.parse(rec.timestamp || '');
        if (ts && ts < since) continue;
        const content = rec?.message?.content;
        if (rec.type === 'assistant' && Array.isArray(content)) {
          for (const c of content) {
            if (c?.type !== 'tool_use') continue;
            const inp = c.input || {};
            if ((c.name === 'Agent' || c.name === 'Task') && inp.subagent_type) bump(`agent  ${inp.subagent_type}`);
            else if (c.name === 'Skill' && inp.skill) bump(`skill  ${inp.skill}`);
            else if (c.name === 'Workflow') bump(`flow   ${inp.name || inp.workflow || inp.script_name || '(inline script)'}`);
          }
        } else if (rec.type === 'user') {
          const s = typeof content === 'string' ? content
            : Array.isArray(content) ? content.map((c) => (typeof c?.text === 'string' ? c.text : '')).join('\n') : '';
          for (const m of s.matchAll(/<command-name>\/?([^<\s]+)<\/command-name>/g)) bump(`typed  /${m[1]}`);
        }
      }
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

const projectsDir = join(claudeHome, 'projects');
let allDirs = [];
try { allDirs = readdirSync(projectsDir).map((d) => join(projectsDir, d)); } catch { /* none */ }
const slug = project.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
const thisDirs = allDirs.filter((d) => d.split(/[\\/]/).pop().toLowerCase() === slug);

say(`# 1. Usage, last ${days} days`);
say(`Transcripts: ${projectsDir}  (this project: ${thisDirs.length ? thisDirs.map((d) => d.split(/[\\/]/).pop()).join(', ') : 'none found'})`);
const allRowsList = countUsage(allDirs);
const thisRowsList = thisDirs.length ? countUsage(thisDirs) : [];
for (const [label, rows] of [['This project', thisRowsList], ['All projects', allRowsList]]) {
  say(`\n## ${label}`);
  if (!rows.length) say('(no agent/skill/workflow calls found)');
  for (const [k, n] of rows.slice(0, 40)) say(`${String(n).padStart(5)}  ${k}`);
}
// devkit components with zero calls anywhere
const known = [];
try { for (const f of readdirSync(join(pluginRoot, 'agents'))) if (f.endsWith('.md')) known.push(`agent  devkit:${f.slice(0, -3)}`); } catch {}
try { for (const d of readdirSync(join(pluginRoot, 'skills'))) known.push(`skill  devkit:${d}`); } catch {}
say(`\n## devkit components with 0 calls in ${days} days`);
if (!allDirs.length || !allRowsList.length) {
  say('(usage unknown: no transcripts found — this does NOT mean nothing is used)');
} else {
  const allRows = new Map(allRowsList);
  const unused = known.filter((k) => !allRows.get(k) && !allRows.get(k.replace('devkit:', '')) &&
    !allRows.get(`typed  /${k.split(/\s+/)[1]}`));
  say(unused.length ? unused.map((u) => `- ${u}`).join('\n') : '(none)');
}

// ---------- 2. Instruction size ----------
say('\n# 2. Instruction file sizes (lines)');
const instr = [join(project, 'CLAUDE.md'), join(project, '.claude', 'CLAUDE.md'), join(project, 'AGENTS.md'),
  join(project, 'CLAUDE.local.md'), join(claudeHome, 'CLAUDE.md')];
try { for (const f of readdirSync(join(project, '.claude', 'rules'))) if (f.endsWith('.md')) instr.push(join(project, '.claude', 'rules', f)); } catch {}
for (const f of instr) {
  let n;
  try { if (!statSync(f).isFile()) continue; n = readFileSync(f, 'utf8').split('\n').length; } catch { continue; }
  say(`${String(n).padStart(5)}  ${f}${n > 150 ? '   <-- over 150 lines' : ''}`);
}

// ---------- 3. Permissions ----------
say('\n# 3. Permission allow-lists');
// Never print a flagged rule's text: masking can miss a secret format. Print only its index,
// tool, first command word, length and the reasons it was flagged.
const secretRes = [
  /(password|passwd|pwd|pass|secret|token|api[_-]?key|access[_-]?key)[A-Za-z0-9_]*\s*[=:]\s*\S+/i,
  /--?(password|passwd|pass|token|secret|api-?key|with-token)\b/i, /\s-p\S{3,}/, /\s-u\s+\S+:\S+/,
  /-Value\s+['"][^'"]+['"]/i, /\b(Bearer|Basic)\s+[A-Za-z0-9+/._=-]{8,}/i, /\bsk-[A-Za-z0-9_-]{10,}/,
  /\bgh[pousr]_[A-Za-z0-9]{10,}/, /\bglpat-[A-Za-z0-9_-]{10,}/, /\bAKIA[0-9A-Z]{12,}/, /\beyJ[A-Za-z0-9_-]{10,}\./,
  /:\/\/[^/\s:@]+:[^@\s]+@/, /\$env:[A-Za-z0-9_]*(PW|PASS|SECRET|TOKEN|KEY)[A-Za-z0-9_]*\s*=/i,
];
const describeRule = (rule) => {
  const m = /^([A-Za-z]+)\((.*)\)$/s.exec(rule);
  const tool = m ? m[1] : rule.split('(')[0];
  // Skip leading VAR=value assignments; show the next word only if it looks like a bare command
  // name (no quotes, no '=', no '$'). Anything else could be a secret, so print '?'.
  const words = m ? m[2].trim().split(/\s+/) : [];
  let i = 0;
  while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i])) i++;
  const cand = words[i] || '';
  const first = /^[A-Za-z][A-Za-z0-9._-]{0,19}$/.test(cand) ? cand : '?';
  return `${tool}(${first}${first ? ' …' : ''})`;
};
for (const f of [join(project, '.claude', 'settings.json'), join(project, '.claude', 'settings.local.json'), join(claudeHome, 'settings.json')]) {
  if (!existsSync(f)) continue;
  let j;
  try { j = JSON.parse(readFileSync(f, 'utf8')); } catch { say(`${f}: INVALID JSON`); continue; }
  const allow = Array.isArray(j?.permissions?.allow) ? j.permissions.allow.filter((r) => typeof r === 'string') : [];
  const flagged = [];
  let secrets = 0;
  allow.forEach((rule, i) => {
    const reasons = [];
    if (secretRes.some((re) => re.test(rule))) { reasons.push('SECRET-SHAPED'); secrets++; }
    if (rule.length > 150) reasons.push('long one-off');
    if (/scratchpad|\\Temp\\|\/tmp\/|AppData/i.test(rule)) reasons.push('temp path');
    if (reasons.length) flagged.push(`  #${i + 1} ${describeRule(rule)}  ${rule.length} chars  [${reasons.join(', ')}]`);
  });
  say(`${f}: ${allow.length} allow rules, ${flagged.length} flagged${secrets ? `, ${secrets} SECRET-SHAPED (rotate those secrets after removing the rules)` : ''}`);
  for (const l of flagged) say(l);
}

// ---------- 4. Hook self-test ----------
say('\n# 4. Hook self-test');
const cases = [
  ['guard-bash.mjs', { tool_name: 'Bash', tool_input: { command: 'git push --force origin main' } }, 2],
  ['guard-bash.mjs', { tool_name: 'Bash', tool_input: { command: 'git status' } }, 0],
  ['guard-write.mjs', { tool_name: 'Write', tool_input: { file_path: join(project, '.env') } }, 2],
  ['guard-write.mjs', { tool_name: 'Write', tool_input: { file_path: join(project, 'README.md') } }, 0],
];
for (const [script, input, expect] of cases) {
  const p = join(pluginRoot, 'scripts', script);
  if (!existsSync(p)) { say(`MISSING  ${script}`); continue; }
  const r = spawnSync(process.execPath, [p], {
    input: JSON.stringify({ hook_event_name: 'PreToolUse', cwd: project, session_id: 'audit', ...input }),
    encoding: 'utf8', timeout: 10_000, env: { ...process.env, CLAUDE_PROJECT_DIR: project, CLAUDE_PLUGIN_ROOT: pluginRoot },
  });
  const ok = r.status === expect;
  say(`${ok ? 'ok     ' : 'BROKEN '} ${script}  "${input.tool_input.command || input.tool_input.file_path}"  expected exit ${expect}, got ${r.status}`);
}

// Record the run so the session-status hook can suggest the next audit.
try {
  const stateFile = join(claudeHome, 'devkit-state.json');
  let state = {};
  try { state = JSON.parse(readFileSync(stateFile, 'utf8')) || {}; } catch {}
  const d = new Date();
  state.lastAudit = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  writeFileSync(stateFile, JSON.stringify(state, null, 2));
} catch { /* best effort */ }

console.log(out.join('\n'));
