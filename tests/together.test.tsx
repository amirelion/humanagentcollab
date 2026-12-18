import { expect, test } from 'claude-code/testing'

import { meters } from '../hooks/svg'
import { OPTIONS, START, ask, questionPane, record, world } from './kit'

const THREE = {
  title: 'Launch',
  context: 'Some background.',
  decisions: [
    { prompt: 'Where?', options: OPTIONS },
    { prompt: 'How much?', kind: 'slider', min: 0, max: 10, step: 1 },
    { prompt: 'Which parts?', items: [{ id: 'a', label: 'Part A' }, { id: 'b', label: 'Part B' }] },
  ],
}

test('several questions are all on one page, each with its number, and confirmed together', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, THREE)
  const ui = await $.ui.mount(questionPane('tu1'))

  for (const text of [/^Where\?$/, /^How much\?$/, /^Which parts\?$/, /^1 of 3$/, /^2 of 3$/, /^3 of 3$/]) {
    expect(await ui.find({ text })).toBeDefined()
  }
  expect(await ui.find({ type: 'Button', key: 'next' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'back' })).toBeUndefined()

  await ui.press({ key: 'choose' })
  expect(w.toasts).toContain('Pick an option for each question first')
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })
  await call

  expect(record(w).map(e => e.status)).toEqual(['decided', 'decided', 'decided'])
  expect(record(w).find(e => e.id === 'e1')).toMatchObject({ value: 'o2' })
  await ui.unmount()
})

test('two meters share one row, three take two', () => {
  expect(meters({ effort: 1, risk: 3 }).height).toBe(16)
  expect(meters({ effort: 1, cost: 2, risk: 3 }).height).toBe(32)
  expect(meters({ effort: 1, risk: 3 }).alt).toBe('Effort 1 of 5, Risk 3 of 5')
})
