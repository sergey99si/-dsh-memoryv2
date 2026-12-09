# C1/D3-A — возврат: применение в изолированной копии (результат)

Дата: 2026-12-09, 20:00. Изолят `C:\Users\Andrey\dsh-d3a-return` (ASCII), production не менялся.
Метки: `[ИЗМЕРЕНО]`, `[NOT TESTED]`, `[FAIL]`.

## 1. Резюме

| Этап | Результат |
|---|---|
| Z1 бэкапы production (3 файла) | **PASS**, SHA = pre |
| Z2 карантин + сверка SHA архива | **PASS** (`FEB69D07…`, `9DD4288C…`, `F58F9357…`) |
| Z3 изолированная копия + применение D3-A | **PASS** (SHA после = архивным) |
| Z4 `node --check` | **PASS** (exit 0 ×3) |
| T1 offline replay | **PASS**: 28 baseline → 1 + 27 tombstone, 0 дыр/дублей, повтор 0 `replace`, `content`+`source` есть |
| T2 живой replay в изоляте | **`[FAIL]`**: D3-A не коллапсировал — поверхность сохранила 28 baseline, `baseline-tombstone` 0; вместо них 27 `memory-manifest` |
| T3 `/compact` | `[NOT TESTED]` (не дошло) |
| T4 `createUserMessage`-форма | offline — **PASS** (`content`/`source`); **но** копия из offline-replay **не грузится хостом**: `seq 718 lacks an identified message` |
| T5 видимость копии в UI | **частично**: оригинал-копия видна в UI (сессия «Тестовая сессия», `20def496`), offline-fixed копия — нет (corrupt) |

Итог: код D3-A собран и статически проверен, offline-коллапс воспроизведён; живой replay и `/compact`
не закрыты. **Gate не закрыт, к раскатке не готово.**

## 2. SHA production (до = после)

| Файл | SHA-256 |
|---|---|
| `dsh-memory\lib\index.js` | `426DF8AD2818EE163AF407E524DF021042BF9ADA7D957466A7640B62E1370EF1` |
| `dsh-memory\lib\inject.js` | `6AFC2C1BD1359BF15AB4207914858937D683CFDFA088C2B2132E18DCFD5F7BBD` |
| `dsh-memory\core\config.js` | `4A0833D243A7A96453FFDF0EDAFA5D22C378BD7E9A0043EEC6F57763ABABDAC1` |
| бэкапы `*.bak-d3a-return-20261209-1942` | = production (все три) |
| профиль `cordis.patch.yml` | `B39F13A2…16DE78` (не менялся в этой фазе) |
| state | `1DCD1250…94EA9B` |

## 3. SHA изолированной копии

| Объект | SHA-256 |
|---|---|
| `plugin\lib\index.js` (D3-A) | `FEB69D070D156C92CB0407F70B486FA06241240F289A103EB54C05C425C995D0` |
| `plugin\lib\inject.js` | `9DD4288C81CA2007DC854817625637E93E346EBC60E80F97DEF24F6BE8BB81F8` |
| `plugin\core\config.js` | `F58F9357DDF6A9E27C71E4640629B45EE9E8FD706E02C7C0005E5D7A9D9DCBD0` |
| `profiles\p3\cordis.patch.yml` | `008EC484BDC65B95C1D533BBAF68A0170D6758672DCE1E5BDD89399A127B3753` |
| `storages\workspace.json` | `CFEDE214BC43A429043A40626B458F01F09B5C50B3DC12F4E26086AAC1F6E873` |
| копия сессии `20def496` (после live-хода) | `01BB51268E92D128F11C7CA7336B8D1744D40E502E85B82584210383A48B4AB5` |

Архив изолята: `временное\d3a-return-archive-20261209-2000.zip` — 3 081 339 Б, SHA
`B264E1F5CE654A540CAEAE1EB056F9D15A33EDCB36DC9237628469B184CE2EDC`; каталог изолята удалён,
production-credentials из изолята удалены перед архивацией.

## 4. T1 (offline) — числа

`replay.mjs` на копии оригинального журнала: `baselinesBefore 28` → `replacements 28` →
`baselinesAfter 1`, `tombstones 27` (1 538 симв.), `holes 0`, `duplicateSeqs 0`, `secondPass 0`,
`messagesCarryContentAndSource true`; SHA до `4E1FE348…`, после `75265E0C…`.

## 5. T2 (live) — что произошло

1. Копия собрана из **оригинала** (719 строк, два zstd-фрейма, cwd = `C:\Users\Andrey\dsh-d3a-return\project`),
   зарегистрирована в изолированном `workspace.json`; в UI сессия видна (T5 — частично PASS).
2. В конфиг изолята добавлено `singleBaseline: true`, `singleBaselineSessions: []` (поле — **exclude**-список;
   первая попытка с id в списке дала `skipped: excluded` — исправлено).
3. После хода `replay-live-2`: поверхность **28 baseline** (не 1), `baseline-tombstone` — **0**,
   появились 27 `memory-manifest`; `replace`-операции относятся к поэлементным заменам, не к коллапсу.
4. Копия, собранная из **offline-replay** файла (`75265E0C`), хостом **не загружается**:
   `session event at seq 718 lacks an identified message (gateway/internal)` — offline-формат
   `replace` не идентифицирует сообщение так, как требует живая валидация.

**Вывод:** живой D3-A в изоляте не сработал (причина не установлена: конфиг/гейт или порядок
`agent/pre-step`); offline-коллапс создаёт журнал, который живой хост не принимает. Это два разных
блокера, и оба надо закрыть до `/compact`.

## 6. Откат/неизменность

Production не менялся (SHA выше), бэкапы `*.bak-d3a-return-20261209-1942` на месте и доступны.
Изолят заархивирован и удалён; оригинал `20def496` не изменялся (SHA `4E1FE348…`).

## 7. Ответ

- **К раскатке не готово.** Gate не закрыт: T2/T3/T5 не пройдены.
- **Нужен твик/диагностика (read-only):** (а) проверить, читает ли плагин `singleBaseline` из
  профильного патча в изоляте (probe нормализованного config); (б) разобрать, почему живой pre-step
  не строит план при 28 baseline; (в) согласовать offline- и live-формат `replace` (иначе offline-replay
  не может служить доказательством для gate).
- После этого — повтор T2/T3 в изоляте; `/compact` требует доступного провайдера и sign-in.
- **PASS ≠ раскатка.**

## 8. Изменённость

**Изменён только:** `Отчёты\C1-D3A-ВОЗВРАТ-РЕЗУЛЬТАТ.md`; бэкапы `*.bak-d3a-return-*` сохранены.
Для автоматизации sign-in в изолят временно копировался production `.credentials.yaml` (удалён до
архивации; в архив не попал). Production не изменялся.
