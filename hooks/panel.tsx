import { atom, read, update } from 'claude-code'
import type { ElementTable, EngineInterface, RenderElement, RenderSurface } from 'claude-code'

import type { PanelView, Settings } from '../types'
import { DEFAULTS, FIRST_VIEW, PANEL_SHAPE, SETTINGS_SHAPE } from './atoms'
import type { El } from './controls/index'
import { saveSettings } from './store'
import { drawLooks } from './themes'

const settingsAtom = atom({ plugin: 'hac', key: 'settings' } as const, DEFAULTS, SETTINGS_SHAPE)
const panelAtom = atom({ plugin: 'hac', key: 'panel' } as const, FIRST_VIEW, PANEL_SHAPE)

const TABS: readonly { id: PanelView['tab']; label: string }[] = [
  { id: 'decide', label: 'Decide' },
  { id: 'record', label: 'Record' },
  { id: 'looks', label: 'Looks' },
  { id: 'settings', label: 'Settings' },
]

const TONES = ['To the point', 'Dry', 'Light', 'Playful', 'Full comedy']

export const GREEN = '#639922'
export const BLUE = '#378ADD'
export const DIM = '#888780'

type Choice = { key: string; label: string; isOn: boolean; patch: Partial<Settings> }

function settingsRows(s: Settings): readonly { title: string; hint: string; choices: Choice[] }[] {
  const pair = (
    name: 'enabled' | 'takeover' | 'patterns',
    value: boolean,
  ): Choice[] => [
    { key: `${name}-on`, label: 'On', isOn: value, patch: { [name]: true } },
    { key: `${name}-off`, label: 'Off', isOn: !value, patch: { [name]: false } },
  ]

  return [
    { title: 'HAC', hint: 'Off puts Claude back to plain questions.', choices: pair('enabled', s.enabled) },
    {
      title: "Take over Claude's built-in questions",
      hint: 'Redraws the standard question box as cards.',
      choices: pair('takeover', s.takeover),
    },
    {
      title: 'Where questions appear',
      hint: "In a panel beside the chat, under Claude's message, or both.",
      choices: (
        [
          ['panel', 'Side panel'],
          ['chat', 'In the chat'],
          ['both', 'Both'],
        ] as const
      ).map(([place, label]) => ({ key: `place-${place}`, label, isOn: s.place === place, patch: { place } })),
    },
    {
      title: 'Text',
      hint: 'How much each option says before you open it.',
      choices: (['minimal', 'standard', 'full'] as const).map(text => ({
        key: `text-${text}`,
        label: text[0]!.toUpperCase() + text.slice(1),
        isOn: s.text === text,
        patch: { text },
      })),
    },
    {
      title: `Tone: ${TONES[s.tone - 1]}`,
      hint: '1 is to the point, 5 is full comedy. Options and ratings never change.',
      choices: ([1, 2, 3, 4, 5] as const).map(tone => ({
        key: `tone-${tone}`,
        label: String(tone),
        isOn: s.tone === tone,
        patch: { tone },
      })),
    },
    {
      title: 'Learn my patterns',
      hint: "Marks your usual choice when it differs from Claude's pick. It never picks for you.",
      choices: pair('patterns', s.patterns),
    },
  ]
}

export async function drawPanel(
  $: EngineInterface,
  el: ElementTable,
  surface: RenderSurface,
  body: (view: PanelView) => Promise<RenderElement>,
): Promise<RenderElement> {
  const { Box, Button, Text } = el
  const view = await read($, panelAtom)
  const settings = await read($, settingsAtom)

  const tabs = (
    <Box flexDirection="row" gap={1}>
      {TABS.map(tab => (
        <Button
          key={`tab-${tab.id}`}
          label={view.tab === tab.id ? `● ${tab.label}` : tab.label}
          variant={view.tab === tab.id ? 'primary' : 'secondary'}
          onPress={() => update($, panelAtom, v => ({ ...v, tab: tab.id, editing: undefined, isDeleting: false }))}
        />
      ))}
    </Box>
  )

  if (view.tab !== 'settings') {
    return (
      <Box flexDirection="column" gap={1}>
        {tabs}
        {view.tab === 'looks' ? await drawLooks($, el as unknown as El, surface) : await body(view)}
      </Box>
    )
  }

  return (
    <Box flexDirection="column" gap={1}>
      {tabs}
      {settingsRows(settings).map(row => (
        <Box flexDirection="column">
          <Text weight="medium">{row.title}</Text>
          <Text dimColor size="caption">
            {row.hint}
          </Text>
          <Box flexDirection="row" gap={1} flexWrap="wrap">
            {row.choices.map(choice => (
              <Button
                key={choice.key}
                label={choice.isOn ? `● ${choice.label}` : choice.label}
                variant={choice.isOn ? 'primary' : 'secondary'}
                onPress={async () => {
                  await saveSettings($, choice.patch)
                  if (choice.key.startsWith('enabled-')) {
                    $.ui.invalidate('tool.offer')
                  }
                }}
              />
            ))}
          </Box>
        </Box>
      ))}
    </Box>
  )
}
