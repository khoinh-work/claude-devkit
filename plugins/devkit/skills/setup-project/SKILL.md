---
name: setup-project
description: Sets up devkit in the current project — detects the stack, PROPOSES .claude/devkit.json (check commands, protected paths, paid commands) without running anything, waits for the developer to confirm each command, then creates the missing project files (AGENTS.md skeleton, CLAUDE.md importing it, docs/pitfalls.md, docs/BACKLOG.md, settings deny rules). Never overwrites existing files.
disable-model-invocation: true
argument-hint: "[path to project root, default: current directory]"
---

# Set up devkit in this project

Target root: `$ARGUMENTS` if given, otherwise the git root of the current directory (fall back to
the current directory). Templates live in `${CLAUDE_PLUGIN_ROOT}/templates/`.

## Rules for this skill

- **Do not run any project command in steps 1–3.** Scripts may call paid APIs or load a real
  `.env` that points at production.
- **Never overwrite an existing file.** If a file exists, show what you would add and ask.
- **Do not write a long AGENTS.md.** Generated instruction files make agents worse and more
  expensive; the developer fills it in over time. Headings plus confirmed commands only.

## 1. Detect

List stack markers at the root and two levels down (skip `node_modules`, `.git`, `dist`,
`build`, `.venv`, `vendor`): `package.json`, `pnpm-workspace.yaml`, `pyproject.toml`,
`requirements*.txt`, `go.mod`, `Cargo.toml`, `pom.xml`, `build.gradle*`, `*.csproj`/`*.sln`,
`composer.json`, `Gemfile`, `Makefile`, `docker-compose*.yml`. Each directory with a marker is a
**part**; its path relative to the root (with trailing `/`, or `""` for the root) is the part key.

For each part, read (do not run) the scripts it declares and pick candidates for `test`,
`typecheck`, `lint`. Mark a script as **suspicious** if its name or body mentions any of:
`prompt`, `eval`, `llm`, `openai`, `anthropic`, `deploy`, `release`, `publish`, `migrate`, `seed`,
`prod`, `dotenv`, `.env`, `docker compose up`. Suspicious scripts are never proposed as checks;
propose the ones that cost money as `paidCommands`.

## 2. Propose

Show one table:

| Part | Check | Command | Why chosen | Suspicious? |

plus proposed `protectedPaths` (e.g. applied migrations, generated code you found),
`paidCommands`, and `run` (dev server command + the environment variables it needs).

## 3. Confirm

Ask the developer (AskUserQuestion, up to 4 questions per round) to confirm or edit each check
command. Unconfirmed commands are left out. Then ask once whether to run each confirmed check one
time now to prove it works — only with configuration passed as process environment variables,
never with the real `.env`.

## 4. Create what is missing

| File | From template | If it exists |
|---|---|---|
| `.claude/devkit.json` | built from the confirmed answers | show the merge, ask |
| `AGENTS.md` | `templates/AGENTS.md` with confirmed commands filled in | leave it; offer the headings that are missing |
| `CLAUDE.md` | `templates/CLAUDE.md` (imports `@AGENTS.md`) | leave it; if it does not mention AGENTS.md, suggest adding `@AGENTS.md` |
| `docs/pitfalls.md` | `templates/pitfalls.md` | leave it |
| `docs/BACKLOG.md` | `templates/BACKLOG.md` | leave it |
| `.claude/settings.json` | merge `templates/settings.json` (deny secret reads, ask before commit/push) | show the diff, ask |

Writing under `.claude/` asks for permission every time — that is expected; tell the developer.

## 5. Report

Files created, files left untouched, commands confirmed / skipped, and the one-line next step:
"start a new session (or `/reload-plugins`) so the session-status hook picks up devkit.json".
