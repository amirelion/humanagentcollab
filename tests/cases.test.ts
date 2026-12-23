import { expect, test } from 'claude-code/testing'

import { normalize, summarize } from '../hooks/model'
import type { Answer, Decision, Json, Request } from '../types'
import { READ_CASES, REFUSED_CASES, TOLD_CASES } from './cases'

const read = (decision: object): { request: Request } | { error: string } =>
  normalize({ title: 'T', decisions: [{ prompt: 'Which?', door: 'two-way', ...decision }] }, 1, 'r1')

function request(decision: object): Request {
  const got = read(decision)
  if ('error' in got) throw new Error(got.error)

  return got.request
}

for (const c of READ_CASES) {
  test(`both versions read: ${c.name}`, () => {
    const d = request(c.decision).decisions[0]!
    for (const [key, want] of Object.entries(c.reads)) expect(d[key as keyof Decision] ?? null).toEqual(want)
  })
}

for (const c of REFUSED_CASES) {
  test(`both versions refuse: ${c.name}`, () => {
    const got = read(c.decision)
    expect('error' in got ? got.error : '').toContain(c.error)
  })
}

for (const c of TOLD_CASES) {
  test(`both versions tell: ${c.name}`, () => {
    const asked = request(c.decision)
    const answer: Answer = { id: asked.decisions[0]!.id, value: c.value as Json, by: 'user' }
    expect(summarize(asked, [answer])).toContain(c.words)
  })
}
