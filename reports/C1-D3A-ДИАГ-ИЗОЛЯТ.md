# C1 / D3-A — диагностика изолированного хоста (причина блокера, живой replay)

Дата: 2026-12-09, 18:41. Режим: изолированный `DSH_HOME`, production не менялся.
Метки: `[ИЗМЕРЕНО]`, `[КОД]`.

## 1. Резюме

- **Причина блокера установлена и устранена.** Копия сессии не появлялась, потому что её журнал был
  собран в **один zstd-фрейм** (наш предыдущий rewrite), а DSH требует, чтобы **первый фрейм содержал
  ровно одну строку заголовка**. `readGenerationHeader` бросал
  `corrupt Zstandard session log: header frame failed validation: first frame is not exactly one header
  line`; `listArtifacts` молча пропускал артефакт (`dsh-session-persistence-jsonl/lib/index.js:3123-3126`),
  `sessionPersistence.list()` возвращал **0**, и реестр workspace фильтровал копию (`candidateMatches`),
  а при создании новой сессии записывал `workspace.json` без неё.
- После пересборки копии в **два фрейма** (заголовок / остальные строки): `list=1`, в UI **две сессии**,
  копия сохранена в реестре.
- **Живой replay копии: PASS.** 28 baseline на поверхности → **1 baseline + 27 tombstone**,
  `replace`-события в `createUserMessage`-форме (`content`/`source`/`role`/`id`), 30 `replace`.
- **`/compact`: FAIL на транспорте провайдера** (`DeepSeek Messages transport failed` в `compaction/end`),
  не дефект D3-A; summary не создан.
- Production не тронут.

## 2. SHA изолята до/после инструментации

| Объект | До | После |
|---|---|---|
| `profiles\p2r2\cordis.patch.yml` (singleBaseline + probe-row) | `DDFBD6F562C73807F6CA6EB30495CF40F6D9D7065B7C58761FB746DFF8D09AAD` | `6CF4A25D4FCDDF20C40BC16D247089060C3BFF5201FAB389012784D145627343` |
| `profiles\p2r2\package.json` | `0062DDAE0355701FEC1811643D04AAABEDBA6EFBCF80C42239509B8124299EA9` | `CA9DECA49AAC773B1246C50877BC3FE42DFB9C6B131BBF0E18AFC499D4C2134F` |
| `storages\workspace.json` | `32BEA3C44E1D9A1FD7A46F9418591AF1F78B89F8FCB3C3CFB8C75B9DE59719CA` (только копия) | `97DBA52B96D6B57D91D72CFE01EC03F171AB69AAB6AB1F48C807B604D0EC5E13` (копия + новая) |
| `probe.mjs` (диагностический плагин) | `C1A7613ECC68506CF70D05639A92E4CC1B7481D0C799BF5EE164855490337690` | `7F5A7A7DC77DA7CA91F7E21A35289AD5F53D914DA331A22B961B01635AC2B3F0` |
| `plugin\lib\index.js` (фикс createUserMessage) | `FEB69D070D156C92CB0407F70B486FA06241240F289A103EB54C05C425C995D0` | без изменений |
| `plugin\lib\inject.js` / `core\config.js` | `9DD4288C…` / `F58F9357…` | без изменений |
| копия сессии `20def496` | `CA748854C0F312751DD1A7194D506652B6D64F8D294ADF840004BE7D617CB66F` (2 фрейма) | `17B32C4C73C88134106DE11F937B05CB002AB0FE29E9ABCE3FC74D72B7C007EE` (после replay+compact) |

## 3. Debug-логи (probe-плагин в изоляте)

До фикса (один фрейм):

```
findLog = { sourcePath: ...session.v4.jsonl.zstd, sourceVersion: 4 }   // файл находится
readGenerationHeader err = corrupt Zstandard session log: header frame failed validation:
    Error: corrupt Zstandard session log: first frame is not exactly one header line
list = 0
```

После пересборки в два фрейма:

```
meta = {"version":4,"id":"session-20def496-…","cwd":"C:\\Users\\Andrey\\dsh-p2r2\\project",…}
list = 1
```

Причина фильтрации копии: **формат журнала**, а не `cwd`/реестр. Реестр лишь отражал результат:
невалидный для `list()` артефакт → `sessionPaths` без копии → `candidateMatches=false` → запись
`sessionIds` без неё.

## 4. Живой replay копии

| Метрика | Значение |
|---|---|
| Baseline на поверхности до | **28** |
| `replace`-событий | **30** |
| Форма сообщений | `createUserMessage`: `content`, `source`, `role`, `id` |
| Baseline на поверхности после | **1** |
| Tombstone на поверхности после | **27** |
| Журнал | 777 событий (было 719), пользовательский ход `replay-live` seq 752 |
| Реестр | обе сессии сохранены (копия не выпала) |
| Ошибки валидации | нет |

## 5. `/compact`

| Событие | Данные |
|---|---|
| `command/run` seq 776 | `{"name":"compact","source":{"kind":"user"}}` |
| `compaction/start` seq 777 | `compactionId c02ea6f3…` |
| `compaction/end` seq 778 | `error: "DeepSeek Messages transport failed"` |
| `command/done` seq 779 | `kind: error`, «Compaction could not produce a useful summary…» |

`/compact` **не выполнен**: отказ на транспорте провайдера (DeepSeek Messages), summary не создан;
поверхность/журнал не изменены по существу. Это внешняя причина, **не дефект D3-A**; повтор требует
доступного провайдера.

## 6. Production без изменений

| Объект | SHA-256 |
|---|---|
| `dsh-memory\lib\index.js` | `426DF8AD2818EE163AF407E524DF021042BF9ADA7D957466A7640B62E1370EF1` |
| `dsh-memory\lib\inject.js` | `6AFC2C1BD1359BF15AB4207914858937D683CFDFA088C2B2132E18DCFD5F7BBD` |
| `dsh-memory\core\config.js` | `4A0833D243A7A96453FFDF0EDAFA5D22C378BD7E9A0043EEC6F57763ABABDAC1` |
| профиль `cordis.patch.yml` | `9B3E9A117027B952DAA33D6DE7C7AA5CBBB57B00FE2B0BBDF5F2A317482D2BE0` |
| `state\current.json` | `1DCD125006DC669957D769B39A418959474353E7C18BC054618DABD92294EA9B` |
| `workspace.json` | `0C24D0603B95A81C2DB8F7269886B6C9CE346932F6A32DD0D271FC45448584DC` |
| оригинал `20def496` | `4E1FE3483C6CFF8BCF1BBBE19F16D26CE394989B25A1D51A1908F368F5EBE250` |

Изолят: `временное\p2r2-diag-archive-20261209-1841.zip` — 3 580 147 Б, SHA
`7F13F899E6EA60EF1D16F6CC83876D40378B06E51E774BA1FE6D91B67A57D25B`; каталог удалён; `credentials`
изолята удалены до архивации.

## 7. Ответ

- **Причина известна:** формат журнала (первый zstd-фрейм = одна строка заголовка); исправляется
  корректной пересборкой копии, без правки кода.
- **Живой replay: PASS.** `/compact`: FAIL по транспорту провайдера (`[ИЗМЕРЕНО]`), не проверен по
  существу — требует повтора при доступном провайдере.
- **Gate: не закрыт** (нет успешного `/compact` на копии); дизайн-твик D3-A не требуется.
  К раскатке не готово. `PASS ≠ раскатка`.

## 8. Изменённость

**Изменён только:** `Отчёты\C1-D3A-ДИАГ-ИЗОЛЯТ.md`; изолят заархивирован
(`временное\p2r2-diag-archive-20261209-1841.zip`) и удалён.
