---
name: design-md
description: Creates, documents or validates a project's DESIGN.md (Google design.md format) — the single source of truth for colours, type, radii, spacing and components — and generates tokens.css from it, including per-customer brand overlays for demos. Use when a project has no design system file, the user says "tạo DESIGN.md / hệ thiết kế / token / bảng màu / đổi thương hiệu theo khách", or colours and fonts are scattered through component code.
argument-hint: "[create | document | check | brand <customer>]"
---

# design-md — một nguồn sự thật cho hệ thiết kế

Chế độ: `$ARGUMENTS` (mặc định `document` nếu dự án đã có giao diện, `create` nếu chưa).
`<kit>` = `${CLAUDE_PLUGIN_ROOT}/skills/design`. Đọc `<kit>/references/design-md.md` trước khi làm (định dạng, các điểm dễ sai, quy trình).

Ghi chú an toàn: chỉ ghi `DESIGN.md`, `tokens*.css` và `base.css` ở nơi người dùng đồng ý; **không** ghi `.env`; không đổi CSS của component trong lượt này trừ khi được bảo ("áp token" là một việc riêng).

## `document` — ghi lại cái đang chạy

1. Tìm nguồn màu/chữ thật: `:root`/biến CSS, `tailwind.config.*`, theme của thư viện UI, tệp CSS chính, font đã nạp (`<link>`, `@font-face`).
2. **Đề xuất** nội dung DESIGN.md phản ánh *đúng cái đang có* (không "làm đẹp" trong lúc ghi). Dùng `<kit>/templates/DESIGN.template.md` làm khung; thêm token từ mã, ghi chú chỗ mã mâu thuẫn nhau (3 xám khác nhau cho cùng một việc…).
3. Lập danh sách **sai lệch** đáng chú ý: màu thô ngoài token, font thiếu subset `vietnamese`, tương phản không đạt, nhiều bán kính cho cùng một cấp.
4. Cho người dùng duyệt bản đề xuất **trên màn hình câu hỏi lựa chọn** (`AskUserQuestion`, `<kit>/references/duyet.md`):
   mỗi quyết định token có tranh cãi (màu nào là màu nhấn, gộp 3 xám thành 1, phông chính) là một câu có `preview`;
   chưa có câu trả lời thì không ghi tệp → ghi `DESIGN.md` → `node "<kit>/scripts/tokens.mjs" check DESIGN.md`.
5. Chỉ khi người dùng muốn: sinh `tokens.css` (`css … --out`) và đề xuất kế hoạch thay màu thô bằng `var(--…)` (việc riêng, có thể giao `/designkit:design`).

## `create` — hệ mới

Hỏi **một lần** bằng `AskUserQuestion` (có lựa chọn gợi ý, người dùng vẫn gõ "Khác" được): sản phẩm làm gì và cho ai · chế độ chính (thường Operate) · màu thương hiệu nếu có · môi trường dùng (bàn làm việc/phòng họp/điện thoại). Bản nháp token xong → duyệt lần nữa (bảng màu/phông trong `preview`) trước khi ghi tệp. Điền template theo `references/app-screens.md` §10 (bản sắc), `references/vietnamese.md` (phông có subset Việt), `references/floor.md` (tương phản). Rồi `check` → `css` → hướng dẫn nạp `tokens.css` + `base.css` trước CSS ứng dụng.

## `check` — kiểm

`node "<kit>/scripts/tokens.mjs" check DESIGN.md [--strict]`. Lỗi (tham chiếu hỏng) bắt buộc 0; mỗi cảnh báo sửa hoặc nêu lý do. Có thể *đề nghị* chạy thêm bộ lint chính thức của Google (`npx -p @google/design.md@0.4.0 designmd lint DESIGN.md`) — **tải gói từ npm**, chỉ chạy khi người dùng đồng ý.

## `brand <khách>` — thương hiệu theo khách (presale)

1. Chỉ dùng **tài sản chính khách đó cấp** (logo, màu, font). Không lấy từ website khách khác; không chép DESIGN.md của một thương hiệu thật trong kho mẫu công khai.
2. Đưa phần *khác* gốc (màu nhấn, phông, logo, chỗ đặt) lên `AskUserQuestion` có `preview` để duyệt, rồi tạo `DESIGN.<khách>.md` chỉ chứa phần đó. Kiểm `check` (tương phản nền nút ↔ chữ **của khách này**; nếu không đạt thì tách `accent` và `accent-ink`).
3. `node "<kit>/scripts/tokens.mjs" css DESIGN.<khách>.md --scope '[data-brand="<khách>"]' --out tokens.<khách>.css`; đặt `data-brand` trên `<html>`. Component không đổi.
4. Trước khi giao: tìm tên khách khác trong `src/`, `public/`, `docs/` (`references/presale.md` §1).

## Kết thúc

Báo: tệp đã ghi · kết quả `check` (số lỗi/cảnh báo) · những gì suy từ mã chưa chạy · việc tiếp theo đề xuất (áp token vào component, thêm chế độ tối nếu khách cần).
