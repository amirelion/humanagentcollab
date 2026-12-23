import { expect, test } from 'claude-code/testing'

import { START, ask, questionPane, record, world } from './kit'

const pictures = async (ui: { findAll: (q: { type: string }) => Promise<{ props: Record<string, unknown> }[]> }): Promise<string[]> =>
  (await ui.findAll({ type: 'Svg' })).map(f => String(f.props.alt))

const SWITCHES = {
  title: 'Extras',
  decisions: [{ prompt: 'Which extras?', items: [{ label: 'Dark mode', detail: 'Follows the system.' }, { label: 'Export' }], recommendation: { value: { i1: true } } }],
}
const SLIDER = {
  title: 'Length',
  decisions: [{ prompt: 'How long?', min: 0, max: 100, step: 10, unit: '%', minLabel: 'short', maxLabel: 'long', default: 40 }],
}

test('switches start on Claude\'s pick, flip on a press, and return each item as yes or no', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, SWITCHES)
  const ui = await $.ui.mount(questionPane('tu1'))

  expect(await pictures(ui)).toEqual(['Dark mode: yes', 'Export: no'])
  await ui.press({ key: 'd1/i1' })
  await ui.press({ key: 'd1/i2' })
  expect(await pictures(ui)).toEqual(['Dark mode: no', 'Export: yes'])
  await ui.press({ key: 'd1/i1' })
  await ui.press({ key: 'choose' })

  expect((await call).result).toContain('"Dark mode": yes; "Export": yes')
  expect(record(w)[0]).toMatchObject({ value: { i1: true, i2: true }, by: 'user' })
  await ui.unmount()
})

test('with the mobile element table the switches are buttons that say Yes or No', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await ask($, w, SWITCHES)
  const ui = await $.ui.mount(questionPane('tu1', 'dock', 'mobile'))

  expect((await ui.find({ key: 'd1/i1' }))?.text).toMatch(/Yes.*Dark mode/)
  await ui.press({ key: 'd1/i1' })
  expect((await ui.find({ key: 'd1/i1' }))?.text).toMatch(/No.*Dark mode/)
  await ui.unmount()
})

test('slider "+" from 40 with step 10 gives 50, the line jumps there, and it stops at the ends', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, SLIDER)
  const ui = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })

  expect(await ui.find({ text: /^40%$/ })).toBeDefined()
  await ui.press({ key: 'd1/plus' })
  expect(await ui.find({ text: /^50%$/ })).toBeDefined()
  await ui.post({ reqId: 'tu1', id: 'd1', value: 100 }, { in: 'drag-d1' })
  expect(await ui.find({ text: /^100%$/ })).toBeDefined()
  await ui.press({ key: 'd1/plus' })
  expect(await ui.find({ text: /^100%$/ })).toBeDefined()
  await ui.post({ reqId: 'tu1', id: 'd1', value: 0 }, { in: 'drag-d1' })
  await ui.press({ key: 'd1/minus' })
  expect(await ui.find({ text: /^0%$/ })).toBeDefined()
  await ui.post({ reqId: 'tu1', id: 'd1', value: 70 }, { in: 'drag-d1' })
  await ui.press({ key: 'choose' })

  expect((await call).result).toContain('70% (from 0 "short" to 100 "long")')
  expect(record(w)[0]).toMatchObject({ value: 70 })
  await ui.unmount()
})

test('a drag on the slider\'s strip sets the value; anything else it posts is ignored', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await ask($, w, SLIDER)
  const ui = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })

  expect(await ui.find({ type: 'Client', key: 'drag-d1' })).toBeDefined()
  await ui.post({ reqId: 'tu1', id: 'd1', value: 62 }, { in: 'drag-d1' })
  expect(await ui.find({ text: /^60%$/ })).toBeDefined()
  await ui.post({ reqId: 'tu1', id: 'd1', value: 900 }, { in: 'drag-d1' })
  expect(await ui.find({ text: /^100%$/ })).toBeDefined()
  await ui.post({ reqId: 'tu1', id: 'd1', value: 'lots' }, { in: 'drag-d1' })
  await ui.post({ reqId: 'other', id: 'd1', value: 10 }, { in: 'drag-d1' })
  await ui.post({ reqId: 'tu1', id: 'nope', value: 10 }, { in: 'drag-d1' })
  expect(await ui.find({ text: /^100%$/ })).toBeDefined()
  await ui.unmount()
})

test('with the mobile element table the slider is drawn with its buttons and no drag strip', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await ask($, w, SLIDER)
  const ui = await $.ui.mount(questionPane('tu1', 'dock', 'mobile'))

  expect(await ui.find({ type: 'Client' })).toBeUndefined()
  await ui.press({ key: 'd1/plus' })
  expect(await ui.find({ text: /^50%$/ })).toBeDefined()
  await ui.unmount()
})

test('a dial starts on the recommendation and steps like a slider, drawn as a picture where it cannot be turned', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, {
    title: 'Tone',
    decisions: [{ kind: 'dial', prompt: 'How playful?', min: 1, max: 5, step: 1, recommendation: { value: 4, confidence: 70 } }],
  })
  const ui = await $.ui.mount(questionPane('tu1', 'dock', 'mobile'))

  expect(await pictures(ui)).toEqual(['How playful? 4 (1 to 5)'])
  await ui.press({ key: 'd1/minus' })
  expect(await pictures(ui)).toEqual(['How playful? 3 (1 to 5)'])
  await ui.press({ key: 'choose' })
  expect((await call).result).toContain('3 (range 1 to 5)')
  await ui.unmount()
})

// On the desktop app the point is dragged instead: see area.test.tsx.
for (const surface of ['mobile'] as const) {
  test(`${surface}: map cell (4,1) gives { x: 90, y: 30 }`, async ($, on) => {
    const w = world(on)
    await $.session.start(START)
    const { call } = await ask($, w, {
      title: 'Balance',
      decisions: [{ kind: 'map2x2', prompt: 'Where should it sit?', xLabel: 'Speed', yLabel: 'Polish' }],
    })
    const ui = await $.ui.mount(questionPane('tu1', 'dock', surface))

    expect(await ui.find({ text: /Speed 50 · Polish 50/ })).toBeDefined()
    await ui.press({ key: 'd1/cell-4-1' })
    expect(await ui.find({ text: /Speed 90 · Polish 30/ })).toBeDefined()
    await ui.press({ key: 'choose' })
    expect((await call).result).toContain('"Speed" 90, "Polish" 30')
    expect(record(w)[0]).toMatchObject({ value: { x: 90, y: 30 } })
    await ui.unmount()
  })
}

test('a waiting slider on the desktop is one draggable line: no second scale of stops to click', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, SLIDER)
  const ui = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })

  expect(await ui.find({ type: 'Client', key: 'drag-d1' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'd1/at-0' })).toBeUndefined()
  expect(await ui.find({ text: /Drag or click along the line/ })).toBeDefined()
  w.closePane('hac-q-tu1', 'unload')
  await call
  await ui.unmount()
})
