import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { NO_PATTERNS, addEntries, changeEntry, retally, setRemovedIn, untally } from '../hooks/model'
import type { Entry, Request } from '../types'
import { PANE, RECORD_KEY, START, ask, entry, questionPane, world } from './kit'

// What the review of 0.1.3 found, each pinned.

const notesOf = (blocks: readonly { name: string; text: string }[]): string | undefined => blocks.find(b => b.name === 'HAC notes')?.text
const typed = ($: Engine, text = 'go') => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)
const picked = (over: Record<string, unknown> = {}) =>
  entry('e1', { tallied: { value: 'o1', by: 'user' }, ...over }, { recommendation: { value: 'o1', confidence: 70 } }) as unknown as Entry
const NINE = { ...NO_PATTERNS, asked: 9, picks: 9, followedPick: 9 }

test('removing or bringing back an entry that is already so changes nothing, so habits are counted once', () => {
  const list = [picked()]
  const removed = setRemovedIn(list, 'e1', true)
  expect(removed.moved?.id).toBe('e1')
  const again = setRemovedIn(removed.list, 'e1', true)
  expect(again.moved).toBeUndefined()
  const back = setRemovedIn(removed.list, 'e1', false)
  expect(back.moved?.id).toBe('e1')
  expect(setRemovedIn(back.list, 'e1', false).moved).toBeUndefined()
})

test('an answer changed after it was counted takes out what it first taught', () => {
  const changed = changeEntry([picked()], 'e1', 'o2', 'user', 2000)[0]!
  expect(untally(NINE, changed)).toMatchObject({ asked: 8, picks: 8, followedPick: 8 })
  expect(retally(untally(NINE, changed), changed)).toMatchObject({ asked: 9, picks: 9, followedPick: 9 })
})

test('Claude reopening a removed answer leaves it removed, marked as replaced if brought back', () => {
  const removed = setRemovedIn([picked()], 'e1', true).list
  const request = { reqId: 'r2', title: 'Again', via: 'hac', decisions: [{ id: 'd1', kind: 'cards', prompt: 'Where?', door: 'two-way', options: [{ id: 'o1', label: 'A' }], replaces: 'e1' }] } as unknown as Request
  const after = addEntries(removed, request, [{ id: 'd1', value: 'o1', by: 'user' }], 's', 3000)
  const old = after.find(e => e.id === 'e1')!
  expect(old).toMatchObject({ status: 'removed', wasStatus: 'superseded', supersededBy: 'e2' })
})

test('a one-way slider shows no value until pressed, and pressing its middle chooses the middle', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, { title: 'B', decisions: [{ kind: 'slider', prompt: 'How much?', door: 'one-way', min: 0, max: 100, step: 10 }] })
  const ui = await $.ui.mount({ ...questionPane('tu1'), surface: 'desktop' as const })
  await ui.resize({ columns: 32, rows: 1, in: 'drag-d1' })
  expect(await ui.find({ text: /^50$/ })).toBeUndefined()
  await ui.pointer({ type: 'down', x: 16, y: 0, fine: { x: 16, y: 0.5 }, button: 'left', in: 'drag-d1' })
  await ui.pointer({ type: 'up', x: 16, y: 0, in: 'drag-d1' })
  await ui.press({ key: 'choose' })
  expect((await call).result).toMatch(/50/)
  await ui.unmount()
})

test('after a folder move, the next message carries the notes again', async ($, on) => {
  const w = world(on, { [RECORD_KEY]: [entry('e1')] })
  await $.session.start(START)
  expect(notesOf((await $.prompt.context({ blocks: [{ name: 'userEmail', text: 'x' }] } as never)).blocks)).toBeDefined()
  await $.prompt.context({ blocks: [{ name: 'claudeMd', text: 'other folder' }] } as never)
  await typed($)
  expect((w.contexts.at(-1) ?? []).join('\n')).toMatch(/HAC notes \(updated\)[^]*e1/)
})

test('notes that go empty are said to be empty', async ($, on) => {
  const w = world(on, { [RECORD_KEY]: [entry('e1')] })
  await $.session.start(START)
  await $.prompt.context({ blocks: [{ name: 'userEmail', text: 'x' }] } as never)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
  await ui.press({ key: 'remove-e1' })
  await ui.press({ key: 'remove-yes' })
  await typed($)
  expect((w.contexts.at(-1) ?? []).join('\n')).toMatch(/HAC notes \(updated\)\nNothing on record/)
  await ui.unmount()
})

test('an answer whose replacement was removed can be changed again', async ($, on) => {
  world(on, { [RECORD_KEY]: [entry('e2', { status: 'removed', wasStatus: 'decided' }), entry('e1', { status: 'superseded', supersededBy: 'e2' })] })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
  expect(await ui.find({ type: 'Button', key: 'edit-e1' })).toBeDefined()
  expect(await ui.find({ text: /Replaced by e2/ })).toBeUndefined()
  await ui.unmount()
})
