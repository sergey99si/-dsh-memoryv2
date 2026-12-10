/**
 * D4 acceptance run against the isolated fixture project (real state rev 62).
 * Usage: node test/isolate-run.mjs <project-root>
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { DispatcherStore } from '../core/registry.js'

const root = process.argv[2]
if (!root) { console.error('project root required'); process.exit(2) }
const statePath = join(root, '.dsh-memory', 'state', 'current.json')
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex').toUpperCase()
const out = { root, steps: [], stateShaBefore: sha(statePath) }
const store = new DispatcherStore(root)
const actor = process.argv[3] ?? 'session-b1a372d4-41f3-45ce-998b-a327a4176a28'

const s0 = JSON.parse(readFileSync(statePath, 'utf8'))
out.steps.push({ step: 'state-before', rev: s0.rev, next: s0.next })

const a = store.enqueue({ actor, title: 'accept-A', description: 'first task', priority: 2, expectedResult: 'A done' })
let s = JSON.parse(readFileSync(statePath, 'utf8'))
out.steps.push({ step: 'D4-A enqueue A', rev: s.rev, next: s.next, taskId: a.task.id })

const b = store.enqueue({ actor, title: 'accept-B', description: 'needs A', priority: 1, dependsOn: [a.task.id], approval: 'required' })
s = JSON.parse(readFileSync(statePath, 'utf8'))
out.steps.push({ step: 'enqueue B (approval required, depends A)', rev: s.rev, next: s.next, taskId: b.task.id })

const n1 = store.next({ actor })
out.steps.push({ step: 'D4-B next before A done', task: n1.task?.id, ready: n1.ready, blocked: n1.blocked, rationale: n1.rationale, decisionSeq: n1.decisionSeq })

const cRefusal = store.delegate({ actor, taskId: b.task.id, target: 'child-1' })
out.steps.push({ step: 'D4-C delegate B before A', result: cRefusal })

const aDone = store.result({ actor: 'session-child-1', taskId: a.task.id, status: 'done', result: 'A completed by child' })
s = JSON.parse(readFileSync(statePath, 'utf8'))
out.steps.push({ step: 'D4-E4 result A by child', status: aDone.task.status, rev: s.rev, next: s.next })

const n2 = store.next({ actor })
out.steps.push({ step: 'D4-B next after A', task: n2.task?.id, requiresApproval: n2.requiresApproval, rationale: n2.rationale, decisionSeq: n2.decisionSeq })

const dRefusal = store.delegate({ actor, taskId: b.task.id, target: 'child-2' })
out.steps.push({ step: 'D4-E approval delegate refused', result: dRefusal })

const approved = store.approve({ actor: 'user', taskId: b.task.id, confirm: true })
const n3 = store.next({ actor })
out.steps.push({ step: 'approve B -> next', approved: approved.task.approved, task: n3.task?.id, requiresApproval: n3.requiresApproval })

const bHandoff = store.delegate({ actor, taskId: b.task.id, target: 'child-2', channel: 'subagent' })
const bDone = store.result({ actor: 'session-child-2', taskId: b.task.id, status: 'done', result: 'B completed by child-2' })
s = JSON.parse(readFileSync(statePath, 'utf8'))
out.steps.push({ step: 'D4-E4 delegate+result B', handoff: bHandoff, status: bDone.task.status, rev: s.rev, next: s.next })

const rerun = store.delegate({ actor, taskId: a.task.id, target: 'child-3' })
const afterRerunSha = sha(statePath)
out.steps.push({ step: 'D4-D rerun A refused', result: rerun, stateSha: afterRerunSha })

out.stateShaAfter = sha(statePath)
out.audit = store.audit(50)
out.tasks = store.list().tasks.map((t) => ({ id: t.id, title: t.title, status: t.status, approval: t.approval, approved: t.approved, dependsOn: t.dependsOn, owner: t.owner }))
writeFileSync(join(process.cwd(), 'test', 'isolate-evidence.json'), JSON.stringify(out, null, 2))
console.log(JSON.stringify({ steps: out.steps.length, stateShaBefore: out.stateShaBefore, stateShaAfter: out.stateShaAfter, tasks: out.tasks }, null, 2))
