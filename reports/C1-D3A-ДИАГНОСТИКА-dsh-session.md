# C1/D3-A — диагностика версии `dsh-session` и surface-seq (read-only)

Дата: 2026-12-09, 20:57. Режим: только чтение; production не менялся.
Метки: `[КОД]`, `[ИЗМЕРЕНО]`, `[ВЫВОД]`.

## 1. Резюме

Гипотеза «плагин тянет старую `dsh-session`, которая не знает новых surface-типов» **не подтверждается**:

1. Установленная `dsh-session` содержит `system/message` в `SURFACE_EVENT_TYPES` (новая линейка, 0.1.5-*):
   `lib/index.js:158-164` — `["system/message","developer/message","user/message","assistant/message","tool/result"]`.
2. Плагин `dsh-memory` **не пинит** `dsh-session` вовсе: в `package.json` только peer
   `@deepseek-ai/dsh-llm: ">=0.2.0-rc.0 <0.3.0"`; в изолированном профиле `node_modules` — только
   `@dsh-external` и `@local`, отдельной копии `dsh-session` нет.
3. «Молчаливый отказ `replace`» из фазы 7 **не воспроизводится**: в фазе 9 тот же вызов дал
   `D3A_SEQ` с ростом seq 28/28 и **27 `baseline-tombstone`**; `D3A_ERR`/`D3A_NOOP` — 0.
   То есть `replace` работает; прежний «no-op» был артефактом чтения устаревшего журнала/поверхности.

## 2. Z1 — версия `dsh-session`

| Объект | SHA-256 / значение |
|---|---|
| `dsh-session/lib/index.js` (извлечён из asar, web- и life-копии идентичны) | `D9911B5E1585BCB142D03CE46EB2990B3FC7C254DE5A76D3FFB124BD2469216C` |
| `SURFACE_EVENT_TYPES` | `:158-164`, включает `system/message` (новая версия) |
| `dsh-session/lib/types/surface.js` | `1751D34A34F53106DCC8D5D8E816D04878BC4CC9365722C6C50C2BE67571C352` |
| `dsh-memory/package.json` (изолят) | `B3D300305907235A6FBFCD3D28E5792A49F25D75CF0332BBB7361999C6404E13` |
| зависимости плагина | только peer `@deepseek-ai/dsh-llm` `>=0.2.0-rc.0 <0.3.0`; `dsh-session` не указан |
| `profiles\p3\node_modules` | только `@dsh-external`, `@local` — старой копии `dsh-session` нет |

Формальной «версии» `dsh-session` в извлечённых файлах нет (version-константа не публикуется в lib),
но набор surface-типов соответствует новой сборке; старые `0.1.1-rc.2…0.1.3` без `system/message`
исключены.

## 3. Z2 — surface-seq

- `session.seq` = `log.length` (`lib/index.js:1553-1556`), поэтому seq события и порядковый номер
  в журнале совпадают;
- `replacementRange` (`:365-376`) требует, чтобы `startSeq`/`endSeq` были **на поверхности**; иначе
  бросает `surface replace: start seq … not found in surface`;
- в фазе 9 гейт собрал `baselineSeqs` из `agent.session.surface.nodes` (13, 440, 456, …), применил 28
  `append` c `surfaceOp replace` — ошибок нет, tombstones 27 → **targetSeq были surface-seq**;
- в журнале после прогона: `replaceOps` 30 (28 replay + 2 компакция), `tombstones` 27, сообщения
  несут `id`+`role`.

## 4. Z3 — тип события

- применяется к `user/message` (createUserMessage → `role:"user"`, `id` от `randomUUID`);
- `user/message` входит в `SURFACE_EVENT_TYPES` (`:161`) → тип surface-eligible, версия не мешает.

## 5. Z4 — план

**Исправлений не требуется.** Version-mismatch и surface-seq гипотезы закрыты как неподтверждённые;
`replace` работает. Для устойчивости в изоляте уже используется `D3A_NOOP`-проверка (фаза 9) —
её можно оставить в тестовой копии как диагностику.

Остающийся незакрытый пункт — **`/compact`: внешний `DeepSeek Messages transport failed`**
(`compaction/start` seq 777 → `compaction/end` seq 778), не связан ни с версией `dsh-session`,
ни с `replace`.

## 6. SHA прочитанных файлов

| Файл | SHA-256 |
|---|---|
| `_asar_ui\…\dsh-session\lib\index.js` | `D9911B5E1585BCB142D03CE46EB2990B3FC7C254DE5A76D3FFB124BD2469216C` |
| `_asar_life\…\dsh-session\lib\index.js` | `D9911B5E…216C` (идентичен) |
| `_asar_ui\…\dsh-session\lib\types\surface.js` | `1751D34A34F53106DCC8D5D8E816D04878BC4CC9365722C6C50C2BE67571C352` |
| `d3a-diag-session\plugin\package.json` | `B3D300305907235A6FBFCD3D28E5792A49F25D75CF0332BBB7361999C6404E13` |
| копия сессии (фаза 9) | `3B6005CFD46AA229DADF1FA8945982ACEC63B9817EF3A79B2CAE48E6CC624415` |
| production `dsh-memory\lib\index.js` | `426DF8AD2818EE163AF407E524DF021042BF9ADA7D957466A7640B62E1370EF1` |
| production `state\current.json` | `1DCD125006DC669957D769B39A418959474353E7C18BC054618DABD92294EA9B` |

## 7. Ответ

- **Причина «молчаливого отказа» `replace` не подтверждена как дефект**: версия `dsh-session` новая,
  surface-seq корректны, тип `user/message` допустим; в фазе 9 `replace` сработал (27 tombstone).
- **Мутации не требуются**; production не менялся. Осталось внешнее: повтор `/compact` при доступном
  провайдере.

## 8. Изменённость

**Изменён только:** `Отчёты\C1-D3A-ДИАГНОСТИКА-dsh-session.md`. Production не менялся; мутаций не
выполнялось; архив изолята распакован в `временное\d3a-diag-session\` только для чтения.
