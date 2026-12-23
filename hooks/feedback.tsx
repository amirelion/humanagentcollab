import { atom, read } from 'claude-code'
import type { EngineInterface, RenderElement } from 'claude-code'

import type { Entry, Feedback } from '../types'
import { DEFAULTS, SETTINGS_SHAPE } from './atoms'
import type { El } from './controls/index'
import { kids } from './controls/types'
import { quoted, valueText } from './model'
import { changeRecord, projectKey, readRecord } from './store'

const settingsAtom = atom({ plugin: 'hac', key: 'settings' } as const, DEFAULTS, SETTINGS_SHAPE)

export const REASONS = ['Too much text', 'Too little', 'Wrong control', 'Unclear options', 'Tone off'] as const
const MAX_FEEDBACK = 200

const isFeedback = (f: unknown): f is Feedback =>
  f !== null &&
  typeof f === 'object' &&
  typeof (f as Feedback).entry === 'string' &&
  typeof (f as Feedback).up === 'boolean' &&
  Array.isArray((f as Feedback).reasons) &&
  typeof (f as Feedback).settings === 'object' &&
  (f as Feedback).settings !== null

/** Every like and dislike kept, across projects, newest first. */
export async function loadFeedback($: EngineInterface): Promise<Feedback[]> {
  const raw = await $.store.get('feedback').catch(() => undefined)

  return Array.isArray(raw) ? raw.filter(isFeedback) : []
}

/** How often each reason was given for a dislike. */
export function dislikes(list: Feedback[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const f of list) {
    if (f.up) continue
    for (const reason of f.reasons) out[reason] = (out[reason] ?? 0) + 1
  }

  return out
}

/** The feedback in a few lines: the counts, each reason's count, and the last ten dislikes with what was shown. */
export function feedbackSummary(list: Feedback[]): string {
  if (list.length === 0) return 'No likes or dislikes yet. Use 👍 or 👎 under an answered question, or on the Record tab.'
  const downs = list.filter(f => !f.up)
  const counts = dislikes(list)

  return [
    `HAC feedback: ${list.length - downs.length} liked, ${downs.length} disliked.`,
    ...REASONS.filter(r => counts[r] !== undefined).map(r => `${r}: ${counts[r]}`),
    ...(downs.length === 0 ? [] : ['Last dislikes:']),
    ...downs
      .slice(0, 10)
      .map(
        f =>
          `- ${quoted(f.title)} — ${quoted(f.prompt)} (${f.kind}, text ${f.settings.text}, tone ${f.settings.tone}): ${f.reasons.join(', ') || 'no reason given'}`,
      ),
  ].join('\n')
}

/**
 * A like, a dislike, or a reason for a dislike, on one entry of this project's
 * record. Pressing the same thumb again takes the vote back; a reason is
 * switched on or off, and only counts under a dislike.
 */
async function castVote($: EngineInterface, id: string, change: { up: boolean } | { reason: string }): Promise<void> {
  const key = await projectKey($)
  // Worked out from the entry as it is stored at the write, so two presses in
  // a row, or another session's change to the entry, are both kept.
  const voted = (e: Entry): Entry | undefined => {
    let vote: Entry['vote']
    if ('up' in change) vote = e.vote?.up === change.up ? undefined : { up: change.up, reasons: [] }
    else {
      if (e.vote === undefined || e.vote.up) return undefined
      const had = e.vote.reasons.includes(change.reason)
      const now = had ? e.vote.reasons.filter(r => r !== change.reason) : [...e.vote.reasons, change.reason]
      vote = { up: false, reasons: REASONS.filter(r => now.includes(r)) }
    }
    const { vote: _, ...bare } = e

    return vote === undefined ? bare : { ...bare, vote }
  }
  let after: Entry | undefined
  const written = await changeRecord($, key, now =>
    now.map(x => {
      if (x.id !== id) return x
      after = voted(x)

      return after ?? x
    }),
  )
  const e = after as Entry | undefined
  if (written === undefined || e === undefined) return
  const vote = e.vote

  const settings = await read($, settingsAtom)
  const others = (await loadFeedback($)).filter(f => !(f.project === key && f.entry === id))
  const kept: Feedback = {
    entry: id,
    project: key,
    at: await $.clock.now(),
    up: vote?.up === true,
    reasons: vote?.reasons ?? [],
    title: e.title,
    prompt: e.decision.prompt,
    kind: e.decision.kind,
    shown: valueText(e.decision, e.value),
    settings: { text: settings.text, tone: settings.tone, place: settings.place, look: settings.look },
  }
  try {
    await $.store.set('feedback', (vote === undefined ? others : [kept, ...others]).slice(0, MAX_FEEDBACK))
  } catch {
    $.ui.toast('Your vote is on the record, but the feedback list was not saved')
  }
}

/** The thumbs for one entry and, under a dislike, the reasons to tick. */
export function thumbs($: EngineInterface, el: El, e: Entry): RenderElement {
  const { Box, Button, Text } = el
  const isUp = e.vote?.up === true
  const isDown = e.vote !== undefined && !e.vote.up

  return (
    <Box flexDirection="column" gap={0}>
      {kids(
        <Box flexDirection="row" gap={1}>
          <Button key={`up-${e.id}`} label={isUp ? '● 👍' : '👍'} dimColor={!isUp} onPress={() => castVote($, e.id, { up: true })} />
          <Button key={`down-${e.id}`} label={isDown ? '● 👎' : '👎'} dimColor={!isDown} onPress={() => castVote($, e.id, { up: false })} />
        </Box>,
        isDown ? (
          <Text size="caption" dimColor>
            What was off? Tick any that apply.
          </Text>
        ) : undefined,
        isDown ? (
          <Box flexDirection="row" gap={1} flexWrap="wrap">
            {REASONS.map((reason, i) => (
              <Button
                key={`why-${e.id}-${i}`}
                label={e.vote!.reasons.includes(reason) ? `● ${reason}` : reason}
                variant={e.vote!.reasons.includes(reason) ? 'primary' : 'secondary'}
                onPress={() => castVote($, e.id, { reason })}
              />
            ))}
          </Box>
        ) : undefined,
      )}
    </Box>
  )
}

/** The thumbs for the entry with this id, read fresh from the record; undefined when it is gone. */
export async function drawThumbs($: EngineInterface, el: El, id: string): Promise<RenderElement | undefined> {
  // Only this session's own entry: an id in an old row may by now name another session's decision.
  const sessionId = await $.session.id()
  const e = (await readRecord($, await projectKey($))).find(x => x.id === id && x.sessionId === sessionId)

  return e === undefined ? undefined : thumbs($, el, e)
}
