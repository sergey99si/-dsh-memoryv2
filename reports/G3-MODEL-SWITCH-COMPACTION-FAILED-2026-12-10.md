# G3: воспроизведение MODEL_SWITCH_COMPACTION_FAILED

**Дата:** 10.12.2026 · **Режим:** изолированный DSH_HOME, production не изменялся.
**Бриф:** G3-отказ. **Статус: PASS (2/2 воспроизведения).**

## 1. Среда

| Компонент | Значение |
|---|---|
| Изолят | `C:\Users\Andrey\dsh-g1-20261210` (home, profiles\g1, sessions, project, plugin) |
| Профиль `g1` | копия desktop-стека; для теста добавлен **override `preset-standard`** (тот же список плагинов) |
| Тестовый пресет | `preset-standard` → `C3 mscf test`: `compaction-basic.modelPolicies` = `{ provider: deepseek-account, model: deepseek-v4-pro, headroomTokens: 1000000 }` |
| Почему бюджет невалиден | `contextWindow 1 048 576`, `maxTokens 256 000`, `headroomTokens 1 000 000` → `pressureBudget = (1 048 576 − 256 000) − 1 000 000 < 0` |
| Сессия | копия `session-b1a372d4…` (329 ходов, история), cwd — проект-фикстура |
| Предыдущий маршрут | `deepseek-account / deepseek-flash` |
| Хост | `dsh --profile g1 --host 127.0.0.1 --port 63860 --no-open`; GUI — Chrome + CDP 9222 |
| Переключение модели | GUI-селектор: `DeepSeek-V4.1-Flash` → **`DeepSeek-V4-Pro`** (trigger подтвердил выбор) |

Замечание: бандл `c3-mscf` реализован как preset-override в изолированном профиле (эквивалент тестового
бандла; production-профиль и бандлы не затрагивались).

## 2. Попытка №1

| seq | событие | данные |
|---|---|---|
| 14 481 | `model/selection` | `provider: deepseek-account, model: deepseek-v4-pro` |
| 14 483 | `turn/start` | turn 330 |
| 14 487 | `turn/end` | **`kind: "error"`** |

Текст ошибки (полный, из журнала):

```
Cannot switch to deepseek-account/deepseek-v4-pro: context compaction failed:
compaction-basic: deepseek-account/deepseek-v4-pro reserves 256000 completion tokens
and 1000000 headroom tokens of its 1048576-token context window, leaving no pressure
budget; reduce the effective request maxTokens or compaction headroomTokens, or
configure a larger adapter model contextWindow. The previous request model is
preserved; retry or select a model with a larger context window.
```
Код: **`MODEL_SWITCH_COMPACTION_FAILED`** (отображается в UI под сообщением).

## 3. Попытка №2 (повтор)

| seq | событие | данные |
|---|---|---|
| 14 488 | `agent/inbox/spliced` | повторное сообщение пользователя |
| 14 489 | `turn/start` | turn 331 |
| 14 493 | `turn/end` | **`kind: "error"`**, тот же `MODEL_SWITCH_COMPACTION_FAILED` |

Нового `model/selection` нет (выбор уже v4-pro) → **второго notice не было**; тихой смены модели нет.

## 4. Проверка поверхности и состояния

| Проверка | Факт |
|---|---|
| Новый `request/header` с целевой моделью | **0** — заголовок остался `deepseek-flash` (прежняя модель сохранена) |
| `replace`/tombstone после переключения | **0** — поверхность не изменялась |
| События `compaction/start`/`end` | **0** — ошибка возникает на валидации бюджета (`resolveCompactSpec`) **до** запуска компакции; это не отказ суммаризатора |
| State | `rev 62`, task `completed / closed` — не изменился |
| Молчаливая смена модели | **нет**: ошибка явная, заголовок прежний, цель v4-pro не отправлена |

**Уточнение к брифу:** ожидалась пара `compaction/start → compaction/end {error}`. Фактически код
`MODEL_SWITCH_COMPACTION_FAILED` бросается раньше — при расчёте pressure-бюджета, поэтому событий
компакции нет. Это **та же самая ветка отказа** (семейство 1–6 по аудиту C3), просто более ранняя стадия;
ошибка корректно обёрнута и ход завершён `kind=error`.

## 5. Критерии приёмки

| Критерий | Результат |
|---|---|
| 2 из 2 воспроизведений `MODEL_SWITCH_COMPACTION_FAILED` | **PASS** (seq 14 487 и 14 493) |
| Поверхность не портится | **PASS** (0 replace/tombstone, 0 новых header) |
| Задача не теряется | **PASS** (state rev 62, task completed/closed) |
| Модель не меняется тихо | **PASS** (header остаётся flash, ошибка явная) |

## 6. Откат и SHA

Хост остановлен. Восстановлено из `backup-pre-run\`:
- сессия `b1a372d4` — SHA `0F7CAF688784854617E79E66E4DC2D886898FF622944E415033BC255055A1697` (**MATCH** pre-run);
- профиль `g1` — `D3C36EA991BDCC862D2EDD07319613C6EDE02D57A07A2C91B76888C5744E6C3F` (**MATCH**);
- state `1DCD125006DC669957D769B39A418959474353E7C18BC054618DABD92294EA9B` (**MATCH**);
- atoms — `08F65582…` (восстановлены).

Production не менялся: профиль `B39F13A2…16DE78`, плагин `426DF8AD…1370EF1`, allowlist
`21389660…B1B6C2`, state `1DCD1250…94EA9B`. Мутаций production, git-операций и удалений не было.

## 7. Вывод

`MODEL_SWITCH_COMPACTION_FAILED` **воспроизведён 2/2** в изоляте при переключении на модель с
невалидным pressure-бюджетом. Хост ведёт себя корректно: явная ошибка с кодом, прежняя модель и
заголовок сохранены, поверхность не тронута, задача не потеряна. Ошибка возникает на стадии
валидации бюджета, без событий `compaction/*`.

## 8. Изменённость

**Создан отчёт:** `Отчёты\G3-MODEL-SWITCH-COMPACTION-FAILED-2026-12-10.md`.
**Изменён изолят** (не production): профиль `g1` (override пресета), сессия, состояние — после теста
восстановлены из бэкапа и сверены по SHA. Production не изменялся.
