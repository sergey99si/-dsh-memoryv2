# DeepSeek Harness Context-Optimization — Developer Report Package

**Context cost, memory duplication, history growth, compaction, and model routing on DSH `0.2.2-rc.5`**

Prepared: 2026-12-08 · Updated: **2026-12-09** (P1, B1-delta, C3, P0-B — see `HARNESS-update-2026-12-09.en.md`) · Repository: `sergey99si/-dsh-memoryv2` · Language: English (translations of the Russian originals; two Russian source documents are kept for reference) · Local Qwen `qwen3:8b` used for bulk translation.

---

## Purpose

This repository collects the evidence, measurements, and design proposals produced while investigating why long DeepSeek Harness sessions grow to hundreds of thousands of tokens, why `dsh-memory` accumulates stale baseline copies, and why model switching can fail with `400 Prompt is too long`.

It serves two audiences:

1. **`dsh-memory` developer** — memory duplication, manifest, delta/replace design, tests.
2. **DeepSeek Harness developer** — tool-budget cost, history/spill/pruner behavior, model-window checks.

Nothing here is an instruction to change a running profile. Every implementation item is a proposal with its own approval gate.

## Where to start

| Order | Document | Why |
|---|---|---|
| 1 | `HARNESS-FULL-TECHNICAL-REPORT.md` | full technical dossier: history, audits, architecture, plan |
| 2 | `dsh-memory-report-en.md` | memory-specific investigation and proposals (English) |
| 3 | `dsh-memory-история-изменений.md` | exact code changes, diffs, SHAs, rollback (Russian) |
| 4 | `HARNESS-changelog-и-воспроизведение.md` | Harness change log: D1-A, D2, configs, scripts (Russian) |
| 5 | `EVIDENCE-REGISTRY.md` | consolidated evidence table with sources and confidence |
| 6 | `HARNESS-update-2026-12-09.en.md` | what changed after the first push: P1 dynamic tool sets, B1 delta, C3 model switching, P0-B threshold |

## Document map

### Entry points and summary

| Document | Content |
|---|---|
| `HARNESS-FULL-TECHNICAL-REPORT.md` | full dossier (English): original problem, history, tool/history/memory/routing audits, D1-A, D2, target architecture, priorities, implementation plan, evidence registry, new-agent instructions |
| `EVIDENCE-REGISTRY.md` | 9 key measurements + 35 sources, translated with local Qwen |
| `dsh-memory-report-en.md` | `dsh-memory` investigation (English): 514,442-token surface, memory share 348,543 tokens (67.8%), 263/263 baseline/manifest, root causes C1–C7, proposals P1–P6 |
| `dsh-memory-отчёт-разработчику.md` | same report in Russian (source) |
| `dsh-memory-история-изменений.md` | exact change history: V1b/B1 diffs, pending-manifest rewrite, file SHAs, affected functions, rollback, A/B/C test evidence |
| `HARNESS-changelog-и-воспроизведение.md` | Harness-side change log: T14/T15/D1-A/D2, bundle and backup SHAs, `d2-base` YAML, event sequences, scripts, rollback procedure |

### Harness experiments

| Document | Content |
|---|---|
| `D1-A-результат.en.md` | pruner mechanics test: 4 replacements, 27,464 chars removed, code-point boundary, reload — passed, rolled back |
| `D-результат.en.md`, `D-спецификация.en.md` | earlier pruner design notes |
| `D2-результат.en.md` | automatic pressure-trigger test: prune before summarization, 23,431→4,539 cp — passed |
| `D2-спецификация.en.md` | D2 design and threshold math (`thresholdRatio 0.03`, `retainRatio 0.005`) |
| `T10-протокол.en.md`, `T10-результат.en.md` | compaction and memory-manifest protocol/results |
| `T11-результат.en.md` | session isolation |
| `T14-бандл-план.en.md`, `T14-протокол.en.md`, `T14-результат.en.md`, `T14-проверка-изоляции-и-критериев.en.md` | deny-mask experiment: 55 tools / 12,549 tokens (−52.7%) |
| `T15-спецификация.en.md`, `T15-результат.en.md` | live tool-mask switching (DeepSeek route only) |
| `Spill-применение-отчёт.en.md` | spill-policy replacement and recovery |
| `M1-spill-спецификация.en.md`, `M1-spill-спецификация.md` | proposal: `maxInlineTokens` 12,500 → 2,500 |
| `Model-Registry.en.md`, `OmniRouter-контекстные-окна.en.md`, `Groq-tools-limit.en.md`, `Groq-почему-не-подключался-06.12.en.md`, `Groq-субагент.en.md` | provider limits, model windows, Groq 128-tool limit |

### 2026-12-09 update

| Document | Content |
|---|---|
| `HARNESS-update-2026-12-09.en.md` | summary of the second day: four work areas, numbers, status boundaries |
| `P1-result-core.en.md` | dynamic tool sets: four modes, uncallable-tool proof, v1 defect and v2 fix, late-registration probe |
| `P1-first-request-lifecycle.en.md` | why a preset-scoped mask misses the first request (`tools.resolve` before `agent/pre-step`) |
| `P1-audit-dsh-lazy-tools.en.md` | read-only comparison with an existing on-demand tool loader |
| `B1-delta-protocol.en.md` | delta instead of a repeated memory baseline: prototype, live stand, compaction recovery |
| `C3-switch-audit.en.md` | model/route switching: static audit, two live switches, provider 402 handling, `MODEL_SWITCH_COMPACTION_FAILED` not tested |
| `P0-B-threshold.en.md` | compaction threshold vs the measured floor: loop at 0.03, convergence at 0.45 |

### Protocols and artifacts

| Document | Content |
|---|---|
| `B1-план-тестов.md` | test plan for the current `dsh-memory` logic (A/B/C, fields, verdict criteria) |
| `B1-протокол-проверки.md` | static finding: B1 line absent/superseded; `/clear` unavailable |
| `B1-результат.md` | A/B/C results with journal sequences — PASS |
| `post-restart-проверка.en.md`, `restart-harness.en.md` | restart and recovery checks |
| `Аудит-manifest-после-V1b.en.md` | manifest behavior after V1b |
| `pendingManifest-Фаза1.diff` | pending-manifest implementation diff (48 KB) |
| `probe.log`, `.restart-log.txt` | small runtime artifacts |

### Russian originals — `archive/ru/`

The 101 Russian source documents behind the English dossier live in `archive/ru/` **as-is** (no translation): intermediate protocols, design iterations (`D4-*`, `Проект-v2.*`), test plans, audits and summaries. Use them to trace any English statement back to its original protocol and numbers; the English documents in the root remain the checked status.

Seven unrelated documents from the workspace (photo embeddings, SUNO prompts, video-production notes) were deliberately excluded — see `archive/README.md`.
### Repository scope

The repository now contains **only DSH-dossier files**. Unrelated library/photo reports (`H-*`) that were translated by the same batch job have been removed (commit `a508329`). The English translations are preserved for the DSH documents only.

## Core facts (one-screen summary)

| Metric | Value | Confidence |
|---|---|---|
| Constant tool budget | 135 tools, 105,988 schema chars, **26,535 tokens** | MEASURED |
| Tool-result share of surface text | **83.8%** | MEASURED |
| Investigated surface | **514,442 tokens** (history ≈ 511,000) | MEASURED |
| Memory injections on surface | 546 nodes, **348,543 tokens = 67.8%** | MEASURED |
| Baseline / manifest on surface | **263 / 263** (history 771 / 762) | MEASURED |
| Per-step memory cost | **1,264 tokens** | MEASURED |
| D1-A | 4 replacements, 21,970→4,539 … 6,178→4,539 cp, charsRemoved **27,464** | CONFIRMED |
| D2 | automatic prune seq 27, replace **23,431→4,539 cp**, summary skipped | CONFIRMED |
| B1 test (A/B/C) | 1 baseline on new session; no duplicate after resume; manifest with correct `compactionId` after `/compact` | CONFIRMED |

## Status boundaries

- **D1-A** is complete and its configuration rollback is verified (bundle not installed, no `d1-base` preset, profile `93F20A38…`); the bundle directory remains on disk as an inert artifact.
- **P1 (2026-12-09):** dynamic tool-set masks PASS on four isolated sessions, including the first request and late tool registration — **PROVEN, NOT ENABLED**; `standard` sessions keep all 76 MCP tools.
- **B1-delta (2026-12-09):** prototype and live stand PASS (316 vs 4,362 chars; byte-identical recovery after compaction) — **production rollout NOT AUTHORIZED**.
- **C3 (2026-12-09):** model/route switching PASS on two routes (same-provider and OmniRouter); a provider HTTP 402 was surfaced explicitly and a retry succeeded; **`MODEL_SWITCH_COMPACTION_FAILED` NOT TESTED**.
- **P0-B (2026-12-09):** a threshold below the measured floor (≈320k tokens) loops; above it the compaction converges in one cycle — data collected, **not applied**.
- **Working profile:** `cordis.patch.yml` SHA-256 `93F20A38…DDA36` (`deepseek-account/deepseek-flash`, `reasoningEffort: low`).
- **D2** passed; its test bundle was installed at the time of writing, and rollback is a separate approval gate.
- **T14/T15** demonstrated the achievable reduction but are not adopted as the permanent solution (they reduce functionality).
- **B1 as a standalone patch no longer exists** in the installed `dsh-memory`; the current implementation uses `pendingManifest` with a surface-loss detector. The installed logic was verified by tests A/B/C (PASS).
- **D3 (baseline deduplication)** is not implemented yet; it is the next design step, and it should also address recall accumulation.
- Machine translation is assisted by local Qwen 3 8B; numbers, paths, SHA fragments, and identifiers were preserved. Spot corrections were applied after translation.

## Reproduction prerequisites

- DeepSeek Harness `0.2.2-rc.5`, Windows.
- The reports reference local paths (`C:\Users\Andrey\…`), session ids, and SHA-256 fragments of the original environment; treat them as evidence provenance, not as portable instructions.
- No API keys or tokens are included in this repository.
