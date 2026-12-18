import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { DECISIONS, PANE, RECORD_KEY, START, ask, entry, questionPane, record, world } from './kit'

// Answers that were replaced read as such; test answers and old ones can be
// removed, and brought back: nothing is lost for good.

const PANEL = { ...PANE, surface: 'desktop' } as const
const notesNow = async ($: Engine): Promise<string> =>
  (await $.prompt.context({ blocks: [] } as never)).blocks.map(b => b.text).join('\n')

test('an answer that was replaced says by which, and cannot be changed or voted on', async ($, on) => {
  const replaced = entry('e1', { status: 'superseded', supersededBy: 'e2' })
  const w = world(on, { [RECORD_KEY]: [entry('e2', { value: 'o2' }), replaced] })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount(PANEL)

  expect(await ui.find({ text: /Replaced by e2/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'edit-e1' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'edit-e2' })).toBeDefined()
  expect(w.toasts).toEqual([])
  await ui.unmount()
})

test('Remove asks first, then takes the answer off the record Claude reads; Bring back undoes it', async ($, on) => {
  const w = world(on, { [RECORD_KEY]: [entry('e2', { title: 'Budget' }), entry('e1', { title: 'Party test' })] })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount(PANEL)

  await ui.press({ key: 'remove-e1' })
  expect(await ui.find({ text: /Remove this answer/ })).toBeDefined()
  await ui.press({ key: 'remove-keep' })
  expect(record(w).find(e => e.id === 'e1')!.status).toBe('decided')

  await ui.press({ key: 'remove-e1' })
  await ui.press({ key: 'remove-yes' })
  expect(record(w).find(e => e.id === 'e1')!.status).toBe('removed')
  expect(await ui.find({ text: /Party test/ })).toBeUndefined()
  expect(await ui.find({ text: /1 on record/ })).toBeDefined()
  expect(await notesNow($)).not.toMatch(/e1 /)
  expect(await notesNow($)).toMatch(/1 decision on record/)
  const listed = (await $.tool.run({ tool: DECISIONS, tool_use_id: 'r1' } as never)) as { result: string }
  expect(listed.result).not.toMatch(/Party test/)

  await ui.press({ key: 'filter-removed' })
  expect(await ui.find({ text: /Party test/ })).toBeDefined()
  await ui.press({ key: 'restore-e1' })
  expect(record(w).find(e => e.id === 'e1')!.status).toBe('decided')
  await ui.press({ key: 'filter-all' })
  expect(await ui.find({ text: /Party test/ })).toBeDefined()
  await ui.unmount()
})

test('removing an answer that taught Claude your habits takes it back out of them', async ($, on) => {
  const patterns = { asked: 9, picks: 9, followedPick: 9, effortSeen: 0, lowerEffort: 0, riskSeen: 0, lowerRisk: 0, sliders: {} }
  const counted = entry('e1', { tallied: { value: 'o1', by: 'user' } }, { recommendation: { value: 'o1', confidence: 70 } })
  const w = world(on, { [RECORD_KEY]: [counted], patterns })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount(PANEL)
  await ui.press({ key: 'remove-e1' })
  await ui.press({ key: 'remove-yes' })

  expect(w.stored.patterns).toMatchObject({ asked: 8, picks: 8, followedPick: 8 })
  await ui.press({ key: 'filter-removed' })
  await ui.press({ key: 'restore-e1' })
  expect(w.stored.patterns).toMatchObject({ asked: 9, picks: 9, followedPick: 9 })
  await ui.unmount()
})

test('a new answer that teaches your habits keeps what it taught', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })
  await call
  await ui.unmount()

  expect(record(w)[0]).toMatchObject({ tallied: { value: 'o2', by: 'user' } })
})
