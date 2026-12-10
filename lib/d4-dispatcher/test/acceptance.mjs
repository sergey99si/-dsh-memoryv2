/**
 * D4 acceptance A–G. Runs against a temp project with a state/current.json
 * (rev 62) and verifies production SHAs against the recorded reference.
 */
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DispatcherStore } from '../core/registry.js'

const results = []
function check(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail })
  if (!ok) console.error('FAIL', name, detail ?? '')
}
const sha = (buf) => createHash('sha256').update(buf).digest('hex').toUpperCase()
const actor = 'session-root'

const root = mkdtempSync(join(tmpdir(), 'd4-accept-'))
const statePath = join(root, '.dsh-memory', 'state', 'current.json')
mkdirSync(join(root, '.dsh-memory', 'state'), { recursive: true })
const initial = {
  schema: 1, rev: 62, projectId: 'd4-accept', updatedAt: new Date().toISOString(),
  task: { id: 'd4', title: 'dispatcher', status: 'active', phase: 'accept' },
  progress: { summary: 'base' }, next: [], blockers: [], decisions: [], invariants: [], touched: [], openQuestions: [],
}
writeFileSync(statePath, JSON.stringify(initial, null, 2))
const store = new DispatcherStore(root)
const readState = () => JSON.parse(readFileSync(statePath, 'utf8'))

// A: enqueue writes state, rev increases, task visible in next
const a = store.enqueue({ actor, title: 'A', description: 'first', priority: 2, expectedResult: 'A' })
const sA = readState()
check('D4-A state rev 62->63', sA.rev === 63)
check('D4-A task visible in next', sA.next.some((x) => (x.taskId ?? x) === a.task.id))
check('D4-A event task_created', store.audit(5).some((e) => e.type === 'task_created' && e.taskId === a.task.id))

// B: next chooses A, logs rationale; B blocked until A done; then B chosen
const b = store.enqueue({ actor, title: 'B', description: 'second', priority: 1, dependsOn: [a.task.id] })
const n1 = store.next({ actor })
const decision1 = store.audit(10).find((e) => e.seq === n1.decisionSeq)
check('D4-B next=A with rationale', n1.task?.id === a.task.id && /dependencies/i.test(n1.rationale ?? ''))
check('D4-B blocked B in decision log', (decision1?.data?.blocked ?? []).some((x) => x.id === b.task.id))
store.result({ actor, taskId: a.task.id, status: 'done', result: 'A done' })
const n2 = store.next({ actor })
const decision2 = store.audit(10).find((e) => e.seq === n2.decisionSeq)
check('D4-B next=B after A done', n2.task?.id === b.task.id && (decision2?.data?.ready ?? []).includes(b.task.id))

// C: C depends on B; C must not start before B
const c = store.enqueue({ actor, title: 'C', description: 'third', priority: 0, dependsOn: [b.task.id] })
const eventsBeforeC = store.audit(1)[0].seq
const cRefusal = store.delegate({ actor, taskId: c.task.id, target: 'child-1' })
const eventsAfterC = store.audit(1)[0].seq
check('D4-C delegate refused before dependency', cRefusal.refused === true && /dependencies/.test(cRefusal.reason))
check('D4-C no state change on refusal', store.list().tasks.find((t) => t.id === c.task.id).status === 'pending' && eventsAfterC === eventsBeforeC)

// D: completed task is not re-run; refusal changes nothing
store.result({ actor, taskId: b.task.id, status: 'done', result: 'B done' })
const beforeD = { sha: sha(readFileSync(statePath)), events: store.audit(1)[0].seq }
const dRefusal = store.delegate({ actor, taskId: b.task.id, target: 'child-2' })
const afterD = { sha: sha(readFileSync(statePath)), events: store.audit(1)[0].seq }
check('D4-D completed task refused', dRefusal.refused === true && /already done/.test(dRefusal.reason))
check('D4-D no changes on refusal', beforeD.sha === afterD.sha && beforeD.events === afterD.events)
check('D4-D done not in next', store.next({ actor }).task?.id !== b.task.id)

// E1: audit full trace
const trace = store.audit(100)
check('D4-E1 every event has seq/taskId/actor/result', trace.every((e) => typeof e.seq === 'number' && typeof e.taskId === 'string' && typeof e.actor === 'string' && typeof e.result === 'string'))
check('D4-E1 types present', ['task_created', 'next_selected', 'task_result'].every((t) => trace.some((e) => e.type === t)))

// E2: approval required pauses; no consent -> no execution
store.result({ actor, taskId: c.task.id, status: 'done', result: 'C done' })
const d = store.enqueue({ actor, title: 'D', description: 'approval', priority: 0, approval: 'required' })
const gate = store.next({ actor })
const stateBeforeGate = sha(readFileSync(statePath))
const dDelegate = store.delegate({ actor, taskId: d.task.id, target: 'child-3' })
const dResult = store.result({ actor, taskId: d.task.id, status: 'done', result: 'should not' })
check('D4-E2 approval gate pauses', gate.requiresApproval === true && gate.task?.id === d.task.id)
check('D4-E2 delegate/result refused without consent', dDelegate.refused === true && dResult.refused === true)
check('D4-E2 state unchanged while waiting', sha(readFileSync(statePath)) === stateBeforeGate)
const dTask = store.list().tasks.find((t) => t.id === d.task.id)
check('D4-E2 task still pending', dTask.status === 'pending' && dTask.approved === false)
store.approve({ actor: 'user', taskId: d.task.id, confirm: true })
check('D4-E2 approved task becomes next', store.next({ actor }).task?.id === d.task.id)

// F: rollback by file copy and SHA verify
const stateSnapshot = readFileSync(statePath)
const eventsPath = join(root, '.dsh-memory', 'tasks', 'events.jsonl')
const eventsSnapshot = readFileSync(eventsPath)
const beforeF = sha(stateSnapshot) + ':' + sha(eventsSnapshot)
store.enqueue({ actor, title: 'F-extra', description: 'rollback probe' })
writeFileSync(statePath, stateSnapshot)
writeFileSync(eventsPath, eventsSnapshot)
const afterF = sha(readFileSync(statePath)) + ':' + sha(readFileSync(eventsPath))
check('D4-F rollback SHA identical', beforeF === afterF)

// G: production unchanged
const prod = {
  profile: 'C:/Users/Andrey/.dsh/profiles/desktop/cordis.patch.yml',
  plugin: 'C:/Users/Andrey/dsh-plugins/dsh-memory/lib/index.js',
  allowlist: 'C:/Users/Andrey/dsh-plugins/dsh-intent-router/allowlist.json',
  state: 'C:/Users/Andrey/Documents/deepseek-harness/default-workspace/.dsh-memory/state/current.json',
}
const expected = {
  profile: 'B39F13A251D6264C17ABFD99DF3DE06FB3C367B6BF90AA28E7CDDA92A716DE78',
  plugin: '426DF8AD2818EE163AF407E524DF021042BF9ADA7D957466A7640B62E1370EF1',
  allowlist: '213896602F8E0966DEB09FBBAA7DB4CB74C9913D1A0FD0B9E08E37CA6FB1B6C2',
  state: '1DCD125006DC669957D769B39A418959474353E7C18BC054618DABD92294EA9B',
}
for (const [key, path] of Object.entries(prod)) {
  try { check(`D4-G production ${key}`, sha(readFileSync(path)) === expected[key]) } catch { check(`D4-G production ${key}`, false, 'unreadable') }
}

const failed = results.filter((r) => !r.ok)
console.log(JSON.stringify({ root, passed: results.length - failed.length, failed: failed.length, results }, null, 2))
process.exit(failed.length === 0 ? 0 : 1)
