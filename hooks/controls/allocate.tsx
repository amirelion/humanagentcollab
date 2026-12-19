import type { RenderElement } from 'claude-code'

import { accent, leftOf, partsOf, rebalance } from '../model'
import { kids } from './types'
import type { Control, DrawCtx } from './types'

const num = (n: number): string => String(Number(n.toFixed(4)))

export const allocate: Control = {
  kind: 'allocate',
  sits: 'inline',
  guidance:
    'allocate: split a budget, time or 100% between things. Supply `items` (2 to 12 buckets, each a label and, where it helps, a detail) and, when it is not 100%, the `total` with its `unit` and a `step` (1 for things that cannot be cut up, such as people); a recommendation or default is `{ itemId: number }` and must add up to the total exactly.',
  draw,
}

function draw(ctx: DrawCtx): RenderElement {
  const { Box, Button, Text, Client } = ctx.el
  const { d, settings } = ctx
  const [total, step, unit] = [d.total ?? 100, d.step ?? 5, d.unit ?? '']
  const parts = partsOf(d, ctx.value)
  const left = leftOf(d, parts)
  const canDrag = ctx.surface === 'desktop' && Client !== undefined

  // A plain step, not a snap to the scale: taking 5 from one and giving it to another keeps the total.
  // The last step is a shorter one where less than a whole step is missing, so the total can always be met.
  const give = (id: string, by: 1 | -1): Promise<void> =>
    ctx.set(now => {
      const was = partsOf(d, now)
      const missing = leftOf(d, was) * by
      const size = missing > 0 && missing < step ? missing : step

      return { ...was, [id]: Number(Math.min(total, Math.max(0, was[id]! + by * size)).toFixed(6)) }
    })

  return (
    <Box flexDirection="column" gap={0}>
      {(d.items ?? []).map((item, i) => {
        const value = parts[item.id]!
        const color = accent({ id: item.id, label: item.label }, i, ctx.look.palette)

        return (
          <Box flexDirection="column" gap={0}>
            {kids(
              <Text wrap="wrap">
                <Text color={color}>●</Text>
                {` ${item.label}`}
              </Text>,
              settings.text !== 'minimal' && item.detail !== undefined ? (
                <Text size="footnote" dimColor wrap="wrap">
                  {item.detail}
                </Text>
              ) : undefined,
              canDrag ? (
                <Client
                  key={`${ctx.pre ?? ''}drag-${d.id}/${item.id}`}
                  module="./drag.tsx"
                  width={32}
                  height={1}
                  props={{ reqId: ctx.reqId, id: `${d.id}/${item.id}`, min: 0, max: total, step, value, color }}
                />
              ) : undefined,
              <Box flexDirection="row" gap={1}>
                <Button key={`${ctx.pre ?? ''}${d.id}/${item.id}/minus`} label="−" dimColor={value <= 0} onPress={() => give(item.id, -1)} />
                <Text weight="semibold">{`${num(value)}${unit}`}</Text>
                <Button key={`${ctx.pre ?? ''}${d.id}/${item.id}/plus`} label="＋" dimColor={value >= total} onPress={() => give(item.id, 1)} />
              </Box>,
            )}
          </Box>
        )
      })}
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {kids(
          <Text weight="semibold" color={left === 0 ? 'success' : 'error'}>
            {left === 0
              ? `✓ Adds up to ${num(total)}${unit}`
              : left > 0
                ? `${num(left)}${unit} remaining of ${num(total)}${unit}`
                : `${num(-left)}${unit} over ${num(total)}${unit}`}
          </Text>,
          left === 0 ? undefined : (
            <Button key={`${ctx.pre ?? ''}${d.id}/rebalance`} label={`Rebalance to ${num(total)}${unit}`} onPress={() => ctx.set(now => rebalance(d, now))} />
          ),
        )}
      </Box>
    </Box>
  )
}
