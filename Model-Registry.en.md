# Model Registry — Automatic Model Characteristics Registry

Collected: **2026-12-07T16:07:37+00:00** · records: **229** · config-models covered: **220**

## Answer to Critical Question: Double Backup Response

Proof from sources (compaction-basic/src/config.ts, resolveCompactSpec):
```
messageBudgetTokens   = contextWindow − reservedCompletionTokens
pressureBudgetTokens  = messageBudgetTokens − headroomTokens  (default 65 536)
// 'reserves X completion tokens and 65 536 headroom tokens of its W-token
//  window, leaving no pressure budget' → TargetPressureConfigError
```
pi-ai: «Configuring [maxTokens] also makes it this model's per-request default» —
therefore maxTokens in config becomes reservedCompletionTokens per request.

**Registry Rule:** `maxTokensToSet = min(max_completion_tokens, 65 536, window − 65 536 − 5%)`.
If history budget ≤ 0 — `maxTokensToSet` is not written at all (models with window < 131 072
receive only contextWindow; response reserve remains to the route).
verify-run after fix: **0 issues** (before fix: 30 models with zero budget —
gemma-3-4b, phi-4, mythomax-l2-13b (window 4 096), ministral and others; verify blocked them).

## Registry

| Provider | Records | Verifiability | Note |
|---|---:|---|---|
| groq | 4 | api-verified | windows from Groq API headers/data |
| omnirouter | 225 | api-confirmed | router catalog; windows declared by router, not upstream provider |

## Top Context Windows (First 15)

| Route | Window | maxCompletion → maxTokensToSet |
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

## Smallest Windows (First Ten)

| Route | Window | maxTokensToSet |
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

## Models without tools: 18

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

## Honesty Constraints /think

- OmniRouter catalog confirms **router** specifications; upstream provider may accept less than claimed in a specific request mode.
- DSH has no mechanism to "prevent switching to an unverified route" — conservative default + standard overflow-recovery catches the exceedance (1 retry).
- Cloudflare `@cf/*` (12 config models) are missing from the registry: Cloudflare documentation source is not connected (SOURCES.cloudflare: not-sourced).
- Toolset expansion after filtering = editing allow-list + new session (constraints overlap; disposer in the plugin preset).
- 128 tools limit — provider-side; `supports_tools` catalog does not mention it.

## How to Use

```
python tools/model-registry/model-registry.py fetch     # update registry
python tools/model-registry/model-registry.py verify    # quality check
python tools/model-registry/model-registry.py diff      # against cordis.patch.yml
python tools/model-registry/model-registry.py emit-yaml omnirouter
python tools/model-registry/model-registry.py report    # summary
```

`emit-yaml` is blocked if `verify` finds issues; fragment is applied only manually after review (configuration change reconciliation rule).
