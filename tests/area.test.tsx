import { expect, test } from 'claude-code/testing'

import { PANE, RECORD_KEY, START, ask, entry, questionPane, record, world } from './kit'

// On the desktop app the 2x2 map is one region: press anywhere on it, or drag
// the point, and it follows. Counted in the region's cells (25 by 11), the map
// leaves 1.5 at each side and 0.6 at top and bottom.

const IN = 'drag-d1'
const MAP = { title: 'Balance', decisions: [{ kind: 'map2x2', prompt: 'Where should it sit?', xLabel: 'Speed', yLabel: 'Polish' }] }
/** The place of a value on the map, as a pointer gives it. */
const SQUARE = { left: 1.5, top: 0.6, width: 22, height: 9.8 }
const at = (x: number, y: number) => {
  const fine = { x: SQUARE.left + (x / 100) * SQUARE.width, y: SQUARE.top + (1 - y / 100) * SQUARE.height }

  return { x: Math.floor(fine.x), y: Math.floor(fine.y), fine }
}

test('the map on the desktop is pressed or dragged anywhere, and its point follows', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, MAP)
  const ui = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })
  await ui.resize({ columns: 25, rows: 11, in: IN })

  expect(await ui.find({ type: 'Button', key: 'd1/cell-4-1' })).toBeUndefined()
  expect(await ui.find({ text: /Drag the point, or press anywhere on the map/ })).toBeDefined()
  expect(await ui.find({ text: /Speed 50 · Polish 50/ })).toBeDefined()

  await ui.pointer({ type: 'down', ...at(90, 30), button: 'left', in: IN })
  expect(await ui.find({ text: /Speed 90 · Polish 30/ })).toBeDefined()
  await ui.pointer({ type: 'move', ...at(23, 77), button: 'left', in: IN })
  expect(await ui.find({ text: /Speed 23 · Polish 77/ })).toBeDefined()
  // Past the edge the point stays at the edge.
  await ui.pointer({ type: 'move', x: 30, y: 12, fine: { x: 30, y: 12 }, button: 'left', in: IN })
  expect(await ui.find({ text: /Speed 100 · Polish 0/ })).toBeDefined()
  await ui.pointer({ type: 'up', x: 30, y: 12, in: IN })
  // A pointer passing over changes nothing.
  await ui.pointer({ type: 'move', ...at(50, 50), in: IN })
  expect(await ui.find({ text: /Speed 100 · Polish 0/ })).toBeDefined()

  await ui.pointer({ type: 'down', ...at(90, 30), button: 'left', in: IN })
  await ui.pointer({ type: 'up', ...at(90, 30), in: IN })
  await ui.press({ key: 'choose' })
  expect((await call).result).toContain('"Speed" 90, "Polish" 30')
  expect(record(w)[0]).toMatchObject({ value: { x: 90, y: 30 } })
  await ui.unmount()
})

test('the point is drawn where its value is', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, { ...MAP, decisions: [{ ...MAP.decisions[0], recommendation: { value: { x: 80, y: 20 } } }] })
  const ui = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })
  await ui.resize({ columns: 25, rows: 11, in: IN })

  const point = (await ui.findAll({ type: 'Box', in: IN })).find(b => b.props.key === 'point')!
  const middle = { x: Number(point.props.left) + Number(point.props.width) / 2, y: Number(point.props.top) + Number(point.props.height) / 2 }
  expect(Math.abs(middle.x - at(80, 20).fine.x)).toBeLessThan(0.01)
  expect(Math.abs(middle.y - at(80, 20).fine.y)).toBeLessThan(0.01)
  // In a corner the point is whole inside the region.
  const halo = (await ui.findAll({ type: 'Box', in: IN })).find(b => b.props.key === 'halo')!
  expect(Number(halo.props.left)).toBeGreaterThanOrEqual(0)
  w.closePane('hac-q-tu1', 'unload')
  await call
  await ui.unmount()
})

test('a past map answer is changed on the Record tab by dragging, and posts that are not a point are ignored', async ($, on) => {
  const past = entry('e1', { value: { x: 50, y: 50 } }, { kind: 'map2x2', prompt: 'Where?', options: undefined, xLabel: 'Speed', yLabel: 'Polish' })
  const w = world(on, { [RECORD_KEY]: [past] })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
  await ui.press({ key: 'edit-e1' })

  await ui.post({ reqId: 'e1', id: 'd1', value: { x: 12.4, y: 88 } }, { in: IN })
  expect(await ui.find({ text: /Speed 12 · Polish 88/ })).toBeDefined()
  await ui.post({ reqId: 'e1', id: 'd1', value: { x: 'far' } }, { in: IN })
  await ui.post({ reqId: 'e1', id: 'd1', value: 40 }, { in: IN })
  expect(await ui.find({ text: /Speed 12 · Polish 88/ })).toBeDefined()
  await ui.press({ key: 'save' })
  expect(record(w)[0]).toMatchObject({ value: { x: 12, y: 88 } })
  await ui.unmount()
})
