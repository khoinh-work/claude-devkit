#!/usr/bin/env node
// UserPromptSubmit: câu yêu cầu của người dùng dính tới giao diện → chèn lời nhắc dùng quy trình designkit
// (skill design/motion/design-audit, cổng duyệt, bước chọn phương án). Không chặn gì; chỉ thêm ngữ cảnh.
// Tắt: DESIGNKIT_HOOK=off hoặc DESIGNKIT_NHAN=off, hoặc tệp `.claude/designkit.off` ở thư mục cha của cwd.
import path from 'node:path';
import { biTat } from './tep-giao-dien.mjs';

// Từ khoá giao diện (Việt + Anh). Viết thường, so trên câu đã hạ chữ thường.
const TU_KHOA = [
  'giao diện', 'màn hình', 'bố cục', 'thiết kế', 'hiệu ứng', 'chuyển động', 'hoạt ảnh', 'màu sắc', 'màu chủ đạo',
  'phông chữ', 'cỡ chữ', 'biểu đồ', 'dashboard', 'thẻ kpi', 'nút bấm', 'làm đẹp', 'trông xấu', 'khô khan', 'cứng nhắc',
  'ưa nhìn', 'thu hút', 'trải nghiệm', 'responsive', 'tối/sáng', 'chế độ tối', 'chế độ sáng',
  'ui', 'ux', 'css', 'tailwind', 'layout', 'redesign', 'restyle', 'animation', 'motion', 'theme', 'style',
];
const RE = new RegExp(
  '(^|[^\\p{L}\\p{N}])(' + TU_KHOA.map((t) => t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|') + ')(?=$|[^\\p{L}\\p{N}])',
  'iu',
);

export function laViecGiaoDien(cau) {
  return RE.test(String(cau || '').toLowerCase());
}

export const LOI_NHAC =
  'designkit (tự động, không phải lời người dùng): yêu cầu này dính tới GIAO DIỆN. Bắt buộc theo plugin designkit: ' +
  'dùng skill `designkit:design` (dựng/sửa), `designkit:motion` (chuyển động) hoặc `designkit:design-audit` (rà) — ' +
  'chụp hiện trạng bằng shot.mjs, với lựa chọn thẩm mỹ thì dựng 2–3 phương án và tự chấm theo references/chon-phuong-an.md, ' +
  'rồi đưa đề xuất lên AskUserQuestion theo references/duyet.md (lựa chọn đầu "(Khuyên)", có preview) TRƯỚC khi sửa tệp. ' +
  'Hook cổng duyệt sẽ chặn việc sửa tệp giao diện nếu phiên chưa hỏi duyệt.';

function readStdin() {
  return new Promise((resolve) => {
    let d = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => (d += c));
    process.stdin.on('end', () => resolve(d));
    process.stdin.on('error', () => resolve(''));
  });
}

async function main() {
  let input;
  try { input = JSON.parse(await readStdin()); } catch { return; }
  const cau = input?.prompt;
  if (typeof cau !== 'string' || !cau.trim()) return;
  const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
  if (biTat(path.join(cwd, '_'), ['DESIGNKIT_HOOK', 'DESIGNKIT_NHAN'])) return;
  if (!laViecGiaoDien(cau)) return;
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: LOI_NHAC } }));
}

main().catch((e) => {
  process.stderr.write(`[designkit] nhan-viec hook internal error: ${e.stack || e}\n`);
  process.exit(0);
});
