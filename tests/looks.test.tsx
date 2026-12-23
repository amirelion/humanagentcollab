import { expect, test } from 'claude-code/testing'

import { BUILT_IN, cleanLook, lookFor } from '../hooks/looks'
import { cleanSettings } from '../hooks/store'
import { head } from '../hooks/svg'
import { LOOK, PANE, START, ask, questionPane, world } from './kit'

const PANEL = { ...PANE, surface: 'desktop' } as const
const STATE = { accent: '#1D9E75', isSelected: false, isFaded: false, isRisky: true, isUsual: false, isPick: true }
const OCEAN = { card: '#0B2A3A', ink: '#E6F4F1', border: '#14506B', palette: ['#2EC4B6', '#FF9F1C'], pick: '#3A86FF', risk: '#FF006E', usual: '#FFBE0B' }

type Stored = { look: string; themes: Record<string, { pick: string; card?: string; palette: string[] }> }
const settingsOf = (w: { stored: Record<string, unknown> }): Stored => w.stored.settings as Stored
// A picture carries no key: it is found by what its alt text starts with.
const picture = async (ui: { findAll: (q: { type: string }) => Promise<{ props: Record<string, unknown> }[]> }, alt: string): Promise<string> =>
  String((await ui.findAll({ type: 'Svg' })).find(f => String(f.props.alt).startsWith(alt))?.props.source)

test('each built-in look draws the card head in its own colors', () => {
  const colorful = head({ label: 'Substack', icon: '📰' }, STATE, BUILT_IN.colorful).source
  const light = head({ label: 'Substack', icon: '📰' }, STATE, BUILT_IN.light).source
  const dark = head({ label: 'Substack', icon: '📰' }, STATE, BUILT_IN.dark).source

  expect(colorful).toContain('rx="12" fill="#1D9E75"')
  expect(light).toContain('rx="12" fill="#FFFFFF"')
  expect(light).toContain('fill="#1F1F1E">Substack')
  expect(dark).toContain(`rx="12" fill="${BUILT_IN.dark.card}"`)
  expect(dark).toContain(`fill="${BUILT_IN.dark.ink}">Substack`)
  // The badges take the look's own pick and risk colors.
  expect(head({ label: 'A' }, STATE, { ...BUILT_IN.light, pick: '#112233', risk: '#445566' }).source).toMatch(/fill="#112233".*fill="#445566"/)
})

test('the default look is colorful; an unknown or broken saved theme falls back to it', () => {
  expect(cleanSettings(undefined).look).toBe('colorful')
  expect(lookFor(cleanSettings({ look: 'Gone' }))).toEqual(BUILT_IN.colorful)
  expect(lookFor(cleanSettings({ look: 'dark' }))).toEqual(BUILT_IN.dark)

  const kept = cleanSettings({ look: 'Bad', themes: { Bad: { palette: ['red'], pick: 7 }, Ocean: OCEAN, light: OCEAN } })
  expect(Object.keys(kept.themes)).toEqual(['Ocean'])
  expect(kept.look).toBe('colorful')
  expect(lookFor({ ...kept, look: 'Ocean' })).toEqual(OCEAN)
  expect(cleanLook({ ...OCEAN, card: 'blue' })).toBeUndefined()
  expect(cleanLook({ ...OCEAN, palette: [] })).toBeUndefined()
})

test('picking Dark in Settings redraws a waiting question in the dark look, and stays after a session start', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  const ui = await $.ui.mount(PANEL)
  await ui.press({ key: 'tab-looks' })
  expect((await ui.find({ key: 'look-colorful' }))?.text).toMatch(/^● /)
  await ui.press({ key: 'look-dark' })
  expect(settingsOf(w).look).toBe('dark')
  expect(await picture(ui, 'A sample card')).toContain(`fill="${BUILT_IN.dark.card}"`)

  const q = await $.ui.mount(questionPane('tu1'))
  expect(await picture(q, 'Substack')).toContain(`rx="12" fill="${BUILT_IN.dark.card}"`)
  await q.press({ key: 'd1/o1' })
  await q.press({ key: 'choose' })
  await call
  await q.unmount()
  await ui.unmount()

  await $.session.start(START)
  const again = await $.ui.mount(PANEL)
  expect((await again.find({ key: 'look-dark' }))?.text).toMatch(/^● /)
  await again.unmount()
})

test('a look Claude saves is listed, becomes the look, and survives a session start', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const got = (await $.tool.run({ tool: LOOK, name: 'Ocean', card: OCEAN.card, text: OCEAN.ink, border: OCEAN.border, colors: OCEAN.palette, pick: OCEAN.pick, risk: OCEAN.risk, usual: OCEAN.usual } as never)) as unknown as { result: string }

  expect(got.result).toMatch(/Saved the look "Ocean" and switched to it/)
  expect(settingsOf(w)).toMatchObject({ look: 'Ocean', themes: { Ocean: OCEAN } })

  await $.session.start(START)
  const ui = await $.ui.mount(PANEL)
  await ui.press({ key: 'tab-looks' })
  expect((await ui.find({ key: 'look-Ocean' }))?.text).toMatch(/^● /)
  await ui.press({ key: 'look-light' })
  expect(settingsOf(w).look).toBe('light')
  expect(settingsOf(w).themes.Ocean).toBeDefined()
  await ui.press({ key: 'look-Ocean' })
  expect(settingsOf(w).look).toBe('Ocean')
  await ui.unmount()
})

test('the look tool starts from a built-in look, keeps the look when asked, and refuses what it cannot draw', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const run = async (input: object) => (await $.tool.run({ tool: LOOK, ...input } as never)) as unknown as { result?: string; deny?: string }

  const soft = await run({ name: 'Soft night', base: 'dark', pick: '#AA88FF', use: false })
  expect(soft.result).toMatch(/Saved the look "Soft night"\./)
  expect(settingsOf(w).look).toBe('colorful')
  expect(settingsOf(w).themes['Soft night']).toMatchObject({ card: BUILT_IN.dark.card, pick: '#AA88FF' })

  expect((await run({ name: 'Dark', pick: '#AA88FF' })).deny).toMatch(/name/i)
  expect((await run({ name: 'Loud', pick: 'purple' })).deny).toMatch(/#RRGGBB/)
  expect((await run({ name: '   ' })).deny).toMatch(/name/i)
  expect(Object.keys(settingsOf(w).themes)).toEqual(['Soft night'])
})

test('a new look starts as a copy, and is fine-tuned by swatch or hex', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const ui = await $.ui.mount(PANEL)
  await ui.press({ key: 'tab-looks' })
  expect(await ui.find({ key: 'slot-pick' })).toBeUndefined()
  await ui.press({ key: 'look-light' })
  await ui.press({ key: 'theme-new' })

  expect(settingsOf(w).look).toBe('My look 1')
  expect(settingsOf(w).themes['My look 1']).toMatchObject({ card: '#FFFFFF', pick: BUILT_IN.light.pick })

  await ui.press({ key: 'slot-pick' })
  await ui.press({ key: 'swatch-#D4537E' })
  expect(settingsOf(w).themes['My look 1']?.pick).toBe('#D4537E')

  await ui.press({ key: 'slot-c1' })
  await ui.input({ key: 'hex', text: '112233' })
  expect(settingsOf(w).themes['My look 1']?.palette[0]).toBe('#112233')
  await ui.input({ key: 'hex', text: 'blue-ish' })
  expect(settingsOf(w).themes['My look 1']?.palette[0]).toBe('#112233')
  expect(w.toasts.at(-1)).toMatch(/#RRGGBB/)

  await ui.press({ key: 'slot-card' })
  await ui.press({ key: 'card-accent' })
  expect(settingsOf(w).themes['My look 1']?.card).toBeUndefined()
  expect(await picture(ui, 'A sample card')).toContain('rx="12" fill="#112233"')
  await ui.unmount()
})

test('a look of your own can be renamed, and deleted after a second press; the built-in ones cannot', async ($, on) => {
  const w = world(on, { settings: { look: 'Ocean', themes: { Ocean: OCEAN } } })
  await $.session.start(START)
  const ui = await $.ui.mount(PANEL)
  await ui.press({ key: 'tab-looks' })

  await ui.input({ key: 'theme-name', text: 'Deep sea' })
  expect(settingsOf(w)).toMatchObject({ look: 'Deep sea', themes: { 'Deep sea': OCEAN } })
  expect(settingsOf(w).themes.Ocean).toBeUndefined()
  await ui.input({ key: 'theme-name', text: 'Light' })
  expect(settingsOf(w).look).toBe('Deep sea')

  await ui.press({ key: 'theme-delete' })
  expect(settingsOf(w).themes['Deep sea']).toBeDefined()
  await ui.press({ key: 'theme-delete-no' })
  await ui.press({ key: 'theme-delete' })
  await ui.press({ key: 'theme-delete-yes' })
  expect(settingsOf(w)).toMatchObject({ look: 'colorful', themes: {} })
  expect(await ui.find({ key: 'theme-delete' })).toBeUndefined()
  expect(await ui.find({ key: 'theme-name' })).toBeUndefined()
  await ui.unmount()
})

test('looks have a tab of their own, so Settings stays short enough to show whole', async ($, on) => {
  world(on)
  await $.session.start(START)
  const ui = await $.ui.mount(PANEL)
  await ui.press({ key: 'tab-settings' })
  expect(await ui.find({ key: 'look-dark' })).toBeUndefined()
  expect(await ui.findAll({ type: 'Svg' })).toEqual([])

  await ui.press({ key: 'tab-looks' })
  expect(await ui.find({ key: 'look-dark' })).toBeDefined()
  expect(await ui.find({ key: 'tone-3' })).toBeUndefined()
  expect((await ui.find({ key: 'tab-looks' }))?.text).toBe('● Looks')
  await ui.unmount()
})

test('/hac looks opens the panel on the Looks tab', async ($, on) => {
  world(on)
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'looks' } as never)
  const ui = await $.ui.mount(PANEL)

  expect(await ui.find({ key: 'look-dark' })).toBeDefined()
  await ui.unmount()
})
