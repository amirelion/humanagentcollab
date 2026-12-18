import type { ClientModule } from 'claude-code'

import { shade } from '../shade'

// The dial on the desktop app, as one region that follows the pointer: press
// or drag along the arc and the knob goes there; take the face in the middle
// and it turns with the hand. It runs on the drawing side, with no `$`; what it
// posts reaches the mod's `ui.message` hook, which checks it (as `drag.tsx`).
//
// The region draws no pictures, so everything round is made of small round
// boxes: the app rounds a box's corners by 10 pixels or more, so one of up to
// 20 is a circle, and a row of them close together is a smooth arc. The theme's
// gray is see-through, so gray ones must not overlap: what is not filled yet is
// a trail of dots.

type Props = { reqId: string; id: string; min: number; max: number; step: number; value: number; unit: string; isUnset?: boolean }
/** What the hand is doing. Once let go, its value stays until the mod's own has caught up. */
type Hold = { value: number; t: number; angle: number; isTurning: boolean; isDown: boolean; seen: number }

// One cell of the region, in pixels, and the dial's sizes in pixels.
const CELL = { x: 8.4, y: 20 }
const MIDDLE = { x: 105, y: 96 }
const ARC = 80
const FACE = 42
const DOTS = 120
const TRAIL = 30
const MOST_MARKS = 11

const Turn: ClientModule = (props, surface) => {
  const p = props as unknown as Props
  const { Box, Text } = surface.elements
  const hold = surface.state as Hold | undefined | null
  const isHeld = hold !== undefined && hold !== null && (hold.isDown || (p.value === hold.seen && p.value !== hold.value))
  const value = isHeld ? hold.value : p.value
  // Let go of for good once the mod has the value, or the value has moved on.
  if (!isHeld && hold !== undefined && hold !== null) surface.setState(null)
  const part = (v: number): number => Math.min(1, Math.max(0, (v - p.min) / (p.max - p.min)))
  const snap = (t: number): number => Number(Math.min(p.max, p.min + Math.round((t * (p.max - p.min)) / p.step) * p.step).toFixed(6))

  surface.onPointer(e => {
    const now = surface.state as Hold | undefined | null
    if (e.type === 'up') {
      if (now?.isDown === true) surface.setState({ ...now, isDown: false, seen: p.value })

      return
    }
    const isDown = e.type === 'down'
    if (!isDown && !(e.type === 'move' && e.button !== undefined && now?.isDown === true)) return
    const x = (e.fine?.x ?? e.x + 0.5) * CELL.x - MIDDLE.x
    const y = MIDDLE.y - (e.fine?.y ?? e.y + 0.5) * CELL.y
    const far = Math.hypot(x, y)
    // Clockwise from the arc's left end, in half turns: 0 there, 1 at its right end.
    const angle = Math.atan2(y, -x) / Math.PI

    let hand: Hold
    if (isDown) {
      const isTurning = far < FACE + 10
      hand = { value, t: part(value), angle, isTurning, isDown: true, seen: p.value }
    } else {
      // In the very middle a hair's move is a whole turn: wait until the hand is out of it.
      if (now === undefined || now === null || (now.isTurning && far < 8)) return
      hand = { ...now }
    }
    if (hand.isTurning) {
      // By how far the hand went round, the short way.
      let by = angle - hand.angle
      if (by > 1) by -= 2
      if (by < -1) by += 2
      hand.t = Math.min(1, Math.max(0, hand.t + by))
      hand.angle = angle
    } else {
      // Below the arc, the end on that side.
      hand.t = y >= 0 ? Math.min(1, Math.max(0, angle)) : x < 0 ? 0 : 1
    }
    // A press on the face only takes hold of it.
    hand.value = isDown && hand.isTurning ? value : snap(hand.t)
    surface.setState(hand)
    if (hand.value !== value || (p.isUnset === true && !isHeld && !(isDown && hand.isTurning))) surface.post({ reqId: p.reqId, id: p.id, value: hand.value })
  })

  const at = part(value)
  const color = shade(at)
  const place = (t: number, r: number, from = MIDDLE) => ({ x: from.x - r * Math.cos(Math.PI * t), y: from.y - r * Math.sin(Math.PI * t) })
  const round = (key: string, c: { x: number; y: number }, size: number, fill: string) => (
    <Box
      key={key}
      position="absolute"
      left={(c.x - size / 2) / CELL.x}
      top={(c.y - size / 2) / CELL.y}
      width={size / CELL.x}
      height={size / CELL.y}
      padding={0}
      borderStyle="round"
      borderColor={fill}
      backgroundColor={fill}
    />
  )
  const ring = (key: string, r: number, count: number, size: number, fill: string, from = MIDDLE) =>
    Array.from({ length: count }, (_, i) => round(`${key}-${i}`, place((2 * i) / count, r, from), size, fill))

  const along = (count: number): number[] => Array.from({ length: count + 1 }, (_, i) => i / count)
  const count = Math.floor((p.max - p.min) / p.step + 1e-9) + 1
  const marks = count <= MOST_MARKS ? Array.from({ length: count }, (_, i) => part(p.min + i * p.step)) : []
  const label = p.isUnset === true && !isHeld ? '—' : `${Number(value.toFixed(4))}${p.unit}`

  return (
    <Box width="100%" height={7}>
      {along(TRAIL).filter(t => t > at).map((t, i) => round(`rest-${i}`, place(t, ARC), 5, 'promptBorder'))}
      {[...along(DOTS).filter(t => t < at), at].map((t, i) => round(`done-${i}`, place(t, ARC), 14, color))}
      {marks.map((t, i) => round(`mark-${i}`, place(t, 60), 4, t <= at + 1e-9 ? color : 'promptBorder'))}
      {ring('edge', FACE - 9, 100, 18, color)}
      {ring('fill', 18, 30, 18, color)}
      {ring('core', 6, 6, 18, color)}
      {round('notch', place(at, FACE - 7), 7, '#FFFFFF')}
      {ring('halo', 4, 12, 18, '#FFFFFF', place(at, ARC))}
      {round('knob', place(at, ARC), 20, color)}
      <Box
        key="face"
        position="absolute"
        left={(MIDDLE.x - FACE) / CELL.x}
        top={(MIDDLE.y - FACE) / CELL.y}
        width={(2 * FACE) / CELL.x}
        height={(2 * FACE) / CELL.y}
        alignItems="center"
        justifyContent="center"
      >
        <Text size={label.length > 5 ? 'footnote' : label.length > 3 ? 'body' : 'title'} weight="bold" color="#FFFFFF" wrap="clip">
          {label}
        </Text>
      </Box>
    </Box>
  )
}

export default Turn
