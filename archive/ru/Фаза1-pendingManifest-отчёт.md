# Фаза 1: реализация pendingManifest — отчёт

**Дата:** 07.12.2026, 22:52–22:58
**Статус:** реализовано и протестировано. **Harness НЕ перезапускался** — ожидает отдельного разрешения.
**Основание:** план v3 (согласован), поправки 1–5 приняты, T21 не блокирует Фазу 1.

---

## 1. Обязательное уточнение: полнота критической секции `manifestInFlight`

Проверено по коду до правок и подтверждено после.

**Где ставится.** В начале обработчика `agent/pre-step`, синхронно, сразу после `await next()` и до любого другого `await`:

```js
const decision = await next()
const lockSubject = payload?.agent
const releaseManifestLock = manifestLock.tryAcquire(lockSubject === undefined ? null : sessionKey(lockSubject))
const mayInject = releaseManifestLock !== null
```

**Где снимается.** В `finally` того же `try`, который охватывает всё тело обработчика до `return { ...decision, messages: [...messages, ...outbound] }`. То есть отпускание происходит после того, как сообщения сформированы и возвращены.

**Что попадает внутрь секции:** `await resolveCwd` (667) → `await buildSnapshot` (674) → проверка `surfaceHasBaseline` (715) → push baseline (719) → блок manifest → `await recallFromClusters` (был 692, теперь ниже) → `return` сообщений. Все `await` обработчика находятся внутри удерживаемого интервала.

**Поведение параллельного шага при занятом lock.** `mayInject = false`, поэтому инъекционная ветка не выполняется целиком:
- baseline не пушится (`if (mayInject && form === FORM_BASELINE && !alreadyDelivered)`);
- manifest не пушится (`if (mayInject && key !== 'unknown')`);
- `delivered.set(...)` не вызывается (`if (mayInject && form === FORM_BASELINE)`) — иначе шаг, который ничего не отправил, пометил бы неотправленный baseline как доставленный.

Шаг при этом возвращает `decision` без изменений: он не ждёт, не дублирует и не блокируется.

**Доказательство силы защиты:** мутация M1 (см. §5) отключает lock — тест T20 падает. Без мутации проходит.

## 2. Резервные копии и контрольные суммы

| Файл | До правки (SHA-256) | Резервная копия |
|---|---|---|
| `lib/index.js` | `B9311CB9…77D12E22` | `lib/index.js.bak-pending-20261207-225121` |
| `lib/inject.js` | `58966EF5…ABF3AAC1` | `lib/inject.js.bak-pending-20261207-225121` |

Контрольные суммы копий совпали с оригиналами до начала правок.

| Файл | После правки (SHA-256) |
|---|---|
| `lib/index.js` | `426DF8AD2818EE163AF407E524DF021042BF9ADA7D957466A7640B62E1370EF1` |
| `lib/inject.js` | `6AFC2C1BD1359BF15AB4207914858937D683CFDFA088C2B2132E18DCFD5F7BBD` |
| `tests/unit/pending-manifest.test.mjs` | `5400E7FF3715AC6606F7CBB67040B3FE5FA128789F1ECF6693382BE28BEF2155` |

`compaction-memory.js` не изменялся. Настройки памяти, `tools-restrict`, `.dsh-memory` не затрагивались.

## 3. Объём изменений

| Файл | Строк изменено |
|---|---|
| `lib/index.js` | +213 / −20 (798 → 985 строк) |
| `lib/inject.js` | +194 / −0 (335 → 529 строк) |
| `tests/unit/pending-manifest.test.mjs` | новый, 363 строки |

Удалено ровно 20 строк — это старый гейт `if (source === 'compact' || source === 'clear')` с комментарием. Полный diff: `Отчёты/pendingManifest-Фаза1.diff` (529 строк).

Что добавлено в `inject.js`: `MANIFEST_FORM`, `surfaceHasAnyBaseline`, `surfaceHasAnyManifest`, `surfaceHasManifestMatch`, `surfaceMaxSeq`, `MANIFEST_PLAN`, `planManifestStep`, `createSessionLock`, плюс поля `compactionId`/`restoreId` в `source` сообщения.

Что добавлено в `index.js`: экспортируемая `sessionKey()`, состояние `pendingManifest`/`confirmedEpisodes`/`manifestLock`/`manifestCounters`, листенер `compaction/summary`, блок restore+manifest в `pre-step`, повторная проверка в `turn-stopping`, lock с `finally`.

## 4. Проверки

| Проверка | Результат |
|---|---|
| `node --check lib/index.js` | код 0 |
| `node --check lib/inject.js` | код 0 |
| `node --test tests/unit` | **49 / 49 pass, 0 fail, 0 skip** |
| Базовый прогон до правок | 39 / 39 pass (10 новых тестов добавлены) |
| `npm test` | **падает, причина не в правке** (см. §7) |

## 5. Мутационные проверки: тесты имеют силу

| Мутация | Ожидание | Факт |
|---|---|---|
| M1: `mayInject = true` (lock отключён) | T20 падает | `not ok 8 - T20`, `# pass 0`, `# fail 1` ✔ |
| M2: детектор v2 `!surfaceHasBaseline(identity)` вместо `!surfaceHasAnyBaseline(agent)` | T9/T16 падает | `not ok 3 - T9/T16`, `# pass 0`, `# fail 1` ✔ |

После каждой мутации файл восстанавливался из копии; итоговый SHA совпал с приведённым в §2 (`426DF8AD…`), `node --check` — 0.

## 6. Тесты: что проверялось, ожидание, факт

Все тесты идут против реального кода плагина: `apply()` монтируется на собранный контекст, `agent/pre-step` вызывается как waterfall с `next()`, сообщения коммитятся в поверхность так же, как это делает хост. Подменён только `@deepseek-ai/dsh-llm` (harness-пакеты не слинкованы на этой машине).

| № | Что проверялось | Ожидалось | Факт | Итог |
|---|---|---|---|---|
| T15 | `sessionKey` для агента и для сессии, фолбэк на `id`, отсутствие субъекта | одна и та же строка `session-x`; `null` без id | `session-x`, `session-x`, `only-id`, `null`, `null` | **PASS** |
| T8 | `resume` без смены identity | 1 baseline, затем 0; 0 предупреждений о manifest | `['baseline']`, затем `[]`; 0 | **PASS** |
| T9/T16 | Смена `stateRev`: identity новая, старый baseline на поверхности | только baseline, manifest **нет** | `['baseline']`; `surfaceHasAnyManifest` = false | **PASS** |
| T13 | Потеря baseline без компакции (путь restore) | ровно 1 manifest, есть `restoreId`, нет `compactionId` | `['memory-manifest']`; id вида `r:<seq>:<n>`; поля `compactionId` нет | **PASS** |
| T17 | Старый manifest (`r:0:1`) на поверхности, baseline нет | новый manifest; старый не подтверждает | `['memory-manifest']`; `restoreId ≠ r:0:1` | **PASS** |
| T18 | Replay `compaction/summary` после подтверждённой доставки | новых манифестов нет | 1 manifest → `[]` → replay → `[]` | **PASS** |
| T19 | Manifest на последнем шаге, затем `turn-stopping` | поверхность перепроверяется, ложного warning нет, повтора нет | новых warning 0; следующий шаг `[]` | **PASS** |
| T20 | Два наложившихся `pre-step` одной сессии | не более одной инъекции | ровно `['baseline']` на двоих | **PASS** |
| T6 | `renderMemoryManifest` не может отработать (нет атомов), затем хранилище починили | флаг остаётся, есть warn, позже доставка | `[]` + warn `memory manifest not delivered (render:…)`, затем `['memory-manifest']` | **PASS** |
| T5 | Пять шагов после одной компакции | ровно 1 manifest | `['memory-manifest']` | **PASS** |

**Не выполнено (требует живого хоста, по плану Фаза 2):**
- **T10** — реальный `/compact` и подсчёт по `seq > compaction/start`. Не запускался.
- **T11** — реальный `clear` (и проверка, сохраняется ли `session.id`). Не запускался.
- **T21** — перезапуск плагина с незавершённым pending. Не выполнялся: исследовательский, не блокирует Фазу 1.
- **T1–T4, T12, T14** — покрыты частично: T5/T18 закрывают идемпотентность и replay, T6 — повтор; отдельные тесты на `start`/`end` и на пустую сводку не писались.

## 7. `npm test` падает не из-за правки

Скрипт в `package.json`: `node --test "tests/unit/*.test.mjs"`. На Node **v20.18.0** шаблон не раскрывается (оболочка Windows его не раскрывает, а Node 20 не принимает glob-строку):

```
Could not find 'C:\Users\Andrey\dsh-plugins\dsh-memory\tests\unit\*.test.mjs'
```

Это воспроизведено **до любых правок** — на исходном `index.js` с тем же сообщением. Рабочий вызов: `node --test tests/unit` → 49/49. Скрипт в `package.json` я не менял (вне согласованного объёма).

## 8. Отклонения от v3 (явно)

1. **`sessionKey` экспортируется** из `index.js` — v3 требовал «живёт в index.js», добавлена только директива `export` для теста T15.
2. **Разделение хелпера на два:** `surfaceHasAnyManifest(agent)` (любой манифест, для «эпизод закрыт») и `surfaceHasManifestMatch(agent, {compactionId|restoreId})` (точное подтверждение). В v3 это описано одной фразой; разделение нужно, потому что это разные вопросы.
3. **`delivered.set` теперь под `mayInject`.** Иначе шаг, пропустивший инъекцию из-за lock, пометил бы неотправленный baseline доставленным — потеря, которой в v3 не было предусмотрено.
4. **Добавлены `surfaceMaxSeq` и `planManifestStep`** — первый нужен для `restoreId` без участия часов, второй делает таблицу решений чистой и тестируемой.

Ничего сверх этого не добавлялось: recall, извлечение атомов, `compaction-memory.js`, настройки не тронуты.

## 9. Ограничения, обнаруженные при реализации

1. **Manifest без baseline.** Если агент не пересоздан между потерей контекста и шагом, `form` остаётся `DELTA` (identity не изменилась), baseline не переотправляется, а ветка restore доставляет только manifest. В наблюдавшемся хосте компакция пересоздаёт агента, поэтому `previous === undefined` → `form = BASELINE` → baseline возвращается. Поведение унаследовано от V1b и в объём v3 не входило — **не менялось**.
2. **Restore требует `previous !== undefined`.** `delivered` чистится на `agent/created` и `agent/disposed`; если `clear` пересоздаёт агента, ветка restore не сработает и останется только путь `compaction/summary`, которого при `clear` нет. Это и есть R9/T11 — не устранено, задокументировано.
3. **Тесты подменяют `dsh-llm`.** Сам контракт `createUserMessage` не проверяется этим файлом; его проверяет `tests/inject.mjs` на машине с harness-пакетами.

## 10. Следующий шаг

Перезапуск Harness **не выполнялся**. Он обязателен для активации правки (плагин загружается в рантайм, текущий процесс стартовал в 22:24:26 и держит старую версию). После перезапуска предлагается живая проверка: T8 (шаг без повторов) и T9 (смена `stateRev` → baseline без manifest). Компакция и `clear` — только после отдельного согласования.
