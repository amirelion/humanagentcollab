import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderElement, RenderSurface } from 'claude-code'

import type { Look } from '../types'
import { DEFAULTS, FIRST_VIEW, PANEL_SHAPE, SETTINGS_SHAPE } from './atoms'
import type { El } from './controls/index'
import { picture } from './controls/picture'
import { kids } from './controls/types'
import {
  DEFAULT_LOOK,
  LOOK_LABELS,
  LOOK_NAMES,
  MAX_THEMES,
  SWATCHES,
  cleanName,
  isBuiltIn,
  lookFor,
  slotValue,
  slotsOf,
  toHex,
  withSlot,
  themeOf,
} from './looks'
import { saveSettings } from './store'
import { head } from './svg'

const settingsAtom = atom({ plugin: 'hac', key: 'settings' } as const, DEFAULTS, SETTINGS_SHAPE)
const SWATCH_ROWS = [0, 9].map(from => SWATCHES.slice(from, from + 9))
const panelAtom = atom({ plugin: 'hac', key: 'panel' } as const, FIRST_VIEW, PANEL_SHAPE)

const swatch = (color: string, isOn: boolean): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">` +
  `<rect x="2" y="2" width="22" height="22" rx="6" fill="${color}" stroke="#888780" stroke-width="1"/>` +
  (isOn ? `<rect x="0.75" y="0.75" width="24.5" height="24.5" rx="7.5" fill="none" stroke="#378ADD" stroke-width="1.5"/>` : '') +
  `</svg>`

// Function declarations, as the loader follows `$` across files only into those.

/** Sets one color of the look in use, when it is one of the person's own. */
async function setSlot($: EngineInterface, slot: string, color: string | undefined): Promise<void> {
  const settings = await read($, settingsAtom)
  const own = themeOf(settings.themes, settings.look)
  if (own === undefined) return
  await saveSettings($, now => {
    const mine = themeOf(now.themes, settings.look)

    return mine === undefined ? {} : { themes: { ...now.themes, [settings.look]: withSlot(mine, slot, color) } }
  })
}

/** Saves the look in use as a new one of the person's own, and switches to it. */
async function copyLook($: EngineInterface): Promise<void> {
  const settings = await read($, settingsAtom)
  if (Object.keys(settings.themes).length >= MAX_THEMES) {
    return void $.ui.toast(`You have ${MAX_THEMES} looks of your own. Delete one to make room.`)
  }
  const look: Look = { ...lookFor(settings), palette: [...lookFor(settings).palette] }
  await saveSettings($, now => {
    // Named and counted against what is stored now: another session may have made looks since.
    if (Object.keys(now.themes).length >= MAX_THEMES) return {}
    let n = 1
    while (themeOf(now.themes, `My look ${n}`) !== undefined) n++

    return { look: `My look ${n}`, themes: { ...now.themes, [`My look ${n}`]: look } }
  })
  await update($, panelAtom, v => ({ ...v, slot: 'card', isDeleting: false }))
}

async function renameLook($: EngineInterface, typed: string): Promise<void> {
  const settings = await read($, settingsAtom)
  const own = themeOf(settings.themes, settings.look)
  const name = cleanName(typed)
  if (own === undefined || name === settings.look) return
  if (name === undefined || themeOf(settings.themes, name) !== undefined) {
    return void $.ui.toast('Use a new name of up to 24 letters, digits or spaces (not Light, Dark or Colorful).')
  }
  await saveSettings($, now => {
    const { [settings.look]: mine, ...rest } = now.themes

    return mine === undefined || rest[name] !== undefined ? {} : { look: name, themes: { ...rest, [name]: mine } }
  })
}

async function deleteLook($: EngineInterface): Promise<void> {
  const settings = await read($, settingsAtom)
  await saveSettings($, now => {
    const { [settings.look]: _, ...rest } = now.themes

    return { look: DEFAULT_LOOK, themes: rest }
  })
  await update($, panelAtom, v => ({ ...v, isDeleting: false }))
}

/**
 * The Looks tab: the three built-in looks and the person's own,
 * a sample of the one in use, and, for one of their own, its colors to set
 * by swatch or by hex, its name, and Delete.
 */
export async function drawLooks($: EngineInterface, el: El, surface: RenderSurface): Promise<RenderElement> {
  const { Box, Button, Input, Text, Svg } = el
  const settings = await read($, settingsAtom)
  const view = await read($, panelAtom)
  const look = lookFor(settings)
  const current = isBuiltIn(settings.look) || themeOf(settings.themes, settings.look) !== undefined ? settings.look : DEFAULT_LOOK
  const own = themeOf(settings.themes, current)
  // Whether the surface draws what a Button holds (a swatch), or its label alone.
  const drawsSwatches = surface === 'desktop' && Svg !== undefined

  const choice = (name: string, label: string): RenderElement => (
    <Button
      key={`look-${name}`}
      label={current === name ? `● ${label}` : label}
      variant={current === name ? 'primary' : 'secondary'}
      onPress={async () => {
        await saveSettings($, { look: name })
        await update($, panelAtom, v => ({ ...v, isDeleting: false }))
      }}
    />
  )

  const sample = (index: number, isSelected: boolean): RenderElement | undefined => {
    if (Svg === undefined) return undefined
    const top = head(
      { label: isSelected ? 'The one you picked' : 'A sample option', icon: isSelected ? 'check' : 'spark' },
      {
        accent: look.palette[index % look.palette.length]!,
        isSelected,
        isFaded: false,
        isRisky: !isSelected,
        isUsual: isSelected,
        ...(isSelected ? {} : { pick: 80 }),
      },
      look,
    )

    // As wide as a card of a question: the two would trade places while the pictures are out.
    return (
      <Box width={28} flexShrink={0}>
        {picture(el, { ...top, alt: isSelected ? 'A picked card in this look' : 'A sample card in this look', width: 208 })}
      </Box>
    )
  }

  const editor = (theme: Look): RenderElement => {
    const slots = slotsOf(theme)
    const slot = slots.some(s => s.id === view.slot) ? view.slot! : 'card'
    const value = slotValue(theme, slot)
    const auto =
      slot === 'card'
        ? { key: 'card-accent', label: "Each option's own color" }
        : slot === 'ink'
          ? { key: 'ink-auto', label: 'Automatic' }
          : slot === 'border'
            ? { key: 'border-none', label: 'No outline' }
            : undefined

    return (
      <Box flexDirection="column" gap={1} borderStyle="round" borderColor={theme.pick} paddingX={1}>
        {kids(
          <Input
            key="theme-name"
            label="Name of this look"
            value={current}
            submitLabel="Rename"
            onSubmit={typed => void renameLook($, typed)}
          />,
          <Text size="caption" dimColor>
            Pick a part, then a color for it.
          </Text>,
          <Box flexDirection="row" gap={1} flexWrap="wrap">
            {slots.map(s => (
              <Button
                key={`slot-${s.id}`}
                label={s.id === slot ? `● ${s.label}` : s.label}
                variant={s.id === slot ? 'primary' : 'secondary'}
                onPress={() => update($, panelAtom, v => ({ ...v, slot: s.id }))}
              />
            ))}
          </Box>,
          <Text size="footnote" wrap="wrap">
            {`${slots.find(s => s.id === slot)!.label}: ${value ?? auto?.label ?? ''}`}
          </Text>,
          // In rows of their own, so that none depends on how wide the pictures are.
          SWATCH_ROWS.map(colors => (
          <Box flexDirection="row" gap={0}>
            {colors.map(color =>
              drawsSwatches ? (
                <Button key={`swatch-${color}`} plain onPress={() => setSlot($, slot, color)}>
                  {picture(el, { source: swatch(color, color === value), alt: color, width: 26, height: 26 })}
                </Button>
              ) : (
                <Button key={`swatch-${color}`} label={color === value ? `● ${color}` : color} onPress={() => setSlot($, slot, color)} />
              ),
            )}
          </Box>
          )),
          auto !== undefined ? (
            <Button
              key={auto.key}
              label={value === undefined ? `● ${auto.label}` : auto.label}
              variant={value === undefined ? 'primary' : 'secondary'}
              onPress={() => setSlot($, slot, undefined)}
            />
          ) : undefined,
          <Input
            key="hex"
            label="Or type a color"
            placeholder="#RRGGBB"
            value={value ?? ''}
            submitLabel="Set"
            onSubmit={typed => {
              const color = toHex(typed)
              if (color === undefined) return void $.ui.toast('Write the color as #RRGGBB, like #1D9E75.')
              void setSlot($, slot, color)
            }}
          />,
          view.isDeleting === true ? (
            <Box flexDirection="column" gap={0}>
              <Text weight="semibold" color="error" wrap="wrap">{`Delete "${current}"? It cannot be brought back.`}</Text>
              <Box flexDirection="row" gap={1}>
                <Button key="theme-delete-yes" label="Delete it" variant="primary" onPress={() => deleteLook($)} />
                <Button key="theme-delete-no" label="Keep it" onPress={() => update($, panelAtom, v => ({ ...v, isDeleting: false }))} />
              </Box>
            </Box>
          ) : (
            <Button key="theme-delete" label="Delete this look" dimColor onPress={() => update($, panelAtom, v => ({ ...v, isDeleting: true }))} />
          ),
        )}
      </Box>
    )
  }

  return (
    <Box flexDirection="column" gap={0}>
      <Text weight="medium">Look</Text>
      <Text dimColor size="caption" wrap="wrap">
        The colors of the cards and badges. It stays for every session. Tell Claude a look you want and it drafts one for you.
      </Text>
      {kids(
        <Box flexDirection="row" gap={1} flexWrap="wrap">
          {kids(
            LOOK_NAMES.map(name => choice(name, LOOK_LABELS[name])),
            Object.keys(settings.themes).map(name => choice(name, name)),
            <Button key="theme-new" label="＋ New look from this one" dimColor onPress={() => copyLook($)} />,
          )}
        </Box>,
        <Box flexDirection="row" gap={1} flexWrap="wrap">
          {kids(sample(0, false), sample(1, true))}
        </Box>,
        own !== undefined ? editor(own) : undefined,
      )}
    </Box>
  )
}
