import { ICON_NAMES } from './icons'
import { SHAPES } from './model'

const option = {
  type: 'object',
  required: ['label'],
  properties: {
    id: { type: 'string', description: 'Optional short id; one is given when left out.' },
    label: { type: 'string', description: 'At most 4 words.' },
    icon: { type: 'string', description: `The name that fits the option's meaning best, a different one for each option: ${ICON_NAMES.join(', ')}.` },
    color: { type: 'string', description: 'Optional #RRGGBB accent; a palette color is used when left out.' },
    summary: { type: 'string', description: 'At most 10 words: what this option means.' },
    detail: { type: 'string', description: 'The full reasoning, a few sentences. Shown when the person opens the card.' },
    meters: {
      type: 'object',
      description: 'Trade-offs from 1 (low) to 5 (high). Give only the ones that differ between options.',
      properties: { effort: { type: 'number' }, cost: { type: 'number' }, risk: { type: 'number' } },
    },
    risky: { type: 'boolean', description: 'True for the dangerous option. It is marked at every text level.' },
  },
}

/** The input of `decide`, as the model is told it. */
export const DECIDE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  required: ['title', 'decisions'],
  properties: {
    title: { type: 'string', description: 'A few words naming what is being decided.' },
    context: { type: 'string', description: 'One or two sentences of background shown above the decisions.' },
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
            description: `Which control to draw: ${Object.keys(SHAPES).join(', ')}. Left out, it follows what you supply (options: cards; items: switches; min and max: slider), so name rank and allocate yourself.`,
          },
          prompt: { type: 'string', description: 'The question, in a few words.' },
          detail: { type: 'string', description: 'Optional: what the person should know before choosing.' },
          door: {
            type: 'string',
            enum: ['one-way', 'two-way'],
            description: 'Always say which. one-way: hard to undo, so only the person can settle it. two-way: easy to change later. When in doubt, one-way.',
          },
          recommendation: {
            type: 'object',
            description: 'Your pick: `value` as the control gives it (an option label or id; a list for multi; a number; {x, y}; {itemId: true|false} for switches; a list of item ids or exact labels, first to last, for rank (one that fits no item drops the pick); {itemId: number} adding up to `total` for allocate, or it is dropped).',
            properties: { value: {}, confidence: { type: 'string', enum: ['low', 'medium', 'high'], description: 'How sure you are of this pick. Leave it out when you cannot tell.' }, reason: { type: 'string', description: 'One line.' } },
          },
          default: { description: 'What you will go on with if the person parks this decision. Same form as recommendation.value.' },
          replaces: { type: 'string', description: 'The record id (e12) of an earlier decision this one reopens.' },
          options: { type: 'array', items: option, description: 'For cards: 2 to 6 options.' },
          multi: { type: 'boolean', description: 'For cards: several options may be picked.' },
          items: {
            type: 'array',
            description: 'For switches: the yes/no calls. For rank: the 2 to 12 things to put in order. For allocate: the 2 to 12 buckets that share the total.',
            items: { type: 'object', required: ['label'], properties: { id: { type: 'string' }, label: { type: 'string' }, detail: { type: 'string' } } },
          },
          min: { type: 'number' },
          max: { type: 'number' },
          step: { type: 'number', description: 'How much one press changes. Left out: a tenth of a slider or dial; for allocate, 5 for a total of 100 and a round step that fits any other total, which can be a fraction, so give 1 for things that cannot be cut up.' },
          total: { type: 'number', description: 'For allocate: what the parts must add up to; default 100.' },
          unit: { type: 'string', description: 'Shown after the number: %, h, $. For allocate it is % when left out, so give it with any other total.' },
          minLabel: { type: 'string', description: 'What the low end means.' },
          maxLabel: { type: 'string', description: 'What the high end means.' },
          xLabel: { type: 'string', description: 'For map2x2: the horizontal axis.' },
          yLabel: { type: 'string', description: 'For map2x2: the vertical axis.' },
        },
      },
    },
  },
}

const color = (what: string): Record<string, unknown> => ({ type: 'string', description: `${what}, as #RRGGBB.` })

export const LOOK_SCHEMA: Record<string, unknown> = {
  type: 'object',
  required: ['name'],
  properties: {
    name: { type: 'string', description: 'A short name for the look (up to 24 letters, digits or spaces). An existing name of theirs is updated.' },
    base: { type: 'string', enum: ['light', 'dark', 'colorful'], description: 'The built-in look to start from; left out, the look in use. What you leave out below comes from it.' },
    card: { type: 'string', description: 'The fill of every card, as #RRGGBB, or "accent" to fill each card with its option\'s own color.' },
    text: color('The label color on a card'),
    border: color('The outline of a card'),
    colors: { type: 'array', items: { type: 'string' }, description: 'The option colors in order, 1 to 8, each as #RRGGBB.' },
    pick: color("The badge for Claude's pick"),
    risk: color('The badge for a risky option'),
    usual: color("The badge for the person's usual way"),
    use: { type: 'boolean', description: 'Switch to the look once saved; default true.' },
  },
}

export const DECISIONS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    query: { type: 'string', description: 'Optional words to look for in the titles, prompts, notes and assumptions.' },
    status: { type: 'string', enum: ['decided', 'parked', 'dismissed', 'superseded'], description: 'Optional: only entries in this state.' },
    limit: { type: 'number', description: 'How many to return, newest first; default 30, or as markdown all that fit in about 40,000 characters.' },
    format: { type: 'string', enum: ['lines', 'markdown'], description: 'markdown returns a decision log to save or share: a table, then the notes, assumptions and revisions. Default lines.' },
    feedback: { type: 'boolean', description: "True returns instead the user's likes and dislikes of how HAC asked in this project: the counts, the reasons, the last dislikes." },
  },
}
