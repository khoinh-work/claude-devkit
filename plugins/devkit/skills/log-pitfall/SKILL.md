---
name: log-pitfall
description: Records an incident or trap in docs/pitfalls.md (symptom, root cause, rule, where it is enforced) and, when the same pattern has bitten before, proposes escalating it to a path-scoped rule or a hook. Use after a bug that took long to diagnose, a wrong conclusion, a near-miss with data or money, or when the developer says "remember this trap", "log this", "this keeps happening".
argument-hint: "[short description of what went wrong]"
---

# Log a pitfall

What happened: `$ARGUMENTS` (if empty, take it from the conversation; ask only if unclear).

## 1. Check for a repeat

Search `docs/pitfalls.md` for the same symptom or root cause (different wording counts). If found,
this is a repeat: increment its `Seen` count and add today's date instead of adding a new entry.

## 2. Write the entry

Create `docs/pitfalls.md` from `${CLAUDE_PLUGIN_ROOT}/templates/pitfalls.md` if missing. Add the
entry under the matching symptom heading (create one if none fits), newest first:

```
### <one-line symptom as the developer would see it>
- **Seen:** 1 (YYYY-MM-DD)
- **Root cause:** <the actual mechanism, not the first guess>
- **Rule:** <what to do / never do, with the reason>
- **Enforced by:** nothing yet | .claude/rules/<file>.md | hook <name> | deny rule
- **How to detect next time:** <command or check that tells in under 5 minutes>
```

Keep the symptom phrased the way it shows up, so a future search by symptom finds it.

## 3. Escalate when it repeats

| Seen | Propose |
|---|---|
| 1 | Nothing more |
| 2 | A path-scoped rule in `.claude/rules/<topic>.md` with `paths:` frontmatter matching the files involved |
| 3, or the damage is irreversible (data loss, money, production) | A hook or a `deny` rule — add a pattern to `.claude/devkit.json` (`blockedCommands`, `protectedPaths`, `paidCommands`, `reminders`) when one fits; otherwise describe the hook and how to test that it blocks |
| True for every project | Suggest moving the rule into the devkit plugin |

Propose; do not create rules or hooks without the developer's yes. Any new block must be seen
blocking once (try the bad action, confirm it is stopped).
