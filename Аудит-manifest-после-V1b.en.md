# Audit manifest after V1b (static, no edits)

07.12.2026, 22:25. **Read-only.** Files, configs, history, compaction — not changed.

File: `C:\Users\Andrey\dsh-plugins\dsh-memory\lib\index.js` (793 lines).
Host function: `ctx.on('agent/pre-step', …)` — lines **546–…**.

---

## 1. All usages of `restarted`

`restarted` appears **exactly in three lines** (grep by file):

| Line | Code | Role |
|---|---|---|
| **588** | `const restarted = source === 'resume' || source === 'clear' || source === 'compact'` | **definition** |
| **589** | `const form = previous === undefined || restarted || previous !== snapshot.identity ? FORM_BASELINE : FORM_DELTA` | affects **form** |
| **610** | `if (restarted) { … manifest … }` | affects **manifest** |

No other usages. Line 594 (`alreadyDelivered`) after V1b is **independent** from `restarted`.

### Actual code (578–627)

```js
580:  const source = startSource.get(agent) ?? 'startup'
581:  const previous = delivered.get(key)
588:  const restarted = source === 'resume' || source === 'clear' || source === 'compact'
589:  const form = previous === undefined || restarted || previous !== snapshot.identity ? FORM_BASELINE : FORM_DELTA
594:  const alreadyDelivered = surfaceHasBaseline(agent, snapshot.identity)      // ← V1b
595:  if (form === FORM_BASELINE && !alreadyDelivered) {
596:    const composed = composePayload({ snapshot, settings, form })
597:    if (composed !== null) {
598:      outbound.push(createInjectionMessage({ payload: composed, snapshot }))   // ← baseline
599:      ...
600:    }
610:    if (restarted) {                                                          // ← manifest
611:      try {
612:        const manifest = renderMemoryManifest({ root, settings })
613:        if (manifest.ok === true) {
614:          outbound.push(createInjectionMessage({
616:            payload: { form: 'memory-manifest', text: manifest.text, ... },
...
627:  if (form === FORM_BASELINE) delivered.set(key, snapshot.identity)
```

## 2. Behavior by sources (`source`)

| `source` | `restarted` | `form` (589) | baseline (595) | manifest (610) |
|---|---|---|---|---|
| `startup` | false | BASELINE if `previous === undefined` or identity has changed, otherwise DELTA | only when `!alreadyDelivered` | **not added** |
| **`resume`** | **true** | **always BASELINE** | only when `!alreadyDelivered` (V1b) | **added**, if baseline is injected |
| `clear` | true | BASELINE | injected (surface is empty) | **added** |
| `compact` | true | BASELINE | injected (baseline is evicted by compaction) | **added** |

**Key point:** `if (restarted)` is **inside** `if (form === BASELINE && !alreadyDelivered)`,  
so manifest is not added when baseline is not injected. This is why, during normal resume after V1b, there is **0 manifest** — injection does not occur at all.

The defect remains only in one case: **resume + identity change** — baseline is injected  
(correctly), and along with it, manifest is added (unnecessary).

## 3. Exact condition for manifest insertion

```
manifest ⟺ form === FORM_BASELINE
          ∧ ¬alreadyDelivered
          ∧ restarted
          ∧ manifest.ok
```

where `restarted = source ∈ {resume, clear, compact}`, `alreadyDelivered = surfaceHasBaseline(agent, identity)`.

## 4. Can we restrict manifest without affecting baseline?

**Yes.** Manifest is isolated in block 610–625, which is nested in 595. It's sufficient to change  
**only the condition of line 610** — baseline branch (595–600), `form` (589) and `delivered` (627) remain untouched.

```js
610:  if (restarted) {                                    // was
610:  if (source === 'compact' || source === 'clear') {   // proposed (B1)
```

## 5. Comparison of options

### Option A — exclude `resume` from `restarted` (line 588)

```js
const restarted = source === 'clear' || source === 'compact'
```

| What changes | Effect |
|---|---|
| `form` during resume | stops being forced to BASELINE → remains DELTA with unchanged identity; BASELINE — only when `previous === undefined` or identity changes |
| baseline during resume | injected via `!alreadyDelivered` (as before) |
| manifest during resume | **not added** ✅ |
| manifest during compact/clear | preserved ✅ |
| `delivered.set` (627) | triggers only when form=BASELINE — does not trigger during resume with unchanged identity (does not affect dedup, since V1b looks at the surface) |

### Variant B1 — only manifest condition (line 610)

```js
if (source === 'compact' || source === 'clear')
```

| What changes | Effect |
|---|---|
| `form` | **no changes** |
| baseline | **no changes** |
| manifest during resume | **not added** ✅ |
| manifest during compact/clear | preserved ✅ |
| other branches | unaffected |

### Comparative table

| Criterion | A (line 588) | B1 (line 610) |
|---|---|---|
| Patch size | 1 line | 1 line |
| Affects `form` | **yes** | no |
| Affects baseline | indirectly (via form) | no |
| Eliminates manifest during resume+identity | yes | yes |
| Risk for delta logic | exists (form stops being BASELINE during resume) | none |
| Risk for `delivered.set` | exists (form condition) | none |
| Preserves manifest during compact/clear | yes | yes |
| Alignment with comment 601–609 ("post-compaction manifest") | more semantically accurate | equally precise |

## 6. Risks

| Scenario | A | B1 |
|---|---|---|
| **compact** | baseline + manifest ✅ | baseline + manifest ✅ |
| **clear** | baseline + manifest ✅ | baseline + manifest ✅ |
| **resume without changes** | 0 injections | 0 injections |
| **resume + identity** | 1 baseline, 0 manifest | 1 baseline, 0 manifest |
| **restart (startup)** | form could become BASELINE when `previous === undefined`; baseline injected only when `!alreadyDelivered` → usually 0 | no changes |
| **surface-scan error** | fallback: injection without manifest | fallback: injection without manifest |
| **debugging/transcript** | injection form will change (DELTA vs BASELINE) — may break existing tests | injection form remains unchanged |

## 7. Recommendation

**Variant B1** (change only line 610):

```js
if (source === 'compact' || source === 'clear') {
  … manifest …
}
```

Justification:
1. Manifest is needed exactly after **replacing the history representation** (`compact`) and after
   **reset** (`clear`); `resume` does not replace history — see own code comment
   (lines 601–609: «the post-compaction manifest belongs»).
2. The fix **does not touch** `restarted`, `form`, baseline, `delivered` — minimal risk surface.
3. Variant A changes the injection form during resume, which affects delta-logic and may impact
   existing checks/transcripts.

## 8. Test Scenarios After B1

| № | Scenario | Expectation |
|---|---|---|
| 1 | resume, 3 moves, identity stable | baseline **0**, manifest **0** |
| 2 | resume + identity change (index rebuild) | **1 baseline**, **0 manifest** |
| 3 | compact (separate agreement) | **1 baseline + 1 manifest**, then 0 |
| 4 | clear (new session) | **1 baseline + 1 manifest** |
| 5 | Harness restart (startup) | 0 injections if baseline is already in surface |
| 6 | surface-scan error (no simulation required) | injection without manifest — acceptable fallback |

---

## Summary

- `restarted` is used in **two** branches: `form` (589) and `manifest` (610); after V1b it does
  not affect deduplication.
- Exact manifest condition: `form === BASELINE ∧ ¬alreadyDelivered ∧ restarted`.
- **Can limit manifest to one line (610) without changing baseline.**
- Recommended: **B1**: `if (source === 'compact' || source === 'clear')`.

**No changes made, compact/clear not triggered, memory settings unchanged. Waiting for approval.**

---

## 9. B1 Applied (07.12.2026 22:23)

| Parameter | Value |
|---|---|
| Backup | `lib/index.js.bak-b1-20261207-222302` — **35 628 bytes** |
| Backup SHA-256 | `833B8BF361B1307BAAAB23F1A14E5A7A1E36544CE8E7148F186A580FFCD69697` |
| SHA-256 after edit | `B9311CB91E0CA1EBFD1A201FA26606B910D522B75492542972EAC4DE77D12E22` |
| Size | 35 628 → **35 661** bytes (+33) |
| Diff | **Exactly 2 lines** (1 removed, 1 added) |
| `node --check` | **OK** |

### Change (only line 610)

```diff
-          if (restarted) {
+          if (source === 'compact' || source === 'clear') {
```

### Integrity Control

| Line | Code | Status |
|---|---|---|
| 588 | `const restarted = source === 'resume' \|\| 'clear' \|\| 'compact'` | untouched ✅ |
| 594 | `const alreadyDelivered = surfaceHasBaseline(agent, snapshot.identity)` | untouched (V1b) ✅ |
| 627 | `if (form === FORM_BASELINE) delivered.set(key, snapshot.identity)` | untouched ✅ |
| baseline-branch 595–600 | no changes ✅ |

### Expected Behavior After Restart

| Scenario | baseline | manifest |
|---|---|---|
| Resume without identity change | 0 | 0 |
| Resume + identity change | 1 | **0** |
| Compact | 1 | 1 |
| Clear | 1 | 1 |

### Rollback

```powershell
copy C:\Users\Andrey\dsh-plugins\dsh-memory\lib\index.js.bak-b1-20261207-222302 `
     C:\Users\Andrey\dsh-plugins\dsh-memory\lib\index.js
```
→ `node --check` → restart Harness.

**Restart and verification — separate step, by your agreement.**

---

## 10. B1 Check After Restart — Scenarios 1 and 2 PASSED

**Process:** PID 25428, start **22:24:26**; `lib/index.js` modified **22:23:05** → process newer than file, B1 loaded. In file: line 610 = `if (source === 'compact' || source === 'clear')`, line 594 = `surfaceHasBaseline(agent, snapshot.identity)` (V1b).

### Scenario 1 — resume without identity change

| Metric | Expected | Actual |
|---|---:|---:|
| baseline | 0 | **0** ✅ |
| manifest | 0 | **0** ✅ |

Sequence seq=67978 (22:24:41, first after restart) — 0/0.

### Scenario 2 — resume + identity change

Identity shift obtained via index rebuild: **339 → 340 documents** (added `Отчёты/Аудит-manifest-после-V1b.md`).

| Metric | Expected | Actual |
|---|---:|---:|
| baseline | 1 | **1** ✅ |
| manifest | **0** | **0** ✅ |
| new identity | — | `18f777036ac9ad8e` (rev 15) |

**Event sequence (actual):**

```
step/start → baseline → delivery-accepted → assistant/message
```

**Manifest missing** — B1 working: condition `source === 'compact' || 'clear'` not met for `resume`, so manifest not generated, although baseline is injected.

### Matrix

| Scenario | baseline | manifest | Status |
|---|---:|---:|---|
| resume without identity | 0 | 0 | ✅ verified |
| resume + identity | 1 | **0** | ✅ verified |
| compact | 1 | 1 | ⏳ separate stage |
| clear | 1 | 1 | ⏳ separate stage |
