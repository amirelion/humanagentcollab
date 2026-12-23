import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
  type CallToolResult,
} from '@modelcontextprotocol/sdk/types.js'
import {
  addEntries,
  BUILT_IN,
  changeEntry,
  cleanProject,
  DECIDE_SCHEMA,
  DECISIONS_SCHEMA,
  DISLIKE_REASONS,
  entryLine,
  exportDecisionLogMarkdown,
  HacStore,
  hintFor,
  LOOK_SCHEMA,
  matchesQuery,
  NO_PATTERNS,
  normalize,
  quoted,
  retally,
  reworkText,
  setRemovedIn,
  SETTINGS_SCHEMA,
  standing,
  summarize,
  SWATCHES,
  tally,
  untally,
  usualSpot,
  type Answer,
  type By,
  type Json,
  type Request,
  type StoreData,
} from './core'
import { isGuarded } from './guard'
import { ICONS } from './icons'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const APP_URI = 'ui://hac/app.html'
const APP_HTML_PATH = process.env.HAC_APP_HTML || path.resolve(__dirname, '../ui/app.html')

function resolveDataDir(): string {
  for (let i = 0; i < process.argv.length; i++) {
    const arg = process.argv[i]!
    if (arg === '--data-dir' && process.argv[i + 1]) return process.argv[i + 1]!
    if (arg.startsWith('--data-dir=')) return arg.slice('--data-dir='.length)
  }
  return path.join(process.env.HOME || '/tmp', '.gemini', 'config', 'plugin-data', 'hac')
}

const store = new HacStore(resolveDataDir())

function buildHints(data: StoreData, req?: Request): { hints: Record<string, string>; spots: Record<string, number> } {
  const hints: Record<string, string> = {}
  const spots: Record<string, number> = {}
  if (!req || !data.settings.patterns) return { hints, spots }
  for (const d of req.decisions) {
    const h = hintFor(data.patterns, d)
    if (h) hints[d.id] = h
    const s = usualSpot(data.patterns, d)
    if (s !== undefined) spots[d.id] = s
  }
  return { hints, spots }
}

function projectListOf(data: StoreData): string[] {
  const set = new Set<string>()
  for (const e of data.entries) set.add(e.project || 'default')
  if (data.pending?.project) set.add(data.pending.project)
  if (set.size === 0) set.add('default')
  return [...set].sort((a, b) => (a === 'default' ? -1 : b === 'default' ? 1 : a.localeCompare(b)))
}

function statePayload(data: StoreData, mode: 'decide' | 'panel', initialTab?: string, request?: Request | null) {
  // null: the request asked for is gone, and another conversation's must not take its place.
  const activeReq = request === null ? undefined : (request ?? data.pending)
  const { hints, spots } = buildHints(data, activeReq)
  return {
    mode,
    initialTab: initialTab ?? (mode === 'decide' ? 'decide' : activeReq && !activeReq.answeredAt ? 'decide' : 'record'),
    request: activeReq ?? null,
    hints,
    spots,
    projects: projectListOf(data),
    settings: data.settings,
    builtInLooks: BUILT_IN,
    swatches: SWATCHES,
    dislikeReasons: DISLIKE_REASONS,
    entries: standing(data.entries),
    patterns: data.patterns,
  }
}

const server = new Server(
  { name: 'hac', version: '1.1.2' },
  { capabilities: { tools: {}, resources: {} } },
)

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: APP_URI,
      name: 'HumanAgentCollab',
      description: 'Interactive visual decision cards, switches, sliders, dials, 2x2 maps, stack-rank, budget split, record, looks, and settings.',
      mimeType: 'text/html;profile=mcp-app',
      _meta: {
        ui: { prefersBorder: false },
        'com.google.antigravity/ui': { scrollable: false },
      },
    },
  ],
}))

server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
  if (req.params.uri !== APP_URI) {
    throw new Error(`Unknown resource: ${req.params.uri}`)
  }
  const html = fs.readFileSync(APP_HTML_PATH, 'utf8')
  return {
    contents: [
      {
        uri: APP_URI,
        mimeType: 'text/html;profile=mcp-app',
        text: html,
        _meta: {
          ui: { prefersBorder: false },
          'com.google.antigravity/ui': { scrollable: false },
        },
      },
    ],
  }
})

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'decide',
      title: 'Ask User Visually (HAC)',
      description:
        'Render visual decision controls inline (cards with effort/cost/risk meters, switches, sliders, dials, 2x2 trade-off maps, stack-rank lists, or budget/allocation splits) so the user can decide with a click. After calling this tool, stop your turn and wait for the user to click their answer.',
      inputSchema: DECIDE_SCHEMA,
      _meta: {
        ui: { resourceUri: APP_URI },
      },
    },
    {
      name: 'open_hac',
      title: 'HAC',
      description: 'Open the HumanAgentCollab panel showing the current decision, decision record, looks, and settings.',
      inputSchema: {
        type: 'object',
        properties: {
          tab: { type: 'string', enum: ['decide', 'record', 'looks', 'settings'] },
        },
      },
      _meta: {
        ui: { resourceUri: APP_URI },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'HAC' },
            { type: 'global', title: 'HAC' },
          ],
        },
      },
    },
    {
      name: 'decisions',
      title: 'Read HAC Decision Record',
      description: 'Read past decisions (optionally filtered by project/status/query or exported as Markdown), user decision habits, or feedback tallies.',
      inputSchema: DECISIONS_SCHEMA,
    },
    {
      name: 'look',
      title: 'Save Custom HAC Look',
      description: 'Create or update a custom color look for HumanAgentCollab cards and badges.',
      inputSchema: LOOK_SCHEMA,
    },
    {
      name: 'settings',
      title: 'Update HAC Settings',
      description: 'Update HumanAgentCollab settings: on/off, card text density (minimal/standard/full), tone (1-5), look, or habits.',
      inputSchema: SETTINGS_SCHEMA,
    },
    // App-only tools
    {
      name: 'app_get_state',
      description: 'Fetch latest HAC store state (optionally pinned to a specific reqId for inline chat widgets).',
      inputSchema: {
        type: 'object',
        properties: {
          reqId: { type: 'string' },
          mode: { type: 'string', enum: ['decide', 'panel'] },
        },
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    {
      name: 'app_submit_answers',
      description: 'Save user answers to the active HAC decision request.',
      inputSchema: {
        type: 'object',
        required: ['reqId', 'answers'],
        properties: {
          reqId: { type: 'string' },
          answers: { type: 'array', items: { type: 'object' } },
        },
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    {
      name: 'app_change_entry',
      description: 'Change an earlier decision entry and keep history.',
      inputSchema: {
        type: 'object',
        required: ['id', 'value'],
        properties: {
          id: { type: 'string' },
          value: {},
          by: { type: 'string' },
        },
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    {
      name: 'app_rate_entry',
      description: 'Record thumbs up or down feedback on a decision entry.',
      inputSchema: {
        type: 'object',
        required: ['id', 'vote'],
        properties: {
          id: { type: 'string' },
          vote: { type: 'string', enum: ['up', 'down'] },
          reasons: { type: 'array', items: { type: 'string' } },
        },
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    {
      name: 'app_remove_entry',
      description: 'Soft-remove or restore a decision entry.',
      inputSchema: {
        type: 'object',
        required: ['id', 'removed'],
        properties: { id: { type: 'string' }, removed: { type: 'boolean' } },
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    {
      name: 'app_clear_record',
      description: 'Clear recorded decisions (all or for a specific project).',
      inputSchema: {
        type: 'object',
        properties: { project: { type: 'string' } },
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    {
      name: 'app_update_settings',
      description: 'Update HAC settings from the Settings tab.',
      inputSchema: SETTINGS_SCHEMA,
      _meta: { ui: { visibility: ['app'] } },
    },
    {
      name: 'app_save_look',
      description: 'Create or update a custom look from the Looks tab.',
      inputSchema: LOOK_SCHEMA,
      _meta: { ui: { visibility: ['app'] } },
    },
    {
      name: 'app_delete_look',
      description: 'Delete a custom look.',
      inputSchema: {
        type: 'object',
        required: ['name'],
        properties: { name: { type: 'string' } },
      },
      _meta: { ui: { visibility: ['app'] } },
    },
  ],
}))

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const args = (req.params.arguments ?? {}) as Record<string, unknown>
  try {
    return store.locked(() => runTool(req.params.name, args))
  } catch (err) {
    return { isError: true, content: [{ type: 'text', text: `HAC could not read or save its data: ${(err as Error).message}` }] }
  }
})

// Runs while the store is locked (see HacStore.locked), so it must not be async.
function runTool(name: string, args: Record<string, unknown>): CallToolResult {

  if (name === 'decide') {
    const data = store.read()
    if (!data.settings.enabled) {
      return {
        content: [{ type: 'text', text: 'HAC is currently turned off. State your options concisely in plain text.' }],
      }
    }
    const now = Date.now()
    const reqId = `req-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    const parsed = normalize(args, now, reqId, 'default')
    if ('error' in parsed) {
      return { isError: true, content: [{ type: 'text', text: `Invalid decide input: ${parsed.error}` }] }
    }
    data.pending = parsed.request
    data.requests[reqId] = parsed.request
    // Trim stored requests to newest 30
    const allReqs = Object.values(data.requests).sort((a, b) => b.startedAt - a.startedAt).slice(0, 30)
    data.requests = Object.fromEntries(allReqs.map(r => [r.reqId, r]))
    store.write(data)
    const count = parsed.request.decisions.length
    return {
      content: [
        {
          type: 'text',
          text: `Visual decision panel ${quoted(parsed.request.title)} rendered for the user (${count} decision${count === 1 ? '' : 's'}, project: ${parsed.request.project}). Stop here and wait for the user's click — their choice will arrive as the next message.`,
        },
      ],
      structuredContent: statePayload(data, 'decide', 'decide', parsed.request),
    }
  }

  if (name === 'open_hac') {
    const data = store.read()
    const tab = typeof args.tab === 'string' ? args.tab : undefined
    return {
      content: [{ type: 'text', text: `Opened HumanAgentCollab (${data.entries.filter(e => e.status !== 'removed').length} recorded decisions across ${projectListOf(data).length} project(s), look: ${data.settings.look}, text: ${data.settings.text}, tone: ${data.settings.tone}/5).` }],
      structuredContent: statePayload(data, 'panel', tab),
    }
  }

  if (name === 'decisions') {
    const data = store.read()
    let live = standing(data.entries).filter(e => e.status !== 'removed')
    const projectFilter = typeof args.project === 'string' && args.project.trim() !== '' ? cleanProject(args.project) : undefined
    if (projectFilter) live = live.filter(e => (e.project || 'default') === projectFilter)

    if (args.feedback === true) {
      let up = 0
      let down = 0
      const reasons: Record<string, number> = {}
      const lastDislikes: string[] = []
      for (const e of live) {
        if (!e.feedback) continue
        if (e.feedback.vote === 'up') up++
        else {
          down++
          for (const r of e.feedback.reasons ?? []) reasons[r] = (reasons[r] ?? 0) + 1
          if (lastDislikes.length < 10) {
            lastDislikes.push(`${e.id} ${quoted(e.decision.prompt)}: ${(e.feedback.reasons ?? ['unspecified']).join(', ')}`)
          }
        }
      }
      const lines = [
        `Feedback: ${up} up, ${down} down.`,
        Object.keys(reasons).length > 0
          ? `Dislike reasons: ${Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} (${n})`).join(', ')}`
          : 'No dislike reasons recorded.',
        ...lastDislikes.map(l => `- ${l}`),
      ]
      return { content: [{ type: 'text', text: lines.join('\n') }] }
    }

    let list = live
    if (typeof args.status === 'string') list = list.filter(e => e.status === args.status)
    if (typeof args.query === 'string' && args.query.trim() !== '') {
      list = list.filter(e => matchesQuery(e, args.query as string))
    }
    const limit = typeof args.limit === 'number' && args.limit > 0 ? Math.min(100, args.limit) : 30
    const shown = list.slice(0, limit)

    if (args.format === 'markdown') {
      return { content: [{ type: 'text', text: exportDecisionLogMarkdown(shown, projectFilter ?? 'All projects') }] }
    }

    const pct = (a: number, b: number) => Math.round((a / b) * 100)
    const habits: string[] = []
    if (data.settings.patterns && data.patterns.asked >= 8) {
      if (data.patterns.picks >= 4) habits.push(`follows agent pick ${pct(data.patterns.followedPick, data.patterns.picks)}%`)
      if (data.patterns.riskSeen >= 4) habits.push(`picks lowest risk ${pct(data.patterns.lowerRisk, data.patterns.riskSeen)}%`)
      if (data.patterns.effortSeen >= 4) habits.push(`picks lowest effort ${pct(data.patterns.lowerEffort, data.patterns.effortSeen)}%`)
    }
    const damaged = store.damagedCopies()
    const header =
      `HAC settings: enabled=${data.settings.enabled}, text=${data.settings.text}, tone=${data.settings.tone}/5, look=${data.settings.look}.` +
      (habits.length ? `\nHabits (${data.patterns.asked} decisions): ${habits.join('; ')}.` : '') +
      (damaged.length ? `\nA data file could not be read, so HAC started a new one. Tell the user; the old one is kept next to it as ${damaged.join(', ')}.` : '')
    const body = shown.length === 0 ? 'No matching decisions recorded yet.' : shown.map(entryLine).join('\n')
    return { content: [{ type: 'text', text: `${header}\n\n${body}` }] }
  }

  if (name === 'look' || name === 'app_save_look') {
    const res = store.saveLook(args)
    if ('error' in res) return { isError: true, content: [{ type: 'text', text: res.error }] }
    const data = store.read()
    return {
      content: [{ type: 'text', text: `Saved look "${res.name}"${args.use !== false ? ' and switched to it' : ''}.` }],
      structuredContent: statePayload(data, 'panel', 'looks'),
    }
  }

  if (name === 'settings' || name === 'app_update_settings') {
    const data = store.read()
    if (typeof args.enabled === 'boolean') data.settings.enabled = args.enabled
    if (args.text === 'minimal' || args.text === 'standard' || args.text === 'full') data.settings.text = args.text
    if (typeof args.tone === 'number' && args.tone >= 1 && args.tone <= 5) {
      data.settings.tone = Math.round(args.tone) as 1 | 2 | 3 | 4 | 5
    }
    if (typeof args.look === 'string') data.settings.look = args.look
    if (typeof args.patterns === 'boolean') data.settings.patterns = args.patterns
    store.write(data)
    return {
      content: [{ type: 'text', text: `Updated HAC settings: enabled=${data.settings.enabled}, text=${data.settings.text}, tone=${data.settings.tone}/5, look=${data.settings.look}, patterns=${data.settings.patterns}.` }],
      structuredContent: statePayload(data, 'panel', 'settings'),
    }
  }

  if (name === 'app_get_state') {
    const data = store.read()
    const reqId = typeof args.reqId === 'string' && args.reqId !== '' ? args.reqId : undefined
    const mode = args.mode === 'decide' ? 'decide' : 'panel'
    // If an inline widget requests its own pinned reqId, NEVER substitute another thread's pending request
    const reqObj = reqId ? data.requests[reqId] : data.pending
    return {
      content: [{ type: 'text', text: 'ok' }],
      structuredContent: statePayload(data, mode, undefined, reqObj ?? null),
    }
  }

  if (name === 'app_submit_answers') {
    const data = store.read()
    const reqId = String(args.reqId ?? '')
    const reqObj = data.requests[reqId] ?? (data.pending?.reqId === reqId ? data.pending : undefined)
    if (!reqObj) {
      return { isError: true, content: [{ type: 'text', text: 'Decision request not found.' }] }
    }
    const answers = (args.answers as Answer[]) ?? []
    const handedBack = reqObj.decisions.find(
      d => isGuarded(d) && answers.some(a => a.id === d.id && (a.by === 'agent' || a.by === 'parked')),
    )
    if (handedBack) {
      return { isError: true, content: [{ type: 'text', text: `Only the user can settle ${quoted(handedBack.prompt)}: it is hard to undo, or the pick is risky.` }] }
    }
    const now = Date.now()
    reqObj.answeredAt = now
    reqObj.answers = answers
    data.entries = addEntries(data.entries, reqObj, answers, now)
    data.patterns = tally(data.patterns, reqObj, answers)
    data.requests[reqId] = reqObj
    if (data.pending?.reqId === reqId) data.pending = reqObj
    store.write(data)
    const projPrefix = reqObj.project && reqObj.project !== 'default' ? ` [${reqObj.project}]` : ''
    const summaryText = `HAC decision (${quoted(reqObj.title)}${projPrefix}):\n${summarize(reqObj, answers)}`
    const createdIds = data.entries.slice(0, answers.length).map(e => ({ decisionId: e.decision.id, entryId: e.id }))
    return {
      content: [{ type: 'text', text: summaryText }],
      structuredContent: {
        ...statePayload(data, 'decide', 'decide', reqObj),
        summaryText,
        createdIds,
      },
    }
  }

  if (name === 'app_change_entry') {
    const data = store.read()
    const id = String(args.id ?? '')
    const existing = data.entries.find(e => e.id === id)
    if (!existing) return { isError: true, content: [{ type: 'text', text: `Entry ${id} not found.` }] }
    const fromVal = existing.value
    const toVal = args.value as Json
    const by = (typeof args.by === 'string' ? args.by : 'user') as By
    data.entries = changeEntry(data.entries, id, toVal, by, Date.now())
    store.write(data)
    const msg = reworkText(existing, fromVal, toVal)
    return {
      content: [{ type: 'text', text: msg }],
      structuredContent: { ...statePayload(data, 'panel', 'record'), reworkMessage: msg },
    }
  }

  if (name === 'app_rate_entry') {
    const data = store.read()
    const id = String(args.id ?? '')
    const vote = args.vote === 'down' ? 'down' : 'up'
    const reasons = Array.isArray(args.reasons) ? args.reasons.map(String) : undefined
    data.entries = data.entries.map(e =>
      e.id === id ? { ...e, feedback: { vote, reasons: vote === 'down' ? reasons : undefined, at: Date.now() } } : e,
    )
    store.write(data)
    return {
      content: [{ type: 'text', text: 'Rated' }],
      structuredContent: statePayload(data, 'panel'),
    }
  }

  if (name === 'app_remove_entry') {
    const data = store.read()
    const id = String(args.id ?? '')
    const removed = args.removed === true
    const res = setRemovedIn(data.entries, id, removed)
    data.entries = res.list
    if (res.moved) {
      data.patterns = removed ? untally(data.patterns, res.moved) : retally(data.patterns, res.moved)
    }
    store.write(data)
    return {
      content: [{ type: 'text', text: removed ? 'Removed' : 'Restored' }],
      structuredContent: statePayload(data, 'panel', 'record'),
    }
  }

  if (name === 'app_clear_record') {
    const data = store.read()
    const proj = typeof args.project === 'string' && args.project !== '__all__' ? args.project : undefined
    if (proj) {
      const removedEntries = data.entries.filter(e => (e.project || 'default') === proj)
      data.entries = data.entries.filter(e => (e.project || 'default') !== proj)
      for (const e of removedEntries) {
        if (e.status !== 'removed') data.patterns = untally(data.patterns, e)
      }
    } else {
      data.entries = []
      data.patterns = { ...NO_PATTERNS, sliders: {} }
      store.clearDamagedCopies()
    }
    // Answered questions hold the answers and notes too. One still waiting in a conversation stays.
    const isCleared = (r: Request): boolean => r.answeredAt !== undefined && (proj === undefined || (r.project || 'default') === proj)
    data.requests = Object.fromEntries(Object.entries(data.requests).filter(([, r]) => !isCleared(r)))
    if (data.pending && isCleared(data.pending)) data.pending = undefined
    store.write(data)
    return {
      content: [{ type: 'text', text: 'Cleared record' }],
      structuredContent: statePayload(data, 'panel', 'record'),
    }
  }

  if (name === 'app_delete_look') {
    const data = store.read()
    const lookName = String(args.name ?? '')
    if (Object.hasOwn(data.settings.themes, lookName)) {
      delete data.settings.themes[lookName]
      if (data.settings.look === lookName) data.settings.look = 'colorful'
      store.write(data)
    }
    return {
      content: [{ type: 'text', text: 'Deleted look' }],
      structuredContent: statePayload(data, 'panel', 'looks'),
    }
  }

  return { isError: true, content: [{ type: 'text', text: `Unknown tool: ${name}` }] }
}

void ICONS

const transport = new StdioServerTransport()
await server.connect(transport)
