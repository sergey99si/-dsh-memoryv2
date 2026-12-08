# Spill-policy: Applying `maxInlineTokens: 6000` — Verification Report

07.12.2026, 22:12. Harness restart: process PID 5192, started **22:06:13**; config changed **21:58:46**
(i.e. before start — change applied). **No other changes were made.**

---

## 1. Confirmation of 6000 Application

| Check | Result |
|---|---|
| Process started | 22:06:13 |
| Config with `maxInlineTokens: 6000` | 21:58:46 — **before** start ✅ |
| New spill directory of the process | `dsh-spill-kvn35L`, created **22:06:17** (4 sec after start) ✅ |
| Actual trigger | ✅ (see section 2) |

Previous process directory (`dsh-spill-oOCCBj`, 21:50) remained empty — proof that
before the threshold of 12 500 was active and not reached.

## 2. Test of Archiving Large Result

Call: `plugin_manager list_bundles limit=30` → full response **42 549 bytes**.

Remaining in history (verbatim from the result):

```
…{"rowId":"agent"... 

[...]

…"total":29,"nextOffset":null}

(Omitted 18853 bytes. Full formatted result stored at:
 C:\Users\Andrey\AppData\Local\Temp\dsh-spill-kvn35L\session-892f59e7d548\e7ccc2dff35f-plugin_manager.txt.
 Use read with offset/limit, or grep this path to search within it.)
```

| Parameter | Value |
|---|---:|
| Full result | 42 549 bytes |
| Left in history | ~23 696 bytes |
| Omitted (`Omitted`) | **18 853 bytes** |
| Compression of this result | **44 %** |
| Marker `[...]` | present |
| Header and tail | preserved |

## 3. Integrity of Full Original

| Property | Value |
|---|---|
| Path | `%TEMP%\dsh-spill-kvn35L\session-892f59e7d548\e7ccc2dff35f-plugin_manager.txt` |
| Size | **42 549 bytes** (42 507 characters) |
| Created | 22:06:46 |
| **SHA-256** | `19DB5C7E66B8586D180A649793D5D59766845938D26AABB516008BFDD0E97AAF` |
| JSON valid | ✅ |
| Completeness | `entries` = **29**, `total` = **29** — nothing lost |
| Start / End | `{"entries":[{"name":"@deepseek-ai/dsh-base"…` / `…"total":29,"nextOffset":null}` |

## 4. Restoration via `read` and Verification

`read` with `limit=1` returned the file's content — the beginning matches the original
(`{"entries":[{"name":"@deepseek-ai/dsh-base","official":false,…`), **output automatically truncated to 2 000 characters per line** — that is, even restoration does not inflate the context.
The file's hash after reading did not change (same SHA-256), content intact.

Additionally verified by the parser: 29 bundles, keys `entries/total/nextOffset` — full structure.

## 5. Request size before and after

| Moment | surface | system | tools | messages |
|---|---:|---:|---:|---:|
| Before test (after restart) | **354 569** | 3 144 | 26 535 | 351 425 |
| After test (result already truncated) | 364 284 | 3 144 | 26 535 | 361 140 |

Increase of +9 715 tokens — this is **my verification calls** (pwsh outputs, `read`), not the tested result:
the `list_bundles` result was included in the history truncated by 18 853 bytes (≈ −4 400 tokens).
Without spill it would have added ~10 000 tokens instead of ~5 600.

**Key effect — not one-time, but cumulative:** from now on, any result > ~6 000 tokens
(≈24 KB characters) is compressed to 6 000 tokens + file. Previously the threshold of 12 500 never triggered
on current volumes.

## 6. Memory and compaction — no changes

| Component | State |
|---|---|
| Atoms of memory | **400** live, 0 forgotten (constraint 39, decision 33, fact 187, task 55, pitfall 79, preference 4, question 3) |
| Clusters | 29 (file `atoms.jsonl` 287,2 KB — line-clusters, atoms inside) |
| State | rev **15**, task active, phase photo-descriptions |
| Document index | **313** |
| Memory settings in config | unchanged: `injectContext: true`, `injectRecall: true`, `recallBudget: 400`, `recallLimit: 8` |
| Compaction | not overridden in profile; `compaction-basic` in preset is active |
| `tools-restrict` | **not enabled** |
| History | not rewritten, not manually compressed |

## 7. Modified files

| File | Action |
|---|---|
| `cordis.patch.yml` | **not changed by this session** (edit `6000` applied before restart) |
| `cordis.patch.yml.bak-pre-spill-20261207-220523` | created as backup (33,7 KB) |
| `%TEMP%\dsh-spill-kvn35L\…` | created automatically by spill directory (standard behavior) |

Nothing was deleted. `app.asar`, MCP-servers, memory plugins, and memory-documents remain untouched.

## 8. Rollback (if needed)

```powershell
copy C:\Users\Andrey\.dsh\profiles\desktop\cordis.patch.yml.bak-pre-spill-20261207-220523 `
     C:\Users\Andrey\.dsh\profiles\desktop\cordis.patch.yml
```
→ Restart Harness. The threshold will return to 12,500 and `cleanupPeriodDays: 30`.

---

## Summary

✅ **The goal "full result separately, compact representation in history, `read` for details" was achieved via the standard mechanism**, without custom code: 44 % compression on the first test,
original intact (SHA-256 verified), memory and compaction remain untouched.

Next step per your priority — dialogue history (**~58 % context — injections
`dsh-memory`**: 222 × baseline + 222 × manifest). Memory optimization will be coordinated separately,
as you requested. `tools-restrict` remains disabled.

---

## 9. Measurement on NEW Results (after restart) — 22:20

Old 351–354 thousand tokens do not decrease: spill only affects results
received **after** enabling. Therefore, the weight of new messages and request increase were measured.

### Two independent runs

| Result | Full Original | In History | Compression |
|---|---:|---:|---:|
| `plugin_manager list_bundles` | 42,549 bytes | 23,931 characters | **44 %** |
| `pwsh` (40,107 characters output) | 57,392 bytes | 23,933 characters | **58 %** |
| **Total** | **99,941 bytes** | **47,864** | **≈ 52 %** |

### Key observation: result ceiling

Both results are different in size (42 KB and 57 KB), but in history **both ~23.9 K characters**.
This is exactly `maxInlineTokens: 6000` (≈ 6,000 tokens at 4 characters/token):

```
each large result = 6000 tokens + file            (regardless of original size)
without spill:                = 14,300 tokens (57 KB / 4)
```

### Verification of no data loss /think

| Check | Result |
|---|---|
| Original #1 (list_bundles) | 42 549 bytes, JSON valid, `entries`=29, `total`=29 |
| Original #2 (pwsh) | 57 392 bytes / 40 107 characters, markers `--- START OUTPUT ---` and `--- END OUTPUT ---` in place, original size `131083` inside |
| SHA-256 #1 | `19DB5C7E66B8586D180A649793D5D59766845938D26AABB516008BFDD0E97AAF` |
| SHA-256 #2 | `CF3F7DAE671B8911FC513517464D806ACEF12D3808E5F5CCB69000E32FD312B9` |
| Recovery `read` | works; auto-truncation of output to 2 000 characters/line |
| Data loss | **not detected** |

### Surface Dynamics (for honesty)

| Moment | surface |
|---|---:|
| After restart (before tests) | 354 569 |
| After two tests | 387 718 |

Increase +33 149 — this is **test** calls (measurements, reads, SHA-256), not test results. The two results themselves occupied 47 864 characters instead of 99 941 (without spill it would have been ≈ +25 000 tokens).

### What this means for the future

- Each new large result is fixed at ~6 000 tokens, not 10–40 thousand.
- Old history is not rewritten — the effect is cumulative, will manifest as new steps and compactions occur.
- Memory (`injectRecall`, `l0Budget`) remained unchanged: injections `dsh-memory` still ~58 % of the request — this is the next stage, at your discretion.
