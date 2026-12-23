import { expect, test } from 'claude-code/testing'

import { initialValue, isAnswered, leftOf, normalize, rebalance, valueText } from '../hooks/model'
import { fromBox, toAsk } from '../hooks/takeover'
import type { Decision, Json, Request } from '../types'

const request = (raw: object): Request => {
  const got = normalize({ title: 'T', decisions: [{ prompt: 'Q?', door: 'two-way', ...raw }] }, 0, 'r1')
  if ('error' in got) throw new Error(got.error)

  return got.request
}
const made = (raw: object): Decision => request(raw).decisions[0]!
const ABC = [{ id: 'a', label: 'Ads' }, { id: 'b', label: 'Events' }, { id: 'c', label: 'Content' }]
const rank = (over: object = {}): Decision => made({ kind: 'rank', items: ABC, ...over })
const split = (over: object = {}): Decision => made({ kind: 'allocate', items: ABC, ...over })

test('rank and allocate need at least two items', () => {
  for (const kind of ['rank', 'allocate']) {
    for (const items of [undefined, [], ['One']]) {
      expect(normalize({ decisions: [{ kind, prompt: 'Q?', door: 'two-way', items }] }, 0, 'r'), `${kind} ${JSON.stringify(items)}`).toMatchObject({ error: expect.stringContaining('.items') })
    }
  }
})

test("a ranking named by label or id is kept by id, repeats dropped and missing items last; one with a name that fits nothing is dropped", () => {
  expect(rank({ recommendation: { value: ['content', 'a', 'c'] } }).recommendation?.value).toEqual(['c', 'a', 'b'])
  for (const bad of [['ghost'], ['Content', 'Ad', 'Events'], []]) expect(rank({ default: bad }).default, JSON.stringify(bad)).toBeUndefined()
  expect(rank({ default: 'a' }).default).toBeUndefined()
})

test('a split gets its total, step and unit, and fills in 0 for an item left out', () => {
  expect(split()).toMatchObject({ total: 100, step: 5, unit: '%' })
  expect(split({ total: 2000, unit: '$' })).toMatchObject({ total: 2000, step: 100, unit: '$' })
  expect(split({ total: -3, step: 500 })).toMatchObject({ total: 100, step: 5 })
  expect(split({ default: { Ads: 70, c: 30 } }).default).toEqual({ a: 70, b: 0, c: 30 })
})

test("a split of Claude's that misses the total is dropped, so nobody can send it", () => {
  expect(split({ recommendation: { value: { a: 50, b: 20, c: 20 } } }).recommendation).toBeUndefined()
  expect(split({ default: { a: 120, b: -20 } }).default).toBeUndefined()
})

test('isAnswered: a ranking holds every item once, a split adds up to its total', () => {
  for (const bad of [undefined, null, [], ['a', 'b'], ['a', 'a', 'b'], ['a', 'b', 'x'], ['a', 'b', 'c', 'a']]) expect(isAnswered(rank(), bad), JSON.stringify(bad)).toBe(false)
  expect(isAnswered(rank(), ['c', 'a', 'b'])).toBe(true)
  for (const bad of [undefined, null, {}, { a: 50 }, { a: 50, b: 30, c: 25 }, { a: 120, b: -20, c: 0 }] as (Json | undefined)[]) expect(isAnswered(split(), bad), JSON.stringify(bad)).toBe(false)
  expect(isAnswered(split(), { a: 50, b: 30, c: 20 })).toBe(true)
  // Fractions add up without their rounding noise.
  expect(isAnswered(split({ total: 0.3, step: 0.1 }), { a: 0.1, b: 0.2, c: 0 })).toBe(true)
})

test("a one-way door starts on nothing of Claude's; a two-way one on its default, then its pick", () => {
  const order = { recommendation: { value: ['c', 'b', 'a'] }, default: ['b', 'a', 'c'] }
  expect(initialValue(rank({ ...order, door: 'one-way' }))).toEqual(['a', 'b', 'c'])
  expect(initialValue(rank(order))).toEqual(['b', 'a', 'c'])
  const parts = { recommendation: { value: { a: 50, b: 30, c: 20 } } }
  expect(initialValue(split({ ...parts, door: 'one-way' }))).toEqual({ a: 0, b: 0, c: 0 })
  expect(initialValue(split(parts))).toEqual({ a: 50, b: 30, c: 20 })
  expect(initialValue(split())).toEqual({ a: 35, b: 35, c: 30 })
})

test('rebalance keeps the proportions, leaves an item at 0 there, and always lands on the total', () => {
  expect(rebalance(split(), { a: 100, b: 100, c: 0 })).toEqual({ a: 50, b: 50, c: 0 })
  expect(rebalance(split(), { a: 10, b: 5, c: 5 })).toEqual({ a: 50, b: 25, c: 25 })
  for (const [total, step] of [[100, 5], [100, 30], [8, 5], [1, 0.1], [7, 1], [99.5, 1]] as const) {
    for (const v of [undefined, { a: 1, b: 1, c: 1 }, { a: 3, b: 7, c: 11 }, { a: 0, b: 1, c: 900 }]) {
      const d = split({ total, step })
      expect(leftOf(d, rebalance(d, v)), `${total} by ${step}: ${JSON.stringify(v)}`).toBe(0)
      expect(isAnswered(d, rebalance(d, v))).toBe(true)
    }
  }
})

test('both read back in words', () => {
  expect(valueText(rank(), ['b', 'a', 'c'])).toBe('#1 Events → #2 Ads → #3 Content')
  expect(valueText(split(), { a: 50, b: 50 })).toBe('Ads: 50%; Events: 50%; Content: 0%')
  expect(valueText(rank(), 'whatever you like')).toBe('"whatever you like"')
})

test('in the standard box a ranking is a numbered list: an order is picked, or typed by number or name', () => {
  const r = request({ kind: 'rank', items: ABC, recommendation: { value: ['b', 'a', 'c'] } })
  const [q] = toAsk(r)!
  expect(q!.question).toBe("Q? (1. Ads · 2. Events · 3. Content · Claude's pick: 2, 1, 3 · pick an order, or type your own, such as 3, 2, 1)")
  expect(q!.options).toEqual(['2, 1, 3', '1, 2, 3'])
  expect(q!.descriptions).toEqual(["★ Claude's pick. Events → Ads → Content", 'As listed: Ads → Events → Content'])
  const said = (text: string) => fromBox(r, { answers: { 'Q?': text } })
  for (const text of ['3, 1, 2', '3 1 2', '312', '#3 > #1 > #2', 'content, Ads, events']) expect(said(text), text).toEqual([{ id: 'd1', value: ['c', 'a', 'b'], by: 'user' }])
  for (const text of ['3', '3, 1', '3, 3, 1', '4, 1, 2', 'Ads above all']) expect(said(text), text).toEqual([{ id: 'd1', value: text, by: 'typed' }])
})

test('in the standard box a split is a few ready-made ones, or typed: it counts only when it adds up', () => {
  const r = request({ kind: 'allocate', items: ABC, recommendation: { value: { a: 50, b: 30, c: 20 } } })
  const [q] = toAsk(r)!
  expect(q!.question).toBe("Q? (Ads / Events / Content, adding up to 100% · Claude's pick: 50% / 30% / 20% · pick a split, or type your own in the same order)")
  expect(q!.options).toEqual(['50% / 30% / 20%', '35% / 35% / 30%', '60% / 20% / 20%', '20% / 60% / 20%'])
  const said = (text: string) => fromBox(r, { answers: { 'Q?': text } })
  for (const option of q!.options) expect(said(option)[0]!.by, option).toBe('user')
  for (const text of ['70/20/10', '70 20 10', '70%, 20%, 10%']) expect(said(text), text).toEqual([{ id: 'd1', value: { a: 70, b: 20, c: 10 }, by: 'user' }])
  for (const text of ['70/20/20', '70/30', 'mostly ads']) expect(said(text), text).toEqual([{ id: 'd1', value: text, by: 'typed' }])
})

test('a split of thousands reads a comma inside a number, and a tiny total still offers two answers', () => {
  const r = request({ kind: 'allocate', items: ABC.slice(0, 2), total: 8000, unit: '$' })
  expect(fromBox(r, { answers: { 'Q?': '$5,000 / $3,000' } })).toEqual([{ id: 'd1', value: { a: 5000, b: 3000 }, by: 'user' }])
  for (const total of [1, 2, 3]) expect(toAsk(request({ kind: 'allocate', items: ABC.slice(0, 2), total, unit: ' h' }))![0]!.options.length, String(total)).toBeGreaterThan(1)
})

test('a split with no step gets a round one that fits its total, so equal shares are equal and nobody starts on nothing', () => {
  const of = (total: number, n: number): Decision => made({ kind: 'allocate', total, unit: 'h', items: Array.from({ length: n }, (_, i) => `I${i}`) })
  for (const [total, n, share] of [[50, 2, 25], [70, 2, 35], [250, 2, 125], [750, 2, 375], [30, 2, 15], [7, 2, 3.5], [1, 2, 0.5], [0.5, 2, 0.25], [1234, 2, 617], [100, 4, 25]] as const) {
    expect(Object.values(rebalance(of(total, n))), `${total} by ${n}`).toEqual(Array(n).fill(share))
  }
  for (const total of [0.01, 0.5, 1, 1.5, 2, 2.5, 5, 10, 37, 50, 99.5, 101, 1234, 8000]) {
    for (let n = 2; n <= 12; n++) {
      const d = of(total, n)
      const even = rebalance(d)
      expect(isAnswered(d, even), `${total} by ${n}`).toBe(true)
      expect(Math.min(...Object.values(even)), `${total} by ${n}`).toBeGreaterThan(0)
    }
  }
  expect(rebalance(of(999, 2))).toEqual({ i1: 500, i2: 499 })
  // A step Claude gives stands, also where equal shares would fall between its steps.
  expect(rebalance(split({ items: ['A', 'B', 'C', 'D'], step: 10 }))).toEqual({ i1: 30, i2: 30, i3: 20, i4: 20 })
  expect(made({ kind: 'allocate', total: 3, step: 1, items: ['A', 'B'] }).step).toBe(1)
})

test('items named by numbers keep their own shares, whatever order the numbers come in', () => {
  const d = made({ kind: 'allocate', items: [{ id: '2026', label: 'Y26' }, { id: '2025', label: 'Y25' }] })
  expect(rebalance(d, { 2026: 80, 2025: 40 })).toEqual({ 2026: 65, 2025: 35 })
  const [q] = toAsk(request({ kind: 'allocate', items: [{ id: '2026', label: 'Y26' }, { id: '2025', label: 'Y25' }] }))!
  expect(q!.options[q!.descriptions.indexOf('Most to Y26')]).toBe('60% / 40%')
})

test("a split offered in the standard box is that split when picked, however its numbers are rounded; one that is not even is not called so", () => {
  const thirds = { a: 100 / 3, b: 100 / 3, c: 100 / 3 }
  const r = request({ kind: 'allocate', items: ABC, recommendation: { value: thirds } })
  expect(fromBox(r, { answers: { 'Q?': toAsk(r)![0]!.options[0]! } })).toEqual([{ id: 'd1', value: thirds, by: 'user' }])
  expect(toAsk(r)![0]!.descriptions[1]).toBe('As even as steps of 5 allow')
})
