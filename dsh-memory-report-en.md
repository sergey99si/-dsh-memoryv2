# Technical Report for the `dsh-memory` Developer

**Context overflow, history accumulation, and memory interaction with DeepSeek Harness**

**Date:** 2026-12-08
**Environment:** DeepSeek Harness `0.2.2-rc.5`, Windows 10, profile `desktop`
**Primary component in scope:** `C:\Users\Andrey\dsh-plugins\dsh-memory` (current `lib/index.js` — 986 lines)
**Adjacent area:** DeepSeek Harness and its system plugins (`dsh-session`, `dsh-compaction-basic`, `dsh-spill-policy`, `dsh-llm`)
**Confidence labels:** **[CONFIRMED]** code/executed test · **[MEASURED]** journal/meter · **[INFERENCE]** follows from confirmed facts · **[HYPOTHESIS]** · **[UNVERIFIED]**

---

## 1. Original problem

Practical complaint: during long sessions the session surface grew to hundreds of thousands of tokens. The investigated session showed **514,442 surface tokens**, of which history was about **511,000** `[MEASURED, audit 2026-12-07]`. After switching to a model with a smaller real window, the provider returned `400 Prompt is too long`.

Investigation showed several simultaneous causes:

| # | Factor | Role |
|---|---|---|
| 1 | `dsh-memory` injects baseline and memory-manifest **on every step**, repeating stale copies | dominant: **348,543 tokens (67.8%)** of the surface `[MEASURED]` |
| 2 | Tool results accumulate in history (`tool/result` share 83.8% of surface text) | secondary but large `[MEASURED]` |
| 3 | Tool schemas (135) are sent on every request — **26,535 tokens** | constant cost `[MEASURED]` |
| 4 | Some routes lack a real `contextWindow` → adapter assumes 1,000,000 and compaction never fires | cause of `400` on model switch `[CONFIRMED]` |
| 5 | Manual `/compact` does not call the pruner; pressure threshold 0.8 is practically unreachable | history is cleaned rarely `[CONFIRMED]` |

The task is not "shrink the memory file": it is to prevent uncontrolled context growth, eliminate memory duplication, preserve current state, and stay correct across compaction, replay, and model switches.

---

## 2. Scope and responsibility split

### 2.1 `dsh-memory`

- baseline construction and update algorithm;
- elimination of repeated injections;
- compact representation of current state;
- `memory-manifest` and post-compaction recovery;
- correct `state_update` handling;
- memory persistence/retrieval tests.

### 2.2 DeepSeek Harness

- overall context budget;
- tool-schema delivery;
- history storage and compaction;
- handling of large tool results;
- real model windows and pre-switch compatibility checks.

### 2.3 Shared area

- replacing the old baseline with a new one without losing state;
- `surfaceOp: replace` + `sourceEventSeqs`;
- compatibility with the journal, replay, restart, and compaction.

---

## 3. How `dsh-memory` works today (installed version code)

Key section — pre-step injection in `C:\Users\Andrey\dsh-plugins\dsh-memory\lib\index.js`:

| Lines | Purpose |
|---|---|
| `701` | `source = startSource.get(agent) ?? 'startup'` |
| `702` | `previous = delivered.get(key)` — last identity delivered by this process |
| `709` | `restarted = source === 'resume' \|\| 'clear' \|\| 'compact'` |
| `710` | `form = previous === undefined \|\| restarted \|\| previous !== snapshot.identity ? BASELINE : DELTA` |
| `715` | `alreadyDelivered = surfaceHasBaseline(agent, snapshot.identity)` — **dedup tied to identity** |
| `716-722` | if `form === BASELINE && !alreadyDelivered` → inject a full baseline |
| `731-752` | `pendingManifest`: restore manifest when baseline is lost from the surface |
| `768-794` | render and send the manifest; `delivered.set(key, identity)` on BASELINE |
| `891` | `recallIdentity(...)` — separate identity for recall injections |

Related functions in `lib/inject.js`:

| Lines | Function |
|---|---|
| `47-56` | `baselineIdentity() = sha256(projectId, branch, head, stateRev, hashes of all documents)` |
| `146-162` | `surfaceHasBaseline()` — scans `agent.session.surface.nodes` by `source.baselineIdentity` |
| `265-293` | `composePayload()` — builds the baseline text |
| `314-335` | `createInjectionMessage()` — `source: {kind:'project-memory', form, baselineIdentity, …}` |

`lib/core/state.js:165,181-188`: `state_update` accepts `decisions` only as an object `{text,…}`; strings are silently dropped (important for tests and memory migration).

**Consequence** `[CONFIRMED]`: identity changes on every `stateRev`/document/progress change. Dedup `surfaceHasBaseline(identity)` therefore permits a new full injection for each new identity, while old copies are never evicted from the surface.

---

## 4. Measurements

Source: `Отчёты/Аудит-повторной-инъекции-dsh-memory.md` (2026-12-07, live session) and `Аудит-manifest-после-V1b.md`.

### 4.1 Surface and memory share

| Metric | Value |
|---|---|
| Surface of the investigated session | **514,442 tokens** |
| Memory injections on the surface — total | **546 nodes, 659,310 chars, 348,543 tokens = 67.8%** |
| `project-memory/baseline` | **771** in history, **263** on surface (405,809 chars = 214,530 tok.) |
| `project-memory/memory-manifest` | **762** in history, **263** on surface (225,654 chars = 119,291 tok.) |
| `project-memory:recall` | 44 in history, **8** on surface (14,629 chars = 7,734 tok.) |
| `project-memory:proposal` | 156 in history, **12** on surface (13,218 chars = 6,988 tok.) |
| Unique `baselineIdentity` values | 17; one identity repeated **316 times** |
| Average injection cost | baseline **1,533 chars (811 tok.)**, manifest **857 chars (453 tok.)** |
| Per-step memory cost | **1,264 tokens** (baseline + manifest) |

The conversion ratio in that measurement was **1.892 chars/token** (514,442 tok. / 973,128 chars).

All numbers are **[MEASURED]**.

### 4.2 Historical values (before V1b)

- Earlier measurement: 222 baseline copies (~342,546 chars) + 222 manifests (~219,500 chars) ≈ 562,000 chars ≈ 297,000 tokens ≈ 58% of the surface. This is a **stale** snapshot; current figures are 263/263 and 67.8% `[MEASURED]`.
- The assumption "memory costs ≤700 tokens" is **disproven**: it counted a single injection rather than accumulated copies `[CONFIRMED]`.

### 4.3 Current live check (2026-12-08, 11:56)

| Metric | Value |
|---|---|
| `surfaceTokens` | **250,873** |
| `messageTokens` | 247,729 |
| `systemTokens` / `toolsTokens` | 3,144 / 26,535 |
| Session | `2840daa4…`, after 22 compactions (latest shadow: seq 69,086–71,979) |

Source: `~/.dsh/storages/session_projcache/sessions/session-2840daa4….json` `[MEASURED]`.

### 4.4 Harness contributions (context, outside dsh-memory)

| Metric | Value | Source |
|---|---|---|
| `tool/result` share of surface text | 83.8% | audit stage 2 |
| Tool schemas | 135 items, 105,988 chars, 26,535 tokens | `request/header`, audit |
| Spill threshold | `maxInlineTokens 12500` (~50k chars) | `dsh-base/cordis.patch.yml:424-427` |
| Pruner (Host) | 8192/4096/1024, invoked on pressure/overflow | `pruner-index.ts:136-182`, `compaction-basic.js:954-961` |
| Manual `/compact` | does **not** call the pruner | `compaction-basic.js:1002+` |

---

## 5. Root causes

| # | Cause | Mechanism | Evidence |
|---|---|---|---|
| C1 | **identity changes on every state update** | `baselineIdentity` includes `stateRev` and document hashes; any `state_update`/progress yields a new identity | `inject.js:47-56`; audit shows 17 unique identities across 771 injections |
| C2 | **dedup is keyed to identity, not to the presence of a baseline** | `alreadyDelivered = surfaceHasBaseline(agent, snapshot.identity)`; a new identity means "not delivered" → full injection | `index.js:715-716` |
| C3 | **old copies are never evicted** | injection is a plain `user/message` append; no replacement; compaction removes them only rarely (0.8 threshold) | audit: 263 active baselines |
| C4 | **`restarted` forces BASELINE form** | `form = … || restarted || …`; on `resume`/`compact`/`clear` the form is always BASELINE (V1b dedup only prevents resending the same identity) | `index.js:709-710`; `Аудит-manifest-после-V1b.md` |
| C5 | **manifest repeats** | `pendingManifest` restores a manifest when "baseline is lost"; the check is surface-based, but each new baseline changes the condition | `index.js:731-752`; 263 active manifests |
| C6 | **no injection-count guard** | no check like "the surface already holds N copies — do not inject" | code + measurements |
| C7 | **compaction does not help memory** | the pruner only touches `tool/result`; memory is `user/message`; a checkpoint clears it only on rare compactions | `pruner-index.ts:137-143` |

---

## 6. Experiments and evidence (summary)

| Experiment | What it proved | Source |
|---|---|---|
| T10 (2026-12-07) | compaction and `memory-manifest` work; manifest is keyed to `compactionId` | `T10-протокол.md`, `T10-результат.md`, `План-pendingManifest.md` |
| T11 (2026-12-07) | new-session isolation; baseline duplication reproduces | `T11-результат.md` |
| Injection audit (2026-12-07) | 771 baseline / 762 manifest in history; 263/263 on the surface; 67.8% memory | `Аудит-повторной-инъекции-dsh-memory.md` |
| V1b (2026-12-07) | `alreadyDelivered` no longer depends on `restarted`; identity-based dedup works but does not fix C1/C3 | `Аудит-manifest-после-V1b.md` |
| B1 (2026-12-07 22:23) | edits `index.js:610`: manifest only on `compact/clear`; live matrix still pending | backup `index.js.bak-b1-20261207-222302` |
| T14 (2026-12-08) | 135→55 tools, 26,535→12,549 tokens (deny mask); reversible | `T14-результат.md` |
| T15 (2026-12-08) | live mask switching, applied from the next step | `T15-результат.md` |
| D1-A (2026-12-08) | isolated pruner 5000/3500/1000; 4 `tool/result` replacements; code points; originals preserved; reload OK | `D1-A-результат.md` |
| D2 (2026-12-08) | automatic pressure invocation of the pruner **before** summarization; 23,431→4,539 cp | `D2-результат.md` |
| Session cleanup + restart (2026-12-08) | `workspace.json` registry; projcache recreated by a live host; control restart passed | `del-sessions-backup-20261208-1032`, registry journal |

---

## 7. Confidence classification

**[CONFIRMED by code/test]**
- `pruneSession` is synchronous, replaces `tool/result` via `surfaceOp: replace` + `sourceEventSeqs`, and preserves originals (`pruner-index.ts:136-182`).
- Manual `/compact` does not call the pruner (`compaction-basic.js:1002+`); pressure does, after the threshold (`:954-961`); overflow does, unconditionally (`:937-938`).
- Replacing a `user/message` on the surface is allowed; restrictions apply only to `tool/result` (content-only) and node 0 (`system/message` only) — `session-lib.js:394-424`.
- `session.append` requires only a `SessionStore` (`session-lib.js:1650`); there is no open-turn check.
- `workspace.json` is the session registry; no delete API exists.

**[MEASURED]**
- 514,442 surface tokens; 263 baseline + 263 manifest; 348,543 tokens of memory (67.8%); 771/762 in history; 17 identities, one repeated 316 times.
- 135 tools = 26,535 tokens; `tool/result` = 83.8% of surface text.
- Current session: surface 250,873, messages 247,729.

**[HYPOTHESIS]**
- Replacing a baseline via `surfaceOp: replace` will not break `pendingManifest` logic or replay (the replacement mechanics for `user/message` are valid by code, but integration with the manifest has not been tested).
- Shortening `progress` yields a proportional reduction of baseline size.

**[UNVERIFIED]**
- B1 behavior across the full `resume/compact/clear` matrix (the edit is applied; the live test is not finished).
- Replacing a baseline in a session that already holds 263 copies (bulk cleanup after the fact).
- The effect of presence-based dedup on different `source` forms (`startup/resume/compact/clear`).

---

## 8. Proposals for `dsh-memory`

### P1 (critical). Dedup by presence, not by identity

```js
// index.js:715 (current)
const alreadyDelivered = surfaceHasBaseline(agent, snapshot.identity)
// proposed
const alreadyDelivered = surfaceHasAnyBaseline(agent)
```

`surfaceHasAnyBaseline()` already exists in `inject.js` (used by the manifest branch at `:733`). With it, a new identity no longer triggers a repeated baseline; instead a short DELTA is injected `[PROPOSAL]`.

**Risk:** if the surface lost its baseline (compaction/clear), `surfaceHasAnyBaseline` returns false and the injection happens — which is the desired behavior.

### P2 (critical). DELTA instead of a full baseline

- On `stateRev`/progress change, inject not the full baseline (1,533 chars / 811 tok.) but a delta: `task.phase`, `blockers`, `next` (≤ 300–500 chars) with `form: 'delta'`.
- Keep only a short "header" in the baseline: project id, task, phase, 3–5 next items, blockers `[PROPOSAL]`.
- **Effect (estimate):** memory step 1,264 → ~450–600 tokens; with 263 copies the saving applies only to new injections (old copies do not disappear retroactively).

### P3 (critical). Replace the old baseline instead of appending a new one

- The mechanics are allowed: `agent.session.append('user/message', {content, source}, {surfaceOp: {op:'replace', startSeq, endSeq}, sourceEventSeqs:[oldSeq]})` `[CONFIRMED by session-lib.js:394-424]`.
- Requirements: `sourceEventSeqs` must cover every shadowed node (`session-lib.js:332`); the range must exist in the current surface (`:367-370`).
- The old baseline remains in the append-only journal; replay is safe (proven by pruner replacements in D1-A/D2).
- **Risk:** the manifest looks for a baseline by `baselineIdentity`; after replacement the new identity must be carried by the replacement, otherwise `pendingManifest` may conclude the baseline was lost. Testing is mandatory.

### P4. Manifest idempotence

- Before rendering, check for a manifest of the **same** `compactionId`/`episodeId` on the surface; do not send it again.
- In the "restore" branch, allow at most one manifest per episode.

### P5. Injection-count guard

- If the surface already holds ≥ 2 baselines or ≥ 2 manifests — do not inject; log a warning with the numbers.
- This does not cure accumulation, but it stops a runaway during failures.

### P6. Compact `progress`

- Cap `progress.summary` (e.g., ≤ 600 chars); keep change history as separate revisions rather than full text in every baseline copy.
- `state_update` normalizes `decisions` only as an object — document this and cover it with tests.

### Tests

1. Unit: identity changes N times → exactly 1 baseline on the surface.
2. Unit: `restarted` (resume/compact/clear) → no duplicate when a baseline exists; injects when it is absent.
3. Integration: `state_update` × 3 in a live session → 1 baseline, ≤ 1 manifest per episode.
4. Integration: after compaction the baseline is replaced/restored; replay and restart are clean.
5. Regression: the T10 scenario (compaction + manifest) passes.

---

## 9. Outside `dsh-memory` (Harness)

| Area | Fact | Proposal |
|---|---|---|
| Constant tool budget | 26,535 tokens, 135 schemas | do not shrink; research `deferLoading`/selective delivery |
| Tool-result history | 83.8% of text | lower `spill-policy.maxInlineTokens` 12,500 → 2,500 (M1); pruner on the pressure path is proven (D2) |
| Model windows | `400 Prompt is too long` when the window is undeclared | window registry + pre-check `surface + system + tools + reserve ≤ window`; refuse when the window is unknown |
| Groq | 128-tool provider limit | do not use Groq as an executor with the full set; route without tools |
| Session deletion | no API; registry `workspace.json` | Archive by default; physical delete only with the host stopped and with approval |

---

## 10. Shared area (needs agreement with the Harness team)

1. **Replacing `user/message`** on the surface: the rules allow it (except node 0 and `tool/result`), but it must be confirmed that compaction ranges and `sourceEventSeqs` do not conflict with `pendingManifest`.
2. **Event ordering:** the baseline replacement must happen **before** the next step's `request/header`; pre-step is the right point.
3. **Replay:** the replacement must not break the v4 reader (D1-A showed it loads cleanly).
4. **Identity:** on replacement, store the new state's `baselineIdentity` so `surfaceHasBaseline` keeps working correctly.

---

## 11. Implementation plan for `dsh-memory`

| Stage | Action | Acceptance | Rollback |
|---|---|---|---|
| 0 | Back up `lib/index.js` + SHA-256; `node --check` | hashes recorded | — |
| 1 | P1 (dedup by presence) in a plugin test branch | exactly 1 baseline after 5 `state_update`s | restore the file |
| 2 | P2 (delta) + P4 (manifest idempotence) | memory step ≤ 600 tokens; ≤ 1 manifest per episode | restore the file |
| 3 | P3 (replace the old baseline) in a dedicated session | 1 baseline, original in the journal, replay OK | restore the file + new session |
| 4 | P5/P6 (guard + compact progress) | no injection runaway; baseline ≤ 900 chars | restore the file |
| 5 | Live check: compaction + restart | session loads, exactly one manifest | restore from backup |

Each stage runs in a dedicated session/preset, separate from Harness changes. Harness restart only with explicit approval.

---

## 12. Open questions

1. Is `surfaceHasAnyBaseline()` sufficient for dedup, or is a "baseline newer than state" check required?
2. How to remove the already-accumulated 263 copies: a one-time compaction, a replace script, or keep history and clean only new ones?
3. Is `surfaceOp: replace` for `user/message` compatible with the projection cache and `session-log-deepseek`?
4. What is the minimal baseline that still preserves long-task continuation (task/phase/next/blockers)?
5. Should `dsh-memory` know about `contextWindow` in order to skip injections when the surface is already near the limit?

---

## Appendix A. Evidence registry

| Source | What it confirms | Date |
|---|---|---|
| `Отчёты/Аудит-повторной-инъекции-dsh-memory.md` | 771/762 injections; 263/263 on surface; 348,543 tok. (67.8%); 17 identities; 316 repeats | 2026-12-07 |
| `Отчёты/Аудит-manifest-после-V1b.md` | lines 588-594, 610; source/restarted/form matrix | 2026-12-07 |
| `Отчёты/Аудит-контекста-DSH.md`, `Аудит-контекста-этап2.md` | 135 schemas / 26,535 tok.; 83.8% `tool/result` | 2026-12-07 |
| `Отчёты/T10-*`, `План-pendingManifest.md`, `Фаза1/2-*` | manifest by `compactionId`, flag via `session/event` | 2026-12-07 |
| `Отчёты/T11-результат.md` | session isolation | 2026-12-07 |
| `Отчёты/T14-результат.md` | 26,535→12,549 tok. with a deny mask | 2026-12-08 |
| `Отчёты/T15-результат.md` | live mask switching | 2026-12-08 |
| `Отчёты/D1-A-результат.md` | pruner 5000/3500/1000, 4 replacements, code points, reload | 2026-12-08 |
| `Отчёты/D2-результат.md` | automatic pressure prune before summarization | 2026-12-08 |
| `Отчёты/M1-spill-спецификация.md` | spill 12,500→2,500 (proposal) | 2026-12-08 |
| `dsh-memory/lib/index.js:701-722, 731-752, 891` | current baseline/manifest logic | installed version |
| `dsh-memory/lib/inject.js:47-56, 146-162, 265-293, 314-335` | identity, surfaceHasBaseline, compose, message | installed version |
| `dsh-session/lib/index.js:332, 367-370, 394-424, 1650` | replace/append rules | 0.2.2-rc.5 |
| `dsh-compaction-basic/lib/index.js:932-1002` | pressure/overflow/manual | 0.2.2-rc.5 |
| `dsh-compaction-tool-result-pruner/src/index.ts:136-182` | pruneSession | 0.2.2-rc.5 |
| `~/.dsh/storages/session_projcache/.../session-2840daa4….json` | surface 250,873 (11:56) | 2026-12-08 |

## Appendix B. Terms

- **baseline** — the full project-state representation injected by `dsh-memory` as a `user/message`.
- **delta** — a short state update instead of a full baseline.
- **memory-manifest** — an index of "what is where", tied to an episode/compaction.
- **identity** — hash of `(projectId, branch, head, stateRev, documents)`; changes on any state change.
- **surfaceOp: replace** — the built-in surface-node replacement mechanism that keeps the original in the journal.
- **compaction** — history summarization; the pruner runs only on pressure/overflow.
