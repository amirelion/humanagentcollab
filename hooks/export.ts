import type { Entry } from '../types'
import { live, valueText } from './model'

const day = (at: number): string => new Date(at).toISOString().slice(0, 10)
// One line, whatever was typed: a line break would end a table row, or start a heading of its own.
// Other control characters go too, as no surface draws them.
const flat = (text: string): string => text.replace(/[\s\p{Cc}]+/gu, ' ').trim()
const cell = (text: string): string => flat(text).replace(/\\/g, '\\\\').replace(/\|/g, '\\|')

const choice = (e: Entry): string => (e.by === 'dismissed' ? '—' : valueText(e.decision, e.value))

/**
 * The record as a Markdown decision log: one table row per decision, then the
 * notes, the assumptions and the earlier answers of those that have any.
 * Removed entries are left out, as they are for Claude.
 */
export function exportMarkdown(entries: Entry[], scope: string, now: number): string {
  const list = live(entries)
  const count = (of: (e: Entry) => boolean): number => list.filter(of).length
  const lines = [
    `# Decision Log: ${flat(scope)}`,
    '',
    `_Exported ${day(now)} from HumanAgentCollab (HAC) · ${list.length} decision${list.length === 1 ? '' : 's'}: ${count(e => e.status === 'decided')} decided, ${count(e => e.status === 'parked')} parked, ${count(e => e.decision.door === 'one-way')} one-way_`,
    '',
    '| ID | Date | Decision | Choice | By | Door | Status |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
    ...list.map(e => {
      const status = e.status === 'superseded' && e.supersededBy !== undefined ? `superseded by ${e.supersededBy}` : e.status

      return `| ${[e.id, day(e.at), e.decision.prompt, choice(e), e.by, e.decision.door ?? 'two-way', status].map(cell).join(' | ')} |`
    }),
  ]

  const told = list.filter(e => (e.note ?? '') !== '' || (e.assumption ?? '') !== '' || e.history.length > 0)
  if (told.length > 0) lines.push('', '## Notes, Assumptions & Revisions')
  for (const e of told) {
    const { title, decision } = e
    lines.push('', `### ${e.id}: ${flat(title === decision.prompt ? title : `${title} · ${decision.prompt}`)}`, '')
    lines.push(`- **Current choice:** ${flat(choice(e))} (${e.by}, ${day(e.at)})`)
    if ((e.note ?? '') !== '') lines.push(`- **Note:** ${flat(e.note!)}`)
    if ((e.assumption ?? '') !== '') lines.push(`- **Assumption:** ${flat(e.assumption!)}`)
    // Newest first, as the record keeps them.
    for (const was of e.history) {
      lines.push(`- **Before:** ${was.by === 'dismissed' ? '—' : flat(valueText(decision, was.value))} (${was.by}, ${day(was.at)})`)
    }
  }

  return `${lines.join('\n')}\n`
}
