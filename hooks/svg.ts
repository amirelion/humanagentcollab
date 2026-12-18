import type { Level, Look, Option } from '../types'
import { ICONS, iconFor } from './icons'
import { BUILT_IN } from './looks'
import { meterColor } from './model'
import { shade } from './shade'

// Pictures for the remote surfaces. A surface draws an Svg as an image that
// cannot read the app's theme, so every text here sits on a color of its own
// (never on the page), and anything that must follow the theme is a Text
// element outside the picture.

export const CARD_W = 208
export const PICK = '#534AB7'
export const RISK = '#E24B4A'
export const USUAL = '#BA7517'
export const GRAY = '#888780'
const INK = '#1F1F1E'
const FONT = 'system-ui, -apple-system, Segoe UI, sans-serif'

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]
  const lin = (c: number): number => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

// Dark ink on a light or middling color, white on a dark one.
export function inkOn(hex: string): string {
  return luminance(hex) > 0.2 ? INK : '#FFFFFF'
}

// A badge's small bold label stays white until its color is clearly light.
const badgeInk = (hex: string): string => (luminance(hex) > 0.45 ? INK : '#FFFFFF')

/**
 * A color with most of its hue taken out and its lightness kept: contrast
 * depends on lightness alone, so a card that steps back reads as well as before.
 */
export function muted(hex: string, keep = 0.3): string {
  const lin = (c: number): number => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const back = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
  const rgb = [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number]
  const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]

  return `#${rgb.map(c => Math.round(Math.min(1, Math.max(0, back(y + keep * (c - y)))) * 255).toString(16).padStart(2, '0')).join('')}`
}

/** Breaks text into at most `lines` lines of about `chars` characters, the last one cut with an ellipsis. */
// The first `n` characters: an emoji is one, never cut in half.
const firstChars = (text: string, n: number): string => Array.from(text).slice(0, n).join('')

export function wrap(text: string, chars: number, lines: number): string[] {
  const out: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(w => w !== '')) {
    const next = line === '' ? word : `${line} ${word}`
    if (next.length <= chars) {
      line = next
      continue
    }
    if (line !== '') out.push(line)
    line = Array.from(word).length > chars ? `${firstChars(word, chars - 1)}…` : word
  }
  if (line !== '') out.push(line)
  if (out.length <= lines) return out
  const kept = out.slice(0, lines)
  kept[lines - 1] = `${firstChars(kept[lines - 1]!, chars - 1).trimEnd()}…`

  return kept
}

const svg = (w: number, h: number, body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${FONT}">${body}</svg>`

const pill = (x: number, y: number, w: number, fill: string, label: string): string =>
  `<rect x="${x}" y="${y}" width="${w}" height="18" rx="9" fill="${fill}"/>` +
  `<text x="${x + w / 2}" y="${y + 12.5}" font-size="10.5" font-weight="600" text-anchor="middle" fill="${badgeInk(fill)}">${esc(label)}</text>`

export type HeadLook = {
  accent: string
  isSelected: boolean
  /** Another option of this decision is selected: this one steps back. */
  isFaded: boolean
  /** Claude's confidence, when this option is its pick. */
  pick?: number
  isRisky: boolean
  /** This is the way the person usually goes. */
  isUsual: boolean
}

// The icon on its tile, or a letter where there is no icon by that name: the one
// or two characters given as the icon, else the label's first letter or digit.
function symbol(o: Pick<Option, 'label' | 'icon'>, middle: number, color: string): string {
  const name = iconFor(o.icon)
  if (name !== undefined) {
    return `<g transform="translate(19 ${middle - 9}) scale(0.75)" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</g>`
  }
  const given = (o.icon ?? '').trim()
  const letters = /^[\p{L}\p{N}]{1,2}$/u.test(given) ? given : (/[\p{L}\p{N}]/u.exec(o.label)?.[0] ?? '')

  return `<text x="28" y="${middle + 5}" font-size="15" font-weight="700" text-anchor="middle" fill="${color}">${esc(letters.toUpperCase())}</text>`
}

/**
 * The colored top of an option card: its icon on a small tile, its label, and
 * a row of badges (Claude's pick, risky, your usual way), with a check when
 * it is the one selected.
 */
export function head(
  o: Pick<Option, 'label' | 'icon'>,
  look: HeadLook,
  colors: Look = BUILT_IN.colorful,
): { source: string; height: number } {
  // A card that steps back (another option is chosen) loses most of its color
  // but none of its lightness, so its label stays as readable; its badges keep theirs.
  const accent = look.isFaded ? muted(look.accent) : look.accent
  // A look with a card color draws every card on it, the option's own color
  // kept for its icon and its mark; without one the card is that color.
  const fill = colors.card ?? accent
  const isFilled = colors.card === undefined
  const ink = colors.ink ?? inkOn(fill)
  // Short enough to end before the check mark of the picked card.
  const lines = wrap(o.label, 17, 2)
  const badges: string[] = []
  let x = 12
  const middle = 16 + (lines.length * 17) / 2
  const y = Math.ceil(middle + 21.5)
  if (look.pick !== undefined) {
    badges.push(pill(x, y, 112, colors.pick, `Claude's pick ${look.pick}%`))
    x += 118
  }
  if (look.isRisky) {
    badges.push(pill(x, y, 46, colors.risk, '! Risky'))
    x += 52
  }
  if (look.isUsual && x + 44 <= CARD_W - 8) badges.push(pill(x, y, 44, colors.usual, 'Usual'))
  const height = badges.length > 0 ? y + 28 : middle * 2

  // The tile is dark on a card filled with a bright color, white on one filled
  // with a dark color, and the option's own color on any other card.
  const tile = !isFilled ? accent : inkOn(fill) === INK ? INK : '#FFFFFF'
  const line = !isFilled ? (luminance(tile) > 0.3 ? INK : '#FFFFFF') : tile === INK ? '#FFFFFF' : fill
  const disc = isFilled ? '#FFFFFF' : accent
  const mark = isFilled ? accent : line
  const ring = look.isSelected
    ? { color: isFilled ? '#FFFFFF' : accent, width: isFilled ? 2 : 2.5 }
    : colors.border !== undefined
      ? { color: colors.border, width: 1 }
      : undefined

  const body =
    `<rect width="${CARD_W}" height="${height}" rx="12" fill="${fill}"/>` +
    (ring !== undefined
      ? `<rect x="1.5" y="1.5" width="${CARD_W - 3}" height="${height - 3}" rx="10.5" fill="none" stroke="${ring.color}" stroke-width="${ring.width}"/>`
      : '') +
    `<rect x="13" y="${middle - 15}" width="30" height="30" rx="8.5" fill="${tile}"${tile === INK ? ' fill-opacity="0.86"' : ''}/>` +
    symbol(o, middle, line) +
    lines
      .map(
        (line, i) =>
          `<text x="52" y="${29 + i * 17}" font-size="14" font-weight="600" fill="${ink}">${esc(line)}</text>`,
      )
      .join('') +
    (look.isSelected
      ? `<circle cx="${CARD_W - 18}" cy="18" r="10" fill="${disc}"/><path d="M${CARD_W - 23} 18l3.5 3.5 6-7" fill="none" stroke="${mark}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`
      : '') +
    badges.join('')

  return { source: svg(CARD_W, height, body), height }
}

const METERS = [
  ['effort', 'Effort'],
  ['cost', 'Cost'],
  ['risk', 'Risk'],
] as const

/** Trade-off meters, two to a row: five segments each, colored by level (green low, amber middle, red high). */
export function meters(m: NonNullable<Option['meters']>): { source: string; height: number; alt: string } {
  const rows = METERS.filter(([key]) => m[key] !== undefined)
  const body = rows
    .map(([key, label], i) => {
      const value = m[key] as Level
      const x = (i % 2) * 108
      const y = Math.floor(i / 2) * 16
      const segments = [1, 2, 3, 4, 5]
        .map(
          n =>
            `<rect x="${x + 34 + (n - 1) * 13}" y="${y + 4}" width="11" height="7" rx="3.5" fill="${n <= value ? meterColor(value) : GRAY}" opacity="${n <= value ? 1 : 0.28}"/>`,
        )
        .join('')

      return `<text x="${x}" y="${y + 11}" font-size="10.5" font-weight="500" fill="${GRAY}">${label}</text>${segments}`
    })
    .join('')

  return {
    source: svg(CARD_W, Math.max(1, Math.ceil(rows.length / 2) * 16), body),
    height: Math.ceil(rows.length / 2) * 16,
    alt: rows.map(([key, label]) => `${label} ${m[key]} of 5`).join(', '),
  }
}

/** A yes/no switch: the knob to the right and the track in `color` when on. */
export function toggle(isOn: boolean, color: string): string {
  return svg(
    44,
    24,
    `<rect x="1" y="2" width="42" height="20" rx="10" fill="${isOn ? color : GRAY}" opacity="${isOn ? 1 : 0.45}"/>` +
      `<circle cx="${isOn ? 32 : 12}" cy="12" r="7.5" fill="#FFFFFF"/>` +
      (isOn ? `<path d="M28.5 12l2.5 2.5 4.5-5" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` : ''),
  )
}

export const STOP_H = 26

/**
 * One stop of a scale, `width` wide: its piece of the bar, filled up to the
 * value, and the knob on the stop the value is at.
 */
export function stop(index: number, count: number, at: number, width: number): string {
  const color = shade(count > 1 ? index / (count - 1) : 0)
  const isFilled = index <= at
  const x = index === 0 ? 3 : 0
  const w = width - (index === 0 ? 3 : 0) - (index === count - 1 ? 3 : 0)

  return svg(
    width,
    STOP_H,
    `<rect x="${x}" y="10" width="${w}" height="6" rx="${index === 0 || index === count - 1 ? 3 : 0}" fill="${isFilled ? color : GRAY}" opacity="${isFilled ? 1 : 0.3}"/>` +
      (isFilled ? '' : `<rect x="${width / 2 - 0.75}" y="9" width="1.5" height="8" fill="${GRAY}" opacity="0.45"/>`) +
      (index === at
        ? `<circle cx="${width / 2}" cy="13" r="${Math.min(8.5, width / 2 - 2)}" fill="${color}" stroke="#FFFFFF" stroke-width="2"/>`
        : ''),
  )
}

/** A half-circle gauge: the arc filled to the value, the value in a disc at its middle. */
export function gauge(fraction: number, label: string): { source: string; height: number } {
  const t = Math.min(1, Math.max(0, fraction))
  const color = shade(t)
  const [cx, cy, r] = [CARD_W / 2, 100, 80]
  const end = { x: cx - r * Math.cos(Math.PI * t), y: cy - r * Math.sin(Math.PI * t) }
  const arc = (to: { x: number; y: number }): string => `M${cx - r} ${cy} A${r} ${r} 0 0 1 ${to.x.toFixed(2)} ${to.y.toFixed(2)}`
  const size = label.length > 5 ? 15 : label.length > 3 ? 19 : 24

  return {
    source: svg(
      CARD_W,
      116,
      `<path d="${arc({ x: cx + r, y: cy })}" fill="none" stroke="${GRAY}" stroke-opacity="0.3" stroke-width="14" stroke-linecap="round"/>` +
        (t > 0 ? `<path d="${arc(end)}" fill="none" stroke="${color}" stroke-width="14" stroke-linecap="round"/>` : '') +
        `<circle cx="${end.x.toFixed(2)}" cy="${end.y.toFixed(2)}" r="10" fill="${color}" stroke="#FFFFFF" stroke-width="2.5"/>` +
        `<circle cx="${cx}" cy="${cy - 22}" r="34" fill="${color}"/>` +
        `<text x="${cx}" y="${cy - 22 + size / 3}" font-size="${size}" font-weight="700" text-anchor="middle" fill="${inkOn(color)}">${esc(label)}</text>`,
    ),
    height: 116,
  }
}

export const CELL = 42

// One cell of the 2x2 map's 5 by 5 grid, `y` counted up from the bottom:
// tinted by its quadrant, the middle row and column left as the dividing lines.
function cellBody(x: number, y: number, isOn: boolean, colors: Look): string {
  const isMiddle = x === 2 || y === 2
  const quadrant = (x > 2 ? 1 : 0) + (y > 2 ? 2 : 0)
  const fill = isMiddle ? GRAY : colors.palette[quadrant % colors.palette.length]!

  return (
    `<rect x="1" y="1" width="${CELL - 2}" height="${CELL - 2}" rx="6" fill="${fill}" opacity="${isMiddle ? 0.16 : 0.34}"/>` +
    (isOn ? `<circle cx="${CELL / 2}" cy="${CELL / 2}" r="11" fill="${colors.pick}" stroke="#FFFFFF" stroke-width="2.5"/>` : '')
  )
}

export function mapCell(x: number, y: number, isOn: boolean, colors: Look): string {
  return svg(CELL, CELL, cellBody(x, y, isOn, colors))
}

/** The whole map as one picture, for a surface whose buttons hold no picture. */
export function mapPicture(at: { x: number; y: number }, colors: Look): string {
  let body = ''
  for (let y = 4; y >= 0; y--) {
    for (let x = 0; x < 5; x++) {
      body += `<g transform="translate(${x * CELL} ${(4 - y) * CELL})">${cellBody(x, y, at.x === x && at.y === y, colors)}</g>`
    }
  }

  return svg(CELL * 5, CELL * 5, body)
}
