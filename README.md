# claude-devkit

> **Mới dùng? Đọc [HUONG-DAN-NHANH.md](HUONG-DAN-NHANH.md) — 5 phút là cài và dùng được.**
> Phần dưới đây là tài liệu đầy đủ cho người muốn sửa hoặc mở rộng bộ khung.

Bộ khung kiến trúc agent cho Claude Code, dùng lại được cho **mọi dự án phần mềm**. Phần chung
đóng gói thành plugin `devkit`; phần riêng của từng dự án là dữ liệu trong `.claude/devkit.json`.
Lý do của từng lựa chọn: [DESIGN.md](DESIGN.md).

## Có gì

| Thành phần | Tên | Việc |
|---|---|---|
| Luật điều phối | `orchestration.md` | Nạp vào mọi phiên: chia việc Nhỏ/Vừa/Lớn, khi nào gọi agent nào, luật bằng chứng, trần vòng sửa |
| Chế độ tự động | `/devkit:giao` + hook `stop-gate` | Giao một việc Vừa/Lớn → tự phân tích, hỏi duyệt **một lần** (bảng chọn), làm → kiểm → sửa (có trần vòng) → nghiệm thu bằng lệnh thật. Claude tự nhận việc, không cần gõ lệnh. Ngân sách: Vừa ≤ 2 agent, Lớn ≤ 6 |
| Agent (7) | `devkit:analyst` · `implementer` · `verifier` · `critic` · `security-reviewer` · `writer` · `researcher` | Claude tự gọi theo luật điều phối; 3 agent chấm bài bị hook cưỡng chế chỉ-đọc; `researcher` không có công cụ ghi |
| Skill (8) | `/devkit:giao` · `/devkit:y-tuong` · `/devkit:setup-project` · `/devkit:spec` · `/devkit:log-pitfall` · `/devkit:audit-kit` · `/devkit:kien-truc-agent` · `/devkit:kiem-bao-mat-deploy` | Mỗi cái một việc hẹp. `y-tuong`: brainstorm 3–5 ý tưởng từ tri thức model + kiểm thị trường có trần (1 researcher, ≤ 5 lượt tìm), lưu `docs/research/` để dùng lại, hỏi người dùng chọn. `kien-truc-agent`: **tự chạy mỗi khi được yêu cầu thiết kế kiến trúc dự án** — dựng kèm kiến trúc làm việc của Claude (AGENTS.md, devkit.json, settings, rule theo đường dẫn, agent soát chuyên miền, skill dự án, rào chắn đã thử chặn, `docs/claude-architecture.md`). `kiem-bao-mat-deploy`: **bắt buộc sau mọi lần deploy** — `scripts/security-scan.mjs <url>` quét bản đã phát hành (HTTPS/HSTS, CSP, chống iframe, nosniff, CORS, cookie, mixed content, lộ source map, chuỗi giống bí mật trong JS, `/.git` `/.env`…; không in bí mật) + `npm audit --omit=dev`; có FAIL thì deploy chưa xong |
| Workflow (2) | `/devkit:adversarial-review` · `/devkit:build-from-spec` | Chỉ chạy khi tài khoản bật Dynamic workflows |
| Hook (6) | `guard-bash` · `guard-write` · `post-edit-reminders` · `post-deploy-reminder` · `session-status` · `stop-gate` | Chặn lệnh nguy hiểm / ghi file bí mật, nhắc sau khi sửa, nhắc kiểm bảo mật sau lệnh deploy, nạp luật + trạng thái đầu phiên, giữ Claude làm tiếp khi việc của phiên chưa xong (`DEVKIT_STOP_GATE=off` để tắt) |

## Cài (một lần mỗi máy)

```bash
claude plugin marketplace add E:/claude-devkit
claude plugin install devkit@devkit-market
```

Plugin được **chép vào cache** (`~/.claude/plugins/cache/devkit-market/`) lúc cài, nên sửa mã ở
đây chưa có hiệu lực: chạy `claude plugin marketplace update devkit-market` rồi
`claude plugin update devkit@devkit-market` (và `designkit@…`), mở phiên mới. Khi đang phát triển
plugin, thử nhanh bằng `--plugin-dir` (dưới đây).
Khi đưa lên GitLab: `claude plugin marketplace add https://<gitlab>/<nhóm>/claude-devkit.git`
(credential HTTPS phải có sẵn trong git credential helper). Plugin cố ý **không đặt `version`**
để mọi máy theo commit mới nhất; `session-status` in commit đang chạy để thấy máy nào chạy bản cũ.

Thử mà không cài: `claude --plugin-dir E:/claude-devkit/plugins/devkit`.

## Dùng trong một dự án

1. Mở Claude Code ở gốc dự án, gõ `/devkit:setup-project`. Skill dò stack, **đề xuất**
   `.claude/devkit.json` (không chạy lệnh nào), bạn xác nhận từng lệnh, rồi nó tạo các file còn
   thiếu: `AGENTS.md` (chỉ khung), `CLAUDE.md` (`@AGENTS.md`), `docs/pitfalls.md`,
   `docs/BACKLOG.md`, quyền `deny` cho file bí mật.
2. Làm việc bình thường. Việc Lớn: `/devkit:spec <mô tả>` để chốt đặc tả (điểm dừng duy
   nhất), dán câu `/goal` nó đưa ra, rồi để Claude làm theo luật điều phối. Muốn chạy bằng
   workflow thì gõ chữ `ultracode` trong đúng câu yêu cầu đó — **đừng bật `/effort ultracode`
   cho cả phiên**: mọi yêu cầu sẽ thành workflow và quota cạn nhanh.
3. Dính một cái bẫy tốn thời gian: `/devkit:log-pitfall`.
4. Mỗi tháng: `/devkit:audit-kit` — đếm thứ gì không ai dùng để gỡ, file hướng dẫn nào phình,
   allow-list nào chứa lệnh một-lần hoặc bí mật, hook nào hỏng.

## `.claude/devkit.json`

Mẫu đầy đủ: [plugins/devkit/templates/devkit.example.json](plugins/devkit/templates/devkit.example.json).
Hook tìm file này bằng cách đi ngược lên từ file đang sửa, nên repo nhiều stack hoặc workspace
nhiều repo dùng được (`parts` khoá theo tiền tố đường dẫn). Không có file → hook vẫn chạy luật
mặc định. File này **không phải** lớp chặn production — chặn thật là `deny` + sandbox.

## Kiểm bộ khung

```bash
npm test                                   # test hook (node:test, không dependency)
claude plugin validate plugins/devkit      # cảnh báo thiếu version là chủ ý
claude plugin validate .
```

Dự án mẫu để chạy thử thật: `tests/fixtures/node-app`, `tests/fixtures/python-app`.

## Gỡ

`claude plugin uninstall devkit@devkit-market`, xoá `.claude/devkit.json` trong dự án. Các file
tầng 2–3 (`AGENTS.md`, `docs/…`) là file thường, vẫn dùng được không cần plugin.
