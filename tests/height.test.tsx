import { expect, test } from 'claude-code/testing'

import { OPTIONS, PANE, START, ask, questionPane, world } from './kit'

// The desktop app takes every picture out of the panel for a moment each time it
// redraws it, which it does on each step of a scroll. A picture whose place is
// not held, in a button or not, makes the panel shorter in that moment, and the
// person is thrown back up: the panel shakes and will not scroll down.

type Node = { type?: string; props?: Record<string, unknown>; children?: unknown[] }
type Ui = { findAll: (q: { type: string }) => Promise<Node[]> }

/** The pictures, anywhere on the pane, that no box of at least their own height holds. */
const unheld = async (ui: Ui): Promise<string[]> => {
  const alts = (await ui.findAll({ type: 'Svg' })).map(f => String(f.props?.alt))
  expect(alts.length).toBeGreaterThan(0)
  for (const box of await ui.findAll({ type: 'Box' })) {
    for (const child of (box.children ?? []) as Node[]) {
      if (child?.type !== 'Svg' || Number(child.props?.height) !== Number(box.props?.minHeight) * 20) continue
      alts.splice(alts.indexOf(String(child.props?.alt)), 1)
    }
  }

  return alts
}

const ALL = {
  title: 'All kinds',
  decisions: [
    { prompt: 'Cards?', options: OPTIONS, recommendation: { value: 'Both', confidence: 70 } },
    { prompt: 'Switches?', items: [{ label: 'One' }, { label: 'Two' }] },
    { prompt: 'Map?', kind: 'map2x2', xLabel: 'Speed', yLabel: 'Polish' },
    { prompt: 'Dial?', kind: 'dial', min: 1, max: 5, step: 1 },
    { prompt: 'Slider?', kind: 'slider', min: 0, max: 10, step: 1 },
  ],
}

for (const text of ['minimal', 'standard', 'full'] as const) {
  test(`every picture holds its place, at ${text} text`, async ($, on) => {
    const w = world(on)
    await $.session.start(START)
    await $.command.run({ command: 'hac', args: `text ${text}` } as never)
    await ask($, w, ALL)
    const ui = await $.ui.mount(questionPane('tu1'))
    expect(await unheld(ui as never)).toEqual([])
    if (text === 'minimal') {
      await ui.press({ key: 'more-d1/o1' })
      expect(await unheld(ui as never)).toEqual([])
    }
    await ui.unmount()
  })
}

test('every picture in Looks holds its place', async ($, on) => {
  world(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
  await ui.press({ key: 'tab-looks' })
  await ui.press({ key: 'look-light' })
  await ui.press({ key: 'theme-new' })
  await ui.press({ key: 'slot-pick' })
  expect(await unheld(ui as never)).toEqual([])
  await ui.unmount()
})

test('a switch keeps its width too, so that the words beside it never wrap anew', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await ask($, w, ALL)
  const ui = await $.ui.mount(questionPane('tu1'))
  const held = ((await (ui as never as Ui).findAll({ type: 'Box' })) as Node[]).filter(
    box =>
      Number(box.props?.width) * 8 >= 44 &&
      box.props?.flexShrink === 0 &&
      ((box.children ?? []) as Node[]).some(child => child?.type === 'Button'),
  )
  expect(held.length).toBe(2)
  await ui.unmount()
})

test('a sample card in Looks keeps its width, so that the two never trade places', async ($, on) => {
  world(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
  await ui.press({ key: 'tab-looks' })
  const wide = ((await (ui as never as Ui).findAll({ type: 'Box' })) as Node[]).filter(
    box => box.props?.width === 28 && box.props?.flexShrink === 0,
  )
  expect(wide.length).toBe(2)
  await ui.unmount()
})
