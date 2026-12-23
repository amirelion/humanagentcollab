import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderElement, RenderSurface } from 'claude-code'

import type { Answer, Decision, Json, Patterns, Pending } from '../types'
import { DEFAULTS, NO_PENDING, PENDING_SHAPE, SETTINGS_SHAPE, paneFor } from './atoms'
import { controlFor } from './controls/index'
import type { El } from './controls/index'
import { kids } from './controls/types'
import { lookFor } from './looks'
import { hintFor, isAnswered, leftOf, missingText, shapeOf, usualSpot, valueText } from './model'

const pendingAtom = atom({ plugin: 'hac', key: 'pending' } as const, NO_PENDING, PENDING_SHAPE)
const settingsAtom = atom({ plugin: 'hac', key: 'settings' } as const, DEFAULTS, SETTINGS_SHAPE)

const NOTE = 'note'
// The most of a typed answer or note that is kept: enough for any real one.
const MOST = 2000
const capped = (text: string): string => Array.from(text).slice(0, MOST).join('')
const OTHER = 'other'

// What is being typed into a request's note box, by request: the person may
// press Choose without pressing Enter in the box first.
const typing = new Map<string, string>()
// The same for what they are betting on, by request and then by decision.
const betting = new Map<string, Record<string, string>>()

// A function declaration, as the loader follows `$` across files only into one.
function patch($: EngineInterface, reqId: string, change: (p: Pending) => Pending): Promise<unknown> {
  return update($, pendingAtom, list => list.map(p => (p.request.reqId === reqId ? change(p) : p)))
}

const toggled = (list: readonly string[], key: string): string[] =>
  list.includes(key) ? list.filter(k => k !== key) : [...list, key]

/** Whether a value Claude named takes an option it marked risky, or rated 4 or 5 for risk. */
export function isRiskyChoice(d: Decision, value: Json | undefined): boolean {
  const ids = Array.isArray(value) ? value : [value]

  return (d.options ?? []).some(o => ids.includes(o.id) && (o.risky === true || (o.meters?.risk ?? 0) >= 4))
}

/** Whether only the person may settle this: hard to undo, or Claude's pick or default is a risky option. */
export function isGuarded(d: Decision): boolean {
  return d.door === 'one-way' || isRiskyChoice(d, d.recommendation?.value) || isRiskyChoice(d, d.default)
}

// Whether nothing has been set yet. A split half given out is no answer, but it is no longer untouched.
const isUntouched = (d: Decision, v: Json | undefined): boolean =>
  shapeOf(d) === 'allocation' ? leftOf(d, v) === (d.total ?? 100) : !isAnswered(d, v)

/**
 * Ends a request with these answers. Closing the request's pane is what hands
 * them to the `decide` call, which waits on that pane (see `runDecide`).
 */
export async function settle($: EngineInterface, reqId: string, answers: Answer[]): Promise<void> {
  typing.delete(reqId)
  betting.delete(reqId)
  await patch($, reqId, p => (p.answers === undefined ? { ...p, answers } : p))
  await $.ui.close({ id: paneFor(reqId), value: answers })
}

// Words are drawn in the app's own theme colors, which stay readable on its light
// and dark backgrounds; the look's colors go on marks and cards beside them.
function doorBadge(el: El, d: Decision): RenderElement {
  const { Text } = el

  return d.door === 'one-way' ? (
    <Text size="caption" weight="semibold" color="error">
      One-way door · hard to undo
    </Text>
  ) : d.door === undefined ? (
    <Text size="caption" dimColor>
      Claude did not say how hard this is to undo
    </Text>
  ) : (
    <Text size="caption" color="success">
      Two-way door · easy to change later
    </Text>
  )
}

/**
 * One request as its controls and its buttons, for any site that shows it: under
 * the question in the chat, or in the panel. Undefined once it is answered or gone.
 */
export async function drawRequest(
  $: EngineInterface,
  el: El,
  surface: RenderSurface,
  reqId: string,
  patterns: Patterns | undefined,
  // Put before every key, where several requests share one tree (the Decide tab).
  pre = '',
): Promise<RenderElement | undefined> {
  const { Box, Button, Input, Text } = el
  const pending = (await read($, pendingAtom)).find(p => p.request.reqId === reqId)
  if (pending === undefined || pending.answers !== undefined) return undefined
  const saved = await read($, settingsAtom)
  const { request } = pending
  // A question Claude asked through its built-in tool has no icons or meters:
  // its descriptions are all it says, so they show at every text level.
  const settings =
    request.via === 'standard-box' && saved.text === 'minimal' ? { ...saved, text: 'standard' as const } : saved
  const all = request.decisions
  const look = lookFor(saved)
  const isTwoWay = all.every(d => d.door !== 'one-way')
  const note = (): string => (typing.get(reqId) ?? pending.notes['*'] ?? '').trim()

  const betOn = (d: Decision): string => betting.get(reqId)?.[d.id] ?? pending.assumptions[d.id] ?? ''

  // The answers with what the person wrote beside them: one note for the whole
  // request, on its first answer, and an assumption for each guarded decision.
  const withNote = (answers: Answer[]): Answer[] => {
    const text = note()

    return answers.map((a, i) => {
      const d = all.find(x => x.id === a.id)
      const bet = d !== undefined && isGuarded(d) ? betOn(d).trim() : ''

      return {
        ...a,
        ...(i === 0 && text !== '' ? { note: capped(text) } : {}),
        ...(bet === '' ? {} : { assumption: capped(bet) }),
      }
    })
  }

  // At minimal text a decision's own words are left out: More brings them back,
  // one decision at a time, with the background when it is the first.
  const moreKey = (d: Decision): string => `more/${d.id}`
  const hasMore = (d: Decision, i: number): boolean =>
    settings.text === 'minimal' &&
    (d.detail !== undefined ||
      d.recommendation?.reason !== undefined ||
      (d.items ?? []).some(item => item.detail !== undefined) ||
      (i === 0 && request.context !== undefined))
  const isAnyOpen = all.some(d => pending.open.includes(moreKey(d)))

  const blocks = all.map((d, i) => {
    const isOpen = pending.open.includes(moreKey(d))
    const shown = isOpen && settings.text === 'minimal' ? { ...settings, text: 'standard' as const } : settings
    const pick = d.recommendation
    // The card itself wears the badge and the percentage: only the reason is left to say.
    const hasBadge = d.kind === 'cards' && surface === 'desktop' && el.Svg !== undefined
    const usual = patterns === undefined || !settings.patterns ? undefined : usualSpot(patterns, d)
    const hint = patterns === undefined || !settings.patterns ? undefined : hintFor(patterns, d)

    return (
      <Box flexDirection="column" gap={0}>
        <Text weight="semibold">{d.prompt}</Text>
        {kids(
          shown.text !== 'minimal' && d.detail !== undefined ? (
            <Text size="footnote" dimColor wrap="wrap">
              {d.detail}
            </Text>
          ) : undefined,
          all.length > 1 ? (
            <Box flexDirection="row" flexWrap="wrap" gap={1}>
              <Text size="caption" weight="semibold" dimColor>{`${i + 1} of ${all.length}`}</Text>
              {doorBadge(el, d)}
            </Box>
          ) : (
            doorBadge(el, d)
          ),
          d.door === 'one-way' && isUntouched(d, pending.draft[d.id]) ? (
            <Text size="caption" dimColor wrap="wrap">
              Nothing chosen yet: hard to undo, so the pick is yours
            </Text>
          ) : undefined,
          pick !== undefined ? (
            <Text size="caption" wrap="wrap">
              <Text color={look.pick}>★</Text>
              {(hasBadge && shown.text !== 'minimal' && pick.reason !== undefined
                ? ` ${pick.reason}`
                : ` Claude's pick: ${valueText(d, pick.value)} · ${pick.confidence}% sure`) +
                (!hasBadge && shown.text !== 'minimal' && pick.reason !== undefined ? ` · ${pick.reason}` : '')}
            </Text>
          ) : undefined,
          hasMore(d, i) ? (
            <Button
              key={`${pre}more-${d.id}`}
              label={isOpen ? 'Less' : 'More'}
              plain
              dimColor
              onPress={() => patch($, reqId, p => ({ ...p, open: toggled(p.open, moreKey(d)) }))}
            />
          ) : undefined,
          controlFor(d.kind).draw({
            el,
            surface,
            d,
            value: pending.draft[d.id],
            settings: shown,
            look,
            pre,
            open: pending.open,
            ...(hint === undefined ? {} : { hint }),
            ...(usual === undefined ? {} : { usual }),
            reqId,
            isUntouched: !pending.touched.includes(d.id),
            set: async next => {
              await patch($, reqId, p => {
                const was = p.draft[d.id]
                const value = typeof next === 'function' ? next(was) : next
                // An arrow pressed at the end of a list moves nothing, and so settles nothing.
                const isSame = JSON.stringify(value) === JSON.stringify(was)

                return {
                  ...p,
                  draft: { ...p.draft, [d.id]: value },
                  touched: isSame || p.touched.includes(d.id) ? p.touched : [...p.touched, d.id],
                }
              })
            },
            toggleOpen: async (key: string) => {
              await patch($, reqId, p => ({ ...p, open: toggled(p.open, key) }))
            },
          }),
          isGuarded(d) ? (
            <Input
              key={`${pre}assume-${d.id}`}
              label="What assumption are we betting on? (optional)"
              placeholder="If this turns out wrong, look at the choice again"
              submitLabel="Keep"
              value={betOn(d)}
              onInput={value => void betting.set(reqId, { ...betting.get(reqId), [d.id]: value })}
              onSubmit={value => {
                betting.set(reqId, { ...betting.get(reqId), [d.id]: value })
                void patch($, reqId, p => ({ ...p, assumptions: { ...p.assumptions, [d.id]: value } }))
              }}
            />
          ) : undefined,
        )}
      </Box>
    )
  })

  const choose = async (): Promise<void> => {
    const fresh = (await read($, pendingAtom)).find(p => p.request.reqId === reqId)
    if (fresh === undefined) return
    const open = all.find(d => !isAnswered(d, fresh.draft[d.id]))
    if (open !== undefined) {
      const isSplit = shapeOf(open) === 'allocation'
      $.ui.toast(
        all.length === 1
          ? missingText(open)
          : isSplit
            ? `${open.prompt}: ${missingText(open)}`
            : 'Pick an option for each question first',
      )

      return
    }
    await settle(
      $,
      reqId,
      withNote(
        all.map(d => ({
          id: d.id,
          value: fresh.draft[d.id] as Json,
          by: 'user' as const,
          ...(fresh.touched.includes(d.id) ? {} : { asShown: true as const }),
        })),
      ),
    )
  }

  const isReady = all.every(d => isAnswered(d, pending.draft[d.id]))
  // Neither hands the choice back when it would land on a risky option: that one is the person's.
  const canDecide = isTwoWay && all.every(d => d.recommendation !== undefined && !isRiskyChoice(d, d.recommendation.value))
  const canPark = isTwoWay && all.every(d => d.default !== undefined && !isRiskyChoice(d, d.default))
  const isNoteOpen = pending.open.includes(NOTE)
  const isOtherOpen = pending.open.includes(OTHER)

  return (
    <Box flexDirection="column" gap={1}>
      <Box flexDirection="column" gap={0}>
        {kids(
          <Text weight="bold" size="heading">
            {request.title}
          </Text>,
          request.context !== undefined && (settings.text !== 'minimal' || isAnyOpen) ? (
            <Text size="footnote" dimColor wrap="wrap">
              {request.context}
            </Text>
          ) : undefined,
        )}
      </Box>
      {blocks}
      {kids(
        isNoteOpen ? (
          <Input
            key={`${pre}note-text`}
            label="Note for Claude"
            placeholder="Anything Claude should know about this choice"
            value={pending.notes['*'] ?? ''}
            onInput={value => void typing.set(reqId, value)}
            onSubmit={value => {
              typing.set(reqId, value)
              void patch($, reqId, p => ({ ...p, notes: { ...p.notes, '*': value }, open: p.open.filter(k => k !== NOTE) }))
            }}
          />
        ) : note() !== '' ? (
          <Text size="footnote" dimColor wrap="wrap">{`Your note: ${note()}`}</Text>
        ) : undefined,
        isOtherOpen ? (
          <Input
            key={`${pre}other-text`}
            label="Something else"
            placeholder="Type your own answer and press Enter"
            submitLabel="Send"
            onSubmit={value => {
              const typed = capped(value.trim())
              if (typed === '') return
              void settle($, reqId, withNote(all.map(d => ({ id: d.id, value: typed, by: 'typed' as const }))))
            }}
          />
        ) : undefined,
      )}
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {kids(
          <Button key={`${pre}choose`} label={all.length === 1 ? 'Choose' : 'Confirm choices'} variant={isReady ? 'primary' : 'secondary'} dimColor={!isReady} onPress={choose} />,
          canDecide ? (
            <Button
              key={`${pre}decide-for-me`}
              label={all.length === 1 ? 'Decide for me' : 'Decide all for me'}
              onPress={() => settle($, reqId, withNote(all.map(d => ({ id: d.id, value: d.recommendation!.value, by: 'claude' as const }))))}
            />
          ) : undefined,
          canPark ? (
            <Button
              key={`${pre}park`}
              label={all.length === 1 ? 'Park for later' : 'Park all for later'}
              onPress={() => settle($, reqId, withNote(all.map(d => ({ id: d.id, value: d.default as Json, by: 'parked' as const }))))}
            />
          ) : undefined,
          <Button key={`${pre}note`} label={isNoteOpen ? 'Hide note' : note() === '' ? 'Add a note' : 'Edit note'} dimColor onPress={() => patch($, reqId, p => ({ ...p, open: toggled(p.open, NOTE) }))} />,
          <Button key={`${pre}other`} label={isOtherOpen ? 'Never mind' : 'Something else'} dimColor onPress={() => patch($, reqId, p => ({ ...p, open: toggled(p.open, OTHER) }))} />,
          <Button key={`${pre}dismiss`} label="Dismiss" dimColor onPress={() => settle($, reqId, all.map(d => ({ id: d.id, value: null, by: 'dismissed' as const })))} />,
        )}
      </Box>
    </Box>
  )
}
