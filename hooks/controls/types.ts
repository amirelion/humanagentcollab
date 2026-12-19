import type { Elements, RenderElement, RenderSurface } from 'claude-code'

import type { Decision, Json, Look, Settings } from '../../types'

// The fullest element table: every surface's is this one less the elements it
// cannot draw, so a control checks for `Svg` and `Client` before using them.
export type El = Elements['desktop']

export type DrawCtx = {
  el: El
  surface: RenderSurface
  d: Decision
  /** What the person has set so far; undefined before a pick. */
  value: Json | undefined
  settings: Settings
  /** The colors to draw in. */
  look: Look
  /** The cards whose detail is open, as `<decisionId>/<optionId>`. */
  open: readonly string[]
  /** Whether what is shown is still what the question started on, the person having set nothing. */
  isUntouched?: boolean
  /** The option the person usually goes for, when a leaning is clear. */
  hint?: string
  /** Where the person usually lands on a range like this one. */
  usual?: number
  /** Put before every key drawn, where several requests share one tree (the Decide tab). */
  pre?: string
  /** The id of the request being drawn, or of the entry being changed: what a drag surface posts back with. */
  reqId: string
  /**
   * Sets the value. One that builds on the value before it is given as a
   * function of that: two presses before a redraw then both count.
   */
  set(next: Json | ((now: Json | undefined) => Json)): Promise<void>
  toggleOpen(key: string): Promise<void>
}

/**
 * One kind of visual control. To add one: write a file here exporting a
 * Control, list it in `index.ts`, and give its kind a data shape in
 * `SHAPES` (model.ts). Nothing else names a kind.
 */
export type Control = {
  /** What Claude writes as `kind`. */
  kind: string
  /** Whether it fits under the question in the chat, or needs the panel's room. */
  sits: 'inline' | 'panel'
  /** One line for Claude: when to use it and what to supply. */
  guidance: string
  draw(ctx: DrawCtx): RenderElement
}

type Kid = RenderElement | undefined | false | null

/** Children for an element: lists flattened, the absent ones dropped. */
export function kids(...items: (Kid | readonly Kid[])[]): RenderElement[] {
  return items.flat().filter((x): x is RenderElement => x !== undefined && x !== null && x !== false)
}
