# Chuyển động

Nguồn chính: triết lý của Emil Kowalski (repo `emilkowalski/skills`, skill `emil-design-eng`),
`animation-discipline` của open-design, và skill GSAP chính thức (`greensock/gsap-skills`).
Stack mặc định của lõi iERP là React 18 + Vite + CSS thuần, **không** có thư viện chuyển động →
**CSS trước, thư viện sau**.

## 1. Có nên chuyển động không? (hỏi theo thứ tự)

**Câu 1 — tần suất.** Người dùng thấy nó bao nhiêu lần?

| Tần suất | Quyết định |
|---|---|
| Hàng trăm lần/ngày (phím tắt, mở/đóng command palette, chuyển hàng trong bảng) | **Không chuyển động. Không bao giờ.** |
| Hàng chục lần/ngày (hover, điều hướng danh sách) | Bỏ hoặc giảm mạnh |
| Thỉnh thoảng (modal, ngăn kéo, toast) | Chuyển động chuẩn |
| Hiếm/lần đầu (hướng dẫn, ăn mừng) | Có thể thêm niềm vui |

**Không bao giờ animate hành động khởi từ bàn phím** — lặp hàng trăm lần mỗi ngày, animation làm nó
chậm và rời rạc. (Raycast không có animation mở/đóng — và đó là trải nghiệm tối ưu.) Nhập liệu
ERP là cực đoan của quy tắc này: **Operate gần như không animate.**

**Câu 2 — mục đích.** Chỉ có năm lý do hợp lệ: *nhất quán không gian* (toast vào và ra cùng hướng) ·
*chỉ trạng thái* · *giải thích* (animation tiếp thị cho thấy tính năng chạy thế nào) · *phản hồi*
(nút lún khi bấm) · *tránh thay đổi đột ngột* (phần tử xuất hiện/biến mất không chuyển tiếp trông
như lỗi). "Trông ngầu" mà người dùng thấy nhiều lần → không animate.

## 2. Đường cong & thời lượng

```css
:root {
  --ease-out:    cubic-bezier(0.23, 1, 0.32, 1);    /* vào/ra, phản hồi: mặc định */
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);   /* di chuyển trên màn hình */
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);    /* ngăn kéo kiểu iOS */
  --dur-press: 120ms; --dur-hover: 150ms; --dur-pop: 200ms; --dur-panel: 280ms;
}
```

- Vào/ra → `ease-out`. Di chuyển/biến hình trên màn → `ease-in-out`. Đổi màu/hover → `ease`. Chuyển động đều (thanh tiến trình) → `linear`.
- **Không `ease-in` cho UI** — nó chậm đúng lúc người dùng đang nhìn nhất. `ease-out` 200ms *cảm giác* nhanh hơn `ease-in` 200ms.
- Thời lượng: nhấn nút 100–160ms · tooltip/popover nhỏ 125–200ms · dropdown 150–250ms · modal/ngăn kéo 200–500ms. **UI dưới 300ms** (lint báo >400ms).
- Bất đối xứng: *chậm khi người dùng đang quyết định, nhanh khi hệ thống đang phản hồi* (giữ-để-xoá 2s tuyến tính, thả ra 200ms).
- Đừng tự chế đường cong — lấy từ easing.dev / easings.co.

## 3. Công thức nhỏ nhưng quyết định

| Làm | Không làm |
|---|---|
| Nút: `:active { transform: scale(0.97) }` | Nút không phản hồi khi bấm |
| Vào từ `scale(0.95)` + `opacity:0` | Vào từ `scale(0)` (không có gì trong đời thật xuất hiện từ hư không) |
| Popover scale từ **vị trí trigger** (`transform-origin`) | Popover scale từ tâm (modal thì giữ tâm) |
| Tooltip: lần đầu trễ, các tooltip kế tiếp mở tức thì | Mỗi tooltip đều trễ + animate |
| CSS **transition** cho thứ có thể bị ngắt (toast, bật/tắt) | `@keyframes` cho thứ bấm liên tục (khởi động lại từ 0) |
| `@starting-style` cho hiệu ứng vào (khi trình duyệt đích hỗ trợ) | `useEffect` + `mounted` chỉ để animate vào |
| Chuyển tiếp lệch → thêm `filter: blur(2px)` ngắn để che | Blur > 20px (đắt, nhất là Safari) |
| Stagger 30–80ms giữa các phần tử, **không chặn tương tác** | Stagger dài làm giao diện chậm |
| Hover gói trong `@media (hover: hover) and (pointer: fine)` | Hover transform trần (kẹt trên cảm ứng) |
| Chỉ `transform` và `opacity` (chạy trên GPU, bỏ qua layout/paint) | width/height/margin/padding |

Đổi **biến CSS ở phần tử cha** làm tính lại style của mọi con — khi kéo thả, cập nhật `transform`
trực tiếp trên phần tử thay vì đặt `--swipe-amount` trên container.

**Lò xo (spring)** chỉ cho: kéo-thả có quán tính, phần tử "sống", cử chỉ bị ngắt giữa chừng. Giữ
`bounce` 0.1–0.3. Trang trí theo chuột có thể dùng lò xo; **biểu đồ chức năng thì không**.

**Cử chỉ**: gạt nhanh đủ để đóng (vận tốc ~0.11 px/ms) dù chưa quá ngưỡng quãng đường; giảm chấn ở
biên; bắt con trỏ (`setPointerCapture`) khi kéo; bỏ qua điểm chạm thứ hai.

## 4. Giảm chuyển động (bắt buộc — Floor F2)

"Giảm" nghĩa là ít hơn và êm hơn, **không phải bằng không**: giữ chuyển opacity/màu giúp hiểu; bỏ
dịch chuyển/xoay/phóng.

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }
}
```

(Bản thô để làm sàn; thành phần quan trọng nên có nhánh riêng giữ fade.) Nội dung phải **hiện khi
tắt JS** — không bao giờ ẩn mặc định chờ script bật lên.

## 5. Chọn công cụ

| Nhu cầu | Dùng |
|---|---|
| Phản hồi trạng thái, hover, vào/ra đơn giản | **CSS** `transition` / `@starting-style` (mặc định) |
| Chuỗi, mốc thời gian, cuộn kích hoạt, ghim, SVG/văn bản tách chữ | **GSAP** (miễn phí, kể cả plugin — theo README chính thức) — chỉ Persuade/Experience |
| Layout animation, kéo thả, lò xo trong React | Motion (framer-motion) — thêm vào có lý do; nhớ shorthand `x/y/scale` chạy trên luồng chính, dùng chuỗi `transform` khi cần mượt dưới tải |
| Điều khiển bằng JS nhưng hiệu năng CSS | Web Animations API (`element.animate`) |
| Hiệu ứng WebGL/canvas trang trí | Xem `libraries.md` — gần như không dùng cho Operate |

**CSS thắng JS khi trình duyệt đang bận** (CSS chạy ngoài luồng chính; animation dựa
`requestAnimationFrame` rớt khung khi đang tải trang) — dùng CSS cho thứ định sẵn, JS cho thứ động và ngắt được.

### GSAP — điều bắt buộc đúng (từ `gsap-skills`)

- React: dùng `useGSAP()` (`@gsap/react`) thay `useEffect`; **luôn truyền `scope`**; dọn dẹp tự chạy khi unmount; bọc callback bằng `contextSafe`. Nếu dùng `useEffect`: `gsap.context(..., ref)` và `return () => ctx.revert()`.
- Chỉ animate `x, y, scale, rotation, opacity` (autoAlpha); tránh width/height/top/left.
- Nhiều phần tử cùng hiệu ứng → `stagger`, không tạo hàng trăm tween riêng; thứ cập nhật liên tục (theo chuột) → `gsap.quickTo()`.
- ScrollTrigger: tạo theo thứ tự trang từ trên xuống (hoặc đặt `refreshPriority`); `ScrollTrigger.refresh()` sau khi bố cục đổi (ảnh/font/nội dung tải xong); ghim chỉ thứ cần; `scrub` giá trị nhỏ và thử trên máy yếu; **kill** trigger khi rời trang (SPA).
- Bọc trong `gsap.matchMedia()` với `(prefers-reduced-motion: reduce)` để tắt/giảm — GSAP không tự tôn trọng reduced-motion.

## 6. Gỡ lỗi chuyển động

- Chạy chậm 2–5× (thử tạm tăng thời lượng, hoặc bảng Animations trong DevTools) để thấy hai trạng thái chồng nhau, `transform-origin` sai, hai thuộc tính lệch pha.
- Duyệt từng khung. **Xem lại hôm sau** — lỗi hiện ra khi mắt đã nghỉ.
- Thử trên thiết bị thật cho cử chỉ cảm ứng; thử trên **máy yếu/máy chiếu của phòng họp**, không chỉ máy dev.
- Khớp tính cách: bảng điều khiển chuyên nghiệp thì gọn và nhanh; chỉ trang tiếp thị mới được "bồng bềnh".
