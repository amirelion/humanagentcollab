import { expect, test } from 'claude-code/testing'

import { PANE, RECORD_KEY, START, entry, questionPane, record, world, ask } from './kit'

const PANEL = { ...PANE, surface: 'desktop' } as const
const OTHER = 'record:elsewhere-1'

test('"Clear this project\'s record" asks first, then deletes the record and its feedback only', async ($, on) => {
  const w = world(on, {
    [RECORD_KEY]: [entry('e2', { title: 'Budget' }), entry('e1')],
    [OTHER]: [entry('e1', { title: 'Elsewhere' })],
    feedback: [
      { entry: 'e1', project: RECORD_KEY, up: false, reasons: [], title: 'Archive', prompt: 'Where?', kind: 'cards', shown: '', settings: { text: 'standard', tone: 3 } },
      { entry: 'e1', project: OTHER, up: true, reasons: [], title: 'Elsewhere', prompt: 'Where?', kind: 'cards', shown: '', settings: { text: 'standard', tone: 3 } },
    ],
  })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount(PANEL)

  await ui.press({ key: 'clear' })
  expect(await ui.find({ text: /Delete all 2 decisions/ })).toBeDefined()
  await ui.press({ key: 'clear-keep' })
  expect(record(w)).toHaveLength(2)

  await ui.press({ key: 'clear' })
  await ui.press({ key: 'clear-yes' })
  expect(w.stored[RECORD_KEY]).toBeUndefined()
  expect(w.stored[OTHER]).toHaveLength(1)
  expect((w.stored.feedback as { project: string }[]).map(f => f.project)).toEqual([OTHER])
  expect(await ui.find({ text: /none on record yet/ })).toBeDefined()
  await ui.unmount()
})

test('a record past the store budget is trimmed oldest first, keeping parked and the newest', async ($, on) => {
  // About 3.4 MB of old decisions with long notes, under the 300-entry cap: over the 3 MiB budget.
  const big = 'x'.repeat(12000)
  const old = Array.from({ length: 280 }, (_, i) =>
    entry(`e${280 - i}`, { at: 280 - i, note: big, ...(280 - i === 2 ? { status: 'parked', by: 'parked' } : {}) }),
  )
  const w = world(on, { [RECORD_KEY]: old })
  await $.session.start(START)
  const { call } = await ask($, w)
  const q = await $.ui.mount(questionPane('tu1'))
  await q.press({ key: 'd1/o2' })
  await q.press({ key: 'choose' })
  await q.unmount()
  await call

  const ids = record(w).map(e => e.id)
  expect(ids.length).toBeLessThan(281)
  expect(ids.length).toBeGreaterThan(20)
  expect(ids).toContain('e280')
  expect(ids).toContain('e2')
  expect(ids).not.toContain('e1')
  expect(JSON.stringify(w.stored[RECORD_KEY]).length).toBeLessThan(3 * 1024 * 1024)
})
