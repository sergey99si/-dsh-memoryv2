# After Restart: T8 / T9 Check (Phase 2, Step 1)

Perform in a new session, after Harness has been restarted.

## 0. Preparation

1. Read `Reports\.restart-log.txt` — it should contain a couple of lines: `stopping main PID …` and  
   `relaunched: main PID …`. If `RELAUNCH FAILED` — the application did not start, launch manually.  
2. Verify that the new process is older than 23:00: `Get-CimInstance Win32_Process -Filter "Name = 'DeepSeek Harness.exe'"`.  
3. Fix the boundary: `max seq` of the log at the moment of the check start — all further counts are only  
   for events with `seq` greater than this boundary.

## 1. Plugin Loaded

- `memory_status` should respond: `state rev 18`, `400 live atom(s)`, index 340 documents.  
- Tools `memory_*`, `state_*` are present — they are registered only upon successful `apply()`.  
- If tools are missing or an error is in the response — the plugin did not load, check the profile and `lib/index.js`.

## 2. T8 — Normal Step Does Not Produce Repeats

Post-restart wait: **0 new baselines and 0 new manifests**.

Rationale: the process is new, `delivered` is empty, but the surface contains a baseline with the current identity,  
so `surfaceHasBaseline` → `true` and injections are absent. The plugin should not add anything  
"just in case".

Count: events with `type == 'user/message'` and `data.source.kind == 'project-memory'`,  
`seq > boundary`. Expectation: empty.

## 3. T9 — Identity Change Produces Baseline, But No Manifest

1. Shift the identity: `memory_status(rebuildIndex: true)`; if the identity did not change (check by  
   the `baselineIdentity` field in the next baseline or by `documentHashes`), perform  
   `state_update` with adding to `openQuestions` — this raises `rev` and changes identity guaranteed.  
2. Wait for the next step.  
3. Expectation: **exactly 1 new baseline**, **0 new manifests**. The baseline carries the new identity.  
4. Next step: 0 injections (V1b).

## 4. Lock Does Not Interfere With Normal Operation

- The process completes normally, tools are called, responses arrive.  
- The log has no steps where `project-memory` events are missing where they should be (recall with  
  enabled `injectRecall`).  
- No case of two baselines or two manifests in one step.

## 5. Stop Conditions

- Plugin failed to load or memory_* tools are missing.
- Repeated baseline on each step.
- Manifest without compaction and without baseline loss.
- Process is stuck (sign that lock is not released).

## 6. Prohibited until separate approval

`/compact`, `clear`, changing memory settings (`injectContext`, `injectRecall`, `recallBudget`, `recallLimit`, `l0/l1/l2`), `tools-restrict`, edits in `compaction-memory.js`.

## 7. Measurements

Script template: `временное\verify-compact-seq.py` (marker `before`/`after`). For steps 2–3, counting by `seq` is sufficient (see §2). Log: `.dsh\sessions\--C-Users-Andrey-…--\session-2840daa4-…\session.v4.jsonl.zstd`.
