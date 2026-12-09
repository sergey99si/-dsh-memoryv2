# P1 — dynamic tool sets: results

**Date:** 2026-12-08 · **Status:** PROVEN, NOT ENABLED · **Working profile untouched.**

---

## 1. What was tested

Four isolated sessions (copies of a small real session) were opened with four test presets. Each preset differs only in which global `mcp__*` tools its agent must not see. The measurement is the **first `request/header`** of each session — what the model actually receives.

| Mode | Preset | Expected tools | Expected MCP | Expected schema chars |
|---|---|---|---|---|
| core | `p1-core` | ≈55 | 0 | 50,124 |
| core + video | `p1-video` | ≈114 | 59 | 94,504 |
| core + CapCut | `p1-capcut` | ≈72 | 17 | 58,879 |
| full (control) | `p1-both` | 131 | 76 | 103,259 |

## 2. Measured results

| Mode | Tools | MCP | Schema chars | Mask log (host plugin) |
|---|---|---|---|---|
| `p1-core` | **55** | **0** | **50,124** | `resync-applied hidden=76 leakedBefore=76 stillVisible=0 visibleTotal=63` |
| `p1-video` | **114** | **59** | **94,504** | `hidden=17 stillVisible=0 visibleTotal=122` |
| `p1-capcut` | **72** | **17** | **58,879** | `hidden=59 stillVisible=0 visibleTotal=80` |
| `p1-both` | **131** | **76** | **103,259** | `install-skip` (the mode denies nothing) |

Sum check: 50,124 + 44,802 (video) + 8,333 (CapCut) = 103,259 chars.

All four numbers are from the **first** header of the session, i.e. the mask is already in force for the first request.

## 3. The mask really removes the tools

`view(agent)` before the restriction shows 139 known tools (104 global + 35 preset-scoped); after the restriction it shows 63 visible tools and `denyVisible = 0` for the 76 target names. The `standard` working session in parallel keeps 131 tools with 76 MCP tools — untouched.

Call-level proof (P1 core session): the agent attempted `mcp__video-editor__create_video`; the harness answered `ToolNotFoundError / UNKNOWN_TOOL` (seq 1088 → 1089). The tool is not merely hidden from a list — it cannot be called.

## 4. Mechanism

Host-level plugin `p1-mask-host`:

- subscribes to `agent/created` and the **global** `tools/change`;
- applies `agent.ctx.tools.restrict({ deny })` — the only supported context (`restrict` must run on a scoped agent context);
- computes the deny list **only from `view(agent).restrictableNames`**: names that are not registered yet are simply absent from the list instead of raising `unknown global tools` (the installed build validates `allow` *and* `deny` against the live registry — `tools-lib.js:464-466`);
- lifts the previous restriction only inside the re-apply branch, keeps a fingerprint of the applied set, and uses a `syncing` flag against recursion through the `tools/change` that the restriction itself emits;
- verifies the result against `view(agent).visible` after each apply; an incomplete mask is `verify-failed`, never a success.

**Why not at preset build time:** `tools.resolve()` runs inside `preStep` *before* `agent/pre-step` (`dsh-agent-loop/lib/index.js:686` vs `:698`), so a mask applied in `pre-step` affects the next step, not the current request. `agent/created` runs before the first `resolve`, which is what closes the first-request window.

## 5. Defect found in v1 and fixed in v2

v1 lifted the restriction **before** the "unchanged" early return. A `tools/change` emitted by a *neighbouring* agent (opening another session, spawning a subagent) therefore left every other agent unmasked until its own set changed again.

Observed regressions:

| Session | Header | Time | Tools |
|---|---|---|---|
| B (`p1-video`) | seq 112 | 17:51:18Z | 131 (opening session C) |
| A (`p1-core`) | seq 1103 | 17:55:55Z | 131 (subagent spawn) |
| A (`p1-core`) | seq 1133 | 17:56:11Z | 131 |

v2 changes: compute `hidden`/`leaked` from the live registry **before** any lifting; lift only in the re-apply branch; require `fingerprint === applied && leaked === 0` for the early return; treat any remaining visible target name as `verify-failed`.

After v2, opening B/D/C and spawning subagents produced `resync-stable` for already-masked agents and no 131-tool header; the sessions made three turns each without a regression.

## 6. Late registration (deterministic probe)

A test plugin registered one global tool with an `mcp__` prefix **five seconds after** the agent existed:

| Observation | Value |
|---|---|
| probe log | `scheduled preset=p1-core` → `registered mcp__p1-probe` |
| mask reaction | `resync-applied hidden=77 leakedBefore=1 stillVisible=0` |
| session header | stayed **55** tools (the probe was denied, no 56-tool header) |
| `standard` session | **132** tools with `p1-probe: 1` — proving the tool really registered |

So a tool that appears after the agent is created is masked before the next request. The only unprovable case is a registration that happens *between* `resolve` and header assembly — a microsecond race that cannot be forced with the available hooks.

## 7. What this does not do

- it does not implement D4 (automatic dispatcher); the mode comes from the preset id;
- it does not switch modes inside a live session (the mode is fixed at agent creation);
- it does not change `standard`: no permanent mask, no profile change;
- it does not reduce the cost of history or tool results — only the tool-schema budget.

## 8. Artifacts

- test bundle `C:\Users\Andrey\dsh-plugins\dsh-p1-sets` (4 presets + `mask-host.js`), not required for production;
- four registered copy sessions (`d1a2b3c4…`, `d2b3c4d5…`, `d3c4d5e6…`, `d4d5e6f7…`);
- diagnostics log `временное\p1-mask-host.log`;
- full protocol and lifecycle analysis in the accompanying documents.

**Status:** PROVEN, NOT ENABLED. Enabling it for normal sessions would require a separate decision, a preset strategy for real work, and a test of the microsecond race window on the target build.
