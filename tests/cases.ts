// What a question becomes, and how its answer is told, in both versions of HAC:
// tests/cases.test.ts runs these against the mod's model, and
// antigravity/tests/server.test.mjs against the Antigravity server people install.
// Data only, as each side brings its own test runner.

const PRIORITIES = ['Speed', 'Cost', 'Safety']
const TWO = ['A', 'B']
const FOUR = ['A', 'B', 'C', 'D']
const twelve = Array.from({ length: 12 }, (_, i) => `Item ${i + 1}`)

/** `reads`: fields of the decision as read, `null` for one that must be left out. */
export const READ_CASES: { name: string; decision: object; reads: Record<string, unknown> }[] = [
  {
    name: 'a ranking by label, the ones left out last',
    decision: { kind: 'rank', items: PRIORITIES, recommendation: { value: ['safety'], confidence: 80 }, default: ['i2', 'i1', 'i3'] },
    reads: { recommendation: { value: ['i3', 'i1', 'i2'], confidence: 'high' }, default: ['i2', 'i1', 'i3'] },
  },
  {
    name: 'a ranking that names something else is no pick',
    decision: { kind: 'rank', items: PRIORITIES, recommendation: { value: ['Quality', 'Safety'], confidence: 80 }, default: ['Quality'] },
    reads: { recommendation: null, default: null },
  },
  {
    name: 'a split that adds up',
    decision: { kind: 'allocate', items: TWO, recommendation: { value: { A: 70, i2: 30 }, confidence: 60 } },
    reads: { recommendation: { value: { i1: 70, i2: 30 }, confidence: 'medium' }, total: 100, step: 5, unit: '%' },
  },
  {
    name: 'a split that misses the total is no pick',
    decision: { kind: 'allocate', items: TWO, recommendation: { value: { A: 50, B: 30 }, confidence: 80 }, default: { A: 90, B: 20 } },
    reads: { recommendation: null, default: null },
  },
  {
    name: 'steps that fit equal shares of a small total',
    decision: { kind: 'allocate', total: 30, unit: 'h', items: FOUR },
    reads: { total: 30, step: 0.5, unit: 'h' },
  },
  { name: 'steps for a total of 1', decision: { kind: 'allocate', total: 1, items: TWO }, reads: { step: 0.05 } },
  { name: 'steps for a large total', decision: { kind: 'allocate', total: 20000, items: FOUR }, reads: { step: 1000 } },
  { name: 'a step that was given', decision: { kind: 'allocate', total: 30, step: 1, items: FOUR }, reads: { step: 1 } },
  {
    name: 'a pick outside the range lands on its nearest step',
    decision: { kind: 'slider', min: 0, max: 10, step: 2, recommendation: { value: 99, confidence: 140 }, default: 3.2 },
    reads: { recommendation: { value: 10, confidence: 'high' }, default: 4 },
  },
  {
    name: 'a confidence in words',
    decision: { options: TWO, recommendation: { value: 'A', confidence: 'Low' } },
    reads: { recommendation: { value: 'o1', confidence: 'low' } },
  },
  {
    name: 'a confidence as a number becomes a word',
    decision: { options: TWO, recommendation: { value: 'A', confidence: 49 } },
    reads: { recommendation: { value: 'o1', confidence: 'low' } },
  },
  {
    name: 'a confidence as a share becomes a word',
    decision: { options: TWO, recommendation: { value: 'A', confidence: 0.8 } },
    reads: { recommendation: { value: 'o1', confidence: 'high' } },
  },
  {
    name: 'a pick without a confidence has none',
    decision: { options: TWO, recommendation: { value: 'A' } },
    reads: { recommendation: { value: 'o1' } },
  },
  {
    name: 'a confidence that says nothing known is left out',
    decision: { options: TWO, recommendation: { value: 'A', confidence: 'quite sure' } },
    reads: { recommendation: { value: 'o1' } },
  },
  { name: 'an unknown kind with options is cards', decision: { kind: 'wheel', options: TWO }, reads: { kind: 'cards' } },
]

/** `error`: what the refusal must say. */
export const REFUSED_CASES: { name: string; decision: object; error: string }[] = [
  { name: 'no door', decision: { options: TWO, door: undefined }, error: '.door is required' },
  { name: 'one item to rank', decision: { kind: 'rank', items: ['A'] }, error: 'at least 2 items' },
  { name: 'thirteen items to rank', decision: { kind: 'rank', items: [...twelve, 'One more'] }, error: 'more than 12 items' },
  { name: 'thirteen buckets', decision: { kind: 'allocate', items: [...twelve, 'One more'] }, error: 'more than 12 items' },
  { name: 'a range that ends where it starts', decision: { kind: 'dial', min: 5, max: 5 }, error: '.min must be below .max' },
]

/** `words`: how the agent is told what the user chose. */
export const TOLD_CASES: { name: string; decision: object; value: unknown; words: string }[] = [
  { name: 'cards', decision: { options: TWO }, value: 'o2', words: 'chose "B" (user)' },
  { name: 'switches', decision: { kind: 'switches', items: TWO }, value: { i1: true, i2: false }, words: 'chose "A": yes; "B": no (user)' },
  { name: 'rank', decision: { kind: 'rank', items: twelve.slice(0, 2) }, value: ['i2', 'i1'], words: 'chose #1 "Item 2" → #2 "Item 1" (user)' },
  { name: 'allocate', decision: { kind: 'allocate', total: 30, unit: 'h', items: TWO }, value: { i1: 7.5, i2: 22.5 }, words: 'chose "A": 7.5h; "B": 22.5h (user)' },
  { name: 'slider', decision: { kind: 'slider', min: 0, max: 10, unit: 'h' }, value: 4, words: 'chose 4h (range 0 to 10) (user)' },
]
