---
name: giao
description: Autonomous mode — takes one task from the developer and drives it to a verified result on its own - size it, analyse, ask ONE batch of approval questions, build, check, fix (bounded rounds), run every acceptance criterion, report; calls subagents only where they raise accuracy and stays inside a quota budget. Use for any Medium or Large task (new feature, multi-file fix, refactor, "làm giúp…", "giao việc", "làm cho xong", "tự làm đến khi chạy đúng"), or when the developer types /devkit:giao. Do NOT use for a Small change (one-sentence diff) — just do it — or for pure questions.
argument-hint: "<task, in your own words>"
---

# Autonomous task loop

Task: `$ARGUMENTS` (empty → take it from the conversation; ask only if there is nothing to go on).
This session: `${CLAUDE_SESSION_ID}`.

You (the main conversation) own the loop: only you can ask the developer and only you can start
subagents. Subagents start with empty context — every delegation prompt states
**Context · Task · Constraints · Expected output · Do not** plus the standard constraints from the
orchestration rules, and asks for a reply of **at most ~300 words** in the shape given below.

## 0. Size and budget

| Size | Agents (max, whole task) | Fix rounds | Analyst |
|---|---|---|---|
| Small | 0 — do it directly, no state file, stop here | — | — |
| Medium | 2 | 2 | none — you read the code yourself |
| Large | 6 (+1 researcher only if the developer says yes in step 7) | 3 | 1; a 2nd, independent one only if the 1st returns ≥ 2 open questions without a safe default |

Cheapest first: run checks yourself before asking `devkit:verifier`; use `Explore` (or a direct
Grep) instead of reading many files into this context; `devkit:critic` / `devkit:security-reviewer`
only when the change touches a risk area (auth/sessions/permissions, data model or migrations,
money/quantities, deleting or overwriting user data, concurrency, a public API). Never exceed the
budget silently — if it is not enough, ask the developer (step 2 rules) before spending more.

## 1. State file (Medium and Large)

Slug: lowercase, hyphenated, ≤ 5 words. Write `docs/tasks/<slug>/STATE.json` with Write, and
update it with Edit at **every** step change. A Stop hook reads it: while `status` is active and
this session owns it, you will be sent back to work — that is intended.

```json
{
  "task": "<one line>", "session": "${CLAUDE_SESSION_ID}", "size": "medium|large",
  "status": "analyzing", "round": 0, "maxRounds": 2,
  "budget": { "agents": 2, "used": 0 },
  "criteria": [ { "id": "AC1", "text": "<behaviour>", "check": "<command or user action>", "status": "pending" } ],
  "next": "<the very next concrete step>",
  "updatedAt": "<ISO time>"
}
```

`status`: `analyzing` → `building` → `verifying` → `fixing` → `accepting` → `done`. Stop-allowed
states: `waiting-user`, `blocked`, `cancelled`, `done`. Criterion `status`: `pending|pass|fail|manual`.
Suggest adding `docs/tasks/*/STATE.json` to `.gitignore` once per project.

## 2. Analyse, then ONE approval round

- Read `.claude/devkit.json` (checks), `docs/pitfalls.md`, `docs/BACKLOG.md` if present, and only
  the code the task touches.
- Large: start `devkit:analyst` (reply shape: goal · out of scope · files touched · reuse · risks ·
  undo path · acceptance criteria · open questions with defaults). Write `docs/tasks/<slug>/SPEC.md`
  in the `/devkit:spec` format.
- Ask the developer **once**, with AskUserQuestion: at most 4 questions in one call — scope or
  approach choices, each with a recommended option first and, where useful, a `preview` of the
  plan/criteria. Do not ask what the code can answer. Put the acceptance criteria in the question
  text or preview so approving the plan approves them.
- If the developer's answer changes the scope a lot, one more round is allowed; never more than 2.

After approval there are **no further stops** except:
1. the fix-round cap is reached with criteria still failing → status `blocked`, report, ask;
2. a command in `paidCommands`, anything billing a paid API in bulk, or anything hard to undo
   (deploy, data deletion, migration on a shared DB, push) → ask first;
3. the work reveals the approved plan is wrong → ask, with a recommendation.
When you must ask in plain text instead of AskUserQuestion, set status `waiting-user` first.

## 2b. UI work (when designkit is installed)

Applies when the task will create or change user-interface files (HTML/CSS/JSX/TSX/Vue/Svelte,
templates, styles, or `.js/.ts` carrying markup/CSS) **and** `designkit:*` skills are listed in
this session — whether or not the developer's wording mentioned the UI. Without designkit, skip
this section; devkit works the same as before.

- Load `designkit:design` once with the Skill tool (it gives the kit path `<kit>` and the floor);
  use `designkit:motion` instead only for animation-only work. Do not load it for a non-UI task.
- Before step 2's question: for an existing screen, run its "shot before" (`shot.mjs` →
  `.designkit/before/`) and `designlint`. For each aesthetic decision, prepare 2–3 real options
  scored per `<kit>/references/chon-phuong-an.md`.
- **Merge** those design decisions into the single approval round of step 2 (still ≤ 4 questions:
  scope/approach first, then the most important design choice(s), each with a `preview`). Never a
  second, separate design approval — unless the developer asked for one. The designkit edit gate
  opens once any approval question is answered, so the design question must be in that round.
- Add to `criteria` automatically: `UI1` — `designlint` on the changed UI files reports 0 FAIL
  (WARN fixed or `designkit-ignore` with a real reason); `UI2` — `shot.mjs` at 1440/768/390 shows
  no horizontal overflow, no console error, no broken image, for every state the screen has
  (populated, loading, empty, error). If no browser is available, `UI2` becomes `manual` and say so.
- Verify (step 4): run `designlint` and `shot.mjs` yourself and look at the screenshots. Add the
  `designkit:design-reviewer` agent only for Large UI work or screens touching money, approval or
  deletion — it counts toward the agent budget and replaces, not adds to, a generic critic for the
  UI part.
- Delegating UI edits to `devkit:implementer`: put the approved design choice, the DESIGN.md path
  and the UI criteria in its prompt — it cannot ask the developer.

## 3. Build

Status `building`. Medium: do it yourself (an implementer agent costs more than the edit).
Large: `devkit:implementer` with the SPEC path, or yourself when the change is ≤ ~3 files. One
code-writing agent at a time unless files are disjoint. Branch per task; never commit unless asked.

## 4. Verify

Status `verifying`. Run the project checks yourself and quote the output. Then, within budget:
- `devkit:verifier` — runs every acceptance criterion, negative and edge cases (reply: per
  criterion pass/fail + the command and its output tail);
- risk area touched → `devkit:critic` (FIND) and/or `devkit:security-reviewer`, **in parallel**
  with the verifier, in one message.
Each `block` finding goes to a fresh `devkit:critic` in REFUTE mode (cheap: one finding, one check)
before you act on it. `should`/`consider` → `docs/BACKLOG.md`, not a new round.

## 5. Fix loop

Status `fixing`, `round` += 1. Fix only confirmed blockers and failing criteria. Re-run only the
checks affected, then the full checks once at the end. Loop 4 → 5 until all criteria `pass` or
`round` reaches `maxRounds`. Same failure twice with no new information → stop guessing: write
down the hypothesis, run one discriminating experiment, or mark `blocked` and ask.

## 6. Accept

Status `accepting`. Run every criterion's `check` once more on the final state; quote outputs;
set each criterion's status. Criteria that need a human eye stay `manual` and are listed for the
developer. All automatic criteria `pass` → status `done`.

## 7. Offer ideas (Large only, optional)

Ask one AskUserQuestion: "Xem 2–3 ý tưởng mở rộng dựa trên thị trường hiện tại?" — options
"Không" (first, recommended when the budget is spent) / "Có". Only on "Có" run `/devkit:y-tuong`
for this task's topic. Never research without that yes.

## 8. Report

Outcome first, in the developer's language: what was built, each criterion with its evidence,
manual checks left, agents used vs budget, open items moved to `docs/BACKLOG.md`, and a proposed
commit message. Offer `/devkit:log-pitfall` if something cost real time. Delete nothing; leave
the STATE file at `done` (or `blocked`).
