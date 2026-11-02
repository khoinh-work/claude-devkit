---
name: motion
description: Adds or reviews UI motion with discipline — decides first whether anything should animate at all (frequency, purpose), then picks easing, duration and tool (CSS first; GSAP/Motion only when justified), guarantees reduced-motion fallbacks and checks performance. Use when the user asks for animation, transitions, hover/press feedback, scroll effects, micro-interactions, "hiệu ứng", "chuyển động", or when reviewing existing animation for jank or excess.
argument-hint: "<what should move, where> | review <path>"
---

# motion — chuyển động có kỷ luật

Yêu cầu: `$ARGUMENTS`. `<kit>` = `${CLAUDE_PLUGIN_ROOT}/skills/design`. **Đọc `<kit>/references/motion.md`** (triết lý Emil Kowalski + GSAP chính thức, đã lọc) và `references/libraries.md` nếu định thêm thư viện.

## Trình tự

1. **Chế độ?** Operate → mặc định *không* chuyển động ngoài phản hồi trạng thái (≤ 200ms). Persuade/Experience → được phép "chữ ký chuyển động".
2. **Bốn câu bắt buộc, trả lời bằng văn bản trước khi viết mã:**
   - Người dùng thấy nó bao nhiêu lần/ngày? (≥ hàng trăm → không animate; không bao giờ animate hành động từ bàn phím)
   - Mục đích là gì? (chỉ trạng thái · phản hồi · nhất quán không gian · giải thích · tránh thay đổi đột ngột) — "trông ngầu" không đủ nếu thấy thường xuyên.
   - Đường cong? (vào/ra → ease-out tuỳ chỉnh; không ease-in; không bắt đầu từ `scale(0)`)
   - Thời lượng? (UI < 300ms; nút 100–160ms; hộp thoại ≤ 500ms)
2b. **Duyệt (bắt buộc, `<kit>/references/duyet.md`)**: đưa từng hiệu ứng định thêm/sửa lên `AskUserQuestion` — mỗi câu
   một hiệu ứng (hoặc `multiSelect` cho danh sách hiệu ứng độc lập), mô tả nêu bốn câu trả lời ở trên (tần suất · mục
   đích · đường cong · thời lượng) và chỗ áp; lựa chọn "không animate" luôn có mặt. Chuyển động **liên tục** (lặp > 5s)
   và mọi suy đoán "cái gì quan trọng để nhấn" phải là câu hỏi riêng. Chưa duyệt → không viết mã.
3. **Công cụ**: CSS `transition`/`@starting-style` trước. GSAP chỉ cho chuỗi/cuộn kích hoạt/ghim/tách chữ trong Persuade; Motion cho kéo thả/lò xo/layout trong React. Thêm thư viện → ghi vào DESIGN.md (*Phụ thuộc hiệu ứng*) + kiểm giấy phép (`libraries.md`).
4. **Viết**: chỉ `transform` và `opacity`; không `transition: all`; hover bọc `@media (hover: hover) and (pointer: fine)`; phần tử có thể bị ngắt dùng transition, không keyframes; stagger 30–80ms và **không chặn tương tác**.
5. **Giảm chuyển động** (bắt buộc): nhánh `prefers-reduced-motion: reduce` giữ fade, bỏ dịch chuyển/xoay/phóng; nội dung hiện khi tắt JS. GSAP thì bọc `gsap.matchMedia()`. React + GSAP: `useGSAP({ scope })`, không `useEffect` trần.
6. **Kiểm thật**:
   ```bash
   node "<kit>/scripts/designlint.mjs" <tệp>        # transition-all, animate-layout, ease-in-ui, scale-zero, long-duration, hover-no-media, no-reduced-motion
   node "<kit>/scripts/shot.mjs" <url|tệp> --out .designkit/motion
   ```
   Rồi **xem chuyển động**: chạy chậm 2–5× (thử tạm tăng thời lượng hoặc bảng Animations của DevTools) tìm hai trạng thái chồng nhau, `transform-origin` sai, thuộc tính lệch pha. Thử trên **máy yếu/máy chiếu** nếu dùng cho trình diễn; ảnh chụp tĩnh *không* chứng minh chuyển động mượt — nói rõ giới hạn này khi báo cáo.

## `review <đường dẫn>`

Chỉ đọc: liệt kê mọi animation/transition (`grep` `@keyframes|transition|animation|gsap|motion`), phân loại theo bốn câu trên, báo bảng **Trước | Sau | Vì sao** (định dạng của Emil: một bảng markdown, mỗi dòng một vấn đề). Báo những cái *nên bỏ* lẫn cái nên sửa. Không sửa tệp. Kết thúc bằng một câu `AskUserQuestion` `multiSelect` (mỗi dòng
của bảng là một lựa chọn: sửa/bỏ hiệu ứng nào) theo `<kit>/references/duyet.md`; chỉ sửa mục được chọn.

## Báo cáo

Nêu: hiệu ứng nào người dùng đã duyệt → đã làm · cái gì chuyển động và **vì sao được phép** · công cụ chọn và lý do · kết quả `designlint` (trích) · nhánh reduced-motion · chưa kiểm được (cảm giác thật, máy yếu, thiết bị cảm ứng).
