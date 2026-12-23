import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderElement } from 'claude-code'

import { FIRST_VIEW, PANEL_SHAPE } from './atoms'
import type { El } from './controls/index'
import { kids } from './controls/types'
import { MAX_ENTRIES, day } from './model'
import { clearRecord, hasOtherRecords, moveRecordHere, otherRecords, projectName } from './store'
import type { OtherRecord } from './store'

const panelAtom = atom({ plugin: 'hac', key: 'panel' } as const, FIRST_VIEW, PANEL_SHAPE)

// How many records are listed at first, and with each press of Show more.
const STEP = 20

const counted = (n: number): string => `${n} decision${n === 1 ? '' : 's'}`

function askAbout($: EngineInterface, key: string, doing: 'move' | 'clear'): Promise<unknown> {
  return update($, panelAtom, v => ({ ...v, others: v.others ?? STEP, other: { key, doing } }))
}

function stopAsking($: EngineInterface): Promise<unknown> {
  return update($, panelAtom, ({ other: _, ...v }) => v)
}

async function carryOut($: EngineInterface, r: OtherRecord, doing: 'move' | 'clear'): Promise<void> {
  const isDone = doing === 'move' ? await moveRecordHere($, r.key) : await clearRecord($, r.key)
  if (!isDone) {
    $.ui.toast(doing === 'move' ? 'Not everything could be moved, so the old record is still there. Try again.' : 'The record could not be deleted. Try again.', {
      timeoutMs: 8000,
    })
  }
  await stopAsking($)
}

/**
 * The records of other folders, below this project's own: one is left behind
 * when its folder is renamed, moved or deleted. Each can be moved here or
 * cleared, and only the person does either.
 */
export async function drawOthers($: EngineInterface, el: El, ownCount: number): Promise<RenderElement | undefined> {
  const { Box, Button, Text } = el
  if (!(await hasOtherRecords($))) return undefined
  const view = await read($, panelAtom)
  const isOpen = view.others !== undefined
  // Reading them all takes a while: only for the list, or to offer one to a project without a record.
  const all = isOpen || ownCount === 0 ? await otherRecords($) : []
  const here = await projectName($)
  const namesake = ownCount === 0 ? all.find(r => r.isNamesake && r.count > 0 && !r.isCopied) : undefined

  const offer =
    ownCount > 0 || isOpen ? undefined : namesake === undefined ? (
      <Text wrap="wrap">Renamed or moved this folder? Its decisions are kept under its old name, below.</Text>
    ) : (
      <Box flexDirection="column" gap={0}>
        <Text wrap="wrap">
          {`Another folder named ${namesake.name}${namesake.path === undefined ? '' : ` (${namesake.path})`} has ${counted(namesake.count)}. If it is this project, moved, you can bring them here.`}
        </Text>
        <Button key="offer-move" label="Move them here" onPress={() => askAbout($, namesake.key, 'move')} />
      </Box>
    )

  const asking = (r: OtherRecord, doing: 'move' | 'clear'): RenderElement => (
    <Box flexDirection="column" gap={0}>
      <Text {...(doing === 'clear' ? { color: 'error' as const } : {})} wrap="wrap">
        {doing === 'clear'
          ? `Delete all ${counted(r.count)} on record for ${r.name}, with their likes and dislikes? This cannot be undone.`
          : `Move ${counted(r.count)} from ${r.name} into ${here}, with their likes and dislikes? Claude then sees them here, and ${r.name} no longer has them.${
              r.count + ownCount > MAX_ENTRIES ? ` A project keeps its newest ${MAX_ENTRIES}: older ones go at the next answer.` : ''
            }`}
      </Text>
      <Box flexDirection="row" gap={1}>
        <Button key="other-yes" label={doing === 'clear' ? 'Delete all' : 'Move here'} variant="primary" onPress={() => carryOut($, r, doing)} />
        <Button key="other-keep" label="Keep" onPress={() => stopAsking($)} />
      </Box>
    </Box>
  )

  const rows = all.slice(0, view.others ?? 0).map(r => (
    <Box flexDirection="column" gap={0}>
      {kids(
        <Text weight="semibold" wrap="wrap">
          {r.name}
        </Text>,
        <Text size="footnote" dimColor wrap="wrap">
          {[counted(r.count), r.latest === undefined ? undefined : `latest ${day(r.latest)}`, r.path, r.isCopied ? 'already in the record of sessions without a folder' : undefined]
            .filter(part => part !== undefined)
            .join(' · ')}
        </Text>,
        view.other?.key === r.key ? (
          asking(r, view.other.doing)
        ) : (
          <Box flexDirection="row" gap={1}>
            {kids(
              r.count === 0 || r.isCopied ? undefined : <Button key={`move-${r.key}`} label="Move here" dimColor onPress={() => askAbout($, r.key, 'move')} />,
              <Button key={`clear-${r.key}`} label="Clear" dimColor onPress={() => askAbout($, r.key, 'clear')} />,
            )}
          </Box>
        ),
      )}
    </Box>
  ))

  return (
    <Box flexDirection="column" gap={1}>
      {kids(
        offer,
        <Button
          key="others"
          label={isOpen ? "Hide other folders' records" : "Other folders' records"}
          dimColor
          onPress={() => update($, panelAtom, ({ others, other: _, ...v }) => (others === undefined ? { ...v, others: STEP } : v))}
        />,
        isOpen ? (
          <Text size="footnote" dimColor wrap="wrap">
            A folder that was renamed, moved or deleted leaves its record here.
          </Text>
        ) : undefined,
        rows,
        isOpen && all.length > rows.length ? (
          <Button key="others-more" label={`Show more (${all.length - rows.length})`} dimColor onPress={() => update($, panelAtom, v => ({ ...v, others: (v.others ?? 0) + STEP }))} />
        ) : undefined,
      )}
    </Box>
  )
}
