import { expect, test } from 'claude-code/testing'

import { exportMarkdown } from '../hooks/export'
import { NO_PATTERNS, addEntries, changeEntry, entryLine, normalize, tally, whoLine } from '../hooks/model'
import type { Answer } from '../types'
import { DECISIONS, START, ask, questionPane, record, withDoors, world } from './kit'

// Choose on a value nobody set is a yes to what was shown, not a choice of the
// person's own: the record keeps the two apart, and learns only from the second.

const SPEND = { kind: 'slider', prompt: 'How much?', min: 0, max: 100, step: 10, minLabel: 'little', maxLabel: 'a lot', default: 70 }
const asked = (decision: object) => withDoors({ title: 'Budget', decisions: [decision] })
const spots = (w: { stored: Record<string, unknown> }): object =>
  (Object.entries(w.stored).find(([k]) => k.startsWith('patterns'))?.[1] as { sliders?: object } | undefined)?.sliders ?? {}

test('Choose on an untouched slider is recorded as accepted as shown, and teaches no habit', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, asked(SPEND))
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'choose' })
  const got = await call
  await ui.unmount()

  expect(got.result).toMatch(/^Accepted 70 .* as shown\n/)
  expect(got.result).toContain('without setting it (user)')
  expect(record(w)[0]).toMatchObject({ value: 70, by: 'user', status: 'decided', asShown: true })
  expect(spots(w)).toEqual({})
  const listed = (await $.tool.run({ tool: DECISIONS } as never)) as unknown as { result: string }
  expect(listed.result).toContain('(user, accepted as shown)')
})

test('a slider that was moved is a choice, also when it was moved back to where it started', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, asked(SPEND))
  const ui = await $.ui.mount(questionPane('tu1', 'dock', 'mobile'))
  await ui.press({ key: 'd1/plus' })
  await ui.press({ key: 'd1/minus' })
  await ui.press({ key: 'choose' })

  expect((await call).result).toMatch(/^Chose 70 /)
  expect(record(w)[0]).toMatchObject({ value: 70, by: 'user' })
  expect(record(w)[0]).not.toHaveProperty('asShown')
  expect(spots(w)).toEqual({ 'little|a lot': { n: 1, mean: 0.7 } })
  await ui.unmount()
})

test('in a group, each decision says for itself whether it was set', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, { title: 'Two', decisions: [{ prompt: 'Which?', options: ['A', 'B'] }, SPEND] })
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'd1/o1' })
  await ui.press({ key: 'choose' })
  await call

  expect(record(w).map(e => (e as { asShown?: true }).asShown)).toEqual([true, undefined])
  await ui.unmount()
})

test('a change on the record makes it a choice; the log and the history keep how it was', () => {
  const got = normalize(asked(SPEND), 0, 'r')
  if ('error' in got) throw new Error(got.error)
  const answer: Answer = { id: 'd1', value: 70, by: 'user', asShown: true }
  const list = addEntries([], got.request, [answer], 's', 0, true)

  expect(whoLine(list[0]!)).toMatch(/^You accepted 70 .* as shown$/)
  expect(list[0]).not.toHaveProperty('tallied')
  expect(tally(NO_PATTERNS, got.request, [answer])).toEqual(NO_PATTERNS)
  expect(exportMarkdown(list, 'p', 0)).toContain('| user, accepted as shown | two-way |')

  const [changed] = changeEntry(list, 'e1', 40, 'user', 9)
  expect(whoLine(changed!)).toMatch(/^You chose 40 /)
  expect(entryLine(changed!)).toMatch(/\(user\)$/)
  expect(changed!.history[0]).toEqual({ at: 0, value: 70, by: 'user', asShown: true })
  expect(exportMarkdown([changed!], 'p', 0)).toContain('(user, accepted as shown, ')
})
