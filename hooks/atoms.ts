import type { PanelView, Pending, Settings } from '../types'

// The loader lists the state a file touches by reading its source, so an atom
// is declared in each file that reads or writes it. What they share is here.
export const PANE = 'hac'
export const TITLE = 'HumanAgentCollab'
export const DECIDE = 'mcp__hac__decide'
export const DECISIONS = 'mcp__hac__decisions'
export const LOOK = 'mcp__hac__look'

export const DEFAULTS: Settings = {
  enabled: true,
  takeover: true,
  text: 'standard',
  tone: 3,
  patterns: true,
  place: 'panel',
  phone: 'auto',
  look: 'colorful',
  themes: {},
}
export const NO_PENDING: Pending[] = []
export const FIRST_VIEW: PanelView = { tab: 'decide', filter: 'all' }

// Change a tag when the value's fields change: it declines what an earlier
// version of the code stored, which outlives a reload.
export const SETTINGS_SHAPE = { shape: 'settings-3' }
export const PENDING_SHAPE = { shape: 'pending-1' }
export const PANEL_SHAPE = { shape: 'panel-1' }

// Every question waits in a pane of its own: the engine holds the tool call
// for as long as that pane is open, at no cost to the call's time budget.
export const QUESTION_PANE = 'hac-q-'

/** The id of the pane a request waits in (letters, digits, `_` and `-`, 64 at most). */
export const paneFor = (reqId: string): string =>
  QUESTION_PANE + (reqId.replace(/[^A-Za-z0-9_-]/g, '').slice(-48) || 'ask')
