# devkit — thiết kế (v2, 24/10/2026)

Bộ khung kiến trúc agent cho Claude Code, dùng lại được cho MỌI dự án phần mềm. Phần chung đóng
gói thành plugin `devkit`; phần riêng của dự án là DỮ LIỆU (`.claude/devkit.json`).

Nhãn bằng chứng: **(A)** tài liệu/bài kỹ thuật Anthropic · **(M)** số đo · **(L)** đã trả giá
trong workspace thật · **(U)** đếm từ transcript sử dụng thật.

## 0. Vì sao thiết kế như vậy — số liệu sử dụng thật (U)

Đếm toàn bộ transcript từ 09/09/2026 trên máy tác giả:

| Thứ | Lần dùng | Kiểu |
|---|---|---|
| Agent lập trình / rà bảo mật / kiểm thử runtime | 636 / 220 / 117 | Claude tự gọi, nhờ luật luôn nạp |
| Agent dựng sẵn `Explore` | 157 | Claude tự gọi |
| Skill hẹp, làm đúng một việc lặp lại | 15–27 mỗi cái | Người gõ |
| Skill vòng đời 7 pha (phải tự gõ, 6 file hồ sơ) | **0** | — |

Kết luận: thứ được dùng là **luật luôn nạp + agent Claude tự gọi** và **skill hẹp**. Bộ khung
không có skill "vòng đời dự án", không có nguồn điều phối thứ hai.

## 1. Nguyên lý

| # | Nguyên lý | Bằng chứng |
|---|---|---|
| N1 | Cưỡng chế > quy trình > lời dặn: luật bắt buộc ở `deny`/hook; quy trình lặp ở skill; tệp định hướng chỉ định hướng | A (hooks-guide), L |
| N2 | Chạy thật là lớp kiểm mạnh nhất; "xong" phải kèm output; suy từ mã gắn nhãn "chưa kiểm" | A (best-practices), L |
| N3 | Cổng kiểm phải tự thấy đỏ — kể cả kênh ra (stdout thuần ở PostToolUse không tới Claude) | L |
| N4 | Tách làm và chấm; người chấm chỉ báo lỗi đúng-sai/yêu cầu; vòng sửa có trần | A (harness-design) |
| N5 | Context là ngân sách: tệp định hướng do người viết, ngắn; luật theo đường dẫn; skill nạp dần | A, M (ETH 2602.11988) |
| N6 | Số agent theo hình dạng việc: đọc/kiểm chia nhánh → song song; viết mã đan xen → một luồng | M (~15× token), A |
| N7 | Logic chung, dữ liệu riêng; không mã cứng đường dẫn; tìm cấu hình đi ngược lên từ file | L |
| N8 | Một nguồn điều phối, nằm trên đường đi sẵn có | U |
| N9 | Đo việc dùng, gỡ cái không dùng (3 tuần dưới ngưỡng → gỡ) | U, A |

## 2. Ba tầng

```
TẦNG 1 — PLUGIN devkit (repo này, marketplace devkit-market)
  orchestration.md · agents/ (7) · skills/ (6) · workflows/ (2) · hooks/ + scripts/ (5 hook)
        │ đọc
TẦNG 2 — CẤU HÌNH DỰ ÁN (commit trong repo của dự án)
  AGENTS.md · CLAUDE.md (@AGENTS.md) · .claude/settings.json · .claude/devkit.json · .claude/rules/
        │ tích luỹ
TẦNG 3 — TRI THỨC SỐNG
  docs/pitfalls.md · docs/BACKLOG.md · docs/tasks/<slug>/SPEC.md
```

Plugin **không đặt `version`** → người cài theo commit. Bản cài là bản CHÉP vào
`~/.claude/plugins/cache/` (kiểm 03/11/2026: cache thiếu skill mới) → sửa xong phải
`claude plugin marketplace update` + `claude plugin update`, mở phiên mới. Lưu ý: `claude plugin validate --strict` sẽ coi thiếu `version` là
lỗi, nên kiểm bằng `validate` thường + đọc cảnh báo.

## 3. Tầng 1 — plugin

### 3.1. Điều phối: `orchestration.md`, nạp mỗi phiên

Plugin không nạp được CLAUDE.md của nó → hook `SessionStart` (startup, resume, clear, compact)
đưa `orchestration.md` vào context qua `additionalContext` (trần 10.000 ký tự). Đây là nguồn
điều phối DUY NHẤT; khi plugin chạy ổn thì xoá bản cũ trong `~/.claude/CLAUDE.md`.

**Chốt chi phí** (quota chỉ tốn nhiều ở việc Lớn — đo 24/10: việc Nhỏ thật ≈ $0.15, mỗi agent
con thêm ≈ $0.04 trở lên; devkit thêm ≈ 2,5–3 nghìn token nền mỗi phiên, được cache):

| Chốt | Ở đâu |
|---|---|
| Việc Nhỏ: 0 agent; phân vân thì chọn cỡ nhỏ hơn | `orchestration.md` |
| Việc Vừa: chỉ `verifier`; `critic` chỉ khi diff chạm vùng rủi ro hoặc dev yêu cầu | `orchestration.md` |
| `critic` effort `high` (không phải `xhigh`); `security-reviewer` giữ `xhigh` vì chỉ chạy khi chạm auth/dữ liệu | `agents/` |
| Trần vòng 2/3; chỉ `block` mở vòng mới; workflow chỉ bác bỏ `block` | `orchestration.md`, `workflows/` |
| `workflowSizeGuideline: "small"` (< 5 agent mỗi lần chạy); không bật `/effort ultracode` cả phiên | `templates/settings.json`, `orchestration.md` |
| Lệnh tốn phí phải hỏi trước | `paidCommands` + `guard-bash` |

### 3.2. Agent (namespace `devkit:`)

| Agent | Model | Công cụ | Việc |
|---|---|---|---|
| `analyst` | fable | Read, Grep, Glob, Bash, WebSearch, WebFetch | Yêu cầu mơ hồ → đặc tả; chỉ ra chỗ hiểu lệch |
| `implementer` | sonnet | Read, Edit, Write, Bash, Grep, Glob | Code theo phạm vi đã chốt |
| `verifier` | sonnet | Read, Grep, Glob, Bash | Chạy test/app thật, ca âm tính, ca biên |
| `critic` | opus | Read, Grep, Glob, Bash, WebSearch, WebFetch | Soi thiết kế/diff tìm lỗi đúng-sai; chế độ bác bỏ phát hiện |
| `security-reviewer` | opus | Read, Grep, Glob, Bash | Auth, phân quyền, injection, bí mật, SSRF |
| `writer` | sonnet | Read, Grep, Glob, Write, Edit | Tài liệu cho người đọc khác: báo cáo, bàn giao, release note |

`verifier`, `critic`, `security-reviewer` là **chỉ đọc**, được hook `guard-bash` cưỡng chế (lọc
lệnh ghi theo `agent_type`) — ở mức *nỗ lực tốt nhất*: chặn các lệnh ghi phổ biến, không chặn
được `node -e`/`python -c` tự ghi file. Cần chắc tuyệt đối thì bật sandbox. Tìm kiếm dùng
`Explore` dựng sẵn. `implementer`/`verifier` dành cho việc Vừa/Lớn; việc Nhỏ Claude tự làm.

### 3.3. Skill (gọi `/devkit:<tên>`)

| Skill | Việc |
|---|---|
| `setup-project` | Dò stack → ĐỀ XUẤT `devkit.json` (không chạy lệnh nào) → dev xác nhận → sinh khung tầng 2 (AGENTS.md chỉ có tiêu đề + lệnh đã xác nhận). Không ghi đè file có sẵn |
| `spec` | Phỏng vấn → `docs/tasks/<slug>/SPEC.md` + câu `/goal` dựng sẵn từ tiêu chí nghiệm thu |
| `log-pitfall` | Ghi sự cố vào `docs/pitfalls.md`; lần ≥2 cùng mẫu → đề xuất leo thang |
| `audit-kit` | Vệ sinh: đếm lần dùng agent/skill từ transcript, tệp định hướng quá dài, allow-list có lệnh một-lần hoặc chứa bí mật, chạy tự kiểm hook |

### 3.4. Workflow (chỉ chạy khi dev đồng ý VÀ tài khoản bật Dynamic workflows)

| Workflow | Việc |
|---|---|
| `adversarial-review` | Diff/nhánh → chia góc song song → mỗi phát hiện `block`/`should` một agent khác cố bác bỏ → báo cáo đã lọc, có `status` complete/partial/failed |
| `build-from-spec` | Từ chối nếu cây làm việc có thay đổi chưa commit → SPEC đã duyệt → `implementer` → kiểm đối kháng (chỉ trên file implementer đổi; chỉ bác bỏ `block`) → sửa; tối đa 3 vòng; review hỏng → `review-incomplete`, không bao giờ coi là sạch; trả `backlogMarkdown` để dán vào BACKLOG |

Workflow tắt (tool `Workflow` không có — đã gặp trên máy tác giả 24/10/2026) → luật điều phối tự
làm cùng các bước bằng Agent tool. Hai script mới được kiểm bằng runtime giả, chưa chạy thật.

### 3.5. Hook

| Hook | Sự kiện | Hành vi |
|---|---|---|
| `guard-bash` | PreToolUse Bash\|PowerShell | Phân tích lệnh theo từ (không khớp chuỗi thô; hiểu nháy, heredoc, `$(...)`, `eval`, wrapper, cờ `//X` của Git Bash). Chặn: force push, kill theo tên, `rm -r` ra ngoài dự án / gốc dự án, PowerShell `-replace` ghi đè file, ghi hoặc đọc file bí mật/`protectedPaths` qua shell, `blockedCommands`. Hỏi trước: `paidCommands`, `reset --hard`, prune, push `--mirror`/`--delete`. Lọc lệnh ghi khi chạy trong agent chỉ đọc |
| `guard-write` | PreToolUse Edit\|Write\|NotebookEdit\|MultiEdit | Chặn ghi file bí mật mặc định (cho phép `.env.example`, `*.pub`, khoá trong `fixtures/`), `.git/`, ADS/tên 8.3 trên Windows, + `protectedPaths`. Ngoại lệ: file họ `.env` mà **người dùng** liệt kê đúng đường dẫn tuyệt đối trong `~/.claude/devkit-secret-allow.json` (`{"allow": ["E:/du-an/.env"]}`) — chỉ qua Edit/Write, không qua shell, không bao giờ cho khoá; đường dẫn ghi và đường dẫn thật phải trùng đúng mục đó (symlink/junction trên đường đi hoặc hard link → chặn). Edit/Write vào file danh sách luôn bị chặn; guard-bash chặn các lệnh ghi trực tiếp nó phân tích được, nhưng như mọi kiểm tra shell khác chỉ là best-effort (`node -e`, giải nén, tên có ký tự đại diện… không bắt được) |
| `post-edit-reminders` | PostToolUse Edit\|Write | Nhắc theo `reminders` qua `additionalContext`, ghi rõ là "project-provided text" |
| `session-status` | SessionStart | Nạp `orchestration.md`; in nhánh, số file sửa dở, mã build plugin (hash nội dung), tên các check, cấu hình hỏng, hook hỏng (tự kiểm), nhắc `/devkit:audit-kit` khi quá 30 ngày |

Hook là **gờ giảm tốc**, không phải hàng rào: chặn các đường phổ biến trong shell thật, không
chặn được mọi cách. Lỗi/treo của hook → cho qua (`onFailure: continue`), nên luật mặc định chạy
trước luật dự án, regex/glob của dự án bị giới hạn để không treo được.

Bỏ khỏi bản lõi: hook Stop "cổng kiểm" **đọc transcript** (transcript ghi trễ, không thấy việc
của subagent) → dùng `/goal`.

### 3.6. Chế độ tự động (v3, 03/11/2026)

Yêu cầu: giao một việc là plugin tự phân tích → làm → kiểm → sửa đến khi đạt, được gọi thêm
subagent và hỏi người dùng bằng bảng chọn, nhưng **tiết kiệm quota**. Đã chốt với người dùng:
hỏi duyệt một lần (kế hoạch + tiêu chí) rồi chạy tới cuối · Claude tự nhận việc Vừa/Lớn ·
nghiên cứu chỉ khi gọi tay hoặc bấm "Có" cuối việc Lớn · ngân sách "cân bằng".

| Thành phần | Thiết kế | Vì sao |
|---|---|---|
| `skills/giao` | Phiên chính cầm vòng lặp (subagent không hỏi được người dùng, không gọi được subagent khác). Gom ≤ 4 câu hỏi vào **một** lần duyệt; sau đó chỉ dừng khi chạm trần vòng, lệnh tốn phí/khó hoàn tác, hoặc kế hoạch sai | Một lần duyệt = ít lượt chờ, ít token |
| `docs/tasks/<slug>/STATE.json` | Trạng thái nhỏ do skill ghi, mang `session` = `${CLAUDE_SESSION_ID}` | Hook đọc được, sống qua nén context, không đọc transcript |
| `scripts/stop-gate.mjs` (Stop) | Chặn Claude dừng khi việc của **đúng phiên này** còn ở trạng thái đang làm. Van an toàn: phiên khác/bỏ qua · cũ hơn 12 giờ · `round > maxRounds` · 2 lần nhắc mà tệp không đổi thì cho dừng · `DEVKIT_STOP_GATE=off` · lỗi thì cho dừng | Thay hook Stop cũ (đọc transcript) bằng tệp trạng thái tất định; không thể nhốt phiên |
| Ngân sách | Vừa ≤ 2 agent, Lớn ≤ 6; 1 analyst (thứ 2 chỉ khi ≥ 2 câu hỏi mở không có mặc định an toàn); tự chạy check trước khi gọi verifier; agent trả ≤ ~300 từ | Bước phân tích hai analyst cũ tốn gấp đôi; kết quả agent dài làm phình context phiên chính |
| `agents/researcher` + `skills/y-tuong` | Nháp ý tưởng từ tri thức model trước (0 công cụ), chỉ kiểm web những khẳng định quyết định thứ hạng, 1 researcher, ≤ 5 lượt tìm + 5 lượt đọc; ghi `docs/research/` để lần sau dùng lại; hỏi chọn bằng bảng nhiều lựa chọn | Nghiên cứu là chỗ dễ đốt quota nhất; cache + trần cứng |

Gỡ: xoá `skills/giao`, `skills/y-tuong`, `agents/researcher.md`, `scripts/stop-gate.mjs`, khối
`Stop` trong `hooks/hooks.json`, mục "Autonomous mode" trong `orchestration.md`.

## 4. Hợp đồng kỹ thuật — `.claude/devkit.json`

Hook thu **mọi** `.claude/devkit.json` khi đi ngược lên từ file bị chạm (Edit/Write) hoặc từ
`cwd` (lệnh shell). `protectedPaths`, `blockedCommands`, `paidCommands`, `reminders` = **hợp** của
tất cả (tầng con không xoá được luật tầng cha); `parts`, `run` = file gần nhất. "Gốc cấu hình" =
thư mục chứa `.claude/`; glob/tiền tố tính tương đối từ gốc của file chứa nó. Glob hỗ trợ `*`,
`**`, `?`, `{a,b}`; tên thư mục trần (`locked`, `dir/`) khớp mọi thứ bên dưới. `blockedCommands`
có thể kèm `"flags": "i"`; khớp trên từng đoạn lệnh, với đối số trong nháy có khoảng trắng được
che (nên chữ trong thông điệp commit không bị chặn). Không có file → hook vẫn chạy luật mặc định.

```json
{
  "parts": {
    "":          { "checks": { "test": "npm test", "typecheck": "npm run typecheck", "lint": "npm run lint" } },
    "backend/":  { "checks": { "test": "pytest -q", "typecheck": "mypy ." } }
  },
  "run": { "command": "npm run dev", "requiredEnv": ["DATABASE_URL"] },
  "protectedPaths": ["db/migrations/applied/**", "src/generated/**"],
  "blockedCommands": [
    { "pattern": "\\bmigrate\\s+reset\\b", "why": "Xoá sạch CSDL", "instead": "migrate dev" }
  ],
  "paidCommands": ["test:prompts", "eval:llm"],
  "reminders": [
    { "path": "**/*.sql", "message": "Schema change: ship a migration and test it on an empty database." }
  ]
}
```

| Khoá | Ai đọc | Nghĩa |
|---|---|---|
| `parts.<tiền tố>.checks` | orchestration, skill, agent | Lệnh kiểm theo phần của repo; tiền tố `""` = cả repo; tiền tố dài nhất khớp thắng; lệnh chạy TỪ thư mục `<gốc cấu hình>/<tiền tố>` |
| `run` | agent, skill | Lệnh chạy thử; chỉ chạy khi các biến `requiredEnv` được truyền qua tiến trình (không đọc `.env` thật) |
| `protectedPaths` | `guard-write` | Glob cấm ghi (thêm vào danh sách mặc định) |
| `blockedCommands` | `guard-bash` | Regex (JS) khớp lệnh shell → chặn kèm `why`/`instead` |
| `paidCommands` | `guard-bash` | Chuỗi con; lệnh chứa nó → hỏi dev trước (`permissionDecision: ask`) |
| `reminders` | `post-edit-reminders` | Glob → lời nhắc sau khi sửa |

`devkit.json` KHÔNG phải lớp chặn production. Chặn thật: `deny` trong settings + sandbox.

## 5. Quy trình git

Mỗi việc Vừa/Lớn một nhánh. Claude không commit trừ khi dev bảo; cuối việc đề xuất thông điệp
commit. Song song bằng worktree không nằm trong luồng mặc định; khi thật cần: `worktree.baseRef:
"head"`, cho commit trên nhánh worktree, Claude chính gộp về.

## 6. Vòng đời bộ khung

| Lần trả giá | Làm gì |
|---|---|
| 1 | `/devkit:log-pitfall` |
| 2 cùng mẫu | Luật vào `.claude/rules/` (có `paths:`) hoặc skill dự án |
| 3, hoặc không đảo ngược được ngay lần 1 | Hook/deny + test thấy đỏ |
| Đúng cho mọi dự án | Đưa vào plugin |

`/devkit:audit-kit` mỗi tháng; thành phần dưới ngưỡng dùng 3 tuần liền → gỡ.

## 7. Giai đoạn 2 (chưa làm)

Mod (pane tiến độ, giữ lệnh nguy hiểm kèm xem trước) · hook Stop cổng kiểm bản ghi-qua-PostToolUse ·
`adversarial-review` trong CI bằng `claude -p`.
