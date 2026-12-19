import type { RenderElement } from 'claude-code'

import { accent, orderOf } from '../model'
import { kids } from './types'
import type { Control, DrawCtx } from './types'

export const rank: Control = {
  kind: 'rank',
  sits: 'inline',
  guidance:
    'rank: put things in order of priority, first to last, when the order itself is the answer. Supply `items` (2 to 12, each a label and, where it helps, a detail); a recommendation or default is the list of item ids, first to last.',
  draw,
}

// Moved with buttons on every surface: the elements a mod draws with have no
// drag of their own, and a pointer region would need rows of one fixed height,
// where a long label wraps.
function draw(ctx: DrawCtx): RenderElement {
  const { Box, Button, Text } = ctx.el
  const { d, settings } = ctx
  const order = orderOf(d, ctx.value)
  const items = order.map(id => d.items!.find(i => i.id === id)!)

  const move = (id: string, by: -1 | 1): Promise<void> =>
    ctx.set(now => {
      const next = orderOf(d, now)
      const from = next.indexOf(id)
      const to = from + by
      if (to >= 0 && to < next.length) [next[from], next[to]] = [next[to]!, next[from]!]

      return next
    })

  return (
    <Box flexDirection="column" gap={0}>
      {kids(
        // Nothing of Claude's is set in advance here, so the order shown says whose it is.
        d.door === 'one-way' && ctx.isUntouched === true ? (
          <Text size="caption" dimColor wrap="wrap">
            Shown in the order they were listed, not ranked yet
          </Text>
        ) : undefined,
        items.map((item, i) => (
          <Box flexDirection="row" gap={1}>
            {/* Keyed by the item, so the same button moves it again and again. */}
            <Box flexDirection="row" gap={0} flexShrink={0}>
              <Button key={`${ctx.pre ?? ''}${d.id}/${item.id}/up`} label="↑" dimColor={i === 0} onPress={() => move(item.id, -1)} />
              <Button key={`${ctx.pre ?? ''}${d.id}/${item.id}/down`} label="↓" dimColor={i === items.length - 1} onPress={() => move(item.id, 1)} />
            </Box>
            <Box flexDirection="column" gap={0}>
              {kids(
                <Text weight="semibold" wrap="wrap">
                  <Text color={accent({ id: item.id, label: item.label }, i, ctx.look.palette)}>●</Text>
                  {` ${i + 1}. ${item.label}`}
                </Text>,
                settings.text !== 'minimal' && item.detail !== undefined ? (
                  <Text size="footnote" dimColor wrap="wrap">
                    {item.detail}
                  </Text>
                ) : undefined,
              )}
            </Box>
          </Box>
        )),
      )}
    </Box>
  )
}
