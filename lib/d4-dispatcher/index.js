/**
 * D4 task dispatcher (isolated prototype).
 * Tools: enqueue / list / next / approve / delegate / result / audit.
 * Data: <project>/.dsh-memory/tasks/events.jsonl + index.json.
 */
import { DispatcherStore } from './core/registry.js'

export const name = 'd4-dispatcher'
export const inject = ['tools']

function contextOf(exec) {
  const session = exec?.agent?.session
  const id = session?.header?.id ?? session?.id ?? 'unknown'
  const cwd = session?.header?.cwd ?? process.cwd()
  return { actor: String(id), root: String(cwd) }
}

function text(value) {
  return [{ type: 'text', text: JSON.stringify(value) }]
}

function tool(def) {
  return {
    ...def,
    output: {
      schema: { type: 'object' },
      render: (_args, value) => text(value),
    },
  }
}

export function apply(ctx) {
  ctx.tools.register(tool({
    name: 'd4_enqueue',
    description: 'D4: enqueue a task with description, priority, dependencies, expected result and approval mode. Duplicate non-terminal titles return the existing task.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short task title.' },
        description: { type: 'string', description: 'What must be done.' },
        priority: { type: 'number', description: 'Higher runs first; default 0.' },
        dependsOn: { type: 'array', items: { type: 'string' }, description: 'Task ids that must be done first.' },
        expectedResult: { type: 'string', description: 'Definition of done.' },
        approval: { type: 'string', enum: ['auto', 'required'], description: 'auto runs automatically; required needs explicit approval.' },
      },
      required: ['title'],
      additionalProperties: false,
    },
    async execute(args, exec) {
      const { actor, root } = contextOf(exec)
      const store = new DispatcherStore(root)
      return store.enqueue({ actor, ...args })
    },
  }))

  ctx.tools.register(tool({
    name: 'd4_list',
    description: 'D4: list all tasks with status, owner, dependencies and approval state.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    async execute(_args, exec) {
      const { root } = contextOf(exec)
      return new DispatcherStore(root).list()
    },
  }))

  ctx.tools.register(tool({
    name: 'd4_next',
    description: 'D4: compute the next executable task from the queue (dependencies done, approval satisfied). Returns the task, ready ids and blocked tasks.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    async execute(_args, exec) {
      const { actor, root } = contextOf(exec)
      return new DispatcherStore(root).next({ actor })
    },
  }))

  ctx.tools.register(tool({
    name: 'd4_approve',
    description: 'D4: explicit user approval for a task whose approval is required. Must pass confirm=true.',
    parameters: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task id from d4_list/d4_next.' },
        confirm: { type: 'boolean', description: 'Must be true; represents explicit user approval.' },
      },
      required: ['taskId', 'confirm'],
      additionalProperties: false,
    },
    async execute(args, exec) {
      const { actor, root } = contextOf(exec)
      return new DispatcherStore(root).approve({ actor, ...args })
    },
  }))

  ctx.tools.register(tool({
    name: 'd4_delegate',
    description: 'D4: record a task handoff to a subagent or another session and mark the task in_progress. The caller performs the actual subagent/send_message call.',
    parameters: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task id.' },
        target: { type: 'string', description: 'Subagent name or session id that receives the task.' },
        channel: { type: 'string', description: 'subagent | session | mesh (default subagent).' },
      },
      required: ['taskId', 'target'],
      additionalProperties: false,
    },
    async execute(args, exec) {
      const { actor, root } = contextOf(exec)
      return new DispatcherStore(root).delegate({ actor, ...args })
    },
  }))

  ctx.tools.register(tool({
    name: 'd4_result',
    description: 'D4: record a task result (done|failed). A done task updates state/progress and next; completed tasks are never returned by d4_next again.',
    parameters: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task id.' },
        status: { type: 'string', enum: ['done', 'failed'], description: 'Outcome.' },
        result: { type: 'string', description: 'What was produced.' },
        evidence: { type: 'string', description: 'Path, SHA or proof reference.' },
      },
      required: ['taskId', 'status'],
      additionalProperties: false,
    },
    async execute(args, exec) {
      const { actor, root } = contextOf(exec)
      return new DispatcherStore(root).result({ actor, ...args })
    },
  }))

  ctx.tools.register(tool({
    name: 'd4_audit',
    description: 'D4: return the last audit events with seq, taskId, type, actor and result.',
    parameters: {
      type: 'object',
      properties: { limit: { type: 'number', description: 'How many tail events (default 20).' } },
      additionalProperties: false,
    },
    async execute(args, exec) {
      const { root } = contextOf(exec)
      return { events: new DispatcherStore(root).audit(args?.limit ?? 20) }
    },
  }))
}
