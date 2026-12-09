# D3-A · Stage 4 — результат изолированного gate-прогона

Дата: 2026-12-09. Режим: изолированная мутация **копий** трёх файлов плагина (production не менялся).
Метки: `[ИЗМЕРЕНО]`, `[КОД]`, `[UNVERIFIED]`, `[NOT TESTED]`.

## 1. Резюме

- **Offline Stage 4: PASS.** Ре-реализация D3-A на копии журнала `20def496`: 28 baseline на поверхности
  при **одной** identity → после схлопывания **1 baseline + 27 tombstone**, 8 пользовательских узлов целы,
  0 дыр seq, 0 дублей; повторный проход — 0 новых `replace` (идемпотентно).
- **Live replay и `/compact`: `[NOT TESTED]`** — для них нужен живой изолированный хост (отдельный
  `DSH_HOME`, профиль, GUI), который в этой фазе не поднимался. Это остаток для Phase 2.
- **Production не тронут:** SHA трёх файлов плагина, профиля, `workspace.json`, state — совпадают с pre-test.
- **Инцидент процесса:** изолят `временное\d3a-gate-copy\` удалён, но **архив не создался**
  (`Compress-Archive` упал на junction `node_modules\@dsh-external\dsh-project-memory`), поэтому
  артефакт копии утрачен; числа и SHA зафиксированы в этом отчёте.

## 2. SHA до/после (файлы плагина)

Production (до = после, не изменялся):

| Файл | SHA-256 (pre-test = post-test) |
|---|---|
| `dsh-memory\lib\index.js` | `426DF8AD2818EE163AF407E524DF021042BF9ADA7D957466A7640B62E1370EF1` |
| `dsh-memory\lib\inject.js` | `6AFC2C1BD1359BF15AB4207914858937D683CFDFA088C2B2132E18DCFD5F7BBD` |
| `dsh-memory\core\config.js` | `4A0833D243A7A96453FFDF0EDAFA5D22C378BD7E9A0043EEC6F57763ABABDAC1` |

Бэкапы созданы: `*.bak-d3a-gate-20261209-1750` (SHA совпадают с production).

Копии в изоляте (до = копии production, после — ре-реализация):

| Файл | SHA до | SHA после |
|---|---|---|
| `copy\lib\index.js` | `426DF8AD…370EF1` | `18C847897D619D60B050FEA0FC5E8D85380FA15EF518B9BBC503DE224D405946` |
| `copy\lib\inject.js` | `6AFC2C1B…5F7BBD` | `CFF7DBA10A2C44E8BA47D6BDB55074062087901178BD0080E846022AFADEEBB9` |
| `copy\core\config.js` | `4A0833D2…ABDAC1` | `BBDB41FC9ED450562C138619F7563DC5E8B215CA90C6452902B8304C2A48ECA2` |

`node --check` на всех трёх копиях — **exit 0**.

Реализация в копиях:
- `core/config.js`: `singleBaseline: false` (master) + `singleBaselineSessions: []` (**exclude-список**);
- `lib/inject.js`: `foldSurface()`, `surfaceBaselineSeqs()`, `planBaselineCollapse()` — свежий baseline
  заменяется в позиции, старые → `baseline-tombstone`; поверхность дописывается через
  `surfaceOp:{op:'replace',startSeq,endSeq}` + `sourceEventSeqs`;
- `lib/index.js`: `collapsePlanForSession()` — гейт (master + exclude) для живого pre-step;
  Cordis-обвязка (`session.append` в pre-step) в этой фазе **не исполнялась** (нет изолированного хоста).

Проверка семантики флага (offline): `singleBaseline:false` → `skipped:"master-off"`;
`true` + id в списке → `skipped:"excluded"`; `true` + пустой список → применяется.

## 3. SHA сессии-копии

| Объект | SHA-256 |
|---|---|
| Оригинал `20def496` (не изменён) | `4E1FE3483C6CFF8BCF1BBBE19F16D26CE394989B25A1D51A1908F368F5EBE250` |
| Копия до Stage 4 | `4E1FE3483C6CFF8BCF1BBBE19F16D26CE394989B25A1D51A1908F368F5EBE250` |
| Копия после Stage 4 (`session-stage4.v4.jsonl.zstd`) | `75265E0C3E414C532D4FE24590A38616E91612AFB1CC066966709F8A471A012B` |

## 4. Результаты replay (offline fold)

| Метрика | Значение |
|---|---|
| Baseline на поверхности до | **28** |
| Различных identity | **1** (`c3316a4d…`, rev 15) |
| Запланировано `replace` | **28** (1 — свежий baseline на месте, 27 — tombstone) |
| Tombstone-символов | **1 538** (≈57 симв. каждый) |
| Baseline на поверхности после | **1** |
| Tombstone на поверхности после | **27** |
| Пользовательские узлы (kind=user) | 8 до / 8 после, все сохранены |
| `replace`-событий в журнале | 28 |
| События в копии после | 747 (было 719) |
| Дыры seq / дубли seq | **0 / 0** |
| Второй проход (idempotency) | **0** новых `replace` |
| Повторный parse+fold (эмуляция replay) | **1 baseline** |

Пример tombstone: `[memory] baseline superseded by revision 15 (was seq 13)`.
Примечание: в append-only журнале остаются все 28 исходных baseline-событий (они shadowed заменой);
поверхностный фолд = 1 baseline. Грубый подсчёт «29 baseline» по журналу — это 28 исходных + 1
свежий replace-узел, не поверхность.

## 5. `/compact`

`[NOT TESTED]`. Требует живого изолированного хоста и GUI-команды; в Phase 1 не выполнялся.
Это обязательный остаток Phase 2 (вместе с live replay).

## 6. Откат и неизменность

| Проверка | Результат |
|---|---|
| Production `index.js` / `inject.js` / `config.js` | SHA = pre-test (см. §2), **не менялись** |
| Профиль `cordis.patch.yml` / `package.json` / `pnpm-lock` | `9B3E9A11…` / `66EB6097…` / `78EDA59E…` — без изменений |
| `workspace.json` | `0C24D060…` — без изменений |
| `state\current.json` | `1DCD1250…` — без изменений |
| Оригинал сессии `20def496` | `4E1FE348…` — не изменён |
| Изолят `временное\d3a-gate-copy\` | удалён |
| Архив изолята | **не создан** — `Compress-Archive` упал на junction `node_modules\@dsh-external\dsh-project-memory`; артефакт копии утрачен, в отчёте сохранены SHA и все числа |

## 7. Вердикт

**Gate: offline PASS, live replay + `/compact` — NOT TESTED.** Дизайн D3-A (master + exclude,
replace + tombstone) на копии работает: схлопывание до 1 baseline, сохранение пользовательских узлов,
идемпотентность, 0 дыр. Твик дизайна по итогам offline-прогона **не требуется**; для закрытия gate нужен
Phase 2 (живой изолированный хост: replay после рестарта + `/compact`), и только после него — решение
о раскатке (отдельное «да»). **PASS ≠ раскатка.**

**Изменён только:** `Отчёты\D3A-STAGE4-результат- gate.md`; временные файлы удалены (изолят удалён,
архив не создался — инцидент зафиксирован выше). В каталоге `dsh-memory` остались три запрошенных
бэкапа `*.bak-d3a-gate-20261209-1750` (SHA совпадают с production).
