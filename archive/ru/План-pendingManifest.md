# Технический план v3: механизм `pendingManifest` для dsh-memory

**Статус:** план на согласование; **код не изменялся**
**Дата:** 07.12.2026, редакция 3
**Что изменилось против v2 (пять поправок по разбору):**
1. Детектор потери контекста исправлен: `surfaceHasAnyBaseline` вместо `!alreadyDelivered` — иначе обычная смена `stateRev` принималась бы за потерю.
2. Введён `restoreId` вместо сравнения по времени; идентификация доставки — точное совпадение id.
3. Подтверждённые ключи хранятся отдельно, replay после доставки не создаёт новую задачу.
4. `turn-stopping` сначала повторно проверяет поверхность; состояния `renderFailed` и `deliveryUnconfirmed` разделены.
5. `sessionKey()` ограничен `index.js`; `compaction-memory.js` в объём работ **не входит**.
6. Дополнительно: R5 подтверждён по коду — критическая секция асинхронна, защита обязательна.
7. Добавлены тесты T16–T21.

**Плагин:** `C:\Users\Andrey\dsh-plugins\dsh-memory` — index.js 793 стр., inject.js 335, compaction-memory.js 308.

---

## 1. Дефект, который закрывается

`index.js:610` — `if (source === 'compact' || source === 'clear')`. `source` берётся из `startSource` — `WeakMap` по объекту агента (`index.js:525`), заполняется только в `agent/created` (`527-535`). В этой сборке хост не присылает `'compact'`; это зафиксировано в `index.js:583-587`: *«the observed local build only announces `startup`»*.

Эмпирика 07.12.2026: `renderMemoryManifest` исправна (`ok:true`, 400 атомов, 858 симв.), но после `/compact` (seq 68087) — 1 baseline и **0** manifest. Условие недостижимо.

Менять `610` на `'resume'` бессмысленно: та же предпосылка, другое слово.

## 2. Опора в существующем коде

| Механизм | Где | Что даёт |
|---|---|---|
| `session/event` | `index.js:327-329` | `compaction/*` с `seq`, `data.compactionId`, `data.summary`, `data.shadowedRange` |
| Резолв корня | `index.js:306-316` | `session.header.cwd` |
| Канал инъекции | `index.js:739-747` | только `decision.messages`; инбокс не работает (комментарий 741-745) |
| Скан поверхности | `inject.js:146-162, 210-228` | `surfaceHasBaseline` / `surfaceHasRecall` |
| Идемпотентность извлечения атомов | `compaction-memory.js:67, 155-168` | собственный ключ; **не трогаем** |
| Хук конца хода | `index.js:755` | `agent/turn-stopping` |

Доказательство достаточности поверхности: V1b работает потому, что инъекция шага N видна в `agent.session.surface.nodes` на шаге N+1.

## 3. Порядок событий (факт из журнала)

```
68087 compaction/start   (sourceCommandId)
68089 compaction/summary (shadowedRange 66040..68081)
68090 user/message       (compact-checkpoint)
68091 compaction/end
68094 turn/start
68096 step/start
68101 user/message       (form: baseline)
68102 project-memory:recall
```

`compaction/summary` пришёл **до** первого `pre-step`; в том же ходе ещё **12** `step/start`; `agent/created` в журнале — **0** за всю сессию.

**Важно:** это наблюдение одного прогона, а не гарантия порядка хоста. Отсюда вторая независимая ветка `restore` (§4.2).

## 4. Три решения

### 4.1 Попытки: без лимита

- одна попытка формирования за `pre-step`;
- ошибка → флаг остаётся, лог;
- подтверждение — только по поверхности;
- троттлинг логов по ключу `${sessionKey}\u0000${episodeId}\u0000${reason}`;
- без ограничения числа попыток; вычислительная нагрузка ограничена тем, что попытка одна на шаг.

Два **разных** состояния вместо одного `lastError`:
- `renderFailed` — manifest не сформирован (`ok !== true` или исключение);
- `deliveryUnconfirmed` — сформирован и добавлен в ответ, но поверхность не подтвердила.

### 4.2 Детектор потери baseline: исправлен

**Ошибка v2:** `previous !== undefined && !alreadyDelivered`. `alreadyDelivered` проверяет baseline **с текущей identity** (`inject.js:146-162`). При обычной смене `stateRev` старая identity не совпадает с новой, `surfaceHasBaseline` возвращает `false`, старый baseline ещё на поверхности — детектор ложно решил бы, что контекст потерян, и прислал бы лишний manifest. Это противоречит T9.

**Исправление:**

```
previous !== undefined && !surfaceHasAnyBaseline(agent)
```

`surfaceHasAnyBaseline(agent)` — новый хелпер: скан `surface.nodes` → `type === 'user/message'` → `source.kind === 'project-memory'` → `source.form === 'baseline'`, **без сравнения identity**.

| Состояние поверхности | Новая identity | Решение |
|---|---|---|
| Старый baseline остался | Да | только новый baseline, manifest не нужен |
| Baseline исчез полностью | любое | baseline + manifest |
| Baseline не было, `previous` пуст | любое | обычный первый запуск, manifest не нужен |

**Терминология:** это не «детектор `clear`», а **обнаружение потери baseline в существующей сессии** — срабатывает при компакции, очистке и любой другой операции хоста, убирающей baseline.

**Пределы:** если `clear` создаёт **новый** `session.id`, `previous` не существует и состояние неотличимо от первого запуска. Проверить нельзя: в журнале нет ни одного события `clear`, последний `session/end-seed` (67976) имеет `data: {}`. Это отдельный проверочный шаг (§9.6).

### 4.3 Пустая сводка

Факт компакции → флаг ставится (условие: `data.compactionId` — непустая строка). Содержимое сводки влияет только на извлечение атомов (`compaction-memory.js:262-269`). Manifest строится из текущего хранилища, не из текста сводки.

## 5. Целевой дизайн

### 5.1 Состояние

```js
/** @type {Map<string, {
 *   kind: 'compaction' | 'restore',
 *   compactionId: string | null,
 *   restoreId: string | null,
 *   episodeId: string,
 *   seenAtSeq: number,
 *   renderFailed: boolean,
 *   deliveryUnconfirmed: boolean,
 *   loggedReasons: Set<string>,
 * }>} */
const pendingManifest = new Map()
/** @type {Set<string>} подтверждённые эпизоды, ключ `${sessionKey}\0${episodeId}` */
const confirmedEpisodes = new Set()   // потолок 256, вытеснение старейшего
/** @type {Set<string>} сессии, где инъекция уже в полёте */
const manifestInFlight = new Set()
```

Одна запись на сессию, «последний побеждает». `episodeId` = `c:<compactionId>` для компакции, `r:<seenAtSeq>:<n>` для restore.

`restoreId` — тот же `episodeId`, записывается в `source` сообщения, поэтому подтверждение точное, без сравнения времени с номером события.

### 5.2 Переходы

| Событие | Действие |
|---|---|
| `session/event` → `compaction/summary`, `compactionId` непустой | если `${sessionKey}\0c:<id>` в `confirmedEpisodes` → игнор (лог debug). Иначе `pendingManifest.set(sessionKey, {kind:'compaction', compactionId, restoreId:null, episodeId:'c:<id>', seenAtSeq: maxSurfaceSeq, ...})` |
| `pre-step`, записи нет, `previous !== undefined && !surfaceHasAnyBaseline(agent)` | создать `{kind:'restore', compactionId:null, restoreId:'r:<seenAtSeq>:<n>', episodeId: тот же, ...}` |
| `pre-step`, запись есть | порядок проверок ниже |
| подтверждение компакции | на поверхности есть manifest с `source.compactionId === entry.compactionId` |
| подтверждение restore | на поверхности есть manifest с `source.restoreId === entry.restoreId` |
| эпизод закрыт | `surfaceHasAnyBaseline(agent) && surfaceHasAnyManifest(agent)` → инъекция не нужна (страховка для опоздавшего `compaction/summary` после restore) |
| подтверждено | `pendingManifest.delete(sessionKey)`, `confirmedEpisodes.add(key)` |
| инъекция | manifest в `outbound` **после** baseline: baseline → manifest → recall |
| baseline уже на поверхности, манифеста нет | manifest добавляется отдельно, без baseline |
| `renderFailed` | `warn` с троттлингом, запись остаётся |
| `turn-stopping` | **сначала** повторная проверка поверхности; подтверждено → удалить запись; иначе `warn` один раз на эпизод |
| `agent/disposed` | запись **не** удалять: сессия может возобновиться |

Порядок проверок в `pre-step`:

```
1. confirmed by id  → delete + remember confirmed, выход
2. episode closed   → delete, выход
3. иначе            → одна попытка инъекции
```

### 5.3 Внутреннее противоречие v2 устранено: `sessionKey()`

В v2 §6 требовался «единый ключ для всех механизмов», а §9/§12 запрещали трогать `compaction-memory.js`. Противоречие снимается так:

- `compaction-memory.js` **не трогаем**: у него свой ключ идемпотентности извлечения атомов (`compaction-memory.js:67`), к доставке manifest он отношения не имеет;
- единый `sessionKey()` нужен **только** для постановки и чтения `pendingManifest`, и живёт в `index.js`.

**Как обработчик события получает идентификатор:** `session/event` отдаёт `session`, а не `agent`. Поэтому:

```js
function sessionKey(x) {
  const holder = x?.session ?? x                      // agent → session; session → сама
  const id = holder?.header?.id ?? holder?.id
  return typeof id === 'string' && id !== '' ? id : null
}
```

Обе формы проходят через одну функцию. Что `header.id` действительно заполнен — видно по `.dsh-memory/state/current.json`: `updatedBy.sessionId = session-2840daa4-…`, а это значение пишется через `sessionIdOf(agent)` = `agent.session.header.id ?? agent.session.id` (`index.js:191-194`).

**Что всё ещё требует проверки:** что `session.header.id` и `session.id` в событии — одна и та же строка. Риск снимается тем, что функция берёт `header.id` первым и падает на `id` только при его отсутствии; расхождение надо проверить тестом T15.

### 5.4 Почему не инбокс и не `delivered`

- Инбокс: `index.js:741-745` — на pre-step список сообщений уже захвачен.
- `delivered`: про baseline-identity; manifest не должен сдвигать `delivered.set(key, identity)` (`index.js:627`).

## 6. Гонки

### R5 подтверждён кодом — защита обязательна

Обработчик `agent/pre-step` асинхронен, и критическая секция пересекает `await`:

```
547  const decision = await next()
558  const cwd = await resolveCwd(ctx, agent)
565  const snapshot = await buildSnapshot({...})
594  const alreadyDelivered = surfaceHasBaseline(agent, snapshot.identity)
598  outbound.push(createInjectionMessage(...))     // baseline
614  outbound.push(createInjectionMessage(...))     // manifest
692  recall = await recallFromClusters({...})       // ⚠ await ПОСЛЕ добавления
747  return { ...decision, messages: [...messages, ...outbound] }
```

Между проверкой поверхности (594) и фактической фиксацией сообщений (747) стоит `await recallFromClusters` — вызов, который при включённом роутере ходит в модель и может занимать секунды. Если два `pre-step` одной сессии наложатся, оба увидят «манифеста нет» и оба добавят сообщение.

**Мера:** `manifestInFlight` — `Set` по `sessionKey`, ставится **синхронно** перед проверкой поверхности, снимается в `finally` вокруг секции до `return`. Это защита от одновременного выполнения, а не флаг доставки: снимается всегда, даже при ошибке.

Тот же дефект класса существует и у baseline (V1b): окно между `594` и `747` общее. Защита закрывает и его; отдельной правки V1b не требуется.

### Остальные гонки

| № | Гонка | Анализ | Мера |
|---|---|---|---|
| R1 | `session/event` опаздывает | порядок подтверждён одним прогоном, гарантии хоста нет | ветка `restore` ставит флаг прямо в `pre-step`; при опоздавшем summary сработает «эпизод закрыт» |
| R2 | Два summary до шага | на поверхности только последний `shadowedRange` | одна запись на сессию; `set` заменяет, `outbound` ещё не сформирован |
| R3 | Replay после доставки | `delete` + повторный summary создал бы новую задачу | `confirmedEpisodes`; проверка до постановки |
| R4 | Компакция между шагами | уже возвращённые сообщения не переигрываются | флаг подхватит следующий шаг; страхует `restore` |
| R6 | Собственные `user/message` | листенер реагирует только на `compaction/summary` | флаг от своих событий не ставится |
| R7 | Пересоздание агента | `Map` по сессии, не по агенту | работает в пределах процесса |
| R8 | `ok:true`, доставки нет | подтверждение по поверхности | повтор на следующем шаге |
| R9 | **Перезапуск процесса/плагина** | `Map`, `confirmedEpisodes`, `delivered` живут в памяти процесса | потеря состояния неизбежна; восстановление только если хост переигрывает `compaction/summary` при resume (T21) |

## 7. Тесты

| № | Тип | Проверка | Ожидание |
|---|---|---|---|
| T1 | unit | `compaction/summary` ставит флаг; `start`/`end` — нет | флаг только после summary |
| T2 | unit | подтверждение по `compactionId`: свой найден, чужой — нет | true / false |
| T3 | unit | два summary до шага | 1 инъекция, последний id |
| T4 | unit | реплей summary с тем же id | повторной инъекции нет |
| T5 | unit | пять pre-step подряд | ровно 1 инъекция |
| T6 | unit | `renderFailed` на шагах 1..N, затем успех | инъекция на первом успешном, флаг не снят досрочно |
| T7 | unit | сообщение отклонено (несериализуемо) | флаг цел, следующий шаг пробует снова |
| T8 | regression | `resume` без смены identity | 0 baseline, 0 manifest |
| T9 | regression | смена identity (`stateRev`) при `resume` | 1 baseline, manifest **нет** |
| T10 | integration | `/compact` | по `seq > compaction/start`: 1 baseline + **1** manifest |
| T11 | integration | `clear` | 1 baseline + 1 manifest; зафиксировать, сохраняется ли `session.id` |
| T12 | unit | пустая сводка | флаг ставится, атомы не добавляются |
| T13 | unit | restore: `previous` задан, baseline исчез, компакции не было | флаг ставится, manifest доставлен |
| T14 | unit | одинаковый `renderFailed` на 10 шагах | 1 запись в журнале, не 10 |
| T15 | unit | `sessionKey` для agent и для session дают одну строку | совпадение; при расхождении — явный признак |
| **T16** | unit | identity сменилась, старый baseline на поверхности | только baseline, **без** manifest |
| **T17** | unit | baseline исчез, старый manifest остался | старый manifest **не** подтверждает новую restore-доставку |
| **T18** | unit | повтор summary после подтверждённой доставки | второго manifest нет |
| **T19** | unit | manifest добавлен на последнем шаге, затем `turn-stopping` | поверхность перепроверяется, ложного warning нет |
| **T20** | unit | два наложившихся `pre-step` одной сессии (искусственная задержка в `recallFromClusters`) | не более одной инъекции |
| **T21** | integration, **не доказано** | перезапуск плагина с незавершённым pending | установить, переигрывает ли хост `compaction/summary` при resume |

T21 — исследовательский: он не проверяет код, а выясняет поведение хоста. Пока результата нет, ограничение R9 остаётся документированным, а не решённым.

Интеграционные измерения — `временное\verify-compact-seq.py before|after`; считаются события с `seq > seq(compaction/start)`, старый диапазон сверяется по хэшам.

## 8. Порядок внедрения, откат. Фазы

**Фаза 1 (после согласования v3):**

1. Бэкапы `lib\index.js.bak-pending-<ts>`, `lib\inject.js.bak-pending-<ts>`; сверить SHA-256.
2. Правки: `inject.js` (`surfaceHasAnyBaseline`, `surfaceHasAnyManifest`, `restoreId`/`compactionId` в `source`), `index.js` (`sessionKey`, листенер `session/event`, блок в `pre-step`, `manifestInFlight`, `confirmedEpisodes`, `turn-stopping`). Строка `610` заменяется блоком.
3. `node --check lib\index.js`; `npm test` — обязательно T8, T9, T16, T20.
4. Перезапуск Harness.
5. Живая проверка T8 и T9. При любом отклонении — откат.

**Фаза 2 (отдельное согласование):** `/compact` (T10), затем `clear` (T11), затем T21.

`compaction-memory.js` и `.dsh-memory` не трогаются; правка не пишет в хранилище памяти. Откат: копия из бэкапа → `node --check` → перезапуск.

## 9. Проверено на живых данных 07.12.2026

- `/compact` (seq 68087): baseline 1 (`68101`), manifest **0**.
- `stateRev 15 → 16`: ровно одна доп. инъекция `68361` (identity `ad47ebb4813dd5a6`), затем 2 шага без повторов.
- `stateRev 16 → 18` (исправление моих записей): следствие — ещё одна baseline-инъекция, ожидаемо по V1b.
- Атомы: потолок `MAX_LIVE_ATOMS = 400` (`core/memory.js:47`); 400 было и 400 стало, 60 новых из сводки, столько же вытеснено. Состав изменился, количество — нет.
- `agent/created` в журнале: 0 за сессию.
- События `clear`: 0. `session/end-seed` — 14, `data: {}`, последний до компакции (67976).

## 10. Риски

| Риск | Оценка | Смягчение |
|---|---|---|
| Несериализуемое поле роняет шаг | высокий при неаккуратной правке | spread-условия как `inject.js:325-326`; T7 |
| Дубль manifest при наложении шагов | **высокий** — окно содержит `await` (692) | `manifestInFlight`; T20 |
| Ложный manifest при смене `stateRev` | был критическим в v2 | `surfaceHasAnyBaseline`; T16 |
| Старый manifest принимается за новый | средний в v2 | `restoreId`; T17 |
| Replay после доставки | средний | `confirmedEpisodes`; T18 |
| Ложный warning в `turn-stopping` | низкий | повторная проверка поверхности; T19 |
| Потеря pending при перезапуске | средний, **не устранён** | R9 документирован; T21 |
| `clear` с новым `session.id` | средний | ветка `restore` покрывает только тот же id; T11 |

## 11. Что не делается

- `610` не меняется на `source === 'resume'`.
- `compaction-memory.js` не трогается.
- `/compact` и `clear` не запускаются до Фазы 2.
- Настройки памяти (`injectContext`, `injectRecall`, `recallBudget 400`, `recallLimit 8`, `l0/l1/l2 = 300/1200/2000`) и `tools-restrict` не трогаются.
