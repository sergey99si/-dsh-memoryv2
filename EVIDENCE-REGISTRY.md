# Evidence Registry — DeepSeek Harness Context Project

Generated: 2026-12-08 12:20 · translated with local Qwen `qwen3:8b`

Environment: DeepSeek Harness `0.2.2-rc.5`, Windows, profile `desktop`.

## Key measured numbers

| Metric | Value | Confidence |
|---|---|---|
| Constant tool budget | 135 tools, 105,988 schema chars, 26,535 tokens | MEASURED |
| Tool results share of surface text | 83.8% | MEASURED |
| Investigated surface | 514,442 tokens (history ≈ 511,000) | MEASURED |
| Memory injections on surface | 546 nodes, 348,543 tokens = 67.8% | MEASURED |
| Baseline / manifest on surface | 263 / 263 (history 771 / 762) | MEASURED |
| Per-step memory cost | 1,264 tokens (811 baseline + 453 manifest) | MEASURED |
| D1-A replacements | 21,970→4,539; 11,929→4,539; 5,543→4,539; 6,178→4,539 cp; charsRemoved 27,464 | CONFIRMED |
| D2 automatic prune | prune seq 27, replace 23,431→4,539 cp, summary skipped | CONFIRMED |
| Current live surface (11:56) | 250,873 tokens; messages 247,729 | MEASURED |

## Sources

| Area | Source | What it proves | Date | Confidence |
|---|---|---|---|---|
| Tools budget | `Отчёты/Аудит-контекста-DSH.md` | 135 tools = 105 988 schema characters ≈ 26 535 tokens; distribution DSH / video-editor / capcut | 2026-12-07 | MEASURED |
| Tools budget | `Отчёты/Аудит-контекста-этап2.md` | 83.8% of surface text — tool/result; 65 of 135 tools used; 74 without calls = 13 587 tokens | 2026-12-07 | MEASURED |
| Tools budget | `Отчёты/T14-результат.md` | deny(76 MCP) provides 55 tools and 12 549 tokens (−52,7%); verified only on deepseek-flash | 2026-12-08 | MEASURED |
| Tools budget | `Отчёты/T15-результат.md` | Mask changes on the fly and is applied from the next step; header returns byte-by-byte (56 / 50 546 characters) | 2026-12-08 | MEASURED |
| History | `Отчёты/Spill-применение-отчёт.md` | spill replaces content before writing to history; original in %TEMP%\dsh-spill-*; read restores | 2026-12-07 | CONFIRMED |
| History | `dsh-spill-policy/README.md:12,43,49,57` | maxInlineTokens semantics: model receives head/tail + path; on write error, original remains visible | local build | CONFIRMED |
| History | `Отчёты/Сравнение-spill-и-tool-archive.md` | Comparison of built-in spill and third-party tool-archive; choosing in favor of spill | 2026-12-07 | ANALYSIS |
| History | `Отчёты/M1-spill-спецификация.md` | project to reduce maxInlineTokens from 12 500 to 2 500; id spill-policy is unique in the build | 2026-12-08 | PROPOSAL |
| Pruner | `dsh-compaction-tool-result-pruner/src/index.ts:136-182` | pruneSession is synchronized: compaction/prune + tool/result with surfaceOp replace and sourceEventSeqs | 0.2.2-rc.5 | CONFIRMED |
| Pruner | `Отчёты/D1-A-результат.md` | 4 replacements: 21970→4539, 11929→4539, 5543→4539, 6178→4539 cp; charsRemoved 27 464; idempotency; code points | 2026-12-08 | CONFIRMED |
| Pruner | `Отчёты/D2-результат.md` | Automatic pressure: compaction/prune seq 27, replace 23431→4539 cp, summary missing (718 ≥ 266) | 2026-12-08 | CONFIRMED |
| Pruner | `dsh-compaction-basic/lib/index.js:932-1002` | pressure triggers pruner after threshold; overflow unconditionally; compactNow (manual /compact) pruner does not trigger | 0.2.2-rc.5 | CONFIRMED |
| Pruner | `dsh-compaction-basic/src/config.ts:20-204` | formulas thresholdTokens and retainTokens; default values 0.8 / 0.16 / headroom 65 536 | 0.2.2-rc.5 | CONFIRMED |
| Memory | `Отчёты/Аудит-повторной-инъекции-dsh-memory.md` | 771 baseline / 762 manifest in history; 263/263 on the surface; 348 543 tokens = 67,8% surface; 17 identity, one repeated 316 times | 2026-12-07 | MEASURED |
| Memory | `Отчёты/Аудит-manifest-после-V1b.md` | lines 588-594, 610; matrix source/restarted/form; after V1b dedup by identity | 2026-12-07 | CONFIRMED |
| Memory | `Отчёты/Аудит-взаимодействия-memory-compaction.md` | Interaction of memory and compaction; manifest is bound to compactionId | 2026-12-07 | CONFIRMED |
| Memory | `Отчёты/План-pendingManifest.md` | Manifest flag is set via compaction/summary and removed upon surface detection. | 2026-12-07 | CONFIRMED |
| Memory | `dsh-memory/lib/index.js:701-722` | restarted includes resume/clear/compact; form=BASELINE when restarted; alreadyDelivered = surfaceHasBaseline(identity) | установленная версия | CONFIRMED |
| Memory | `dsh-memory/lib/inject.js:47-56` | baselineIdentity = sha256(projectId, branch, head, stateRev, документы) — changes on each state_write | установленная версия | CONFIRMED |
| Memory | `Отчёты/dsh-memory-отчёт-разработчику.md и dsh-memory-report-en.md` | Synopsis Report: Measurements, Root Causes C1-C7, Recommendations P1-P6, Implementation Plan | 2026-12-08 | REPORT |
| Models | `Отчёты/Groq-tools-limit.md` | Provider Groq rejects >128 tools: 400 'tools max 128'; full DSH array does not fit | 2026-12-06 | CONFIRMED |
| Models | `Отчёты/Groq-почему-не-подключался-06.12.md` | Groq Diagnostics: Proxy, Keys, Failure Causes | 2026-12-06 | ANALYSIS |
| Models | `Отчёты/OmniRouter-контекстные-окна.md` | model windows, count_tokens, Anthropic format tools; compact endpoint does not replace dsh-compaction-basic | 2026-12-07 | CONFIRMED |
| Models | `Отчёты/Model-Registry.md` | Registry of Models and Route Windows | 2026-12-07 | ANALYSIS |
| Sessions | `~/.dsh/storages/workspace.json` | Session registry: tables.workspaces[].sessionIds + global.archivedSessionIds; deletion API is missing | 2026-12-08 | MEASURED |
| Sessions | `временное/del-sessions-backup-20261208-1032` | Backup prior to cleaning e5eeb284 and b787e0f4; orphan projcache detected and deleted | 2026-12-08 | CONFIRMED |
| Sessions | `журнал 69752980 (D2)` | 40 events; header tools=131; prune/replace/summary-order; turn/end completed | 2026-12-08 | MEASURED |
| Sessions | `Отчёты/post-restart-проверка.md, Фаза2-проверка-после-перезапуска.md` | Session load after restart; no errors in replay | 2026-12-07 | MEASURED |
| Profile | `временное/d1-backup-20261208-0058` | profile up to D1-A: cordis.patch.yml 9B3E9A11…, package 6D4E7918…, lock 01BDDF42… | 2026-12-08 | CONFIRMED |
| Profile | `временное/d2-backup-20261208-1047` | profile before D2: same three SHA; after installing d2, package and lock changed | 2026-12-08 | CONFIRMED |
| Profile | `временное/t14-backup-20261207-2101, t15-backup-20261208-0022` | Backups of previous experiments; T14/T15 extracted via SHA | 2026-12-07/08 | CONFIRMED |
| Measurements | `Отчёты/Проект-оптимизации-памяти-и-истории.md` | baseline M1/M2/M3: surface 21 324; baseline 4 286; recall 3 677; tool/result 9 nodes = 48 102 characters | 2026-12-08 | MEASURED |
| Measurements | `~/.dsh/storages/session_projcache/sessions/session-2840daa4….json` | live metric 11:56: surface 250 873, messages 247 729, system 3 144, tools 26 535 | 2026-12-08 | MEASURED |
| Summary | `Отчёты/HARNESS-FULL-TECHNICAL-REPORT.md` | Full technical dossier of the project in English: history, audits, D1-A, D2, architecture, plan | 2026-12-08 | REPORT |
| Summary | `Отчёты/ИТОГОВЫЙ_отчёт_сессии.md` | Summary of Work 03.12.2026 (Project Context) | 2026-12-03 | REPORT |

## Notes

- All measurements were taken on the local build listed above; version drift is possible.
- D1-A is completed and rolled back; D2 is passed and its bundle was still installed at report time.
- Translation is machine-assisted (Qwen 3 8B); numbers, paths and identifiers were preserved as-is.
