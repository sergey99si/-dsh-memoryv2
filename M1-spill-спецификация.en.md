# M1 — specification: spill-policy 12 500 → 2 500

**Date:** 08.12.2026  
**Status:** only project. Profile, files, and settings remain unchanged.  
**Boundaries:** tools are untouched — 135 / 26 535 tokens remain; MCP and `restrict` are not affected.

---

## 1. What is changing

One line in the profile:

```yaml
- id: spill-policy
  config:
    maxInlineTokens: 2500
```

## 2. Why it is safe to address

| Fact | Source |
|---|---|
| id `spill-policy` occurs once in the build (only `dsh-base`) | scan asar: 1 occurrence |
| it has a single field `maxInlineTokens: 12500` in its base — overriding does not lose anything | `dsh-base/cordis.patch.yml:424-427` |
| patch layer replaces fields superficially by id | verified in T14/T15 |
| `maxInlineTokens` = token estimation for **retained** text; full result is written to spill file, model receives head/tail + path | `dsh-spill-policy/README.md:12,43,49,57` |
| on save error, the original remains visible | same, `:12` |
| `read` by path restores full text | mechanism verified 07.12 on 42 KB JSON |

Policy is calculated in **tokens**, not characters: 2 500 tokens ≈ ~10 thousand characters.

## 3. Expected effect (on current history)

| Result | Was characters | Becomes (head+tail+notification) |
|---|---|---|
| seq ~16 083 | 16 083 | ≈ 10 000 → saving ≈ 6 000 |
| seq ~15 787 | 15 787 | ≈ 10 000 → saving ≈ 5 800 |

On a new session, the effect will depend on real results; the goal of measurement is to confirm triggering and size.

## 4. Implementation plan (by gates)

| # | Action |
|---|---|
| 0 | Backup `cordis.patch.yml`, `package.json`, `pnpm-lock.yaml` → `temporary\m1-backup-<ts>`; fix SHA-256 |
| 1 | Add to profile one patch `- id: spill-policy / config: {maxInlineTokens: 2500}` |
| 2 | Verify: `tools` = 135 / 26 535, other bundles/settings remain unchanged |
| 3 | Separate resolution: new session; get result > 12 thousand characters |
| 4 | Measurements: active `tool/result`-content (should be head/tail + notification), path in `%TEMP%\dsh-spill-*`, `surfaceTokens` before/after |
| 5 | Rollback: restore `maxInlineTokens: 12500` (or remove override), verify SHA |

## 5. Success criteria /think

| Check | Expectation |
|---|---|
| `toolsTokens` / number of tools | **unchanged** (135 / 26 535) |
| large result | replaced with head+tail+notification, size ≤ ~2 500 tokens by estimation |
| original | exists in spill-catalogue, `read` reads it |
| short results | unaffected |
| errors | none; if write fails, original remains |

## 6. Stop Conditions

1. The number of tools or `toolsTokens` has changed.
2. Large result not replaced (threshold not applied).
3. File not created, but result is truncated (invalid — should be "original visible").
4. Errors loading/activating patch.
5. Other profile settings affected.

## 7. Open Question Before Application

Where to write spill files: the default backend `spill-local` uses `%TEMP%\dsh-spill-*`. If a permanent directory (e.g., `workspace\logs\spill`) is needed, this is a separate patch `spill-local` — **not included** in M1 and requires a separate solution.
