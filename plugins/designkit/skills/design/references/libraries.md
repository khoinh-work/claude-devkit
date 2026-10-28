# Thư viện & hiệu ứng: dùng gì, dùng ở đâu

Quy tắc chung: **Operate không dùng thư viện hiệu ứng.** Chúng dành cho trang Persuade/Experience,
tối đa **một** chỗ mỗi trang, và phải qua ngân sách hiệu năng bên dưới. Máy trình diễn của khách
thường yếu hơn máy dev và chiếu qua máy chiếu.

| Thư viện | Là gì | Giấy phép (đọc từ `LICENSE`) | Quyết định cho kit |
|---|---|---|---|
| **React Bits** (DavidHDev) | 215+ component React có chuyển động (chữ, nền, cuộn, WebGL); sao chép mã vào dự án qua jsrepo/shadcn registry; 4 biến thể JS/TS × CSS/Tailwind | MIT + **Commons Clause**: dùng được cho mục đích thương mại **như một phần của ứng dụng/website/sản phẩm**; **cấm bán, cấp phép lại hay phân phối lại chính các component** (riêng lẻ, trong gói, hay bản chuyển ngữ) | **Được dùng làm nguồn cảm hứng và dùng trong Persuade.** Đóng gói *đã biên dịch trong ứng dụng*; **không** đưa mã nguồn component trần cho khách như một thư viện/bộ sưu tập. Không chắc → hỏi tác giả |
| **Canvas UI** (DavidHDev) | 35 component vẽ trên canvas (chất lỏng, kính, shader, 3D) chạy *trên* DOM thật; WebGL hoặc WebGPU; dựa API "HTML-in-canvas" **thử nghiệm**, có phương án thay thế bằng lớp phủ GPU | Cùng giấy phép Commons Clause như trên | **Chỉ Experience/Persuade**, và chỉ sau khi kiểm hỗ trợ trình duyệt đích. Không dùng cho Operate (lớp WebGL trên bảng dữ liệu = rủi ro hiệu năng + khả năng tiếp cận) |
| **GSAP** (GreenSock) | Thư viện animation, timeline, ScrollTrigger, SplitText… | MIT cho bộ skill; README chính thức nói **GSAP và mọi plugin miễn phí kể cả thương mại** (sau khi Webflow mua lại) — kiểm lại điều khoản thư viện `gsap` trên npm trước khi giao sản phẩm trả phí | Dùng cho Persuade/Experience khi CSS không đủ (xem `motion.md`) |
| **Motion** (framer-motion) | Lò xo, layout animation, kéo thả cho React | MIT | Thêm có lý do (kéo thả, layout) — lõi iERP hiện không có |
| **scroll-world** (oso95) | Dựng landing "bay xuyên thế giới" bằng chuỗi video AI (Higgsfield + Monid/Seedance, trả tiền theo clip, ~27 USD cho chuỗi 6 cảnh theo README) | MIT | **Không dùng làm mặc định**: phụ thuộc dịch vụ trả phí bên ngoài, cần ffmpeg/CLI, video nặng, không hợp ERP. Ghi nhận ý tưởng *cuộn điều khiển thời gian video* cho showcase đặc biệt, hỏi trước vì có chi phí |
| **Impeccable** (pbakaus) | 1 skill + 24 lệnh + 62 luật dò (engine Rust) | Apache-2.0 | **Không cài.** Skill tải một **tệp thực thi** về `~/.impeccable/bin/` ở lần chạy đầu — không đưa nhị phân tải tự động vào máy theo mặc định. Lấy *ý tưởng và luật*, viết lại luật dò bằng `designlint.mjs` (không phụ thuộc, có test) |
| **Hallmark** (nutlope) | 50 theme + sloplint + reviewer ngữ cảnh mới | MIT | Lấy mô hình *Floor/Reflex/Finish* và "reviewer ngữ cảnh mới"; không lấy 50 theme (hướng trang đẹp, ảnh thư viện ngoài) |
| **taste-skill** (Leonxlnx) | Máy "bốc thăm" hướng + inspector + chương app-screens | MIT | Lấy chương app-screens, phép thử đối thủ, quy trình nhìn–sửa. Không lấy máy bốc thăm/`assets.mjs` (tải ảnh từ bộ sưu tập mở) |
| **Open Design** (nexu-io) | Cả không gian làm việc + 152 hệ thiết kế + `craft/` | Apache-2.0 | Lấy `craft/` (trạng thái, chống-slop, a11y, chuyển động); không dựng cả nền tảng |
| **awesome-design-md** (VoltAgent) | 84 tệp DESIGN.md phân tích giao diện của các thương hiệu thật | MIT (nội dung là *phân tích* thiết kế của người khác) | **Chỉ dùng để học định dạng.** Không chép bảng màu/phông của một thương hiệu thật vào sản phẩm của khách khác — vừa vi phạm quy tắc workspace (dữ liệu khách A không dùng cho khách B), vừa dễ sao chép nhận diện |
| **Google design.md** | Định dạng + CLI `lint`/`diff` cho DESIGN.md | Apache-2.0 | **Chuẩn dùng cho kit** (xem `design-md.md`) |

## Ngân sách hiệu ứng (trang Persuade)

- Tối đa **một** hiệu ứng nặng (shader/WebGL/canvas) mỗi trang; phải có bản thay thế tĩnh khi
  `prefers-reduced-motion`, khi không có WebGL, và khi tải chậm.
- Chạy thử trên **máy yếu nhất sẽ trình diễn** (không phải máy dev); FPS ≥ 50 khi cuộn, LCP ≤ 2.5s trên mạng nội bộ của khách.
- Hiệu ứng không được che nội dung bấm/chọn/đọc; chữ vẫn chọn được, liên kết vẫn bấm được.
- Mỗi thư viện thêm vào: ghi tên, phiên bản, giấy phép, kích thước gói vào `DESIGN.md` mục *Phụ thuộc hiệu ứng*.
- Mã nguồn tải từ nơi khác dán vào dự án: ghi nguồn ở đầu tệp; kiểm giấy phép; không đưa vào gói giao khách nếu giấy phép cấm phân phối lại.

## Điều đã kiểm và điều chưa

- Đã đọc `LICENSE` của từng repo trong bảng (không suy từ tên). Tôi không phải luật sư: điểm
  "tệp nguồn component trần giao cho khách" là chỗ mờ — hỏi tác giả hoặc mua giấy phép Pro nếu
  cần giao mã nguồn.
- Chưa chạy mã của bất kỳ repo nào (chỉ đọc). `designlint`/`shot` của kit là mã tự viết, có test.
