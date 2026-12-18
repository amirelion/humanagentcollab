import type { ClientModule } from 'claude-code'

// The 2x2 map on the desktop app, as one region that follows the pointer:
// press anywhere on it, or drag the point, and the point goes there. It runs
// on the drawing side, with no `$`; what it posts reaches the mod's
// `ui.message` hook, which checks it (as `drag.tsx` and `turn.tsx`).
//
// It draws no pictures: the tiles and the point are round boxes. The theme's
// colors would be see-through only where the tiles never overlap, so they don't.

type Props = { reqId: string; id: string; min: number; max: number; step: number; x: number; y: number; palette: string[]; pick: string; isUnset?: boolean }
type Point = { x: number; y: number }
/** What the hand is doing. Once let go, its point stays until the mod's own has caught up. */
type Hold = Point & { isDown: boolean; seen: Point }

// Everything is counted in the region's own cells, as the pointer is: a cell's
// width in pixels differs between versions of the app (8.4 or 8.8 wide, 20 tall).
// The map leaves a margin of half the point's halo, so a point in a corner is whole.
const MARGIN = { x: 1.5, y: 0.6 }
const TILES = 5
const GAP = { x: 0.25, y: 0.1 }
// The point and its white halo, about 19 and 24 pixels across.
const POINT = { x: 2.2, y: 0.95 }
const HALO = { x: 2.8, y: 1.2 }
const GRAY = '#888780'
const same = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y

const Area: ClientModule = (props, surface) => {
  const p = props as unknown as Props
  const { Box } = surface.elements
  const given = { x: p.x, y: p.y }
  const hold = surface.state as Hold | undefined | null
  const isHeld = hold !== undefined && hold !== null && (hold.isDown || (same(given, hold.seen) && !same(given, hold)))
  const point = isHeld ? { x: hold.x, y: hold.y } : given
  // Let go of for good once the mod has the point, or the point has moved on.
  if (!isHeld && hold !== undefined && hold !== null) surface.setState(null)

  const span = p.max - p.min
  const square = {
    left: MARGIN.x,
    top: MARGIN.y,
    width: Math.max(1, (surface.columns > 0 ? surface.columns : 25) - 2 * MARGIN.x),
    height: Math.max(1, (surface.rows > 0 ? surface.rows : 11) - 2 * MARGIN.y),
  }
  const snap = (n: number): number => {
    const stepped = p.min + Math.round((Math.min(p.max, Math.max(p.min, n)) - p.min) / p.step) * p.step

    return Number(Math.min(p.max, Math.max(p.min, stepped)).toFixed(6))
  }

  surface.onPointer(e => {
    const now = surface.state as Hold | undefined | null
    if (e.type === 'up') {
      if (now?.isDown === true) surface.setState({ ...now, isDown: false, seen: given })

      return
    }
    const isDown = e.type === 'down'
    if (!isDown && !(e.type === 'move' && e.button !== undefined && now?.isDown === true)) return
    const cx = e.fine?.x ?? e.x + 0.5
    const cy = e.fine?.y ?? e.y + 0.5
    const next = {
      x: snap(p.min + ((cx - square.left) / square.width) * span),
      y: snap(p.min + (1 - (cy - square.top) / square.height) * span),
    }
    surface.setState({ ...next, isDown: true, seen: given })
    if (!same(next, point) || (p.isUnset === true && !isHeld)) surface.post({ reqId: p.reqId, id: p.id, value: next })
  })

  const tile = { x: square.width / TILES, y: square.height / TILES }
  const box = (key: string, left: number, top: number, size: { x: number; y: number }, fill: string) => (
    <Box
      key={key}
      position="absolute"
      left={left}
      top={top}
      width={size.x}
      height={size.y}
      padding={0}
      borderStyle="round"
      borderColor={fill}
      backgroundColor={fill}
    />
  )
  // Tinted by quadrant, the middle row and column left gray as the dividing lines.
  const tiles = Array.from({ length: TILES * TILES }, (_, i) => {
    const [col, row] = [i % TILES, Math.floor(i / TILES)]
    const isMiddle = col === 2 || row === 2
    const quadrant = (col > 2 ? 1 : 0) + (row < 2 ? 2 : 0)
    const fill = isMiddle ? `${GRAY}29` : `${p.palette[quadrant % p.palette.length] ?? GRAY}57`

    return box(`tile-${i}`, square.left + col * tile.x + GAP.x / 2, square.top + row * tile.y + GAP.y / 2, { x: tile.x - GAP.x, y: tile.y - GAP.y }, fill)
  })
  const centre = {
    x: square.left + ((point.x - p.min) / span) * square.width,
    y: square.top + (1 - (point.y - p.min) / span) * square.height,
  }

  return (
    <Box width="100%" height={11}>
      {tiles}
      {box('halo', centre.x - HALO.x / 2, centre.y - HALO.y / 2, HALO, '#FFFFFF')}
      {box('point', centre.x - POINT.x / 2, centre.y - POINT.y / 2, POINT, p.pick)}
    </Box>
  )
}

export default Area
