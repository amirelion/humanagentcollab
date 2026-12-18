import { expect, test } from 'claude-code/testing'

import { DECIDE, START, ask, record, world } from './kit'

// Where nobody can see what HAC draws: a `-p` run, or an SDK host with no
// screen. The desktop app is an SDK host too, so only a screen tells them apart.
const HEADLESS = { ...START, surface: null, isInteractive: false } as const
const OFFER = { tool: DECIDE, provider: { plugin: 'hac', tier: 'user' }, for: 'list' } as const
const COMPOSE = { model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] } as never

test('in a run nobody can see, decide says so at once, records nothing, and HAC steps aside', async ($, on) => {
  const w = world(on)
  w.setSurfaces([])
  w.setPlacing(false)
  await $.session.start(HEADLESS)
  const { call } = await ask($, w)
  const got = await call

  expect(got.result).toMatch(/^Not shown\n/)
  expect(got.result).toMatch(/plain text/)
  expect(record(w)).toEqual([])
  expect(w.opens).toEqual([])
  expect((await $.tool.offer(OFFER)).isOffered).toBe(false)
  expect((await $.prompt.compose(COMPOSE)).sections.some(s => s.id === 'hac:decisions')).toBe(false)
})

test('a screen that shows the session later brings HAC back', async ($, on) => {
  const w = world(on)
  w.setSurfaces([])
  w.setPlacing(false)
  await $.session.start(HEADLESS)
  await (await ask($, w)).call
  expect((await $.tool.offer(OFFER)).isOffered).toBe(false)

  await $.session.attach({ surface: 'desktop', clientId: 'desktop:default' })

  expect((await $.tool.offer(OFFER)).isOffered).toBe(true)
  expect((await $.prompt.compose(COMPOSE)).sections.some(s => s.id === 'hac:decisions')).toBe(true)
})

test('a headless session that a screen shows, as in the desktop app, still asks there', async ($, on) => {
  const w = world(on)
  await $.session.start(HEADLESS)
  await ask($, w)

  expect(w.opens.map(o => o.id)).toEqual(['hac-q-tu1'])
  expect((await $.tool.offer(OFFER)).isOffered).toBe(true)
})

test('a screen away for a moment, after it showed the session, is still waited for', async ($, on) => {
  const w = world(on)
  await $.session.start(HEADLESS)
  w.setSurfaces([])
  w.setPlacing(false)
  const { call } = await ask($, w)
  await w.clock.advance(1000)
  w.setPlacing(true)
  await w.clock.advance(1000)

  expect(w.opens.map(o => o.id)).toEqual(['hac-q-tu1'])
  w.closePane('hac-q-tu1', 'unload')
  expect((await call).result).toMatch(/^Closed\n/)
})
