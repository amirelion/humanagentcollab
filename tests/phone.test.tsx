import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { START, ask, askBox, questionPane, record, world } from './kit'

// A message the person typed: at the desktop (`composer`) or on a phone or the web (`bridge`).
const typed = ($: Engine, kind: 'composer' | 'bridge'): Promise<unknown> =>
  $.prompt.submit({ text: 'go', wait: false, origin: { kind } } as never)

// The questions a "On the phone" result hands to Claude, as its last line gives them.
const handed = (result: string | undefined): { question: string; header: string; multiSelect: boolean; options: { label: string; description: string }[] }[] =>
  (JSON.parse((result ?? '').split('\n').at(-1)!) as { questions: never }).questions

test('after a message from the phone, a question opens no panel and hands Claude a standard question with descriptions', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await typed($, 'bridge')
  const got = await (await ask($, w)).call

  expect(w.opens).toEqual([])
  expect(w.boxed).toEqual([])
  expect(record(w)).toEqual([])
  expect(got.result).toMatch(/^On the phone\n/)
  expect(got.result).toMatch(/AskUserQuestion/)
  const [q] = handed(got.result)
  expect(q).toMatchObject({ question: 'Where should it live? (⚠ risky: "Both")', multiSelect: false })
  expect(q!.options).toEqual([
    { label: 'Substack', description: 'Hosted, zero upkeep' },
    { label: 'Own site', description: 'Full control' },
    { label: 'Both', description: '⚠ Risky. Mirror everything' },
  ])
})

test('the answer to a handed-over question is saved under the original decision, not as a plain built-in one', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await typed($, 'bridge')
  const first = await (await ask($, w)).call
  await (await askBox($, w, handed(first.result))).call

  expect(record(w)).toHaveLength(1)
  expect(record(w)[0]).toMatchObject({ title: 'Newsletter archive', value: 'o1', by: 'user', via: 'hac' })
  // Asked a second time, the same questions are no longer a hand-over.
  await (await askBox($, w, handed(first.result), 'ask2')).call
  expect(record(w)[0]).toMatchObject({ via: 'standard-box' })
})

test('a slider handed over is a few stops with what each end means, and its answer is a number on the record', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await typed($, 'bridge')
  const slider = { title: 'Session', decisions: [{ kind: 'slider', prompt: 'How long?', min: 0, max: 90, step: 10, unit: 'm', minLabel: 'short', maxLabel: 'long', recommendation: { value: 60 } }] }
  const first = await (await ask($, w, slider)).call
  const [q] = handed(first.result)

  expect(q!.options).toEqual([
    { label: '0m', description: 'Lowest: short' },
    { label: '30m', description: 'In between' },
    { label: '60m', description: "★ Claude's pick. In between" },
    { label: '90m', description: 'Highest: long' },
  ])
  await (await askBox($, w, handed(first.result))).call
  expect(record(w)[0]).toMatchObject({ value: 0, by: 'user', via: 'hac', decision: { kind: 'slider' } })
})

test('a lone switch handed over is a Yes / No pair', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await typed($, 'bridge')
  const one = { title: 'Extras', decisions: [{ kind: 'switches', prompt: 'Turn on dark mode?', items: [{ id: 'dark', label: 'Dark mode' }] }] }
  const first = await (await ask($, w, one)).call

  expect(handed(first.result)[0]!.options.map(o => o.label)).toEqual(['Yes', 'No'])
  await (await askBox($, w, handed(first.result))).call
  expect(record(w)[0]).toMatchObject({ value: { dark: true }, by: 'user' })
})

test('after a message from the phone, a built-in question is left to its own box and still recorded', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await typed($, 'bridge')
  const got = await (await askBox($, w)).call

  expect(w.opens).toEqual([])
  expect(got.result?.answers).toBeDefined()
  expect(record(w)).toHaveLength(1)
  expect(record(w)[0]).toMatchObject({ via: 'standard-box' })
})

test('a later message typed at the desktop brings the panel back', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await typed($, 'bridge')
  await typed($, 'composer')
  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })

  expect(w.opens).toEqual([{ id: 'hac-q-tu1' }])
  expect((await call).result).toMatch(/^Chose "Own site"\n/)
  await ui.unmount()
})

test('/hac phone on asks in the standard box whatever the last message; off keeps the panel even after a phone message', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  expect((await $.command.run({ command: 'hac', args: 'phone on' } as never)).text).toMatch(/standard question box/)
  await (await ask($, w)).call
  expect(w.opens).toEqual([])

  expect((await $.command.run({ command: 'hac', args: 'phone off' } as never)).text).toMatch(/panel/)
  await typed($, 'bridge')
  const { call } = await ask($, w, undefined, 'tu2')
  expect(w.opens).toEqual([{ id: 'hac-q-tu2' }])
  w.closePane('hac-q-tu2', 'unload')
  await call

  expect((await $.command.run({ command: 'hac', args: 'phone auto' } as never)).text).toMatch(/phone/)
})

test('a slider asked from the phone that the box cannot ask tells Claude to use plain text or the built-in question', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await typed($, 'bridge')
  const five = { title: 'T', decisions: [{ prompt: 'Which?', options: ['A', 'B', 'C', 'D', 'E'].map(label => ({ label })) }] }
  const got = await (await ask($, w, five)).call

  expect(got.result).toMatch(/^Not shown\n/)
  expect(got.result).toMatch(/phone/)
  expect(got.result).toMatch(/AskUserQuestion/)
})

test('a ranking and a split handed over come back as an order and as parts, typed ones too', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await typed($, 'bridge')
  const items = [{ id: 'a', label: 'Ads' }, { id: 'b', label: 'Events' }]
  const both = {
    title: 'Plan',
    decisions: [
      { kind: 'rank', prompt: 'Which first?', items },
      { kind: 'allocate', prompt: 'How much each?', items, door: 'one-way', recommendation: { value: { a: 70, b: 30 } } },
    ],
  }
  const first = await (await ask($, w, both)).call
  const questions = handed(first.result)

  expect(questions[0]!.options.map(o => o.label)).toEqual(['1, 2', '2, 1'])
  expect(questions[1]!.options[0]).toEqual({ label: '70% / 30%', description: "★ Claude's pick. Split as Claude would" })
  await (await askBox($, w, questions)).call
  expect(record(w).map(e => e.value)).toEqual([{ a: 70, b: 30 }, ['a', 'b']])
})
