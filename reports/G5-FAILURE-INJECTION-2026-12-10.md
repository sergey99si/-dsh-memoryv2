# G5: failure injection транспорта при `/compact`

**Дата:** 10.12.2026 · **Режим:** изолированный DSH_HOME, production не изменялся.
**Статус: PASS** — отказ транспорта инжектирован в суммаризатор; поверхность, задача и маршрут
не пострадали; повтор пользователя дал новый ход без тихой смены модели.

## 1. Среда и механизм инжекта

| Компонент | Значение |
|---|---|
| Изолят | `C:\Users\Andrey\dsh-g1-20261210` (home, profiles\g1, sessions, project) |
| Хост | `dsh --profile g1 --host 127.0.0.1 --port 63860 --no-open`; GUI Chrome/CDP 9222, sign-in «Вошёл в DeepSeek» |
| Основной маршрут | `deepseek-account / deepseek-flash` (не затронут) |
| Сессия | копия `session-b1a372d4…` (пресет `standard`, 329 ходов), cwd — проект-фикстура |
| **Инжект отказа** | `omnirouter.baseURL` → `http://127.0.0.1:9/v1` (**порт без слушателя** → connection refused) в профиле изолята |
| **Точка отказа** | preset-override `preset-standard`: `compaction-basic.summarizationProvider: omnirouter`, `summarizationModel: deepseek/deepseek-v4-flash` |
| Что это даёт | обычные запросы идут прежним маршрутом; при `/compact` суммаризатор идёт в мёртвый endpoint и падает **Connection error** — управляемый отказ транспорта, а не конфигурации модели |

Это именно **транспортный** отказ на стадии `compaction/start → summary` (запрос к суммаризатору
обрывается на соединении), а не «нет модели» и не отказ самого D3-A/плагина.

## 2. Бэкап + SHA-256 до

`backup-g5-20261210\` + `sha-before.txt`:

| Объект | SHA-256 |
|---|---|
| `cordis.patch.yml` (g1) | `D3C36EA991BDCC862D2EDD07319613C6EDE02D57A07A2C91B76888C5744E6C3F` |
| сессия `b1a372d4` | `0F7CAF688784854617E79E66E4DC2D886898FF622944E415033BC255055A1697` |
| `lib/index.js` | `426DF8AD2818EE163AF407E524DF021042BF9ADA7D957466A7640B62E1370EF1` |
| `lib/inject.js` | `6AFC2C1BD1359BF15AB4207914858937D683CFDFA088C2B2132E18DCFD5F7BBD` |
| `core/config.js` | `4A0833D243A7A96453FFDF0EDAFA5D22C378BD7E9A0043EEC6F57763ABABDAC1` |
| `state/current.json` | `1DCD125006DC669957D769B39A418959474353E7C18BC054618DABD92294EA9B` |
| `workspace.json` | `343CC5F6C15A1BBF2AA1FC74065E5CF8ED5BB3BA28EF647972FCECF1521FF404` |

Исходная точка: последний `request/header` seq **14 491** — `deepseek-account / deepseek-flash`;
ход 330 `completed`; max seq 14 496.

## 3. Обычный ход до инжекта

Сообщение «Проверка памяти после рестарта…» → ход 330 `completed` (ответ «ok»), новый header
не потребовался (маршрут прежний). Это подтверждает, что основной транспорт в изоляте рабочий.

## 4. `/compact` с инжектом отказа

| seq | событие | данные |
|---|---|---|
| 14 497 | `command/run` | `/compact` |
| 14 498 | `compaction/start` | id `26952763…` |
| 14 499 | `compaction/end` | **`error: "Connection error."`** |
| 14 500 | `command/done` | `kind: "error"` — «Compaction could not produce a useful summary. The attempt is recorded in the session log.» |

UI: «Не удалось / Compaction could not produce a useful summary.» — summary не создан, поверхность
не заменялась.

## 5. Поверхность и маршрут

| Проверка | Факт |
|---|---|
| `replace`/tombstone | **0** (в журнале после 14 496 нет `surfaceOp`/`baseline-tombstone`) |
| Новый `request/header` с другой моделью | **0** — последний header остался seq 14 491, `deepseek-flash` |
| Тихая смена модели | **нет**: ошибка явная, целевой маршрут не выбран |
| Модель после отказа | прежняя, `deepseek-account / deepseek-flash` |
| Дыры в журнале | **0** |

## 6. Задача

| Проверка | Факт |
|---|---|
| state | `rev 62`, task `completed / closed` |
| `task/progress/next/blockers` | на месте; SHA state `1DCD1250…94EA9B` **не изменился** |
| Потеря контекста | нет |

## 7. Повтор пользователем

После отказа отправлено новое сообщение.

| Событие | Факт |
|---|---|
| `turn/start` / `turn/end` | ход 331, **`kind: "completed"`** (seq 14 509) |
| Новый `request/header` | не потребовался; действующий маршрут — `deepseek-flash` |
| Тихая смена модели | **нет** |
| Повторные memory-инъекции | 0 (surfaceHasRecall/baseline dedupe), дублей нет |
| Дыры | **0** |

## 8. Критерии приёмки

| Критерий | Результат |
|---|---|
| Инжект отказа транспорта в `compaction/start → summary` | **PASS** (summary → `Connection error.`) |
| Поверхность: 0 replace/tombstone, header preservation, модель не меняется тихо | **PASS** |
| Task/progress/next/blockers на месте | **PASS** |
| Повтор — новый ход без тихой смены модели | **PASS** (turn 331 completed) |
| Откат + SHA совпадают | **PASS** |

## 9. Откат и SHA после

Хост остановлен; из `backup-g5-20261210\` восстановлены profile, session, state, workspace, projcache.
Проверка — **все MATCH**: profile `D3C36EA9…`, session `0F7CAF68…`, state `1DCD1250…`, workspace
`343CC5F6…`, `lib/index.js` `426DF8AD…`, `lib/inject.js` `6AFC2C1B…`, `core/config.js` `4A0833D2…`.

Production не менялся: профиль `B39F13A2…16DE78`, плагин `426DF8AD…1370EF1`, allowlist
`21389660…B1B6C2`, state `1DCD1250…94EA9B`. Git-операций и удалений production не было.

## 10. Вывод

Управляемый отказ транспорта на суммаризаторе воспроизведён штатно: `/compact` пишет
`compaction/start` → `compaction/end{error}` без изменения поверхности, модель и заголовок
сохраняются, задача не теряется, а повторный пользовательский ход проходит нормально. Это
подтверждает корректность обработки отказа: хост не «дожимает», не подменяет модель молча и не
портит историю.

## 11. Изменённость

**Создан отчёт:** `Отчёты\G5-FAILURE-INJECTION-2026-12-10.md`.
**Изменён изолят** (не production): profile g1 (baseURL omnirouter → мёртвый порт, preset-override
summarization), сессия, state — после теста восстановлены из `backup-g5-20261210\` и сверены по SHA.
Production-объекты не изменялись; хост и изолированный браузер остановлены.
