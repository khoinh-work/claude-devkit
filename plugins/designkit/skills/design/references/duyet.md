# Cổng duyệt — đề xuất trước, người dùng chọn trên màn hình câu hỏi, rồi mới làm

Luật của mọi skill designkit (design · motion · design-audit · design-md). Thêm 30/10/2026 theo yêu cầu của Khôi:
"tất cả những gì định làm đều phải đưa ra đề xuất rồi hỏi người dùng duyệt thông qua màn hình các câu hỏi lựa chọn".

Lý do (sự cố có thật, 30/10): tự quyết "thẻ số đầu tiên là quan trọng nhất" rồi tô viền riêng cho nó — người dùng
thấy một thẻ lệch hẳn ba thẻ còn lại, không ai yêu cầu. Mọi suy đoán về Ý NGHĨA của dữ liệu hay Ý MUỐN của người
dùng là một quyết định của họ, không phải của Claude.

## Cưỡng chế tự động (từ 03/11/2026)

Không dựa vào việc nhớ — plugin có hook:

| Hook | Làm gì |
|---|---|
| `designkit-nhan-viec.mjs` (UserPromptSubmit) | Câu yêu cầu dính giao diện → chèn lời nhắc dùng skill designkit + cổng duyệt + chọn phương án |
| `designkit-cong-duyet.mjs` (PreToolUse Edit/Write) | **Chặn** sửa tệp giao diện khi phiên chưa có `AskUserQuestion`/`ExitPlanMode` nào |
| `designkit-cong-duyet.mjs` (PostToolUse AskUserQuestion/ExitPlanMode) | Ghi marker phiên đã hỏi duyệt |
| `design-lint-hook.mjs` (PostToolUse Edit/Write) | Lint tệp vừa sửa (kể cả .js/.ts mang CSS, tệp trong `include` của `.claude/designkit.json`) |

Cổng chỉ biết phiên **đã hỏi** — không biết câu hỏi có đúng chủ đề. Mỗi thay đổi mới vẫn phải có câu hỏi của riêng nó
theo luật dưới đây. Tắt: `DESIGNKIT_GATE=off` / `DESIGNKIT_NHAN=off` / `DESIGNKIT_HOOK=off` (tắt cả lint), hoặc tệp
`.claude/designkit.off`.

## Cái gì phải duyệt

Mọi việc **làm thay đổi** thứ người dùng nhìn thấy hoặc tệp của họ:

- sửa/thêm mã giao diện, CSS, hiệu ứng, bố cục, màu, chữ;
- tạo/sửa `DESIGN.md`, `tokens.css`, `base.css`;
- sửa theo phát hiện của `design-audit` / `designkit:design-reviewer` / `designlint` WARN;
- mọi **suy đoán** thay người dùng: thẻ nào quan trọng, dữ liệu nào là "tốt", màu nào là thương hiệu, cái gì nên chạy liên tục;
- thêm thư viện, phông, phụ thuộc.

**Không** cần duyệt (chỉ đọc): đọc mã, `designlint`, `shot.mjs`, `tokens.mjs check`, gọi `designkit:design-reviewer`,
viết bản tóm tắt/đề xuất. Lỗi FAIL của chính thay đổi vừa được duyệt (vd sửa cho lint hết FAIL) nằm trong phạm vi đã duyệt.

## Cách hỏi — công cụ `AskUserQuestion`

1. **Một câu hỏi = một quyết định.** Tối đa 4 câu một lần; nhiều hơn thì chia đợt, việc lớn nhất hỏi trước.
2. **2–4 lựa chọn, có khuyến nghị.** Lựa chọn đầu là khuyến nghị, nhãn kết thúc bằng `(Khuyên)`. Luôn có một lựa chọn
   "giữ như cũ / không làm" khi việc đó là tuỳ chọn. Mô tả mỗi lựa chọn nói rõ: **thay đổi gì, ở đâu, đổi lại mất gì**.
3. **Thấy được trước khi chọn.** Việc liên quan hình thức → điền `preview`: phác thảo ASCII trước/sau, đoạn CSS/mã, hoặc
   đường dẫn ảnh `shot.mjs` đã chụp. Lựa chọn so sánh bằng mắt mà không có `preview` là câu hỏi chưa đạt.
4. **Danh sách sửa độc lập** (phát hiện của rà soát, các WARN) → một câu `multiSelect: true`, mỗi mục một lựa chọn kèm
   mức (BLOCK/SHOULD/CONSIDER) và bằng chứng (tệp:dòng hoặc ảnh). BLOCK để đầu và ghi `(Khuyên)`. Câu `multiSelect`
   **không hiện được `preview`** (giới hạn của công cụ) → ghi tên ảnh `shot.mjs` + vùng trong `description`; mục nào cần
   so bằng mắt giữa hai cách làm thì tách thành câu chọn-một riêng có `preview`.
   Không đặt lựa chọn "không làm gì" vào câu `multiSelect` (chọn nó cùng mục khác là mâu thuẫn — đã xảy ra 30/10);
   người dùng bỏ trống mọi ô = không làm.
5. **Câu hỏi tự đứng được**: người dùng có thể chỉ thấy hộp câu hỏi — nêu tên màn/thành phần, không viết "như trên".
6. Viết bằng tiếng Việt, thuật ngữ kỹ thuật giữ nguyên khi đó là cách gọi quen.

## Sau khi người dùng chọn

- Làm **đúng** các lựa chọn đã duyệt, không thêm. Phát hiện việc mới giữa chừng → hỏi tiếp, không tự làm.
- Báo cáo cuối liệt kê: quyết định nào đã duyệt → đã làm gì → chạy kiểm gì (trích kết quả).
- Người dùng chọn "Khác" và ghi chữ → coi đó là chỉ thị mới; mơ hồ thì hỏi lại một câu.

## Khi không hỏi được

Phiên không tương tác (không có `AskUserQuestion`, chạy nền, subagent): **không làm thay đổi**. Viết đề xuất (các câu
hỏi + lựa chọn + khuyến nghị) vào báo cáo và dừng ở đó.

## Mẫu

```
AskUserQuestion({ questions: [{
  header: "Thẻ số",
  question: "4 thẻ số trên dashboard 'Doanh thu T6' đang cùng một kiểu. Có làm nổi một thẻ không?",
  multiSelect: false,
  options: [
    { label: "Giữ 4 thẻ cùng kiểu (Khuyên)", description: "Không thẻ nào khác thẻ nào; chỉ thẻ có cờ noi_bat trong dữ liệu mới khác.",
      preview: "[ Doanh thu ][ Lợi nhuận ][ Tổng 6 tháng ][ Biên LN ]" },
    { label: "Viền nhấn thẻ Doanh thu", description: "Thẻ đầu có viền màu nhấn. Dễ bị hiểu là 'đang chọn'.",
      preview: "[■Doanh thu■][ Lợi nhuận ][ Tổng 6 tháng ][ Biên LN ]" }
  ]
}]})
```
