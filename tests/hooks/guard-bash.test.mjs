import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { cleanup, makeProject, runHook, expectBlock, expectPass, expectAllowed, expectAsk } from './helpers.mjs';

after(cleanup);

const proj = makeProject({
  blockedCommands: [
    { pattern: '\\bmigrate\\s+reset\\b', why: 'Wipes the database', instead: 'migrate dev' },
  ],
  paidCommands: ['test:prompts', 'eval:llm'],
});

function bash(command, { agent, cwd = proj, tool = 'Bash', env } = {}) {
  const input = { session_id: 's', cwd, hook_event_name: 'PreToolUse', tool_name: tool, tool_input: { command } };
  if (agent) {
    input.agent_id = 'a1';
    input.agent_type = agent;
  }
  return runHook('guard-bash', input, { env });
}

const fwd = (p) => p.replace(/\\/g, '/');
const outside = fwd(path.join(os.homedir(), 'devkit-outside-dir'));
const inside = fwd(path.join(proj, 'dist'));

// ------------------------------------------------------------ (b) default rules: BLOCK
const mustBlock = [
  ['force push --force', 'git push --force origin main', /force-push/],
  ['force push -f', 'git push -f', /force-push/],
  ['force push -fu cluster', 'git push -fu origin feat', /force-push/],
  ['force push +refspec', 'git push origin +main', /force-push/],
  ['force push with global -C option', 'git -C sub push --force', /force-push/],
  ['compound: echo ok && git push -f', 'echo ok && git push -f', /force-push/],
  ['compound: after semicolon', 'git status; git push --force', /force-push/],
  ['compound: after pipe', 'echo y | git push -f', /force-push/],
  ['compound: after newline', 'ls\ngit push -f', /force-push/],
  ['compound: inside $( )', 'echo $(git push -f)', /force-push/],
  ['bash -c wrapper', 'bash -c "git push -f"', /force-push/],
  ['env prefix', 'GIT_TRACE=1 git push --force', /force-push/],
  ['taskkill /IM', 'taskkill /F /IM node.exe', /kill-by-name/],
  ['pkill', 'pkill node', /kill-by-name/],
  ['killall', 'killall python', /kill-by-name/],
  ['rm -rf /', 'rm -rf /', /dangerous-recursive-delete/],
  ['rm -rf /*', 'rm -rf /*', /dangerous-recursive-delete/],
  ['rm -rf ~', 'rm -rf ~', /dangerous-recursive-delete/],
  ['rm -rf ~/', 'rm -rf ~/', /dangerous-recursive-delete/],
  ['rm -rf $HOME', 'rm -rf $HOME', /dangerous-recursive-delete/],
  ['rm -rf drive root C:\\', 'rm -rf C:\\', /dangerous-recursive-delete/],
  ['rm -rf /c/ (Git Bash drive)', 'rm -rf /c/', /dangerous-recursive-delete/],
  ['rm -r absolute path outside project', `rm -r ${outside}`, /dangerous-recursive-delete/],
  ['rm -rf ~/something (outside project)', 'rm -rf ~/devkit-outside-dir', /dangerous-recursive-delete/],
  ['rm -fr flag order', `rm -fr ${outside}`, /dangerous-recursive-delete/],
  ['rm --recursive long flag', 'rm --recursive --force /', /dangerous-recursive-delete/],
  ['rm -r -f split flags', 'rm -r -f /', /dangerous-recursive-delete/],
  ['rm -rf -- /', 'rm -rf -- /', /dangerous-recursive-delete/],
  ['rm -rf "/" quoted', 'rm -rf "/"', /dangerous-recursive-delete/],
  ['rm -rf ${HOME}', 'rm -rf ${HOME}', /dangerous-recursive-delete/],
  ['sudo git push -f', 'sudo git push -f', /force-push/],
  ['git.exe full path', '"C:\\Program Files\\Git\\cmd\\git.exe" push -f', /force-push/],
  ['force push inside if/then', 'if true; then git push -f; fi', /force-push/],
  ['blockedCommands regex', 'npx prisma migrate reset --force', /blockedCommands/],
];
for (const [name, command, rule] of mustBlock) {
  test(`guard-bash blocks: ${name}`, () => expectBlock(bash(command), rule));
}

test('guard-bash blocks PowerShell: Stop-Process -Name', () => expectBlock(bash('Stop-Process -Name node -Force', { tool: 'PowerShell' }), /kill-by-name/));
test('guard-bash blocks PowerShell: Get-Process | Stop-Process', () => expectBlock(bash('Get-Process node | Stop-Process', { tool: 'PowerShell' }), /kill-by-name/));
test('guard-bash blocks PowerShell: Remove-Item -Recurse on outside absolute path', () => {
  expectBlock(bash(`Remove-Item -Recurse -Force ${path.join(os.homedir(), 'devkit-outside-dir')}`, { tool: 'PowerShell' }), /dangerous-recursive-delete/);
});
test('guard-bash blocks PowerShell: Remove-Item -Recurse $HOME', () => {
  expectBlock(bash('Remove-Item -Recurse -Force $HOME', { tool: 'PowerShell' }), /dangerous-recursive-delete/);
});
test('guard-bash blocks PowerShell: Windows drive root', () => {
  expectBlock(bash('Remove-Item -Recurse C:\\', { tool: 'PowerShell' }), /dangerous-recursive-delete/);
});
test('guard-bash blocks PowerShell: (Get-Content f) -replace | Set-Content f', () => {
  expectBlock(bash("(Get-Content src/app.ts) -replace 'foo','bar' | Set-Content src/app.ts", { tool: 'PowerShell' }), /powershell-regex-replace-on-file/);
});
test('guard-bash blocks PowerShell here-string pipeline: Get-Content -replace Out-File', () => {
  expectBlock(bash("Get-Content a.ts | ForEach-Object { $_ -replace 'a','b' } | Out-File a.ts", { tool: 'PowerShell' }), /powershell-regex-replace-on-file/);
});

test('blockedCommands message carries the configured why/instead', () => {
  const r = bash('migrate reset');
  expectBlock(r, /Why: Wipes the database\. Instead: migrate dev/);
});

// ------------------------------------------------------------ ASK
const mustAsk = [
  ['force-with-lease', 'git push --force-with-lease origin feat', /force-with-lease/],
  ['reset --hard', 'git reset --hard HEAD~1', /reset --hard/],
  ['clean -fd', 'git clean -fd', /clean -f/],
  ['docker system prune', 'docker system prune -af', /docker system prune/],
  ['docker volume prune', 'docker volume prune', /docker volume prune/],
  ['docker network prune', 'docker network prune', /docker network prune/],
  ['docker image prune', 'docker image prune -a', /docker image prune/],
  ['paidCommands substring', 'npm run test:prompts -- --all', /test:prompts/],
  ['paidCommands second entry', 'pnpm eval:llm', /eval:llm/],
];
for (const [name, command, re] of mustAsk) {
  test(`guard-bash asks: ${name}`, () => expectAsk(bash(command), re));
}

test('block beats ask when both apply (reset --hard && force push)', () => {
  expectBlock(bash('git reset --hard && git push -f'), /force-push/);
});

// ------------------------------------------------------------ PASS (anchoring + legit use)
const mustPass = [
  ['commit message mentioning push --force', 'git commit -m "docs: explain why push --force is blocked"'],
  ['commit message, single quotes', "git commit -m 'never git push -f here'"],
  ['git commit -F msg.txt', 'git commit -F msg.txt'],
  ['git commit -F - (stdin)', 'git commit -F -'],
  ['git commit -F - with heredoc body', "git commit -F - <<'EOF'\nfix: handle git push --force > out\nrm -rf /\nEOF"],
  ['commit via $(cat <<EOF) with quotes and apostrophes inside', `git commit -m "$(cat <<'EOF'\nfix: don't "push --force" blindly\nEOF\n)"`],
  ['git log --grep with force text', 'git log --grep="push -f" --oneline'],
  ['echo with quoted dangerous text', 'echo "run git push -f && rm -rf /"'],
  ['quoted compound after real command', 'echo hi && echo "a; git push -f"'],
  ['comment containing force push', 'ls # git push -f'],
  ['normal push', 'git push origin main'],
  ['push -u', 'git push -u origin feat/x'],
  ['push to gitlab remote', 'git push gitlab main'],
  ['clean dry run', 'git clean -nd'],
  ['reset --soft', 'git reset --soft HEAD~1'],
  ['kill by PID', 'kill 1234'],
  ['taskkill by PID', 'taskkill /PID 1234 /F'],
  ['rm -rf relative', 'rm -rf dist node_modules'],
  ['rm -rf absolute inside the project', `rm -rf ${inside}`],
  ['rm single file (not recursive)', `rm ${outside}/file.txt`],
  ['ls', 'ls -la'],
  ['npm test piped', 'npm test 2>&1 | tail -20'],
  ['migrate dev (not reset)', 'npx prisma migrate dev'],
];
for (const [name, command] of mustPass) {
  test(`guard-bash allows: ${name}`, () => expectPass(bash(command)));
}

test('guard-bash allows PowerShell: Get-Content without -replace', () => {
  expectPass(bash('Get-Content a.txt | Set-Content b.txt', { tool: 'PowerShell' }));
});
test('guard-bash allows PowerShell: -replace without writing to a file', () => {
  expectPass(bash("(Get-Content a.txt) -replace 'x','y'", { tool: 'PowerShell' }));
});
test('guard-bash allows PowerShell: Stop-Process -Id', () => expectPass(bash('Stop-Process -Id 1234', { tool: 'PowerShell' })));
test('guard-bash allows PowerShell: Remove-Item -Recurse inside project', () => {
  expectPass(bash('Remove-Item -Recurse -Force dist', { tool: 'PowerShell' }));
});

// ------------------------------------------------------------ (a) read-only agents
const readonlyBlocked = [
  ['git checkout', 'git checkout -- x'],
  ['git reset', 'git reset HEAD~1'],
  ['git restore', 'git restore src/a.ts'],
  ['git clean', 'git clean -n'],
  ['git commit', 'git commit -m x'],
  ['git push', 'git push origin main'],
  ['git merge', 'git merge feat'],
  ['git rebase', 'git rebase main'],
  ['git stash', 'git stash'],
  ['git apply', 'git apply p.diff'],
  ['git am', 'git am p.mbox'],
  ['git cherry-pick', 'git cherry-pick abc123'],
  ['git revert', 'git revert HEAD'],
  ['git rm', 'git rm a.txt'],
  ['git mv', 'git mv a b'],
  ['git with -C option', 'git -C sub checkout x'],
  ['rm', 'rm a.txt'],
  ['mv', 'mv a b'],
  ['cp', 'cp a b'],
  ['rmdir', 'rmdir d'],
  ['sed -i', "sed -i 's/a/b/' f.txt"],
  ['sed -i.bak', "sed -i.bak 's/a/b/' f.txt"],
  ['npm install', 'npm install left-pad'],
  ['npm i', 'npm i'],
  ['pnpm add', 'pnpm add zod'],
  ['yarn remove', 'yarn remove zod'],
  ['npm publish', 'npm publish'],
  ['pip install', 'pip install requests'],
  ['python -m pip uninstall', 'python -m pip uninstall requests'],
  ['npm test -- -u', 'npm test -- -u'],
  ['npx jest -u', 'npx jest -u'],
  ['vitest -u', 'vitest run -u'],
  ['--updateSnapshot', 'npx jest --updateSnapshot'],
  ['--update-snapshots', 'npx playwright test --update-snapshots'],
  ['--fix', 'npx eslint --fix .'],
  ['npm run lint -- --fix', 'npm run lint -- --fix'],
  ['--write', 'npx prettier --write .'],
  ['redirect >', 'echo x > out.txt'],
  ['redirect >>', 'echo x >> notes.md'],
  ['redirect no space', 'cat a >out.txt'],
  ['redirect after fd', 'cmd 2> err.log'],
  ['redirect in compound', 'ls && echo x > out.txt'],
  ['redirect from heredoc cat', "cat > f.txt <<'EOF'\nhello\nEOF"],
  ['bash -c wrapper', 'bash -c "rm -rf build"'],
];
for (const agent of ['devkit:verifier', 'devkit:critic', 'devkit:security-reviewer', 'designkit:design-reviewer']) {
  test(`guard-bash blocks write for ${agent}`, () => expectBlock(bash('git checkout -- x', { agent }), /read-only-agent/));
}
for (const [name, command] of readonlyBlocked) {
  test(`read-only agent blocked: ${name}`, () => expectBlock(bash(command, { agent: 'devkit:verifier' }), /read-only-agent/));
}
for (const command of ['Set-Content a.txt hi', 'Add-Content a.txt hi', 'Out-File a.txt', 'New-Item x.txt', 'Clear-Content a.txt', 'Remove-Item a.txt', 'Move-Item a b', 'Rename-Item a b', 'Copy-Item a b', 'Get-Date > now.txt']) {
  test(`read-only agent blocked (PowerShell): ${command}`, () => {
    expectBlock(bash(command, { agent: 'verifier', tool: 'PowerShell' }), /read-only-agent/);
  });
}

test('same write command WITHOUT agent_type passes', () => expectPass(bash('git checkout -- x')));
test('same write command for a non-readonly agent passes', () => {
  expectPass(bash('git checkout -- x', { agent: 'devkit:implementer' }));
});
test('agent_type without the devkit: prefix is matched', () => {
  expectBlock(bash('git checkout -- x', { agent: 'verifier' }), /read-only-agent/);
});
test('read-only agent still hits default rules (force push)', () => {
  expectBlock(bash('git push -f', { agent: 'devkit:verifier' }));
});

const readonlyAllowed = [
  ['npm test 2>&1 | tail', 'npm test 2>&1 | tail'],
  ['npm test with pipe and fd dup', 'npm test 2>&1 | tail -n 30'],
  ['redirect to /dev/null', 'ls > /dev/null'],
  ['redirect stderr to /dev/null', 'node a.js 2>/dev/null'],
  ['&> /dev/null', 'node a.js &>/dev/null'],
  ['redirect to $null', 'cmd > $null'],
  ['redirect to NUL', 'cmd > NUL'],
  ['redirect into /tmp', 'echo x > /tmp/out.txt'],
  // CHANGED (item 8): this used to be `echo x > scratchpad/out.txt`, exempt because the string
  // contained "scratchpad". Exemption is now a real temp-directory prefix, so the same path is
  // spelled absolute under the OS temp dir (the relative spelling is asserted as BLOCKED in
  // guard-bash-hardening.test.mjs).
  ['redirect into a scratchpad dir under the OS temp dir', `echo x > ${fwd(path.join(os.tmpdir(), 'devkit-scratch', 'scratchpad'))}/out.txt`],
  ['redirect into Temp (case-insensitive)', 'echo x >> C:/Users/me/AppData/Local/Temp/out.txt'],
  ['git status', 'git status --porcelain'],
  ['git diff', 'git diff HEAD~1 -- src'],
  ['git log', 'git log --oneline -5'],
  ['git show', 'git show HEAD:README.md'],
  ['git branch listing', 'git branch -a'],
  ['sed -n', 'sed -n 1,5p file.txt'],
  ['sed -E without -i', "sed -E 's/a+/b/' file.txt"],
  ['npm test', 'npm test'],
  ['npm run lint', 'npm run lint'],
  ['npm ls', 'npm ls --depth=0'],
  ['pytest', 'python -m pytest -q'],
  ['grep pipeline', 'cat a.txt | grep foo | wc -l'],
  ['comparison operators are not redirects', 'node -e "console.log(1>0)"'],
  ['quoted > in an argument', "grep 'a > b' file.txt"],
  ['commit text with force in message is irrelevant to verifier reads', 'git log --grep="git commit -m x"'],
  ['jest without -u', 'npx jest --ci'],
  ['-u on a non-test tool', 'sort -u names.txt'],
];
for (const [name, command] of readonlyAllowed) {
  test(`read-only agent allowed: ${name}`, () => expectPass(bash(command, { agent: 'devkit:verifier' })));
}
test('read-only agent allowed (PowerShell): Get-Content / Select-String', () => {
  expectPass(bash('Get-Content a.txt | Select-String foo 2>&1', { agent: 'devkit:verifier', tool: 'PowerShell' }));
});

// ------------------------------------------------------------ robustness
test('empty stdin exits 0', () => expectPass(runHook('guard-bash', '')));
test('whitespace-only stdin exits 0', () => expectPass(runHook('guard-bash', '  \n')));
test('malformed stdin exits 0 and says so on stderr', () => {
  const r = runHook('guard-bash', 'this is {not json');
  expectAllowed(r);
  assert.match(r.stderr, /warn/);
});
test('input without tool_input exits 0', () => expectPass(runHook('guard-bash', { tool_name: 'Bash' })));
test('input with non-string command exits 0', () => expectPass(runHook('guard-bash', { tool_input: { command: 42 } })));

test('broken devkit.json: default rules still block', () => {
  const broken = makeProject('{ "blockedCommands": [ ');
  const r = bash('git push --force', { cwd: broken });
  expectBlock(r, /force-push/);
  assert.match(r.stderr, /devkit\.json/, 'the broken config must be reported, not hidden');
});
test('broken devkit.json: normal command passes with a visible warning', () => {
  const broken = makeProject('{ nope');
  const r = bash('ls', { cwd: broken });
  expectAllowed(r);
  assert.match(r.stderr, /devkit\.json/);
});
test('invalid regex in blockedCommands: hook does not crash, other rules still work', () => {
  const only = makeProject({ blockedCommands: [{ pattern: '(' }, { pattern: '*oops' }, { pattern: 'forbidden-word', why: 'w' }] });
  expectAllowed(bash('ls', { cwd: only }));
  expectBlock(bash('echo forbidden-word', { cwd: only }), /blockedCommands/);
  expectBlock(bash('git push -f', { cwd: only }), /force-push/);
});
test('invalid regex produces a warning on stderr', () => {
  const only = makeProject({ blockedCommands: [{ pattern: '(' }] });
  const r = bash('ls', { cwd: only });
  expectAllowed(r);
  assert.match(r.stderr, /invalid regex/);
});
test('no config at all: defaults apply, project root falls back to CLAUDE_PROJECT_DIR', () => {
  const bare = makeProject(null);
  expectBlock(bash('git push -f', { cwd: bare }), /force-push/);
  expectPass(bash(`rm -rf ${fwd(bare)}/dist`, { cwd: bare, env: { CLAUDE_PROJECT_DIR: bare } }));
  expectBlock(bash(`rm -rf ${outside}`, { cwd: bare, env: { CLAUDE_PROJECT_DIR: bare } }), /dangerous-recursive-delete/);
});
test('config found by walking up from a subdirectory', () => {
  const sub = path.join(proj, 'a', 'b');
  expectBlock(bash('migrate reset', { cwd: sub }), /blockedCommands/);
});
