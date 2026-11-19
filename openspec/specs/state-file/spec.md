# state-file Specification

## Purpose

Defines the shared per-project state file contract: a fixed, bounded field schema
maintained by agents (never by hook code), so long-running work cannot grow the file
unbounded and every agent — including right after compaction — can restore its position
from the file itself.

## Requirements

### Requirement: Fixed field schema
The state file `.pi/pi-recheck-hook/state.md` SHALL consist of a fixed set of fields per agent section, defined by the canonical field set in the prompt assets. Agents SHALL change field values only; adding or removing fields is forbidden. The canonical set SHALL be: Task; Currently doing; Last closed item; Done (path, how verified); Remaining in task; Waiting on human; Time (spent by previous runs, h); Current run started; Updated.

#### Scenario: Normal update
- **WHEN** an agent updates an existing well-formed section
- **THEN** only field values change and the field list is unchanged

#### Scenario: Drift detected
- **WHEN** an agent finds a section whose field list differs from the canonical set
- **THEN** the agent restores the canonical field list for that section, keeping current values where a field matches

### Requirement: Per-agent sections
The state file SHALL contain one `## <agent name>` section per agent working in the project (main session: `## main`), each carrying the full fixed field set. An agent SHALL re-read the file before writing and SHALL edit only its own section, never other sections or the whole file.

#### Scenario: Two agents, one file
- **WHEN** a subagent updates its own `## <name>` section while other sections exist
- **THEN** the other sections are unchanged after the write

#### Scenario: New agent joins
- **WHEN** an agent finds no section for its own name
- **THEN** it appends its own section with the canonical field set at initial values and touches no other section

### Requirement: Creation from the canonical set
When the state file is missing or a section has drifted, the agent SHALL (re)create it from the canonical field set embedded in the prompt assets, with all values at their initial state (Task: not started; others: —; time: 0). The canonical set SHALL be embedded in both the end-of-turn recheck prompt and the post-compaction anchor prompt so the file can be created or restored in either context.

#### Scenario: First write creates the file
- **WHEN** an agent works on a task in a project without a state file
- **THEN** it creates `.pi/pi-recheck-hook/state.md` with its own section and the canonical field set at initial values

#### Scenario: Restore after compaction without the file
- **WHEN** the post-compaction anchor is processed and the state file is missing
- **THEN** the agent recreates the file from the field set embedded in the anchor prompt

### Requirement: Self-describing local file
When the state file exists with the canonical field set, the file itself is the contract: agents SHALL take the current status from the file's values (re-read before writing) rather than from the embedded set or from conversation summaries.

#### Scenario: Post-compaction restore from the file
- **WHEN** compaction happened and the state file exists
- **THEN** the agent takes questions, task position, and rules from the file, not from the compaction summary

### Requirement: Bounded values
Each field value SHALL be kept to a single short line. The state file SHALL NOT accumulate free-form notes, logs, history, or detail that belongs in the task or the answer.

#### Scenario: Long remaining list
- **WHEN** "Remaining in task" would exceed one line
- **THEN** the agent writes only the next one or two steps, not the full list

### Requirement: Prompt-only mechanism
The extension code SHALL NOT read, write, create, or inspect the state file; all state-file rules SHALL live only in the prompt asset text, and the injected prompt SHALL remain the asset file verbatim (no substitution, no appended content).

#### Scenario: Hook touches nothing
- **WHEN** either hook fires
- **THEN** no filesystem operation targets the state file path

#### Scenario: Verbatim injection preserved
- **WHEN** the recheck or anchor prompt is injected
- **THEN** the injected text equals the resolved asset file byte-for-byte

### Requirement: Project override of the field set
The canonical field set SHALL be overridable per project through the existing asset chain (project assets → global assets → bundled), so a project may redefine the fields without touching code.

#### Scenario: Project assets redefine fields
- **WHEN** a project provides its own recheck/anchor assets with a different field set
- **THEN** agents maintain the state file with the project's field set
