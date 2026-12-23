import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { exportMarkdown, logForClaude } from '../hooks/export'
import { addEntries, current, day, entryLine, matchesQuery, normalize, setRemovedIn, summarize } from '../hooks/model'
import type { Entry } from '../types'
import { DECISIONS, PANE, RECORD_KEY, START, ask, entry, questionPane, record, world } from './kit'

const DAY = 86_400_000
// Noon where the test runs, as the log gives local days.
const NOON = new Date(1970, 0, 1, 12).getTime()
const ENTRIES = [
  entry('e3', { by: 'parked', status: 'parked', at: 2 * DAY + NOON }, { prompt: 'This | that?' }),
  entry('e2', {
    at: DAY + NOON, value: 'o2', note: 'line one\n# not a heading', assumption: 'RSS still matters',
    history: [{ at: NOON, value: 'o1', by: 'claude' }],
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
  expect(exportMarkdown(ENTRIES as never as Entry[], 'proj', 3 * DAY + NOON)).toBe(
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
  // The heading says what a part is a part of.
  const heading = async (input: object): Promise<string> => (await run({ format: 'markdown', ...input })).split('\n')[0]!
  expect(await heading({})).toBe('# Decision Log: proj')
  expect(await heading({ limit: 3, status: 'decided' })).toBe('# Decision Log: proj · decided · newest 3 of 120')
  expect(await heading({ query: 'zebras' })).toBe('# Decision Log: proj · matching "zebras"')
  expect(await run({ format: 'markdown', query: 'lions' })).toBe('No decisions on record match.')
  expect((await run({ limit: 500 })).split('\n')).toHaveLength(100)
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

  expect((await call).result).toContain('"Ship it?": chose "Later" (user). Assumption: "Demand holds"')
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

test('an assumption is kept without its spare spaces; one left blank adds nothing', () => {
  const got = normalize(choice({ door: 'one-way' }), 0, 'r')
  if ('error' in got) throw new Error(got.error)
  const add = (assumption?: string) => addEntries([], got.request, [{ id: 'd1', value: 'o1', by: 'user', ...(assumption === undefined ? {} : { assumption }) }], 's', 0)[0]!

  expect(add('  It holds ').assumption).toBe('It holds')
  expect(add('  ')).not.toHaveProperty('assumption')
  expect(entryLine(add())).not.toContain('assumption')
  expect(matchesQuery(add('It holds'), 'holds')).toBe(true)
  expect(summarize(got.request, [{ id: 'd1', value: 'o1', by: 'user', assumption: ' ' }])).not.toContain('Assumption')
})

test('what was typed stays whole and plain in the log: no HTML, image, link or emphasis of its own, and no cut', () => {
  const long = `${'x'.repeat(400)} but only if "legal" signs off`
  const log = exportMarkdown(
    [
      entry('e1', { value: long, by: 'typed', title: '![p](https://host/p.png)', assumption: 'one\n# two <b>', history: [{ at: NOON, value: long, by: 'typed' }, { at: NOON, value: null, by: 'dismissed' }] }, { prompt: 'Map<string> or [a](b)? C:\\|x *y* _z_ snake_case R&D &lt;' }),
    ] as never,
    'a\nb',
    NOON,
  )

  expect(log.split('\n')[0]).toBe('# Decision Log: a b')
  expect(log).toContain('Map\\<string> or \\[a\\](b)? C:\\\\\\|x \\*y\\* \\_z\\_ snake_case R&D \\&lt;')
  expect(log).toContain('!\\[p\\](https')
  expect(log).toContain('- **Assumption:** one # two \\<b>\n')
  expect(log.split(`"${long}"`)).toHaveLength(4)
  expect(log).toContain('- **Before:** — (dismissed, 1970-01-01)')
})

test('an entry with only earlier answers is told below the table, and what is not in force says so', () => {
  const log = exportMarkdown(
    [
      entry('e3', { history: [{ at: NOON, value: 'o2', by: 'user' }] }),
      entry('e2', { status: 'superseded', supersededBy: 'e3', note: 'n' }),
      entry('e1', { status: 'parked', by: 'parked', note: 'n' }),
    ] as never,
    'p',
    NOON,
  )

  expect(log).toContain('### e3: Archive · Where?\n\n- **Current choice:**')
  expect(log).toContain('- **Choice, superseded by e3:**')
  expect(log).toContain('- **Provisional choice:**')
})

test('an answer whose replacement was removed stands again, in the log and for Claude', async ($, on) => {
  const copied = clipboard(on, true)
  world(on, {
    [RECORD_KEY]: [
      entry('e4', { status: 'removed', wasStatus: 'decided' }),
      entry('e3', {}),
      entry('e2', { status: 'superseded', supersededBy: 'e4' }),
      entry('e1', { status: 'superseded', supersededBy: 'e3' }),
    ],
  })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'export', origin: { kind: 'composer' } } as never)
  const lines = ((await $.tool.run({ tool: DECISIONS, status: 'decided' } as never)) as unknown as { result: string }).result
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
  await ui.press({ key: 'export' })

  expect(copied).toHaveLength(2)
  for (const log of copied) {
    expect(log).toContain('2 decided')
    expect(log).not.toContain('e4')
    expect(log).toContain('superseded by e3')
  }
  expect(lines).toMatch(/^e3 · decided .*\ne2 · decided [^\n]*$/)
  await ui.unmount()
})

const LONG = Array.from({ length: 60 }, (_, i) => entry(`e${60 - i}`, { note: 'n'.repeat(1500) }))

test('a log too long for Claude is cut to the newest that fit, and says so', async ($, on) => {
  world(on, { [RECORD_KEY]: LONG })
  await $.session.start(START)
  const { result } = (await $.tool.run({ tool: DECISIONS, format: 'markdown' } as never)) as unknown as { result: string }
  const n = Number(/^Only the newest (\d+) fit here\./.exec(result)?.[1])

  expect(n).toBeGreaterThan(15)
  expect(n).toBeLessThan(60)
  expect(result).toContain(`# Decision Log: proj · newest ${n} of 60\n`)
  expect(result).toContain('| e60 |')
  expect(result.length).toBeLessThan(40_200)
})

test('a log too long to show on the Record tab is not drawn, and points to /hac export', async ($, on) => {
  clipboard(on, false)
  world(on, { [RECORD_KEY]: LONG })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
  await ui.press({ key: 'export' })

  expect(await ui.find({ text: /too long to show here/ })).toBeDefined()
  expect(await ui.find({ type: 'Code' })).toBeUndefined()
  await ui.unmount()
})

test('several decisions in one question each keep their own assumption, entered or only typed', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const options = ['Yes', 'No']
  const { call } = await ask($, w, {
    title: 'T',
    decisions: [{ prompt: 'A?', door: 'one-way', options }, { prompt: 'B?', door: 'one-way', options }, { prompt: 'C?', options }],
  })
  const ui = await $.ui.mount(questionPane('tu1'))
  expect(await ui.find({ key: 'assume-d3' })).toBeUndefined()
  await ui.input({ key: 'assume-d1', text: 'first', kind: 'change' })
  await ui.input({ key: 'assume-d2', text: 'second' })
  for (const key of ['d1/o1', 'd2/o1', 'd3/o1', 'choose']) await ui.press({ key })
  await call

  expect(record(w).map(e => (e as { assumption?: string }).assumption)).toEqual([undefined, 'second', 'first'])
  await ui.unmount()
})

test('a typed answer cannot break its row, now or among the earlier ones, and a web address still works', () => {
  const value = 'a | b <img src=x> `c` ~~d~~\u0007e'
  const note = 'see https://x.com/~amir/_next/a_b?c=[1]|2 and *this*'
  const log = exportMarkdown([entry('e1', { value, by: 'typed', note, history: [{ at: NOON, value, by: 'typed' }] })] as never, 'p', NOON)

  expect(log.split('"a \\| b \\<img src=x> \\`c\\` \\~\\~d\\~\\~ e"')).toHaveLength(4)
  expect(log).toContain('see https://x.com/%7Eamir/%5Fnext/a_b?c=%5B1%5D%7C2 and \\*this\\*')
})

test('a day is the one on the clock where the person is', () => {
  for (const [h, m] of [[0, 30], [23, 30]] as const) expect(day(new Date(2026, 0, 5, h, m).getTime())).toBe('2026-01-05')
})

const replacing = (list: Entry[], replaces: string): Entry[] => {
  const got = normalize({ decisions: [{ prompt: 'Where?', door: 'two-way', options: ['A', 'B'], replaces }] }, 0, 'r')
  if ('error' in got) throw new Error(got.error)

  return addEntries(list, got.request, [{ id: 'd1', value: 'o1', by: 'user' }], 's', 0)
}
const drop = (list: Entry[], id: string): Entry[] => setRemovedIn(list, id, true).list
const states = (list: Entry[]): string[] => current(list).map(e => `${e.id} ${e.status}${e.supersededBy === undefined ? '' : ` by ${e.supersededBy}`}`)

test('one answer to a question stands at a time, whatever was replaced and removed on the way', () => {
  const two = replacing([entry('e1') as never], 'e1')
  expect(states(two)).toEqual(['e2 decided', 'e1 superseded by e2'])
  // The replacement removed, then the first one reopened again.
  expect(states(drop(two, 'e2'))).toEqual(['e1 decided'])
  expect(states(replacing(drop(two, 'e2'), 'e1'))).toEqual(['e3 decided', 'e1 superseded by e3'])
  // The middle of a chain removed, then its end too.
  const three = drop(replacing(two, 'e2'), 'e2')
  expect(states(three)).toEqual(['e3 decided', 'e1 superseded by e3'])
  expect(states(drop(three, 'e3'))).toEqual(['e1 decided'])
  // One still replaced keeps the answer that replaced it.
  expect(states(replacing(two, 'e1'))).toEqual(['e3 decided', 'e2 decided', 'e1 superseded by e2'])
})

test('a parked answer that stands again is parked everywhere; a filter hides no replacement', async ($, on) => {
  const copied = clipboard(on, true)
  world(on, {
    [RECORD_KEY]: [
      entry('e4', { status: 'removed', wasStatus: 'decided' }),
      entry('e3'),
      entry('e2', { status: 'superseded', supersededBy: 'e4', by: 'parked' }),
      entry('e1', { status: 'superseded', supersededBy: 'e3' }, { door: 'one-way' }),
    ],
  })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as const)
  for (const filter of ['parked', 'one-way']) {
    await ui.press({ key: `filter-${filter}` })
    await ui.press({ key: 'export' })
  }
  expect(copied[0]).toMatch(/\| e2 \|.*\| parked \|\n/)
  expect(copied[1]).toContain('| superseded by e3 |')
  await ui.unmount()

  const { blocks } = (await $.prompt.context({ blocks: [] } as never)) as unknown as { blocks: unknown }
  expect(JSON.stringify(blocks)).toMatch(/- e2 [^-]*\(parked\)/)
})

test('one long old answer costs a log for Claude none of the newer ones', () => {
  const short = Array.from({ length: 100 }, (_, i) => entry(`e${101 - i}`))
  const long = entry('e1', { history: Array.from({ length: 25 }, () => ({ at: 0, value: 'y'.repeat(2000), by: 'typed' })) })

  expect(logForClaude([...short, long] as never, 'p', [], undefined, 0)).toMatch(/^Only the newest 100 fit here\./)
})
