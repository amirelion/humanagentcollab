import type { RenderElement } from 'claude-code'

import type { Decision } from '../../types'
import { snap } from '../model'
import { shade } from '../shade'
import { STOP_H, gauge, stop } from '../svg'
import { picture } from './picture'
import { kids } from './types'
import type { Control, DrawCtx } from './types'

const num = (n: number): string => String(Number(n.toFixed(4)))

/** The values a scale offers to jump to: every step when there are at most `cap`, else `cap` spread evenly. */
export function stopsOf(d: Decision, cap: number): number[] {
  const [min, max, step] = [d.min ?? 0, d.max ?? 100, d.step ?? 1]
  const count = Math.round((max - min) / step) + 1
  const n = count >= 2 && count <= cap ? count : cap

  return [...new Set(Array.from({ length: n }, (_, i) => snap(d, min + (i * (max - min)) / (n - 1))))]
}

// What a slider and a dial share: the value, the ends, the step buttons, the
// stops to jump to and, on the desktop app, a strip to drag along.
function parts(ctx: DrawCtx, cap: number, isDial = false) {
  const { Box, Button, Text, Client } = ctx.el
  const { d } = ctx
  const [min, max, step] = [d.min ?? 0, d.max ?? 100, d.step ?? 1]
  // A one-way scale starts with nothing set: drawn at its middle, its number left out.
  const isUnset = typeof ctx.value !== 'number'
  const read = (v: unknown): number => (typeof v === 'number' ? v : snap(d, (min + max) / 2))
  const value = read(ctx.value)
  const unit = d.unit ?? ''
  const stops = stopsOf(d, cap)
  // The stop the value is at or has passed.
  const at = stops.reduce((best, s, i) => (s <= value + 1e-9 ? i : best), 0)
  const color = shade((value - min) / (max - min))

  const canDrag = ctx.surface === 'desktop' && Client !== undefined
  // A dial that turns says its value on its face.
  const turns = isDial && canDrag

  const steps = (
    <Box flexDirection="row" gap={1}>
      <Button key={`${ctx.pre ?? ''}${d.id}/minus`} label="−" onPress={() => ctx.set(now => snap(d, read(now) - step))} />
      {kids(turns ? undefined : <Text weight="semibold">{isUnset ? '—' : `${num(value)}${unit}`}</Text>)}
      <Button key={`${ctx.pre ?? ''}${d.id}/plus`} label="＋" onPress={() => ctx.set(now => snap(d, read(now) + step))} />
    </Box>
  )
  const ends = (
    <Text size="caption" dimColor wrap="wrap">
      {`${num(min)}${unit}${d.minLabel === undefined ? '' : ` ${d.minLabel}`}  ⟷  ${num(max)}${unit}${d.maxLabel === undefined ? '' : ` ${d.maxLabel}`}`}
    </Text>
  )
  const usual =
    ctx.usual === undefined ? undefined : (
      <Text size="caption">
        <Text color={ctx.look.usual}>●</Text>
        {` Your usual: about ${num(ctx.usual)}${unit}`}
      </Text>
    )
  const strip =
    canDrag ? (
      <Box flexDirection="column" gap={0}>
        {isDial ? (
          <Client
            key={`${ctx.pre ?? ''}drag-${d.id}`}
            module="./turn.tsx"
            width={25}
            height={7}
            props={{ reqId: ctx.reqId, id: d.id, min, max, step, value, unit, isUnset }}
          />
        ) : (
          <Client
            key={`${ctx.pre ?? ''}drag-${d.id}`}
            module="./drag.tsx"
            width={32}
            height={1}
            props={{ reqId: ctx.reqId, id: d.id, min, max, step, value, color, isUnset }}
          />
        )}
        <Text size="caption" dimColor>
          {isDial ? 'Turn the dial, or click along the arc' : 'Drag or click along the line to set it'}
        </Text>
      </Box>
    ) : undefined

  return { value, unit, stops, at, steps, ends, usual, strip, min, max }
}

export const slider: Control = {
  kind: 'slider',
  sits: 'inline',
  guidance:
    'slider: how much of something, on a scale. Supply `min`, `max`, `step`, a `unit`, and `minLabel` and `maxLabel` saying what each end means; a recommendation or default is a number.',
  draw(ctx: DrawCtx): RenderElement {
    const { Box, Button, Svg } = ctx.el
    const { d } = ctx
    // Whether the surface draws what a Button holds (a piece of the scale), or its label alone.
    const drawsScale = ctx.surface === 'desktop' && Svg !== undefined
    const p = parts(ctx, drawsScale ? 11 : 5)
    const width = Math.floor(208 / p.stops.length)

    return (
      <Box flexDirection="column" gap={0}>
        {kids(
          // Where the line can be dragged it is the slider: a second scale of stops would say the same twice.
          p.strip,
          p.strip !== undefined ? undefined : <Box flexDirection="row" gap={drawsScale ? 0 : 1} flexWrap="wrap">
            {p.stops.map((s, i) =>
              drawsScale ? (
                <Button key={`${ctx.pre ?? ''}${d.id}/at-${i}`} plain onPress={() => ctx.set(s)}>
                  {picture(ctx.el, { source: stop(i, p.stops.length, p.at, width), alt: `${num(s)}${p.unit}`, width, height: STOP_H })}
                </Button>
              ) : (
                <Button
                  key={`${ctx.pre ?? ''}${d.id}/at-${i}`}
                  label={i === p.at && s === p.value ? `● ${num(s)}${p.unit}` : `${num(s)}${p.unit}`}
                  variant={i === p.at && s === p.value ? 'primary' : 'secondary'}
                  onPress={() => ctx.set(s)}
                />
              ),
            )}
          </Box>,
          p.ends,
          p.steps,
          p.usual,
        )}
      </Box>
    )
  },
}

export const dial: Control = {
  kind: 'dial',
  sits: 'inline',
  guidance:
    'dial: one level on a gauge (how bold, how sure, how fast). Supply `min`, `max`, `step` and the end labels, as for a slider.',
  draw(ctx: DrawCtx): RenderElement {
    const { Box, Button, Svg } = ctx.el
    const { d } = ctx
    const p = parts(ctx, 5, true)
    // Where the dial itself turns, a picture of it would say the same twice.
    const face = Svg === undefined || p.strip !== undefined ? undefined : gauge((p.value - p.min) / (p.max - p.min), `${num(p.value)}${p.unit}`)

    return (
      <Box flexDirection="column" gap={0}>
        {kids(
          face !== undefined
            ? picture(ctx.el, { ...face, alt: `${d.prompt} ${num(p.value)}${p.unit} (${num(p.min)} to ${num(p.max)})`, width: 208 })
            : undefined,
          p.strip,
          p.ends,
          p.steps,
          p.strip !== undefined ? undefined : <Box flexDirection="row" gap={1} flexWrap="wrap">
            {p.stops.map((s, i) => (
              <Button
                key={`${ctx.pre ?? ''}${d.id}/at-${i}`}
                label={s === p.value ? `● ${num(s)}${p.unit}` : `${num(s)}${p.unit}`}
                variant={s === p.value ? 'primary' : 'secondary'}
                onPress={() => ctx.set(s)}
              />
            ))}
          </Box>,
          p.usual,
        )}
      </Box>
    )
  },
}
