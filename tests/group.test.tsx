import { expect, test } from 'claude-code/testing'

import { QUESTION, START, ask, askBox, questionPane, record, world } from './kit'

// Several decisions asked together are still separate: what is typed, noted,
// parked or dismissed for one leaves the answers to the others alone.

const card = (prompt: string, over: object = {}) => ({ prompt, options: ['A', 'B'], recommendation: { value: 'B', confidence: 60 }, default: 'A', ...over })
const THREE = { title: 'Setup', decisions: [card('One?'), card('Two?'), card('Three?')] }
const answers = (w: Parameters<typeof record>[0]): unknown[] => [...record(w)].reverse().map(e => [e.value, e.by])

test('Something else answers its own decision, and the picks for the others stay', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, THREE)
  const ui = await $.ui.mount(questionPane('tu1'))
  expect(await ui.find({ key: 'other' })).toBeUndefined()
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'other-d2' })
  await ui.input({ key: 'other-text-d2', text: 'Neither of them' })
  expect(record(w)).toEqual([])
  expect(await ui.find({ text: /Your answer.*Neither of them/ })).toBeDefined()
  await ui.press({ key: 'choose' })
  expect(w.toasts).toContain('Pick an option for each question first')
  await ui.press({ key: 'd3/o1' })
  await ui.press({ key: 'choose' })

  expect((await call).result).toContain('"Two?": the user typed their own answer: "Neither of them" (typed)')
  expect(answers(w)).toEqual([['o2', 'user'], ['Neither of them', 'typed'], ['o1', 'user']])
  await ui.unmount()
})

test('an option picked after typing replaces the typed answer, and a typed answer can be taken back', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, THREE)
  const ui = await $.ui.mount(questionPane('tu1'))
  for (const id of ['d1', 'd2', 'd3']) await ui.press({ key: `${id}/o1` })
  await ui.press({ key: 'other-d1' })
  await ui.input({ key: 'other-text-d1', text: 'Mine' })
  // The same card again: the control was used last, so it counts.
  await ui.press({ key: 'd1/o1' })
  expect(await ui.find({ text: /Your answer/ })).toBeUndefined()
  await ui.press({ key: 'other-d2' })
  await ui.input({ key: 'other-text-d2', text: 'Mine too' })
  await ui.press({ key: 'other-d2' })
  await ui.press({ key: 'other-d2' })
  expect(await ui.find({ text: /Your answer/ })).toBeUndefined()
  await ui.press({ key: 'choose' })
  await call

  expect(answers(w)).toEqual([['o1', 'user'], ['o1', 'user'], ['o1', 'user']])
  await ui.unmount()
})

for (const [key, all, rest, filled] of [
  ['decide-for-me', 'Decide all for me', 'Decide the rest for me', ['o2', 'claude']],
  ['park', 'Park all for later', 'Park the rest for later', ['o1', 'parked']],
  ['dismiss', 'Dismiss all', 'Dismiss the rest', [null, 'dismissed']],
] as const) {
  test(`${all}: covers what is still open, and says so once something is answered`, async ($, on) => {
    const w = world(on)
    await $.session.start(START)
    const { call } = await ask($, w, THREE)
    const ui = await $.ui.mount(questionPane('tu1'))
    expect((await ui.find({ key }))?.props.label).toBe(all)
    await ui.press({ key: 'd1/o2' })
    await ui.press({ key: 'other-d3' })
    await ui.input({ key: 'other-text-d3', text: 'My words' })
    expect((await ui.find({ key }))?.props.label).toBe(rest)
    await ui.press({ key })
    await call

    expect(answers(w)).toEqual([['o2', 'user'], [...filled], ['My words', 'typed']])
    await ui.unmount()
  })
}

test('one that is hard to undo keeps Decide and Park away only until the person has answered it', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, { title: 'T', decisions: [card('Delete it?', { door: 'one-way' }), card('Two?')] })
  const ui = await $.ui.mount(questionPane('tu1'))
  for (const key of ['decide-for-me', 'park']) expect(await ui.find({ key }), key).toBeUndefined()
  await ui.press({ key: 'd1/o1' })
  await ui.press({ key: 'park' })
  await call

  expect(answers(w)).toEqual([['o1', 'user'], ['o1', 'parked']])
  await ui.unmount()
})

test('a note is kept on the decision it was written for', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, THREE)
  const ui = await $.ui.mount(questionPane('tu1'))
  for (const id of ['d1', 'd2', 'd3']) await ui.press({ key: `${id}/o1` })
  await ui.press({ key: 'note-d2' })
  await ui.input({ key: 'note-text-d2', text: 'until March' })
  await ui.press({ key: 'choose' })

  expect((await call).result).toContain('"Two?": chose "A" (user). Note: "until March"')
  expect([...record(w)].reverse().map(e => e.note)).toEqual([undefined, 'until March', undefined])
  await ui.unmount()
})

test("in Claude's own questions, each gets its own answer, note or dismissal back", async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await askBox($, w, [QUESTION, { ...QUESTION, question: 'And?' }, { ...QUESTION, question: 'Last?' }])
  const ui = await $.ui.mount(questionPane('ask1'))
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'other-d2' })
  await ui.input({ key: 'other-text-d2', text: 'Neither' })
  await ui.press({ key: 'note-d2' })
  await ui.input({ key: 'note-text-d2', text: 'too slow' })
  await ui.press({ key: 'dismiss' })
  const got = (await call) as { result?: { answers: Record<string, string>; annotations?: object } }

  expect(got.result?.answers).toEqual({ 'Which?': 'B', 'And?': 'Neither', 'Last?': expect.stringMatching(/^No answer: the user dismissed/) })
  expect(got.result?.annotations).toEqual({ 'And?': { notes: 'too slow' } })
  await ui.unmount()
})
