import { expect, test } from 'claude-code/testing'

import { PANE, START, ask, askBox, questionPane, row, world } from './kit'

const Q = 'hac-q-tu1'
const end = async (w: ReturnType<typeof world>, call: Promise<unknown>): Promise<void> => {
  w.closePane(Q, 'unload')
  await call
}

test('by default a question is drawn in its panel, and its row in the chat only points there', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)

  const chat = await $.ui.mount(row('tu1', 'desktop'))
  expect(await chat.find({ text: /in the HAC panel/ })).toBeDefined()
  expect(await chat.find({ type: 'Button', key: 'choose' })).toBeUndefined()
  await chat.unmount()

  const panel = await $.ui.mount(questionPane('tu1'))
  expect(await panel.find({ type: 'Button', key: 'choose' })).toBeDefined()
  await panel.unmount()
  expect(w.opens).toEqual([{ id: Q }])
  await end(w, call)
})

test('placed in the chat, the cards are under the message and the pane opens as a widget', async ($, on) => {
  const w = world(on, { settings: { place: 'chat' } })
  await $.session.start(START)
  const { call } = await ask($, w)

  const chat = await $.ui.mount(row('tu1', 'desktop'))
  expect(await chat.find({ type: 'Button', key: 'choose' })).toBeDefined()
  expect(await chat.find({ text: /in the HAC panel/ })).toBeUndefined()
  await chat.unmount()
  expect(w.opens).toEqual([{ id: Q, placement: 'widget' }])
  await end(w, call)
})

test('placed in both, the cards are under the message and in a full pane', async ($, on) => {
  const w = world(on, { settings: { place: 'both' } })
  await $.session.start(START)
  const { call } = await ask($, w)

  const chat = await $.ui.mount(row('tu1', 'desktop'))
  expect(await chat.find({ type: 'Button', key: 'choose' })).toBeDefined()
  await chat.unmount()
  expect(w.opens).toEqual([{ id: Q }])
  await end(w, call)
})

test('Settings has a row for where questions appear; a stored value that is not one of the three reads as panel', async ($, on) => {
  const w = world(on, { settings: { place: 'ceiling' } })
  await $.session.start(START)
  await $.command.run({ command: 'hac', args: 'settings' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect((await ui.find({ key: 'place-panel' }))?.text).toMatch(/^● /)
  await ui.press({ key: 'place-chat' })
  expect((await ui.find({ key: 'place-chat' }))?.text).toMatch(/^● /)
  expect((w.stored.settings as { place: string }).place).toBe('chat')
  await ui.unmount()
})

// The phone app does not ask a mod to draw for a session that runs on a computer (seen live): these hold
// for a surface of the mobile kind, should one ever attach, and say nothing about the phone app today.
test('for a surface of the mobile kind, which has no panel, the question is a card under its row whatever the placement, and is answered there', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await ask($, w)
  const chat = await $.ui.mount(row('tu1', 'mobile'))

  expect(await chat.find({ text: /in the HAC panel/ })).toBeUndefined()
  expect((await chat.findAll({ type: 'Box' })).some(b => b.props.borderStyle !== undefined)).toBe(true)
  await chat.press({ key: 'd1/o2' })
  await chat.press({ key: 'choose' })
  expect(((await call) as { result: string }).result).toContain('Chose "Own site"')
  await chat.unmount()
})

test('for a surface of the mobile kind, a built-in question taken over is a card under its row too', async ($, on) => {
  const w = world(on)
  await $.session.start(START)
  const { call } = await askBox($, w, undefined, 'tu9')
  const chat = await $.ui.mount(row('tu9', 'mobile', undefined, 'AskUserQuestion'))

  expect(await chat.find({ type: 'Button', key: 'choose' })).toBeDefined()
  expect((await chat.findAll({ type: 'Box' })).some(b => b.props.borderStyle !== undefined)).toBe(true)
  await chat.unmount()
  w.closePane('hac-q-tu9', 'unload')
  await call
})
