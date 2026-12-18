import type { RenderElement } from 'claude-code'

import type { El } from './types'

// The height of one row of the desktop app's panel, in CSS pixels.
const ROW = 20

/**
 * A picture in a box that keeps its place. Draw every picture with this, in a
 * button or not. On each step of a scroll the desktop app redraws the panel,
 * and for a moment takes the pictures out of it: without the box the panel is
 * shorter in that moment, and the view is thrown back up, over and over.
 */
export function picture(
  { Box, Svg }: Pick<El, 'Box' | 'Svg'>,
  p: { source: string; alt: string; width: number; height: number },
): RenderElement {
  return (
    <Box flexShrink={0} minHeight={p.height / ROW}>
      <Svg source={p.source} alt={p.alt} width={p.width} height={p.height} />
    </Box>
  )
}
