import type { RenderElement } from 'claude-code'

import { CELL, mapCell, mapPicture } from '../svg'
import { picture } from './picture'
import { kids } from './types'
import type { Control, DrawCtx } from './types'

const CELLS = [0, 1, 2, 3, 4]
const num = (n: number): string => String(Number(n.toFixed(4)))

export const map2x2: Control = {
  kind: 'map2x2',
  sits: 'panel',
  guidance:
    'map2x2: a point between two trade-offs (speed against polish, reach against depth). Supply `xLabel` and `yLabel`, and `min` and `max` if not 0 to 100; a recommendation or default is `{ x, y }`.',
  draw,
}

function draw(ctx: DrawCtx): RenderElement {
  const { Box, Button, Text, Svg, Client } = ctx.el
  const { d } = ctx
  const [min, max] = [d.min ?? 0, d.max ?? 100]
  const side = (max - min) / 5
  // The middle of a cell, as the value it stands for.
  const middle = (i: number): number => Number((min + (i + 0.5) * side).toFixed(6))
  const cellOf = (n: number): number => Math.min(4, Math.max(0, Math.floor((n - min) / side)))
  const got = (ctx.value !== null && typeof ctx.value === 'object' && !Array.isArray(ctx.value) ? ctx.value : {}) as { x?: unknown; y?: unknown }
  const point = { x: typeof got.x === 'number' ? got.x : middle(2), y: typeof got.y === 'number' ? got.y : middle(2) }
  const at = { x: cellOf(point.x), y: cellOf(point.y) }
  const [xLabel, yLabel] = [d.xLabel ?? 'Across', d.yLabel ?? 'Up']
  // Whether the surface draws what a Button holds (a cell of the map), or its label alone.
  const drawsMap = ctx.surface === 'desktop' && Svg !== undefined

  const isUnset = typeof got.x !== 'number' || typeof got.y !== 'number'
  const valueLine = <Text weight="semibold">{isUnset ? `${xLabel} — · ${yLabel} —` : `${xLabel} ${num(point.x)} · ${yLabel} ${num(point.y)}`}</Text>

  // On the desktop app the map is one region: the point goes wherever it is pressed or dragged.
  if (ctx.surface === 'desktop' && Client !== undefined) {
    return (
      <Box flexDirection="column" gap={0}>
        <Text size="caption" dimColor>{`↑ more ${yLabel}`}</Text>
        <Client
          key={`${ctx.pre ?? ''}drag-${d.id}`}
          module="./area.tsx"
          width={25}
          height={11}
          props={{ reqId: ctx.reqId, id: d.id, min, max, step: d.step ?? 1, x: point.x, y: point.y, palette: ctx.look.palette.slice(0, 4), pick: ctx.look.pick, isUnset }}
        />
        <Text size="caption" dimColor>{`more ${xLabel} →`}</Text>
        {valueLine}
        <Text size="caption" dimColor>
          Drag the point, or press anywhere on the map
        </Text>
      </Box>
    )
  }

  const rows = [...CELLS].reverse().map(y => (
    <Box flexDirection="row" gap={drawsMap ? 0 : 1}>
      {CELLS.map(x => {
        const isOn = at.x === x && at.y === y
        const set = (): Promise<void> => ctx.set({ x: middle(x), y: middle(y) })

        return drawsMap ? (
          <Button key={`${ctx.pre ?? ''}${d.id}/cell-${x}-${y}`} plain onPress={set}>
            {picture(ctx.el, {
              source: mapCell(x, y, isOn, ctx.look),
              alt: `${xLabel} ${num(middle(x))}, ${yLabel} ${num(middle(y))}${isOn ? ' (here)' : ''}`,
              width: CELL,
              height: CELL,
            })}
          </Button>
        ) : (
          <Button key={`${ctx.pre ?? ''}${d.id}/cell-${x}-${y}`} label={isOn ? '●' : '·'} variant={isOn ? 'primary' : 'secondary'} onPress={set} />
        )
      })}
    </Box>
  ))

  return (
    <Box flexDirection="column" gap={0}>
      {kids(
        <Text size="caption" dimColor>{`↑ more ${yLabel}`}</Text>,
        !drawsMap && Svg !== undefined ? (
          picture(ctx.el, {
            source: mapPicture(at, ctx.look),
            alt: `A map of ${xLabel} against ${yLabel}, the point at ${num(point.x)} and ${num(point.y)}`,
            width: CELL * 5,
            height: CELL * 5,
          })
        ) : undefined,
        rows,
        <Text size="caption" dimColor>{`more ${xLabel} →`}</Text>,
        valueLine,
      )}
    </Box>
  )
}
