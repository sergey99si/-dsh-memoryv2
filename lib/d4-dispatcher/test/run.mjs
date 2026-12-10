import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DispatcherStore } from '../core/registry.js'

const results = []
function check(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail })
  if (!ok) console.error('FAIL', name, detail ?? '')
}

const root = mkdtempSync(join(tmpdir(), 'd4-test-'))
mkdirSync(join(root, '.dsh-memory', 'state'), { recursive: true })
writeFileSync(join(root, '.dsh-memory', 'state', 'current.json'), JSON.stringify({
  schema: 1, rev: 62, projectId: 'd4-test', updatedAt: new Date().toISOString(),
  task: { id: 'd4', title: 'dispatcher', status: 'active', phase: 'p1' },
  progress: { summary: 'base progress' }, next: [{ taskId: 'T1' }], blockers: [],
  decisions: [], invariants: [], touched: [], openQuestions: [],
}, null, 2))

const store = new DispatcherStore(root)
const actor = 'session-root'

// D4.1 enqueue + queue
const a = store.enqueue({ actor, title: 'A', description: 'first', priority: 2, expectedResult: 'A done' })
const b = store.enqueue({ actor, title: 'B', description: 'second', priority: 1, dependsOn: [a.task.id] })
const c = store.enqueue({ actor, title: 'C', description: 'needs approval', priority: 0, dependsOn: [b.task.id], approval: 'required' })
const d = store.enqueue({ actor, title: 'D', description: 'parallel', priority: 0, dependsOn: [a.task.id] })
check('D4.1 enqueue', [a, b, c, d].every((x) => x.task && x.task.id), [a.task.id, b.task.id, c.task.id, d.task.id])

// D4.6 duplicate protection
const dup = store.enqueue({ actor, title: 'A', description: 'first', priority: 2 })
check('D4.6 duplicate enqueue returns same task', dup.duplicate === true && dup.task.id === a.task.id)

// D4.2 next step honours priority and deps
check('D4.2 next=A', store.next().task?.id === a.task.id)
check('D4.5 dependency blocked B', store.next().blocked.some((x) => x.id === b.task.id))

// D4.3 delegate to child
const handoff = store.delegate({ actor, taskId: a.task.id, target: 'child-1', channel: 'subagent' })
check('D4.3 delegation recorded', handoff.handoff === true && handoff.target === 'child-1')

// D4.4 result from child + state update
const revBeforeDone = JSON.parse(readFileSync(join(root, '.dsh-memory', 'state', 'current.json'), 'utf8')).rev
const ra = store.result({ actor: 'session-child-1', taskId: a.task.id, status: 'done', result: 'A result' })
const state1 = JSON.parse(readFileSync(join(root, '.dsh-memory', 'state', 'current.json'), 'utf8'))
check('D4.4 done + state rev', ra.task.status === 'done' && state1.rev === revBeforeDone + 1 && state1.progress.summary.includes('D4:' + a.task.id))
check('D4.2 next=B after A', store.next().task?.id === b.task.id)

// B done by root
store.result({ actor, taskId: b.task.id, status: 'done', result: 'B result' })

// D4.8 approval gate
const gate = store.next()
check('D4.8 approval gate', gate.requiresApproval === true && gate.task.id === c.task.id)
const delegateRefusal = store.delegate({ actor, taskId: c.task.id, target: 'child-2' })
check('D4.8 delegate blocked before approval', delegateRefusal.refused === true)
const approved = store.approve({ actor: 'user', taskId: c.task.id, confirm: true })
check('D4.8 approve', approved.task.approved === true)
check('D4.2 next=C after approval', store.next().task?.id === c.task.id)
store.delegate({ actor, taskId: c.task.id, target: 'child-2' })
store.result({ actor: 'session-child-2', taskId: c.task.id, status: 'done', result: 'C result' })

// D one
store.result({ actor, taskId: d.task.id, status: 'done', result: 'D result' })
const after = store.next()
check('D4.6 done tasks not returned', after.task === null && after.done === 4)

// D4.7 audit
const events = store.audit(100)
const seqOk = events.every((e, i) => i === 0 || e.seq > events[i - 1].seq)
const fieldsOk = events.every((e) => typeof e.seq === 'number' && typeof e.taskId === 'string' && typeof e.actor === 'string' && typeof e.result === 'string')
check('D4.7 audit seq/fields', seqOk && fieldsOk && events.length >= 10, `${events.length} events`)

// dependency safety
let depError = null
try { store.enqueue({ actor, title: 'bad', dependsOn: ['T999'] }) } catch (e) { depError = e.message }
check('D4.5 unknown dependency rejected', Boolean(depError))

// persistence: new store instance rebuilds from events
const store2 = new DispatcherStore(root)
const listed = store2.list()
const reopened = listed.tasks.find((t) => t.id === a.task.id)
check('persistence after reopen', listed.tasks.length === 4 && reopened?.status === 'done')

const failed = results.filter((r) => !r.ok)
console.log(JSON.stringify({ root, passed: results.length - failed.length, failed: failed.length, results }, null, 2))
process.exit(failed.length === 0 ? 0 : 1)
