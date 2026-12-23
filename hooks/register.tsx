import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderElement, ToolCallResult } from 'claude-code'

import type { Answer, HacHandoff, Decision, Json, Level, PanelView, Pending, Request, Settings } from '../types'
import {
  DECIDE,
  DECISIONS,
  LOOK,
  DEFAULTS,
  FIRST_VIEW,
  NO_PENDING,
  PANE,
  PANEL_SHAPE,
  PENDING_SHAPE,
  QUESTION_PANE,
  SETTINGS_SHAPE,
  TITLE,
  paneFor,
} from './atoms'
import { controls } from './controls/index'
import type { El } from './controls/index'
import { kids } from './controls/types'
import { drawRequest } from './decision'
import { dislikes, drawThumbs, feedbackSummary, loadFeedback } from './feedback'
import { exportMarkdown, logForClaude } from './export'
import { addEntries, current, entryLine, initialValue, matchesQuery, normalize, partsOf, shapeOf, shownLine, snap, summarize, tally, untyped } from './model'
import { drawPanel } from './panel'
import { drawRecord } from './record'
import { notes, section } from './prompt'
import { BUILT_IN, MAX_THEMES, cleanLook, cleanName, isBuiltIn, lookFor, themeOf } from './looks'
import { DECIDE_SCHEMA, DECISIONS_SCHEMA, LOOK_SCHEMA } from './schema'
import { fromAsk, fromAskResult, fromBox, fromHandedAsk, isWrittenInstead, toAsk, toAskInput, toAskResult, unlessAway } from './takeover'
import type { AskQuestion } from './takeover'
import {
  loadPatterns,
  adoptOwnRecord,
  changeRecord,
  loadRecord,
  markRun,
  readRecord,
  loadSettings,
  noteFolder,
  projectKey,
  projectName,
  savePatterns,
  saveSettings,
} from './store'

const settingsAtom = atom({ plugin: 'hac', key: 'settings' } as const, DEFAULTS, SETTINGS_SHAPE)
const panelAtom = atom({ plugin: 'hac', key: 'panel' } as const, FIRST_VIEW, PANEL_SHAPE)
const pendingAtom = atom({ plugin: 'hac', key: 'pending' } as const, NO_PENDING, PENDING_SHAPE)
// Where the person's last message came from: `bridge` is a phone or the web.
const originAtom = atom({ plugin: 'hac', key: 'origin' } as const, 'composer')
// False where nobody can be asked (a headless run): there a refused question is nobody's no.
const interactiveAtom = atom({ plugin: 'hac', key: 'interactive' } as const, true)
// Whether anyone can see what HAC draws. The desktop app runs its sessions
// headless too, so `isInteractive` alone cannot tell: a screen that has shown
// this session can, and a question that finds no screen and no keyboard
// (a `-p` run, an SDK host that draws nowhere) makes HAC step aside.
const UNKNOWN: 'unknown' | 'seen' | 'none' = 'unknown'
const screenAtom = atom({ plugin: 'hac', key: 'screen' } as const, UNKNOWN)
// The notes this conversation last carried: they ride with the messages, and only when they change.
const notesSentAtom = atom({ plugin: 'hac', key: 'notesSent' } as const, null as string | null)
const NOTES = 'HAC notes'
// What the conversation holds after a folder move: nothing the new folder's notes equal.
const MOVED_NOTES = '\u0000moved'
// What closes a waiting question when the person turns up on the phone.
const MOVED = 'phone'

// A phone or web client shows nothing a mod draws (seen live, and in the
// platform's own notes): only Claude's standard question reaches it.
// Requests handed to Claude to ask with the built-in question tool: its
// answer, when it comes, belongs to the request here.
const NO_HANDOFF: HacHandoff[] = []
const handoffAtom = atom({ plugin: 'hac', key: 'handoff' } as const, NO_HANDOFF, { shape: 'handoff-1' })
const HANDED = {
  phone: 'The user is on the phone or the web, where HAC cannot draw',
  away: "The desktop app's screen is not showing this conversation right now, and this decision is hard to undo, so it needs its descriptions",
}
const HAND_ON =
  'so nothing has been asked yet. Ask it now with the AskUserQuestion tool, passing exactly the questions given as JSON on the last line. The answer is saved to the decision record when it comes back. Do not call this tool again for it.'
const AWAY = 'the user is writing from the phone or the web, where HAC cannot draw'
const isAway = (settings: Settings, origin: string): boolean =>
  settings.phone === 'on' || (settings.phone !== 'off' && origin === 'bridge')

// The desktop app's screen leaves the session and comes back (seen live: it is
// gone for seconds to a minute at a time), so a question that finds none waits
// this long for it before asking in the engine's own dialog instead.
const ATTACH_WAIT_MS = 500
const ATTACH_TRIES = 14
// What a hook keeps of its own time after waiting for a screen.
const SPARE_MS = 3000
const DISMISSED =
  'The user dismissed the question without answering. Do not ask it again unless they bring it up; go on with what does not depend on it, and say what is blocked.'

const CLOSED =
  'The question was closed before the user answered: the turn was interrupted or the mod reloaded. Nothing was recorded. Ask again only if the answer is still needed.'
const WROTE =
  'The user did not answer: they sent a message instead. Nothing was recorded. Treat that message as their response; do not ask again unless it asks for the question.'
const notShown = (reason: string): string =>
  `HAC could not show this question here (${reason}). Ask it with the AskUserQuestion tool, or in plain text, instead.`
const NOBODY =
  'Nobody can see questions in this run: no screen shows it and nobody is at a keyboard. Nothing was recorded. Do not call this tool again in this run; state the options in plain text and go on with what does not depend on the answer.'

/** True where nobody can see what HAC draws: no keyboard, no screen now, and none that ever showed this session. */
async function nobodyCanSee($: EngineInterface): Promise<boolean> {
  if ((await read($, interactiveAtom)) || (await read($, screenAtom)) === 'seen') return false
  const surfaces = await $.session.surfaces().catch(() => undefined)

  return surfaces !== undefined && surfaces.length === 0
}

/** Whether HAC's tools and instructions are offered: on, and not stepped aside for want of a screen. */
async function isOffered($: EngineInterface): Promise<boolean> {
  return (await read($, settingsAtom)).enabled && (await read($, screenAtom)) !== 'none'
}

const isAnswers = (value: unknown): value is Answer[] =>
  Array.isArray(value) && value.every(a => a !== null && typeof a === 'object' && typeof (a as Answer).id === 'string')

// What a hook may still spend waiting: its own time left, and its dispatch's signal.
const spareOf = (next: { budget?: { remainingMs: number }; signal?: AbortSignal }): { ms: number; signal?: AbortSignal } => ({
  ms: next.budget?.remainingMs ?? Infinity,
  ...(next.signal === undefined ? {} : { signal: next.signal }),
})

// How a request ended.
type Outcome =
  | { kind: 'refused'; error: string }
  | { kind: 'not-shown'; reason: string }
  | { kind: 'nobody' }
  | { kind: 'closed' }
  | { kind: 'wrote' }
  | { kind: 'handed'; why: 'phone' | 'away'; questions: AskQuestion[] }
  | { kind: 'answered'; request: Request; answers: Answer[]; recorded: string[] }

/** What Claude should know of the record and the person's ways now; undefined while off or with nothing to say. */
async function currentNotes($: EngineInterface): Promise<string | undefined> {
  const settings = await read($, settingsAtom)
  if (!settings.enabled) return undefined
  const record = current(await loadRecord($, await projectKey($)))

  return notes(settings, record.slice(0, 10), record.length, await loadPatterns($), dislikes(await loadFeedback($)))
}

/** Leaves a request to Claude to ask with the built-in question, and remembers it for the answer. */
async function handOver($: EngineInterface, request: Request, questions: AskQuestion[], why: 'phone' | 'away'): Promise<Outcome> {
  const texts = questions.map(q => q.question)
  // A newer hand-over of the same question replaces one Claude never asked.
  await update($, handoffAtom, list => [
    ...list.filter(h => !h.questions.some(q => texts.includes(q))).slice(-4),
    { request, questions: texts },
  ])

  return { kind: 'handed', why, questions }
}

/**
 * Shows a request and waits for the person, however long they take, then
 * records what they answered. The wait is a pane opened with `wait`: the
 * engine holds the call while it is open and counts none of that against the
 * call's budget (a timer or a promise of the module's own would run out in
 * seconds). `settle` closes the pane with the answers; the person closing it
 * dismisses the question; a turn cut short or a reload closes it with nothing.
 */
async function askPerson(
  $: EngineInterface,
  input: Record<string, unknown>,
  // What the calling hook may still spend on waiting, and what ends its wait early.
  spare: { ms: number; signal?: AbortSignal } = { ms: Infinity },
): Promise<Outcome> {
  const settings = await loadSettings($)
  const now = await $.clock.now()
  const reqId =
    typeof input.reqId === 'string' && input.reqId !== ''
      ? input.reqId
      : typeof input.tool_use_id === 'string' && input.tool_use_id !== ''
        ? input.tool_use_id
        : `r${now.toString(36)}`
  const made = normalize(input, now, reqId)
  if ('error' in made) return { kind: 'refused', error: made.error }
  const { request } = made

  // On a phone or the web nothing drawn here shows: Claude asks with the
  // built-in question, which does reach it, from questions made here.
  if (isAway(settings, await read($, originAtom))) {
    const questions = request.via === 'standard-box' ? undefined : toAskInput(request)
    if (questions === undefined) return { kind: 'not-shown', reason: AWAY }
    return handOver($, request, questions, 'phone')
  }

  // Nobody to wait for: said at once, and HAC's tools and instructions step
  // aside until a screen shows this session.
  if (await nobodyCanSee($)) {
    await update($, screenAtom, () => 'none' as const)
    $.ui.invalidate('tool.offer')

    return { kind: 'nobody' }
  }

  const fresh: Pending = { request, draft: {}, notes: {}, assumptions: {}, open: [], other: {}, touched: [] }
  for (const d of request.decisions) {
    const start = initialValue(d)
    if (start !== undefined) fresh.draft[d.id] = start
  }
  await update($, pendingAtom, list => [...list.filter(p => p.request.reqId !== reqId), fresh])

  const open = (): ReturnType<EngineInterface['ui']['open']> =>
    $.ui.open({
      id: paneFor(reqId),
      title: request.title,
      wait: true,
      // With the cards in the chat, the pane is only the small note that one waits.
      ...(settings.place === 'chat' ? { placement: 'widget' as const } : {}),
    })
  let closed: Awaited<ReturnType<typeof open>>
  let tries = 0
  try {
    closed = await open()
    // A screen that is away for a moment gets a few seconds to come back, out
    // of the hook's own time and never more of it than it can spare.
    const most = Math.min(ATTACH_TRIES, Math.floor((spare.ms - SPARE_MS) / ATTACH_WAIT_MS))
    while (!closed.isPlaced && closed.reason.startsWith('no-surface') && tries < most && spare.signal?.aborted !== true) {
      tries++
      await $.clock.sleep(ATTACH_WAIT_MS, spare.signal === undefined ? undefined : { signal: spare.signal })
      closed = await open()
    }
    // An open that found no screen may still leave its pane behind.
    if (!closed.isPlaced) await $.ui.close({ id: paneFor(reqId) }).catch(() => undefined)
  } finally {
    await update($, pendingAtom, list => list.filter(p => p.request.reqId !== reqId))
  }

  let answers: Answer[]
  if (!closed.isPlaced) {
    // Nowhere to draw: Claude's own question box asks it, where it can. A
    // built-in question that came in through the takeover goes back by itself.
    const questions = request.via === 'standard-box' ? undefined : toAsk(request)
    if (questions === undefined) return { kind: 'not-shown', reason: closed.reason }
    // The box shows labels alone: a choice that is hard to undo goes to Claude's
    // own question instead, which shows a line under each option.
    const full = request.decisions.some(d => d.door === 'one-way') ? toAskInput(request) : undefined
    if (full !== undefined) return handOver($, request, full, 'away')
    const said: Record<string, string> = {}
    try {
      for (const [i, q] of questions.entries()) {
        said[request.decisions[i]!.prompt] = await $.ui.ask(q.question, {
          options: q.options,
          header: q.header,
          ...(q.multiSelect ? { multiSelect: true as const } : {}),
        })
      }
      // A message sent instead of an answer is the reply: nothing goes on the record.
      if (Object.values(said).some(isWrittenInstead)) return { kind: 'wrote' }
      answers = fromBox(request, { answers: said })
      if (answers.length < request.decisions.length) return { kind: 'closed' }
    } catch {
      // Where nobody can be asked, a refusal is nobody's answer.
      if (!(await read($, interactiveAtom))) return { kind: 'closed' }
      // The box was closed without an answer: the person's no, kept on the record.
      answers = request.decisions.map(d => ({ id: d.id, value: null, by: 'dismissed' as const }))
    }
  } else if (closed.origin?.kind === 'plugin' && closed.value === MOVED) {
    // The person wrote from the phone while this waited on the desktop.
    const questions = request.via === 'standard-box' ? undefined : toAskInput(request)

    return questions === undefined ? { kind: 'closed' } : handOver($, request, questions, 'phone')
  } else if (closed.origin?.kind === 'plugin' && isAnswers(closed.value)) answers = closed.value
  else if (closed.origin?.kind === 'person') {
    answers = request.decisions.map(d => ({ id: d.id, value: null, by: 'dismissed' as const }))
  } else return { kind: 'closed' }

  const key = await projectKey($)
  const sessionId = await $.session.id()
  const at = await $.clock.now()
  const record = await changeRecord($, key, list => addEntries(list, request, answers, sessionId, at, settings.patterns))
  if (settings.patterns) await savePatterns($, tally(await loadPatterns($), request, answers))

  return {
    kind: 'answered',
    request,
    answers,
    recorded: record === undefined ? [] : record.slice(0, answers.length).map(e => e.id).reverse(),
  }
}

/**
 * What `decide` hands back: text, as the engine takes nothing else from a
 * mod's own tool. Its first line is the few words the finished row shows.
 */
function toResult(outcome: Outcome): ToolCallResult {
  if (outcome.kind === 'refused') return { deny: `${outcome.error} Fix the input and call the tool again.` }
  if (outcome.kind === 'not-shown') return { result: `Not shown\n${notShown(outcome.reason)}` }
  if (outcome.kind === 'nobody') return { result: `Not shown\n${NOBODY}` }
  if (outcome.kind === 'closed') return { result: `Closed\n${CLOSED}` }
  if (outcome.kind === 'wrote') return { result: `Not answered\n${WROTE}` }
  if (outcome.kind === 'handed') {
    const first = outcome.why === 'phone' ? 'On the phone' : 'Screen away'

    return { result: `${first}\n${HANDED[outcome.why]}, ${HAND_ON}\n${JSON.stringify({ questions: outcome.questions })}` }
  }
  const { request, answers, recorded } = outcome
  if (answers.every(a => a.by === 'dismissed')) return { result: `Dismissed\n${DISMISSED}` }

  return {
    result:
      `${shownLine(request, answers)}\n${summarize(request, answers)}` +
      (recorded.length > 0 ? `\nOn record as ${recorded.join(', ')}.` : ''),
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await markRun($)
    await update($, interactiveAtom, () => e.isInteractive !== false)
    // A keyboard, or a screen already showing the session, is someone who can see.
    const surfaces = await $.session.surfaces().catch(() => [])
    if (e.isInteractive !== false || surfaces.length > 0) await update($, screenAtom, () => 'seen' as const)
    await $.command.register({
      name: 'hac',
      description: 'HumanAgentCollab: visual decisions. Turn it on or off, open the record or settings',
      argumentHint: '[on|off|settings|record|export|feedback|phone on|off|auto|text minimal|standard|full|tone 1-5]',
    })
    await $.tool.register({
      name: 'decide',
      title: 'Decide',
      description:
        'Ask the user to make one or more decisions with visual controls (option cards, switches, sliders, dials, a 2x2 map, a ranking, a split of a budget) instead of listing options in text. Waits for their answer and returns it, with who decided: the user, you (they pressed "Decide for me"), parked, typed or dismissed. Every answer is kept in the project\'s decision record.',
      inputSchema: DECIDE_SCHEMA,
      isDeferred: false,
      isConcurrencySafe: true,
    })
    await $.tool.register({
      name: 'decisions',
      title: 'Decisions on record',
      description:
        'Read the decisions the user already made in this project (newest first), with who decided, notes, assumptions, and what was parked or superseded; or as a Markdown decision log to save or share.',
      inputSchema: DECISIONS_SCHEMA,
      // Loaded when Claude looks for it: most turns need neither this nor look.
      isDeferred: true,
      isReadOnly: true,
      isConcurrencySafe: true,
    })
    await loadSettings($)
    await adoptOwnRecord($).catch(() => undefined)
    await noteFolder($)
    // What earlier versions kept while finding out how the desktop and the phone behave.
    for (const stale of ['diag', 'diag-open', 'diag-roster', 'diag-phone']) await $.store.delete(stale).catch(() => undefined)
    // A start, or a reload of the mod, ends every wait: no call is left to
    // answer the questions that were open before it.
    await $.tool.register({
      name: 'look',
      title: 'Save a look',
      description:
        'Save a look (a color theme) for HAC that the user described, and switch to it. Give a name and only the colors that differ from the look you start from. The user fine-tunes it under Looks in the HAC panel.',
      inputSchema: LOOK_SCHEMA,
      isDeferred: true,
    })
    if ((await read($, pendingAtom)).length > 0) await update($, pendingAtom, () => [])

    return next(e)
  })

  // Off, or stepped aside for want of a screen: Claude is not shown HAC's tools.
  // A hook that fails leaves them offered, as they were.
  on('tool.offer', { tool: DECIDE }, async ($, e, next) =>
    (await isOffered($)) ? next(e) : { isOffered: false, breakPromptCache: true },
  ).catch((_, e, next) => next(e))
  on('tool.offer', { tool: DECISIONS }, async ($, e, next) =>
    (await isOffered($)) ? next(e) : { isOffered: false, breakPromptCache: true },
  ).catch((_, e, next) => next(e))
  on('tool.offer', { tool: LOOK }, async ($, e, next) =>
    (await isOffered($)) ? next(e) : { isOffered: false, breakPromptCache: true },
  ).catch((_, e, next) => next(e))

  // A screen that shows the session: HAC comes back if it had stepped aside.
  on('session.attach', async ($, e, next) => {
    try {
      const was = await read($, screenAtom)
      await update($, screenAtom, () => 'seen' as const)
      if (was === 'none') $.ui.invalidate('tool.offer')
    } catch {
      // The client attaches whatever happens here.
    }

    return next(e)
  }).catch((_, e, next) => next(e))

  on('tool.run', { tool: LOOK }, async ($, e) => {
    const input = e as unknown as Record<string, unknown>
    const settings = await loadSettings($)
    const name = cleanName(input.name)
    if (name === undefined) {
      return { deny: 'HAC: give the look a name of 1 to 24 letters, digits or spaces that is not Light, Dark or Colorful.' }
    }
    if (themeOf(settings.themes, name) === undefined && Object.keys(settings.themes).length >= MAX_THEMES) {
      return { deny: `HAC: the user already has ${MAX_THEMES} looks of their own. They delete one under Looks in the panel first.` }
    }
    const base = typeof input.base === 'string' && isBuiltIn(input.base) ? BUILT_IN[input.base] : (themeOf(settings.themes, name) ?? lookFor(settings))
    const { card: baseCard, ...rest } = base as { card?: string } & typeof base
    const look = cleanLook({
      ...rest,
      ...(input.card === 'accent' ? {} : { card: input.card ?? baseCard }),
      ...(input.text === undefined ? {} : { ink: input.text }),
      ...(input.border === undefined ? {} : { border: input.border }),
      ...(input.colors === undefined ? {} : { palette: input.colors }),
      ...(input.pick === undefined ? {} : { pick: input.pick }),
      ...(input.risk === undefined ? {} : { risk: input.risk }),
      ...(input.usual === undefined ? {} : { usual: input.usual }),
    })
    if (look === undefined) {
      return { deny: 'HAC: write every color as #RRGGBB, and give `colors` 1 to 8 of them.' }
    }
    const isUsed = input.use !== false
    await saveSettings($, now => ({ themes: { ...now.themes, [name]: look }, ...(isUsed ? { look: name } : {}) }))

    return {
      result: isUsed
        ? `Saved the look "${name}" and switched to it. The user can fine-tune it under Looks in the HAC panel.`
        : `Saved the look "${name}". It is listed under Looks in the HAC panel.`,
    }
  }).catch(() => ({ result: 'HAC ran into an error and saved no look. The user can make one under Looks in the HAC panel.' }))

  on('tool.run', { tool: DECIDE }, async ($, e, next) =>
    toResult(await askPerson($, e as unknown as Record<string, unknown>, spareOf(next))),
  ).catch(() => ({ result: `Not shown\n${notShown('HAC ran into an error')}` }))
  on('tool.run', { tool: DECISIONS }, async ($, e) => {
    const input = e as unknown as { query?: unknown; status?: unknown; limit?: unknown; feedback?: unknown; format?: unknown }
    if (input.feedback === true) {
      // Only this project's: the titles and prompts of other projects' questions stay with them.
      const key = await projectKey($)

      return { result: feedbackSummary((await loadFeedback($)).filter(f => f.project === key)) }
    }
    const asked = typeof input.limit === 'number' && input.limit >= 1 ? Math.floor(input.limit) : undefined
    const found = current(await loadRecord($, await projectKey($)))
      .filter(x => typeof input.status !== 'string' || x.status === input.status)
      .filter(x => typeof input.query !== 'string' || matchesQuery(x, input.query))
    if (input.format === 'markdown' && found.length > 0) {
      const narrowed = [
        ...(typeof input.status === 'string' ? [input.status] : []),
        ...(typeof input.query === 'string' && input.query.trim() !== '' ? [`matching "${input.query.trim()}"`] : []),
      ]

      return { result: logForClaude(found, await projectName($), narrowed, asked, await $.clock.now()) }
    }
    const lines = found.slice(0, Math.min(asked ?? 30, 100)).map(entryLine)

    return { result: lines.length > 0 ? lines.join('\n') : 'No decisions on record match.' }
  }).catch(() => ({ result: 'HAC could not read the decision record just now. Try again later, or ask the user.' }))

  // Claude's built-in question box: drawn as cards when it is a plain choice,
  // left alone otherwise. Whatever goes wrong here, the box itself answers.
  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    const settings = await loadSettings($)
    // HAC's own fallback to the box is the box's to answer, untouched.
    if (!settings.enabled || next.origin.plugin === 'hac') return next(e)
    const input = fromAsk(e)
    const surfaces = await $.session.surfaces()
    // The desktop app's screen leaves the session and comes back (seen live), so
    // an empty list is no answer: asking finds out, and waits a few seconds for it.
    const canDraw = surfaces.length === 0 || surfaces.some(s => s !== 'terminal')

    // A question HAC itself handed to Claude is the built-in box's to
    // ask, wherever the person is now: its answers belong to the requests handed over.
    const asked = ((e as unknown as { questions?: { question?: unknown }[] }).questions ?? []).map(q => q.question)
    const hands = (await read($, handoffAtom)).filter(h => h.questions.every(q => asked.includes(q)))

    if (hands.length === 0 && settings.takeover && input !== undefined && canDraw && !isAway(settings, await read($, originAtom))) {
      const outcome = await askPerson($, { ...input, reqId: e.tool_use_id ?? '' }, spareOf(next))
      if (outcome.kind === 'answered') {
        // A question the person dismissed is not put to them again in the built-in box.
        if (outcome.answers.every(a => a.by === 'dismissed')) return { deny: DISMISSED } as ToolCallResult<'AskUserQuestion'>

        return { result: toAskResult(e, outcome.answers) } as ToolCallResult<'AskUserQuestion'>
      }
    }

    const ran = await next(e)
    try {
      if (hands.length > 0) {
        const gone = hands.map(h => h.request.reqId)
        await update($, handoffAtom, list => list.filter(h => !gone.includes(h.request.reqId)))
        for (const hand of hands) {
          const answers = unlessAway(ran.result, fromHandedAsk(hand.request, ran.result))
          if (answers.length === 0) continue
          const sessionId = await $.session.id()
          const at = await $.clock.now()
          await changeRecord($, await projectKey($), list => addEntries(list, hand.request, answers, sessionId, at, settings.patterns))
          if (settings.patterns) await savePatterns($, tally(await loadPatterns($), hand.request, answers))
        }

        return ran
      }
      const made = input === undefined ? undefined : normalize(input, await $.clock.now(), e.tool_use_id ?? 'ask')
      const answers = unlessAway(ran.result, fromAskResult(e, ran.result))
      if (made !== undefined && 'request' in made && answers.length > 0) {
        const { request } = made
        const sessionId = await $.session.id()
        const at = await $.clock.now()
        await changeRecord($, await projectKey($), list => addEntries(list, request, answers, sessionId, at))
      }
    } catch {
      // The record is a convenience here: the answer has already gone back.
    }

    return ran
  }).catch((_, e, next) => next(e))

  // Whether the person is at the desktop or on a phone: read from each message they type.
  on('prompt.submit', async ($, e, next) => {
    const kind = e.origin.kind
    const isTyped = (kind === 'composer' || kind === 'bridge' || kind === 'sdk') && e.isMeta !== true
    if (!isTyped || e.text.trimStart().startsWith('<system-reminder>')) return next(e)
    await update($, originAtom, () => kind)
    // Notes that changed since the conversation last carried them go with this message.
    try {
      const sent = await read($, notesSentAtom)
      const now = await currentNotes($)
      // Notes that went empty (answers removed) are said to be so, once.
      const said = now ?? ((await read($, settingsAtom)).enabled ? 'Nothing on record now.' : undefined)
      if (sent !== null && sent !== '' && said !== undefined && (now ?? '') !== sent) {
        await update($, notesSentAtom, () => now ?? '')

        return next({ ...e, context: [...(e.context ?? []), `# ${NOTES} (updated)\n${said}`] })
      }
      if (sent !== null && now !== undefined && now !== sent) {
        await update($, notesSentAtom, () => now)

        return next({ ...e, context: [...(e.context ?? []), `# ${NOTES} (updated)\n${now}`] })
      }
    } catch {
      // The message goes on without them.
    }

    return next(e)
  }).catch((_, e, next) => next(e))
  // The notes a conversation opens with: sent once, again after a compaction.
  on('prompt.context', async ($, e, next) => {
    const base = await next(e)
    try {
      const now = await currentNotes($)
      // A move to another folder brings only `claudeMd`, and the engine keeps no
      // block of ours then: the next message carries the new folder's notes.
      if (e.blocks.length > 0 && e.blocks.every(b => b.name === 'claudeMd')) {
        await update($, notesSentAtom, () => MOVED_NOTES)

        return base
      }
      await update($, notesSentAtom, () => now ?? '')
      if (now === undefined) return base

      return { ...base, blocks: [...base.blocks.filter(b => b.name !== NOTES), { name: NOTES, text: now }] }
    } catch {
      return base
    }
  })
  // A message from the phone while a question waits on the desktop: nothing
  // there shows it, so it is closed and handed to Claude to ask where they are.
  on('session.receive', async ($, e, next) => {
    try {
      const settings = await read($, settingsAtom)
      if (e.origin.kind === 'bridge' && settings.enabled && settings.phone !== 'off') {
        for (const p of await read($, pendingAtom)) {
          if (p.answers === undefined) await $.ui.close({ id: paneFor(p.request.reqId), value: MOVED })
        }
      }
    } catch {
      // The message itself goes on whatever happens here.
    }

    return next(e)
  }).catch((_, e, next) => next(e))
  on('prompt.compose', async ($, e, next) => {
    const base = await next(e)
    try {
      const settings = await read($, settingsAtom)
      if (!(await isOffered($))) return base

      return {
        ...base,
        sections: [
          ...base.sections,
          {
            id: 'hac:decisions',
            text: section(settings, controls),
            scope: 'session' as const,
          },
        ],
      }
    } catch {
      return base
    }
  })

  on('command.run', { command: 'hac' }, async ($, e) => {
    const [word = '', value = ''] = e.args.trim().toLowerCase().split(/\s+/)
    const say = (line: string): { text: string; isTextDisplayOnly: true } => ({ text: line, isTextDisplayOnly: true })

    if (word === 'on' || word === 'off') {
      await saveSettings($, { enabled: word === 'on' })
      $.ui.invalidate('tool.offer')
      if (word === 'off') await $.ui.close({ id: PANE }).catch(() => undefined)

      return say(
        word === 'on'
          ? 'HAC is on. Questions with options arrive as visual controls.'
          : 'HAC is off. Claude asks in the standard way.',
      )
    }
    if (word === 'text' && (value === 'minimal' || value === 'standard' || value === 'full')) {
      await saveSettings($, { text: value })

      return say(`HAC text level is ${value}.`)
    }
    if (word === 'export') {
      const list = current(await loadRecord($, await projectKey($)))
      if (list.length === 0) return say('No decisions on record for this project yet.')
      const log = exportMarkdown(list, await projectName($), await $.clock.now())
      // Asked from the phone, a copy would land on the computer's clipboard: the log is shown instead.
      const isCopied = e.origin.kind !== 'bridge' && (await $.ui.copy({ text: log }).catch(() => undefined))?.isCopied === true

      return say(isCopied ? `Copied the decision log as Markdown (${list.length} decision${list.length === 1 ? '' : 's'}).` : log)
    }
    if (word === 'feedback') return say(feedbackSummary(await loadFeedback($)))
    if (word === 'phone' && (value === 'on' || value === 'off' || value === 'auto')) {
      await saveSettings($, { phone: value })

      return say(
        value === 'on'
          ? "HAC phone mode is on: every question goes to Claude's standard question box."
          : value === 'off'
            ? 'HAC phone mode is off: questions always go to the panel on the desktop.'
            : "HAC phone mode is automatic: after a message from the phone or the web, questions go to Claude's standard question box.",
      )
    }
    if (word === 'tone' && /^[1-5]$/.test(value)) {
      await saveSettings($, { tone: Number(value) as Level })

      return say(`HAC tone is ${value} of 5.`)
    }

    await loadSettings($)
    if (!['', 'decide', 'settings', 'record', 'looks'].includes(word)) {
      return say(
        `HAC does not know "${word}". Try /hac with nothing, decide, record, looks, settings, export, on, off, feedback, text minimal|standard|full, tone 1-5, or phone auto|on|off.`,
      )
    }
    const tab: PanelView['tab'] = word === 'settings' || word === 'record' || word === 'looks' ? word : 'decide'
    await update($, panelAtom, view => ({ ...view, tab, editing: undefined }))
    await $.ui.open({ id: PANE, title: TITLE })

    return say(`HAC panel opened on ${tab}.`)
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (e.props.tool !== DECIDE && e.props.tool !== 'AskUserQuestion') return next(e)
    const row = await next(e)
    const el = $.ui.resolve(e) as unknown as El
    const { Box, Text } = el

    if (!e.props.isRunning) {
      if (e.props.tool !== DECIDE || typeof e.props.output !== 'string') return row
      // The result's first line: what was chosen, or how the question ended.
      const shown = e.props.output.split('\n')[0]?.trim() ?? ''
      if (shown === '') return row
      const isQuiet = shown === 'Closed' || shown === 'Not shown' || shown === 'Dismissed' || shown === 'On the phone' || shown === 'Screen away'
      // One question, one vote: the thumbs speak for its first entry on the record.
      const first = isQuiet ? undefined : /On record as (e\d+)/.exec(e.props.output)?.[1]

      return (
        <Box flexDirection="column">
          {kids(
            row,
            isQuiet ? <Text dimColor>{shown}</Text> : <Text color="success">{`✓ ${shown}`}</Text>,
            first === undefined ? undefined : await drawThumbs($, el, first),
          )}
        </Box>
      )
    }

    const settings: Settings = await read($, settingsAtom)
    // A phone has no panel: there the question is always a card under its row.
    if (settings.place === 'panel' && e.surface !== 'mobile') {
      const isWaiting = (await read($, pendingAtom)).some(
        p => p.request.reqId === e.props.tool_use_id && p.answers === undefined,
      )

      return isWaiting ? (
        <Box flexDirection="column">
          {kids(row, <Text color="success">Waiting for your answer in the HAC panel →</Text>)}
        </Box>
      ) : (
        row
      )
    }
    const body = await drawRequest(
      $,
      el,
      e.surface,
      e.props.tool_use_id,
      settings.patterns ? await loadPatterns($) : undefined,
    )

    return body === undefined ? (
      row
    ) : (
      // A border asks the phone apps for a card under the row instead of one quiet line.
      <Box flexDirection="column" gap={1} {...(e.surface === 'mobile' ? { borderStyle: 'round' } : {})}>
        {kids(row, body)}
      </Box>
    )
  })

  // The row above the prompt: how many decisions are parked, one press from the list.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const settings = await read($, settingsAtom)
    if (!settings.enabled || e.props.hasSurvey) return next(e)
    const parked = current(await readRecord($, await projectKey($))).filter(x => x.status === 'parked').length
    if (parked === 0) return next(e)
    const { Box, Button } = $.ui.resolve(e)

    return (
      <Box>
        <Button
          key="parked"
          label={`${parked} parked decision${parked === 1 ? '' : 's'}`}
          onPress={async () => {
            await update($, panelAtom, () => ({ tab: 'record' as const, filter: 'parked' as const }))
            await $.ui.open({ id: PANE, title: TITLE })
          }}
        />
      </Box>
    )
  })

  // A drag along a scale's strip: what the strip posted is checked like any
  // input, and only moves the draft of a question that is still waiting, or of
  // the past decision that is open for a change on the Record tab.
  on('ui.message', async ($, e, next) => {
    if (!/(^|\/)drag-/.test(e.element)) return next(e)
    const data = (e.data !== null && typeof e.data === 'object' ? e.data : {}) as Record<string, unknown>
    const { reqId, id, value } = data
    const isNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
    const point = value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : undefined
    // A number for a scale, a point for a map: anything else is nobody's value.
    // A split's strip names its item after the decision: `d1/i2`.
    const [did, part] = typeof id === 'string' ? id.split('/') : []
    const fit = (d: Decision, now: Json | undefined): Json | undefined => {
      if (shapeOf(d) === 'allocation') {
        return isNumber(value) && d.items?.some(i => i.id === part) === true
          ? { ...partsOf(d, now), [part!]: snap({ ...d, min: 0, max: d.total ?? 100 }, value) }
          : undefined
      }
      if (part !== undefined) return undefined

      return shapeOf(d) === 'range' && isNumber(value)
        ? snap(d, value)
        : shapeOf(d) === 'point' && point !== undefined && isNumber(point.x) && isNumber(point.y)
          ? { x: snap(d, point.x), y: snap(d, point.y) }
          : undefined
    }
    if (typeof reqId !== 'string' || typeof id !== 'string') return {}
    await update($, pendingAtom, list =>
      list.map(p => {
        const d = p.request.reqId === reqId && p.answers === undefined ? p.request.decisions.find(x => x.id === did) : undefined
        const fitted = d === undefined ? undefined : fit(d, p.draft[d.id])

        return fitted === undefined ? p : { ...untyped(p, d!.id), draft: { ...p.draft, [d!.id]: fitted }, touched: [...new Set([...p.touched, d!.id])] }
      }),
    )
    if ((await read($, panelAtom)).editing === reqId) {
      const entry = (await readRecord($, await projectKey($))).find(x => x.id === reqId)
      if (entry !== undefined && entry.decision.id === did) {
        await update($, panelAtom, v => {
          const fitted = v.editing === reqId ? fit(entry.decision, v.draft ?? entry.value) : undefined

          return fitted === undefined ? v : { ...v, draft: fitted }
        })
      }
    }

    return {}
  })

  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    const el = $.ui.resolve(e)
    const { Box, Text } = el

    if (e.requestId === PANE) {
      return drawPanel($, el, e.surface, async view => {
        if (view.tab === 'record') return drawRecord($, el as unknown as El, e.surface)
        // The Decide tab: every question that is waiting, oldest first.
        const settings: Settings = await read($, settingsAtom)
        const patterns = settings.patterns ? await loadPatterns($) : undefined
        const waiting: RenderElement[] = []
        for (const p of await read($, pendingAtom)) {
          const body = await drawRequest($, el as unknown as El, e.surface, p.request.reqId, patterns, `${p.request.reqId}/`)
          if (body !== undefined) waiting.push(body)
        }

        return waiting.length === 0 ? (
          <Text dimColor>Nothing waiting for you.</Text>
        ) : (
          <Box flexDirection="column" gap={2}>
            {waiting}
          </Box>
        )
      })
    }
    if (!e.requestId.startsWith(QUESTION_PANE)) return next(e)

    const pending = (await read($, pendingAtom)).find(p => paneFor(p.request.reqId) === e.requestId)
    const gone = <Text dimColor>This question is closed.</Text>
    if (pending === undefined || pending.answers !== undefined) return gone

    // Minimized on the desktop app: clicks may not reach it, so it only says what waits.
    if (e.props.placement === 'widget') {
      const count = pending.request.decisions.length

      return (
        <Box flexDirection="column" gap={0}>
          <Text weight="semibold">{pending.request.title}</Text>
          <Text size="footnote" color="success">
            {count === 1 ? 'Waiting for your answer' : `${count} decisions waiting for your answer`}
          </Text>
          <Text size="footnote" dimColor>
            Answer under Claude's message, or expand this panel.
          </Text>
        </Box>
      )
    }

    const settings: Settings = await read($, settingsAtom)
    const body = await drawRequest(
      $,
      el as unknown as El,
      e.surface,
      pending.request.reqId,
      settings.patterns ? await loadPatterns($) : undefined,
    )

    return body ?? gone
  })
}
