# D3-PREFLIGHT — результат проверки безопасности

**Дата:** 08.12.2026 · **Режим:** строго read-only. Код, профиль, конфигурация, бандлы и сессии не изменялись; массовых replace не было; рестартов не было.
**Проверенные объекты и SHA-256:**

| Объект | Значение |
|---|---|
| DSH | `0.2.2-rc.5` |
| `dsh-memory/lib/index.js` | 44 459 Б · `426DF8AD2818EE163AF407E524DF021042BF9ADA7D957466A7640B62E1370EF1` |
| `dsh-memory/lib/inject.js` | 21 685 Б · `6AFC2C1BD1359BF15AB4207914858937D683CFDFA088C2B2132E18DCFD5F7BBD` |
| `dsh-session/lib/index.js` (из asar) | 97 640 Б · `D9911B5E1585BCB142D03CE46EB2990B3FC7C254DE5A76D3FFB124BD2469216C` |
| `~/.dsh/profiles/desktop/cordis.patch.yml` | `9B3E9A117027B952DAA33D6DE7C7AA5CBBB57B00FE2B0BBDF5F2A317482D2BE0` |
| Журналы | `060a3944…`, `20def496…` |
| Метки | **[ДОКАЗАНО]** · **[ИЗМЕРЕНО]** · **[ВЫВОД]** · **[ГИПОТЕЗА]** · **[НЕ ПРОВЕРЕНО]** |

---

## 1. Сводная таблица проверок

| Проверка | PASS / FAIL / INCONCLUSIVE | Доказательство | Остаточный риск |
|---|---|---|---|
| 1.1 Последовательная поузловая замена baseline | **PASS (статика)** | `session-lib.js:476` — `splice(startIdx, len, seq)`: узел встаёт **на место** заменённого | живой прогон не делался |
| 1.2 Замена узлов между сообщениями пользователя | **PASS (статика)** | замена по одному узлу, без диапазона; фильтр только `kind=project-memory` | ошибка фильтра в коде |
| 1.3 `sourceEventSeqs` для каждой операции | **PASS (статика)** | `:320-332`: массив, без дублей, все seq раньше события, покрывает все вытесняемые; для одного узла — `[seq]` | — |
| 1.4 Сохранение пользовательских сообщений | **PASS (статика)** | замены не удаляют узлы; range-replace **запрещён** (компакция скрывала user seq 8/28) | программная ошибка выбора |
| 1.5 Рестарт/replay после серии replace | **INCONCLUSIVE** | правила валидации есть; живой сценарий user/message не проверялся; D1-A показал reload для tool/result | replay-ошибка |
| 1.6 Выбор актуального baseline при нескольких projectId/identity | **PASS (проект)** | фильтр `source.projectId`, выбор max seq; identity — только признак refresh | нет живого теста |
| 2.1 Tombstone **текущего** manifest | **FAIL (как дизайн)** | `planManifestStep` (`inject.js:485-493`): matched=false, hasAnyManifest=false → **INJECT каждый шаг** | цикл манифестов |
| 2.2 Tombstone **старых** manifest | **PASS (статика)** при сохранении текущего | matched проверяется по `compactionId/restoreId` (`inject.js:429-440`); старые id не совпадают | если нет ни одного «живого» манифеста при pending → один INJECT (корректно) |
| 2.3 `surfaceHasAnyBaseline` после tombstone baseline | **PASS** | tombstone имеет `form='baseline-tombstone'`; `surfaceHasAnyBaseline` ищет `form===FORM_BASELINE` (`inject.js:404-406`) | нужен хотя бы один настоящий baseline |
| 2.4 `pendingManifest` + compactionId/restoreId | **PASS (правила)** | `manifestSurface` (`index.js:385-395`); `surfaceHasManifestMatch` по id | не трогать запись pending |
| 3. Модель recall ledger | **PASS (симуляция)** | 5 шагов ниже; бюджет 200 ед., один канонический узел | абстрактные единицы, не токены провайдера |
| 4. Replay после серии замен | **INCONCLUSIVE** | требуется тестовая сессия + рестарт — **не разрешены** | неизвестно до теста |

---

## 2. Baseline cleanup — доказательства

### 2.1 Порядок поверхности при replace

`session-lib.js:474-476`:

```js
if (plan?.kind === "append") state.nodes.push(plan.seq);
...
state.nodes.splice(plan.startIdx, plan.endIdx - plan.startIdx + 1, plan.seq);
```

Замена **не переносит** узел в конец: он остаётся на той же позиции. Для нескольких последовательных замен:

1. baseline `b1` (seq 40) → replace → новый узел seq 200 на месте 40;
2. baseline `b2` (seq 70) → replace → seq 201 на месте 70;
3. пользовательские сообщения (seq 50, 60) остаются между ними на своих местах.

Каждая операция независима: `startSeq` ищется в текущей поверхности (`:367-370`), новый узел имеет seq > всех.

### 2.2 Фильтр выбора

Заменяются только узлы:

```
event.type === 'user/message'
source.kind === 'project-memory'
source.form === 'baseline'
source.projectId === currentProjectId
```

Пользовательские сообщения (`source.kind` отсутствует или `user`), `runtime-context`, `skill-catalog`, `time-context`, `assistant/message` не затрагиваются `[ДОКАЗАНО по структуре source]`.

### 2.3 Выбор актуального baseline

Из всех baseline текущего `projectId` выбирается **максимальный seq** (наиболее свежий); остальные — tombstone. Если на поверхности нет baseline текущего проекта — создаётся новый (restore), а не tombstone.

### 2.4 Что остаётся непроверенным

- Живой сценарий с 3 baseline и сообщениями между ними;
- replay после 10+ замен;
- поведение projection-cache после replace user/message.

**Это требует тестовой сессии и, для replay, рестарта — нужно отдельное разрешение.**

---

## 3. Manifest cleanup — доказательства и правило

### 3.1 Почему tombstone текущего манифеста опасен

`inject.js:485-493`:

```js
export function planManifestStep(input) {
  const matched = input?.matched === true
  const hasAnyBaseline = input?.hasAnyBaseline === true
  const hasAnyManifest = input?.hasAnyManifest === true
  if (matched) return MANIFEST_PLAN.CONFIRMED
  if (hasAnyBaseline && hasAnyManifest) return MANIFEST_PLAN.CLOSED
  return MANIFEST_PLAN.INJECT
}
```

`matched` ищет манифест **только с `form === MANIFEST_FORM`** и совпадающим `compactionId`/`restoreId` (`:429-440`). Tombstone меняет `form` → `matched=false`; `hasAnyManifest` тоже false (если других нет) → **INJECT на каждом шаге**. Это ровно тот механизм, который породил 263 манифеста.

### 3.2 Безопасное правило

1. **Никогда** не заменять манифест, чей `compactionId`/`restoreId` совпадает с `pendingManifest` текущей сессии.
2. **Никогда** не заменять единственный манифест при наличии pending.
3. Заменять только «старые» манифесты: другой `compactionId`/`restoreId` **или** legacy-манифест без id, и только если остаётся минимум один «живой».
4. Не менять `pendingManifest`, `manifestSurface`, обработчик `compaction/summary`.

### 3.3 Взаимодействие с `surfaceHasAnyBaseline`

Tombstone baseline (`form='baseline-tombstone'`) не считается baseline (`:404-406`), но tombstone манифестов на эту проверку **не влияет**. Правило: ровно один настоящий baseline + один настоящий манифест на эпизод.

---

## 4. Recall ledger — окончательная модель и симуляция

### 4.1 Модель

**Один канонический узел** (delta-узлы отклонены — см. 4.4).

Состояние (в `source` сообщения и в памяти плагина):

```
canonicalSeq        // seq текущего recall-узла
canonicalAtomIds[]  // атомы, представленные на поверхности (MRU→LRU)
droppedAtomIds[]    // вытесненные id (для трассировки; журнал сохраняет текст)
```

Шаг pre-step:

```
selected = atoms(query)
new = selected − canonicalAtomIds
if new == ∅: ничего не инжектим
required = selected
extras   = canonicalAtomIds − required (порядок MRU→LRU)
order    = required + extras
while tokens(order) > recallBudget: вытеснить из конца extras (LRU), записать в dropped
if required сами > budget: обрезать required с конца (низший приоритет), записать в dropped
replace(canonicalSeq → order)  // один узел, позиция сохраняется
canonicalSeq = newSeq; canonicalAtomIds = order
```

Свойства:
- атом не инжектируется повторно, пока он в `canonicalAtomIds`;
- бюджет соблюдается по построению;
- вытесненный атом может быть выбран снова → инжектируется заново (без дубля, т.к. его уже нет).

### 4.2 Симуляция (абстрактные единицы, бюджет 200)

| step | selected | действие | atoms | tokens | dropped |
|---|---|---|---|---|---|
| 1 | A,B | replace | A,B | 110 | — |
| 2 | A,C | replace (C новый, A уже есть) | A,C,B | 180 | — |
| 3 | A,C,D | replace (260>200) | A,C,D | 200 | B |
| 4 | B,C | replace (B выбран после вытеснения) | B,C,A | 180 | B,D |
| 5 | A,B | **none** (оба уже представлены) | B,C,A | 180 | B,D |

Проверки: каждая инъекция ≤ бюджета; только replace/none (один узел); A во втором шаге не дублируется; B после вытеснения инжектирован один раз; на пятом шаге дубля нет.

**Единицы абстрактные.** В продакшене `recallBudget = 400` (конфиг профиля), токены — оценка плагина (`source.tokens` ≈ 394–396 на 4–6 атомов), **не расход провайдера**.

### 4.3 Повторное появление вытесненного

Вытесненный атом остаётся в журнале и в `droppedAtomIds`; при повторном выборе он считается новым (его нет на поверхности) и инжектируется один раз. Информация не теряется безвозвратно — только скрывается с поверхности.

### 4.4 Почему delta отклонена

- canonical+delta требует учёта «атом уже в delta», иначе дубль;
- бюджет надо делить между двумя типами узлов;
- при вытеснении нужно tombstone-ить delta, что снова меняет поверхность;
- один канонический узел проще проверяем и достаточен для требования «нет дублей + бюджет».

**Альтернатива (если нужна экономия на перезаписи):** canonical + не более одной delta с TTL; бюджет общий; атомы delta учитываются в `canonicalAtomIds` как представленные; при переполнении сначала tombstone самой старой delta, затем LRU внутри canonical. Дороже в реализации, риск дублей выше — не рекомендую на первом этапе.

---

## 5. Replay и отказоустойчивость — что нужно для доказательства

Статус: **INCONCLUSIVE**. Требуется разрешение на:

1. создание **тестовой сессии** (не рабочей);
2. 3 baseline через `state_update` (или ручные замены), пользовательские сообщения между ними;
3. поузловые replace 2 из 3 baseline;
4. полный рестарт Harness;
5. проверка: сессия читается, пользовательские сообщения на месте, baseline=1, ошибок replay 0.

Без этих шагов доказать безопасность user/message replace нельзя; косвенное доказательство — D1-A (tool/result replace + reload PASS).

---

## 6. Окончательные схемы

### 6.1 D3-A (baseline)

```
visible = baselines(projectId=P)
if visible == ∅:
    append baseline                     # restore
else:
    keep = max(seq)
    for b in visible where b != keep: replace(b → tombstone)   # пакетами ≤20
    if keep.identity != currentIdentity:
        replace(keep → full baseline)   # refresh, позиция сохраняется
# гарантия: ровно 1 настоящий baseline
```

### 6.2 Manifest cleanup

```
entry = pendingManifest.get(sessionId)
for m in manifests:
    if entry && id(entry) in {m.compactionId, m.restoreId}: skip   # текущий
    if m is newest live legacy: skip
    replace(m → tombstone)
```

### 6.3 D3-B (recall)

Один канонический узел; `canonicalAtomIds`/`droppedAtomIds` в `source`; бюджет `recallBudget`; replace при новых атомах; никакого delta на первом этапе.

---

## 7. Порядок безопасного внедрения

| # | Шаг | Проверка | Требует |
|---|---|---|---|
| 1 | Тестовая сессия: 3 baseline + user-сообщения | поверхность до/после | разрешение на сессию |
| 2 | Поузловые replace 2 baseline | user-сообщения целы, baseline=1 | разрешение |
| 3 | Рестарт + replay | 0 ошибок, сессия читается | разрешение на рестарт |
| 4 | Реализация D3-A/B в `dsh-memory` | diff + SHA | разрешение на код |
| 5 | Manifest cleanup по правилу 3.2 | manifest=1, нет цикла | разрешение |
| 6 | Живой тест на рабочей сессии (пилот) | бюджет памяти, стабильность | разрешение |

---

## 8. Файлы для изменения и план отката

| Файл | Изменение | Откат |
|---|---|---|
| `dsh-memory/lib/inject.js` | `canonicalAtomIds`, `surfaceHas*` helpers | копия `inject.js.bak-pending-20261207-225121`, `node --check`, рестарт |
| `dsh-memory/lib/index.js` | D3-A решение, manifest cleanup, recall ledger | копия `index.js.bak-b1-20261207-222302` (или новая), `node --check` |
| `~/.dsh/profiles/desktop/cordis.patch.yml` | только если добавляются настройки | из `d2-backup-20261208-1047` |

**Точный откат:** остановить Harness → вернуть файлы из бэкапов → `node --check` → сверить SHA → запустить → проверить 135 инструментов и сессию.

---

## 9. Запрос разрешения

Для завершения проверки нужны:

1. **тестовая сессия** (не рабочая) для сценария 3 baseline + сообщения;
2. **полный рестарт** для replay-проверки;
3. отдельно — разрешение на правки `dsh-memory` (diff + SHA + бэкап уже подготовлены).

До получения разрешения D3 не внедряется; текущие рабочие сессии и профиль не тронуты.
