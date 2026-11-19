# Design

## Context

`assets/recheck.md` item 4 currently tells agents to update `.pi/pi-recheck-hook/state.md`
free-form, with per-agent `## <name>` sections (added in `94f8c7e` to contain the
read-modify-write race). `assets/anchor.md` tells agents to re-read the file after
compaction. Nothing constrains the file's shape, so it grows unbounded over long work.
The extension injects assets verbatim (tests pin byte-identity), resolves them per file
through the chain `$PI_RECHECK_ASSETS_DIR` → project → global → bundled, and never
touches the state file itself. The model cannot resolve the bundled asset directory
(module-relative) from inside a prompt.

## Goals / Non-Goals

**Goals:**
- Bound the state file: fixed field set per agent section, values-only edits.
- Make the local file self-describing once created — it carries its own rules; the
  embedded set is used for creation, restore, and drift detection only.
- Keep the canonical set available in both contexts where the file is created or
  re-read: end-of-turn recheck and post-compaction anchor.
- Asset-only change: no `pi-extension/index.ts` logic change, verbatim injection kept.

**Non-Goals:**
- No separate template asset file (see Decision 1).
- No migration tooling for other projects' existing files — they self-heal on the next
  agent update via the drift rule.
- No changes to enablement, the subagent gate, the pending-check brake, or the asset
  chain mechanics.
- No code-enforced pruning or validation of the file (prompt-only boundary is a repo
  invariant).

## Decisions

1. **Inline the canonical field set into both prompt assets** (`assets/recheck.md`,
   `assets/anchor.md`) instead of a separate `assets/state.md` template.
   - Alternative A: separate template asset that the extension appends to the injected
     prompt. Rejected: breaks the verbatim-injection invariant (and its tests), needs a
     code + test change, and duplicates injection text every turn for something the
     local file already carries once it exists.
   - Alternative B: prompt tells the model to read the template from a known path.
     Rejected: the bundled path is module-relative and unknowable from a prompt; only
     the project override path would be reachable, and every read spends one of the
     recheck's five actions.
   - User steering: "возможно это все разрешится просто правкой ассетов" — the local
     file, once created, contains the rules itself, so the global set is only needed at
     creation/restore time, which inline text covers.
2. **Local file is the contract when it exists** (self-describing). Agents re-read it,
   edit values in their own section; the embedded set is consulted only when the file
   or a section is missing/drifted. This is the core of the user's request ("если есть
   локальный — он уже содержит правила и можно использовать его").
3. **Keep per-agent sections** (user-confirmed). The fixed field set applies per
   section, so file size scales with agent count × fixed fields, not with session
   length. Preserves the `94f8c7e` race containment.
4. **Field list** — English per repo convention (AGENTS.md: assets are English
   renderings). Nine fields, rendered from the user's Russian example:
   `Task: not started` · `Currently doing: —` · `Last closed item: —` ·
   `Done (path, how verified): —` · `Remaining in task: —` · `Waiting on human: —` ·
   `Time (spent by previous runs, h): 0` · `Current run started (date): —` ·
   `Updated (date '+%F %T'): —` — nine lines, one per field, matching the spec's
   canonical set exactly. The example's "Задание 03" was a concrete task name;
   the generic template names the task in `Task` and keeps time tracking
   task-agnostic (the example's merged time/run-started line is split into two
   fields for unambiguous drift detection).
5. **Drift rule**: a section whose field list deviates from canonical gets its field
   list restored (values kept where a field matches); extra free-form content in the
   section is dropped on that restore. No whole-file rewrite by any agent.
6. **Boundedness is a value rule, not a file rule**: each value is one short line;
   history/logs/detail belong in the answer, the task, or git — not the file.

## Risks / Trade-offs

- [Field set duplicated across two assets; editing one and forgetting the other] →
  test asserts both bundled assets carry an identical canonical field block.
- [Model still stuffs a long value into a field] → prompt rule only (same trust model
  as every other state-file behavior); the recheck's verification culture applies.
- [Existing bloated files (incl. this repo's) do not shrink automatically] → drift
  restore self-heals a section on its next update; this repo's file is migrated
  manually as the live example.
- [Concurrent writes by parallel agents] → pre-existing prompt-only containment; fixed
  fields make a lost write less harmful (bounded values, per-section last-writer-wins).
- [Override projects must maintain two asset files] → acceptable; the chain already
  works per file and most projects will not override.

## Migration Plan

1. Rewrite `assets/recheck.md` item 4 (create/restore + values-only + field block).
2. Rewrite `assets/anchor.md` (re-read file; restore from embedded set if missing/drifted).
3. Add test assertions: both assets name the state path, carry an identical canonical
   field block, and the values-only rule; verbatim comparisons keep passing (they read
   the assets from disk).
4. Sync `README.md`, `AGENTS.md`, and the `pi-extension/index.ts` header comment.
5. Migrate this repo's `.pi/pi-recheck-hook/state.md` to the new layout by hand.

Rollback: `git revert` of the asset/docs/test commit — the old free-form behavior
resumes immediately (prompts are re-read every event); no data migration to undo, old
files are plain markdown.
