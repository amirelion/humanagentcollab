import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { mergeRecords } from '../hooks/model'
import type { Entry } from '../types'
import { PANE, RECORD_KEY, START, ask, entry, questionPane, world } from './kit'
import type { World } from './kit'

// A folder that is renamed, moved or deleted leaves its record behind: the
// Record tab lists it, and the person moves it here or clears it.

const PANEL = { ...PANE, surface: 'desktop' } as const
const OLD = 'record:shop-irs2eh'
const NAMESAKE = 'record:proj-abc12'
const NO_PATTERNS = { asked: 0, picks: 0, followedPick: 0, effortSeen: 0, lowerEffort: 0, riskSeen: 0, lowerRisk: 0, sliders: {} }

const liked = (project: string, id: string) => ({
  entry: id,
  project,
  at: 1,
  up: true,
  reasons: [],
  title: 'Archive',
  prompt: 'Where?',
  kind: 'cards',
  shown: '',
  settings: { text: 'standard', tone: 3, place: 'panel', look: 'colorful' },
})

const at = (w: World, key: string): Entry[] => (w.stored[key] ?? []) as Entry[]

async function openTab($: Engine) {
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)

  return $.ui.mount(PANEL)
}

test('two records become one: new ids above the ones in use, and what they name each other by follows', async () => {
  const list = [entry('e2', { at: 30 }), entry('e1', { at: 10 })] as unknown as Entry[]
  const from = [
    entry('e3', { at: 40, title: 'New' }, { replaces: 'e2' }),
    entry('e2', { at: 20, title: 'Old', status: 'superseded', supersededBy: 'e3' }),
    entry('e1', { at: 5, title: 'Cut', status: 'superseded', supersededBy: 'e9' }, { replaces: 'e8' }),
  ] as unknown as Entry[]
  const { list: out, ids } = mergeRecords(list, from)

  expect(out.map(e => [e.id, e.at])).toEqual([['e5', 40], ['e2', 30], ['e4', 20], ['e1', 10], ['e3', 5]])
  expect(ids).toEqual(new Map([['e1', 'e3'], ['e2', 'e4'], ['e3', 'e5']]))
  expect(out[0]!.decision.replaces).toBe('e4')
  expect(out[2]!.supersededBy).toBe('e5')
  // What was trimmed off the old record is not mistaken for an entry here.
  expect(out[4]!.supersededBy).toBe('gone')
  expect(out[4]!.decision.replaces).toBeUndefined()

  // Again adds nothing, and an entry that has changed since is kept.
  expect(mergeRecords(out, from).list).toHaveLength(5)
  expect(mergeRecords(out, [{ ...from[0]!, note: 'changed' }]).list).toHaveLength(6)
  expect(mergeRecords([], from).list).toEqual(from)
})

test('a left-behind record is listed, and moves here only after a yes, with its feedback', async ($, on) => {
  const w = world(on, {
    [RECORD_KEY]: [entry('e1', { title: 'Here' })],
    [OLD]: [entry('e2', { at: 3000, title: 'Budget' }), entry('e1', { at: 500, title: 'Name' })],
    feedback: [liked(OLD, 'e2'), liked(RECORD_KEY, 'e1')],
  })
  const ui = await openTab($)
  expect(await ui.find({ text: /^shop$/ })).toBeUndefined()

  await ui.press({ key: 'others' })
  expect(await ui.find({ text: /^shop$/ })).toBeDefined()
  expect(await ui.find({ text: /2 decisions · latest/ })).toBeDefined()
  await ui.press({ key: `move-${OLD}` })
  expect(await ui.find({ text: /Move 2 decisions from shop into proj/ })).toBeDefined()
  await ui.press({ key: 'other-keep' })
  expect(at(w, OLD)).toHaveLength(2)
  expect(at(w, RECORD_KEY)).toHaveLength(1)

  await ui.press({ key: `move-${OLD}` })
  await ui.press({ key: 'other-yes' })
  expect(w.stored[OLD]).toBeUndefined()
  expect(at(w, RECORD_KEY).map(e => [e.id, e.title])).toEqual([['e3', 'Budget'], ['e1', 'Here'], ['e2', 'Name']])
  expect((w.stored.feedback as { project: string; entry: string }[]).map(f => [f.project, f.entry])).toEqual([[RECORD_KEY, 'e3'], [RECORD_KEY, 'e1']])
  expect(await ui.find({ text: /Budget/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'others' })).toBeUndefined()
  await ui.unmount()
})

test('clearing a left-behind record takes its feedback and habits, and leaves the rest', async ($, on) => {
  const counted = entry('e1', { tallied: { value: 'o1', by: 'user' } }, { recommendation: { value: 'o1', confidence: 'high' } })
  const w = world(on, {
    [RECORD_KEY]: [entry('e1')],
    [OLD]: [counted],
    folders: { [OLD]: '/home/me/shop' },
    feedback: [liked(OLD, 'e1'), liked(RECORD_KEY, 'e1')],
    patterns: { ...NO_PATTERNS, asked: 9, picks: 9, followedPick: 9 },
  })
  const ui = await openTab($)
  await ui.press({ key: 'others' })
  expect(await ui.find({ text: /\/home\/me\/shop/ })).toBeDefined()
  await ui.press({ key: `clear-${OLD}` })
  expect(await ui.find({ text: /Delete all 1 decision on record for shop/ })).toBeDefined()
  await ui.press({ key: 'other-yes' })

  expect(w.stored[OLD]).toBeUndefined()
  expect(at(w, RECORD_KEY)).toHaveLength(1)
  expect(w.stored.patterns).toMatchObject({ asked: 8, picks: 8, followedPick: 8 })
  expect((w.stored.feedback as { project: string }[]).map(f => f.project)).toEqual([RECORD_KEY])
  expect(w.stored.folders).toEqual({ [RECORD_KEY]: '/proj' })
  await ui.unmount()
})

test('a project without a record is offered the one of a folder with its name, and nothing moves by itself', async ($, on) => {
  const w = world(on, { [NAMESAKE]: [entry('e1', { title: 'Budget' })], [OLD]: [entry('e1')], folders: { [NAMESAKE]: '/old/proj' } })
  const ui = await openTab($)

  expect(await ui.find({ text: /Another folder named proj \(\/old\/proj\) has 1 decision\./ })).toBeDefined()
  expect(w.stored[RECORD_KEY]).toBeUndefined()
  await ui.press({ key: 'offer-move' })
  await ui.press({ key: 'other-yes' })
  expect(at(w, RECORD_KEY).map(e => e.title)).toEqual(['Budget'])
  expect(w.stored[NAMESAKE]).toBeUndefined()
  expect(at(w, OLD)).toHaveLength(1)
  await ui.unmount()
})

test('a renamed folder without a namesake says where its decisions are', async ($, on) => {
  world(on, { [OLD]: [entry('e1')] })
  const ui = await openTab($)

  expect(await ui.find({ text: /none on record yet/ })).toBeDefined()
  expect(await ui.find({ text: /Renamed or moved this folder/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'offer-move' })).toBeUndefined()
  await ui.unmount()
})

test('a move that cannot be written keeps the old record', async ($, on) => {
  const w = world(on, { [RECORD_KEY]: [entry('e1')], [OLD]: [entry('e1', { title: 'Budget' })] })
  const ui = await openTab($)
  await ui.press({ key: 'others' })
  w.breakStore()
  await ui.press({ key: `move-${OLD}` })
  await ui.press({ key: 'other-yes' })

  expect(at(w, OLD)).toHaveLength(1)
  expect(w.toasts.join()).toMatch(/old record is still there/)
  await ui.unmount()
})

test('a leftover already in the shared record can be cleared, not moved, and keeps the habits', async ($, on) => {
  const patterns = { ...NO_PATTERNS, asked: 9 }
  const w = world(on, { [RECORD_KEY]: [entry('e1')], [OLD]: [entry('e1', { tallied: { value: 'o1', by: 'user' } })], adopted: [OLD], patterns })
  const ui = await openTab($)
  await ui.press({ key: 'others' })
  expect(await ui.find({ type: 'Button', key: `move-${OLD}` })).toBeUndefined()
  await ui.press({ key: `clear-${OLD}` })
  await ui.press({ key: 'other-yes' })

  expect(w.stored[OLD]).toBeUndefined()
  expect(w.stored.patterns).toMatchObject({ asked: 9 })
  await ui.unmount()
})

test('a record keeps the full path of its folder from its first answer', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  expect(w.stored.folders).toBeUndefined()
  const { call } = await ask($, w)
  const ui = await $.ui.mount(questionPane('tu1'))
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })
  await call
  await ui.unmount()

  expect(w.stored.folders).toEqual({ [RECORD_KEY]: '/proj' })
})
