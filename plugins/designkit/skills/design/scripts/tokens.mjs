#!/usr/bin/env node
// tokens — DESIGN.md (Google design.md format) → CSS custom properties, plus self-contained checks.
//   node tokens.mjs css   <DESIGN.md> [--out tokens.css] [--scope '[data-brand="acme"]']
//   node tokens.mjs check <DESIGN.md> [--json] [--strict]
// Reads the YAML front matter with a small subset parser (maps, scalars, quoted strings, `- ` lists).
// Not a replacement for `npx @google/design.md lint`, which can be run in addition.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NO_VN_FONTS } from './designlint.mjs';

export function parseFrontMatter(text) {
  const m = text.replace(/^﻿/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) throw new Error('DESIGN.md không có YAML front matter (khối --- … --- ở đầu tệp).');
  const root = {};
  const stack = [{ indent: -1, node: root }];
  let lineNo = 1;
  for (const raw of m[1].split(/\r?\n/)) {
    lineNo++;
    if (!raw.trim() || /^\s*#/.test(raw)) continue;
    const indent = raw.match(/^ */)[0].length;
    const line = raw.trim();
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();
    let parent = stack[stack.length - 1].node;
    if (line.startsWith('- ')) {
      const holder = stack[stack.length - 1];
      if (holder.parentNode === undefined) throw new Error(`Dòng ${lineNo}: danh sách "- " phải nằm dưới một khoá.`);
      if (!Array.isArray(holder.node)) {
        if (Object.keys(holder.node).length) throw new Error(`Dòng ${lineNo}: trộn danh sách và khoá trong cùng một nút.`);
        holder.node = [];
        holder.parentNode[holder.key] = holder.node;
      }
      holder.node.push(unquote(line.slice(2).trim()));
      continue;
    }
    const kv = line.match(/^([^:]+?):\s*(.*)$/);
    if (!kv) throw new Error(`Dòng ${lineNo}: không hiểu "${line}".`);
    const [, key, value] = kv;
    if (value === '') {
      const next = { indent, node: {}, key, parentNode: parent };
      parent[key] = next.node;
      stack.push(next);
    } else parent[key] = unquote(value);
  }
  return root;
}

function unquote(v) {
  const t = v.replace(/\s+#.*$/, '').trim();
  const q = t.match(/^(["'])(.*)\1$/);
  return q ? q[2] : t;
}

const FALLBACK_STACK = "system-ui, 'Segoe UI', Roboto, sans-serif";
const flat = (obj, prefix = '') => Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? flat(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]));
const get = (obj, dotted) => dotted.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);
const ref = (v) => { const m = typeof v === 'string' && v.match(/^\{([\w.-]+)\}$/); return m ? m[1] : null; };

export function toCss(doc, scope = ':root') {
  const out = [];
  for (const [k, v] of flat(doc.colors || {})) out.push(`--color-${k}: ${v};`);
  for (const [name, t] of Object.entries(doc.typography || {})) {
    if (t.fontFamily) out.push(`--text-${name}-family: "${t.fontFamily}", ${FALLBACK_STACK};`);
    if (t.fontSize) out.push(`--text-${name}-size: ${t.fontSize};`);
    if (t.fontWeight) out.push(`--text-${name}-weight: ${t.fontWeight};`);
    if (t.lineHeight) out.push(`--text-${name}-leading: ${t.lineHeight};`);
    if (t.letterSpacing) out.push(`--text-${name}-tracking: ${t.letterSpacing};`);
    if (t.fontFeature) out.push(`--text-${name}-feature: ${t.fontFeature};`);
  }
  for (const [k, v] of Object.entries(doc.rounded || {})) out.push(`--radius-${k}: ${v};`);
  for (const [k, v] of Object.entries(doc.spacing || {})) out.push(`--space-${k}: ${v};`);
  return `/* Sinh tự động từ DESIGN.md bằng designkit tokens.mjs — KHÔNG sửa tay; sửa DESIGN.md rồi sinh lại. */\n${scope} {\n  ${out.join('\n  ')}\n}\n`;
}

const hex = (s) => {
  const m = typeof s === 'string' && s.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
export function contrast(a, b) {
  const A = hex(a), B = hex(b);
  if (!A || !B) return null;
  const [hi, lo] = [lum(A), lum(B)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function check(doc) {
  const f = [];
  const add = (severity, rule, message) => f.push({ severity, rule, message });
  const colors = doc.colors || {};
  if (!doc.name) add('warn', 'missing-name', 'Thiếu `name`.');
  if (Object.keys(colors).length && !colors.primary) add('warn', 'missing-primary', 'Có màu nhưng không có `primary` — agent sẽ tự bịa một màu.');

  // broken references anywhere in the document
  for (const [path_, v] of flat(doc)) {
    const r = ref(v);
    if (r && get(doc, r) === undefined) add('error', 'broken-ref', `${path_} → {${r}} không tồn tại.`);
  }
  const resolve = (v) => { const r = ref(v); return r ? get(doc, r) : v; };

  // contrast of component pairs; -hover/-active variants inherit the missing half from the base component
  for (const [name, c] of Object.entries(doc.components || {})) {
    const base = doc.components[name.replace(/-(hover|active|focus|pressed|disabled)$/, '')] || {};
    const bg = resolve(c.backgroundColor ?? base.backgroundColor);
    const fg = resolve(c.textColor ?? base.textColor);
    const ratio = contrast(fg, bg);
    if (ratio !== null && ratio < 4.5) add('warn', 'contrast-ratio', `components.${name}: ${fg} trên ${bg} = ${ratio.toFixed(2)}:1 (< 4.5:1).`);
    if (typeof c.padding === 'string' && /\s/.test(c.padding.trim())) add('warn', 'padding-not-dimension', `components.${name}.padding "${c.padding}" phải là MỘT Dimension theo spec (ví dụ 12px).`);
  }
  // text colours on the page surfaces
  for (const [fgName, bgName] of [['ink', 'surface'], ['muted', 'surface'], ['ink', 'canvas'], ['muted', 'canvas']]) {
    if (colors[fgName] && colors[bgName]) {
      const ratio = contrast(colors[fgName], colors[bgName]);
      if (ratio !== null && ratio < 4.5) add('warn', 'contrast-ratio', `colors.${fgName} trên colors.${bgName} = ${ratio.toFixed(2)}:1 (< 4.5:1).`);
    }
  }
  // typography
  for (const [name, t] of Object.entries(doc.typography || {})) {
    const fam = String(t.fontFamily || '');
    const bad = NO_VN_FONTS.find((n) => fam.toLowerCase().includes(n.toLowerCase()));
    if (bad) add('warn', 'no-vn-font', `typography.${name}: "${bad}" không có subset vietnamese trên Google Fonts.`);
    const lh = parseFloat(t.lineHeight);
    if (/^[\d.]+$/.test(String(t.lineHeight ?? '')) && lh < 1.15) add('warn', 'tight-leading', `typography.${name}.lineHeight ${t.lineHeight} < 1.15 (dấu tiếng Việt bị đè).`);
    if (/body/.test(name) && /^[\d.]+$/.test(String(t.lineHeight ?? '')) && lh < 1.4) add('warn', 'tight-body-leading', `typography.${name}.lineHeight ${t.lineHeight} < 1.4 cho thân bài.`);
    const ls = parseFloat(t.letterSpacing);
    if (/em$/.test(String(t.letterSpacing ?? '')) && ls < -0.04) add('warn', 'deep-tracking', `typography.${name}.letterSpacing ${t.letterSpacing} sâu hơn -0.04em.`);
    const px = /px$/.test(String(t.fontSize ?? '')) ? parseFloat(t.fontSize) : null;
    if (px !== null && px < 12) add('warn', 'tiny-text', `typography.${name}.fontSize ${t.fontSize} < 12px.`);
  }
  const hasNumeric = Object.values(doc.typography || {}).some((t) => /tnum/.test(String(t.fontFeature || '')));
  if (Object.keys(doc.typography || {}).length && !hasNumeric) add('info', 'no-tabular-numerals', 'Chưa có kiểu chữ số bảng (`fontFeature: \'"tnum" 1\'`) — số trong bảng sẽ không thẳng cột.');
  return f;
}

function main(argv) {
  const [cmd, file, ...rest] = argv.slice(2);
  const val = (n) => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : undefined; };
  if (!['css', 'check'].includes(cmd) || !file) { console.error('Usage: tokens.mjs css|check <DESIGN.md> [--out file] [--json] [--strict]'); process.exit(2); }
  let doc;
  try { doc = parseFrontMatter(fs.readFileSync(file, 'utf8')); } catch (e) { console.error(e.message); process.exit(2); }
  if (cmd === 'css') {
    const scope = val('--scope') || ':root';
    if (/[{};]/.test(scope)) { console.error('--scope chỉ nhận một bộ chọn CSS, không nhận { } ;'); process.exit(2); }
    const css = toCss(doc, scope);
    if (val('--out')) { fs.writeFileSync(val('--out'), css); console.log(`Đã ghi ${val('--out')}`); } else process.stdout.write(css);
    return;
  }
  const findings = check(doc);
  const n = (s) => findings.filter((x) => x.severity === s).length;
  if (rest.includes('--json')) console.log(JSON.stringify({ findings, summary: { error: n('error'), warn: n('warn'), info: n('info') } }, null, 2));
  else {
    for (const x of findings) console.log(`${x.severity.toUpperCase().padEnd(5)} ${x.rule.padEnd(22)} ${x.message}`);
    console.log(`\nLỗi ${n('error')} · cảnh báo ${n('warn')} · thông tin ${n('info')}`);
  }
  process.exit(n('error') || (rest.includes('--strict') && n('warn')) ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv);
