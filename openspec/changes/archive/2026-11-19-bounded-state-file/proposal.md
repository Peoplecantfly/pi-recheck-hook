# Proposal

## Why

During long-running work the shared state file `.pi/pi-recheck-hook/state.md` grows
unbounded: the recheck prompt says "update the state file" with no schema, so agents
append free-form notes forever. An ever-growing file defeats its purpose — after every
compaction the anchor makes the model re-read it, paying context for stale prose, and
per-agent read-modify-write races get worse as the file grows.

## What Changes

- Redefine the state-file contract: a **fixed set of fields** per agent section
  ("do not add or remove fields, change values only"), which bounds the file size.
  Each value stays one line; long-lived detail belongs in the task/answer, not the file.
- The canonical field set (the "global state.md" rules) lives **inline in the bundled
  prompt assets**: `assets/recheck.md` carries it for creation and per-turn updates,
  `assets/anchor.md` carries it for post-compaction restore. No separate template file,
  no code change — the model cannot resolve the bundled asset path from inside a prompt,
  and injection must stay verbatim asset text.
- The local file is created on first write as a copy of the fixed field set with one
  `## <agent name>` section per agent (main session: `## main`), preserving the
  per-agent section containment from the 2026-10-18 rework. Once created, the file is
  **self-describing**: its own fields are the contract, and the prompts fall back to the
  embedded set only when the file is missing or its field set has drifted.
- Asset-only change: `pi-extension/index.ts` logic is untouched (enablement, subagent
  gate, pending-check brake, asset chain all unchanged); the asset chain
  (project → global → bundled) still allows overriding the field set per project.
- Migrate this repo's own `.pi/pi-recheck-hook/state.md` (local, gitignored) to the new
  layout as the live example.
- Sync `README.md`, `AGENTS.md`, and the `pi-extension/index.ts` header comment with the
  new state-file semantics; add test assertions that both bundled assets carry the fixed
  field set and the values-only rule.

## Capabilities

### New Capabilities
- `state-file`: the shared per-project state file — fixed field schema, per-agent
  sections, creation/restore from the canonical field set embedded in the prompt assets,
  values-only maintenance, bounded size.

### Modified Capabilities
<!-- none: no specs exist yet (first spec-driven change for this repo) -->

## Impact

- `assets/recheck.md`, `assets/anchor.md` — prompt text (rewritten item 4 / restore rule).
- `tests/index.test.ts` — new assertions on the bundled assets; verbatim comparisons
  continue to pass unchanged (they read the assets from disk).
- `README.md`, `AGENTS.md`, `pi-extension/index.ts` (header comment only) — docs sync.
- `.pi/pi-recheck-hook/state.md` (this repo, gitignored) — one-time migration.
- No logic change in `pi-extension/index.ts`, no dependency or build changes, no
  enablement/subagent-gate behavior change.
