# DeepSeek Harness — Full Technical Report (Context Cost, Memory, Compaction, Model Routing)

**Document purpose:** a complete technical dossier for a developer or a new AI agent who has never seen this project.
**Scope:** local DSH build `0.2.2-rc.5` on Windows; workspace `C:\Users\Andrey\Documents\deepseek-harness\default-workspace`; profile `desktop` at `C:\Users\Andrey\.dsh\profiles\desktop`.
**Research date:** 2026-12-08 (Europe/Moscow). Report written 2026-12-08 ~11:00.
**Status of the work described:** research + experiments D1-A (passed, rolled back) and D2 (passed, **bundle still installed**). No profile changes are proposed here as done; all implementation items are proposals.
**Confidence labels:** `[CONFIRMED]` source code or executed test; `[MEASURED]` journal/meter numbers; `[INFERENCE]` follows from confirmed facts; `[HYPOTHESIS]`; `[PROPOSAL]` not implemented; `[UNVERIFIED]` insufficient data.

> **Important correction to the original brief:** the brief assumed "D2 files created, installation not performed". That is **stale**. Verified on 2026-12-08 10:49–10:51: D2 was installed (`application=applied`), a test session `69752980-7654-48e0-896f-f99c7070a4a4` ran, and **D2 PASSED** with automatic pressure-trigger evidence. D2 is currently installed; rollback and session archiving are **pending approval**. This report reflects actual state, not the stale brief. `[CONFIRMED]`

---

## 1. Executive Summary

DeepSeek Harness re-sends a large constant context on every model request: the full tool-schema array and the system prompt. With 135 tools this costs **26,535 estimated tokens** (`[MEASURED]`), and tool results dominate the durable surface (audit: **83.8% of surface text**). Memory injection also accumulates: multiple baseline copies of the same project state were observed (up to **4 copies / 15,730 characters**). Model switching can send more context than a route can accept because declared `contextWindow` does not always match the real route window.

The project's original goal is **not** to delete tools. It is to reduce *actual* context consumption while keeping functionality:

1. keep the full tool budget: 135 tools / 26,535 tokens;
2. keep both MCP stacks (`video-editor`, `capcut-agent-windows`);
3. never remove functionality just because the 32-session audit shows no calls to a tool;
4. no artificial `contextWindow` reduction;
5. reversible changes only; separate test presets; approval gates; archive instead of delete.

What has been proven so far:

- **D1-A (passed, rolled back):** the preset-isolated `toolResultPruner` with `5000/3500/1000` replaces tool results through `surfaceOp: replace`, keeps originals, is idempotent, counts **Unicode code points**, and its replacements reload after a host restart. `[CONFIRMED]`
- **D2 (passed, installed):** with a test preset threshold of `thresholdRatio: 0.03`, automatic pressure compaction calls the pruner **before** summarization; a 23,431-code-point result became 4,539 code points; pressure dropped enough that summarization was skipped. `[CONFIRMED]`
- **T14 (passed, rolled back):** a deny-mask experiment demonstrated that 135→55 tools and 26,535→12,549 tokens are technically achievable, but this is a *capability trade-off* and contradicts the current “keep all tools” decision. `[MEASURED]`
- **T15 (passed on DeepSeek only, rolled back):** live tool-mask switching inside a session works; the set changes on the next step; no layer accumulation. `[MEASURED]`

What remains: D3 (baseline deduplication), D4 (history/spill automation), D5 (model window registry), D6 (selective schema delivery research), D7 (safe model switching). Estimated savings in this report are marked as estimates and are never measured results.

---

## 2. Original Goal and Constraints

### 2.1 Goal statement (agreed framing)

Build a context-management system for DeepSeek Harness that automatically removes redundancy, prevents overflow, preserves all tools and memory, behaves correctly on model switches, and does not require constant manual maintenance.

### 2.2 Hard constraints (standing decisions)

| # | Constraint | Status |
|---|---|---|
| 1 | Full tool budget stays: **135 tools / 26,535 tokens** | Standing |
| 2 | MCP `video-editor` and `capcut-agent-windows` stay enabled | Standing |
| 3 | Tool set is not reduced without separate approval | Standing |
| 4 | “Unused in 32 sessions” ≠ “unnecessary” | Standing |
| 5 | No artificial `contextWindow` reduction | Standing |
| 6 | No profile changes without approval | Standing |
| 7 | All changes reversible (backup + SHA-256) | Standing |
| 8 | Session history preserved | Standing |
| 9 | **Archive is preferred over delete** | Adopted 2026-12-08 |
| 10 | Experiments on separate test presets | Standing |

Deletion of sessions is allowed only with a separate explicit approval; `Archive` is the default. In DSH 0.2.2-rc.5 there is **no session-delete API**; the registry is `~/.dsh/storages/workspace.json` (`tables.workspaces[].sessionIds` + `global.archivedSessionIds`). `[CONFIRMED]` Deleting a session directory while the host runs can recreate its projcache file — observed with `b787e0f4`. `[MEASURED]`

---

## 3. Project History (chronological)

### 3.1 First audit — constant context cost (2026-12-07, morning)

| Field | Content |
|---|---|
| Goal | Quantify constant cost of tools, system prompt, memory |
| Problem | Tools are re-sent on every request; unclear how much is constant vs historical |
| Method | asar inspection, token-meter readings, session-header analysis, schema char counts |
| Result | 135 schemas = 105,988 chars ≈ **26,535 tokens** by the heuristic (~3,994 chars/token) `[MEASURED]`; system prompt 11,609 chars ≈ 2,907 tokens |
| Evidence | `Отчёты/Аудит-контекста-DSH.md`, `Отчёты/Аудит-контекста-этап2.md`, `dsh/docs/subsystems/token-meter.md:12,53` |
| Decision | Do not remove tools; find reversible optimization |
| State | Completed |

### 3.2 Tool-usage audit — 32 sessions

| Field | Content |
|---|---|
| Goal | Which tools are actually used, and how much do unused ones cost |
| Method | Session journal scan over 32 sessions |
| Result | 65 of 135 tools used; **74 never called = 13,587 tokens (51.2%)**; DSH 59 schemas 13,232 tok (49.9%), video-editor 59 = 11,111 (41.9%), capcut 17 = 2,192 (8.3%); heaviest: `create_video` 998, `pwsh` 875, `workflow` 848, `plugin_manager` 670 `[MEASURED]` |
| Evidence | `Отчёты/Аудит-контекста-DSH.md`, `Отчёты/Аудит-контекста-этап2.md` |
| Decision | Usage statistics do not prove a tool unnecessary |
| State | Completed |

### 3.3 T10 — compaction and pending manifest

| Field | Content |
|---|---|
| Goal | Verify compaction behavior and memory manifest after compaction |
| Method | Controlled compaction in a live session, journal inspection (`compaction/*`) |
| Result | Compaction events and manifest flow verified; manifest keyed by `compactionId`; flag set by `session/event` listener on `compaction/summary` `[CONFIRMED]` |
| Evidence | `Отчёты/T10-протокол.md`, `Отчёты/T10-результат.md`, `Отчёты/План-pendingManifest.md`, `Отчёты/Фаза1-pendingManifest-отчёт.md`, `pendingManifest-Фаза1.diff` |
| Decision | Manifest design accepted; retry limit not introduced |
| State | Completed, rolled back |

### 3.4 T11 — session isolation / new-session behavior

| Field | Content |
|---|---|
| Goal | Check that a new session does not inherit stale surface |
| Result | New-session isolation verified; baseline duplication was observed across state writes `[MEASURED]` |
| Evidence | `Отчёты/T11-результат.md`, `Отчёты/План-T11-новая-сессия.md` |
| State | Completed, rolled back |

### 3.5 T14 — deny-mask measurement

| Field | Content |
|---|---|
| Goal | Measure the real cost reduction of hiding MCP tools via `tools.restrict` |
| Method | Test preset `t14-base` with `deny(76 MCP names)`; single route `deepseek-account/deepseek-flash` |
| Result | 135→55 tools; schemas 105,988→50,124 chars (−52.7%); `toolsTokens` 26,535→12,549 `[MEASURED]`. Note: `team_task_*` (4 tools) are not registered in preset composition — an independent fact, not a mask effect |
| Evidence | `Отчёты/T14-*` files, `Проект-v2.7-итоги-T14.md` |
| Decision | Not adopted as a permanent solution (contradicts keeping all tools); proves the ceiling is real |
| State | Passed, rolled back |

### 3.6 T15 — live tool-mask switching

| Field | Content |
|---|---|
| Goal | Can a mask change inside a live session, applied next step, without layer accumulation |
| Method | `t15_switch(mode)` tool; measured `request/header` tool counts |
| Result (DeepSeek only) | Headers 56 → 115 (video) → 56 → 73 (capcut) → 132 (both) → 56; base header byte-identical; second pass identical; no error, no accumulation `[CONFIRMED]` |
| Groq branch | Invalid: header 131 > 128 → `400 tools max 128` twice, then timeout; provider excluded from further tests by user decision |
| Evidence | `Отчёты/T15-спецификация.md`, `Отчёты/T15-результат.md` |
| State | Passed (A), invalid (B), T15-OM (OmniRouter) not established |

### 3.7 Memory duplication audit

| Field | Content |
|---|---|
| Goal | Why baseline copies accumulate |
| Method | Read `C:\Users\Andrey\dsh-plugins\dsh-memory\lib\index.js`; journal surface scan |
| Result | Baseline de-dup keyed by identity; old copy is not evicted when `stateRev` changes; up to 4 copies / **15,730 chars** observed; `restarted` gate controls a second manifest injection; a minimal one-line fix (B1) was applied on 2026-12-07 22:23 (`index.js:610`, `if (restarted)` → `if (source === 'compact' || source === 'clear')`) and **is not yet verified live** `[CONFIRMED code, UNVERIFIED behavior]` |
| Evidence | `Отчёты/Аудит-повторной-инъекции-dsh-memory.md`, `Отчёты/Аудит-manifest-после-V1b.md`, `Отчёты/Аудит-взаимодействия-memory-compaction.md` |
| State | Patch applied; verification pending |

### 3.8 Model routing audit

| Field | Content |
|---|---|
| Result | `deepseek-account/deepseek-flash` works with 135 tools; Groq rejects >128 tools; OmniRouter models need declared windows; `400 Prompt is too long` happens when the model's `contextWindow` is not declared (adapter falls back to 1,000,000, e.g., `deepseek-v4-flash-0731`: profile 262,144 recorded as 1,000,000) `[CONFIRMED]` |
| Evidence | `Отчёты/Groq-tools-limit.md`, `Отчёты/OmniRouter-контекстные-окна.md`, `Отчёты/Model-Registry.md` |
| State | D5/D7 not started |

### 3.9 D1-A — isolated pruner with direct call

| Field | Content |
|---|---|
| Goal | Verify pruner config and replacement mechanics on the preset-isolated instance |
| Method | Test bundle `d1-pruner-test`; preset `d1-base`; test tool `d1_prune(confirm=true)` calling `pruneSession(session)`; guard `thresholdChars === 5000` |
| Result | See §10. `[CONFIRMED]` |
| Decision | Accepted as evidence for the pruner mechanics; **not** for automatic compaction |
| State | Passed, fully rolled back |

### 3.10 Session cleanup, registry lesson, control restart (2026-12-08)

| Field | Content |
|---|---|
| Goal | Remove a stray session bound to the removed `d1-base` preset |
| Result | Registry `workspace.json` edited (`sessionIds` 15→13); directory + projcache deleted; a `b787e0f4` projcache was recreated by the live host and deleted again; control restart at 10:36 verified persistence (`sessionIds` 13, targets absent, no orphan cache) `[MEASURED]` |
| Lesson | Delete sessions only with the host stopped; prefer Archive |
| Evidence | `временное/del-sessions-backup-20261208-1032/`, session registry state, process start times |

### 3.11 D2 — automatic pressure trigger

| Field | Content |
|---|---|
| Goal | Prove the pruner is invoked by automatic pressure compaction before summarization |
| Method | Test preset `d2-base`: `thresholdRatio 0.03`, `retainRatio 0.005`, pruner `5000/3500/1000`, no test tool, `contextWindow` unchanged |
| Result | See §11. `[CONFIRMED]` |
| State | Passed; bundle **installed**; rollback + archive pending |

---

## 4. Current System State (2026-12-08 ~11:00)

### 4.1 Harness and profile

| Item | Value |
|---|---|
| Version | `0.2.2-rc.5` `[CONFIRMED]` |
| App checkout | `C:\Users\Andrey\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\` |
| Profile bundles (7) | `dsh-base`, `dsh-web-app`, `dsh-project-memory`, `dsh-mcp-video-editor`, `dsh-capcut-agent-windows`, `dsh-groq-analyst`, **`dsh-d2-compaction-test` (installed, pending rollback)** |
| `cordis.patch.yml` SHA-256 | `9B3E9A117027B952DAA33D6DE7C7AA5CBBB57B00FE2B0BBDF5F2A317482D2BE0` (unchanged since before D1-A) |
| `package.json` / lock SHA-256 | `DC383949…` / `5157E703…` (changed only by d2 bundle install) |
| Pre-D2 backup | `временное/d2-backup-20261208-1047` (6 bundles; package `6D4E7918…`, lock `01BDDF42…`) |
| Default model | `deepseek-account` / `deepseek-flash`, DeepSeek Messages API; `maxTokens 256000`, `reasoningEffort high` `[MEASURED, D2 header seq 34]` |

### 4.2 Sessions and registry

| Item | Value |
|---|---|
| Session directories | **33** (32 + D2 test session `69752980`) |
| Registry `sessionIds` | 14 |
| Registry `archivedSessionIds` | 14 |
| Deleted sessions | `b787e0f4` (D1-A test) and `e5eeb284` (stray) — ids removed from registry |
| Live session | `2840daa4-cbba-4e8a-9f4b-39d2a1fc6af7`, preset `standard`, tools **135 / 26,535 tokens** `[MEASURED]` |

### 4.3 Tool budget snapshot

| Metric | Value | Source |
|---|---|---|
| Tools | 135 | `request/header` |
| Schema chars | 105,988 | audit scripts |
| `toolsTokens` | 26,535 | token-meter (heuristic) |
| Provider of live session | `deepseek-account` | header |

---

## 5. Tools Audit

### 5.1 Measured facts

| Metric | Value | Confidence |
|---|---|---|
| Total tools | 135 | `[MEASURED]` |
| Schemas | 105,988 chars | `[MEASURED]` |
| Constant cost | 26,535 tokens (heuristic ~4 chars/token) | `[MEASURED]` |
| Never called in 32 sessions | 74 tools = 13,587 tokens (51.2%) | `[MEASURED]` |
| Used | 65 tools | `[MEASURED]` |
| DSH-native share | 59 tools, 13,232 tokens (49.9%) | `[MEASURED]` |
| MCP video-editor | 59 tools, 11,111 tokens (41.9%) | `[MEASURED]` |
| MCP capcut | 17 tools, 2,192 tokens (8.3%) | `[MEASURED]` |

**Statistics caveat:** “never called in 32 sessions” is **not** proof of uselessness. `[INFERENCE]` Many tools are task-specific (video, office, team) and may be needed later.

### 5.2 Mechanisms relevant to selective delivery

- `tools.restrict({allow|deny})` requires a scoped context (`agent.ctx`), returns a disposer; unknown names throw. Masks intersect; a mask in an ancestor scope also filters preset-scoped tools. `allow` drops scoped tools; `deny` preserves them (T14 evidence). `[CONFIRMED]` `dsh-tools/lib/index.js:453-470`
- The loop resolves tools in `preStep` **before** prompt assembly, so mask changes apply from the next step; the loop records `tool-addition`/`tool-removal` by diffing headers. `[CONFIRMED]` `agent-loop` buildRequest
- `projectToolUpdates` (`dsh-llm`): no `toolUpdate` → only the active set is sent (removal is guaranteed); `addition-only` → rebase drops removed; `in-history` → removed tools remain as deferred declarations (savings not guaranteed). `[CONFIRMED]`
- Deferred loading (`deferLoading`) exists in tool declarations but route support varies; on a route without `toolUpdate`, `content.ts:439-452` removes deferral and sends declarations. `[CONFIRMED]` (T15/OmniRouter audit)
- No per-provider tool filtering exists in DSH. `[CONFIRMED]`

---

## 6. History and Tool Results Audit

### 6.1 Measured history facts

| Metric | Value | Confidence |
|---|---|---|
| `tool/result` share of surface text | **83.8%** | `[MEASURED]` (07.12 audit) |
| Live session surface (10:42) | 178,479 tokens; messages 175,335; tools 26,535 | `[MEASURED]` |
| Live session surface (10:48) | 189,758 tokens | `[MEASURED]` |
| Example active results (earlier session) | 9 nodes = 48,102 chars; top 16,083 / 15,787 | `[MEASURED]` |
| Giant results in journals | 21,970 cp; 23,431 cp; 16,083 cp | `[MEASURED]` |

### 6.2 Mechanisms

- **spill-policy** (Host, `dsh-base/cordis.patch.yml:424-427`, `maxInlineTokens: 12500`): subscribes to `tools/post-execute` and replaces content **before** it is recorded; head+marker+tail+path; original in `%TEMP%\dsh-spill-*` (spill-local backend, default cleanup 30 days); on write failure the original stays visible. `[CONFIRMED]` `dsh-spill-policy/README.md:12,43,49,57`
- On a heuristic ~4 chars/token, 12,500 tokens ≈ ~50,000 chars — so 16–23K-char results pass through untouched. `[INFERENCE]`
- **pruner**: `pruneSession(session): PruneResult` is **synchronous**, iterates `session.surface.nodes`, appends `compaction/prune` (shadow price via `tokenMeter.estimateMessage`), then `session.append('tool/result', {message}, {surfaceOp:{op:'replace',startSeq,endSeq}, sourceEventSeqs:[seq]})`; returns `{pruned[], charsRemoved}`. `[CONFIRMED]` `dsh-compaction-tool-result-pruner/src/index.ts:136-182`
- **Session append rules**: `tool/result` replacement may change only `content` and must replace exactly one current node; `session.append` requires a `SessionStore` only (no open-turn rule). `[CONFIRMED]` `dsh-session/lib/index.js:1650,397-411`
- Legacy-format reader (`dsh-session-format-v0-to-v1/src/relationships.ts`) contains an “outside an open turn” rule; the current v4 path does not. `[CONFIRMED]` (relevant to the #14812-type concern; our v4 sessions reload fine)

---

## 7. Memory Audit

### 7.1 Measured facts

| Metric | Value | Confidence |
|---|---|---|
| Up to 4 baseline copies in one surface | **15,730 chars** | `[MEASURED]` |
| Live memory content (early session) | baseline 4,286 chars (1 copy) + recall 3,677 chars (2 nodes) | `[MEASURED]` |
| Per-request memory budget (by design) | ≤ ~700 tokens (L0 header 287 + recall 400) | `[MEASURED]` (07.12 audit) |
| `progress` in state | 966 chars (rev 28) | `[MEASURED]` |

### 7.2 Mechanism and problem

- Baseline records are de-duplicated by **identity**, which changes with `stateRev`; the previous copy is not evicted. Result: multiple stale baseline nodes on the surface. `[CONFIRMED]` code inspection of `dsh-memory/lib/index.js`.
- The `restarted` gate (used at `index.js:589` for form and `:610` for manifest) means a resume/new session can inject one more baseline copy. B1 patch (`index.js:610` → `if (source === 'compact' || source === 'clear')`) was applied 2026-12-07 22:23 with a backup (`index.js.bak-b1-20261207-222302`, SHA-256 `833B8BF3…`; after patch `B9311CB9…`); behavior verification is **still pending** because the restart was done but the specific resume/compact/clear matrix was not re-checked. `[CONFIRMED applied, UNVERIFIED effect]`
- `memory-manifest` carries the exact `compactionId`; matching is by id, not time; baseline is re-rendered only when surface baseline is lost. `[CONFIRMED]` (T10)
- `state_update` silently drops `decisions` passed as strings — object `{text,…}` is required; strings are accepted only for `invariants` and `openQuestions`. `[CONFIRMED]` (`dsh-memory/core/state.js:165,181-188`)

### 7.3 Main question for D3

How to eliminate stale baseline copies **without losing state information** and without breaking replay. Requirements: current state always available; old versions remain in the append-only journal; no repeated copies; deterministic replacement link (`sourceEventSeqs`).

---

## 8. Models and Routing Audit

### 8.1 Routes and windows

| Route | Observations | Confidence |
|---|---|---|
| `deepseek-account / deepseek-flash` | Works with 135 tools; declared `contextWindow 1,048,576`; `maxTokens 256,000`; pressure threshold (default 0.8) ≈ 838,861 tokens | `[CONFIRMED]`, `[MEASURED]` |
| Groq (`openai/gpt-oss-20b`) | Provider rejects >128 tools: `400 'tools': maximum number of items is 128`; free tier TPM 8,000 / OTPM 1,000; whole DSH tool array is sent (~26,131 tokens) → unsuitable as an executor route | `[CONFIRMED]` |
| OmniRouter | `count_tokens` works for all models and is exact (target BPE); tools accepted only in Anthropic format (`input_schema`); `POST /v1/responses/compact` requires `Idempotency-Key` and does **not** replace `dsh-compaction-basic` | `[CONFIRMED]` |
| Cloudflare / other | Not established for tool execution in these tests | `[UNVERIFIED]` |

### 8.2 Failure modes

1. **`400 Prompt is too long`** when switching to a model whose `contextWindow` is not declared in the profile: the adapter falls back to 1,000,000 tokens, compaction never triggers, and the surface exceeds the real window (e.g., `deepseek-v4-flash-0731`: profile 262,144 vs recorded 1,000,000). `[CONFIRMED]`
2. **`400 tools > 128`**: provider limit on Groq; DSH has no per-provider filtering. `[CONFIRMED]`
3. **GUI model selection rewrites `agent-default-model`** in `cordis.patch.yml`; rollback must restore the file from backup (T15 lesson). `[CONFIRMED]`

### 8.3 Proposed compatibility check (D5)

`surface + system + tools + reserve(output) + safety_margin ≤ target_window` — with all four numbers from live meters, never from a guessed default. If the route window is unknown: **refuse to switch** and report the missing declaration instead of assuming 1,000,000. `[PROPOSAL]`

---

## 9. Compaction Architecture (as implemented in 0.2.2-rc.5)

### 9.1 Pressure math

`thresholdTokens = floor(min(contextWindow × thresholdRatio, messageBudget − headroomTokens))`
`retainTokens = floor(messageBudget × retainRatio)` (or explicit `retainTokens`)
`messageBudget = contextWindow − reservedCompletionTokens`; validation requires `retainTokens < thresholdTokens`.
`[CONFIRMED]` `dsh-compaction-basic/src/config.ts:172-204`

Defaults: `thresholdRatio 0.8`, `retainRatio 0.16`, `headroomTokens 65,536`. `[CONFIRMED]` `config.ts:20-23,75`

### 9.2 Trigger paths

| Path | Calls pruner? | Condition | Reference |
|---|---|---|---|
| `compactNow` (manual `/compact`) | **No** | direct region compaction | `compaction-basic.js:1002+` |
| `pressure` (auto at step boundary) | **Yes, after** the threshold check; re-measure after prune; summarize only if still ≥ threshold | `totalTokens >= thresholdTokens` | `:954-961` |
| `context-overflow` (provider-confirmed overflow) | **Yes, unconditionally** | provider error path | `:937-938` |

### 9.3 Event sequence (proven by D2)

`step/end` → `compaction/prune` (shadow price) → `tool/result` with `surfaceOp: replace` → `compaction/start` → summarization decision → `compaction/end`. `[CONFIRMED]` (D2 journal)

---

## 10. D1-A Results (passed, rolled back)

| Item | Value | Confidence |
|---|---|---|
| Session | `b787e0f4-d23d-49a1-8f0c-1de2e6ad351b` | `[MEASURED]` |
| Preset | `d1-base` (copy of standard + `d1-prune` inside the compaction group) | `[CONFIRMED]` |
| Isolated config self-report | `thresholdChars 5000 / headChars 3500 / tailChars 1000` (Host is 8192/4096/1024) | `[CONFIRMED]` |
| Calls | 4 × `d1_prune(confirm=true)`; run 1 pruned 0; run 2 pruned 3; run 3 pruned 0 (idempotent); run 4 pruned 1 | `[MEASURED]` |
| Replacements | 43: 21,970→4,539 cp; 55: 11,929→4,539; 82: 5,543→4,539; 141: 6,178→4,539 | `[MEASURED]` |
| `charsRemoved` | 25,825 + 1,639 = **27,464** | `[MEASURED]` |
| Post size | 4,539 = 3,500 head + 39 marker + 1,000 tail | `[MEASURED]` |
| Code-point proof | seq 103: 4,763 cp / 5,083 UTF-16 units **not pruned** | `[MEASURED]` |
| Originals | kept in journal (full text readable) | `[CONFIRMED]` |
| Event shape | `compaction/prune` with `shadowedTokenCount` 5,501/2,991/1,519/1,553; replacements with `sourceEventSeqs [43]/[55]/[82]/[141]` | `[MEASURED]` |
| Recovery | host restart at 10:00; session opened, host appended `session/end-seed` seq 200; 0 bad events; replay 0 errors | `[CONFIRMED]` |
| Rollback | bundle removed (`applied`), profile hashes restored to `9B3E9A11…/6D4E7918…/01BDDF42…`; session deleted under the **old** procedure (now discouraged) | `[CONFIRMED]` |

**What D1-A proves:** isolated instance selection, config enforcement, replacement protocol, idempotency, code-point counting, original preservation, reload safety.
**What D1-A does NOT prove:** automatic invocation by pressure/overflow. (D2 covers automatic pressure.)

---

## 11. D2 Status (actual: installed and passed; rollback pending)

### 11.1 Prepared artifacts

- Bundle `C:\Users\Andrey\dsh-plugins\dsh-d2-compaction-test` (`package.json`, no-op `index.js`, `cordis.patch.yml` 147 lines).
- Preset `d2-base`: copy of standard children; `compaction-basic {thresholdRatio: 0.03, retainRatio: 0.005}`; `command-compact` unchanged; `tool-result-pruner {5000/3500/1000}`; no test tool; `contextWindow` unchanged. `[CONFIRMED]`
- Threshold at 0.03: `min(1,048,576 × 0.03, budget − 65,536) = 31,457` tokens. `[CONFIRMED by code]`
- Backup before install: `временное/d2-backup-20261208-1047`.

### 11.2 Execution (2026-12-08 10:49–10:51)

| Step | Evidence |
|---|---|
| Install | `application=applied`, `exitCode 0`, `warnings []`; bundles = 7; row `preset-d2-base` |
| Test session | `69752980-7654-48e0-896f-f99c7070a4a4`; `selected → d2-base`; headers `tools=131` (standard copy minus 4 `team_task_*`; no `d1_prune`) |
| Input result | seq 25: `tool/result` **23,431 cp / 23,931 UTF-16** |
| Automatic prune | seq 27 `compaction/prune` `shadowedSeqs [25]`, `shadowedTokenCount 5991` — **no manual command** |
| Replacement | seq 28 `tool/result` `surfaceOp: replace 25..25`, `sourceEventSeqs [25]`, **4,539 cp** |
| Compaction | seq 29 `compaction/start`; seq 31 `compaction/end`: `summary is not smaller than the shadowed content (718 >= 266)` — summarization skipped |
| Continuation | seq 34 `request/header reason=series` tools=131; seq 38 `turn/end completed`; 0 errors |
| Post meter | `surface 11,461` (messages 8,554; tools 25,852; system 2,907) |
| Host control | live session tools 26,535 — unchanged |

### 11.3 Verdict and limits

**PASSED** for: automatic pressure invocation, ordering before summarization, single targeted replacement, ≤5000 cp result, pressure relief, no provider errors.
**Limits:** test threshold `0.03` (not production `0.8`); `context-overflow` path not tested; `compaction/end` carries a benign “summary not smaller” note. `[CONFIRMED]` / `[UNVERIFIED overflow]`

**Current state:** bundle installed (7 bundles); test session exists (`sessionIds` 14, 33 directories). **Pending:** archive test session (policy), remove bundle, restore profile hashes from `d2-backup-20261208-1047`.

---

## 12. Identified Problems (root causes)

| # | Problem | Root cause | Evidence | Confidence |
|---|---|---|---|---|
| P1 | 26,535 tokens constant tool cost | full schema array sent each request | audit + T14 ceiling | `[MEASURED]` |
| P2 | History dominated by tool results (83.8%) | results recorded in full until compaction; spill threshold (12,500 tok) is high | audit; spill README; live meters | `[MEASURED]`/`[CONFIRMED]` |
| P3 | Baseline duplication (up to 4 copies) | identity-keyed dedup without eviction of previous copy | `dsh-memory` code, T10/T11 | `[CONFIRMED]` |
| P4 | `progress` and memory text bloat | full restatement on state changes | audits | `[MEASURED]` |
| P5 | `400 Prompt is too long` on model switch | undeclared `contextWindow` → adapter default 1,000,000 | OmniRouter audit | `[CONFIRMED]` |
| P6 | Groq rejects 135 tools | provider cap 128; no per-provider filtering | Groq audit; T15 | `[CONFIRMED]` |
| P7 | Manual `/compact` does not prune | `compactNow` bypasses pruner | code line `:1002+` | `[CONFIRMED]` |
| P8 | Pruner only on pressure/overflow | intentional design; pressure threshold 0.8 unreachable in practice | code | `[CONFIRMED]` |
| P9 | Session deletion leaves registry/caches | no delete API; live host recreates caches | cleanup experiment | `[CONFIRMED]` |
| P10 | Tools stats misread as “unused = remove” | audit does not prove necessity | analysis | `[INFERENCE]` |

---

## 13. Target Architecture (proposals, not implemented)

```
              ┌───────────────────────────────┐
              │  Context Budget Controller     │  (diagnostics + guards)
              │  surface + system + tools + R  │
              └──────────────┬────────────────┘
                             │
   ┌─────────────────────────┼─────────────────────────┐
   │                         │                         │
Tools layer            History layer              Memory layer
(selective schemas,    (spill ↓ + pruner,         (single baseline +
 deferLoading,          surfaceOp replace,        delta, manifest,
 route support)         originals kept)           recall budget)
   │                         │                         │
   └─────────────┬───────────┴───────────┬─────────────┘
                 │                       │
        Model Router Guard        Session/Registry
        (window registry,         (archive-first,
         pre-switch check)         no live deletes)
```

Directions:

- **A. Tools:** keep 135; research task-aware schema delivery (`deferLoading`, `toolUpdate` route capabilities). Do not adopt `restrict` as a permanent solution. `[PROPOSAL]`
- **B. History:** enable the proven pruner on the real pressure path and/or lower spill threshold; both keep originals. `[PROPOSAL]`
- **C. Memory:** single baseline + short delta; old versions remain in journal; replace via `surfaceOp: replace` with `sourceEventSeqs` linking. `[PROPOSAL]`
- **D. Progress:** shorter structured state (task/phase/blockers/next), no duplicated historical text. `[PROPOSAL]`
- **E. Models:** window registry with declared real values; pre-switch compatibility check; refuse when unknown. `[PROPOSAL]`
- **F. Diagnostics:** a read-only status tool reporting surface/tools/history/memory duplicates/remaining headroom/switch readiness with reasons. `[PROPOSAL]`

---

## 14. Proposed Code Changes (files, integration points, risks)

### D3 — baseline dedup (memory)

- File: `C:\Users\Andrey\dsh-plugins\dsh-memory\lib\index.js` (current 793 lines; B1 patch already applied at `:610`).
- Integration: pre-step baseline injection + `state_update` handler; detect an existing baseline on `agent.session.surface.nodes` and emit a short delta instead of a full copy; replacement must use `surfaceOp: replace` pointing at the old baseline seq (`sourceEventSeqs`).
- Risk: breaking manifest/compaction detection (T10 logic); replay must accept the replace.
- Tests: unit tests for dedup decisions; live session with two `state_update`s; restart; verify 1 baseline, 0 lost state.
- Rollback: restore `index.js` from `.bak-b1-…`; restart.

### D4 — history automation (spill)

- File: `C:\Users\Andrey\.dsh\profiles\desktop\cordis.patch.yml` (one override).
- Change: `- id: spill-policy` / `config: {maxInlineTokens: 2500}` (id is unique; base has only this field). `[CONFIRMED uniqueness]`
- Risk: reading originals requires explicit `read`; test that recovery works.
- Rollback: restore `maxInlineTokens: 12500` (or the patch backup).

### D5 — model window registry

- Files: profile patch model declarations (`contextWindow` per target) + a pre-switch guard in the agent/client path (or a plugin service that refuses switch if the target window is missing).
- Risk: stale registry vs provider reality; mitigate by refusing rather than guessing.
- Tests: switch to a model with declared window; switch to an unknown window (expect refusal, no 400).

### D6 — selective tool delivery

- Research `deferLoading` + `toolUpdate` route capabilities; measure whether a route actually omits deferred declarations.
- Risk: `in-history` routes keep deferred declarations (no savings); on routes without `toolUpdate`, deferral is removed before sending.
- No changes to the tool set itself.

### D7 — safe model switch

- Sequence: measure surface → check target window − tools − system − reserve → if fits, allow; else refuse with numbers.
- Risk: user expectation of switching anyway; provide explicit override with confirmation.

---

## 15. Priorities

| Priority | Change | Problem | Expected effect | Risk | Depends on | Status |
|---|---|---|---|---|---|---|
| P0 | Roll back D2, archive test session | restore clean profile | profile = 6 bundles | low | approval | pending |
| P0 | Verify B1 patch behavior (resume/compact/clear) | stale baseline on resume | -1 baseline copy (est. ~1,000–2,500 chars) | medium | restart matrix | applied, unverified |
| P1 | D3 single-baseline dedup | 4 copies | est. -2,000–4,000 chars per write `[estimate]` | medium | B1, tests | proposed |
| P1 | D4 spill 12,500→2,500 | history growth | est. -10–14K chars on 16–23K results `[estimate]`; measured char model in §6 | medium | profile backup | spec ready, not applied |
| P2 | D5 window registry + pre-switch check | 400 too long | prevents failed switches | medium | model metadata | proposed |
| P2 | D6 selective schemas research | 26.5K constant | unknown; route-dependent | high | deferLoading audit | research |
| P3 | D7 switch protocol & diagnostics | switching | guardrails, no token savings guaranteed | low-medium | D5 | proposed |

All forecast numbers are **estimates**, not measured effects of the respective change.

---

## 16. Implementation Plan (independent stages)

**Stage 0 — hygiene (pending):** archive `69752980`; remove `d2-compaction-test`; restore `cordis.patch.yml`/`package.json`/`pnpm-lock.yaml` from `временное/d2-backup-20261208-1047`; verify all three SHA-256; restart; confirm 6 bundles and 135 tools.

**Stage 1 — B1 verification:** with the existing B1 patch, run the matrix: new session (resume), `/compact`, restart; count baselines on surface; if duplication persists, design D3.

**Stage 2 — D3:** write tests first; implement single-baseline + delta with `surfaceOp: replace`; test in a dedicated session; verify: one baseline, state intact, replay OK, restart OK; rollback by file copy.

**Stage 3 — D4:** profile backup; apply one-line spill override; new session with a 20K+ char tool result; verify head/tail replacement, spill file, `read` recovery, tools unchanged (135/26,535); rollback by restoring the backup.

**Stage 4 — D5:** add declared windows; implement refusal for unknown windows; test switch to a small-window model with a large surface (expect refusal with numbers); test a valid switch.

**Stage 5 — D6 research:** read `deferLoading` implementation; test on two routes (`deepseek-account`, `omnirouter`) whether declarations are omitted; decide whether it is worth productizing.

**Stage 6 — D7:** diagnostics + pre-switch protocol; acceptance: no 400 due to window mismatch; explicit numbers in the refusal message.

Each stage: backup → change → isolated session/preset → measurements → report → rollback or accept. Never combine two changes in one run.

---

## 17. Testing and Acceptance Criteria

| Test | Acceptance |
|---|---|
| Profile integrity | three SHA-256 match the pre-change backup (or documented new values) |
| Tool budget | tools = 135, `toolsTokens` = 26,535 on the standard route |
| Memory dedup | exactly 1 baseline node on surface after N state writes; content current; old copies remain in journal |
| Spill | oversized result replaced by head/tail+notice; path exists; `read` restores full text; short results untouched |
| Pruner (auto) | `compaction/prune` before `compaction/summary`; replacement ≤ 5000 cp; order verifiable by seq |
| Model switch | refuse when target window unknown/insufficient; no provider 400 |
| Recovery | restart loads the session; replay 0 errors; host appends its normal markers |
| Rollback | one command/file copy returns the profile to the exact previous SHA-256 |

---

## 18. Risks and Rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| Memory dedup loses state | journal keeps all versions; replace event carries `sourceEventSeqs`; tests on surface replay | restore `dsh-memory/lib/index.js` backup; restart |
| Spill hides needed text | original file path in notice; `read`/`grep` recovery | restore `maxInlineTokens` |
| Model guard blocks legitimate switch | explicit override with confirmation | remove guard |
| Preset copy diverges from shipped standard | always generate from `standard.patch.yml`; never hand-edit; verify children diff | remove test bundle |
| Session cleanup leaves registry junk | archive-first; stop host before any physical delete; verify `workspace.json` and projcache | restore `workspace.json` backup |
| Restart-required state | stop at `restart-required`; never auto-restart | n/a |

---

## 19. Open Questions

1. Is `deferLoading` actually honored on the DeepSeek Messages route, or removed before sending?
2. Can memory replace a baseline event on the surface without breaking `pendingManifest` identity matching?
3. Which model windows are real for OmniRouter targets (need provider-confirmed values)?
4. Should `spill-policy` live in the Host or per-route (different routes may have very different windows)?
5. What is the minimal diagnostic surface for “switch readiness” that does not itself cost tokens?
6. Fate of `C:\Users\Andrey\dsh-plugins\dsh-tool-result-archive` (installed, never activated) — keep, disable, or remove? `[UNVERIFIED]`
7. Do we keep the D2 test preset as a reusable tool for future pruner regression tests (archived sessions only)?

---

## 20. Evidence Registry

| Source | What it proves | Date | Confidence |
|---|---|---|---|
| `Отчёты/Аудит-контекста-DSH.md` | 135 tools / 26,535 tokens / schema chars | 2026-12-07 | `[MEASURED]` |
| `Отчёты/Аудит-контекста-этап2.md` | 83.8% tool-result share; usage stats | 2026-12-07 | `[MEASURED]` |
| `Отчёты/Аудит-взаимодействия-memory-compaction.md` | memory/compaction interaction | 2026-12-07 | `[CONFIRMED]` |
| `Отчёты/Аудит-повторной-инъекции-dsh-memory.md` | baseline duplication root cause | 2026-12-07 | `[CONFIRMED]` |
| `Отчёты/Аудит-manifest-после-V1b.md` | manifest after restart | 2026-12-07 | `[CONFIRMED]` |
| `Отчёты/T10-*`, `План-pendingManifest.md`, `Фаза1/2-*.md` | compaction/manifest behavior | 2026-12-07 | `[CONFIRMED]` |
| `Отчёты/T11-результат.md` | session isolation | 2026-12-07 | `[CONFIRMED]` |
| `Отчёты/T14-результат.md` | 55 tools / 12,549 tokens with deny mask | 2026-12-08 | `[MEASURED]` |
| `Отчёты/T15-результат.md` | live mask switching on DeepSeek only | 2026-12-08 | `[MEASURED]` |
| `Отчёты/D1-A-результат.md` | pruner mechanics, code points, reload | 2026-12-08 | `[CONFIRMED]` |
| `Отчёты/D2-спецификация.md`, `D2-результат.md` | automatic pressure pruner | 2026-12-08 | `[CONFIRMED]` |
| `Отчёты/Groq-tools-limit.md` | 128-tool limit | 2026-12-06 | `[CONFIRMED]` |
| `Отчёты/OmniRouter-контекстные-окна.md`, `Model-Registry.md` | windows, `count_tokens`, route formats | 2026-12-07 | `[CONFIRMED]` |
| `Отчёты/Spill-применение-отчёт.md` | spill replacement + recovery | 2026-12-07 | `[CONFIRMED]` |
| `Отчёты/Проект-оптимизации-памяти-и-истории.md` | measured base for M1/M2/M3 | 2026-12-08 | `[MEASURED]` |
| `Отчёты/M1-spill-спецификация.md` | spill override spec | 2026-12-08 | `[PROPOSAL]` |
| `app.asar/dsh/node_modules/@deepseek-ai/dsh-compaction-tool-result-pruner/src/index.ts:136-182` | `pruneSession` sync, events, replace | local build | `[CONFIRMED]` |
| `.../dsh-compaction-basic/lib/index.js:932-1002`, `src/config.ts:20-204` | trigger paths, thresholds | local build | `[CONFIRMED]` |
| `.../dsh-session/lib/index.js:332,360,367-370,397-411,1650` | surface validation | local build | `[CONFIRMED]` |
| `.../cordis-plugin-include/src/patch.ts:47-109` | patch-by-id semantics | local build | `[CONFIRMED]` |
| `.../dsh-spill-policy/README.md:12,43,49,57` | spill semantics | local build | `[CONFIRMED]` |
| `~/.dsh/storages/workspace.json` | session registry, archive list | live | `[MEASURED]` |
| `~/.dsh/sessions/.../session.v4.jsonl.zstd` | journals for D1-A/D2/T14/T15 | live | `[MEASURED]` |

Inventory note: the `Отчёты` folder contains **340 files**; **68** are DSH-project-related (name filter) and were reviewed for this report; the rest belong to unrelated library/photo work and are out of scope.

---

# Instruction for a New AI Agent: How to Continue and Apply Changes

## I.1. Restoring context

1. Read this report fully.
2. Verify the running Harness version (`0.2.2-rc.5`) and the app checkout.
3. Check profile SHA-256 for `cordis.patch.yml`, `package.json`, `pnpm-lock.yaml` in `~/.dsh/profiles/desktop/`.
4. List installed bundles (should be 6 after D2 rollback; D2 bundle may still be present until rollback is approved).
5. Check tools count and budget: expect 135 / 26,535 on `standard`.
6. Check active and archived sessions: `workspace.json` (`sessionIds`, `archivedSessionIds`) and session directories.
7. Read the latest report files to find unfinished experiments (D2 install/rollback state, B1 verification, M1 spec).

## I.2. Safety rules

- Do not change the working profile without explicit approval.
- Do not install bundles without approval.
- Do not delete sessions; use **Archive**. Physical deletion only with separate approval and with the host stopped.
- Preserve original journals; never edit session files.
- Back up before every change; verify SHA-256 before and after.
- One experiment at a time; never mix D3/D4/D5 changes.
- Stop at each approval gate.
- Never reduce `contextWindow` artificially; never assume a route window when it is not declared.

## I.3. Continuation sequence (actual status)

1. **Check whether D2 is installed.** If installed: ask approval to archive test session `69752980` and roll back the bundle (restore from `временное/d2-backup-20261208-1047`), verify SHAs.
2. If D2 were not installed: request approval to install `dsh-d2-compaction-test`.
3. Run the D2 scenario only on the test preset `d2-base`.
4. Verify automatic pressure trigger: `compaction/prune` before `compaction/summary`, replacement ≤5000 cp.
5. Archive the test session after completion (never delete).
6. Record results in the report and memory.
7. Start **D3**: baseline dedup — first verify B1 behavior (resume/compact/clear), then design the single-baseline replacement.
8. Implement and test D3 in an isolated session; keep old copies in journal.
9. Research **D6** (selective schema delivery) without removing tools.
10. Implement **D5** (window registry + pre-switch check).
11. Run integration tests.
12. Prepare the final change spec and apply to the working profile only after approval.

## I.4. Working format

**Research → evidence → technical proposal → approval → backup → change → test → report → rollback or accept.**

No hidden changes. No assumptions that approval was given. No deletion by default. Every claim must carry a source and a confidence label.

## I.5. First request for the new user (copy-paste text)

> «Изучи файл HARNESS-FULL-TECHNICAL-REPORT.md полностью. Восстанови контекст проекта, проверь актуальное состояние локального Harness и сопоставь его с отчётом. Не изменяй файлы, настройки, профиль, бандлы и сессии. Сначала предоставь отчёт о расхождениях между документированным и фактическим состоянием. Затем предложи следующий технический этап с конкретными файлами, рисками, критериями приёмки и планом отката. Дождись моего разрешения перед любыми изменениями».
