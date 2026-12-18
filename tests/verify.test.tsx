import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { ASK, DECIDE, LOOK, PANE, RECORD_KEY, START, ask, askBox, entry, questionPane, record, row, world } from './kit'

const PANEL = { ...PANE, surface: 'desktop' } as const
const OCEAN = { card: '#0B2A3A', ink: '#E6F4F1', border: '#14506B', palette: ['#2EC4B6', '#FF9F1C'], pick: '#3A86FF', risk: '#FF006E', usual: '#FFBE0B' }
type Stored = { look: string; text?: string; enabled?: boolean; themes: Record<string, { pick: string; card?: string; palette: string[] }> }
const settingsOf = (w: { stored: Record<string, unknown> }): Stored => w.stored.settings as Stored

async function answered($: Engine, w: ReturnType<typeof world>): Promise<string> {
  const { call } = await ask($, w)
  const q = await $.ui.mount(questionPane('tu1'))
  await q.press({ key: 'd1/o2' })
  await q.press({ key: 'choose' })
  await q.unmount()

  return (await call).result!
}

test('the look tool keeps a look another session saved meanwhile', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  // Another session saves a look of its own and uses it.
  w.stored.settings = { look: 'Ocean', themes: { Ocean: OCEAN } }
  await $.tool.run({ tool: LOOK, name: 'Sunset', base: 'light', pick: '#FF0000', use: false } as never)

  expect(Object.keys(settingsOf(w).themes).sort()).toEqual(['Ocean', 'Sunset'])
  expect(settingsOf(w).look).toBe('Ocean')
})

test('a setting that could not be saved still holds for this session at the next question', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  w.breakStore()
  await $.command.run({ command: 'hac', args: 'off' } as never)
  expect(w.toasts.join()).toMatch(/holds for this session/)
  // Claude's own question now: HAC is off for this session, so the box asks it.
  const { call } = await askBox($, w)
  const taken = w.panes.has('hac-q-ask1')
  if (taken) w.closePane('hac-q-ask1', 'unload')
  await call

  expect(taken).toBe(false)
})

test('two reasons ticked one right after the other are both kept', async ($, on) => {
  const w = world(on, {}, { store: 'real' })
  await $.session.start(START)
  const output = await answered($, w)
  const ui = await $.ui.mount(row('tu1', 'desktop', output))
  await ui.press({ key: 'down-e1' })
  await Promise.all([ui.press({ key: 'why-e1-0' }), ui.press({ key: 'why-e1-3' })])
  const listed = await $.ui.mount({ ...PANEL })
  await $.command.run({ command: 'hac', args: 'record' } as never)

  expect((await ui.find({ key: 'why-e1-0' }))?.text).toMatch(/^● /)
  expect((await ui.find({ key: 'why-e1-3' }))?.text).toMatch(/^● /)
  await listed.unmount()
  await ui.unmount()
})

test("setting one color of a look keeps a color another session set on it meanwhile", async ($, on) => {
  const w = world(on, { settings: { look: 'Ocean', themes: { Ocean: OCEAN } } })
  await $.session.start(START)
  const ui = await $.ui.mount(PANEL)
  await ui.press({ key: 'tab-looks' })
  // Another session changes Ocean's pick color.
  w.stored.settings = { look: 'Ocean', themes: { Ocean: { ...OCEAN, pick: '#111111' } } }
  await ui.press({ key: 'swatch-#FFFFFF' })

  expect(settingsOf(w).themes.Ocean!.card).toBe('#FFFFFF')
  expect(settingsOf(w).themes.Ocean!.pick).toBe('#111111')
  await ui.unmount()
})

test('a new look does not overwrite one another session made under the same name', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const ui = await $.ui.mount(PANEL)
  await ui.press({ key: 'tab-looks' })
  w.stored.settings = { look: 'My look 1', themes: { 'My look 1': OCEAN } }
  await ui.press({ key: 'theme-new' })

  expect(settingsOf(w).themes['My look 1']!.pick).toBe(OCEAN.pick)
  await ui.unmount()
})

test("thumbs under an old no-folder session's question do not vote on another session's decision", async ($, on) => {
  const root = '/Users/me/Library/Application Support/Claude/scratch-workspaces/a/b/scratch-x'
  let hash = 5381
  for (const c of root) hash = ((hash * 33) ^ c.charCodeAt(0)) >>> 0
  const old = `record:scratch-x-${hash.toString(36)}`
  const w = world(
    on,
    {
      [old]: [entry('e1', { title: 'Mine: which database' })],
      'record:no-folder': [entry('e1', { title: 'Other session: newsletter', sessionId: 'sess-other' })],
    },
    { root },
  )
  await $.session.start(START)
  // The row of the question this session answered before sessions shared a record.
  const ui = await $.ui.mount(row('tu-old', 'desktop', 'Chose "Substack"\nWhere?: chose "Substack" (user).\nOn record as e1.'))
  const hasThumb = (await ui.find({ key: 'down-e1' })) !== undefined
  if (hasThumb) await ui.press({ key: 'down-e1' })
  const shared = w.stored['record:no-folder'] as { title: string; vote?: unknown }[]

  expect(shared.map(e => e.title)).toContain('Mine: which database')
  expect(shared.find(e => e.title.startsWith('Other'))?.vote).toBeUndefined()
  await ui.unmount()
})

const ONE_WAY = { title: 'Delete', decisions: [{ prompt: 'Delete the archive?', door: 'one-way', options: [{ label: 'Delete', summary: 'Gone for good', risky: true }, { label: 'Keep', summary: 'Nothing changes' }] }] }
const handed = (result: string | undefined): object[] => (JSON.parse((result ?? '').split('\n').at(-1)!) as { questions: object[] }).questions

test('a question handed over while the screen was away is not redrawn as cards when the screen is back; its answer goes under the original decision', async ($, on) => {
  const w = world(on)
  w.setPlacing(false)
  await $.session.start(START)
  const { call } = await ask($, w, ONE_WAY)
  await w.clock.advance(7000)
  const first = await call
  w.setPlacing(true)
  await (await askBox($, w, handed(first.result))).call

  expect(w.opens.map(o => o.id)).not.toContain('hac-q-ask1')
  expect(w.boxed).toHaveLength(1)
  expect(record(w)).toHaveLength(1)
  expect(record(w)[0]).toMatchObject({ title: 'Delete', via: 'hac', decision: { door: 'one-way' } })
})

test('the newest hand-over wins when an earlier one with the same question was never asked', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await $.prompt.submit({ text: 'go', wait: false, origin: { kind: 'bridge' } } as never)
  const two = { title: 'DB', decisions: [{ prompt: 'Which database?', options: [{ label: 'Postgres' }, { label: 'MySQL' }] }] }
  const three = { title: 'DB', decisions: [{ prompt: 'Which database?', options: [{ label: 'SQLite' }, { label: 'Postgres' }, { label: 'MySQL' }] }] }
  await (await ask($, w, two, 'tu1')).call
  const second = await (await ask($, w, three, 'tu2')).call
  await (await askBox($, w, handed(second.result))).call

  expect(record(w)).toHaveLength(1)
  expect(record(w)[0]).toMatchObject({ value: 'o1', via: 'hac', decision: { options: [{ label: 'SQLite' }, { label: 'Postgres' }, { label: 'MySQL' }] } })
})

test('where nobody can be asked, a question the box refuses is not recorded as dismissed', async ($, on) => {
  const w = world(on)
  w.setPlacing(false)
  w.refuseBox()
  await $.session.start({ ...START, isInteractive: false })
  const { call } = await ask($, w)
  await w.clock.advance(7000)

  expect((await call).result).toMatch(/^Closed\n/)
  expect(record(w)).toEqual([])
})

test('a message from the phone while a question waits in the panel hands the question over', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  await $.session.receive({ origin: { kind: 'bridge' }, text: 'are you there?' } as never)
  const got = await call

  expect(got.result).toMatch(/^On the phone\n/)
  expect(record(w)).toEqual([])
})

test('a note on a taken-over call with two questions goes back under both', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const q2 = { question: 'Which host?', header: 'Host', multiSelect: false, options: [{ label: 'X', description: 'x' }, { label: 'Y', description: 'y' }] }
  const { call } = await askBox($, w, [{ question: 'Which?', header: 'Pick one', multiSelect: false, options: [{ label: 'A', description: 'a' }, { label: 'B', description: 'b' }] }, q2])
  const ui = await $.ui.mount(questionPane('ask1'))
  await ui.press({ key: 'note' })
  await ui.input({ key: 'note-text', text: 'only until March' })
  await ui.press({ key: 'd1/o1' })
  await ui.press({ key: 'd2/o1' })
  await ui.press({ key: 'choose' })
  const got = (await call) as { result?: { annotations?: object } }

  expect(got.result?.annotations).toEqual({ 'Which?': { notes: 'only until March' }, 'Which host?': { notes: 'only until March' } })
  await ui.unmount()
})

test("a slider handed over always offers Claude's pick as one of its stops", async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await $.prompt.submit({ text: 'go', wait: false, origin: { kind: 'bridge' } } as never)
  const got = await (await ask($, w, { title: 'T', decisions: [{ kind: 'slider', prompt: 'How many?', min: 1, max: 5, step: 1, recommendation: { value: 3 } }] })).call
  const options = (handed(got.result)[0] as { options: { label: string; description: string }[] }).options

  expect(options.map(o => o.label)).toContain('3')
  expect(options.find(o => o.label === '3')?.description).toMatch(/Claude's pick/)
})

test("a no-folder record already carried over by an earlier version is not carried over twice", async ($, on) => {
  const root = '/Users/me/Library/Application Support/Claude/scratch-workspaces/a/b/scratch-x'
  let hash = 5381
  for (const c of root) hash = ((hash * 33) ^ c.charCodeAt(0)) >>> 0
  const old = `record:scratch-x-${hash.toString(36)}`
  const w = world(on, { [old]: [entry('e2', { at: 2000 }), entry('e1')], 'record:no-folder': [entry('e3', { at: 3000, title: 'Later' }), entry('e2', { at: 2000 }), entry('e1')] }, { root })
  await $.session.start(START)

  expect((w.stored['record:no-folder'] as { id: string }[]).map(e => e.id)).toEqual(['e3', 'e2', 'e1'])
})
