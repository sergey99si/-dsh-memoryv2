# Groq: The key works, but web search is missing

29.11.2026. Verified the key `gsk_…MeC0` from `.groq_key` — it's **the same** and **working**.

## Why was there a 403 before

The issue isn't the key, but geo-blockering: directly querying `api.groq.com` returns `403 Forbidden` for any request. Through a proxy — `200 OK`, the model list arrives. So the key is fine, only `HTTPS_PROXY` + `NODE_USE_ENV_PROXY=1` is needed.

## But there are no models with web search in this account

List of all available models (11 items):

```
whisper-large-v3, whisper-large-v3-turbo          — speech recognition
openai/gpt-oss-120b, openai/gpt-oss-safeguard-20b — text-based
openai/gpt-oss-20b, qwen/qwen3.8-27b, allam-2-7b  — text-based
meta-llama/llama-prompt-guard-2-*                 — filters
canopylabs/orpheus-*                              — speech synthesis
```

**`groq/compound` and `compound-mini` are unavailable** (404) — these are the ones that support built-in web search. They are not available in this account.

## Tried using what's available — and got hallucinations

Ran `openai/gpt-oss-12,0b` on 143 font families to determine licenses by memory. Result: 78 "unknown", 26 OFL, 13 "free", 12 "proprietary", 5 PD, 5 Apache, 4 "personal only".

But where I already checked via web, **the model is wrong**:

| Font | Groq said | What the web says |
|---|---|---|
| **D-DIN** | proprietary, "derivative of DIN, commercial license" | **OFL + CC-BY-SA** ([d-din-fonts](https://yum.oracle.com/repowatch/oraclelinux8.x86_64/ol8_developer_EPEL/1453cf14b15a16bcb11f3efb9b66fb70f4c93157551099ab4de5bcce57290ebb?display=filelist)) |
| **Keetano Gaijin** | free for commercial use | **personal only** ([whatfontis](https://www.whatfontis.com/FF_Keetano-Gaijin.font)) |
| **Yiggivoo Unicode** | "claimed free for commercial use" | **Free for personal use / CC-BY** |

In other words, without web search Groq produces plausible but incorrect text. This isn't acceptable for legal decisions.

## What was actually done

From what was verified via web, corrected:
- **Keetano Gaijin** and **Keetano Katakana** → new category `Cyrillic\Personal Use`
- previously: Georgia → `Proprietary`, Yiggivoo → `possibly (clarify)`, Bamum → `Proprietary` /think

## What is really needed for «Groq to search the web»

1. **Account with access to `groq/compound`** — then the model searches and returns links on its own.  
   Currently, this model isn't available in this account, and the key won't help — this is a tariff limitation.  
2. Or **any search API** (Tavily, Brave, Serper) — I'll connect it to `gpt-oss-120b`,  
   and the scheme will become: search → model reads snippets → structured response.  
3. Or **built-in web search, which I already have** — works without keys. I use it for verification.

## What I propose next

I have ~120 font families left in `Free`, including:  
- **~40 clearly free** (Google Fonts under OFL: Open Sans, PT Sans/Serif, Rubik, Roboto,  
  Raleway, Merriweather, Cormorant, Jura, Amaranth, Arsenal, Bad Script, Kurale, Patua One,  
  Seymour One) — no need to check;  
- **~80 questionable** (AEZ halloween, Baveuse, BatMan, Budmo, BlackChancery, FuzzySock, Xenowort,  
  Futura Eugenia, RUSNeverwinter…) — these are the ones to run through web search.

You'll say — I'll process these 80 in batches of 8 through web search (≈10 calls) and break them down by facts,  
not by guesses.
