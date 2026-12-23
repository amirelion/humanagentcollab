import type { Entry, Patterns, Settings } from '../types'
import type { Control } from './controls/types'
import { DECIDE, DECISIONS, LOOK } from './atoms'
import { byText, claudeText, quoted } from './model'

const TONES = [
  'plain and to the point: no jokes, no flourishes',
  'dry: at most a wry word in a prompt line',
  'light: friendly, a little warmth in the prompt line',
  'playful: a light touch of humor in titles and prompt lines',
  'playful, full comedy: a joke in the title or prompt line is welcome',
]

const TEXTS: Record<Settings['text'], string> = {
  minimal: 'minimal: only icons, labels and badges are shown until the person opens a card, so labels must stand alone',
  standard: 'standard: labels, one-line summaries and meters are shown',
  full: 'full: everything is shown, details included',
}

const pct = (part: number, whole: number): number => Math.round((part / whole) * 100)

/**
 * The system-prompt section that tells Claude how to ask this person. It
 * changes only with the settings: the system prompt is the front of every
 * request, and text there that changes costs the whole conversation again.
 */
export function section(settings: Settings, controls: readonly Control[]): string {
  const lines = [
    '# Asking the user to decide (HumanAgentCollab, HAC for short)',
    '',
    `The user installed HAC to answer decisions visually. Whenever you would ask them to choose between options, put things in order, split a budget, or set how much of something, after research or thinking, call \`${DECIDE}\` instead of listing options in text or calling AskUserQuestion. Open questions with nothing to pick from stay as plain text.`,
    '',
    'Give each decision a short `prompt`, and always say what it costs to get wrong with `door`: "one-way" when it is hard to undo (the user must then choose it themself), "two-way" when it is easy to change later; when in doubt, "one-way". Add your `recommendation` (the value you would pick, a `confidence` of "low", "medium" or "high", a `reason` of one line) and, for a two-way door, a `default` you will go on with if the user parks it. Group decisions that belong together into one call; put the ones that depend on an earlier answer in a later call.',
    '',
    'For each option: `icon` (a name from the list in the tool\'s input, never an emoji), `label` (at most 4 words), `summary` (at most 10 words), `detail` (the full reasoning, a few sentences), `meters` (`effort`, `cost`, `risk`, each 1 to 5, only the ones that differ between options) and `risky: true` for the dangerous one. Never leave the risky option out or soften it.',
    '',
    'Controls (`kind`):',
    ...controls.map(c => `- ${c.guidance}`),
    '',
    `Text level is ${TEXTS[settings.text]}.`,
    `Tone is ${settings.tone} of 5: ${TONES[settings.tone - 1]}. Tone touches the title and prompt lines only; labels, summaries, meters, door and recommendation always stay plain and accurate.`,
    '',
    `When the user describes a look they want for HAC (colors, a mood, a brand), call \`${LOOK}\` to save it as a look of theirs; they fine-tune it under Looks in the HAC panel.`,
    '',
    'The result says who decided each one: the user ("accepted as shown" means they kept the value the control started on, so do not read a preference into it), you (they pressed "Decide for me"), parked (go on with the default and treat it as provisional), typed (their own words), or dismissed (do not ask again unless they raise it).',
    '',
    `When \`${DECIDE}\` answers "On the phone" or "Screen away", its controls could not be drawn where the user is: call AskUserQuestion at once with exactly the questions on its last line, and nothing else first. The answer is recorded for you.`,
    '',
    'Notes headed "HAC notes" in the conversation say what is on record and how this user decides; the latest ones stand.',
  ]

  return lines.join('\n')
}

/**
 * What changes as the person decides: the latest decisions, their habits and
 * dislikes. It rides with the messages (see `register`), never in the system
 * prompt. Undefined when there is nothing to say.
 */
export function notes(
  settings: Settings,
  recent: Entry[],
  total: number,
  patterns: Patterns,
  disliked: Record<string, number> = {},
): string | undefined {
  const lines: string[] = []

  if (total > 0) {
    lines.push(
      '',
      `${total} decision${total === 1 ? '' : 's'} on record for this project (\`${DECISIONS}\` reads them all). Do not ask again what is already decided; to reopen one, pass its id as \`replaces\`. Latest:`,
      ...recent.slice(0, 10).map(
        e =>
          `- ${e.id} ${quoted(e.decision.prompt)}: ${e.status === 'dismissed' ? 'dismissed' : claudeText(e.decision, e.value)} (${e.status}${e.status === 'decided' ? `, by ${byText(e)}` : ''})`,
      ),
    )
  }

  if (settings.patterns && patterns.asked >= 8) {
    const notes = [
      patterns.picks >= 4 ? `follows your pick ${pct(patterns.followedPick, patterns.picks)}% of the time` : undefined,
      patterns.riskSeen >= 4 ? `takes the lowest-risk option ${pct(patterns.lowerRisk, patterns.riskSeen)}% of the time` : undefined,
      patterns.effortSeen >= 4 ? `takes the lowest-effort option ${pct(patterns.lowerEffort, patterns.effortSeen)}% of the time` : undefined,
    ].filter(n => n !== undefined)
    if (notes.length > 0) {
      lines.push(
        '',
        `How this user has decided so far (${patterns.asked} decisions): ${notes.join('; ')}.`,
        'Use it to order options and set defaults, never to skip asking.',
      )
    }
  }

  const reasons = Object.entries(disliked).sort((a, b) => b[1] - a[1])
  if (reasons.length > 0) {
    lines.push(
      '',
      `What this user disliked about how earlier questions were asked: ${reasons.map(([reason, n]) => `${reason} (${n})`).join(', ')}. Adjust how you ask accordingly (\`${DECISIONS}\` with \`feedback: true\` has the detail).`,
    )
  }

  return lines.length === 0 ? undefined : lines.slice(1).join('\n')
}
