# Model Registry — автоматический реестр характеристик моделей

Собрано: **2026-12-07T16:07:37+00:00** · записей: **229** · config-моделей покрыто: **220**

## Ответ на критический вопрос: двойной резерв ответа

Доказательство из исходников (compaction-basic/src/config.ts, resolveCompactSpec):
```
messageBudgetTokens   = contextWindow − reservedCompletionTokens
pressureBudgetTokens  = messageBudgetTokens − headroomTokens  (default 65 536)
// 'reserves X completion tokens and 65 536 headroom tokens of its W-token
//  window, leaving no pressure budget' → TargetPressureConfigError
```
pi-ai: «Configuring [maxTokens] also makes it this model's per-request default» —
поэтому maxTokens в конфиге становится reservedCompletionTokens на каждый запрос.

**Правило registry:** `maxTokensToSet = min(max_completion_tokens, 65 536, окно − 65 536 − 5%)`.
Если бюджет истории ≤ 0 — `maxTokensToSet` не пишется вовсе (модель с окном < 131 072
получает только contextWindow; резерв ответа остаётся маршруту).
verify-прогон после фикса: **0 проблем** (до фикса: 30 моделей с обнулённым бюджетом —
gemma-3-4b, phi-4, mythomax-l2-13b (окно 4 096), ministral и др.; verify их заблокировал).

## Реестр

| Провайдер | Записей | Достоверность | Примечание |
|---|---:|---|---|
| groq | 4 | api-verified | окна из заголовков/данных Groq API |
| omnirouter | 225 | api-confirmed | каталог маршрутизатора; окна заявлены роутером, не upstream-провайдером |

## Топ окон (первые 15)

| Маршрут | Окно | maxCompletion → maxTokensToSet |
|---|---:|---:|
| omnirouter/x-ai/grok-4.20 | 2,000,000 | 1800000 → 65536 |
| omnirouter/openai/gpt-6-luna | 1,050,000 | 128000 → 65536 |
| omnirouter/openai/gpt-5.6-luna | 1,050,000 | 128000 → 65536 |
| omnirouter/openai/gpt-5.6-sol | 1,050,000 | 128000 → 65536 |
| omnirouter/openai/gpt-5.6-terra | 1,050,000 | 128000 → 65536 |
| omnirouter/openai/gpt-6-astra | 1,050,000 | 128000 → 65536 |
| omnirouter/openai/gpt-6-sol | 1,050,000 | 128000 → 65536 |
| omnirouter/openai/gpt-6.1-sol | 1,050,000 | 128000 → 65536 |
| omnirouter/openai/gpt-6.1-terra | 1,050,000 | 128000 → 65536 |
| omnirouter/openai/gpt-6.2-astra | 1,050,000 | 128000 → 65536 |
| omnirouter/openai/gpt-6.2-sol | 1,050,000 | 128000 → 65536 |
| omnirouter/openai/gpt-6-astra-pro | 1,050,000 | 128000 → 65536 |
| omnirouter/openai/gpt-6.1-sol-pro | 1,050,000 | 128000 → 65536 |
| omnirouter/openai/gpt-6.2-astra-pro | 1,050,000 | 128000 → 65536 |
| omnirouter/openai/gpt-6.2-sol-pro | 1,050,000 | 128000 → 65536 |

## Самые маленькие окна (первая десятка)

| Маршрут | Окно | maxTokensToSet |
|---|---:|---:|
| omnirouter/gryphe/mythomax-l2-13b | 4,096 | — |
| groq/allam-2-7b | 4,096 | — |
| omnirouter/sao10k/l3-lunaris-8b | 8,192 | — |
| omnirouter/tencent/hy-mt2-1.8b | 8,192 | — |
| omnirouter/tencent/hy-mt2-30b-a3b | 8,192 | — |
| omnirouter/tencent/hy-mt2-7b | 8,192 | — |
| omnirouter/microsoft/phi-4 | 16,384 | — |
| omnirouter/mistralai/mistral-small-24b-instruct-2501 | 32,768 | — |
| omnirouter/mistralai/voxtral-small-24b-2507 | 32,768 | — |
| omnirouter/qwen/qwen-2.5-72b-instruct | 32,768 | — |

## Модели без tools: 18

- omnirouter/bytedance/ui-tars-1.5-7b
- omnirouter/cognitivecomputations/dolphin-mistral-24b-venice-edition
- omnirouter/google/gemma-3-4b-it
- omnirouter/gryphe/mythomax-l2-13b
- omnirouter/microsoft/phi-4
- omnirouter/mistralai/mistral-small-24b-instruct-2501
- omnirouter/morph/morph-v3-fast
- omnirouter/morph/morph-v3-large
- omnirouter/nousresearch/hermes-4-405b
- omnirouter/qwen/qwen2.5-vl-72b-instruct
- omnirouter/relace/relace-apply-3
- omnirouter/sao10k/l3-lunaris-8b

## Ограничения честности

- Каталог OmniRouter подтверждает характеристики **роутера**; upstream-провайдер
  при конкретном режиме запроса может принять меньше заявленного.
- В DSH нет механизма «запретить переключение на непроверенный маршрут» —
  консервативный дефолт + штатный overflow-recovery ловят превышение (1 ретрай).
- Cloudflare `@cf/*` (12 моделей конфига) в реестре отсутствуют: источник
  документации Cloudflare не подключён (SOURCES.cloudflare: not-sourced).
- Расширение набора инструментов после фильтрации = правка allow-списка +
  новая сессия (ограничения пересекаются; disposer у плагина пресета).
- Лимит 128 tools — провайдерский; `supports_tools` каталога о нём не говорит.

## Как пользоваться

```
python tools/model-registry/model-registry.py fetch     # обновить реестр
python tools/model-registry/model-registry.py verify    # контроль качества
python tools/model-registry/model-registry.py diff      # против cordis.patch.yml
python tools/model-registry/model-registry.py emit-yaml omnirouter
python tools/model-registry/model-registry.py report    # сводка
```

`emit-yaml` блокируется, если verify нашёл проблемы; фрагмент применяется только
вручную после ревью (правило согласования изменений конфига).
