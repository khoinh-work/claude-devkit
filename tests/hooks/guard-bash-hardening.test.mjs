// Items 1, 2, 4, 5, 6, 7, 8, 9, 13 of the hardening round. Every group has BLOCK cases and PASS
// cases: a rule that only blocks is as broken as one that never does.
import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { cleanup, makeProject, runHook, expectBlock, expectPass, expectAllowed, expectAsk } from './helpers.mjs';

after(cleanup);

const proj = makeProject({
  protectedPaths: ['src/generated/**', 'locked', 'secrets/'],
  blockedCommands: [{ pattern: '\\bmigrate\\s+reset\\b', why: 'Wipes the database', instead: 'migrate dev' }],
  paidCommands: ['eval:llm'],
});

function run(command, { agent, cwd = proj, tool = 'Bash', env } = {}) {
  const input = { session_id: 's', cwd, hook_event_name: 'PreToolUse', tool_name: tool, tool_input: { command } };
  if (agent) {
    input.agent_id = 'a1';
    input.agent_type = agent;
  }
  return runHook('guard-bash', input, { env });
}

const fwd = (p) => p.replace(/\\/g, '/');
// /c/Users/... spelling of an absolute Windows path, as Git Bash prints it
const gitBash = (p) => (process.platform === 'win32' ? `/${p[0].toLowerCase()}${fwd(p).slice(2)}` : fwd(p));
const TMP = fwd(os.tmpdir());
const SIBLING = `${TMP}/devkit-hardening-sibling`; // under the temp dir, outside the test project
const V = 'devkit:verifier';

function table(title, rows, { tool = 'Bash', agent, kind }) {
  for (const [name, command, rule] of rows) {
    test(`${title}: ${name}`, () => {
      const r = run(command, { tool, agent });
      if (kind === 'block') expectBlock(r, rule);
      else if (kind === 'ask') expectAsk(r, rule);
      else expectPass(r);
    });
  }
}
const blocks = (title, rows, o = {}) => table(title, rows, { ...o, kind: 'block' });
const passes = (title, rows, o = {}) => table(title, rows, { ...o, kind: 'pass' });
const asks = (title, rows, o = {}) => table(title, rows, { ...o, kind: 'ask' });

// ------------------------------------------------------------ item 1: Git Bash "//" flags
blocks('item1', [
  ['taskkill //F //IM x', 'taskkill //F //IM python.exe', /kill-by-name/],
  ['taskkill.exe //f //im', 'taskkill.exe //f //im python.exe', /kill-by-name/],
  ['taskkill /FI IMAGENAME', 'taskkill /F /FI "IMAGENAME eq python.exe"', /kill-by-name/],
  ['taskkill //FI IMAGENAME', 'taskkill //F //FI "IMAGENAME eq python.exe"', /kill-by-name/],
  ['cmd //c "..."', 'cmd //c "git push --force origin main"', /force-push/],
  ['cmd.exe //d //s //c', 'cmd.exe //d //s //c "git push -f"', /force-push/],
  ['cmd //c rd /s', 'cmd //c "rd /s /q C:\\Users\\Someone"', /dangerous-recursive-delete/],
  ['rd //s //q', 'rd //s //q C:\\Users\\Someone', /dangerous-recursive-delete/],
  ['rmdir //s //q', 'rmdir //s //q /c/Users', /dangerous-recursive-delete/],
]);
passes('item1', [
  ['taskkill //PID', 'taskkill //F //PID 4242'],
  ['taskkill /FI by PID', 'taskkill /FI "PID eq 4242"'],
  ['cmd //c echo', 'cmd //c "echo hello"'],
  ['rd //s //q inside project', 'rd //s //q dist'],
]);

// ------------------------------------------------------------ item 2: secrets and protected paths through the shell
blocks('item2 write', [
  ['>> .env', 'echo "DB_PASSWORD=x" >> .env', /secret-file/],
  ['> .env.production', 'printf "A=1" > .env.production', /secret-file/],
  ['2> to .env', 'node a.js 2> .env', /secret-file/],
  ['&> .env', 'node a.js &> .env', /secret-file/],
  ['tee .env', 'echo A=1 | tee .env', /secret-file/],
  ['tee -a config/.env.local', 'echo A=1 | tee -a config/.env.local', /secret-file/],
  ['cp over .env', 'cp .env.example .env', /secret-file/],
  ['cp -t dir', 'cp -t secrets a.txt', /protected-path/],
  ['mv onto .env', 'mv draft.txt .env', /secret-file/],
  ['sed -i .env', "sed -i 's/a/b/' .env", /secret-file/],
  ['sed -i.bak -e prod.env', "sed -i.bak -e 's/a/b/' prod.env", /secret-file/],
  ['touch .env', 'touch .env', /secret-file/],
  ['truncate .env', 'truncate -s 0 .env', /secret-file/],
  ['curl -o .env', 'curl -o .env https://example.invalid/x', /secret-file/],
  ['redirect into .git', 'echo x >> .git/config', /git-internals/],
  ['redirect into protectedPaths glob', 'echo x > src/generated/a.ts', /protected-path/],
  ['redirect into protectedPaths literal dir', 'echo x > locked/a.txt', /protected-path/],
  ['redirect into protectedPaths dir/', 'echo x > secrets/a.txt', /protected-path/],
  ['redirect into key file', 'openssl genrsa > server.key', /key-file/],
  ['unknown directory, literal secret name', 'echo x > "$OUT_DIR/.env"', /secret-file/],
  ['inside bash -c', `bash -c 'echo x > .env'`, /secret-file/],
  ['inside $( )', 'echo "$(echo x > .env)"', /secret-file/],
]);
blocks('item2 write (PowerShell)', [
  ['Set-Content -Path', 'Set-Content -Path .env -Value "A=1"', /secret-file/],
  ['Set-Content positional', 'Set-Content .env "A=1"', /secret-file/],
  ['Set-Content -Path:value', 'Set-Content -Path:.env x', /secret-file/],
  ['Add-Content', 'Add-Content .env x', /secret-file/],
  ['sc alias', 'sc .env x', /secret-file/],
  ['ac alias', 'ac .env x', /secret-file/],
  ['Out-File', '"A=1" | Out-File .env', /secret-file/],
  ['Out-File -FilePath', '"A=1" | Out-File -FilePath .env', /secret-file/],
  ['Copy-Item positional', 'Copy-Item .env.example .env', /secret-file/],
  ['Copy-Item -Destination', 'Copy-Item -Path a -Destination .env', /secret-file/],
  ['Move-Item', 'Move-Item a .env', /secret-file/],
  ['New-Item', 'New-Item .env', /secret-file/],
  ['redirect >', '"A=1" > .env', /secret-file/],
  ['protectedPaths via Set-Content', 'Set-Content src/generated/a.ts x', /protected-path/],
], { tool: 'PowerShell' });
passes('item2 write', [
  ['echo .env >> .gitignore (the argument of echo is not a target)', 'echo .env >> .gitignore'],
  ['echo into a normal file', 'echo x > notes.txt'],
  ['cp from .env.example to a normal file', 'cp .env.example notes.txt'],
  ['sed -i on source', "sed -i 's/a/b/' src/a.ts"],
  ['tee a log', 'npm test | tee test.log'],
  ['write a public key', 'echo x > id_rsa.pub'],
  ['test certificate in a fixtures dir', 'echo x > test/fixtures/cert.pem'],
  ['commit message mentioning .env >', 'git commit -m "never > .env"'],
  ['grep a pattern from a template', 'grep FOO .env.example'],
]);
passes('item2 write (PowerShell)', [
  ['value that looks like a secret', 'Set-Content -Path notes.md -Value ".env"'],
  ['Set-Content positional value', 'Set-Content notes.md ".env"'],
  ['write a normal file', '"x" | Out-File notes.txt'],
], { tool: 'PowerShell' });

blocks('item2 read', [
  ['cat .env', 'cat .env', /secret-read/],
  ['cat -n nested', 'cat -n config/.env.local', /secret-read/],
  ['head -n', 'head -n 5 .env', /secret-read/],
  ['tail', 'tail -f .env', /secret-read/],
  ['less', 'less .env', /secret-read/],
  ['more', 'more .env', /secret-read/],
  ['bat', 'bat .env', /secret-read/],
  ['type', 'type .env', /secret-read/],
  ['source', 'source .env', /secret-read/],
  ['dot', '. .env', /secret-read/],
  ['cat < redirect', 'cat < .env', /secret-read/],
  ['ssh key', 'cat ~/.ssh/id_rsa', /secret-read/],
  ['prod.env', 'cat deploy/prod.env', /secret-read/],
  ['.npmrc', 'cat .npmrc', /secret-read/],
  ['credentials.json', 'cat credentials.json', /secret-read/],
  ['in a pipeline', 'cat .env | grep PASSWORD', /secret-read/],
]);
test('item2 read: read-only agent also blocked', () => expectBlock(run('cat .env.production', { agent: V }), /secret-read|read-only/));
blocks('item2 read (PowerShell)', [
  ['Get-Content', 'Get-Content .env', /secret-read/],
  ['gc -Path', 'gc -Path .env', /secret-read/],
  ['cat alias', 'cat .env', /secret-read/],
  ['type alias', 'type .env', /secret-read/],
], { tool: 'PowerShell' });
passes('item2 read', [
  ['template', 'cat .env.example'],
  ['normal file', 'cat README.md'],
  ['public key', 'cat id_rsa.pub'],
  ['test certificate in fixtures', 'cat test/fixtures/x.pem'],
  ['echo the name', 'echo .env'],
  ['grep a normal file', 'grep -n FOO README.md'],
  ['git commit message', 'git commit -m "remove cat .env from docs"'],
]);
test('item2 read: the reason says secret values would enter the conversation', () => {
  assert.match(run('cat .env').stderr, /secret values into the conversation/);
});

// ------------------------------------------------------------ item 4: hidden command lines
const PUSH = 'git push --force origin main';
blocks('item4 substitution', [
  ['"$( )" in double quotes', `echo "$(${PUSH})"`, /force-push/],
  ['assignment from "$( )"', `OUT="$(${PUSH} 2>&1)"`, /force-push/],
  ['backtick in double quotes', 'echo "`git push -f`"', /force-push/],
  ['nested "$( )" in "$( )"', `echo "a $(echo "b $(${PUSH})")"`, /force-push/],
  ['kill by name in "$( )"', 'echo "$(taskkill /F /IM python.exe)"', /kill-by-name/],
  ['unquoted $( )', `echo $(${PUSH})`, /force-push/],
  ['unquoted backticks', 'echo `git push -f`', /force-push/],
]);
blocks('item4 substitution (PowerShell)', [['"$( )" subexpression', `Write-Output "$(${PUSH})"`, /force-push/]], { tool: 'PowerShell' });
blocks('item4 heredoc / pipe into a shell', [
  ['heredoc into bash', `bash <<'EOF'\n${PUSH}\nEOF`, /force-push/],
  ['heredoc into sh (unquoted delimiter)', 'sh <<EOF\nrm -rf /\nEOF', /dangerous-recursive-delete/],
  ['heredoc into bash -s', `bash -s <<'EOF'\n${PUSH}\nEOF`, /force-push/],
  ['heredoc into pwsh', "pwsh <<'EOF'\nStop-Process -Name node\nEOF", /kill-by-name/],
  ['here-string into bash', `bash <<< "${PUSH}"`, /force-push/],
  ['echo | sh', `echo '${PUSH}' | sh`, /force-push/],
  ['printf | bash', `printf '${PUSH}\\n' | bash`, /force-push/],
  ['echo | zsh', 'echo "rm -rf /" | zsh', /dangerous-recursive-delete/],
  ['cat <<EOF | bash', `cat <<'EOF' | bash\n${PUSH}\nEOF`, /force-push/],
  ['eval "..."', `eval "${PUSH}"`, /force-push/],
  ['eval unquoted', `eval ${PUSH}`, /force-push/],
]);
blocks('item4 eval (PowerShell)', [['iex', `iex "${PUSH}"`, /force-push/], ['Invoke-Expression', `Invoke-Expression '${PUSH}'`, /force-push/]], { tool: 'PowerShell' });
passes('item4 data stays data', [
  ['heredoc into cat', `cat <<'EOF'\n${PUSH}\nrm -rf /\nEOF`],
  ['heredoc into a file', `cat > notes.txt <<'EOF'\n${PUSH}\nEOF`],
  ['heredoc input of a script FILE run by bash', `bash script.sh <<'EOF'\n${PUSH}\nEOF`],
  ['commit message heredoc with dangerous words', `git commit -m "$(cat <<'EOF'\nfix: ${PUSH} and rm -rf /\nEOF\n)"`],
  ['echo into cat', `echo '${PUSH}' | cat`],
  ['echo into grep', 'echo hi | grep git'],
  ['quoted text in a double-quoted string', `echo "text: ${PUSH}"`],
]);
blocks('item4 wrappers', [
  ['timeout N', `timeout 30 ${PUSH}`, /force-push/],
  ['timeout -s SIG N', 'timeout -s KILL 5 git push -f', /force-push/],
  ['timeout --kill-after=', 'timeout --kill-after=3 10 git push -f', /force-push/],
  ['nice -n N', 'nice -n 10 git push -f', /force-push/],
  ['nice alone', 'nice git push -f', /force-push/],
  ['sudo -u U', 'sudo -u bob git push -f', /force-push/],
  ['sudo -E -u U --', 'sudo -E -u bob -- git push -f', /force-push/],
  ['env -u X', 'env -u FOO git push -f', /force-push/],
  ['env VAR=..', 'env FOO=1 BAR=2 git push -f', /force-push/],
  ['nohup', 'nohup git push -f', /force-push/],
  ['time', 'time git push -f', /force-push/],
  ['command', 'command git push -f', /force-push/],
  ['exec', 'exec git push -f', /force-push/],
  ['stdbuf -oL', 'stdbuf -oL git push -f', /force-push/],
  ['stdbuf -o L', 'stdbuf -o L git push -f', /force-push/],
  ['xargs', 'echo x | xargs git push -f', /force-push/],
  ['xargs -n -I', 'echo x | xargs -n 1 -I {} git push -f', /force-push/],
  ['wrappers stacked', 'sudo env FOO=1 timeout 5 nice -n 3 git push -f', /force-push/],
  ['timeout in front of taskkill', 'timeout 10 taskkill /F /IM python.exe', /kill-by-name/],
]);
passes('item4 wrappers', [
  ['command -v is a lookup', 'command -v git'],
  ['timeout npm test', 'timeout 30 npm test'],
  ['nice build', 'nice -n 5 npm run build'],
  ['env with a normal command', 'env NODE_ENV=test npm test'],
]);

// ------------------------------------------------------------ item 5: rm / rd / del
blocks('item5 outside the root', [
  ['rm -rf ..', 'rm -rf ..', /dangerous-recursive-delete/],
  ['rm -rf ../', 'rm -rf ../', /dangerous-recursive-delete/],
  ['rm -rf ../other', 'rm -rf ../other', /dangerous-recursive-delete/],
  ['traversal through a subdirectory', 'rm -rf node_modules/../../..', /dangerous-recursive-delete/],
  ['rd /s ..', 'rd /s /q ..', /dangerous-recursive-delete/],
  ['after cd out of the project', 'cd ../.. && rm -rf x', /dangerous-recursive-delete/],
]);
blocks('item5 at the root', [
  ['rm -rf .', 'rm -rf .', /dangerous-recursive-delete/],
  ['rm -rf ./', 'rm -rf ./', /dangerous-recursive-delete/],
  ['rm -rf *', 'rm -rf *', /dangerous-recursive-delete/],
  ['rm -rf ./*', 'rm -rf ./*', /dangerous-recursive-delete/],
  ['rm -rf .*', 'rm -rf .*', /dangerous-recursive-delete/],
  ['rm -rf .git', 'rm -rf .git', /dangerous-recursive-delete/],
  ['rm -rf .git/', 'rm -rf .git/', /dangerous-recursive-delete/],
  ['rd /s .', 'rd /s /q .', /dangerous-recursive-delete/],
]);
blocks('item5 home variables', [
  ['$USERPROFILE', 'rm -rf "$USERPROFILE"', /dangerous-recursive-delete/],
  ['$USERPROFILE/sub', 'rm -rf "$USERPROFILE/Documents"', /dangerous-recursive-delete/],
  ['%USERPROFILE%', 'rm -rf %USERPROFILE%', /dangerous-recursive-delete/],
  ['$APPDATA', 'rm -rf $APPDATA', /dangerous-recursive-delete/],
  ['$APPDATA/sub', 'rm -rf "$APPDATA/x"', /dangerous-recursive-delete/],
  ['$LOCALAPPDATA', 'rm -rf $LOCALAPPDATA', /dangerous-recursive-delete/],
  ['$HOME/*', 'rm -rf $HOME/*', /dangerous-recursive-delete/],
  ['~/*', 'rm -rf ~/*', /dangerous-recursive-delete/],
]);
blocks('item5 home variables (PowerShell)', [
  ['$env:USERPROFILE', 'Remove-Item -Recurse -Force $env:USERPROFILE', /dangerous-recursive-delete/],
  ['$env:APPDATA', 'Remove-Item -Recurse -Force $env:APPDATA', /dangerous-recursive-delete/],
  ['$env:LOCALAPPDATA\\sub', 'Remove-Item -Recurse -Force $env:LOCALAPPDATA\\x', /dangerous-recursive-delete/],
  ['..\\*', 'Remove-Item -Recurse -Force ..\\*', /dangerous-recursive-delete/],
], { tool: 'PowerShell' });
blocks('item5 other spellings of the same targets', [
  ['brace expansion hides ..', 'rm -rf {..,x}', /dangerous-recursive-delete/],
  ['brace expansion after a prefix', 'rm -rf ../{a,b}', /dangerous-recursive-delete/],
  ['$PWD/..', 'rm -rf $PWD/..', /dangerous-recursive-delete/],
  ['${PWD}/..', 'rm -rf ${PWD}/..', /dangerous-recursive-delete/],
  ['"$PWD" is the project root', 'rm -rf "$PWD"', /dangerous-recursive-delete/],
  ['drive without a slash', 'rm -rf C:', /dangerous-recursive-delete/],
  ['drive glob', 'rm -rf C:*', /dangerous-recursive-delete/],
]);
passes('item5 other spellings of the same targets', [
  ['$PWD/dist', 'rm -rf $PWD/dist'],
  ['brace expansion inside the project', 'rm -rf dist/{a,b}'],
]);
blocks('item5 cmd.exe commands', [
  ['rd /s /q <user dir>', 'rd /s /q C:\\Users\\Someone', /dangerous-recursive-delete/],
  ['rmdir /s /q C:\\', 'rmdir /s /q C:\\', /dangerous-recursive-delete/],
  ['del /s /q C:\\Users\\*', 'del /s /q C:\\Users\\*', /dangerous-recursive-delete/],
  ['rd /s /q (flags after the path)', 'rd C:\\Users\\Someone /s /q', /dangerous-recursive-delete/],
]);
blocks('item5 temp dir itself is not exempt', [
  ['rm -rf /tmp', 'rm -rf /tmp', /dangerous-recursive-delete/],
  ['rm -rf /tmp/../x', 'rm -rf /tmp/../x', /dangerous-recursive-delete/],
  ['rm -rf <tmpdir>', `rm -rf ${TMP}`, /dangerous-recursive-delete/],
  ['rm -rf <tmpdir>/*', `rm -rf ${TMP}/*`, /dangerous-recursive-delete/],
  ['cd into temp, then up', 'cd /tmp/xx && rm -rf ..', /dangerous-recursive-delete/],
]);
passes('item5 inside the project', [
  ['rm -rf dist', 'rm -rf dist'],
  ['rm -rf dist/*', 'rm -rf dist/*'],
  ['rm -rf ./dist node_modules', 'rm -rf ./dist node_modules'],
  ['partial glob at the root', 'rm -rf *.log'],
  ['partial glob in a subdir', 'rm -rf src/*.tmp'],
  ['.gitignore is not .git', 'rm -rf .gitignore'],
  ['.git/index.lock', 'rm -rf .git/index.lock'],
  ['not recursive, outside', 'rm -f ../x.txt'],
  ['rd /s inside', 'rd /s /q dist'],
  ['del /s on a glob inside', 'del /s /q dist\\*.js'],
  ['unresolvable variable', 'rm -rf $SOMEVAR'],
  ['$(mktemp -d)', 'rm -rf "$(mktemp -d)"'],
]);
passes('item5 temp exemption', [
  ['/tmp/x', 'rm -rf /tmp/build-cache'],
  ['/tmp/x/y', 'rm -rf /tmp/x/y'],
  ['os.tmpdir()/x', `rm -rf ${SIBLING}/y`],
  ['os.tmpdir()/x/*', `rm -rf ${SIBLING}/*`],
  ['Git Bash spelling of the temp dir', `rm -rf ${gitBash(os.tmpdir())}/devkit-hardening-sibling/y`],
  ['$TMPDIR', 'rm -rf $TMPDIR/foo'],
  ['cd into temp, then a relative delete', 'cd /tmp/xx && rm -rf build'],
]);
passes('item5 temp exemption (PowerShell)', [['$env:TEMP', 'Remove-Item -Recurse -Force $env:TEMP\\x']], { tool: 'PowerShell' });
test('item5: the temp exemption ignores letter case on win32/darwin only', () => {
  const upper = `rm -rf ${SIBLING.toUpperCase()}/y`;
  if (process.platform === 'win32' || process.platform === 'darwin') expectPass(run(upper));
  else expectBlock(run(upper), /dangerous-recursive-delete/);
});
test('item5: a project that lives under the temp dir is still judged by its own root', () => {
  // the test project IS under os.tmpdir(); deleting a sibling by RELATIVE path must not pass as "temp"
  expectBlock(run('rm -rf ../devkit-hardening-sibling'), /dangerous-recursive-delete/);
});
test('item5: without any config the root falls back to CLAUDE_PROJECT_DIR / cwd and relative paths still resolve', () => {
  const bare = makeProject(null);
  expectBlock(run('rm -rf ..', { cwd: bare }), /dangerous-recursive-delete/);
  expectBlock(run('rm -rf *', { cwd: bare }), /dangerous-recursive-delete/);
  expectPass(run('rm -rf dist', { cwd: bare }));
});

// ------------------------------------------------------------ item 6: kill by name (PowerShell)
blocks('item6', [
  ['Get-Process | kill', 'Get-Process python | kill', /kill-by-name/],
  ['gps | spps', 'gps python | spps', /kill-by-name/],
  ['Where-Object between', 'Get-Process python | Where-Object {$_.CPU -gt 5} | Stop-Process', /kill-by-name/],
  ['Where-Object (spaced) | kill', 'Get-Process python | Where-Object { $_.CPU -gt 5 } | kill', /kill-by-name/],
  ['ForEach-Object { Stop-Process -Id $_.Id }', 'Get-Process python | ForEach-Object { Stop-Process -Id $_.Id }', /kill-by-name/],
  ['Stop-Process -Force', 'Get-Process node | Stop-Process -Force', /kill-by-name/],
  ['Stop-Process -Name', 'Stop-Process -Name node', /kill-by-name/],
  ['kill -Name', 'kill -Name node', /kill-by-name/],
  ['spps -n', 'spps -n node', /kill-by-name/],
  ['Get-Process | Where Name | Stop-Process', "Get-Process | Where-Object { $_.Name -eq 'x' } | Stop-Process", /kill-by-name/],
], { tool: 'PowerShell' });
passes('item6', [
  ['Stop-Process -Id', 'Stop-Process -Id 1234'],
  ['kill <pid>', 'kill 1234'],
  ['spps -Id -Force', 'spps -Id 55 -Force'],
  ['Get-Process -Id | Stop-Process', 'Get-Process -Id 1234 | Stop-Process'],
  ['different statements', 'Get-Process python; Stop-Process -Id 5'],
  ['Get-Process only', 'Get-Process python | Select-Object Id'],
], { tool: 'PowerShell' });
passes('item6 (bash kill is by PID)', [['kill -9', 'kill -9 1234'], ['kill -n 9', 'kill -n 9 1234']]);

// ------------------------------------------------------------ item 7: PowerShell mojibake rule
blocks('item7', [
  ['gc + sc aliases', '(gc a.ts) -replace "x","y" | sc a.ts', /powershell-regex-replace-on-file/],
  ['cat alias + Set-Content', '(cat a.ts) -replace "x","y" | Set-Content a.ts', /powershell-regex-replace-on-file/],
  ['type alias + Out-File', '(type a.ts) -replace "x","y" | Out-File a.ts', /powershell-regex-replace-on-file/],
  ['gc + ac', '(gc a.ts) -replace "x","y" | ac a.ts', /powershell-regex-replace-on-file/],
  ['redirect >', '(Get-Content a.ts) -replace "x","y" > a.ts', /powershell-regex-replace-on-file/],
  ['redirect to a name containing "temp" is no exemption', '(Get-Content src/template.ts) -replace "x","y" > src/template.ts', /powershell-regex-replace-on-file/],
  ['redirect to a real temp dir is no exemption either', `(Get-Content a.ts) -replace "x","y" > ${TMP}/o.txt`, /powershell-regex-replace-on-file/],
], { tool: 'PowerShell' });
passes('item7', [
  ['no -replace', 'Get-Content a.txt | Set-Content b.txt'],
  ['no write', '(Get-Content a.ts) -replace "x","y"'],
  ['output discarded', '(Get-Content a.ts) -replace "x","y" > $null'],
  ['Out-File into a temp dir', `(gc a.ts) -replace "x","y" | Out-File ${TMP}/devkit-hardening-sibling/o.txt`],
], { tool: 'PowerShell' });

// ------------------------------------------------------------ item 8: read-only agents
blocks('item8 redirects', [
  ['src/templates/x (contains "temp")', 'echo x > src/templates/index.html', /read-only-agent/],
  ['tmp/../src/a.ts', 'echo x > tmp/../src/a.ts', /read-only-agent/],
  ['relative scratchpad/', 'echo x > scratchpad/out.txt', /read-only-agent/],
  ['relative temp/', 'echo x > temp/out.txt', /read-only-agent/],
  ['relative tmp/', 'echo x > tmp/out.txt', /read-only-agent/],
  ['attempt.txt', 'echo x > attempt.txt', /read-only-agent/],
  ['absolute path into the project, which lives under temp', `echo x > ${fwd(proj)}/src/a.ts`, /read-only-agent/],
  ['$VAR target', 'echo x > $OUT', /read-only-agent/],
], { agent: V });
passes('item8 redirects', [
  ['/dev/null', 'echo x > /dev/null'],
  ['2>/dev/stderr', 'node a.js 2>/dev/stderr'],
  ['/dev/stdout', 'echo x > /dev/stdout'],
  ['NUL', 'node a.js > NUL 2>&1'],
  ['/tmp/x', 'echo x > /tmp/out.txt'],
  ['OS temp dir', `echo x > ${SIBLING}/out.txt`],
  ['Git Bash spelling of the temp dir', `echo x > ${gitBash(os.tmpdir())}/devkit-hardening-sibling/out.txt`],
  ['a comparison is not a redirect', 'if [[ $a > $b ]]; then echo y; fi'],
], { agent: V });
passes('item8 redirects (PowerShell)', [['$null', 'Get-Date > $null']], { agent: V, tool: 'PowerShell' });
blocks('item8 write commands', [
  ['tee', 'echo x | tee src/app.ts', /read-only-agent/],
  ['touch', 'touch src/new.ts', /read-only-agent/],
  ['truncate', 'truncate -s 0 src/app.ts', /read-only-agent/],
  ['git add', 'git add -A', /read-only-agent/],
  ['git config key value', 'git config user.name bob', /read-only-agent/],
  ['git config hooksPath', 'git config core.hooksPath x', /read-only-agent/],
  ['git config --unset', 'git config --unset user.name', /read-only-agent/],
  ['git branch -d', 'git branch -d feat', /read-only-agent/],
  ['git branch -D', 'git branch -D feat', /read-only-agent/],
  ['git branch -m', 'git branch -m old new', /read-only-agent/],
  ['git branch <name>', 'git branch newbranch', /read-only-agent/],
  ['git switch', 'git switch main', /read-only-agent/],
  ['git switch -c', 'git switch -c x', /read-only-agent/],
  ['git pull', 'git pull origin main', /read-only-agent/],
  ['git tag <name>', 'git tag v1.0', /read-only-agent/],
  ['git tag -d', 'git tag -d v1.0', /read-only-agent/],
  ['git worktree add', 'git worktree add ../wt', /read-only-agent/],
  ['git stash (push)', 'git stash', /read-only-agent/],
  ['git stash pop', 'git stash pop', /read-only-agent/],
  ['curl -o', 'curl -o out.json https://example.invalid', /read-only-agent/],
  ['curl --output', 'curl --output out.json https://example.invalid', /read-only-agent/],
  ['curl -O', 'curl -O https://example.invalid/a.zip', /read-only-agent/],
  ['curl -sSLo', 'curl -sSLo out.json https://example.invalid', /read-only-agent/],
  ['wget', 'wget https://example.invalid/a.zip', /read-only-agent/],
  ['wget -O file', 'wget -O out.zip https://example.invalid/a.zip', /read-only-agent/],
  ['rm into the project', 'rm src/a.ts', /read-only-agent/],
  ['cp into the project', 'cp a.json src/a.json', /read-only-agent/],
  ['mv out of the project', 'mv src/a /tmp/a', /read-only-agent/],
  ['mv into the project', 'mv /tmp/a src/a', /read-only-agent/],
  ['cp from temp into the project', 'cp /tmp/a src/b.ts', /read-only-agent/],
  ['sed -i in the project', "sed -i 's/a/b/' src/a.ts", /read-only-agent/],
], { agent: V });
blocks('item8 write commands (PowerShell)', [
  ['sc', 'sc src/app.ts x', /read-only-agent/],
  ['ni', 'ni src/new.ts', /read-only-agent/],
  ['ac', 'ac src/app.ts x', /read-only-agent/],
  ['Invoke-WebRequest -OutFile', 'Invoke-WebRequest https://example.invalid -OutFile src/a.zip', /read-only-agent/],
  ['iwr -OutFile', 'iwr https://example.invalid -OutFile src/a.zip', /read-only-agent/],
  ['Set-Content', 'Set-Content src/app.ts x', /read-only-agent/],
], { agent: V, tool: 'PowerShell' });
passes('item8 allowed', [
  ['git stash list', 'git stash list'],
  ['git stash show', 'git stash show -p'],
  ['git branch (list)', 'git branch'],
  ['git branch -a', 'git branch -a'],
  ['git branch --list', 'git branch --list'],
  ['git branch --show-current', 'git branch --show-current'],
  ['git branch --contains', 'git branch --contains HEAD'],
  ['git config --get', 'git config --get user.name'],
  ['git config --list', 'git config --list'],
  ['git config key (read)', 'git config user.name'],
  ['git tag (list)', 'git tag'],
  ['git tag -l', 'git tag -l'],
  ['git worktree list', 'git worktree list'],
  ['curl to /dev/null', 'curl -s -o /dev/null https://example.invalid'],
  ['curl to stdout', 'curl -s https://example.invalid'],
  ['curl -XPOST is a method, not a remote-name flag', 'curl -XPOST https://example.invalid/api'],
  ['curl -H "..." -d @file only reads', 'curl -s -H "A: b" -d @body.json https://example.invalid/api'],
  ['curl -o into temp', 'curl -o /tmp/x.json https://example.invalid'],
  ['wget -qO-', 'wget -qO- https://example.invalid'],
  ['wget -O into temp', 'wget -O /tmp/a.zip https://example.invalid/a.zip'],
  ['rm in temp', 'rm -f /tmp/x.json'],
  ['cp to temp', 'cp a.json /tmp/a.json'],
  ['mv inside temp', 'mv /tmp/a /tmp/b'],
  ['touch in temp', 'touch /tmp/new.ts'],
  ['tee in temp', 'echo x | tee /tmp/x.log'],
  ['bare tee', 'echo x | tee'],
  ['sed -i in temp', "sed -i 's/a/b/' /tmp/x.txt"],
  ['sed -n', 'sed -n 1,5p f.txt'],
], { agent: V });
passes('item8 allowed (PowerShell)', [
  ['iwr without -OutFile', 'iwr https://example.invalid'],
  ['Set-Content into a temp dir', `Set-Content ${SIBLING}/s.txt x`],
  ['iwr -OutFile into a temp dir', `iwr https://example.invalid -OutFile ${SIBLING}/a.zip`],
], { agent: V, tool: 'PowerShell' });

// ------------------------------------------------------------ item 9: blockedCommands / paidCommands
passes('item9 masking', [
  ['commit message with the words', 'git commit -m "never run migrate reset"'],
  ['grep with the words in quotes', 'grep -rn "migrate reset" docs/'],
  ['echo of the words', 'echo "migrate reset"'],
  ['paidCommand text in a commit message', 'git commit -m "run eval:llm later"'],
]);
blocks('item9 masking', [
  ['plain', 'npx prisma migrate reset', /blockedCommands/],
  ['quoted word without whitespace is unquoted', 'npx prisma migrate "reset"', /blockedCommands/],
  ['single-quoted word', "npx prisma migrate 'reset'", /blockedCommands/],
  ['inside bash -c', `bash -c "npx prisma migrate reset"`, /blockedCommands/],
  ['inside a substitution', 'echo $(npx prisma migrate reset)', /blockedCommands/],
  ['after env prefix', 'A=1 npx prisma migrate reset --force', /blockedCommands/],
  ['in the second command of a chain', 'echo ok && npx prisma migrate reset', /blockedCommands/],
]);
asks('item9 paid', [
  ['paidCommands in an npm script', 'npm run eval:llm', /eval:llm/],
  ['with args', 'pnpm eval:llm -- --all', /eval:llm/],
  ['quoted word without whitespace is unquoted', 'npm run "eval:llm"', /eval:llm/],
]);
test('item9: the default rule is reported first and project regexes do not run after a default block', () => {
  // `(a|aa)+$` passes the nested-quantifier check but backtracks exponentially on a long run of a's.
  const slow = makeProject({ blockedCommands: [{ pattern: '(a|aa)+$', why: 'slow' }] });
  const t0 = Date.now();
  const r = run(`git push -f ${'a'.repeat(60)}b`, { cwd: slow });
  assert.ok(Date.now() - t0 < 5000, 'the project regex must not have been run');
  expectBlock(r, /force-push/);
});
test('item9: flags "i" makes a rule case-insensitive; without it the rule is exact', () => {
  const ci = makeProject({ blockedCommands: [{ pattern: 'drop\\s+database', flags: 'i', why: 'w' }] });
  const cs = makeProject({ blockedCommands: [{ pattern: 'drop\\s+database', why: 'w' }] });
  expectBlock(run('mysql DROP DATABASE prod', { cwd: ci }), /blockedCommands/);
  expectPass(run('mysql DROP DATABASE prod', { cwd: cs }));
});
test('item9: flags other than i m s u are refused with a warning, the rule is skipped', () => {
  const bad = makeProject({ blockedCommands: [{ pattern: 'foo', flags: 'g' }, { pattern: 'bar', flags: 'y' }, { pattern: 'baz' }] });
  const r = run('echo foo bar', { cwd: bad });
  expectAllowed(r);
  assert.match(r.stderr, /flags "g" not allowed/);
  expectBlock(run('echo baz', { cwd: bad }), /blockedCommands/);
});
test('item9 ReDoS: nested quantifiers are refused with a warning and cost no time', () => {
  for (const pattern of ['^(a+)+$', '(a*)*b', '(x+x+)+y', '((a+)b)+', '(a{1,5})+$', '(\\d+\\s*)+$']) {
    const redos = makeProject({ blockedCommands: [{ pattern }, { pattern: 'real-block' }] });
    const t0 = Date.now();
    const r = run(`${'a'.repeat(34)}!`, { cwd: redos });
    assert.ok(Date.now() - t0 < 2000, `${pattern}: took ${Date.now() - t0} ms`);
    expectAllowed(r);
    assert.match(r.stderr, /unsafe pattern/, pattern);
    expectBlock(run('echo real-block', { cwd: redos }), /blockedCommands \/real-block\//); // later rules still work
  }
});
test('item9 ReDoS: harmless groups with quantifiers are still accepted', () => {
  const ok = makeProject({ blockedCommands: [{ pattern: '(npm|yarn)\\s+publish', why: 'w' }, { pattern: '(?:ab)?c+', why: 'w' }, { pattern: 'a(b+)?c', why: 'w' }] });
  const r = run('npm publish', { cwd: ok });
  expectBlock(r, /blockedCommands/);
  assert.doesNotMatch(r.stderr, /unsafe/);
});
test('item9 ReDoS: a pattern longer than 200 characters is refused with a warning', () => {
  const long = makeProject({ blockedCommands: [{ pattern: 'x'.repeat(201) }] });
  const r = run(`echo ${'x'.repeat(201)}`, { cwd: long });
  expectAllowed(r);
  assert.match(r.stderr, /longer than 200/);
  const edge = makeProject({ blockedCommands: [{ pattern: 'y'.repeat(200) }] });
  expectBlock(run(`echo ${'y'.repeat(200)}`, { cwd: edge }), /blockedCommands/);
});
test('item9 ReDoS: the text given to a regex is cut at 4000 characters', () => {
  const cut = makeProject({ blockedCommands: [{ pattern: 'needle$' }] });
  // the only occurrence is past the cut, and the pattern is anchored at the end
  expectPass(run(`echo ${'x'.repeat(5000)} needle`, { cwd: cut }));
});
test('item9: paidCommands are matched on the same masked text', () => {
  const paid = makeProject({ paidCommands: ['test:prompts'] });
  expectAsk(run('npm run test:prompts', { cwd: paid }), /test:prompts/);
  expectPass(run('git commit -m "update test:prompts docs"', { cwd: paid }));
});

// ------------------------------------------------------------ item 13: other destructive operations ask
asks('item13', [
  ['git push --mirror', 'git push --mirror gitlab', /--mirror/],
  ['git push --delete', 'git push gitlab --delete feature', /--delete/],
  ['git push -d', 'git push gitlab -d feature', /--delete/],
  ['git push :branch', 'git push gitlab :feature', /--delete/],
  ['docker container prune', 'docker container prune -f', /docker container prune/],
  ['docker builder prune', 'docker builder prune', /docker builder prune/],
]);
passes('item13', [
  ['normal push', 'git push gitlab main'],
  ['push -u', 'git push -u gitlab feat/x'],
  ['docker ps', 'docker ps'],
  ['docker builder build', 'docker builder build .'],
]);
test('item13: --mirror with force is still a hard block (block beats ask)', () => {
  expectBlock(run('git push --mirror -f gitlab'), /force-push/);
});

// ------------------------------------------------------------ misc: parser behaviour the rules depend on
test('a comparison inside [[ ]] is not treated as a redirect target by the secret rules', () => {
  expectPass(run('if [[ $a > .env ]]; then echo y; fi'));
});
test('an unbalanced $( does not crash the hook', () => {
  expectAllowed(run('echo "$(unclosed'));
});
test('very deep nesting is refused with a visible ask, not a crash or a hang', () => {
  const deep = `${'$('.repeat(50)}ls${')'.repeat(50)}`;
  const t0 = Date.now();
  const r = run(`echo ${deep}`);
  assert.ok(Date.now() - t0 < 3000);
  expectAsk(r, /nested|nest/);
});
