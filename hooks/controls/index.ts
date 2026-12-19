import { allocate } from './allocate'
import { cards } from './cards'
import { map2x2 } from './map2x2'
import { dial, slider } from './range'
import { rank } from './rank'
import { switches } from './switches'
import type { Control } from './types'

export type { Control, DrawCtx, El } from './types'

/** Every control the mod can draw. Add a new one here. */
export const controls: readonly Control[] = [cards, switches, slider, dial, map2x2, rank, allocate]

/** The control for a kind; a kind nobody draws falls back to cards. */
export function controlFor(kind: string): Control {
  return controls.find(c => c.kind === kind) ?? cards
}
