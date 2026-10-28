// Runs the opt-in browser tests of designkit. Sets the env var here so it works on cmd/PowerShell/bash.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const r = spawnSync(process.execPath, ['--test', path.join(here, 'browser.test.mjs')], { stdio: 'inherit', env: { ...process.env, DESIGNKIT_E2E: '1' } });
process.exit(r.status ?? 1);
