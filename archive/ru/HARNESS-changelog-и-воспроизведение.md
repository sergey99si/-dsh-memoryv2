# DeepSeek Harness — журнал изменений и воспроизведение

**Назначение:** полная история изменений Harness-стороны проекта (тестовые бандлы, пресеты, конфигурации, скрипты, эксперименты D1-A/D2, spill/compaction, маршрутизация), пригодная для проверки и воспроизведения.
**Дата:** 08.12.2026. **Среда:** DSH `0.2.2-rc.5`, Windows, профиль `desktop` (`C:\Users\Andrey\.dsh\profiles\desktop`).
**Рабочие ограничения:** 135 инструментов / 26 535 токенов сохраняются; MCP `video-editor` и `capcut-agent-windows` не отключаются; `contextWindow` искусственно не уменьшается; профиль меняется только после согласования; тестовые сессии — архивировать, не удалять.

---

## 1. Текущее состояние

| Параметр | Значение |
|---|---|
| Версия Harness | `0.2.2-rc.5` |
| Профиль | `desktop` |
| Бандлы (7) | `dsh-base`, `dsh-web-app`, `dsh-project-memory`, `dsh-mcp-video-editor`, `dsh-capcut-agent-windows`, `dsh-groq-analyst`, **`dsh-d2-compaction-test`** |
| `cordis.patch.yml` SHA-256 | `9B3E9A117027B952DAA33D6DE7C7AA5CBBB57B00FE2B0BBDF5F2A317482D2BE0` (не менялся) |
| `package.json` / `pnpm-lock.yaml` | `DC383949AD5C05A9…` / `5157E70303A0CAC5…` (изменены установкой D2) |
| Инструменты | 135, `toolsTokens` 26 535 |
| Сессии | 34 каталога; реестр `workspace.json` (`sessionIds` 15, `archived` 14) |
| D2-сессия | `69752980-7654-48e0-896f-f99c7070a4a4` — существует, **не архивирована** |
| D1-A-сессия | `b787e0f4…` — удалена по старой процедуре (до политики Archive) |

---

## 2. Сводная таблица изменений

| Изменение | Файл / артефакт | До | После | Статус | Проверка |
|---|---|---|---|---|---|
| **T14** deny-маска MCP | тестовый бандл `dsh-t14-base` | 135 инструментов | 55 инструментов, 12 549 ток. | Пройдено, **откатано** | Шапки/схемы: −52,7 % |
| **T15** смена маски на лету | бандл `dsh-t15-bundle` | фиксированный набор | 56→115→56→73→132→56 | Пройдено на DeepSeek, **откатано** | заголовки шапок, byte-identical |
| **D1-A** pruner (прямой вызов) | бандл `dsh-d1-pruner-test`, пресет `d1-base` | pruner 8192/4096/1024 (Host) | 5000/3500/1000 + `d1_prune` | Пройдено, **бандл снят**, профиль восстановлен | 4 замены, 27 464 симв. |
| **D2** автоматический pressure-prune | бандл `dsh-d2-compaction-test`, пресет `d2-base` | `thresholdRatio 0.8`, pruner 8192/4096/1024 | `0.03`, `retainRatio 0.005`, pruner 5000/3500/1000 | **Установлено**, сессия не архивирована | `compaction/prune` seq 27, 23 431→4 539 cp |
| **Spill M1** (проект) | `cordis.patch.yml` → `spill-policy` | `maxInlineTokens: 12500` | предложено `2500` | **Не применено** | Спецификация |
| **OOM-сценарии моделей** | реестр окон (проект D5) | адаптер 1 000 000 | объявленные окна | Не реализовано | Аудит OmniRouter |

---

## 3. D1-A — детали

**Бандл:** `C:\Users\Andrey\dsh-plugins\dsh-d1-pruner-test`

| Файл | Размер | SHA-256 (16) |
|---|---|---|
| `package.json` | 308 Б | `970E82AC5BBFC826` |
| `index.js` | 3 304 Б | `35A551BBEA0451A9` |
| `cordis.patch.yml` | 7 916 Б | `E33BF38E12D8EAB8` |

**Пресет `d1-base`** = копия детей `standard.patch.yml`, изменения:
- `tool-result-pruner`: `thresholdChars 5000 / headChars 3500 / tailChars 1000`;
- в `compaction`-группу добавлен ребёнок `- id: d1-prune` (`@local/dsh-d1-pruner-test`).

**Сессия:** `b787e0f4-d23d-49a1-8f0c-1de2e6ad351b` (удалена после отката по старой практике).
**Результаты:** 4 вызова `d1_prune(confirm=true)`; замены 21 970→4 539, 11 929→4 539, 5 543→4 539, 6 178→4 539 cp; `charsRemoved 27 464`; идемпотентность; code points (seq 103: 4 763 cp / 5 083 UTF-16 — не обрезан); оригиналы в журнале; перезагрузка сессии после рестарта — без ошибок.
**Откат:** `plugin_manager remove_bundle @local/dsh-d1-pruner-test`; ссылка `node_modules` удалена; профиль совпал с бэкапом `9B3E9A11… / 6D4E7918… / 01BDDF42…`.

---

## 4. D2 — детали (текущее состояние)

**Бандл:** `C:\Users\Andrey\dsh-plugins\dsh-d2-compaction-test`

| Файл | Размер | SHA-256 (16) |
|---|---|---|
| `package.json` | 310 Б | `8B97BD3932D16CBB` |
| `index.js` | 232 Б | `437AB3627B222719` |
| `cordis.patch.yml` | 7 921 Б | `A772F32C281C42C7` |

**Пресет `d2-base`** (копия standard), ключевые строки `cordis.patch.yml`:

```yaml
    - id: preset-d2-base
      name: '@deepseek-ai/dsh-agent-preset'
      config:
        id: d2-base
        order: 96
...
              - id: compaction-basic
                name: '@deepseek-ai/dsh-compaction-basic'
                config:
                  thresholdRatio: 0.03
                  retainRatio: 0.005
...
              - id: tool-result-pruner
                name: '@deepseek-ai/dsh-compaction-tool-result-pruner'
                config:
                  thresholdChars: 5000
                  headChars: 3500
                  tailChars: 1000
```

**Порог:** `floor(min(1 048 576 × 0.03, budget − 65 536)) = 31 457` токенов.

**Сессия D2:** `69752980-7654-48e0-896f-f99c7070a4a4` (40 событий).

| seq | событие | данные |
|---|---|---|
| 15 | `request/header` | `initial`, tools 131 |
| 25 | `tool/result` | 23 431 cp |
| 26 | `step/end` | — |
| 27 | `compaction/prune` | `shadowedSeqs [25]`, price 5991 |
| 28 | `tool/result` replace | 4 539 cp, `sourceEventSeqs [25]` |
| 29 | `compaction/start` | — |
| 31 | `compaction/end` | «summary is not smaller… (718 ≥ 266)» — суммаризация не выполнена |
| 34 | `request/header` | `series`, tools 131 |
| 38 | `turn/end` | completed |

**Контроль:** Host-сессия 26 535 токенов без изменений; в тестовой — 131 инструмент (копия пресета без 4 `team_task_*`).

**Бэкап до установки:** `временное\d2-backup-20261208-1047` (`9B3E9A11… / 6D4E7918… / 01BDDF42…`).

**Статус:** установлено; откат и архивация сессии — отдельные гейты.

---

## 5. Spill / compaction

| Механизм | Факт | Источник |
|---|---|---|
| spill-policy (Host) | `maxInlineTokens 12500`; head/tail + путь; оригинал в `%TEMP%\dsh-spill-*` | `dsh-base/cordis.patch.yml:424-427`; `dsh-spill-policy/README.md:12,43,49` |
| spill-local | root по умолчанию temp, cleanup 30 дней | README spill-local |
| pruner (Host) | `pruneSession` синхронен; `compaction/prune` + `replace` + `sourceEventSeqs` | `pruner-index.ts:136-182` |
| compaction-basic | `thresholdRatio 0.8`, `retainRatio 0.16`, headroom 65 536; pressure/overflow/manual | `compaction-basic/src/config.ts:20-204`, `lib/index.js:932-1002` |
| ручной `/compact` | pruner не вызывает | `:1002+` |
| M1 (проект) | `spill-policy` → 2 500 (id уникален) | `M1-spill-спецификация.md` |

---

## 6. Маршрутизация моделей (факты, без изменений)

| Маршрут | Факт |
|---|---|
| `deepseek-account / deepseek-flash` | окно 1 048 576, `maxTokens 256 000`, 135 инструментов работают |
| Groq | лимит 128 инструментов (`400 'tools' max 128`); TPM 8 000 / OTPM 1 000; как исполнитель не годится |
| OmniRouter | `count_tokens` работает; tools только Anthropic-формат; `POST /v1/responses/compact` не заменяет `dsh-compaction-basic` |
| Причина `400 Prompt is too long` | недекларированный `contextWindow` → адаптер берёт 1 000 000; компакция не успевает |

---

## 7. Скрипты (воспроизведение)

| Скрипт | Назначение | SHA-256 (16) |
|---|---|---|
| `временное/make-d1-bundle.py` | генерация D1-бандла из standard | `075D38C1AA1341C0` |
| `временное/make-d2-bundle.py` | генерация D2-бандла (thresholdRatio/retainRatio/pruner) | `207093F7136D0137` |
| `временное/verify-d2-bundle.py` | сверка структуры пресета с standard | `D06740B20F7BBAA4` |
| `временное/d2-measure.py` | разбор журнала D2 (prune/replace/summary) | `426883749268C8CB` |
| `временное/d2-order.py` | порядок событий D2 | `5DE9FED9AD05E1C5` |
| `временное/d1-measure.py` | разбор журнала D1-A | `89EACA6925F4D1B8` |
| `временное/d1-prune-results.py` | результаты `d1_prune` | `87D9AA54B5DFEAC1` |
| `временное/scan-secrets.py` | скан отчётов на ключи | `D9E058062EDB44F0` |

Команды установки/снятия:

```powershell
# установка
plugin_manager install_bundle target="link:C:\Users\Andrey\dsh-plugins\dsh-d2-compaction-test"
# снятие (откат)
plugin_manager remove_bundle target="@local/dsh-d2-compaction-test"
```

---

## 8. Полный откат D2 (процедура, ещё не выполнена)

1. Архивировать сессию `69752980` (GUI → Archive) — **по согласованию**.
2. `plugin_manager remove_bundle @local/dsh-d2-compaction-test` → `applied`.
3. Удалить ссылку `node_modules\@local\dsh-d2-compaction-test` (`cmd /c rmdir`).
4. Восстановить профиль из `временное\d2-backup-20261208-1047`:
   `cordis.patch.yml`, `package.json`, `pnpm-lock.yaml`.
5. Сверить SHA-256: ожидается `9B3E9A11…` / `6D4E7918…` / `01BDDF42…`.
6. Проверить `bundles = 6`, текущая сессия — 135 инструментов.
7. При расхождении `agent-default-model` — восстановить `cordis.patch.yml` из бэкапа (T15-урок).

## 9. Публичная документация

Публичный репозиторий `dsh-memory` описывает архитектуру плагина, но **не является доказательством идентичности** локальной сборке. Все выводы этого документа опираются на локальные файлы, SHA-256 и журналы, перечисленные выше.

## 10. Связанные документы

- `Отчёты/HARNESS-FULL-TECHNICAL-REPORT.md` — общее техническое досье (английский).
- `Отчёты/dsh-memory-история-изменений.md` — точные diff'ы памяти.
- `Отчёты/B1-результат.md`, `B1-протокол-проверки.md`, `B1-план-тестов.md`.
- `Отчёты/D1-A-результат.md`, `D2-результат.md`, `D2-спецификация.md`.
- `Отчёты/reports/EVIDENCE-REGISTRY.md` — реестр доказательств.
