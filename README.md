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
| Agent (6) | `devkit:analyst` · `implementer` · `verifier` · `critic` · `security-reviewer` · `writer` | Claude tự gọi theo luật điều phối; 3 agent chấm bài bị hook cưỡng chế chỉ-đọc |
| Skill (4) | `/devkit:setup-project` · `/devkit:spec` · `/devkit:log-pitfall` · `/devkit:audit-kit` | Mỗi cái một việc hẹp |
| Workflow (2) | `/devkit:adversarial-review` · `/devkit:build-from-spec` | Chỉ chạy khi tài khoản bật Dynamic workflows |
| Hook (4) | `guard-bash` · `guard-write` · `post-edit-reminders` · `session-status` | Chặn lệnh nguy hiểm / ghi file bí mật, nhắc sau khi sửa, nạp luật + trạng thái đầu phiên |

## Cài (một lần mỗi máy)

```bash
claude plugin marketplace add E:/claude-devkit
claude plugin install devkit@devkit-market
```

Marketplace trỏ thư mục local nên sửa plugin là có hiệu lực ở phiên mới (hoặc `/reload-plugins`).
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
