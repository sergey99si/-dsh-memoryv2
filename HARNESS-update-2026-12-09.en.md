# DSH optimization — update of 2026-12-09

**Scope:** work performed on 2026-12-08 (second half of the day) through 2026-12-09, after the dossier was last pushed (`a4961d8`, 2026-12-08 10:59Z).
**Environment:** DeepSeek Harness `0.2.2-rc.5`, Windows, profile `desktop`.
**Reading order:** this file first (what changed and what is proven), then the per-experiment documents it links to.

---

## 1. Executive summary

Four independent areas were exercised; **none of them is enabled in the working profile**.

| Area | Result | Rollout |
|---|---|---|
| P1 — dynamic tool sets (host-level deny mask) | PASS on four isolated sessions, including the first request of a session and late tool registration | **NOT ENABLED** |
| B1 — delta instead of a repeated memory baseline | prototype PASS; live delta PASS; restart fallback PASS; compaction recovery PASS | **NOT AUTHORIZED** |
| C3 — model/route switching | switch PASS on two routes; provider error handled; small-window compaction failure branch **NOT TESTED** | n/a (no change proposed) |
| P0-B — compaction threshold vs measured floor | convergence at `thresholdRatio 0.45`, loop at `0.03`; requirements recorded | **NOT APPLIED** |
| Pruner (D1-A) | tested earlier; this update only re-verified that the configuration rollback is complete | rolled back |

The working profile stayed at `cordis.patch.yml` SHA-256 `93F20A38…DDA36` (`deepseek-account / deepseek-flash`, `reasoningEffort: low`). Every temporary bundle, preset, and policy used by these experiments was removed or is an inert artifact on disk.

---

## 2. P1 — dynamic tool sets

**Question:** can an agent's tool schema set be reduced at request time without touching the working profile, and does a denied tool become genuinely unavailable?

**Mechanism (measured, not proposed):** a host-level plugin (`p1-mask-host`) subscribes to `agent/created` and the global `tools/change`, and applies `agent.ctx.tools.restrict({ deny })`. The deny list is computed **only from `view(agent).restrictableNames`**, so names that are not registered yet are simply not denied instead of raising `unknown global tools`. The previous restriction is lifted before recomputation, a `syncing` flag prevents recursion through `tools/change`, and the result is verified against `view(agent).visible`.

**Why a preset-scoped mask failed first:** `tools.resolve()` runs inside `preStep` **before** `agent/pre-step`, so a mask placed in `pre-step` applies only to the *next* step. `agent/created` runs before the first `resolve`, which is why the host-level hook closes the first-request window.

**Results (first `request/header` of each isolated session):**

| Mode | Tools | MCP tools | Schema chars | Log evidence |
|---|---|---|---|---|
| `p1-core` | **55** | **0** | 50,124 | `resync-applied hidden=76 stillVisible=0` |
| `p1-video` | **114** | **59** | 94,504 | `hidden=17 stillVisible=0` |
| `p1-capcut` | **72** | **17** | 58,879 | `hidden=59 stillVisible=0` |
| `p1-both` (control) | **131** | **76** | 103,259 | `install-skip` (mode denies nothing) |

Sum check: 50,124 + 44,802 (video) + 8,333 (CapCut) = 103,259.

**Denied tool is really unavailable:** in the `p1-core` session the model attempted `mcp__video-editor__create_video`; the harness answered `ToolNotFoundError / UNKNOWN_TOOL`.

**Defect found and fixed during the experiment (v1 → v2):** in v1 the restriction was lifted *before* the "unchanged" early return, so a `tools/change` emitted by a *neighbouring* agent left every other agent unmasked. Reproductions: session B `seq 112` → 131 tools after session C opened; session A `seq 1103/1133` → 131 after a subagent spawned. v2 computes `hidden`/`leaked` before any lifting, lifts only in the re-apply branch, requires `leaked === 0` for the early return, and treats an incomplete mask as `verify-failed` (never as success).

**Late registration (deterministic probe):** a test plugin registered one global tool with an `mcp__` prefix five seconds **after** the agent existed. The mask reacted with `resync-applied hidden=77 leakedBefore=1 stillVisible=0`; the session header stayed at 55 tools and the `standard` session saw 132 (proving the probe tool really registered).

**Status:** PROVEN, NOT ENABLED. `standard` sessions keep all 76 MCP tools; no permanent mask is applied anywhere.

---

## 3. B1 — delta instead of a repeated memory baseline

**Observation:** `dsh-memory` re-sends the full project baseline when the payload identity changes. The identity is a hash of `{projectId, git, stateRev, documentHashes}` (`lib/inject.js:97-102`), while `surfaceHasBaseline(agent, identity)` matches the *exact* identity. Consequently every `state_update` or document-index rebuild sends a fresh ~4.3 KB baseline even when the previous baseline is still visible to the model.

**Measured on a real session (34 requests):** 12 baselines, of which 2 were necessary (their predecessor was shadowed by a compaction) and **9 were sent while the previous baseline was still on the surface** — 39,205 chars ≈ 9,801 tokens. Content change between consecutive baselines was 0–171 chars (0–7.8 % of the text); one pair (`944 → 1557`) was byte-identical because only `documentHashes` changed.

**Prototype:** an ordered `keep/del/add` line stream; replaying it against the previous text reproduces the current text exactly. On the 11 historical transitions: **11/11 exact**, 47,927 chars of full baselines reduced to 1,705 chars of deltas (**−96.4 %**), 43 assertions with zero failures.

**Live stand (copy of the plugin, then rolled back):** `baseline` 4,362 chars after a restart (empty in-process cache → fallback), then **`delta` 316 chars (7.2 %, −1,011 tokens)** for the next state change, then `baseline` 4,362 again after a second restart (fallback). After `/compact`: `baseline` 4,362 with the **same content hash** as before compaction, `deltaCount = 0`, and the text was **byte-identical** to the pre-compaction baseline — task state fully preserved.

**Design constraints recorded:** the delta lives in a single module (no duplicate implementations), and the mask/switch decision must verify that the **exact** baseline text is on the surface (`baselineTextHash` in the message source), not merely that *some* baseline is visible.

**Status:** experiment PASS; production rollout **NOT AUTHORIZED**; the estimate of “≈9,400 tokens per session” remains an estimate, not a measured production result.

---

## 4. C3 — switching model/route inside a session

**Static findings (installed build):**

- the route of the last request is the durable `request/header` (`config.provider/model`), and compaction reads exactly that header (`routedTarget`);
- when the proposed route differs, `compaction-basic` compacts the history against the **new** model's threshold before the request is sent; if that fails it throws `LlmError` with code **`MODEL_SWITCH_COMPACTION_FAILED`** and keeps the previous request model;
- the target window comes from the adapter (`llm.resolveModelInfo(...).context.contextWindow`), not from the compaction config; a missing window is reported as `no context capacity for <provider>/<model>`;
- a switch notice is appended to the session as a user message: `[model changed: assistant turns above this point were generated by <from>; the session continues with <to>]`;
- for `deepseek-account`, `models` cannot be configured in the profile (the account `/models` listing supplies the catalog); per-model overrides go through `modelOverrides.<id>`.

**Live results (copy C, then copy A):**

| Switch | Evidence | Outcome |
|---|---|---|
| `deepseek-account/deepseek-flash → deepseek-account/deepseek-v4-pro` | `model/selection` seq 445, notice 452, header 453 (`tools=72`) | PASS, no errors; first request `in=116,980` (prefix cache lost) |
| `→ omnirouter/anthropic/claude-haiku-5.5` | selection 494, notice 501, header 502 (`tools=72`) | first attempt HTTP **402 insufficient Omni Credits**, retry `turn/end completed` (seq 546) |
| copy A: `→ omnirouter/deepseek/deepseek-v4-flash` (262,144 window) | selection 1564, notice 1570, header 1571 (`tools=55`) | PASS: 15 answers, 0 errors, 0 compactions (history ≈42k tokens below the ≈180k threshold) |

**Not tested:** `MODEL_SWITCH_COMPACTION_FAILED`. The copy used for tests has ≈29–42k tokens of surface, far below every available window's threshold, so a natural compaction cannot be provoked. Two ways forward are recorded: a heavy-history copy, or a temporary `modelPolicies` entry with an invalid pressure budget (which tests the *configuration* failure path, not a real summarizer inability — these are different causes).

**Side effect worth keeping:** the GUI writes `agent-default-model` into `cordis.patch.yml` on every model switch (twice observed), once normalizing the block without `reasoningEffort: low`. After every switch the profile must be compared with the reference SHA and restored.

---

## 5. P0-B — compaction threshold vs measured floor

**Question:** where must the pressure threshold be placed so that compaction converges in one cycle instead of looping?

| Threshold | Outcome |
|---|---|
| `thresholdRatio 0.03` | loop: 17 `compaction/start`, 14 `compaction/summary`, 49 prunes, **494,209** summarization tokens; the built-in “summary is not smaller than the shadowed content” guard fired twice and did not stop the loop |
| `thresholdRatio 0.45` | one cycle: surface 2,501,365 → 1,281,813 chars (625,341 → 320,453 estimated tokens), summary 426,753 tokens, 0 errors, 177 user messages intact; after restart the same 3/3/3 compactions, 0 prunes, actual usage `in=710 + cache_read=81,024` |

**Conclusion:** the floor after compaction (checkpoint + retained tail ≈320k estimated tokens) is a hard constraint; a threshold below the floor loops, a threshold above it converges. Two requirements for adoption were recorded: (1) validate the threshold against the measured floor, not only against the context window; (2) implement a global "no progress after N cycles → stop" guard, which needs its own plan and test.

---

## 6. Pruner (D1-A) — status re-verified

Read-only inventory confirms the configuration rollback is complete: bundle `@local/dsh-d1-pruner-test` exists on disk but is **not** in `dependencies`, **not** in `bundles`, has no junction, and no `d1-base` preset is referenced by the profile patch. The earlier result stands: preset-scoped pruner config `5000/3500/1000` (Host `8192/4096/1024`), 4 replacements, `charsRemoved 27,464`, code-point boundary proven, restoration proven, **automatic compaction invocation not proven**.

`@local/dsh-d2-compaction-test` is still installed (adds the inert `d2-base` preset) — a separate artifact, unrelated to the pruner.

---

## 7. Status boundaries (as of 2026-12-09)

| Item | Status | Notes |
|---|---|---|
| Working profile | `93F20A38…DDA36` | `deepseek-account/deepseek-flash`, `reasoningEffort: low` |
| P1 dynamic sets | PROVEN, NOT ENABLED | test bundle `dsh-p1-sets` installed, mask applies only to `p1-*` presets |
| B1 delta | PASS (experiment) | production rollout NOT AUTHORIZED |
| C3 switching | PASS for switch/continuity without compaction | `MODEL_SWITCH_COMPACTION_FAILED` NOT TESTED |
| P0-B | convergence data collected | not applied to the profile |
| D1-A pruner | tested, rolled back | automatic invocation not proven |
| D2 | passed earlier | test bundle still installed |
| D4 (automatic dispatcher) | not implemented | — |

## 8. Documents in this update

- `P1-result-core.en.md` — the four-mode matrix and acceptance criteria in detail
- `P1-audit-dsh-lazy-tools.en.md` — comparison with an existing on-demand tool loader
- `P1-first-request-lifecycle.en.md` — why a preset-scoped mask misses the first request
- `B1-delta-protocol.en.md` — delta mechanics, prototype, stand, compaction recovery
- `C3-switch-audit.en.md` — static audit plus both switch results
- `P0-B-threshold.en.md` — threshold experiment and requirements

No secrets are included. Paths and session identifiers are kept as evidence provenance, as in the rest of this dossier.
