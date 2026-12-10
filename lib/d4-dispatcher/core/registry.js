/**
 * D4 dispatcher storage: append-only event log + derived index.
 * Pure Node module (no Cordis) so it can be unit-tested in isolation.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const TERMINAL = new Set(['done', 'failed', 'cancelled'])

function now() { return Date.now() }

function normalize(text) { return String(text ?? '').trim().toLowerCase() }

function iso(at) { return new Date(at ?? now()).toISOString() }

export class DispatcherStore {
  constructor(root) {
    if (typeof root !== 'string' || root.length === 0) throw new Error('D4: project root is required')
    this.root = root
    this.dir = join(root, '.dsh-memory', 'tasks')
    this.eventsPath = join(this.dir, 'events.jsonl')
    this.indexPath = join(this.dir, 'index.json')
    this.statePath = join(root, '.dsh-memory', 'state', 'current.json')
    mkdirSync(this.dir, { recursive: true })
  }

  readEvents() {
    if (!existsSync(this.eventsPath)) return []
    const out = []
    for (const line of readFileSync(this.eventsPath, 'utf8').split('\n')) {
      if (!line.trim()) continue
      try { out.push(JSON.parse(line)) } catch { /* partial tail: ignore */ }
    }
    return out
  }

  rebuild() {
    const tasks = {}
    let nextTaskNumber = 1
    let seq = 0
    for (const e of this.readEvents()) {
      if (typeof e.seq === 'number' && e.seq > seq) seq = e.seq
      if (e.type === 'task_created') {
        const t = e.data?.task
        if (t && typeof t.id === 'string') {
          tasks[t.id] = t
          const n = Number(String(t.id).replace(/[^0-9]/g, ''))
          if (Number.isFinite(n) && n >= nextTaskNumber) nextTaskNumber = n + 1
        }
      } else if (tasks[e.taskId]) {
        const t = tasks[e.taskId]
        if (e.type === 'task_approved') t.approved = true
        else if (e.type === 'task_delegated') { t.status = 'in_progress'; t.owner = e.data?.target; t.updatedAt = e.at }
        else if (e.type === 'task_result') {
          t.status = e.data?.status ?? t.status
          t.result = e.data?.result ?? t.result
          t.evidence = e.data?.evidence ?? t.evidence
          t.updatedAt = e.at
        }
      }
    }
    const index = { tasks, nextTaskNumber, seq }
    this.writeIndex(index)
    return index
  }

  load() {
    if (existsSync(this.indexPath)) {
      try {
        const parsed = JSON.parse(readFileSync(this.indexPath, 'utf8'))
        if (parsed && typeof parsed === 'object' && parsed.tasks) return parsed
      } catch { /* rebuild below */ }
    }
    return this.rebuild()
  }

  writeIndex(index) {
    const tmp = this.indexPath + '.tmp'
    writeFileSync(tmp, JSON.stringify(index, null, 1))
    renameSync(tmp, this.indexPath)
  }

  commit(index, event) {
    const seq = (index.seq ?? 0) + 1
    const record = { seq, at: event.at ?? now(), ...event }
    appendFileSync(this.eventsPath, JSON.stringify(record) + '\n')
    index.seq = seq
    this.writeIndex(index)
    return record
  }

  hasCycle(index, extraNode) {
    const tasks = { ...index.tasks }
    if (extraNode) tasks[extraNode.id] = extraNode
    const state = new Map()
    const visit = (id) => {
      const s = state.get(id)
      if (s === 1) return true
      if (s === 2) return false
      state.set(id, 1)
      for (const dep of tasks[id]?.dependsOn ?? []) if (visit(dep)) return true
      state.set(id, 2)
      return false
    }
    for (const id of Object.keys(tasks)) if (visit(id)) return true
    return false
  }

  enqueue({ actor, title, description, priority = 0, dependsOn = [], expectedResult = '', approval = 'auto' }) {
    if (!title || !String(title).trim()) throw new Error('D4: title is required')
    if (approval !== 'auto' && approval !== 'required') throw new Error('D4: approval must be auto|required')
    const index = this.load()
    const deps = [...new Set((dependsOn ?? []).map(String))]
    for (const dep of deps) if (!index.tasks[dep]) throw new Error(`D4: unknown dependency ${dep}`)
    const existing = Object.values(index.tasks).find((t) => normalize(t.title) === normalize(title) && !TERMINAL.has(t.status))
    if (existing) return { duplicate: true, task: existing }
    const task = {
      id: `T${index.nextTaskNumber}`,
      title: String(title).trim(),
      description: String(description ?? ''),
      priority: Number(priority) || 0,
      dependsOn: deps,
      expectedResult: String(expectedResult ?? ''),
      approval,
      approved: approval === 'auto',
      status: 'pending',
      owner: null,
      result: null,
      evidence: null,
      createdAt: now(),
      updatedAt: now(),
    }
    if (this.hasCycle(index, task)) throw new Error('D4: dependency cycle')
    index.tasks[task.id] = task
    index.nextTaskNumber += 1
    const event = this.commit(index, { type: 'task_created', taskId: task.id, actor: actor ?? 'unknown', result: 'created', data: { task } })
    const state = this.addToState(task, actor)
    return { duplicate: false, task, seq: event.seq, state }
  }

  /** D4-A: mirror a newly enqueued task into state/next and bump rev. */
  addToState(task, actor) {
    if (!existsSync(this.statePath)) return { updated: false, reason: 'no state file' }
    let state
    try { state = JSON.parse(readFileSync(this.statePath, 'utf8')) } catch (e) { return { updated: false, reason: `state unreadable: ${e.message}` } }
    state.rev = Number(state.rev ?? 0) + 1
    state.updatedAt = iso()
    state.updatedBy = { sessionId: actor ?? 'd4-dispatcher', source: 'd4-dispatcher' }
    if (!Array.isArray(state.next)) state.next = []
    if (!state.next.some((item) => (typeof item === 'string' ? item === task.id : item?.taskId === task.id || item?.id === task.id))) {
      state.next.push({ taskId: task.id, title: task.title, priority: task.priority, approval: task.approval })
    }
    if (state.progress && typeof state.progress === 'object' && !Array.isArray(state.progress)) {
      const current = typeof state.progress.summary === 'string' ? state.progress.summary : ''
      state.progress.summary = `${current}${current ? ' | ' : ''}D4:${task.id} enqueued`
    }
    const tmp = this.statePath + '.d4tmp'
    writeFileSync(tmp, JSON.stringify(state, null, 2))
    renameSync(tmp, this.statePath)
    return { updated: true, rev: state.rev, next: state.next.map((item) => (typeof item === 'string' ? item : item.taskId ?? item.id)) }
  }

  approve({ actor, taskId, confirm }) {
    if (confirm !== true) throw new Error('D4: approval requires confirm=true')
    const index = this.load()
    const task = index.tasks[taskId]
    if (!task) throw new Error(`D4: unknown task ${taskId}`)
    if (task.approval !== 'required') return { alreadyApproved: true, task }
    task.approved = true
    const event = this.commit(index, { type: 'task_approved', taskId, actor: actor ?? 'unknown', result: 'approved', data: {} })
    return { alreadyApproved: false, task, seq: event.seq }
  }

  list() {
    const index = this.load()
    const tasks = Object.values(index.tasks).sort((a, b) => (b.priority - a.priority) || (a.createdAt - b.createdAt))
    return { seq: index.seq, tasks, nextTaskNumber: index.nextTaskNumber }
  }

  next({ actor } = {}) {
    const index = this.load()
    const all = Object.values(index.tasks)
    const ready = all
      .filter((t) => !TERMINAL.has(t.status) && (t.dependsOn ?? []).every((d) => index.tasks[d]?.status === 'done'))
      .sort((a, b) => (b.priority - a.priority) || (a.createdAt - b.createdAt))
    const blocked = all
      .filter((t) => !TERMINAL.has(t.status) && (t.dependsOn ?? []).some((d) => index.tasks[d]?.status !== 'done'))
      .map((t) => ({ id: t.id, title: t.title, waitingFor: (t.dependsOn ?? []).filter((d) => index.tasks[d]?.status !== 'done') }))
    let outcome
    for (const t of ready) {
      if (t.approval === 'required' && !t.approved) {
        outcome = {
          requiresApproval: true, task: t, ready: ready.map((x) => x.id), blocked,
          done: all.filter((x) => x.status === 'done').length,
          rationale: `${t.id} is ready but approval is required; dependencies are done`,
        }
        break
      }
      outcome = {
        requiresApproval: false, task: t, ready: ready.map((x) => x.id), blocked,
        done: all.filter((x) => x.status === 'done').length,
        rationale: t.dependsOn.length === 0
          ? `${t.id} selected: no dependencies, priority ${t.priority}`
          : `${t.id} selected: dependencies ${t.dependsOn.join(',')} are done`,
      }
      break
    }
    if (outcome === undefined) {
      outcome = {
        requiresApproval: false, task: null, ready: [], blocked,
        done: all.filter((x) => x.status === 'done').length,
        rationale: blocked.length > 0 ? 'no ready task: dependencies pending' : 'no pending tasks',
      }
    }
    const event = this.commit(index, {
      type: 'next_selected',
      taskId: outcome.task?.id ?? 'none',
      actor: actor ?? 'unknown',
      result: outcome.task === null ? 'empty' : outcome.requiresApproval ? 'awaiting_approval' : 'selected',
      data: { ready: outcome.ready, blocked: outcome.blocked, rationale: outcome.rationale },
    })
    return { ...outcome, decisionSeq: event.seq }
  }

  delegate({ actor, taskId, target, channel = 'subagent' }) {
    if (!target || !String(target).trim()) return { refused: true, reason: 'delegation target is required' }
    const index = this.load()
    const task = index.tasks[taskId]
    if (!task) return { refused: true, reason: `unknown task ${taskId}` }
    if (TERMINAL.has(task.status)) return { refused: true, reason: `task ${taskId} is already ${task.status}; completed tasks are not re-run` }
    const unmet = (task.dependsOn ?? []).filter((dep) => index.tasks[dep]?.status !== 'done')
    if (unmet.length > 0) return { refused: true, reason: `dependencies not done: ${unmet.join(',')}` }
    if (task.approval === 'required' && !task.approved) return { refused: true, reason: `task ${taskId} requires explicit approval` }
    task.status = 'in_progress'
    task.owner = String(target)
    task.updatedAt = now()
    const event = this.commit(index, {
      type: 'task_delegated', taskId, actor: actor ?? 'unknown', result: 'delegated',
      data: { target: String(target), channel, previousStatus: 'pending' },
    })
    return { taskId, target: task.owner, channel, handoff: true, seq: event.seq }
  }

  updateState(task, actor) {
    if (!existsSync(this.statePath)) return { updated: false, reason: 'no state file' }
    let state
    try { state = JSON.parse(readFileSync(this.statePath, 'utf8')) } catch (e) { return { updated: false, reason: `state unreadable: ${e.message}` } }
    const rev = Number(state.rev ?? 0)
    state.rev = rev + 1
    state.updatedAt = iso()
    state.updatedBy = { sessionId: actor ?? 'd4-dispatcher', source: 'd4-dispatcher' }
    if (state.progress && typeof state.progress === 'object' && !Array.isArray(state.progress)) {
      const current = typeof state.progress.summary === 'string' ? state.progress.summary : ''
      state.progress.summary = `${current}${current ? ' | ' : ''}D4:${task.id} ${task.title} — ${task.status}`
    }
    if (Array.isArray(state.next)) {
      state.next = state.next.filter((item) => {
        if (typeof item === 'string') return item !== task.id
        return item?.taskId !== task.id && item?.id !== task.id
      })
    }
    const tmp = this.statePath + '.d4tmp'
    writeFileSync(tmp, JSON.stringify(state, null, 2))
    renameSync(tmp, this.statePath)
    return { updated: true, rev: state.rev }
  }

  result({ actor, taskId, status = 'done', result = '', evidence = null }) {
    if (status !== 'done' && status !== 'failed') throw new Error('D4: result status must be done|failed')
    const index = this.load()
    const task = index.tasks[taskId]
    if (!task) throw new Error(`D4: unknown task ${taskId}`)
    if (TERMINAL.has(task.status)) return { duplicate: true, task }
    if (status === 'done' && task.approval === 'required' && !task.approved) return { refused: true, reason: `task ${taskId} requires explicit approval` }
    task.status = status
    task.result = String(result ?? '')
    task.evidence = evidence
    task.owner = task.owner ?? (actor ?? 'unknown')
    task.updatedAt = now()
    const event = this.commit(index, {
      type: 'task_result', taskId, actor: actor ?? 'unknown', result: status,
      data: { status, result: task.result, evidence, owner: task.owner },
    })
    const state = status === 'done' ? this.updateState(task, actor) : { updated: false }
    return { duplicate: false, task, seq: event.seq, state }
  }

  audit(limit = 20) {
    const events = this.readEvents()
    return events.slice(Math.max(0, events.length - Math.max(1, Number(limit) || 20)))
  }
}
