import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { controls } from '../hooks/controls/index'
import { section } from '../hooks/prompt'
import type { Settings } from '../types'
import { RECORD_KEY, START, ask, questionPane, world } from './kit'

const COMPOSE = { model: 'm', promptModel: 'm', surfaces: ['desktop'], tools: [], outputStyle: null, traits: [] } as never

const settings = (over: Partial<Settings> = {}): Settings => ({ enabled: true, takeover: true, text: 'minimal', tone: 3, patterns: true, place: 'panel', phone: 'auto', look: 'colorful', themes: {}, ...over })

test('section says when to call decide and lists every control', () => {
  const text = section(settings(), controls)

  expect(text).toContain('mcp__hac__decide')
  expect(text).toContain('AskUserQuestion')
  for (const control of controls) expect(text).toContain(control.guidance)
})

test('each tone level tells Claude something of its own, and keeps jokes out of the options at every level', () => {
  const lines = ([1, 2, 3, 4, 5] as const).map(tone => section(settings({ tone }), controls).split('\n').find(l => l.startsWith('Tone is'))!)

  expect(new Set(lines).size).toBe(5)
  expect(lines[0]).toContain('Tone is 1 of 5: plain and to the point: no jokes')
  expect(lines[4]).toContain('Tone is 5 of 5: playful, full comedy: a joke in the title or prompt line is welcome')
  for (const line of lines) expect(line).toContain('labels, summaries, meters, door and recommendation always stay plain')
})

test('the tone picked in the panel is in the instructions Claude gets next', async ($, on) => {
  world(on)
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'tone 5' } as never)
  const { sections } = await $.prompt.compose(COMPOSE)

  expect(JSON.stringify(sections.find(s => s.id === 'hac:decisions'))).toContain('Tone is 5 of 5')
})

test('the section is added to the prompt when on and absent when off', async ($, on) => {
  world(on)
  await $.session.start(START)
  const before = await $.prompt.compose(COMPOSE)
  expect(before.sections.map(s => s.id)).toEqual(['intro', 'hac:decisions'])

  await $.command.run({ command: 'hac', args: 'off' } as never)
  const after = await $.prompt.compose(COMPOSE)
  expect(after.sections.map(s => s.id)).toEqual(['intro'])
})

// The system prompt is the front of every request: text there that changes
// makes the app send the whole conversation again at full price. What changes
// (the latest decisions, the person's habits, their dislikes) rides with the
// messages instead.
const notesOf = (blocks: readonly { name: string; text: string }[]): string | undefined => blocks.find(b => b.name === 'HAC notes')?.text
const typed = ($: Engine, text = 'go') => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)

test('a decision leaves the system prompt exactly as it was; the next message carries it once', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const before = (await $.prompt.compose(COMPOSE)).sections.find(s => s.id === 'hac:decisions')!.text
  expect(notesOf((await $.prompt.context({ blocks: [] } as never)).blocks)).toBeUndefined()

  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })
  await call
  await ui.unmount()

  expect((await $.prompt.compose(COMPOSE)).sections.find(s => s.id === 'hac:decisions')!.text).toBe(before)
  expect(before).not.toMatch(/decisions? on record/)
  await typed($)
  expect(w.contexts.at(-1)?.join('\n')).toMatch(/1 decision on record[^]*e1 "Where should it live\?": "Own site"/)
  await typed($, 'and again')
  expect(w.contexts.at(-1) ?? []).toEqual([])
})

test('a new conversation starts with the notes in its opening context, and no message repeats them', async ($, on) => {
  const entry = { id: 'e1', at: 1, sessionId: 's0', title: 'T', decision: { id: 'd1', kind: 'cards', prompt: 'Which host?', door: 'two-way', options: [{ id: 'o1', label: 'Fly' }] }, value: 'o1', by: 'user', via: 'hac', status: 'decided', history: [] }
  const w = world(on, { [RECORD_KEY]: [entry] })
  await $.session.start(START)

  expect(notesOf((await $.prompt.context({ blocks: [] } as never)).blocks)).toMatch(/1 decision on record[^]*"Which host\?": "Fly"/)
  await typed($)
  expect(w.contexts.at(-1) ?? []).toEqual([])
})

test('with HAC off, no notes go anywhere', async ($, on) => {
  const entry = { id: 'e1', at: 1, sessionId: 's0', title: 'T', decision: { id: 'd1', kind: 'cards', prompt: 'Which host?', door: 'two-way', options: [{ id: 'o1', label: 'Fly' }] }, value: 'o1', by: 'user', via: 'hac', status: 'decided', history: [] }
  const w = world(on, { [RECORD_KEY]: [entry] })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'off' } as never)

  expect(notesOf((await $.prompt.context({ blocks: [] } as never)).blocks)).toBeUndefined()
  await typed($)
  expect(w.contexts.at(-1) ?? []).toEqual([])
})
