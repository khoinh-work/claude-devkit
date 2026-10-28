# Trạng thái phải có

Lỗi im lặng phổ biến nhất của giao diện do AI dựng: **chỉ vẽ trạng thái có dữ liệu**. (Tổng hợp từ
`craft/state-coverage.md` của open-design, WCAG 2.2, NN/g.) Màn hình thật luôn đi qua cả năm.

| Trạng thái | Khi nào | Phải có |
|---|---|---|
| **Đang tải** | Dữ liệu đang về | Khung xương (skeleton) giữ đúng hình dạng nội dung, hoặc spinner trong khung; sau 15s hiện "đang lâu hơn bình thường" + nút thử lại |
| **Rỗng** | Chưa có bản ghi / truy vấn không ra | Tiêu đề, một câu giải thích, **một hành động chính** |
| **Lỗi** | Tải hỏng, máy chủ lỗi, bị từ chối | Chuyện gì xảy ra · vì sao (nếu biết) · làm gì tiếp; **giữ dữ liệu người dùng đã nhập** |
| **Có dữ liệu** | Trường hợp chính | Trạng thái mà thiết kế được vẽ cho |
| **Biên** | Quá nhiều, quá dài, thiếu trường tuỳ chọn, mạng chập chờn | Bố cục không vỡ |

Form thêm ba: **Chưa chạm** (không báo lỗi) · **Đã nhập, hợp lệ** (giữ gợi ý, không tô xanh mừng) ·
**Đang gửi** (nút ở trạng thái chờ, ô khoá).

## Rỗng có việc phải làm

- **Lần đầu dùng** → đây là khoảnh khắc hướng dẫn: tiêu đề + câu giá trị + nút hành động.
- **Không có kết quả tìm** → nhắc lại truy vấn, gợi ý thay thế; không để trắng.
- **Đã dọn xong** ("Không còn phiếu chờ duyệt") → có thể ăn mừng nhẹ, gợi ý việc tiếp.
- **Lỗi KHÔNG ngụy trang thành rỗng.** Lỗi tải không được hiện "Chưa có dữ liệu".

## Lỗi trả lời ba câu, theo thứ tự

1. *Chuyện gì xảy ra* — "Không lưu được phiếu." Không phải "Có lỗi xảy ra".
2. *Vì sao, nếu biết* — "Mất kết nối tới máy chủ." / "Số tiền vượt hạn mức của đơn vị."
3. *Làm gì* — nút "Thử lại", đường khác, hoặc liên hệ. Giữ nguyên form.

Mã lỗi kỹ thuật để dưới dạng chi tiết gập, không phải thông điệp chính.

## Ma trận ca biên cần thử

| Loại màn | Ca biên |
|---|---|
| Bảng/dashboard | 10.000+ hàng, mọi cột số, đang sắp xếp + lọc; một cột toàn giá trị dài |
| Danh sách/thẻ di động | Tiêu đề 200 ký tự, thiếu avatar, thiếu hành động phụ |
| Form | Mọi ô tuỳ chọn trống; mọi ô bắt buộc ở độ dài tối đa; chuỗi tiếng Việt dài, có dấu chồng |
| Tìm kiếm | 1 ký tự; chỉ ký tự đặc biệt; 1.000+ kết quả |
| Chi tiết | Thiếu mọi metadata tuỳ chọn; quyền chỉ-xem |
| Phạm vi quyền | Người dùng thấy 0 đơn vị; thấy 1 đơn vị; thấy tất cả |

### Dữ liệu xấu nhất (kỹ thuật `break-ui` của Emil Kowalski, lọc cho ERP)

Dữ liệu demo thường được chọn — vô tình — để thiết kế trông đẹp: tên vừa một dòng, ô nào cũng có giá trị.
Việc cần làm là *gỡ từng lựa chọn đó*:

1. **Lập bảng mọi giá trị màn hình hiển thị** (tên, mã, tiền, ngày, trạng thái, số đếm, độ dài danh sách, nhãn
   cột lấy từ dữ liệu) kèm **nguồn** và **giới hạn thật** (giản đồ CSDL, Zod, `maxLength`). Không có giới hạn → đó là phát hiện.
2. **Giá trị xấu nhất phải có thật** (mẫu tên thật, giới hạn của cột) — không phải `aaaa…` 5.000 ký tự; người thiết kế sẽ gạt đi.
3. **Đổi dữ liệu, không đổi component**: giá trị xấu đi vào qua đúng cổng của dữ liệu demo (fixture, mock, props). Một bộ
   dữ liệu xấu nhất đánh trúng nhiều dòng cùng lúc (dòng 1 tên dài, dòng 2 thiếu trường, dòng 3 một chữ).
4. **Công tắc chỉ cho dev** (`?state=edge`), không bao giờ lên production. Thêm ba ca: **rỗng**, **đúng một bản ghi**, **hàng nghìn bản ghi**.
5. **Báo cáo trước khi sửa** — nhiều lỗi là quyết định thiết kế (cắt hay xuống dòng? ẩn hay hiện "—"?).

Giá trị xấu thật cho dữ liệu Việt (đưa vào fixture `edge`):

| Giá trị | Phá cái gì |
|---|---|
| `Đặng Thị Ngọc Hân` · `Nguyễn Thị Thuỷ Tiên` · `Ệ Ữ Ẳ` | Dấu chồng bị cắt bởi `line-height` sát + `overflow:hidden`; phông thiếu glyph |
| `Nguyễn Hoàng Anh Thư (Phụ trách khối, kiêm Trưởng phòng Kế hoạch Tổng hợp)` | Tên + chức danh dài ở ô phụ; cắt giữa chừng |
| `Phiếu đề nghị thanh toán tạm ứng chi phí công tác nước ngoài đợt 3` | Nhãn nghiệp vụ dài; tiêu đề cột/nút cố định rộng bị vỡ |
| `Công ty TNHH Một thành viên Dịch vụ và Thương mại Tổng hợp Phát triển Nam Việt` | Tên đơn vị dài; cắt cuối làm hai đơn vị trông giống nhau → cắt *giữa* hoặc xuống dòng |
| `0` · `1` · `999.999.999.999` · `-42.500.000` · `null` | Số 0, số 1, tổng cực lớn tràn cột, số âm (kế toán thường dùng ngoặc), giá trị rỗng không được hiện `null`/`NaN` |
| `0123456789` (mã số thuế/điện thoại) | Bị coi là số → mất số 0 đầu |
| `  Lê   Văn  Tám ` | Khoảng trắng thừa; chữ cái đầu lấy sai |
| Tên chỉ có email | Thiếu `name` → phải có phương án thay |

Tên viết tắt/ảnh đại diện: lấy chữ cái đầu theo **cụm ký tự** (`Intl.Segmenter`), không `name[0]`; với tên Việt thường
lấy chữ đầu của *tên gọi* (từ cuối) và họ. Cắt dòng: **không** `word-break: break-all`; chuỗi dài vô nghĩa dùng `overflow-wrap: anywhere`.
Chữ bị cắt cần `title`/tooltip *và* giá trị đầy đủ ở màn chi tiết. **Không bao giờ cắt** số tiền, ngày, mã người dùng so sánh.

Cách kiểm: dựng dữ liệu mẫu cho từng ca vào cùng tệp mẫu của màn hình, bật bằng tham số URL
(`?state=loading|empty|error|edge`), rồi chụp `shot.mjs` từng cái. Màn hình không có tham số trạng
thái = chưa làm xong.
