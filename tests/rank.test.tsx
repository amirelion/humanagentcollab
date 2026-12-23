import { expect, test } from 'claude-code/testing'

import { RECORD_KEY, PANE, START, SURFACES, ask, entry, questionPane, record, world } from './kit'

const ITEMS = [{ label: 'Speed', detail: 'Loads fast' }, { label: 'Price' }, { label: 'Design' }]
const RANK = { title: 'Priorities', decisions: [{ kind: 'rank', prompt: 'What matters most?', items: ITEMS, recommendation: { value: ['i3', 'i1', 'i2'], confidence: 70 } }] }
const oneWay = { ...RANK, decisions: [{ ...RANK.decisions[0], door: 'one-way' }] }

for (const surface of [...SURFACES, 'terminal'] as const) {
  test(`${surface}: a ranking starts on Claude's order and moves with the arrows, the same arrow again and again`, async ($, on) => {
    const w = world(on)
    await $.session.start(START)
    const { call } = await ask($, w, RANK)
    const ui = await $.ui.mount({ ...questionPane('tu1'), surface } as never)

    expect(await ui.find({ text: /1\. Design/ })).toBeDefined()
    await ui.press({ key: 'd1/i2/up' })
    await ui.press({ key: 'd1/i2/up' })
    expect(await ui.find({ text: /1\. Price/ })).toBeDefined()
    // Past the ends an arrow changes nothing.
    await ui.press({ key: 'd1/i2/up' })
    await ui.press({ key: 'd1/i1/down' })
    await ui.press({ key: 'choose' })

    expect((await call).result).toMatch(/^Chose #1 "Price" → #2 "Design" → #3 "Speed"\n/)
    expect(record(w)[0]).toMatchObject({ value: ['i2', 'i3', 'i1'], by: 'user' })
    await ui.unmount()
  })
}

test('a one-way ranking starts as listed, says it is not ranked, and leaves it to the person', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, oneWay)
  const ui = await $.ui.mount(questionPane('tu1'))

  expect(await ui.find({ text: /1\. Speed/ })).toBeDefined()
  expect(await ui.find({ text: /not ranked yet/ })).toBeDefined()
  expect(await ui.find({ key: 'decide-for-me' })).toBeUndefined()
  await ui.press({ key: 'd1/i1/down' })
  expect(await ui.find({ text: /not ranked yet/ })).toBeUndefined()
  await ui.press({ key: 'choose' })
  await call
  expect(record(w)[0]).toMatchObject({ value: ['i2', 'i1', 'i3'], by: 'user' })
  await ui.unmount()
})

test('two quick presses, before the pane is drawn again, both count', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, { ...RANK, decisions: [{ ...RANK.decisions[0], recommendation: undefined }] })
  const ui = await $.ui.mount(questionPane('tu1'))
  await Promise.all([ui.press({ key: 'd1/i3/up' }), ui.press({ key: 'd1/i3/up' })])
  await ui.press({ key: 'choose' })
  await call
  expect(record(w)[0]).toMatchObject({ value: ['i3', 'i1', 'i2'] })
  await ui.unmount()
})

test('"not ranked yet" goes once the person ranks, even back to the listed order, and never shows on the record', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, oneWay)
  const ui = await $.ui.mount(questionPane('tu1'))
  // Nothing moves past the end, so nothing is ranked by that.
  await ui.press({ key: 'd1/i1/up' })
  expect(await ui.find({ text: /not ranked yet/ })).toBeDefined()
  await ui.press({ key: 'd1/i1/down' })
  await ui.press({ key: 'd1/i1/up' })
  expect(await ui.find({ text: /1\. Speed/ })).toBeDefined()
  expect(await ui.find({ text: /not ranked yet/ })).toBeUndefined()
  await ui.press({ key: 'choose' })
  await call
  await ui.unmount()

  await $.command.run({ command: 'hac', args: 'record' } as never)
  const panel = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
  await panel.press({ key: 'edit-e1' })
  expect(await panel.find({ text: /1\. Speed/ })).toBeDefined()
  expect(await panel.find({ text: /not ranked yet/ })).toBeUndefined()
  await panel.unmount()
})

for (const [by, value] of [['dismissed', null], ['typed', 'A first']] as const) {
  test(`a ${by} ranking opened on the record is saved in the order it shows`, async ($, on) => {
    const items = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]
    const w = world(on, { [RECORD_KEY]: [entry('e1', { value, by, status: by === 'typed' ? 'decided' : 'dismissed' }, { kind: 'rank', options: undefined, items })] })
    await $.session.start(START)
    await $.command.run({ command: 'hac', args: 'record' } as never)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
    await ui.press({ key: 'edit-e1' })
    await ui.press({ key: 'save' })
    expect(record(w)[0]).toMatchObject({ value: ['a', 'b'], by: 'user', status: 'decided' })
    await ui.unmount()
  })
}

test('a ranking on the record can be put in another order', async ($, on) => {
  const items = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }]
  const w = world(on, { [RECORD_KEY]: [entry('e1', { value: ['a', 'b', 'c'] }, { kind: 'rank', options: undefined, items })] })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
  await ui.press({ key: 'edit-e1' })
  // Twice before the panel is drawn again: both count.
  await Promise.all(['d1/c/up', 'd1/c/up'].map(key => ui.press({ key })))
  await ui.press({ key: 'save' })

  expect(record(w)[0]).toMatchObject({ value: ['c', 'a', 'b'] })
  expect(w.prompts[0]).toContain('from #1 "A" → #2 "B" → #3 "C" to #1 "C" → #2 "A" → #3 "B"')
  await ui.unmount()
})

test('quick presses on a slider, on switches and on several cards all count too', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, {
    title: 'T',
    decisions: [
      { kind: 'slider', prompt: 'How much?', min: 0, max: 100, step: 5, default: 50 },
      { kind: 'switches', prompt: 'Which on?', items: ['A', 'B'] },
      { kind: 'cards', prompt: 'Which ones?', multi: true, options: ['X', 'Y', 'Z'] },
    ],
  })
  const ui = await $.ui.mount(questionPane('tu1'))
  await Promise.all(['d1/plus', 'd1/plus', 'd1/plus', 'd1/minus', 'd2/i1', 'd2/i2', 'd3/o1', 'd3/o3'].map(key => ui.press({ key })))
  await ui.press({ key: 'choose' })
  await call
  expect(record(w).map(e => e.value)).toEqual([['o1', 'o3'], { i1: true, i2: true }, 60])
  await ui.unmount()
})

for (const [by, value] of [['dismissed', null], ['typed', 'mine']] as const) {
  test(`${by} switches are saved as shown, and ${by} cards take a new pick, on the record`, async ($, on) => {
    const was = { value, by, status: by === 'typed' ? 'decided' : 'dismissed' }
    const items = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]
    const w = world(on, { [RECORD_KEY]: [entry('e2', was, { multi: true }), entry('e1', was, { kind: 'switches', options: undefined, items })] })
    await $.session.start(START)
    await $.command.run({ command: 'hac', args: 'record' } as never)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
    await ui.press({ key: 'edit-e1' })
    await ui.press({ key: 'save' })
    await ui.press({ key: 'edit-e2' })
    await ui.press({ key: 'd1/o1' })
    await ui.press({ key: 'save' })
    expect(record(w).map(e => e.value)).toEqual([['o1'], { a: false, b: false }])
    await ui.unmount()
  })
}
