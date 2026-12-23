import * as fs from 'node:fs'
import * as path from 'node:path'
import { byText } from './guard'
import { ICON_NAMES } from './icons'

export type Json = string | number | boolean | null | Json[] | { [k: string]: Json }
export type Level = 1 | 2 | 3 | 4 | 5
export type Door = 'one-way' | 'two-way'
export type By = 'user' | 'agent' | 'parked' | 'typed' | 'dismissed'
export type Shape = 'options' | 'items' | 'range' | 'point' | 'order' | 'allocation'

export interface Option {
  id: string
  label: string
  icon?: string
  color?: string
  summary?: string
  detail?: string
  meters?: { effort?: Level; cost?: Level; risk?: Level }
  risky?: boolean
}

export interface SwitchItem {
  id: string
  label: string
  detail?: string
}

export interface Recommendation {
  value: Json
  confidence: number
  reason?: string
}

export interface Decision {
  id: string
  kind: string
  prompt: string
  detail?: string
  door: Door
  recommendation?: Recommendation
  default?: Json
  replaces?: string
  options?: Option[]
  multi?: boolean
  items?: SwitchItem[]
  min?: number
  max?: number
  step?: number
  total?: number
  unit?: string
  minLabel?: string
  maxLabel?: string
  xLabel?: string
  yLabel?: string
}

export interface Request {
  reqId: string
  title: string
  context?: string
  project: string
  decisions: Decision[]
  startedAt: number
  answeredAt?: number
  answers?: Answer[]
}

export interface Answer {
  id: string
  value: Json
  by: By
  /** The user accepted the value the control started on, without setting anything. */
  asShown?: true
  note?: string
  assumption?: string
}

export interface EntryHistory {
  at: number
  value: Json
  by: By
  asShown?: true
}

export interface EntryFeedback {
  vote: 'up' | 'down'
  reasons?: string[]
  at: number
}

export interface Entry {
  id: string
  at: number
  project: string
  title: string
  decision: Decision
  value: Json
  by: By
  asShown?: true
  note?: string
  assumption?: string
  status: 'decided' | 'parked' | 'dismissed' | 'superseded' | 'removed'
  wasStatus?: 'decided' | 'parked' | 'dismissed' | 'superseded'
  supersededBy?: string
  history: EntryHistory[]
  tallied?: { value: Json; by: 'user' | 'agent' }
  feedback?: EntryFeedback
}

export interface Patterns {
  asked: number
  picks: number
  followedPick: number
  effortSeen: number
  lowerEffort: number
  riskSeen: number
  lowerRisk: number
  sliders: Record<string, { n: number; mean: number }>
}

export interface Look {
  card?: string
  ink?: string
  border?: string
  palette: string[]
  pick: string
  risk: string
  usual: string
}

export interface Settings {
  enabled: boolean
  text: 'minimal' | 'standard' | 'full'
  tone: 1 | 2 | 3 | 4 | 5
  look: string
  patterns: boolean
  themes: Record<string, Look>
}

export interface StoreData {
  version: 1
  settings: Settings
  pending?: Request
  requests: Record<string, Request>
  entries: Entry[]
  patterns: Patterns
}

export const SHAPES: Readonly<Record<string, Shape>> = {
  cards: 'options',
  switches: 'items',
  slider: 'range',
  dial: 'range',
  map2x2: 'point',
  rank: 'order',
  allocate: 'allocation',
}

export const PALETTE = ['#1D9E75', '#7F77DD', '#D85A30', '#378ADD', '#D4537E', '#BA7517']

export const BUILT_IN: Record<'light' | 'dark' | 'colorful', Look> = {
  light: {
    card: '#FFFFFF',
    ink: '#1F1F1E',
    border: '#D3D1C7',
    palette: PALETTE,
    pick: '#534AB7',
    risk: '#E24B4A',
    usual: '#BA7517',
  },
  dark: {
    card: '#2C2C2A',
    ink: '#F1EFE8',
    border: '#5F5E5A',
    palette: ['#5DCAA5', '#AFA9EC', '#F0997B', '#85B7EB', '#ED93B1', '#EF9F27'],
    pick: '#7F77DD',
    risk: '#E24B4A',
    usual: '#EF9F27',
  },
  colorful: {
    palette: PALETTE,
    pick: '#534AB7',
    risk: '#E24B4A',
    usual: '#BA7517',
  },
}

export const SWATCHES = [
  '#1D9E75', '#5DCAA5', '#378ADD', '#85B7EB', '#534AB7', '#7F77DD', '#D4537E', '#ED93B1',
  '#E24B4A', '#D85A30', '#BA7517', '#EF9F27', '#639922', '#FFFFFF', '#D3D1C7', '#888780',
  '#2C2C2A', '#1F1F1E',
]

export const DISLIKE_REASONS = [
  'too much text',
  'too little text',
  'wrong control',
  'unclear options',
  'tone off',
]

export const NO_PATTERNS: Patterns = {
  asked: 0,
  picks: 0,
  followedPick: 0,
  effortSeen: 0,
  lowerEffort: 0,
  riskSeen: 0,
  lowerRisk: 0,
  sliders: {},
}

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  text: 'standard',
  tone: 2,
  look: 'colorful',
  patterns: true,
  themes: {},
}

const MAX_ENTRIES = 300
const KEEP_NEWEST = 20
const FULL_ENTRIES = 100
const MAX_DECISIONS = 12
const MAX_OPTIONS = 12
const MAX_THEMES = 12

type Loose = Record<string, unknown>
const isObject = (v: unknown): v is Loose => v !== null && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max: number): string | undefined => {
  const s = typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : ''
  return s === '' ? undefined : s.slice(0, max)
}
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

export function cleanProject(raw: unknown): string {
  const s = text(raw, 64)
  if (!s) return 'default'
  return s.replace(/[^\p{L}\p{N} ._-]/gu, '-').trim() || 'default'
}

export function shapeOf(d: Decision): Shape {
  return SHAPES[d.kind] ?? 'options'
}

export function isBuiltInLook(name: string): name is 'light' | 'dark' | 'colorful' {
  return name === 'light' || name === 'dark' || name === 'colorful'
}

export function toHex(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const t = raw.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{6}$/.test(t)) return `#${t.toUpperCase()}`
  if (/^[0-9a-fA-F]{3}$/.test(t)) return `#${[...t].map(c => c + c).join('').toUpperCase()}`
  return undefined
}

export function cleanLookName(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const name = raw.trim().replace(/\s+/g, ' ')
  if (!/^[\p{L}\p{N} _-]{1,24}$/u.test(name) || isBuiltInLook(name.toLowerCase())) return undefined
  return name
}

export function lookFor(settings: Pick<Settings, 'look' | 'themes'>): Look {
  if (isBuiltInLook(settings.look)) return BUILT_IN[settings.look]
  if (Object.hasOwn(settings.themes, settings.look)) return settings.themes[settings.look]!
  return BUILT_IN.colorful
}

export function snap(d: Decision, n: number): number {
  const min = d.min ?? 0
  const max = d.max ?? 100
  const step = d.step ?? 1
  const stepped = min + Math.round((clamp(n, min, max) - min) / step) * step
  return Number(clamp(stepped, min, max).toFixed(6))
}

function freshId(supplied: unknown, prefix: string, index: number, taken: Set<string>): string {
  const wanted = typeof supplied === 'string' && /^[\w-]{1,40}$/.test(supplied) ? supplied : ''
  let id = wanted || `${prefix}${index + 1}`
  for (let n = 2; taken.has(id); n++) id = `${wanted || `${prefix}${index + 1}`}-${n}`
  taken.add(id)
  return id
}

function level(v: unknown): Level | undefined {
  const n = num(v)
  return n === undefined ? undefined : (clamp(Math.round(n), 1, 5) as Level)
}

function parseOption(raw: unknown, index: number, taken: Set<string>): Option | string {
  const from = typeof raw === 'string' ? { label: raw } : raw
  if (!isObject(from)) return 'must be an object with a label'
  const label = text(from.label, 80)
  if (label === undefined) return 'needs a label'

  const out: Option = { id: freshId(from.id, 'o', index, taken), label }
  const icon = text(from.icon, 32)
  const color = text(from.color, 9)
  const summary = text(from.summary, 200)
  const detail = text(from.detail, 2000)
  if (icon !== undefined) out.icon = icon
  if (color !== undefined && /^#[0-9a-fA-F]{6}$/.test(color)) out.color = color
  if (summary !== undefined) out.summary = summary
  if (detail !== undefined) out.detail = detail
  if (from.risky === true) out.risky = true

  if (isObject(from.meters)) {
    const meters: NonNullable<Option['meters']> = {}
    for (const key of ['effort', 'cost', 'risk'] as const) {
      const value = level(from.meters[key])
      if (value !== undefined) meters[key] = value
    }
    if (Object.keys(meters).length > 0) out.meters = meters
  }

  return out
}

function parseItems(rawItems: unknown[], kindName: string, minCount: number): SwitchItem[] | string {
  if (rawItems.length < minCount) return `.items needs at least ${minCount} items for ${kindName}`
  if (rawItems.length > MAX_OPTIONS) return `.items has more than ${MAX_OPTIONS} items`
  const ids = new Set<string>()
  const out: SwitchItem[] = []
  for (const [i, item] of rawItems.entries()) {
    const from = typeof item === 'string' ? { label: item } : item
    const label = isObject(from) ? text(from.label, 80) : undefined
    if (!isObject(from) || label === undefined) return `.items[${i}] needs a label`
    const itemDetail = text(from.detail, 500)
    out.push({
      id: freshId(from.id, 'i', i, ids),
      label,
      ...(itemDetail === undefined ? {} : { detail: itemDetail }),
    })
  }
  return out
}

function coerce(d: Decision, raw: unknown): Json | undefined {
  switch (shapeOf(d)) {
    case 'options': {
      const find = (v: unknown): string | undefined => {
        const wanted = text(v, 80)?.toLowerCase()
        return (
          d.options?.find(o => o.id === v)?.id ??
          d.options?.find(o => o.label.toLowerCase() === wanted)?.id
        )
      }
      if (d.multi === true) {
        const ids = (Array.isArray(raw) ? raw : [raw]).map(find).filter((id): id is string => id !== undefined)
        return ids.length > 0 ? [...new Set(ids)] : undefined
      }
      return find(Array.isArray(raw) ? raw[0] : raw)
    }
    case 'items': {
      if (!isObject(raw)) return undefined
      const out: Record<string, boolean> = {}
      for (const item of d.items ?? []) {
        const v = raw[item.id] ?? raw[item.label]
        if (typeof v === 'boolean') out[item.id] = v
      }
      return Object.keys(out).length > 0 ? out : undefined
    }
    case 'order': {
      if (!Array.isArray(raw) || !d.items) return undefined
      const find = (v: unknown): string | undefined => {
        const wanted = text(v, 80)?.toLowerCase()
        return (
          d.items?.find(i => i.id === v)?.id ??
          d.items?.find(i => i.label.toLowerCase() === wanted)?.id
        )
      }
      const picked = raw.map(find).filter((id): id is string => id !== undefined)
      const unique = [...new Set(picked)]
      for (const item of d.items) {
        if (!unique.includes(item.id)) unique.push(item.id)
      }
      return unique.length > 0 ? unique : undefined
    }
    case 'allocation': {
      if (!isObject(raw) || !d.items) return undefined
      const out: Record<string, number> = {}
      let found = 0
      const total = d.total ?? 100
      for (const item of d.items) {
        const v = num(raw[item.id] ?? raw[item.label])
        if (v !== undefined) {
          out[item.id] = clamp(v, 0, total)
          found++
        } else {
          out[item.id] = 0
        }
      }
      return found > 0 ? out : undefined
    }
    case 'range': {
      const n = num(raw)
      return n === undefined ? undefined : snap(d, n)
    }
    case 'point': {
      if (!isObject(raw)) return undefined
      const x = num(raw.x)
      const y = num(raw.y)
      return x === undefined || y === undefined ? undefined : { x: snap(d, x), y: snap(d, y) }
    }
  }
}

function parseDecision(raw: unknown, index: number, taken: Set<string>): Decision | string {
  if (!isObject(raw)) return 'must be an object'
  const prompt = text(raw.prompt, 300)
  if (prompt === undefined) return '.prompt is required'

  const asked = text(raw.kind, 40)
  const hasOptions = Array.isArray(raw.options) && raw.options.length > 0
  const hasItems = Array.isArray(raw.items) && raw.items.length > 0
  const hasRange = num(raw.min) !== undefined || num(raw.max) !== undefined
  const kind =
    asked !== undefined && SHAPES[asked] !== undefined
      ? asked
      : hasOptions
        ? 'cards'
        : asked !== undefined
          ? undefined
          : hasItems
            ? 'switches'
            : hasRange
              ? 'slider'
              : undefined
  if (kind === undefined) {
    return `.kind ${asked === undefined ? 'is missing' : `"${asked}" is unknown`}; use one of: ${Object.keys(SHAPES).join(', ')}`
  }

  // Guessing "two-way" for a door left out would drop the guard with nobody told.
  if (raw.door !== 'one-way' && raw.door !== 'two-way') {
    return '.door is required: "one-way" when it is hard to undo, "two-way" when it is easy to change later'
  }

  const d: Decision = {
    id: freshId(raw.id, 'd', index, taken),
    kind,
    prompt,
    door: raw.door,
  }
  const detail = text(raw.detail, 2000)
  const replaces = text(raw.replaces, 40)
  if (detail !== undefined) d.detail = detail
  if (replaces !== undefined) d.replaces = replaces

  switch (SHAPES[kind]) {
    case 'options': {
      if (!hasOptions) return '.options is required for cards'
      const list = raw.options as unknown[]
      if (list.length < 2) return '.options needs at least 2 options'
      if (list.length > MAX_OPTIONS) return `.options has more than ${MAX_OPTIONS} options`
      const ids = new Set<string>()
      d.options = []
      for (const [i, item] of list.entries()) {
        const made = parseOption(item, i, ids)
        if (typeof made === 'string') return `.options[${i}] ${made}`
        d.options.push(made)
      }
      if (raw.multi === true) d.multi = true
      break
    }
    case 'items': {
      if (!hasItems) return '.items is required for switches'
      const parsed = parseItems(raw.items as unknown[], 'switches', 1)
      if (typeof parsed === 'string') return parsed
      d.items = parsed
      break
    }
    case 'order': {
      if (!hasItems) return '.items is required for rank'
      const parsed = parseItems(raw.items as unknown[], 'rank', 2)
      if (typeof parsed === 'string') return parsed
      d.items = parsed
      break
    }
    case 'allocation': {
      if (!hasItems) return '.items is required for allocate'
      const parsed = parseItems(raw.items as unknown[], 'allocate', 2)
      if (typeof parsed === 'string') return parsed
      d.items = parsed
      d.total = num(raw.total) ?? 100
      if (d.total <= 0) d.total = 100
      const step = num(raw.step)
      d.step = step !== undefined && step > 0 && step <= d.total ? step : d.total === 100 ? 5 : Math.max(1, Math.round(d.total / 20))
      d.unit = text(raw.unit, 16) ?? '%'
      break
    }
    case 'range':
    case 'point': {
      d.min = num(raw.min) ?? 0
      d.max = num(raw.max) ?? 100
      if (d.min >= d.max) return '.min must be below .max'
      const step = num(raw.step)
      const fallback = SHAPES[kind] === 'point' ? (d.max - d.min) / 100 : (d.max - d.min) / 10
      d.step = step !== undefined && step > 0 && step <= d.max - d.min ? step : fallback
      for (const key of ['unit', 'minLabel', 'maxLabel', 'xLabel', 'yLabel'] as const) {
        const value = text(raw[key], 40)
        if (value !== undefined) d[key] = value
      }
      break
    }
  }

  if (isObject(raw.recommendation)) {
    const value = coerce(d, raw.recommendation.value)
    if (value !== undefined) {
      const reason = text(raw.recommendation.reason, 300)
      d.recommendation = {
        value,
        confidence: clamp(Math.round(num(raw.recommendation.confidence) ?? 50), 0, 100),
        ...(reason === undefined ? {} : { reason }),
      }
    }
  }
  const fallback = coerce(d, raw.default)
  if (fallback !== undefined) d.default = fallback

  return d
}

export function normalize(input: unknown, now: number, reqId: string, defaultProject = 'default'): { request: Request } | { error: string } {
  if (!isObject(input)) return { error: 'Input must be an object with `decisions`.' }
  if (!Array.isArray(input.decisions) || input.decisions.length === 0) {
    return { error: '`decisions` must be a non-empty array.' }
  }
  if (input.decisions.length > MAX_DECISIONS) {
    return { error: `\`decisions\` has more than ${MAX_DECISIONS} items; ask in smaller groups.` }
  }
  const taken = new Set<string>()
  const decisions: Decision[] = []
  for (const [i, raw] of input.decisions.entries()) {
    const made = parseDecision(raw, i, taken)
    if (typeof made === 'string') return { error: `decisions[${i}]${made.startsWith('.') ? '' : ' '}${made}` }
    decisions.push(made)
  }
  const context = text(input.context, 600)
  const project = input.project !== undefined ? cleanProject(input.project) : cleanProject(defaultProject)
  return {
    request: {
      reqId,
      title: text(input.title, 80) ?? decisions[0]!.prompt.slice(0, 80),
      ...(context === undefined ? {} : { context }),
      project,
      decisions,
      startedAt: now,
    },
  }
}

export function quoted(str: string, max = 300): string {
  const flat = str.replace(/\s+/g, ' ').trim()
  return JSON.stringify(flat.length > max ? `${flat.slice(0, max - 1)}…` : flat)
}

/** A value in words for the agent; every label is in quotes unless `name` says otherwise. */
export function valueText(d: Decision, v: Json | undefined, name: (label: string) => string = quoted): string {
  if (v === undefined || v === null) return 'nothing'
  // Too short to quote, but a line break in it would still start a new line.
  const unit = (d.unit ?? '').replace(/\s+/g, ' ')
  switch (shapeOf(d)) {
    case 'options': {
      const option = (id: Json): string => quoted(d.options?.find(o => o.id === id)?.label ?? String(id))
      return Array.isArray(v) ? v.map(option).join(', ') || 'nothing' : option(v)
    }
    case 'items': {
      if (!isObject(v)) return quoted(String(v))
      return (d.items ?? []).map(i => `${name(i.label)}: ${v[i.id] === true ? 'yes' : 'no'}`).join('; ')
    }
    case 'order': {
      if (!Array.isArray(v)) return quoted(String(v))
      return v
        .map((id, idx) => `#${idx + 1} ${name(d.items?.find(i => i.id === id)?.label ?? String(id))}`)
        .join(' → ')
    }
    case 'allocation': {
      if (!isObject(v)) return quoted(String(v))
      return (d.items ?? [])
        .map(i => `${name(i.label)}: ${v[i.id] ?? 0}${unit || '%'}`)
        .join('; ')
    }
    case 'range': {
      if (typeof v !== 'number') return quoted(String(v))
      const ends =
        d.minLabel !== undefined || d.maxLabel !== undefined
          ? ` (from ${[d.min, d.minLabel && name(d.minLabel), 'to', d.max, d.maxLabel && name(d.maxLabel)].filter(part => part !== undefined).join(' ')})`
          : ` (range ${d.min} to ${d.max})`
      return `${v}${unit}${ends}`
    }
    case 'point': {
      if (!isObject(v)) return quoted(String(v))
      return `${name(d.xLabel ?? 'x')} ${String(v.x)}, ${name(d.yLabel ?? 'y')} ${String(v.y)} (each ${d.min} to ${d.max})`
    }
  }
}

// What the user just wrote goes to the agent whole: only the record's lines are cut.
const whole = (text: string): string => quoted(text, Infinity)

export function summarize(request: Request, answers: Answer[]): string {
  return request.decisions
    .flatMap(d => {
      const a = answers.find(x => x.id === d.id)
      if (!a) return []
      const value = valueText(d, a.value)
      const said =
        a.by === 'dismissed'
          ? 'dismissed without an answer'
          : a.by === 'typed'
            ? `typed my own answer: ${whole(String(a.value))} (typed)`
            : a.by === 'parked'
              ? `parked for later; go on with the default ${value} and treat it as provisional (parked)`
              : a.by === 'agent'
                ? `pressed "Decide for me", so your pick stands: ${value} (agent)`
                : a.asShown === true
                  ? `accepted ${value} as it was shown, without setting it (user)`
                  : `chose ${value} (user)`
      const note = a.note && a.note.trim() !== '' ? ` Note: ${whole(a.note)}` : ''
      const assumption = a.assumption && a.assumption.trim() !== '' ? ` Assumption/Revisit trigger: ${whole(a.assumption)}` : ''
      return [`- ${quoted(d.prompt)}: ${said}.${note}${assumption}`]
    })
    .join('\n')
}

function lowest(d: Decision, meter: 'effort' | 'risk'): string | undefined {
  const read = (d.options ?? []).flatMap(o => {
    const value = o.meters?.[meter]
    return value === undefined ? [] : [{ id: o.id, value }]
  })
  if (read.length < 2) return undefined
  const min = Math.min(...read.map(r => r.value))
  const at = read.filter(r => r.value === min)
  return at.length === 1 ? at[0]!.id : undefined
}

const sliderKey = (d: Decision): string | undefined =>
  d.minLabel !== undefined && d.maxLabel !== undefined
    ? `${d.minLabel}|${d.maxLabel}`.toLowerCase()
    : undefined

export function tally(p: Patterns, request: Request, answers: Answer[]): Patterns {
  const out: Patterns = { ...p, sliders: { ...p.sliders } }
  for (const d of request.decisions) {
    const a = answers.find(x => x.id === d.id)
    if (!a || a.asShown === true || (a.by !== 'user' && a.by !== 'agent')) continue
    if (shapeOf(d) === 'options' && d.multi !== true) {
      out.asked++
      if (d.recommendation !== undefined) {
        out.picks++
        if (d.recommendation.value === a.value) out.followedPick++
      }
      const easy = lowest(d, 'effort')
      const safe = lowest(d, 'risk')
      if (easy !== undefined) {
        out.effortSeen++
        if (easy === a.value) out.lowerEffort++
      }
      if (safe !== undefined) {
        out.riskSeen++
        if (safe === a.value) out.lowerRisk++
      }
    }
    const key = sliderKey(d)
    if (shapeOf(d) === 'range' && key !== undefined && typeof a.value === 'number') {
      const was = out.sliders[key] ?? { n: 0, mean: 0 }
      const spot = (a.value - (d.min ?? 0)) / ((d.max ?? 100) - (d.min ?? 0))
      out.sliders[key] = { n: was.n + 1, mean: (was.mean * was.n + spot) / (was.n + 1) }
    }
  }
  return out
}

export function hintFor(p: Patterns, d: Decision): string | undefined {
  if (p.asked < 8 || d.door === 'one-way' || shapeOf(d) !== 'options' || d.multi === true) return undefined
  const pick = typeof d.recommendation?.value === 'string' ? d.recommendation.value : undefined
  const leanings = [
    { id: lowest(d, 'risk'), seen: p.riskSeen, held: p.lowerRisk },
    { id: lowest(d, 'effort'), seen: p.effortSeen, held: p.lowerEffort },
    { id: pick, seen: p.picks, held: p.followedPick },
  ]
    .filter(l => l.id !== undefined && l.seen >= 4 && l.held / l.seen >= 0.7)
    .sort((a, b) => b.held / b.seen - a.held / a.seen)
  const usual = leanings[0]?.id
  return usual === pick ? undefined : usual
}

export function usualSpot(p: Patterns, d: Decision): number | undefined {
  const key = sliderKey(d)
  const seen = key === undefined ? undefined : p.sliders[key]
  if (!seen || seen.n < 3 || shapeOf(d) !== 'range') return undefined
  return snap(d, (d.min ?? 0) + seen.mean * ((d.max ?? 100) - (d.min ?? 0)))
}

function slim(e: Entry): Entry {
  if (!e.decision.options) return e
  return {
    ...e,
    decision: {
      ...e.decision,
      options: e.decision.options.map(({ summary: _s, detail: _d, ...rest }) => rest),
    },
  }
}

const statusOf = (by: By): Entry['status'] =>
  by === 'parked' ? 'parked' : by === 'dismissed' ? 'dismissed' : 'decided'

/**
 * Keeps the record to MAX_ENTRIES, oldest first: removed entries, then replaced
 * ones, then the rest. Parked entries and each project's newest 20 always stay.
 */
function trimEntries(list: Entry[]): Entry[] {
  const over = list.length - MAX_ENTRIES
  if (over <= 0) return list
  const seen = new Map<string, number>()
  const kept = new Set<string>()
  for (const e of [...list].sort((a, b) => b.at - a.at)) {
    const n = (seen.get(e.project) ?? 0) + 1
    seen.set(e.project, n)
    if (n <= KEEP_NEWEST || e.status === 'parked') kept.add(e.id)
  }
  const rank = (e: Entry): number => (e.status === 'removed' ? 0 : e.status === 'superseded' ? 1 : 2)
  const drop = new Set(
    list
      .filter(e => !kept.has(e.id))
      .sort((a, b) => rank(a) - rank(b) || a.at - b.at)
      .slice(0, over)
      .map(e => e.id),
  )
  return list.filter(e => !drop.has(e.id))
}

export function addEntries(list: Entry[], request: Request, answers: Answer[], now: number): Entry[] {
  let next = list.reduce((max, e) => Math.max(max, Number(/^e(\d+)$/.exec(e.id)?.[1] ?? 0)), 0) + 1
  let out = list
  for (const d of request.decisions) {
    const a = answers.find(x => x.id === d.id)
    if (!a) continue
    const id = `e${next++}`
    const made: Entry = {
      id,
      at: now,
      project: request.project || 'default',
      title: request.title,
      decision: d,
      value: a.value,
      by: a.by,
      ...(a.asShown === true ? { asShown: true as const } : {}),
      ...(a.note && a.note.trim() !== '' ? { note: a.note.trim() } : {}),
      ...(a.assumption && a.assumption.trim() !== '' ? { assumption: a.assumption.trim() } : {}),
      status: statusOf(a.by),
      history: [],
      ...(a.asShown !== true && (a.by === 'user' || a.by === 'agent') ? { tallied: { value: a.value, by: a.by } } : {}),
    }
    out = [
      made,
      ...out.map(e =>
        e.id !== d.replaces || e.status === 'superseded'
          ? e
          : e.status === 'removed'
            ? { ...e, wasStatus: 'superseded' as const, supersededBy: id }
            : { ...e, status: 'superseded' as const, supersededBy: id },
      ),
    ]
  }
  return trimEntries(out).map((e, i) => (i < FULL_ENTRIES ? e : slim(e)))
}

export function changeEntry(list: Entry[], id: string, value: Json, by: By, now: number): Entry[] {
  return list.map(e => {
    if (e.id !== id) return e
    const { asShown, ...rest } = e
    return {
      ...rest,
      value,
      by,
      at: now,
      status: 'decided' as const,
      history: [{ at: e.at, value: e.value, by: e.by, ...(asShown === true ? { asShown } : {}) }, ...e.history].slice(0, 20),
    }
  })
}

export function setRemovedIn(list: Entry[], id: string, isRemoved: boolean): { list: Entry[]; moved?: Entry } {
  let moved: Entry | undefined
  const next = list.map(e => {
    if (e.id !== id || (e.status === 'removed') === isRemoved) return e
    moved = e
    if (isRemoved) return { ...e, status: 'removed' as const, wasStatus: e.status as Exclude<Entry['status'], 'removed'> }
    const { wasStatus, ...rest } = e
    return { ...rest, status: wasStatus ?? 'decided' }
  })
  return moved ? { list: next, moved } : { list }
}

function tallyOf(e: Entry): Patterns | undefined {
  if (!e.tallied) return undefined
  const req: Request = { reqId: e.id, title: e.title, project: e.project || 'default', decisions: [e.decision], startedAt: e.at }
  return tally(NO_PATTERNS, req, [{ id: e.decision.id, value: e.tallied.value, by: e.tallied.by }])
}

export function retally(p: Patterns, e: Entry): Patterns {
  if (!e.tallied) return p
  const req: Request = { reqId: e.id, title: e.title, project: e.project || 'default', decisions: [e.decision], startedAt: e.at }
  return tally(p, req, [{ id: e.decision.id, value: e.tallied.value, by: e.tallied.by }])
}

export function untally(p: Patterns, e: Entry): Patterns {
  const t = tallyOf(e)
  if (!t) return p
  const less = (k: Exclude<keyof Patterns, 'sliders'>): number => Math.max(0, p[k] - t[k])
  const sliders = { ...p.sliders }
  for (const [key, one] of Object.entries(t.sliders)) {
    const was = sliders[key]
    if (!was) continue
    if (was.n <= 1) delete sliders[key]
    else sliders[key] = { n: was.n - 1, mean: (was.mean * was.n - one.mean) / (was.n - 1) }
  }
  return {
    asked: less('asked'),
    picks: less('picks'),
    followedPick: less('followedPick'),
    effortSeen: less('effortSeen'),
    lowerEffort: less('lowerEffort'),
    riskSeen: less('riskSeen'),
    lowerRisk: less('lowerRisk'),
    sliders,
  }
}

export function entryLine(e: Entry): string {
  const proj = e.project && e.project !== 'default' ? `[${e.project}] ` : ''
  return (
    `${e.id} · ${proj}${e.status} · ${quoted(e.title)} — ${quoted(e.decision.prompt)}: ${valueText(e.decision, e.value)} (${byText(e)})` +
    (e.note ? ` · note: ${quoted(e.note)}` : '') +
    (e.assumption ? ` · assumption: ${quoted(e.assumption)}` : '')
  )
}

export function matchesQuery(e: Entry, query: string): boolean {
  const hay = [e.project || 'default', e.title, e.decision.prompt, valueText(e.decision, e.value), e.note ?? '', e.assumption ?? '', e.id].join(' ').toLowerCase()
  return query.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w))
}

export function reworkText(e: Entry, from: Json, to: Json): string {
  const note = e.note ? ` (note: ${quoted(e.note)})` : ''
  return `HAC decision update: ${quoted(e.title)} (${e.id} — ${quoted(e.decision.prompt)}) changed from ${valueText(e.decision, from)} to ${valueText(e.decision, to)}${note}. Rework what depended on it.`
}

export function exportDecisionLogMarkdown(entries: Entry[], scopeLabel = 'All projects'): string {
  const dateStr = new Date().toISOString().slice(0, 10)
  const live = entries.filter(e => e.status !== 'removed')
  const decided = live.filter(e => e.status === 'decided').length
  const parked = live.filter(e => e.status === 'parked').length
  const oneWay = live.filter(e => e.decision.door === 'one-way').length

  const lines: string[] = [
    `# Decision Log — ${scopeLabel}`,
    `_Exported ${dateStr} via HumanAgentCollab (HAC) · ${live.length} total (${decided} decided, ${parked} parked, ${oneWay} one-way)_`,
    '',
    '| ID | Date | Project | Decision | Choice | By | Door | Status |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
  ]

  // The log is a document to share, so its labels stay as written.
  const asIs = (label: string): string => label
  const cleanCell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')
  for (const e of live) {
    const d = new Date(e.at).toISOString().slice(0, 10)
    lines.push(
      `| ${e.id} | ${d} | ${cleanCell(e.project || 'default')} | ${cleanCell(e.decision.prompt)} | ${cleanCell(valueText(e.decision, e.value, asIs))} | ${byText(e)} | ${e.decision.door} | ${e.status} |`,
    )
  }

  const withNotes = live.filter(e => e.note || e.assumption || e.history.length > 0)
  if (withNotes.length > 0) {
    lines.push('', '## Notes, Assumptions & Revisions', '')
    for (const e of withNotes) {
      lines.push(`### ${e.id} — ${e.title}: ${e.decision.prompt}`)
      lines.push(`- **Current choice:** ${valueText(e.decision, e.value, asIs)} (${byText(e)})`)
      if (e.note) lines.push(`- **Note:** ${e.note}`)
      if (e.assumption) lines.push(`- **Assumption / Revisit trigger:** ${e.assumption}`)
      if (e.history.length > 0) {
        const prev = e.history.map(h => `${valueText(e.decision, h.value, asIs)} (${byText(h)}, ${new Date(h.at).toISOString().slice(0, 10)})`).join(' ← ')
        lines.push(`- **Previous:** ${prev}`)
      }
      lines.push('')
    }
  }

  return lines.join('\n')
}

const LOCK_WAIT_MS = 5000
const LOCK_STALE_MS = 3000

export class HacStore {
  private filePath: string
  private lockPath: string
  constructor(private dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true })
    this.filePath = path.join(dataDir, 'hac-store.json')
    this.lockPath = path.join(dataDir, 'hac-store.lock')
  }

  /**
   * Runs `work` while no other server process reads or writes the store, so a
   * change is made on top of the latest data. `work` must not be async.
   */
  locked<T>(work: () => T): T {
    const mine = `${process.pid}-${Math.random().toString(36).slice(2)}`
    const giveUpAt = Date.now() + LOCK_WAIT_MS
    for (;;) {
      try {
        fs.writeFileSync(this.lockPath, mine, { flag: 'wx' })
        break
      } catch (err) {
        // Windows answers EPERM or EACCES for a lock that is just being deleted.
        const code = (err as NodeJS.ErrnoException).code
        if (code !== 'EEXIST' && code !== 'EPERM' && code !== 'EACCES') throw err
        if (Date.now() > giveUpAt) throw new Error(`HAC could not get hold of its data file (${code}). Try again.`)
        this.dropStaleLock()
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5)
      }
    }
    try {
      return work()
    } finally {
      try {
        if (fs.readFileSync(this.lockPath, 'utf8') === mine) fs.unlinkSync(this.lockPath)
      } catch {
        // Already gone, or it goes stale and the next caller drops it.
      }
    }
  }

  /** Drops a lock whose process died: work under it takes milliseconds. */
  private dropStaleLock(): void {
    try {
      if (Date.now() - fs.statSync(this.lockPath).mtimeMs > LOCK_STALE_MS) fs.unlinkSync(this.lockPath)
    } catch {
      // Another process released or dropped it first.
    }
  }

  /** Copies of data files that could not be read, kept for the user to repair. */
  damagedCopies(): string[] {
    return fs.readdirSync(this.dataDir).filter(f => /^hac-store\.damaged-.*\.json$/.test(f)).sort()
  }

  clearDamagedCopies(): void {
    for (const f of this.damagedCopies()) fs.unlinkSync(path.join(this.dataDir, f))
  }

  private parsed(): Partial<StoreData> | undefined {
    let raw: string
    try {
      raw = fs.readFileSync(this.filePath, 'utf8')
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      // Unreadable for now is not empty: going on would save over the record.
      throw err
    }
    try {
      const data: unknown = JSON.parse(raw)
      if (isObject(data)) return data as Partial<StoreData>
    } catch {
      // Damaged: set aside below.
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    fs.renameSync(this.filePath, path.join(this.dataDir, `hac-store.damaged-${stamp}.json`))
    return undefined
  }

  read(): StoreData {
    const parsed = this.parsed()
    if (parsed !== undefined) {
      const entries = (Array.isArray(parsed.entries) ? parsed.entries : []).map(e => ({
        ...e,
        project: e.project || 'default',
        history: Array.isArray(e.history) ? e.history : [],
      }))
      const pending = parsed.pending ? { ...parsed.pending, project: parsed.pending.project || 'default' } : undefined
      const requests: Record<string, Request> = {}
      if (parsed.requests && typeof parsed.requests === 'object') {
        for (const [k, v] of Object.entries(parsed.requests)) {
          if (v && typeof v === 'object') requests[k] = { ...v, project: v.project || 'default' }
        }
      }
      if (pending && !requests[pending.reqId]) requests[pending.reqId] = pending
      return {
        version: 1,
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}), themes: { ...(parsed.settings?.themes ?? {}) } },
        pending,
        requests,
        entries,
        patterns: { ...NO_PATTERNS, ...(parsed.patterns ?? {}), sliders: { ...(parsed.patterns?.sliders ?? {}) } },
      }
    }
    return {
      version: 1,
      settings: { ...DEFAULT_SETTINGS, themes: {} },
      requests: {},
      entries: [],
      patterns: { ...NO_PATTERNS, sliders: {} },
    }
  }

  write(data: StoreData): void {
    const tmp = `${this.filePath}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
    fs.renameSync(tmp, this.filePath)
  }

  saveLook(raw: Loose): { ok: true; name: string; look: Look } | { error: string } {
    const name = cleanLookName(raw.name)
    if (!name) return { error: 'Name must be 1–24 letters, digits, spaces, - or _, and not light/dark/colorful.' }
    const data = this.read()
    const baseName = typeof raw.base === 'string' && isBuiltInLook(raw.base) ? raw.base : undefined
    const base: Look = baseName ? { ...BUILT_IN[baseName] } : { ...lookFor(data.settings) }
    const next: Look = { ...base, palette: [...base.palette] }
    if (raw.card === 'accent') {
      delete next.card
    } else if (raw.card !== undefined) {
      const c = toHex(raw.card)
      if (!c) return { error: 'Invalid card color.' }
      next.card = c
    }
    if (raw.text !== undefined || raw.ink !== undefined) {
      const c = toHex(raw.text ?? raw.ink)
      if (!c) return { error: 'Invalid text color.' }
      next.ink = c
    }
    if (raw.border !== undefined) {
      const c = toHex(raw.border)
      if (!c) return { error: 'Invalid border color.' }
      next.border = c
    }
    if (Array.isArray(raw.colors) && raw.colors.length > 0) {
      const cols = raw.colors.slice(0, 8).map(toHex)
      if (cols.some(c => !c)) return { error: 'Invalid color in colors array.' }
      next.palette = cols as string[]
    }
    for (const k of ['pick', 'risk', 'usual'] as const) {
      if (raw[k] !== undefined) {
        const c = toHex(raw[k])
        if (!c) return { error: `Invalid ${k} color.` }
        next[k] = c
      }
    }
    if (!Object.hasOwn(data.settings.themes, name) && Object.keys(data.settings.themes).length >= MAX_THEMES) {
      return { error: `You already have ${MAX_THEMES} custom looks; delete one first.` }
    }
    data.settings.themes[name] = next
    if (raw.use !== false) data.settings.look = name
    this.write(data)
    return { ok: true, name, look: next }
  }
}

const optionSchema = {
  type: 'object',
  required: ['label'],
  properties: {
    id: { type: 'string', description: 'Optional short id.' },
    label: { type: 'string', description: 'At most 4 words.' },
    icon: { type: 'string', description: `Icon name (never an emoji): ${ICON_NAMES.slice(0, 40).join(', ')}...` },
    color: { type: 'string', description: 'Optional #RRGGBB accent.' },
    summary: { type: 'string', description: 'At most 10 words: what this option means.' },
    detail: { type: 'string', description: 'Full reasoning (a few sentences), shown when the user opens the card.' },
    meters: {
      type: 'object',
      description: 'Trade-offs from 1 (low) to 5 (high). Give only the ones that differ between options.',
      properties: { effort: { type: 'number' }, cost: { type: 'number' }, risk: { type: 'number' } },
    },
    risky: { type: 'boolean', description: 'True for the dangerous option. Marked at every text level.' },
  },
}

export const DECIDE_SCHEMA = {
  type: 'object',
  required: ['title', 'decisions'],
  properties: {
    title: { type: 'string', description: 'A few words naming what is being decided.' },
    context: { type: 'string', description: 'One or two sentences of background shown above the decisions.' },
    project: { type: 'string', description: 'Optional project or workspace name to scope these decisions under (defaults to "default").' },
    decisions: {
      type: 'array',
      minItems: 1,
      maxItems: 12,
      items: {
        type: 'object',
        required: ['prompt', 'door'],
        properties: {
          id: { type: 'string' },
          kind: {
            type: 'string',
            enum: ['cards', 'switches', 'slider', 'dial', 'map2x2', 'rank', 'allocate'],
            description: 'Which visual control to draw: cards, switches, slider, dial, map2x2, rank (drag to stack-rank items), or allocate (split a budget/100% across items).',
          },
          prompt: { type: 'string', description: 'The question, in a few words.' },
          detail: { type: 'string', description: 'Optional: what the person should know before choosing.' },
          door: {
            type: 'string',
            enum: ['one-way', 'two-way'],
            description: 'Always say which. one-way: hard to undo (user must choose deliberately, no Decide-for-me/Park). two-way: easy to change later. When in doubt, one-way.',
          },
          recommendation: {
            type: 'object',
            description: 'Your pick: value matching the control (id/ids for cards, {id:bool} for switches, number for slider/dial, {x,y} for map2x2, [id,...] for rank, {id:number} for allocate), confidence 0–100, and one-line reason.',
            properties: {
              value: {},
              confidence: { type: 'number' },
              reason: { type: 'string' },
            },
          },
          default: { description: 'Provisional value if the user parks this two-way decision.' },
          replaces: { type: 'string', description: 'Record id (e.g. e12) of an earlier decision this reopens.' },
          options: { type: 'array', items: optionSchema, description: 'For cards: 2 to 6 options.' },
          multi: { type: 'boolean', description: 'For cards: allow picking multiple options.' },
          items: {
            type: 'array',
            description: 'For switches (yes/no calls), rank (items to order), or allocate (buckets to split total across).',
            items: {
              type: 'object',
              required: ['label'],
              properties: { id: { type: 'string' }, label: { type: 'string' }, detail: { type: 'string' } },
            },
          },
          min: { type: 'number' },
          max: { type: 'number' },
          step: { type: 'number' },
          total: { type: 'number', description: 'For allocate: target total to split across items (default 100).' },
          unit: { type: 'string', description: 'Unit shown after number: %, h, $, weeks.' },
          minLabel: { type: 'string' },
          maxLabel: { type: 'string' },
          xLabel: { type: 'string', description: 'For map2x2: horizontal axis.' },
          yLabel: { type: 'string', description: 'For map2x2: vertical axis.' },
        },
      },
    },
  },
}

export const DECISIONS_SCHEMA = {
  type: 'object',
  properties: {
    project: { type: 'string', description: 'Optional project name to filter decisions.' },
    query: { type: 'string', description: 'Optional search words across titles, prompts, answers, notes.' },
    status: { type: 'string', enum: ['decided', 'parked', 'dismissed', 'superseded'] },
    limit: { type: 'number', description: 'Max entries to return, newest first (default 30).' },
    feedback: { type: 'boolean', description: 'If true, return feedback tallies and dislike reasons.' },
    format: { type: 'string', enum: ['lines', 'markdown'], description: 'Set to "markdown" to return an exportable Markdown Decision Log.' },
  },
}

export const LOOK_SCHEMA = {
  type: 'object',
  required: ['name'],
  properties: {
    name: { type: 'string', description: 'Short name (1–24 chars) for the look.' },
    base: { type: 'string', enum: ['light', 'dark', 'colorful'] },
    card: { type: 'string', description: '#RRGGBB card fill, or "accent" to fill each card with its option color.' },
    text: { type: 'string', description: '#RRGGBB label color on a card.' },
    border: { type: 'string', description: '#RRGGBB card border color.' },
    colors: { type: 'array', items: { type: 'string' }, description: '1–8 #RRGGBB option palette colors.' },
    pick: { type: 'string', description: '#RRGGBB badge color for Agent pick.' },
    risk: { type: 'string', description: '#RRGGBB badge color for Risky option.' },
    usual: { type: 'string', description: '#RRGGBB badge color for Your usual.' },
    use: { type: 'boolean', description: 'Switch to this look once saved (default true).' },
  },
}

export const SETTINGS_SCHEMA = {
  type: 'object',
  properties: {
    enabled: { type: 'boolean', description: 'Turn HAC on or off.' },
    text: { type: 'string', enum: ['minimal', 'standard', 'full'], description: 'Card text density.' },
    tone: { type: 'number', minimum: 1, maximum: 5, description: 'Prompt playfulness from 1 (plain) to 5 (full comedy).' },
    look: { type: 'string', description: 'Active look name (light, dark, colorful, or custom).' },
    patterns: { type: 'boolean', description: 'Track and show decision habit hints.' },
  },
}
