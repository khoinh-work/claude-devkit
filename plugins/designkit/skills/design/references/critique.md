# Cách nhìn và chấm

Qua cổng máy (lint + shot) chỉ nghĩa là *không đo thấy lỗi cấm*. Nó **không** nghĩa là đẹp, đúng,
hay dùng được. Cả taste-skill, Hallmark và Impeccable đều rút ra cùng một bài học từ thử nghiệm:
bản "sạch" thua bản "giàu" khi giám khảo là người; và người dựng tự chấm bài mình thì rộng tay.
Vì vậy: **nhìn ảnh thật + một người chấm ngữ cảnh mới**.

## 1. Cách nhìn

1. Mở **từng** ảnh `shot.mjs` tạo ra (1440, 768, 390) bằng công cụ Read. Không phán từ mã. Nếu thấy
   vấn đề trong ảnh thì nó có thật, bất kể mã nói gì.
2. Che tên sản phẩm: người lạ có đoán ra *loại sản phẩm* và *việc làm tiếp theo* trong 5 giây không?
3. Với Operate: người dùng có làm được **việc hay nhất** từ màn đầu không? Câu hỏi của màn hình
   có được trả lời bằng khối to nhất không?
4. Với Persuade: khung hình đầu nói được *đây là gì và làm gì tiếp* bằng chữ lớn không? Có "một thứ
   sống" không? Ý tưởng có qua *phép thử đối thủ* không (xem `modes.md`)?
5. Nhìn **chuỗi thử tiếng Việt**: dấu có đè/cắt không? Nhãn dài có vỡ bố cục không?
6. Nhìn **bốn trạng thái** (tải/rỗng/lỗi/biên), không chỉ trạng thái đẹp.

## 2. Thang điểm (mỗi trục 0–4, ghi bằng chứng bằng một dòng)

| Trục | 0 = hỏng | 4 = xuất sắc |
|---|---|---|
| Rõ ràng | Không biết đây là gì/làm gì | Hiểu ngay, một việc chính nổi bật |
| Thứ bậc | Mọi thứ cùng trọng lượng | Mắt đi đúng thứ tự; khối to nhất mang câu hỏi của màn |
| Nhất quán | Một nút ba kiểu | Một hệ: một bán kính/cấp lồng, một kiểu nút chính, một lưới |
| Chữ & màu | Mặc định trình duyệt/Tailwind | Thang rõ, tương phản đạt, màu mang nghĩa |
| Trạng thái & biên | Chỉ có trạng thái đẹp | Đủ năm trạng thái, ca biên không vỡ |
| Tiếp cận | Bàn phím mất dấu, thiếu nhãn | Focus, nhãn, tương phản, giảm chuyển động đều đạt |
| Bản sắc | Có thể là của ai cũng được | Có một thứ chỉ sản phẩm/khách này có |
| Thích hợp tiếng Việt | Dấu rớt font, nhãn cứng | Phông có subset, nhãn co giãn, định dạng vi-VN |

**Ba trục chọn phương án** (dùng khi so nhiều phương án — `chon-phuong-an.md`; chấm một bản thì tuỳ chọn):

| Trục | 0 = hỏng | 4 = xuất sắc |
|---|---|---|
| Sức hút | Như mẫu mặc định/AI, phẳng vô hồn | Cao cấp, có một chi tiết đáng nhớ, người xem muốn dùng |
| Trải nghiệm | Việc hay nhất nhiều bước, thiếu phản hồi | Việc hay nhất ≤ 1 cú bấm, mọi thao tác có phản hồi, chuyển tiếp có mục đích |
| Bền màu thương hiệu | Chỉ đẹp với một màu nhấn | Đẹp và đạt tương phản với mọi màu nhấn đã thử, sáng lẫn tối |

**Giới hạn trần** (tránh lạm phát điểm): có `FAIL` còn mở → tối đa 2 ở mọi trục liên quan; thiếu
trạng thái lỗi/rỗng → "Trạng thái" tối đa 1; chưa nhìn ảnh 390px → "Rõ ràng" không quá 2.

## 3. Người chấm ngữ cảnh mới

Dùng agent `designkit:design-reviewer` (xem `agents/`). Nó **chỉ nhận**: đường dẫn ảnh chụp, đầu ra
lint/shot, DESIGN.md, câu hỏi của màn hình — **không** nhận lý giải của người dựng, để không bị dẫn
dắt (cùng nguyên tắc "hai đánh giá cô lập" của Impeccable critique và "reviewer ngữ cảnh mới" của
Hallmark). Nó báo lỗi theo mức, **không sửa**.

Người dựng chỉ sửa **mục chặn** (BLOCK) và tối đa **hai vòng**. Mục còn lại → `docs/BACKLOG.md`.

## 4. Mẫu báo cáo của người chấm

```
Chế độ: Operate · Màn: <tên> · Câu hỏi của màn: "<…>"
BLOCK (chặn giao):   1. <file:dòng hoặc ảnh+vùng> — <vấn đề> — <vì sao sai với người dùng>
SHOULD (nên sửa):    …
CONSIDER:            …
Điểm: Rõ ràng 3 (bằng chứng) · Thứ bậc 2 (…) · …
Ba thay đổi sẽ cải thiện nhiều nhất: 1) … 2) … 3) …
Chưa kiểm được: <những gì không thể kiểm — ví dụ chưa có ảnh trạng thái lỗi>
```

## 5. Chống lạm phát đánh giá

- Báo **chỉ** thứ ảnh hưởng đến đúng/sai yêu cầu, tiếp cận hoặc khả năng dùng — không "thêm một lớp trừu tượng", không sở thích cá nhân.
- Không bịa phát hiện cho đủ số. "Không tìm thấy mục chặn" là một kết luận hợp lệ.
- Mỗi BLOCK phải kèm bằng chứng nhìn thấy được (ảnh/dòng) và cách tái hiện.
