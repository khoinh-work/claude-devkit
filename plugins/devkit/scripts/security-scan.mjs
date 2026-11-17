#!/usr/bin/env node
// security-scan — kiểm bảo mật một website ĐÃ DEPLOY (hoặc bản build đang phục vụ cục bộ) từ bên ngoài,
// như trình duyệt/kẻ tấn công nhìn thấy. Không phụ thuộc gói ngoài (Node >= 22, fetch có sẵn).
//
//   node security-scan.mjs <url> [--json] [--allow-sourcemaps] [--max-assets 40]
//
// Kiểm: HTTPS + chuyển hướng HTTP→HTTPS + HSTS · header bảo mật (CSP, nosniff, chống nhúng iframe,
// Referrer-Policy, Permissions-Policy) · lộ phiên bản máy chủ · CORS · cookie · mixed content ·
// lộ source map · chuỗi giống bí mật trong HTML/JS/CSS · tệp nhạy cảm (/.git, /.env, /.dev.vars …).
// URL localhost: bỏ qua các kiểm HTTPS/HSTS/chuyển hướng (ghi INFO), phần còn lại vẫn chạy.
// Thoát 1 khi có FAIL (hoặc không truy cập được), 0 khi chỉ có WARN/PASS, 2 khi sai cú pháp.
// KHÔNG BAO GIỜ in nội dung bí mật hay tệp nhạy cảm: chỉ in loại, vị trí, 4 ký tự đầu và độ dài.

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const opt = (name, def) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const target = argv.find((a) => !a.startsWith('--') && argv[argv.indexOf(a) - 1] !== '--max-assets');
if (!target) {
  process.stderr.write('Dùng: node security-scan.mjs <url> [--json] [--allow-sourcemaps] [--max-assets 40]\n');
  process.exit(2);
}

let base;
try {
  base = new URL(target);
} catch {
  process.stderr.write(`URL không hợp lệ: ${target}\n`);
  process.exit(2);
}

const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(base.hostname);
const MAX_ASSETS = Number(opt('--max-assets', 40)) || 40;
const results = [];
const add = (level, id, message) => results.push({ level, id, message });

async function get(url, init = {}) {
  return fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15000), ...init, headers: { 'user-agent': 'devkit-security-scan', ...(init.headers || {}) } });
}

const redact = (s) => `${s.slice(0, 4)}… (${s.length} ký tự)`;

// Mẫu bí mật: [tên, regex, mức]. Thứ tự quan trọng (sk-ant trước sk-).
const SECRET_PATTERNS = [
  ['khóa riêng (PRIVATE KEY)', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/g, 'FAIL'],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/g, 'FAIL'],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g, 'FAIL'],
  ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, 'FAIL'],
  ['Stripe secret key', /\b[sr]k_live_[A-Za-z0-9]{20,}\b/g, 'FAIL'],
  ['Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g, 'FAIL'],
  ['OpenAI API key', /\bsk-(?!ant-)(?:proj-)?[A-Za-z0-9_-]{32,}\b/g, 'FAIL'],
  ['Cloudflare API token (biến)', /CLOUDFLARE_API_TOKEN["'\s:=]+[A-Za-z0-9_-]{30,}/g, 'FAIL'],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g, 'WARN'],
  ['JWT', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, 'WARN'],
];

function scanSecrets(text, where) {
  let found = 0;
  for (const [name, re, level] of SECRET_PATTERNS) {
    for (const m of text.matchAll(re)) {
      add(level, 'secret', `${where}: chuỗi giống ${name} — ${redact(m[0])}. Bí mật phía server không được nằm trong mã gửi tới trình duyệt.`);
      if (++found >= 10) return;
    }
  }
}

// Tệp nhạy cảm: [đường dẫn, chữ ký nội dung, mô tả]. Có chữ ký để không nhầm với SPA fallback trả index.html.
const SENSITIVE = [
  ['/.git/config', /\[core\]/, 'cấu hình Git (lộ cả lịch sử mã)'],
  ['/.git/HEAD', /^ref: refs\//, 'thư mục .git'],
  ['/.env', /^[A-Za-z_][A-Za-z0-9_]*=.+/m, 'biến môi trường'],
  ['/.env.local', /^[A-Za-z_][A-Za-z0-9_]*=.+/m, 'biến môi trường'],
  ['/.env.production', /^[A-Za-z_][A-Za-z0-9_]*=.+/m, 'biến môi trường'],
  ['/.dev.vars', /^[A-Za-z_][A-Za-z0-9_]*=.+/m, 'bí mật Wrangler'],
  ['/.npmrc', /_authToken|_auth\s*=/, 'token npm'],
  ['/id_rsa', /PRIVATE KEY/, 'khóa SSH'],
  ['/.DS_Store', /Bud1/, 'liệt kê tệp macOS'],
];

function cspDirective(csp, name) {
  const part = csp.split(';').map((s) => s.trim()).find((s) => s.toLowerCase().startsWith(`${name} `) || s.toLowerCase() === name);
  return part ? part.slice(name.length).trim() : null;
}

function checkHeaders(h) {
  if (!LOCAL) {
    const hsts = h.get('strict-transport-security');
    const age = Number(/max-age=(\d+)/i.exec(hsts || '')?.[1] || 0);
    if (!hsts) add('WARN', 'hsts', 'Thiếu Strict-Transport-Security (HSTS).');
    else if (age < 15552000) add('WARN', 'hsts', `HSTS max-age=${age} < 180 ngày.`);
    else add('PASS', 'hsts', 'HSTS đủ dài.');
  }

  const csp = h.get('content-security-policy');
  if (!csp) add('FAIL', 'csp', 'Thiếu Content-Security-Policy.');
  else {
    const script = cspDirective(csp, 'script-src') ?? cspDirective(csp, 'default-src') ?? '';
    if (/'unsafe-eval'/.test(script)) add('WARN', 'csp', "CSP script-src cho phép 'unsafe-eval'.");
    if (/(^|\s)\*(\s|$)|(^|\s)https?:(\s|$)/.test(script)) add('FAIL', 'csp', 'CSP script-src cho mọi nguồn (*, http:, https:) — gần như không chặn được XSS.');
    if (/'unsafe-inline'/.test(script) && !/'nonce-|'sha(256|384|512)-/.test(script)) add('WARN', 'csp', "CSP script-src cho phép 'unsafe-inline'.");
    if (!cspDirective(csp, 'object-src') && !/default-src\s+'none'/.test(csp)) add('WARN', 'csp', "CSP thiếu object-src 'none'.");
    if (!results.some((r) => r.id === 'csp' && r.level !== 'PASS')) add('PASS', 'csp', 'CSP có và chặt.');
  }

  const frame = (csp && cspDirective(csp, 'frame-ancestors')) || h.get('x-frame-options');
  if (!frame) add('FAIL', 'clickjacking', 'Không chống nhúng iframe (thiếu CSP frame-ancestors và X-Frame-Options).');
  else add('PASS', 'clickjacking', 'Có chống nhúng iframe.');

  if ((h.get('x-content-type-options') || '').toLowerCase() !== 'nosniff') add('FAIL', 'nosniff', 'Thiếu X-Content-Type-Options: nosniff.');
  else add('PASS', 'nosniff', 'X-Content-Type-Options: nosniff.');

  if (!h.get('referrer-policy')) add('WARN', 'referrer', 'Thiếu Referrer-Policy.');
  if (!h.get('permissions-policy')) add('WARN', 'permissions', 'Thiếu Permissions-Policy.');

  const server = h.get('server') || '';
  if (/\d/.test(server)) add('WARN', 'server', `Header Server lộ phiên bản: "${server.slice(0, 40)}".`);
  if (h.get('x-powered-by')) add('WARN', 'server', 'Header X-Powered-By lộ công nghệ máy chủ.');

  const acao = h.get('access-control-allow-origin');
  if (acao === '*' && (h.get('access-control-allow-credentials') || '').toLowerCase() === 'true') add('FAIL', 'cors', 'CORS * kèm Allow-Credentials: true.');
  else if (acao === '*') add('WARN', 'cors', 'CORS mở cho mọi origin (*) — chấp nhận được với site tĩnh công khai, sai với API.');

  for (const c of typeof h.getSetCookie === 'function' ? h.getSetCookie() : []) {
    const name = c.split('=')[0];
    if (!LOCAL && !/;\s*secure/i.test(c)) add('WARN', 'cookie', `Cookie "${name}" thiếu Secure.`);
    if (!/;\s*httponly/i.test(c)) add('WARN', 'cookie', `Cookie "${name}" thiếu HttpOnly.`);
    if (!/;\s*samesite=/i.test(c)) add('WARN', 'cookie', `Cookie "${name}" thiếu SameSite.`);
  }
}

function collectAssets(html, pageUrl) {
  const out = new Set();
  for (const m of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
    let u;
    try {
      u = new URL(m[1], pageUrl);
    } catch {
      continue;
    }
    if (u.origin === pageUrl.origin && /\.(m?js|css)(\?|$)/.test(u.pathname)) out.add(u.href);
  }
  return [...out].slice(0, MAX_ASSETS);
}

function checkMixedContent(html) {
  const bad = [...html.matchAll(/<(?:script|img|iframe|audio|video|source|link)\b[^>]*?\b(?:src|href)\s*=\s*["'](http:\/\/[^"']+)["']/gi)]
    .map((m) => m[1])
    .filter((u) => !/^http:\/\/(localhost|127\.|\[::1\])/.test(u));
  if (bad.length) add('FAIL', 'mixed-content', `Tải tài nguyên qua http:// (${bad.length}), vd ${bad[0].slice(0, 80)}.`);
}

async function checkSourceMaps(assetUrl, body) {
  const candidates = new Set([`${assetUrl.split('?')[0]}.map`]);
  const ref = /[#@]\s*sourceMappingURL=([^\s*]+)/.exec(body)?.[1];
  if (ref && !ref.startsWith('data:')) candidates.add(new URL(ref, assetUrl).href);
  if (ref?.startsWith('data:')) add(flag('--allow-sourcemaps') ? 'WARN' : 'FAIL', 'sourcemap', `${new URL(assetUrl).pathname}: source map nhúng inline — lộ mã nguồn gốc.`);
  for (const mapUrl of candidates) {
    try {
      const r = await get(mapUrl);
      const t = r.ok ? await r.text() : '';
      if (r.ok && /"mappings"\s*:/.test(t)) {
        add(flag('--allow-sourcemaps') ? 'WARN' : 'FAIL', 'sourcemap', `Lộ source map công khai: ${new URL(mapUrl).pathname} — ai cũng tải được mã nguồn gốc. Tắt sourcemap khi build production hoặc không deploy tệp .map.`);
        scanSecrets(t, new URL(mapUrl).pathname);
        return;
      }
    } catch {
      /* không tải được = không lộ */
    }
  }
}

async function checkHttpsRedirect() {
  if (LOCAL) {
    add('INFO', 'https', 'URL cục bộ — bỏ qua HTTPS/HSTS/chuyển hướng; chạy lại trên URL đã deploy.');
    return;
  }
  if (base.protocol !== 'https:') add('FAIL', 'https', 'Trang được phục vụ qua http://, không phải HTTPS.');
  else add('PASS', 'https', 'Phục vụ qua HTTPS.');
  try {
    const httpUrl = new URL(base.href);
    httpUrl.protocol = 'http:';
    const r = await get(httpUrl, { redirect: 'manual' });
    const loc = r.headers.get('location') || '';
    if (r.status >= 300 && r.status < 400 && loc.startsWith('https://')) add('PASS', 'https-redirect', `http:// chuyển hướng sang HTTPS (${r.status}).`);
    else add('FAIL', 'https-redirect', `http:// không chuyển hướng sang HTTPS (trạng thái ${r.status}).`);
  } catch (e) {
    add('INFO', 'https-redirect', `Không thử được http:// (${e.cause?.code || e.name}).`);
  }
}

async function checkSensitivePaths(indexHtml) {
  let exposed = 0;
  for (const [p, signature, what] of SENSITIVE) {
    try {
      const r = await get(new URL(p, base), { redirect: 'manual' });
      if (!r.ok) continue;
      const t = await r.text();
      if (t !== indexHtml && signature.test(t)) {
        add('FAIL', 'sensitive-file', `${p} truy cập công khai được (${what}). Nội dung không được in ra.`);
        exposed++;
      }
    } catch {
      /* lỗi mạng = không kết luận lộ */
    }
  }
  if (!exposed) add('PASS', 'sensitive-file', `Không lộ ${SENSITIVE.length} tệp nhạy cảm thường gặp.`);
}

async function main() {
  let res;
  let html = '';
  try {
    res = await get(base);
    html = await res.text();
  } catch (e) {
    add('FAIL', 'reach', `Không truy cập được ${base.href} (${e.cause?.code || e.name}).`);
    return;
  }
  if (!res.ok) {
    add('FAIL', 'reach', `${base.href} trả về ${res.status}.`);
    return;
  }
  const pageUrl = new URL(res.url);

  await checkHttpsRedirect();
  checkHeaders(res.headers);
  checkMixedContent(html);
  scanSecrets(html, pageUrl.pathname || '/');

  const assets = collectAssets(html, pageUrl);
  for (const a of assets) {
    try {
      const r = await get(a);
      if (!r.ok) continue;
      const body = await r.text();
      scanSecrets(body, new URL(a).pathname);
      await checkSourceMaps(a, body);
    } catch {
      /* bỏ qua tài nguyên lỗi */
    }
  }
  if (!results.some((r) => r.id === 'sourcemap')) add('PASS', 'sourcemap', `Không lộ source map (${assets.length} tài nguyên JS/CSS).`);
  if (!results.some((r) => r.id === 'secret')) add('PASS', 'secret', `Không thấy chuỗi giống bí mật (${assets.length + 1} tệp).`);

  await checkSensitivePaths(html);
}

await main();

const counts = { FAIL: 0, WARN: 0, PASS: 0, INFO: 0 };
for (const r of results) counts[r.level]++;
if (flag('--json')) {
  process.stdout.write(`${JSON.stringify({ url: base.href, local: LOCAL, counts, results }, null, 2)}\n`);
} else {
  const order = { FAIL: 0, WARN: 1, INFO: 2, PASS: 3 };
  process.stdout.write(`security-scan ${base.href}${LOCAL ? ' (cục bộ)' : ''}\n\n`);
  for (const r of [...results].sort((a, b) => order[a.level] - order[b.level])) process.stdout.write(`  ${r.level.padEnd(4)}  [${r.id}] ${r.message}\n`);
  process.stdout.write(`\nFAIL ${counts.FAIL} · WARN ${counts.WARN} · PASS ${counts.PASS}\n`);
}
process.exit(counts.FAIL ? 1 : 0);
