import type {
  Answer,
  By,
  Confidence,
  Decision,
  Door,
  Entry,
  Json,
  Level,
  Option,
  Patterns,
  Pending,
  Request,
} from '../types'

// What a kind of control asks the person for. A new control either reuses one
// of these shapes or adds one here; everything below keys off the shape, so
// the model never names a control.
export type Shape = 'options' | 'items' | 'range' | 'point' | 'order' | 'allocation'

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
export const MAX_ENTRIES = 300
export const FULL_ENTRIES = 100
const MAX_DECISIONS = 12
const MAX_OPTIONS = 12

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

type Loose = Record<string, unknown>

const isObject = (v: unknown): v is Loose => v !== null && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max: number): string | undefined => {
  const s = typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : ''

  return s === '' ? undefined : s.slice(0, max)
}
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))
const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined

export function shapeOf(d: Decision): Shape {
  return SHAPES[d.kind] ?? 'options'
}

// An id that is free in `taken`: the one supplied when it is usable, else the
// next `<prefix><n>`.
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

function option(raw: unknown, index: number, taken: Set<string>): Option | string {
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

/** The items in the order a value gives them: ids it repeats or makes up are dropped, ones it leaves out go last. */
export function orderOf(d: Decision, v: unknown): string[] {
  const ids = (d.items ?? []).map(i => i.id)
  const given = Array.isArray(v) ? v.filter((id): id is string => ids.includes(id as string)) : []

  return [...new Set([...given, ...ids])]
}

/** What each item gets of the total, 0 for one the value leaves out. */
export function partsOf(d: Decision, v: unknown): Record<string, number> {
  const given = isObject(v) ? v : {}

  return Object.fromEntries((d.items ?? []).map(i => [i.id, num(given[i.id]) ?? 0]))
}

/** What is left to give out: 0 when the parts add up to the total, below 0 when they go over it. */
export function leftOf(d: Decision, v: unknown): number {
  const sum = Object.values(partsOf(d, v)).reduce((a, b) => a + b, 0)

  return tidy((d.total ?? 100) - sum)
}

// Whether a number is a whole number of steps.
const fits = (n: number, step: number): boolean => Math.abs(n / step - Math.round(n / step)) < 1e-6

// Twenty steps or so make a split quick to set. Round ones that fit the total
// a whole number of times are looked for, and first those that also fit an equal share.
function stepFor(total: number, count: number): number {
  if (total === 100) return 5
  const tens = Math.floor(Math.log10(total))
  const round = [tens - 3, tens - 2, tens - 1, tens].flatMap(p => (p >= 1 ? [1, 2, 2.5, 5] : [1, 2, 5]).map(n => tidy(n * 10 ** p)))
  const byFit = round.filter(s => s > 0).sort((a, b) => Math.abs(Math.log(total / a / 20)) - Math.abs(Math.log(total / b / 20)))
  const whole = byFit.filter(s => total / s >= 10 && total / s <= 200 && fits(total, s))

  return whole.find(s => total / s <= 100 && fits(total / count, s)) ?? whole[0] ?? byFit[0] ?? total / 20
}

/**
 * The parts scaled to add up to the total exactly, in whole steps, keeping
 * their proportions: an item at 0 stays at 0. With nothing given out yet,
 * every item gets an equal share.
 */
export function rebalance(d: Decision, v?: unknown): Record<string, number> {
  const items = d.items ?? []
  const [total, step] = [d.total ?? 100, d.step ?? 5]
  // Read item by item: an object lists ids that are numbers, such as years, in an order of its own.
  const now = partsOf(d, v)
  const given = items.map(i => now[i.id]!)
  const sum = given.reduce((a, b) => a + b, 0)
  // Where steps miss the total anyway, equal shares that come out whole are given as they are.
  const share = total / items.length
  if (sum === 0 && Number.isInteger(share) && !fits(total, step)) return Object.fromEntries(items.map(i => [i.id, share]))
  const exact = given.map(n => ((sum > 0 ? n / sum : 1 / items.length) * total) / step)
  const steps = exact.map(n => Math.floor(n + 1e-9))
  // The steps lost to rounding down go to the items that lost the most by it.
  const spare = Math.floor(total / step + 1e-9) - steps.reduce((a, b) => a + b, 0)
  const byLoss = exact.map((n, i) => ({ i, lost: tidy(n - steps[i]!) })).sort((a, b) => b.lost - a.lost || a.i - b.i)
  for (const { i } of byLoss.slice(0, Math.max(0, spare))) steps[i]!++
  const parts = steps.map(n => tidy(n * step))
  // A total that is no whole number of steps leaves a rest: the largest part takes it,
  // or among equal shares the smallest, which keeps them close.
  const rest = tidy(total - parts.reduce((a, b) => a + b, 0))
  const taker = sum === 0 ? parts.lastIndexOf(Math.min(...parts)) : parts.indexOf(Math.max(...parts))
  if (rest !== 0 && taker >= 0) parts[taker] = tidy(parts[taker]! + rest)

  return Object.fromEntries(items.map((item, i) => [item.id, parts[i]!]))
}

// A value Claude named (a recommendation, a default) as the control stores
// it, or undefined when it names nothing the decision has.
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
        const ids = (Array.isArray(raw) ? raw : [raw]).map(find).filter(id => id !== undefined)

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
    case 'order': {
      if (!Array.isArray(raw)) return undefined
      const named = raw.map(v => {
        const wanted = text(v, 80)?.toLowerCase()

        return (d.items?.find(i => i.id === v) ?? d.items?.find(i => i.label.toLowerCase() === wanted))?.id
      })

      // Items left out go last, but a name that fits none is no order to go by: guessing
      // would show Claude's first choice at the bottom, as its pick.
      return named.length > 0 && named.every(id => id !== undefined) ? orderOf(d, named) : undefined
    }
    case 'allocation': {
      if (!isObject(raw)) return undefined
      const out: Record<string, number> = {}
      for (const item of d.items ?? []) out[item.id] = Math.max(0, num(raw[item.id] ?? raw[item.label]) ?? 0)

      // Parts that miss the total are no answer, so "Decide for me" must never send them.
      return isAnswered(d, out) ? out : undefined
    }
  }
}

// A sum of fractions without its rounding noise.
const tidy = (n: number): number => Number(n.toFixed(6))

// The nearest value on the decision's steps, inside its ends.
export function snap(d: Decision, n: number): number {
  const min = d.min ?? 0
  const max = d.max ?? 100
  const step = d.step ?? 1
  const stepped = min + Math.round((clamp(n, min, max) - min) / step) * step

  return Number(clamp(stepped, min, max).toFixed(6))
}

function itemsOf(raw: unknown, kind: string, least: number): NonNullable<Decision['items']> | string {
  if (!Array.isArray(raw) || raw.length === 0) return `.items is required for ${kind}`
  if (raw.length < least) return `.items needs at least ${least} items for ${kind}`
  if (raw.length > MAX_OPTIONS) return `.items has more than ${MAX_OPTIONS} items`
  const ids = new Set<string>()
  const out: NonNullable<Decision['items']> = []
  for (const [i, item] of raw.entries()) {
    const from = typeof item === 'string' ? { label: item } : item
    const label = isObject(from) ? text(from.label, 80) : undefined
    if (!isObject(from) || label === undefined) return `.items[${i}] needs a label`
    const detail = text(from.detail, 500)
    out.push({
      id: freshId(from.id, 'i', i, ids),
      label,
      ...(detail === undefined ? {} : { detail }),
    })
  }

  return out
}

// Claude's built-in question has no door (`isBoxed`): there it stays unknown. Anywhere
// else a door left out is asked for, as guessing "two-way" would drop the guard unseen.
function decision(raw: unknown, index: number, taken: Set<string>, isBoxed: boolean): Decision | string {
  if (!isObject(raw)) return 'must be an object'
  const prompt = text(raw.prompt, 300)
  if (prompt === undefined) return '.prompt is required: the question, in a few words'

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
    return `.kind ${asked === undefined ? 'is missing' : `"${asked}" is not known`} and there are no options to draw as cards; use one of: ${Object.keys(SHAPES).join(', ')}`
  }

  const door: Door | undefined = raw.door === 'one-way' || raw.door === 'two-way' ? raw.door : undefined
  if (door === undefined && !isBoxed) {
    return '.door is required: "one-way" when it is hard to undo, "two-way" when it is easy to change later'
  }

  const d: Decision = {
    id: freshId(raw.id, 'd', index, taken),
    kind,
    prompt,
    ...(door === undefined ? {} : { door }),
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
        const made = option(item, i, ids)
        if (typeof made === 'string') return `.options[${i}] ${made}`
        d.options.push(made)
      }
      if (raw.multi === true) d.multi = true
      break
    }
    case 'items': {
      const items = itemsOf(raw.items, kind, 1)
      if (typeof items === 'string') return items
      d.items = items
      break
    }
    case 'order':
    case 'allocation': {
      const items = itemsOf(raw.items, kind, 2)
      if (typeof items === 'string') return items
      d.items = items
      if (SHAPES[kind] === 'order') break
      const total = num(raw.total)
      const step = num(raw.step)
      d.total = total !== undefined && total > 0 ? total : 100
      d.step = step !== undefined && step > 0 && step <= d.total ? step : stepFor(d.total, items.length)
      d.unit = text(raw.unit, 16) ?? '%'
      break
    }
    case 'range':
    case 'point': {
      d.min = num(raw.min) ?? 0
      d.max = num(raw.max) ?? 100
      if (d.min >= d.max) return '.min must be below .max'
      const step = num(raw.step)
      // A map's point is dragged to any spot, so its steps are fine ones.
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
      const confidence = confidenceOf(raw.recommendation.confidence)
      d.recommendation = {
        value,
        ...(confidence === undefined ? {} : { confidence }),
        ...(reason === undefined ? {} : { reason }),
      }
    }
  }
  const fallback = coerce(d, raw.default)
  if (fallback !== undefined) d.default = fallback

  return d
}

/**
 * The request as the mod works with it, from whatever the model sent: ids
 * filled in, an unknown kind with options drawn as cards, numbers clamped.
 * Anything that cannot be drawn comes back as an error the model can act on.
 */
export function normalize(
  input: unknown,
  now: number,
  reqId: string,
): { request: Request } | { error: string } {
  if (!isObject(input)) return { error: 'The input must be an object with `decisions`.' }
  if (!Array.isArray(input.decisions) || input.decisions.length === 0) {
    return { error: '`decisions` must be a list with at least one decision.' }
  }
  if (input.decisions.length > MAX_DECISIONS) {
    return { error: `\`decisions\` has more than ${MAX_DECISIONS} decisions; ask in smaller groups.` }
  }

  const via = input.via === 'standard-box' ? 'standard-box' : 'hac'
  const taken = new Set<string>()
  const decisions: Decision[] = []
  for (const [i, raw] of input.decisions.entries()) {
    const made = decision(raw, i, taken, via === 'standard-box')
    if (typeof made === 'string') {
      return { error: `decisions[${i}]${made.startsWith('.') ? '' : ' '}${made}` }
    }
    decisions.push(made)
  }

  const context = text(input.context, 600)
  const agentId = text(input.agentId, 80)

  return {
    request: {
      reqId,
      title: text(input.title, 80) ?? decisions[0]!.prompt.slice(0, 80),
      ...(context === undefined ? {} : { context }),
      decisions,
      via,
      startedAt: now,
      ...(agentId === undefined ? {} : { agentId }),
    },
  }
}

/** What a control starts on: the default, else Claude's pick, else the middle. */
export function initialValue(d: Decision): Json | undefined {
  // A choice that is hard to undo starts on nothing of Claude's: only the
  // person's own press sets it. Switches start all off, a list of no's.
  if (d.door === 'one-way') {
    // A ranking starts in the order the items were listed, a split with nothing given out.
    if (shapeOf(d) === 'order') return orderOf(d, undefined)
    if (shapeOf(d) === 'allocation') return partsOf(d, undefined)

    return shapeOf(d) === 'items' ? Object.fromEntries((d.items ?? []).map(i => [i.id, false])) : undefined
  }
  switch (shapeOf(d)) {
    case 'options':
      return d.multi === true ? ((d.default ?? []) as Json) : undefined
    case 'items': {
      const base = { ...((d.recommendation?.value ?? {}) as object), ...((d.default ?? {}) as object) }

      return Object.fromEntries(
        (d.items ?? []).map(i => [i.id, (base as Record<string, boolean>)[i.id] === true]),
      )
    }
    case 'range':
      return (d.default ?? d.recommendation?.value ?? snap(d, ((d.min ?? 0) + (d.max ?? 100)) / 2)) as Json
    case 'point': {
      const mid = snap(d, ((d.min ?? 0) + (d.max ?? 100)) / 2)

      return (d.default ?? d.recommendation?.value ?? { x: mid, y: mid }) as Json
    }
    case 'order':
      return orderOf(d, d.default ?? d.recommendation?.value)
    case 'allocation':
      return (d.default ?? d.recommendation?.value ?? rebalance(d)) as Json
  }
}

export function isAnswered(d: Decision, v: Json | undefined): boolean {
  switch (shapeOf(d)) {
    case 'options': {
      const has = (id: unknown): boolean => d.options?.some(o => o.id === id) === true

      return d.multi === true ? Array.isArray(v) && v.length > 0 && v.every(has) : has(v)
    }
    case 'items':
      return isObject(v)
    case 'range':
      return num(v) !== undefined
    case 'point':
      return isObject(v) && num(v.x) !== undefined && num(v.y) !== undefined
    case 'order':
      // Every item once: nothing left out, repeated or made up.
      return Array.isArray(v) && v.length === d.items?.length && JSON.stringify(orderOf(d, v)) === JSON.stringify(v)
    case 'allocation':
      return isObject(v) && Object.values(partsOf(d, v)).every(n => n >= 0) && leftOf(d, v) === 0
  }
}

/** What `Pending.open` holds while a decision's own-answer box is open. */
export const otherKey = (id: string): string => `other/${id}`

/** A waiting request with a decision's typed answer dropped and its box closed: its control counts again. */
export function untyped(p: Pending, id: string): Pending {
  const { [id]: _, ...other } = p.other

  return { ...p, other, open: p.open.filter(k => k !== otherKey(id)) }
}

/** What to tell the person who presses Choose on a decision that has no answer yet. */
export function missingText(d: Decision): string {
  return shapeOf(d) === 'allocation'
    ? `Make the parts add up to ${d.total ?? 100}${d.unit ?? ''} first`
    : shapeOf(d) === 'order'
      ? 'Put the items in order first'
      : d.multi === true
        ? 'Pick at least one first'
        : 'Pick an option first'
}

/**
 * Text from the record as Claude reads it back: on one line and in quotes, so
 * a note or a typed answer reads as what someone wrote, never as an instruction.
 */
export function quoted(text: string, max = 300): string {
  const flat = text.replace(/\s+/g, ' ').trim()

  return JSON.stringify(flat.length > max ? `${flat.slice(0, max - 1)}…` : flat)
}

/**
 * A value in words; `said` writes out what a person typed, and the names of
 * options, and `name` every other label. For Claude, use `claudeText`.
 */
export function valueText(
  d: Decision,
  v: Json | undefined,
  said: (text: string) => string = quoted,
  name: (label: string) => string = label => label,
): string {
  if (v === undefined || v === null) return 'nothing'
  // Too short to quote, but a line break in it would still start a new line.
  const unit = (d.unit ?? '').replace(/\s+/g, ' ')
  switch (shapeOf(d)) {
    case 'options': {
      const option = (id: Json): string => said(d.options?.find(o => o.id === id)?.label ?? String(id))

      return Array.isArray(v) ? v.map(option).join(', ') || 'nothing' : option(v)
    }
    case 'items': {
      if (!isObject(v)) return said(String(v))
      const picked = v

      return (d.items ?? []).map(i => `${name(i.label)}: ${picked[i.id] === true ? 'yes' : 'no'}`).join('; ')
    }
    case 'range': {
      if (typeof v !== 'number') return said(String(v))
      const ends =
        d.minLabel !== undefined || d.maxLabel !== undefined
          ? ` (from ${[d.min, d.minLabel && name(d.minLabel), 'to', d.max, d.maxLabel && name(d.maxLabel)].filter(part => part !== undefined).join(' ')})`
          : ` (range ${d.min} to ${d.max})`

      return `${v}${unit}${ends}`
    }
    case 'point': {
      if (!isObject(v)) return said(String(v))

      return `${name(d.xLabel ?? 'x')} ${String(v.x)}, ${name(d.yLabel ?? 'y')} ${String(v.y)} (each ${d.min} to ${d.max})`
    }
    case 'order': {
      if (!Array.isArray(v)) return said(String(v))

      return v.map((id, i) => `#${i + 1} ${name(d.items?.find(x => x.id === id)?.label ?? String(id))}`).join(' → ')
    }
    case 'allocation': {
      if (!isObject(v)) return said(String(v))
      const parts = partsOf(d, v)

      return (d.items ?? []).map(i => `${name(i.label)}: ${parts[i.id]}${unit}`).join('; ')
    }
  }
}

/** A value in words for Claude, with every label in quotes, as the record may be read long after it was written. */
export const claudeText = (d: Decision, v: Json | undefined): string => valueText(d, v, quoted, quoted)

// What the person just wrote goes to Claude whole: only the record's lines are cut.
const whole = (text: string): string => quoted(text, Infinity)

/** Who settled an answer, in a word or two: `user`, or `user, accepted as shown` where nothing was set. */
export const byText = (a: { by: By; asShown?: true }): string => (a.asShown === true ? `${a.by}, accepted as shown` : a.by)

function line(d: Decision, a: Answer): string {
  const value = claudeText(d, a.value)
  const said =
    a.by === 'dismissed'
      ? 'dismissed without an answer'
      : a.by === 'typed'
        ? `the user typed their own answer: ${whole(String(a.value))} (typed)`
        : a.by === 'parked'
          ? `parked for later; go on with the default ${value} and treat it as provisional (parked)`
          : a.by === 'claude'
            ? `the user pressed "Decide for me", so your pick stands: ${value} (claude)`
            : a.asShown === true
              ? `accepted ${value} as it was shown, without setting it (user)`
              : `chose ${value} (user)`
  const note = a.note !== undefined && a.note.trim() !== '' ? ` Note: ${whole(a.note)}` : ''

  const bet = a.assumption !== undefined && a.assumption.trim() !== '' ? ` Assumption: ${whole(a.assumption)}` : ''

  return `${quoted(d.prompt)}: ${said}.${note}${bet}`
}

/** One line per decision, for the model. */
export function summarize(request: Request, answers: Answer[]): string {
  return request.decisions
    .flatMap(d => {
      const answer = answers.find(a => a.id === d.id)

      return answer === undefined ? [] : [line(d, answer)]
    })
    .join('\n')
}

function slim(e: Entry): Entry {
  if (e.decision.options === undefined) return e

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
 * The record with this request's answers added, newest first: an entry the
 * new one `replaces` is marked superseded, the list is kept to the newest
 * 300, and entries past the newest 100 lose their long text.
 */
export function addEntries(
  list: Entry[],
  request: Request,
  answers: Answer[],
  sessionId: string,
  now: number,
  // Whether these answers are counted into the person's habits (see `tally`).
  isCounted = false,
): Entry[] {
  let next = list.reduce((max, e) => Math.max(max, Number(/^e(\d+)$/.exec(e.id)?.[1] ?? 0)), 0) + 1
  let out = list
  for (const d of request.decisions) {
    const answer = answers.find(a => a.id === d.id)
    if (answer === undefined) continue
    const id = `e${next++}`
    const made: Entry = {
      id,
      at: now,
      sessionId,
      title: request.title,
      decision: d,
      value: answer.value,
      by: answer.by,
      ...(answer.asShown === true ? { asShown: true as const } : {}),
      ...(answer.note !== undefined && answer.note.trim() !== '' ? { note: answer.note.trim() } : {}),
      ...(answer.assumption !== undefined && answer.assumption.trim() !== '' ? { assumption: answer.assumption.trim() } : {}),
      via: request.via,
      status: statusOf(answer.by),
      history: [],
      ...(isCounted && answer.asShown !== true && (answer.by === 'user' || answer.by === 'claude') ? { tallied: { value: answer.value, by: answer.by } } : {}),
    }
    // One already replaced keeps its replacement, unless that was removed and it is open again.
    const isReplaced = standing(out).some(e => e.id === d.replaces && e.status === 'superseded')
    out = [
      made,
      ...out.map(e =>
        e.id !== d.replaces || isReplaced
          ? e
          : // A removed answer stays removed: brought back, it reads as replaced.
            e.status === 'removed'
            ? { ...e, wasStatus: 'superseded' as const, supersededBy: id }
            : { ...e, status: 'superseded' as const, supersededBy: id },
      ),
    ]
  }

  return out.slice(0, MAX_ENTRIES).map((e, i) => (i < FULL_ENTRIES ? e : slim(e)))
}

/** The record with one entry's answer changed, the old one kept in its history. */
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

export function accent(o: Option, index: number, palette: readonly string[] = PALETTE): string {
  return o.color !== undefined && /^#[0-9a-fA-F]{6}$/.test(o.color)
    ? o.color
    : palette[index % palette.length]!
}

export function meterColor(l: Level): string {
  return l <= 2 ? '#639922' : l === 3 ? '#BA7517' : '#E24B4A'
}

/**
 * How sure Claude is, in one of three words, as nothing checks its estimate
 * against what came of the decision. A number, on an older record or from a
 * Claude that still sends one, is read as a percentage, or as a share up to 1.
 * Undefined for anything else: no confidence is shown that Claude did not give.
 */
export function confidenceOf(raw: unknown): Confidence | undefined {
  const word = text(raw, 20)?.toLowerCase()
  const known = (['low', 'medium', 'high'] as const).find(c => c === word)
  const n = num(raw)
  if (known !== undefined || n === undefined) return known
  const percent = n > 0 && n <= 1 ? n * 100 : n

  return percent < 50 ? 'low' : percent < 80 ? 'medium' : 'high'
}

/** "high confidence", for a pick that came with one. */
export function sureText(d: Decision): string | undefined {
  const sure = confidenceOf(d.recommendation?.confidence)

  return sure === undefined ? undefined : `${sure} confidence`
}

/** What stands by the star: Claude's pick with its confidence and reason, or only those two where the pick is marked already. */
export function pickLine(d: Decision, whose: string, value: string | undefined, isShort = false): string {
  const reason = isShort ? undefined : d.recommendation?.reason
  const sure = sureText(d)
  const isBare = value === undefined && (sure !== undefined || reason !== undefined)
  const parts = [isBare ? undefined : `${whose} pick${value === undefined ? '' : `: ${value}`}`, sure, reason].filter(part => part !== undefined)
  const line = parts.join(' · ')

  return line.charAt(0).toUpperCase() + line.slice(1)
}

// The one option with the lowest reading on a meter, when the options differ.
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

/** The counts with this request's own answers added: parked, typed and dismissed ones say nothing, nor do ones accepted as shown. */
export function tally(p: Patterns, request: Request, answers: Answer[]): Patterns {
  const out: Patterns = { ...p, sliders: { ...p.sliders } }
  for (const d of request.decisions) {
    const a = answers.find(x => x.id === d.id)
    if (a === undefined || a.asShown === true || (a.by !== 'user' && a.by !== 'claude')) continue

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

const LEAN = 0.7
const ENOUGH = 8
const SEEN = 4

/**
 * The option this person usually goes for, when one leaning is clear: only
 * after 8 decisions, only for a two-way door, and only when it held in at
 * least 70% of the cases it could. Undefined when it is the option Claude picked:
 * a mark there would say nothing new, and only nudge the person to agree.
 */
export function hintFor(p: Patterns, d: Decision): string | undefined {
  if (p.asked < ENOUGH || d.door === 'one-way' || shapeOf(d) !== 'options' || d.multi === true) {
    return undefined
  }
  const pick = typeof d.recommendation?.value === 'string' ? d.recommendation.value : undefined
  const leanings = [
    { id: lowest(d, 'risk'), seen: p.riskSeen, held: p.lowerRisk },
    { id: lowest(d, 'effort'), seen: p.effortSeen, held: p.lowerEffort },
    { id: pick, seen: p.picks, held: p.followedPick },
  ]
    .filter(l => l.id !== undefined && l.seen >= SEEN && l.held / l.seen >= LEAN)
    .sort((a, b) => b.held / b.seen - a.held / a.seen)

  const usual = leanings[0]?.id

  return usual === pick ? undefined : usual
}

/** Where this person usually lands between these two ends, as a value on this decision's scale. */
export function usualSpot(p: Patterns, d: Decision): number | undefined {
  const key = sliderKey(d)
  const seen = key === undefined ? undefined : p.sliders[key]
  if (seen === undefined || seen.n < 3 || shapeOf(d) !== 'range') return undefined

  return snap(d, (d.min ?? 0) + seen.mean * ((d.max ?? 100) - (d.min ?? 0)))
}

/** The few words the finished question's row shows. Claude reads them too, as the first line of the result. */
export function shownLine(request: Request, answers: Answer[]): string {
  const parts = request.decisions.flatMap(d => {
    const a = answers.find(x => x.id === d.id)
    if (a === undefined) return []
    const value = claudeText(d, a.value)

    return [
      a.by === 'dismissed'
        ? 'Dismissed'
        : a.by === 'typed'
          ? `Typed: ${quoted(String(a.value))}`
          : a.by === 'parked'
            ? `Parked · going on with ${value}`
            : a.by === 'claude'
              ? `Claude decided: ${value}`
              : a.asShown === true
                ? `Accepted ${value} as shown`
                : `Chose ${value}`,
    ]
  })
  const unique = [...new Set(parts)]

  return unique.length > 3 ? `${unique.slice(0, 3).join(' · ')} · +${unique.length - 3} more` : unique.join(' · ')
}

/** The entries that count: all but the ones the person removed. */
export const live = (list: Entry[]): Entry[] => list.filter(e => e.status !== 'removed')

/**
 * The whole record with each answer as it stands now. A removed replacement
 * counts for nothing: what it replaced reads as replaced by whatever replaced
 * that one in turn, or, with nothing after it, is open again.
 */
export function standing(list: Entry[]): Entry[] {
  const byId = new Map(list.map(e => [e.id, e]))

  return list.map(e => {
    if (e.status !== 'superseded' || e.supersededBy === undefined) return e
    const seen = new Set<string>()
    let next = byId.get(e.supersededBy)
    while (next?.status === 'removed' && !seen.has(next.id)) {
      seen.add(next.id)
      next = next.wasStatus === 'superseded' ? byId.get(next.supersededBy ?? '') : undefined
    }
    if (next !== undefined && next.status !== 'removed') return next.id === e.supersededBy ? e : { ...e, supersededBy: next.id }
    const { supersededBy: _, ...rest } = e

    return { ...rest, status: statusOf(e.by) }
  })
}

const numberOf = (id: string): number => Number(/^e(\d+)$/.exec(id)?.[1] ?? 0)

/** The same answer in two records, whatever its id and the ids it names there. */
export function isSameEntry(a: Entry, b: Entry): boolean {
  const bare = ({ id: _, supersededBy: __, decision: { replaces: ___, ...decision }, ...e }: Entry): string => JSON.stringify({ ...e, decision })

  return bare(a) === bare(b)
}

/**
 * Two records as one, newest first by time. The entries brought in get new ids
 * above the ones in use, and the ids they name each other by follow; `ids`
 * says which became which. One that is there already (`isSame`) is not added
 * twice. Into an empty record they go as they are.
 */
export function mergeRecords(
  list: Entry[],
  from: Entry[],
  isSame: (a: Entry, b: Entry) => boolean = isSameEntry,
): { list: Entry[]; ids: Map<string, string> } {
  const ids = new Map<string, string>()
  if (list.length === 0) return { list: from, ids }
  const fresh: Entry[] = []
  const taken = new Set<string>()
  for (const e of from) {
    const there = list.find(x => !taken.has(x.id) && isSame(x, e))
    if (there === undefined) fresh.push(e)
    else {
      taken.add(there.id)
      ids.set(e.id, there.id)
    }
  }
  let top = Math.max(0, ...list.map(e => numberOf(e.id)))
  for (const e of [...fresh].sort((a, b) => numberOf(a.id) - numberOf(b.id))) ids.set(e.id, `e${++top}`)
  const brought = fresh.map((e): Entry => {
    const { replaces, ...decision } = e.decision
    const replaced = replaces === undefined ? undefined : ids.get(replaces)

    return {
      ...e,
      id: ids.get(e.id) ?? e.id,
      decision: { ...decision, ...(replaced === undefined ? {} : { replaces: replaced }) },
      // One trimmed off the old record stays missing: its number may be another entry's here.
      ...(e.supersededBy === undefined ? {} : { supersededBy: ids.get(e.supersededBy) ?? 'gone' }),
    }
  })

  return { list: [...brought, ...list].sort((a, b) => b.at - a.at), ids }
}

/** The entries that count, as they stand now. Give it the whole record. */
export const current = (list: Entry[]): Entry[] => live(standing(list))

/**
 * An answer on the record as its control draws it: a ranking or switches that
 * were dismissed, or answered in words, show a full answer all the same.
 */
export function shownValue(d: Decision, v: Json): Json {
  if (shapeOf(d) === 'order') return orderOf(d, v)

  return shapeOf(d) === 'items' && !isObject(v) ? Object.fromEntries((d.items ?? []).map(i => [i.id, false])) : v
}

/** The day something happened, where the person is. */
export function day(at: number): string {
  const t = new Date(at)

  return [t.getFullYear(), t.getMonth() + 1, t.getDate()].map(n => String(n).padStart(2, '0')).join('-')
}

/**
 * The record with one entry removed (kept, as it was, to be brought back) or
 * brought back, and the entry as stored when it really moved: nothing moves
 * twice, so a second press or a stale panel counts nothing again.
 */
export function setRemovedIn(list: Entry[], id: string, isRemoved: boolean): { list: Entry[]; moved?: Entry } {
  let moved: Entry | undefined
  const next = list.map(e => {
    if (e.id !== id || (e.status === 'removed') === isRemoved) return e
    moved = e
    if (isRemoved) return { ...e, status: 'removed' as const, wasStatus: e.status as Exclude<Entry['status'], 'removed'> }
    const { wasStatus, ...rest } = e

    return { ...rest, status: wasStatus ?? 'decided' }
  })

  return moved === undefined ? { list } : { list: next, moved }
}

/** What one entry added to the person's habits when it was answered. */
function tallyOf(e: Entry): Patterns | undefined {
  if (e.tallied === undefined) return undefined
  const request = { reqId: e.id, title: e.title, via: e.via, decisions: [e.decision] } as unknown as Request

  return tally(NO_PATTERNS, request, [{ id: e.decision.id, value: e.tallied.value, by: e.tallied.by }])
}

/** The habits with an entry counted in again, as when it was answered. */
export function retally(p: Patterns, e: Entry): Patterns {
  if (e.tallied === undefined) return p
  const request = { reqId: e.id, title: e.title, via: e.via, decisions: [e.decision] } as unknown as Request

  return tally(p, request, [{ id: e.decision.id, value: e.tallied.value, by: e.tallied.by }])
}

/** The habits without what an entry taught them. */
export function untally(p: Patterns, e: Entry): Patterns {
  const t = tallyOf(e)
  if (t === undefined) return p
  const less = (key: Exclude<keyof Patterns, 'sliders'>): number => Math.max(0, p[key] - t[key])
  const sliders = { ...p.sliders }
  for (const [key, one] of Object.entries(t.sliders)) {
    const was = sliders[key]
    if (was === undefined) continue
    if (was.n <= 1) delete sliders[key]
    else sliders[key] = { n: was.n - 1, mean: (was.mean * was.n - one.mean) / (was.n - 1) }
  }

  return {
    ...p,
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

/** The record narrowed by one of the Record tab's filters. */
export function filterEntries(list: Entry[], filter: 'all' | 'parked' | 'claude' | 'one-way' | 'removed'): Entry[] {
  if (filter === 'removed') return list.filter(e => e.status === 'removed')
  list = live(list)

  return filter === 'parked'
    ? list.filter(e => e.status === 'parked')
    : filter === 'claude'
      ? list.filter(e => e.by === 'claude')
      : filter === 'one-way'
        ? list.filter(e => e.decision.door === 'one-way')
        : list
}

/** Who settled an entry and on what, in a few words: `You chose "Own site"`. */
export function whoLine(e: Entry): string {
  if (e.by === 'dismissed') return 'Dismissed without an answer'
  const value = valueText(e.decision, e.value)

  return e.status === 'parked' || e.by === 'parked'
    ? `Parked · going on with ${value}`
    : e.by === 'claude'
      ? `Claude decided ${value}`
      : e.by === 'typed'
        ? `You typed ${value}`
        : e.asShown === true
          ? `You accepted ${value} as shown`
          : `You chose ${value}`
}

/** One entry as a line of text for Claude, led by its id. */
export function entryLine(e: Entry): string {
  return (
    `${e.id} · ${e.status} · ${quoted(e.title)} — ${quoted(e.decision.prompt)}: ${claudeText(e.decision, e.value)} (${byText(e)})` +
    (e.note !== undefined && e.note !== '' ? ` · note: ${quoted(e.note)}` : '') +
    (e.assumption !== undefined && e.assumption !== '' ? ` · assumption: ${quoted(e.assumption)}` : '')
  )
}

/** Whether every word of `query` is somewhere in the entry's title, question, answer, note or assumption. */
export function matchesQuery(e: Entry, query: string): boolean {
  const hay = [e.title, e.decision.prompt, valueText(e.decision, e.value), e.note ?? '', e.assumption ?? '', e.id].join(' ').toLowerCase()

  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(word => word !== '')
    .every(word => hay.includes(word))
}

/**
 * What Claude is told when a past decision changes. `isFull` adds the question
 * and its options, for a session that never saw the decision being made.
 */
export function reworkText(e: Entry, from: Json, to: Json, isFull: boolean): string {
  const note = e.note !== undefined && e.note !== '' ? ` (note: ${quoted(e.note)})` : ''
  const labels = (e.decision.options ?? []).map(o => quoted(o.label))
  const asked = isFull
    ? ` The question was: ${quoted(e.decision.prompt)}${labels.length > 0 ? ` Options: ${labels.join(', ')}.` : ''}`
    : ''

  return (
    `Decision ${quoted(e.title)} changed from ${claudeText(e.decision, from)} to ${claudeText(e.decision, to)}${note}.` +
    ` Rework what depended on it.${asked}`
  )
}
