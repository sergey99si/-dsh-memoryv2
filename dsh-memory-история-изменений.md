# `dsh-memory` — история изменений и воспроизведение

**Назначение:** точное описание фактических изменений исходного кода локальной установки, их причин, затронутых функций, статусов и проверок. Это дополнение к `dsh-memory-отчёт-разработчику.md` (диагностика) — здесь именно *история внедрения*.
**Дата:** 08.12.2026. **Среда:** DSH `0.2.2-rc.5`, Windows, профиль `desktop`.
**Плагин:** `@dsh-external/dsh-project-memory` **0.2.0**, каталог `C:\Users\Andrey\dsh-plugins\dsh-memory`.

---

## 1. Текущее состояние файлов

| Файл | Размер | SHA-256 (16) | Назначение |
|---|---|---|---|
| `lib/index.js` | 44 459 Б / 986 строк | `426DF8AD2818EE16` | текущая версия |
| `lib/index.js.bak-b1-20261207-222302` | 35 628 Б | `833B8BF361B1307B` | до B1 |
| `lib/index.js.bak-pending-20261207-225121` | 35 661 Б | `B9311CB91E0CA1EB` | после B1 (pending-manifest) |
| `lib/index.js.bak-v1b-20261207-221716` | 35 650 Б | `45E77FF49E5E13FF` | до V1b |
| `lib/inject.js` | 21 685 Б | `6AFC2C1BD1359BF1` | identity/surface-помощники |

> В текущем файле **нет** строки `if (source === 'compact' || source === 'clear')` — она была удалена при переписывании manifest-логики (253 строки diff против `bak-pending`).

## 2. Таблица изменений

| Изменение | Файл | Код до | Код после | Статус | Проверка |
|---|---|---|---|---|---|
| **V1b** — дедуп не зависит от `restarted` | `lib/index.js:594` (старая нумерация) | `const alreadyDelivered = surfaceHasBaseline(agent, snapshot.identity) && restarted !== true` | `const alreadyDelivered = surfaceHasBaseline(agent, snapshot.identity)` | Применено, сохранено в текущей версии (`:715`) | B1-тест B: после рестарта baseline не дублируется — **PASS** |
| **B1** — manifest только на compact/clear | `lib/index.js:610` (старая нумерация) | `if (restarted) {` | `if (source === 'compact' \|\| source === 'clear') {` | Применено, затем **удалено/заменено** при переписывании manifest-логики; в текущей версии отсутствует | Не пройдено: условие недостижимо (хост не объявляет compact/clear как `source` в `agent/created`) |
| **Pending-manifest rewrite** — `pendingManifest` + детектор потери baseline + подтверждение по поверхности | `lib/index.js:343-356` (комментарий), `:731-794` | Блок `if (restarted) { render manifest }` | `pendingManifest` (Map), `planManifestStep`, `surfaceHasAnyBaseline`, `surfaceMaxSeq`, `manifestCounters`; manifest привязан к `compaction/summary`/потере baseline | Применено | B1-тест C: manifest 1 шт. с `compactionId=89d064e9…` — **PASS** |
| **D3** — дедуп baseline по наличию | — | — | — | **Не реализовано** | Ожидает |
| **Recall-накопление** | `lib/index.js` (recall-ветка, `:891` `recallIdentity`) | — | — | **Не исправлено** | Наблюдение: 3 recall-узла за одну тестовую сессию |

## 3. Точные diff'ы

### 3.1 V1b (`bak-v1b` → `bak-b1`)

```diff
@@ -592,5 +592,5 @@
         // baseline this process believes it delivered, and a forked or resumed session
         // may already contain one this process never sent.
-        const alreadyDelivered = surfaceHasBaseline(agent, snapshot.identity) && restarted !== true
+        const alreadyDelivered = surfaceHasBaseline(agent, snapshot.identity)
         if (form === FORM_BASELINE && !alreadyDelivered) {
```

**Причина:** при `resume` дедупликация принудительно отключалась (`restarted !== true`), из-за чего baseline+manifest инжектировались каждый шаг (аудит: 771 baseline-сообщение в истории, 263 на поверхности).

### 3.2 B1 (`bak-b1` → `bak-pending`)

```diff
@@ -607,7 +607,7 @@
            * It carries counts and instructions, never atom text — pre-loading atoms here
            * would spend the budget the manifest exists to protect.
            */
-          if (restarted) {
+          if (source === 'compact' || source === 'clear') {
             try {
               const manifest = renderMemoryManifest({ root, settings })
```

**Причина:** ограничить manifest-инъекцию только реальными событиями восстановления.
**Факт:** в установленной сборке `agent/created` объявляет `source` только `startup` (комментарий текущего файла, строки 346-350); условие B1 оказалось недостижимым — live `/compact` 07.12 дал один baseline и ноль manifest.

### 3.3 Pending-manifest rewrite (`bak-pending` → текущий)

- Удалён блок `if (source === 'compact' || source === 'clear') { render manifest }`.
- Добавлен `pendingManifest` (Map по session id) и `planManifestStep`; восстановление по `compaction/summary` и по детектору «baseline исчез с поверхности» (`surfaceHasAnyBaseline(agent) === false`).
- Подтверждение доставки — по видимости манифеста на поверхности; состояние переживает пересоздание агента, **не переживает перезапуск процесса** (строки 352-356 — документированное ограничение).
- Diff против `bak-pending`: **253 строки**; файл вырос с 35 661 до 44 459 Б.

## 4. Затронутые функции (текущая версия)

| Функция / участок | Строки | Роль |
|---|---|---|
| `agent/created` listener | `636-644` | `startSource.set(agent, payload.source)`, сброс `delivered`, recall, route |
| pre-step baseline | `701-722` | `restarted`, `form`, `alreadyDelivered`, инъекция baseline |
| manifest state machine | `731-794` | `pendingManifest`, restore-ветка, `planManifestStep`, рендер |
| recall | `~891` | `recallIdentity`, отдельная инъекция |
| `inject.js` identity | `47-56` | `baselineIdentity = sha256(projectId, branch, head, stateRev, документы)` |
| `inject.js` surface | `146-162` | `surfaceHasBaseline`, `surfaceHasAnyBaseline` |
| `inject.js` message | `314-334` | поля `form`, `baseline`, `baselineIdentity`, `compactionId`, `restoreId`, `revision` |

## 5. Откат

```powershell
# полный откат к состоянию до B1 (793 строки)
Copy-Item C:\Users\Andrey\dsh-plugins\dsh-memory\lib\index.js.bak-b1-20261207-222302 `
          C:\Users\Andrey\dsh-plugins\dsh-memory\lib\index.js
node --check C:\Users\Andrey\dsh-plugins\dsh-memory\lib\index.js
# перезапуск Harness
```

Ожидаемый SHA-256 после отката: `833B8BF361B1307B…` (полный хэш — в бэкапе). **Не выполнять без согласования.**

## 6. Проверки, выполненные на текущей версии

| Сценарий | Факт | Вердикт |
|---|---|---|
| A. Новая сессия `060a3944…` | baseline 1 (seq 11, identity `96e5c3b9…`, rev 28, 4 316 симв.); manifest 0 | PASS |
| B. Полный рестарт той же сессии | baseline 1 (тот же seq 11); `request/header reason=resume` (seq 31); дубля нет | PASS |
| C. `/compact` + следующий шаг | `start 37 / summary 39 / end 41` — один `compactionId 89d064e9-6c1f-4bfd-a648-06b309fea1f4`; baseline заново 1 раз (seq 50); manifest 1 (seq 51) с тем же id; recall 1 (seq 52) | PASS |
| D. `/clear` | команды нет | N/A |

Скрипты проверки: `временное/b1-scenario-a.py`, `b1-scenario-b.py`, `b1-scenario-c.py`.
Журнал: `~/.dsh/sessions/--C-Users-…--/session-060a3944-…/session.v4.jsonl.zstd` (59 событий, битых 0).

## 7. Открытые дефекты (для D3)

1. **Накопление baseline при смене identity:** дедуп по `surfaceHasBaseline(identity)` разрешает новую полную инъекцию на каждый `stateRev`/документ; старые копии не вытесняются (аудит: 263 активных baseline, 67,8 % поверхности).
2. **Recall-накопление:** отдельная инъекция на шаг, без дедупа (3 узла в тесте).
3. **Manifest не переживает рестарт процесса** (документированное ограничение).
4. **`/clear` отсутствует** — сценарий clear невозможно проверить на этой сборке.

## 8. Что должен сделать разработчик (D3)

1. Заменить дедуп на `surfaceHasAnyBaseline(agent)`; при смене identity — короткий DELTA вместо полного baseline.
2. Реализовать замену старого baseline через `surfaceOp: replace` + `sourceEventSeqs` (механика допустима, `dsh-session/lib/index.js:394-424`), сохранив оригинал в журнале.
3. Решить судьбу recall-накопления (дедуп/бюджет).
4. Тесты: unit (identity ×N → 1 baseline), интеграция (`state_update` ×3), compaction + restart.
5. Не менять набор инструментов и профиль в рамках D3.
