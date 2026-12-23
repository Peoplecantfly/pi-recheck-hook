End-of-turn recheck. Review your last answer within five actions:
1. Every claim about code has a path:line link and you opened that place in this turn.
2. Every "no", "not called", "no tests" is backed by a search command; the command and its output are in the answer.
3. Numbers, hashes and test counts are copied from command output, not written from memory.
4. If you worked on a task, update the state file `.pi/pi-recheck-hook/state.md` (create it on first write). It is shared by all agents in this project: re-read it before writing, then update only your own section — one `## <agent name>` section per agent (main session: `## main`) — never rewrite other sections or the whole file. Each section carries the fixed field set below: change field values only — do not add or remove fields, and keep every value to one short line. If the file or your section is missing, or its field list has drifted from that set, (re)create it from the set, keeping current values where a field matches:
```
Task: not started
Currently doing: —
Last closed item: —
Done (path, how verified): —
Remaining in task: —
Waiting on human: —
Time (spent by previous runs, h): 0
Current run started (date): —
Updated (date '+%F %T'): —
```
Set `Updated` to the current date and time on every update.
Then bring the task list you are working from — the `todo` tasks or the current openspec change's `tasks.md` — in line: mark an item as completed there only if you actually completed it this run and verified it by your own commands or file reads (not by assumption); never mark done anything you did not do.
Found a discrepancy: fix the answer and say what you fixed. Ran out of the five actions: answer "Rechecked partially" and what you did not verify.
Everything matches: answer with the single line "Rechecked" and do nothing else.
