# Nguồn tham khảo — 11 repo giao diện (đọc ngày 28/10/2026)

Cách làm: `git clone --depth 1` từng repo vào thư mục tạm, **chỉ đọc** (SKILL.md, README, LICENSE,
tài liệu tham chiếu, dữ liệu). **Không chạy mã của repo nào**, không cài bất kỳ thứ gì từ chúng.
Mọi con số trích bên dưới đọc từ chính repo; chỗ nào là suy luận của tôi thì ghi rõ.

## 1. Mỗi repo cho ta gì

| Repo | Là gì (đọc được) | Giấy phép | Lấy | Bỏ / vì sao |
|---|---|---|---|---|
| **ui-ux-pro-max-skill** | Skill tra cứu: 79 phong cách, 192 bảng màu, 74 cặp phông, 119 hướng dẫn UX, 22 stack; CSV + `search.py`; sinh `MASTER.md` | MIT | Thứ tự ưu tiên 10 hạng mục (tiếp cận → chạm → hiệu năng → …); mẫu "Master + ghi đè theo trang"; **dữ liệu phông Google (cột Subsets) để kiểm phông có tiếng Việt** | Cơ chế tra CSV + Python: nặng, kết quả chung chung, thêm phụ thuộc Python |
| **awesome-design-md** | 84 tệp DESIGN.md "phân tích" giao diện của thương hiệu thật | MIT | Học *định dạng* DESIGN.md thực tế trông ra sao | Nội dung: là phân tích thiết kế của người khác; chép vào sản phẩm khách là sai quy tắc workspace và dễ sao nhãn hiệu |
| **open-design** | Cả không gian làm việc (Apache-2.0), 152 hệ thiết kế, `craft/` (13 tệp), templates, plugin | Apache-2.0 | **`craft/`**: *state-coverage*, *anti-ai-slop*, *accessibility-baseline*, *animation-discipline*, *form-validation*, *laws-of-ux*; ý tách "craft phổ quát" khỏi "DESIGN.md riêng" | Cả nền tảng (daemon, Figma plugin, cloud): ngoài phạm vi |
| **taste-skill** | Skill "chống slop": bốc thăm hướng từ thư viện 247 site, inspector trình duyệt thật, vòng nhìn–sửa, **chương app-screens (23 màn hình thật, đo từ điểm ảnh)** | MIT | **Chương app-screens** (8 điều + cảnh báo "sạch mà mỏng thua"); *phép thử đối thủ*; "một thứ sống"; tách luật *đo được* khỏi *gu của chủ repo* | Máy bốc thăm, `assets.mjs` (tải ảnh kho mở), cấm tuyệt đối viền mảnh/gradient/bóng: tự tác giả ghi đó là gu riêng |
| **impeccable** | 1 skill + 24 lệnh + 62 luật dò; engine Rust; chế độ live trên trình duyệt; PRODUCT.md + DESIGN.md | Apache-2.0 | 4 **chế độ** Persuade/Operate/Read/Experience; *craft-floor* (verify/refuse); critique hai đánh giá cô lập; ý "bề mặt trình duyệt" (selection, caret, scrollbar) | **Không cài**: lần chạy đầu *tải nhị phân* về `~/.impeccable/bin/` (rủi ro chuỗi cung ứng); 24 lệnh là quá nhiều — số liệu devkit cho thấy skill hẹp mới được dùng |
| **hallmark** | Skill + 50 theme + `sloplint` (kiểm trong trình duyệt ở 8 độ rộng) + reviewer ngữ cảnh mới | MIT | **Ba tầng Floor/Reflex/Finish**; *waiver có lý do*; hero dựng riêng rồi chấm trước; reviewer ngữ cảnh mới; `minmax(0,1fr)`, `overflow-x: clip` | 50 theme + thư viện 755 ảnh Wikimedia: hướng trang đẹp, không hợp ERP |
| **skills** (Emil Kowalski) | 12 skill về animation/chi tiết giao diện | MIT | Khung quyết định chuyển động (tần suất → mục đích → đường cong → thời lượng), công thức cụ thể, bảng "Trước/Sau/Vì sao"; **`break-ui`**: nạp dữ liệu xấu-nhất *có thật* (đúng giản đồ/đúng thực tế), đổi dữ liệu chứ không đổi component, báo cáo trước khi sửa, bảng "dấu hiệu → nguyên nhân → sửa" | Phần Swift/Expo/Sonner: ngoài phạm vi. *(Lần đọc đầu tôi bỏ sót `break-ui`; phát hiện khi kiểm lại một phát biểu phủ định bằng grep.)* |
| **design.md** (Google) | Đặc tả định dạng DESIGN.md + CLI `lint/diff/export/spec` (11 luật) | Apache-2.0 | **Chuẩn định dạng cho kit**; ý lint tương phản + tham chiếu hỏng | Chưa chạy CLI (môi trường chặn tải gói); tự viết `tokens.mjs check` có test |
| **gsap-skills** (GreenSock) | 8 skill GSAP chính thức + ví dụ React/Vue/Nuxt | MIT (bộ skill) | `useGSAP` + scope + cleanup, `quickTo`, ScrollTrigger refresh/kill, hiệu năng | Không cài mặc định; chỉ dùng cho Persuade |
| **scroll-world** | Dựng landing "bay xuyên thế giới" bằng chuỗi video AI (Higgsfield + Monid, trả phí theo clip) | MIT | Ý tưởng *cuộn điều khiển thời gian video* | Phụ thuộc dịch vụ trả phí + CLI + ffmpeg; không hợp ERP; chi phí ~27 USD/chuỗi 6 cảnh theo README |
| **react-bits** | 215+ component React có chuyển động; sao chép mã qua registry | MIT + Commons Clause | Nguồn cảm hứng; dùng trong Persuade được | Cấm bán/phân phối lại *chính component*; không dùng trong Operate (xem `libraries.md`) |
| **canvas-ui** | 35 component vẽ canvas (shader/3D) chạy trên DOM thật; API "HTML-in-canvas" thử nghiệm | MIT + Commons Clause | Hiểu hướng WebGL trên HTML tương tác | API thử nghiệm + hiệu năng + tiếp cận → chỉ Experience, sau khi kiểm trình duyệt đích |

## 2. Luật nào có nhiều nguồn độc lập nhắc tới (cơ sở của Floor)

Số **tệp tài liệu/dữ liệu** của từng repo có nhắc tới luật (đo bằng `grep` trên đúng thư mục skill/craft
của repo, ngày 28/10/2026). Hạn chế phải nói thẳng: *nhắc tới ≠ cấm* — một tệp có thể khuyên làm
điều ngược lại. Với các luật dưới đây tôi đã đọc câu chữ gốc để xác nhận chiều của luật; chỗ một repo
nhắc nhưng **khuyên khác** thì ghi chú riêng.

| Luật | taste | impeccable | hallmark | open-design | ui-ux-pro | emil |
|---|--:|--:|--:|--:|--:|--:|
| Không `transition: all` | 0 | 0 | 3 | 0 | 1 | 7 |
| Chỉ animate transform + opacity | 1 | 2* | 3 | 0 | 3 | 8 |
| Nhánh `prefers-reduced-motion` | 5 | 2 | 23 | 2 | 13 | 14 |
| `:focus-visible` / vòng focus | 4 | 5 | 36 | 2 | 8 | 1 |
| Tương phản ≥ 4.5:1 | 3 | 4 | 4 | 2 | 7 | 0 |
| Không gradient tím→xanh | 1 | 0** | 6 | 3 | 3 | 0 |
| Không chữ gradient | 2 | 4 | 4 | 0 | 2 | 0 |
| Không emoji làm icon | 2 | 0** | 3 | 3 | 4 | 0 |
| Không thẻ lồng thẻ | 0 | 2 | 3 | 0 | 0 | 0 |
| Không viền trái/phải dày màu | 0 | 2 | 2 | 1 | 1 | 0 |
| Không eyebrow | 5 | 5 | 11 | 2 | 0 | 0 |
| Không bịa số liệu/lời chứng thực/logo | 2 | 7 | 7 | 4 | 2 | 1 |
| Không `ease-in` UI / `scale(0)` | 1 | 0 | 5 | 0 | 2 | 13 |
| Đủ trạng thái tải/rỗng/lỗi | 1 | 13 | 6 | 4 | 20 | 4 |

* Impeccable nhắc transform/opacity để **khuyên mở rộng ra blur, clip-path, mask khi vẫn mượt** — ngược
với "chỉ transform+opacity". Kit theo phía còn lại (Floor F1) vì 4 nguồn (taste, hallmark, ui-ux-pro,
emil) cùng đứng đó và vì máy trình diễn của khách thường yếu.
** Regex không khớp cách diễn đạt của họ (README của Impeccable nói rõ "purple-to-blue gradients" và
bộ luật có `ban-glyph-icons`); các ô 0 này là hạn chế của phép đo, không phải bằng chứng họ cho phép.

Luật vào **Floor** khi ≥ 3 repo nhắc tới theo cùng chiều (hoặc đo được/là lỗi tiếp cận); luật chỉ 2 nguồn
(thẻ lồng thẻ, viền trái dày) vào **Reflex** — cãi được bằng lý do.

## 3. Điều CẢ 11 repo đều bỏ trống (giá trị riêng của kit)

1. **Tiếng Việt như một mối quan tâm thiết kế hạng nhất.** Đã grep toàn bộ 11 repo (bỏ bản dịch README):
   chỉ có nhắc *ngẫu nhiên* — skill `break-ui` của Emil có đúng một dòng trong danh mục ("Đặng Thị Ngọc Hân":
   dấu chồng bị cắt bởi `line-height` sát + `overflow:hidden`); dữ liệu phông của ui-ux-pro-max và
   `font-index.json` của Impeccable có cột/mảng subset `vietnamese`; tài liệu pptx của open-design nhắc
   Be Vietnam Pro. **Không** có luật nào về `line-height`, định dạng `vi-VN`, độ dài chuỗi, cách xưng hô,
   hay *cảnh báo phông phổ biến không có subset Việt*. Ta tự rút từ dữ liệu: trong siêu dữ liệu Google
   Fonts của ui-ux-pro-max, **DM Sans, Figtree, Sora, Outfit, Urbanist, Onest, Instrument Sans… không có
   subset `vietnamese`** — đúng những phông mô hình hay chọn.
2. **ERP/Operate sâu**: bảng dữ liệu lớn, quy trình duyệt, phạm vi quyền, hộp xác nhận xoá, số tiền VNĐ.
   (taste/impeccable/open-design có app-screens nhưng cho SaaS/tiêu dùng.)
3. **Presale nhiều khách**: cô lập dữ liệu/thương hiệu giữa khách, đổi thương hiệu bằng token, phòng
   họp/máy chiếu/mạng kín.
4. **Lỗi mà chính công cụ của họ không bắt**: khi dựng ví dụ chuẩn, `overflow-x: clip` (một luật Floor
   của Hallmark) làm `scrollWidth` luôn bằng viewport — một detector chỉ đo `scrollWidth` sẽ báo "sạch"
   trong khi tiêu đề bị cắt. Kit đo hộp phần tử thay vì `scrollWidth` (có test).

## 4. Đã kiểm, chưa kiểm

**Đã chạy và thấy kết quả** (xem `tests/designkit`, 34 test; 12 test trình duyệt chạy theo yêu cầu bằng
`npm run test:design-e2e`): `designlint.mjs`, `tokens.mjs`, `shot.mjs`, ví dụ Operate chuẩn ở 5 trạng
thái × 3 độ rộng; định dạng `Intl` `vi-VN` trên Node 22.23/ICU 78.2.

**Chưa chạy / suy luận:**
- Bộ lint chính thức `@google/design.md` — không tải được gói ngoài trong phiên này; template đối chiếu với `docs/spec.md` bằng cách đọc.
- Không chạy mã của 11 repo (kể cả script `inspect.mjs`, `sloplint.mjs`) — ta chỉ học ý tưởng.
- Dữ liệu phông "có/không subset vietnamese" là ảnh chụp siêu dữ liệu 2026-10 trong repo ui-ux-pro-max; kiểm lại trên fonts.google.com trước khi chốt.
- Giấy phép Commons Clause: đọc văn bản; không phải ý kiến pháp lý.
- Cảm giác chuyển động thật (độ mượt, máy yếu) không kiểm được bằng ảnh chụp tĩnh.
