import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Entry, Level, Patterns, Settings } from '../types'
import { DEFAULTS, SETTINGS_SHAPE } from './atoms'
import { DEFAULT_LOOK, cleanThemes, isBuiltIn, themeOf } from './looks'
import { NO_PATTERNS, untally } from './model'

const settingsAtom = atom({ plugin: 'hac', key: 'settings' } as const, DEFAULTS, SETTINGS_SHAPE)
const NOTHING: Partial<Settings> = {}
const unsavedAtom = atom({ plugin: 'hac', key: 'unsaved' } as const, NOTHING)

const TEXTS = ['minimal', 'standard', 'full'] as const

// Reads only what fits: a stored value from an older version, or one edited
// by hand, falls back to the default field by field.
const PLACES = ['panel', 'chat', 'both'] as const
const PHONES = ['auto', 'on', 'off'] as const

export function cleanSettings(raw: unknown): Settings {
  const got = (raw !== null && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const flag = (key: 'enabled' | 'takeover' | 'patterns'): boolean =>
    typeof got[key] === 'boolean' ? (got[key] as boolean) : DEFAULTS[key]
  const tone = Number(got.tone)
  const themes = cleanThemes(got.themes)
  const look = typeof got.look === 'string' && (isBuiltIn(got.look) || themeOf(themes, got.look) !== undefined) ? got.look : DEFAULT_LOOK

  return {
    enabled: flag('enabled'),
    takeover: flag('takeover'),
    patterns: flag('patterns'),
    text: TEXTS.find(t => t === got.text) ?? DEFAULTS.text,
    tone: ([1, 2, 3, 4, 5].includes(tone) ? tone : DEFAULTS.tone) as Level,
    place: PLACES.find(p => p === got.place) ?? DEFAULTS.place,
    phone: PHONES.find(p => p === got.phone) ?? DEFAULTS.phone,
    look,
    themes,
  }
}

/**
 * Changes one stored value without losing what another session wrote to it
 * meanwhile: reads it with its version, writes only while it still stands at
 * that version, and starts over when it does not. Rejects when it cannot write.
 */
async function change<T>($: EngineInterface, key: string, clean: (raw: unknown) => T, edit: (now: T) => T): Promise<T> {
  for (let tries = 0; ; tries++) {
    // Where the store gives no version, a plain read and write is the best there is.
    const held = (await $.store
      .get(key, { isVersioned: true })
      .catch(async () => ({ value: await $.store.get(key), version: undefined }))) as { value: unknown; version?: number }
    const next = edit(clean(held.value))
    const done = (await (held.version === undefined
      ? $.store.set(key, next as never)
      : $.store.set(key, next as never, { ifVersion: held.version }))) as { isSet: boolean } | undefined
    if (done === undefined || done.isSet) return next
    if (tries >= 3) throw new Error(`HAC could not save ${key}: it kept changing`)
  }
}

/** The settings as they are stored now: sessions share them, so each use reads them again. */
export async function loadSettings($: EngineInterface): Promise<Settings> {
  const stored = await $.store.get('settings')
  const unsaved = await read($, unsavedAtom)
  const settings = cleanSettings(Object.keys(unsaved).length === 0 ? stored : { ...cleanSettings(stored), ...unsaved })
  if (JSON.stringify(settings) !== JSON.stringify(await read($, settingsAtom))) await update($, settingsAtom, () => settings)

  return settings
}

/**
 * Changes settings on top of what is stored now, so a change made in another
 * session meanwhile stays. One that cannot be saved still holds for this
 * session, and the person is told.
 */
export async function saveSettings(
  $: EngineInterface,
  patch: Partial<Settings> | ((now: Settings) => Partial<Settings>),
): Promise<Settings> {
  const edit = (now: Settings): Settings => cleanSettings({ ...now, ...(typeof patch === 'function' ? patch(now) : patch) })
  let settings: Settings
  try {
    const unsaved = await read($, unsavedAtom)
    settings = await change($, 'settings', cleanSettings, now => edit(cleanSettings({ ...now, ...unsaved })))
    if (Object.keys(unsaved).length > 0) await update($, unsavedAtom, () => NOTHING)
  } catch {
    const before = await read($, settingsAtom)
    settings = edit(before)
    const changed = Object.fromEntries(
      (Object.keys(settings) as (keyof Settings)[])
        .filter(k => JSON.stringify(settings[k]) !== JSON.stringify(before[k]))
        .map(k => [k, settings[k]]),
    ) as Partial<Settings>
    await update($, unsavedAtom, held => ({ ...held, ...changed }))
    $.ui.toast('That setting holds for this session, but was not saved', { timeoutMs: 8000 })
  }
  await update($, settingsAtom, () => settings)

  return settings
}

const recordRevAtom = atom({ plugin: 'hac', key: 'recordRev' } as const, 0)

// Sessions started without a folder each get a folder of their own from the
// desktop app; they share one record.
const NO_FOLDER = 'record:no-folder'
const isNoFolder = (root: string): boolean => /[\\/]scratch-workspaces[\\/]/.test(root)
const folderName = (root: string): string => root.split(/[\\/]/).filter(part => part !== '').pop() ?? 'project'

function folderKey(root: string): string {
  let hash = 5381
  for (let i = 0; i < root.length; i++) hash = ((hash * 33) ^ root.charCodeAt(i)) >>> 0

  return `record:${folderName(root).replace(/[^\w.-]/g, '_').slice(0, 40)}-${hash.toString(36)}`
}

/**
 * The folder whose record this session keeps: the repository's main folder, so
 * its worktrees and subfolders share one record, unless this folder already
 * keeps a record of its own (from before they shared).
 */
async function recordFolder($: EngineInterface): Promise<string> {
  const root = await $.session.root()
  if (isNoFolder(root)) return root
  let repo: string | undefined
  try {
    repo = (await $.session.repo())?.root
  } catch {
    repo = undefined
  }
  if (repo === undefined || repo === root) return root
  const own = await $.store.get(folderKey(root))

  return Array.isArray(own) && own.length > 0 ? root : repo
}

/** The store key of this project's record: its folder's name and a hash of its full path. */
export async function projectKey($: EngineInterface): Promise<string> {
  const folder = await recordFolder($)

  return isNoFolder(folder) ? NO_FOLDER : folderKey(folder)
}

/** Whose decisions the record holds, in words for the person. */
export async function projectName($: EngineInterface): Promise<string> {
  const folder = await recordFolder($)

  return isNoFolder(folder) ? 'sessions without a folder' : folderName(folder)
}

const numberOf = (id: string): number => Number(/^e(\d+)$/.exec(id)?.[1] ?? 0)

/**
 * A no-folder session's record from before they shared one, brought into the
 * shared record once: as it is while that is empty, else under new ids above
 * the ones in use, newest first by time. Its feedback rows follow it. The old
 * record is left where it is. Says nothing when it cannot write: it is tried
 * again at the next start.
 */
export async function adoptOwnRecord($: EngineInterface): Promise<void> {
  const root = await $.session.root()
  if (!isNoFolder(root)) return
  const oldKey = folderKey(root)
  const adopted = await $.store.get('adopted')
  const done = Array.isArray(adopted) ? adopted.filter((k): k is string => typeof k === 'string') : []
  if (done.includes(oldKey)) return
  const old = await loadRecord($, oldKey)
  if (old.length === 0) return
  const ids = new Map<string, string>()
  await change(
    $,
    NO_FOLDER,
    raw => (Array.isArray(raw) ? raw.filter(isEntry) : []),
    list => {
      ids.clear()
      if (list.length === 0) return old
      // What an earlier version already copied over (same session, time and question) stays as it is.
      const same = (a: Entry, b: Entry): boolean => a.sessionId === b.sessionId && a.at === b.at && a.decision.prompt === b.decision.prompt
      const fresh = old.filter(e => !list.some(x => same(x, e)))
      let top = Math.max(0, ...list.map(e => numberOf(e.id)))
      for (const e of [...fresh].sort((a, b) => numberOf(a.id) - numberOf(b.id))) ids.set(e.id, `e${++top}`)

      return [...fresh.map(e => ({ ...e, id: ids.get(e.id) ?? e.id })), ...list].sort((a, b) => b.at - a.at)
    },
  )
  await change(
    $,
    'feedback',
    raw => (Array.isArray(raw) ? (raw as { project?: unknown; entry?: unknown }[]) : []),
    rows => rows.map(f => (f.project !== oldKey ? f : { ...f, project: NO_FOLDER, entry: ids.get(String(f.entry)) ?? f.entry })),
  )
  await $.store.set('adopted', [...done, oldKey].slice(-200))
  await update($, recordRevAtom, n => n + 1)
}

const isEntry = (e: unknown): e is Entry =>
  e !== null &&
  typeof e === 'object' &&
  typeof (e as Entry).id === 'string' &&
  typeof (e as Entry).at === 'number' &&
  typeof (e as Entry).decision === 'object' &&
  (e as Entry).decision !== null &&
  typeof (e as Entry).decision.prompt === 'string' &&
  typeof (e as Entry).decision.kind === 'string' &&
  typeof (e as Entry).status === 'string' &&
  Array.isArray((e as Entry).history)

export async function loadRecord($: EngineInterface, key: string): Promise<Entry[]> {
  const raw = await $.store.get(key)

  return Array.isArray(raw) ? raw.filter(isEntry) : []
}

// A mark of this run of the session, so a record read in one run is never
// served to another (a restart, or the next test) from the cache below.
const runAtom = atom({ plugin: 'hac', key: 'run' } as const, '')
const FRESH_MS = 1000
const held = new Map<string, { at: number; list: Promise<Entry[]> }>()

/** Marks a new run of the session: reads before this mark go uncached. */
export async function markRun($: EngineInterface): Promise<void> {
  await update($, runAtom, () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`)
}

/**
 * The record for what draws often (each answered row's thumbs, the parked
 * count above the prompt, a drag): read once for each change this session
 * makes, and at most a second old, so a change from another session shows soon.
 * The list is shared between callers: read it, never change it.
 */
export async function readRecord($: EngineInterface, key: string): Promise<Entry[]> {
  const run = await read($, runAtom)
  const rev = await read($, recordRevAtom)
  if (run === '') return loadRecord($, key)
  const id = `${run} ${rev} ${key}`
  const now = Date.now()
  const got = held.get(id)
  if (got !== undefined && now - got.at < FRESH_MS) return got.list
  for (const [k, v] of held) if (now - v.at >= FRESH_MS) held.delete(k)
  const list = loadRecord($, key)
  held.set(id, { at: now, list })
  list.catch(() => held.delete(id))

  return list
}

// The store holds 4 MiB in all, settings and habits included: past it every
// write fails. Records are kept under 3 MiB, trimmed to 80% of that when over.
export const BUDGET = 3 * 1024 * 1024
const KEEP_NEWEST = 20
const sizeOf = (value: unknown): number => {
  const text = JSON.stringify(value) ?? ''

  return typeof TextEncoder === 'function' ? new TextEncoder().encode(text).length : text.length
}

/**
 * Keeps every project's record together under the budget, oldest first:
 * removed entries, then replaced ones, then the rest. The newest few of each
 * project and every parked one stay. What it taught of the person's habits
 * stays too. Says nothing when it cannot: it tries again at the next answer.
 */
export async function makeRoom($: EngineInterface, budget = BUDGET): Promise<void> {
  try {
    const keys = (await $.store.keys()).filter(k => k.startsWith('record:'))
    const lists = new Map<string, Entry[]>()
    let total = 0
    for (const key of keys) {
      const list = await loadRecord($, key)
      lists.set(key, list)
      total += sizeOf(list)
    }
    if (total <= budget) return
    const rank = (e: Entry): number => (e.status === 'removed' ? 0 : e.status === 'superseded' ? 1 : 2)
    const candidates = [...lists].flatMap(([key, list]) => {
      const newest = new Set([...list].sort((a, b) => b.at - a.at).slice(0, KEEP_NEWEST).map(e => e.id))

      return list.filter(e => !newest.has(e.id) && e.status !== 'parked').map(e => ({ key, e }))
    })
    candidates.sort((a, b) => rank(a.e) - rank(b.e) || a.e.at - b.e.at)
    const drop = new Map<string, Set<string>>()
    const target = budget * 0.8
    for (const { key, e } of candidates) {
      if (total <= target) break
      total -= sizeOf(e) + 1
      drop.set(key, (drop.get(key) ?? new Set()).add(e.id))
    }
    for (const [key, ids] of drop) {
      await change($, key, raw => (Array.isArray(raw) ? raw.filter(isEntry) : []), list => list.filter(e => !ids.has(e.id)))
    }
    if (drop.size > 0) await update($, recordRevAtom, n => n + 1)
  } catch {
    // A record that stays large is no reason to lose an answer.
  }
}

/**
 * Deletes this project's record and its likes and dislikes, and takes what
 * its entries taught of the person's habits back out. Answers false when the
 * record could not be deleted.
 */
export async function clearRecord($: EngineInterface): Promise<boolean> {
  const key = await projectKey($)
  const was = await loadRecord($, key)
  try {
    await $.store.delete(key)
  } catch {
    return false
  }
  let patterns = await loadPatterns($)
  // A removed entry already gave its counts back when it was removed.
  for (const e of was) if (e.status !== 'removed') patterns = untally(patterns, e)
  await savePatterns($, patterns)
  await change(
    $,
    'feedback',
    raw => (Array.isArray(raw) ? (raw as { project?: unknown }[]) : []),
    rows => rows.filter(f => f.project !== key),
  ).catch(() => undefined)
  await update($, recordRevAtom, n => n + 1)

  return true
}

/**
 * Changes the record on top of what is stored now, so an entry another session
 * saved meanwhile stays, and redraws what shows it. A write that fails is told
 * to the person and does not throw: the decision itself has already been sent.
 * Answers the record as written, or undefined when it was not.
 */
export async function changeRecord(
  $: EngineInterface,
  key: string,
  edit: (list: Entry[]) => Entry[],
): Promise<Entry[] | undefined> {
  let list: Entry[] | undefined
  try {
    list = await change($, key, raw => (Array.isArray(raw) ? raw.filter(isEntry) : []), edit)
    await makeRoom($)
  } catch {
    $.ui.toast('Decision sent, but the record was not saved', { timeoutMs: 8000 })
  }
  await update($, recordRevAtom, n => n + 1)

  return list
}

export async function loadPatterns($: EngineInterface): Promise<Patterns> {
  // Patterns are a convenience: a read that fails is no reason to lose an answer.
  const raw = await $.store.get('patterns').catch(() => undefined)
  if (raw === null || typeof raw !== 'object') return NO_PATTERNS
  const got = raw as Record<string, unknown>
  const count = (key: keyof Patterns): number => (typeof got[key] === 'number' ? (got[key] as number) : 0)

  return {
    asked: count('asked'),
    picks: count('picks'),
    followedPick: count('followedPick'),
    effortSeen: count('effortSeen'),
    lowerEffort: count('lowerEffort'),
    riskSeen: count('riskSeen'),
    lowerRisk: count('lowerRisk'),
    sliders: got.sliders !== null && typeof got.sliders === 'object' ? (got.sliders as Patterns['sliders']) : {},
  }
}

export async function savePatterns($: EngineInterface, patterns: Patterns): Promise<void> {
  try {
    await $.store.set('patterns', patterns)
  } catch {
    // Patterns are a convenience: losing a count is not worth a message.
  }
}
