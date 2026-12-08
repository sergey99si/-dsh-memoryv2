# Groq and DSH Tool Limits — Diagnosis

Date: 12/06/2026, 23:05 MSK. Mode: **only diagnostics**, nothing was changed  
(neither profile, nor registry, nor MCP-servers). All numbers are taken from a running instance.

---

## 0. Short Summary

| Question | Answer |
|---|---|
| Tools in session scope | **134** (58 built-in + 76 MCP) |
| Their token cost (DSH measurement) | **26,131 tokens** |
| Groq free limit | **8,000 TPM** (input) and **1,000 OTPM** (output) |
| How many tools go to Groq | **All 134** — route without `toolUpdate` does not support deferred declarations |
| Can we filter only for Groq natively | **No** — filter `tools.restrict()` works on agent scope, not provider |
| Conclusion | single array of tools itself is **3.3 times** larger than Groq's minute limit → any request with tools is rejected (`413`) |

---

## 1. Full list of registered tools

### 1.1 Built-in DSH Tools — 58

| Group | Tools | Count |
|---|---|---|
| Files and Search | `read`, `read_image`, `write`, `edit`, `glob`, `grep` | 6 |
| Commands and Environment | `pwsh`, `working_directory`, `load_workspace_dependencies` | 3 |
| Jobs (Background) | `job_kill`, `job_list`, `job_output` | 3 |
| Network | `web_search`, `web_fetch` | 2 |
| Project Memory | `memory_bootstrap`, `memory_forget`, `memory_intent`, `memory_lifecycle`, `memory_metrics`, `memory_read`, `memory_recall`, `memory_remember`, `memory_search`, `memory_status` | 10 |
| Task State | `state_get`, `state_update`, `state_handoff` | 3 |
| Documents / Architecture | `docs_check`, `docs_sync`, `architecture_check` | 3 |
| Project | `project_init`, `project_inspect` | 2 |
| Agents and Team | `subagent`, `subagent_fork`, `send_message`, `list_agents`, `wait_agent`, `list_subagent_models`, `team_task_create`, `team_task_get`, `team_task_list`, `team_task_update` | 10 |
| Goals and Plans | `create_goal`, `get_goal`, `update_goal`, `todo_write` | 4 |
| Schedule | `schedule_create`, `schedule_edit`, `schedule_list`, `schedule_view` | 4 |
| Skills and Plugins | `skill`, `plugin_manager` | 2 |
| MCP Resources | `list_mcp_resources`, `list_mcp_resource_templates`, `read_mcp_resource` | 3 |
| Miscellaneous | `ask_user_question`, `present`, `workflow` | 3 |
| **Total** | | **58** |

### 1.2 MCP Servers

| Server | Transport | Tools | JSON Schemas | ≈ Tokens |
|---|---|---:|---:|---:|
| `video-editor` (CapCut/OpenCut) | stdio, node `dist/index.js` | **59** | 55,567 chars. | **13,891** |
| `capcut-agent-windows` | stdio, python `server.py` | **17** | 8,877 chars. | **2,219** |
| **Total MCP** | | **76** | **64,444 chars.** | **16,110** |

Measurement method: direct polling of servers via MCP protocol (`initialize` → `tools/list`)  
through stdio, exactly with the same `command/args/env` as in `cordis.patch.yml` profile.

---

## 2. Number of tools per MCP server

### video-editor — 59 /think

| Module | Count | Tools |
|---|---:|---|
| `tools/project.ts` | 7 | `create_project`, `open_project`, `close_project`, `save_project`, `delete_project`, `duplicate_project`, `list_projects` |
| `tools/timeline.ts` | 11 | `add_track`, `remove_track`, `add_clip`, `add_video_clip`, `move_clip`, `trim_clip`, `split_clip`, `delete_clip`, `set_clip_speed`, `set_track_volume`, `set_track_visibility` |
| `tools/text.ts` | 5 | `add_text`, `update_text`, `delete_text`, `set_text_style`, `set_text_position` |
| `tools/effects.ts` | 10 | `list_effects`, `get_effect`, `add_effect`, `add_filter`, `add_transition`, `remove_transition`, `add_sticker`, `add_animation`, `remove_effect`, `apply_face_effect` |
| `tools/audio.ts` | 7 | `add_audio_clip`, `split_audio`, `adjust_volume`, `adjust_track_volume`, `fade_in`, `fade_out`, `denoise` |
| `tools/export.ts` | 5 | `export_project`, `list_export_profiles`, `set_export_params`, `get_render_status`, `list_render_tasks` |
| `tools/inspect.ts` | 8 | `get_project_state`, `get_timeline`, `get_track_info`, `get_clips`, `get_texts`, `get_materials`, `get_effects`, `get_open_project_ids` |
| `tools/generation.ts` | 2 | `create_video`, `render_project` |
| `tools/shots.ts` | 2 | `get_shot`, `list_shots` |
| `tools/voice.ts` | 1 | `generate_voice` |
| `tools/exchange.ts` | 1 | `export_timeline_xml` |

### capcut-agent-windows — 17

`service_status`, `project_create`, `project_open`, `media_analyze`, `folder_scan`,
`project_backup`, `project_sync_capcut`, `project_render_preview`, `subtitles_add`,
`whisper_transcribe`, `auto_montage`, `timeline_get`, `timeline_add_track`,
`timeline_add_clip`, `timeline_add_text`, `timeline_delete_segment`, `timeline_validate`

### What else is in the plugin registry but doesn't provide tools

`plugin_manager list_plugins` shows **208** records. Part of the tool-plugins are mounted with `enabled: false` and tools are not added:
`tool-bash`, `tool-pwsh`, `tool-jobs`, `tool-fs`, `tool-fs-search`, `tool-skill`,
`tool-todo`, `tool-goal`, `tool-web`, `tool-subagent`, `tool-subagent-fork`,
`tool-subagent-control`, `tool-workflow`, `tool-result-pruner`, `tool-plugin-manager`,
`tool-executor-ptc`. That is, **registry ≠ visibility scope**: registered more,
visible in the session — 134.

---

## 3. Total number of tools in the main session's visibility scope

```
58 built-in
+ 76 MCP (59 video-editor + 17 capcut-agent-windows)
= 134 tools
```

Verification via own token-meter DSH (projection `contextBreakdown`
of session `session-2840daa4`):

| Request Component | Tokens |
|---|---:|
| system prompt | 3 140 |
| **tools (all 134)** | **26 131** |
| messages (history) | 95 033 |
| surface (total) | 98 173 |

Arithmetic matches the direct MCP measurement: 16 110 (MCP) + 10 021 (58 built-in)
= **26 131** — exactly the number shown by the token-meter. Thus, the request
indeed includes all 134 tools, and built-in tools average **173 tokens**,
MCP-based ones — **212 tokens** per tool.

---

## 4. Which exact tools are included in the Groq query

**All 134** — the same array as for DeepSeek. The reason is that the array
of tools is independent of the provider: it is assembled once in the header
of the request (`header.tools`) and passed to the adapter as-is.

Checked path: /think

1. `dsh-agent-loop/src/agent.ts:741-749` — building the request:
   ```ts
   const request = markAgentLoopRequest(Object.freeze({
     ...header.config,
     messages: boundaryMessages,
     toolHistory: session.toolHistory(),
     ...header.tools !== undefined ? { tools: header.tools } : {},
     sessionId: this.session.id,
     signal,
   }))
   ```
2. `dsh-llm/src/content.ts:439-452` — `projectToolUpdates()`. For routes
   **without declared `toolUpdate`** (and Groq has no `toolUpdate` in `cordis.patch.yml`):
   ```ts
   if (toolUpdate === undefined) {
     // Unsupported routes need immediately available tools and no update messages.
     let immediateTools = tools
     if (tools?.some(tool => tool.deferLoading === true)) {
       immediateTools = tools.map(({ deferLoading: _loading, ...tool }) => tool)
     }
     return { messages: withoutDeveloperMessages(messages), tools: immediateTools }
   }
   ```
   That is, the `deferLoading` flag **is removed**, and all tools are sent immediately.
3. `dsh-llm-pi-ai/src/context.ts:137` — pi-ai adapter (through which groq,
   omnirouter, cloudflare are routed): `options.tools?.filter(tool => !tool.deferLoading)`
   — but after step 2 there is nothing left to filter.

**Practical conclusion:** minimal request to Groq with tools ≈ 26 131 tokens
only for schemas, without a single user word. Free-tier limit — 8 000 TPM.
Therefore:

| Measurement | What was | Conclusion |
|---|---|---|
| 03.12, `gpt-oss-20b` | `413 Request too large … TPM: Limit 8000, Requested 8786` | even a small call doesn't fit |
| 06.12, `qwen3.8-27b` | `429 … OTPM: Limit 1000, Requested 1173` | separate limit on output |
| full set of tools | 26 131 tokens | 3.3 times higher than TPM |

Groq remains functional only for calls **without tools** — that is, via
script `tools/apps/groq-ask.py` (direct HTTP), not as a model executor in DSH.

---

## 5. Where in the source code is the `tools` array formed for LLM

All paths — inside `app.asar` (`resources/app.asar` → `dsh/node_modules/@deepseek-ai/…`).

| File:line | Role |
|---|---|
| `dsh-agent-loop/src/agent.ts:741-749` | **Main location**: the request object is formed, `tools: header.tools` and `toolHistory` are added to it |
| `dsh-agent-loop/lib/index.js:1101-1102` | Same in the bundled form |
| `dsh-agent-loop/README.md:75` | Contract: "each step sends the output history and **visible tool schemas**" |
| `dsh-tools/src/index.ts` (schema projection) | Registry stores definitions, `deferLoading` is preserved during projection |
| `dsh-llm/src/content.ts:439-452` | `projectToolUpdates()` — determines what will actually be sent to the provider |
| `dsh-llm-pi-ai/src/context.ts:131-138` | `toolsOf()` — conversion to pi-ai format, dropping `deferLoading` |
| `dsh-llm-deepseek/src/serialize.ts` | Custom path for DeepSeek (`tool_addition` in system) |

From this we can see that **the provider is not involved in this build**: `header.config` (provider/model) and `header.tools` are placed side by side, but there is no filtering by `header.config` in the code.

---

## 6. Can we filter tools separately for Groq

### What is in the code

| Mechanism | Where | Scope | Suitable for Groq? |
|---|---|---|---|
| `tools.restrict({allow, deny})` | `dsh-tools/src/index.ts:162-189` | **agent scope** (`scopeOf(ctx)`); throws an error in global context: "a context-global restriction would mask every agent" | no — this is not a provider |
| `toolFilter: ToolRestriction` | `dsh-tools/src/contracts.ts:395`, used in `dsh-subagent/src/child-agent.ts:218` | **subagent** | partially: only if Groq is run as a subagent |
| `deferLoading: true` on a tool | `dsh-tools/README.md:201`, `dsh-llm/src/content.ts:445-452` | **route with `toolUpdate`** (`in-history`/`addition-only`) | **no**: Groq without `toolUpdate` → marker is removed, tool is sent immediately |
| `toolUpdate` in model declaration | `dsh-llm-deepseek/src/config.ts:82` | only in deepseek adapter schemas | not declared for pi-ai (groq) |
| Disable MCP plugin in profile | `cordis.patch.yml` | **globally** | cannot by task condition |

### Direct answer

**There is no built-in "tool filter for a single provider" in DSH.** There are three independent mechanisms, and none is tied to the provider:

1. **Agent Scope Restriction** — `tools.restrict()`. Works only within `agent.ctx` and returns a disposer. This is exactly how sub-agents are given a limited set. Changing the global registry is not needed, MCP for DeepSeek remains accessible.
2. **Deferred Declarations** — `deferLoading`. Saves tokens only on routes that declared `toolUpdate` (DeepSeek: `addition-only` by default). On Groq, the token is simply erased — no savings.
3. **Plugin Disablement** — globally, along with MCP, so it's not suitable.

### What technically is possible if needed (not implemented)

| Option | What it provides | Cost |
|---|---|---|
| Groq as **subagent** with `toolFilter` | Limited set only for the child, registry and MCP remain untouched | Need to set `subagentModelSelectionPolicy` (currently `null` → "explicit selection is limited to the parent route"), and `toolFilter` is defined by composition, not as a parameter of the `subagent` call |
| Small **plugin** calling `tools.restrict()` in the agent's scope when selecting Groq | Model filter | New code in the profile + restart |
| Allow `toolUpdate` for pi-ai routes and mark heavy MCP tools with `deferLoading` | Only necessary schemas would be sent to Groq | Profile and plugin code edits |
| Disable `video-editor` MCP | Minus 59 tools and ≈13 900 tokens (26 131 → ≈12 200) | Globally: DeepSeek loses video editing |

Even the last option **does not save Groq**: ≈12 200 tokens remain against the 8 000 limit. To fit, about 40 most needed tools must be left and descriptions shortened.

---

## Appendix: What is confirmed

| Fact | Source |
|---|---|
| 208 plugin records, part of the tool plugins are disabled | `plugin_manager list_plugins` (two requests of 100) |
| 59 video-editor tools, 55,567 symbol schemas | survey MCP via stdio (`tools/list`) |
| 17 capcut tools, 8,877 symbol schemas | same |
| 26,131 tokens on tools | projection `contextBreakdown` of session `session-2840daa4` |
| 3,140 / 95,033 tokens system / messages | same |
| `tools: header.tools` in request | `dsh-agent-loop/src/agent.ts:741-749` |
| removing `deferLoading` on routes without `toolUpdate` | `dsh-llm/src/content.ts:439-452` |
| `restrict()` only for agent scope | `dsh-tools/src/index.ts:155-189` |
| `toolFilter` in sub-agents | `dsh-subagent/src/child-agent.ts:218` |
| 413 TPM 8000 / Requested 8786 | `Groq-диагноз.md` (03.12) |
| 429 OTPM 1000 / Requested 1173 | Groq run log 06.12 |

Diagnostic temporary scripts: `temporary\probe-mcp-tools-list.py`, `temporary\extract-asar-code.py`, `temporary\probe-context-breakdown.py`, `temporary\scan-asar-files.py`.
