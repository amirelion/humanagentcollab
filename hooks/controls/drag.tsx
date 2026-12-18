import type { ClientModule } from 'claude-code'

// The strip under a scale on the desktop app: press or drag along it and the
// value follows the pointer. It runs on the drawing side, with no `$`; what
// it posts reaches the mod's `ui.message` hook, which checks it.
//
// It is drawn in filled boxes, never in characters. A cell of this region is
// as wide as the interface font's "0" and the font draws ━ and ╋ some 1.6
// cells wide, so a line of them drifts from the pointer's columns and wraps.
// Boxes are placed by the layout in the same cells the pointer is counted in.

type Props = { reqId: string; id: string; min: number; max: number; step: number; value: number; color: string; isUnset?: boolean }

// In cells (about 8 by 20 pixels): the knob is round, a mark two pixels wide.
// A mark is the two borders of an empty box: borders are whole pixels, so every
// mark is equally thick, where a fill can round to one pixel more.
const KNOB = { width: 1.7, height: 0.714 }
const MARK = { width: 0.24, height: 0.5 }
const LINE = 0.15
const MOST_MARKS = 11

const Drag: ClientModule = (props, surface) => {
  const p = props as unknown as Props
  const { Box } = surface.elements
  const columns = surface.columns > 0 ? surface.columns : 32
  const held = typeof surface.state === 'number' ? surface.state : undefined
  const value = held ?? p.value

  // Where a value stands on the line, and back: half a knob is kept free at
  // each end, so the knob is whole at the first and the last value.
  const from = KNOB.width / 2
  const length = Math.max(1, columns - KNOB.width)
  const place = (v: number): number => from + ((v - p.min) / (p.max - p.min)) * length
  const read = (x: number): number => p.min + ((x - from) / length) * (p.max - p.min)

  surface.onPointer(e => {
    if (e.type === 'up') return void surface.setState(null)
    if (e.type !== 'down' && !(e.type === 'move' && e.button !== undefined)) return
    const raw = Math.min(p.max, Math.max(p.min, read(e.fine?.x ?? e.x + 0.5)))
    const next = Number(Math.min(p.max, p.min + Math.round((raw - p.min) / p.step) * p.step).toFixed(6))
    if (next === value && !(p.isUnset === true && held === undefined)) return
    surface.setState(next)
    surface.post({ reqId: p.reqId, id: p.id, value: next })
  })

  // A mark at each value when they are few.
  const count = Math.floor((p.max - p.min) / p.step + 1e-9) + 1
  const marks = count <= MOST_MARKS ? Array.from({ length: count }, (_, i) => p.min + i * p.step) : []
  const at = place(value)
  const middle = (height: number): number => (1 - height) / 2

  return (
    <Box width="100%" height={1}>
      <Box key="rest" position="absolute" left={from} top={middle(LINE)} width={length} height={LINE} backgroundColor="promptBorder" />
      <Box key="done" position="absolute" left={from} top={middle(LINE)} width={at - from} height={LINE} backgroundColor={p.color} />
      {marks.map((v, i) => (
        <Box
          key={`mark-${i}`}
          position="absolute"
          left={place(v) - MARK.width / 2}
          top={middle(MARK.height)}
          width={MARK.width}
          height={MARK.height}
          justifyContent="center"
        >
          <Box width={0} flexShrink={0} padding={0} borderStyle="single" borderColor={v <= value + 1e-9 ? p.color : 'promptBorder'} />
        </Box>
      ))}
      <Box
        key="knob"
        position="absolute"
        left={at - KNOB.width / 2}
        top={middle(KNOB.height)}
        width={KNOB.width}
        height={KNOB.height}
        padding={0}
        borderStyle="round"
        borderColor={p.color}
        backgroundColor={p.color}
      />
    </Box>
  )
}

export default Drag
