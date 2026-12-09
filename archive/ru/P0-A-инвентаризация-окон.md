# P0-A — инвентаризация окон контекста и фактических отказов

**Дата:** 08.12.2026 · **Режим:** только чтение. Профиль, `contextWindow`, маршруты, пороги компакции не менялись.
**Источники:** `cordis.patch.yml` профиля; 524 журнала сессий (все `request/header`, `request/context`, `assistant/attempt`, `compaction/*`); `app.asar` 0.2.2-rc.5 (`dsh-llm-deepseek`, `dsh-llm`); провайдерные API (`/v1/models` Groq и OmniRouter).

---

## 1. Метод

1. Из профиля извлечены объявления моделей: провайдер → `defaultContextWindow` → список моделей с `contextWindow`.
2. Из журналов собран фактический маршрут каждого запроса: `request/header.data.header.config` → `provider`, `model`, число инструментов.
3. `request/context.data` дал **записанное** окно (то, что DSH реально использовал) — отдельно от объявленного.
4. Отказы искались строго как `assistant/attempt` с `finish.reason.kind = error`; текст ошибки внутри `tool/result` (отчёты, логи) отбрасывался — иначе получались ложные срабатывания.
5. Отказ привязывался к маршруту по ближайшему предшествующему `request/header` — он пишется вместе с запросом, а `request/context` может остаться от предыдущей модели.

---

## 2. Маршруты, реально использованные (18)

| Провайдер | Модель | Запросов | Инструментов в заголовке |
|---|---|---|---|
| deepseek-account | deepseek-flash | 764 | 27, 33, 37, 55, 117, 130, 131, 133, 134, 135, 137 |
| omnirouter | deepseek/deepseek-v4-flash | 43 | 33, 37, 131, 135 |
| deepseek-account | deepseek-v4-pro | 25 | 27, 33, 37, 134 |
| groq | qwen/qwen3.8-27b | 16 | 33, 37, 134 |
| omnirouter | z-ai/glm-5.3-flash | 11 | 135 |
| groq | openai/gpt-oss-20b | 5 | 33, 130, 131 |
| cloudflare-ai-gateway | workers-ai/@cf/deepseek-ai/deepseek-v4-flash-0731 | 4 | 33 |
| omnirouter | deepseek/deepseek-v4-flash-0731 | 4 | 33 |
| omnirouter | z-ai/glm-4.7-flashx | 4 | 135 |
| groq | llama-3.1-8b-instant | 3 | 33 |
| groq | openai/gpt-oss-safeguard-20b | 2 | 33 |
| cloudflare-ai-gateway | claude-fable-5 | 2 | 33 |
| omnirouter | z-ai/glm-5.3-flashx / z-ai/glm-5.3 / qwen/qwen4-max / openai/gpt-4o-mini / deepseek/deepseek-v4-pro | по 2 | 33–135 |
| groq | openai/gpt-oss-120b | 1 | 4 |

Реально работающий основной маршрут — `deepseek-account` / `deepseek-flash` (764 из ~900 запросов).

---

## 3. Статусы окон

| Провайдер / модель | Объявлено (источник) | Записано в журнале | Статус |
|---|---|---|---|
| deepseek-account / deepseek-flash | **1 048 576** — константа `OFFICIAL_CONTEXT_WINDOW` в `dsh-llm-deepseek/lib/index.js:67`, комментарий «as the official `/models` listing declares it» | 1 048 576 (57 записей) и **1 000 000** (465 записей — путь `DEFAULT_CONTEXT_WINDOW = 1e6`) | **DECLARED** (не подтверждено запросом к провайдеру) |
| deepseek-account / deepseek-v4-pro | 1 048 576, тот же источник | 1 048 576 / 1 000 000 | **DECLARED** |
| groq / gpt-oss-20b, gpt-oss-120b, gpt-oss-safeguard-20b, qwen3.8-27b | 131 072 в профиле | 131 072; у qwen — **131 042** (131 072 − 30) | **CONFIRMED** (`GET https://api.groq.com/openai/v1/models` → `context_window = 131072`) |
| groq / llama-3.1-8b-instant | окно в профиле **не указано** | 131 072 (по умолчанию) | **UNKNOWN** — провайдер эту модель в списке больше не отдаёт |
| omnirouter / 9 моделей (deepseek-v4-flash, -0731, glm-5.3-flash, glm-4.7-flashx, glm-5.3, glm-5.3-flashx, qwen4-max, gpt-4o-mini, deepseek-v4-pro) | 1 000 000 / 262 144 в профиле; `defaultContextWindow: 131072` | 1 000 000 / 262 144 | **UNKNOWN** — `/v1/models` отдаёт 183 модели без полей ёмкости (`created_at, display_name, id, object, type`); отказы доказывают, что объявленные значения не соответствуют реальности |
| cloudflare-ai-gateway / 2 модели | в профиле нет (провайдер встроенный); каталога в asar не найдено | 1 048 576 / 1 000 000 | **UNKNOWN / DECLARED** |
| cloudflare (13 моделей Workers AI) | `defaultContextWindow: 131072` (все модели без своих значений) | на маршрутах не встречался | **DECLARED** |

---

## 4. Фактические отказы (строго 27 событий)

| Вид | Маршрут | Инструментов | Раз |
|---|---|---|---|
| `tools > 128` | groq / qwen3.8-27b | 134 | 2 |
| `tools > 128` | groq / gpt-oss-20b | 130 | 2 |
| `tools > 128` | groq / gpt-oss-20b | 131 | 1 |
| `Prompt is too long` | omnirouter / deepseek-v4-flash-0731 | 33 | 6 |
| `Prompt is too long` | omnirouter / deepseek-v4-flash | 37 | 6 |
| `Prompt is too long` | omnirouter / z-ai/glm-4.7-flashx | 135 | 6 |
| `Prompt is too long` | omnirouter / deepseek-v4-flash | 135 | 2 |
| `Prompt is too long` | omnirouter / gpt-4o-mini | 135 | 2 |

- **128 — только Groq.** На `deepseek-account` отказов по количеству инструментов нет (135 инструментов работают).
- **`Prompt is too long` — только OmniRouter.** Сессии: `2840daa4` (12), `33c212e2` (12 — её копия), `23821ad4`, `9212590f` и его копия.

---

## 5. Что на самом деле сломало сессию (важнее объявленных окон)

Первый отказ `2840daa4` seq 30862. Размер поверхности на этот момент по журналу:

| Метрика | Значение |
|---|---|
| Узлов поверхности | 3 097 |
| Символов текста | **4 314 312** (из них `tool/result` 1 286 091) |
| Оценка токенов (3,994 симв/ток) | **≈ 1 080 198** |

То есть запрос был **больше объявленного миллиона** — провайдер отказал корректно. Ошибка не в том, что окно завышено, а в том, что **компакция не спасла**: журнал показывает, что попытки компакции шли (seq 30871, 30883, 64418, 64434, 64445, 64464, 64498, 66740) и каждая завершалась `compaction/end` **без summary** с тем же `400 Prompt is too long` — компакция отправляет ту же историю тому же провайдеру и падает так же. Один из маршрутов при этом ещё и отдавал «Insufficient Balance» (29171, 29180) и «Provider is not configured: cloudflare-ai-gateway» (29204) — тоже блокировали сжатие.

**Следствие:** порог компакции сам по себе не спасает, если история уже выше лимита. Нужен предварительный pruner (D2 это доказал: prune до суммаризации) и корректное окно, по которому считается порог.

---

## 6. Выводы для P0-B (проектирование протокола)

1. **CONFIRMED** значения использовать как есть: Groq 131 072.
2. **DECLARED** значения (`deepseek-flash` 1 048 576) до подтверждения провайдером считать верхней границей, а рабочее окно задавать консервативно (см. п. 4).
3. **UNKNOWN** — не пускать в работу без явного окна: `omnirouter` (9 моделей), `llama-3.1-8b-instant`, `cloudflare-ai-gateway`. Сейчас у них молча берётся 1 000 000 или 131 072, и оба варианта уже приводили к отказам.
4. Порог компакции считать от **минимального** известного значения маршрута, а не от объявленного, и оставлять запас (обсудить 0,6–0,8).
5. **Компакция обязана начинаться с prune** (D2-механика): иначе при истории выше окна она недостижима — это доказано на 8 попытках.
6. Протокол смены модели: измерить `surface + tools` → сравнить с окном цели → prune/compact → переключить; при UNKNOWN — отказ от переключения либо консервативный предел с явным предупреждением.
7. Лимит инструментов 128 применять только к Groq (по маршруту), не глобально.

---

## 7. Точечная проверка эндпоинтов (read-only, 08.12.2026 17:3x)

| Провайдер | Запрос | HTTP | Существенное | Статус после проверки |
|---|---|---|---|---|
| Groq | `GET https://api.groq.com/openai/v1/models` | 200 | 11 моделей; у gpt-oss-20b/120b/safeguard-20b/qwen3.8-27b `context_window = 131072`; `llama-3.1-8b-instant` в списке отсутствует | 4 модели **CONFIRMED**, llama — **UNKNOWN** |
| OmniRouter | `GET https://api.omnirouter.ru/v1/models` | 200 | 183 модели; поля: `created_at, display_name, id, object, type` — поля ёмкости нет | **UNKNOWN** |
| OmniRouter | `GET /v1/models/{id}` × 9 моделей (закодированный id) | **404** все | точечный эндпоинт не поддержан — это не ошибка конфигурации | **UNKNOWN** |
| DeepSeek (официальный) | `GET https://api.deepseek.com/models` с account-токеном из хранилища | **401** | account-токен (issuer `harness.deepseek.com`) не принимается platform-API; API-ключа `sk-` в хранилище нет | **DECLARED** (документация + константа адаптера), не подтверждено |
| DeepSeek account-сервис | пути в бандле: `/auth-api/v0/users/current`, `/api/v0/users/get_user_summary`, `/dsh/authorize`, `/usage`, `/top_up` | — | эндпоинта каталога моделей в провайдере нет | **DECLARED** |
| Cloudflare AI Gateway | `GET .../accounts/{id}/ai-gateway/gateways` | **403** | токен не имеет прав на чтение Gateway | **UNKNOWN** |
| Cloudflare Workers AI | `GET .../accounts/{id}/ai/models/search` | **403** | тот же токен, прав на каталог нет | **UNKNOWN** |

**Уточнение по природе значения:** `context_window` — полная ёмкость контекста модели, а **не** гарантированный безопасный размер входного промпта. Вход должен укладываться в `contextWindow − maxTokens − запас`: в заголовках запросов `deepseek-flash` идёт `maxTokens = 256 000`, то есть при объявленном 1 048 576 входной бюджет фактически ≈792 тыс., а не 1,05 млн. Порог компакции 0,8 × 1 048 576 = 838 861 этого не учитывает.

---

## 8. Артефакты

| Файл | Назначение |
|---|---|
| `временное\parse-model-windows.mjs` + `model-windows-config.json` | разбор объявлений профиля |
| `временное\scan-routes-v2.mjs`, `scan-errors-strict.mjs` | маршруты, записанные окна, строгие отказы |
| `временное\surface-at.mjs` | размер поверхности на момент отказа |
| `временное\compactions.mjs` | история компакций и их ошибок |
| `временное\context-windows-scan.json`, `routes-v2.json`, `errors-strict.json` | выгрузки |
