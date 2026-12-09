# C1/D3-A — возврат к работе: оценка и план (фаза 1, read-only)

Дата: 2026-12-09, 19:44. Режим: **только чтение**; production не менялся. Метки: `[КОД]`, `[ИЗМЕРЕНО]`, `[ПЛАН]`.

## 1. Резюме

Возврат возможен без переписывания D3-A «по памяти»: фиксированная реализация **уже есть в архивах**
(`d3a-createusermsg-copy-archive-20261209-1820.zip`: `index.js` `FEB69D07…C995D0`; `inject.js`/`config.js`
не менялись: `9DD4288C…`, `F58F9357…`). Блокер UI/реестра **снят ранее** (формат журнала: первый
zstd-фрейм = одна строка заголовка) — это read-only исправление, не код. Остаётся один незакрытый пункт:
**`/compact` упирается в `DeepSeek Messages transport failed`** — ошибка транспорта провайдера, не D3-A.

| Направление | Read-only? | Нужна мутация? | Оценка |
|---|---|---|---|
| Z1 транспорт (`/compact`) | да: повтор с debug-логом | только если код-фикс (ретрай/таймаут) | низкая (инфра) |
| Z2 реестр/UI | **блокер уже снят** | нет | — |
| Z3 D3-A код | — | да: восстановить из архива (3 файла) | низкая (SHA сверены) |
| Z4 тесты | replay — копии; `/compact` — живой хост | копии/изолят | средняя |
| Выгода | ≈1–5 % промпта (сессии без компакции) | — | как в парковке |

## 2. Z1 — транспорт провайдера (`transport failed`)

**Где падает `[КОД]`:** `dsh-llm-deepseek/lib/index.js` (`AA4DE6CF…D26258`).

- `:2211-2238` — `generate()`: итератор `this.request(...)` обёрнут watchdog’ом (idle timeout) и `try/catch`;
- `:2229-2233` — в catch: `TIMEOUT` (idle) → `ABORTED` (signal) → `LlmError` пробрасывается как есть →
  иначе `new LlmError("DeepSeek Messages transport failed", "TRANSPORT", { cause })`;
- вывод: `TRANSPORT` = **любое не-LlmError исключение внутри итератора потока** (сетевой обрыв,
  неожиданный ответ/стрим), т.е. вероятнее **инфраструктура**, чем логика D3-A;
- причина **не сохраняется** в событии: в `compaction/end` (compaction-basic.js `:487-499`, `errorChain(error)`)
  попадает только текст; в журнале копии был только `"DeepSeek Messages transport failed"`;
- авто-ретрая в этом пути нет: `retryPolicy` объявлен/валидируется (`:393`, `:516`), но в stream-пути
  `retryPolicy.` не вызывается (поиск по файлу — 0 вхождений после `:516`), т.е. одиночный отказ
  не повторяется автоматически.

**Что нужно, чтобы закрыть пункт:** повтор `/compact` на изолированном хосте при доступном провайдере
(debug-лог даст `errorCode`/status/cause). Read-only диагностика возможна; мутация (ретрай/таймаут
в адаптере) — только если повтор стабильно падает и причина кодовая.

## 3. Z2 — блокер UI/реестра (уже снят)

Причина из расследования (`C1-D3A-UI-РЕЕСТР-БЛОК.md` + `C1-D3A-ДИАГ-ИЗОЛЯТ.md`): копия сессии была
пересобрана в **один zstd-фрейм** → `readGenerationHeader` бросал «first frame is not exactly one header
line» → `listArtifacts` молча пропускал (`sessionPersistence.list()=0`) → `candidateMatches=false` →
`workspace.json` перезаписывался без копии. После пересборки в **два фрейма** (заголовок / остальное):
`list=1`, копия видна в UI, реестр сохранён.

Ключевые пути `[КОД]`: `dsh-workspace/lib/index.js` (`8964C54F…687848`): `:102-103` (фильтр при чтении),
`:178-182` (перезапись отфильтрованного списка), `:367` (`candidateMatches`), `:881-900` (`indexHeader`);
`dsh-session-persistence-jsonl/lib/index.js` (`69EFEF5F…30C9B7`): `:3110-3145` (`listArtifacts`, молчаливый
skip). **Мутация кода не нужна.** Остаётся соблюсти порядок: канонический cwd копии = путь workspace,
два фрейма, не создавать новых сессий до открытия копии.

## 4. Z3 — план ре-реализации D3-A

Источник истины — архив, не «память»:

| Файл | SHA (из архива Phase 2 / фикс-прогона) |
|---|---|
| `plugin\lib\index.js` | `FEB69D070D156C92CB0407F70B486FA06241240F289A103EB54C05C425C995D0` |
| `plugin\lib\inject.js` | `9DD4288C81CA2007DC854817625637E93E346EBC60E80F97DEF24F6BE8BB81F8` |
| `plugin\core\config.js` | `F58F9357DDF6A9E27C71E4640629B45EE9E8FD706E02C7C0005E5D7A9D9DCBD0` |

Источник: `временное\d3a-createusermsg-copy-archive-20261209-1820.zip` (SHA `D4A03118…0859`) или
`временное\p2r2-diag-archive-20261209-1841.zip` (`7F13F899…D25B`). План:

1. распаковать архив в карантин `временное\d3a-return\`; сверить SHA трёх файлов (должны совпасть);
2. бэкапы production `*.bak-d3a-return-YYYYMMDD-HHMM` (они же = текущие SHA);
3. применить `index.js`/`inject.js`/`config.js` (production-путь `C:\Users\Andrey\dsh-plugins\dsh-memory`),
   SHA до/после; `node --check` — exit 0;
4. фича включается только флагом (`singleBaseline`), т.е. применение кода само по себе inert.

**Риски:** замена `index.js` затрагивает инъекцию памяти (baseline/manifest) — нужен откат бэкапом;
`inject.js`/`config.js` не менялись — их можно не трогать, если SHA совпадают с production; расхождение
архива и production фиксировать и не применять «частично».

## 5. Z4 — план тестирования

| Этап | Изоляция | Ожидание |
|---|---|---|
| T1 Stage 4 offline replay | копия `20def496` (два фрейма) | 28 baseline → **1 + 27 tombstone**, 0 дыр/дублей, повтор — 0 `replace`, `node --check` exit 0 |
| T2 живой replay | изолированный `DSH_HOME`, workspace cwd = cwd копии, без новых сессий | 1 baseline + 27 tombstone, `replace` в `createUserMessage`-форме, реестр сохраняет копию |
| T3 `/compact` | тот же изолят, при доступном провайдере | `compaction/start` → `summary` → `end`, после хода 1 baseline + 1 manifest, 0 дыр |
| T4 `createUserMessage` | в T2 | все `replace` несут `content`+`source`, нет `lacks an identified message` |
| T5 UI | после T2 | `sessionPersistence.list()=1`, обе сессии в UI |

Критерии PASS: T1 28→1+27/идемпотентность; T2 форма сообщений + 0 дыр; T3 summary создан (не transport
failed); T4 0 ошибок валидации; T5 копия видна без перезаписи реестра.

## 6. SHAs прочитанного

| Объект | SHA-256 |
|---|---|
| `dsh-llm-deepseek/lib/index.js` (извлечён из asar) | `AA4DE6CF5136D17534EE7C2C0CC43D9B17B2F1E0C9DC250C2B44A7F694D26258` |
| `compaction-basic.js` (извлечён) | `E1A3019949D01B22BAA91D6EB672D9559D76B97FB5BB45E0428715A316BF11D4` |
| `dsh-workspace/lib/index.js` (извлечён ранее) | `8964C54F3C3F2FD79ED92E5FB1413D84BA80272C4EB984677AAF70BF4D687848` |
| `dsh-session-persistence-jsonl/lib/index.js` (извлечён ранее) | `69EFEF5F84DDDF947032BC1425067878FA610416C8885ACDE2DED9B01230C9B7` |
| `C1-D3A-ФИНАЛ-ПАРК.md` | `2EB1BE4D537E7CDD4555BAF2CD3884C2F3D24ABC9BEF841BDE0888E3BECCD678` |
| `C1-D3A-ФИКС-CREATEUSERMSG.md` | `AF9D485BFB94291AC0B2DAB826B24F7FF287806BFEA287D964CEC0B9C3D2E452` |
| `C1-D3A-ДИАГ-ИЗОЛЯТ.md` | `832DCEF6EC1C72FA73872DC5EC9901A12D3185530A00D1D732BA2313999BAB22` |
| `C1-D3A-UI-РЕЕСТР-БЛОК.md` | `D1475B68C07BC434CBFBFFF038D9A179EEBC86F327AAC0F821D2AE776C8AD77C` |

Production в этой фазе **не менялся**. Текущие значения (после ранее одобренной раскатки intent-router
и активации тестового workspace): `index.js` `426DF8AD…`, `inject.js` `6AFC2C1B…`, `config.js`
`4A0833D2…`, профиль `cordis.patch.yml` `B39F13A2…` (строка intent-router), `workspace.json`
`7CC88B34…` (тестовый workspace добавлен), state `1DCD1250…`, оригинал `20def496` `4E1FE348…`.

## 7. Разделение read-only / мутация

- **Read-only (можно сейчас):** повтор `/compact` с debug-логом (диагностика), сверка SHA архива,
  пересборка копии в два фрейма, offline replay.
- **Требует отдельного «да»:** применение трёх файлов D3-A в production (`*.bak-d3a-return-*`),
  живой изолированный хост с sign-in, `/compact` на копии, любая правка адаптера транспорта.

## 8. Изменённость

**Изменён только:** `Отчёты\C1-D3A-ВОЗВРАТ-ПЛАН.md`. Production не менялся; скрипты `временное\*.mjs`
(read-only) — служебные, к production не относятся.
