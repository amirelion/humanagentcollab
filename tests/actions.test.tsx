import { expect, test } from 'claude-code/testing'

import { ASK, OPTIONS, START, ask, questionPane, record, world } from './kit'

const PICKED = {
  title: 'Archive',
  decisions: [{ prompt: 'Where?', options: OPTIONS, recommendation: { value: 'Own site', confidence: 82, reason: 'You own the list.' }, default: 'Substack' }],
}

test('Decide for me answers with the recommendation, by claude', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, PICKED)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'decide-for-me' })
  await w.clock.advance(300)

  expect((await call).result).toMatch(/^Claude decided: "Own site"\n/)
  expect(record(w)[0]).toMatchObject({ value: 'o2', by: 'claude' })
  await ui.unmount()
})

test('Park answers with the default, by parked, and the record says parked', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, PICKED)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'park' })
  await w.clock.advance(300)
  const got = await call

  expect(got.result).toMatch(/^Parked · going on with "Substack"\n/)
  expect(got.result).toContain('parked')
  expect(record(w)[0]).toMatchObject({ value: 'o1', by: 'parked' })
  expect(record(w)[0]).toMatchObject({ status: 'parked', value: 'o1' })
  await ui.unmount()
})

test('a one-way door draws no Decide for me and no Park', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await ask($, w, { title: 'T', decisions: [{ ...PICKED.decisions[0], door: 'one-way' }] })
  const ui = await $.ui.mount(questionPane('tu1'))

  expect(await ui.find({ type: 'Button', key: 'decide-for-me' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'park' })).toBeUndefined()
  expect(await ui.find({ text: /One-way door/ })).toBeDefined()
  await ui.unmount()
})

test('Decide for me and Park are absent when they would land on the option marked risky', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await ask($, w, { title: 'T', decisions: [{ ...PICKED.decisions[0], recommendation: { value: 'Both', confidence: 70 }, default: 'Both' }] })
  const ui = await $.ui.mount(questionPane('tu1'))

  expect(await ui.find({ type: 'Button', key: 'decide-for-me' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'park' })).toBeUndefined()
  await ui.unmount()
})

test('Decide for me is absent when Claude picks an option rated 4 or 5 for risk, and Park stays for a safe default', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const options = OPTIONS.map((o, i) => (i === 1 ? { ...o, meters: { effort: 4, risk: 4 } } : o))
  await ask($, w, { title: 'T', decisions: [{ ...PICKED.decisions[0], options }] })
  const ui = await $.ui.mount(questionPane('tu1'))

  expect(await ui.find({ type: 'Button', key: 'decide-for-me' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'park' })).toBeDefined()
  await ui.unmount()
})

test('Park and Decide for me are absent without a default or a recommendation', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))

  expect(await ui.find({ type: 'Button', key: 'decide-for-me' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'park' })).toBeUndefined()
  await ui.unmount()
})

test('Something else returns the typed text, by typed', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'other' })
  await ui.input({ key: 'other-text', text: 'Use Ghost instead' })
  await w.clock.advance(300)
  const got = await call

  expect(record(w)[0]).toMatchObject({ value: 'Use Ghost instead', by: 'typed' })
  expect(got.result).toContain('typed their own answer: "Use Ghost instead"')
  await ui.unmount()
})

test('a note travels with the choice', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'note' })
  await ui.input({ key: 'note-text', text: 'keep RSS' })
  await ui.press({ key: 'choose' })
  await w.clock.advance(300)
  const got = await call

  expect(got.result).toContain('Note: "keep RSS"')
  expect(record(w)[0]).toMatchObject({ value: 'o2', by: 'user', note: 'keep RSS' })
  expect(record(w)[0]).toMatchObject({ note: 'keep RSS' })
  await ui.unmount()
})

test('Dismiss returns the dismissed message and records it', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'dismiss' })
  await w.clock.advance(300)
  const got = await call

  expect(got.result).toMatch(/^Dismissed\n/)
  expect(got.result).toContain('The user dismissed the question without answering.')
  expect(record(w)[0]).toMatchObject({ status: 'dismissed' })
  await ui.unmount()
})

test('nothing around a question is an emoji', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, {
    title: 'Archive',
    decisions: [{ prompt: 'Where?', options: OPTIONS, recommendation: { value: 'Substack', confidence: 80, reason: 'Easy.' }, default: 'Substack' }],
  })
  const ui = await $.ui.mount(questionPane('tu1'))
  const said = JSON.stringify([...(await ui.findAll({ type: 'Button' })), ...(await ui.findAll({ type: 'Text' })), ...(await ui.findAll({ type: 'Svg' }))].map(f => [f.text, f.props]))

  expect(said).toContain('Decide for me')
  expect(said).toContain('Two-way door')
  expect(said).not.toMatch(/\p{Emoji_Presentation}|️|⏸/u)
  await ui.press({ key: 'dismiss' })
  await w.clock.advance(300)
  await call
  await ui.unmount()
})
