import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { ASK, DECISIONS, OPTIONS, PANE, RECORD_KEY, START, ask, entry, questionPane, record, row, world } from './kit'

type Vote = { up: boolean; reasons: string[] }
type Kept = { entry: string; up: boolean; reasons: string[]; title: string; shown: string; settings: { text: string; tone: number } }
const voteOf = (w: { stored: Record<string, unknown> }, at = 0): Vote | undefined => (record(w as never)[at] as unknown as { vote?: Vote }).vote
const kept = (w: { stored: Record<string, unknown> }): Kept[] => (w.stored.feedback ?? []) as Kept[]

async function answered($: Engine, w: ReturnType<typeof world>): Promise<string> {
  const { call } = await ask($, w)
  const q = await $.ui.mount(questionPane('tu1'))
  await q.press({ key: 'd1/o2' })
  await q.press({ key: 'choose' })
  await q.unmount()

  return (await call).result!
}

const usualCards = async ($: Parameters<typeof ask>[0], w: Parameters<typeof ask>[1], pick: string): Promise<string[]> => {
  await $.session.start(START)
  await ask($, w, { ...ASK, decisions: [{ prompt: 'Where?', options: OPTIONS, recommendation: { value: pick, confidence: 80 } }] })
  const ui = await $.ui.mount(questionPane('tu1'))
  const alts = (await ui.findAll({ type: 'Svg' })).map(f => String(f.props.alt))
  expect(alts.some(a => a.startsWith('● '))).toBe(false)
  await ui.unmount()

  return alts.filter(a => a.includes('your usual way'))
}
// Eight decisions, the option of least risk taken every time: "Both" of the three here.
const CAREFUL = { asked: 8, picks: 8, followedPick: 4, effortSeen: 0, lowerEffort: 0, riskSeen: 8, lowerRisk: 8, sliders: {} }

test("the usual way is marked on its card when it differs from Claude's pick, and is not selected", async ($, on) => {
  const marked = await usualCards($, world(on, { patterns: CAREFUL }), 'Own site')
  expect(marked.length).toBe(1)
  expect(marked[0]).toMatch(/^Both/)
})

test("the usual way is not marked when it is the card Claude picked", async ($, on) => {
  expect(await usualCards($, world(on, { patterns: CAREFUL }), 'Both')).toEqual([])
})

test("following Claude's pick is no usual way to mark", async ($, on) => {
  expect(await usualCards($, world(on, { patterns: { ...CAREFUL, followedPick: 8, riskSeen: 8, lowerRisk: 6 } }), 'Own site')).toEqual([])
})

test('thumbs down with "Too much text" is kept on the entry and in the feedback, with the settings at the time', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const output = await answered($, w)
  const ui = await $.ui.mount(row('tu1', 'desktop', output))

  expect(await ui.find({ key: 'why-e1-0' })).toBeUndefined()
  await ui.press({ key: 'down-e1' })
  expect(voteOf(w)).toEqual({ up: false, reasons: [] })
  await ui.press({ key: 'why-e1-0' })
  await ui.press({ key: 'why-e1-3' })
  expect(voteOf(w)).toEqual({ up: false, reasons: ['Too much text', 'Unclear options'] })
  await ui.press({ key: 'why-e1-3' })

  expect(kept(w)).toHaveLength(1)
  expect(kept(w)[0]).toMatchObject({ entry: 'e1', up: false, reasons: ['Too much text'], title: 'Newsletter archive', shown: '"Own site"', settings: { text: 'standard', tone: 3 } })
  await ui.unmount()
})

test('thumbs up replaces a thumbs down, and a second press takes the vote back', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const output = await answered($, w)
  const ui = await $.ui.mount(row('tu1', 'desktop', output))
  await ui.press({ key: 'down-e1' })
  await ui.press({ key: 'why-e1-4' })
  await ui.press({ key: 'up-e1' })

  expect(voteOf(w)).toEqual({ up: true, reasons: [] })
  expect(kept(w)).toHaveLength(1)
  expect(kept(w)[0]).toMatchObject({ up: true, reasons: [] })
  expect(await ui.find({ key: 'why-e1-0' })).toBeUndefined()
  await ui.press({ key: 'up-e1' })
  expect(voteOf(w)).toBeUndefined()
  expect(kept(w)).toEqual([])
  await ui.unmount()
})

test('a question that was closed or dismissed gets no thumbs', async ($, on) => {
  world(on)
  await $.session.start(START)
  const ui = await $.ui.mount(row('tu1', 'desktop', 'Dismissed\nThe user dismissed it.'))

  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('every entry on the Record tab can be liked or disliked too', async ($, on) => {
  const w = world(on, { [RECORD_KEY]: [entry('e2', { title: 'Budget' }), entry('e1')] })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'record' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'down-e2' })
  await ui.press({ key: 'why-e2-2' })

  expect(voteOf(w, 0)).toEqual({ up: false, reasons: ['Wrong control'] })
  expect(voteOf(w, 1)).toBeUndefined()
  expect((await ui.find({ key: 'down-e2' }))?.text).toMatch(/^● /)
  await ui.unmount()
})

test('/hac feedback, and the decisions tool asked for feedback, list the counts and the last dislikes', async ($, on) => {
  const down = (n: number, reasons: string[]) => ({ entry: `e${n}`, project: RECORD_KEY, at: n, up: false, reasons, title: `T${n}`, prompt: 'Where?', kind: 'cards', shown: '"A"', settings: { text: 'minimal', tone: 3, place: 'panel', look: 'colorful' } })
  world(on, { feedback: [down(3, ['Too much text', 'Tone off']), down(2, ['Too much text']), { ...down(1, []), up: true }] })
  await $.session.start(START)
  const said = (await $.command.run({ command: 'hac', args: 'feedback' } as never)).text
  const tool = ((await $.tool.run({ tool: DECISIONS, feedback: true } as never)) as unknown as { result: string }).result

  for (const text of [said, tool]) {
    expect(text).toMatch(/1 liked, 2 disliked/)
    expect(text).toMatch(/Too much text: 2/)
    expect(text).toMatch(/Tone off: 1/)
    expect(text).toMatch(/"T3" — "Where\?" \(cards, text minimal, tone 3\): Too much text, Tone off/)
  }
})

test("the decisions tool tells Claude only this project's feedback", async ($, on) => {
  const down = (project: string, title: string) => ({ entry: 'e1', project, at: 1, up: false, reasons: ['Tone off'], title, prompt: 'Where?', kind: 'cards', shown: '"A"', settings: { text: 'minimal', tone: 3, place: 'panel', look: 'colorful' } })
  world(on, { feedback: [down('record:elsewhere-1', 'Secret plan'), down(RECORD_KEY, 'Archive')] })
  await $.session.start(START)
  const tool = ((await $.tool.run({ tool: DECISIONS, feedback: true } as never)) as unknown as { result: string }).result

  expect(tool).toMatch(/0 liked, 1 disliked/)
  expect(tool).toMatch(/Archive/)
  expect(tool).not.toMatch(/Secret plan/)
})

test('with no feedback yet, /hac feedback says so', async ($, on) => {
  world(on)
  await $.session.start(START)

  expect((await $.command.run({ command: 'hac', args: 'feedback' } as never)).text).toMatch(/No likes or dislikes yet/)
})

test('the prompt tells Claude what was disliked, so it adjusts how it asks', async ($, on) => {
  const down = (n: number, reasons: string[]) => ({ entry: `e${n}`, project: 'p', at: n, up: false, reasons, title: 'T', prompt: 'Q', kind: 'cards', shown: '"A"', settings: { text: 'minimal', tone: 3, place: 'panel', look: 'colorful' } })
  world(on, { feedback: [down(2, ['Too much text', 'Tone off']), down(1, ['Too much text'])] })
  await $.session.start(START)
  const text = (await $.prompt.context({ blocks: [] } as never)).blocks.map(b => b.text).join('\n')

  expect(text).toMatch(/disliked[^\n]*Too much text \(2\), Tone off \(1\)/)
})
