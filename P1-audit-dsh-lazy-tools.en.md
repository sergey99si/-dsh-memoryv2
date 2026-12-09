# P1 — audit of an existing on-demand tool loader (`dsh-lazy-tools`)

**Date:** 2026-12-08 · **Method:** read-only review of `lib/index.js` (v0.2.1) of `Leafseaquiet/dsh-lazy-tools`, compared with the installed DSH `0.2.2-rc.5` and with two local implementations (a preset-scoped self-healing restrict plugin and the P1 host mask). Nothing was installed or changed.

---

## 1. Four questions

| Question | `dsh-lazy-tools` | preset-scoped plugin (`groq-analyst`) | our P1 host mask |
|---|---|---|---|
| How does it subscribe to `tools/change`? | **host plugin**: `ctx.on('tools/change', () => for (state of states.values()) resync(state))`; the plugin itself is a Host row of the profile | no subscription | host-level plugin: global `tools/change` + `agent/created` |
| In which context does it call `restrict()`? | `state.agent.ctx.tools.restrict({ deny })` — explicitly the agent's context | `ctx.tools.restrict(...)`; `scopeOf(this.ctx)` resolves to the agent scope because the tools service lives there | `agent.ctx.tools.restrict({ deny })` |
| How does it separate global from agent-own tools? | catalog from `ctx.tools.view(agent).visible`; the deny list is built from **`view.restrictableNames`**, so agent-scope tools (including its own `tool_search`) never enter the mask | does not separate: static deny, validated against `known` | same rule: deny from `restrictableNames` only |
| How does it guarantee the first request is masked? | **it does not.** `resync` runs on `agent/created` and on every `tools/change`; if MCP tools are not registered yet they are simply absent from `restrictableNames`, so the mask catches them later. Errors inside `resync` are caught and logged (fail-open) | fail-open: an empty intersection logs a warning and applies no mask | fail-closed at `pre-step` in an early version; the final version applies at `agent/created` and re-syncs on `tools/change` |

**Conclusion on the first request:** the mature implementation does not close the window either — it lets the mask catch up on `tools/change`. Its headline figure (“130K → 15K characters”) describes the steady state, not the first request after a cold start.

## 2. Mechanisms worth reusing

1. **Global `tools/change` subscription** instead of a subscription inside the agent scope — this avoids any question about whether a global event reaches an agent-scoped listener.
2. **Deny built only from `restrictableNames`** — never name a tool that does not exist. `restrict()` then does not throw and the mask becomes naturally two-phase: what exists now, plus what appears later.
3. **Lift the old mask before recomputing.** `view()` returns the already-restricted set, so re-applying without lifting shrinks the set every time.
4. **A `syncing` flag** against the recursion caused by the restriction itself emitting `tools/change`.
5. The catalog comes from `view(agent).visible`, the hidden set from `restrictableNames` — this is exactly the rule that explains why preset-scoped tools are not affected.

## 3. What not to port

- HTTP routes under `/.dsh-lazy-tools/*` without an access check (noted by plugin catalogs: a web page in the browser can call them);
- the `tool_search` design and prefix grouping — not needed for P1;
- the `tools/pre-execute` guard (hides a tool, activates a group on a direct call) — a different mechanism.

## 4. Minimal portable mechanism for P1

```
apply(ctx):
  on 'agent/created' → install(agent): resync(agent)      // deny what exists now
  on 'tools/change'  → for each known agent: resync(agent)

resync(agent):
  if syncing: return
  syncing = true
  try:
    dispose the previous mask
    view = ctx.tools.view(agent)
    hidden = [...view.restrictableNames] minus the allowed names
    if hidden is not empty: disposer = agent.ctx.tools.restrict({ deny: hidden })
    verify: view(agent).visible contains none of the hidden names
  finally: syncing = false
```

The P1 implementation added one requirement the reference lacks: the result is verified through `view(agent)` and an incomplete mask is reported as `verify-failed`, never as success.

## 5. What this buys and what it does not

**Buys:** the mask is applied when the agent is created (if the registry is ready) and automatically catches MCP tools registered later; preset-owned tools are not touched; no exceptions.

**Does not buy:** a guarantee for the first request of an agent created in the first seconds after Harness starts, before MCP registration. A deterministic probe (one `mcp__`-prefixed tool registered five seconds after the agent existed) showed the mask catching it before the next request, so both observable edges are covered; only a registration that lands between `resolve` and header assembly remains theoretical.

## 6. Reference

- `https://github.com/Leafseaquiet/dsh-lazy-tools` — `lib/index.js` v0.2.1, README, `cordis.patch.yml`;
- installed build: `dsh-session/lib/types/surface.js`, `dsh-tools/lib/index.js`, `dsh-agent-loop/lib/index.js`.
