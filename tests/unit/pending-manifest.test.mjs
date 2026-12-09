/**
 * Post-compaction manifest: T-series acceptance tests for plan v3.
 *
 * These run against the *real* listener code: `apply()` mounts the plugin on a
 * hand-built context, `agent/pre-step` is invoked exactly the way the loop invokes
 * it (waterfall with `next()`), and messages are committed to a surface the way the
 * harness commits them. Only `@deepseek-ai/dsh-llm` is substituted, because the
 * harness packages are not linked on this machine; everything the tests are about
 * (surface scanning, episode state, locking) is the shipped implementation.
 *
 * What is deliberately *not* covered here: a real `/compact`, a real `clear`, and a
 * plugin restart. Those need a live host and are listed in the plan as T10, T11 and
 * T21.
 */

import assert from 'node:assert/strict'
import { register } from 'node:module'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, describe, it } from 'node:test'

// --- Substitute the one harness package the injection path imports. -----------
const stubSource = 'data:text/javascript,' + encodeURIComponent(
  "export const createUserMessage = (input) => ({ role: 'user', ...input });",
)
const loaderSource = 'data:text/javascript,' + encodeURIComponent(`
export async function resolve(specifier, context, next) {
  if (specifier === '@deepseek-ai/dsh-llm') {
    return { url: ${JSON.stringify(stubSource)}, shortCircuit: true };
  }
  return next(specifier, context);
}
`)
register(loaderSource)

const plugin = await import('../../lib/index.js')
const inject = await import('../../lib/inject.js')
const memory = await import('../../core/memory.js')
const { ensureProjectFile } = await import('../../core/project.js')
const { writeState } = await import('../../core/state.js')

const HOME = mkdtempSync(path.join(tmpdir(), 'pm-pending-home-'))
process.env.DSH_HOME = HOME
const roots = []

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
  rmSync(HOME, { recursive: true, force: true })
})

/** A project directory the plugin can resolve, optionally with one atom. */
function createProject({ atoms = true } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'pm-pending-'))
  roots.push(root)
  mkdirSync(path.join(root, 'docs', 'knowledge'), { recursive: true })
  writeFileSync(path.join(root, 'docs', 'knowledge', 'combat.md'), '# Combat\n\nDamage is integer.\n', 'utf8')
  const git = { kind: 'absent', branch: null, head: null, dirty: null, remote: null, toplevel: root, detached: false, reason: null }
  const project = ensureProjectFile({ root, git })
  assert.equal(project.ok, true, 'project file created for the test')
  if (atoms) writeAtom(root)
  return { root, projectId: project.document.projectId, git }
}

/** Write one durable atom so `renderMemoryManifest` has something to summarise. */
function writeAtom(root) {
  const record = memory.normalizeAtom({
    kind: 'constraint',
    text: 'Never rewrite AGENTS.md in place.',
    weight: 3,
    confidence: 0.9,
    tags: [],
    files: [],
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  }, { now: '2026-11-01T00:00:00.000Z' })
  mkdirSync(path.join(root, path.dirname(memory.ATOMS_FILE)), { recursive: true })
  writeFileSync(path.join(root, memory.ATOMS_FILE), `${JSON.stringify(record)}\n`, 'utf8')
}

/** A context with just enough of cordis for `apply`, and a capture of warnings. */
function createHost() {
  const handlers = new Map()
  const warnings = []
  const ctx = {
    on(event, handler) {
      if (!handlers.has(event)) handlers.set(event, [])
      handlers.get(event).push(handler)
      return () => {}
    },
    // Services are absent in a unit test. The injection path does not use them,
    // and `inject` never calling back is exactly the "service not available" case
    // cordis models.
    inject() {},
    effect(fn) {
      const dispose = fn()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    tools: { register: () => () => {}, schemas: () => [] },
    logger: () => ({ info: () => {}, warn: (message) => warnings.push(message), error: () => {}, debug: () => {} }),
  }
  return { ctx, handlers, warnings }
}

/** Dispatch to every registered handler for one event, in registration order. */
async function emit(handlers, event, ...args) {
  let result
  for (const handler of handlers.get(event) ?? []) result = await handler(...args)
  return result
}

/** One session with a surface the test owns. */
function createSession(id, root) {
  const events = new Map()
  const surface = { nodes: [] }
  const agent = {
    session: {
      id,
      header: { id, cwd: root },
      surface,
      eventAt: (seq) => events.get(seq),
    },
  }
  let nextSeq = 1
  const state = { agent, events, surface }
  /** Commit returned messages the way the loop does: one event, one surface node. */
  state.commit = (messages) => {
    for (const message of messages) {
      const seq = nextSeq++
      events.set(seq, { type: 'user/message', data: { content: message.content, source: message.source } })
      surface.nodes.push(seq)
    }
  }
  /** Drop everything from the surface, as a compaction or clear would. */
  state.wipe = () => {
    for (const seq of surface.nodes.splice(0)) events.delete(seq)
  }
  /** Put a synthetic message on the surface, for "an old copy survived" fixtures. */
  state.seed = (source) => {
    const seq = nextSeq++
    events.set(seq, { type: 'user/message', data: { content: [{ type: 'text', text: 'seeded' }], source } })
    surface.nodes.push(seq)
  }
  return state
}

/** Mount the plugin for one project and return the handles a test needs. */
async function mount(project) {
  const host = createHost()
  // Recall is off so a step has exactly one reason to produce a message; router
  // selection is a separate feature with its own tests.
  await plugin.apply(host.ctx, {
    enabled: true,
    projectRoot: project.root,
    injectContext: true,
    injectRecall: false,
    extractOnCompaction: false,
    extractUserRules: false,
  })
  return host
}

/** Run one step and commit whatever the listener returned. */
async function step(host, session) {
  const payload = {
    agent: session.agent,
    messages: [],
    turn: 1,
    step: 1,
    signal: new AbortController().signal,
  }
  const decision = await emit(host.handlers, 'agent/pre-step', payload, async () => ({ kind: 'enter', messages: [] }))
  const messages = decision?.messages ?? []
  session.commit(messages)
  return messages
}

const formOf = (message) => message?.source?.form ?? null
const forms = (messages) => messages.map(formOf)

describe('post-compaction manifest (plan v3)', () => {
  it('T15 sessionKey resolves the same id from an agent and from a session', () => {
    const agent = { session: { header: { id: 'session-x' }, id: 'session-x' } }
    const session = { header: { id: 'session-x' }, id: 'session-x' }
    assert.equal(plugin.sessionKey(agent), 'session-x', 'agent form')
    assert.equal(plugin.sessionKey(session), 'session-x', 'session form')
    assert.equal(plugin.sessionKey({ session: { id: 'only-id' } }), 'only-id', 'falls back to id')
    assert.equal(plugin.sessionKey(undefined), null, 'no subject → null')
    assert.equal(plugin.sessionKey({ session: {} }), null, 'no id at all → null')
  })

  it('T8 resume without an identity change injects nothing', async () => {
    const project = createProject()
    const host = await mount(project)
    const session = createSession('session-t8', project.root)

    const first = await step(host, session)
    assert.deepEqual(forms(first), ['baseline'], 'first step delivers the baseline')

    const second = await step(host, session)
    assert.deepEqual(forms(second), [], 'second step repeats nothing')
    assert.equal(host.warnings.filter((line) => line.includes('manifest')).length, 0, 'no manifest warnings')
  })

  it('T9/T16 a state identity change injects the baseline only, never a manifest', async () => {
    const project = createProject()
    const host = await mount(project)
    const session = createSession('session-t9', project.root)

    const first = await step(host, session)
    assert.deepEqual(forms(first), ['baseline'], 'baseline delivered first')

    // Change the state revision: the identity changes while the old baseline is
    // still visible. This is the case plan v2 got wrong — it would have read the
    // new identity as "baseline missing" and injected a manifest.
    await writeState({
      root: project.root,
      identity: { projectId: project.projectId },
      patch: { task: { title: 'rev bump', status: 'in_progress' } },
      by: { source: 'test' },
    })

    const second = await step(host, session)
    assert.deepEqual(forms(second), ['baseline'], 'only the refreshed baseline is injected')
    assert.equal(inject.surfaceHasAnyManifest(session.agent), false, 'no manifest reached the surface')
  })

  it('T13 baseline loss in a live session injects a manifest without a compaction', async () => {
    const project = createProject()
    const host = await mount(project)
    const session = createSession('session-t13', project.root)

    await step(host, session)
    session.wipe() // clear / any host operation that replaces the context

    const second = await step(host, session)
    assert.deepEqual(forms(second), ['memory-manifest'], 'the restore branch injects the manifest')
    assert.match(second[0].source.restoreId, /^r:-?\d+:\d+$/, 'the manifest carries a restore id')
    assert.equal('compactionId' in second[0].source, false, 'no compaction id is invented')
  })

  it('T17 an old manifest does not confirm a new restore delivery', async () => {
    const project = createProject()
    const host = await mount(project)
    const session = createSession('session-t17', project.root)

    await step(host, session)
    session.wipe()
    // An older manifest from a previous episode is still visible; nothing else is.
    session.seed({ kind: 'project-memory', form: 'memory-manifest', restoreId: 'r:0:1', tier: 'manifest', revision: 0 })

    const second = await step(host, session)
    assert.deepEqual(forms(second), ['memory-manifest'], 'a fresh manifest is injected')
    assert.notEqual(second[0].source.restoreId, 'r:0:1', 'the old id did not confirm the new episode')
  })

  it('T18 a replayed summary after confirmed delivery injects nothing', async () => {
    const project = createProject()
    const host = await mount(project)
    const session = createSession('session-t18', project.root)

    await step(host, session) // baseline
    const compaction = { type: 'compaction/summary', seq: 100, data: { compactionId: 'comp-1', summary: 'summary text' } }
    await emit(host.handlers, 'session/event', session.agent.session, compaction)

    const withManifest = await step(host, session)
    assert.deepEqual(forms(withManifest), ['memory-manifest'], 'the compaction produces one manifest')

    const confirmed = await step(host, session)
    assert.deepEqual(forms(confirmed), [], 'the next step confirms it and stays silent')

    // Replay the same summary: the episode is already confirmed, so a new task must
    // not be opened — and certainly not a second manifest.
    await emit(host.handlers, 'session/event', session.agent.session, compaction)
    const afterReplay = await step(host, session)
    assert.deepEqual(forms(afterReplay), [], 'a replayed summary after delivery injects nothing')
  })

  it('T19 turn-stopping confirms a manifest injected on the last step', async () => {
    const project = createProject()
    const host = await mount(project)
    const session = createSession('session-t19', project.root)

    await step(host, session)
    await emit(host.handlers, 'session/event', session.agent.session, {
      type: 'compaction/summary',
      seq: 101,
      data: { compactionId: 'comp-2', summary: 'summary text' },
    })
    const injected = await step(host, session)
    assert.deepEqual(forms(injected), ['memory-manifest'], 'manifest injected')

    // The turn ends here: there is no next pre-step to confirm it.
    const before = host.warnings.length
    await emit(host.handlers, 'agent/turn-stopping', { agent: session.agent })
    assert.equal(host.warnings.length, before, 'the surface is re-checked, so no false warning is emitted')

    const next = await step(host, session)
    assert.deepEqual(forms(next), [], 'the episode was closed, so nothing is injected again')
  })

  it('T20 overlapping pre-steps of one session inject at most once', async () => {
    const project = createProject()
    const host = await mount(project)
    const session = createSession('session-t20', project.root)

    // Two steps start together. The first to reach the lock injects; the second
    // must skip rather than duplicate, because its surface scan still sees nothing
    // (the holder has not returned its messages yet).
    const payload = { agent: session.agent, messages: [], turn: 1, step: 1, signal: new AbortController().signal }
    const next = async () => ({ kind: 'enter', messages: [] })
    const [one, two] = await Promise.all([
      emit(host.handlers, 'agent/pre-step', payload, next),
      emit(host.handlers, 'agent/pre-step', payload, next),
    ])
    const delivered = [...(one?.messages ?? []), ...(two?.messages ?? [])]
    assert.deepEqual(forms(delivered), ['baseline'], 'exactly one injection across both steps')
  })

  it('T6 a failed render keeps the episode pending and retries on a later step', async () => {
    const project = createProject({ atoms: false })
    const host = await mount(project)
    const session = createSession('session-t6', project.root)

    await step(host, session)
    await emit(host.handlers, 'session/event', session.agent.session, {
      type: 'compaction/summary',
      seq: 102,
      data: { compactionId: 'comp-3', summary: 'summary text' },
    })

    const blocked = await step(host, session)
    assert.deepEqual(forms(blocked), [], 'no manifest can be rendered without atoms')
    assert.equal(
      host.warnings.some((line) => line.includes('memory manifest not delivered (render:')),
      true,
      'the render failure is reported, not swallowed',
    )

    writeAtom(project.root) // the failure goes away
    const retried = await step(host, session)
    assert.deepEqual(forms(retried), ['memory-manifest'], 'the episode is still pending and is delivered now')
  })

  it('T5 five steps after one compaction inject the manifest once', async () => {
    const project = createProject()
    const host = await mount(project)
    const session = createSession('session-t5', project.root)

    await step(host, session)
    await emit(host.handlers, 'session/event', session.agent.session, {
      type: 'compaction/summary',
      seq: 103,
      data: { compactionId: 'comp-4', summary: 'summary text' },
    })

    const seen = []
    for (let index = 0; index < 5; index += 1) seen.push(...(await step(host, session)))
    assert.deepEqual(forms(seen), ['memory-manifest'], 'one manifest across five steps')
  })
})
