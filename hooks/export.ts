import type { Entry } from '../types'
import { byText, day, live, valueText } from './model'

// What Markdown or HTML may act on; an _ only where it is not inside a word.
const MARKS = /[\\`*<[\]~|]|&(?=#?\w+;)|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu

// One line of plain text, whatever was typed: a line break would end a table
// row, or start a heading of its own. Other control characters go too, as no
// surface draws them. What Markdown or HTML would act on is escaped, so that
// `Array<string>` stays whole and an image or a link in a title loads nothing.
// A web address has them percent-encoded instead, as a backslash would become part of it.
const plain = (text: string): string =>
  text
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim()
    .split(/(https?:\/\/[^\s"]+)/)
    .map((part, i) => (i % 2 === 1 ? part.replace(MARKS, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`) : part.replace(MARKS, '\\$&')))
    .join('')

// In full and as written: the log is where an answer is kept, however long it is.
const choice = (e: Entry, was: { value: Entry['value']; by: Entry['by'] } = e): string =>
  was.by === 'dismissed' ? '—' : plain(valueText(e.decision, was.value, text => `"${text}"`))

const replaced = (e: Entry): string | undefined =>
  e.status === 'superseded' ? `superseded${e.supersededBy === undefined ? '' : ` by ${e.supersededBy}`}` : undefined

/**
 * The record as a Markdown decision log: one table row per decision, then the
 * notes, the assumptions and the earlier answers of those that have any.
 * Removed entries are left out, as they are for Claude. Give it entries as
 * they stand now (see `current`), and a scope that says when they are not all.
 */
export function exportMarkdown(entries: Entry[], scope: string, now: number): string {
  const list = live(entries)
  const count = (of: (e: Entry) => boolean): number => list.filter(of).length
  const lines = [
    `# Decision Log: ${plain(scope)}`,
    '',
    `_Exported ${day(now)} from HumanAgentCollab (HAC) · ${list.length} decision${list.length === 1 ? '' : 's'}: ${count(e => e.status === 'decided')} decided, ${count(e => e.status === 'parked')} parked, ${count(e => e.decision.door === 'one-way')} one-way_`,
    '',
    '| ID | Date | Decision | Choice | By | Door | Status |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
    ...list.map(
      e => `| ${[e.id, day(e.at), plain(e.decision.prompt), choice(e), byText(e), e.decision.door ?? 'not stated', replaced(e) ?? e.status].join(' | ')} |`,
    ),
  ]

  const told = list.filter(e => (e.note ?? '') !== '' || (e.assumption ?? '') !== '' || e.history.length > 0)
  if (told.length > 0) lines.push('', '## Notes, Assumptions & Revisions')
  for (const e of told) {
    const { title, decision } = e
    const by = replaced(e)
    const name = by !== undefined ? `Choice, ${by}` : e.status === 'parked' ? 'Provisional choice' : 'Current choice'
    lines.push('', `### ${e.id}: ${plain(title === decision.prompt ? title : `${title} · ${decision.prompt}`)}`, '')
    lines.push(`- **${name}:** ${choice(e)} (${byText(e)}, ${day(e.at)})`)
    if ((e.note ?? '') !== '') lines.push(`- **Note:** ${plain(e.note!)}`)
    if ((e.assumption ?? '') !== '') lines.push(`- **Assumption:** ${plain(e.assumption!)}`)
    // Newest first, as the record keeps them.
    for (const was of e.history) lines.push(`- **Before:** ${choice(e, was)} (${byText(was)}, ${day(was.at)})`)
  }

  return `${lines.join('\n')}\n`
}

// The most of a log handed to Claude, which reads all of it and may write it out again.
const MOST_READ = 40_000

/**
 * The log as Claude is given it: the newest `limit` of the entries found, or as
 * many as fit. Its heading says what it was narrowed to, so that a part saved
 * or shared never reads as the whole record.
 */
export function logForClaude(found: Entry[], scope: string, asked: readonly string[], limit: number | undefined, now: number): string {
  const of = (n: number): string =>
    exportMarkdown(found.slice(0, n), [scope, ...asked, ...(n < found.length ? [`newest ${n} of ${found.length}`] : [])].join(' · '), now)
  const wanted = Math.min(limit ?? found.length, found.length)
  // The log grows with each entry: the most that fit are found by halving.
  let [fit, over] = [1, wanted + 1]
  while (over - fit > 1) {
    const middle = Math.floor((fit + over) / 2)
    if (of(middle).length > MOST_READ) over = middle
    else fit = middle
  }

  return fit === wanted
    ? of(fit)
    : `Only the newest ${fit} fit here. The user can get the whole log with /hac export.\n\n${of(fit)}`
}
