# Tasks

## 1. Prompt assets: canonical field set

- [x] 1.1 Rewrite `assets/recheck.md` item 4: values-only rule ("do not add or remove fields, change values only", one short line per value), per-agent `## <agent name>` sections (main: `## main`), create/restore the file or a drifted section from the embedded canonical field block (9 fields per design.md Decision 4); verify by reading the file — the field block is present and item 4 no longer allows free-form growth
- [x] 1.2 Rewrite `assets/anchor.md`: the existing state file is the contract (re-read it, take status from its values); if the file or a section is missing/drifted, restore it from the embedded canonical field block; verify by reading the file — the embedded block is byte-identical to the one in `assets/recheck.md`
- [x] 1.3 Add tests in `tests/index.test.ts`: extract the canonical field block from both bundled assets and assert they are identical, assert both carry the values-only rule and the fixed state path; verify `node --test tests/index.test.ts` passes

## 2. Docs sync

- [x] 2.1 Update `README.md` Scope/Layout prose: fixed field set, self-describing local file, field block embedded in both prompts, values-only maintenance; verify README describes the same fields as the assets (grep the field names in both)
- [ ] 2.2 Update the state-file bullets in `AGENTS.md` "Non-obvious behavior" and the `pi-extension/index.ts` header comment (comment only, no code); verify `npm test` still passes and no free-form state description remains (grep "free-form" / old wording)

## 3. Migrate this repo's state file

- [x] 3.1 Rewrite `.pi/pi-recheck-hook/state.md` into the new layout — one `## main` section with exactly the canonical fields, carrying the still-open items (e.g. "push to GitHub" under Remaining / Waiting) as one-line values; verify every section contains exactly the canonical field list (visual check against `assets/recheck.md`)

## 4. Final verification

- [x] 4.1 Run `npm test` from the repo root on Node 24 and confirm all tests pass; confirm `package.json` `pi.extensions` still points at `./pi-extension/index.ts` and no code file changed beyond the header comment (git diff)
- [ ] 4.2 Live smoke: end a turn in this repo with the hook enabled and confirm the injected recheck prompt carries the field block and the resulting `state.md` edit changed values only; verify by reading the next recheck prompt and `git diff`-free visual check of `.pi/pi-recheck-hook/state.md`

## Workflow follow-up

- Archive the change (`openspec archive bounded-state-file`) after the project's review requirements are satisfied and the main spec `state-file` is created.
