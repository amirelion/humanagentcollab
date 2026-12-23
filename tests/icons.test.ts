import { expect, test } from 'claude-code/testing'

import { EMOJI, ICONS, ICON_NAMES, iconFor } from '../hooks/icons'
import { BUILT_IN } from '../hooks/looks'
import { normalize } from '../hooks/model'
import { DECIDE_SCHEMA } from '../hooks/schema'
import { head } from '../hooks/svg'

const PLAIN = { accent: '#1D9E75', isSelected: false, isFaded: false, isRisky: false, isUsual: false }
const anyEmoji = /\p{Extended_Pictographic}/u

test('an icon Claude names is drawn as lines on a tile, with no emoji and no letter', async () => {
  const { source } = head({ label: 'Delete it', icon: 'trash' }, PLAIN)

  expect(source).toContain(ICONS.trash!)
  expect(source).toMatch(/<rect x="13" y="[\d.]+" width="30" height="30" rx="8.5" fill="#1F1F1E"/)
  expect(source).not.toMatch(/<circle cx="28"/)
  expect(source).not.toMatch(/>D<\/text>/)
})

test('an emoji from an earlier decision is drawn as the icon that means the same', async () => {
  for (const [emoji, name] of [['🗂️', 'archive'], ['🗑️', 'trash'], ['📱', 'phone'], ['🎨', 'palette'], ['✏️', 'edit'], ['📰', 'news'], ['🏠', 'home'], ['🔁', 'repeat'], ['👍🏽', 'feedback'], ['#️⃣', 'hash']] as const) {
    expect(iconFor(emoji)).toBe(name)
    expect(head({ label: 'An option', icon: emoji }, PLAIN).source).not.toMatch(anyEmoji)
  }
})

test('every emoji on the list leads to an icon that exists, and to one only', async () => {
  const seen = new Set<string>()
  for (const [name, list] of Object.entries(EMOJI)) {
    expect(ICON_NAMES).toContain(name)
    for (const emoji of list.split(' ')) {
      expect(seen.has(emoji)).toBe(false)
      seen.add(emoji)
      expect(iconFor(emoji)).toBe(name)
    }
  }
})

test('an icon nobody knows falls back to the first letter of the label, never to an emoji', async () => {
  for (const icon of [undefined, '', '🦄', 'unicorn', 'constructor', '__proto__', '<script>']) {
    const { source } = head({ label: '🦄 substack', ...(icon === undefined ? {} : { icon }) }, PLAIN)

    expect(iconFor(icon)).toBeUndefined()
    expect(source).toMatch(/>S<\/text>/)
    expect(source).not.toContain('<script>')
  }
  expect(head({ label: 'Second', icon: '2' }, PLAIN).source).toMatch(/>2<\/text>/)
})

test('a name is found in any case, and by the words people use for the same thing', async () => {
  expect(iconFor(' Trash ')).toBe('trash')
  expect(iconFor('trash-2')).toBe('trash')
  expect(iconFor('smartphone')).toBe('phone')
  expect(iconFor('message-circle')).toBe('chat')
  expect(iconFor('delete')).toBe('trash')
})

test('the icon stands out from its tile, and the tile from its card, in every built-in look', async () => {
  const lum = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number]

    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const ratio = (a: string, b: string): number => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)
  const looks = [...Object.values(BUILT_IN), { ...BUILT_IN.colorful, palette: ['#2C2C2A', '#534AB7', '#FFFFFF'] }]
  for (const look of looks) {
    for (const accent of look.palette) {
      const { source } = head({ label: 'Send', icon: 'send' }, { ...PLAIN, accent }, look)
      const tile = /<rect x="13"[^>]*fill="(#\w{6})"/.exec(source)![1]!
      const line = /<g transform[^>]*stroke="(#\w{6})"/.exec(source)![1]!
      const card = 'card' in look ? look.card : accent

      expect(ratio(tile, line)).toBeGreaterThan(3)
      expect(ratio(tile, card)).toBeGreaterThan(1.9)
    }
  }
})

test('Claude is given the list of icon names and is no longer asked for an emoji', async () => {
  const schema = JSON.stringify(DECIDE_SCHEMA)
  for (const name of ICON_NAMES) expect(schema).toContain(name)
  expect(schema).not.toMatch(/emoji/i)
})

test('a long icon name is kept whole', async () => {
  const got = normalize({ title: 'T', decisions: [{ prompt: 'P', door: 'two-way', options: [{ label: 'A', icon: 'message-circle' }, { label: 'B' }] }] }, 0, 'r1')

  expect(JSON.stringify(got)).toContain('"message-circle"')
})

test('a label never runs under the check mark of a picked card, and the pick badge has room', async () => {
  const { source } = head({ label: 'The one you picked', icon: 'check' }, { ...PLAIN, isSelected: true, isPick: true })
  const lines = [...source.matchAll(/<text x="52"[^>]*>([^<]*)</g)].map(m => m[1]!)

  expect(lines).toEqual(['The one you', 'picked'])
  expect(source).toMatch(/<rect x="12" y="\d+" width="88" height="18"/)
})

test('the tile keeps clear of the badges and sits in the middle of a card without any', async () => {
  for (const label of ['Short', 'A label on two lines']) {
    const badged = head({ label, icon: 'send' }, { ...PLAIN, isPick: true }).source
    const top = Number(/<rect x="13" y="([\d.]+)"/.exec(badged)![1])
    const badge = Number(/<rect x="12" y="([\d.]+)"/.exec(badged)![1])
    expect(badge - (top + 30)).toBeGreaterThanOrEqual(6)

    const { source, height } = head({ label, icon: 'send' }, PLAIN)
    const alone = Number(/<rect x="13" y="([\d.]+)"/.exec(source)![1])
    expect(Math.abs(alone - (height - alone - 30))).toBeLessThanOrEqual(1)
  }
})

test('a filing cabinet is a database, and the check mark has the color of the icon', async () => {
  expect(iconFor('🗄️')).toBe('database')
  const { source } = head({ label: 'Send', icon: 'send' }, { ...PLAIN, isSelected: true }, BUILT_IN.light)
  expect(/<g transform[^>]*stroke="(#\w{6})"/.exec(source)![1]).toBe(/<path d="M185[^>]*stroke="(#\w{6})"/.exec(source)![1])
})
