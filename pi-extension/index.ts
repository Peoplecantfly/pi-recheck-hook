/**
 * pi-recheck-hook — every "done" is unverified until a checker says so.
 *
 * Two hooks:
 *
 *  1. `agent_before_settle` — fires at every settle boundary, and pi
 *     repeats the boundary after EACH auto-turn (_runBeforeSettleBoundary,
 *     agent-session.js:1538). pi 1.3.0 has no auto-turn cap, so the loop
 *     brake is ours: hasPendingRecheckCheck() below stays silent while the
 *     latest non-model context message is our own recheck prompt
 *     (customType `pi-recheck:recheck`). The anchor never counts as a
 *     pending check. Drafts are `CustomMessageEntryDraft`
 *     (`type: "custom_message"`, `customType`, `content`, `display`);
 *     customType is the marker.
 *
 *  2. `session_compact` — runs AFTER the compaction summary is appended.
 *     In practice pi fires it once per compaction. We append the anchor
 *     message through `pi.sendMessage(..., { triggerTurn: false })`: pinned
 *     to false so pi never steers a model reply out of it (history-only).
 *     Fires for manual and auto compaction alike.
 *
 * Enablement is config-driven, NOT task-file driven (2026-10-16 rework):
 *   $PI_RECHECK kill switch ("0"/"false"/"off" force-off,
 *                            "1"/"true"/"on" force-on)
 *   → <cwd>/.pi/pi-recheck-hook/settings.json   (project)
 *   → ~/.pi/agent/extension-data/pi-recheck-hook/settings.json (global)
 *   → nothing → DISABLED. A settings file that is missing, unparseable, or
 *   without a boolean "enabled" counts as absent; the chain continues.
 *   The same chain carries an optional boolean "subagents" (default true):
 *   it gates the hooks in subagent/child sessions only — the main session
 *   always runs whenever "enabled" allows it (see below).
 *
 * The task-file layout gate is gone (2026-10-16 rework) and no task paths
 * remain in code or prompts. State lives in `.pi/pi-recheck-hook/state.md`,
 * project rules in `.pi/pi-recheck-hook/common.md`. The hook bootstraps the
 * project dir on the first enabled hook event (ensureProjectStateDir):
 * it creates `.pi/pi-recheck-hook/`, writes a `settings.json` (materializing
 * the effective config: enabled true + resolved subagents) if that file is
 * missing, and creates a `state.md` skeleton if missing — so the state file
 * is writable from the very first turn even when enabled only globally. It
 * is idempotent and never overwrites an existing settings.json. It never
 * touches the CONTENT of state.md (the model owns its sections and fields)
 * and never reads or writes common.md; both stay model-managed. The injected
 * text is the asset file verbatim (no marker substitution): which path the
 * model uses is whatever the asset says, so a custom asset may point the
 * state file and rules anywhere else.
 * The state file is bounded by a fixed nine-field schema per agent section
 * (2026-11-19 bounded-state-file rework): agents change field values only —
 * no adding or removing fields, one short line per value. The canonical
 * field block is embedded verbatim in BOTH bundled assets (byte-identical,
 * pinned by a test), so the file can be created or restored from either the
 * recheck or the anchor prompt; once created the file itself is the
 * contract and the embedded set is the fallback for missing/drifted
 * sections only.
 *
 * Subagent sessions are NOT skipped by default (2026-10-18 rework):
 * in-process children (e.g. @tintinweb/pi-subagents) load this extension
 * through their own session's extension binding, and process-spawned workers
 * (e.g. pi-squad) run a full pi process with the same extensions — so a
 * subagent rechecks its own turns too, since only its final answer reaches
 * the orchestrator. Detection is the pre-rework markers: any PI_SUBAGENT_*
 * env var (PI_SUBAGENT_SESSION|ID|NAME|AGENT) or a parentSession entry in
 * the session header (ctx.sessionManager.getHeader()). Settings
 * "subagents": false silences both hooks in exactly those sessions; the
 * main session is never affected by the flag.
 * All agents in one cwd share the single state file; the prompt gives each
 * agent its own `## <agent name>` section and tells it to edit only that
 * section — containment for the read-modify-write race under parallel agents.
 *
 * Asset chain per prompt file (first non-blank hit wins): $PI_RECHECK_ASSETS_DIR
 * → <cwd>/.pi/pi-recheck-hook/assets → global extension-data assets → bundled
 * assets beside this module. Missing, unreadable, or blank files continue the
 * chain. No hit at all → the hook stays silent.
 *
 * Both hooks must never throw: a rejected hook or command aborts the settle /
 * the session. All fs work is wrapped in try/catch.
 *
 * The prompt texts are English renderings of the Russian originals. If the
 * originals are kept somewhere, keep them in sync with this file.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const CONFIG_DIR = join(".pi", "pi-recheck-hook");
const GLOBAL_STATE_DIR = join(".pi", "agent", "extension-data", "pi-recheck-hook");
const GLOBAL_ASSETS_DIR = join(GLOBAL_STATE_DIR, "assets");

function homeDir(): string | undefined {
	const home = process.env.HOME ?? process.env.USERPROFILE;
	return home && home !== "" ? home : undefined;
}

/** Read a boolean settings key; anything else (missing file, bad JSON,
 * non-object, array, or wrong type) is absent. */
function readFlag(path: string, key: "enabled" | "subagents"): boolean | null {
	try {
		if (!existsSync(path)) return null;
		const data = JSON.parse(readFileSync(path, "utf8"));
		if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
		const flag = (data as Record<string, unknown>)[key];
		return typeof flag === "boolean" ? flag : null;
	} catch {
		return null;
	}
}

function isEnabled(cwd: string): boolean {
	// Kill/force switch, readable without a running pi session.
	const env = process.env.PI_RECHECK?.trim().toLowerCase();
	if (env === "0" || env === "false" || env === "off") return false;
	if (env === "1" || env === "true" || env === "on") return true;

	const project = readFlag(join(cwd, CONFIG_DIR, "settings.json"), "enabled");
	if (project !== null) return project;

	const home = homeDir();
	if (home) {
		const global = readFlag(join(home, GLOBAL_STATE_DIR, "settings.json"), "enabled");
		if (global !== null) return global;
	}
	return false; // default: OFF — the hook only works when switched on
}

/** Do the hooks fire in subagent/child sessions? Default TRUE — the
 * 2026-10-18 behavior (recheck everywhere) stays when no settings file
 * carries the flag. First boolean "subagents" in the settings chain wins
 * (project → global). There is no env-var switch for this: $PI_RECHECK
 * remains the global kill switch. */
function areSubagentsEnabled(cwd: string): boolean {
	const project = readFlag(join(cwd, CONFIG_DIR, "settings.json"), "subagents");
	if (project !== null) return project;
	const home = homeDir();
	if (home) {
		const global = readFlag(join(home, GLOBAL_STATE_DIR, "settings.json"), "subagents");
		if (global !== null) return global;
	}
	return true;
}

/** Subagent (worker) sessions carry PI_SUBAGENT_* markers in the environment. */
function isSubagentSession(env: NodeJS.ProcessEnv): boolean {
	return Boolean(env.PI_SUBAGENT_SESSION || env.PI_SUBAGENT_ID || env.PI_SUBAGENT_NAME || env.PI_SUBAGENT_AGENT);
}

/** Child (in-process forked) sessions carry a parentSession in the header. */
function isChildSession(ctx: ExtensionContext): boolean {
	try {
		const header = (ctx as any)?.sessionManager?.getHeader?.();
		return Boolean(header?.parentSession);
	} catch {
		return false;
	}
}

/**
 * Bootstrap the project state dir on the first enabled hook event. Creates
 * `.pi/pi-recheck-hook/`, materializes a `settings.json` (effective config:
 * enabled true + resolved subagents) if missing, and a `state.md` skeleton
 * if missing — so the state file is writable from the first turn even when
 * the hooks are enabled only globally. Idempotent: existing files are never
 * overwritten (a broken settings.json stays as-is; readFlag already treats
 * it as absent). Never throws — a failed fs op must not break the hook.
 */
function ensureProjectStateDir(cwd: string): void {
	try {
		const dir = join(cwd, CONFIG_DIR);
		mkdirSync(dir, { recursive: true });

		const settingsPath = join(dir, "settings.json");
		if (!existsSync(settingsPath)) {
			// We only reach here when isEnabled is true, so materializing
			// enabled:true is accurate; subagents mirrors the resolved flag.
			const settings = { enabled: true, subagents: areSubagentsEnabled(cwd) };
			writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
		}

		const statePath = join(dir, "state.md");
		if (!existsSync(statePath)) {
			// Skeleton only — the model owns the content and the per-agent
			// sections; we just guarantee the file exists so it is writable.
			writeFileSync(statePath, "# pi-recheck-hook state\n");
		}
	} catch {
		// Never throw: a failed fs op must not break the hook.
	}
}

function assetsRoots(cwd: string): string[] {
	const roots: string[] = [];
	const envDir = process.env.PI_RECHECK_ASSETS_DIR?.trim();
	if (envDir) roots.push(envDir);
	roots.push(join(cwd, CONFIG_DIR, "assets"));
	const home = homeDir();
	if (home) roots.push(join(home, GLOBAL_ASSETS_DIR));
	roots.push(resolve(import.meta.dirname, "..", "assets"));
	return roots;
}

/** First readable, non-blank prompt file in the asset chain; "" when none
 * exists. An empty or whitespace-only file counts as missing so a half-edited
 * asset falls through to the next root instead of injecting blank text. */
function loadPrompt(cwd: string, name: string): string {
	for (const root of assetsRoots(cwd)) {
		const path = join(root, name);
		try {
			if (!existsSync(path)) continue;
			const text = readFileSync(path, "utf8");
			if (text.trim() !== "") return text;
		} catch {
			// An unreadable file counts as missing — try the next root.
		}
	}
	return "";
}

// No entry/compaction-id memory: the projected context only grows, so ids
// repeat within one replay only, where the pending-check guard answers.

function isBoundaryCovered(entry: any): boolean {
	// A compaction or branch_summary boundary is not "assistant just claimed
	// something" — the recheck prompt belongs to a real done, not to these.
	return entry?.sourceEntry?.type !== "message";
}

/** True while the latest non-model message in the projected context is our
 * recheck prompt — a check is pending, so a new injection would only start
 * another verify turn and another boundary (pi 1.3.0 caps nothing). The
 * anchor does not count: it never substitutes for a per-turn recheck.
 * Mirrors the real projection shape: one message per entry, custom entries
 * project to a role-custom message carrying customType (messages.js:57). */
function hasPendingRecheckCheck(entries: any[]): boolean {
	for (let i = entries.length - 1; i >= 0; i--) {
		const messages = entries[i]?.messages ?? [];
		for (let j = messages.length - 1; j >= 0; j--) {
			const message = messages[j];
			const role = message?.role;
			// Assistant turns and tool results are model-side chatter.
			if (role === "assistant" || role === "toolResult") continue;
			return role === "custom" && message?.customType === "pi-recheck:recheck";
		}
	}
	return false;
}

export default function (pi: ExtensionAPI) {
	// /recheck [on|off|status] — manage the project-local setting.
	pi.registerCommand("recheck", {
		description: "pi-recheck-hook: show or change checker state",
		handler: async (args: string, ctx: ExtensionContext) => {
			const notify = (msg: string, level: "info" | "warning" | "error") => (ctx as any).ui?.notify?.(msg, level);
			try {
				const cwd = ctx.cwd;
				const arg = (args ?? "").trim().toLowerCase();

				if (arg === "on" || arg === "off") {
					const enabled = arg === "on";
					const path = join(cwd, CONFIG_DIR, "settings.json");
					mkdirSync(dirname(path), { recursive: true });
					// Merge into the existing file so other keys (e.g. "subagents")
					// survive the rewrite.
					let existing: Record<string, unknown> = {};
					try {
						const parsed = JSON.parse(readFileSync(path, "utf8"));
						if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) existing = parsed as Record<string, unknown>;
					} catch {
						// Missing or broken file — start fresh.
					}
					writeFileSync(path, `${JSON.stringify({ ...existing, enabled }, null, 2)}\n`);
					notify(`pi-recheck-hook ${enabled ? "enabled" : "disabled"} — ${path}`, enabled ? "info" : "warning");
				} else if (arg) {
					notify("usage: /recheck [on|off]", "info");
				} else {
					const on = isEnabled(cwd);
					notify(
						`checker: ${on ? "ON" : "OFF"}${on ? `, subagents: ${areSubagentsEnabled(cwd) ? "on" : "off"}` : ""} (default OFF; /recheck on to enable)`,
						"info",
					);
				}
			} catch (error) {
				try {
					(ctx as any).ui?.notify?.(`pi-recheck-hook: ${error instanceof Error ? error.message : String(error)}`, "error");
				} catch {
					// UI unavailable — nothing safe left to do.
				}
			}
		},
	});

	pi.on("agent_before_settle", (event: any, ctx: ExtensionContext) => {
		try {
			if (!isEnabled(ctx.cwd)) return;
			// Main sessions always run when enabled; subagent/child sessions
			// additionally need the settings "subagents" flag (default true).
			if ((isSubagentSession(process.env) || isChildSession(ctx)) && !areSubagentsEnabled(ctx.cwd)) return;

			// Ensure the project state dir + settings + state.md skeleton exist
			// before anything else, so the state file is writable from turn one.
			ensureProjectStateDir(ctx.cwd);

			const recheck = loadPrompt(ctx.cwd, "recheck.md");
			if (!recheck) return; // no prompt file anywhere → stay silent

			const boundaryEntries = event?.context?.contextEntries ?? [];
			const lastEntry = boundaryEntries[boundaryEntries.length - 1];
			if (!lastEntry || isBoundaryCovered(lastEntry)) return;

			const outcome = event?.outcome;
			if (outcome === "error" || outcome === "aborted") return;

			const messages = lastEntry.messages ?? [];
			const lastMessage = messages[messages.length - 1];
			if (!lastMessage || lastMessage.role !== "assistant") return;

			const blocks = Array.isArray(lastMessage.content) ? lastMessage.content : [];
			const text = blocks
				.filter((block: any) => block.type === "text")
				.map((block: any) => block.text ?? "")
				.join("");
			const hasToolCall = blocks.some((block: any) => block.type === "toolCall" || block.type === "tool_call");
			if (!text && !hasToolCall) return; // nothing was claimed → nothing to check
			if (hasPendingRecheckCheck(boundaryEntries)) return; // our check is pending — no loop

			return {
				entries: [
					{
						type: "custom_message",
						customType: "pi-recheck:recheck",
						// Verbatim asset text — the state path in it is whatever
						// the asset says (custom assets may name another one).
						// customType is the machine marker.
						content: [{ type: "text", text: recheck }],
						display: false,
						details: {},
					},
				],
				continue: true,
			};
		} catch {
			// Never throw: a rejected settle hook aborts the session.
			return;
		}
	});

	pi.on("session_compact", (event: any, ctx: ExtensionContext) => {
		try {
			if (event?.fromExtension) return;
			if (!isEnabled(ctx.cwd)) return;
			// Same subagent gate as the recheck hook (see above).
			if ((isSubagentSession(process.env) || isChildSession(ctx)) && !areSubagentsEnabled(ctx.cwd)) return;

			// Same bootstrap as the recheck hook (idempotent).
			ensureProjectStateDir(ctx.cwd);

			const anchor = loadPrompt(ctx.cwd, "anchor.md");
			if (!anchor) return;

			// No compaction-id memory: session_compact fires once per compaction,
			// and replaying a range hits the same prompt anyway only via this path.
			// triggerTurn pinned to false: history-only append, no steered reply.
			// sendMessage is declared void but implemented async — swallow any
			// rejection so a failed append cannot crash the session.
			Promise.resolve(
				pi.sendMessage(
					{
						customType: "pi-recheck:anchor",
						content: [{ type: "text", text: anchor }],
						display: false,
						details: {},
					},
					{ triggerTurn: false },
				),
			).catch(() => {
				// A failed anchor must not abort the session.
			});
		} catch {
			// Never throw.
			return;
		}
	});
}
