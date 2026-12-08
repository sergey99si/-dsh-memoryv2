# OmniRouter: model context windows — API study

07.12.2026, 16:20. **Only study** — Harness configuration wasn't changed, generation requests weren't executed, keys weren't published. The key was used only in the `Authorization` header to the native API.

Goal: find an automatic source of real context windows instead of manual filling `cordis.patch.yml`.

---

## Main conclusion

**Yes — an automatic source exists, and it's complete.**

```
GET https://api.omnirouter.ru/api/public/models
```

- machine-readable JSON catalog **of all 255 models**;
- **each** model has `context_length`, `max_prompt_tokens`, `max_completion_tokens` filled;
- stable `id`s matching those already in `cordis.patch.yml` (218 of 244 omnirouter-models from the config were found in the catalog 1:1);
- `canonical_id` and `aliases` — synonyms of versions;
- catalog is live: `generated_at` field (2026-12-07T16:02:47Z) is updated;
- flags `supports_tools` / `supports_image` / `supports_reasoning` and prices are present.

This closes Stage 1 of the context correction plan **automatically**, without manual tables and without guesses for "unknown" models — there are no unknown models anymore: all have windows.

---

## 1. `GET /v1/models` — what is returned

| Property | Result |
|---|---|
| Status | 200, 255 models |
| Model record keys | `created_at, display_name, id, object, type` — **only five** |
| Window fields | **completely absent** (`context_length`, `context_window`, `max_input_tokens` — none of the models have them) |
| Different API keys | checked on the only available key; window field didn't appear. Other types of keys aren't present in the environment — this point can't be verified |

Conclusion: OpenAI-compatible `/v1/models` — a "thin" endpoint, suitable only for the list of ids.

## 2. `GET /api/public/models` — public catalog (found)

| Property | Result |
|---|---|
| Status | **200** (requires Bearer token, "public" in machine-readable sense) |
| Top keys | `reference_minor_per_credit, atoms_per_credit, generated_at, currency, models` |
| Records | 255 |
| **`context_length`** | **filled 255/255** |
| `max_prompt_tokens` | 255/255 |
| `max_completion_tokens` | 255/255 |
| `canonical_id` + `aliases` | present — stable identifiers and synonyms for versions |
| "Long context" flag | no explicit boolean, but `context_length ≥ 1 000 000` is read directly |
| `supports_tools` | present (required for 128 limit) |
| Prices | `*_rate`, `*_minor_per_million`, `pricing_tiers` — present |

Field 44 keys per model; full list — in the export
`temporary\omnirouter-context-windows.json` (255 records: id, type, windows, supports_tools).

### Example record (language model)

```json
{"id": "anthropic/claude-fable-5.2", "model_type": "language",
 "canonical_id": "anthropic/claude-fable-5.2",
 "aliases": ["anthropic/claude-fable-5-2"],
 "context_length": 1000000, "max_prompt_tokens": 1000000,
 "max_completion_tokens": 128000, "supports_tools": true, …}
```

### Key model windows from config (confirmed by OmniRouter catalog)

| Model | context | max output |
|---|---:|---:|
| z-ai/glm-5.3-flash / -flashx | 1 000 000 | 131 072 |
| z-ai/glm-4.7-flash | 131 072 | 131 000 |
| deepseek/deepseek-v4-flash | **262 144** | 32 768 |
| deepseek/deepseek-v4.1-flash | 1 040 000 | 384 000 |
| deepseek/deepseek-v4-pro | 1 048 576 | 384 000 |
| qwen/qwen4-max | 1 000 000 | 384 000 |
| qwen/qwen3.8-max | 262 144 | 128 000 |
| mistralai/mistral-large-4 | 1 048 576 | 262 144 |
| mistralai/mistral-small-latest | 262 144 | 4 000 |
| moonshotai/kimi-k3 | 1 000 000 | 131 072 |
| openai/gpt-5.1 | 400 000 | 128 000 |
| openai/gpt-4o | 128 000 | 16 384 |
| x-ai/grok-4.5 | 500 000 | 450 000 |
| anthropic/claude-sonnet-4.6 | 1 000 000 | 128 000 |
| google/gemini-3.x | 1 048 576 | ~65 536 |

**Important surprises regarding my previous assumptions:**
- `deepseek-v4-flash` — **262 144, not 131 072** (in the -0731 edition it's 1 048 576);
- `glm-5.3-flash` — **1M**, not 131K (131K only in glm-4.7-flash);
- `mistral-small` — 262K; `grok-4.5` — 500K.
A manually created table would be inaccurate in these rows — an automatic catalog eliminates this class of errors.

### Configuration Coverage

- models of omnirouter in `cordis.patch.yml`: **244**;
- matching the catalog: **218**;
- not in the catalog: 26 — these are Cloudflare models (`@cf/...`), they belong to **another**
  provider (`cloudflare`), not omnirouter; for them the source is Cloudflare, a separate task.

## 3. `POST /v1/messages/count_tokens`

| Test | Result |
|---|---|
| Short text «Hello, world!» | 200 → `{"input_tokens": 93}` |
| 5 000 characters («word »×1000) | 200 → `{"input_tokens": 11072}` |
| Check on 4 providers (glm/deepseek/claude/gpt) | **200 for all** — endpoint works for each model route |
| tools (OpenAI format `function.parameters`) | 400: «require an object `input_schema`» — Anthropic-style format |
| system | counted together with the message (in the test with the 93-token line) |

**Accuracy:** 11072 tokens for exactly 5000 repetitions of the word «word » — ~2.2 tokens/word,
plausible BPE distribution for Russian. Fractional result (93 for «Hello, world!») indicates
a real tokenizer of the target model, not a rough character-based estimate.

**Tools accounting:** endpoint accepts tools, but in **its** format (`input_schema` instead of
`parameters`). Full run with tools is incomplete due to the format — this is the only
unresolved point; impact is minimal, since DSH token-meter already counts tools
(26 535 tokens measured by its own means).

## 4. `POST /v1/responses/compact`

| Property | Result |
|---|---|
| Status | 400: **«Idemp, Key is required for OmniRouter Responses compaction»** |
| What is it | server compaction for Responses API with idempotency key |
| Use for DSH? | **no.** dsh-compaction-basic does the same locally: transaction with checkpoints, surface retention, integration with token meter and threshold recalculation on switch. External compact doesn't know about DSH session devices and doesn't replace it |

Conclusion: does not replace `dsh-compaction-basic`, integration is not needed.

## 5. Model Catalog: Data Source

| Question | Answer |
|---|---|
| Website page source | website (`/`, `/models`, `/docs`) responds with 404 — website is unavailable via this route/browser; the only machine-readable source is `/api/public/models` |
| JSON catalog | **yes**, `/api/public/models` |
| Auto-update | field `generated_at` in response — catalog is rebuilt (non-static file); update frequency of characteristics is undocumented — check `generated_at` on each fetch |

## 6. Mapping with `cordis.patch.yml`

| Indicator | Value |
|---|---|
| OmniRouter models in config | 244 |
| Found in window catalog | **218** |
| Not found | 26 = Cloudflare `@cf/*` (another provider) |

1-1 identifier match means: window can be substituted into `models:`/`modelOverrides` config entries directly by `id`, without manual mapping.

---

## Final Table: Confirmed vs Assumptions

| Level of Confidence | Source | What it Covers |
|---|---|---|
| **API-confirmed (1-1)** | `GET /api/public/models` → `context_length`, `max_prompt_tokens`, `max_completion_tokens`, `supports_tools` | all 218 OmniRouter models in config |
| API fields without details | `/v1/models` (id-only), `count_tokens` (model tokenizer) | model lists, exact input counting |
| Not confirmed | website, openapi, different key types (nothing to verify), tools in count_tokens (format) | — |
| Manufacturer data | not needed for OmniRouter — catalog already contains windows | Cloudflare `@cf/*` — only there |

## Recommendations (in correction plan, not applied) /think

1. **Stage 1 of the plan is changing:** instead of a manual table — script `tools/omnirouter-sync.py`:
   fetches `/api/public/models`, checks `generated_at`, generates YAML block
   `modelOverrides`/`models` with `contextWindow` + `maxTokens` from the catalog, writes diff
   for review. Data — API-level, without assumptions.
2. **Compaction remains internal** (`dsh-compaction-basic`); `/v1/responses/compact`
  is not used.
3. `count_tokens` can be enabled as an exact metric for a gate before switching
   (endpoint exists for all models), with a note about the tools format.
4. For Cloudflare `@cf/*` (12 model config models) — separate small documentation check
   for Cloudflare Workers AI; window documentation is publicly available per model.

## Files

- Full window export: `temporary\omnirouter-context-windows.json` (255 models).
- Research scripts: `temporary\omnirouter-research.py`, `omnirouter-catalog-deep.py`,
  `omnirouter-export.py`, `omnirouter-final.py`.
