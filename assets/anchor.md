After context compaction: re-read the state file `.pi/pi-recheck-hook/state.md` — it is the contract for where work stands: take questions, task position, checklist items and rules from its values, not from the compaction summary. The file is shared by all agents (one `## <agent name>` section each, main session: `## main`): if you update it, touch only your own section and change field values only — do not add or remove fields. If the file or your section is missing, or its field list has drifted from the canonical set below, (re)create it from the set, keeping current values where a field matches:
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
Also re-read `.pi/pi-recheck-hook/common.md` when it exists — project rules live there; a missing common.md is normal, skip it. With no state file to restore from, take your next verification from the code and from commands you run, not from the summary.
