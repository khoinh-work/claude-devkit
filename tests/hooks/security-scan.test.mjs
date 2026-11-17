// security-scan.mjs: máy chủ HTTP giả lập một site "tệ" và một site "tốt"; máy quét phải bắt đủ lỗi ở
// site tệ, không báo FAIL ở site tốt, và không bao giờ in nguyên văn bí mật.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'plugins', 'devkit', 'scripts', 'security-scan.mjs');
// Ghép chuỗi để chính tệp test không chứa mẫu bí mật nguyên vẹn.
const FAKE_GH = 'gh' + 'p_' + 'A'.repeat(36);
const FAKE_AWS = 'AK' + 'IA' + 'B'.repeat(16);

function serve(routes, headers = {}) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const r = routes[req.url.split('?')[0]];
      if (!r) {
        // SPA fallback: mọi đường dẫn lạ trả index.html với 200 (giống Cloudflare Pages)
        res.writeHead(200, { 'content-type': 'text/html', ...headers });
        return res.end(routes['/']);
      }
      res.writeHead(200, { 'content-type': req.url.endsWith('.js') ? 'text/javascript' : 'text/html', ...headers });
      res.end(r);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

function scan(url, ...args) {
  return new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT, url, '--json', ...args], { timeout: 60000 }, (err, stdout) => {
      resolve({ code: err ? err.code : 0, out: stdout, json: JSON.parse(stdout) });
    });
  });
}

const GOOD_HEADERS = {
  'content-security-policy': "default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=()',
};

test('site tệ: bắt thiếu header, source map, bí mật, .git, .env, mixed content', async () => {
  const index = '<html><script src="/app.js"></script><img src="http://cdn.example.com/x.png"></html>';
  const srv = await serve({
    '/': index,
    '/app.js': `const t="${FAKE_GH}";const k="${FAKE_AWS}";\n//# sourceMappingURL=app.js.map`,
    '/app.js.map': '{"version":3,"sources":["src/a.ts"],"mappings":"AAAA"}',
    '/.git/config': '[core]\n\trepositoryformatversion = 0',
    '/.env': 'API_SECRET=abc123',
  });
  try {
    const { code, out, json } = await scan(`http://127.0.0.1:${srv.address().port}/`);
    const failIds = new Set(json.results.filter((r) => r.level === 'FAIL').map((r) => r.id));
    for (const id of ['csp', 'clickjacking', 'nosniff', 'sourcemap', 'secret', 'sensitive-file', 'mixed-content']) {
      assert.ok(failIds.has(id), `phải FAIL ${id}; có: ${[...failIds]}`);
    }
    assert.equal(code, 1);
    assert.ok(!out.includes(FAKE_GH) && !out.includes(FAKE_AWS), 'không được in nguyên văn bí mật');
    assert.ok(!out.includes('API_SECRET=abc123'), 'không được in nội dung .env');
  } finally {
    srv.close();
  }
});

test('site tốt: không FAIL, thoát 0; SPA fallback không bị coi là lộ .git/.env', async () => {
  const srv = await serve({ '/': '<html><script type="module" src="/assets/i.js"></script></html>', '/assets/i.js': 'console.log(1)' }, GOOD_HEADERS);
  try {
    const { code, json } = await scan(`http://127.0.0.1:${srv.address().port}/index.html`);
    assert.deepEqual(json.results.filter((r) => r.level === 'FAIL'), []);
    assert.equal(code, 0);
    assert.ok(json.local, 'URL 127.0.0.1 là cục bộ');
  } finally {
    srv.close();
  }
});

test('--allow-sourcemaps hạ source map xuống WARN', async () => {
  const srv = await serve({ '/': '<script src="/a.js"></script>', '/a.js': '1', '/a.js.map': '{"mappings":"A"}' }, GOOD_HEADERS);
  try {
    const { code, json } = await scan(`http://127.0.0.1:${srv.address().port}/`, '--allow-sourcemaps');
    assert.ok(json.results.some((r) => r.id === 'sourcemap' && r.level === 'WARN'));
    assert.equal(code, 0);
  } finally {
    srv.close();
  }
});

test('không truy cập được → FAIL, thoát 1; thiếu URL → thoát 2', async () => {
  const { code, json } = await scan('http://127.0.0.1:9/');
  assert.equal(code, 1);
  assert.equal(json.results[0].id, 'reach');
  const usage = await new Promise((r) => execFile(process.execPath, [SCRIPT], (e) => r(e?.code)));
  assert.equal(usage, 2);
});
