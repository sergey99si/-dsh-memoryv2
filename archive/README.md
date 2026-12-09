# Russian originals — archive

This folder keeps the **Russian source documents** behind the English dossier in the repository root. They are stored **as-is**, without translation or reformatting, so that every English statement can be traced back to the original protocol, audit, or plan.

**Why it is separate:** the root of the repository is a curated, English-language dossier for the `dsh-memory` and DeepSeek Harness developers. The Russian originals are working documents: they contain intermediate protocols, design iterations (`D4-*`, `Проект-v2.*`), test plans, and internal summaries that were not translated. Keeping them in `archive/ru/` makes the evidence complete without mixing working notes into the dossier itself.

## What is included

101 documents, grouped by prefix:

| Prefix | Content |
|---|---|
| `D1-A-*`, `D2-*`, `D-*` | pruner mechanics tests and designs |
| `D3*`, `D3A-*`, `D3-P0-*` | compaction / baseline experiments |
| `D4*`, `Проект-v2.*` | dispatcher design iterations (specification series) |
| `T10`–`T15` | memory manifest, isolation, deny-mask experiments (Russian sources) |
| `P0-A`, `P0-B`, `P1`, `C1`, `C3`, `B1-*` | 2026-12-08/09 experiments (thresholds, dynamic tool sets, model switching, delta baseline) |
| `Аудит-*`, `Отчёт-*`, `Итого*`, `СВОДНАЯ-*`, `ПЛАН-*`, `План-*` | audits, plans, summaries |
| `dsh-memory-*`, `HARNESS-*`, `Groq-*`, `Model-Registry`, `OmniRouter-*`, `Spill-*`, `M1-*` | memory/provider references (Russian sources of the translated documents) |

## What is not included

Seven documents from the workspace report folder belong to unrelated projects and were deliberately left out:

`DeepSeek-WEB-эмбеддинги.md`, `SUNO-промпты-из-истории-06.12.md`, `Минимальный-контур-видеопроизводства.md`, `Навык-video-director.md`, `Поиск-по-смыслу-две-базы.md`, `Рустрансчина-услуги.md`, `Система-производства-видео.md`.

## How to read this archive

- for a measurement or a verdict, use the English document in the repository root first;
- for the full protocol, numerics, and rollback details behind it, use the matching Russian original here;
- file names are preserved exactly, so `P1-протокол.md` here is the source of `P1-result-core.en.md` and `P1-first-request-lifecycle.en.md` in the root.

## Provenance and limits

- These are local working documents from the machine that produced the measurements; local paths and session identifiers inside them are provenance, not portable instructions.
- They may contain intermediate states that were later revised — the English dossier reflects the final, checked status.
- No secrets are included; API keys and tokens are never written into the reports.
