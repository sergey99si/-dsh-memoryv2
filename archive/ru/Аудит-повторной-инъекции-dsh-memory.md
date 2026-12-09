# Аудит повторной инъекции dsh-memory (read-only)

07.12.2026, 22:30. **Ничего не изменено:** настройки памяти, atoms/clusters/state, история,
конфиги, плагины, исходники — не тронуты. Замеры получены из исходников плагина
(`C:\Users\Andrey\dsh-plugins\dsh-memory`), исходников DSH (`app.asar`) и durable-журнала
сессии `session-2840daa4`.

---

## 1. Точные файлы, функции, строки

### 1.1. Плагин памяти (`dsh-memory`)

| Файл:строка | Что делает |
|---|---|
| `lib/index.js:517-520` | `if (!canInjectContext) { … return }` — при `injectContext:false` ветка инъекции не подключается вообще |
| `lib/index.js:522-525` | `const delivered = new Map()` — кэш «последний доставленный identity» по sessionId; `startSource = new WeakMap()` |
| `lib/index.js:527-535` | `ctx.on('agent/created', …)` → **`startSource.set(agent, payload.source)` + `delivered.delete(sessionId)`** |
| `lib/index.js:537-544` | `ctx.on('agent/disposed', …)` → `delivered.delete(...)` |
| `lib/index.js:546-556` | `ctx.on('agent/pre-step', async (payload, next) => …)` — **единственная точка инъекции** |
| `lib/index.js:580` | `const source = startSource.get(agent) ?? 'startup'` |
| `lib/index.js:581` | `const previous = delivered.get(key)` |
| **`lib/index.js:588`** | **`const restarted = source === 'resume' \|\| source === 'clear' \|\| source === 'compact'`** ← ключ |
| `lib/index.js:589` | `form = previous === undefined \|\| restarted \|\| previous !== identity ? FORM_BASELINE : FORM_DELTA` |
| **`lib/index.js:594`** | **`alreadyDelivered = surfaceHasBaseline(agent, identity) && restarted !== true`** ← дедупликация отключается при `restarted` |
| `lib/index.js:595-600` | при `form === BASELINE && !alreadyDelivered` → `outbound.push(createInjectionMessage(...))` |
| `lib/index.js:610-625` | `if (restarted)` → дополнительный `memory-manifest` |
| `lib/inject.js:47-56` | `baselineIdentity()` = sha256(projectId, branch, head, stateRev, **хэши всех документов**) |
| `lib/inject.js:146-162` | `surfaceHasBaseline()` — сканирует `agent.session.surface.nodes`, ищет `source.baselineIdentity === identity` |
| `lib/inject.js:188-228` | `recallIdentity()` / `surfaceHasRecall()` — та же логика для recall |
| `lib/inject.js:265-293` | `composePayload()` — собирает текст baseline |
| `lib/inject.js:314-335` | `createInjectionMessage()` — `source: { kind:'project-memory', form, baselineIdentity, … }` |

### 1.2. Хост DSH (почему `source = 'resume'`)

| Файл | Факт |
|---|---|
| `@deepseek-ai/dsh-api-session-controller/agent.ts` | При каждом запросе к существующей сессии: `let resume = this.resumes.get(sessionId); if (undefined) { resume = this.resume(...); … }` → `(await this.ctx.agents.resume({ resumeSessionId: sessionId, … })).agent` |
| `@deepseek-ai/dsh-agent-loop/index.ts` | `resume()` → `prepare(... { …, source: 'resume' })` → serial-событие `agent/created` с `source: 'resume'` |
| `@deepseek-ai/dsh-agent/runtime-types.ts` | `SessionStartSource` = «fresh creation, resume, clear, or compaction» |

**Каждое новое сообщение пользователя в уже открытой сессии даёт `agent/created(source='resume')`.**

---

## 2. Схема жизненного цикла инъекции

```
Пользователь → API session-controller
        │  ctx.agents.resume({ resumeSessionId })          ← ВСЕГДА при новом ходе
        ▼
agent/created  { source: 'resume' }
        │  dsh-memory: startSource.set(agent,'resume')
        │              delivered.delete(sessionId)          ← кэш сброшен
        ▼
agent/pre-step  (на КАЖДОМ шаге)
        │  source      = 'resume'
        │  restarted   = TRUE                                 ← resume ∈ {resume,clear,compact}
        │  form        = FORM_BASELINE                        ← из-за restarted
        │  alreadyDelivered = surfaceHasBaseline(...) && FALSE  ← дедуп ПРИНУДИТЕЛЬНО выключен
        ▼
   → baseline (1533 симв) добавлен в surface
   → if (restarted) memory-manifest (857 симв) добавлен в surface
        ▼
   оба сообщения навсегда оседают в durable-истории (surfaceOp: append)
```

Дедупликация **есть** (`surfaceHasBaseline`, `recallIdentity`) и **работает** — но её результат
для baseline умножается на `&& restarted !== true`, то есть при `resume` **игнорируется**.
Комментарий в коде объясняет замысел: «a resume, clear, or compact restarts the model's view of
history, so the baseline must be reasserted». Замысел верен для `compact`/`clear`, но для
`resume` (продолжение той же истории) он неверен — история не теряется, baseline уже на месте.

---

## 3. Доказанная причина 222+ копий

| Доказательство | Значение |
|---|---|
| baseline-сообщений в истории | **771** |
| из них с `memory-manifest` (только при `restarted`) | **762 (98,8 %)** |
| уникальных `baselineIdentity` | **17** (один identity повторён **316 раз**) |
| в текущем surface | **263** baseline + **263** manifest |
| `delivered` сбрасывается | на каждом `agent/created` = каждом ходе |
| `alreadyDelivered` | всегда `false` из-за `restarted !== true` |

**Вывод:** копии появляются не из-за смены identity и не из-за ошибки дедупликации, а потому
что флаг `restarted=true` (следствие `source='resume'` на каждом ходе) **намеренно обходит
дедупликацию** и добавляет baseline + manifest каждый шаг.

---

## 4. Фактический размер (символы → токены)

Коэффициент пересчёта: **1,892 симв./токен** (из живого замера 514 442 ток / 973 128 симв.).

| Форма | В истории, шт | Символы | Токены | В текущем surface, шт | Символы | Токены |
|---|---:|---:|---:|---:|---:|---:|
| `project-memory/baseline` | 771 | 1 182 274 | 625 007 | **263** | 405 809 | **214 530** |
| `project-memory/memory-manifest` | 762 | 653 133 | 345 277 | **263** | 225 654 | **119 291** |
| `project-memory:recall` | 44 | 75 003 | 39 650 | 8 | 14 629 | 7 734 |
| `project-memory:proposal` | 156 | 170 817 | 90 302 | 12 | 13 218 | 6 988 |
| **Итого инъекций памяти** | | | | **546** | **659 310** | **348 543** |

**Доля инъекций памяти в текущем surface: 67,8 % символов** (348 543 ток из 514 442).

### Средняя стоимость одной инъекции

| Форма | Символы | Токены |
|---|---:|---:|
| baseline | 1 533 | **811** |
| manifest | 857 | **453** |
| recall | 1 705 | 901 |
| proposal | 1 095 | 579 |

**Стоимость одного шага: 811 + 453 = 1 264 токена** (только память), накапливается в истории.

### Разделение постоянного контекста и повторяющихся сообщений

| Слой | Что это | Токены |
|---|---|---:|
| Постоянный контекст (system + tools) | system prompt, схемы инструментов | 29 679 |
| **Одна** актуальная инъекция памяти | baseline + recall | ~1 700 |
| **Повторяющиеся** сообщения истории | 263 × (baseline+manifest) | **333 821** |

То есть полезная память стоит ~1,7 тыс. токенов, а её повторное переизложение — 334 тыс.

---

## 5. Варианты исправления

### V1 — код плагина: не считать `resume` перезапуском (минимальный)

`lib/index.js:588`:
```js
// было
const restarted = source === 'resume' || source === 'clear' || source === 'compact'
// стало
const restarted = source === 'clear' || source === 'compact'
```
Настройки памяти **не меняются** (`injectContext`, `injectRecall`, `recallBudget`, `l0Budget` — как есть).

| Оценка | Значение |
|---|---|
| baseline в surface | 214 530 → ~811 ток (1 копия) |
| manifest в surface | 119 291 → ~453 ток (только после компакции) |
| **Экономия** | **≈ 332 000 ток (64 % запроса)** |
| Риск | **низкий**: после `compact`/`clear` инъекция сохраняется; при `resume` baseline уже в surface и найден дедупом |
| Побочный эффект | после перезапуска Harness baseline не будет продублирован — но он уже в истории сессии |

### V2 — дополнительно: manifest только при компакции

Условие `if (restarted)` заменить на `if (source === 'compact' || source === 'clear')`.
Входит в V1 автоматически (manifest тоже под `restarted`).

### V3 — сузить identity (опционально)

`baselineIdentity` включает хэши **всех 313 документов** → создание любого файла в `Отчёты/`
меняет identity и вызывает переинъекцию. Можно оставить только `projectId + stateRev`.
Риск: память не заметит изменение документов — но baseline и так перечитывает index.

### V4 — настройки без кода: `injectRecall: false`

| Эффект | Значение |
|---|---|
| recall + proposal в surface | 7 734 + 6 988 ≈ 14 700 ток |
| baseline/manifest | **не затрагивает** |

Это ваш запрещённый вариант — привожу только для полноты.

### V5 — настройки: `l0Budget 300 → 120`

Сокращает baseline с 1 533 до ~900 симв. При **уже исправленных копиях** (V1) даёт
~300 ток вместо 811 — то есть ~500 ток на шаг. Без V1 почти бесполезен (копий много).

---

## 6. Вариант с сохранением ВСЕХ текущих настроек памяти

**Это V1.** Ни один параметр `project-memory` не меняется:

| Параметр | Значение (остаётся) |
|---|---|
| `injectContext` | `true` |
| `injectRecall` | `true` |
| `recallBudget` / `recallLimit` | `400` / `8` |
| `l0Budget` / `l1Budget` / `l2Budget` | `300` / `1200` / `2000` |
| `extractOnCompaction` / `extractUserRules` | `true` / `true` |
| atoms / clusters / state | 400 / 29 / rev 15 |

Правится **одна строка кода** в локальной копии плагина. Актуальность памяти сохраняется:
baseline по-прежнему переинжектится при **смене** `identity` (новый state rev, новые документы)
и после компакции.

---

## 7. Рекомендуемый план минимального безопасного исправления

| Шаг | Действие | Проверка |
|---|---|---|
| 1 | Бэкап `lib/index.js` (и всей папки плагина) | файл существует, размер совпадает |
| 2 | Правка строки 588: `restarted` без `'resume'` | `node --check` синтаксис |
| 3 | Перезапуск Harness | процесс старше файла |
| 4 | Один ход: проверить, что baseline добавился **один раз** | в журнале 1 новый baseline, 0 manifest |
| 5 | Второй ход: baseline не добавляется | счётчик не растёт |
| 6 | `/compact` (по вашему решению): baseline + manifest добавляются один раз | счётчики +1/+1 |
| 7 | Замер surface до/после | ожидаемое снижение ~332 тыс. ток после компакции |
| 8 | Откат при проблеме | копия из шага 1 + перезапуск |

**Важно:** V1 останавливает **рост**, но не удаляет уже накопленные 263 копии — они уйдут
только при компакции (естественной или `/compact`, которая сожмёт их в сводку).
Запуск compaction в этом аудите запрещён и не выполнялся.

---

## 8. Риски каждого варианта

| Вариант | Риск | Митигация |
|---|---|---|
| V1 | после `resume` baseline не переинжектится, если DSH потерял поверхность | поверхность восстанавливается из durable-журнала; дедуп найдёт её; при `clear`/`compact` инъекция сохраняется |
| V1 | плагин сторонний (`iverins/dsh-memory`) — правка потеряется при обновлении | зафиксировать в памяти проекта; при обновлении повторить патч |
| V2 | manifest не появится после resume | он и не нужен: история не терялась |
| V3 | изменение документов не вызовет переинъекцию | baseline читает index при каждом построении, данные не устаревают |
| V4 | отключение recall лишает авто-подсказок | пользователь запретил |
| V5 | короткий baseline теряет детали | L1/L2 доступны через `memory_bootstrap` |

---

## 9. Итог

- **Причина:** `agent/created(source='resume')` на каждом ходе → `restarted=true` →
  дедупликация `surfaceHasBaseline` намеренно обходится → baseline (811 ток) + manifest (453 ток)
  на каждый шаг, всё оседает в истории.
- **Масштаб:** 263 копии baseline + 263 manifest в текущем surface = **333 821 токен (64 %)**.
- **Минимальное исправление без изменения настроек памяти:** одна строка
  `lib/index.js:588` — считать перезапуском только `clear` и `compact`.
- **Экономия:** ≈332 тыс. токенов (после компакции), остановка роста — сразу.

**Никаких изменений не выполнено. Жду согласования.**

---

## 10. Уточнение: инъекции идут ПАЧКАМИ, а не в каждом ходе

Дополнительный замер по 775 `turn/start` и 8437 `step/start` уточняет картину:

| Факт | Значение |
|---|---:|
| ходов всего | 775 |
| ходов **без** baseline | **693 (89,4 %)** |
| ходов с baseline | 82 (10,6 %) |
| baseline всего | 779 |
| manifest всего | 770 (98,8 % от baseline) |
| ходов с ≥2 инъекциями | **72** |
| максимум инъекций за ход | **53** (при 14 `write` + 25 `pwsh`) |

### Механика пачек (две причины, складываются)

1. **`restarted = true` при `resume`** (`lib/index.js:588`) — обходит дедупликацию и
   добавляет baseline **и** manifest. Включается только в шагах после `agent/created`,
   поэтому задевает не все ходы, а те, где агент пересоздавался.
2. **`identity` включает хэши всех документов** (`lib/inject.js:47-56`) — каждая запись в
   `Отчёты/` меняет hash → следующий шаг видит новый identity → **ещё одна** инъекция.
   При `restarted=true` каждая такая инъекция тянет за собой и manifest.

Отсюда ровные пары — (2,2), (5,5), (7,7), (10,10): «пересоздание агента + N правок
документов в том же ходе» = N+1 инъекций baseline и столько же manifest.

### Скорректированная оценка V1

V1 (убрать `resume` из `restarted`) устраняет **каскад manifest** полностью и большую часть
baseline. Останутся инъекции при реальной смене identity (правки документов) — это
**корректное поведение** (память действительно обновилась), но их частоту стоит ограничить
вариантом V3 (identity без хэшей документов).

| Составляющая | Сейчас (surface) | После V1 (оценка) | Экономия |
|---|---:|---:|---:|
| baseline | 214 530 | ~40 000–60 000 | ~155 000–175 000 |
| memory-manifest | 119 291 | ~500–1 000 | ~118 000 |
| **итого** | **333 821** | **~41 000–61 000** | **~273 000–293 000** |

То есть V1 даёт **не 332 тыс., а ≈280 тыс. токенов** (−55 % запроса), а оставшиеся
переинъекции будут осмысленными (по факту изменения документов). Для полного устранения
остатка нужен V3 — отдельным решением.

---

## 11. База «ДО» по сценариям 3 и 5 — и почему V1 надо уточнить до V1b

### Сценарий 3 (compact): замер по 8 последним компакциям

| compaction/end seq | baseline после | manifest после | первые события |
|---|---:|---:|---|
| 60883 | 0 | 0 | system/message → user/message ×2 → request/header |
| 64419 | 0 | 0 | step/end → turn/end |
| 64435 | 0 | 0 | step/end → turn/end |
| 64446 | 0 | 0 | step/end → turn/end |
| 64465 | 0 | 0 | step/end → turn/end |
| 64499 | 0 | 0 | step/end → turn/end |
| **66041** | **11** | **11** | step/start → user/message → **baseline → memory-manifest** → request/header |
| 66741 | 0 | 0 | step/end → turn/end |

Вывод: после большинства компакций инъекции нет (агент не пересоздавался), но когда
агент пересоздаётся с `source='compact'`, инъекция идёт **каскадом — 11 baseline + 11 manifest
в одном ходе**, потому что при `restarted=true` дедупликация отключена на КАЖДОМ шаге,
а `identity` меняется между шагами (rev 1→2→3…, документы).

### Сценарий 5 (identity): порядок событий

```
seq 44780  baseline  identity=uninitialized      rev 0
seq 44787  baseline  identity=6ef4e11cc46cf469   rev 1   Δ=7
seq 44800  baseline  identity=7b06f4713a662282   rev 2   Δ=13
seq 44887  baseline  identity=d2118e7222d49c0a   rev 3   Δ=13
seq 44900  baseline  identity=fb9c48e6083634dc   rev 4   Δ=13
seq 45146  baseline  identity=95a6be1ed0b2ce24   rev 4   Δ=8
seq 45154  baseline  identity=396046230b6e16fa   rev 5   Δ=8
```

Каждая смена `state.rev` (мои `state_update`) вызывала новую инъекцию — и, при
`restarted=true`, ещё и manifest.

### Почему V1 (строка 588) недостаточно

Убрав `'resume'` из `restarted`, мы устраняем повтор при resume, **но каскад после
`compact` остаётся**: там `restarted=true` законно, и дедупликация по-прежнему отключена,
поэтому каждая смена identity в том же ходе = ещё одна пара baseline+manifest.

### V1b — та же одна строка, но правильнее

Правится **строка 594** (не 588):

```js
// было
const alreadyDelivered = surfaceHasBaseline(agent, snapshot.identity) && restarted !== true
// стало
const alreadyDelivered = surfaceHasBaseline(agent, snapshot.identity)
```

Почему это корректно по всем сценариям:

| Сценарий | Поверхность | Результат |
|---|---|---|
| resume (история жива) | baseline с тем же identity **есть** | инъекции нет ✅ |
| compact | baseline вытеснен сводкой → **нет** | инъекция 1 раз ✅, на следующем шаге уже есть → нет |
| clear | пустая история → **нет** | инъекция ✅ |
| смена identity | нового identity **нет** | инъекция 1 раз ✅ |
| manifest | добавляется только внутри `!alreadyDelivered` | 1 раз после compact ✅, при resume — 0 |

`restarted` при этом остаётся для `form` и не ломает ничего.

### Ожидаемые значения после V1b (для сверки)

| Метрика | ДО (факт) | ОЖИДАЕТСЯ ПОСЛЕ |
|---|---:|---:|
| baseline за 3 хода подряд (resume) | 1–3 + пачки | **0** (после первого в сессии) |
| manifest за те же ходы | 1–3 | **0** |
| после компакции в том же ходе | до 11 пар | **1 пара** |
| новая сессия (clear) | 1 baseline | 1 baseline ✅ |
| правка документа | 1 baseline (+manifest) | **1 baseline, manifest 0** |

---

## 12. V1b применён — результаты проверки (после перезапуска)

**Процесс:** PID 25264, старт **22:18:17**; `lib/index.js` изменён **22:17:48** → процесс новее
файла, правка загружена. Синтаксис `node --check` OK. Diff: 1 строка.

### Сценарий 1 — resume (продолжение сессии)

| Метрика | ДО (факт) | ПОСЛЕ (факт) |
|---|---:|---:|
| ходов после рестарта | — | 1 |
| шагов | — | 3 |
| **baseline** | 1–3 + пачки | **0** ✅ |
| **manifest** | 1–3 | **0** ✅ |
| recall / proposal | 8 / 12 в surface | 0 новых |

### Сценарий 2 — manifest

| Метрика | ДО | ПОСЛЕ |
|---|---:|---:|
| manifest после рестарта | 1 на ход | **0** ✅ |

### Сценарии 3–5

| № | Сценарий | Статус |
|---|---|---|
| 3 | compact → ровно 1 пара | ⏳ требует компакции (запуск — только отдельным согласованием) |
| 4 | clear → 1 baseline | ⏳ требует новой сессии |
| 5 | identity → 1 baseline без manifest | ▶ проверяется правкой документа |

### Сценарий 5 — identity: ПОДТВЕРЖДЁН (с уточнением)

Как получен реальный сдвиг identity: индекс памяти пересобран (`memory_status rebuilIndex: true`),
**313 → 339 документов** (+26, включая новые отчёты). Прежние правки отчётов identity не меняли
именно потому, что индекс не пересобирался: `documentHashes` оставались прежними.

| Метрика | ДО V1b | ПОСЛЕ V1b |
|---|---:|---:|
| инъекций при смене identity | каскад до 53 пар | **ровно 1 baseline + 1 manifest** |
| identity | 17 вариантов, один ×316 | новый `a2ec7d90472f10a8` (rev 15) |
| seq события | — | baseline 67832, manifest 67833 |
| ход без смены identity | 1 baseline на resume | **0** (ход seq=67737) |

**Уточнение:** manifest при инъекции всё равно добавляется, потому что `restarted` (строка 588)
по-прежнему включает `'resume'`, а manifest вставляется внутри `if (restarted)`. V1b убрал
**каскад** (53 → 1), но не убрал сам manifest при resume+смене identity.

Если требуется «1 baseline без manifest» при обычном resume, нужен дополнительный шаг —
либо V1 (убрать `'resume'` из `restarted`), либо условие manifest только для `source === 'compact'`.
Это отдельное решение, в V1b не входило и не применялось.

### Итоговая матрица проверки

| Сценарий | ДО | ПОСЛЕ V1b | Статус |
|---|---|---|---|
| resume | до 53 пар за ход | **0** | ✅ проверено |
| manifest на resume | 98,8% baseline | **0** без смены identity | ✅ |
| identity | каскад | **1 пара** | ✅ проверено |
| compact | до 11 пар | не проверялось | ⏳ требует компакции |
| clear | 1 baseline | не проверялось | ⏳ требует новой сессии |
