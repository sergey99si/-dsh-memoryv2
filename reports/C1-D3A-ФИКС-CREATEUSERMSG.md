# C1 / D3-A — фикс createUserMessage в replace (изолированный тест)

Дата: 2026-12-09, 18:20. Режим: мутация **только копий**; production не менялся.
Метки: `[ИЗМЕРЕНО]`, `[NOT TESTED]`.

## 1. Резюме

- **Дефект `lacks an identified message` устранён:** фиксированная реализация (из архива Phase 2,
  `index.js` `FEB69D07…C995D0`) строит `replace`-сообщения через `createUserMessage` — в replay
  все замены несут `content` + `source`, `node --check` exit 0 на всех трёх файлах.
- **Offline replay с фиксом: PASS** — копия `20def496`: 28 baseline → **1 baseline + 27 tombstone**,
  0 дыр, 0 дублей seq, второй проход 0 `replace` (идемпотентно).
- **`/compact` в этом прогоне: `[NOT TESTED]`** (offline). Живой `/compact` с тем же кодом
  (`index.js` `FEB69D07…`) ранее прошёл в Phase 2: `compaction/start|summary|end`, после хода
  1 baseline + 1 manifest, 0 дыр.
- Production не тронут; изолят заархивирован (1 790 676 Б, SHA `D4A03118…5A0859`) и удалён.

## 2. SHA файлов

Production (до = после; не менялся):

| Файл | SHA-256 |
|---|---|
| `dsh-memory\lib\index.js` | `426DF8AD2818EE163AF407E524DF021042BF9ADA7D957466A7640B62E1370EF1` |
| `dsh-memory\lib\inject.js` | `6AFC2C1BD1359BF15AB4207914858937D683CFDFA088C2B2132E18DCFD5F7BBD` |
| `dsh-memory\core\config.js` | `4A0833D243A7A96453FFDF0EDAFA5D22C378BD7E9A0043EEC6F57763ABABDAC1` |

Бэкапы: `*.bak-d3a-createusermsg-20261209-1820` (SHA = production).

Копии (фиксированная реализация, взята из архива Phase 2):

| Файл | SHA до (базовый D3-A) | SHA после (с createUserMessage) |
|---|---|---|
| `plugin\lib\index.js` | `EA7F6757…334D80` | `FEB69D070D156C92CB0407F70B486FA06241240F289A103EB54C05C425C995D0` |
| `plugin\lib\inject.js` | `9DD4288C…BB81F8` | `9DD4288C81CA2007DC854817625637E93E346EBC60E80F97DEF24F6BE8BB81F8` |
| `plugin\core\config.js` | `F58F9357…DCBD0` | `F58F9357DDF6A9E27C71E4640629B45EE9E8FD706E02C7C0005E5D7A9D9DCBD0` |

Pure-секция для replay: 4 112 симв., SHA `E9BC76938D5D1D4D41A65BEB36DD21FB64C514E990D7800B5587B65657C1D948`.

## 3. SHA сессии-копии

| Объект | SHA-256 |
|---|---|
| Оригинал `20def496` (не изменён) | `4E1FE3483C6CFF8BCF1BBBE19F16D26CE394989B25A1D51A1908F368F5EBE250` |
| Копия до replay | `4E1FE3483C6CFF8BCF1BBBE19F16D26CE394989B25A1D51A1908F368F5EBE250` |
| Копия после replay с фиксом | `75265E0C3E414C532D4FE24590A38616E91612AFB1CC066966709F8A471A012B` |

## 4. Replay с фиксом

| Метрика | Значение |
|---|---|
| Baseline до | **28** (identity `c3316a4d…`, rev 15) |
| Замен | **28** (1 — свежий baseline, 27 — tombstone) |
| Сообщения несут `content` + `source` (`createUserMessage`-форма) | **да** |
| Tombstone-символов | **1 538** (≈57 симв. каждый) |
| Baseline после | **1** |
| Tombstone после | **27** |
| `replace`-событий | 28 |
| Дыры seq / дубли seq | **0 / 0** |
| Второй проход | **0** новых `replace` (идемпотентно) |

## 5. `/compact`

`[NOT TESTED]` в этом offline-прогоне. Ранее, в живом Phase 2 с **тем же** `index.js`
(`FEB69D07…`), `/compact` прошёл: `compaction/start` 318, `summary` 320, `end` 322; checkpoint seq 321
(`replace 8..307`); после следующего хода — 1 baseline + 1 manifest, tombstone 0, 0 дыр (max seq 356).
Это подтверждает совместимость фикса с компакцией в живом хосте, но не заменяет live replay истории 28 baseline.

## 6. Откат и неизменность

| Проверка | Результат |
|---|---|
| Production `index.js` / `inject.js` / `config.js` | SHA = pre-test, не менялись |
| Профиль `9B3E9A11…`, state `1DCD1250…` | без изменений |
| Оригинал `20def496` | `4E1FE348…` — не изменён |
| Каталог `временное\d3a-createusermsg-copy\` | удалён |
| Архив изолята | `d3a-createusermsg-copy-archive-20261209-1820.zip`, 1 790 676 Б, SHA `D4A03118930DD52F07105BB994DF8492901721E1FE59DF64E08A6C1D915A0859` |
| Бэкапы `*.bak-d3a-createusermsg-20261209-1820` | на месте (SHA = production) |

## 7. Ответ

- **Дефект `lacks an identified message` устранён**: `replace` обязан строить сообщение через
  `createUserMessage`; фиксированная реализация проверена offline (28→1, 0 дублей, идемпотентность).
- **Дальнейший твик по этому дефекту не нужен.** Остаётся незакрытым другое: **live replay копии
  28 baseline** (`[BLOCKED]` в Phase 2 — сессия не попадает в UI/реестр) и **gate не закрыт**.
- **`PASS ≠ раскатка`**; раскатка не разрешена.

## 8. Изменённость

**Изменён только:** `Отчёты\C1-D3A-ФИКС-CREATEUSERMSG.md`; изолят заархивирован
(`временное\d3a-createusermsg-copy-archive-20261209-1820.zip`) и удалён.
