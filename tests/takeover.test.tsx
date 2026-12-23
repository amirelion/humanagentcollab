import { expect, test } from 'claude-code/testing'

import { fromAsk, fromBox, toAsk, toAskResult } from '../hooks/takeover'
import { QUESTION, START, askBox, questionPane, record, world } from './kit'

test('a two-option question is answered through the cards', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await askBox($, w)

  const ui = await $.ui.mount(questionPane('ask1'))
  expect(await ui.find({ text: /The second way/ })).toBeDefined()
  // The built-in tool says nothing of how hard it is to undo, so neither does HAC.
  expect(await ui.find({ text: /Two-way door/ })).toBeUndefined()
  expect(await ui.find({ text: /did not say how hard/ })).toBeDefined()
  await ui.press({ key: 'd1/o2' })
  await ui.press({ key: 'choose' })
  await w.clock.advance(200)
  const got = await call

  expect(got.result?.answers['Which?']).toBe('B')
  expect(got.result?.questions).toEqual([QUESTION])
  expect(w.boxed).toEqual([])
  expect(record(w)[0]).toMatchObject({ value: 'o2', by: 'user', via: 'standard-box' })
  await ui.unmount()
})

test('multiSelect joins labels with ", " and a typed answer is its text', () => {
  const input = { questions: [{ ...QUESTION, multiSelect: true }, { ...QUESTION, question: 'And?' }] }

  expect(
    toAskResult(input, [
      { id: 'd1', value: ['o1', 'o2'], by: 'user' },
      { id: 'd2', value: 'Neither', by: 'typed' },
    ]).answers,
  ).toEqual({ 'Which?': 'A, B', 'And?': 'Neither' })
})

test('fromAsk makes one cards decision per question and refuses what it cannot draw', () => {
  expect(fromAsk({ questions: [{ ...QUESTION, multiSelect: true }] })).toMatchObject({
    title: 'Pick one',
    via: 'standard-box',
    decisions: [{ kind: 'cards', prompt: 'Which?', multi: true, options: [{ label: 'A', summary: 'The first way' }, { label: 'B' }] }],
  })
  for (const bad of [{}, { questions: [] }, { questions: [{ ...QUESTION, kind: 'number' }] }, { questions: [{ question: 'Q', options: [{ label: 'only' }] }] }, { questions: [null] }]) {
    expect(fromAsk(bad), JSON.stringify(bad)).toBeUndefined()
  }
})

test('takeover off: the built-in box runs and its answer is recorded', async ($, on) => {
  const w = world(on, { settings: { enabled: true, takeover: false, text: 'minimal', tone: 3, patterns: true } })
  await $.session.start(START)
  const got = await (await askBox($, w)).call

  expect(got.result?.answers['Which?']).toBe('A')
  expect(w.boxed).toEqual(['Which?'])
  expect(record(w)[0]).toMatchObject({ value: 'o1', by: 'user', via: 'standard-box', status: 'decided' })
})

test('the mod off: the built-in box runs and nothing is recorded', async ($, on) => {
  const w = world(on, { settings: { enabled: false, takeover: true, text: 'minimal', tone: 3, patterns: true } })
  await $.session.start(START)
  const got = await (await askBox($, w)).call

  expect(got.result?.answers['Which?']).toBe('A')
  expect(record(w)).toEqual([])
})

test('a failure inside the takeover falls through to the built-in box', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  w.setSurfaces(undefined)
  const got = await (await askBox($, w)).call

  expect(got.result?.answers['Which?']).toBe('A')
  expect(w.boxed).toEqual(['Which?'])
})

test('a number question, and a session with only a terminal, go to the built-in box', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  await (await askBox($, w, [{ ...QUESTION, kind: 'number' }])).call
  w.setSurfaces(['terminal'])
  await (await askBox($, w, [QUESTION], 'ask2')).call

  expect(w.boxed).toEqual(['Which?', 'Which?'])
})

test('toAsk turns a cards request into the box\'s questions, and fromBox reads its answer back by the request\'s own ids', () => {
  const request = {
    reqId: 'r1',
    title: 'Newsletter archive',
    at: 0,
    via: 'hac',
    decisions: [
      { id: 'where', kind: 'cards', prompt: 'Where?', door: 'two-way', multi: true, options: [{ id: 'sub', label: 'Substack', summary: 'Hosted' }, { id: 'own', label: 'Own site' }] },
    ],
  } as never
  const questions = toAsk(request)

  expect(questions).toMatchObject([
    { question: 'Where?', header: 'Newsletter a', multiSelect: true, options: ['Substack', 'Own site'] },
  ])
  expect(fromBox(request, { answers: { 'Where?': 'Substack, Own site' } })).toEqual([{ id: 'where', value: ['sub', 'own'], by: 'user' }])
  expect(fromBox(request, { answers: { 'Where?': 'Neither of them' } })).toEqual([{ id: 'where', value: 'Neither of them', by: 'typed' }])
  expect(fromBox(request, { answers: {} })).toEqual([])
})

test('the fallback question still says which option is risky, which is Claude\'s pick, and that a door is one-way', () => {
  const request = {
    reqId: 'r1',
    title: 'Launch',
    at: 0,
    via: 'hac',
    decisions: [
      {
        id: 'd1',
        kind: 'cards',
        prompt: 'Ship it?',
        door: 'one-way',
        recommendation: { value: 'wait', confidence: 70 },
        options: [{ id: 'now', label: 'Ship now', risky: true }, { id: 'wait', label: 'Wait a week' }],
      },
    ],
  } as never
  const [q] = toAsk(request)!

  expect(q!.question).toBe('Ship it? (⚠ risky: "Ship now" · Claude\'s pick: "Wait a week" · one-way door, hard to undo)')
  expect(fromBox(request, { answers: { 'Ship it?': 'Ship now' } })).toEqual([{ id: 'd1', value: 'now', by: 'user' }])
})

const req = (decision: object) => ({ reqId: 'r1', title: 'Setup', at: 0, via: 'hac', decisions: [{ id: 'd1', ...decision }] }) as never

test('with nowhere to draw, a slider is asked as a short list of stops, and a typed number counts too', () => {
  const r = req({ kind: 'slider', prompt: 'How long?', min: 0, max: 90, step: 10, unit: 'm', minLabel: 'short', maxLabel: 'long', recommendation: { value: 30 } })
  const [q] = toAsk(r)!

  expect(q!.options).toEqual(['0m', '30m', '60m', '90m'])
  expect(q!.question).toBe("How long? (from 0m short to 90m long · Claude's pick: 30m · pick one, or type a number)")
  expect(fromBox(r, { answers: { 'How long?': '60m' } })).toEqual([{ id: 'd1', value: 60, by: 'user' }])
  expect(fromBox(r, { answers: { 'How long?': '44' } })).toEqual([{ id: 'd1', value: 40, by: 'user' }])
  expect(fromBox(r, { answers: { 'How long?': 'as long as it takes' } })).toEqual([{ id: 'd1', value: 'as long as it takes', by: 'typed' }])
})

test('with nowhere to draw, switches are asked as a tick list: ticked is yes, the rest no', () => {
  const r = req({ kind: 'switches', prompt: 'Which extras?', items: [{ id: 'a', label: 'Dark mode' }, { id: 'b', label: 'Export' }, { id: 'c', label: 'Sounds' }] })
  const [q] = toAsk(r)!

  expect(q).toMatchObject({ question: 'Which extras? (tick each yes; the rest are no)', multiSelect: true, options: ['Dark mode', 'Export', 'Sounds'] })
  expect(fromBox(r, { answers: { 'Which extras?': 'Dark mode, Sounds' } })).toEqual([{ id: 'd1', value: { a: true, b: false, c: true }, by: 'user' }])
  expect(fromBox(r, { answers: { 'Which extras?': '' } })).toEqual([{ id: 'd1', value: { a: false, b: false, c: false }, by: 'user' }])
})

test('with nowhere to draw, the 2x2 map is asked as its four corners', () => {
  const r = req({ kind: 'map2x2', prompt: 'Where should it sit?', xLabel: 'Speed', yLabel: 'Polish' })
  const [q] = toAsk(r)!

  expect(q!.options).toEqual(['More Speed, more Polish', 'More Speed, less Polish', 'Less Speed, more Polish', 'Less Speed, less Polish'])
  expect(fromBox(r, { answers: { 'Where should it sit?': 'More Speed, less Polish' } })).toEqual([{ id: 'd1', value: { x: 75, y: 25 }, by: 'user' }])
})

test('more than four switches, or a kind with nothing to offer, still cannot be asked in the box', () => {
  expect(toAsk(req({ kind: 'switches', prompt: 'Q', items: [1, 2, 3, 4, 5].map(n => ({ id: `i${n}`, label: `L${n}` })) }))).toBeUndefined()
  expect(toAsk(req({ kind: 'cards', prompt: 'Q', options: [{ id: 'o1', label: 'Only' }] }))).toBeUndefined()
})
