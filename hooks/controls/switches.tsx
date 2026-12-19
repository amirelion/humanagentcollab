import type { RenderElement } from 'claude-code'

import type { Json } from '../../types'
import { toggle } from '../svg'
import { picture } from './picture'
import { kids } from './types'
import type { Control, DrawCtx } from './types'

export const switches: Control = {
  kind: 'switches',
  sits: 'inline',
  guidance:
    'switches: several independent yes/no calls in one go. Supply `items` (each a label and, where it helps, a detail); a recommendation or default is `{ itemId: true|false }`.',
  draw,
}

function draw(ctx: DrawCtx): RenderElement {
  const { Box, Button, Text, Svg } = ctx.el
  const { d, settings } = ctx
  const read = (v: Json | undefined): Record<string, Json> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Json>) : {})
  const value = read(ctx.value)
  const pick = d.recommendation?.value as Record<string, Json> | undefined
  // Whether the surface draws what a Button holds (the switch), or its label alone.
  const drawsSwitch = ctx.surface === 'desktop' && Svg !== undefined
  const on = ctx.look.palette[0]!

  return (
    <Box flexDirection="column" gap={0}>
      {(d.items ?? []).map(item => {
        const isOn = value[item.id] === true
        const flip = (): Promise<void> => ctx.set(now => ({ ...read(now), [item.id]: read(now)[item.id] !== true }))
        const said = `${item.label}: ${isOn ? 'yes' : 'no'}`
        const picked = pick !== undefined && typeof pick[item.id] === 'boolean' ? pick[item.id] : undefined

        return drawsSwitch ? (
          <Box flexDirection="row" gap={1}>
            {/* Its width is held too: the words beside it would wrap anew while the picture is out. */}
            <Box width={6} flexShrink={0}>
              <Button key={`${ctx.pre ?? ''}${d.id}/${item.id}`} plain onPress={flip}>
                {picture(ctx.el, { source: toggle(isOn, on), alt: said, width: 44, height: 24 })}
              </Button>
            </Box>
            <Box flexDirection="column" gap={0}>
              {kids(
                <Text weight={isOn ? 'semibold' : 'regular'} wrap="wrap">
                  {item.label}
                </Text>,
                settings.text !== 'minimal' && item.detail !== undefined ? (
                  <Text size="footnote" dimColor wrap="wrap">
                    {item.detail}
                  </Text>
                ) : undefined,
                picked !== undefined ? (
                  <Text size="caption">
                    <Text color={ctx.look.pick}>★</Text>
                    {` Claude would say ${picked === true ? 'yes' : 'no'}`}
                  </Text>
                ) : undefined,
              )}
            </Box>
          </Box>
        ) : (
          <Box flexDirection="column" gap={0}>
            {kids(
              <Button
                key={`${ctx.pre ?? ''}${d.id}/${item.id}`}
                label={`${isOn ? '● Yes' : '○ No'} · ${item.label}`}
                variant={isOn ? 'primary' : 'secondary'}
                onPress={flip}
              />,
              settings.text !== 'minimal' && item.detail !== undefined ? (
                <Text size="footnote" dimColor wrap="wrap">
                  {item.detail}
                </Text>
              ) : undefined,
            )}
          </Box>
        )
      })}
    </Box>
  )
}
