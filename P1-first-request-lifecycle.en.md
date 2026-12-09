# P1 — first-request lifecycle (why a preset-scoped mask misses it)

**Date:** 2026-12-08 · **Environment:** DSH `0.2.2-rc.5` (installed build, `app.asar`)
**Method:** static reading of the installed code plus journal measurements. Nothing was changed.

---

## 1. The order inside one step

From `@deepseek-ai/dsh-agent-loop/lib/index.js`, `preStep()`:

| Line | What happens |
|---|---|
| 683 | `inbox.claim(...)` — the user messages are taken into the step |
| 684 | model selection (`model.current()`) |
| **686** | **`tools.resolve({ agent, modelSelection, signal })` — the tool set is fixed here** |
| **692** | `systemPrompt.assemble({ ..., toolSet })` — the prompt is built with that set |
| **698** | `dispatch.waterfall("agent/pre-step", ...)` — the interceptor chain runs |
| 855 | `prepareRequest(...)` |
| **1007** | `dispatch.waterfall("agent/request", ...)` |
| **881** | `buildRequest(config, preparedCall, assembly.tools, ...)` — the header is built from **`assembly.tools`** |
| 1043–1057 | `session.append("request/header", ...)` |

Consequence: a mask applied in `pre-step` or `agent/request` cannot affect the **current** request — the tool set was already resolved at line 686. It affects the next step, because `resolve` runs again per step.

This matches the measurements exactly:

| Header | Time (UTC) | Tools | What the same step's pre-step saw |
|---|---|---|---|
| seq 897 | 17:29:47 | 131 | `agent visible=139`, no mask yet |
| seq 907 | 17:29:53 | 55 / 0 MCP | `agent visible=63`, mask present |
| seq 948 | 17:31:30 | 131 | first step after opening the session |
| seq 958 | 17:31:39 | 55 / 0 MCP | second step |

A second detail: the header is appended **only when it changes** (`headerEquals`, line 1049) or when a request series starts (line 1054). A stable mask therefore produces no new `request/header` events — that is normal, not a missing record.

## 2. What `restrict()` can and cannot filter

`tools-lib.js:447-467`:

- `restrict()` filters **inherited global** tools; the agent's own scope registrations stay visible;
- names are validated against `this.view(scope).restrictableNames` **at call time** — unknown names throw `names unknown global tools`;
- the exception message includes the known global names, which is what the older self-healing plugin used to fall back.

The measurement that settled the scope question:

| View | known | visible | of our 76 names visible |
|---|---|---|---|
| global (`view(undefined)`) | 104 | 104 | 76 — MCP tools are global and restrictable |
| **agent** (`view(payload.agent)`) | 139 | 63 | **0** — the mask is in force |
| plugin `ctx` | 104 | 104 | 76 — **not** the agent's view |

That is why the earlier verification looked like a false positive: `view(ctx)` inside a preset plugin is not the agent's view. Verification must use `view(agent)`.

## 3. Rejected hook: `turn/start`

`session.append("turn/start")` runs before `preStep` (`agent-loop:744` vs `:755`), and `session/event` listeners are invoked **synchronously in the same tick** (`dsh-session/lib/index.js:1661-1673`), but a returned promise is **not awaited** (`Promise.resolve(returned).catch(...)`, `:1278-1281`). Therefore:

- a synchronous `restrict()` inside a `turn/start` listener does land before the first `resolve`;
- an asynchronous handler (with an `await`) resumes later and the loop does not wait;
- a synchronous throw inside a `session/event` listener is caught and logged (`:1285-1287`) and does not fail the turn — so `turn/start` cannot be used as a fail-closed gate.

The host-level `agent/created` + global `tools/change` design avoids both problems: it runs before the first step, and it is not a session-event listener.

## 4. Conclusion

- `agent/pre-step` is the right hook for **messages**, not for **tools** of the current step.
- `agent/created` (or any hook before the first `resolve`) is the right place for a tool mask.
- Verification must read `view(agent)`, not the plugin's own context.
- A mask that cannot be applied must never be reported as applied; in this implementation the plugin logs `not-ready`/`verify-failed` and retries on the next `tools/change`, and the measured outcome for the four modes was a correct first header in every case.
