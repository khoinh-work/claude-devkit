---
version: alpha
name: Tên sản phẩm / Tên khách hàng
description: Một câu nói giao diện này là gì, cho ai, và cảm giác chung (không phải "hiện đại, sạch sẽ").

colors:
  primary: "#0B6E4F"
  on-primary: "#FFFFFF"
  primary-hover: "#095A40"
  ink: "#1B2430"
  muted: "#5B6675"
  surface: "#FFFFFF"
  canvas: "#F6F7F9"
  line: "#DFE3E8"
  success: "#1A7F4B"
  warning: "#B54708"
  danger: "#B42318"
  info: "#175CD3"
  on-status: "#FFFFFF"

typography:
  display:
    fontFamily: Inter
    fontSize: 36px
    fontWeight: 650
    lineHeight: 1.2
    letterSpacing: -0.02em
  headline:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: 650
    lineHeight: 1.3
    letterSpacing: -0.01em
  title:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: 500
    lineHeight: 1.4
  numeric:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.4
    fontFeature: '"tnum" 1'

rounded:
  sm: 4px
  md: 8px
  full: 999px

spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 40px

components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: 12px
    height: 40px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: 16px
  badge-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-status}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: 4px
---

## Overview

Sản phẩm này là *gì*, người dùng làm *việc gì* trong nó, và họ ngồi ở đâu (bàn làm việc 8 giờ / phòng
họp chiếu máy chiếu / điện thoại). **Chế độ chính:** Operate | Persuade | Read. Một đoạn ngắn về
"bản sắc": thứ chỉ sản phẩm/khách này có (xem `references/app-screens.md` §10).

## Colors

Mỗi màu **làm việc gì**, không chỉ giá trị:

- **primary** — màu nhấn *duy nhất* cho hành động chính; xuất hiện ≤ 2 lần trên một màn hình.
- **ink / muted** — chữ chính / chữ phụ (muted vẫn ≥ 4.5:1 trên surface).
- **surface / canvas / line** — mặt thẻ / nền trang / đường kẻ. Tách bề mặt bằng đổi tông hoặc một đường 1px, không bằng bóng đổ.
- **success / warning / danger / info** — chỉ cho **trạng thái và dữ liệu**; chi phí tăng là xấu dù mũi tên lên.
- Màu thương hiệu của khách: ghi *giá trị*, *chỗ được dùng*, và *kết quả kiểm tương phản* (nền nút ↔ chữ).

## Typography

Họ chữ **có subset `vietnamese`** (xem `references/vietnamese.md`). Thang 6 cỡ: display (chỉ trang
giới thiệu) · headline (tiêu đề trang trong app, ≤ 24px) · title (tiêu đề khối) · body · label ·
numeric. Số trong bảng dùng `numeric` (tabular), căn phải. Thân bài app 14px; trang đọc 16–18px.
Tiêu đề ≥ 1.2 line-height; thân ≥ 1.4 (dấu chồng).

## Layout

Lưới, độ rộng nội dung tối đa, khoảng cách theo bậc `spacing`. Mật độ: hàng bảng 36–44px. Điểm gãy:
390 / 768 / 1440 (kiểm bằng `shot.mjs`). Thang khoảng cách giữa khối lớn hơn hẳn khoảng cách trong khối.

## Elevation & Depth

Mặt phẳng là mặc định. Bóng đổ chỉ cho thứ thực sự nổi (menu, hộp thoại); khi dùng: có offset và blur mềm, không viền+bóng cùng lúc.

## Shapes

Một bán kính cho mỗi cấp lồng (`sm` cho ô nhập/nhãn, `md` cho thẻ/nút); `full` chỉ cho chip/badge nhỏ. Nút: một kiểu duy nhất cho hành động chính.

## Components

Nút, ô nhập, thẻ, bảng, badge trạng thái, hộp thoại xác nhận (xoá/huỷ luôn qua hộp xác nhận chung). Mỗi
thành phần liệt kê đủ **tám trạng thái**: mặc định · hover · focus-visible · active · disabled · đang tải · lỗi · đã chọn.

## Do's and Don'ts

- **Làm:** token từ DESIGN.md · một màu nhấn · số căn phải tabular · đủ 5 trạng thái · từ của nghề.
- **Không:** gradient chữ · viền trái dày màu · thẻ lồng thẻ · emoji làm icon · số liệu bịa · màu thô trong component.

## Giọng

Cách xưng hô nhất quán (xem `references/vietnamese.md` §5): nút dùng động từ trần ("Lưu", "Gửi duyệt");
thông báo câu không chủ ngữ; khi cần gọi người dùng: "bạn" | "anh/chị" (chọn một).

## Phụ thuộc hiệu ứng

Thư viện chuyển động/hiệu ứng đang dùng: tên · phiên bản · giấy phép · kích thước · trang dùng
(xem `references/libraries.md`). Mặc định: *không có*.
