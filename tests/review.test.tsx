import { expect, test } from 'claude-code/testing'

import { ASK, DECISIONS, PANE, RECORD_KEY, START, ask, askBox, entry, questionPane, record, world } from './kit'

const PANEL = { ...PANE, surface: 'desktop' } as const
const says = async (ui: { find: (q: { text: RegExp }) => Promise<unknown> }, text: string): Promise<boolean> =>
  (await ui.find({ text: new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) })) !== undefined

test('two questions waiting in the Decide tab each answer their own', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const first = await ask($, w, ASK, 'tu1')
  const second = await ask($, w, ASK, 'tu2')
  const ui = await $.ui.mount(PANEL)
  await ui.press({ key: 'tu2/d1/o2' })
  await ui.press({ key: 'tu2/choose' })

  expect((await second.call).result).toMatch(/^Chose "Own site"\n/)
  expect(w.panes.has('hac-q-tu1')).toBe(true)
  await ui.press({ key: 'tu1/d1/o3' })
  await ui.press({ key: 'tu1/choose' })
  expect((await first.call).result).toMatch(/^Chose "Both"\n/)
  await ui.unmount()
})

test("a note on a question taken over from Claude's own box reaches Claude with the answer", async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await askBox($, w)
  const ui = await $.ui.mount(questionPane('ask1'))
  await ui.press({ key: 'note' })
  await ui.input({ key: 'note-text', text: 'only until March' })
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })
  const got = (await call) as { result?: { answers: Record<string, string>; annotations?: Record<string, { notes?: string }> } }

  expect(got.result?.answers).toEqual({ 'Which?': 'B' })
  expect(got.result?.annotations).toEqual({ 'Which?': { notes: 'only until March' } })
  await ui.unmount()
})

test('a taken-over question the person dismisses is not shown again in the built-in box, and is recorded once', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await askBox($, w)
  const ui = await $.ui.mount(questionPane('ask1'))
  await ui.press({ key: 'dismiss' })
  const got = (await call) as { deny?: string; result?: unknown }

  expect(got.deny).toMatch(/dismissed/)
  expect(w.boxed).toEqual([])
  expect(record(w)).toHaveLength(1)
  expect(record(w)[0]).toMatchObject({ status: 'dismissed', via: 'standard-box' })
  await ui.unmount()
})

test('a fallback question closed in the standard box is recorded as dismissed and reported as not answered', async ($, on) => {
  const w = world(on)
  w.setPlacing(false)
  w.refuseBox()
  await $.session.start(START)
  const { call } = await ask($, w)
  await w.clock.advance(7000)
  const got = await call

  expect(got.result).toMatch(/^Dismissed\n/)
  expect(record(w)).toHaveLength(1)
  expect(record(w)[0]).toMatchObject({ status: 'dismissed' })
})

test("a setting changed here keeps what another session changed meanwhile", async ($, on) => {
  const w = world(on, { settings: { tone: 3, text: 'minimal' } })
  await $.session.start(START)
  // Another session changes the tone.
  w.stored.settings = { ...(w.stored.settings as object), tone: 5 }
  await $.command.run({ command: 'hac', args: 'text full' } as never)

  expect(w.stored.settings).toMatchObject({ tone: 5, text: 'full' })
})

test('the panel opens on the settings as they are stored now, not as this session first read them', async ($, on) => {
  const w = world(on, { settings: { tone: 3 } })
  await $.session.start(START)
  w.stored.settings = { tone: 5 }
  await $.command.run({ command: 'hac', args: 'settings' } as never)
  const ui = await $.ui.mount(PANEL)

  expect(await says(ui, 'Tone: Full comedy')).toBe(true)
  await ui.unmount()
})

test('a setting that cannot be saved says so and does not fail the command', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  w.breakStore()
  const got = await $.command.run({ command: 'hac', args: 'text full' } as never)

  expect(got.text).toMatch(/full/)
  expect(w.toasts.join()).toMatch(/not saved/)
})

const DEEP = {
  title: 'Launch',
  context: 'The list has 400 readers.',
  decisions: [
    {
      prompt: 'How long a beta?',
      kind: 'slider',
      min: 0,
      max: 8,
      step: 1,
      unit: 'w',
      detail: 'Longer betas find more bugs.',
      recommendation: { value: 4, confidence: 70, reason: 'Two release cycles.' },
    },
  ],
}

test('at minimal text a decision has More, which opens its detail, the background and why Claude picked; Less closes it', async ($, on) => {
  const w = world(on, { settings: { tone: 3, text: 'minimal' } })
  await $.session.start(START)
  const { call } = await ask($, w, DEEP)
  const ui = await $.ui.mount(questionPane('tu1'))
  for (const hidden of ['Longer betas find more bugs.', 'The list has 400 readers.', 'Two release cycles.']) expect(await says(ui, hidden)).toBe(false)
  expect((await ui.find({ key: 'more-d1' }))?.text).toBe('More')
  await ui.press({ key: 'more-d1' })
  for (const shown of ['Longer betas find more bugs.', 'The list has 400 readers.', 'Two release cycles.']) expect(await says(ui, shown)).toBe(true)
  expect((await ui.find({ key: 'more-d1' }))?.text).toBe('Less')
  await ui.press({ key: 'more-d1' })
  expect(await says(ui, 'Longer betas find more bugs.')).toBe(false)
  w.closePane('hac-q-tu1', 'unload')
  await call
  await ui.unmount()
})

test('a decision with nothing more to say has no More button', async ($, on) => {
  const w = world(on, { settings: { tone: 3, text: 'minimal' } })
  await $.session.start(START)
  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))

  expect(await ui.find({ key: 'more-d1' })).toBeUndefined()
  w.closePane('hac-q-tu1', 'unload')
  await call
  await ui.unmount()
})

test('the Record tab says which folder its decisions belong to', async ($, on) => {
  const w = world(on, { [RECORD_KEY]: [entry('e1')] })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount(PANEL)

  expect(await says(ui, 'Decisions for proj')).toBe(true)
  await ui.unmount()
})

test('sessions started without a folder share one record', async ($, on) => {
  const w = world(on, {}, { root: '/Users/me/Library/Application Support/Claude/scratch-workspaces/a/b/scratch-2026-12-12-f5b06f' })
  await $.session.start(START)
  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'd1/o1' })
  await ui.press({ key: 'choose' })
  await call

  expect(Object.keys(w.stored).filter(k => k.startsWith('record:'))).toEqual(['record:no-folder'])
  await ui.unmount()
})

test('two decisions saved at the same moment are both kept', async ($, on) => {
  const w = world(on, {}, { store: 'real' })
  await $.session.start(START)
  const first = await ask($, w, ASK, 'tu1')
  const second = await ask($, w, { ...ASK, title: 'Second question' }, 'tu2')
  const one = await $.ui.mount(questionPane('tu1'))
  const two = await $.ui.mount(questionPane('tu2'))
  await one.press({ key: 'd1/o1' })
  await two.press({ key: 'd1/o2' })
  await Promise.all([one.press({ key: 'choose' }), two.press({ key: 'choose' })])
  await Promise.all([first.call, second.call])
  const listed = (await $.tool.run({ tool: DECISIONS } as never)) as unknown as { result: string }

  expect(listed.result).toMatch(/Newsletter archive/)
  expect(listed.result).toMatch(/Second question/)
  expect(listed.result).toMatch(/\be1\b/)
  expect(listed.result).toMatch(/\be2\b/)
  await one.unmount()
  await two.unmount()
})

test("a no-folder session's earlier record is carried into the shared one, and left where it was", async ($, on) => {
  const root = '/Users/me/Library/Application Support/Claude/scratch-workspaces/a/b/scratch-x'
  let hash = 5381
  for (const c of root) hash = ((hash * 33) ^ c.charCodeAt(0)) >>> 0
  const old = `record:scratch-x-${hash.toString(36)}`
  const w = world(on, { [old]: [entry('e2'), entry('e1')] }, { root })
  await $.session.start(START)

  expect((w.stored['record:no-folder'] as unknown[]).length).toBe(2)
  expect((w.stored[old] as unknown[]).length).toBe(2)
})

test('with the screen away, a hard-to-undo question is handed to Claude with its descriptions, not asked as bare labels', async ($, on) => {
  const w = world(on)
  w.setPlacing(false)
  await $.session.start(START)
  const oneWay = { title: 'Delete', decisions: [{ prompt: 'Delete the archive?', door: 'one-way', options: [{ label: 'Delete', summary: 'Gone for good', risky: true }, { label: 'Keep', summary: 'Nothing changes' }] }] }
  const { call } = await ask($, w, oneWay)
  await w.clock.advance(7000)
  const got = await call

  expect(w.boxed).toEqual([])
  expect(got.result).toMatch(/^Screen away\n/)
  expect(got.result).toMatch(/AskUserQuestion/)
  const { questions } = JSON.parse(got.result!.split('\n').at(-1)!) as { questions: { options: { label: string; description: string }[] }[] }
  expect(questions[0]!.options).toEqual([
    { label: 'Delete', description: '⚠ Risky. Gone for good' },
    { label: 'Keep', description: 'Nothing changes' },
  ])
})
