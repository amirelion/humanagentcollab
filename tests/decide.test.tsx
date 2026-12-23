import { expect, test } from 'claude-code/testing'

import { ASK, DECIDE, OPTIONS, START, SURFACES, ask, questionPane, record, row, world } from './kit'

for (const surface of SURFACES) {
  test(`${surface}: a decide call draws one Button per option; a pick then Choose answers it`, async ($, on) => {
    const w = world(on)
    await $.session.start(START)
    const { call } = await ask($, w)

    const ui = await $.ui.mount(questionPane('tu1', 'dock', surface))
    for (const key of ['d1/o1', 'd1/o2', 'd1/o3']) expect(await ui.find({ type: 'Button', key }), key).toBeDefined()
    await ui.press({ key: 'd1/o2' })
    expect((await ui.find({ key: 'd1/o2' }))?.text).toMatch(/^● Own site/)
    await ui.press({ key: 'choose' })
    await w.clock.advance(300)

    const got = await call
    // Text, with what the finished row shows as its first line.
    expect(got.result).toMatch(/^Chose "Own site"\n/)
    expect(got.result).toContain('chose "Own site" (user)')
    expect(got.result).toContain('On record as e1.')
    expect(record(w)[0]).toMatchObject({ value: 'o2', by: 'user' })
    expect(record(w)).toMatchObject([{ id: 'e1', status: 'decided', value: 'o2', by: 'user', via: 'hac' }])
    await ui.unmount()
  })
}

test('the finished row says what was chosen', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })
  await w.clock.advance(300)
  const got = await call
  await ui.unmount()

  const done = await $.ui.mount(row('tu1', 'desktop', got.result))
  expect(await done.find({ type: 'Text', text: /Chose "Own site"/ })).toBeDefined()
  expect(await done.find({ type: 'Button', key: 'choose' })).toBeUndefined()
  await done.unmount()
})

test('Choose before a pick toasts and keeps waiting', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'choose' })
  await w.clock.advance(300)

  expect(w.toasts.join()).toContain('Pick an option first')
  expect(await ui.find({ type: 'Button', key: 'choose' })).toBeDefined()
  await ui.unmount()
})

test('two pending requests: answering the second resolves only the second', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  let firstDone = false
  const { call: first } = await ask($, w, ASK, 'tu1')
  void first.then(() => (firstDone = true), () => undefined)
  const { call: second } = await ask($, w, { ...ASK, title: 'Second' }, 'tu2')

  const ui = await $.ui.mount(questionPane('tu2'))
  await ui.press({ key: 'd1/o1' })
  await ui.press({ key: 'choose' })
  await w.clock.advance(300)

  expect((await second).result).toMatch(/^Chose "Substack"\n/)
  expect(record(w)).toHaveLength(1)
  expect(firstDone).toBe(false)
  await ui.unmount()
})

test('a store write that fails still answers the call, with a toast', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'd1/o1' })
  w.breakStore()
  await ui.press({ key: 'choose' })
  await w.clock.advance(300)

  const got = await call
  expect(got.result).toContain('chose "Substack" (user)')
  expect(got.result).not.toContain('On record')
  expect(w.toasts.join()).toContain('the record was not saved')
  await ui.unmount()
})

test('an unknown kind with options draws cards', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await ask($, w, { title: 'T', decisions: [{ kind: 'carousel', prompt: 'Pick', options: OPTIONS }] })
  const ui = await $.ui.mount(questionPane('tu1'))

  expect(await ui.find({ type: 'Button', key: 'd1/o3' })).toBeDefined()
  await ui.unmount()
})

test('input that cannot be drawn is refused with what to fix', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const got = await (await ask($, w, { title: 'T', decisions: [{ kind: 'carousel', prompt: 'Pick' }] })).call

  expect(got.deny).toContain('decisions[0].kind')
  expect(record(w)).toEqual([])
})

test('a call without a door is refused, so nobody is told it is easy to undo', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const got = (await $.tool.run({ tool: DECIDE, tool_use_id: 'tu1', title: 'T', decisions: [{ prompt: 'Pick', options: OPTIONS }] } as never)) as unknown as { deny?: string }

  expect(got.deny).toContain('decisions[0].door is required')
  expect(w.panes.size).toBe(0)
  expect(record(w)).toEqual([])
})

test('a multi-select decision collects several picks', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, { title: 'T', decisions: [{ prompt: 'Which?', options: OPTIONS, multi: true }] })
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'd1/o1' })
  await ui.press({ key: 'd1/o3' })
  await ui.press({ key: 'd1/o1' })
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })
  await w.clock.advance(300)

  await call
  expect(record(w)[0]).toMatchObject({ value: ['o3', 'o2'], by: 'user' })
  await ui.unmount()
})
