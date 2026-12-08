# D — specification: pruner 5000/3500/1000 for preset instance

**Date:** 08.12.2026  
**Status:** read-only. Files and settings have not changed.  
**Goal:** Lower the configuration of the preset instance `tool-result-pruner` to `thresholdChars 5000 / headChars 3500 / tailChars 1000`. The Host instance is not touched.  
**Trigger:** one manual `/compact` (without artificial changes to `contextWindow`).  

---

## 1. What is already working (snapshot)

| Component | Where | Config |
|---|---|---|
| `token-meter` | `dsh-base/cordis.patch.yml:352-353` (Host) | — |
| `compaction-basic` | `dsh-base:355-356` (Host) and in the preset | — |
| `command-compact` | `dsh-base:360-361` | — |
| `tool-result-pruner` (Host) | `dsh-base:434-439` | 8192 / 4096 / 1024 |
| `tool-result-pruner` (preset) | `standard.patch.yml:83-87` | 8192 / 4096 / 1024 |
| `image-offload` | `dsh-base:441+` | — |
| `spill-policy` | `dsh-base:424-427` | `maxInlineTokens: 12500` |

Pruner — service `toolResultPruner` with `static inject = ['tokenMeter']` (`pruner-index.ts:39-41`), writes `compaction/prune` with `shadowedTokenCount` (`:160-163`). The `compaction` group in the preset has `isolate: { compaction: true, toolResultPruner: true }` — meaning the preset instance applies to sessions of the standard preset.

## 2. Key question: Can the preset instance be addressed with a point patch

Patch layer syntax (profile/bundle) — `cordis-plugin-include/src/patch.ts`:

| Fact | Lines |
|---|---|
| The patch searches for an entry by `id` **including nested groups** (`buildMap` recursively) | `patch.ts:52-59` |
| For non-insert patches, fields are shallowly replaced: `target[key] = value` | `:102-105` |
| Insert with `id` of a group appends children to its `config` | `:65-83` |

Conclusion: `- id: tool-result-pruner` + `config: {...}` **will find** the nested entry. However:

> `entryMap` is unique by `id`, duplicates are overwritten by the last encountered one (`:51-59`). The `tool-result-pruner` ID repeats in `dsh-base` (Host) and **each** preset (standard, cordis, etc.).

Statically, it's impossible to definitively prove which instance will be modified: it depends on the traversal order, which includes the Host line and several presets. A point patch by `id` — **is unsafe**.

According to your condition: «if it is not possible to unambiguously confirm that the override has entered the isolated instance — the test is not run». This condition **is not met** → a direct patch of the profile is not proposed.

## 3. Unambiguous way without alternatives: test preset

Schema already tested in T14/T15:

1. Bundle `d1-pruner-test` with preset `d1-base` — **copy of children standard** (generator, byte-by-byte), with one change: `tool-result-pruner.config` = `5000 / 3500 / 1000`.
2. Installation via `plugin_manager` (`link:`), HMR.
3. Session with preset `d1-base`; one large tool result; one manual `/compact`.
4. Measurements from the log.
5. Session removal → bundle removal → verification of three profile files with the backup.

Why this is unambiguous: the config is set directly in **its** preset, without collision with Host/other presets.

Known risks of the copy (from T14/T15): the copy of children is mounted, but `skill-filesystem` with `!!js baseUrl` may not start in a foreign bundle — for D this is insignificant (we check compaction, not skills).

## 4. What is measured (your list, refined)

| # | Metric | How |
|---|---|---|
| 1 | Profile before change | `header.tools`, `toolsTokens`, SHA of the profile |
| 2 | Sizes of long results before | active `tool/result` > 5000 symbols, top-5 |
| 3 | Pruner trigger | event `compaction/prune` in the log (with `shadowedTokenCount`) |
| 4 | Size after trimming | new `tool/result` with `surfaceOp: replace`, text length ≤ 5000; beginning 3500 + marker + tail 1000 |
| 5 | Token recalculation | `tokenMeter` before/after; `compaction/summary` may not appear if pressure is already gone |
| 6 | Original integrity | original `tool/result` remains in the log (append-only), new references via `sourceEventSeqs` |
| 7 | Short results | untouched (≤ 5000 symbols without changes) |

Success criterion: `compaction/prune` exists, replacement has `replace`, length of trimmed result ≤ 5000, original in the log, short results untouched, no errors.

## 5. If the pruner did not trigger

Lack of pruning in the absence of compaction is not a defect. Check specifically: `/compact` was started (`compaction/start`), pressure was present, pruner should have time before summarization. If `compaction/start` exists, but `compaction/prune` is missing — this is a real negative result (analyze by config and order in the group).

## 6. Security and Rollback

| Step | Action |
|---|---|
| before | backup `cordis.patch.yml`, `package.json`, `pnpm-lock.yaml`; SHA-256 |
| during | do not change provider/model; do not touch Host-config; do not touch other bundles |
| after | delete session → remove bundle → remove node_modules link → restore `cordis.patch.yml` if needed (remember `agent-default-model`!) → verify three SHA |
| report | `Reports\D-result.md` with actual sizes |

## 7. Trigger: manual `/compact` is not suitable (verified by code)

After your fix, I checked `dsh-compaction-basic` — you're right, and here's the exact mechanics:

| Path | Triggers pruner | Condition |
|---|---|---|
| **`compactNow`** (manual `/compact`, `compaction-basic.js:1002+`) | **NO** — immediately selects a range and calls `compactSurfaceRegion`, pruner is not mentioned | — |
| **`pressure`** (auto, `:954-961`) | yes, but **after** checking `measurement.totalTokens < spec.thresholdTokens → return null` | surface ≥ 0.8 × window ≈ **838 861 tokens** at window 1 048 576 |
| **`context-overflow`** (provider reported overflow, `:937-938`) | yes, **unconditionally** (`pruneSession` immediately) | requires real provider rejection by size |

Conclusion: **one manual `/compact` will not trigger pruner**. To verify 5000/3500/1000 configuration, one of two pressure/overflow triggers, or direct service call is needed.

### 7.1. Checking Options /think

| Variant | Essence | Rating |
|---|---|---|
| **A. Direct service call** | test plugin **inside `compaction`-group** of preset (`isolate.toolResultPruner: true`) injects `toolResultPruner` and via tool `d1_prune` calls `pruneSession(session)` | definitively checks config and replacement mechanics; **does not** check «pruner during real compaction»; isolation is proven by self-check (see 8.1) |
| **B. Wait for auto-pressure** | keep preset mounted and wait until session reaches 838K tokens | slow and expensive; not in this experiment |
| **C. Force overflow** | huge surface → 400 from provider → retry with pruning | risky, expensive, distorts measurement |
| **D. Lower `contextWindow`** | auto-threshold becomes reachable | **Prohibited** by your decision |

Your prohibition on changing `contextWindow` and prohibiting substitution of successful results leaves only **A** (if we want to check the configuration specifically) or defer D to real compaction in future sessions.

## 8. Corrected order (for variant A)

1. Test bundle `d1-pruner-test`: preset `d1-base` (copy of `standard`), pruner **5000/3500/1000**, in the same `compaction`-group — plugin `d1-prune` with direct call tool. Plugin is mounted as **child of `compaction`-group** to get isolated `toolResultPruner`, not Host service.
2. Backup three profile files, SHA-256.
3. Bundle installation (`link:`), HMR.
4. Session with `d1-base`; get tool result > 5000 characters (e.g., `pwsh` with long output).
5. Fix: `measure()` before, active `tool/result` and their sizes.
6. Call `d1_prune` (direct call `pruneSession`).
7. Check: `compaction/prune` with `shadowedTokenCount`, new `tool/result` c `surfaceOp: replace`, length ≤ 5000 (3500 + marker + 1000), original in log, short results untouched, `measure()` after.
8. Rollback: session → bundle → link → SHA profile verification.

If variant A is unsatisfactory (does not check real trigger) — D is deferred, and test is run passively in future long session during first real compaction.

### 8.1. Mandatory isolation check (your clarification) /think

The `d1-prune` plugin is mounted as a **child of the `compaction`-group**. The group has `isolate: { compaction: true, toolResultPruner: true }`, so `inject: ['toolResultPruner']` in this scope should provide an **isolated** instance of `d1-base`, not the Host service from `dsh-base`.

Three independent proofs, all mandatory:

| # | Proof | How | Failure |
|---|---|---|---|
| 1 | **Configuration self-report** | the tool returns `pruner.config.thresholdChars`; `d1-base` must have **5000**, Host — 8192 | if 8192 was returned → test is invalid, marked as "Host service received" |
| 2 | **Hard guard** | the tool refuses to truncate (returns `ok:false`) if `thresholdChars !== 5000` | guarantees that Host behavior cannot be accidentally issued as success |
| 3 | **Boundary effect** | result ~6000 characters: pruner 5000 must truncate, Host 8192 — must not | absence of `compaction/prune` at 5000-config = real negative result |

Additionally, `sourceEventSeqs` of replacement and `shadowedTokenCount` from `compaction/prune` are written to the report — by these you can see that the replacement occurred exactly through the service.

### 8.2. Measurement in Unicode code points (your clarification 1)

Pruner calculates length via `Array.from(text).length` (`pruner-config.ts:27-29` — `codePointLength`), not via `String.length`. Therefore:

- all length checks in the report are considered **code points** (`Array.from(text).length`), not UTF-16 units;
- test results are built to make the difference measurable:
  - **A: ~6000 code points** (e.g., 5000 ASCII + 500 emojis → code points 5500, UTF-16 6000) — must be truncated at 5000 threshold;
  - **B: ~4900 code points, but >5000 UTF-16 units** (e.g., 4400 ASCII + 300 emojis → code points 4700, UTF-16 5000+) — must not be truncated; if truncated, the threshold was applied to UTF-16, not code points;
- in the report, both numbers are fixed for each result: `codePoints` and `utf16Length`.

### 8.3. Guard — necessary but not sufficient condition (clarification 2)

Checks 1–3 are recorded in the report **separately**, each with its own verdict:

| Check | Verdict |
|---|---|
| self-report `thresholdChars` | 5000 / 8192 / unread |
| guard (ok:false when ≠5000) | triggered / no |
| edge effect (A truncated, B not) | yes / no |

If the config is unread or the result is ambiguous — **the test stops without calling `pruneSession`** (`ok:false`, `stage:'abort'`), and this is recorded as «D1-A not executed», without substituting success.

### 8.4. Host Control Measurement (Host Clarification)

`header.tools` and `toolsTokens` **before and after** the test are included in the report — as a control for absence of side changes. This is a control, not proof of which service instance received the test plugin (the instances remain subject to checks 1–3).

## 9. Open Questions

1. Which trigger variant to choose: **A** (direct call, now) or **delay** until real compaction?
2. Host control: the session on the standard preset after the test should yield the same `tools`/`toolsTokens` as before — include in the report.
