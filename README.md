# -dsh-memory

# DeepSeek Harness Context-Optimization — Developer Report Package

**Context cost, memory duplication, history growth, compaction, and model routing on DSH `0.2.2-rc.5`**

Prepared: 2026-12-08 · Languages: English (translated from the Russian originals) · Local Qwen `qwen3:8b` used for bulk translation

---

## Purpose

This package collects the evidence, measurements, and design proposals produced while investigating why long DeepSeek Harness sessions grow to hundreds of thousands of tokens, why `dsh-memory` accumulates stale baseline copies, and why model switching can fail with `400 Prompt is too long`.

It is intended for two audiences:

1. **`dsh-memory` developer** — memory duplication, manifest, delta/replace design, tests.
2. **DeepSeek Harness developer** — tool-budget cost, history/spill/pruner behavior, model-window checks.

Nothing in this package is an instruction to change a running profile. Every implementation item is a proposal with its own approval gate.

## Document map

| Document | Audience | Status |
|---|---|---|
| `HARNESS-FULL-TECHNICAL-REPORT.md` (in `Отчёты/`) | both | full technical dossier, English original |
| `dsh-memory-report-en.md` (in `Отчёты/`) | dsh-memory | memory investigation, English translation |
| `EVIDENCE-REGISTRY.md` | both | consolidated evidence table, translated |
| `D1-A-результат.en.md` | Harness | pruner mechanics test (passed, rolled back) |
| `D2-результат.en.md` | Harness | automatic pressure-trigger test (passed) |
| `D2-спецификация.en.md` | Harness | D2 design and threshold math |
| `D-результат.en.md`, `D-спецификация.en.md` | Harness | earlier pruner design notes |
| `T10-*`, `T14-*` (see package) | Harness | compaction/manifest and mask experiments |
| `Spill-применение-отчёт.en.md` | Harness | spill-policy replacement and recovery |
| `M1-spill-спецификация.en.md` | Harness | proposal: `maxInlineTokens` 12,500 → 2,500 |
| `Groq-tools-limit.en.md`, `OmniRouter-контекстные-окна.en.md`, `Model-Registry.en.md` | Harness | provider limits and model windows |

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

## Status boundaries

- **D1-A** is complete and rolled back; the profile was restored to its backup.
- **D2** passed; its test bundle was installed at the time of writing, and rollback is a separate approval gate.
- **T14/T15** demonstrated the achievable reduction but are not adopted as the permanent solution (they reduce functionality).
- Machine translation is assisted by local Qwen 3 8B; numbers, paths, SHA fragments, and identifiers were preserved. Spot corrections were applied after translation.

## Note on contents

Files whose names start with `H-` in this folder belong to unrelated library/photo work and are **not** part of the DSH dossier; they were translated by the same batch job and can be removed from this package.
