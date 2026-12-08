# D1-A — Result: Preset pruner 5000/3500/1000

**Date:** 08.12.2026  
**Session:** `session-b787e0f4-d23d-49a1-8f0c-1de2e6ad351b`  
**Preset:** `d1-base` (copy of standard + `d1-prune` in compaction-group)  
**Provider:** `deepseek-account` · **Model:** `deepseek-flash` · **Route:** DeepSeek Messages API  
**Verdict:** ✅ **D1-A PASSED** — configuration and replacement mechanics confirmed by direct call to `pruneSession`.  
**Boundary:** this is **not** confirmation of automatic compaction; manual `/compact` pruner does not trigger (verified by code).

---

## 1. Service Isolation — Proven

`d1_prune` (all 4 calls) returned:

```json
{"config":{"thresholdChars":5000,"headChars":3500,"tailChars":1000}, ...}
```

This is **preset** instance: Host configuration — `8192/4096/1024`. Guard (`thresholdChars === 5000`) did not trigger failure — meaning plugin received exactly isolated service `d1-base`.

## 2. `pruneSession` Runs and Results

| Call | Result Seq | Pruned | charsRemoved |
|---|---|---|---|
| 1 | 23 | 0 | 0 |
| 2 | 94 | 3 records: 43, 55, 82 | **25 825** |
| 3 | 109 | 0 | 0 (idempotent repeat) |
| 4 | 177 | 1 record: 141 | **1 639** |
| | | **Total 4 replacements** | **27 464 characters** |

Second run details: `43: 21970→4539`, `55: 11929→4539`, `82: 5543→4539`.  
Fourth: `141: 6178→4539`.

## 3. Replacement Mechanics in Journal

| Replacement | `surfaceOp` | `sourceEventSeqs` |
|---|---|---|
| seq 89 | `{op:'replace', startSeq:43, endSeq:43}` | `[43]` |
| seq 91 | `{op:'replace', startSeq:55, endSeq:55}` | `[55]` |
| seq 93 | `{op:'replace', startSeq:82, endSeq:82}` | `[82]` |
| seq 176 | `{op:'replace', startSeq:141, endSeq:141}` | `[141]` |

Shadow-price: `compaction/prune` on seq 88, 90, 92, 175 with `shadowedTokenCount` 5501, 2991, 1519, 1553.

## 4. Sizes and code points (your clarification)

| Original | cp | UTF-16 | After |
|---|---|---|---|
| 43 | 21 970 | 21 970 | **4 539** |
| 55 | 11 929 | 11 929 | **4 539** |
| 82 | 5 543 | 6 043 | **4 539** |
| 141 | 6 178 | 6 178 | **4 539** |

`4 539 = 3500 (head) + 39 (marker) + 1000 (tail)` — fits within threshold 5000.

**Edge case (proves code points):** result seq 103 — **4763 code points**, but **5083 UTF-16**; it **is not truncated**. If the threshold had been calculated by `.length`, it would have been truncated.

## 5. Preservation and Side Effects

| Check | Result |
|---|---|
| Originals in the log | yes: 43 (21 970 cp), 55 (11 929), 82 (5 543), 141 (6 178) are fully read |
| Short results | untouched: in `pruned` only 4 records > 5000 cp |
| Repeated call | nothing was truncated (idempotency) |
| Errors turn/end | **0** |
| Provider errors | none |
| Host control | main session: `tools` = **26 535** unchanged (135 tools) |
| Test session | 132 tools (`tools` 25 949): 135 − 4 `team_task_*` + `d1_prune` |

## 6. What Is Not Checked

1. **Automatic compaction** (pressure/overflow) was not triggered — D1-A did not check this.
2. **Restart and recovery** of the test session — separate gate.
3. Behavior of the Host instance pruner — untouched.

## 7. Artifacts

- Bundle: `C:\Users\Andrey\dsh-plugins\dsh-d1-pruner-test` (`index.js` SHA-256 `35A551BB…`).
- Backup profile before installation: `временное\d1-backup-20261208-0058`.
- Scripts: `временное\d1-measure.py`, `d1-prune-results.py`, `d1-metrics.py`, `d1-verify-replace.py`.
- Log: `…\session-b787e0f4-d23d-49a1-8f0c-1de2e6ad351b\session.v4.jsonl.zstd`.

## 8. Recovery After Restart — PASSED

| Check | Result |
|---|---|
| Host restart | all processes started 08.12 **10:00:50–10:01:23** |
| Current session | new `request/header reason=resume` on seq 72670 (10:01:17), tools 135 |
| Session `b787e0f4` opened in GUI | **opened without errors** |
| Log after opening | seq 199 `turn/end` → seq 200 **`session/end-seed`** (10:01:57) — host read and "sealed" the session |
| Broken strings | **0** (202 events, max seq 200) |
| Replay surface | 0 errors, 4 replacements resolved |

Conclusion: the risk of "replacement of `tool/result` outside an open turn breaking the load" for our v4 build **empirically was not confirmed**. Replacements occurred within the turn (D1-A), so the scenario from the discussion was tested to the extent available for our test.

### 8.1. Live check after session opening (10:04)

Fifth call `d1_prune` is already **in the restored session** (after host restart, GUI on port 65200):

```json
{"config":{"thresholdChars":5000,"headChars":3500,"tailChars":1000},
 "result":{"pruned":[
   {"originalSeq":216,"charsBefore":6137,"charsAfter":4539},
   {"originalSeq":224,"charsBefore":7008,"charsAfter":4539}],
  "charsRemoved":4067}}
```

| Check | Result |
|---|---|
| Replacements 43 / 55 / 82 / 141 after restart | **not pruned** — not in `pruned`, i.e., surface was restored from replacements, not from originals |
| New results > 5000 cp | pruned normally: 6137 → 4539, 7008 → 4539 |
| `charsRemoved` | 4067 = (6137 + 7008) − 2×4539 — arithmetic is precise |
| seq numbering | 216 / 224 — continuation after 176, history not reset |
| config | 5000 / 3500 / 1000 — preset instance survived restart |

This is direct proof that the persist path `surfaceOp: replace` works across restarts: originals (21970 / 11929 / 5543 / 6178) did **not return** to live surface.

## 9. Next

1. Rollback D1-A: delete session `b787e0f4` → remove bundle → verify three SHA with `временное\d1-backup-20261208-0058` (+ check `agent-default-model`).
2. Then — reduction of permanent tool budget and duplication of baseline.
