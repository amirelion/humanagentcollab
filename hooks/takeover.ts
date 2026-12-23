import type { Answer, Decision, Request } from '../types'
import { isAnswered, orderOf, partsOf, rebalance, shapeOf, snap } from './model'

// Claude's built-in question tool, as far as the mod reads it.
type Question = {
  question: string
  header?: string
  multiSelect?: boolean
  kind?: string
  options: { label: string; description?: string; preview?: string }[]
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)

function questionsOf(input: unknown): Question[] | undefined {
  if (!isObject(input) || !Array.isArray(input.questions) || input.questions.length === 0) return undefined
  const out: Question[] = []
  for (const q of input.questions) {
    if (!isObject(q) || typeof q.question !== 'string' || q.question.trim() === '') return undefined
    // Only a choice between options is drawn; a text or number question is the box's own.
    if (q.kind !== undefined && q.kind !== 'choice') return undefined
    if (!Array.isArray(q.options) || q.options.length < 2) return undefined
    if (!q.options.every(o => isObject(o) && typeof o.label === 'string' && o.label.trim() !== '')) return undefined
    out.push(q as unknown as Question)
  }

  return out
}

/**
 * A call of the built-in question tool as a `decide` input: one cards
 * decision per question. Undefined when any question is not a plain choice,
 * so the built-in box keeps it.
 */
export function fromAsk(input: unknown): Record<string, unknown> | undefined {
  const questions = questionsOf(input)
  if (questions === undefined) return undefined

  return {
    title: questions[0]!.header?.trim() || 'Claude asks',
    via: 'standard-box',
    decisions: questions.map(q => ({
      kind: 'cards',
      prompt: q.question,
      ...(q.multiSelect === true ? { multi: true } : {}),
      options: q.options.map(o => ({
        label: o.label,
        ...(typeof o.description === 'string' ? { summary: o.description } : {}),
        ...(typeof o.preview === 'string' ? { detail: o.preview } : {}),
      })),
    })),
  }
}

// Said for one question of several: when all are dismissed, the call itself is refused.
const DISMISSED_ONE = 'No answer: the user dismissed this question. Do not ask it again unless they bring it up.'

/**
 * The built-in tool's own result for these answers: each question's text to
 * the label picked (several joined with ", "), or to what the person typed.
 * Decisions are matched to questions by position (`d1` is the first).
 */
export function toAskResult(
  input: unknown,
  answers: Answer[],
): { questions: unknown[]; answers: Record<string, string>; annotations?: Record<string, { notes: string }> } {
  const questions = questionsOf(input) ?? []
  const out: Record<string, string> = {}
  questions.forEach((q, i) => {
    const a = answers[i]
    if (a === undefined) return
    const label = (id: unknown): string => {
      const at = typeof id === 'string' ? Number(/^o(\d+)$/.exec(id)?.[1] ?? 0) - 1 : -1

      return q.options[at]?.label ?? String(id)
    }
    out[q.question] =
      a.by === 'dismissed'
        ? DISMISSED_ONE
        : a.by === 'typed'
          ? String(a.value)
          : Array.isArray(a.value)
            ? a.value.map(label).join(', ')
            : label(a.value)
  })

  // A note the person added goes back the way the box's own notes do: by question.
  const noted = questions.flatMap((q, i) => {
    const note = answers[i]?.note

    return note === undefined || note === '' ? [] : [[q.question, { notes: note }] as const]
  })

  return {
    questions: (input as { questions: unknown[] }).questions,
    answers: out,
    ...(noted.length > 0 ? { annotations: Object.fromEntries(noted) } : {}),
  }
}

/**
 * Answers the built-in box gave by itself, the person away from the keyboard,
 * as parked ones: they are not the person's and teach nothing of their ways.
 */
export function unlessAway(result: unknown, answers: Answer[]): Answer[] {
  const ms = isObject(result) && typeof result.afkTimeoutMs === 'number' ? result.afkTimeoutMs : undefined
  if (ms === undefined) return answers
  const note = `The question answered itself after ${Math.max(1, Math.round(ms / 60_000))} min while you were away. Change it if it is wrong.`

  return answers.map(a => ({ ...a, by: 'parked' as const, note: a.note === undefined ? note : `${a.note} (${note})` }))
}

/**
 * True for the note the engine puts in a box's answer when the person sent a
 * message instead of answering: nobody's answer, never text they typed.
 */
export const isWrittenInstead = (said: unknown): boolean =>
  typeof said === 'string' && /^\[User did not answer\b/.test(said.trim())

/**
 * The built-in box's own answers as the mod's, for the record: a label picked
 * becomes that option, anything else is what the person typed.
 */
export function fromAskResult(input: unknown, result: unknown): Answer[] {
  const questions = questionsOf(input) ?? []
  const given = isObject(result) && isObject(result.answers) ? result.answers : {}

  return questions.flatMap((q, i): Answer[] => {
    const said = given[q.question]
    if (typeof said !== 'string' || said === '' || isWrittenInstead(said)) return []
    const idOf = (label: string): string | undefined => {
      const at = q.options.findIndex(o => o.label === label.trim())

      return at < 0 ? undefined : `o${at + 1}`
    }
    const one = idOf(said)
    if (one !== undefined) return [{ id: `d${i + 1}`, value: q.multiSelect === true ? [one] : one, by: 'user' as const }]
    const many = said.split(',').map(idOf)
    if (q.multiSelect === true && many.every(id => id !== undefined)) {
      return [{ id: `d${i + 1}`, value: many as string[], by: 'user' as const }]
    }

    return [{ id: `d${i + 1}`, value: said, by: 'typed' as const }]
  })
}

// One question as `$.ui.ask` takes it: the engine's own dialog, labels only.
export type BoxQuestion = { question: string; header: string; multiSelect: boolean; options: string[]; descriptions: string[] }

// One question as the built-in AskUserQuestion tool takes it.
export type AskQuestion = { question: string; header: string; multiSelect: boolean; options: { label: string; description: string }[] }

/**
 * A request as input for the built-in AskUserQuestion tool, for Claude to
 * call where HAC cannot draw (a phone, the web): the questions of
 * `toAsk`, each option with a line under it. Undefined where `toAsk` is.
 */
export function toAskInput(request: Request): AskQuestion[] | undefined {
  return toAsk(request)?.map(q => ({
    question: q.question,
    header: q.header,
    multiSelect: q.multiSelect,
    options: q.options.map((label, i) => ({ label, description: q.descriptions[i] ?? label })),
  }))
}

/**
 * The built-in tool's answers to the questions of `toAskInput(request)`, which
 * it keys by each question's text, as the request's own answers.
 */
export function fromHandedAsk(request: Request, result: unknown): Answer[] {
  const given = isObject(result) && isObject(result.answers) ? result.answers : {}
  const questions = toAsk(request) ?? []
  const said: Record<string, unknown> = {}
  request.decisions.forEach((d, i) => {
    const q = questions[i]
    if (q !== undefined && typeof given[q.question] === 'string') said[d.prompt] = given[q.question]
  })

  const answers = fromBox(request, { answers: said })
  // A note typed in the built-in box rides on the first answer, as one typed in the panel does.
  const notes = isObject(result) && isObject(result.annotations) ? Object.values(result.annotations) : []
  const note = notes.map(n => (isObject(n) && typeof n.notes === 'string' ? n.notes.trim() : '')).find(n => n !== '')

  return note === undefined ? answers : answers.map((a, i) => (i === 0 ? { ...a, note } : a))
}

const num = (n: number): string => String(Number(n.toFixed(4)))

// Up to four values along a scale, its ends included.
function stopsOf(d: Decision): number[] {
  const [min, max] = [d.min ?? 0, d.max ?? 100]

  const stops = [...new Set([0, 1, 2, 3].map(i => snap(d, min + (i * (max - min)) / 3)))]
  // Claude's pick is always one of them: it takes the place of the stop nearest to it.
  const pick = d.recommendation?.value
  if (typeof pick === 'number' && !stops.includes(pick) && stops.length > 2) {
    const inner = stops.slice(1, -1)
    const nearest = inner.reduce((best, s) => (Math.abs(s - pick) < Math.abs(best - pick) ? s : best), inner[0]!)
    stops[stops.indexOf(nearest)] = snap(d, pick)
  }

  return [...new Set(stops)].sort((a, b) => a - b)
}

// The four corners of a 2x2 map, as the dialog names them and the point each stands for.
function cornersOf(d: Decision): { label: string; value: { x: number; y: number } }[] {
  const [min, max] = [d.min ?? 0, d.max ?? 100]
  const [x, y] = [d.xLabel ?? 'across', d.yLabel ?? 'up']
  const [low, high] = [min + (max - min) / 4, min + ((max - min) * 3) / 4]

  return [
    { label: `More ${x}, more ${y}`, value: { x: high, y: high } },
    { label: `More ${x}, less ${y}`, value: { x: high, y: low } },
    { label: `Less ${x}, more ${y}`, value: { x: low, y: high } },
    { label: `Less ${x}, less ${y}`, value: { x: low, y: low } },
  ]
}

// A ranking as a question box can take it: the items' numbers in the question's
// own list, first to last, such as `2, 1, 3`.
const orderLabel = (d: Decision, order: string[]): string =>
  order.map(id => (d.items ?? []).findIndex(i => i.id === id) + 1).join(', ')

// The ready-made orders offered: Claude's pick, then the list as it stands, and
// the list reversed only where there would be nothing to pick between.
function ordersOf(d: Decision): string[][] {
  const listed = orderOf(d, undefined)
  const pick = d.recommendation?.value
  const all = [...(pick === undefined ? [] : [orderOf(d, pick)]), listed]
  const distinct = all.filter((o, i) => all.findIndex(x => x.join() === o.join()) === i)

  return distinct.length > 1 ? distinct : [...distinct, [...listed].reverse()]
}

// An order as the person typed it: every item once, by number or by name.
// Anything short of that is their own words, not a ranking made up for them.
function readOrder(d: Decision, said: string): string[] | undefined {
  const items = d.items ?? []
  const text = said.trim()
  const words = /[,;>→\n]/.test(text)
    ? text.split(/[,;>→\n]+/)
    : /^\d+$/.test(text) && items.length <= 9
      ? text.split('')
      : text.split(/\s+/)
  const order = words
    .map(w => w.trim().replace(/^#(?=\d)/, ''))
    .filter(w => w !== '')
    .map(w => (/^\d+$/.test(w) ? items[Number(w) - 1] : undefined)?.id ?? items.find(i => i.label.toLowerCase() === w.toLowerCase())?.id ?? '')

  return isAnswered(d, order) ? order : undefined
}

// A split as a question box can take it: each item's part in the list's order.
const splitLabel = (d: Decision, parts: Record<string, number>): string =>
  (d.items ?? []).map(i => `${num(parts[i.id] ?? 0)}${d.unit ?? ''}`).join(' / ')

// The ready-made splits offered, at most four: Claude's pick, equal shares, and
// most of it to one of the first two. A total too small to share out that way
// is offered whole to one of them.
function splitsOf(d: Decision): { parts: Record<string, number>; says: string }[] {
  const items = d.items ?? []
  const pick = d.recommendation?.value
  const even = rebalance(d)
  const leaning = (id: string, share: number): Record<string, number> =>
    rebalance(d, Object.fromEntries(items.map(i => [i.id, i.id === id ? share : (1 - share) / (items.length - 1)])))
  const all = [
    ...(pick === undefined ? [] : [{ parts: partsOf(d, pick), says: 'Split as Claude would' }]),
    { parts: even, says: new Set(Object.values(even)).size === 1 ? 'Split evenly' : `As even as steps of ${num(d.step ?? 5)} allow` },
    ...items.slice(0, 2).map(i => ({ parts: leaning(i.id, 0.6), says: `Most to ${i.label}` })),
    ...items.slice(0, 2).map(i => ({ parts: leaning(i.id, 1), says: `All to ${i.label}` })),
  ]
  const distinct = all.filter((s, i) => all.findIndex(x => splitLabel(d, x.parts) === splitLabel(d, s.parts)) === i)
  const shared = distinct.filter(s => !s.says.startsWith('All to '))

  return (shared.length > 1 ? shared : distinct).slice(0, 4)
}

// A split as the person typed it, such as `50 / 30 / 20`: a number for each
// item, adding up to the total. One that misses it is kept as their own words.
function readSplit(d: Decision, said: string): Record<string, number> | undefined {
  const items = d.items ?? []
  const bare = (d.unit ?? '') === '' ? said : said.split(d.unit!).join(' ')
  // Between slashes a comma can only be one in a number, as in 5,000.
  const words = bare.includes('/') ? bare.replace(/(\d),(?=\d{3}\b)/g, '$1').split('/') : bare.split(/[,;\s]+/)
  const numbers = words.map(w => w.trim()).filter(w => w !== '')
  if (numbers.length !== items.length || !numbers.every(w => /^\d+(\.\d+)?$/.test(w))) return undefined
  const parts = Object.fromEntries(items.map((item, i) => [item.id, Number(numbers[i])]))

  return isAnswered(d, parts) ? parts : undefined
}

// One decision as a question box can ask it: its labels, a line under each
// label for a box that shows one, and what to say beside the question because
// the engine's own dialog shows labels alone. Undefined when it cannot.
function boxed(d: Decision): { options: string[]; descriptions: string[]; notes: string[]; multiSelect: boolean } | undefined {
  const pick = d.recommendation?.value
  const shape = shapeOf(d)
  const mine = "★ Claude's pick. "
  if (shape === 'items') {
    const items = d.items ?? []
    if (items.length < 1 || items.length > 4 || items.some(i => i.label.includes(','))) return undefined
    const yes = isObject(pick) ? items.filter(i => pick[i.id] === true).map(i => `"${i.label}"`) : []
    // One switch alone is a plain yes or no.
    if (items.length === 1) {
      const said = isObject(pick) && typeof pick[items[0]!.id] === 'boolean' ? pick[items[0]!.id] : undefined

      return {
        options: ['Yes', 'No'],
        descriptions: [`${said === true ? mine : ''}${items[0]!.detail ?? `Turn on: ${items[0]!.label}`}`, `${said === false ? mine : ''}Leave it off`],
        notes: said === undefined ? [] : [`Claude's pick: ${said === true ? 'Yes' : 'No'}`],
        multiSelect: false,
      }
    }

    return {
      options: items.map(i => i.label),
      descriptions: items.map(i => `${isObject(pick) && pick[i.id] === true ? mine : ''}${i.detail ?? 'Tick for yes'}`),
      notes: ['tick each yes; the rest are no', ...(yes.length > 0 ? [`Claude's pick: yes to ${yes.join(', ')}`] : [])],
      multiSelect: true,
    }
  }
  if (shape === 'range') {
    const unit = d.unit ?? ''
    const end = (n: number, label?: string): string => `${num(n)}${unit}${label === undefined ? '' : ` ${label}`}`
    const stops = stopsOf(d)

    return {
      options: stops.map(n => `${num(n)}${unit}`),
      descriptions: stops.map(
        (n, i) =>
          `${n === pick ? mine : ''}${
            i === 0
              ? `Lowest${d.minLabel === undefined ? '' : `: ${d.minLabel}`}`
              : i === stops.length - 1
                ? `Highest${d.maxLabel === undefined ? '' : `: ${d.maxLabel}`}`
                : 'In between'
          }`,
      ),
      notes: [
        `from ${end(d.min ?? 0, d.minLabel)} to ${end(d.max ?? 100, d.maxLabel)}`,
        ...(typeof pick === 'number' ? [`Claude's pick: ${num(pick)}${unit}`] : []),
        'pick one, or type a number',
      ],
      multiSelect: false,
    }
  }
  if (shape === 'point') {
    const corners = cornersOf(d)

    return {
      options: corners.map(c => c.label),
      descriptions: corners.map(c => `${d.xLabel ?? 'Across'} ${num(c.value.x)}, ${d.yLabel ?? 'Up'} ${num(c.value.y)}`),
      notes: [],
      multiSelect: false,
    }
  }
  if (shape === 'order') {
    const items = d.items ?? []
    const orders = ordersOf(d)
    const picked = pick === undefined ? undefined : orderLabel(d, orderOf(d, pick))
    const listed = orderLabel(d, orderOf(d, undefined))

    return {
      options: orders.map(o => orderLabel(d, o)),
      descriptions: orders.map(o => {
        const label = orderLabel(d, o)

        return `${label === picked ? mine : ''}${label === listed ? 'As listed: ' : ''}${o.map(id => items.find(i => i.id === id)!.label).join(' → ')}`
      }),
      notes: [
        items.map((item, i) => `${i + 1}. ${item.label}`).join(' · '),
        ...(picked === undefined ? [] : [`Claude's pick: ${picked}`]),
        `pick an order, or type your own, such as ${orderLabel(d, [...orderOf(d, undefined)].reverse())}`,
      ],
      multiSelect: false,
    }
  }
  if (shape === 'allocation') {
    const splits = splitsOf(d)
    const picked = pick === undefined ? undefined : splitLabel(d, partsOf(d, pick))

    return {
      options: splits.map(s => splitLabel(d, s.parts)),
      descriptions: splits.map(s => (splitLabel(d, s.parts) === picked ? `${mine}${s.says}` : s.says)),
      notes: [
        `${(d.items ?? []).map(i => i.label).join(' / ')}, adding up to ${num(d.total ?? 100)}${d.unit ?? ''}`,
        ...(picked === undefined ? [] : [`Claude's pick: ${picked}`]),
        'pick a split, or type your own in the same order',
      ],
      multiSelect: false,
    }
  }
  const options = d.options ?? []
  const risky = options.filter(o => o.risky === true).map(o => `"${o.label}"`)
  const picked = options.find(o => o.id === pick)

  return {
    options: options.map(o => o.label),
    descriptions: options.map(
      o => `${o.risky === true ? '⚠ Risky. ' : ''}${o.id === pick ? mine : ''}${o.summary ?? o.detail ?? o.label}`,
    ),
    notes: [
      ...(risky.length > 0 ? [`⚠ risky: ${risky.join(', ')}`] : []),
      ...(picked !== undefined ? [`Claude's pick: "${picked.label}"`] : []),
    ],
    multiSelect: d.multi === true,
  }
}

/**
 * A request as questions for the engine's own dialog (`$.ui.ask`), one per
 * decision in the request's order, for when HAC has nowhere to draw:
 * cards as their labels, switches as a tick list, a scale as a few stops, a
 * 2x2 map as its four corners, a ranking as a numbered list with an order to
 * type, a split as a few ready-made ones. Undefined unless the dialog can ask all of
 * it: at most four decisions, each with two to four distinct labels (one to
 * four for switches).
 */
export function toAsk(request: Request): BoxQuestion[] | undefined {
  if (request.decisions.length > 4) return undefined
  const out: BoxQuestion[] = []
  for (const d of request.decisions) {
    const b = boxed(d)
    if (b === undefined || b.options.length > 4 || b.options.length < 2) return undefined
    if (new Set(b.options).size !== b.options.length) return undefined
    const notes = [...b.notes, ...(d.door === 'one-way' ? ['one-way door, hard to undo'] : [])]
    out.push({
      question: notes.length > 0 ? `${d.prompt} (${notes.join(' · ')})` : d.prompt,
      header: request.title.slice(0, 12),
      multiSelect: b.multiSelect,
      options: b.options,
      descriptions: b.descriptions,
    })
  }
  if (new Set(request.decisions.map(d => d.prompt)).size !== out.length) return undefined

  return out
}

/**
 * The box's answers to `toAsk(request)` as the request's own: a label picked
 * is the value it stands for, a number typed for a scale is that number, an
 * order or a split typed whole is that order or split, and
 * anything else is what the person typed. A decision the box gave no answer
 * for is left out.
 */
export function fromBox(request: Request, result: unknown): Answer[] {
  const given = isObject(result) && isObject(result.answers) ? result.answers : {}

  return request.decisions.flatMap((d): Answer[] => {
    const said = given[d.prompt]
    if (typeof said !== 'string' || isWrittenInstead(said)) return []
    const shape = shapeOf(d)
    const typed: Answer[] = [{ id: d.id, value: said, by: 'typed' }]
    if (shape === 'items') {
      const items = d.items ?? []
      if (items.length === 1) {
        const yes = said.trim() === 'Yes' || said.trim() === items[0]!.label
        if (!yes && said.trim() !== 'No' && said.trim() !== '') return typed

        return [{ id: d.id, value: { [items[0]!.id]: yes }, by: 'user' }]
      }
      const ticked = said.split(',').map(s => s.trim()).filter(s => s !== '')
      if (!ticked.every(label => items.some(i => i.label === label))) return typed

      return [{ id: d.id, value: Object.fromEntries(items.map(i => [i.id, ticked.includes(i.label)])), by: 'user' }]
    }
    if (said.trim() === '') return []
    if (shape === 'range') {
      const unit = d.unit ?? ''
      const stop = stopsOf(d).find(n => `${num(n)}${unit}` === said.trim())
      const text = unit !== '' && said.trim().endsWith(unit) ? said.trim().slice(0, -unit.length) : said.trim()
      const n = stop ?? (/^-?\d+(\.\d+)?$/.test(text.trim()) ? Number(text) : undefined)

      return n === undefined ? typed : [{ id: d.id, value: snap(d, n), by: 'user' }]
    }
    if (shape === 'point') {
      const corner = cornersOf(d).find(c => c.label === said.trim())

      return corner === undefined ? typed : [{ id: d.id, value: corner.value, by: 'user' }]
    }
    if (shape === 'order' || shape === 'allocation') {
      // A split offered is matched by its label first: a label rounds, and may miss the total when read back.
      const value =
        shape === 'order' ? readOrder(d, said) : (splitsOf(d).find(s => splitLabel(d, s.parts) === said.trim())?.parts ?? readSplit(d, said))

      return value === undefined ? typed : [{ id: d.id, value, by: 'user' }]
    }
    const idOf = (label: string): string | undefined => (d.options ?? []).find(o => o.label === label.trim())?.id
    const one = idOf(said)
    if (one !== undefined) return [{ id: d.id, value: d.multi === true ? [one] : one, by: 'user' }]
    const many = said.split(',').map(idOf)
    if (d.multi === true && many.every(id => id !== undefined)) {
      return [{ id: d.id, value: many as string[], by: 'user' }]
    }

    return typed
  })
}
