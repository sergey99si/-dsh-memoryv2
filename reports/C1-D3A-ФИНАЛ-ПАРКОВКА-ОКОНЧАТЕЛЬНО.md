# C1/D3-A — финальная парковка (окончательно)

Дата: 2026-12-09, 21:10. Режим: read-only для production; записан только этот отчёт.
**C1/D3-A паркован окончательно. Gate не закрыт. Раскатка не разрешена.** Production не менялся.

## 1. Резюме

После 10 фаз C1/D3-A (дедупликация baseline в `dsh-project-memory`) доведён до состояния:
**офлайн и живой replay — PASS; `/compact` — FAIL по внешней причине** (`DeepSeek Messages transport
failed`). Дизайн-твик не требуется; код ре-реализации получен из архива и статически проверен.
Выгода — **≈1–5 % промпта** только в сессиях без компакции; этого недостаточно для продолжения цикла
при текущих блокерах. Тема паркуется; триггеры возврата — в разделе 8.

## 2. Хронология фаз

| Фаза | Работа | Результат |
|---|---|---|
| 1 | Оценка и план возврата (read-only) | план: код из архива, T1–T5, read-only/mutation разграничены |
| 2 | Применение D3-A в изолированной копии | Z1–Z4 PASS, `node --check` PASS; **T1 PASS** (28→1+27); T2 FAIL (snapshot.ok=false — не было state) |
| 3 | Диагностика двух блокеров | причина 1: коллапс внутри `snapshot.ok`; причина 2: offline `replace` без `id`/`role` |
| 3b | Исполнение фиксов тестового контура | `pure.mjs` + role/id; T1 PASS (новый журнал `2577752F…`); live не выполнен (UI) |
| 4 | Probe связки workspace↔сессии | причина пустого списка — не реестр, а невыбранный workspace/проекция; `projcache` — отдельный фактор |
| 5 | Финальный прогон + headless | GUI нестабилен; `headless` отвергает preset «cordis»; найден устаревший `session_projcache` |
| 6 | Очистка projcache + headless | projcache удалён, заголовок `agentPreset=standard`; headless всё равно «cordis» — FAIL |
| 7 | GUI/CDP runner | прогон выполнен: `D3A_COUNT=28`, но `replace` не наблюдались (артефакт чтения) |
| 8 | Read-only контракт `append`/`replace` | контракт соблюдается (3 ключа, surface-seq, sourceEventSeqs) — «тихий» отказ невозможен |
| 9 | `D3A_NOOP`/`D3A_SEQ` + фикс | **T2 PASS**: seq grew 28/28, 27 tombstone; `/compact` FAIL — транспорт |
| 10 | Повтор `/compact` | снова `compaction/end` 807 `DeepSeek Messages transport failed`; FAIL (внешняя причина) |
| — | Проверка версии `dsh-session` | гипотеза старой версии **не подтверждена**: `system/message` в `SURFACE_EVENT_TYPES` |

## 3. Числа

**Офлайн replay (T1):** 28 baseline → **1 baseline + 27 tombstone** (1 538 симв.), `holes 0`,
`duplicateSeqs 0`, второй проход **0** `replace` (идемпотентно), сообщения с `content`+`source`.
**Живой replay (T2, фаза 9):** `D3A_COUNT=28`, `D3A_SEQ` grew **28/28** (721→…→749), в журнале
**27 `baseline-tombstone`** и 30 `replace`-операций (28 replay + 2 компакция), `id`+`role` есть.
**`/compact` (T3):** два прогона — `compaction/start` 777 → `compaction/end` 778, и 806 → 807;
оба с `error: "DeepSeek Messages transport failed"`; summary не создан.

## 4. Блокеры

1. **`session_projcache`** (`storages\session_projcache\sessions\<id>.json`) — устаревший кэш с
   `agentPreset: "cordis"`; читается раньше заголовка журнала → пустой список/старый пресет.
2. **Заголовок сессии** — `agentPreset` в заголовке копии (`cordis` → `standard`) требуется для
   headless; но и этого недостаточно.
3. **UI-гонка** — после рестарта список сессий/композер появляются не сразу; CDP-навигация иногда
   зависает; нужен устойчивый драйвер с паузой.
4. **One-shot runner** (`headless`) не Compose-ит agent preset «cordis» — сессия отвергается.
5. **Транспорт провайдера DeepSeek Messages** — `DeepSeek Messages transport failed` на `/compact`
   (внешняя инфраструктура; 2/2 прогона; не код D3-A и не `dsh-session`).

## 5. Выгода

- C1/D3-A: **≈1–5 % промпта** в сессиях без компакции (по оценке Phase 0c).
- Для сравнения (динамическая выдача инструментов, отдельная тема): на код **−20 131 ток.**,
  на видео **−12 415 ток.**, на CapCut **−17 942 ток.** — на порядок больше.

## 6. SHA артефактов и отчётов

Отчёты фаз:

| Отчёт | SHA-256 |
|---|---|
| `C1-D3A-ВОЗВРАТ-ПЛАН.md` | `481BFAA901B50B81A3E81F9F9DD0AAAE8D80E55223AA2A35C2466A9CD24214A6` |
| `C1-D3A-ВОЗВРАТ-РЕЗУЛЬТАТ.md` | `871D9D2A934E1556E296C042A60260211A9338433F0F1F266BAB4C55B1A5CC93` |
| `C1-D3A-ДИАГНОСТИКА-ФАЗА3.md` | `483F62BF894FFD1862981E36F761536181913583AAC2D80AB0D17505D9D03815` |
| `C1-D3A-ФАЗА3-ИСПОЛНЕНИЕ.md` | `384FDF5F1FA1F69E7F897BBA47D14DB5BC950AC982F3C629B6E5076616DE526F` |
| `C1-D3A-ДИАГНОСТИКА-ФАЗА4.md` | `CEA1BB4EC3255494935C71C507F3EE534C7C51E320E77BCDF93AAD3BB5B952D1` |
| `C1-D3A-ФАЗА4-РЕЗУЛЬТАТ.md` | `0AFAB11EC4B80FA2147ECDBA2760920E830D51069C06AF5F0A0C330FDE2E7F73` |
| `C1-D3A-ФАЗА5-ФИНАЛ.md` | `A73D1F0A98A5DEC5F432DACB3172B052F7B09305FC28D95CB7111F4709D671DE` |
| `C1-D3A-ФАЗА6-ФИНАЛ.md` | `4D839A5C2FC13B591D81003BE7A4E238AE2978B1F00CB7FB954132E299D0BA71` |
| `C1-D3A-ФАЗА7-ГУИ-ФИНАЛ.md` | `9DFA1C87F56FC113FDB610EDFC54AE2788CCA354D44B5402C5CBCC9A3D2724EC` |
| `C1-D3A-ДИАГНОСТИКА-ФАЗА8.md` | `6D7F1A94AE6A7D64F2922F23E7A0D89F6BAD21BE127663DEE8ACA8D998D38557` |
| `C1-D3A-ФАЗА9-ФИНАЛ.md` | `E1CED913CEB9D4C49FEBD87F79CADFCB4479A4B8841592A658CDCA1CEFE403CC` |
| `C1-D3A-ДИАГНОСТИКА-dsh-session.md` | `345DE4990111FF7E26F12D1F41C96D59B46A83928D679E3A4FD7DB77CE4EBA9E` |
| `C1-D3A-ФАЗА10-COMPACT.md` | `F1CE71637873CDBC71448CC734799F645A4FEDB6DEDAAF229D2D969146282CE9` |
| `C1-D3A-ФИНАЛ-ПАРК.md` (предыдущая парковка) | `2EB1BE4D537E7CDD4555BAF2CD3884C2F3D24ABC9BEF841BDE0888E3BECCD678` |
| `C1-D3A-UI-РЕЕСТР-БЛОК.md` | `D1475B68C07BC434CBFBFFF038D9A179EEBC86F327AAC0F821D2AE776C8AD77C` |

Архивы изолятов (`временное\`):

| Архив | SHA-256 |
|---|---|
| `d3a-createusermsg-copy-archive-20261209-1820.zip` | `D4A03118930DD52F07105BB994DF8492901721E1FE59DF64E08A6C1D915A0859` |
| `d3a-return-archive-20261209-2000.zip` | `B264E1F5CE654A540CAEAE1EB056F9D15A33EDCB36DC9237628469B184CE2EDC` |
| `d3a-phase3-fix-archive-20261209-2010.zip` | `3BF7C4CB721EDEC5AAD7B7D6C218EC57F5220945181BF8894DFC4D071DC09B72` |
| `d3a-phase4-result-archive-20261209-2015.zip` | `40CA31B9D2ABDBC763B185B0CF27B0C0E30383499A5428A0F041C756DA86DFEB` |
| `d3a-phase5-final-archive-20261209-2020.zip` | `3A147220A6D500871361D42B32C22710BD0CCACBFFB43F369022F2C1AE3868A3` |
| `d3a-phase5-headless-archive-20261209-2030.zip` | `D6D07C8F0B32CFDAB014A94A2E82D11352D213A95070C6D383B9534F69DC0032` |
| `d3a-phase6-archive-20261209-2035.zip` | `6D93E641EE1199E1A34C13BADDF9803223EEBA174839CED2F651C45C3C9BF8C7` |
| `d3a-phase7-archive-20261209-2040.zip` | `394469C83F1763698F9969B8D03141A43F8E548E1E1F9038046742C659AA355C` |
| `d3a-phase9-archive-20261209-2050.zip` | `D1F593E4DC1C8225FDF96163BD678F2CDFD8620F54C0BC498167A46BE092135C` |
| `d3a-phase10-compact-archive-20261209-2105.zip` | `7DD7173DFBF60B75909C327502B1F619CC93A2174D05E2FFD5F5F63E2DA6BFFB` |
| `d3a-restart-copy-archive-20261209-1801.zip` | `9DE0F3EA78A4C2831749722E7C741FDF50466F9179BFAB7262C8C929064F2E57` |

Ключевые SHA кода D3-A (из архива, применённые в изоляте): `index.js`
`FEB69D070D156C92CB0407F70B486FA06241240F289A103EB54C05C425C995D0`, `inject.js`
`9DD4288C81CA2007DC854817625637E93E346EBC60E80F97DEF24F6BE8BB81F8`, `config.js`
`F58F9357DDF6A9E27C71E4640629B45EE9E8FD706E02C7C0005E5D7A9D9DCBD0`.
Оригинал сессии `20def496` — `4E1FE3483C6CFF8BCF1BBBE19F16D26CE394989B25A1D51A1908F368F5EBE250`.

## 7. Production (без изменений)

| Объект | SHA-256 |
|---|---|
| `dsh-memory\lib\index.js` | `426DF8AD2818EE163AF407E524DF021042BF9ADA7D957466A7640B62E1370EF1` |
| `dsh-memory\lib\inject.js` | `6AFC2C1BD1359BF15AB4207914858937D683CFDFA088C2B2132E18DCFD5F7BBD` |
| `dsh-memory\core\config.js` | `4A0833D243A7A96453FFDF0EDAFA5D22C378BD7E9A0043EEC6F57763ABABDAC1` |
| профиль `cordis.patch.yml` | `B39F13A251D6264C17ABFD99DF3DE06FB3C367B6BF90AA28E7CDDA92A716DE78` |
| профиль `package.json` | `66EB6097E1ED00A81C9FCC4E1F618D66C4C2A1605D85211ADF33A3DBEC1C47D9` |
| профиль `pnpm-lock.yaml` | `78EDA59ED1CEC9C427C7EC2E761D40F4E6589378380446BAB5BDE50A305C9C99` |
| `workspace.json` | `7CC88B34EBAA648AF7EBD1501C8A6FE134DDCFC9A5F41813C1301F991948FB50` |
| `state\current.json` | `1DCD125006DC669957D769B39A418959474353E7C18BC054618DABD92294EA9B` |

Изоляты удалены; credentials изолятов удалялись до архивации.

## 8. Триггер возврата

C1/D3-A возвращается только при **одновременном** выполнении:
1. транспорт провайдера DeepSeek Messages починен/стабилен (`/compact` проходит `start→summary→end`);
2. блокер UI/процедуры снят (устойчивый runner: projcache очищается, сессия видна, preset совместим);
3. появилась потребность в экономии **>5 %** промпта (или требование по памяти/контексту), оправдывающая цикл.

До этого — не возвращаться. `PASS ≠ раскатка`.

## 9. Изменённость

**Изменён только:** `Отчёты\C1-D3A-ФИНАЛ-ПАРКОВКА-ОКОНЧАТЕЛЬНО.md`. Production не менялся;
существующие отчёты не правились; мутаций кода/профиля/сессий не выполнялось.
