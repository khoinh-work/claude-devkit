// Tự động hoá designkit: hook nhận việc giao diện (UserPromptSubmit), cổng duyệt (PreToolUse chặn sửa tệp giao diện khi
// phiên chưa hỏi duyệt; PostToolUse AskUserQuestion/ExitPlanMode ghi marker), và phạm vi lint mở rộng (.js/.ts mang CSS,
// `include` trong .claude/designkit.json).
import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const PLUGIN = path.join(root, 'plugins/designkit');
const NHAN = path.join(PLUGIN, 'scripts/designkit-nhan-viec.mjs');
const CONG = path.join(PLUGIN, 'scripts/designkit-cong-duyet.mjs');
const LINT = path.join(PLUGIN, 'scripts/design-lint-hook.mjs');

const tmps = [];
after(() => tmps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'designkit-cong-')); tmps.push(d); return d; };

function run(script, input, env = {}) {
  const r = spawnSync(process.execPath, [script], {
    input: typeof input === 'string' ? input : JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, DESIGNKIT_HOOK: '', DESIGNKIT_GATE: '', DESIGNKIT_NHAN: '', ...env },
  });
  return { status: r.status, out: r.stdout, json: r.stdout ? JSON.parse(r.stdout) : null };
}

// ---------- A1: nhận việc ----------
test('nhận việc: câu về giao diện → có lời nhắc designkit; câu không liên quan → im lặng', () => {
  const d = tmp();
  for (const cau of ['làm đẹp dashboard doanh thu', 'giao diện còn khô khan, cứng nhắc', 'Sửa CSS nút gửi', 'thêm hiệu ứng khi AI trả lời', 'redesign the settings page']) {
    const r = run(NHAN, { prompt: cau, cwd: d });
    assert.equal(r.status, 0);
    assert.equal(r.json?.hookSpecificOutput?.hookEventName, 'UserPromptSubmit', cau);
    assert.match(r.json.hookSpecificOutput.additionalContext, /designkit:design/);
    assert.match(r.json.hookSpecificOutput.additionalContext, /AskUserQuestion/);
  }
  for (const cau of ['sửa câu SQL đếm nhân sự', 'commit đi', 'tuỳ chọn xuất Excel', 'build lại server', '']) {
    assert.equal(run(NHAN, { prompt: cau, cwd: d }).out, '', `phải im lặng: "${cau}"`);
  }
});

test('nhận việc: công tắc tắt + stdin rác → im lặng, exit 0', () => {
  const d = tmp();
  assert.equal(run(NHAN, { prompt: 'làm đẹp giao diện', cwd: d }, { DESIGNKIT_NHAN: 'off' }).out, '');
  fs.mkdirSync(path.join(d, '.claude'));
  fs.writeFileSync(path.join(d, '.claude', 'designkit.off'), '');
  assert.equal(run(NHAN, { prompt: 'làm đẹp giao diện', cwd: d }).out, '');
  for (const s of ['không phải json', '', '{}']) assert.equal(run(NHAN, s).status, 0);
});

// ---------- A2: cổng duyệt ----------
function moiTruong() {
  const d = tmp();
  const state = path.join(d, 'state');
  fs.mkdirSync(path.join(d, 'src'));
  return { d, env: { DESIGNKIT_STATE_DIR: state }, state };
}
const truocSua = (file, sid = 'phien-1', ti = {}) => ({ hook_event_name: 'PreToolUse', tool_name: 'Edit', session_id: sid, tool_input: { file_path: file, ...ti } });
const daHoi = (sid = 'phien-1', tool = 'AskUserQuestion') => ({ hook_event_name: 'PostToolUse', tool_name: tool, session_id: sid, tool_input: {} });
const laChan = (r) => r.json?.hookSpecificOutput?.permissionDecision === 'deny';

test('cổng duyệt: sửa .tsx khi phiên chưa hỏi → chặn có lý do; hỏi xong → cho qua; phiên khác vẫn bị chặn', () => {
  const { d, env } = moiTruong();
  const f = path.join(d, 'src', 'App.tsx');
  fs.writeFileSync(f, 'export const A = () => <div/>;');
  const r1 = run(CONG, truocSua(f), env);
  assert.equal(r1.status, 0);
  assert.ok(laChan(r1), 'phải chặn khi chưa hỏi duyệt');
  assert.equal(r1.json.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.match(r1.json.hookSpecificOutput.permissionDecisionReason, /AskUserQuestion/);
  assert.equal(run(CONG, daHoi(), env).out, '', 'ghi marker thì không in gì');
  assert.equal(run(CONG, truocSua(f), env).out, '', 'đã hỏi duyệt → cho qua');
  assert.ok(laChan(run(CONG, truocSua(f, 'phien-2'), env)), 'marker là theo phiên');
});

test('cổng duyệt: ExitPlanMode (kế hoạch đã duyệt) cũng mở cổng', () => {
  const { d, env } = moiTruong();
  const f = path.join(d, 'src', 'x.css');
  fs.writeFileSync(f, '.x{}');
  assert.ok(laChan(run(CONG, truocSua(f, 'p'), env)));
  run(CONG, daHoi('p', 'ExitPlanMode'), env);
  assert.equal(run(CONG, truocSua(f, 'p'), env).out, '');
});

test('cổng duyệt: không chặn tệp không phải giao diện, tài liệu, test; .ts mang CSS (kể cả tệp mới qua Write) thì chặn', () => {
  const { d, env } = moiTruong();
  const logic = path.join(d, 'src', 'tinh.ts');
  fs.writeFileSync(logic, 'export const cong = (a: number, b: number) => a + b;');
  for (const f of [logic, path.join(d, 'README.md'), path.join(d, 'docs', 'a.html'), path.join(d, 'src', 'App.test.tsx'), path.join(d, 'tests', 'x.css')]) {
    assert.equal(run(CONG, truocSua(f), env).out, '', `không được chặn ${f}`);
  }
  const coCss = path.join(d, 'src', 'kieu.ts');
  fs.writeFileSync(coCss, "export const S = '.a{transition: opacity .2s}';");
  assert.ok(laChan(run(CONG, truocSua(coCss), env)), '.ts có CSS là tệp giao diện');
  const moi = path.join(d, 'src', 'moi.ts');
  assert.ok(laChan(run(CONG, { ...truocSua(moi), tool_name: 'Write', tool_input: { file_path: moi, content: 'el.style.cssText = "color:red"' } }, env)), 'tệp mới: xét nội dung sắp ghi');
});

test('cổng duyệt: vendor/ bị bỏ qua, trừ tệp có trong include của .claude/designkit.json', () => {
  const { d, env } = moiTruong();
  fs.mkdirSync(path.join(d, 'public', 'vendor'), { recursive: true });
  const ngoai = path.join(d, 'public', 'vendor', 'thu-vien.js');
  const nha = path.join(d, 'public', 'vendor', 'aiierp-khung.js');
  fs.writeFileSync(ngoai, 'var a=1;');
  fs.writeFileSync(nha, 'var a=1;');
  assert.equal(run(CONG, truocSua(nha), env).out, '');
  fs.mkdirSync(path.join(d, '.claude'));
  fs.writeFileSync(path.join(d, '.claude', 'designkit.json'), JSON.stringify({ include: ['public/vendor/aiierp-*.js'] }));
  assert.ok(laChan(run(CONG, truocSua(nha), env)), 'include gọi đích danh → là tệp giao diện');
  assert.equal(run(CONG, truocSua(ngoai), env).out, '', 'tệp vendor khác vẫn bỏ qua');
});

test('cổng duyệt: công tắc tắt, stdin rác, thiếu session/file → không chặn, exit 0', () => {
  const { d, env } = moiTruong();
  const f = path.join(d, 'src', 'App.tsx');
  fs.writeFileSync(f, '<div/>');
  assert.equal(run(CONG, truocSua(f), { ...env, DESIGNKIT_GATE: 'off' }).out, '');
  fs.mkdirSync(path.join(d, '.claude'));
  fs.writeFileSync(path.join(d, '.claude', 'designkit.off'), '');
  assert.equal(run(CONG, truocSua(f), env).out, '');
  for (const s of ['rác', '', '{}', JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: {} })]) {
    const r = run(CONG, s, env);
    assert.equal(r.status, 0);
    assert.equal(r.out, '');
  }
});

test('cổng duyệt: marker cũ hơn 7 ngày bị dọn khi ghi marker mới', () => {
  const { env, state } = moiTruong();
  fs.mkdirSync(state, { recursive: true });
  const cu = path.join(state, 'cu.json');
  fs.writeFileSync(cu, '{}');
  const tam = new Date(Date.now() - 8 * 24 * 3600 * 1000);
  fs.utimesSync(cu, tam, tam);
  run(CONG, daHoi('moi'), env);
  assert.ok(!fs.existsSync(cu));
  assert.ok(fs.existsSync(path.join(state, 'moi.json')));
});

// ---------- A3: phạm vi lint ----------
test('lint tự động: .ts mang CSS và tệp vendor có include được lint; .ts thuần logic im lặng', () => {
  const d = tmp();
  const css = path.join(d, 'kieu.ts');
  fs.writeFileSync(css, "export const S = `.a{transition: all 1s}`;");
  const logic = path.join(d, 'tinh.ts');
  fs.writeFileSync(logic, 'export const all = 1;');
  const edit = (f) => ({ tool_name: 'Edit', cwd: d, tool_input: { file_path: f } });
  assert.match(run(LINT, edit(css)).json.hookSpecificOutput.additionalContext, /transition-all/);
  assert.equal(run(LINT, edit(logic)).out, '');
  fs.mkdirSync(path.join(d, 'vendor'));
  const nha = path.join(d, 'vendor', 'aiierp-x.js');
  fs.writeFileSync(nha, "var s='.a{transition:all 1s}';");
  assert.equal(run(LINT, edit(nha)).out, '', 'vendor bị bỏ qua khi chưa include');
  fs.mkdirSync(path.join(d, '.claude'));
  fs.writeFileSync(path.join(d, '.claude', 'designkit.json'), JSON.stringify({ include: ['vendor/aiierp-*.js'] }));
  assert.match(run(LINT, edit(nha)).json.hookSpecificOutput.additionalContext, /transition-all/);
});

test('hooks.json khai đủ: lint sau sửa, ghi marker sau AskUserQuestion/ExitPlanMode, cổng trước sửa, nhận việc', () => {
  const hj = JSON.parse(fs.readFileSync(path.join(PLUGIN, 'hooks/hooks.json'), 'utf8')).hooks;
  const tim = (ev, matcher, script) =>
    (hj[ev] || []).some((h) => (h.matcher ?? '') === matcher && h.hooks.some((x) => x.args[0] === `\${CLAUDE_PLUGIN_ROOT}/scripts/${script}`));
  assert.ok(tim('PostToolUse', 'Edit|Write|MultiEdit', 'design-lint-hook.mjs'));
  assert.ok(tim('PostToolUse', 'AskUserQuestion|ExitPlanMode', 'designkit-cong-duyet.mjs'));
  assert.ok(tim('PreToolUse', 'Edit|Write|MultiEdit', 'designkit-cong-duyet.mjs'));
  assert.ok(tim('UserPromptSubmit', '', 'designkit-nhan-viec.mjs'));
  for (const s of ['design-lint-hook.mjs', 'designkit-cong-duyet.mjs', 'designkit-nhan-viec.mjs', 'tep-giao-dien.mjs']) {
    assert.ok(fs.existsSync(path.join(PLUGIN, 'scripts', s)), s);
  }
});
