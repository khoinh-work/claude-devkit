---
name: kien-truc-agent
description: Designs the Claude working architecture of a project alongside its code architecture — CLAUDE.md importing AGENTS.md, .claude/devkit.json (checks, protectedPaths, blockedCommands, reminders), .claude/settings.json (deny secrets, ask before commit/push/deploy), path-scoped rules per code layer, a small set of domain reviewer agents, narrow project skills, a config checker, guards proven to block once, and docs/claude-architecture.md with roles and the per-milestone flow. Use automatically whenever the developer asks to design, plan, scaffold or set up a project's architecture ("thiết kế kiến trúc dự án", "dựng khung", "scaffold", "kiến trúc agent", "thiết lập Claude cho dự án"), or when a project has code but no .claude/ setup. Never overwrites existing files without showing the merge. Do NOT use for a single small config tweak (just edit it) or for plugin-level changes to devkit itself.
argument-hint: "[path to project root, default: current directory]"
---

# Design the Claude architecture of a project

Root: `$ARGUMENTS` or the current project. Templates: `${CLAUDE_PLUGIN_ROOT}/templates/`.
This runs inside the task's normal devkit flow (usually `/devkit:giao`): its choices go into the
**same single approval round** as the code-architecture choices — never a second round.

## 1. Inventory (read only, do not run project scripts)

- Requirements/PRD: domain risks, acceptance IDs (AT-xx, FR-xx), hard "rejection" conditions.
- Code layers that exist or are planned (e.g. `src/core`, `src/ui`, `src/audio`, `api/`, `db/`).
- Installed plugins (`~/.claude/settings.json` → `enabledPlugins`) and their agents — reuse them;
  a project agent must add a domain the generic ones lack.
- Existing `CLAUDE.md`, `AGENTS.md`, `.claude/`, `docs/pitfalls.md`, `docs/BACKLOG.md`.

## 2. Decide (put in the approval round, recommended option first)

| Decision | Default |
|---|---|
| Project agents | ≤ 2, read-only reviewers for the domain's highest-risk correctness (e.g. music theory, accounting rules, medical units) and for acceptance tracking. No project "implementer". |
| Agent models | by difficulty: hard domain reasoning → strongest model; command-running/table work → cheaper model |
| Project skills | ≤ 2 narrow procedures the project repeats (run-and-look, update acceptance matrix, regenerate artifacts) |
| Path rules | one per code layer with real constraints; each ≤ 10 lines; `paths:` must match files that exist |
| Deploy/publish | ask every time (`permissions.ask`), or block and route through CI — developer's choice |

## 3. Create (Edit/Write only; show merge if a file exists)

1. `AGENTS.md` (template headings): what this is, map, confirmed commands, ≤ 7 hard rules each with
   "because …" and "(… enforces it)" when a machine enforces it, a "When you touch X, read Y" table.
2. `CLAUDE.md`: `@AGENTS.md` + ≤ 3 Claude-only lines (point to `docs/claude-architecture.md`).
3. `.claude/devkit.json`: `parts.<prefix>.checks` (typecheck/lint/test + the config checker),
   `run`, `protectedPaths` (generated files, the signed-off spec, lockfiles), `blockedCommands`,
   `paidCommands`, `reminders` per layer. Load it once with devkit's `findConfig` and require 0 warnings.
4. `.claude/settings.json`: merge `templates/settings.json`; add `ask` for deploy CLIs; enable the plugins in use.
5. `.claude/rules/<layer>.md` with `paths:` frontmatter.
6. `.claude/agents/<name>.md`: `name` = file name, `description` says when to use AND when not,
   `tools` without Edit/Write for reviewers, `model`, a fixed ≤ 300-word output shape, the standard
   constraints (no commit/push/deploy, kill only own PIDs, no secrets). Note in the architecture doc
   that devkit's `guard-bash` enforces read-only only for devkit's own agents.
7. `.claude/skills/<name>/SKILL.md`: `name` = folder name, trigger phrases in `description`.
8. `docs/claude-architecture.md`: layer diagram, role table (who · read/write · model · when),
   rule → reviewer table, guards table (what is machine-enforced and how), per-milestone flow with
   agent budgets, evidence rule, maintenance rule.
9. `docs/acceptance/matrix.md` when the requirements have acceptance IDs: one row per ID with milestone,
   how it is checked, honest status (`pass` only with re-runnable evidence).
10. `docs/pitfalls.md`, `docs/BACKLOG.md` from templates if missing.
11. `scripts/check-claude-config.mjs` (+ `npm run check:claude` or equivalent): JSON parses, agent/skill
    frontmatter valid, every rule `paths:` and devkit `reminders[].path`/`protectedPaths` matches a real file.

## 4. Prove (evidence rules apply)

- Run the config checker → 0 errors; break one rule path → see it fail → restore.
- Try one Edit on a `protectedPaths` file → see `guard-write` block it.
- Run the project checks from `devkit.json`.
- `permissions.ask` rules cannot be proven without prompting the developer → label them "inferred, not run".

## 5. Report

Files created/merged, decisions applied, proof outputs, and what the developer should do next
(restart the session or `/reload-plugins` so the session-status hook reads the new devkit.json).
