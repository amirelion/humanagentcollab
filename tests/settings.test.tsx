import { expect, test } from 'claude-code/testing'

import { DECIDE, PANE, START, world } from './kit'

const OFFER = {
  tool: DECIDE,
  provider: { plugin: 'hac', tier: 'user' },
  for: 'list',
} as const

test('defaults are on, takeover on, standard, tone 3, patterns on', async ($, on) => {
  world(on)
  await $.session.start(START)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-settings' })

  for (const key of ['enabled-on', 'takeover-on', 'text-standard', 'tone-3', 'patterns-on']) {
    expect((await ui.find({ key }))?.text, key).toMatch(/^● /)
  }
  await ui.unmount()
})

test('/hac off stops offering the tool, /hac on restores it', async ($, on) => {
  world(on)
  await $.session.start(START)
  expect((await $.tool.offer(OFFER)).isOffered).toBe(true)

  const off = await $.command.run({ command: 'hac', args: 'off' } as never)
  expect(off.text).toMatch(/off/i)
  expect((await $.tool.offer(OFFER)).isOffered).toBe(false)

  await $.command.run({ command: 'hac', args: 'on' } as never)
  expect((await $.tool.offer(OFFER)).isOffered).toBe(true)
})

test('the text level pressed on the Settings tab is stored', async ($, on) => {
  const { stored } = world(on)
  await $.session.start(START)

  for (const surface of ['desktop', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'tab-settings' })
    await ui.press({ key: 'text-minimal' })
    expect((await ui.find({ key: 'text-minimal' }))?.text).toMatch(/^● /)
    expect(stored.settings).toMatchObject({ text: 'minimal' })
    await ui.press({ key: 'text-standard' })
    expect((await ui.find({ key: 'text-standard' }))?.text).toMatch(/^● /)
    expect(stored.settings).toMatchObject({ text: 'standard' })
    await ui.unmount()
  }
})

test('settings saved earlier are read at session start', async ($, on) => {
  world(on, { settings: { enabled: true, takeover: false, text: 'full', tone: 5, patterns: false } })
  await $.session.start(START)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-settings' })
  expect((await ui.find({ key: 'tone-5' }))?.text).toMatch(/^● /)
  expect((await ui.find({ key: 'takeover-off' }))?.text).toMatch(/^● /)
  await ui.unmount()
})
