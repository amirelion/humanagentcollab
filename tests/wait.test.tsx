import { expect, test } from 'claude-code/testing'

import { START, ask, askBox, questionPane, record, row, world } from './kit'

const Q = 'hac-q-tu1'

test('a question opens its own pane, which shows it and closes once it is answered', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  expect([...w.panes]).toEqual([Q])

  const ui = await $.ui.mount(questionPane('tu1'))
  expect(await ui.find({ text: /Where should it live\?/ })).toBeDefined()
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })
  const got = await call

  expect(got.result).toMatch(/^Chose "Own site"\n/)
  expect([...w.panes]).toEqual([])
  expect(record(w)[0]).toMatchObject({ value: 'o2', status: 'decided' })
  await ui.unmount()
})

test('an answer given under the question in the chat closes the pane too', async ($, on) => {
  const w = world(on, { settings: { place: 'chat' } })
  await $.session.start(START)
  const { call } = await ask($, w)
  const ui = await $.ui.mount(row('tu1', 'desktop'))
  await ui.press({ key: 'd1/o1' })
  await ui.press({ key: 'choose' })

  expect((await call).result).toMatch(/^Chose "Substack"\n/)
  expect([...w.panes]).toEqual([])
  await ui.unmount()
})

test("closing the question's pane dismisses the question", async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  w.closePane(Q, 'person')
  const got = await call

  expect(got.result).toContain('The user dismissed the question without answering.')
  expect(record(w)[0]).toMatchObject({ status: 'dismissed' })
})

test('a turn cut short ends the call, records nothing and leaves no question behind', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  w.closePane(Q, 'unload')
  const got = await call

  expect(got.result).toMatch(/^Closed\n/)
  expect(record(w)).toEqual([])
  const ui = await $.ui.mount(questionPane('tu1'))
  expect(await ui.find({ type: 'Button', key: 'choose' })).toBeUndefined()
  await ui.unmount()
})

test('a surface that attaches a moment late still gets the pane', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  w.setPlacing(false)
  const { call } = await ask($, w)
  expect([...w.panes]).toEqual([])
  w.setPlacing(true)
  await w.clock.advance(500)
  expect([...w.panes]).toEqual([Q])

  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })
  expect((await call).result).toMatch(/^Chose "Own site"\n/)
  expect(w.boxed).toEqual([])
  await ui.unmount()
})

test("with no surface after seven seconds, a cards question is asked in Claude's own box and recorded once", async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  w.setPlacing(false)
  const { call } = await ask($, w)
  for (let i = 0; i < 13; i++) await w.clock.advance(500)
  expect(w.boxed).toEqual([])
  await w.clock.advance(500)
  const got = await call

  expect(w.boxed).toEqual(['Where should it live? (⚠ risky: "Both")'])
  expect(got.result).toMatch(/^Chose "Substack"\n/)
  expect(record(w)).toHaveLength(1)
  expect(record(w)[0]).toMatchObject({ value: 'o1', by: 'user', via: 'hac' })
})

test('where no surface places panes at all there is no waiting: the box asks at once', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  w.setPlacing(false, 'the attached surfaces place no panes')
  const got = await (await ask($, w)).call

  expect(got.result).toMatch(/^Chose "Substack"\n/)
  expect(w.boxed).toEqual(['Where should it live? (⚠ risky: "Both")'])
})

test('a question the box cannot ask (five options) says it was not shown, and a built-in one goes to its own box', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  w.setPlacing(false, 'the attached surfaces place no panes')
  const five = { title: 'Many', decisions: [{ prompt: 'Which?', options: ['A', 'B', 'C', 'D', 'E'].map(label => ({ label })) }] }
  const got = await (await ask($, w, five)).call

  expect(got.result).toMatch(/^Not shown\n/)
  expect(got.result).toMatch(/could not show this question/)
  expect(record(w)).toEqual([])

  const boxed = await (await askBox($, w)).call
  expect(w.boxed).toEqual(['Which?'])
  expect(boxed.result?.answers['Which?']).toBe('A')
})

test('a session start clears the questions left from before it', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  await $.session.start(START)

  const ui = await $.ui.mount(questionPane('tu1'))
  expect(await ui.find({ text: /This question is closed/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'choose' })).toBeUndefined()
  await ui.unmount()
  w.closePane(Q, 'unload')
  await call
})

test('minimized to a widget, the pane says a question is waiting and draws no buttons', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1', 'widget'))

  expect(await ui.find({ text: /Newsletter archive/ })).toBeDefined()
  expect(await ui.find({ text: /waiting for your answer/i })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'choose' })).toBeUndefined()
  await ui.unmount()
  w.closePane(Q, 'unload')
  await call
})

test('a question that was closed or dismissed leaves a quiet line on its row, with no tick', async ($, on) => {
  world(on)
  await $.session.start(START)
  for (const [output, line] of [['Closed\nThe question was closed.', /^Closed$/], ['Dismissed\nThe user dismissed it.', /^Dismissed$/]] as const) {
    const ui = await $.ui.mount(row('tu9', 'desktop', output))
    expect(await ui.find({ type: 'Text', text: line })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /✓/ })).toBeUndefined()
    await ui.unmount()
  }
})
