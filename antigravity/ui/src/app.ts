import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps/app-with-deps'
import { byText, isGuarded } from '../../server/guard'
import { ICONS, iconFor } from '../../server/icons'
import type {
  Answer,
  By,
  Decision,
  Entry,
  Json,
  Level,
  Look,
  Option,
  Patterns,
  Request,
  Settings,
} from '../../server/core'

interface AppState {
  mode: 'decide' | 'panel'
  initialTab: string
  request: Request | null
  hints: Record<string, string>
  spots: Record<string, number>
  projects: string[]
  settings: Settings
  builtInLooks: Record<'light' | 'dark' | 'colorful', Look>
  swatches: string[]
  dislikeReasons: string[]
  entries: Entry[]
  patterns: Patterns
  summaryText?: string
  createdIds?: { decisionId: string; entryId: string }[]
}

const app = new App({ name: 'HumanAgentCollab', version: '1.1.1' }, {})

let state: AppState | null = null
let pinnedMode: 'decide' | 'panel' = 'panel'
let pinnedRequest: Request | null = null
let activeTab: 'decide' | 'record' | 'looks' | 'settings' = 'decide'
let loadingTitle: string | null = null

let draftValues: Record<string, Json | undefined> = {}
let draftBy: Record<string, By> = {}
// The decisions the user has set something on: Choose on any other accepts it as shown.
let moved = new Set<string>()
let draftNotes: Record<string, string> = {}
let draftAssumptions: Record<string, string> = {}
let showNoteBox: Record<string, boolean> = {}
let showTypedBox: Record<string, boolean> = {}
let typedTexts: Record<string, string> = {}
let expandedCards: Record<string, boolean> = {}
let submitting = false
let submittedReqId: string | null = null
let submittedEntryIds: Record<string, string> = {}
let statusToast: string | null = null

let recordFilter: 'all' | 'parked' | 'agent' | 'one-way' | 'removed' = 'all'
let recordProject = '__all__'
let recordQuery = ''
let editingEntryId: string | null = null
let dislikingEntryId: string | null = null
let selectedDislikeReasons: Set<string> = new Set()
let exportPreviewMd: string | null = null
// The project whose record is about to be cleared, once Clear was pressed: the next press says yes or no.
let clearingProject: string | null = null

let creatingLook = false
let lookDraftName = ''
let lookDraft: Look | null = null
let activeLookSlot = 'card'

function editDidFor(entryId: string): string {
  return `__edit__${entryId}`
}

function findDecisionById(did: string): Decision | undefined {
  if (did.startsWith('__edit__')) {
    const eid = did.slice('__edit__'.length)
    const entry = state?.entries.find(e => e.id === eid)
    if (!entry) return undefined
    return { ...entry.decision, id: did }
  }
  return state?.request?.decisions.find(x => x.id === did)
}

function isDidReadonly(did: string): boolean {
  if (did.startsWith('__edit__')) return false
  return submittedReqId === state?.request?.reqId
}

function isLightHex(hex: string): boolean {
  const c = hex.replace('#', '')
  if (c.length !== 6) return false
  const r = parseInt(c.slice(0, 2), 16)
  const g = parseInt(c.slice(2, 4), 16)
  const b = parseInt(c.slice(4, 6), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.45
}

function activeLook(): Look {
  if (!state) {
    return { palette: ['#1D9E75', '#7F77DD', '#D85A30', '#378ADD', '#D4537E', '#BA7517'], pick: '#534AB7', risk: '#E24B4A', usual: '#BA7517' }
  }
  const name = state.settings.look
  if (name === 'light' || name === 'dark' || name === 'colorful') return state.builtInLooks[name]
  return state.settings.themes[name] ?? state.builtInLooks.colorful
}

function shapeOf(d: Decision): 'options' | 'items' | 'range' | 'point' | 'order' | 'allocation' {
  if (d.kind === 'switches') return 'items'
  if (d.kind === 'slider' || d.kind === 'dial') return 'range'
  if (d.kind === 'map2x2') return 'point'
  if (d.kind === 'rank') return 'order'
  if (d.kind === 'allocate') return 'allocation'
  return 'options'
}

function snap(d: Decision, n: number): number {
  const min = d.min ?? 0
  const max = d.max ?? 100
  const step = d.step ?? 1
  const clamped = Math.min(max, Math.max(min, n))
  const stepped = min + Math.round((clamped - min) / step) * step
  return Number(Math.min(max, Math.max(min, stepped)).toFixed(4))
}

function defaultAllocation(d: Decision): Record<string, number> {
  const items = d.items ?? []
  const total = d.total ?? 100
  const step = d.step ?? 5
  const out: Record<string, number> = {}
  if (items.length === 0) return out
  const rawEach = Math.floor(total / items.length / step) * step
  let sum = 0
  items.forEach((item, idx) => {
    if (idx === items.length - 1) out[item.id] = Math.max(0, total - sum)
    else {
      out[item.id] = rawEach
      sum += rawEach
    }
  })
  return out
}

function setByUser(did: string): void {
  draftBy[did] = 'user'
  moved.add(did)
}

function initDraftForRequest(req: Request | null): void {
  draftValues = {}
  draftBy = {}
  moved = new Set()
  draftNotes = {}
  draftAssumptions = {}
  showNoteBox = {}
  showTypedBox = {}
  typedTexts = {}
  expandedCards = {}
  if (!req) return
  if (req.answeredAt && req.answers) {
    submittedReqId = req.reqId
    for (const a of req.answers) {
      draftValues[a.id] = a.value
      draftBy[a.id] = a.by
      if (a.note) draftNotes[a.id] = a.note
      if (a.assumption) draftAssumptions[a.id] = a.assumption
    }
    return
  }
  submittedReqId = null
  for (const d of req.decisions) {
    const guarded = isGuarded(d)
    const sh = shapeOf(d)
    if (guarded) {
      if (sh === 'items') {
        draftValues[d.id] = Object.fromEntries((d.items ?? []).map(i => [i.id, false]))
      } else if (sh === 'order') {
        draftValues[d.id] = (d.items ?? []).map(i => i.id)
      } else if (sh === 'allocation') {
        draftValues[d.id] = Object.fromEntries((d.items ?? []).map(i => [i.id, 0]))
      } else {
        draftValues[d.id] = undefined
      }
    } else if (sh === 'options') {
      draftValues[d.id] = d.multi ? ((d.default ?? []) as Json) : undefined
    } else if (sh === 'items') {
      const base = {
        ...((d.recommendation?.value as Record<string, boolean>) ?? {}),
        ...((d.default as Record<string, boolean>) ?? {}),
      }
      draftValues[d.id] = Object.fromEntries((d.items ?? []).map(i => [i.id, base[i.id] === true]))
    } else if (sh === 'order') {
      draftValues[d.id] = (d.default ?? d.recommendation?.value ?? (d.items ?? []).map(i => i.id)) as Json
    } else if (sh === 'allocation') {
      draftValues[d.id] = (d.default ?? d.recommendation?.value ?? defaultAllocation(d)) as Json
    } else if (sh === 'range') {
      draftValues[d.id] = (d.default ?? d.recommendation?.value ?? snap(d, ((d.min ?? 0) + (d.max ?? 100)) / 2)) as Json
    } else if (sh === 'point') {
      const mid = snap(d, ((d.min ?? 0) + (d.max ?? 100)) / 2)
      draftValues[d.id] = (d.default ?? d.recommendation?.value ?? { x: mid, y: mid }) as Json
    }
    draftBy[d.id] = 'user'
  }
}

function isDecisionReady(d: Decision): boolean {
  const by = draftBy[d.id]
  if (by === 'dismissed' || by === 'parked' || by === 'agent') return true
  if (by === 'typed') return (typedTexts[d.id] ?? '').trim().length > 0
  const v = draftValues[d.id]
  const sh = shapeOf(d)
  if (sh === 'options') {
    if (d.multi) return Array.isArray(v) && v.length > 0
    return typeof v === 'string' && v.length > 0
  }
  if (sh === 'items') return v !== null && typeof v === 'object'
  if (sh === 'order') return Array.isArray(v) && v.length > 0
  if (sh === 'allocation') {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false
    const total = d.total ?? 100
    const sum = Object.values(v as Record<string, number>).reduce((a, b) => a + Number(b || 0), 0)
    return Math.abs(sum - total) < 0.001
  }
  if (sh === 'range') return typeof v === 'number'
  if (sh === 'point') return v !== null && typeof v === 'object' && typeof (v as Record<string, unknown>).x === 'number'
  return false
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function svgIcon(name: string | undefined, size = 18): string {
  const resolved = iconFor(name) ?? 'spark'
  const paths = ICONS[resolved] ?? ICONS.spark
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
}

function meterColor(l: Level): string {
  return l <= 2 ? '#639922' : l === 3 ? '#BA7517' : '#E24B4A'
}

function renderMeters(o: Option): string {
  if (!o.meters) return ''
  const entries = (['effort', 'cost', 'risk'] as const).filter(k => o.meters?.[k] !== undefined)
  if (entries.length === 0) return ''
  return `<div class="hac-meters">${entries
    .map(k => {
      const val = o.meters![k]!
      const col = meterColor(val)
      const dots = [1, 2, 3, 4, 5]
        .map(n => `<span class="hac-dot-pip" style="background:${n <= val ? col : 'var(--hac-pip-empty)'}"></span>`)
        .join('')
      return `<div class="hac-meter"><span class="hac-meter-label">${k[0]!.toUpperCase() + k.slice(1)}</span><span class="hac-pips">${dots}</span></div>`
    })
    .join('')}</div>`
}

function formatVal(d: Decision, v: Json | undefined): string {
  if (v === undefined || v === null) return '—'
  const sh = shapeOf(d)
  if (sh === 'options') {
    const labelOf = (id: Json) => d.options?.find(o => o.id === id)?.label ?? String(id)
    return Array.isArray(v) ? v.map(labelOf).join(', ') : labelOf(v)
  }
  if (sh === 'items' && typeof v === 'object' && !Array.isArray(v)) {
    const rec = v as Record<string, boolean>
    return (d.items ?? []).map(i => `${i.label}: ${rec[i.id] ? 'Yes' : 'No'}`).join(' · ')
  }
  if (sh === 'order' && Array.isArray(v)) {
    return v.map((id, idx) => `#${idx + 1} ${d.items?.find(i => i.id === id)?.label ?? String(id)}`).join(' → ')
  }
  if (sh === 'allocation' && typeof v === 'object' && !Array.isArray(v)) {
    const rec = v as Record<string, number>
    const unit = d.unit ?? '%'
    return (d.items ?? []).map(i => `${i.label}: ${rec[i.id] ?? 0}${unit}`).join(' · ')
  }
  if (sh === 'range' && typeof v === 'number') return `${v}${d.unit ?? ''}`
  if (sh === 'point' && typeof v === 'object' && !Array.isArray(v)) {
    const pt = v as { x: number; y: number }
    return `${d.xLabel ?? 'X'} ${pt.x} · ${d.yLabel ?? 'Y'} ${pt.y}`
  }
  return String(v)
}

function renderCardsControl(d: Decision, look: Look, readonly: boolean): string {
  const textLevel = state?.settings.text ?? 'standard'
  const val = draftValues[d.id]
  const pickVal = d.recommendation?.value
  const usualId = state?.hints[d.id]
  const isColorful = !look.card

  const cardsHtml = (d.options ?? [])
    .map((o, idx) => {
      const accent = o.color ?? look.palette[idx % look.palette.length]!
      const selected = d.multi ? Array.isArray(val) && val.includes(o.id) : val === o.id
      const isPick = d.multi ? Array.isArray(pickVal) && pickVal.includes(o.id) : pickVal === o.id
      const isUsual = usualId === o.id
      const pillBg = isColorful ? accent : look.card!
      const pillFg = isColorful ? (isLightHex(accent) ? '#1B1B1A' : '#FFFFFF') : (look.ink ?? 'var(--hac-fg)')
      const pillBorder = isColorful ? 'transparent' : (look.border ?? 'var(--hac-border)')
      const expanded = textLevel === 'full' || expandedCards[`${d.id}:${o.id}`]

      const badges: string[] = []
      if (isPick) {
        const conf = d.recommendation?.confidence !== undefined ? ` ${d.recommendation.confidence}%` : ''
        badges.push(`<span class="hac-pill-badge" style="background:${look.pick};color:#fff">Agent's pick${conf}</span>`)
      }
      if (o.risky) {
        badges.push(`<span class="hac-pill-badge" style="background:${look.risk};color:#fff">! Risky</span>`)
      }
      if (isUsual) {
        badges.push(`<span class="hac-pill-badge" style="background:${look.usual};color:#fff">Your usual</span>`)
      }

      return `
        <div class="hac-opt-col ${selected ? 'selected' : ''} ${readonly ? 'readonly' : ''}"
             data-action="pick-card" data-did="${esc(d.id)}" data-oid="${esc(o.id)}">
          <div class="hac-opt-banner"
               style="background:${pillBg};color:${pillFg};border-color:${selected ? (isColorful ? '#1B1B1A' : look.pick) : pillBorder};${selected ? `box-shadow:0 0 0 2.5px ${isColorful ? accent : look.pick};` : ''}">
            <div class="hac-opt-head">
              <span class="hac-icon-box">${svgIcon(o.icon, 19)}</span>
              <span class="hac-opt-label">${esc(o.label)}</span>
              ${selected ? `<span class="hac-sel-check" aria-label="Selected">✓</span>` : ''}
            </div>
            ${badges.length > 0 ? `<div class="hac-badges">${badges.join('')}</div>` : ''}
          </div>
          ${textLevel !== 'minimal' ? `
            <div class="hac-opt-body">
              ${o.summary ? `<div class="hac-opt-summary">${esc(o.summary)}</div>` : ''}
              ${renderMeters(o)}
              ${o.detail ? (expanded
                ? `<div class="hac-opt-detail">${esc(o.detail)}</div>`
                : `<button type="button" class="hac-more-btn" data-action="toggle-detail" data-key="${esc(`${d.id}:${o.id}`)}">More</button>`) : ''}
            </div>
          ` : (o.detail && expanded ? `<div class="hac-opt-body"><div class="hac-opt-detail">${esc(o.detail)}</div></div>` : '')}
        </div>
      `
    })
    .join('')

  return `<div class="hac-card-grid">${cardsHtml}</div>`
}

function renderSwitchesControl(d: Decision, look: Look, readonly: boolean): string {
  const rec = (draftValues[d.id] as Record<string, boolean>) ?? {}
  const pickMap = (d.recommendation?.value as Record<string, boolean> | undefined) ?? undefined
  const rows = (d.items ?? [])
    .map(item => {
      const on = rec[item.id] === true
      const recSay = pickMap && typeof pickMap[item.id] === 'boolean' ? (pickMap[item.id] ? 'yes' : 'no') : undefined
      return `
        <div class="hac-switch-row ${readonly ? 'readonly' : ''}" data-action="toggle-switch" data-did="${esc(d.id)}" data-iid="${esc(item.id)}">
          <button type="button" role="switch" aria-checked="${on}" class="hac-switch ${on ? 'on' : ''}" style="${on ? `background:${look.palette[0]}` : ''}" ${readonly ? 'disabled' : ''}>
            <span class="hac-switch-knob">${on ? '✓' : ''}</span>
          </button>
          <div class="hac-switch-info">
            <div class="hac-switch-label">${esc(item.label)}</div>
            ${item.detail ? `<div class="hac-switch-detail">${esc(item.detail)}</div>` : ''}
            ${recSay ? `<div class="hac-switch-rec"><span style="color:${look.pick}">★</span> Agent would say ${recSay}</div>` : ''}
          </div>
        </div>
      `
    })
    .join('')
  return `<div class="hac-switches">${rows}</div>`
}

function renderRankControl(d: Decision, look: Look, readonly: boolean): string {
  const items = d.items ?? []
  const order = Array.isArray(draftValues[d.id])
    ? (draftValues[d.id] as string[])
    : items.map(i => i.id)

  const rows = order
    .map((id, idx) => {
      const item = items.find(i => i.id === id)
      if (!item) return ''
      const accent = look.palette[idx % look.palette.length]!
      return `
        <div class="hac-rank-row ${readonly ? 'readonly' : ''}" draggable="${!readonly}" data-rank-did="${esc(d.id)}" data-rank-id="${esc(id)}" data-rank-idx="${idx}">
          <span class="hac-rank-num" style="background:${accent}">${idx + 1}</span>
          <div class="hac-rank-info">
            <div class="hac-rank-label">${esc(item.label)}</div>
            ${item.detail ? `<div class="hac-rank-detail">${esc(item.detail)}</div>` : ''}
          </div>
          ${!readonly ? `
            <div class="hac-rank-btns">
              <button type="button" class="hac-mini-btn" data-action="move-rank" data-did="${esc(d.id)}" data-idx="${idx}" data-dir="-1" ${idx === 0 ? 'disabled' : ''} title="Move up">↑</button>
              <button type="button" class="hac-mini-btn" data-action="move-rank" data-did="${esc(d.id)}" data-idx="${idx}" data-dir="1" ${idx === order.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
            </div>
          ` : ''}
        </div>
      `
    })
    .join('')

  return `<div class="hac-rank-list">${rows}</div>`
}

function renderAllocateControl(d: Decision, look: Look, readonly: boolean): string {
  const items = d.items ?? []
  const total = d.total ?? 100
  const step = d.step ?? 5
  const unit = d.unit ?? '%'
  const rec = (draftValues[d.id] as Record<string, number>) ?? defaultAllocation(d)
  const sum = items.reduce((acc, i) => acc + Number(rec[i.id] ?? 0), 0)
  const diff = Number((total - sum).toFixed(2))
  const balanced = Math.abs(diff) < 0.001

  const rows = items
    .map((item, idx) => {
      const val = Number(rec[item.id] ?? 0)
      const col = look.palette[idx % look.palette.length]!
      const pct = Math.max(0, Math.min(100, (val / total) * 100))
      return `
        <div class="hac-alloc-row">
          <div class="hac-alloc-top">
            <div>
              <span class="hac-alloc-dot" style="background:${col}"></span>
              <span class="hac-alloc-label">${esc(item.label)}</span>
              ${item.detail ? `<span class="hac-alloc-detail"> · ${esc(item.detail)}</span>` : ''}
            </div>
            <span class="hac-alloc-val" data-alloc-val="${esc(d.id)}:${esc(item.id)}">${val}${esc(unit)}</span>
          </div>
          <div class="hac-slider-track-wrap">
            <div class="hac-slider-fill" data-alloc-fill="${esc(d.id)}:${esc(item.id)}" style="width:${pct}%;background:${col}"></div>
            <input type="range" class="hac-slider" data-alloc-did="${esc(d.id)}" data-alloc-iid="${esc(item.id)}" min="0" max="${total}" step="${step}" value="${val}" ${readonly ? 'disabled' : ''} />
          </div>
        </div>
      `
    })
    .join('')

  const statusText = balanced
    ? `Balanced: ${sum}${unit} / ${total}${unit}`
    : diff > 0
      ? `${diff}${unit} remaining (${sum} / ${total}${unit})`
      : `${Math.abs(diff)}${unit} over budget (${sum} / ${total}${unit})`

  return `
    <div class="hac-alloc-wrap">
      <div class="hac-alloc-summary ${balanced ? 'ok' : 'warn'}" data-alloc-summary="${esc(d.id)}">
        <span>${esc(statusText)}</span>
        ${!readonly && !balanced ? `<button type="button" class="hac-pill-btn" data-action="rebalance-alloc" data-did="${esc(d.id)}">Rebalance to ${total}${esc(unit)}</button>` : ''}
      </div>
      <div class="hac-alloc-list">${rows}</div>
    </div>
  `
}

function renderSliderControl(d: Decision, look: Look, readonly: boolean): string {
  const min = d.min ?? 0
  const max = d.max ?? 100
  const step = d.step ?? 1
  const current = typeof draftValues[d.id] === 'number' ? (draftValues[d.id] as number) : undefined
  const displayVal = current !== undefined ? `${current}${d.unit ? ` ${d.unit}` : ''}` : 'Not set'
  const sliderVal = current ?? (min + max) / 2
  const pickNum = typeof d.recommendation?.value === 'number' ? d.recommendation.value : undefined
  const usualNum = state?.spots[d.id]
  const pctOf = (n: number) => Math.max(0, Math.min(100, ((n - min) / (max - min)) * 100))

  return `
    <div class="hac-range-wrap" data-slider-wrap="${esc(d.id)}">
      <div class="hac-slider-track-wrap">
        <div class="hac-slider-fill" data-slider-fill="${esc(d.id)}" style="width:${pctOf(sliderVal)}%;background:linear-gradient(90deg, ${look.palette[3] ?? '#378ADD'}, ${look.pick})"></div>
        <input type="range" class="hac-slider" data-range-did="${esc(d.id)}" min="${min}" max="${max}" step="${step}" value="${sliderVal}" ${readonly ? 'disabled' : ''} />
        ${pickNum !== undefined ? `<span class="hac-marker" style="left:${pctOf(pickNum)}%;background:${look.pick}" title="Agent pick: ${pickNum}${d.unit ?? ''}"></span>` : ''}
        ${usualNum !== undefined ? `<span class="hac-marker" style="left:${pctOf(usualNum)}%;background:${look.usual}" title="Your usual: ${usualNum}${d.unit ?? ''}"></span>` : ''}
      </div>
      <div class="hac-range-ends">
        <span>${min}${d.unit ? ` ${esc(d.unit)}` : ''}${d.minLabel ? `, ${esc(d.minLabel)}` : ''}</span>
        <span class="hac-arrows">↔</span>
        <span>${max}${d.unit ? ` ${esc(d.unit)}` : ''}${d.maxLabel ? `, ${esc(d.maxLabel)}` : ''}</span>
      </div>
      <div class="hac-range-stepper">
        <button type="button" class="hac-mini-btn" data-action="step-range" data-did="${esc(d.id)}" data-delta="-1" ${readonly ? 'disabled' : ''}>−</button>
        <span class="hac-range-readout" data-slider-readout="${esc(d.id)}">${esc(displayVal)}</span>
        <button type="button" class="hac-mini-btn" data-action="step-range" data-did="${esc(d.id)}" data-delta="1" ${readonly ? 'disabled' : ''}>+</button>
      </div>
    </div>
  `
}

function renderDialControl(d: Decision, _look: Look, readonly: boolean): string {
  const min = d.min ?? 0
  const max = d.max ?? 100
  const step = d.step ?? 1
  const current = typeof draftValues[d.id] === 'number' ? (draftValues[d.id] as number) : undefined
  const frac = current !== undefined ? Math.max(0, Math.min(1, (current - min) / (max - min))) : 0.5
  const angle = Math.PI * (1 - frac)
  const cx = 120
  const cy = 112
  const r = 82
  const kx = cx + r * Math.cos(angle)
  const ky = cy - r * Math.sin(angle)
  const arcColor = '#667199'
  const activePathD = current !== undefined && frac > 0.001
    ? `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${kx.toFixed(1)} ${ky.toFixed(1)}`
    : ''

  const stepCount = Math.round((max - min) / step)
  let ticks = ''
  if (stepCount >= 1 && stepCount <= 12) {
    const parts: string[] = []
    for (let i = 0; i <= stepCount; i++) {
      const f = i / stepCount
      const a = Math.PI * (1 - f)
      const tx = cx + r * Math.cos(a)
      const ty = cy - r * Math.sin(a)
      parts.push(`<circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="2.5" fill="var(--hac-bg)" opacity="0.7" pointer-events="none"/>`)
    }
    ticks = parts.join('')
  }

  return `
    <div class="hac-dial-wrap">
      <svg class="hac-dial-svg ${readonly ? 'readonly' : ''}" data-dial-did="${esc(d.id)}" viewBox="0 0 240 132" width="240" height="132">
        <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="var(--hac-pip-empty)" stroke-width="14" stroke-linecap="round"/>
        <path data-dial-arc d="${activePathD}" fill="none" stroke="${arcColor}" stroke-width="14" stroke-linecap="round"/>
        ${ticks}
        <circle data-dial-knob cx="${kx.toFixed(1)}" cy="${ky.toFixed(1)}" r="11" fill="${current !== undefined ? arcColor : 'var(--hac-muted)'}" stroke="#fff" stroke-width="3"/>
        <circle cx="${cx}" cy="${cy - 22}" r="34" fill="${arcColor}"/>
        <text data-dial-text x="${cx}" y="${cy - 14}" text-anchor="middle" font-size="22" font-weight="700" fill="#ffffff" pointer-events="none">${current !== undefined ? esc(`${current}${d.unit ?? ''}`) : '?'}</text>
      </svg>
      <div class="hac-range-ends" style="width:100%;max-width:260px">
        <span>${min}${d.minLabel ? ` ${esc(d.minLabel)}` : ''}</span>
        <span class="hac-arrows">↔</span>
        <span>${max}${d.maxLabel ? ` ${esc(d.maxLabel)}` : ''}</span>
      </div>
      <div class="hac-step-btns">
        <button type="button" class="hac-mini-btn" data-action="step-range" data-did="${esc(d.id)}" data-delta="-1" ${readonly ? 'disabled' : ''}>−</button>
        <button type="button" class="hac-mini-btn" data-action="step-range" data-did="${esc(d.id)}" data-delta="1" ${readonly ? 'disabled' : ''}>+</button>
      </div>
    </div>
  `
}

function renderMap2x2Control(d: Decision, look: Look, readonly: boolean): string {
  const min = d.min ?? 0
  const max = d.max ?? 100
  const pt = draftValues[d.id] as { x: number; y: number } | undefined
  const pickPt = d.recommendation?.value as { x: number; y: number } | undefined
  const px = pt ? ((pt.x - min) / (max - min)) * 100 : undefined
  const py = pt ? (1 - (pt.y - min) / (max - min)) * 100 : undefined
  const rpx = pickPt ? ((pickPt.x - min) / (max - min)) * 100 : undefined
  const rpy = pickPt ? (1 - (pickPt.y - min) / (max - min)) * 100 : undefined

  const cells: string[] = []
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      let bg = 'var(--hac-map-mid)'
      if (row < 2 && col < 2) bg = 'var(--hac-map-tl)'
      else if (row < 2 && col > 2) bg = 'var(--hac-map-tr)'
      else if (row > 2 && col < 2) bg = 'var(--hac-map-bl)'
      else if (row > 2 && col > 2) bg = 'var(--hac-map-br)'
      cells.push(`<div class="hac-map-cell" style="background:${bg}"></div>`)
    }
  }

  return `
    <div class="hac-map-wrap">
      <div class="hac-map-y-label">↑ more ${esc(d.yLabel ?? 'Y')}</div>
      <div class="hac-map-box ${readonly ? 'readonly' : ''}" data-map-did="${esc(d.id)}">
        <div class="hac-map-grid">${cells.join('')}</div>
        ${rpx !== undefined && rpy !== undefined ? `<div class="hac-map-pick" style="left:${rpx}%;top:${rpy}%;border-color:${look.pick}" title="Agent pick"></div>` : ''}
        <div class="hac-map-dot" data-map-dot style="left:${px ?? 50}%;top:${py ?? 50}%;background:${look.pick};${pt ? '' : 'display:none;'}"></div>
      </div>
      <div class="hac-map-x-label">more ${esc(d.xLabel ?? 'X')} →</div>
      <div class="hac-map-readout" data-map-readout="${esc(d.id)}">${pt ? `${esc(d.xLabel ?? 'X')} ${pt.x} · ${esc(d.yLabel ?? 'Y')} ${pt.y}` : 'Click or drag anywhere on the map'}</div>
    </div>
  `
}

function renderControlFor(d: Decision, look: Look, readonly: boolean): string {
  const sh = shapeOf(d)
  if (sh === 'options') return renderCardsControl(d, look, readonly)
  if (sh === 'items') return renderSwitchesControl(d, look, readonly)
  if (sh === 'order') return renderRankControl(d, look, readonly)
  if (sh === 'allocation') return renderAllocateControl(d, look, readonly)
  if (d.kind === 'dial') return renderDialControl(d, look, readonly)
  if (sh === 'range') return renderSliderControl(d, look, readonly)
  return renderMap2x2Control(d, look, readonly)
}

function renderDoorLine(d: Decision): string {
  if (d.door === 'one-way') return `<div class="hac-door-line oneway">One-way door · hard to undo</div>`
  if (isGuarded(d)) return `<div class="hac-door-line oneway">Two-way door · but the agent's pick is risky</div>`
  return `<div class="hac-door-line twoway">Two-way door · easy to change later</div>`
}

function renderDecisionBlock(d: Decision, look: Look, readonly: boolean): string {
  const guarded = isGuarded(d)
  const by = draftBy[d.id]
  const sh = shapeOf(d)
  const controlHtml = renderControlFor(d, look, readonly)

  const canDecideForMe = !guarded && d.recommendation !== undefined
  const canPark = !guarded && (d.default !== undefined || d.recommendation !== undefined)

  const doorLine = renderDoorLine(d)

  const recLine = d.recommendation
    ? `<div class="hac-rec-line"><span style="color:${look.pick}">★</span> ${
        sh !== 'options' && sh !== 'items'
          ? `Agent's pick: ${esc(formatVal(d, d.recommendation.value))} · ${d.recommendation.confidence}% sure${d.recommendation.reason ? ` · ${esc(d.recommendation.reason)}` : ''}`
          : esc(d.recommendation.reason ?? `Agent's pick (${d.recommendation.confidence}% sure)`)
      }</div>`
    : ''

  const statusPill =
    by === 'agent'
      ? `<span class="hac-status-pill" style="background:${look.pick};color:#fff">Agent decides: ${esc(formatVal(d, draftValues[d.id]))}</span>`
      : by === 'parked'
        ? `<span class="hac-status-pill" style="background:${look.usual};color:#fff">Parked · default: ${esc(formatVal(d, draftValues[d.id]))}</span>`
        : by === 'dismissed'
          ? `<span class="hac-status-pill muted">Dismissed</span>`
          : by === 'typed'
            ? `<span class="hac-status-pill" style="background:${look.palette[0]};color:#fff">Custom answer</span>`
            : ''

  return `
    <section class="hac-decision">
      <div class="hac-decision-head">
        <div class="hac-decision-prompt">${esc(d.prompt)}</div>
        ${doorLine}
        ${recLine}
        ${guarded && !readonly && !isDecisionReady(d) ? `<div class="hac-guard-note">Nothing chosen yet: ${d.door === 'one-way' ? 'hard to undo' : 'a risky option is in play'}, so the pick is yours</div>` : ''}
        ${d.detail ? `<p class="hac-decision-detail">${esc(d.detail)}</p>` : ''}
      </div>

      ${controlHtml}

      ${statusPill ? `<div class="hac-status-row">${statusPill}</div>` : ''}

      ${!readonly ? `
        <div class="hac-action-row">
          ${canDecideForMe ? `<button type="button" class="hac-pill-btn ${by === 'agent' ? 'active' : ''}" data-action="decide-for-me" data-did="${esc(d.id)}">Decide for me</button>` : ''}
          ${canPark ? `<button type="button" class="hac-pill-btn ${by === 'parked' ? 'active' : ''}" data-action="park" data-did="${esc(d.id)}">Park for later</button>` : ''}
          <button type="button" class="hac-pill-btn ${showNoteBox[d.id] ? 'active' : ''}" data-action="toggle-note" data-did="${esc(d.id)}">Add a note</button>
          <button type="button" class="hac-pill-btn ${showTypedBox[d.id] || by === 'typed' ? 'active' : ''}" data-action="toggle-typed" data-did="${esc(d.id)}">Something else</button>
          <button type="button" class="hac-pill-btn ${by === 'dismissed' ? 'active' : ''}" data-action="dismiss" data-did="${esc(d.id)}">Dismiss</button>
        </div>
        ${showTypedBox[d.id] ? `<input type="text" class="hac-input" data-typed-did="${esc(d.id)}" placeholder="Type your own answer..." value="${esc(typedTexts[d.id] ?? '')}" />` : ''}
        ${showNoteBox[d.id] ? `<input type="text" class="hac-input" data-note-did="${esc(d.id)}" placeholder="Optional note for the agent..." value="${esc(draftNotes[d.id] ?? '')}" />` : ''}
        ${guarded ? `<input type="text" class="hac-input" data-assumption-did="${esc(d.id)}" placeholder="Pre-mortem / revisit trigger (optional): What assumption are we betting on?" value="${esc(draftAssumptions[d.id] ?? '')}" />` : ''}
      ` : ''}
    </section>
  `
}

function renderFeedbackRow(entryId: string, currentVote?: 'up' | 'down'): string {
  const isDisliking = dislikingEntryId === entryId
  return `
    <div class="hac-fb-row">
      <span class="hac-fb-label">How was this question?</span>
      <button type="button" class="hac-fb-btn ${currentVote === 'up' ? 'active' : ''}" data-action="rate" data-eid="${esc(entryId)}" data-vote="up">👍</button>
      <button type="button" class="hac-fb-btn ${currentVote === 'down' ? 'active' : ''}" data-action="rate" data-eid="${esc(entryId)}" data-vote="down">👎</button>
      ${isDisliking ? `
        <div class="hac-fb-reasons">
          ${(state?.dislikeReasons ?? []).map(r => `<button type="button" class="hac-chip ${selectedDislikeReasons.has(r) ? 'active' : ''}" data-action="toggle-reason" data-reason="${esc(r)}">${esc(r)}</button>`).join('')}
          <button type="button" class="hac-primary-btn small" data-action="submit-dislike" data-eid="${esc(entryId)}">Save</button>
        </div>
      ` : ''}
    </div>
  `
}

function renderDecideTab(look: Look): string {
  const req = state?.request
  if (!req) {
    return `<div class="hac-empty">No active decision right now. Ask Antigravity to weigh options and HAC will render visual controls automatically.</div>`
  }
  const readonly = submittedReqId === req.reqId
  const allReady = req.decisions.every(isDecisionReady)
  const firstEntryId = submittedEntryIds[req.decisions[0]!.id] ?? state?.entries.find(e => e.title === req.title && e.decision.id === req.decisions[0]!.id)?.id

  return `
    <div class="hac-req-head">
      <div class="hac-req-title-row">
        <h2 class="hac-req-title">${esc(req.title)}</h2>
        ${req.project && req.project !== 'default' ? `<span class="hac-proj-tag">${esc(req.project)}</span>` : ''}
      </div>
      ${req.context ? `<p class="hac-req-ctx">${esc(req.context)}</p>` : ''}
    </div>
    <div class="hac-decisions-list">
      ${req.decisions.map(d => renderDecisionBlock(d, look, readonly)).join('')}
    </div>
    ${!readonly ? `
      <div class="hac-submit-bar">
        <span class="hac-submit-hint">${allReady ? 'Ready to send your decision' : 'Complete each decision above'}</span>
        <button type="button" class="hac-primary-btn" data-action="submit-all" ${allReady && !submitting ? '' : 'disabled'} style="background:${look.pick}">
          ${submitting ? 'Saving…' : req.decisions.length === 1 ? 'Choose' : `Choose (${req.decisions.length})`}
        </button>
      </div>
    ` : `
      <div class="hac-confirmed-bar">
        <span>✓ Decision recorded${app.getHostCapabilities()?.message ? ' and sent to chat' : ''}.</span>
        ${firstEntryId ? renderFeedbackRow(firstEntryId, state?.entries.find(e => e.id === firstEntryId)?.feedback?.vote) : ''}
      </div>
    `}
  `
}

function getFilteredEntries(): Entry[] {
  const all = state?.entries ?? []
  return all.filter(e => {
    if (recordProject !== '__all__' && (e.project || 'default') !== recordProject) return false
    if (recordFilter === 'removed') return e.status === 'removed'
    if (e.status === 'removed') return false
    if (recordFilter === 'parked' && e.status !== 'parked') return false
    if (recordFilter === 'agent' && e.by !== 'agent') return false
    if (recordFilter === 'one-way' && e.decision.door !== 'one-way') return false
    if (recordQuery.trim()) {
      const hay = `${e.id} ${e.project || 'default'} ${e.title} ${e.decision.prompt} ${formatVal(e.decision, e.value)} ${e.note ?? ''} ${e.assumption ?? ''}`.toLowerCase()
      return recordQuery.toLowerCase().split(/\s+/).every(w => hay.includes(w))
    }
    return true
  })
}

function buildMarkdownExport(entries: Entry[]): string {
  const dateStr = new Date().toISOString().slice(0, 10)
  const scope = recordProject === '__all__' ? 'All projects' : recordProject
  const live = entries.filter(e => e.status !== 'removed')
  const decided = live.filter(e => e.status === 'decided').length
  const parked = live.filter(e => e.status === 'parked').length
  const oneWay = live.filter(e => e.decision.door === 'one-way').length
  const cleanCell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')

  const lines: string[] = [
    `# Decision Log — ${scope}`,
    `_Exported ${dateStr} via HumanAgentCollab (HAC) · ${live.length} total (${decided} decided, ${parked} parked, ${oneWay} one-way)_`,
    '',
    '| ID | Date | Project | Decision | Choice | By | Door | Status |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
  ]
  for (const e of live) {
    const d = new Date(e.at).toISOString().slice(0, 10)
    lines.push(`| ${e.id} | ${d} | ${cleanCell(e.project || 'default')} | ${cleanCell(e.decision.prompt)} | ${cleanCell(formatVal(e.decision, e.value))} | ${byText(e)} | ${e.decision.door} | ${e.status} |`)
  }
  const detailed = live.filter(e => e.note || e.assumption || (e.history && e.history.length > 0))
  if (detailed.length > 0) {
    lines.push('', '## Notes, Assumptions & Revisions', '')
    for (const e of detailed) {
      lines.push(`### ${e.id} — ${e.title}: ${e.decision.prompt}`)
      lines.push(`- **Current choice:** ${formatVal(e.decision, e.value)} (${byText(e)})`)
      if (e.note) lines.push(`- **Note:** ${e.note}`)
      if (e.assumption) lines.push(`- **Assumption / Revisit trigger:** ${e.assumption}`)
      if (e.history && e.history.length > 0) {
        const prev = e.history.map(h => `${formatVal(e.decision, h.value)} (${byText(h)}, ${new Date(h.at).toISOString().slice(0, 10)})`).join(' ← ')
        lines.push(`- **Previous:** ${prev}`)
      }
      lines.push('')
    }
  }
  return lines.join('\n')
}

function renderRecordTab(look: Look): string {
  const all = state?.entries ?? []
  const filtered = getFilteredEntries()
  const projects = state?.projects ?? ['default']

  const filters: { id: typeof recordFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'parked', label: 'Parked' },
    { id: 'agent', label: 'Agent' },
    { id: 'one-way', label: 'One-way' },
    { id: 'removed', label: 'Removed' },
  ]

  const rows = filtered
    .map(e => {
      const isEditing = editingEntryId === e.id
      const editDec: Decision = { ...e.decision, id: editDidFor(e.id) }
      const doorLine = renderDoorLine(e.decision)
      const recLine = e.decision.recommendation?.reason
        ? `<div class="hac-rec-line"><span style="color:${look.pick}">★</span> ${esc(e.decision.recommendation.reason)}</div>`
        : ''
      const histHtml =
        e.history && e.history.length > 0
          ? `<div class="hac-rec-history">Previously: ${e.history.map(h => `${esc(formatVal(e.decision, h.value))} (${esc(byText(h))})`).join(' ← ')}</div>`
          : ''

      return `
        <div class="hac-rec-item ${e.status === 'superseded' ? 'faded' : ''}">
          <div class="hac-rec-top">
            <span class="hac-rec-id">${esc(e.id)}</span>
            ${recordProject === '__all__' && e.project && e.project !== 'default' ? `<span class="hac-proj-tag">${esc(e.project)}</span>` : ''}
            <span class="hac-rec-title">${esc(e.title)}</span>
            <span class="hac-rec-status">${esc(e.status)}${e.supersededBy ? ` → ${esc(e.supersededBy)}` : ''}</span>
          </div>
          <div class="hac-rec-prompt">${esc(e.decision.prompt)}</div>
          <div class="hac-rec-val"><strong>${esc(formatVal(e.decision, e.value))}</strong> <span class="hac-muted">(${esc(byText(e))})</span></div>
          ${e.note ? `<div class="hac-rec-note">Note: ${esc(e.note)}</div>` : ''}
          ${e.assumption ? `<div class="hac-rec-note">Assumption: ${esc(e.assumption)}</div>` : ''}
          ${histHtml}
          ${isEditing ? `
            <div class="hac-edit-panel">
              <div class="hac-decision-head" style="margin-bottom:10px">
                ${doorLine}
                ${recLine}
              </div>
              ${renderControlFor(editDec, look, false)}
              <div class="hac-action-row">
                <button type="button" class="hac-primary-btn small" data-action="save-edit" data-eid="${esc(e.id)}" style="background:${look.pick}">Save &amp; Update</button>
                <button type="button" class="hac-pill-btn" data-action="cancel-edit">Cancel</button>
              </div>
            </div>
          ` : ''}
          <div class="hac-rec-actions">
            ${e.status !== 'removed' && !isEditing ? `<button type="button" class="hac-pill-btn" data-action="start-edit" data-eid="${esc(e.id)}">Change</button>` : ''}
            ${e.status !== 'removed'
              ? `<button type="button" class="hac-pill-btn" data-action="remove-entry" data-eid="${esc(e.id)}">Remove</button>`
              : `<button type="button" class="hac-pill-btn" data-action="restore-entry" data-eid="${esc(e.id)}">Bring back</button>`}
            ${e.status !== 'removed' ? renderFeedbackRow(e.id, e.feedback?.vote) : ''}
          </div>
        </div>
      `
    })
    .join('')

  return `
    <div class="hac-rec-toolbar">
      <div class="hac-rec-top-bar">
        <div class="hac-filter-row">
          ${filters.map(f => `<button type="button" class="hac-chip ${recordFilter === f.id ? 'active' : ''}" data-action="set-filter" data-filter="${f.id}">${f.label}</button>`).join('')}
        </div>
        <div class="hac-rec-right-tools">
          <select id="hac-project-select" class="hac-select" aria-label="Filter by project">
            <option value="__all__" ${recordProject === '__all__' ? 'selected' : ''}>All projects</option>
            ${projects.map(p => `<option value="${esc(p)}" ${recordProject === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}
          </select>
          <button type="button" class="hac-pill-btn" data-action="export-md" ${filtered.length === 0 ? 'disabled' : ''}>Export Markdown</button>
        </div>
      </div>
      <input type="search" class="hac-input" id="hac-search" placeholder="Search decisions, projects, or assumptions…" value="${esc(recordQuery)}" />
    </div>
    ${exportPreviewMd !== null ? `
      <div class="hac-export-box">
        <div class="hac-export-head">
          <strong>Markdown Decision Log</strong>
          <div class="hac-step-btns">
            <button type="button" class="hac-primary-btn small" data-action="copy-export" style="background:${look.pick}">Copy Markdown</button>
            <button type="button" class="hac-pill-btn" data-action="close-export">Close</button>
          </div>
        </div>
        <textarea class="hac-export-ta" id="hac-export-ta" readonly rows="8">${esc(exportPreviewMd)}</textarea>
      </div>
    ` : ''}
    <div class="hac-rec-list">
      ${rows || `<div class="hac-empty">No matching decisions.</div>`}
    </div>
    ${renderClear(all)}
  `
}

function renderClear(all: Entry[]): string {
  const count = all.filter(e => recordProject === '__all__' || (e.project || 'default') === recordProject).length
  if (count === 0) return ''
  const isAll = recordProject === '__all__'
  if (clearingProject !== recordProject) {
    return `<div class="hac-rec-footer"><button type="button" class="hac-pill-btn danger" data-action="ask-clear">${isAll ? 'Clear all records' : `Clear "${esc(recordProject)}"`}</button></div>`
  }
  const what = `${count === 1 ? 'the 1 decision' : `all ${count} decisions`} on record ${isAll ? 'in every project' : `for "${esc(recordProject)}"`}`
  return `
    <div class="hac-rec-footer hac-clear-ask" role="alert">
      <span>Delete ${what}, with notes and feedback? This cannot be undone.</span>
      <button type="button" class="hac-pill-btn" data-action="keep-record">Keep</button>
      <button type="button" class="hac-pill-btn danger" data-action="clear-record">Delete</button>
    </div>
  `
}

function renderLookPreview(l: Look): string {
  const isColorful = !l.card
  const sampleOpts: { label: string; icon: string; summary: string; badge?: string; badgeBg?: string; effort: Level; risk: Level; idx: number }[] = [
    { label: 'Five loyal customers', icon: 'heart', summary: 'Small, friendly, quick to learn from', badge: "Agent's pick 85%", badgeBg: l.pick, effort: 2, risk: 1, idx: 0 },
    { label: 'One large account', icon: 'building', summary: 'Big signal, big expectations', badge: '! Risky', badgeBg: l.risk, effort: 4, risk: 4, idx: 1 },
  ]
  return `
    <div class="hac-preview-wrap">
      <div class="hac-preview-label">Live preview</div>
      <div class="hac-card-grid">
        ${sampleOpts
          .map(o => {
            const accent = l.palette[o.idx % l.palette.length]!
            const bg = isColorful ? accent : l.card!
            const fg = isColorful ? (isLightHex(accent) ? '#1B1B1A' : '#FFFFFF') : (l.ink ?? 'var(--hac-fg)')
            const border = isColorful ? 'transparent' : (l.border ?? 'var(--hac-border)')
            return `
              <div class="hac-opt-col readonly">
                <div class="hac-opt-banner" style="background:${bg};color:${fg};border-color:${border}">
                  <div class="hac-opt-head">
                    <span class="hac-icon-box">${svgIcon(o.icon, 17)}</span>
                    <span class="hac-opt-label">${esc(o.label)}</span>
                  </div>
                  ${o.badge ? `<div class="hac-badges"><span class="hac-pill-badge" style="background:${o.badgeBg};color:#fff">${esc(o.badge)}</span></div>` : ''}
                </div>
                <div class="hac-opt-body">
                  <div class="hac-opt-summary">${esc(o.summary)}</div>
                  ${renderMeters({ id: 'p', label: o.label, meters: { effort: o.effort, risk: o.risk } })}
                </div>
              </div>
            `
          })
          .join('')}
      </div>
    </div>
  `
}

function renderLooksTab(look: Look): string {
  const builtIns: ('colorful' | 'light' | 'dark')[] = ['colorful', 'light', 'dark']
  const customNames = Object.keys(state?.settings.themes ?? {})
  const allNames = [...builtIns, ...customNames]
  const current = state?.settings.look ?? 'colorful'

  const pills = allNames
    .map(name => {
      const l = name === 'light' || name === 'dark' || name === 'colorful' ? state!.builtInLooks[name] : state!.settings.themes[name]!
      const label = name === 'light' ? 'Light' : name === 'dark' ? 'Dark' : name === 'colorful' ? 'Colorful' : name
      const dots = l.palette.slice(0, 4).map(c => `<span class="hac-dot" style="background:${c}"></span>`).join('')
      const isCustom = !builtIns.includes(name as 'colorful' | 'light' | 'dark')
      return `
        <div class="hac-look-card ${current === name ? 'active' : ''}" data-action="select-look" data-look="${esc(name)}" style="${current === name ? `border-color:${look.pick}` : ''}">
          <div class="hac-look-dots">${dots}</div>
          <div class="hac-look-name">${esc(label)}</div>
          ${isCustom ? `<button type="button" class="hac-del-x" data-action="delete-look" data-look="${esc(name)}" title="Delete look">×</button>` : ''}
        </div>
      `
    })
    .join('')

  const slots = [
    { id: 'card', label: 'Card' },
    { id: 'ink', label: 'Text' },
    { id: 'border', label: 'Outline' },
    { id: 'pick', label: 'Pick' },
    { id: 'risk', label: 'Risky' },
    { id: 'usual', label: 'Usual' },
    { id: 'c0', label: 'Opt 1' },
    { id: 'c1', label: 'Opt 2' },
    { id: 'c2', label: 'Opt 3' },
    { id: 'c3', label: 'Opt 4' },
  ]

  const previewLook = creatingLook && lookDraft ? lookDraft : look

  const editor = creatingLook && lookDraft ? `
    <div class="hac-look-editor">
      <input type="text" class="hac-input" id="hac-look-name" placeholder="Name your look (e.g. Sunset)" value="${esc(lookDraftName)}" />
      <div class="hac-slot-row">
        ${slots.map(s => `<button type="button" class="hac-chip ${activeLookSlot === s.id ? 'active' : ''}" data-action="select-slot" data-slot="${s.id}">${s.label}</button>`).join('')}
      </div>
      <div class="hac-swatches">
        ${activeLookSlot === 'card' ? `<button type="button" class="hac-chip ${!lookDraft.card ? 'active' : ''}" data-action="set-slot-color" data-color="accent">Option color</button>` : ''}
        ${(state?.swatches ?? []).map(c => `<button type="button" class="hac-swatch" data-action="set-slot-color" data-color="${c}" style="background:${c}" title="${c}"></button>`).join('')}
      </div>
      <div class="hac-action-row">
        <button type="button" class="hac-primary-btn small" data-action="save-custom-look" style="background:${lookDraft.pick}">Save Look</button>
        <button type="button" class="hac-pill-btn" data-action="cancel-custom-look">Cancel</button>
      </div>
    </div>
  ` : `<button type="button" class="hac-pill-btn" data-action="new-look">+ New look from current</button>`

  return `
    ${renderLookPreview(previewLook)}
    <div class="hac-look-grid" style="margin-top:12px">${pills}</div>
    <div style="margin-top:12px">${editor}</div>
  `
}

function renderSettingsTab(look: Look): string {
  const s = state!.settings
  const p = state!.patterns
  return `
    <div class="hac-settings-list">
      <div class="hac-setting-row">
        <div>
          <div class="hac-setting-title">HumanAgentCollab enabled</div>
          <div class="hac-setting-sub">Show visual decision controls instead of plain text lists</div>
        </div>
        <button type="button" class="hac-switch ${s.enabled ? 'on' : ''}" style="${s.enabled ? `background:${look.palette[0]}` : ''}" data-action="toggle-enabled"><span class="hac-switch-knob">${s.enabled ? '✓' : ''}</span></button>
      </div>

      <div class="hac-setting-row">
        <div>
          <div class="hac-setting-title">Card text density</div>
          <div class="hac-setting-sub">Minimal (icons + labels), Standard (+ summaries & meters), or Full (+ details)</div>
        </div>
        <div class="hac-seg">
          ${(['minimal', 'standard', 'full'] as const).map(t => `<button type="button" class="hac-chip ${s.text === t ? 'active' : ''}" data-action="set-text" data-val="${t}">${t}</button>`).join('')}
        </div>
      </div>

      <div class="hac-setting-row">
        <div>
          <div class="hac-setting-title">Prompt tone (${s.tone} / 5)</div>
          <div class="hac-setting-sub">1 = plain & direct · 3 = warm · 5 = full comedy (labels & meters stay plain)</div>
        </div>
        <div class="hac-seg">
          ${([1, 2, 3, 4, 5] as const).map(n => `<button type="button" class="hac-chip ${s.tone === n ? 'active' : ''}" data-action="set-tone" data-val="${n}">${n}</button>`).join('')}
        </div>
      </div>

      <div class="hac-setting-row">
        <div>
          <div class="hac-setting-title">Decision habits summary</div>
          <div class="hac-setting-sub">Highlight "Your usual" options after 8 decisions (${p.asked} recorded so far)</div>
        </div>
        <button type="button" class="hac-switch ${s.patterns ? 'on' : ''}" style="${s.patterns ? `background:${look.palette[0]}` : ''}" data-action="toggle-patterns"><span class="hac-switch-knob">${s.patterns ? '✓' : ''}</span></button>
      </div>
    </div>
  `
}

function render(): void {
  const root = document.getElementById('app')!
  if (!state) {
    root.innerHTML = `<div class="hac-empty">${loadingTitle ? `Preparing "${esc(loadingTitle)}"…` : 'Loading HumanAgentCollab…'}</div>`
    return
  }

  const look = activeLook()
  const parkedCount = state.entries.filter(e => e.status === 'parked').length
  const liveCount = state.entries.filter(e => e.status !== 'removed').length

  const tabs: { id: typeof activeTab; label: string }[] = [
    { id: 'decide', label: 'Decide' },
    { id: 'record', label: `Record (${liveCount})` },
    { id: 'looks', label: 'Looks' },
    { id: 'settings', label: 'Settings' },
  ]

  let body = ''
  if (activeTab === 'decide') body = renderDecideTab(look)
  else if (activeTab === 'record') body = renderRecordTab(look)
  else if (activeTab === 'looks') body = renderLooksTab(look)
  else body = renderSettingsTab(look)

  root.innerHTML = `
    <div class="hac-shell">
      <header class="hac-header">
        <div class="hac-brand">
          <span class="hac-brand-dot" style="background:${look.pick}"></span>
          <span class="hac-brand-name">HAC</span>
          ${parkedCount > 0 ? `<button type="button" class="hac-parked-pill" data-action="goto-parked">${parkedCount} parked</button>` : ''}
        </div>
        <nav class="hac-tabs">
          ${tabs.map(t => `<button type="button" class="hac-tab ${activeTab === t.id ? 'active' : ''}" data-action="set-tab" data-tab="${t.id}" style="${activeTab === t.id ? `color:${look.pick};border-bottom-color:${look.pick}` : ''}">${t.label}</button>`).join('')}
          <button type="button" class="hac-tab" data-action="refresh-state" title="Refresh from store">↻</button>
        </nav>
      </header>
      ${statusToast ? `<div class="hac-toast">${esc(statusToast)}</div>` : ''}
      <main class="hac-main">${body}</main>
    </div>
  `

  wireInteractiveInputs()
}

function showToast(msg: string): void {
  statusToast = msg
  render()
  setTimeout(() => {
    if (statusToast === msg) {
      statusToast = null
      render()
    }
  }, 2500)
}

function syncSubmitButton(): void {
  const btn = document.querySelector<HTMLButtonElement>('button[data-action="submit-all"]')
  if (btn && state?.request) {
    const allReady = state.request.decisions.every(isDecisionReady)
    btn.disabled = !allReady || submitting
    const hint = document.querySelector<HTMLElement>('.hac-submit-hint')
    if (hint) hint.textContent = allReady ? 'Ready to send your decision' : 'Complete each decision above'
  }
}

function wireInteractiveInputs(): void {
  // Smooth in-place Slider updates
  document.querySelectorAll<HTMLInputElement>('input[data-range-did]').forEach(el => {
    el.addEventListener('input', () => {
      const did = el.dataset.rangeDid!
      const d = findDecisionById(did)
      if (!d) return
      const val = Number(el.value)
      draftValues[did] = val
      setByUser(did)
      const min = d.min ?? 0
      const max = d.max ?? 100
      const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100))
      const fill = document.querySelector<HTMLElement>(`[data-slider-fill="${did}"]`)
      if (fill) fill.style.width = `${pct}%`
      const readout = document.querySelector<HTMLElement>(`[data-slider-readout="${did}"]`)
      if (readout) readout.textContent = `${val}${d.unit ? ` ${d.unit}` : ''}`
      syncSubmitButton()
    })
  })

  // Smooth in-place Allocation slider updates
  document.querySelectorAll<HTMLInputElement>('input[data-alloc-did]').forEach(el => {
    el.addEventListener('input', () => {
      const did = el.dataset.allocDid!
      const iid = el.dataset.allocIid!
      const d = findDecisionById(did)
      if (!d) return
      const total = d.total ?? 100
      const unit = d.unit ?? '%'
      const cur = { ...((draftValues[did] as Record<string, number>) ?? defaultAllocation(d)) }
      const val = Number(el.value)
      cur[iid] = val
      draftValues[did] = cur
      setByUser(did)

      const valEl = document.querySelector<HTMLElement>(`[data-alloc-val="${did}:${iid}"]`)
      if (valEl) valEl.textContent = `${val}${unit}`
      const fillEl = document.querySelector<HTMLElement>(`[data-alloc-fill="${did}:${iid}"]`)
      if (fillEl) fillEl.style.width = `${Math.max(0, Math.min(100, (val / total) * 100))}%`

      const sum = (d.items ?? []).reduce((a, i) => a + Number(cur[i.id] ?? 0), 0)
      const diff = Number((total - sum).toFixed(2))
      const balanced = Math.abs(diff) < 0.001
      const sumEl = document.querySelector<HTMLElement>(`[data-alloc-summary="${did}"]`)
      if (sumEl) {
        sumEl.className = `hac-alloc-summary ${balanced ? 'ok' : 'warn'}`
        const textSpan = sumEl.querySelector('span')
        if (textSpan) {
          textSpan.textContent = balanced
            ? `Balanced: ${sum}${unit} / ${total}${unit}`
            : diff > 0
              ? `${diff}${unit} remaining (${sum} / ${total}${unit})`
              : `${Math.abs(diff)}${unit} over budget (${sum} / ${total}${unit})`
        }
      }
      syncSubmitButton()
    })
    el.addEventListener('change', () => render())
  })

  // HTML5 drag-and-drop for Rank rows
  let dragSrc: { did: string; idx: number } | null = null
  document.querySelectorAll<HTMLElement>('[data-rank-did]').forEach(row => {
    if (row.classList.contains('readonly')) return
    row.addEventListener('dragstart', () => {
      dragSrc = { did: row.dataset.rankDid!, idx: Number(row.dataset.rankIdx) }
      row.classList.add('dragging')
    })
    row.addEventListener('dragend', () => {
      row.classList.remove('dragging')
      dragSrc = null
    })
    row.addEventListener('dragover', ev => {
      if (dragSrc && dragSrc.did === row.dataset.rankDid) ev.preventDefault()
    })
    row.addEventListener('drop', ev => {
      ev.preventDefault()
      if (!dragSrc || dragSrc.did !== row.dataset.rankDid) return
      const targetIdx = Number(row.dataset.rankIdx)
      if (dragSrc.idx === targetIdx) return
      const did = dragSrc.did
      const d = findDecisionById(did)
      if (!d) return
      const order = Array.isArray(draftValues[did])
        ? [...(draftValues[did] as string[])]
        : (d.items ?? []).map(i => i.id)
      const [moved] = order.splice(dragSrc.idx, 1)
      order.splice(targetIdx, 0, moved!)
      draftValues[did] = order
      setByUser(did)
      dragSrc = null
      render()
    })
  })

  document.querySelectorAll<HTMLInputElement>('input[data-typed-did]').forEach(el => {
    el.addEventListener('input', () => {
      const did = el.dataset.typedDid!
      typedTexts[did] = el.value
      draftBy[did] = el.value.trim() ? 'typed' : 'user'
      syncSubmitButton()
    })
  })

  document.querySelectorAll<HTMLInputElement>('input[data-note-did]').forEach(el => {
    el.addEventListener('input', () => {
      draftNotes[el.dataset.noteDid!] = el.value
    })
  })

  document.querySelectorAll<HTMLInputElement>('input[data-assumption-did]').forEach(el => {
    el.addEventListener('input', () => {
      draftAssumptions[el.dataset.assumptionDid!] = el.value
    })
  })

  const projSelect = document.getElementById('hac-project-select') as HTMLSelectElement | null
  if (projSelect) {
    projSelect.addEventListener('change', () => {
      recordProject = projSelect.value
      clearingProject = null
      exportPreviewMd = null
      render()
    })
  }

  const searchEl = document.getElementById('hac-search') as HTMLInputElement | null
  if (searchEl) {
    searchEl.addEventListener('input', () => {
      recordQuery = searchEl.value
      render()
      const ref = document.getElementById('hac-search') as HTMLInputElement | null
      if (ref) {
        ref.focus()
        ref.setSelectionRange(ref.value.length, ref.value.length)
      }
    })
  }

  const lookNameEl = document.getElementById('hac-look-name') as HTMLInputElement | null
  if (lookNameEl) {
    lookNameEl.addEventListener('input', () => {
      lookDraftName = lookNameEl.value
    })
  }

  // Smooth 60fps in-place Dial drag
  document.querySelectorAll<SVGSVGElement>('svg[data-dial-did]').forEach(svg => {
    if (svg.classList.contains('readonly')) return
    const did = svg.dataset.dialDid!
    const d = findDecisionById(did)
    if (!d) return
    const cx = 120
    const cy = 112
    const r = 82
    const arcColor = '#667199'
    const arcEl = svg.querySelector<SVGPathElement>('[data-dial-arc]')
    const knobEl = svg.querySelector<SVGCircleElement>('[data-dial-knob]')
    const textEl = svg.querySelector<SVGTextElement>('[data-dial-text]')

    const paintDial = (visualFrac: number, snappedVal: number) => {
      const clampedFrac = Math.max(0, Math.min(1, visualFrac))
      const ang = Math.PI * (1 - clampedFrac)
      const kx = cx + r * Math.cos(ang)
      const ky = cy - r * Math.sin(ang)
      if (arcEl) {
        arcEl.setAttribute(
          'd',
          clampedFrac > 0.001 ? `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${kx.toFixed(1)} ${ky.toFixed(1)}` : '',
        )
      }
      if (knobEl) {
        knobEl.setAttribute('cx', kx.toFixed(1))
        knobEl.setAttribute('cy', ky.toFixed(1))
        knobEl.setAttribute('fill', arcColor)
      }
      if (textEl) {
        textEl.textContent = `${snappedVal}${d.unit ?? ''}`
      }
    }

    const updateFromEvent = (ev: PointerEvent, snapVisual: boolean) => {
      const rect = svg.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const x = ((ev.clientX - rect.left) / rect.width) * 240
      const y = ((ev.clientY - rect.top) / rect.height) * 132
      const dx = x - cx
      const dy = cy - y
      let frac: number
      if (dy < 0) frac = dx < 0 ? 0 : 1
      else frac = Math.max(0, Math.min(1, 1 - Math.atan2(dy, dx) / Math.PI))
      const min = d.min ?? 0
      const max = d.max ?? 100
      const snappedVal = snap(d, min + frac * (max - min))
      const snappedFrac = (snappedVal - min) / (max - min)
      draftValues[did] = snappedVal
      setByUser(did)
      paintDial(snapVisual ? snappedFrac : frac, snappedVal)
      syncSubmitButton()
    }

    let dragging = false
    svg.addEventListener('pointerdown', ev => {
      ev.preventDefault()
      dragging = true
      try { svg.setPointerCapture(ev.pointerId) } catch { /* ignore */ }
      updateFromEvent(ev, false)
    })
    svg.addEventListener('pointermove', ev => {
      if (!dragging) return
      ev.preventDefault()
      updateFromEvent(ev, false)
    })
    const endDrag = (ev: PointerEvent) => {
      if (!dragging) return
      dragging = false
      try { svg.releasePointerCapture(ev.pointerId) } catch { /* ignore */ }
      updateFromEvent(ev, true)
    }
    svg.addEventListener('pointerup', endDrag)
    svg.addEventListener('pointercancel', endDrag)
  })

  // Smooth 60fps in-place Map 2x2 drag
  document.querySelectorAll<HTMLElement>('[data-map-did]').forEach(box => {
    if (box.classList.contains('readonly')) return
    const did = box.dataset.mapDid!
    const d = findDecisionById(did)
    if (!d) return
    const dotEl = box.querySelector<HTMLElement>('[data-map-dot]')
    const readoutEl = document.querySelector<HTMLElement>(`[data-map-readout="${did}"]`)

    const updateFromEvent = (ev: PointerEvent) => {
      const rect = box.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const fx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width))
      const fy = Math.max(0, Math.min(1, 1 - (ev.clientY - rect.top) / rect.height))
      const min = d.min ?? 0
      const max = d.max ?? 100
      const pt = { x: snap(d, min + fx * (max - min)), y: snap(d, min + fy * (max - min)) }
      draftValues[did] = pt
      setByUser(did)
      if (dotEl) {
        dotEl.style.display = 'block'
        dotEl.style.left = `${fx * 100}%`
        dotEl.style.top = `${(1 - fy) * 100}%`
      }
      if (readoutEl) {
        readoutEl.textContent = `${d.xLabel ?? 'X'} ${pt.x} · ${d.yLabel ?? 'Y'} ${pt.y}`
      }
      syncSubmitButton()
    }

    let dragging = false
    box.addEventListener('pointerdown', ev => {
      ev.preventDefault()
      dragging = true
      try { box.setPointerCapture(ev.pointerId) } catch { /* ignore */ }
      updateFromEvent(ev)
    })
    box.addEventListener('pointermove', ev => {
      if (!dragging) return
      ev.preventDefault()
      updateFromEvent(ev)
    })
    const endDrag = (ev: PointerEvent) => {
      if (!dragging) return
      dragging = false
      try { box.releasePointerCapture(ev.pointerId) } catch { /* ignore */ }
      updateFromEvent(ev)
    }
    box.addEventListener('pointerup', endDrag)
    box.addEventListener('pointercancel', endDrag)
  })
}

async function callServer(name: string, args: Record<string, unknown> = {}): Promise<AppState | null> {
  const res = await app.callServerTool({ name, arguments: args })
  if (res.isError) {
    showToast('Action failed')
    return null
  }
  const sc = res.structuredContent as (AppState & { summaryText?: string; createdIds?: { decisionId: string; entryId: string }[]; reworkMessage?: string }) | undefined
  if (sc) {
    // Keep inline chat widgets strictly pinned to their own conversation's decision request
    if (pinnedMode === 'decide' && pinnedRequest) {
      if (sc.request && sc.request.reqId === pinnedRequest.reqId) {
        pinnedRequest = sc.request
      }
      sc.request = pinnedRequest
      sc.mode = 'decide'
    }
    state = sc
    if (sc.createdIds) {
      submittedEntryIds = Object.fromEntries(sc.createdIds.map(c => [c.decisionId, c.entryId]))
    }
    return sc
  }
  return null
}

async function refreshState(): Promise<void> {
  if (submitting) return
  const prevReqId = state?.request?.reqId
  const prevAnswered = Boolean(state?.request?.answeredAt)
  const reqArgs =
    pinnedMode === 'decide' && pinnedRequest
      ? { reqId: pinnedRequest.reqId, mode: 'decide' }
      : { mode: 'panel' }
  const sc = await callServer('app_get_state', reqArgs)
  if (sc) {
    const newReqId = sc.request?.reqId
    const newAnswered = Boolean(sc.request?.answeredAt)
    if (newReqId !== prevReqId || newAnswered !== prevAnswered) {
      initDraftForRequest(sc.request)
    }
    render()
  }
}

async function copyText(str: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(str)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = str
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return ok
    } catch {
      return false
    }
  }
}

// Keyboard shortcuts: 1-6 to select card on single-card decision, Enter to submit
document.addEventListener('keydown', ev => {
  const tag = (ev.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
  if (activeTab !== 'decide' || !state?.request || submittedReqId === state.request.reqId) return
  if (state.request.decisions.length === 1) {
    const d = state.request.decisions[0]!
    if (shapeOf(d) === 'options' && d.options && /^[1-6]$/.test(ev.key)) {
      const opt = d.options[Number(ev.key) - 1]
      if (opt) {
        draftValues[d.id] = d.multi
          ? [...new Set([...(Array.isArray(draftValues[d.id]) ? (draftValues[d.id] as string[]) : []), opt.id])]
          : opt.id
        setByUser(d.id)
        render()
      }
    }
    if (ev.key === 'Enter' && state.request.decisions.every(isDecisionReady)) {
      const btn = document.querySelector<HTMLButtonElement>('button[data-action="submit-all"]')
      btn?.click()
    }
  }
})

document.addEventListener('click', async ev => {
  const target = (ev.target as HTMLElement).closest<HTMLElement>('[data-action]')
  if (!target || !state) return
  const action = target.dataset.action!

  if (action === 'refresh-state') {
    await refreshState()
    return
  }
  if (action === 'set-tab') {
    activeTab = target.dataset.tab as typeof activeTab
    clearingProject = null
    render()
    void refreshState()
    return
  }
  if (action === 'goto-parked') {
    activeTab = 'record'
    recordFilter = 'parked'
    render()
    return
  }
  if (action === 'toggle-detail') {
    ev.stopPropagation()
    const key = target.dataset.key!
    expandedCards[key] = !expandedCards[key]
    render()
    return
  }
  if (action === 'pick-card') {
    const did = target.dataset.did!
    const oid = target.dataset.oid!
    const d = findDecisionById(did)
    if (!d || isDidReadonly(did)) return
    if (d.multi) {
      const cur = Array.isArray(draftValues[did]) ? [...(draftValues[did] as string[])] : []
      const idx = cur.indexOf(oid)
      if (idx >= 0) cur.splice(idx, 1)
      else cur.push(oid)
      draftValues[did] = cur
    } else {
      draftValues[did] = oid
    }
    setByUser(did)
    showTypedBox[did] = false
    render()
    return
  }
  if (action === 'toggle-switch') {
    const did = target.dataset.did!
    const iid = target.dataset.iid!
    if (isDidReadonly(did)) return
    const cur = { ...((draftValues[did] as Record<string, boolean>) ?? {}) }
    cur[iid] = !cur[iid]
    draftValues[did] = cur
    setByUser(did)
    render()
    return
  }
  if (action === 'move-rank') {
    const did = target.dataset.did!
    const idx = Number(target.dataset.idx)
    const dir = Number(target.dataset.dir)
    const d = findDecisionById(did)
    if (!d || isDidReadonly(did)) return
    const order = Array.isArray(draftValues[did])
      ? [...(draftValues[did] as string[])]
      : (d.items ?? []).map(i => i.id)
    const nextIdx = idx + dir
    if (nextIdx < 0 || nextIdx >= order.length) return
    const [item] = order.splice(idx, 1)
    order.splice(nextIdx, 0, item!)
    draftValues[did] = order
    setByUser(did)
    render()
    return
  }
  if (action === 'rebalance-alloc') {
    const did = target.dataset.did!
    const d = findDecisionById(did)
    if (!d || isDidReadonly(did)) return
    const items = d.items ?? []
    const total = d.total ?? 100
    const step = d.step ?? 5
    const cur = { ...((draftValues[did] as Record<string, number>) ?? defaultAllocation(d)) }
    const sum = items.reduce((a, i) => a + Number(cur[i.id] ?? 0), 0)
    if (sum <= 0) {
      draftValues[did] = defaultAllocation(d)
    } else {
      const scaled: Record<string, number> = {}
      let acc = 0
      items.forEach((item, idx) => {
        if (idx === items.length - 1) {
          scaled[item.id] = Math.max(0, Number((total - acc).toFixed(2)))
        } else {
          const v = Math.max(0, Math.round(((cur[item.id] ?? 0) / sum) * total / step) * step)
          scaled[item.id] = Math.min(total - acc, v)
          acc += scaled[item.id]!
        }
      })
      draftValues[did] = scaled
    }
    setByUser(did)
    render()
    return
  }
  if (action === 'step-range') {
    const did = target.dataset.did!
    const delta = Number(target.dataset.delta)
    const d = findDecisionById(did)
    if (!d || isDidReadonly(did)) return
    const cur = typeof draftValues[did] === 'number' ? (draftValues[did] as number) : ((d.min ?? 0) + (d.max ?? 100)) / 2
    draftValues[did] = snap(d, cur + delta * (d.step ?? 1))
    setByUser(did)
    render()
    return
  }
  if (action === 'decide-for-me') {
    const did = target.dataset.did!
    const d = state.request?.decisions.find(x => x.id === did)
    if (!d || !d.recommendation) return
    draftValues[did] = d.recommendation.value
    draftBy[did] = 'agent'
    showTypedBox[did] = false
    render()
    return
  }
  if (action === 'park') {
    const did = target.dataset.did!
    const d = state.request?.decisions.find(x => x.id === did)
    if (!d) return
    draftValues[did] = (d.default ?? d.recommendation?.value ?? null) as Json
    draftBy[did] = 'parked'
    showTypedBox[did] = false
    render()
    return
  }
  if (action === 'dismiss') {
    const did = target.dataset.did!
    draftValues[did] = null
    draftBy[did] = 'dismissed'
    showTypedBox[did] = false
    render()
    return
  }
  if (action === 'toggle-note') {
    const did = target.dataset.did!
    showNoteBox[did] = !showNoteBox[did]
    render()
    return
  }
  if (action === 'toggle-typed') {
    const did = target.dataset.did!
    showTypedBox[did] = !showTypedBox[did]
    if (showTypedBox[did] && (typedTexts[did] ?? '').trim()) draftBy[did] = 'typed'
    else if (!showTypedBox[did] && draftBy[did] === 'typed') draftBy[did] = 'user'
    render()
    return
  }
  if (action === 'submit-all') {
    if (!state.request || submitting) return
    submitting = true
    render()
    const answers: Answer[] = state.request.decisions.map(d => {
      const by = draftBy[d.id] ?? 'user'
      const value = by === 'typed' ? (typedTexts[d.id] ?? '').trim() : (draftValues[d.id] ?? null)
      const note = (draftNotes[d.id] ?? '').trim()
      const assumption = (draftAssumptions[d.id] ?? '').trim()
      return {
        id: d.id,
        value,
        by,
        ...(by === 'user' && !moved.has(d.id) ? { asShown: true as const } : {}),
        ...(note ? { note } : {}),
        ...(assumption ? { assumption } : {}),
      }
    })
    const res = await callServer('app_submit_answers', { reqId: state.request.reqId, answers })
    submitting = false
    if (res) {
      submittedReqId = state.request.reqId
      render()
      const caps = app.getHostCapabilities()
      if (caps?.message && (res as AppState & { summaryText?: string }).summaryText) {
        try {
          await app.sendMessage({
            role: 'user',
            content: [{ type: 'text', text: (res as AppState & { summaryText: string }).summaryText }],
          })
        } catch {
          showToast('Saved locally')
        }
      }
    } else {
      render()
    }
    return
  }

  if (action === 'set-filter') {
    recordFilter = target.dataset.filter as typeof recordFilter
    exportPreviewMd = null
    render()
    return
  }
  if (action === 'export-md') {
    const md = buildMarkdownExport(getFilteredEntries())
    exportPreviewMd = md
    const copied = await copyText(md)
    render()
    showToast(copied ? 'Decision Log copied as Markdown' : 'Markdown ready below — select & copy')
    return
  }
  if (action === 'copy-export' && exportPreviewMd) {
    const copied = await copyText(exportPreviewMd)
    showToast(copied ? 'Copied to clipboard' : 'Select text in box to copy')
    return
  }
  if (action === 'close-export') {
    exportPreviewMd = null
    render()
    return
  }
  if (action === 'start-edit') {
    const eid = target.dataset.eid!
    const entry = state.entries.find(e => e.id === eid)
    if (!entry) return
    editingEntryId = eid
    draftValues[editDidFor(eid)] = entry.value === undefined ? undefined : JSON.parse(JSON.stringify(entry.value))
    render()
    return
  }
  if (action === 'cancel-edit') {
    if (editingEntryId) delete draftValues[editDidFor(editingEntryId)]
    editingEntryId = null
    render()
    return
  }
  if (action === 'save-edit') {
    const eid = target.dataset.eid!
    const newVal = draftValues[editDidFor(eid)]
    const res = await callServer('app_change_entry', { id: eid, value: newVal ?? null, by: 'user' })
    delete draftValues[editDidFor(eid)]
    editingEntryId = null
    render()
    const reworkMsg = (res as (AppState & { reworkMessage?: string }) | null)?.reworkMessage
    if (reworkMsg && app.getHostCapabilities()?.message) {
      try {
        await app.sendMessage({ role: 'user', content: [{ type: 'text', text: reworkMsg }] })
      } catch {
        // ignore if global view
      }
    }
    showToast('Decision updated')
    return
  }
  if (action === 'remove-entry' || action === 'restore-entry') {
    await callServer('app_remove_entry', { id: target.dataset.eid!, removed: action === 'remove-entry' })
    render()
    return
  }
  if (action === 'clear-record') {
    if (clearingProject !== recordProject) return
    clearingProject = null
    const res = await callServer('app_clear_record', { project: recordProject })
    if (!res) return
    exportPreviewMd = null
    render()
    showToast('Record cleared')
    return
  }
  if (action === 'ask-clear' || action === 'keep-record') {
    clearingProject = action === 'ask-clear' ? recordProject : null
    render()
    return
  }
  if (action === 'rate') {
    const eid = target.dataset.eid!
    const vote = target.dataset.vote as 'up' | 'down'
    if (vote === 'up') {
      dislikingEntryId = null
      await callServer('app_rate_entry', { id: eid, vote: 'up' })
      render()
    } else {
      dislikingEntryId = dislikingEntryId === eid ? null : eid
      selectedDislikeReasons = new Set()
      render()
    }
    return
  }
  if (action === 'toggle-reason') {
    const r = target.dataset.reason!
    if (selectedDislikeReasons.has(r)) selectedDislikeReasons.delete(r)
    else selectedDislikeReasons.add(r)
    render()
    return
  }
  if (action === 'submit-dislike') {
    const eid = target.dataset.eid!
    await callServer('app_rate_entry', { id: eid, vote: 'down', reasons: [...selectedDislikeReasons] })
    dislikingEntryId = null
    render()
    showToast('Feedback saved')
    return
  }

  if (action === 'select-look') {
    await callServer('app_update_settings', { look: target.dataset.look! })
    render()
    return
  }
  if (action === 'delete-look') {
    ev.stopPropagation()
    await callServer('app_delete_look', { name: target.dataset.look! })
    render()
    return
  }
  if (action === 'new-look') {
    creatingLook = true
    lookDraftName = ''
    const base = activeLook()
    lookDraft = { ...base, palette: [...base.palette] }
    activeLookSlot = 'card'
    render()
    return
  }
  if (action === 'cancel-custom-look') {
    creatingLook = false
    lookDraft = null
    render()
    return
  }
  if (action === 'select-slot') {
    activeLookSlot = target.dataset.slot!
    render()
    return
  }
  if (action === 'set-slot-color' && lookDraft) {
    const col = target.dataset.color!
    if (activeLookSlot === 'card') {
      if (col === 'accent') delete lookDraft.card
      else lookDraft.card = col
    } else if (activeLookSlot === 'ink' || activeLookSlot === 'border' || activeLookSlot === 'pick' || activeLookSlot === 'risk' || activeLookSlot === 'usual') {
      lookDraft[activeLookSlot] = col
    } else if (activeLookSlot.startsWith('c')) {
      const idx = Number(activeLookSlot.slice(1))
      lookDraft.palette[idx] = col
    }
    render()
    return
  }
  if (action === 'save-custom-look' && lookDraft) {
    if (!lookDraftName.trim()) {
      showToast('Enter a look name first')
      return
    }
    const res = await callServer('app_save_look', {
      name: lookDraftName.trim(),
      card: lookDraft.card ?? 'accent',
      text: lookDraft.ink,
      border: lookDraft.border,
      colors: lookDraft.palette,
      pick: lookDraft.pick,
      risk: lookDraft.risk,
      usual: lookDraft.usual,
      use: true,
    })
    if (res) {
      creatingLook = false
      lookDraft = null
      render()
      showToast('Look saved')
    }
    return
  }

  if (action === 'toggle-enabled') {
    await callServer('app_update_settings', { enabled: !state.settings.enabled })
    render()
    return
  }
  if (action === 'toggle-patterns') {
    await callServer('app_update_settings', { patterns: !state.settings.patterns })
    render()
    return
  }
  if (action === 'set-text') {
    await callServer('app_update_settings', { text: target.dataset.val })
    render()
    return
  }
  if (action === 'set-tone') {
    await callServer('app_update_settings', { tone: Number(target.dataset.val) })
    render()
    return
  }
})

app.ontoolinput = ({ arguments: args }) => {
  const a = args as { title?: string } | undefined
  if (a?.title) loadingTitle = a.title
  render()
}

app.ontoolresult = result => {
  const sc = result.structuredContent as AppState | undefined
  if (sc) {
    pinnedMode = sc.mode
    if (sc.mode === 'decide' && sc.request) {
      pinnedRequest = sc.request
    }
    state = sc
    activeTab = (sc.initialTab as typeof activeTab) || 'decide'
    initDraftForRequest(sc.request)
    render()
  }
}

app.onhostcontextchanged = ctx => {
  if (ctx.theme) applyDocumentTheme(ctx.theme)
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables)
}

async function boot() {
  await app.connect()
  const ctx = app.getHostContext()
  if (ctx?.theme) applyDocumentTheme(ctx.theme)
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables)
  window.addEventListener('focus', () => {
    void refreshState()
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void refreshState()
  })
  if (!state) {
    try {
      await callServer('app_get_state')
      if (state) {
        initDraftForRequest(state.request)
        render()
      }
    } catch {
      render()
    }
  }
}

void boot()
