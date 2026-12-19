import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { exportMarkdown } from '../hooks/export'
import { addEntries, entryLine, matchesQuery, normalize, summarize } from '../hooks/model'
import type { Entry } from '../types'
import { DECISIONS, PANE, RECORD_KEY, START, ask, entry, questionPane, record, world } from './kit'

const DAY = 86_400_000
const ENTRIES = [
  entry('e3', { by: 'parked', status: 'parked', at: 2 * DAY }, { prompt: 'This | that?' }),
  entry('e2', {
    at: DAY, value: 'o2', note: 'line one\n# not a heading', assumption: 'RSS still matters',
    history: [{ at: 0, value: 'o1', by: 'claude' }],
  }, { door: 'one-way' }),
  entry('e1', { status: 'removed', title: 'Gone' }),
]

/** Answers every copy, and keeps what was copied. */
const clipboard = (on: On, isCopied: boolean): string[] => {
  const copied: string[] = []
  on('ui.copy', (_, e) => {
    copied.push(e.text)

    return { value: isCopied ? { isCopied } : { isCopied, reason: 'no-clipboard' as const } }
  })

  return copied
}

test('the Markdown log is a table, then the notes, assumptions and earlier answers', () => {
  expect(exportMarkdown(ENTRIES as never as Entry[], 'proj', 3 * DAY)).toBe(
    `# Decision Log: proj

_Exported 1970-01-04 from HumanAgentCollab (HAC) · 2 decisions: 1 decided, 1 parked, 1 one-way_

| ID | Date | Decision | Choice | By | Door | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| e3 | 1970-01-03 | This \\| that? | "Substack" | parked | two-way | parked |
| e2 | 1970-01-02 | Where? | "Own site" | user | one-way | decided |

## Notes, Assumptions & Revisions

### e2: Archive · Where?

- **Current choice:** "Own site" (user, 1970-01-02)
- **Note:** line one # not a heading
- **Assumption:** RSS still matters
- **Before:** "Substack" (claude, 1970-01-01)
`,
  )
})

test('a log with nothing to add below the table has no second part; a replaced and a dismissed answer say so', () => {
  const log = exportMarkdown([entry('e2', { value: null, by: 'dismissed', status: 'dismissed' }), entry('e1', { status: 'superseded', supersededBy: 'e3' })] as never, 'p', 0)

  expect(log).not.toContain('## Notes')
  expect(log).toContain('| — | dismissed | two-way | dismissed |')
  expect(log).toContain('| superseded by e3 |')
})

test('the decisions tool gives the log whole, or narrowed as asked', async ($, on) => {
  world(on, { [RECORD_KEY]: Array.from({ length: 120 }, (_, i) => entry(`e${120 - i}`, i === 5 ? { assumption: 'Zebras stay' } : {})) })
  await $.session.start(START)
  const run = async (input: object): Promise<string> =>
    ((await $.tool.run({ tool: DECISIONS, ...input } as never)) as unknown as { result: string }).result
  const rows = (log: string): number => log.split('\n').filter(l => /^\| e\d/.test(l)).length

  expect(rows(await run({ format: 'markdown' }))).toBe(120)
  expect(rows(await run({ format: 'markdown', limit: 3 }))).toBe(3)
  expect(rows(await run({ format: 'markdown', query: 'zebras' }))).toBe(1)
  expect((await run({})).split('\n')).toHaveLength(30)
})

test('/hac export copies the log, and prints it where it cannot or from the phone', async ($, on) => {
  const copied = clipboard(on, true)
  world(on, { [RECORD_KEY]: ENTRIES })
  await $.session.start(START)
  const run = async (kind: string) => (await $.command.run({ command: 'hac', args: 'export', origin: { kind } } as never)).text

  expect(await run('composer')).toBe('Copied the decision log as Markdown (2 decisions).')
  expect(copied[0]).toMatch(/^# Decision Log: proj\n/)
  expect(await run('bridge')).toMatch(/^# Decision Log: proj\n/)
  expect(copied).toHaveLength(1)
})

test('/hac export prints the log where nothing can be copied, and says so when there is none', async ($, on) => {
  clipboard(on, false)
  const w = world(on, { [RECORD_KEY]: ENTRIES })
  await $.session.start(START)
  const run = async () => (await $.command.run({ command: 'hac', args: 'export', origin: { kind: 'composer' } } as never)).text

  expect(await run()).toMatch(/^# Decision Log: proj\n/)
  w.stored[RECORD_KEY] = []
  expect(await run()).toBe('No decisions on record for this project yet.')
})

for (const isCopied of [true, false]) {
  test(`Export Markdown on the Record tab ${isCopied ? 'copies what the filter shows' : 'shows the log where it cannot copy, until hidden'}`, async ($, on) => {
    const copied = clipboard(on, isCopied)
    const w = world(on, { [RECORD_KEY]: ENTRIES })
    await $.session.start(START)
    await $.command.run({ command: 'hac', args: 'record' } as never)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
    await ui.press({ key: 'filter-parked' })
    await ui.press({ key: 'export' })

    expect(copied[0]).toContain('# Decision Log: proj · Parked')
    expect(copied[0]).not.toContain('| e2 |')
    expect(w.toasts.includes('Decision log copied as Markdown')).toBe(isCopied)
    expect((await ui.find({ type: 'Code' })) !== undefined).toBe(!isCopied)
    if (!isCopied) await ui.press({ key: 'export' })
    expect(await ui.find({ type: 'Code' })).toBeUndefined()
    await ui.press({ key: 'filter-removed' })
    expect(await ui.find({ key: 'export' })).toBeUndefined()
    await ui.unmount()
  })
}

const ASSUME = 'assume-d1'
const choice = (over: object = {}, risky = false) => ({
  title: 'Launch',
  decisions: [{ prompt: 'Ship it?', options: [{ label: 'Now', risky }, { label: 'Later' }], recommendation: { value: 'Now' }, ...over }],
})

test('an assumption goes from the field to Claude, the record, the decisions tool and the log', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w, choice({ door: 'one-way' }))
  const ui = await $.ui.mount(questionPane('tu1'))
  // Typed and not entered: Choose takes it all the same.
  await ui.input({ key: ASSUME, text: 'Demand holds', kind: 'change' })
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })

  expect((await call).result).toContain('Ship it?: chose "Later" (user). Assumption: Demand holds')
  expect(record(w)[0]).toMatchObject({ value: 'o2', assumption: 'Demand holds' })
  const run = async (input: object) => ((await $.tool.run({ tool: DECISIONS, ...input } as never)) as unknown as { result: string }).result
  expect(await run({ query: 'demand' })).toContain(' · assumption: "Demand holds"')
  expect(await run({ format: 'markdown' })).toContain('- **Assumption:** Demand holds')
  await ui.unmount()
})

test('the field shows when the door is one-way or the pick or default is risky, and not otherwise', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const cases = [
    [choice({ door: 'one-way' }), true],
    [choice({}, true), true],
    [choice({ recommendation: undefined, default: 'Now' }, true), true],
    [choice({ recommendation: { value: 'Later' } }, true), false],
    [choice(), false],
  ] as const
  for (const [i, [input, isShown]] of cases.entries()) {
    const { call } = await ask($, w, input, `tu${i}`)
    const ui = await $.ui.mount(questionPane(`tu${i}`))
    expect((await ui.find({ key: ASSUME })) !== undefined, String(i)).toBe(isShown)
    await ui.press({ key: 'dismiss' })
    await call
    await ui.unmount()
  }
})

test('each guarded decision keeps its own assumption; one left blank adds nothing', () => {
  const got = normalize(choice({ door: 'one-way' }), 0, 'r')
  if ('error' in got) throw new Error(got.error)
  const add = (assumption?: string) => addEntries([], got.request, [{ id: 'd1', value: 'o1', by: 'user', ...(assumption === undefined ? {} : { assumption }) }], 's', 0)[0]!

  expect(add('  It holds ').assumption).toBe('It holds')
  expect(add('  ')).not.toHaveProperty('assumption')
  expect(entryLine(add())).not.toContain('assumption')
  expect(matchesQuery(add('It holds'), 'holds')).toBe(true)
  expect(summarize(got.request, [{ id: 'd1', value: 'o1', by: 'user', assumption: ' ' }])).not.toContain('Assumption')
})
