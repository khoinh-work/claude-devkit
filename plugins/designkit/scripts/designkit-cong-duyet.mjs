#!/usr/bin/env node
// Cổng duyệt designkit — hai vai trong một tệp, phân theo `hook_event_name`:
//
//   PostToolUse (AskUserQuestion | ExitPlanMode): phiên vừa đưa đề xuất cho người dùng chọn/duyệt → ghi marker
//     <thư mục trạng thái>/<session_id>.json. Thư mục: DESIGNKIT_STATE_DIR, mặc định ~/.claude/designkit-state.
//   PreToolUse (Edit | Write | MultiEdit): tệp đích là tệp giao diện (scripts/tep-giao-dien.mjs), không thuộc diện miễn
//     (tài liệu, test, fixture), mà phiên CHƯA có marker → từ chối (permissionDecision "deny") kèm lý do.
//
// Giới hạn (ghi rõ để không ai tin quá mức): hook chỉ biết phiên ĐÃ hỏi người dùng ít nhất một lần, không biết câu hỏi
// đó có đúng chủ đề hay người dùng đã chọn gì. Nó chặn lỗi "quên hỏi", không thay được kỷ luật của references/duyet.md.
// Lỗi nội bộ → cho qua (không bao giờ chặn nhầm vì hook hỏng).
// Tắt: DESIGNKIT_GATE=off (hoặc DESIGNKIT_HOOK=off), hoặc tệp `.claude/designkit.off` ở thư mục cha của tệp đích.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { laTepGiaoDien, mienCongDuyet, biTat } from './tep-giao-dien.mjs';

const BAY_NGAY = 7 * 24 * 3600 * 1000;

export function thuMucTrangThai() {
  return process.env.DESIGNKIT_STATE_DIR || path.join(os.homedir(), '.claude', 'designkit-state');
}
const tenMarker = (sid) => path.join(thuMucTrangThai(), String(sid).replace(/[^\w.-]/g, '_') + '.json');

function readStdin() {
  return new Promise((resolve) => {
    let d = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => (d += c));
    process.stdin.on('end', () => resolve(d));
    process.stdin.on('error', () => resolve(''));
  });
}

function donMarkerCu(dir) {
  try {
    const now = Date.now();
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      try { if (now - fs.statSync(p).mtimeMs > BAY_NGAY) fs.rmSync(p, { force: true }); } catch { /* bỏ qua */ }
    }
  } catch { /* bỏ qua */ }
}

function ghiMarker(input) {
  const sid = input.session_id;
  if (!sid) return;
  const dir = thuMucTrangThai();
  fs.mkdirSync(dir, { recursive: true });
  donMarkerCu(dir);
  fs.writeFileSync(tenMarker(sid), JSON.stringify({ luc: new Date().toISOString(), cong_cu: input.tool_name }));
}

function noiDungSapGhi(ti) {
  if (!ti) return '';
  const phan = [ti.content, ti.new_string];
  if (Array.isArray(ti.edits)) for (const e of ti.edits) phan.push(e?.new_string);
  return phan.filter((x) => typeof x === 'string').join('\n');
}

function kiemTruocKhiSua(input) {
  const target = input?.tool_input?.file_path;
  if (typeof target !== 'string' || !target) return;
  const abs = path.resolve(input.cwd || process.cwd(), target);
  if (biTat(abs, ['DESIGNKIT_GATE', 'DESIGNKIT_HOOK'])) return;
  if (mienCongDuyet(abs)) return;
  if (!laTepGiaoDien(abs, noiDungSapGhi(input.tool_input))) return;
  if (input.session_id && fs.existsSync(tenMarker(input.session_id))) return;
  const lyDo =
    `designkit: CHẶN sửa tệp giao diện ${path.basename(abs)} — phiên này chưa qua cổng duyệt. ` +
    'Trước khi sửa giao diện: chụp hiện trạng (shot.mjs), đưa đề xuất (và các phương án đã tự chấm nếu là lựa chọn thẩm mỹ) ' +
    'lên AskUserQuestion theo references/duyet.md, chờ người dùng chọn rồi mới sửa đúng phần đã chọn. ' +
    'Người dùng muốn tắt cổng: DESIGNKIT_GATE=off hoặc tạo .claude/designkit.off.';
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: lyDo } }));
}

async function main() {
  let input;
  try { input = JSON.parse(await readStdin()); } catch { return; }
  if (!input || typeof input !== 'object') return;
  const ev = input.hook_event_name;
  const tool = input.tool_name;
  if (ev === 'PostToolUse' && (tool === 'AskUserQuestion' || tool === 'ExitPlanMode')) return ghiMarker(input);
  if (ev === 'PreToolUse' && (tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit')) return kiemTruocKhiSua(input);
}

main().catch((e) => {
  process.stderr.write(`[designkit] cong-duyet hook internal error: ${e.stack || e}\n`);
  process.exit(0);
});
