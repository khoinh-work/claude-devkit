// Every test that launches a real browser lives in THIS file on purpose: tests inside one file run
// sequentially, so at most one headless Chrome/Edge exists at a time even when `npm test` runs all
// files in parallel. (Six concurrent browsers made each launch 5x slower and, under load, stalled.)
// Opt-in: set DESIGNKIT_E2E=1 (or `npm run test:design-e2e`). Launching real browsers adds enough load
// to make timing-sensitive tests elsewhere in the suite flaky, so the default `npm test` stays browser-free.
// Skipped, not failed, on machines without a browser.
import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const DESIGN = path.join(root, 'plugins/designkit/skills/design');
const SCRIPT = path.join(DESIGN, 'scripts/shot.mjs');
const PAGES = path.join(root, 'tests/fixtures/design/pages');
const EXAMPLE = path.join(DESIGN, 'templates/operate-example.html');
const { findBrowser, sweepStaleProfiles } = await import(new URL(`file:///${SCRIPT.replace(/\\/g, '/')}`));
const skip = !process.env.DESIGNKIT_E2E ? 'opt-in: run `npm run test:design-e2e`' : findBrowser() ? false : 'no Chrome/Edge/Chromium on this machine';

const outDirs = [];
after(() => outDirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

// --limit 80 makes shot's own watchdog fire (naming the step) before spawnSync's 100s gives up.
function run(target, widths) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'designkit-shot-test-'));
  outDirs.push(out);
  const url = /^file:|^https?:/.test(target) ? target : path.join(PAGES, target);
  const r = spawnSync(process.execPath, [SCRIPT, url, '--out', out, '--widths', widths, '--limit', '80', '--json'], { encoding: 'utf8', timeout: 100000 });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* reported through stderr below */ }
  return { status: r.status, json, stderr: `${r.stderr || ''}${r.error ? ` [spawn: ${r.error.message}]` : ''}` };
}
const T = { skip, timeout: 110000 };

test('clean page: exit 0, no problems, screenshots written at every width', T, () => {
  const r = run('clean.html', '1440,390');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.json.ok, true);
  for (const res of r.json.results) {
    assert.deepEqual(res.problems, []);
    assert.ok(fs.statSync(res.screenshot).size > 1000, `empty screenshot ${res.screenshot}`);
  }
});

test('broken page: exit 1; overflow only at 390; broken image + console error + warnings found', T, () => {
  const r = run('broken.html', '1440,390');
  assert.equal(r.status, 1, r.stderr);
  const [wide, narrow] = r.json.results;
  assert.ok(!wide.measure.horizontalOverflow);
  assert.ok(narrow.measure.horizontalOverflow && narrow.problems.some((p) => p.includes('cuộn ngang')));
  assert.ok(wide.problems.some((p) => p.includes('ảnh hỏng')));
  assert.ok(wide.problems.some((p) => p.includes('console.error')));
  const w = wide.warnings.join(' | ');
  assert.match(w, /<h1>/);
  assert.match(w, /thiếu <html lang>/);
  assert.match(w, /vòng focus/);
});

test('overflow hidden by html/body overflow-x:clip is still caught (scrollWidth alone is blind to it)', T, () => {
  const r = run('clipped.html', '390');
  assert.equal(r.status, 1, r.stderr);
  const [res] = r.json.results;
  assert.equal(res.measure.scrollWidth, res.measure.clientWidth, 'precondition: scrollWidth really is pinned by clip');
  assert.ok(res.problems.some((p) => p.includes('CẮT âm thầm') && p.includes('div.wide')));
});

test('a wide table inside its own scroll container, and visually-hidden text, are not false alarms', T, () => {
  const r = run('scroll-container.html', '390');
  assert.equal(r.status, 0, r.stderr || JSON.stringify(r.json?.results?.[0]?.problems));
  assert.deepEqual(r.json.results[0].problems, []);
  assert.ok(!r.json.results[0].warnings.some((w) => w.includes('chữ bị cắt')), 'visually-hidden text must not be reported as clipped');
});

test('the watchdog turns a hang into a clear error that names the step (never a silent stall)', T, () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'designkit-shot-test-'));
  outDirs.push(out);
  // 1s is far too short for a browser launch, so the watchdog must fire.
  const r = spawnSync(process.execPath, [SCRIPT, path.join(PAGES, 'clean.html'), '--out', out, '--limit', '1'], { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Quá 1s — đang dở bước: /);
});

for (const state of ['', '?state=loading', '?state=empty', '?state=error', '?state=edge']) {
  test(`Operate example renders cleanly at 1440/768/390 [${state || 'populated'}]`, T, () => {
    const r = run(`file:///${EXAMPLE.replace(/\\/g, '/')}${state}`, '1440,768,390');
    assert.ok(r.json, r.stderr);
    for (const res of r.json.results) {
      assert.deepEqual(res.problems, [], `${res.width}px: ${res.problems.join(' | ')}`);
      assert.deepEqual(res.warnings, [], `${res.width}px: ${res.warnings.join(' | ')}`);
    }
    assert.equal(r.status, 0, r.stderr);
  });
}

test('DESIGNKIT_BROWSER override wins; a path that does not exist is ignored, not trusted', () => {
  const saved = process.env.DESIGNKIT_BROWSER;
  try {
    process.env.DESIGNKIT_BROWSER = process.execPath;
    assert.equal(findBrowser(), process.execPath);
    process.env.DESIGNKIT_BROWSER = path.join(os.tmpdir(), 'no-such-browser.exe');
    assert.notEqual(findBrowser(), process.env.DESIGNKIT_BROWSER);
  } finally {
    if (saved === undefined) delete process.env.DESIGNKIT_BROWSER; else process.env.DESIGNKIT_BROWSER = saved;
  }
});

test('sweepStaleProfiles removes only old designkit-shot-* dirs and leaves recent and foreign ones', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'designkit-sweep-'));
  outDirs.push(base);
  const mk = (name, ageMs) => { const d = path.join(base, name); fs.mkdirSync(d); const t = new Date(Date.now() - ageMs); fs.utimesSync(d, t, t); return d; };
  const old = mk('designkit-shot-OLD', 2 * 3600_000);
  const fresh = mk('designkit-shot-NEW', 60_000);
  const foreign = mk('someone-elses-dir', 2 * 3600_000);
  assert.equal(sweepStaleProfiles(base), 1);
  assert.ok(!fs.existsSync(old) && fs.existsSync(fresh) && fs.existsSync(foreign));
});
