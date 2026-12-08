# Groq as an LLM Provider: Why It Wasn't Connected — Full Chronology

Date of Analysis: 06.12.2026, 22:40 MSK. Sources: profile config, its backups, `.credentials.yaml`, registry `HKCU:\Environment`, session cache DSH (`session_projcache`), code `app.asar`, two previous reports (`Groq-диагноз.md` from 03.12, `Отчёты\H-Groq-проверка.md` from 29.11).

---

## Short Answer

There were **five different reasons**, and four of them looked like the same error "Invalid API Key":

| № | Reason | When | What was visible in UI |
|---|---|---|---|
| 1 | `groq` block in config was **incomplete** (no endpoint, protocol, models) | 01.12 | provider simply did not appear / did not work |
| 2 | **Geo-block Russia**: Groq returns `403` from Russian IP, DSH maps 401/403 to `AUTH` | until 03.12 | "Invalid API Key" |
| 3 | `.groq_key` file contained **revoked** key | 06.12 | `HTTP 401 invalid_api_key` (only for scripts) |
| 4 | **Free tier limits** (TPM 8000 / OTPM 1000) | after connection | `413` / `429` / `400` |
| 5 | **Model selection policy** for sub-agents | now | "provider groq is not allowed for this Session" |

The provider **is connected and working**: in this same session, the model switched to `groq/qwen/qwen3.8-27b` and responded. Remaining errors are rate limits and sub-agent policies, not connection.

---

## Stage 1. 01.12 — Provider Declared, But Not Constructable

`C:\Users\Andrey\.dsh\profiles\desktop\cordis.patch.yml` in backups:

```yaml
# cordis.patch.yml.bak-20261201-221350 (01.12 22:10), L51-52
      groq:
        apiKeyEnv: GROQ_API_KEY
# cordis.patch.yml.bak-20261201-222009 (01.12 22:17) — same content
```

Four mandatory fields were missing: `displayName`, `api`, `baseURL`, `models`.

From pi-ai documentation (inside `app.asar`):

> A custom provider … needs a **Provider ID**, an endpoint, a protocol, and at least one
> uniquely-identified model, **because nothing can default those**.

In other words, the `groq` route physically couldn't be built: no protocol, no address, no single model.
The entry, judging by its appearance, left the settings page: there the key was saved via `credentials.set`, and `<ROUTE>_API_KEY` was output automatically — but the rest of the profile was never filled.

**Stage Summary:** The provider was listed in the config, but DSH could not use it.

---

## Stage 2. 29.11–03.12 — valid key, but 403 due to geo-block

Report `Reports\H-Groq-check.md` (29.11):

> It's not the key, but geo-blocking: direct requests to `api.groq.com` return `403 Forbidden` on any query. Through a proxy — `200 OK`, the model list is received. So the key is fine, only `HTTPS_PROXY` + `NODE_USE_ENV_PROXY=1` are needed.

Report `Groq-diagnosis.md` (03.12 05:46) — direct measurements on this PC:

| Request method | Result `/models` |
|---|---|
| Direct, node-fetch (as in harness) | **403** `{"error":{"message":"Forbidden"}}` |
| Direct, curl.exe | **403** |
| curl `-x 127.0.0.1:12334` (proxy) | **200**, model `qwen/qwen3.8-27b` is available |
| node-fetch + `NODE_USE_ENV_PROXY=1` + `HTTPS_PROXY=…12334` | **200** |

External IP `46.188.123.72`, Moscow, RU. Groq does not serve the Russian Federation.

**Key detail:** DSH converts `401`/`403` responses into code `AUTH`, and UI shows it as
**"Invalid API key"**. Therefore, changing the key and restarting did not help — the issue was not with the key.

---

## Stage 3. 03.12 — fix: add profile + route traffic through proxy

Backup `cordis.patch.yml.bak-20261204-121048` (03.12 20:10) already contains the full block — the same as now:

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

Environment variables in User-scope (verified now, `HKCU:\Environment`):

| Variable | Value |
|---|---|
| `GROQ_API_KEY` | `gsk_Mfbix0…` (56 chars.) |
| `NODE_USE_ENV_PROXY` | `1` |
| `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY` | `http://127.0.0.1:12334` |
| `NO_PROXY` | `localhost,127.0.0.1,::1` |

The key is also located in `C:\Users\Andrey\.dsh\.credentials.yaml` → `refs.GROQ_API_KEY` (56 characters, `gsk_Mf…`).
Exactly this ref resolves `apiKeyEnv: GROQ_API_KEY`.

**Proxy is currently active:** port `12334` is listening for `HiddifyCoreEngine`, PID 30752.

**Result:** provider connected. Proof — current session: in it the model switched to `groq/qwen/qwen3.8-27b` and generated responses (steps 715–716 were made by this model).

---

## Stage 4. After connection — free tier limits (not connection)

| Error | Text | What it means |
|---|---|---|
| `413` | `Request too large … tokens per minute (TPM): Limit 8000, Requested 8786` | `gpt-oss-20b`, free tier: 8000 tokens/minute |
| `429` | `… on output tokens per minute (OTPM): Limit 1000, Requested 1173` | `qwen3.8-27b`: 1000 output tokens/minute |
| `400` | `failed to …` | quota/incompatibility of free small model |

These errors **come from Groq after authorization**: key accepted, model selected, but request is too large. Running SUNO-story (72 KB) exactly stopped on this on 06.12:
5 parts of 18 KB → `429`, and on long responses proxy breaks the connection
(`SSL: UNEXPECTED_EOF_WHILE_READING`).

---

## Stage 5. 06.12 — `.groq_key` with revoked key (this is about scripts, not provider)

| Location | Key | Status |
|---|---|---|
| `.dsh\.credentials.yaml` → `refs.GROQ_API_KEY` | `gsk_Mfbi…` | ✅ 200, 11 models |
| Registry `HKCU:\Environment` → `GROQ_API_KEY` | `gsk_Mfbi…` | ✅ same |
| `<workspace>\.groq_key` (reads `groq-ask.py`) | `gsk_rCoR…` | ❌ **401** — revoked key |
| `.groq_key.bak-20261204-230527` | `gsk_rCoR…` | ❌ byte-by-byte same dead key |

DSH-provider reads credentials/registry, so it was not affected. Only scripts that read `.groq_key` were affected. Fixed on 06.12: live key written to `.groq_key`, dead key saved as
`.groq_key.revoked-20261206`.

---

## Stage 6. Subagent limit (also not about connection)

```
list_subagent_models(provider="groq")
→ Error: LLM provider "groq" is not allowed for this Session
```

Logic from `app.asar`:

```js
if (firstRoute === void 0) throw new Error(`LLM provider "${request.provider}" is not allowed for this Session`);
// and nearby:
throw new Error(`child LLM route "${provider}/${model}" is not allowed for this Session`
  + (policy === void 0 ? "; without a recorded model-selection policy, explicit selection is limited to the parent route" : ""));
```

Session state (`session_projcache`):

| Field | Value |
|---|---|
| `subagentModelSelectionPolicy` | **null** → subagent selection is limited to the parent route |
| `modelSelection.lastUsed` | `deepseek-account` / `deepseek-flash` ← parent route |
| `tool-subagent.agentOptions` | `cloudflare` / `@cf/mistralai/mistral-small-3.1-24b-instruct` |

This means: subagents are only allowed the parent route. This is normal DSH behavior when the policy is empty,
not a Groq defect. The provider is nevertheless accessible to the root agent (confirmed by model switching).

---

## Final table: what looked the same but was different

| Symptom | Real Cause | Treatment |
|---|---|---|
| Provider is not working, no models available | incomplete block in `cordis.patch.yml` | add `api` + `baseURL` + `models` (done 03.12) |
| "API key is invalid" | geo-403 Russia, mapped in `AUTH` | `NODE_USE_ENV_PROXY=1` + `HTTPS_PROXY=…12334` (done 03.12) |
| `401 invalid_api_key` in scripts | revoked key in `.groq_key` | replace key from credentials (done 06.12) |
| `413` / `429` / `400` | free-tier limits of Groq | split requests, `--max-tokens` ≤ 1000, pauses |
| "provider not allowed for this Session" | empty subagent model-selection policy | set policy, or do not select Groq subagents |

## What's left to do (optional)

1. **Agent Policy.** If you need agents to go through Groq — set `subagentModelSelectionPolicy` in session/profile settings (profile editing — only with consent).
2. **Skill `groq`.** Folder `C:\Users\Andrey\.dsh\skills\groq\SKILL.md` is valid by frontmatter, but the skill is not present in the DSH directory: it's not visible in the current session directory. The script works directly: `tools\apps\groq-ask.py`.
3. **Long texts.** For 72 KB and above — OmniRouter (key is alive, no TPM limits) or splitting into parts ≤ 6 KB with pauses 20–60 s, otherwise `429`.
