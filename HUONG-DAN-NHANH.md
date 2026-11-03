# devkit — hướng dẫn nhanh (5 phút)

## Nó là gì

Một gói cài thêm cho **Claude Code**. Cài một lần, sau đó Claude làm việc có kỷ luật hơn:

- **Không nói "xong rồi" suông** — Claude phải chạy test/chạy thử và cho bạn xem kết quả thật.
- **Việc lớn thì hỏi cho rõ trước khi code** — đưa bạn một bản kế hoạch ngắn để duyệt, rồi mới làm.
- **Tự nhờ người soát lại** — với việc quan trọng, Claude gọi thêm "trợ lý kiểm tra" độc lập để
  bắt lỗi trước khi báo xong.
- **Chặn sẵn vài thao tác nguy hiểm** — đọc/sửa file mật khẩu (`.env`, khoá), `push --force`,
  xoá thư mục ngoài dự án, kill nhầm tiến trình. Muốn cho Claude sửa một file `.env` cụ thể thì
  bạn tự thêm đường dẫn đầy đủ của nó vào `~/.claude/devkit-secret-allow.json`
  (`{"allow": ["E:/du-an/.env"]}`). Claude bị chặn sửa file danh sách này bằng Edit/Write và các
  lệnh shell thông thường — nhưng đây là hàng rào chống nhầm lẫn, không phải ranh giới bảo mật.

- **Giao một lần, tự làm đến khi đạt** — với việc vừa/lớn, Claude tự phân tích, hỏi bạn duyệt
  **một lần** qua bảng chọn (phương án + tiêu chí "thế nào là xong"), rồi tự làm → kiểm → sửa
  đến khi mọi tiêu chí chạy đạt, có giới hạn số vòng và số trợ lý để không tốn quota.
- **Giao diện có kỷ luật riêng** (nếu cài thêm `designkit`) — động tới giao diện là Claude đưa
  2–3 phương án có hình xem trước để bạn chọn, tự chạy lint và chụp màn hình ở 3 độ rộng.

Bạn **không phải học lệnh mới** để dùng — cứ giao việc cho Claude như bình thường.

## Cài đặt

Cần: Claude Code bản mới, Node.js 22, và quyền vào repo này trên GitLab.

```bash
git clone https://gitlab.ierp.vn/open-ai/claude-devkit.git
claude plugin marketplace add ./claude-devkit
claude plugin install devkit@devkit-market
claude plugin install designkit@devkit-market   # nếu bạn làm giao diện (cần Chrome hoặc Edge)
```

Mở **phiên Claude Code mới**. Gõ `/devkit` — nếu thấy gợi ý `/devkit:giao`, `/devkit:spec`… là đã
cài xong. Đầu phiên có khối `devkit status` với dòng `hooks self-test: ... OK`.

Mỗi dự án nên thêm dòng sau vào `.gitignore` (tệp trạng thái công việc của Claude, không cần lưu):

```
docs/tasks/*/STATE.json
```

## Dùng hằng ngày

| Bạn muốn | Làm gì |
|---|---|
| Việc thường (sửa lỗi, thêm hàm…) | Cứ nhắn Claude như mọi khi. Việc vừa/lớn sẽ tự chạy chế độ tự động; muốn ép thì gõ `/devkit:giao <việc>`. |
| Xin ý tưởng làm thêm (theo thị trường hiện tại) | Gõ `/devkit:y-tuong <chủ đề>` — Claude đưa 3–5 ý tưởng có nguồn, bạn chọn cái muốn làm. Cuối việc lớn Claude cũng hỏi một câu; bấm "Không" là không tốn thêm gì. |
| Lần đầu dùng trong một dự án đã có code | Gõ `/devkit:setup-project` — Claude hỏi vài câu để biết dự án chạy test bằng lệnh gì. Chỉ làm một lần. |
| Việc lớn hoặc chưa rõ mình muốn gì | Gõ `/devkit:spec <mô tả ngắn>` — Claude hỏi lại vài câu, đưa bản kế hoạch. Bạn đọc, sửa nếu cần, rồi nói "làm đi". |
| Vừa mất nhiều thời gian vì một lỗi khó | Gõ `/devkit:log-pitfall` — Claude ghi lại để lần sau tránh. |

**Dự án mới tinh (chưa có code):** dùng `/devkit:spec` trước để Claude dựng khung, xong rồi mới chạy `/devkit:setup-project`.

## Bạn sẽ gặp

| Thấy | Nghĩa là |
|---|---|
| `[devkit] Blocked: ... Why: ... Instead: ...` | Một lệnh bị chặn vì nguy hiểm. Đọc dòng `Instead` để biết cách làm thay. |
| Claude hỏi xác nhận trước khi chạy một lệnh | Lệnh đó có thể tốn tiền (gọi AI trả phí…) hoặc khó hoàn tác. |
| Đầu phiên có đoạn `devkit status` | Tóm tắt nhanh: nhánh git, file đang sửa dở, lệnh test của dự án. |

Claude **không tự commit / push** — nó chỉ đề xuất nội dung commit, bạn quyết định.

## Cập nhật bản mới

Plugin cài vào bộ nhớ đệm của Claude Code (`~/.claude/plugins/cache/`), nên `git pull` thôi
**chưa đủ**:

```bash
cd claude-devkit
git pull
claude plugin marketplace update devkit-market
claude plugin update devkit@devkit-market
claude plugin update designkit@devkit-market    # nếu có cài
```

Rồi mở phiên Claude Code mới.

## Tắt hoặc gỡ

- Tắt cho riêng một dự án: thêm vào `.claude/settings.json` của dự án đó:
  `"enabledPlugins": { "devkit@devkit-market": false }`
- Tắt riêng việc "giữ Claude làm tiếp đến khi xong": đặt biến môi trường `DEVKIT_STOP_GATE=off`
- Tắt cổng duyệt giao diện: `DESIGNKIT_GATE=off` (hoặc tệp `.claude/designkit.off` để tắt cả designkit)
- Gỡ hẳn: `claude plugin uninstall devkit@devkit-market`

## Bị chặn nhầm, hoặc có góp ý?

Nhắn **Khôi**, kèm nguyên văn dòng `[devkit] ...` và lệnh bạn đang chạy. Đừng tìm cách lách — báo
để sửa luật cho cả nhóm.

---
Muốn hiểu sâu hơn: [README.md](README.md) (đầy đủ) · [DESIGN.md](DESIGN.md) (vì sao thiết kế như vậy).
