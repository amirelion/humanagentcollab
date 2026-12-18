import { expect, test } from 'claude-code/testing'

import { START, ask, questionPane, world } from './kit'

const SETTINGS = { enabled: true, takeover: true, tone: 3, patterns: true }

test('minimal: no summary on a card; standard: summary and meters', async ($, on) => {
  const w = world(on, { settings: { ...SETTINGS, text: 'minimal' } })
  await $.session.start(START)
  await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  expect(await ui.find({ text: /Hosted, zero upkeep/ })).toBeUndefined()
  expect((await ui.findAll({ type: 'Svg' })).some(f => /Effort \d of 5/.test(String(f.props.alt)))).toBe(false)
  await ui.unmount()

  await $.command.run({ command: 'hac', args: 'text standard' } as never)
  const again = await $.ui.mount(questionPane('tu1'))
  expect(await again.find({ text: /Hosted, zero upkeep/ })).toBeDefined()
  expect((await again.findAll({ type: 'Svg' })).some(f => /Effort \d of 5/.test(String(f.props.alt)))).toBe(true)
  expect(await again.find({ text: /You host the archive/ })).toBeUndefined()
  await again.unmount()
})

test('full: every detail is shown and there is no More', async ($, on) => {
  const w = world(on, { settings: { ...SETTINGS, text: 'full' } })
  await $.session.start(START)
  await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))

  expect(await ui.find({ text: /You host the archive/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'more-d1/o2' })).toBeUndefined()
  await ui.unmount()
})

test('More opens one card, Less closes it again', async ($, on) => {
  const w = world(on, { settings: { ...SETTINGS, text: 'standard' } })
  await $.session.start(START)
  await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))

  expect((await ui.find({ key: 'more-d1/o2' }))?.text).toBe('More')
  await ui.press({ key: 'more-d1/o2' })
  expect(await ui.find({ text: /You host the archive/ })).toBeDefined()
  expect(await ui.find({ text: /Substack keeps the archive/ })).toBeUndefined()
  expect((await ui.find({ key: 'more-d1/o2' }))?.text).toBe('Less')
  await ui.press({ key: 'more-d1/o2' })
  expect(await ui.find({ text: /You host the archive/ })).toBeUndefined()
  await ui.unmount()
})

test('a risky option keeps its mark at minimal', async ($, on) => {
  const w = world(on, { settings: { ...SETTINGS, text: 'minimal' } })
  await $.session.start(START)
  await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))

  expect((await ui.find({ key: 'd1/o3' }))?.text).toMatch(/risky/i)
  expect((await ui.find({ key: 'd1/o1' }))?.text).not.toMatch(/risky/i)
  await ui.unmount()
})
