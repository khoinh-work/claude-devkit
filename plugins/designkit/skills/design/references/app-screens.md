# Màn hình làm việc (Operate) — dashboard, quản trị, form, bảng

Phần lớn giao diện trong workspace iERP là loại này. Nguồn chính: chương *app-screens* của
taste-skill (rút từ 23 màn hình sản phẩm thật, đo từ điểm ảnh), phần *Operate* của Impeccable,
bộ `craft/` của open-design — rồi lọc lại cho ERP.

## 0. Tám điều phân biệt màn hình thật với màn hình mẫu

(Số đo là của taste-skill trên 23 màn hình thật; ghi lại để tin, không để học thuộc.)

1. **Màu đặt trên dữ liệu, không trên khung.** Trung vị ~3% điểm ảnh có màu; 12/23 màn không có nút chính tô đặc.
2. **KPI là chữ, không phải ô.** Không màn nào đặt icon trong vòng tròn tô màu cho KPI, không có sparkline trong thẻ KPI.
3. **Mặt phẳng.** 17/23 màn không đổ bóng thẻ; ngăn cách bằng một đường 1px hoặc một bậc đổi tông.
4. **Không có tiêu đề "hero"** — 9 màn không có chữ nào > 16px; nếu có, trung vị 24px.
5. **Biểu đồ ít khung**: một chuỗi thì không chú giải; kẻ ngang 3–7 đường mờ hoặc không.
6. **Điều hướng lùi lại**: mục đang chọn là viên xám trung tính hoặc đổi màu chữ.
7. **Bảng là đường kẻ và căn lề**: không sọc zebra, không dải đầu bảng, số căn phải.
8. **Trạng thái dữ liệu trung thực**: số 0 in là 0, thiếu in là gạch xám "—", khối rỗng vẫn giữ khung.

**Cảnh báo từ chính thử nghiệm của họ:** màn hình sạch và đúng nhưng *mỏng* thua màn giàu hơn. Lý
do giám khảo nêu — và thành luật dưới đây: màn đầu thiếu nội dung, thiếu tên sản phẩm/phạm vi,
"kiềm chế" che mất nghĩa (độ trễ tăng và yêu cầu tăng cùng màu xám), không có việc để làm, hàng
cuối lởm chởm. **Yên tĩnh là điểm xuất phát, không phải đích.**

## 1. Quy trình cho một màn hình

1. **Kiểm kê dữ liệu và công việc** (8–12 dòng): các đối tượng (hợp đồng, phiếu, nhân sự, tài sản)
   và trường, kèm đơn vị; độ lớn thực tế (bao nhiêu bản ghi, khoảng giá trị, tài khoản mới thì chỉ
   có 1–9 bản ghi); ai mở màn này, bao lâu một lần, bằng thiết bị gì; việc họ làm *tiếp theo* từ đây
   (duyệt, trả lại, xuất, mời) và việc nào hay nhất.
2. **Một câu hỏi của màn hình** — viết thành một dòng: "Doanh thu tháng này đạt kế hoạch chưa?",
   "Phiếu nào đang chờ tôi duyệt?". Nó quyết định *cái gì to nhất*, *cái gì đứng đầu*, *cái gì bỏ đi*.
   Khối lớn nhất luôn là khối mang câu hỏi đó; con số lớn nhất trả lời đúng câu tiêu đề đặt ra.
3. **Việc hay làm nhất cách một cú bấm** từ màn đầu.
4. **Viết dữ liệu mẫu thật** thành một tệp (JSON/TS) mà màn hình vẽ từ đó: tên có nghĩa, số cộng
   khớp tổng, ngày theo thứ tự, mọi con số có đơn vị. **Tổng tính từ các dòng**, không gõ riêng.
   Đặt assertion cho những số phải khớp. Một bảng không khớp với KPI của chính nó làm mất niềm tin
   vào cả màn hình — giám khảo của taste-skill kiểm từng cái.
5. **Dựng vỏ** (§2) → khối chính → trạng thái (§7) → chụp `shot.mjs` ở 1440/768/390 → nhìn → sửa.

### Dữ liệu nói thật

- Một sự thật hiện hai nơi là **một biến** — copy và chú thích biểu đồ cùng sinh từ nó.
- Tổng và chênh lệch tính từ *các phần như đang hiển thị* (cộng số đã làm tròn, đừng làm tròn tổng riêng).
- Mọi con số tương đối nêu mốc so sánh ngay trong cụm: "+5 so với thứ Hai thường lệ", "sớm hơn 45 phút so với Chủ nhật trước". Không để "+5" trần.
- Một mốc thời gian một cách gọi; trạng thái lỗi viết lại dòng trạng thái.
- Nếu chú thích phải giải thích cột nào là gì → mã hoá thẳng vào biểu đồ.

## 2. Vỏ ứng dụng (shell)

- **Tên sản phẩm + phạm vi** (workspace/đơn vị/kỳ) ở đầu vỏ — màn hình phải nói nó thuộc về ai.
  Dấu hiệu: ký hiệu thật của sản phẩm, không phải ô đen có một chữ cái.
- Điều hướng trái (hoặc trên) có **nhãn chữ**; rail chỉ-icon chỉ khi người dùng đã thuộc.
- Mục đang chọn: nền xám trung tính hoặc đổi màu chữ; không thanh màu bên trái.
- Phạm vi dữ liệu (đơn vị/kỳ/bộ lọc toàn cục) luôn nhìn thấy và đổi được, vì ERP luôn *có phạm vi quyền*.
- Tiêu đề trang ≤ 24px, một dòng; hành động chính một nút, đặt nhất quán một chỗ.

## 3. KPI

- Con số lớn + nhãn + **so với cái gì** (kỳ trước/kế hoạch). Không icon-trong-vòng-tròn, không sparkline mặc định.
- Màu trên *thay đổi nói tốt/xấu*, không nói lên/xuống (chi phí tăng ≠ doanh thu tăng).
- Một lưới KPI không hơn 4–5 con số; thừa thì liên kết sang màn phân tích.

## 4. Biểu đồ

- Chọn dạng theo câu hỏi: so sánh → cột; xu hướng → đường; cấu thành → cột chồng/ngang (hạn chế tròn); phân bố → histogram.
- Một chuỗi: không chú giải. Nhiều chuỗi: nhãn trực tiếp cuối đường thay vì chú giải khi được.
- Một màu chủ đạo trên phần tử dữ liệu chính (kỳ hiện tại, đường hôm nay, cột vượt kế hoạch); phần còn lại xám.
- Mọi biểu đồ có **bảng/giá trị tra được** (tooltip + chế độ xem số); không dùng màu làm kênh duy nhất.
- Bảng màu phân loại ≤ 6; xem skill `dataviz` nếu có để kiểm tra palette và tương phản.
- Trục, đơn vị, kỳ luôn hiện; trục tiền VNĐ rút gọn "tỷ/triệu" có chú thích đơn vị.

## 5. Bảng & danh sách (trung tâm của ERP)

- Căn: chữ trái, **số phải**, `font-variant-numeric: tabular-nums`; đơn vị ở tiêu đề cột, không lặp trong ô.
- Hàng 36–44px (mật độ cao 32px tuỳ chọn); đầu bảng dính khi cuộn; cột định danh dính trái khi bảng rộng.
- Sắp xếp/lọc: hiện trạng thái đang áp (chip có nút bỏ); "Xoá bộ lọc" luôn thấy khi đang lọc.
- Hành động trên hàng: hiện khi rê/focus **và** truy cập được bằng bàn phím; thao tác huỷ/xoá đi qua hộp xác nhận chung (quy ước workspace: mọi thao tác xoá phải hỏi lại).
- Chọn nhiều + thao tác hàng loạt: thanh hành động xuất hiện, nói rõ đang chọn bao nhiêu / trên bao nhiêu trang.
- Phân trang hay cuộn ảo: nói tổng số bản ghi; 10.000+ hàng phải thử (xem `states.md` ca biên).
- Ô dài: cắt bằng dấu "…" **kèm tooltip/đầy đủ khi mở**, không cắt cụt im lặng; tiếng Việt dài hơn tiếng Anh 15–30%.
- Số 0 in "0"; thiếu in "—"; chưa tính in "Chưa có"; không để ô trống khó hiểu.

## 6. Form & thiết lập

- Nhãn hiển thị phía trên ô; placeholder là ví dụ, không phải nhãn. Nhóm theo nghĩa, tiêu đề nhóm chữ thường.
- Kiểm tra **khi rời ô (blur)**, không từ ký tự đầu; lỗi ngay dưới ô, gỡ khi hợp lệ; tóm tắt lỗi ở đầu form khi có nhiều.
- Hạn chế nhập: gỡ giới hạn trước (nhận mọi định dạng ngày/số thông dụng); giới hạn còn lại hiện cạnh ô, nối bằng `aria-describedby`.
- Nộp: nút vào trạng thái chờ, khoá ô; **giữ nguyên dữ liệu đã nhập khi lỗi**.
- Quy trình duyệt (ERP): trạng thái hiện thành **chuỗi bước** (Nháp → Chờ duyệt → Đã duyệt / Trả lại), người duyệt hiện, lý do trả lại bắt buộc và hiển thị; lịch sử thao tác xem được.
- Quyền: hành động không được phép thì **ẩn hoặc vô hiệu hoá kèm lý do** ("Cần quyền Kế toán trưởng"), không để bấm rồi mới báo 403.

## 7. Trạng thái

Mọi vùng lấy hoặc nhận dữ liệu có đủ năm trạng thái — xem `states.md`.

## 8. Điện thoại

- Bảng nhiều cột → thẻ xếp dọc hoặc cuộn ngang *có chủ đích* trong khung (không cuộn cả trang); giữ 2–3 cột khoá nghĩa.
- Vùng bấm ≥ 44px; hành động chính trong tầm ngón cái; bộ lọc vào ngăn kéo.

## 9. Dấu hiệu "dashboard sinh tự động" (đừng làm)

Sidebar tối + viên màu cho mục chọn · "Chào mừng trở lại 👋" · bốn thẻ KPI mỗi thẻ một icon trong
vòng tròn tô màu + "+12.5%" xanh + sparkline · biểu đồ vùng gradient · bảng sọc zebra dưới tiêu đề
IN HOA · số liệu bịa ("1,234 users") · "Items/Records/Status" thay cho **từ của nghề** ("Chờ duyệt",
"Hợp đồng sắp hết hạn", "Hạn thanh toán 28/10").

## 10. Gương mặt riêng cho sản phẩm

Sau bốn vòng, lời chê số một của giám khảo là "bộ kit áp dụng tốt, nhưng không phải một sản phẩm có
bản sắc". Mỗi màn hình cần **một thứ chỉ sản phẩm này có**, dựng từ chính đồ vật của nó (dòng tiền
của đơn vị, thang duyệt báo cáo, bản đồ phạm vi quyền…), **một màu dữ liệu** trên phần tử chính, tên
và biểu tượng sản phẩm thật, và **từ ngữ của nghề**. Ghi một dòng "bản sắc: …" cạnh câu hỏi của
màn hình và kiểm nó hiện trên ảnh chụp đầu tiên.
