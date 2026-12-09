# C1 / D3-A — расследование блока UI/реестра копии сессии (read-only)

Дата: 2026-12-09. Режим: read-only (production не менялся, мутаций нет).

## 1. Резюме

Причина блока — **реестр workspace, а не отдельный «фильтр UI»**:

1. `WorkspaceEntity.sessionIds` отдаёт только сессии, для которых канонический `cwd` из **заголовка
   сессии** совпадает с путём workspace (`candidateMatches`).
2. Любая мутация записи workspace (в т.ч. привязка новой сессии) записывает в `workspace.json`
   **отфильтрованный** `sessionIds` — сессии, не прошедшие `candidateMatches`, выпадают из реестра
   навсегда.
3. UI показывает ровно то, что осталось в реестре; отдельной фильтрации в клиенте нет.

Итог: «оба» — хост фильтрует и перезаписывает реестр, UI отображает результат. Мутация кода
для воспроизведения live replay **не обязательна**: есть read-only путь (п. 4), но требуется
аккуратный порядок (зарегистрировать копию → старт → открыть её, не создавая новых сессий).

## 2. SHA прочитанных файлов

| Файл (извлечён из app.asar) | SHA-256 |
|---|---|
| `dsh-workspace/lib/index.js` | `8964C54F3C3F2FD79ED92E5FB1413D84BA80272C4EB984677AAF70BF4D687848` |
| `dsh-api-session-controller/lib/types/list.js` | `A442B9FDC95AB8957D2116349CA529F51D323A7C64BBE7F30B598078C2870AE8` |
| `dsh-session-persistence-jsonl/lib/index.js` | `69EFEF5F84DDDF947032BC1425067878FA610416C8885ACDE2DED9B01230C9B7` |

Живые объекты: `workspace.json` `0C24D060…84DC`; оригинал `20def496` `4E1FE348…F5EBE250`;
архив Phase 2 `B1546D7A…D7A651`.

## 3. Кодовые пути

**Реестр workspace (`dsh-workspace/lib/index.js`):**
- `:102-103` — `get sessionIds() { return this.record.sessionIds.filter((id) => this.host.candidateMatches(id, this.record.path)) }` — **фильтрация при чтении**;
- `:367` — `candidateMatches: (id, path) => this.sessionPaths.get(id) === path || this.missingSessionPaths.has(id)` — совпадение канонического пути;
- `:881-900` — `indexHeader`: `realpathNormalize(header.cwd)` → `sessionPaths`; при ошибке — `invalidSessionPaths`/`missingSessionPaths`;
- `:911-919` — `reportFilteredCandidates`: `logger.warn("workspace ... filtered session ...")` с причиной (в архиве Phase 2 таких строк нет — уровень логов/момент);
- `:178-182` — при мутации записи: `sessionIds = changed.sessionIds.filter((id) => candidateMatches(id, path))` — **перезапись реестра без выпавших сессий**;
- `:111-123` — `attachSession`: требует `header.cwd`, который `realpath`-ом равен `record.path`, иначе ошибка привязки;
- `:903-905` — `listStoredHeaders()` = `sessionPersistence.list()`; `:3110-3145` (persistence) — `listArtifacts` **молча пропускает** артефакты, если `readGenerationHeader` бросил `SessionPersistenceCorruptionError`/`SessionFormatUnsupportedError` (метаданные `undefined` → `continue`).

**Список сессий (API/UI):**
- `dsh-api-session-controller/lib/types/list.js` — `ApiSessionList` строит summary по attached/persisted сессиям; состав рабочего пространства берётся из реестра workspace (клиент ничего не «досоздаёт»).

**Почему копия выпала в Phase 2:**
- первый старт: в заголовке копии был cwd production (`…default-workspace`), store-ключ — project → загрузчик
  отверг («header id … cwd identify …»), реестр её не индексировал;
- после перезаписи cwd на project (проверено: первая строка заголовка — `"cwd":"C:\\Users\\Andrey\\dsh-phase2-c1\\project"`) реестр уже был перезаписан, а создание новой сессии `35746888` записало `sessionIds` без копии;
- точный момент фильтрации в логах не зафиксирован (`[UNVERIFIED]`: нет строки `filtered session` в `host.err`).

## 4. Read-only исправление или мутация

**Конфиг-флага нет.** Read-only путь возможен, но требует порядка и проверки:

1. изолированный `DSH_HOME`; workspace с путём, **канонически равным** `cwd` копии;
2. копия в `sessions/<projectKey>/<session-id>/session.v4.jsonl.zstd` с заголовком `cwd` = путь workspace;
3. в `workspace.json` — только эта копия; **не создавать новых сессий** до открытия;
4. старт; если копия не видна — смотреть `logger.warn` (`filtered session`) и `sessionPersistence.list()`
   (для этого нужен debug-уровень логов; это мутация конфига **изолированного** профиля, не production);
5. если копия видна — live replay 28→1 и `/compact` выполнимы без правки кода.

Если при корректном cwd копия всё равно отфильтрована — причина в канонизации пути (регистр/реальность
каталога) или в пропуске артефакта (`listArtifacts`), и тогда требуется **мутация**:

- вариант «данные» (без правки кода): создать сессию в целевом workspace и импортировать события копии
  в её лог (скрипт-миграция в изоляте; риск — нарушить инварианты журнала);
- вариант «код»: патч `dsh-workspace`/persistence (asar) — **не рекомендуется** (сложно, вне зоны).

## 5. Рекомендация

- **Сначала read-only повтор** по п. 4 (изолированный `DSH_HOME`, копия с корректным cwd, без новых
  сессий, debug-лог). Это даёт ответ без мутации кода production.
- Если копия снова не видна — **остановиться и доложить**; решение о мутации (данные или патч asar) —
  отдельным «да», только в изоляте.
- **PASS ≠ раскатка**; production не трогается.

## 6. Изменённость

**Изменён только:** `Отчёты\C1-D3A-UI-РЕЕСТР-БЛОК.md`.
Для чтения ASAR извлечены модули в `временное\_asar_ui\` и архив Phase 2 распакован в
`временное\_phase2_archive_inspect\` (только чтение, production не затронут).
