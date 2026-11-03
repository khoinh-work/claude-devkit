# designkit — kỷ luật thiết kế giao diện, dùng ở mọi dự án

Plugin anh em của `devkit` (cùng marketplace `devkit-market`). Mục tiêu: giao diện Claude dựng ra
**trông được thiết kế, không trông như máy sinh** — ưu tiên **màn hình làm việc kiểu ERP** (Operate),
sau đó trang giới thiệu (Persuade) và tài liệu (Read) — và **đúng cho tiếng Việt**.

Học từ 11 repo giao diện (ghi chép đầy đủ, kể cả cái bỏ và vì sao: [docs/NGUON-THAM-KHAO.md](docs/NGUON-THAM-KHAO.md)).
Nguyên tắc rút ra: **số liệu devkit cho thấy skill hẹp được dùng, hệ nhiều lệnh thì không** — nên kit nhỏ,
mỗi thứ một việc, và cổng kiểm là mã chạy được có test.

## Luật chung: đề xuất → duyệt trên màn hình câu hỏi → mới làm

Từ 30/10/2026 mọi skill (`design`, `motion`, `design-audit`, `design-md`) có **cổng duyệt bắt buộc**: trước mọi thay đổi,
Claude đưa đề xuất lên màn hình câu hỏi lựa chọn (`AskUserQuestion`) — mỗi quyết định một câu, có khuyến nghị và
`preview` trước/sau — và chỉ làm phần người dùng chọn. Việc chỉ đọc (lint, chụp, rà) không cần duyệt. Phiên không
tương tác thì chỉ viết đề xuất, không sửa. Chi tiết: [`skills/design/references/duyet.md`](skills/design/references/duyet.md).

## Có gì

| Thành phần | Việc |
|---|---|
| `/designkit:design` | Dựng/sửa giao diện: đọc DESIGN.md → chọn chế độ → tóm tắt → dựng → **cổng chạy thật** → nhìn ảnh → báo cáo |
| `/designkit:design-audit` | Rà soát chỉ-đọc một UI có sẵn: lint + chụp 3 độ rộng + dữ liệu xấu nhất → BLOCK/SHOULD/CONSIDER |
| `/designkit:design-md` | Tạo/ghi lại/kiểm `DESIGN.md` (định dạng Google), sinh `tokens.css`, **thương hiệu theo từng khách** |
| `/designkit:motion` | Thêm/rà chuyển động: "có nên animate không" → đường cong → công cụ → reduced-motion |
| Agent `designkit:design-reviewer` | Người chấm ngữ cảnh mới, chỉ-đọc (hook devkit cưỡng chế), chỉ nhận ảnh + kết quả máy |
| `scripts/designlint.mjs` | 29 luật tĩnh (8 FAIL · 19 WARN · 2 INFO) cho HTML/CSS/JSX/TSX/Vue/Svelte + Tailwind; miễn trừ phải có lý do |
| `scripts/shot.mjs` | Chụp ở 1440/768/390 bằng Chrome/Edge **có sẵn** (không cài gì): cuộn ngang (kể cả bị `overflow-x:clip` giấu), lỗi console, ảnh hỏng, font không tải, vòng focus, vùng bấm |
| `scripts/tokens.mjs` | `DESIGN.md` → `tokens.css` (`--scope` cho từng khách) + kiểm tham chiếu/tương phản WCAG/phông có dấu Việt |
| Hook `PostToolUse` (lint) | Sau mỗi lần Edit/Write tệp UI, chạy `designlint` lên đúng tệp đó và đưa FAIL/WARN cho Claude (không chặn, im lặng khi sạch). "Tệp UI" gồm cả `.js/.ts` mang CSS/markup và tệp khai trong `include` của `.claude/designkit.json` (vd `{"include":["ui/public/vendor/aiierp-*.js"]}`) |
| Hook `UserPromptSubmit` (nhận việc) | Câu yêu cầu dính giao diện → tự chèn lời nhắc dùng skill designkit, cổng duyệt, chọn phương án |
| Hook `PreToolUse` (cổng duyệt) | **Chặn** Edit/Write tệp UI khi phiên chưa có `AskUserQuestion`/`ExitPlanMode` (marker ở `~/.claude/designkit-state/`). Miễn: `.md`, `docs/`, test, fixture. Chỉ biết phiên *đã hỏi*, không biết câu hỏi đúng chủ đề — luật `duyet.md` vẫn áp |
| Tắt | `DESIGNKIT_HOOK=off` (tất cả) · `DESIGNKIT_GATE=off` (cổng) · `DESIGNKIT_NHAN=off` (nhắc) · hoặc tệp `.claude/designkit.off` |
| Chọn phương án | `skills/design/references/chon-phuong-an.md`: 2–3 phương án thật, tự chấm 11 trục (thêm Sức hút · Trải nghiệm · Bền màu thương hiệu), reviewer chấm độc lập, khuyến nghị cao nhất |
| `references/` | floor · modes · app-screens · states · vietnamese · motion · libraries · presale · critique · design-md |
| `templates/` | `DESIGN.template.md`, `tokens.css`, `base.css`, `operate-example.html` (ví dụ chuẩn, 5 trạng thái) |

## Cài (một lần mỗi máy)

Marketplace `devkit-market` đã trỏ `E:\claude-devkit` nên chỉ cần:

```bash
claude plugin install designkit@devkit-market
```

Thử không cài: `claude --plugin-dir E:/claude-devkit/plugins/designkit`. Bản đã cài nằm trong cache: sửa xong phải `claude plugin marketplace update devkit-market` + `claude plugin update designkit@devkit-market`, rồi mở phiên mới.

## Dùng

```text
/designkit:design màn hình duyệt phiếu chi, bảng + bộ lọc + trạng thái lỗi
/designkit:design-audit http://localhost:5173/bao-cao
/designkit:design-md document          # ghi lại hệ thiết kế đang chạy
/designkit:design-md brand <khách>     # đổi thương hiệu bằng token, không sửa component
```

Hoặc cứ mô tả việc ("làm màn hình…", "trông còn giống AI") — các skill tự nhận theo mô tả.

Chạy công cụ trực tiếp:

```bash
K=E:/claude-devkit/plugins/designkit/skills/design/scripts
node $K/designlint.mjs src/ [--json] [--strict] [--lang en]
node $K/shot.mjs http://localhost:5173 --out .designkit/shots [--widths 1440,768,390] [--limit 90]
node $K/tokens.mjs check DESIGN.md && node $K/tokens.mjs css DESIGN.md --out src/tokens.css
```

Miễn trừ một cảnh báo: `designkit-ignore: <mã-luật> -- <lý do thật>` ngay dòng đó hoặc dòng trên (thiếu lý do = không có hiệu lực).

## Kiểm thử

```bash
npm test                  # mặc định, không mở trình duyệt (linter, tokens, template, tài liệu)
npm run test:design-e2e   # mở Chrome/Edge thật: shot + ví dụ Operate 5 trạng thái × 3 độ rộng
```

Test trình duyệt tách riêng có chủ đích: chạy đồng thời với bộ test hook của devkit thì làm các test
có hạn giờ ngắn chập chờn (đã đo). Tài liệu cũng có test: mã luật trong `floor.md` phải tồn tại trong
linter, mọi tệp được trích phải có, kit không được nêu tên khách hàng nào.

## Thêm một luật

1. Thêm vào `RULES` và logic trong `designlint.mjs`. 2. Thêm ca vào `tests/fixtures/design/bad/` (và một
ca *gần đúng nhưng hợp lệ* vào test `near-misses`). 3. Ghi vào `references/floor.md`. 4. `npm test` —
phải **thấy đỏ** khi bạn phá luật, rồi mới tin nó.

## Giới hạn đã biết (đừng tin quá mức)

- `designlint` là regex theo dòng/khối, không phải trình phân tích đầy đủ: bỏ sót CSS-in-JS động và style sinh lúc chạy; có thể báo nhầm ở chuỗi lạ. `shot` mới thấy kết quả dựng thật.
- `shot` cần Node ≥ 22 và Chrome/Edge/Chromium; không chụp được trạng thái cần đăng nhập trừ khi bạn cung cấp URL đã sẵn phiên. Không đo được độ mượt chuyển động.
- Danh sách phông "không có subset vietnamese" là ảnh chụp siêu dữ liệu Google Fonts (2026-10) — kiểm lại trước khi chốt.
- Chưa chạy bộ lint chính thức `@google/design.md` (môi trường chặn tải gói); `tokens.mjs check` là bản tự viết có test.
- Kit không thay con mắt: điểm "đẹp" vẫn phải nhìn ảnh.

## Việc còn mở

- Áp kit lên các dự án khác ngoài `ai-ierp-multidb/web` — chạy `/designkit:design-audit` rồi `/designkit:design-md document` ở từng dự án.
- Chạy bộ lint chính thức `@google/design.md` khi có thể tải gói (lệnh ở `references/design-md.md`).
