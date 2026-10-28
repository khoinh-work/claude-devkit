# Sàn thiết kế (Floor)

Luật nền cho MỌI giao diện, mọi chế độ. Có **ba tầng** — phân biệt để biết cái nào cãi được:

| Tầng | Ý nghĩa | Được bỏ qua khi |
|---|---|---|
| **Floor** | Hỏng chức năng, hỏng khả năng tiếp cận, hoặc là dấu hiệu "máy làm" mà ≥3 nguồn độc lập cùng cấm | Không bao giờ. Chỉ khách hàng chỉ định tên thương hiệu mới đổi được **màu/font**, không đổi được luật |
| **Reflex** | Mặc định mà mô hình hay rơi vào. Đa số là đúng với đa số trang | Có lý do ghi lại được: ghi `designkit-ignore: <id> -- <lý do thật>` ngay tại dòng |
| **Finish** | Chi tiết hoàn thiện | Không chặn giao; trả lời "làm rồi / chưa / vì sao" |

Cột **Kiểm bằng** cho biết ai bắt: `lint` = `designlint.mjs` (chạy được, có test) · `shot` = `shot.mjs`
(đo trong trình duyệt thật) · `mắt` = phải nhìn ảnh chụp, máy không bắt được.

## Floor

| ID | Luật | Vì sao | Kiểm bằng |
|---|---|---|---|
| F1 | Không `transition: all`; chỉ animate `transform`/`opacity` (không width/height/top/left/margin/padding) | `all` kéo theo thuộc tính layout → giật, và vô tình animate thứ không định animate | lint `transition-all`, `animate-layout` |
| F2 | Mọi animation có nhánh `prefers-reduced-motion`; nội dung vẫn hiện khi tắt JS | Người say chuyển động; nội dung ẩn chờ JS là nội dung mất | lint `no-reduced-motion` |
| F3 | Mọi phần tử bấm được có `:focus-visible` nhìn thấy; không `outline: none` trơn | Dùng bàn phím là thật (nhập liệu ERP hàng giờ) | lint `no-focus-visible`, `outline-none`; shot (vòng focus) |
| F4 | Tương phản chữ thường ≥ 4.5:1, chữ lớn ≥ 3:1; màu không phải kênh duy nhất mang nghĩa | Phòng họp chiếu máy chiếu làm mất ~1 bậc tương phản | mắt + shot; công cụ: DESIGN.md lint |
| F5 | Không cuộn ngang ở 390/768/1440; không `100vw` | Nhiều trang hỏng chỉ ở điện thoại | shot `cuộn ngang`; lint `viewport-100vw` |
| F6 | `<img>` luôn có `alt` (rỗng nếu trang trí); `<html lang>` đúng; một `<h1>` | Trình đọc màn hình, SEO, dịch máy | lint `img-no-alt`; shot |
| F7 | Không chữ gradient (`background-clip:text`) và không gradient tím→xanh | Dấu hiệu "AI làm" rõ nhất; 4 nguồn cùng cấm | lint `gradient-text`, `purple-blue-gradient` |
| F8 | Không văn bản giữ chỗ (lorem ipsum, "Tính năng một") | Demo cho khách mà còn lorem là mất uy tín ngay | lint `lorem-filler` |
| F9 | Không bịa số liệu, lời chứng thực, logo khách, số lượng hồ sơ | Khách nhìn ra ngay; trong presale còn là rủi ro pháp lý | mắt + `reviewer` |
| F10 | Mọi màu và font đi qua token khai báo ở `:root` (hoặc DESIGN.md) | Đổi thương hiệu theo khách = đổi token, không sửa component | lint `raw-hex-sprawl` (cảnh báo) |
| F11 | Vùng bấm ≥ 32px (≥ 44px trên cảm ứng); khoảng cách giữa các vùng ≥ 8px | Ngón tay | shot `vùng bấm` |
| F12 | Dấu tiếng Việt hiển thị đúng ở mọi font đang dùng (xem `vietnamese.md`) | Font thiếu subset `vietnamese` → dấu rơi sang font khác, lệch nét | lint `no-vn-font`; mắt |

## Reflex (cãi được bằng lý do)

| ID | Luật | Lint |
|---|---|---|
| R1 | Không viền trái/phải dày màu trên card/callout ("AI dashboard tile") | `side-stripe-border` |
| R2 | Không thẻ lồng thẻ; không lưới thẻ icon-tiêu-đề-mô-tả giống hệt làm cấu trúc trang | mắt |
| R3 | Không nhãn nhỏ phía trên tiêu đề (eyebrow/kicker), không số thứ tự mục 01/02/03 trừ khi thứ tự mang thông tin | `eyebrow` |
| R4 | Không nhãn IN HOA giãn chữ; nhãn dùng chữ thường/câu, nhỏ hơn một bậc | `tracked-caps` |
| R5 | Không glass/blur trang trí; không bóng đổ cứng (blur 0) trừ phong cách chủ đích | `glass-blur`, `hard-shadow` |
| R6 | Không emoji làm icon; icon là SVG một nét, cùng độ dày | `emoji-icon` |
| R7 | Không indigo/tím mặc định của Tailwind làm accent (trừ khi là màu thương hiệu của khách) | `ai-indigo` |
| R8 | Không monospace làm "trang phục kỹ thuật"; mono chỉ cho mã, dữ liệu, số đo | mắt |
| R9 | Không `ease-in` cho UI; không hiện từ `scale(0)` | `ease-in-ui`, `scale-zero` |
| R10 | `<div onClick>` phải là `<button>` (hoặc có `role` + bàn phím) | `click-on-div` |
| R11 | Chữ ≥ 12px (thân bài ≥ 14px trong app, ≥ 16px trong trang đọc) | `tiny-text` |
| R12 | `line-height` ≥ 1.15 cho tiêu đề, ≥ 1.4 cho thân bài (dấu chồng tiếng Việt) | `tight-leading` |
| R13 | Không `letter-spacing` âm sâu hơn −0.04em | `deep-tracking` |
| R14 | Không ảnh giữ chỗ từ CDN ngoài | `placeholder-cdn` |
| R15 | Số/ngày/tiền định dạng bằng `Intl` với `vi-VN` | `locale-default` |

## Finish

- **Bề mặt trình duyệt**: màu chọn văn bản (`::selection`), con trỏ (`caret-color`), thanh cuộn,
  `accent-color` của checkbox/radio, `font-variant-numeric: tabular-nums` cho số — theo bảng màu,
  không để mặc định trình duyệt. Đây là dấu hiệu rẻ nhất cho thấy trang được *xây* chứ không *ghép*.
- **Hover chỉ trong** `@media (hover: hover) and (pointer: fine)` — màn cảm ứng không bị kẹt hover (lint `hover-no-media`).
- **Thời lượng** UI ≤ 300ms (lint `long-duration` báo > 400ms).
- Mọi ô nhập có nhãn hiển thị (placeholder không phải nhãn).
- `text-wrap: balance` cho tiêu đề, `text-wrap: pretty` cho đoạn.
- Trạng thái đủ năm (xem `states.md`).

## Nguồn gốc & chỗ chúng ta KHÁC các repo tham khảo

Floor chỉ giữ luật **có ≥ 2–3 nguồn độc lập đồng ý** hoặc **đo được** (xem `docs/NGUON-THAM-KHAO.md`
của kit). Cố ý KHÔNG kế thừa:

- *Cấm mọi gradient / bóng đổ / đường kẻ mảnh / monospace* của taste-skill: chính tác giả ghi đó là
  "gu của chủ repo", không phải số đo. Trong **Operate** (ERP), viền mảnh và đường kẻ bảng là chuẩn.
- *Cấm eyebrow tuyệt đối* của impeccable: ta để ở mức Reflex vì tiêu đề nhóm trong form ERP đôi khi
  cần nhãn nhóm — nhưng vẫn lint để người viết phải nghĩ.
- *Sinh ngẫu nhiên "hướng" thiết kế* (taste, hallmark `deal`): hợp trang giới thiệu, không hợp một
  sản phẩm ERP cần nhất quán. Ta dùng **một DESIGN.md cho cả sản phẩm**, ngẫu nhiên hoá chỉ ở
  Persuade (xem `modes.md`).
