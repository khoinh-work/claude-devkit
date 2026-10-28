#!/usr/bin/env node
// designlint — deterministic design-floor checks for HTML/CSS/JSX/TSX/Vue/Svelte sources.
// No dependencies. Usage:
//   node designlint.mjs <file-or-dir>... [--json] [--strict] [--lang vi|en] [--no-fail]
// Exit code: 1 when any FAIL (or any WARN with --strict), else 0.
// Waive one finding in source:  designkit-ignore: <rule-id>[, <rule-id>] -- <real reason>
// (same line or the line above; a waiver without "-- reason" is NOT honoured).
import fs from 'node:fs';
import path from 'node:path';

const EXTS = new Set(['.html', '.htm', '.css', '.scss', '.jsx', '.tsx', '.vue', '.svelte', '.astro', '.js', '.ts']);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.git', '.next', '.nuxt', 'coverage', 'vendor', '.turbo', 'out']);
const MAX_BYTES = 1_000_000;

// Fonts that Google Fonts ships WITHOUT a `vietnamese` subset (snapshot of the metadata bundled in
// ui-ux-pro-max, 2026-10). Verify on fonts.google.com before relying on a change.
export const NO_VN_FONTS = ['DM Sans', 'Figtree', 'Sora', 'Outfit', 'Urbanist', 'Onest', 'Instrument Sans', 'Red Hat Display', 'Albert Sans', 'Schibsted Grotesk', 'Golos Text', 'Funnel Display', 'DM Mono'];
const AI_INDIGO_HEX = ['#6366f1', '#4f46e5', '#4338ca', '#3730a3', '#8b5cf6', '#7c3aed', '#a855f7'];
const LAYOUT_PROPS = 'width|height|top|left|right|bottom|margin|padding|inset';

export const RULES = {
  'transition-all': ['FAIL', 'Không dùng `transition: all` — nêu đúng thuộc tính (transform, opacity, color…).'],
  'animate-layout': ['FAIL', 'Không animate thuộc tính layout (width/height/top/left/margin/padding) — chỉ transform và opacity.'],
  'gradient-text': ['FAIL', 'Không dùng chữ gradient (background-clip:text) — nhấn bằng cỡ chữ hoặc độ đậm.'],
  'purple-blue-gradient': ['FAIL', 'Gradient tím→xanh là dấu hiệu "AI làm" — dùng màu phẳng theo token.'],
  'lorem-filler': ['FAIL', 'Văn bản giữ chỗ (lorem ipsum / feature one…) — dùng nội dung mẫu thật của nghiệp vụ.'],
  'img-no-alt': ['FAIL', '<img> thiếu thuộc tính alt (alt="" nếu chỉ trang trí).'],
  'no-focus-visible': ['FAIL', 'Có `outline: none` nhưng cả dự án không có :focus-visible — người dùng bàn phím mất dấu.'],
  'no-reduced-motion': ['FAIL', 'Có animation/transition nhưng cả dự án không có @media (prefers-reduced-motion).'],
  'ai-indigo': ['WARN', 'Màu indigo/tím mặc định của Tailwind — chỉ giữ nếu là màu thương hiệu của khách; nếu không, lấy accent từ DESIGN.md.'],
  'emoji-icon': ['WARN', 'Emoji trong giao diện — nếu dùng làm icon thì thay bằng SVG một nét (lucide/phosphor).'],
  'outline-none': ['WARN', '`outline: none` — đảm bảo có :focus-visible thay thế trong cùng thành phần.'],
  'viewport-100vw': ['WARN', '`100vw` gây cuộn ngang khi có thanh cuộn — dùng 100% hoặc 100dvw.'],
  'side-stripe-border': ['WARN', 'Viền trái/phải dày màu trên card/callout — dấu hiệu "AI dashboard tile".'],
  'glass-blur': ['WARN', 'backdrop-filter: blur làm trang trí — chỉ dùng khi là hiệu ứng có chủ đích (menu nổi).'],
  'tiny-text': ['WARN', 'Chữ nhỏ hơn 12px — khó đọc, nhất là khi trình chiếu cho khách.'],
  'tight-leading': ['WARN', 'line-height < 1.15 — tiếng Việt có dấu chồng (ệ, ữ, ẳ…) sẽ bị cắt/đè dòng.'],
  'deep-tracking': ['WARN', 'letter-spacing âm sâu hơn -0.04em — dấu tiếng Việt va vào nhau.'],
  'tracked-caps': ['WARN', 'Nhãn IN HOA giãn chữ — dùng chữ thường/câu, cỡ nhỏ hơn một bậc, không giãn.'],
  'hard-shadow': ['WARN', 'box-shadow đổ cứng (blur 0) — chỉ hợp phong cách neobrutalist có chủ đích.'],
  'raw-hex-sprawl': ['WARN', 'Quá nhiều mã màu thô ngoài khối token — đưa vào :root.'],
  'placeholder-cdn': ['WARN', 'Ảnh giữ chỗ từ CDN ngoài (unsplash/picsum/placehold) — dùng ảnh thật hoặc khung giữ chỗ nội bộ.'],
  'no-vn-font': ['WARN', 'Font này KHÔNG có subset vietnamese trên Google Fonts — dấu sẽ rơi sang font dự phòng, lệch nét.'],
  'locale-default': ['WARN', 'Định dạng số/ngày không chỉ locale vi-VN — dùng Intl.NumberFormat("vi-VN") / Intl.DateTimeFormat("vi-VN").'],
  'ease-in-ui': ['WARN', 'ease-in làm giao diện cảm giác chậm — dùng ease-out hoặc đường cong tuỳ chỉnh.'],
  'scale-zero': ['WARN', 'Hiện từ scale(0) — bắt đầu từ scale(0.95) kèm opacity.'],
  'click-on-div': ['WARN', 'onClick trên <div>/<span> không có role/tabIndex — dùng <button> hoặc thêm role + bàn phím.'],
  'eyebrow': ['WARN', 'Nhãn nhỏ phía trên tiêu đề (eyebrow/kicker/overline) — đưa thông tin vào chính tiêu đề.'],
  'long-duration': ['INFO', 'Thời lượng chuyển động > 400ms trên UI — thường nên 150–250ms.'],
  'hover-no-media': ['INFO', ':hover có transform nhưng file không có @media (hover: hover) — màn cảm ứng sẽ bị "kẹt" hover.'],
};

function lineOf(text, index) {
  let n = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

function* walk(p) {
  const st = fs.statSync(p);
  if (st.isFile()) { yield p; return; }
  for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) yield* walk(path.join(p, e.name)); }
    else yield path.join(p, e.name);
  }
}

// Split CSS-ish text into {selector, body, start} blocks (flat, ignores nesting depth > 1 by treating
// the innermost braces as blocks — good enough for token/regex checks).
function cssBlocks(text) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) out.push({ selector: m[1].trim(), body: m[2], start: m.index + Math.max(0, m[1].search(/\S/)) });
  return out;
}

// Blank out CSS comments (keeping newlines so line numbers stay right) so a comment that merely
// MENTIONS `outline: none` is not reported. Waivers are read from the original text.
const stripCssComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

function lintFile(file, original, opts) {
  const findings = [];
  const ext = path.extname(file).toLowerCase();
  const isStyle = ext === '.css' || ext === '.scss';
  const text = isStyle ? stripCssComments(original) : original;
  const lines = original.split('\n');
  const add = (rule, index, extra = '') => {
    const [sev, msg] = RULES[rule];
    const line = lineOf(text, index);
    findings.push({ file, line, rule, severity: sev, message: msg + (extra ? ` (${extra})` : '') });
  };
  const scan = (rule, re, extra) => {
    for (const m of text.matchAll(re)) add(rule, m.index, typeof extra === 'function' ? extra(m) : extra);
  };

  scan('transition-all', /transition\s*:\s*all\b|transition-property\s*:\s*all\b|(?<![\w-])transition-all(?![\w-])/gi);
  scan('animate-layout', new RegExp(`transition(?:-property)?\\s*:[^;{}]*(?<![-\\w])(?:${LAYOUT_PROPS})(?![-\\w])`, 'gi'));
  scan('animate-layout', new RegExp(`(?<![\\w-])transition-\\[(?:${LAYOUT_PROPS})\\]`, 'gi'));
  scan('gradient-text', /background-clip\s*:\s*text|-webkit-background-clip\s*:\s*text|(?<![\w-])bg-clip-text(?![\w-])/gi);
  scan('purple-blue-gradient', /gradient\([^)]*(?:#(?:8b5cf6|7c3aed|a855f7|6366f1|4f46e5)|purple|violet|indigo)[^)]*(?:#(?:3b82f6|2563eb|06b6d4|0ea5e9)|blue|cyan)[^)]*\)|gradient\([^)]*(?:#(?:3b82f6|2563eb|06b6d4|0ea5e9)|blue|cyan)[^)]*(?:#(?:8b5cf6|7c3aed|a855f7|6366f1|4f46e5)|purple|violet|indigo)[^)]*\)|(?<![\w-])from-(?:indigo|violet|purple)-\d+[^"'`]*to-(?:blue|cyan|sky)-\d+/gi);
  scan('lorem-filler', /lorem ipsum|dolor sit amet|(?:feature|tính năng|dịch vụ)\s+(?:one|two|three|1|2|3)\b(?!\s*[:.]\d)|placeholder text|sample content/gi);
  scan('ai-indigo', new RegExp(AI_INDIGO_HEX.join('|'), 'gi'));
  scan('ai-indigo', /(?<![\w-])(?:bg|text|from|to|via|border|ring)-(?:indigo|violet|purple)-(?:400|500|600|700)(?![\w-])/g);
  // Emoji_Presentation / VS16 only: plain symbols such as © ™ → ✓ are typography, not emoji.
  if (!isStyle) scan('emoji-icon', /\p{Emoji_Presentation}|\p{Extended_Pictographic}️/gu);
  scan('outline-none', /outline\s*:\s*(?:none|0)\b(?!\s*\w)|(?<![\w:-])outline-none(?![\w-])/gi);
  scan('viewport-100vw', /(?:width|min-width|max-width)\s*:\s*100vw|(?<![\w-])w-screen(?![\w-])/gi);
  scan('side-stripe-border', /border-(?:left|right)\s*:\s*(?:[2-9]|\d{2,})px\s+solid|(?<![\w-])border-[lr]-(?:2|4|8)(?![\w-])/gi);
  scan('glass-blur', /backdrop-filter\s*:\s*blur|(?<![\w-])backdrop-blur(?:-\w+)?(?![\w-])/gi);
  scan('hard-shadow', /box-shadow\s*:\s*(?:inset\s+)?-?\d+px\s+-?\d+px\s+0(?:px)?\s+(?:-?\d+px\s+)?(?!\s*0)/gi);
  scan('placeholder-cdn', /(?:source\.unsplash\.com|images\.unsplash\.com|picsum\.photos|placehold\.co|placekitten\.com|via\.placeholder\.com)/gi);
  scan('scale-zero', /transform\s*:[^;{}]*scale\(\s*0\s*\)|(?<![\w-])scale-0(?![\w-])/gi);
  scan('ease-in-ui', /(?:transition|animation)[^;{}]*(?<![-\w])ease-in(?![-\w])|(?<![\w-])ease-in(?![\w-])(?=[^"'`]*["'`])/gi);
  scan('eyebrow', /class(?:Name)?\s*=\s*["'`{][^"'`]*\b(?:eyebrow|kicker|overline)\b/gi);
  scan('click-on-div', /<(?:div|span)\b[^>]*\bonClick\b(?![^>]*\b(?:role|tabIndex)\b)[^>]*>/g);

  // <img> without alt (multi-line tags)
  for (const m of text.matchAll(/<img\b[^>]*>/gi)) if (!/\balt\s*=|\balt(?=[\s/>])/i.test(m[0])) add('img-no-alt', m.index);

  // font-size < 12px
  for (const m of text.matchAll(/font-size\s*:\s*(\d+(?:\.\d+)?)(px|rem|em)\b/gi)) {
    const v = parseFloat(m[1]);
    const px = m[2].toLowerCase() === 'px' ? v : v * 16;
    if (px < 12) add('tiny-text', m.index, `${m[1]}${m[2]}`);
  }
  for (const m of text.matchAll(/(?<![\w-])text-\[(\d+(?:\.\d+)?)px\]/g)) if (parseFloat(m[1]) < 12) add('tiny-text', m.index, `${m[1]}px`);

  // line-height < 1.15 (unitless only; px/rem values are rarely meant as ratios)
  for (const m of text.matchAll(/line-height\s*:\s*(\d*\.?\d+)\s*(?=[;}\n"'])/gi)) {
    const v = parseFloat(m[1]);
    if (v > 0 && v < 1.15) add('tight-leading', m.index, `line-height ${m[1]}`);
  }
  for (const m of text.matchAll(/(?<![\w-])leading-(none|\[(0?\.\d+|1(?:\.0\d*)?)\])/g)) add('tight-leading', m.index, `leading-${m[1]}`);

  // letter-spacing deeper than -0.04em
  for (const m of text.matchAll(/letter-spacing\s*:\s*(-\d*\.?\d+)em/gi)) if (parseFloat(m[1]) < -0.04) add('deep-tracking', m.index, `${m[1]}em`);

  // uppercase + tracking in the same CSS block / same className string
  if (isStyle || ext === '.html' || ext === '.vue' || ext === '.svelte' || ext === '.astro') {
    for (const b of cssBlocks(text)) {
      if (/text-transform\s*:\s*uppercase/i.test(b.body) && /letter-spacing\s*:\s*0?\.(?:0[5-9]|[1-9]\d*)\w*em/i.test(b.body)) add('tracked-caps', b.start, b.selector.slice(0, 40));
    }
  }
  for (const m of text.matchAll(/class(?:Name)?\s*=\s*["'`{]([^"'`]*)["'`}]/g)) {
    if (/(?<![\w-])uppercase(?![\w-])/.test(m[1]) && /(?<![\w-])tracking-(?:wide|wider|widest)(?![\w-])/.test(m[1])) add('tracked-caps', m.index);
  }

  // durations > 400ms on transition shorthand
  for (const m of text.matchAll(/transition(?:-duration)?\s*:[^;{}]*?(\d+(?:\.\d+)?)(ms|s)\b/gi)) {
    const ms = m[2].toLowerCase() === 's' ? parseFloat(m[1]) * 1000 : parseFloat(m[1]);
    if (ms > 400) add('long-duration', m.index, `${m[1]}${m[2]}`);
  }

  // hover transform without hover media query
  if (isStyle && !/\(hover\s*:\s*hover\)/i.test(text)) {
    for (const b of cssBlocks(text)) if (/:hover/.test(b.selector) && /transform\s*:/.test(b.body)) { add('hover-no-media', b.start, b.selector.slice(0, 40)); break; }
  }

  // raw hex sprawl: hexes outside token blocks (css only)
  if (isStyle) {
    let n = 0;
    for (const b of cssBlocks(text)) {
      if (/^(?::root|html|body|\[data-theme|\.dark\b|\.light\b|\*)/i.test(b.selector.replace(/^@[^{]+/, ''))) continue;
      if (/--[\w-]+\s*:/.test(b.body) && !/(?:color|background|border|fill|stroke|shadow)\s*:/.test(b.body)) continue;
      n += (b.body.match(/#[0-9a-f]{3,8}\b/gi) || []).length;
    }
    if (n > 12) add('raw-hex-sprawl', 0, `${n} mã màu thô`);
  }

  // Vietnamese support
  if (opts.lang === 'vi') {
    for (const f of NO_VN_FONTS) {
      const re = new RegExp(`(?:font-family\\s*:[^;{}]*|family=)["']?${f.replace(/ /g, '[ +]')}(?![\\w ])`, 'gi');
      scan('no-vn-font', re, f);
    }
    scan('locale-default', /\.toLocaleString\(\s*\)|\.toLocale(?:Date|Time)String\(\s*\)|toLocale\w*String\(\s*['"]en-US['"]/g);
  }

  // waivers
  const waived = new Set();
  const bad = [];
  lines.forEach((ln, i) => {
    const m = ln.match(/designkit-ignore\s*:\s*([\w\s,-]+?)(?:\s*--\s*(\S.*?))?\s*(?:\*\/|-->|$)/);
    if (!m) return;
    const ids = m[1].split(/[\s,]+/).filter(Boolean);
    if (!m[2]) { bad.push({ file, line: i + 1, rule: 'waiver-no-reason', severity: 'WARN', message: `Waiver ${ids.join(',')} thiếu "-- lý do" nên KHÔNG có hiệu lực.` }); return; }
    for (const id of ids) { waived.add(`${id}@${i + 1}`); waived.add(`${id}@${i + 2}`); }
  });
  const seen = new Set();
  const kept = findings.filter((f) => {
    const key = `${f.rule}@${f.line}`;
    if (waived.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { findings: kept.concat(bad), text };
}

function projectChecks(files) {
  const out = [];
  const all = files.map((f) => f.text).join('\n');
  const hasOutlineNone = files.find((f) => /outline\s*:\s*(?:none|0)\b/i.test(f.text));
  if (hasOutlineNone && !/:focus-visible|focus-visible:/.test(all)) {
    const idx = hasOutlineNone.text.search(/outline\s*:\s*(?:none|0)\b/i);
    out.push({ file: hasOutlineNone.file, line: lineOf(hasOutlineNone.text, idx), rule: 'no-focus-visible', severity: 'FAIL', message: RULES['no-focus-visible'][1] });
  }
  const motion = files.find((f) => /@keyframes|animation\s*:|transition\s*:\s*[^;{}]*\d+m?s/i.test(f.text));
  if (motion && !/prefers-reduced-motion|motion-reduce:|motion-safe:/.test(all)) {
    const idx = motion.text.search(/@keyframes|animation\s*:|transition\s*:/i);
    out.push({ file: motion.file, line: lineOf(motion.text, idx), rule: 'no-reduced-motion', severity: 'FAIL', message: RULES['no-reduced-motion'][1] });
  }
  return out;
}

export function lintPaths(paths, opts = {}) {
  const o = { lang: 'vi', ...opts };
  const files = [];
  const findings = [];
  for (const p of paths) {
    for (const f of walk(p)) {
      if (!EXTS.has(path.extname(f).toLowerCase()) || /\.min\./.test(f)) continue;
      if (fs.statSync(f).size > MAX_BYTES) continue;
      const text = fs.readFileSync(f, 'utf8');
      const r = lintFile(f, text, o);
      findings.push(...r.findings);
      files.push({ file: f, text: /\.s?css$/i.test(f) ? stripCssComments(text) : text });
    }
  }
  // Project-level checks need the whole project; a single-file run (the edit hook) must skip them.
  if (o.projectChecks !== false) findings.push(...projectChecks(files));
  const order = { FAIL: 0, WARN: 1, INFO: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity] || a.file.localeCompare(b.file) || a.line - b.line);
  const count = (s) => findings.filter((f) => f.severity === s).length;
  return { scanned: files.length, findings, summary: { fail: count('FAIL'), warn: count('WARN'), info: count('INFO') } };
}

function main(argv) {
  const args = argv.slice(2);
  const flag = (n) => args.includes(n);
  const val = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const lang = val('--lang') || 'vi';
  const paths = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--lang');
  if (!paths.length) { console.error('Usage: designlint.mjs <file-or-dir>... [--json] [--strict] [--lang vi|en] [--no-fail]'); process.exit(2); }
  for (const p of paths) if (!fs.existsSync(p)) { console.error(`Không thấy đường dẫn: ${p}`); process.exit(2); }
  const res = lintPaths(paths, { lang });
  if (flag('--json')) console.log(JSON.stringify(res, null, 2));
  else {
    for (const f of res.findings) console.log(`${f.severity.padEnd(4)} ${f.rule.padEnd(20)} ${f.file}:${f.line}  ${f.message}`);
    console.log(`\nQuét ${res.scanned} tệp — FAIL ${res.summary.fail} · WARN ${res.summary.warn} · INFO ${res.summary.info}`);
  }
  const failing = res.summary.fail > 0 || (flag('--strict') && res.summary.warn > 0);
  process.exit(failing && !flag('--no-fail') ? 1 : 0);
}

import { fileURLToPath } from 'node:url';
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv);
