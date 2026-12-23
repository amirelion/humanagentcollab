export type Json =
  | string
  | number
  | boolean
  | null
  | Json[]
  | { [k: string]: Json }
export type Door = 'one-way' | 'two-way'
export type Level = 1 | 2 | 3 | 4 | 5
/** How sure Claude is of its pick: its own estimate. */
export type Confidence = 'low' | 'medium' | 'high'
export type Option = {
  id: string
  label: string
  icon?: string
  color?: string
  summary?: string
  detail?: string
  meters?: { effort?: Level; cost?: Level; risk?: Level }
  risky?: boolean
}
export type Decision = {
  id: string
  kind: string
  prompt: string
  detail?: string
  /** How hard it is to undo; left out only for a question from Claude's built-in box, which does not say. */
  door?: Door
  /** `confidence` is left out where Claude gave none, and is a number from 0 to 100 on records from 0.3.2 and before. */
  recommendation?: { value: Json; confidence?: Confidence | number; reason?: string }
  default?: Json
  replaces?: string
  options?: Option[]
  multi?: boolean
  items?: { id: string; label: string; detail?: string }[]
  min?: number
  max?: number
  step?: number
  /** For allocate: what the parts must add up to. */
  total?: number
  unit?: string
  minLabel?: string
  maxLabel?: string
  xLabel?: string
  yLabel?: string
}
export type Request = {
  reqId: string
  title: string
  context?: string
  decisions: Decision[]
  via: 'hac' | 'standard-box'
  startedAt: number
  agentId?: string
}
export type By = 'user' | 'claude' | 'parked' | 'typed' | 'dismissed'
export type Answer = {
  id: string
  value: Json
  by: By
  /**
   * The person pressed Choose without setting anything: they accepted the value
   * the control started on. Left out where they set it themself.
   */
  asShown?: true
  note?: string
  /** What the person is betting on, for a choice that is hard to undo or risky. */
  assumption?: string
}
export type Pending = {
  request: Request
  draft: { [id: string]: Json }
  /** The notes for Claude, by decision. */
  notes: { [id: string]: string }
  /** What the person is betting on, by decision. */
  assumptions: { [id: string]: string }
  open: string[]
  /** What the person typed instead of using the control, by decision, where several are asked together. */
  other: { [id: string]: string }
  /** The decisions the person has set something on. */
  touched: string[]
  answers?: Answer[]
}
export type Entry = {
  id: string
  at: number
  sessionId: string
  title: string
  decision: Decision
  value: Json
  by: By
  /** As on the answer: accepted as shown, not set by the person. Older entries never have it. */
  asShown?: true
  note?: string
  /** What the person was betting on when they chose. */
  assumption?: string
  via: 'hac' | 'standard-box'
  status: 'decided' | 'parked' | 'dismissed' | 'superseded' | 'removed'
  supersededBy?: string
  /** For a removed entry: what it was, to bring it back as. */
  wasStatus?: 'decided' | 'parked' | 'dismissed' | 'superseded'
  /** What the answer taught the person's habits when it was given, to take back out exactly. */
  tallied?: { value: Json; by: By }
  history: { at: number; value: Json; by: By; asShown?: true }[]
  vote?: { up: boolean; reasons: string[] }
}
/** One like or dislike of how a question was asked, with what was shown and the settings at the time. */
export type Feedback = {
  entry: string
  project: string
  at: number
  up: boolean
  reasons: string[]
  title: string
  prompt: string
  kind: string
  shown: string
  settings: { text: Settings['text']; tone: Level; place: Settings['place']; look: string }
}
/** The colors HAC draws in. */
export type Look = {
  /** The fill of a card; left out, each card is filled with its option's own color. */
  card?: string
  /** The color of a card's label; left out, dark or white by what reads on the card. */
  ink?: string
  /** The outline of a card; left out, none. */
  border?: string
  /** The option colors, in order (1 to 8). */
  palette: string[]
  /** The badge colors: Claude's pick, a risky option, the person's usual way. */
  pick: string
  risk: string
  usual: string
}
export type Settings = {
  enabled: boolean
  takeover: boolean
  text: 'minimal' | 'standard' | 'full'
  tone: Level
  patterns: boolean
  /** Where a question is drawn: its own side panel, under Claude's message, or both. */
  place: 'panel' | 'chat' | 'both'
  /** On a phone or the web nothing a mod draws is shown: `auto` steps aside after a message from there, `on` always, `off` never. */
  phone: 'auto' | 'on' | 'off'
  /** The look in use: light, dark, colorful, or the name of one in `themes`. */
  look: string
  /** The looks the person made, by name. */
  themes: Record<string, Look>
}
export type Patterns = {
  asked: number
  picks: number
  followedPick: number
  effortSeen: number
  lowerEffort: number
  riskSeen: number
  lowerRisk: number
  sliders: { [key: string]: { n: number; mean: number } }
}
export type PanelView = {
  tab: 'decide' | 'record' | 'looks' | 'settings'
  filter: 'all' | 'parked' | 'claude' | 'one-way' | 'removed'
  /** The record entry whose Remove was pressed: the next press says yes or no. */
  removing?: string
  /** The record entry open for a change, with what the person has set for it so far. */
  editing?: string
  draft?: Json
  /** The cards of that entry whose detail is open. */
  open?: string[]
  /** True once Save was pressed on a one-way entry: the next press is the change. */
  isConfirming?: boolean
  /** Entries from other sessions that were changed here and not yet told to Claude. */
  untold?: string[]
  /** True once "Clear this project's record" was pressed: the next press says yes or no. */
  isClearing?: boolean
  /** How many of the other folders' records the Record tab lists, once opened. */
  others?: number
  /** The other record whose Move here or Clear was pressed: the next press says yes or no. */
  other?: { key: string; doing: 'move' | 'clear' }
  /** True while the Markdown log is shown on the Record tab, where it could not be copied. */
  isExporting?: boolean
  /** The part of the person's own look being colored in Settings. */
  slot?: string
  /** True once Delete was pressed on a look: the next press deletes it. */
  isDeleting?: boolean
}

// Inside the block below a bare name means the engine's own type of that name
// (it has a `Settings`), so the contract names ours by these aliases.
export type HacPending = Pending
/** A request handed to Claude to ask with the built-in question tool, and the questions it was given for it. */
export type HacHandoff = { request: Request; questions: string[] }
export type HacSettings = Settings
export type HacPanelView = PanelView

declare module 'claude-code' {
  interface PluginState {
    'hac': {
      pending: Shaped<HacPending[]>
      settings: Shaped<HacSettings>
      panel: Shaped<HacPanelView>
      recordRev: number
      origin: string
      /** The HAC notes this conversation last carried, or null before any. */
      notesSent: string | null
      handoff: Shaped<HacHandoff[]>
      /** Settings changed in this session that could not be saved: they hold here until they can be. */
      unsaved: Partial<HacSettings>
      /** False where nobody can be asked (a headless run). */
      interactive: boolean
      /**
       * Whether anyone can see what HAC draws: `seen` once a screen has shown this
       * session, `none` once a question found nobody to show it to, `unknown` before either.
       */
      screen: 'unknown' | 'seen' | 'none'
      /** A mark of this run of the session, set at its start, so cached record reads stay within one run. */
      run: string
    }
  }
}
