# D1-A — Result: Isolated pruner 5000/3500/1000 (direct call)

**Date:** 08.12.2026, 00:58–01:01  
**Session:** preset `d1-base`, tool `d1_prune` from bundle `link:C:\Users\Andrey\dsh-plugins\dsh-d1-pruner-test`  
**Status:** Checks 1–3 under §8.3 — **PASS**. Host control (§8.4) is not measured by the tool — limitation.

---

## 1. Service Configuration (Check 1 and 2)

Call 1 (00:58:09, surface still without major results):

```json
{"config":{"thresholdChars":5000,"headChars":3500,"tailChars":1000},"result":{"pruned":[],"charsRemoved":0}}
```

| Check | Expected | Actual | Result |
|---|---|---|---|
| config read | 5000 / 3500 / 1000 | 5000 / 3500 / 1000 | PASS |
| guard (ok:false when ≠5000) | not triggered | `ok:true, stage:'pruned'` | PASS |
| Host 8192/4096/1024 | not received | not received | PASS |

Config exactly 5000 means: `inject: ['toolResultPruner']` received **preset** instance (Host — 8192/4096/1024), not Host-based.

## 2. Boundary: code points, not UTF-16 (Check 3)

### A — 5500 code points (5000 `a` + 500 😀), 6000 UTF-16 → should be truncated

Result `pwsh` (seq 82), after call 2:

| originalSeq | charsBefore | charsAfter |
|---|---|---|
| 43 | 21970 | 4539 |
| 55 | 11929 | 4539 |
| **82 (MARK-A)** | **5543** | **4539** |

`charsRemoved = 25825` — arithmetic matches exactly: (21970 + 11929 + 5543) − 3×4539 = 39442 − 13617 = **25825**.

`charsBefore 5543` = header `MARK-A codePoints=5500 utf16Length=6000` (40) + 5500 + 3 wrapping characters → emojis on surface not lost (otherwise would be ≈5043).

`charsAfter 4539` = head 3500 + tail 1000 + marker 39 characters — exactly preset config.

Two previously lying large results were also truncated: reviewer output (21970) and reading `Отчёты\D-спецификация.md` (11929). This confirms full surface traversal, not only on "fresh" result.

### B — 4720 code points (4400 `b` + 320 😀), 5040 UTF-16 → should not

Call 3 (after B, seq 89 on surface):

```json
{"config":{"thresholdChars":5000,"headChars":3500,"tailChars":1000},"result":{"pruned":[],"charsRemoved":0}}
```

Surface length B ≈ 4764 code points / 5084 UTF-16. Threshold 5000 **by code points** — not exceeded → not trimmed. If pruner had counted `String.length` (UTF-16), B (5084 > 5000) would have been trimmed with `charsBefore ≈ 4764`.

| Body A/B | code points | UTF-16 | Trimmed | What proves |
|---|---|---|---|---|
| A (seq 82) | 5543 | 6043 | yes, 5543 → 4539 | threshold works above 5000 |
| B (seq 89) | ≈4764 | ≈5084 | no | counting by code points, not by UTF-16 |

### Repeat call on "live" surface (01:05)

Call 4 (without new artificial bodies, on accumulated rewrite):

```json
{"config":{"thresholdChars":5000,"headChars":3500,"tailChars":1000},"result":{"pruned":[{"originalSeq":141,"replacementSeq":176,"charsBefore":6178,"charsAfter":4539}],"charsRemoved":1639}}
```

One result `6178 → 4539`, `charsRemoved 1639` — arithmetic is exact (6178 − 4539). Config hasn't changed: both calls read the same preset instance. Threshold 5000 by code points is reproduced on real data, not only on artificial A/B.

## 3. Host Control (§8.4)

`header.tools` and `toolsTokens` before/after test **are not measured within the session**: tool `d1_prune` returns only `{config, result}`. Header changes (135 tools before session creation → ? in session `d1-base`) are separately recorded by session log, not this test.

## 4. Conclusion

| Criterion §8.3 | Result |
|---|---|
| config 5000 / 3500 / 1000 | PASS |
| guard | PASS (ok:true) |
| effect at boundary (A — yes, B — no) | PASS |
| metric — code points | PASS |
| Host 8192 not received | PASS |
| header.tools control | not measured (tool limitation) |

**D1-A was completed, criteria fulfilled.** Trigger — direct call `pruneSession` via `d1_prune` (variant A from §9). Real `/compact` (D1-B) wasn't tested: it depends on `contextWindow` and surface size, which wasn't reached in this session.

## 5. Remaining tasks (not completed, waiting for user resolution)

1. D1-B: one manual `/compact` at `contextWindow` without changes — check that compaction sees already truncated results and `shadowedTokenCount` accounts for `compaction/prune`.
2. Uninstalling the bundle `d1-pruner-test`, deleting the test session.
3. Verifying three profile files with the backup `temporary\d1-backup-20261208-0058` (cordis.patch.yml 9B3E9A11…, package.json F91B5B4F…, lock D54319EF…).
4. Restoring the reviewer's log and state — done in this same run.
