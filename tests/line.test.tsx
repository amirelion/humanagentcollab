import { expect, test } from 'claude-code/testing'

import { START, ask, questionPane, record, world } from './kit'

// The drag line's own drawing. It is made of filled boxes placed by the
// layout: a character is as wide as its font makes it, so a line of them
// does not keep to the columns the pointer is counted in (seen live: marks
// 1.6 stops apart, and the rest wrapped out of sight).

type Scale = { min: number; max: number; step: number; default?: number }
type Found = { props: Record<string, unknown> }
type Ui = { findAll: (q: { type: string; in: string }) => Promise<Found[]> }

const IN = 'drag-d1'
const asked = (s: Scale) => ({ title: 'Line', decisions: [{ kind: 'slider', prompt: 'How much?', ...s }] })
const num = (v: unknown): number => (typeof v === 'number' ? v : NaN)
const middle = (f: Found | undefined): number => num(f?.props.left) + num(f?.props.width) / 2
const near = (a: number, b: number): void => expect(Math.abs(a - b)).toBeLessThan(0.002)

async function line(ui: Ui) {
  const boxes = await ui.findAll({ type: 'Box', in: IN })
  const named = (key: string): Found | undefined => boxes.find(b => b.props.key === key)

  return {
    boxes: boxes.filter(b => b.props.position === 'absolute'),
    texts: await ui.findAll({ type: 'Text', in: IN }),
    knob: named('knob'),
    rest: named('rest'),
    done: named('done'),
    marks: boxes.filter(b => String(b.props.key).startsWith('mark-')),
  }
}

for (const columns of [32, 24, 19]) {
  test(`at ${columns} columns the line has 11 even marks and the knob sits on the mark of every value`, async ($, on) => {
    const w = world(on)
    await $.session.start(START)
    const { call } = await ask($, w, asked({ min: 0, max: 10, step: 1, default: 5 }))
    const ui = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })
    await ui.resize({ columns, rows: 1, in: IN })

    const first = await line(ui)
    expect(first.texts).toHaveLength(0)
    expect(first.marks).toHaveLength(11)
    const at = first.marks.map(middle)
    const gap = (at[10]! - at[0]!) / 10
    at.forEach((x, i) => near(x, at[0]! + i * gap))
    // Each is a border, which a screen draws equally thick wherever it stands; a fill can round a pixel wider.
    const strokes = (await ui.findAll({ type: 'Box', in: IN })).filter(b => b.props.width === 0 && b.props.borderStyle === 'single')
    expect(strokes).toHaveLength(11)
    // The line runs from the first mark to the last.
    near(num(first.rest?.props.left), at[0]!)
    near(num(first.rest?.props.left) + num(first.rest?.props.width), at[10]!)

    await ui.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: IN })
    for (let v = 0; v <= 10; v += 1) {
      await ui.pointer({ type: 'move', x: Math.floor(at[v]!), y: 0, fine: { x: at[v]!, y: 0.5 }, button: 'left', in: IN })
      const l = await line(ui)
      near(middle(l.knob), at[v]!)
      near(num(l.done?.props.left) + num(l.done?.props.width), at[v]!)
      expect(await ui.find({ text: new RegExp(`^${v}$`) })).toBeDefined()
      for (const b of l.boxes) {
        expect(num(b.props.left)).toBeGreaterThanOrEqual(0)
        expect(num(b.props.left) + num(b.props.width)).toBeLessThanOrEqual(columns)
      }
    }
    await ui.pointer({ type: 'up', x: 0, y: 0, button: 'left', in: IN })
    await ui.press({ key: 'choose' })
    await call
    expect(record(w)[0]).toMatchObject({ value: 10 })
    await ui.unmount()
  })
}

test('when the last step falls short of the end, each mark still stands where its value is', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, asked({ min: 0, max: 10, step: 3, default: 3 }))
  const ui = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })
  await ui.resize({ columns: 32, rows: 1, in: IN })

  const l = await line(ui)
  expect(l.marks).toHaveLength(4)
  near(middle(l.knob), middle(l.marks[1]))
  await ui.pointer({ type: 'down', x: 31, y: 0, button: 'left', in: IN })
  near(middle((await line(ui)).knob), middle(l.marks[3]))
  w.closePane('hac-q-tu1', 'unload')
  await call
  await ui.unmount()
})

test('a scale of many steps has no marks, and dragging past either end gives the end', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, asked({ min: 0, max: 100, step: 1, default: 40 }))
  const ui = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })
  await ui.resize({ columns: 32, rows: 1, in: IN })

  expect((await line(ui)).marks).toHaveLength(0)
  await ui.pointer({ type: 'down', x: 10, y: 0, button: 'left', in: IN })
  await ui.pointer({ type: 'move', x: 50, y: 0, fine: { x: 50, y: 0.5 }, button: 'left', in: IN })
  expect(await ui.find({ text: /^100$/ })).toBeDefined()
  await ui.pointer({ type: 'move', x: -9, y: 0, fine: { x: -9, y: 0.5 }, button: 'left', in: IN })
  expect(await ui.find({ text: /^0$/ })).toBeDefined()
  w.closePane('hac-q-tu1', 'unload')
  await call
  await ui.unmount()
})
