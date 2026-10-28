# DESIGN.md — một nguồn sự thật cho hệ thiết kế của dự án

Dùng **định dạng DESIGN.md của Google** (`google-labs-code/design.md`, Apache-2.0): YAML front
matter cho *giá trị chuẩn* (token) + văn xuôi Markdown cho *lý do và cách dùng*. Đọc spec đầy đủ ở
`docs/spec.md` của repo đó; dưới đây là phần ta dùng.

Phân vai (cùng ý với bộ `craft/` của open-design):

| Lớp | Nằm ở | Nói gì |
|---|---|---|
| **Craft** — luật phổ quát, đúng với mọi thương hiệu | `references/*.md` của kit | Tương phản, trạng thái, chuyển động, tiếng Việt… |
| **DESIGN.md** — hệ riêng của *dự án/khách* | gốc dự án (hoặc thư mục module) | Màu, chữ, bo góc, khoảng cách, thành phần, giọng, bản sắc |

Khi chúng mâu thuẫn: **Floor thắng** (không đổi được); ngoài Floor, **DESIGN.md thắng** craft.
DESIGN.md có thể nói "dự án này giữ viền trái dày vì là phong cách thương hiệu" — có ghi lý do
và đặt `designkit-ignore` ở chỗ dùng.

## Cấu trúc

```
---
version: alpha
name: …
description: …
colors:      # mã hex hoặc CSS color; tham chiếu bằng {colors.tên}
typography:  # fontFamily, fontSize, fontWeight, lineHeight, letterSpacing, fontFeature
rounded:     # thang bo góc
spacing:     # thang khoảng cách
components:  # backgroundColor, textColor, typography, rounded, padding, size, height, width
---
## Overview · ## Colors · ## Typography · ## Layout · ## Elevation & Depth · ## Shapes · ## Components · ## Do's and Don'ts
## Giọng · ## Phụ thuộc hiệu ứng      ← mục mở rộng của kit (spec cho phép tiêu đề lạ, giữ nguyên)
```

Những điểm dễ sai (đã vấp khi viết template):

- Các mục `##` đã biết phải đúng **thứ tự** ở trên (có thể bỏ bớt).
- `padding` (và `size/height/width`) là **một** Dimension (`12px`) — không phải `10px 16px`.
- Dimension chỉ nhận `px | em | rem`. `lineHeight` nhận số không đơn vị (`1.5`).
- Biến thể trạng thái là component riêng: `button-primary-hover`.
- Tham chiếu hỏng `{colors.xyz}` là **lỗi**; thiếu `colors.primary` là cảnh báo (agent sẽ tự bịa).

## Quy trình

**Tạo mới**: chép `templates/DESIGN.template.md` vào gốc dự án → điền theo khách/sản phẩm →
`node scripts/tokens.mjs check DESIGN.md` (lỗi 0) → `node scripts/tokens.mjs css DESIGN.md --out src/tokens.css`
→ nạp `tokens.css` rồi `base.css` (copy từ `templates/`) **trước** CSS của ứng dụng.

**Tài liệu hoá từ mã có sẵn** (dự án đã có giao diện — `/designkit:design-md document`): đọc
`:root`/biến CSS/`tailwind.config`/theme của component → *đề xuất* DESIGN.md phản ánh **cái đang
chạy** (không "làm đẹp" trong lúc ghi) → người dùng duyệt → ghi. Sai lệch giữa mã và DESIGN.md
được liệt kê, không tự sửa.

**Theo khách (presale)**: một DESIGN.md gốc + một tệp `DESIGN.<khách>.md` chỉ chứa phần *khác*
(màu, logo, font). Sinh `tokens.<khách>.css` bằng
`node scripts/tokens.mjs css DESIGN.<khách>.md --scope '[data-brand="<khách>"]'` và đặt
`<html data-brand="<khách>">`. Component không đổi một dòng. Kiểm tương phản **cho từng khách** (`check`).

## Kiểm

| Việc | Lệnh | Ghi chú |
|---|---|---|
| Tham chiếu hỏng, tương phản WCAG, phông thiếu dấu Việt, line-height, tracking | `node scripts/tokens.mjs check DESIGN.md [--strict]` | Có sẵn, không phụ thuộc, có test |
| Kiểm theo bộ lint chính thức của Google | `npx -p @google/design.md@0.4.0 designmd lint DESIGN.md` | **Tải gói về từ npm** — chỉ chạy khi người dùng đồng ý; ghim phiên bản; trên Windows dùng bí danh `designmd` (tên `design.md` đụng với liên kết tệp .md) |
| So sánh hai phiên bản hệ thiết kế | `… designmd diff A.md B.md` | Báo hồi quy token |
| Xuất sang Tailwind/DTCG | `… designmd export --format css-tailwind\|dtcg DESIGN.md` | Dự án dùng Tailwind v4 |

Chưa chạy bộ lint của Google trong lúc dựng kit (môi trường chặn tải gói ngoài); template đã được
đối chiếu với `docs/spec.md` bằng cách đọc. **Đánh dấu: "suy từ spec, chưa chạy lint chính thức".**

## Việc của DESIGN.md với agent

Đầu mỗi lượt làm giao diện: nếu có `DESIGN.md` ở gốc dự án (hoặc gần tệp đang sửa nhất) → đọc nó
trước và coi là **hệ đã khoá**: không đổi màu/font/bo góc, chỉ dùng token. Người dùng muốn đổi hệ →
sửa DESIGN.md (qua skill), không sửa rải rác trong component.
