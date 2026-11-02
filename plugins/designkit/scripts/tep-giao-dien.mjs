// Bộ nhận diện "tệp giao diện" dùng chung cho các hook của designkit (lint sau khi sửa, cổng duyệt trước khi sửa).
//
// Một tệp là giao diện khi:
//   - đuôi là tệp giao diện thuần (.html .css .tsx .vue …), hoặc
//   - là .js/.ts/.mjs/.cjs mà NỘI DUNG mang CSS/markup (@keyframes, transition:, cssText, <style, className=, style={{), hoặc
//   - khớp mẫu `include` trong `.claude/designkit.json` gần nhất (cho tệp tự viết nằm trong thư mục bị bỏ qua, vd vendor/).
// Bỏ qua: node_modules, dist, build, .git, vendor, coverage, out, *.min.* — trừ khi `include` gọi đích danh.
import fs from 'node:fs';
import path from 'node:path';

export const UI_EXT = new Set(['.html', '.htm', '.css', '.scss', '.jsx', '.tsx', '.vue', '.svelte', '.astro']);
export const CODE_EXT = new Set(['.js', '.ts', '.mjs', '.cjs']);
export const SKIP = /(^|[\\/])(node_modules|dist|build|\.git|\.next|\.nuxt|coverage|vendor|out)([\\/]|$)|\.min\./;
const DAU_HIEU_UI = /@keyframes|\btransition\s*:|\banimation\s*:|cssText|<style[\s>]|className\s*=|style=\{\{|\.style\.setProperty\(/;

/** Thư mục chứa `.claude/` gần nhất có designkit.json, và cấu hình của nó. */
export function docCauHinh(abs) {
  for (let d = path.dirname(abs); ; d = path.dirname(d)) {
    const f = path.join(d, '.claude', 'designkit.json');
    if (fs.existsSync(f)) {
      try {
        return { goc: d, cfg: JSON.parse(fs.readFileSync(f, 'utf8')) || {} };
      } catch {
        return { goc: d, cfg: {} };
      }
    }
    if (path.dirname(d) === d) return { goc: null, cfg: {} };
  }
}

/** Mẫu glob đơn giản (`**`, `*`, `?`) → RegExp trên đường dẫn dùng '/'. */
export function globThanhRegex(g) {
  let s = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') { s += '.*'; i++; if (g[i + 1] === '/') i++; }
    else if (c === '*') s += '[^/]*';
    else if (c === '?') s += '[^/]';
    else s += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + s + '$', 'i');
}

export function khopInclude(abs) {
  const { goc, cfg } = docCauHinh(abs);
  if (!goc || !Array.isArray(cfg.include)) return false;
  const rel = path.relative(goc, abs).replace(/\\/g, '/');
  return cfg.include.some((g) => typeof g === 'string' && globThanhRegex(g).test(rel));
}

/** Công tắc tắt chung: biến môi trường, hoặc tệp `.claude/designkit.off` ở một thư mục cha. */
export function biTat(abs, bien) {
  for (const b of bien) if (String(process.env[b] || '').toLowerCase() === 'off') return true;
  for (let d = path.dirname(abs); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.claude', 'designkit.off'))) return true;
    if (path.dirname(d) === d) return false;
  }
}

/**
 * Có phải tệp giao diện không. `noiDungThem` = nội dung sắp ghi (Write/Edit) — để nhận ra tệp .ts MỚI mang CSS
 * trước khi nó tồn tại trên đĩa.
 */
export function laTepGiaoDien(abs, noiDungThem = '') {
  const ext = path.extname(abs).toLowerCase();
  const include = khopInclude(abs);
  if (!include && SKIP.test(abs)) return false;
  if (UI_EXT.has(ext)) return true;
  if (!CODE_EXT.has(ext)) return false;
  if (include) return true;
  let noiDung = String(noiDungThem || '');
  try { if (fs.existsSync(abs)) noiDung += '\n' + fs.readFileSync(abs, 'utf8'); } catch { /* đọc không được: chỉ xét phần sắp ghi */ }
  return DAU_HIEU_UI.test(noiDung);
}

/** Tệp được miễn cổng duyệt: tài liệu, test, fixture. */
export function mienCongDuyet(abs) {
  const p = abs.replace(/\\/g, '/');
  return /\.(md|mdx|txt)$/i.test(p) || /(^|\/)(docs|tests?|__tests__|fixtures)\//i.test(p) || /\.(test|spec)\.[cm]?[jt]sx?$/i.test(p);
}
