---
name: design-audit
description: Read-only audit of an existing UI (page, screen, component or whole app) against the designkit floor, DESIGN.md and Vietnamese-readiness — runs the linter, screenshots at 3 widths and every state, then reports findings by severity with evidence. Changes nothing. Use when the user asks to review, audit, critique, check or "rà soát/đánh giá/kiểm tra" a UI, before a demo or release, or says a screen "looks off / looks AI-made".
argument-hint: "<path or URL of the UI to audit>"
disable-model-invocation: false
---

# design-audit — rà soát giao diện, chỉ đọc

Mục tiêu: `$ARGUMENTS` (đường dẫn tệp/thư mục nguồn, hoặc URL đang chạy). Nếu để trống: hỏi một lần đúng thứ không suy ra được.
`<kit>` = `${CLAUDE_PLUGIN_ROOT}/skills/design`. **Không sửa tệp nào**; báo cáo đi vào chat (và `docs/` chỉ khi người dùng bảo ghi).

## 1. Thu thập bằng chứng (chạy thật)

1. Tìm `DESIGN.md` gần nhất → đọc (hệ đã khoá). Không có thì ghi "không có DESIGN.md" thành một phát hiện (SHOULD).
2. `node "<kit>/scripts/designlint.mjs" <nguồn> --json --no-fail` → đếm FAIL/WARN/INFO, giữ danh sách.
3. Nếu có DESIGN.md: `node "<kit>/scripts/tokens.mjs" check DESIGN.md --json`.
4. Chụp: `node "<kit>/scripts/shot.mjs" <url|tệp> --out .designkit/audit` ở 1440/768/390 (+ `1366,1920` nếu dùng để trình chiếu). Với màn có trạng thái: lặp với `?state=loading|empty|error|edge` nếu app hỗ trợ; **nếu không hỗ trợ, đó là một phát hiện** ("không có cách bật trạng thái rỗng/lỗi để kiểm").
5. Mở **từng** ảnh bằng Read. Nhìn chuỗi tiếng Việt có dấu chồng, cột số, ca dài.
6. **Dữ liệu xấu nhất** (`references/states.md`, mục *Dữ liệu xấu nhất*): nếu màn hình có tham số trạng thái `edge`, chụp nó ở 390px và 1440px và so với trạng thái đẹp; nếu **chưa có** thì *đề xuất* fixture (tên/nhãn/số xấu nhất có thật cho nghiệp vụ này, đúng giới hạn của giản đồ) — **không tự thêm** vì lượt này chỉ đọc. Báo từng lỗi dưới dạng *dấu hiệu → nguyên nhân → sửa* và phân loại **Broken / Ugly / Fragile**.
7. Dev server → nói rõ kết quả có thể khác bản build production.

Thiếu trình duyệt (`shot.mjs` thoát mã 2)? Dùng công cụ trình duyệt khác có sẵn để chụp; nếu cũng không có → ghi **"chưa kiểm bằng mắt"** và hạ mọi kết luận về hiển thị xuống mức *suy từ mã, chưa chạy*.

## 2. Chấm

Dùng `<kit>/references/critique.md` (thang 0–4 theo trục, mẫu báo cáo, giới hạn trần). Phân mức:

| Mức | Nghĩa | Ví dụ |
|---|---|---|
| **BLOCK** | Sai/hỏng/không giao được | Cuộn ngang ở 390; mất vòng focus; số liệu không khớp tổng; dữ liệu khách khác lọt vào demo; không có trạng thái lỗi trên màn dính tiền |
| **SHOULD** | Nên sửa trước khi giao | Phông thiếu subset Việt; WARN của lint chưa có lý do; không có `?state=` |
| **CONSIDER** | Cải thiện | Bản sắc còn chung chung; nhịp khoảng cách |

Chỉ báo điều ảnh hưởng đến **đúng/sai yêu cầu, tiếp cận, dùng được, hoặc rủi ro khi trình diễn**. Không báo sở thích, không bịa cho đủ số. "Không có mục chặn" là kết luận hợp lệ. Mỗi BLOCK/SHOULD kèm `tệp:dòng` hoặc ảnh + vùng, cách tái hiện, vì sao sai với người dùng.

Việc rà **sâu hoặc có rủi ro cao** (màn khách xem, màn duyệt/xoá/tiền): gọi agent `designkit:design-reviewer` với đúng thứ nó cần (ảnh, đầu ra lint/shot, DESIGN.md, câu hỏi của màn) và hợp nhất kết quả; không đưa nhận xét của bạn cho nó.

## 3. Báo cáo

```
Đối tượng · Chế độ · Câu hỏi của màn hình
Đã chạy:  lint FAIL x/WARN y · tokens check … · shot 1440/768/390 [trạng thái …] · ảnh đã mở: …
BLOCK / SHOULD / CONSIDER  (mỗi mục: bằng chứng → vì sao → gợi ý hướng sửa, KHÔNG sửa)
Điểm 8 trục (một dòng bằng chứng mỗi trục)
Ba thay đổi có tác động lớn nhất
Chưa kiểm được: …  ·  Suy từ mã, chưa chạy: …
```

Kết thúc bằng **cổng duyệt** (`<kit>/references/duyet.md`): một câu `AskUserQuestion` `multiSelect` liệt kê các phát hiện
(mỗi lựa chọn: mức · bằng chứng · hướng sửa; BLOCK để đầu, `(Khuyên)`), cộng một câu "sửa bằng cách nào" nếu có nhiều
hướng. Mục được chọn → sửa qua `/designkit:design` (vẫn qua cổng duyệt của nó cho chi tiết); mục không chọn → `docs/BACKLOG.md`
khi người dùng đồng ý ghi.
