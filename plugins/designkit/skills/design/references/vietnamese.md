# Thiết kế cho tiếng Việt

Trong 11 repo tham khảo chỉ có nhắc ngẫu nhiên (một dòng trong `break-ui` của Emil về dấu chồng bị cắt;
cột subset trong dữ liệu phông) — **không có luật nào** về nhịp dòng, định dạng `vi-VN`, độ dài chuỗi, xưng hô.
Đây là phần giá trị riêng của kit. Nguyên nhân gốc: các bảng phông "đẹp" mà mô hình ưa chuộng thường
**thiếu subset `vietnamese`**.

## 1. Phông chữ

**Luật:** mọi họ chữ dùng trong giao diện phải có subset `vietnamese` trên Google Fonts (hoặc được
tự host đủ glyph Việt). Thiếu thì dấu (ệ, ữ, ẳ, ơ, ư…) rơi sang phông dự phòng → nét lệch, trọng
lượng lệch, khoảng cách dòng nhảy.

Dữ liệu bên dưới trích từ siêu dữ liệu Google Fonts đi kèm repo ui-ux-pro-max (ảnh chụp 10/2026):
**phải kiểm lại trên fonts.google.com trước khi chốt** — hãng có thể bổ sung subset.

**Có `vietnamese` (an toàn):**

| Vai trò | Họ chữ |
|---|---|
| Giao diện/UI, thân bài | Inter · Roboto · Noto Sans · Open Sans · Source Sans 3 · IBM Plex Sans · Public Sans · Manrope · Be Vietnam Pro · Plus Jakarta Sans · Libre Franklin · Geist |
| Tiêu đề có cá tính | Bricolage Grotesque · Space Grotesk · Lexend · Epilogue · Readex Pro · Inter Tight |
| Serif (báo cáo, biên tập) | Source Serif 4 · Newsreader · Fraunces · Literata · Crimson Pro · Noto Serif · Playfair Display · Lora |
| Mono (mã, số đo) | JetBrains Mono · IBM Plex Mono · Roboto Mono · Geist Mono · Space Mono |

**KHÔNG có `vietnamese`** (mô hình rất hay chọn — lint `no-vn-font` sẽ bắt): DM Sans · Figtree ·
Sora · Outfit · Urbanist · Onest · Instrument Sans · Red Hat Display · Albert Sans · Schibsted
Grotesk · Golos Text · Funnel Display · DM Mono.

Cách tải: dùng `&subset=vietnamese` hoặc `unicode-range` Việt; ưu tiên **tự host** (WOFF2) cho sản
phẩm triển khai trong mạng kín của khách; `font-display: swap`; giới hạn số trọng lượng (≤ 3).
Phông hệ thống làm dự phòng: `system-ui, 'Segoe UI', Roboto, sans-serif`.

## 2. Nhịp dòng và dấu chồng

Dấu chồng (ệ, ẫ, ố, ữ…) cao hơn chữ Latinh thường, nên:

- Thân bài `line-height` **≥ 1.4** (mặc định 1.5); tiêu đề **≥ 1.2**. Dưới 1.15 là lỗi (lint `tight-leading`).
- **Không** đặt `overflow: hidden` trên khối chữ có `line-height` sát — dấu bị cắt đầu.
- `letter-spacing` âm không sâu hơn −0.02em cho tiêu đề (cấm quá −0.04em); dấu va nhau.
- IN HOA tiếng Việt vẫn đọc được nhưng dấu chồng cao hơn nữa → tăng `line-height` 0.05–0.1 cho khối in hoa.
- Cắt dòng: đừng dùng `word-break: break-all` cho tiếng Việt (mỗi tiếng đã là một từ ngắn; cắt giữa tiếng vỡ nghĩa) — dùng `overflow-wrap: anywhere` chỉ cho chuỗi dài vô nghĩa (mã, URL).
- Kiểm bằng chuỗi thử: **"Nguyễn Thị Thuỷ Tiên — Phiếu đề nghị thanh toán số 0123/2026"** và **"Ệ Ữ Ẳ Ố Ỡ Ằ"** ở cỡ nhỏ nhất và lớn nhất.

## 3. Độ dài chữ

Tiếng Việt thường **dài hơn tiếng Anh 15–30%** khi dịch, và nhãn nghiệp vụ dài ("Phiếu đề nghị thanh toán tạm ứng"). Hệ quả:

- Không đặt `width` cố định cho nút/nhãn/tab; dùng `min-width` + padding.
- Tiêu đề cột bảng cho phép xuống 2 dòng; cột có tooltip khi cắt.
- Thử mọi bố cục với nhãn thật của nghiệp vụ, không phải "Name / Email".

## 4. Số, ngày, tiền

Dùng `Intl` với `vi-VN`, không tự ghép chuỗi:

```js
const num  = new Intl.NumberFormat('vi-VN');                       // 1.234.567,89
const vnd  = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }); // 12.480.000.000 ₫
const date = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });          // 28/10/2026
const comp = new Intl.NumberFormat('vi-VN', { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: 1 }); // 12,5 tỷ
```

(Đã chạy thật trên Node 22.23 / ICU 78.2: `num.format(1234567.891)` → `1.234.567,891`; `vnd.format(12480000000)` →
`12.480.000.000 ₫` với **khoảng trắng không ngắt U+00A0** trước `₫`; ngày → `28/10/2026`.
Compact *ngắn* cho `12,5 T` và `3,2 Tr` — dễ đọc nhầm; dùng `compactDisplay: 'long'` để ra `12,5 tỷ`.)

- Dấu **chấm** phân nghìn, **phẩy** thập phân; ngày **dd/MM/yyyy**; kỳ "Tháng 9/2026", "Quý 3/2026".
- Dữ liệu CLDR của `vi-VN` có thể khác giữa trình duyệt/phiên bản ICU — chạy thử trên **trình duyệt
  đích** (máy khách thường dùng bản cũ). Nếu cần "tỷ/triệu" chắc chắn thì tự viết hàm rút gọn có
  kiểm thử, và luôn ghi đơn vị trong nhãn trục.
- Tiền: ký hiệu `₫` **sau** số, có khoảng trắng không ngắt (` `); cột bảng bỏ ký hiệu, ghi "(VNĐ)" ở tiêu đề.
- Số trong bảng: `font-variant-numeric: tabular-nums`, căn phải.
- Số điện thoại, mã số thuế, số tài khoản: **chuỗi**, không phải số (mất số 0 đầu); `inputmode="numeric"`.
- Họ tên: **họ trước, tên sau** khi hiển thị danh sách; sắp xếp theo **tên** (từ cuối) là kỳ vọng của người Việt — dùng `localeCompare(b, 'vi')` (đã thử: `An < Ăn < Ân < Ấn < Ban < Dan < Đan`) trên **từ cuối** của họ tên.

## 5. Viết nội dung giao diện (UX writing)

- **Một cách xưng hô nhất quán trong cả sản phẩm.** Mặc định: nhãn/nút dùng động từ trần ("Lưu", "Gửi duyệt", "Xuất báo cáo"); thông báo dùng câu không chủ ngữ ("Đã lưu phiếu."); khi cần gọi người dùng dùng "bạn". Ghi chốt trong DESIGN.md mục *Giọng*.
- **Nút nêu đúng hành động và đối tượng**: "Gửi duyệt phiếu" hơn "OK"/"Tiếp tục"; "Huỷ phiếu" khác "Đóng".
- **Lỗi nêu việc + nguyên nhân + cách sửa** (xem `states.md`); không đổ lỗi người dùng ("Bạn nhập sai").
- **Từ nghề, không từ khuôn**: "Chờ duyệt", "Trả lại", "Hạn thanh toán", "Đơn vị phụ trách" thay cho "Items/Status/Owner".
- **Tránh dịch máy**: không "Hãy để chúng tôi giúp bạn…", không "Tuyệt vời!" ở nơi không đáng ăn mừng. Tên riêng tính năng giữ nguyên; thuật ngữ kỹ thuật quen thuộc giữ tiếng Anh (dashboard, MCP) theo quy ước của workspace.
- Rút gọn: ưu tiên chữ đầy đủ; viết tắt chỉ khi cả ngành dùng (CSDL, TSCĐ, KH, HĐ) và có tooltip lần đầu.

## 6. Kiểm bằng máy

- `designlint.mjs` mặc định `--lang vi`: bắt phông không có subset Việt, `toLocaleString()` không locale, `line-height` quá sát, tracking âm sâu. Dùng `--lang en` cho dự án không phải tiếng Việt.
- `shot.mjs` cảnh báo thiếu `<html lang>` — đặt `lang="vi"`; đồng thời nó báo chữ bị cắt và font khai báo nhưng chưa tải.
- Nhìn ảnh chụp chuỗi thử ở mục 2: dấu có bị đè hoặc cắt không?
