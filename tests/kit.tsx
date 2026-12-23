import { mock } from 'claude-code/testing'
import type { Engine, MockClock } from 'claude-code/testing'
import type { On } from 'claude-code'

export const PLUGIN = 'hac'
export const DECIDE = 'mcp__hac__decide'
export const DECISIONS = 'mcp__hac__decisions'
export const LOOK = 'mcp__hac__look'
export const SURFACES = ['desktop', 'mobile'] as const

export const PANE = {
  plugin: PLUGIN,
  component: 'Pane',
  requestId: 'hac',
  props: {
    title: 'HumanAgentCollab',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

export const START = { cwd: '/proj', surface: 'desktop', isInteractive: true } as const

export type World = {
  stored: Record<string, unknown>
  toasts: string[]
  prompts: string[]
  /** What each prompt carried beside its text for the model, in order. */
  contexts: (readonly string[] | undefined)[]
  clock: MockClock
  /** The questions the engine's own box was shown. */
  boxed: string[]
  /** Makes every later store write fail. */
  breakStore: () => void
  /** Makes the engine's own question box close unanswered, as when the person dismisses it. */
  refuseBox: () => void
  /** The person sends a message instead of answering the built-in box. */
  writeInstead: () => void
  /** Makes the built-in question box resolve by itself, as when the person is away from the keyboard. */
  timeOutBox: () => void
  /** Which surfaces are attached; undefined makes the question fail. */
  setSurfaces: (next: string[] | undefined) => void
  /** The ids of the panes that are open. */
  panes: Set<string>
  /** Every pane opened, in order, with the seat it asked for. */
  opens: { id: string; placement?: string }[]
  /** Closes a pane as the person does, or as the engine does when a turn is cut or the mod unloads. */
  closePane: (id: string, kind: 'person' | 'unload') => void
  /** Whether a surface that places panes is attached, and the reason given while none is. */
  setPlacing: (next: boolean, reason?: string) => void
}

// Stands for the engine beneath the mod: a `$` call is answered `{ value }`,
// an event by its own result.
export function world(on: On, entries: Record<string, unknown> = {}, options: { store?: 'real'; root?: string; repo?: string } = {}): World {
  const stored: Record<string, unknown> = { ...entries }
  const toasts: string[] = []
  const contexts: (readonly string[] | undefined)[] = []
  const prompts: string[] = []
  let isBroken = false
  let isBoxRefused = false
  let isWrittenInstead = false
  let isBoxTimedOut = false
  let surfaces: string[] | undefined = ['desktop']
  const boxed: string[] = []
  let unplaced: string | undefined
  const panes = new Set<string>()
  const opens: { id: string; placement?: string }[] = []
  const waits = new Map<string, (closed: { origin: { kind: string }; value?: unknown }) => void>()
  const endPane = (id: string, kind: string, value?: unknown): void => {
    panes.delete(id)
    waits.get(id)?.({ origin: { kind }, ...(value === undefined ? {} : { value }) })
    waits.delete(id)
  }
  const clock = mock.clock(on, { now: 1_000_000 })

  // The store: by default a plain one the test can read and break, which
  // (as any hook that answers by itself) cannot serve a versioned read, so the
  // mod falls back to plain reads and writes. `real` is the kit's own store in
  // memory, versions and all, which the test reads only through the mod.
  if (options.store === 'real') mock.store(on, entries)
  else {
    on('store.get', (_, e) => {
      if (e.isVersioned === true) throw new Error('a hook that answers by itself has no version to give')

      return { value: stored[e.key] }
    })
    on('store.set', (_, e) => {
      if (isBroken) throw new Error('disk full')
      stored[e.key] = JSON.parse(JSON.stringify(e.value))

      return { value: undefined }
    })
    on('store.delete', (_, e) => {
      delete stored[e.key]

      return { value: undefined }
    })
    on('store.keys', () => ({ value: Object.keys(stored) }))
  }
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__hac__${e.name}` } }))
  // A pane as the engine keeps it: an open with `wait` answers at its close,
  // with whose close it was and the value that close carried.
  on('ui.open', (_, e) => {
    if (unplaced !== undefined) return { value: { isPlaced: false as const, reason: unplaced } }
    panes.add(e.id)
    opens.push({ id: e.id, ...(e.placement === undefined ? {} : { placement: e.placement }) })
    if (e.wait !== true) return { value: { isPlaced: true as const } }

    return new Promise<never>(resolve => {
      waits.set(e.id, closed => resolve({ value: { isPlaced: true, ...closed } } as never))
    })
  })
  on('ui.close', (_, e) => {
    const closing = e as unknown as { id: string; value?: unknown; origin?: { kind: string } }
    endPane(closing.id, closing.origin?.kind ?? 'plugin', closing.value)

    return { value: undefined }
  })
  on('ui.invalidate', () => ({ value: undefined }))
  on('ui.toast', (_, e) => {
    if (typeof e.text === 'string') toasts.push(e.text)

    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: options.root ?? '/proj' }))
  on('session.repo', () => ({ value: options.repo === undefined ? null : { root: options.repo, remote: null, internal: false, name: null } }))
  on('session.id', () => ({ value: 'sess-1' }))
  on('session.receive', (_, e) => ({ text: e.text }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  on('session.surfaces', () => {
    if (surfaces === undefined) throw new Error('no surfaces')

    return { value: surfaces as never }
  })
  // The engine beneath: the built-in question box answers with its first option.
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    const questions = (e as unknown as { questions: { question: string; options: { label: string }[] }[] }).questions
    boxed.push(questions.map(q => q.question).join())
    if (isBoxRefused) throw new Error('The user dismissed the question')

    return {
      result: {
        questions,
        answers: Object.fromEntries(questions.map(q => [q.question, isWrittenInstead ? WROTE_INSTEAD : (q.options[0]?.label ?? '7')])),
        ...(isBoxTimedOut ? { afkTimeoutMs: 60_000 } : {}),
      },
    } as never
  })
  on('tool.offer', () => ({ isOffered: true }))
  on('prompt.submit', (_, e) => {
    prompts.push(e.text)
    contexts.push((e as { context?: readonly string[] }).context)

    return { text: e.text }
  })
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'You are Claude.', scope: 'shared' }] }))
  on('prompt.context', (_, e) => ({ blocks: e.blocks }))
  on('ui.render', { component: 'ToolUse' }, ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>row</Text>
  })

  return {
    stored,
    toasts,
    prompts,
    contexts,
    clock,
    boxed,
    breakStore: () => void (isBroken = true),
    refuseBox: () => void (isBoxRefused = true),
    writeInstead: () => void (isWrittenInstead = true),
    timeOutBox: () => void (isBoxTimedOut = true),
    setSurfaces: next => void (surfaces = next),
    panes,
    opens,
    closePane: (id, kind) => endPane(id, kind),
    setPlacing: (next, reason = 'no-surface: no surface is attached') => void (unplaced = next ? undefined : reason),
  }
}

export const OPTIONS = [
  { label: 'Substack', icon: '📰', summary: 'Hosted, zero upkeep', detail: 'Substack keeps the archive.', meters: { effort: 1, risk: 2 } },
  { label: 'Own site', icon: '🏠', summary: 'Full control', detail: 'You host the archive.', meters: { effort: 4, risk: 3 } },
  { label: 'Both', icon: '🔁', summary: 'Mirror everything', detail: 'Post twice.', meters: { effort: 5, risk: 1 }, risky: true },
]

export const ASK = { title: 'Newsletter archive', decisions: [{ prompt: 'Where should it live?', options: OPTIONS }] }

// A mod's own tool answers in text: the engine refuses any other result.
export type Asked = { result?: string; deny?: string }

/** The input with a door on every decision, two-way where a test names none: HAC refuses a call without one. */
export const withDoors = (input: object): object => {
  const { decisions } = input as { decisions?: unknown }

  return Array.isArray(decisions) ? { ...input, decisions: decisions.map(d => (d !== null && typeof d === 'object' ? { ...d, door: (d as { door?: string }).door ?? 'two-way' } : d)) } : input
}

/** Starts a `decide` call as the engine would and lets it reach its wait. */
export async function ask($: Engine, w: World, input: object = ASK, id = 'tu1'): Promise<{ call: Promise<Asked> }> {
  const call = $.tool.run({ tool: DECIDE, tool_use_id: id, ...withDoors(input) } as never) as unknown as Promise<Asked>
  call.catch(() => undefined)
  await w.clock.settle()

  // Wrapped: an async function that returned the promise itself would wait for the answer.
  return { call }
}

/** The tool call's row as a surface draws it. */
export function row(id: string, surface: (typeof SURFACES)[number], output?: unknown, tool = DECIDE) {
  return {
    plugin: PLUGIN,
    component: 'ToolUse',
    requestId: id,
    surface,
    props: {
      tool_use_id: id,
      tool,
      input: {},
      isRunning: output === undefined,
      isErrored: false,
      isInterrupted: false,
      ...(output === undefined ? {} : { output }),
    },
  } as const
}

export const record = (w: World): { id: string; status: string; value: unknown; by: string; note?: string; via: string }[] => {
  const key = Object.keys(w.stored).find(k => k.startsWith('record:'))

  return key === undefined ? [] : (w.stored[key] as never)
}

export const QUESTION = {
  question: 'Which?',
  header: 'Pick one',
  multiSelect: false,
  options: [
    { label: 'A', description: 'The first way' },
    { label: 'B', description: 'The second way' },
  ],
}

export type Boxed = { result?: { questions: unknown[]; answers: Record<string, string> } }

/** Starts a call of the built-in question tool as the model's would run. */
export async function askBox($: Engine, w: World, questions: object[] = [QUESTION], id = 'ask1'): Promise<{ call: Promise<Boxed> }> {
  const call = $.tool.call({ tool: 'AskUserQuestion', tool_use_id: id, questions } as never) as unknown as Promise<Boxed>
  call.catch(() => undefined)
  await w.clock.settle()

  return { call }
}

/** A question's own pane as a surface draws it, in the seat named. */
export const questionPane = (
  id: string,
  placement: 'dock' | 'widget' = 'dock',
  surface: (typeof SURFACES)[number] = 'desktop',
) => ({ ...PANE, requestId: `hac-q-${id}`, surface, props: { ...PANE.props, title: 'Question', placement } }) as const

/** The store key of the record for the test's project folder, `/proj`. */
export const RECORD_KEY = (() => {
  let hash = 5381
  for (const c of '/proj') hash = ((hash * 33) ^ c.charCodeAt(0)) >>> 0

  return `record:proj-${hash.toString(36)}`
})()

/** What the engine puts in a question box's answer when the person sent a message instead. */
export const WROTE_INSTEAD = '[User did not answer this question — they sent a message instead. Treat that message as their response; do not re-ask.]'

/** A record entry as the mod stores it. */
export const entry = (id: string, over: Record<string, unknown> = {}, decision: Record<string, unknown> = {}) => ({
  id,
  at: 1000,
  sessionId: 'sess-1',
  title: 'Archive',
  decision: {
    id: 'd1',
    kind: 'cards',
    prompt: 'Where?',
    door: 'two-way',
    options: [
      { id: 'o1', label: 'Substack' },
      { id: 'o2', label: 'Own site' },
      { id: 'o3', label: 'Both' },
    ],
    ...decision,
  },
  value: 'o1',
  by: 'user',
  via: 'hac',
  status: 'decided',
  history: [],
  ...over,
})

/** The band above the prompt as a surface asks for the mod's row. */
export const BAND = {
  plugin: PLUGIN,
  component: 'AbovePrompt',
  requestId: 'band',
  surface: 'desktop',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 10 } },
} as const
