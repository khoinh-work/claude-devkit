#!/usr/bin/env node
// shot — render a page in a real browser at several widths, save screenshots, measure what the
// source cannot tell you. Zero dependencies (Node >= 22 for global WebSocket + an installed
// Chrome/Edge/Chromium; override with DESIGNKIT_BROWSER=<path>).
//   node shot.mjs <url | file.html> [--out dir] [--widths 1440,768,390] [--wait 500] [--limit 90] [--json]
// Exit code 1 when a width has horizontal overflow, a console/page error, or a broken image.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CANDIDATES = {
  win32: [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ],
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'],
};

export function findBrowser() {
  const env = process.env.DESIGNKIT_BROWSER;
  if (env && fs.existsSync(env)) return env;
  return (CANDIDATES[process.platform] || []).find((p) => fs.existsSync(p)) || null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs inside the page. Returns plain JSON.
const MEASURE = `(() => {
  const vw = document.documentElement.clientWidth;
  const sel = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
  // html/body often use overflow-x: clip (a Floor rule), which pins scrollWidth to the viewport and
  // hides real overflow — so measure element boxes. A box that sticks out is fine only when a
  // scroll container that itself fits the viewport sits between it and <body>.
  const contained = (el) => {
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (['auto', 'scroll', 'hidden', 'clip'].includes(ox) && p.getBoundingClientRect().right <= vw + 1) return true;
    }
    return false;
  };
  const overflowers = [];
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 2) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    if ((r.right > vw + 1 || r.left < -1) && !contained(el)) { overflowers.push(sel(el) + ' [' + Math.round(r.left) + '→' + Math.round(r.right) + ']'); if (overflowers.length >= 5) break; }
  }
  const textEls = [...document.body.querySelectorAll('*')].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  const sizes = textEls.map((e) => parseFloat(getComputedStyle(e).fontSize));
  const clipped = textEls.filter((e) => { const s = getComputedStyle(e); return e.clientWidth > 2 && s.overflow !== 'visible' && s.textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 1; }).slice(0, 5).map(sel);
  const families = new Set();
  for (const e of [document.body, ...document.querySelectorAll('h1,h2,button,input,td,th')]) families.add(getComputedStyle(e).fontFamily.split(',')[0].trim().replace(/["']/g, ''));
  const fontStatus = [...families].map((f) => ({ family: f, loaded: ['serif','sans-serif','monospace','system-ui','ui-sans-serif'].includes(f) ? null : document.fonts.check('16px "' + f + '"') }));
  const small = [...document.querySelectorAll('a,button,[role=button],input,select,textarea')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.width < 32 || r.height < 32); }).length;
  return {
    title: document.title,
    h1: document.querySelectorAll('h1').length,
    scrollWidth: document.documentElement.scrollWidth, clientWidth: vw,
    horizontalOverflow: document.documentElement.scrollWidth > vw + 1 || overflowers.length > 0,
    overflowers,
    pageHeight: document.documentElement.scrollHeight,
    brokenImages: [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.getAttribute('src')).slice(0, 5),
    imagesWithoutAlt: [...document.images].filter((i) => !i.hasAttribute('alt')).length,
    minFontPx: sizes.length ? Math.min(...sizes) : null,
    clippedText: clipped,
    fonts: fontStatus,
    smallTargets: small,
    lang: document.documentElement.lang || null,
  };
})()`;

// Tab through the first interactive elements and report those with no visible focus indicator.
const FOCUS_PROBE = `(() => {
  const a = document.activeElement;
  if (!a || a === document.body) return null;
  const s = getComputedStyle(a);
  const visible = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== 'none');
  return { el: a.tagName.toLowerCase() + (a.id ? '#' + a.id : '') + (a.className && typeof a.className === 'string' ? '.' + a.className.trim().split(/\\s+/)[0] : ''), visible: !!visible };
})()`;

class Cdp {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.listeners = []; ws.addEventListener('message', (m) => this.onMessage(m)); }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('CDP websocket: không mở được sau 10 giây')), 10000);
      ws.addEventListener('open', () => { clearTimeout(t); res(); }, { once: true });
      ws.addEventListener('error', () => { clearTimeout(t); rej(new Error('CDP websocket error')); }, { once: true });
    });
    return new Cdp(ws);
  }
  onMessage(m) {
    const msg = JSON.parse(m.data);
    if (msg.id && this.pending.has(msg.id)) { const { res, rej, timer } = this.pending.get(msg.id); clearTimeout(timer); this.pending.delete(msg.id); msg.error ? rej(new Error(msg.error.message)) : res(msg.result); }
    else if (msg.method) for (const l of this.listeners) l(msg);
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((res, rej) => {
      const timer = setTimeout(() => this.pending.has(id) && (this.pending.delete(id), rej(new Error(`CDP timeout: ${method}`))), 30000);
      this.pending.set(id, { res, rej, timer });
    });
  }
  on(fn) { this.listeners.push(fn); }
  close() { try { this.ws.close(); } catch { /* already closed */ } }
}

// A run killed from outside (test timeout, Ctrl-C) cannot clean up after itself, so each new run
// sweeps profiles it created more than an hour ago. Best effort; a locked dir is left alone.
export function sweepStaleProfiles(dir = os.tmpdir(), maxAgeMs = 3600_000) {
  let removed = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || !e.name.startsWith('designkit-shot-')) continue;
    const p = path.join(dir, e.name);
    try {
      if (Date.now() - fs.statSync(p).mtimeMs < maxAgeMs) continue;
      fs.rmSync(p, { recursive: true, force: true });
      removed++;
    } catch { /* in use or no permission */ }
  }
  return removed;
}

export async function shoot(target, { out = '.designkit/shots', widths = [1440, 768, 390], wait = 500, limitMs = 90000 } = {}) {
  const browser = findBrowser();
  if (!browser) throw new Error('Không thấy Chrome/Edge/Chromium. Đặt DESIGNKIT_BROWSER=<đường dẫn tới trình duyệt>.');
  const url = /^https?:|^file:/i.test(target) ? target : pathToFileURL(path.resolve(target)).href;
  fs.mkdirSync(out, { recursive: true });
  try { sweepStaleProfiles(); } catch { /* hygiene only */ }
  const profile =fs.mkdtempSync(path.join(os.tmpdir(), 'designkit-shot-'));
  // Port 0 = the browser picks a free port and writes it to DevToolsActivePort in the profile dir
  // (no collisions when several runs start at once).
  const child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' });
  let cdp;
  // Whole-run watchdog: a hang must end as a clear error naming the step, never as a silent stall.
  const state = { step: 'khởi động trình duyệt' };
  let timer;
  const watchdog = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`Quá ${limitMs / 1000}s — đang dở bước: ${state.step}`)), limitMs); });
  const work = (async () => {
    let wsUrl;
    for (let i = 0; i < 160 && !wsUrl; i++) {
      try {
        const [port, wsPath] = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').trim().split(/\r?\n/);
        if (port && wsPath) wsUrl = `ws://127.0.0.1:${port}${wsPath}`;
      } catch { /* not written yet */ }
      if (!wsUrl) await sleep(250);
    }
    if (!wsUrl) throw new Error('Trình duyệt không mở cổng gỡ lỗi sau 40 giây.');
    state.step = 'kết nối CDP';
    cdp = await Cdp.connect(wsUrl);
    state.step = 'mở tab';
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const S = (m, p) => cdp.send(m, p, sessionId);
    const errors = [];
    cdp.on((msg) => {
      if (msg.sessionId !== sessionId) return;
      if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails?.exception?.description?.split('\n')[0] || 'exception');
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push('console.error: ' + (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
      if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') errors.push(`${msg.params.entry.source}: ${msg.params.entry.text} ${msg.params.entry.url || ''}`.slice(0, 200));
    });
    state.step = 'bật các domain CDP';
    await Promise.all([S('Page.enable'), S('Runtime.enable'), S('Log.enable')]);
    const results = [];
    const base = path.basename(url.split('?')[0].replace(/\/$/, '')).replace(/\.[^.]+$/, '') || 'page';
    for (const width of widths) {
      const height = width >= 1024 ? 900 : width >= 600 ? 1024 : 844;
      state.step = `${width}px: đặt khung nhìn`;
      await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
      errors.length = 0;
      state.step = `${width}px: tải trang`;
      await S('Page.navigate', { url });
      for (let i = 0; i < 80; i++) {
        const { result } = await S('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true });
        if (result.value === 'complete') break;
        await sleep(100);
      }
      state.step = `${width}px: chờ font`;
      await S('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => true)', awaitPromise: true });
      await sleep(wait);
      state.step = `${width}px: đo`;
      const { result } = await S('Runtime.evaluate', { expression: MEASURE, returnByValue: true });
      const m = result.value;
      state.step = `${width}px: thử phím Tab`;
      const focus = [];
      for (let i = 0; i < 5; i++) {
        await S('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        await S('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        const f = (await S('Runtime.evaluate', { expression: FOCUS_PROBE, returnByValue: true })).result.value;
        if (f) focus.push(f);
      }
      state.step = `${width}px: chụp ảnh`;
      const file = path.join(out, `${base}-${width}.png`);
      const shot = await S('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: Math.min(m.pageHeight, 8000), scale: 1 } });
      fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      const problems = [];
      if (m.horizontalOverflow) {
        const hidden = m.scrollWidth <= m.clientWidth + 1;
        problems.push(`cuộn ngang: ${hidden ? 'nội dung vượt khung nhìn và bị CẮT âm thầm (overflow-x: clip/hidden)' : `scrollWidth ${m.scrollWidth} > ${m.clientWidth}`} — ${m.overflowers.join('; ')}`);
      }
      if (errors.length) problems.push(`lỗi trang/console: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
      if (m.brokenImages.length) problems.push(`ảnh hỏng: ${m.brokenImages.join(', ')}`);
      const warnings = [];
      if (m.h1 !== 1) warnings.push(`có ${m.h1} thẻ <h1> (nên đúng 1)`);
      if (m.minFontPx !== null && m.minFontPx < 12) warnings.push(`chữ nhỏ nhất ${m.minFontPx}px`);
      if (m.clippedText.length) warnings.push(`chữ bị cắt: ${m.clippedText.join(', ')}`);
      const unloaded = m.fonts.filter((f) => f.loaded === false).map((f) => f.family);
      if (unloaded.length) warnings.push(`font khai báo nhưng không tải được: ${unloaded.join(', ')}`);
      const noRing = [...new Set(focus.filter((f) => !f.visible).map((f) => f.el))];
      if (noRing.length) warnings.push(`không thấy vòng focus bằng bàn phím: ${noRing.join(', ')}`);
      if (width < 600 && m.smallTargets) warnings.push(`${m.smallTargets} vùng bấm nhỏ hơn 32px trên điện thoại`);
      if (!m.lang) warnings.push('thiếu <html lang>');
      results.push({ width, screenshot: file, pageHeight: m.pageHeight, problems, warnings, measure: m });
    }
    return { url, browser: path.basename(browser), results, ok: results.every((r) => r.problems.length === 0) };
  })();
  try {
    return await Promise.race([work, watchdog]);
  } finally {
    clearTimeout(timer);
    work.catch(() => {}); // a late rejection after the watchdog fired must not become unhandled
    state.step = 'dọn dẹp';
    await shutdown(cdp, child, profile);
  }
}

// Close the browser properly, wait for the whole process tree to exit, and only then remove the
// profile. On Windows child.kill() ends just the main process; renderers keep files locked (EBUSY).
// Kills are by the PID we started (with its tree), never by image name. Cleanup never fails a run.
async function shutdown(cdp, child, profile) {
  const exited = new Promise((r) => (child.exitCode !== null ? r() : child.once('exit', r)));
  try { await Promise.race([cdp?.send('Browser.close'), sleep(3000)]); } catch { /* already gone */ }
  cdp?.close();
  await Promise.race([exited, sleep(4000)]);
  if (child.exitCode === null) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGKILL');
    await Promise.race([exited, sleep(3000)]);
  }
  for (let i = 0; i < 25; i++) {
    try { fs.rmSync(profile, { recursive: true, force: true }); return; } catch { await sleep(200); }
  }
}

async function main(argv) {
  const args = argv.slice(2);
  const val = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
  const target = args.find((a, i) => !a.startsWith('--') && !['--out', '--widths', '--wait', '--limit'].includes(args[i - 1]));
  if (!target) { console.error('Usage: shot.mjs <url | file.html> [--out dir] [--widths 1440,768,390] [--wait 500] [--json]'); process.exit(2); }
  let res;
  try {
    res = await shoot(target, { out: val('--out', '.designkit/shots'), widths: val('--widths', '1440,768,390').split(',').map(Number), wait: Number(val('--wait', 500)), limitMs: Number(val('--limit', 90)) * 1000 });
  } catch (e) { console.error(e.message); process.exit(2); }
  if (args.includes('--json')) console.log(JSON.stringify(res, null, 2));
  else {
    console.log(`${res.url}  (${res.browser})`);
    for (const r of res.results) {
      console.log(`\n[${r.width}px] cao ${r.pageHeight}px → ${r.screenshot}`);
      for (const p of r.problems) console.log(`  LỖI  ${p}`);
      for (const w of r.warnings) console.log(`  CẢNH BÁO ${w}`);
      if (!r.problems.length && !r.warnings.length) console.log('  sạch');
    }
    console.log('\nNhớ MỞ từng ảnh bằng công cụ Read và nhìn — số đo sạch không có nghĩa là đẹp.');
  }
  process.exit(res.ok ? 0 : 1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv);
