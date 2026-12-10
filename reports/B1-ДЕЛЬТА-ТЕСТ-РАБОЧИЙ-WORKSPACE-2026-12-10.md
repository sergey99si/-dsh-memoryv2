# B1-delta: тест прототипа дельты в рабочем workspace

**Дата:** 10.12.2026 · **Режим:** изолированный DSH_HOME, production не изменялся.
**Статус: PASS** — дельта применяется, fallback на полный baseline работает, компакция сохраняет
текст байт-в-байт, дублей нет; откат сверен по SHA.

## 1. Среда

| Компонент | Значение |
|---|---|
| Изолят | `C:\Users\Andrey\dsh-g1-20261210` (home, profiles\g1, sessions, project) |
| Хост | `dsh --profile g1 --host 127.0.0.1 --port 63860 --no-open`; GUI Chrome/CDP 9222 |
| Прототип | `dsh-memory-b1` (B1-артефакт), установлен в `plugin\dsh-memory`; `lib/delta.js` SHA `D03785A8DBBAB09B0A94607732CCB4CCB14DA6B563ECAF76218CE5524E079EBC` |
| `lib/index.js` прототипа | `2E2B701380691A5E8FC2CB44E095F724203A56AB8AA68182B31DA66DB301113A` (с `composeDeltaPayload`, кэшем `deliveredText` и `baselineTextHash`) |
| Сессия | `session-b1a372d4…` (стандартный пресет, история) |
| Проект | фикстура с копией `.dsh-memory`; state rev управлялся для проверки delta |

## 2. Бэкап + SHA-256 до

| Объект | SHA-256 |
|---|---|
| `cordis.patch.yml` | `D3C36EA991BDCC862D2EDD07319613C6EDE02D57A07A2C91B76888C5744E6C3F` |
| `lib/index.js` (production) | `426DF8AD2818EE163AF407E524DF021042BF9ADA7D957466A7640B62E1370EF1` |
| `lib/inject.js` | `6AFC2C1BD1359BF15AB4207914858937D683CFDFA088C2B2132E18DCFD5F7BBD` |
| `core/config.js` | `4A0833D243A7A96453FFDF0EDAFA5D22C378BD7E9A0043EEC6F57763ABABDAC1` |
| `state/current.json` | `1DCD125006DC669957D769B39A418959474353E7C18BC054618DABD92294EA9B` |
| `workspace.json` | `343CC5F6C15A1BBF2AA1FC74065E5CF8ED5BB3BA28EF647972FCECF1521FF404` |
| `lib/delta.js` (артефакт) | `D03785A8DBBAB09B0A94607732CCB4CCB14DA6B563ECAF76218CE5524E079EBC` |
| Сессии (4 шт.) | b1 `0F7CAF68…`, 2b9f `48C1EB65…`, b0210b74 `6F490DBC…`, e1111d9e `E01DE6F4…` |

Бэкап: `backup-b1delta-20261210\` (sessions, storages/projcache, profile, plugin lib/core, state,
delta-артефакт, `sessions-sha.txt`).

## 3. Применение прототипа

- Плагин изолята заменён копией `dsh-memory-b1`; `lib/index.js` содержит ветку выбора дельты
  (`composeDeltaPayload`, кэш `deliveredText`, `deliveredTextHash`, проверку
  `surfaceHasBaselineTextHash`). Инъекция выполняется внутри baseline-ветки: при известном предыдущем
  тексте и видимом хэше формируется **delta**, иначе — полный baseline.
- `lib/delta.js` доступен; импорт `from './delta.js'` присутствует.

## 4. Сценарий A — полный baseline → дельта

Первый шаг процесса (кэш пуст), state rev 62:

| seq | форма | длина | baselineTextHash | identity |
|---|---|---|---|---|
| 14 488 | **baseline** | 4 503 симв. | `b89b45ea25c0687a` | `ccaa09f1a7a16bbb` |

Затем state rev изменён 62 → 63 (плюс строка progress), отправлен следующий шаг:

| seq | форма | длина | baselineTextHash | identity |
|---|---|---|---|---|
| 14 502 | **delta** | **624 симв.** | `b89b45ea25c0687a` (хэш полного текста, к которому относится дельта) | `b6abc47233a1dead` |

**Экономия:** 4 503 → 624 симв. = **86,1 %** (снято 3 879 симв. ≈ 970 токенов при ÷4).
Текст дельты: «Project memory update (delta) … only the changed lines are listed below».

## 5. Сценарий B — рестарт и fallback

- Полный перезапуск хоста; первый шаг: инъекций **0** (поверхность уже содержит baseline текущей
  identity — дедуп, не fallback).
- State rev 63 → 64; следующий шаг: **полный baseline** seq 14 523, 4 523 симв.,
  hash `284df19f0a9fa765` — кэш после рестарта пуст → **fallback на полный baseline**.
- **Число fallbacks: 1.**

## 6. Сценарий C — компакция

- `/compact`: `command/run` 14 528 → `compaction/start` 14 529 → `summary` 14 531 → `end` 14 533
  без ошибки; `command/done` 14 534 success («Compacted 742 history items (~356323 tokens)»).
- После компакции: baseline seq **14 542**, 4 523 симв., SHA содержимого
  `40818282c1f79b61a570d71fb89ecaef29427fed60cde8f1c3b3b137a8479cd6` — **байт-в-байт совпадает**
  с baseline seq 14 523 (тот же SHA).
- **Manifest создан**: seq 14 543, 898 симв. (`memory-manifest`).
- Recall seq 14 544 (2 027 симв.) — уникальный.

## 7. Сценарий D — повторная инъекция (дедуп)

Повторный ход без изменения state:

| Проверка | Факт |
|---|---|
| Baseline/delta инъекции | **0** |
| Recall | 1 узел (395 ток.) — уникальный |
| Дубли по `baselineTextHash` | нет |
| Дыры | **0** |

## 8. Измерения

| Метрика | Значение |
|---|---|
| Полный baseline | 4 503 / 4 523 симв. (≈1 131 ток.) |
| Дельта | 624 симв. (≈156 ток.) |
| Экономия на шаге | ≈3 899 симв. ≈ **975 ток.** (86,1 %) |
| Delta-инъекций | 1 (live) |
| Fallbacks | 1 (рестарт с пустым кэшем) |
| Дублей | 0 |
| Дыр | 0 |
| Компакция | summary/end без ошибки, baseline byte-identical, manifest есть |

## 9. Критерии приёмки

| Критерий | Результат |
|---|---|
| Новая сессия: полный baseline → дельта на следующем шаге | **PASS** (4 503 → 624) |
| Рестарт: дельта/fallback корректен | **PASS** (0 инъекций при видимой identity; полный baseline при пустом кэше — 1 fallback) |
| Компакция: baseline байт-в-байт, manifest | **PASS** (SHA 14 523 = 14 542; manifest 14 543) |
| Повторная инъекция не дублируется | **PASS** (0 baseline/delta, dedupe по хэшу/identity) |
| Откат + SHA | **PASS** |

## 10. Откат и SHA после

Хост остановлен. Восстановлено: плагин из `C:\Users\Andrey\dsh-plugins\dsh-memory` (production-копия),
сессии/хранилища/профиль/state — из `backup-b1delta-20261210\`. Проверка:

| Объект | SHA после | Вердикт |
|---|---|---|
| profile | `D3C36EA9…44E6C3F` | MATCH |
| state | `1DCD1250…94EA9B` | MATCH |
| workspace | `343CC5F6…21FF404` | MATCH |
| `lib/index.js` | `426DF8AD…` | MATCH |
| `lib/inject.js` | `6AFC2C1B…` | MATCH |
| `core/config.js` | `4A0833D2…` | MATCH |
| сессии (4) | b1 `0F7CAF68…`, 2b9f `48C1EB65…`, b0210b74 `6F490DBC…`, e1111d9e `E01DE6F4…` | все MATCH |

Production не менялся: профиль `B39F13A2…16DE78`, плагин `426DF8AD…1370EF1`, allowlist
`21389660…B1B6C2`, state `1DCD1250…94EA9B`. Git-операций и удалений production не было.

## 11. Вывод

Прототип дельты в изолированном рабочем workspace работает по заявленной логике: полный baseline
при пустом кэше, дельта при изменении состояния на видимом baseline, fallback после рестарта,
байт-в-байт сохранность текста и manifest после компакции, отсутствие дублей при повторе.
Экономия на шаге — ≈975 токенов (86 % текста baseline). Раскатка в production **не выполнялась**
(NOT AUTHORIZED); это изолированный тест.

## 12. Изменённость

**Создан отчёт:** `Отчёты\B1-ДЕЛЬТА-ТЕСТ-РАБОЧИЙ-WORKSPACE-2026-12-10.md`.
**Изменён изолят** (не production): плагин заменён на B1-прототип, сессия/state/хранилища — после
теста восстановлены из `backup-b1delta-20261210\` и сверены по SHA. Production-объекты не изменялись;
хост и изолированный браузер остановлены.
