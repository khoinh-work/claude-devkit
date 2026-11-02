# Chọn phương án — dựng nhiều hướng, tự chấm, khuyến nghị cái thu hút nhất

Luật thêm 03/11/2026 theo yêu cầu của Khôi: "phải tự đánh giá xem giao diện nào thu hút nhất, tăng trải nghiệm người
dùng cao nhất". Một bản duy nhất rồi hỏi "được không?" không cho người dùng gì để so; người dựng tự khen bài mình.

## Khi nào bắt buộc

Mọi việc **Vừa/Lớn có lựa chọn thẩm mỹ**: làm lại màn hình, hệ màu/chữ/khoảng cách, phong cách thẻ/biểu đồ,
chuyển động chữ ký, bố cục trang chủ. Việc **Nhỏ** hoặc sửa lỗi có đáp án đúng (chữ bị cắt, sai tương phản) không cần.

## Quy trình

1. **Dựng 2–3 phương án thật**, khác nhau rõ về *hướng* (không phải ba sắc thái của một ý). Mỗi phương án là trang
   HTML/prototype chạy được, dùng token/CSS thật của dự án (hoặc bản thử của chúng), với **dữ liệu mẫu giống thật**
   (tiếng Việt, số vi-VN, nhãn dài nhất có thật). Đặt ở thư mục tạm/scratchpad — chưa sửa mã sản phẩm.
2. **Chụp** mỗi phương án bằng `shot.mjs` ở 1440 / 768 / 390, sáng + tối. Sản phẩm đổi màu theo khách (presale,
   white-label) → chụp thêm với **≥ 3 màu nhấn mẫu** khác họ (vd cam đất `#c96442`, xanh dương `#2563eb`, xanh lá
   `#15803d`, tím `#7c3aed`). Mở **từng** ảnh.
3. **Tự chấm** mỗi phương án theo thang 0–4 của `critique.md` (8 trục) **cộng 3 trục chọn phương án**:

   | Trục | 0 | 4 |
   |---|---|---|
   | **Sức hút** | Trông như mẫu mặc định/AI, phẳng vô hồn | Cảm giác cao cấp, có một chi tiết đáng nhớ ("một thứ sống"), người xem muốn dùng |
   | **Trải nghiệm** | Việc hay nhất mất nhiều bước, không phản hồi | Việc hay nhất ≤ 1 cú bấm, mọi thao tác có phản hồi, chuyển tiếp mượt có mục đích |
   | **Bền màu thương hiệu** | Chỉ đẹp với một màu nhấn; màu khác vỡ tương phản/xấu | Đẹp và đạt tương phản với mọi màu nhấn đã thử, sáng lẫn tối |

   Ghi **bằng chứng một dòng** mỗi ô (ảnh + vùng). Áp **giới hạn trần** của `critique.md`.
4. **Chấm độc lập**: gọi `designkit:design-reviewer` với *chỉ* ảnh các phương án (đặt tên trung tính A/B/C, không
   kèm lý giải hay thứ hạng của bạn) và yêu cầu chấm cùng 11 trục. Điểm cuối = trung bình hai bên; trục nào hai bên
   lệch ≥ 2 thì ghi rõ trong bảng.
5. **Khuyến nghị**: phương án tổng điểm cao nhất (hoà → ưu tiên *Trải nghiệm*, rồi *Bền màu*). Được phép đề xuất
   **lai** ("A + chi tiết X của C") khi bảng điểm cho thấy rõ lý do — vẫn phải dựng và chụp bản lai trước khi hỏi.
6. **Hỏi** theo `duyet.md`: một câu `AskUserQuestion` chọn-một, mỗi phương án một lựa chọn; lựa chọn đầu là phương án
   khuyến nghị kèm `(Khuyên)`; `preview` = đường dẫn ảnh 1440 (+ ảnh màu nhấn khác) và bảng điểm rút gọn;
   `description` nói **phương án này hơn/kém các phương án khác ở đâu**. Thêm lựa chọn "Giữ như hiện tại" khi việc là
   tuỳ chọn.

## Bảng điểm (mẫu ghi vào báo cáo / preview)

```
                 A Ấm-mềm   B Biên tập   C Năng động
Rõ ràng            3          4            3
Thứ bậc            3          4            3
…
Sức hút            3          3            4
Trải nghiệm        4          3            3
Bền màu            4          3            2   ← C vỡ tương phản với xanh lá (ảnh c-xanhla-1440.png, thẻ KPI)
TỔNG (11 trục)    36         37           33
Khuyên: B (cao nhất); A sát nút, hơn B ở Trải nghiệm.
```

## Chống tự khen

- Không chấm phương án "của mình" cao hơn chỉ vì đã đầu tư nhiều hơn — người chấm độc lập nhận tên trung tính.
- Phương án nào chưa chụp đủ (thiếu 390px, thiếu tối, thiếu màu nhấn khác) → trục liên quan tối đa 2.
- Không bịa điểm cho đủ: trục không đánh giá được thì ghi "—" và lý do.
