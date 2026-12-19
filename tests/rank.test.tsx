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

    expect((await call).result).toMatch(/^Chose #1 Price → #2 Design → #3 Speed\n/)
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

test('a ranking on the record can be put in another order', async ($, on) => {
  const items = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]
  const w = world(on, { [RECORD_KEY]: [entry('e1', { value: ['a', 'b'] }, { kind: 'rank', options: undefined, items })] })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
  await ui.press({ key: 'edit-e1' })
  await ui.press({ key: 'd1/b/up' })
  await ui.press({ key: 'save' })

  expect(record(w)[0]).toMatchObject({ value: ['b', 'a'] })
  expect(w.prompts[0]).toContain('from #1 A → #2 B to #1 B → #2 A')
  await ui.unmount()
})
