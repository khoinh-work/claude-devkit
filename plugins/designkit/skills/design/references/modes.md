# Chế độ — chọn trước khi thiết kế

Mượn cách chia của Impeccable (Persuade/Operate/Read/Experience): **chế độ được chọn theo bề mặt
đang làm, không theo sản phẩm**. Trang giới thiệu của một phần mềm ERP vẫn là Persuade; trang tài
liệu của một hãng thời trang vẫn là Read. Ghi chế độ vào dòng đầu của bản tóm tắt thiết kế.

| Chế độ | Người dùng thành công khi… | Ví dụ (hệ ERP/AI-ERP) | Tham vọng thể hiện ở |
|---|---|---|---|
| **Operate** | hoàn thành công việc | màn hình lõi của sản phẩm, dashboard báo cáo, màn duyệt báo cáo, trang quản trị, form, bảng | độ chính xác, nhất quán, mật độ hợp lý — *không phải* trang trí |
| **Persuade** | quyết định hành động | landing presale, trang giới thiệu module, brochure, trang đăng ký demo | ý tưởng riêng cho khách, hình ảnh thật, một "khoảnh khắc nhớ" |
| **Read** | hiểu được điều gì đó | tài liệu hướng dẫn, đặc tả, changelog, báo cáo dài | cấu trúc dễ quét, độ dài dòng, điều hướng trong trang |
| **Experience** | ở *trong* tác phẩm | showcase, portfolio, bản demo tương tác để trình chiếu | tác phẩm dẫn đầu; giao diện lùi lại |

Việc của kit này **chủ yếu là Operate** (xem `app-screens.md`). Persuade chỉ khi người dùng đòi
trang giới thiệu.

## Mặc định theo chế độ

| | Operate | Persuade | Read |
|---|---|---|---|
| Mật độ | Vừa–cao (hàng bảng 36–44px; xem `app-screens.md`) | Thoáng (khoảng giữa các khối 96–200px) | Thoáng, cột chữ 60–75 ký tự |
| Màu | Trung tính + **một** màu nhấn; màu dành cho *dữ liệu và trạng thái*, không cho khung | Một nền + một mực + một nhấn; có thể có mảng màu lớn | Nền sáng/ấm nhẹ, mực đậm |
| Chữ | Một họ chữ (hai tối đa); thang 5–6 cỡ; số dùng `tabular-nums` | Cỡ rất lớn / rất nhỏ, ít cỡ giữa | 16–18px, leading 1.6 |
| Chuyển động | Gần như không; chỉ phản hồi trạng thái (≤ 200ms) | Một "chữ ký chuyển động" + vào-nhẹ theo khối | Không |
| Hình ảnh | Ảnh chụp sản phẩm thật, avatar, logo; không minh hoạ trang trí | Ảnh/giao diện thật, lớn | Sơ đồ, ảnh chụp màn hình có chú thích |
| Viền & đường kẻ | Chuẩn (viền mảnh, kẻ bảng) | Hạn chế; dùng khoảng trắng và đổi tông nền | Hạn chế |
| Thư viện hiệu ứng (React Bits, Canvas UI…) | **Không** | Một chỗ, có kiểm ngân sách hiệu năng (xem `libraries.md`) | Không |

## Quy trình chọn nhanh

1. Người dùng sẽ *làm việc* trong màn hình này (nhập, duyệt, tra cứu, ra quyết định từ số) → **Operate**.
2. Người dùng sẽ *bị thuyết phục* (chưa biết sản phẩm, chưa có tài khoản) → **Persuade**.
3. Người dùng đến để *đọc, hiểu* → **Read**.
4. Hai chế độ trong một yêu cầu (landing + dashboard phía sau) → làm **hai lượt riêng**, dùng chung
   một DESIGN.md (palette + chữ), mỗi lượt theo luật chế độ của nó. Mảnh giao diện sản phẩm *nằm
   trong* landing tuân theo luật Operate cho phần bên trong.

## Persuade: "hướng" thiết kế (tránh mọi trang giống nhau)

Một mô hình không bị ràng buộc sẽ vẽ trang trung bình của mọi trang nó đã thấy. Cách chữa chung của
taste-skill và Hallmark: **bốc thăm** hướng thay vì tự nghĩ, rồi *chọn có lý do* trong ba hướng.
Kit giữ phần cốt lõi, bỏ máy bốc thăm (taste và hallmark đều cần cài thêm, tải ảnh ngoài, và hợp
trang đẹp hơn là sản phẩm ERP):

1. **Kiểm kê chủ thể**: 8–12 thứ chỉ khách này có (tên và nghĩa của tên, nơi chốn, con số thật,
   ràng buộc riêng, vật liệu, nghi thức công việc, giấy tờ đặc trưng của ngành). Đây là nguồn ý tưởng.
2. **Câu ý tưởng**: *"Trên trang này, **[thứ của khách]** trở thành **[thiết bị bố cục]**."* Điền
   ô thứ nhất từ danh sách kiểm kê, không từ ngành hàng.
3. **Phép thử đối thủ**: thay đối thủ gần nhất của khách vào câu. Câu vẫn đúng ⇒ ý tưởng thuộc về
   *ngành*, không thuộc về khách ⇒ làm lại.
4. **Một thứ sống**: một điều khách có thể bấm/gõ để thấy kết quả bằng dữ liệu thật của họ (gõ tên
   công ty → thấy báo cáo mẫu; chọn kỳ → thấy số). Chạy được bằng ngón cái trên điện thoại, có bản
   thay thế không cần JS.
5. **Lập luận trước, bố cục sau**: liệt kê trang thành các *khẳng định + bằng chứng*, mỗi mục một
   dòng; mục nào không có khẳng định thì xoá. Tránh chuỗi hero → logo → 3 tính năng → lời chứng thực → bảng giá → CTA.

Dữ liệu và tên khách trong trang này là **mẫu của chính khách đó** — không bao giờ lấy của khách khác
(xem `presale.md`).
