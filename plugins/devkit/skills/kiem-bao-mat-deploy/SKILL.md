---
name: kiem-bao-mat-deploy
description: Kiểm bảo mật một bản đã deploy (preview hoặc production) từ bên ngoài, bằng chạy thật — quét URL bằng security-scan.mjs (HTTPS, chuyển hướng, HSTS, CSP, chống iframe, nosniff, CORS, cookie, mixed content, lộ source map, chuỗi giống bí mật trong JS, tệp nhạy cảm /.git /.env), kiểm lỗ hổng gói production (npm audit hoặc tương đương), rồi báo cáo; deploy chỉ tính là xong khi 0 FAIL. Dùng TỰ ĐỘNG sau mọi lần deploy hoặc khi hook nhắc "trông như một lần deploy", khi người dùng gửi URL vừa phát hành, hoặc nói "test bảo mật", "kiểm bảo mật bản deploy", "quét bảo mật URL". Cũng chạy được trước deploy trên bản build phục vụ cục bộ. Không thay thế soát mã (devkit:security-reviewer) và không phải pentest xâm nhập.
argument-hint: "<url đã deploy> [--allow-sourcemaps]"
---

# Kiểm bảo mật bản đã deploy

URL: `$ARGUMENTS` (trống → lấy URL từ kết quả deploy gần nhất hoặc hỏi một lần).
Máy quét: `${CLAUDE_PLUGIN_ROOT}/scripts/security-scan.mjs` (Node ≥ 22, không cài gì thêm).

Chỉ quét URL thuộc dự án của người dùng (domain họ deploy, `*.pages.dev`, `*.vercel.app`…). Không quét
site của bên thứ ba. Máy quét chỉ gửi vài chục GET thông thường — không tấn công, không dò mật khẩu.

## 1. Quét URL

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/security-scan.mjs" <url>          # bảng FAIL/WARN/PASS, thoát 1 khi có FAIL
node "${CLAUDE_PLUGIN_ROOT}/scripts/security-scan.mjs" <url> --json   # khi cần đọc máy
```

- Production và preview là hai URL khác nhau; deploy cái nào quét cái đó. Header của preview có thể khác production.
- Trước deploy: quét bản build **phục vụ giống host thật** (vd `npx wrangler pages dev dist` áp `_headers`;
  `vite preview` KHÔNG áp `_headers` nên sẽ báo thiếu header giả). Bản cục bộ bỏ qua HTTPS/HSTS — phải quét lại sau deploy.
- `--allow-sourcemaps` chỉ khi người dùng xác nhận repo công khai và chủ ý công khai mã nguồn.

## 2. Kiểm gói phụ thuộc production

Theo stack (chỉ gói chạy ở production; gọi registry công khai, miễn phí):

| Stack | Lệnh |
|---|---|
| npm | `npm audit --omit=dev` |
| pnpm / yarn | `pnpm audit --prod` / `yarn npm audit --environment production` |
| Python | `pip-audit` (nếu đã cài; không tự cài) |

Lỗ hổng `high`/`critical` trong gói production = FAIL; `moderate` = WARN.

## 3. Phân loại và hành động

| Phát hiện | Mức | Việc |
|---|---|---|
| Lộ bí mật trong bundle / tệp nhạy cảm truy cập được | block | **Coi bí mật đã lộ**: báo người dùng thu hồi/xoay khóa ngay; gỡ khỏi mã; deploy lại. Không in bí mật. |
| Lộ source map ở repo private | block | tắt sourcemap production (vd Vite `build.sourcemap: false`) hoặc không deploy `.map` |
| Thiếu CSP/nosniff/chống iframe, không HTTPS, mixed content | block | sửa cấu hình header của host (`_headers`, `vercel.json`, `netlify.toml`…) |
| HSTS ngắn, thiếu Referrer/Permissions-Policy, lộ phiên bản server, CORS * ở site tĩnh | should | ghi `docs/BACKLOG.md` |

Mọi `block` → sửa (tính vào vòng sửa của việc đang làm) → deploy lại → **quét lại**. Không tự hạ mức bằng
cờ `--allow-sourcemaps` hay sửa máy quét.

Thay đổi chạm xác thực, phiên, dữ liệu người dùng, nhập tệp, hoặc header bảo mật → thêm `devkit:security-reviewer`
soát mã (trong quota của việc).

## 4. Báo cáo

Trích nguyên khối kết quả (dòng `FAIL x · WARN y · PASS z`), kết quả audit, việc đã sửa, và việc người dùng
phải tự làm (thu hồi khóa, đổi cấu hình dashboard). Ghi kết quả vào tài liệu nghiệm thu của dự án nếu có
(vd `docs/acceptance/matrix.md`). Deploy với FAIL > 0 → trạng thái `blocked`, không báo "xong".
