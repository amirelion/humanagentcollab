import { expect, test } from 'claude-code/testing'

import { BUILT_IN, DEFAULT_LOOK, lookFor } from '../hooks/looks'
import { cleanSettings } from '../hooks/store'
import { wrap } from '../hooks/svg'
import { PANE, RECORD_KEY, START, ask, entry, questionPane, record, world } from './kit'

const PANEL = { ...PANE, surface: 'desktop' } as const
const LONE_HALF = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

test('Save on the Record tab refuses a several-choice answer with nothing picked', async ($, on) => {
  const many = entry('e1', { value: ['o1'] }, { multi: true })
  const w = world(on, { [RECORD_KEY]: [many] })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount(PANEL)
  await ui.press({ key: 'edit-e1' })
  await ui.press({ key: 'd1/o1' })
  await ui.press({ key: 'save' })

  expect(w.toasts).toContain('Pick at least one first')
  expect(record(w)[0]).toMatchObject({ value: ['o1'] })
  expect(await ui.find({ type: 'Button', key: 'save' })).toBeDefined()
  await ui.unmount()
})

test('/hac off closes the panel, and a word it does not know says which ones it does', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  expect(w.panes.has('hac')).toBe(true)

  await $.command.run({ command: 'hac', args: 'off' } as never)
  expect(w.panes.has('hac')).toBe(false)
  const said = (await $.command.run({ command: 'hac', args: 'recrod' } as never)).text
  expect(said).toMatch(/does not know "recrod"/)
  expect(said).toMatch(/record/)
  expect(w.panes.has('hac')).toBe(false)
})

test('cutting a long word never splits an emoji in half', () => {
  for (const text of ['🎉🎉🎉🎉🎉🎉', 'a🎉🎉🎉🎉🎉 b c d e f g h 🎉🎉🎉🎉🎉🎉🎉']) {
    for (const chars of [2, 3, 4, 5]) for (const line of wrap(text, chars, 2)) expect(line).not.toMatch(LONE_HALF)
  }
})

test('a look named like a built-in part of every object is no look', () => {
  expect(lookFor({ look: 'constructor', themes: {} })).toBe(BUILT_IN[DEFAULT_LOOK])
  expect(cleanSettings({ look: 'toString', themes: {} }).look).toBe(DEFAULT_LOOK)
})

test('a worktree of a repository shares the record of the repository', async ($, on) => {
  const w = world(on, { [RECORD_KEY]: [entry('e1')] }, { root: '/proj-wt/feature', repo: '/proj' })
  await $.session.start(START)
  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })
  await call
  await ui.unmount()

  expect(Object.keys(w.stored).filter(k => k.startsWith('record:'))).toEqual([RECORD_KEY])
  expect(record(w).map(e => e.id)).toEqual(['e2', 'e1'])
})

test('a folder inside a repository that already has its own record keeps it', async ($, on) => {
  const w = world(on, { [RECORD_KEY]: [entry('e1')] }, { root: '/proj', repo: '/elsewhere' })
  await $.session.start(START)
  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })
  await call
  await ui.unmount()

  expect(Object.keys(w.stored).filter(k => k.startsWith('record:'))).toEqual([RECORD_KEY])
})

test('a typed answer or note is cut to a sensible length before it is kept', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'other' })
  await ui.input({ key: 'other-text', text: 'x'.repeat(5000) })
  await w.clock.advance(300)
  await call

  expect(String(record(w)[0]!.value).length).toBeLessThanOrEqual(2000)
  await ui.unmount()
})
