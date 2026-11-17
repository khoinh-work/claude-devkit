#!/usr/bin/env node
// PostToolUse (Bash|PowerShell): sau một lệnh trông như DEPLOY, nhắc Claude chạy kiểm bảo mật trên URL
// vừa phát hành (skill devkit:kiem-bao-mat-deploy). Chỉ nhắc — không chặn; lệnh đã chạy xong rồi.
// Nhận diện theo regex trên chuỗi lệnh: nhắc thừa (vd từ khóa nằm trong chuỗi trích dẫn) vô hại hơn bỏ sót.
import { readInput, addContext } from './lib/config.mjs';

const DEPLOY = [
  [/\bwrangler(?:@[\w.^~-]+)?(?:\.cmd)?\s+(?:pages\s+(?:deploy|publish)|deploy|versions\s+deploy)\b/, 'wrangler deploy'],
  [/\bvercel\b[^|;&\n]*(?:--prod\b|\bdeploy\b)/, 'vercel'],
  [/\bnetlify\s+deploy\b/, 'netlify deploy'],
  [/\bfirebase\s+deploy\b/, 'firebase deploy'],
  [/\b(?:fly|flyctl)\s+deploy\b/, 'fly deploy'],
  [/\bgh\s+workflow\s+run\b[^|;&\n]*deploy/i, 'gh workflow run deploy'],
  // Host nối Git (Cloudflare Pages, Vercel, Netlify) deploy khi nhánh production nhận commit.
  [/\bgit\s+push\b[^|;&\n]*\b(?:main|master|production|prod)\b/, 'git push lên nhánh production'],
];

async function main() {
  const input = await readInput();
  const cmd = input.tool_input?.command;
  if (typeof cmd !== 'string' || !cmd) return;
  const hit = DEPLOY.find(([re]) => re.test(cmd));
  if (!hit) return;
  addContext(
    'PostToolUse',
    `[devkit] Lệnh vừa chạy trông như một lần deploy (${hit[1]}). Một deploy chỉ tính là XONG khi đã chạy skill ` +
      '`devkit:kiem-bao-mat-deploy` trên URL vừa phát hành (preview hoặc production) và nó báo 0 FAIL. ' +
      'Nếu đây không phải deploy thật (vd nhánh không nối hosting), nói rõ và bỏ qua.',
  );
}

main().catch((e) => {
  process.stderr.write(`[devkit] post-deploy-reminder internal error: ${e.stack || e}\n`);
  process.exit(1);
});
