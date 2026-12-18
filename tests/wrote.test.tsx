import { expect, test } from 'claude-code/testing'

import { fromAskResult, fromBox } from '../hooks/takeover'
import type { Request } from '../types'
import { START, WROTE_INSTEAD, ask, record, world } from './kit'

// When the person sends a message instead of answering, the engine fills the
// box's answer with a note of its own. That is nobody's answer: nothing is
// recorded, and Claude is told to take the message as the reply.

test('a question asked in the standard box, answered by a message instead, records nothing and says so', async ($, on) => {
  const w = world(on)
  w.setPlacing(false)
  w.writeInstead()
  await $.session.start(START)
  const { call } = await ask($, w)
  await w.clock.advance(7000)
  const got = await call

  expect(got.result).toMatch(/^Not answered\n/)
  expect(got.result).toMatch(/sent a message instead/)
  expect(record(w)).toEqual([])
})

test("the engine's note is never read as typed text", () => {
  const request = { reqId: 'r', title: 'T', via: 'hac', decisions: [{ id: 'd1', kind: 'cards', prompt: 'Where?', door: 'two-way', options: [{ id: 'o1', label: 'A' }] }] } as unknown as Request
  expect(fromBox(request, { answers: { 'Where?': WROTE_INSTEAD } })).toEqual([])
  const input = { questions: [{ question: 'Where?', header: 'W', multiSelect: false, options: [{ label: 'A', description: 'a' }] }] }
  expect(fromAskResult(input, { answers: { 'Where?': WROTE_INSTEAD } })).toEqual([])
})
