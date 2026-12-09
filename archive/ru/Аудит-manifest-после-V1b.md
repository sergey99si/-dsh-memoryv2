# Аудит manifest после V1b (статика, без правок)

07.12.2026, 22:25. **Только чтение.** Файлы, конфиги, история, компакция — не изменялись.

Файл: `C:\Users\Andrey\dsh-plugins\dsh-memory\lib\index.js` (793 строки).
Функция-хост: `ctx.on('agent/pre-step', …)` — строки **546–…**.

---

## 1. Все места использования `restarted`

`restarted` встречается **ровно в трёх строках** (grep по файлу):

| Строка | Код | Роль |
|---|---|---|
| **588** | `const restarted = source === 'resume' \|\| source === 'clear' \|\| source === 'compact'` | **определение** |
| **589** | `const form = previous === undefined \|\| restarted \|\| previous !== snapshot.identity ? FORM_BASELINE : FORM_DELTA` | влияет на **форму** |
| **610** | `if (restarted) { … manifest … }` | влияет на **manifest** |

Других использований нет. Строка 594 (`alreadyDelivered`) после V1b от `restarted` **не зависит**.

### Фактический код (578–627)

```js
580:  const source = startSource.get(agent) ?? 'startup'
581:  const previous = delivered.get(key)
588:  const restarted = source === 'resume' || source === 'clear' || source === 'compact'
589:  const form = previous === undefined || restarted || previous !== snapshot.identity ? FORM_BASELINE : FORM_DELTA
594:  const alreadyDelivered = surfaceHasBaseline(agent, snapshot.identity)      // ← V1b
595:  if (form === FORM_BASELINE && !alreadyDelivered) {
596:    const composed = composePayload({ snapshot, settings, form })
597:    if (composed !== null) {
598:      outbound.push(createInjectionMessage({ payload: composed, snapshot }))   // ← baseline
599:      ...
600:    }
610:    if (restarted) {                                                          // ← manifest
611:      try {
612:        const manifest = renderMemoryManifest({ root, settings })
613:        if (manifest.ok === true) {
614:          outbound.push(createInjectionMessage({
616:            payload: { form: 'memory-manifest', text: manifest.text, ... },
...
627:  if (form === FORM_BASELINE) delivered.set(key, snapshot.identity)
```

## 2. Поведение по источникам (`source`)

| `source` | `restarted` | `form` (589) | baseline (595) | manifest (610) |
|---|---|---|---|---|
| `startup` | false | BASELINE если `previous === undefined` или identity сменился, иначе DELTA | только при `!alreadyDelivered` | **не добавляется** |
| **`resume`** | **true** | **всегда BASELINE** | только при `!alreadyDelivered` (V1b) | **добавляется**, если baseline инжектится |
| `clear` | true | BASELINE | инжектится (поверхность пуста) | **добавляется** |
| `compact` | true | BASELINE | инжектится (baseline вытеснен сводкой) | **добавляется** |

**Ключевое:** `if (restarted)` находится **внутри** `if (form === BASELINE && !alreadyDelivered)`,
поэтому manifest не появляется, когда baseline не инжектится. Именно поэтому при обычном resume
после V1b наблюдается **0 manifest** — инъекции нет вовсе.

Дефект остаётся только в одном случае: **resume + смена identity** — baseline инжектится
(правильно), и вместе с ним добавляется manifest (лишнее).

## 3. Точное условие вставки manifest

```
manifest ⟺ form === FORM_BASELINE
          ∧ ¬alreadyDelivered
          ∧ restarted
          ∧ manifest.ok
```

где `restarted = source ∈ {resume, clear, compact}`, `alreadyDelivered = surfaceHasBaseline(agent, identity)`.

## 4. Можно ли ограничить manifest, не трогая baseline?

**Да.** Manifest изолирован в блоке 610–625, который вложен в 595. Достаточно изменить
**только условие строки 610** — baseline-ветка (595–600), `form` (589) и `delivered` (627)
остаются нетронутыми.

```js
610:  if (restarted) {                                    // было
610:  if (source === 'compact' || source === 'clear') {   // предлагается (B1)
```

## 5. Сравнение вариантов

### Вариант A — исключить `resume` из `restarted` (строка 588)

```js
const restarted = source === 'clear' || source === 'compact'
```

| Что меняется | Эффект |
|---|---|
| `form` при resume | перестаёт форсироваться в BASELINE → остаётся DELTA при неизменном identity; BASELINE — только при `previous === undefined` или смене identity |
| baseline при resume | инжектится по `!alreadyDelivered` (как сейчас) |
| manifest при resume | **не добавляется** ✅ |
| manifest при compact/clear | сохраняется ✅ |
| `delivered.set` (627) | срабатывает только при form=BASELINE — при resume с неизменным identity не сработает (на дедуп не влияет, т.к. V1b смотрит на поверхность) |

### Вариант B1 — только условие manifest (строка 610)

```js
if (source === 'compact' || source === 'clear')
```

| Что меняется | Эффект |
|---|---|
| `form` | **без изменений** |
| baseline | **без изменений** |
| manifest при resume | **не добавляется** ✅ |
| manifest при compact/clear | сохраняется ✅ |
| прочие ветви | не затрагиваются |

### Сравнительная таблица

| Критерий | A (строка 588) | B1 (строка 610) |
|---|---|---|
| Объём правки | 1 строка | 1 строка |
| Затрагивает `form` | **да** | нет |
| Затрагивает baseline | косвенно (через form) | нет |
| Устраняет manifest при resume+identity | да | да |
| Риск для delta-логики | есть (form перестаёт быть BASELINE при resume) | отсутствует |
| Риск для `delivered.set` | есть (условие form) | отсутствует |
| Сохраняет manifest при compact/clear | да | да |
| Соответствие комментарию 601–609 («post-compaction manifest») | точнее по смыслу | тоже точно |

## 6. Риски

| Сценарий | A | B1 |
|---|---|---|
| **compact** | baseline + manifest ✅ | baseline + manifest ✅ |
| **clear** | baseline + manifest ✅ | baseline + manifest ✅ |
| **resume без изменений** | 0 инъекций | 0 инъекций |
| **resume + identity** | 1 baseline, 0 manifest | 1 baseline, 0 manifest |
| **повторный запуск (startup)** | form мог стать BASELINE при `previous === undefined`; baseline инжектится только при `!alreadyDelivered` → обычно 0 | без изменений |
| **ошибка surface-scan** | fallback: инъекция без manifest | fallback: инъекция без manifest |
| **отладка/транскрипт** | форма инъекций изменится (DELTA vs BASELINE) — может сбить существующие тесты | форма не меняется |

## 7. Рекомендация

**Вариант B1** (изменить только строку 610):

```js
if (source === 'compact' || source === 'clear') {
  … manifest …
}
```

Обоснование:
1. Manifest по замыслу нужен именно после **замены представления истории** (`compact`) и после
   **сброса** (`clear`); `resume` историю не заменяет — см. собственный комментарий кода
   (строки 601–609: «the post-compaction manifest belongs»).
2. Правка **не трогает** `restarted`, `form`, baseline, `delivered` — минимальная поверхность риска.
3. Вариант A меняет форму инъекций при resume, что затрагивает delta-логику и может сказаться
   на существующих проверках/транскриптах.

## 8. Сценарии для проверки после B1

| № | Сценарий | Ожидание |
|---|---|---|
| 1 | resume, 3 хода, identity стабилен | baseline **0**, manifest **0** |
| 2 | resume + смена identity (пересборка индекса) | **1 baseline**, **0 manifest** |
| 3 | compact (отдельным согласованием) | **1 baseline + 1 manifest**, затем 0 |
| 4 | clear (новая сессия) | **1 baseline + 1 manifest** |
| 5 | перезапуск Harness (startup) | 0 инъекций, если baseline уже в поверхности |
| 6 | ошибка surface-scan (имитация не требуется) | инъекция без manifest — приемлемый fallback |

---

## Итог

- `restarted` используется в **двух** ветвях: `form` (589) и `manifest` (610); после V1b на
  дедупликацию не влияет.
- Точное условие manifest: `form === BASELINE ∧ ¬alreadyDelivered ∧ restarted`.
- **Можно ограничить manifest одной строкой (610), не меняя baseline.**
- Рекомендуется **B1**: `if (source === 'compact' || source === 'clear')`.

**Правок не вносил, compact/clear не запускал, настройки памяти не менял. Жду согласования.**

---

## 9. B1 применён (07.12.2026 22:23)

| Параметр | Значение |
|---|---|
| Бэкап | `lib/index.js.bak-b1-20261207-222302` — **35 628 байт** |
| SHA-256 бэкапа | `833B8BF361B1307BAAAB23F1A14E5A7A1E36544CE8E7148F186A580FFCD69697` |
| SHA-256 после правки | `B9311CB91E0CA1EBFD1A201FA26606B910D522B75492542972EAC4DE77D12E22` |
| Размер | 35 628 → **35 661** байт (+33) |
| Diff | **ровно 2 строки** (1 удалена, 1 добавлена) |
| `node --check` | **OK** |

### Изменение (только строка 610)

```diff
-          if (restarted) {
+          if (source === 'compact' || source === 'clear') {
```

### Контроль неприкосновенности

| Строка | Код | Статус |
|---|---|---|
| 588 | `const restarted = source === 'resume' \|\| 'clear' \|\| 'compact'` | не тронута ✅ |
| 594 | `const alreadyDelivered = surfaceHasBaseline(agent, snapshot.identity)` | не тронута (V1b) ✅ |
| 627 | `if (form === FORM_BASELINE) delivered.set(key, snapshot.identity)` | не тронута ✅ |
| baseline-ветка 595–600 | без изменений ✅ |

### Ожидаемое поведение после перезапуска

| Сценарий | baseline | manifest |
|---|---|---|
| Resume без смены identity | 0 | 0 |
| Resume + смена identity | 1 | **0** |
| Compact | 1 | 1 |
| Clear | 1 | 1 |

### Откат

```powershell
copy C:\Users\Andrey\dsh-plugins\dsh-memory\lib\index.js.bak-b1-20261207-222302 `
     C:\Users\Andrey\dsh-plugins\dsh-memory\lib\index.js
```
→ `node --check` → перезапуск Harness.

**Перезапуск и проверка — отдельным шагом, по вашему согласованию.**

---

## 10. Проверка B1 после перезапуска — сценарии 1 и 2 ПРОЙДЕНЫ

**Процесс:** PID 25428, старт **22:24:26**; `lib/index.js` изменён **22:23:05** → процесс новее
файла, B1 загружен. В файле: строка 610 = `if (source === 'compact' || source === 'clear')`,
строка 594 = `surfaceHasBaseline(agent, snapshot.identity)` (V1b).

### Сценарий 1 — resume без смены identity

| Метрика | Ожидание | Факт |
|---|---:|---:|
| baseline | 0 | **0** ✅ |
| manifest | 0 | **0** ✅ |

Ход seq=67978 (22:24:41, первый после рестарта) — 0/0.

### Сценарий 2 — resume + смена identity

Сдвиг identity получен пересборкой индекса: **339 → 340 документов** (добавлен
`Отчёты/Аудит-manifest-после-V1b.md`).

| Метрика | Ожидание | Факт |
|---|---:|---:|
| baseline | 1 | **1** ✅ |
| manifest | **0** | **0** ✅ |
| новый identity | — | `18f777036ac9ad8e` (rev 15) |

**Последовательность событий (факт):**

```
step/start → baseline → delivery-accepted → assistant/message
```

**Manifest отсутствует** — B1 работает: условие `source === 'compact' || 'clear'` не выполнено
для `resume`, поэтому manifest не формируется, хотя baseline инжектится.

### Матрица

| Сценарий | baseline | manifest | Статус |
|---|---:|---:|---|
| resume без identity | 0 | 0 | ✅ проверено |
| resume + identity | 1 | **0** | ✅ проверено |
| compact | 1 | 1 | ⏳ отдельный этап |
| clear | 1 | 1 | ⏳ отдельный этап |
