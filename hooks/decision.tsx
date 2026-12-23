import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderElement, RenderSurface } from 'claude-code'

import type { Answer, Decision, Json, Patterns, Pending } from '../types'
import { DEFAULTS, NO_PENDING, PENDING_SHAPE, SETTINGS_SHAPE, paneFor } from './atoms'
import { controlFor } from './controls/index'
import type { El } from './controls/index'
import { kids } from './controls/types'
import { lookFor } from './looks'
import { hintFor, isAnswered, leftOf, missingText, otherKey, shapeOf, untyped, usualSpot, valueText } from './model'

const pendingAtom = atom({ plugin: 'hac', key: 'pending' } as const, NO_PENDING, PENDING_SHAPE)
const settingsAtom = atom({ plugin: 'hac', key: 'settings' } as const, DEFAULTS, SETTINGS_SHAPE)

// The most of a typed answer or note that is kept: enough for any real one.
const MOST = 2000
const capped = (text: string): string => Array.from(text).slice(0, MOST).join('')
const noteKey = (id: string): string => `note/${id}`

// What is being typed and not yet kept, by request and then by decision: the
// person may press Choose without pressing Enter in the box first.
type Typing = Map<string, Record<string, string>>
const noting: Typing = new Map()
const betting: Typing = new Map()
const answering: Typing = new Map()

function keep(where: Typing, reqId: string, id: string, value: string | undefined): void {
  const { [id]: _, ...rest } = where.get(reqId) ?? {}
  where.set(reqId, value === undefined ? rest : { ...rest, [id]: value })
}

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
  for (const where of [noting, betting, answering]) where.delete(reqId)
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
  const isGroup = all.length > 1
  const noteOf = (p: Pending, d: Decision): string => (noting.get(reqId)?.[d.id] ?? p.notes[d.id] ?? '').trim()
  // In a group a typed answer waits with the others until Confirm; a question alone sends it at once.
  const typedOf = (p: Pending, d: Decision): string =>
    isGroup ? ((p.open.includes(otherKey(d.id)) ? answering.get(reqId)?.[d.id] : undefined) ?? p.other[d.id] ?? '').trim() : ''

  const betOn = (d: Decision): string => betting.get(reqId)?.[d.id] ?? pending.assumptions[d.id] ?? ''

  const now = async (): Promise<Pending | undefined> => (await read($, pendingAtom)).find(p => p.request.reqId === reqId)

  // Whether the person has answered this one of a group themself, so that no button for the rest replaces it.
  const isSet = (p: Pending, d: Decision): boolean =>
    typedOf(p, d) !== '' || (p.touched.includes(d.id) && isAnswered(d, p.draft[d.id]))
  // What Decide, Park and Dismiss act on: a question alone, or those of a group that are still open.
  const restOf = (p: Pending): Decision[] => (isGroup ? all.filter(d => !isSet(p, d)) : all)

  const ownAnswer = (p: Pending, d: Decision): Answer => {
    const typed = typedOf(p, d)

    return typed !== ''
      ? { id: d.id, value: capped(typed), by: 'typed' }
      : { id: d.id, value: p.draft[d.id] as Json, by: 'user', ...(p.touched.includes(d.id) ? {} : { asShown: true as const }) }
  }

  // Ends the request: `fill` answers the decisions given, the person's own answers stand for the
  // others, and each answer takes the note and the assumption written beside it.
  const finish = (p: Pending, filled: Decision[], fill: (d: Decision) => Answer): Promise<void> =>
    settle(
      $,
      reqId,
      all.map(d => {
        const a = filled.includes(d) ? fill(d) : ownAnswer(p, d)
        if (a.by === 'dismissed') return a
        const note = noteOf(p, d)
        const bet = isGuarded(d) ? betOn(d).trim() : ''

        return { ...a, ...(note === '' ? {} : { note: capped(note) }), ...(bet === '' ? {} : { assumption: capped(bet) }) }
      }),
    )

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

  const suffix = (d: Decision): string => (isGroup ? `-${d.id}` : '')
  // The boxes for a decision's note and its own-words answer, and the buttons that open them:
  // under the decision itself in a group, else at the end.
  const boxes = (d: Decision): (RenderElement | undefined)[] => {
    const typed = typedOf(pending, d)
    const note = noteOf(pending, d)

    return [
      pending.open.includes(noteKey(d.id)) ? (
        <Input
          key={`${pre}note-text${suffix(d)}`}
          label="Note for Claude"
          placeholder="Anything Claude should know about this choice"
          value={pending.notes[d.id] ?? ''}
          onInput={value => keep(noting, reqId, d.id, value)}
          onSubmit={value => {
            keep(noting, reqId, d.id, value)
            void patch($, reqId, p => ({ ...p, notes: { ...p.notes, [d.id]: value }, open: p.open.filter(k => k !== noteKey(d.id)) }))
          }}
        />
      ) : note !== '' ? (
        <Text size="footnote" dimColor wrap="wrap">{`Your note: ${note}`}</Text>
      ) : undefined,
      pending.open.includes(otherKey(d.id)) ? (
        <Input
          key={`${pre}other-text${suffix(d)}`}
          label="Something else"
          placeholder="Type your own answer and press Enter"
          submitLabel={isGroup ? 'Keep' : 'Send'}
          value={pending.other[d.id] ?? ''}
          onInput={value => keep(answering, reqId, d.id, value)}
          onSubmit={async value => {
            const own = capped(value.trim())
            if (isGroup) {
              await patch($, reqId, p => (own === '' ? untyped(p, d.id) : { ...untyped(p, d.id), other: { ...p.other, [d.id]: own } }))

              return
            }
            const fresh = own === '' ? undefined : await now()
            if (fresh !== undefined) await finish(fresh, all, () => ({ id: d.id, value: own, by: 'typed' }))
          }}
        />
      ) : typed !== '' ? (
        <Text size="footnote" wrap="wrap">{`Your answer, in place of the control above: ${typed}`}</Text>
      ) : undefined,
    ]
  }
  const boxButtons = (d: Decision): RenderElement[] => {
    const isNoteOpen = pending.open.includes(noteKey(d.id))
    const isOtherOpen = pending.open.includes(otherKey(d.id))
    const hasTyped = (pending.other[d.id] ?? '') !== ''

    return [
      <Button
        key={`${pre}note${suffix(d)}`}
        label={isNoteOpen ? 'Hide note' : noteOf(pending, d) === '' ? 'Add a note' : 'Edit note'}
        dimColor
        onPress={() => patch($, reqId, p => ({ ...p, open: toggled(p.open, noteKey(d.id)) }))}
      />,
      <Button
        key={`${pre}other${suffix(d)}`}
        label={isOtherOpen ? (hasTyped ? 'Remove your answer' : 'Never mind') : hasTyped ? 'Edit your answer' : 'Something else'}
        dimColor
        onPress={() => {
          // The box opens on what was kept, not on what was typed and dropped before.
          keep(answering, reqId, d.id, undefined)

          return patch($, reqId, p => (p.open.includes(otherKey(d.id)) ? untyped(p, d.id) : { ...p, open: [...p.open, otherKey(d.id)] }))
        }}
      />,
    ]
  }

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
          d.door === 'one-way' && typedOf(pending, d) === '' && isUntouched(d, pending.draft[d.id]) ? (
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
                  // The control was used last, so it stands, not what was typed before.
                  ...untyped(p, d.id),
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
              onInput={value => keep(betting, reqId, d.id, value)}
              onSubmit={value => {
                keep(betting, reqId, d.id, value)
                void patch($, reqId, p => ({ ...p, assumptions: { ...p.assumptions, [d.id]: value } }))
              }}
            />
          ) : undefined,
          isGroup ? boxes(d) : undefined,
          isGroup ? (
            <Box flexDirection="row" flexWrap="wrap" gap={1}>
              {boxButtons(d)}
            </Box>
          ) : undefined,
        )}
      </Box>
    )
  })

  const choose = async (): Promise<void> => {
    const fresh = await now()
    if (fresh === undefined) return
    const open = all.find(d => typedOf(fresh, d) === '' && !isAnswered(d, fresh.draft[d.id]))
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
    await finish(fresh, [], d => ownAnswer(fresh, d))
  }

  const isReady = all.every(d => typedOf(pending, d) !== '' || isAnswered(d, pending.draft[d.id]))
  // Neither hands the choice back when it would land on a risky option: that one is the person's.
  const canDecide = (p: Pending): boolean =>
    restOf(p).length > 0 &&
    restOf(p).every(d => d.door !== 'one-way' && d.recommendation !== undefined && !isRiskyChoice(d, d.recommendation.value))
  const canPark = (p: Pending): boolean =>
    restOf(p).length > 0 && restOf(p).every(d => d.door !== 'one-way' && d.default !== undefined && !isRiskyChoice(d, d.default))
  // What a button covers: a question alone, all of a group, or what the person left open of it.
  const open = restOf(pending).length
  const covers = !isGroup ? 'one' : open > 0 && open < all.length ? 'rest' : 'all'
  // Checked again when pressed: what was drawn may be a press behind.
  const hand = async (can: (p: Pending) => boolean, fill: (d: Decision) => Answer): Promise<void> => {
    const fresh = await now()
    if (fresh !== undefined && can(fresh)) await finish(fresh, restOf(fresh), fill)
  }
  const dismiss = async (): Promise<void> => {
    const fresh = await now()
    if (fresh === undefined) return
    const rest = restOf(fresh)
    // With everything answered there is no rest: the button says "Dismiss all", and does.
    await finish(fresh, rest.length === 0 ? all : rest, d => ({ id: d.id, value: null, by: 'dismissed' }))
  }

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
      {isGroup ? [] : kids(boxes(all[0]!))}
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {kids(
          <Button key={`${pre}choose`} label={isGroup ? 'Confirm choices' : 'Choose'} variant={isReady ? 'primary' : 'secondary'} dimColor={!isReady} onPress={choose} />,
          canDecide(pending) ? (
            <Button
              key={`${pre}decide-for-me`}
              label={{ one: 'Decide for me', all: 'Decide all for me', rest: 'Decide the rest for me' }[covers]}
              onPress={() => hand(canDecide, d => ({ id: d.id, value: d.recommendation!.value, by: 'claude' }))}
            />
          ) : undefined,
          canPark(pending) ? (
            <Button
              key={`${pre}park`}
              label={{ one: 'Park for later', all: 'Park all for later', rest: 'Park the rest for later' }[covers]}
              onPress={() => hand(canPark, d => ({ id: d.id, value: d.default as Json, by: 'parked' }))}
            />
          ) : undefined,
          isGroup ? undefined : boxButtons(all[0]!),
          <Button key={`${pre}dismiss`} label={{ one: 'Dismiss', all: 'Dismiss all', rest: 'Dismiss the rest' }[covers]} dimColor onPress={dismiss} />,
        )}
      </Box>
    </Box>
  )
}
