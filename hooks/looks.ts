import type { Look, Settings } from '../types'

// A look is the colors HAC draws its cards, badges and accents in.
// The page behind them is the app's own and follows the app's light or dark.

const STANDARD = ['#1D9E75', '#7F77DD', '#D85A30', '#378ADD', '#D4537E', '#BA7517']

export const BUILT_IN = {
  light: { card: '#FFFFFF', ink: '#1F1F1E', border: '#D3D1C7', palette: STANDARD, pick: '#534AB7', risk: '#E24B4A', usual: '#BA7517' },
  dark: {
    card: '#2C2C2A',
    ink: '#F1EFE8',
    border: '#5F5E5A',
    palette: ['#5DCAA5', '#AFA9EC', '#F0997B', '#85B7EB', '#ED93B1', '#EF9F27'],
    pick: '#7F77DD',
    risk: '#E24B4A',
    usual: '#EF9F27',
  },
  // Each card filled with its option's own color.
  colorful: { palette: STANDARD, pick: '#534AB7', risk: '#E24B4A', usual: '#BA7517' },
} as const satisfies Record<string, Look>

export type BuiltIn = keyof typeof BUILT_IN
export const LOOK_NAMES: readonly BuiltIn[] = ['light', 'dark', 'colorful']
export const LOOK_LABELS: Record<BuiltIn, string> = { light: 'Light', dark: 'Dark', colorful: 'Colorful' }
export const DEFAULT_LOOK: BuiltIn = 'colorful'
export const MAX_THEMES = 12
const MAX_COLORS = 8

export const isBuiltIn = (name: string): name is BuiltIn => LOOK_NAMES.some(n => n === name)

/** A color as `#RRGGBB`, from `#rrggbb`, `rrggbb` or `#rgb`; undefined for anything else. */
export function toHex(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const text = raw.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{6}$/.test(text)) return `#${text.toUpperCase()}`
  if (/^[0-9a-fA-F]{3}$/.test(text)) return `#${[...text].map(c => c + c).join('').toUpperCase()}`

  return undefined
}

/** A look as stored or as Claude sent it, if every color in it can be drawn; undefined otherwise. */
export function cleanLook(raw: unknown): Look | undefined {
  if (raw === null || typeof raw !== 'object') return undefined
  const got = raw as Record<string, unknown>
  const palette = Array.isArray(got.palette) ? got.palette.map(toHex) : []
  const [pick, risk, usual] = [toHex(got.pick), toHex(got.risk), toHex(got.usual)]
  if (palette.length < 1 || palette.length > MAX_COLORS || palette.some(c => c === undefined)) return undefined
  if (pick === undefined || risk === undefined || usual === undefined) return undefined
  const look: Look = { palette: palette as string[], pick, risk, usual }
  for (const key of ['card', 'ink', 'border'] as const) {
    if (got[key] === undefined || got[key] === null) continue
    const color = toHex(got[key])
    if (color === undefined) return undefined
    look[key] = color
  }

  return look
}

/** A name for a look of the person's own: 1 to 24 letters, digits, spaces, `-` or `_`, and not a built-in one's. */
export function cleanName(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const name = raw.trim().replace(/\s+/g, ' ')
  if (!/^[\p{L}\p{N} _-]{1,24}$/u.test(name) || isBuiltIn(name.toLowerCase())) return undefined

  return name
}

/** The saved themes that can be drawn, by name. */
export function cleanThemes(raw: unknown): Record<string, Look> {
  const out: Record<string, Look> = {}
  if (raw === null || typeof raw !== 'object') return out
  for (const [name, value] of Object.entries(raw as Record<string, unknown>).slice(0, MAX_THEMES)) {
    const look = cleanLook(value)
    if (look !== undefined && cleanName(name) === name) out[name] = look
  }

  return out
}

/** The look everything is drawn in: the chosen one, or Colorful when it is gone. */
/** A look of the person's by name: only one they made, never a name every object has (`constructor`). */
export const themeOf = (themes: Record<string, Look>, name: string): Look | undefined =>
  Object.hasOwn(themes, name) ? themes[name] : undefined

export function lookFor(settings: Pick<Settings, 'look' | 'themes'>): Look {
  return isBuiltIn(settings.look) ? BUILT_IN[settings.look] : (themeOf(settings.themes, settings.look) ?? BUILT_IN[DEFAULT_LOOK])
}

// The parts of a look a person can set, one color each.
export const FIXED_SLOTS = [
  { id: 'card', label: 'Card' },
  { id: 'ink', label: 'Text' },
  { id: 'border', label: 'Outline' },
  { id: 'pick', label: "Claude's pick" },
  { id: 'risk', label: 'Risky' },
  { id: 'usual', label: 'Your usual' },
] as const

export function slotsOf(look: Look): { id: string; label: string }[] {
  const colors = Math.min(MAX_COLORS, Math.max(6, look.palette.length))

  return [...FIXED_SLOTS, ...Array.from({ length: colors }, (_, i) => ({ id: `c${i + 1}`, label: `Option ${i + 1}` }))]
}

const colorIndex = (slot: string): number => (/^c[1-8]$/.test(slot) ? Number(slot.slice(1)) - 1 : -1)

/** The color in a slot; undefined where the look leaves it to be worked out. */
export function slotValue(look: Look, slot: string): string | undefined {
  const at = colorIndex(slot)
  if (at >= 0) return look.palette[at % look.palette.length]

  return slot === 'card' || slot === 'ink' || slot === 'border' || slot === 'pick' || slot === 'risk' || slot === 'usual'
    ? look[slot]
    : undefined
}

/** The look with one slot set; `undefined` clears a slot that may be left out (card, text, outline). */
export function withSlot(look: Look, slot: string, color: string | undefined): Look {
  const at = colorIndex(slot)
  if (at >= 0) {
    if (color === undefined) return look
    const palette = Array.from({ length: Math.max(look.palette.length, at + 1) }, (_, i) => look.palette[i % look.palette.length]!)
    palette[at] = color

    return { ...look, palette }
  }
  if (slot === 'card' || slot === 'ink' || slot === 'border') {
    const { [slot]: _, ...rest } = look

    return color === undefined ? rest : { ...rest, [slot]: color }
  }
  if ((slot === 'pick' || slot === 'risk' || slot === 'usual') && color !== undefined) return { ...look, [slot]: color }

  return look
}

/** Colors to pick from with a press. */
export const SWATCHES = [
  '#1D9E75', '#5DCAA5', '#378ADD', '#85B7EB', '#534AB7', '#7F77DD', '#D4537E', '#ED93B1',
  '#E24B4A', '#D85A30', '#BA7517', '#EF9F27', '#639922', '#FFFFFF', '#D3D1C7', '#888780',
  '#2C2C2A', '#1F1F1E',
]
