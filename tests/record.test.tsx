import { expect, test } from 'claude-code/testing'

import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'

import { BAND, DECISIONS, PANE, RECORD_KEY, START, entry, record, world } from './kit'

const PANEL = { ...PANE, surface: 'desktop' } as const

async function openRecord($: Engine, entries: unknown[], on: On) {
  const w = world(on, { [RECORD_KEY]: entries })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)

  return { w, ui: await $.ui.mount(PANEL) }
}

test('the Record tab lists what was decided, newest first, with who decided', async ($, on) => {
  const { ui } = await openRecord($, [entry('e2', { title: 'Budget', by: 'claude' }), entry('e1')], on)

  expect(await ui.find({ text: /Budget/ })).toBeDefined()
  expect(await ui.find({ text: /Claude decided/ })).toBeDefined()
  expect(await ui.find({ text: /"Substack"/ })).toBeDefined()
  for (const key of ['edit-e2', 'edit-e1']) expect(await ui.find({ type: 'Button', key }), key).toBeDefined()
  await ui.unmount()
})

test('changing an entry from this session saves it and submits the rework prompt', async ($, on) => {
  const { w, ui } = await openRecord($, [entry('e1', { note: 'keep RSS' })], on)
  await ui.press({ key: 'edit-e1' })
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'save' })

  expect(w.prompts).toEqual(['Decision "Archive" changed from "Substack" to "Own site" (note: "keep RSS"). Rework what depended on it.'])
  expect(record(w)[0]).toMatchObject({ value: 'o2', by: 'user', status: 'decided' })
  expect((record(w)[0] as unknown as { history: { value: string }[] }).history[0]?.value).toBe('o1')
  expect(await ui.find({ type: 'Button', key: 'save' })).toBeUndefined()
  await ui.unmount()
})

test('changing an entry from another session submits nothing until "Tell this session" is pressed', async ($, on) => {
  const { w, ui } = await openRecord($, [entry('e1', { sessionId: 'another' })], on)
  await ui.press({ key: 'edit-e1' })
  await ui.press({ key: 'd1/o3' })
  await ui.press({ key: 'save' })

  expect(w.prompts).toEqual([])
  expect(record(w)[0]).toMatchObject({ value: 'o3' })
  await ui.press({ key: 'tell-e1' })
  expect(w.prompts).toHaveLength(1)
  expect(w.prompts[0]).toContain('Decision "Archive" changed from "Substack" to "Both".')
  expect(w.prompts[0]).toContain('The question was: "Where?" Options: "Substack", "Own site", "Both".')
  expect(await ui.find({ type: 'Button', key: 'tell-e1' })).toBeUndefined()
  await ui.unmount()
})

test('a one-way entry asks first: Keep changes nothing, Change saves', async ($, on) => {
  const { w, ui } = await openRecord($, [entry('e1', {}, { door: 'one-way' })], on)
  await ui.press({ key: 'edit-e1' })
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'save' })
  expect(await ui.find({ text: /hard to undo\. Change it anyway\?/ })).toBeDefined()
  await ui.press({ key: 'keep' })
  expect(record(w)[0]).toMatchObject({ value: 'o1' })
  expect(w.prompts).toEqual([])

  await ui.press({ key: 'edit-e1' })
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'save' })
  await ui.press({ key: 'change' })
  expect(record(w)[0]).toMatchObject({ value: 'o2' })
  expect(w.prompts).toHaveLength(1)
  await ui.unmount()
})

test('a parked entry saved with its parked value becomes decided and submits nothing', async ($, on) => {
  const { w, ui } = await openRecord($, [entry('e1', { status: 'parked', by: 'parked' })], on)
  await ui.press({ key: 'edit-e1' })
  await ui.press({ key: 'save' })

  expect(w.prompts).toEqual([])
  expect(record(w)[0]).toMatchObject({ value: 'o1', by: 'user', status: 'decided' })
  await ui.unmount()
})

test('Save with nothing changed, and Cancel, leave the record alone', async ($, on) => {
  const { w, ui } = await openRecord($, [entry('e1')], on)
  await ui.press({ key: 'edit-e1' })
  await ui.press({ key: 'save' })
  await ui.press({ key: 'edit-e1' })
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'cancel' })

  expect(w.prompts).toEqual([])
  expect(record(w)[0]).toMatchObject({ value: 'o1', history: [] })
  expect(await ui.find({ type: 'Button', key: 'save' })).toBeUndefined()
  await ui.unmount()
})

test('the filters narrow the list: parked, decided by Claude, one-way', async ($, on) => {
  const { ui } = await openRecord(
    $,
    [entry('e3', {}, { door: 'one-way' }), entry('e2', { by: 'claude' }), entry('e1', { status: 'parked', by: 'parked' })],
    on,
  )
  const shown = async (): Promise<string> => {
    const out: string[] = []
    for (const id of ['e1', 'e2', 'e3']) if ((await ui.find({ type: 'Button', key: `edit-${id}` })) !== undefined) out.push(id)

    return out.join()
  }

  expect(await shown()).toBe('e1,e2,e3')
  await ui.press({ key: 'filter-parked' })
  expect(await shown()).toBe('e1')
  await ui.press({ key: 'filter-claude' })
  expect(await shown()).toBe('e2')
  await ui.press({ key: 'filter-one-way' })
  expect(await shown()).toBe('e3')
  await ui.press({ key: 'filter-all' })
  expect(await shown()).toBe('e1,e2,e3')
  await ui.unmount()
})

test('an entry stored in an older shape is left out, not drawn broken', async ($, on) => {
  const { ui } = await openRecord($, [{ id: 'e9', what: 'old' }, { id: 'e8', decision: { id: 'd1' }, history: [] }, entry('e1')], on)

  expect(await ui.find({ type: 'Button', key: 'edit-e1' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'edit-e9' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'edit-e8' })).toBeUndefined()
  await ui.unmount()
})

test('an empty record says so', async ($, on) => {
  const { ui } = await openRecord($, [], on)

  expect(await ui.find({ text: /Decisions for proj: none on record yet/ })).toBeDefined()
  await ui.unmount()
})

test('the band above the prompt shows how many are parked, opens the record on them, and is absent at zero', async ($, on) => {
  const w = world(on, { [RECORD_KEY]: [entry('e2', { status: 'parked', by: 'parked' }), entry('e1', { status: 'parked', by: 'parked' })] })
  await $.session.start(START)
  const band = await $.ui.mount(BAND as never)
  expect((await band.find({ type: 'Button', key: 'parked' }))?.text).toMatch(/2 parked/)
  await band.press({ key: 'parked' })
  expect(w.opens.at(-1)).toEqual({ id: 'hac' })
  await band.unmount()

  const ui = await $.ui.mount(PANEL)
  expect((await ui.find({ key: 'filter-parked' }))?.text).toMatch(/^● /)
  await ui.press({ key: 'edit-e1' })
  await ui.press({ key: 'save' })
  await ui.press({ key: 'edit-e2' })
  await ui.press({ key: 'save' })
  await ui.unmount()

  const after = await $.ui.mount(BAND as never)
  expect(await after.find({ type: 'Button', key: 'parked' })).toBeUndefined()
  await after.unmount()
})

test('the decisions tool returns the entries that match, as text with their ids', async ($, on) => {
  world(on, { [RECORD_KEY]: [entry('e2', { title: 'Budget', status: 'parked', by: 'parked' }), entry('e1', { note: 'keep RSS' })] })
  await $.session.start(START)
  const run = async (input: object): Promise<string> =>
    ((await $.tool.run({ tool: DECISIONS, ...input } as never)) as unknown as { result: string }).result

  const all = await run({})
  expect(all.split('\n')).toHaveLength(2)
  expect(all).toMatch(/^e2 · parked · "Budget"/)
  expect(await run({ query: 'rss' })).toMatch(/^e1 · decided · "Archive" — "Where\?": "Substack" \(user\) · note: "keep RSS"/)
  expect(await run({ status: 'parked' })).not.toContain('e1 ')
  expect(await run({ limit: 1 })).not.toContain('e1 ')
  expect(await run({ query: 'zebra' })).toBe('No decisions on record match.')
})
