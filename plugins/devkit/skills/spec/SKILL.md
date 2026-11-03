---
name: spec
description: Turns a task into an approved spec at docs/tasks/<slug>/SPEC.md — goal, out of scope, touched files, undo path, acceptance criteria checkable by commands, and a ready-to-use /goal line. Use before building a Large change (or a Medium one whose intent or acceptance criteria are unclear), when the developer says "spec this", "plan this feature", "write the requirements", "what exactly should we build", or when the orchestration rules reach the spec step. Stops for the developer's approval; writes no product code.
argument-hint: "<short description of the task>"
---

# Write a spec the developer approves

Task: `$ARGUMENTS` (if empty, ask what to specify).

## 1. Size it

Small (diff describable in one sentence) → say a spec is not needed and stop.
Medium with unclear intent → you write the spec yourself after a short interview.
Large → run one `devkit:analyst`. Only when it returns ≥ 2 open questions without a safe default,
run a second one independently (same task text, it does not see the first) and compare; every
point where they differ becomes an open question. (A second analyst roughly doubles the cost of
this step — spend it only on genuine ambiguity.)

## 2. Interview

Ask only what changes the build (AskUserQuestion, at most 4 questions per round, at most 2
rounds). Offer a recommended default for each. Do not ask what the code can answer — read it.

## 3. Write

Slug: lowercase, hyphenated, ≤ 5 words. Write `docs/tasks/<slug>/SPEC.md` using the analyst
output shape:

```
# <title>
## Goal · ## Out of scope · ## Open questions (with defaults) · ## Existing code to reuse
## Change · ## Undo path · ## Risks · ## Acceptance criteria · ## Final end-to-end check
## Suggested /goal
```

Acceptance criteria must be checkable by a command or a concrete user action. The `/goal` line
must be provable from command output that will appear in the transcript, and must carry a stop
clause so it cannot loop on something unreachable, for example:
`/goal npm test -- auth exits 0, and curl -i localhost:3000/me with an expired token shows 401 — both outputs quoted; or stop after 3 fix rounds and report what blocks it`.
Never a goal like "the feature works well". Criteria that need a human (a click, a visual check)
stay in the spec but not in the `/goal` line — list them as "manual check".

## 4. Stop for approval

Show the spec path, the open questions with defaults, and the `/goal` line. Ask the developer to
approve or change it. **This is the only stop in the task** — after approval, build without
further check-ins unless something irreversible comes up.

After approval, tell the developer the two ways to build:
- in this conversation, following the orchestration rules (paste the `/goal` line first);
- or, only if a `Workflow` tool is available in this session, `/devkit:build-from-spec` with
  `spec: docs/tasks/<slug>/SPEC.md` (asks before it runs). Workflows can be switched off per
  account or plan (`/config` → Dynamic workflows); do not offer the command when they are.
