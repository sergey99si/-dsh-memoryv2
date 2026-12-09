# Groq как LLM-провайдер: почему не подключался — полная хронология

Дата разбора: 06.12.2026, 22:40 МСК. Источники: конфиг профиля, его бэкапы, `.credentials.yaml`,
реестр `HKCU:\Environment`, кеш сессий DSH (`session_projcache`), код `app.asar`, два прежних отчёта
(`Groq-диагноз.md` от 03.12, `Отчёты\H-Groq-проверка.md` от 29.11).

---

## Короткий ответ

Было **пять разных причин**, и четыре из них выглядели как одна ошибка «Ключ API недействителен»:

| № | Причина | Когда | Что видно было в UI |
|---|---|---|---|
| 1 | Блок `groq` в конфиге был **неполным** (нет endpoint, protocol, моделей) | 01.12 | провайдер просто не появлялся / не работал |
| 2 | **Гео-блок РФ**: Groq отвечает `403` с российского IP, DSH мапит 401/403 в `AUTH` | до 03.12 | «Ключ API недействителен» |
| 3 | Файл `.groq_key` содержал **отозванный** ключ | 06.12 | `HTTP 401 invalid_api_key` (только у скриптов) |
| 4 | **Лимиты бесплатного тарифа** (TPM 8000 / OTPM 1000) | после подключения | `413` / `429` / `400` |
| 5 | **Политика выбора модели** для субагентов | сейчас | «provider groq is not allowed for this Session» |

Провайдер **подключён и работает**: в этой же сессии модель переключалась на `groq/qwen/qwen3.8-27b`
и отвечала. Оставшиеся ошибки — лимиты тарифа и правила субагентов, а не подключение.

---

## Этап 1. 01.12 — провайдер объявлен, но неконструируем

`C:\Users\Andrey\.dsh\profiles\desktop\cordis.patch.yml` в бэкапах:

```yaml
# cordis.patch.yml.bak-20261201-221350 (01.12 22:10), L51-52
      groq:
        apiKeyEnv: GROQ_API_KEY
# cordis.patch.yml.bak-20261201-222009 (01.12 22:17) — то же самое
```

Не хватало четырёх обязательных полей: `displayName`, `api`, `baseURL`, `models`.

Из документации pi-ai (внутри `app.asar`):

> A custom provider … needs a **Provider ID**, an endpoint, a protocol, and at least one
> uniquely-identified model, **because nothing can default those**.

То есть маршрут `groq` физически нечем было построить: ни протокола, ни адреса, ни единой модели.
Запись, судя по виду, оставила страница настроек: там ключ сохраняется через `credentials.set`,
а `<ROUTE>_API_KEY` выводится автоматически — но остальной профиль так и не был заполнен.

**Итог этапа:** провайдер числился в конфиге, но DSH не мог его использовать.

---

## Этап 2. 29.11–03.12 — ключ валиден, но 403 из-за гео-блока

Отчёт `Отчёты\H-Groq-проверка.md` (29.11):

> Дело не в ключе, а в гео-блокировке: напрямую `api.groq.com` отвечает `403 Forbidden`
> на любой запрос. Через прокси — `200 OK`, список моделей приходит.
> Так что ключ в порядке, нужен только `HTTPS_PROXY` + `NODE_USE_ENV_PROXY=1`.

Отчёт `Groq-диагноз.md` (03.12 05:46) — прямые замеры на этом ПК:

| Способ запроса | Результат `/models` |
|---|---|
| Прямо, node-fetch (как у harness) | **403** `{"error":{"message":"Forbidden"}}` |
| Прямо, curl.exe | **403** |
| curl `-x 127.0.0.1:12334` (прокси) | **200**, модель `qwen/qwen3.8-27b` доступна |
| node-fetch + `NODE_USE_ENV_PROXY=1` + `HTTPS_PROXY=…12334` | **200** |

Внешний IP `46.188.123.72`, Москва, RU. Groq не обслуживает регион РФ.

**Ключевая деталь:** DSH превращает ответы `401`/`403` в код `AUTH`, а UI показывает его как
**«Ключ API недействителен»**. Поэтому смена ключа и перезапуск не помогали — причина была не в ключе.

---

## Этап 3. 03.12 — фикс: дописать профиль + пустить трафик через прокси

Бэкап `cordis.patch.yml.bak-20261204-121048` (03.12 20:10) уже содержит полный блок — тот же, что и сейчас:

```yaml
# cordis.patch.yml, L85-98
      groq:
        displayName: Groq
        apiKeyEnv: GROQ_API_KEY
        api: openai-completions
        baseURL: https://api.groq.com/openai/v1
        defaultMaxTokens: 16000
        models:
          - id: openai/gpt-oss-20b
            name: "GPT OSS 20B (Groq)"
          - id: openai/gpt-oss-120b
            name: "GPT OSS 120B (Groq)"
          - id: openai/gpt-oss-safeguard-20b
            name: "Safety GPT OSS 20B (Groq)"
          - id: qwen/qwen3.8-27b
            name: "Qwen3.8 27B (Groq)"
```

Переменные окружения в User-scope (проверено сейчас, `HKCU:\Environment`):

| Переменная | Значение |
|---|---|
| `GROQ_API_KEY` | `gsk_Mfbix0…` (56 симв.) |
| `NODE_USE_ENV_PROXY` | `1` |
| `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY` | `http://127.0.0.1:12334` |
| `NO_PROXY` | `localhost,127.0.0.1,::1` |

Ключ также лежит в `C:\Users\Andrey\.dsh\.credentials.yaml` → `refs.GROQ_API_KEY` (56 симв., `gsk_Mf…`).
Именно этот ref и резолвит `apiKeyEnv: GROQ_API_KEY`.

**Прокси сейчас жив:** порт `12334` слушает `HiddifyCoreEngine`, PID 30752.

**Результат:** провайдер подключился. Доказательство — текущая сессия: в ней модель переключалась
на `groq/qwen/qwen3.8-27b` и генерировала ответы (ходы 715–716 сделаны именно этой моделью).

---

## Этап 4. После подключения — лимиты бесплатного тарифа (не подключение)

| Ошибка | Текст | Что значит |
|---|---|---|
| `413` | `Request too large … tokens per minute (TPM): Limit 8000, Requested 8786` | `gpt-oss-20b`, бесплатный тариф: 8000 токенов/мин |
| `429` | `… on output tokens per minute (OTPM): Limit 1000, Requested 1173` | `qwen3.8-27b`: 1000 выходных токенов/мин |
| `400` | `failed to …` | квота/несовместимость бесплатной малой модели |

Эти ошибки **приходят от Groq уже после авторизации**: ключ принят, модель выбрана, но запрос
слишком большой. Прогон SUNO-истории (72 КБ) именно на этом и остановился 06.12:
5 частей по 18 КБ → `429`, а на длинных ответах прокси рвёт соединение
(`SSL: UNEXPECTED_EOF_WHILE_READING`).

---

## Этап 5. 06.12 — `.groq_key` с отозванным ключом (это про скрипты, не про провайдера)

| Место | Ключ | Статус |
|---|---|---|
| `.dsh\.credentials.yaml` → `refs.GROQ_API_KEY` | `gsk_Mfbi…` | ✅ 200, 11 моделей |
| Реестр `HKCU:\Environment` → `GROQ_API_KEY` | `gsk_Mfbi…` | ✅ тот же |
| `<workspace>\.groq_key` (читает `groq-ask.py`) | `gsk_rCoR…` | ❌ **401** — ключ отозван |
| `.groq_key.bak-20261204-230527` | `gsk_rCoR…` | ❌ побайтно тот же мёртвый |

DSH-провайдер читает credentials/реестр, поэтому его это не касалось. Страдали только скрипты,
которые читают `.groq_key`. Исправлено 06.12: в `.groq_key` записан живой ключ, мёртвый сохранён как
`.groq_key.revoked-20261206`.

---

## Этап 6. Ограничение для субагентов (тоже не про подключение)

```
list_subagent_models(provider="groq")
→ Error: LLM provider "groq" is not allowed for this Session
```

Логика из `app.asar`:

```js
if (firstRoute === void 0) throw new Error(`LLM provider "${request.provider}" is not allowed for this Session`);
// и рядом:
throw new Error(`child LLM route "${provider}/${model}" is not allowed for this Session`
  + (policy === void 0 ? "; without a recorded model-selection policy, explicit selection is limited to the parent route" : ""));
```

Состояние сессии (`session_projcache`):

| Поле | Значение |
|---|---|
| `subagentModelSelectionPolicy` | **null** → выбор субагента ограничен родительским маршрутом |
| `modelSelection.lastUsed` | `deepseek-account` / `deepseek-flash` ← родительский маршрут |
| `tool-subagent.agentOptions` | `cloudflare` / `@cf/mistralai/mistral-small-3.1-24b-instruct` |

Значит: субагентам разрешён только маршрут родителя. Это штатное поведение DSH при пустой политике,
а не дефект Groq. Сам провайдер при этом доступен корневому агенту (что и подтверждено переключением модели).

---

## Итоговая таблица: что одинаково выглядело, но было разным

| Симптом | Реальная причина | Лечение |
|---|---|---|
| Провайдер не работает, моделей нет | неполный блок в `cordis.patch.yml` | дописать `api` + `baseURL` + `models` (сделано 03.12) |
| «Ключ API недействителен» | гео-403 РФ, замапленный в `AUTH` | `NODE_USE_ENV_PROXY=1` + `HTTPS_PROXY=…12334` (сделано 03.12) |
| `401 invalid_api_key` у скриптов | отозванный ключ в `.groq_key` | заменить ключ из credentials (сделано 06.12) |
| `413` / `429` / `400` | лимиты бесплатного тарифа Groq | дробить запросы, `--max-tokens` ≤ 1000, паузы |
| «provider not allowed for this Session» | пустая политика выбора модели субагентов | задать политику, либо не выбирать Groq субагентам |

## Что осталось сделать (по желанию)

1. **Политика субагентов.** Если нужно, чтобы субагенты шли через Groq — задать
   `subagentModelSelectionPolicy` в настройках сессии/профиля (правка профиля — только с согласия).
2. **Скилл `groq`.** Папка `C:\Users\Andrey\.dsh\skills\groq\SKILL.md` валидна по frontmatter,
   но в каталоге DSH скилла нет: в текущем каталоге сессии его не видно. Скрипт при этом работает
   напрямую: `tools\apps\groq-ask.py`.
3. **Длинные тексты.** Для 72 КБ и больше — OmniRouter (ключ живой, лимитов TPM нет) либо дробление
   на части ≤ 6 КБ с паузами 20–60 с, иначе `429`.
