// Docs rot silently: a rule renamed in the linter while floor.md still cites the old id, a skill
// pointing at a reference that was never written. These tests make that fail loudly.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const PLUGIN = path.join(root, 'plugins/designkit');
const DESIGN = path.join(PLUGIN, 'skills/design');
const { RULES } = await import(new URL(`file:///${path.join(DESIGN, 'scripts/designlint.mjs').replace(/\\/g, '/')}`));
const read = (...p) => fs.readFileSync(path.join(PLUGIN, ...p), 'utf8');

function frontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  assert.ok(m, 'missing front matter');
  const out = {};
  let key = null;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (kv) { key = kv[1]; out[key] = kv[2].replace(/^>-?\s*$/, ''); } else if (key) out[key] += ' ' + line.trim();
  }
  return out;
}

const skills = ['design', 'design-audit', 'design-md', 'motion'];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

test('plugin manifest and marketplace entry are valid and agree', () => {
  const pj = JSON.parse(read('.claude-plugin/plugin.json'));
  assert.equal(pj.name, 'designkit');
  const mk = JSON.parse(fs.readFileSync(path.join(root, '.claude-plugin/marketplace.json'), 'utf8'));
  const entry = mk.plugins.find((p) => p.name === 'designkit');
  assert.ok(entry, 'designkit missing from marketplace.json');
  assert.equal(entry.source, './plugins/designkit');
  assert.ok(fs.existsSync(path.join(root, entry.source, '.claude-plugin/plugin.json')));
});

for (const s of skills) {
  test(`skill ${s}: front matter name matches its folder; description is specific`, () => {
    const fm = frontmatter(read('skills', s, 'SKILL.md'));
    assert.equal(fm.name, s);
    assert.ok(fm.description.length > 120 && fm.description.length < 1100, `description length ${fm.description.length}`);
    assert.match(fm.description, /Use when/i, 'description must say when to use it (triggering depends on it)');
  });
}

test('agent design-reviewer: read-only tools, no Agent tool, and is listed in devkit read-only guard', () => {
  const fm = frontmatter(read('agents/design-reviewer.md'));
  assert.equal(fm.name, 'design-reviewer');
  assert.ok(!/\b(Edit|Write)\b/.test(fm.tools), 'tools must not include Edit/Write');
  assert.match(fm.disallowedTools, /Edit/);
  const guard = fs.readFileSync(path.join(root, 'plugins/devkit/scripts/guard-bash.mjs'), 'utf8');
  assert.match(guard, /READONLY_AGENTS = new Set\([^)]*'design-reviewer'/);
});

test('every references/*.md file cited by any skill, agent or reference exists', () => {
  const docs = [...walk(path.join(PLUGIN, 'skills')), ...walk(path.join(PLUGIN, 'agents'))].filter((f) => f.endsWith('.md'));
  const missing = [];
  for (const f of docs) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/(?:references|templates|scripts)\/([\w.-]+\.(?:md|mjs|css|html))/g)) {
      const dir = m[0].split('/')[0];
      if (!fs.existsSync(path.join(DESIGN, dir, m[1]))) missing.push(`${path.relative(PLUGIN, f)} → ${m[0]}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('every lint rule id cited in the last column of floor.md tables exists in designlint RULES', () => {
  const floor = read('skills/design/references/floor.md');
  const cited = new Set();
  for (const line of floor.split('\n')) {
    if (!line.startsWith('|') || /^\|[-\s|]+\|$/.test(line)) continue;
    const cells = line.split('|').slice(1, -1);
    const last = cells[cells.length - 1];
    if (!/lint|^\s*`/.test(last)) continue;
    for (const m of last.matchAll(/`([a-z][a-z0-9-]+)`/g)) cited.add(m[1]);
  }
  assert.ok(cited.size >= 20, `expected many cited rule ids, found ${cited.size}`);
  const unknown = [...cited].filter((id) => !RULES[id]);
  assert.deepEqual(unknown, [], `floor.md cites rule ids that do not exist: ${unknown.join(', ')}`);
});

test('every FAIL-severity lint rule is documented in floor.md (no silent gate)', () => {
  const floor = read('skills/design/references/floor.md');
  const undocumented = Object.entries(RULES).filter(([id, [sev]]) => sev === 'FAIL' && !floor.includes('`' + id + '`')).map(([id]) => id);
  assert.deepEqual(undocumented, []);
});

test('every WARN/INFO lint rule is documented somewhere in the references', () => {
  const all = walk(path.join(DESIGN, 'references')).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const undocumented = Object.keys(RULES).filter((id) => !all.includes('`' + id + '`'));
  assert.deepEqual(undocumented, []);
});

test('nothing in the kit carries a real customer or competitor-brand identity', () => {
  const banned = /\b(VTV|EDUFIT|Delta Group|MobiFone|MBF|VSDC|Tôn Đông Á|DataLens)\b/i;
  const hits = [];
  for (const f of walk(PLUGIN).filter((p) => /\.(md|html|css|mjs|json)$/.test(p) && !p.includes(`${path.sep}docs${path.sep}`))) {
    const text = fs.readFileSync(f, 'utf8');
    const m = text.match(banned);
    if (m) hits.push(`${path.relative(PLUGIN, f)}: ${m[0]}`);
  }
  assert.deepEqual(hits, [], 'customer isolation: the shared kit must not name customers (docs/ may cite sources)');
});
