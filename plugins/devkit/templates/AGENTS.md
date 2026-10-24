# {{PROJECT_NAME}}

<!-- Written by people, kept short. Each line must pass: "would removing it make an agent do
something wrong?" If not, delete it. Detailed procedures belong in skills or in
.claude/rules/<topic>.md with `paths:` frontmatter. Target: under 100 lines. -->

## What this is

<!-- 2–3 sentences: what the product does, who uses it, what is explicitly NOT a goal. -->

## Map

<!-- One line per top-level directory that matters. -->

## Commands

{{COMMANDS}}

## Hard rules

<!-- At most 7. Each with "because …". Mark rules already enforced: "(hook blocks it)". -->

## When you touch X, read Y

| Situation | Read |
|---|---|
| Odd symptom or error | `docs/pitfalls.md` |
| "Is X done / what is left" | `docs/BACKLOG.md` |
| A task with a spec | `docs/tasks/<slug>/SPEC.md` |
