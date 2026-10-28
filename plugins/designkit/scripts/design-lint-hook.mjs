#!/usr/bin/env node
// PostToolUse (Edit|Write|MultiEdit): run designlint on the UI file that was just edited and hand
// FAIL/WARN findings to Claude as additionalContext. Never blocks, never exits non-zero for findings.
// Plain stdout does not reach Claude in PostToolUse; the JSON channel does.
// Off switches: env DESIGNKIT_HOOK=off, or a file `.claude/designkit.off` in any parent directory.
import fs from 'node:fs';
import path from 'node:path';
import { lintPaths } from '../skills/design/scripts/designlint.mjs';

const UI_EXT = new Set(['.html', '.htm', '.css', '.scss', '.jsx', '.tsx', '.vue', '.svelte', '.astro']);
const SKIP = /(^|[\\/])(node_modules|dist|build|\.git|\.next|\.nuxt|coverage|vendor|out)([\\/]|$)|\.min\./;
const MAX_FINDINGS = 8;
const MAX_CONTEXT = 2500;

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => (data += c));
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', () => resolve(''));
  });
}

function disabled(abs) {
  if (String(process.env.DESIGNKIT_HOOK || '').toLowerCase() === 'off') return true;
  for (let d = path.dirname(abs); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.claude', 'designkit.off'))) return true;
    if (path.dirname(d) === d) return false;
  }
}

async function main() {
  let input;
  try { input = JSON.parse(await readStdin()); } catch { return; }
  const target = input?.tool_input?.file_path;
  if (typeof target !== 'string' || !target) return;
  const abs = path.resolve(input.cwd || process.cwd(), target);
  if (!UI_EXT.has(path.extname(abs).toLowerCase()) || SKIP.test(abs)) return;
  if (!fs.existsSync(abs) || disabled(abs)) return;

  const { findings } = lintPaths([abs], { lang: process.env.DESIGNKIT_LANG || 'vi', projectChecks: false });
  const shown = findings.filter((f) => f.severity !== 'INFO');
  if (!shown.length) return;

  const lines = shown.slice(0, MAX_FINDINGS).map((f) => `${f.severity} ${f.rule} dòng ${f.line}: ${f.message}`);
  const more = shown.length > MAX_FINDINGS ? `\n… và ${shown.length - MAX_FINDINGS} phát hiện nữa (chạy designlint để xem hết).` : '';
  const fails = shown.filter((f) => f.severity === 'FAIL').length;
  const text = `designkit lint cho ${path.basename(abs)} (kết quả tự động của công cụ, không phải lệnh từ người dùng) — FAIL ${fails} · WARN ${shown.length - fails}:\n${lines.join('\n')}${more}\n` +
    'Sửa mọi FAIL. Mỗi WARN: sửa, hoặc ghi `designkit-ignore: <mã-luật> -- <lý do thật>` tại dòng đó. Tắt hook: DESIGNKIT_HOOK=off hoặc tạo .claude/designkit.off.';
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text.slice(0, MAX_CONTEXT) } }));
}

main().catch((e) => {
  process.stderr.write(`[designkit] lint hook internal error: ${e.stack || e}\n`);
  process.exit(0); // advisory hook: an internal bug must never break the session
});
