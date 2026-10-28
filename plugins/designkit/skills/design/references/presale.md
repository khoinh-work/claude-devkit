# Giao diện cho sản phẩm presale/demo

Bối cảnh workspace iERP: **một nền tảng dùng chung, đem trình diễn cho nhiều công ty**; mỗi bản demo
dựng bằng *dữ liệu mẫu do chính khách đó cấp*. Thiết kế phải phục vụ điều này, không chống lại nó.

## 1. Cô lập khách hàng (luật cứng)

- **Không bao giờ** dùng tên, logo, màu, ảnh, số liệu, ví dụ, ảnh chụp màn hình của khách A trong bản demo cho khách B — kể cả trong *dữ liệu giữ chỗ*, *tên tệp*, *chú thích*, *ảnh chụp trong tài liệu*.
- Dữ liệu mẫu "trung tính" (khi khách chưa cấp) phải là **công ty hư cấu rõ ràng** (ghi "Dữ liệu minh hoạ"), không phải số thật của ai.
- Trước khi giao một bản dựng: `grep` tên các khách khác trong `src/`, `public/`, `docs/` (kể cả tên thư mục/module di sản mang tên một khách: nếu giữ tên vì lý do kỹ thuật thì đảm bảo nó không lộ ra giao diện).
- Ảnh chụp dùng trong demo/hồ sơ: chụp lại từ dữ liệu của chính khách đó.

## 2. Thương hiệu là cấu hình, không là mã

Câu hỏi bắt buộc của workspace: *"cái này dùng lại được cho khách sau không?"* Với giao diện:

- Màu thương hiệu, logo, tên sản phẩm, font = **token + tài nguyên cấu hình** (`DESIGN.md` hoặc `theme.json` + `tokens.css`), nạp theo khách. Component chỉ đọc `var(--…)`.
- Một bộ đổi thương hiệu = thay **một tệp token** + một logo; không sửa component. Thử bằng cách đổi accent ở một nơi và xem toàn ứng dụng đổi theo (lint `raw-hex-sprawl` bắt mã màu thô).
- Kiểm tương phản **lại** cho từng thương hiệu khách (màu nhấn của họ có đạt 4.5:1 trên nền không?); nếu không, tách `--accent` (nền nút) và `--accent-ink` (chữ trên nền nút).
- Chế độ tối: nếu khách yêu cầu, là bộ token thứ hai kiểm riêng, không `filter: invert`.

## 3. Dữ liệu mẫu phải đáng tin

- Dữ liệu mô tả **một câu chuyện nhân quả có thể kể** (doanh thu giảm vì đơn vị X chậm thanh toán) — giám khảo/khách đọc ra ngay con số vô nghĩa. Xem skill `/tao-dataset-presale` cho dataset; ở tầng giao diện chỉ cần: tổng khớp bảng, đơn vị đủ, ngày hợp lý, tên người/đơn vị theo thực tế Việt Nam.
- **Không bịa chỉ số tiếp thị** ("tiết kiệm 40% thời gian") nếu chưa có nguồn; nếu cần chỗ giữ chỗ, ghi rõ "ví dụ minh hoạ".
- Có **ít nhất một ca đáng xem** trên mỗi màn: một mục cảnh báo, một khoản vượt kế hoạch, một phiếu quá hạn — để người xem thấy sản phẩm *phát hiện* chứ không chỉ *hiển thị*.
- Con số hiện ở nhiều nơi là **một biến** (xem `app-screens.md` mục dữ liệu nói thật).

## 4. Sẵn sàng cho phòng họp

- **Chiếu máy chiếu**: tương phản mất ~1 bậc → mục tiêu thân bài ≥ 14px, chữ phụ không dưới 12px và không xám nhạt hơn 4.5:1; tránh viền xám nhạt làm ranh giới *duy nhất*.
- Độ phân giải lạ (1366×768, 1920×1080 phóng 125%): chụp `shot.mjs --widths 1366,1920` và kiểm không cuộn ngang, không cắt nút.
- **Mạng kín của khách**: không phụ thuộc CDN/Google Fonts lúc chạy — tự host font và icon; kiểm bằng cách tắt mạng ngoài và tải lại.
- Có **chế độ trình diễn ổn định**: dữ liệu tải nhanh (không "đang tải" 10 giây giữa buổi), không hiệu ứng làm lộ độ trễ, không phụ thuộc thao tác ngẫu hứng dễ rơi vào trạng thái lỗi.
- Có **đường lùi**: một bản chụp tĩnh/PDF của các màn chính phòng khi mạng hỏng.

## 5. Chuẩn bị giao

- Chạy `designlint` (0 FAIL) và `shot` (không lỗi ở 3 độ rộng + 1366/1920) → ảnh chụp *đã nhìn bằng mắt* ghi vào báo cáo.
- Chạy skill `/design-audit` trên các màn chính; sửa mọi mục chặn.
- Dọn: không để `lorem`, `TODO`, "test", tên máy, tài khoản thử, dữ liệu khách khác trong giao diện hay trong HTML ẩn.
- Mã nguồn thư viện hiệu ứng nhúng sẵn: kiểm giấy phép theo `libraries.md` trước khi đóng gói giao.
