# B1 — delta instead of a repeated memory baseline

**Date:** 2026-12-08 · **Status:** experiment complete, **production rollout NOT AUTHORIZED**
**Plugin:** `dsh-project-memory` (installed build) · **Profile / working config untouched.**

---

## 1. Hypothesis

If the previous baseline is still visible on the session surface (not shadowed by compaction), the plugin can send only the difference between the previous and current versions instead of repeating the whole baseline.

A full baseline is kept in every uncertainty: first request, lost surface (compaction, clear), restart when the surface check cannot confirm a baseline, any delta-composition error, and any delta that is not smaller than 50 % of the full text.

## 2. What was established before the experiment (proven from the installed code)

| Statement | Evidence |
|---|---|
| `surfaceHasBaseline(agent, identity)` matches the **exact** identity | `lib/inject.js:146-162` |
| `identity` = hash of `{projectId, git, stateRev, documentHashes}` | `lib/inject.js:97-102` |
| Therefore every `stateRev` change or document-index rebuild forces a full baseline re-send even when the old one is visible | code + 9 measured cases |
| `FORM_DELTA` exists but is dead: `composePayload` always composes the full text, and injection is allowed only for `form === BASELINE` | `inject.js:265-293`, `index.js:716` |
| 9 of 12 baselines in the measured session were sent while the previous baseline was still visible | evidence table below |
| Text change between consecutive baselines: 0–171 characters (0–7.8 %) | line comparison |

### Historical pairs (measured on one working session, 34 requests)

| Transition | rev | Changed chars | Share | Category |
|---|---|---|---|---|
| 11→121 | 28→29 | 154 | 3.6 % | first → candidate |
| 121→128 | 29→30 | 154 | 3.5 % | candidate |
| 128→135 | 30→31 | 154 | 3.5 % | candidate |
| 135→190 | 31→31 | 0 | 0 % | **necessary** (shadowed by summary seq 179) |
| 190→944 | 31→32 | 32 | 0.7 % | candidate |
| 944→1557 | 32→32 | **0** | 0 % | identity changed only because `documentHashes` changed |
| 1557→2739 | 32→33 | 32 | 0.7 % | candidate |
| 2739→2829 | 33→34 | 63 | 1.4 % | candidate |
| 2829→3783 | 34→34 | 0 | 0 % | **necessary** (shadowed by summary seq 3778) |
| 3783→4391 | 34→35 | 63 | 1.4 % | candidate |
| 4391→4885 | 35→36 | 171 | 3.9 % | candidate |

Cost of the nine candidates: 39,205 chars ≈ **9,801 tokens**.

## 3. Prototype (offline, read-only)

The delta is an ordered `keep/del/add` line stream. Replaying it against the previous text reproduces the current text **exactly** (verified before any delta is returned).

| Metric | Value |
|---|---|
| Historical transitions | 11 |
| Exact reconstructions | **11 / 11** |
| Full text volume | 47,927 chars |
| Delta volume | **1,705 chars** |
| Reduction | **96.4 %** |
| Assertions | **43, zero failures** |

Fallback rules exercised by the test bench: no previous text → baseline; previous not on surface → baseline; empty current → no message; error/threshold 0 → baseline; a small text where the delta is not smaller than half → baseline; determinism (same input → same text and stats).

## 4. Live stand (temporary copy of the plugin, rolled back afterwards)

The stand used a copy of the plugin with the delta composer ported into `lib/delta.js`, a per-session cache of the last full text, and `baselineTextHash` stamped into every injection's `source`.

| seq | Time (UTC) | Form | Chars | Reason |
|---|---|---|---|---|
| 5426 | 19:53:51 | `baseline` | 4,362 | after restart, in-process cache empty → fallback |
| 5441 | 19:54:02 | **`delta`** | **316** | state change while the previous baseline was visible |
| 5474 | 19:54:57 | `baseline` | 4,362 | another restart → fallback |

The delta contained exactly the changed lines:

```
-state: rev 37, staleness unknown
+state: rev 38, staleness unknown
```

316 / 4,362 = **7.2 %** of one injection (≈4,046 chars ≈ 1,011 tokens saved on that step).

## 5. Compaction recovery

| Event | seq | Time | Form | Content hash | Chars |
|---|---|---|---|---|---|
| baseline after restart (cache filled) | 1416 | 19:58:12 | `baseline` | `b24df6d5…` | 4,362 |
| compaction | 1432–1436 | — | — | — | — |
| baseline after compaction | **1445** | 19:58:38 | **`baseline`** | `b24df6d5…` | 4,362 |
| manifest (loss detector) | 1446 | 19:58:38 | `memory-manifest` | — | 858 |

- **No delta was sent** after compaction (`deltaCount = 0`): the hash check could not find the shadowed baseline.
- The post-compaction baseline text was **byte-identical** to the pre-compaction one; `task: D1-A … active / d1-rollback-pending`, `state: rev 40`, invariants and decisions all present.

## 6. Design constraints derived from the stand

1. **Single responsibility:** the delta lives only in `lib/delta.js` (`lineOps`, `applyOps`, `composeDeltaPayload`, `textHash`); `inject.js` only transports `baselineTextHash` and exposes `surfaceHasBaselineTextHash`; `index.js` chooses the form.
2. **Exact-text verification:** `surfaceHasAnyBaseline` proves only that *some* baseline is visible. A delta computed from revision 37 must not be applied on top of revision 36, so the decision requires a baseline on the surface **with the same content hash**. Every injection stamps that hash into `source`.
3. **Never a silent pass:** an incomplete mask/partial injection is logged as `verify-failed` and `applied` is reset; the next `tools/change`/step retries.
4. **Fallback is the default:** every uncertainty sends the full baseline.

## 7. Acceptance criteria used

PASS requires all of:
1. the delta contains every change relative to the previous baseline (verified by reconstruction: result equals the current baseline byte-for-byte);
2. unchanged fields are not lost — the task is readable after a delta exactly as after a full baseline (`task`, `progress`, `next`, `blockers`);
3. after compaction a full baseline is sent and the task is restored;
4. after restart the task is readable without depending on an unavailable old message;
5. any error/unknown version → full baseline;
6. the same input yields the same result.

FAIL if any changed field is missing, an old value stays current, or context is lost after compaction/restart.

## 8. Metrics recorded per step

previous and new `identity`; whether the previous baseline was on the surface; why the form was chosen; full baseline and composed delta texts; sizes in characters and `source.tokens`; the result of the task-restoration check. Economy and restoration correctness are tracked **separately** — economy never compensates for lost context.

## 9. Estimate vs result

The per-session estimate of ≈9,400 tokens saved (≈276 tokens/request) is based on the measured 9 candidates of one session. It remains an **estimate**; the measured result is the single injection of 316 vs 4,362 chars and the byte-identical recovery after compaction.

## 10. Status

`prototype PASS; live delta PASS (1 case); restart fallback PASS (2 cases); compaction recovery PASS (1 case); task-state equivalence PROVEN (byte-identical baseline); production rollout NOT AUTHORIZED.`

Reverted after the stand: profile `package.json` restored, the plugin copy is an inert artifact on disk, and the working `dsh-memory` files were never modified.
