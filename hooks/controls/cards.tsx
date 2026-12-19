import type { RenderElement } from 'claude-code'

import type { Json, Option } from '../../types'
import { accent } from '../model'
import { head, meters } from '../svg'
import { picture } from './picture'
import { kids } from './types'
import type { Control, DrawCtx } from './types'

const WIDTH = 28
// Room for More beside the card: under it, it would cost a row per option.
const MORE = 6

export const cards: Control = {
  kind: 'cards',
  sits: 'inline',
  guidance:
    'cards: two to six options to pick from (set `multi: true` to allow several). Supply `options`, each with a label, an icon and, where they differ, meters.',
  draw,
}

function draw(ctx: DrawCtx): RenderElement {
  const { Box, Button, Text, Svg } = ctx.el
  const { d, value, settings } = ctx
  const options = d.options ?? []
  // Only what is an option: a dismissed answer, or one in words, picks none.
  const read = (v: Json | undefined): Json[] => (Array.isArray(v) ? v : [v]).filter((id): id is string => options.some(o => o.id === id))
  const picked = new Set<Json>(read(value))
  const pick = d.recommendation?.value
  const isPick = (o: Option): boolean => (Array.isArray(pick) ? pick.includes(o.id) : pick === o.id)
  // Whether the surface draws what a Button holds (a card), or its label alone.
  const drawsCards = ctx.surface === 'desktop' && Svg !== undefined

  const toggle = (o: Option): Promise<void> =>
    d.multi === true
      ? ctx.set(now => (read(now).includes(o.id) ? read(now).filter(id => id !== o.id) : [...read(now), o.id]))
      : ctx.set(o.id)

  const opened: RenderElement[] = []
  const tiles = options.map((o, i) => {
    const key = `${d.id}/${o.id}`
    const color = accent(o, i, ctx.look.palette)
    const isSelected = picked.has(o.id)
    const isOpen = settings.text === 'full' || ctx.open.includes(key)
    const name =
      `${isSelected ? '● ' : ''}${o.label}` +
      (isPick(o) ? ` · Claude's pick ${d.recommendation?.confidence}%` : '') +
      (o.risky === true ? ' · ⚠ risky' : '') +
      (ctx.hint === o.id ? ' · your usual way' : '')

    const top =
      Svg === undefined
        ? undefined
        : head(
            o,
            {
              accent: color,
              isSelected,
              isFaded: picked.size > 0 && !isSelected,
              ...(isPick(o) ? { pick: d.recommendation?.confidence ?? 0 } : {}),
              isRisky: o.risky === true,
              isUsual: ctx.hint === o.id,
            },
            ctx.look,
          )
    const bars = settings.text === 'minimal' || o.meters === undefined || Svg === undefined ? undefined : meters(o.meters)
    const more = [
      settings.text !== 'minimal' && o.summary !== undefined ? (
        <Text size="footnote" wrap="wrap">
          {o.summary}
        </Text>
      ) : undefined,
      bars !== undefined && bars.height > 0 ? (
        picture(ctx.el, { ...bars, width: 208 })
      ) : undefined,
    ].filter(x => x !== undefined)

    if (isOpen && o.detail !== undefined) {
      opened.push(
        <Box flexDirection="column" borderStyle="round" borderColor={color} paddingX={1}>
          <Text weight="semibold">{o.label}</Text>
          <Text wrap="wrap">{o.detail}</Text>
        </Box>,
      )
    }

    const toggleMore =
      settings.text !== 'full' && (o.detail !== undefined || (settings.text === 'minimal' && (o.summary !== undefined || o.meters !== undefined))) ? (
        <Button key={`${ctx.pre ?? ''}more-${key}`} label={ctx.open.includes(key) ? 'Less' : 'More'} plain dimColor onPress={() => ctx.toggleOpen(key)} />
      ) : undefined

    // At minimal, More also brings back the summary and meters it left out.
    const extra =
      settings.text === 'minimal' && ctx.open.includes(key)
        ? [
            o.summary !== undefined ? (
              <Text size="footnote" wrap="wrap">
                {o.summary}
              </Text>
            ) : undefined,
            o.meters !== undefined && Svg !== undefined
              ? (() => {
                  const m = meters(o.meters)

                  return picture(ctx.el, { ...m, width: 208 })
                })()
              : undefined,
          ].filter(x => x !== undefined)
        : []

    return (
      <Box flexDirection="row" alignItems="flex-start" gap={0}>
        <Box flexDirection="column" width={WIDTH} gap={0}>
        {drawsCards && top !== undefined ? (
          <Button key={`${ctx.pre ?? ''}${key}`} plain onPress={() => toggle(o)}>
            <Box flexDirection="column" gap={0}>
              {picture(ctx.el, { ...top, alt: name, width: 208 })}
              {kids(more, extra)}
            </Box>
          </Button>
        ) : (
          <Box flexDirection="column" gap={0}>
            {kids(
              top !== undefined ? picture(ctx.el, { ...top, alt: o.label, width: 208 }) : undefined,
              <Button key={`${ctx.pre ?? ''}${key}`} label={name} variant={isSelected ? 'primary' : 'secondary'} onPress={() => toggle(o)} />,
              more,
              extra,
            )}
          </Box>
        )}
        </Box>
        {kids(toggleMore === undefined ? undefined : <Box width={MORE}>{toggleMore}</Box>)}
      </Box>
    )
  })

  return (
    <Box flexDirection="column" gap={1}>
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {tiles}
      </Box>
      {kids(
        d.multi === true ? (
          <Text size="caption" dimColor>
            Pick as many as apply.
          </Text>
        ) : undefined,
        opened,
      )}
    </Box>
  )
}
