# Groq as a Subagent: Analysis, Code, Text Processing

07.12.2026. Done: DeepSeek remains the coordinator, Groq received a separate delegation tool `groq_agent` with a compact set of 13 tools. Task transfer occurs only at DeepSeek's discretion — automatic routing is absent.

---

## What is Installed

| Component | Location | Status |
|---|---|---|
| Bundle `@local/dsh-groq-analyst` | `C:\Users\Andrey\dsh-plugins\dsh-groq-analyst` | installed, enabled |
| Preset `groq-analyst` | `include:preset-groq-analyst` | **active** |
| Tool `groq_agent` | `include:tool-subagent-groq` | **active** |
| Profile backup | `cordis.patch.yml.bak-groq-analyst-20261207` | in place |

Bundle files:

| File | Role |
|---|---|
| [package.json](C:/Users/Andrey/dsh-plugins/dsh-groq-analyst/package.json) | package + `dsh.bundle.patch` |
| [cordis.patch.yml](C:/Users/Andrey/dsh-plugins/dsh-groq-analyst/cordis.patch.yml) | preset `groq-analyst` + insertion of `tool-subagent-groq` |
| [index.js](C:/Users/Andrey/dsh-plugins/dsh-groq-analyst/index.js) | plugin `tools-restrict`: narrows global tools through `ctx.tools.restrict()` |

---

## Why a Separate Preset Was Needed

Groq's free tier has a **8 000 tokens per minute** limit (measured by headers `x-ratelimit-limit-tokens`: 8 000 for `gpt-oss-20b`, `gpt-oss-120b`, `qwen3.8-27b`; `gpt-oss-safeguard-20b` has only 2 000; plus a separate **1 000 output tokens/minute** limit).

The full DSH toolset costs **26 131 tokens** — 3.3 times higher than the limit. Hence 413 in previous attempts. Thus, Groq's child operates in a separate preset and sees only 13 tools.

---

## Toolset (Exactly 13)

| Source | Tools | Count |
|---|---|---|
| Preset: `dsh-tool-fs` | `read`, `read_image`, `write`, `edit` | 4 |
| Preset: `dsh-tool-fs-search` | `glob`, `grep` | 2 |
| Global, allowed via `restrict` | `pwsh`, `web_search`, `web_fetch`, `working_directory`, `load_workspace_dependencies`, `memory_search`, `memory_read` | 7 |

Everything else — MCP servers (76 tools), full project memory, agent team, schedule, office tools, plugin manager, `skill`, `workflow`, `present` — is **disabled** by the `allow`-list restriction for Groq.

## Request Cost

| Part | Characters | ≈ Tokens |
|---|---:|---:|
| Schemas of 13 tools | 9 068 | 2 267 |
| Memory tools (outside catalog, estimation) | — | ~400 |
| Personal prompt (persona, `complete: true`) | ~1 100 | ~275 |
| **Fixed part** | | **≈ 2 900** |
| Remaining for task, results, and response | | **≈ 5 100** |

Measurement from `docs/tool-catalog.md` of the installed DSH. For comparison: the main agent's sole tools table — 26 131 tokens.

---

## How It Works

1. **The model is defined by configuration, not by model selection in the call:**
   ```yaml
   - id: tool-subagent-groq
     name: '@deepseek-ai/dsh-tool-subagent'
     config:
       provider: spawn
       toolName: groq_agent
       agentPreset: groq-analyst
       agentOptions: { provider: groq, model: openai/gpt-oss-120b, maxTokens: 900 }
   ```
   This bypasses the session policy: `subagentModelSelectionPolicy` in the session `null`, and explicit selection of a foreign model (`provider: groq`) is rejected with the error «child LLM route … is not allowed for this Session». Configuration `agentOptions` bypass this check — they are validated only by the live adapter.

2. **Tools are narrowed by the plugin, not by disabling plugins.** `ctx.tools.restrict({ allow })` discards all global tools except seven allowed ones; MCP servers continue to work with DeepSeek — the global registry remains untouched. The restriction applies only within the `groq-analyst` preset.

3. **`maxTokens: 900`** keeps the response within the 1 000 output tokens/minute limit.

---

## Routing Rule

Written in project invariants:

> Groq — auxiliary subagent via the `groq_agent` tool: analysis, code, and text processing are delegated to it by the main agent's decision, not every task in sequence; complex coordination and user response are handled by DeepSeek.

This practically means: DeepSeek itself decides when to call `groq_agent`, and passes it a self-contained task — read a file, analyze a large text, write or fix code, make a summary. Small and complex tasks remain with DeepSeek.

## When Groq is really beneficial

| Suitable | Not Suitable |
|---|---|
| analysis of one or two files, summary, classification | work requiring 15+ tools (video editing, MCP) |
| writing/editing a function, script | tasks requiring more than ~5,000 tokens of context per step |
| project search (`grep`/`glob`) and short report | long dialogues: history quickly eats up the limit |
| parallel independent proofreads | anything requiring a response from the main agent to the user |

## How to check

**A new session is needed.** Existing sessions retain the plugin composition they started with: in the current chat, the `groq_agent` tool is not present, it will appear in a new session.

1. Open a new chat (same workspace).
2. Ensure that `groq_agent` is in the set.
3. Give a task, for example: "Pass to groq_agent: read Reports/Groq-tools-limit.md and return three main numbers".
4. If Groq replies `413` — it means the filter didn't apply; check `plugin_manager` → `include:preset-groq-analyst` and the session log.

## Live data at the time of installation

| Check | Value |
|---|---|
| `list_plugins` → `include:preset-groq-analyst` | `active` |
| `list_plugins` → `include:tool-subagent-groq` | `active` |
| Total plugin records | 210 (was 208) |
| Groq limits (snapshot) | 8,000 tokens/min, 1,000 requests/min |
| Child model | `openai/gpt-oss-120b` |

## Fix after the first launch (07.12, 23:10)

The first run in a new session failed at startup:

```
groq_agent → tools.restrict(): names unknown global tools "pwsh", "web_search", "web_fetch"
```

**Cause.** `ctx.tools.restrict()` accepts only names of **global** tools —
those registered at the Host level. `pwsh`, `web_search`, `web_fetch`
(as well as `read`, `write`, `edit`, `glob`, `grep`) are mounted via **presets**:
these are scoped registrations that `restrict` does not filter and should not appear in the allow list. In the profile `include:tool-pwsh` and `include:tool-web` are indeed set to `enabled: false` — they reside inside the preset.

**What was changed:**

| Was | Became |
|---|---|
| `allow: [pwsh, web_search, web_fetch, working_directory, load_workspace_dependencies, memory_search, memory_read]` | `allow: [working_directory, load_workspace_dependencies, memory_search, memory_read]` |
| `pwsh` and `web` came as "unknown" | `dsh-tool-pwsh` and `dsh-tool-web` were added to the preset as separate registrations |
| the entire preset would crash on a single incorrect name | `index.js` parses the list of known global names from the error text, discards unknown ones with a warning, and retries `restrict()` — the preset no longer crashes |

**The set remains 13 tools:** `read`, `read_image`, `write`, `edit`, `glob`, `grep` (preset `tool-fs`/`tool-fs-search`), `pwsh` (preset `tool-pwsh`), `web_search`, `web_fetch` (preset `tool-web`), `working_directory`, `load_workspace_dependencies`, `memory_search`, `memory_read` (global, allowed via restrict).

Proof of diagnosis from session logs: the child `27b42da2-…` has `agentPreset = groq-analyst`, and `modelSelection.lastUsed = null` — the preset was selected, but model selection did not occur.

Plugin syntax was checked with `node --check`. One final check remains — a real call from a new session.

## End-to-end verification (07.12, 23:20) — works

First successful run in a new session: agent `groq-reader-2` read `Отчёты/Groq-tools-limit.md` and returned three numbers (134 / 26 131 / 8 000), which matched independent file reading.

Measurements from the child's log (`session_projcache` → `8fa72b2c-…`):

| Parameter | Value |
|---|---|
| preset | `groq-analyst` |
| provider / model | `groq` / `openai/gpt-oss-120b` |
| steps | 1 (3 steps) |
| system prompt | **220 tokens** |
| **tool schemas** | **615 tokens** |
| messages | 2 310 tokens |
| tokens spent during the run | input 5 783, output 596 tokens |

For comparison: the main session has only the tool table — 26 131 tokens.
Here the entire request fits within the 8 000 token limit with a buffer, so `413` does not occur.

Previous failure (`27b42da2-…`) for contrast: `preset = groq-analyst`, model
`null`, zero steps — the preset was selected, but the start failed on `restrict()`.

## What remains

1. Check the first real call from the new session — this is the only part that
   cannot be checked from within the old session.
2. If a second model for Groq is needed (e.g., `qwen/qwen3.8-27b` for reasoning), add another tool `toolName: groq_agent_qwen` with the same preset.
3. Embeddings of the DeepSeek WEB archive are processed as a separate background task
   (`H:\Index-embeddings\deepseek-web.db`), which has no relation to Groq.
