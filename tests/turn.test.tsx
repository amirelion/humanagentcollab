import { expect, test } from 'claude-code/testing'

import { PANE, START, ask, questionPane, record, world } from './kit'

// The dial itself turns: its arc, knob and face are one region that follows
// the pointer. Sizes are in pixels here; the region counts in cells of 8.4 by 20.

type Found = { props: Record<string, unknown> }
type Ui = { findAll: (q: { type: string; in: string }) => Promise<Found[]> }

const IN = 'drag-d1'
const [CX, CY, R] = [105, 96, 80]
const asked = (s: Record<string, unknown> = {}) => ({
  title: 'Dial',
  decisions: [{ kind: 'dial', prompt: 'How spicy?', min: 0, max: 10, step: 1, minLabel: 'mild', maxLabel: 'fire', default: 5, ...s }],
})
const at = (x: number, y: number) => ({ x: Math.floor(x / 8.4), y: Math.floor(y / 20), fine: { x: x / 8.4, y: y / 20 } })
/** The place at `t` along the arc, 0 at its left end and 1 at its right, at a distance from its middle. */
const on_ = (t: number, r = R) => at(CX - r * Math.cos(Math.PI * t), CY - r * Math.sin(Math.PI * t))
const px = (f: Found | undefined) => ({
  x: (Number(f?.props.left) + Number(f?.props.width) / 2) * 8.4,
  y: (Number(f?.props.top) + Number(f?.props.height) / 2) * 20,
})
const knob = async (ui: Ui) => px((await ui.findAll({ type: 'Box', in: IN })).find(b => b.props.key === 'knob'))
const isAt = async (ui: Ui, t: number): Promise<void> => {
  const k = await knob(ui)
  expect(Math.abs(k.x - (CX - R * Math.cos(Math.PI * t)))).toBeLessThan(0.1)
  expect(Math.abs(k.y - (CY - R * Math.sin(Math.PI * t)))).toBeLessThan(0.1)
}
const face = async (ui: Ui): Promise<string> =>
  (await ui.findAll({ type: 'Text', in: IN })).map(f => String((f as { text?: string }).text ?? f.props.children)).join('')

test('a dial is turned by its knob: it follows the pointer around the arc, step by step', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, asked())
  const ui = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })
  await ui.resize({ columns: 25, rows: 7, in: IN })
  await isAt(ui as never, 0.5)

  await ui.pointer({ type: 'down', ...on_(0.5), button: 'left', in: IN })
  for (let v = 0; v <= 10; v += 1) {
    // Off the arc by a little, as a hand is.
    await ui.pointer({ type: 'move', ...on_(v / 10 + 0.02, R + 9), button: 'left', in: IN })
    await isAt(ui as never, v / 10)
    expect(await face(ui as never)).toBe(String(v))
  }
  // Under the arc, either end is the end.
  await ui.pointer({ type: 'move', ...at(CX - 60, CY + 30), button: 'left', in: IN })
  await isAt(ui as never, 0)
  await ui.pointer({ type: 'move', ...at(CX + 60, CY + 30), button: 'left', in: IN })
  await isAt(ui as never, 1)
  await ui.pointer({ type: 'move', ...on_(0.8), button: 'left', in: IN })
  await ui.pointer({ type: 'up', ...on_(0.8), in: IN })
  await isAt(ui as never, 0.8)
  await ui.press({ key: 'd1/minus' })
  await isAt(ui as never, 0.7)
  await ui.press({ key: 'choose' })
  await call
  expect(record(w)[0]).toMatchObject({ value: 7 })
  await ui.unmount()
})

test('a click on the arc sends the knob there; a pointer that only passes over changes nothing', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, asked())
  const ui = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })
  await ui.resize({ columns: 25, rows: 7, in: IN })

  await ui.pointer({ type: 'move', ...on_(0.9), in: IN })
  await isAt(ui as never, 0.5)
  await ui.pointer({ type: 'down', ...on_(0.2), button: 'left', in: IN })
  await ui.pointer({ type: 'up', ...on_(0.2), in: IN })
  await isAt(ui as never, 0.2)
  w.closePane('hac-q-tu1', 'unload')
  await call
  await ui.unmount()
})

test('the face turns with the hand: pressing it changes nothing, turning it a quarter moves the knob half the arc', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, asked({ default: 2 }))
  const ui = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })
  await ui.resize({ columns: 25, rows: 7, in: IN })

  await ui.pointer({ type: 'down', ...on_(0.5, 30), button: 'left', in: IN })
  await isAt(ui as never, 0.2)
  for (const t of [0.6, 0.7, 0.8, 0.9, 1]) await ui.pointer({ type: 'move', ...on_(t, 30), button: 'left', in: IN })
  await isAt(ui as never, 0.7)
  await ui.pointer({ type: 'up', ...on_(1, 30), in: IN })
  await isAt(ui as never, 0.7)
  w.closePane('hac-q-tu1', 'unload')
  await call
  await ui.unmount()
})

test('the dial shows its value on its face, with no second line to drag and no picture that reloads', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, asked({ min: 0, max: 100, step: 10, unit: '%', default: 40 }))
  const ui = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })
  await ui.resize({ columns: 25, rows: 7, in: IN })

  expect(await face(ui as never)).toBe('40%')
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  expect(await ui.find({ text: /Drag or click along the line/ })).toBeUndefined()
  expect(await ui.find({ text: /Turn the dial/ })).toBeDefined()
  w.closePane('hac-q-tu1', 'unload')
  await call
  await ui.unmount()
})

for (const kind of ['dial', 'slider']) {
  test(`a past ${kind} is changed on the Record tab by dragging too, and only Save keeps it`, async ($, on) => {
    const w = world(on)
    await $.session.start(START)
    const { call } = await ask($, w, asked({ kind }))
    const q = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })
    await q.press({ key: 'choose' })
    await call
    await q.unmount()

    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
    await ui.press({ key: 'tab-record' })
    await ui.press({ key: 'edit-e1' })
    const drawn = async () => ((await ui.find({ type: 'Client', key: IN }))?.props.props as { value?: number } | undefined)?.value
    expect(await drawn()).toBe(5)
    await ui.post({ reqId: 'e1', id: 'd1', value: 8.2 }, { in: IN })
    expect(await drawn()).toBe(8)
    await ui.post({ reqId: 'e9', id: 'd1', value: 1 }, { in: IN })
    await ui.post({ reqId: 'e1', id: 'd1', value: 'lots' }, { in: IN })
    expect(await drawn()).toBe(8)
    expect(record(w)[0]).toMatchObject({ value: 5 })
    await ui.press({ key: 'save' })
    expect(record(w)[0]).toMatchObject({ value: 8 })
    await ui.unmount()
  })
}
