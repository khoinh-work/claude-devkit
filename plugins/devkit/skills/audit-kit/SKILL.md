---
name: audit-kit
description: Health check of the agent setup itself — counts how often each agent, skill and workflow was actually used (from local transcripts), flags instruction files that grew too long, permission allow-lists holding one-off commands or secrets, and runs a self-test of the devkit guard hooks. Use monthly, after changing models, or when the developer asks "what are we not using", "clean up the setup", "audit the kit".
disable-model-invocation: true
argument-hint: "[--days N] (default 21)"
---

# Audit the agent setup

Run the audit script (read-only; it never edits anything):

```
node "${CLAUDE_SKILL_DIR}/scripts/audit.mjs" --project "<absolute path of the project root>" $ARGUMENTS
```

It prints four sections. Interpret them for the developer:

1. **Usage** — calls per agent / skill / workflow in the last N days, for this project and for all
   projects on this machine. Anything from devkit or the project's own `.claude/` with **0 calls
   in 3 weeks** is a removal candidate. Do not remove anything yourself; list candidates with
   their counts and ask.
2. **Instruction size** — line counts of `CLAUDE.md`, `AGENTS.md`, `.claude/rules/*.md`,
   `~/.claude/CLAUDE.md`. Over ~150 lines: suggest what to move into a path-scoped rule or a skill,
   or delete (test each line with "would removing this make Claude do something wrong?").
3. **Permissions** — allow-list entries in `.claude/settings.json`, `.claude/settings.local.json`
   and `~/.claude/settings.json` that look one-off (very long, absolute temp paths) or contain
   something secret-shaped. The script masks secret values; never print them. Recommend removing
   or generalising them, and that any exposed secret be rotated.
4. **Hook self-test** — feeds known-bad and known-good inputs to the devkit guard hooks and
   reports any that did not behave. A BROKEN hook is the first thing to fix.

End with a short list: remove / shorten / fix, each item one line, most important first.
