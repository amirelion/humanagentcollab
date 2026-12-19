import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderElement, RenderSurface } from 'claude-code'

import type { Entry, Json, Look, PanelView } from '../types'
import { DEFAULTS, FIRST_VIEW, PANEL_SHAPE, SETTINGS_SHAPE } from './atoms'
import { controlFor } from './controls/index'
import type { El } from './controls/index'
import { kids } from './controls/types'
import { exportMarkdown } from './export'
import { accent, changeEntry, current, day, filterEntries, isAnswered, live, missingText, orderOf, retally, reworkText, setRemovedIn, shapeOf, untally, whoLine } from './model'
import { thumbs } from './feedback'
import { lookFor } from './looks'
import { changeRecord, clearRecord, loadPatterns, loadRecord, projectKey, projectName, savePatterns } from './store'
import { GRAY } from './svg'

const settingsAtom = atom({ plugin: 'hac', key: 'settings' } as const, DEFAULTS, SETTINGS_SHAPE)
const panelAtom = atom({ plugin: 'hac', key: 'panel' } as const, FIRST_VIEW, PANEL_SHAPE)
const recordRevAtom = atom({ plugin: 'hac', key: 'recordRev' } as const, 0)

const SHOWN = 40
// The most of a Markdown log drawn in the panel: one drawing holds 100,000 characters in all.
const MOST_SHOWN = 40_000
const CONSENT = 'Pressed a button on a past decision in the HAC record'

const FILTERS: readonly { id: PanelView['filter']; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'parked', label: 'Parked' },
  { id: 'claude', label: 'Claude decided' },
  { id: 'one-way', label: 'One-way' },
  { id: 'removed', label: 'Removed' },
]

const isSame = (a: Json | undefined, b: Json | undefined): boolean => JSON.stringify(a) === JSON.stringify(b)

// The color of the option an entry settled on, so the list reads at a glance.
function colorOf(e: Entry, look: Look, isReplaced = false): string {
  if (e.by === 'dismissed' || isReplaced || e.status === 'removed') return GRAY
  const at = (e.decision.options ?? []).findIndex(o => o.id === e.value)

  return at < 0 ? look.pick : accent(e.decision.options![at]!, at, look.palette)
}

// Function declarations, as the loader follows `$` across files only into those.
function closeEditor($: EngineInterface): Promise<unknown> {
  return update($, panelAtom, v => ({ tab: v.tab, filter: v.filter, ...(v.untold === undefined ? {} : { untold: v.untold }) }))
}

async function tell($: EngineInterface, text: string): Promise<boolean> {
  try {
    await $.prompt.submit({ text, consent: CONSENT })

    return true
  } catch {
    $.ui.toast('Saved, but Claude was not told. Say it in the chat.', { timeoutMs: 8000 })

    return false
  }
}

/**
 * Writes an entry's new answer. Claude is told to rework at once when the
 * decision was made in this session; one from another session waits for the
 * person's "Tell this session", as this session may have nothing to rework.
 */
async function applyChange($: EngineInterface, e: Entry, value: Json): Promise<void> {
  const key = await projectKey($)
  const now = await $.clock.now()
  await changeRecord($, key, list => changeEntry(list, e.id, value, 'user', now))
  await closeEditor($)
  // A parked answer the person keeps is now simply decided: nothing to rework.
  if (isSame(value, e.value)) return
  if (e.sessionId === (await $.session.id())) await tell($, reworkText(e, e.value, value, false))
  else await update($, panelAtom, v => ({ ...v, untold: [...(v.untold ?? []).filter(id => id !== e.id), e.id] }))
}

/**
 * Takes an entry off the record Claude reads, or brings it back: it is kept,
 * under Removed, and what it taught of the person's habits goes and comes with it.
 */
async function setRemoved($: EngineInterface, e: Entry, isRemoved: boolean): Promise<void> {
  // The habits follow the entry as stored, and only when it really moved.
  let moved: Entry | undefined
  await changeRecord($, await projectKey($), list => {
    const out = setRemovedIn(list, e.id, isRemoved)
    moved = out.moved

    return out.list
  })
  const was = moved as Entry | undefined
  if (was?.tallied !== undefined) await savePatterns($, (isRemoved ? untally : retally)(await loadPatterns($), was))
  await closeEditor($)
}

/** The Record tab: what was decided in this project, newest first, each one open to change. */
export async function drawRecord($: EngineInterface, el: El, surface: RenderSurface): Promise<RenderElement> {
  const { Box, Button, Code, Text } = el
  await read($, recordRevAtom)
  const view = await read($, panelAtom)
  const settings = await read($, settingsAtom)
  const look = lookFor(settings)
  const all = await loadRecord($, await projectKey($))
  const whose = `Decisions for ${await projectName($)}`
  if (all.length === 0) return <Text dimColor>{`${whose}: none on record yet.`}</Text>
  const list = filterEntries(all, view.filter)
  const removed = filterEntries(all, 'removed').length
  // An answer reads as replaced while its replacement stands; with that one removed, it is open again.
  const standing = new Set(live(all).map(e => e.id))

  const filters = (
    <Box flexDirection="row" gap={1} flexWrap="wrap">
      {FILTERS.filter(f => f.id !== 'removed' || removed > 0 || view.filter === 'removed').map(f => {
        const label = `${f.label} ${filterEntries(all, f.id).length}`

        return (
          <Button
            key={`filter-${f.id}`}
            label={view.filter === f.id ? `● ${label}` : label}
            variant={view.filter === f.id ? 'primary' : 'secondary'}
            onPress={() => update($, panelAtom, v => ({ ...v, filter: f.id }))}
          />
        )
      })}
    </Box>
  )

  const editor = (e: Entry): RenderElement => {
    const value = view.draft === undefined ? e.value : view.draft
    const save = async (): Promise<void> => {
      const fresh = await read($, panelAtom)
      // A ranking dismissed or answered in words is drawn in an order all the same: that order is what Save keeps.
      const shown = shapeOf(e.decision) === 'order' ? orderOf(e.decision, e.value) : e.value
      const next = fresh.draft === undefined ? shown : fresh.draft
      if (!isAnswered(e.decision, next)) {
        return void $.ui.toast(missingText(e.decision))
      }
      if (isSame(next, e.value) && e.status !== 'parked') return void (await closeEditor($))
      if (!isSame(next, e.value) && e.decision.door === 'one-way' && fresh.isConfirming !== true) {
        return void (await update($, panelAtom, v => ({ ...v, isConfirming: true })))
      }
      await applyChange($, e, next)
    }

    return (
      <Box flexDirection="column" gap={1} borderStyle="round" borderColor={colorOf(e, look)} paddingX={1}>
        {kids(
          controlFor(e.decision.kind).draw({
            el,
            surface,
            d: e.decision,
            value,
            look,
            // Enough text to choose again by, whatever the level for new questions.
            settings: settings.text === 'minimal' ? { ...settings, text: 'standard' } : settings,
            open: view.open ?? [],
            reqId: e.id,
            set: async next => {
              await update($, panelAtom, v =>
                v.editing === e.id ? { ...v, draft: typeof next === 'function' ? next(v.draft === undefined ? e.value : v.draft) : next } : v,
              )
            },
            toggleOpen: async (key: string) => {
              await update($, panelAtom, v => {
                const open = v.open ?? []

                return { ...v, open: open.includes(key) ? open.filter(k => k !== key) : [...open, key] }
              })
            },
          }),
          view.isConfirming === true ? (
            <Text color="error" weight="semibold">
              This one is hard to undo. Change it anyway?
            </Text>
          ) : undefined,
          <Box flexDirection="row" gap={1}>
            {view.isConfirming === true
              ? [
                  <Button key="change" label="Change" variant="primary" onPress={save} />,
                  <Button key="keep" label="Keep" onPress={() => closeEditor($)} />,
                ]
              : [
                  <Button key="save" label="Save" variant="primary" onPress={save} />,
                  <Button key="cancel" label="Cancel" onPress={() => closeEditor($)} />,
                ]}
          </Box>,
        )}
      </Box>
    )
  }

  // The log holds what the filter shows; removed answers are never in it.
  const logged = current(all).filter(e => list.some(x => x.id === e.id))
  const filterName = FILTERS.find(f => f.id === view.filter)?.label ?? 'All'
  const scope = `${await projectName($)}${view.filter === 'all' ? '' : ` · ${filterName}`}`
  const exportLog = async (from: RenderSurface): Promise<void> => {
    const text = exportMarkdown(logged, scope, await $.clock.now())
    const isCopied = (await $.ui.copy({ text, surface: from }).catch(() => undefined))?.isCopied === true
    if (isCopied) $.ui.toast('Decision log copied as Markdown')
    // Where nothing takes a copy, the log is shown to select by hand.
    await update($, panelAtom, v => ({ ...v, isExporting: !isCopied }))
  }
  const log = view.isExporting === true && logged.length > 0 ? exportMarkdown(logged, scope, await $.clock.now()) : undefined
  const exporting =
    logged.length === 0 ? undefined : (
      <Box flexDirection="column" gap={0}>
        {kids(
          <Button
            key="export"
            label={log === undefined ? 'Export Markdown' : 'Hide Markdown'}
            dimColor
            onPress={press =>
              log === undefined ? exportLog(press.surface) : update($, panelAtom, v => ({ ...v, isExporting: false }))
            }
          />,
          log === undefined ? undefined : (
            <Text size="footnote" dimColor wrap="wrap">
              {log.length > MOST_SHOWN
                ? 'It could not be copied, and it is too long to show here. Use /hac export instead.'
                : 'It could not be copied here. Select the text below.'}
            </Text>
          ),
          log === undefined || log.length > MOST_SHOWN ? undefined : <Code source={log} language="markdown" />,
        )}
      </Box>
    )

  const rows = list.slice(0, SHOWN).map(e => {
    const isReplaced = e.status === 'superseded' && e.supersededBy !== undefined && standing.has(e.supersededBy)
    const color = colorOf(e, look, isReplaced)
    const isUntold = (view.untold ?? []).includes(e.id) && e.history.length > 0
    const meta = [
      e.decision.door === 'one-way' ? 'one-way' : 'two-way',
      day(e.at),
      e.via === 'standard-box' ? "Claude's own question" : undefined,
      e.history.length > 0 ? `changed ${e.history.length}×` : undefined,
      e.id,
    ]
      .filter(part => part !== undefined)
      .join(' · ')

    return (
      <Box flexDirection="column" gap={0}>
        {kids(
          <Box flexDirection="row" gap={1}>
            <Text color={color}>●</Text>
            <Text weight="semibold" wrap="wrap">
              {e.title === e.decision.prompt ? e.title : `${e.title} · ${e.decision.prompt}`}
            </Text>
          </Box>,
          <Text wrap="wrap">
            {isReplaced ? `Replaced by ${e.supersededBy} · was: ${whoLine(e)}` : whoLine(e)}
          </Text>,
          e.note !== undefined && e.note !== '' ? (
            <Text size="footnote" dimColor wrap="wrap">{`Your note: ${e.note}`}</Text>
          ) : undefined,
          e.assumption !== undefined && e.assumption !== '' ? (
            <Text size="footnote" dimColor wrap="wrap">{`Betting on: ${e.assumption}`}</Text>
          ) : undefined,
          <Text size="caption" dimColor>
            {meta}
          </Text>,
          view.editing === e.id ? (
            editor(e)
          ) : e.status === 'removed' ? (
            <Button key={`restore-${e.id}`} label="Bring back" dimColor onPress={() => setRemoved($, e, false)} />
          ) : view.removing === e.id ? (
            <Box flexDirection="column" gap={0}>
              <Text size="footnote" wrap="wrap">
                Remove this answer from the Record? Claude stops seeing it. You can bring it back under Removed.
              </Text>
              <Box flexDirection="row" gap={1}>
                <Button key="remove-yes" label="Remove" variant="primary" onPress={() => setRemoved($, e, true)} />
                <Button key="remove-keep" label="Keep" onPress={() => closeEditor($)} />
              </Box>
            </Box>
          ) : (
            <Box flexDirection="row" gap={1}>
              {kids(
                isReplaced ? undefined : <Button
                  key={`edit-${e.id}`}
                  label="Change"
                  dimColor
                  onPress={() =>
                    update($, panelAtom, v => ({
                      tab: v.tab,
                      filter: v.filter,
                      ...(v.untold === undefined ? {} : { untold: v.untold }),
                      editing: e.id,
                    }))
                  }
                />,
                <Button
                  key={`remove-${e.id}`}
                  label="Remove"
                  dimColor
                  onPress={() =>
                    update($, panelAtom, v => ({
                      tab: v.tab,
                      filter: v.filter,
                      ...(v.untold === undefined ? {} : { untold: v.untold }),
                      removing: e.id,
                    }))
                  }
                />,
                isUntold ? (
                  <Button
                    key={`tell-${e.id}`}
                    label="Tell this session"
                    variant="primary"
                    onPress={async () => {
                      const isTold = await tell($, reworkText(e, e.history[0]!.value, e.value, true))
                      if (isTold) await update($, panelAtom, v => ({ ...v, untold: (v.untold ?? []).filter(id => id !== e.id) }))
                    }}
                  />
                ) : undefined,
              )}
            </Box>
          ),
          view.editing === e.id || e.by === 'dismissed' || isReplaced || e.status === 'removed'
            ? undefined
            : thumbs($, el, e),
        )}
      </Box>
    )
  })

  return (
    <Box flexDirection="column" gap={1}>
      {kids(
        filters,
        rows.length === 0 ? <Text dimColor>Nothing here.</Text> : rows,
        list.length > SHOWN ? (
          <Text size="caption" dimColor>{`${list.length - SHOWN} older ones are not shown. Ask Claude to look them up.`}</Text>
        ) : undefined,
        <Text size="caption" color="success">{`${whose}: ${live(all).length} on record${removed > 0 ? `, ${removed} removed` : ''}`}</Text>,
        exporting,
        view.isClearing === true ? (
          <Box flexDirection="column" gap={0}>
            <Text color="error" wrap="wrap">
              {`Delete all ${all.length} decisions on record for ${await projectName($)}, with their likes and dislikes? Claude stops seeing them. This cannot be undone.`}
            </Text>
            <Box flexDirection="row" gap={1}>
              <Button
                key="clear-yes"
                label="Delete all"
                variant="primary"
                onPress={async () => {
                  if (!(await clearRecord($))) $.ui.toast('The record could not be deleted. Try again.', { timeoutMs: 8000 })
                  await closeEditor($)
                }}
              />
              <Button key="clear-keep" label="Keep" onPress={() => closeEditor($)} />
            </Box>
          </Box>
        ) : (
          <Button
            key="clear"
            label="Clear this project's record"
            dimColor
            onPress={() =>
              update($, panelAtom, v => ({
                tab: v.tab,
                filter: v.filter,
                ...(v.untold === undefined ? {} : { untold: v.untold }),
                isClearing: true,
              }))
            }
          />
        ),
      )}
    </Box>
  )
}
