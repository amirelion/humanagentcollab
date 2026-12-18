// Colors along a scale. A file of its own, with nothing else in it, as the
// dial's region (`controls/turn.tsx`) uses it on the drawing side.

const LOW = '#378ADD'
const HIGH = '#D85A30'

/** A color between the low end's blue and the high end's orange. */
export function shade(t: number): string {
  const at = Math.min(1, Math.max(0, t))
  const part = (i: number): string =>
    Math.round(parseInt(LOW.slice(i, i + 2), 16) * (1 - at) + parseInt(HIGH.slice(i, i + 2), 16) * at)
      .toString(16)
      .padStart(2, '0')

  return `#${part(1)}${part(3)}${part(5)}`.toUpperCase()
}
