import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { START, ask, askBox, questionPane, record, world } from './kit'

// A choice that is hard to undo is the person's own: it starts with nothing
// chosen, and an answer nobody gave is never recorded as theirs.

const ONE_WAY = {
  title: 'Launch',
  decisions: [
    {
      prompt: 'Delete the old site?',
      door: 'one-way',
      options: [{ label: 'Delete it' }, { label: 'Keep it' }],
      recommendation: { value: 'Delete it', confidence: 80 },
    },
  ],
}
const SLIDER = {
  title: 'Budget',
  decisions: [{ kind: 'slider', prompt: 'How much?', door: 'one-way', min: 0, max: 100, step: 10, recommendation: { value: 70 }, default: 70 }],
}
const typed = ($: Engine, kind: 'composer' | 'bridge'): Promise<unknown> =>
  $.prompt.submit({ text: 'go', wait: false, origin: { kind } } as never)

test('a one-way question starts with nothing chosen: Choose asks for a pick first, then takes it', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, ONE_WAY)
  const ui = await $.ui.mount(questionPane('tu1'))

  expect(await ui.find({ text: /Nothing chosen yet/ })).toBeDefined()
  await ui.press({ key: 'choose' })
  expect(w.toasts).toContain('Pick an option first')
  expect(record(w)).toEqual([])
  await ui.press({ key: 'd1/o2' })
  expect(await ui.find({ text: /Nothing chosen yet/ })).toBeUndefined()
  await ui.press({ key: 'choose' })
  expect(record(w)[0]).toMatchObject({ value: 'o2', by: 'user' })
  await call
  await ui.unmount()
})

test("a one-way slider is not set until the person moves it, even with Claude's pick and a default", async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, SLIDER)
  const ui = await $.ui.mount(questionPane('tu1', 'dock', 'mobile'))

  await ui.press({ key: 'choose' })
  expect(record(w)).toEqual([])
  expect(await ui.find({ key: 'decide-for-me' })).toBeUndefined()
  expect(await ui.find({ key: 'park' })).toBeUndefined()
  await ui.press({ key: 'd1/plus' })
  await ui.press({ key: 'choose' })
  expect(record(w)[0]).toMatchObject({ value: 60, by: 'user' })
  await call
  await ui.unmount()
})

test("a one-way several-choice question starts empty, not on Claude's default", async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const many = {
    title: 'Clean up',
    decisions: [{ prompt: 'Which to remove?', door: 'one-way', multi: true, options: [{ label: 'Logs' }, { label: 'Backups' }], default: ['Logs'] }],
  }
  const { call } = await ask($, w, many)
  const ui = await $.ui.mount(questionPane('tu1'))

  await ui.press({ key: 'choose' })
  expect(record(w)).toEqual([])
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })
  expect(record(w)[0]).toMatchObject({ value: ['o2'], by: 'user' })
  await call
  await ui.unmount()
})

test('a two-way question still starts on its default, ready to choose', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, { ...SLIDER, decisions: [{ ...SLIDER.decisions[0], door: 'two-way' }] })
  const ui = await $.ui.mount(questionPane('tu1'))

  expect(await ui.find({ text: /Nothing chosen yet/ })).toBeUndefined()
  await ui.press({ key: 'choose' })
  expect(record(w)[0]).toMatchObject({ value: 70, by: 'user' })
  await call
  await ui.unmount()
})

test("an answer the question box gave by itself while the person was away is parked, not theirs, and teaches nothing", async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await typed($, 'bridge')
  const first = await (await ask($, w)).call
  const questions = (JSON.parse((first.result ?? '').split('\n').at(-1)!) as { questions: object[] }).questions
  w.timeOutBox()
  await (await askBox($, w, questions)).call

  expect(record(w)[0]).toMatchObject({ value: 'o1', by: 'parked', status: 'parked' })
  expect(record(w)[0]!.note).toMatch(/away/)
  const patterns = Object.entries(w.stored).find(([k]) => k.startsWith('patterns'))?.[1] as { asked?: number } | undefined
  expect(patterns?.asked ?? 0).toBe(0)
})

test('a built-in question Claude asked itself, answered by the box while the person was away, is parked too', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  // From the phone, where the box itself asks it.
  await typed($, 'bridge')
  w.timeOutBox()
  await (await askBox($, w)).call

  expect(record(w)[0]).toMatchObject({ by: 'parked', status: 'parked', via: 'standard-box' })
})
