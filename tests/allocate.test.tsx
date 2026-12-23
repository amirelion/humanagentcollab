import { expect, test } from 'claude-code/testing'

import { PANE, RECORD_KEY, START, SURFACES, ask, entry, questionPane, record, world } from './kit'

const split = (over: object = {}) => ({
  title: 'Budget',
  decisions: [{ kind: 'allocate', prompt: 'Where does it go?', items: [{ label: 'Ads' }, { label: 'Events' }, { label: 'Content' }], recommendation: { value: { i1: 50, i2: 30, i3: 20 } }, ...over }],
})

for (const surface of [...SURFACES, 'terminal'] as const) {
  test(`${surface}: a split counts only when it adds up, and says what is remaining or over`, async ($, on) => {
    const w = world(on)
    await $.session.start(START)
    const { call } = await ask($, w, split())
    const ui = await $.ui.mount({ ...questionPane('tu1'), surface } as never)

    expect(await ui.find({ text: /Adds up to 100%/ })).toBeDefined()
    expect(await ui.find({ key: 'd1/rebalance' })).toBeUndefined()
    await ui.press({ key: 'd1/i1/minus' })
    expect(await ui.find({ text: /^5% remaining of 100%/ })).toBeDefined()
    await ui.press({ key: 'choose' })
    expect(w.toasts).toContain('Make the parts add up to 100% first')
    expect(record(w)).toEqual([])
    await ui.press({ key: 'd1/i2/plus' })
    await ui.press({ key: 'd1/i3/plus' })
    expect(await ui.find({ text: /^5% over 100%/ })).toBeDefined()
    await ui.press({ key: 'd1/i3/minus' })
    await ui.press({ key: 'choose' })

    expect((await call).result).toMatch(/^Chose "Ads": 45%; "Events": 35%; "Content": 20%\n/)
    expect(record(w)[0]).toMatchObject({ value: { i1: 45, i2: 35, i3: 20 }, by: 'user' })
    await ui.unmount()
  })
}

test('a one-way split starts at nothing: no pick ahead of time, and Choose waits for the total', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, split({ door: 'one-way', default: { i1: 50, i2: 30, i3: 20 } }))
  const ui = await $.ui.mount(questionPane('tu1', 'dock', 'mobile'))

  expect(await ui.find({ text: /Nothing chosen yet/ })).toBeDefined()
  expect(await ui.find({ text: /100% remaining/ })).toBeDefined()
  for (const key of ['decide-for-me', 'park']) expect(await ui.find({ key }), key).toBeUndefined()
  await ui.press({ key: 'choose' })
  expect(record(w)).toEqual([])
  await ui.press({ key: 'd1/i2/plus' })
  expect(await ui.find({ text: /Nothing chosen yet/ })).toBeUndefined()
  await ui.press({ key: 'd1/rebalance' })
  await ui.press({ key: 'choose' })
  await call
  expect(record(w)[0]).toMatchObject({ value: { i1: 0, i2: 100, i3: 0 }, by: 'user' })
  await ui.unmount()
})

test('on the desktop each bucket has a line to drag; what it posts is checked and moves that bucket alone', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, split())
  const ui = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })
  const post = (id: unknown, value: unknown) => ui.post({ reqId: 'tu1', id, value } as never, { in: 'drag-d1/i1' })

  await post('d1/i1', 62)
  expect(await ui.find({ text: /^60%$/ })).toBeDefined()
  await post('d1/i1', 900)
  expect(await ui.find({ text: /^50% over 100%/ })).toBeDefined()
  for (const bad of ['d1', 'd1/nope', 'other/i1']) await post(bad, 10)
  await post('d1/i1', 'lots')
  expect(await ui.find({ text: /^50% over 100%/ })).toBeDefined()
  await post('d1/i1', 50)
  await ui.press({ key: 'choose' })
  await call
  expect(record(w)[0]).toMatchObject({ value: { i1: 50, i2: 30, i3: 20 } })
  await ui.unmount()
})

test('a drag on the Record tab starts from the split on record', async ($, on) => {
  const items = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]
  const w = world(on, { [RECORD_KEY]: [entry('e1', { value: { a: 60, b: 40 } }, { kind: 'allocate', options: undefined, items, total: 100, step: 5, unit: '%' })] })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
  await ui.press({ key: 'edit-e1' })
  await ui.post({ reqId: 'e1', id: 'd1/a', value: 70 }, { in: 'drag-d1/a' })
  expect(await ui.find({ text: /^10% over 100%/ })).toBeDefined()
  await ui.press({ key: 'save' })
  expect(w.toasts).toContain('Make the parts add up to 100% first')
  await ui.press({ key: 'd1/b/minus' })
  await ui.press({ key: 'd1/b/minus' })
  await ui.press({ key: 'save' })
  expect(record(w)[0]).toMatchObject({ value: { a: 70, b: 30 } })
  await ui.unmount()
})

test('two quick presses, before the pane is drawn again, both count', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, split())
  const ui = await $.ui.mount(questionPane('tu1'))
  await Promise.all([ui.press({ key: 'd1/i1/minus' }), ui.press({ key: 'd1/i2/plus' })])
  // Rebalance, drawn while 5 are over, works on what is set when it is pressed.
  await ui.press({ key: 'd1/i3/plus' })
  await Promise.all([ui.press({ key: 'd1/i3/minus' }), ui.press({ key: 'd1/rebalance' })])
  await ui.press({ key: 'choose' })
  await call
  expect(record(w)[0]).toMatchObject({ value: { i1: 45, i2: 35, i3: 20 } })
  await ui.unmount()
})

test('− stops at 0 and ＋ at the total', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, split({ door: 'one-way', step: 60 }))
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'd1/i1/minus' })
  expect(await ui.find({ text: /^100% remaining of 100%/ })).toBeDefined()
  // The second press gives only the 40 that are missing, the third nothing.
  for (let i = 0; i < 3; i++) await ui.press({ key: 'd1/i1/plus' })
  expect(await ui.find({ text: /Adds up to 100%/ })).toBeDefined()
  await ui.press({ key: 'd1/i2/plus' })
  expect(await ui.find({ text: /^60% over 100%/ })).toBeDefined()
  await ui.press({ key: 'd1/i2/minus' })
  await ui.press({ key: 'choose' })
  await call
  expect(record(w)[0]).toMatchObject({ value: { i1: 100, i2: 0, i3: 0 } })
  await ui.unmount()
})

test('a total that steps do not fit is still met: the last press is a shorter one, both ways', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, { title: 'T', decisions: [{ kind: 'allocate', prompt: 'Hours?', door: 'one-way', items: ['A', 'B'], total: 50, step: 20, unit: 'h' }] })
  const ui = await $.ui.mount(questionPane('tu1'))
  for (const key of ['d1/i1/plus', 'd1/i2/plus', 'd1/i2/plus']) await ui.press({ key })
  expect(await ui.find({ text: /Adds up to 50h/ })).toBeDefined()
  await ui.press({ key: 'd1/i1/plus' })
  await ui.press({ key: 'd1/i1/minus' })
  await ui.press({ key: 'choose' })
  await call
  expect(record(w)[0]).toMatchObject({ value: { i1: 20, i2: 30 } })
  await ui.unmount()
})
