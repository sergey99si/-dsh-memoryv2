# P0-B — compaction threshold vs the measured floor

**Date:** 2026-12-08 · **Status:** data collected, **not applied** to the working profile
**Environment:** DSH `0.2.2-rc.5`, isolated copies of a heavy session, `thresholdRatio` and the result pruner overridden per test preset.

---

## 1. Question

The compaction threshold is computed as (`compaction-basic`, validated formula):

```
messageBudget    = contextWindow − reservedCompletionTokens
pressureBudget   = messageBudget − headroomTokens (65,536)
thresholdTokens  = floor(min(contextWindow × thresholdRatio, pressureBudget))
```

For `deepseek-flash` with `contextWindow = 1,048,576` and `maxTokens = 256,000` this yields `min(838,861; 727,040) = 727,040` — the real threshold, not `window × ratio`.

The practical question: where must the threshold sit so that compaction **converges in one cycle** instead of looping, given the retained checkpoint and tail (“floor”) that survives compaction?

## 2. Two runs on the same heavy copy

| Threshold | Behaviour | Numbers |
|---|---|---|
| `thresholdRatio 0.03` (with pruner 5000/3500/1000) | **infinite loop** | 17 `compaction/start`, 14 `compaction/summary`, 49 prunes, **494,209** summarization tokens; the built-in guard “summary is not smaller than the shadowed content” fired twice and did not stop the loop; the surface stayed around 1.25M characters |
| `thresholdRatio 0.45` | **one cycle, converges** | surface 2,501,365 → 1,281,813 chars (625,341 → 320,453 estimated tokens), summary 426,753 tokens, 0 errors, 177 user messages intact; after a restart the same 3 start / 3 summary / 3 end, 0 prunes, actual usage `in=710 + cache_read=81,024` |

## 3. Conclusion

- The floor after compaction (checkpoint + retained tail ≈ **320,453 estimated tokens**) is the hard constraint.
- A threshold **below** the floor loops: each cycle compacts, the surface returns above the threshold, the next step compacts again.
- A threshold **above** the floor converges in one cycle (measured margin ≈32 %).
- Therefore the threshold must be validated against the **measured floor**, not only against the context window.

## 4. Requirements for adoption (recorded, not implemented)

1. Choose the threshold from the measured floor with a margin, and verify it on at least two differently sized sessions.
2. Implement a global “no progress after N cycles → stop” guard: the existing per-summary guard does not stop a loop; a loop guard needs its own plan, code change, and test.
3. Optionally lower `maxTokens` (256,000 → 128,000) as a separate experiment: it raises `messageBudget` and changes the threshold formula, but it also changes completion headroom — not part of P0-B.

## 5. Not proven

- the chosen threshold on sessions whose floor is higher than 320k tokens;
- the loop guard (does not exist yet);
- interaction with the memory plugin's `pendingManifest` across repeated compaction cycles (partially observed: manifests were delivered after each compaction, without duplicates).

## 6. Artifacts

- test copies A and B of the heavy session (headers reset to `standard`), preserved as artifacts;
- reports `P0-B-протокол.md`, `P0-B-тест-конфигурация.md`, `P0-B-результат-boundary.md`, `P0-B-результат-d2base-loop.md` (Russian sources);
- profile restored to the reference `93F20A38…`; test presets removed after the run.
