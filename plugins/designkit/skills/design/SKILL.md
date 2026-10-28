---
name: design
description: Builds or restyles a user interface so it looks designed, not generated — ERP/admin/dashboard screens first (Operate mode), landing pages and docs second (Persuade/Read). Enforces a hard floor (accessibility, no AI-slop tells, Vietnamese-ready type and number formats), a project DESIGN.md as locked system, and a look-and-fix loop on real screenshots. Use when the user asks to build, design, redesign, restyle, polish or lay out any page, screen, form, table, dashboard or component, or says "giao diện", "màn hình", "thiết kế UI", "trông còn xấu/giống AI", "làm đẹp". Not for backend-only work.
argument-hint: "<what to build or fix> [operate|persuade|read]"
---

# design — dựng giao diện có chủ đích

Yêu cầu: `$ARGUMENTS`. Đường dẫn kit: `${CLAUDE_PLUGIN_ROOT}/skills/design` (gọi là `<kit>` dưới đây).
Chạy script bằng `node "<kit>/scripts/…"`. Mọi tham chiếu nạp **theo nhu cầu**, không đọc hết.

Thước đo là **người dùng làm được việc của họ, nhìn thấy thật** — không phải "lint xanh".

## 0. Cỡ việc (theo luật devkit)

- **Nhỏ** (chỉnh một thuộc tính, một nút, một cỡ chữ): làm thẳng, theo token sẵn có, chạy `designlint` lên tệp đã sửa. Bỏ qua các bước còn lại.
- **Vừa** (một màn hình/thành phần): chạy cả quy trình dưới đây, tự làm.
- **Lớn** (hệ thiết kế mới, nhiều màn, đổi thương hiệu): dùng `/devkit:spec` chốt phạm vi trước; **đề xuất trước, code sau** (luật workspace §3.3 cho tính năng lớn).

## 1. Đọc dự án (trước mọi thứ)

1. Có `DESIGN.md` ở gốc dự án / gần tệp đang sửa? → **đọc, coi là hệ đã khoá**; chỉ dùng token của nó. Không có → xem bước 6 (đề xuất tạo).
2. Stack: `package.json`, `tailwind.config`, `:root`/biến CSS đang có, font đã nạp, thư viện UI/animation đã dùng. **Giữ stack và token hiện có**; không di trú framework/CSS trong một lượt giao diện.
3. Nếu là sửa màn hình đã có: **chụp trước** (`shot.mjs`) vào `.designkit/before/` và chạy `designlint` — để so sánh trước/sau, và để biết cái gì phải sống sót (route, form, dữ liệu, hành vi).
4. Quy ước workspace liên quan: dữ liệu mẫu là của chính khách; **không dùng dữ liệu/màu/logo khách A cho khách B** (`references/presale.md`).

## 2. Chọn chế độ — một dòng

`Operate` (làm việc: ERP, dashboard, form, bảng) · `Persuade` (thuyết phục: landing, giới thiệu) · `Read` (đọc: tài liệu) · `Experience` (showcase). Theo **bề mặt đang làm**, không theo sản phẩm. Ghi vào dòng đầu bản tóm tắt. Chi tiết: `<kit>/references/modes.md`.

Mặc định của kit là **Operate**: đọc `<kit>/references/app-screens.md`.
Persuade: đọc phần "hướng thiết kế" trong `modes.md`. Read: đọc `modes.md` bảng mặc định.

## 3. Tóm tắt thiết kế (viết ra, ngắn — người dùng đổi hướng được ở đây)

```
Chế độ · Câu hỏi của màn hình (một dòng) · Việc hay làm nhất (cách một cú bấm) ·
Bản sắc (một thứ chỉ sản phẩm/khách này có) · Token dùng (từ DESIGN.md) ·
Dữ liệu mẫu (tệp nào, tổng khớp thế nào) · Trạng thái sẽ làm: tải/rỗng/lỗi/biên
```

Dữ liệu mơ hồ hoặc thiếu sự thật cần để làm (con số thật, logo, ảnh)? **Hỏi một lần** những thứ không
thể suy ra; không bịa số liệu, lời chứng thực, logo (Floor F9).

## 4. Dựng

- **Token trước**: nạp `tokens.css` (sinh từ DESIGN.md) rồi `base.css`. Component chỉ đọc `var(--…)`. Chưa có DESIGN.md → bước 6.
- **Khung rồi nội dung**: vỏ ứng dụng (tên sản phẩm + phạm vi) → khối mang câu hỏi của màn → phần còn lại. Mẫu chuẩn chạy được: `<kit>/templates/operate-example.html`.
- **Dữ liệu từ một tệp mẫu**; tổng tính từ dòng; số/ngày/tiền qua `Intl` `vi-VN` (`references/vietnamese.md`).
- **Đủ năm trạng thái** với tham số `?state=loading|empty|error|edge` (`references/states.md`) — chưa có = chưa xong.
- **Chữ**: chỉ họ chữ có subset `vietnamese`; `line-height` ≥ 1.4 thân bài (≥ 1.2 tiêu đề).
- **Chuyển động**: gần như không trong Operate; CSS trước; đọc `references/motion.md` hoặc gọi `/designkit:motion` nếu thêm.
- Phụ thuộc mới (thư viện UI/hiệu ứng, font): ghi vào DESIGN.md mục *Phụ thuộc hiệu ứng* và kiểm giấy phép (`references/libraries.md`).
- Dùng Edit/Write để sửa tệp. Không commit, không đẩy, không triển khai trừ khi được yêu cầu.

## 5. Cổng — chạy thật, trích kết quả

```bash
node "<kit>/scripts/designlint.mjs" <tệp-hoặc-thư-mục-đã-sửa>        # FAIL phải về 0; WARN phải sửa hoặc ghi designkit-ignore kèm lý do thật
node "<kit>/scripts/tokens.mjs" check DESIGN.md                        # nếu đã sửa DESIGN.md
node "<kit>/scripts/shot.mjs" <url-hoặc-tệp.html> --out .designkit/shots   # 1440 / 768 / 390; lặp cho từng ?state=
```

- `shot.mjs` cần Chrome/Edge có sẵn và Node ≥ 22; thiếu trình duyệt → dùng công cụ trình duyệt khác bạn có (Claude in Chrome / built-in browser) để chụp 3 độ rộng, và **nói rõ** `shot` không chạy.
- Dev server: lần kiểm cuối chạy trên **bản build production** (`vite build && vite preview`), vì bundler đổi kết quả (có trường hợp mất `backdrop-filter`).
- Mọi `FAIL` và `LỖI` phải về 0. Mỗi `WARN`/`CẢNH BÁO`: sửa, hoặc bảo vệ được trong một câu trước một nhà thiết kế.

## 6. Nhìn

Mở **từng** ảnh bằng công cụ Read — "đo sạch" chưa phải "đẹp" (`references/critique.md`). Sau đó:

- Việc Vừa: tự chấm bằng thang trong `critique.md`, sửa ba điểm yếu nhất, chụp lại. **Tối đa 2 vòng.**
- Việc có rủi ro (màn khách xem, màn dính tiền/duyệt/xoá dữ liệu) hoặc người dùng đòi rà: gọi agent **`designkit:design-reviewer`** (ngữ cảnh mới; chỉ đưa ảnh, đầu ra lint/shot, DESIGN.md, câu hỏi của màn — **không** đưa lý giải của bạn). Mỗi BLOCK phải kèm bằng chứng; sửa BLOCK, đẩy phần còn lại vào `docs/BACKLOG.md`.

Chưa có DESIGN.md và dự án sẽ có nhiều màn → đề xuất `/designkit:design-md` ngay sau lượt này (một dòng, không ép).

## 7. Báo cáo (ngắn)

Nêu: chế độ + câu hỏi của màn hình; token/DESIGN.md dùng; **kết quả lệnh đã chạy** (`FAIL x · WARN y`, ảnh đã mở); trạng thái đã kiểm; phần *suy từ mã, chưa chạy*; dữ liệu mẫu cần khách xác nhận; phụ thuộc/giấy phép mới. Không khẳng định điều chưa chạy.

## Tệp trong kit

| Tệp | Khi nào đọc |
|---|---|
| `references/floor.md` | Luôn (ngắn) — luật không cãi được, ID khớp với lint |
| `references/modes.md` · `app-screens.md` | Chọn chế độ; Operate (ERP) |
| `references/states.md` | Mọi vùng có dữ liệu/form |
| `references/vietnamese.md` | Mọi giao diện tiếng Việt (font, dấu, số, ngày, viết nội dung) |
| `references/motion.md` · `libraries.md` | Khi thêm chuyển động/hiệu ứng/thư viện |
| `references/presale.md` | Bản demo cho khách; đổi thương hiệu theo khách |
| `references/critique.md` | Bước nhìn & chấm |
| `references/design-md.md` | Tạo/sửa DESIGN.md |
| `scripts/designlint.mjs` · `shot.mjs` · `tokens.mjs` | Cổng kiểm (xem README của plugin) |
| `templates/` | `DESIGN.template.md`, `tokens.css`, `base.css`, `operate-example.html` |
