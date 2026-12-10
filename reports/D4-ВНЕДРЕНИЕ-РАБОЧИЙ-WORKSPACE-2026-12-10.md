# D4 — внедрение в тестовое workspace `dsh-intent-prod-test`

**Дата:** 10.12.2026 · **Среда:** тестовое workspace `C:\Users\Andrey\dsh-intent-prod-test` (не production).
**Статус: PASS.** D4 доступен в сессиях тестового workspace через изолированный профиль `d4ws`;
production-профиль `desktop` не изменялся.

## 1. Что сделано

1. Бэкап `.dsh-memory` тестового workspace, `test.txt`, production SHA-256 — в
   `C:\Users\Andrey\dsh-d4-ws-20261210\backup\`.
2. Создан изолированный DSH_HOME `C:\Users\Andrey\dsh-d4-ws-20261210\home` с профилем **`d4ws`**
   (копия desktop-стека, без `intent-router`) и подключённым `@local/dsh-d4-dispatcher`
   (junction + insert-строка + зависимость в `package.json`).
3. Создан `state/current.json` тестового workspace (`rev 1`) — тестовое workspace, с бэкапом.
4. Поднят хост `dsh --profile d4ws --host 127.0.0.1 --port 63870` с cwd = тестовое workspace.
5. В сессии тестового workspace (`session-5d4cb0e6…`) зарегистрированы **7 инструментов `d4_*`**:
   `d4_enqueue`, `d4_list`, `d4_next`, `d4_approve`, `d4_delegate`, `d4_result`, `d4_audit`
   (заголовок: **137 инструментов**, `130 + 7`; ход `completed`).
6. Прогнана приёмка D4-A…D4-G (unit 15/15, acceptance 23/23, живой прогон на workspace).
7. Выполнен откат `.dsh-memory` тестового workspace к исходному состоянию; SHA сверены.

## 2. Бэкап и SHA-256 до

| Объект | SHA-256 до |
|---|---|
| `.dsh-memory/memory/atoms.jsonl` (workspace) | `17E2C18C8E5B122BF50F29DC332BBF126C1F1650845BD7581F5FB005F74A4799` |
| `state/current.json` (создан для теста) | `EBB7BBDDF3C88981ACAFC1C393C11EB5A70CC1065A82897D0F91F9E15BDE2E95` |
| профиль production `desktop` | `B39F13A251D6264C17ABFD99DF3DE06FB3C367B6BF90AA28E7CDDA92A716DE78` |
| плагин `dsh-memory/lib/index.js` | `426DF8AD2818EE163AF407E524DF021042BF9ADA7D957466A7640B62E1370EF1` |
| `allowlist.json` | `213896602F8E0966DEB09FBBAA7DB4CB74C9913D1A0FD0B9E08E37CA6FB1B6C2` |
| production `state/current.json` | `1DCD125006DC669957D769B39A418959474353E7C18BC054618DABD92294EA9B` |

## 3. Критерии приёмки (в тестовом workspace)

### D4-A — задача в state/task/progress/next

| Проверка | Факт |
|---|---|
| `rev` увеличен | **1 → 2** после `d4_enqueue` (T1) |
| Задача в `next` | `next: [{taskId:"T1", title:"accept-A", priority:2, approval:"auto"}]` |
| Атомарная запись | tmp-файл + `rename`, без CAS-конфликта с project-memory (в тесте не возникал) |

### D4-B — выбор следующего шага

| Шаг | Лог |
|---|---|
| до T1 | `next_selected` seq 3: `T1 selected: no dependencies, priority 2`; `blocked:[T2 waiting T1]` |
| после T1 | `next_selected` seq 5: `T2 is ready but approval is required; dependencies are done` |
| после approve | `next_selected` seq 7: `T2` |

### D4-C — зависимости

`d4_delegate(T2)` до T1 → `{refused:true, reason:"dependencies not done: T1"}`, статус T2 `pending`,
новых событий/изменений state нет.

### D4-D — повтор выполненной задачи

`d4_delegate(T1)` после `done` → `{refused:true, reason:"task T1 is already done; completed tasks are not re-run"}`;
state SHA (`A4DED915…`) и `rev` 5 не изменились; новых событий нет.

### D4-E1 — аудит seq/taskId/actor/result

9 событий живого прогона (actor корневой сессии — `session-5d4cb0e6…`):

| seq | type | taskId | result | actor |
|---|---|---|---|---|
| 1 | task_created | T1 | created | session-5d4cb0e6… |
| 2 | task_created | T2 | created | session-5d4cb0e6… |
| 3 | next_selected | T1 | selected | session-5d4cb0e6… |
| 4 | task_result | T1 | done | session-child-1 |
| 5 | next_selected | T2 | awaiting_approval | session-5d4cb0e6… |
| 6 | task_approved | T2 | approved | user |
| 7 | next_selected | T2 | selected | session-5d4cb0e6… |
| 8 | task_delegated | T2 | delegated | session-5d4cb0e6… |
| 9 | task_result | T2 | done | session-child-2 |

Все записи содержат `seq`, `taskId`, `actor`, `result`; seq строго возрастает.

### D4-E2 — approval: required

`d4_next` → `requiresApproval:true`; `d4_delegate`/`d4_result` → `{refused:true}`; state не менялся;
после `d4_approve(confirm:true, actor:"user")` задача T2 выполнена.

### D4-F — откат по SHA-256

| Состояние | SHA / факт |
|---|---|
| state до теста | `EBB7BBDD…BDE2E95` |
| state после теста | `A4DED915…924D1DD47` (rev 5) |
| после отката | state удалён (исходно отсутствовал); `.dsh-memory` = только `memory/atoms.jsonl` |
| atoms SHA после отката | `17E2C18C…74A4799` = **MATCH** с бэкапом |
| `tasks/` | отсутствует (удалён) |

### D4-G — production не изменён

Профиль `B39F13A2…16DE78`, плагин `426DF8AD…1370EF1`, allowlist `21389660…B1B6C2`,
production state `1DCD1250…94EA9B` — **совпадают**.

## 4. Где смотреть доказательства

- `C:\Users\Andrey\dsh-plugins\dsh-d4-dispatcher\test\run.mjs` — 15/15.
- `test\acceptance.mjs` — 23/23 (включая production SHA).
- `test\isolate-run.mjs` + `test\isolate-evidence-workspace.json` — живой прогон на тестовом workspace
  (rev 1→5, 9 событий, actor `session-5d4cb0e6…`).
- Изолированный хост: сессия `session-5d4cb0e6-c448-4bb4-93a1-103b6b69327b` (137 инструментов).

## 5. Как пользоваться внедрением

```powershell
$env:DSH_HOME='C:\Users\Andrey\dsh-d4-ws-20261210\home'
Set-Location 'C:\Users\Andrey\dsh-intent-prod-test'
dsh --profile d4ws --host 127.0.0.1 --port 63870 --no-open
```
Сессии этого хоста в тестовом workspace получают `d4_*`; production-профиль `desktop` не затронут.

## 6. Важное ограничение

Текущая production-host сессия `227feceb` (в которой идёт этот диалог) работает на production-профиле
`desktop`; D4 в неё **не добавлен**, потому что профиль менять запрещено. D4-инструменты появляются в
**новых сессиях тестового workspace**, поднятых изолированным профилем `d4ws` (пример выше).
Если нужен D4 в текущем production-хосте — это отдельное изменение production-профиля (требует «да»).

## 7. Изменённые файлы

| Файл | Изменение | Откат |
|---|---|---|
| `C:\Users\Andrey\dsh-intent-prod-test\.dsh-memory\state\current.json` | создан (rev 1) | удалён |
| `…\.dsh-memory\tasks\events.jsonl`, `index.json` | созданы тестом | удалены |
| `C:\Users\Andrey\dsh-d4-ws-20261210\home\profiles\d4ws\cordis.patch.yml` | новый профиль + D4 insert | изолят (не production) |
| `…\profiles\d4ws\package.json` | + `@local/dsh-d4-dispatcher` | изолят |
| `…\home\storages\workspace.json` | workspace → тестовый путь | изолят |
| production profile, dsh-memory, allowlist, production state | **не менялись** | — |

## 8. Изменённость

**Создан отчёт:** `Отчёты\D4-ВНЕДРЕНИЕ-РАБОЧИЙ-WORKSPACE-2026-12-10.md`.
**Создан изолят:** `C:\Users\Andrey\dsh-d4-ws-20261210\` (home/profiles/d4ws, backup, browser).
**Тестовое workspace:** `.dsh-memory` восстановлен (/MIR из бэкапа), state/tasks удалены, atoms SHA MATCH.
**Production:** без изменений; SHA совпадают.
