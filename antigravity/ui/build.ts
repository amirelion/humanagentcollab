import * as fs from 'node:fs'
import * as path from 'node:path'

const root = path.resolve(import.meta.dir, '..')
const entry = path.join(root, 'ui/src/app.ts')
const outHtml = path.join(root, 'ui/app.html')

const built = await Bun.build({
  entrypoints: [entry],
  target: 'browser',
  minify: true,
  format: 'iife',
})

if (!built.success) {
  console.error('Build failed:', built.logs)
  process.exit(1)
}

const js = await built.outputs[0]!.text()

const css = `
:root {
  --hac-bg: var(--color-background-primary, #ffffff);
  --hac-surface: var(--color-background-secondary, #f7f7f4);
  --hac-btn-bg: var(--color-background-tertiary, #efeee9);
  --hac-fg: var(--color-text-primary, #1f1f1e);
  --hac-muted: var(--color-text-secondary, #6b6a65);
  --hac-border: var(--color-border-primary, #e2e1da);
  --hac-pip-empty: rgba(136, 135, 128, 0.28);
  --hac-map-tl: rgba(216, 90, 48, 0.28);
  --hac-map-tr: rgba(55, 138, 221, 0.28);
  --hac-map-bl: rgba(29, 158, 117, 0.28);
  --hac-map-br: rgba(127, 119, 221, 0.28);
  --hac-map-mid: rgba(136, 135, 128, 0.16);
  --hac-font: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: transparent;
  color: var(--hac-fg);
  font-family: var(--hac-font);
  font-size: 13.5px;
  line-height: 1.45;
}
.hac-shell {
  padding: 6px 2px 12px;
  max-width: 100%;
}
.hac-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--hac-border);
  padding-bottom: 6px;
  margin-bottom: 12px;
}
.hac-brand {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 700;
  font-size: 12px;
  letter-spacing: 0.04em;
}
.hac-brand-dot { width: 8px; height: 8px; border-radius: 99px; display: inline-block; }
.hac-parked-pill {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 99px;
  border: 1px solid #BA7517;
  color: #BA7517;
  background: transparent;
  cursor: pointer;
}
.hac-tabs { display: flex; gap: 4px; overflow-x: auto; }
.hac-tab {
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  color: var(--hac-muted);
  font-size: 12px;
  font-weight: 600;
  padding: 4px 8px;
  cursor: pointer;
  white-space: nowrap;
}
.hac-tab:hover { color: var(--hac-fg); }
.hac-toast {
  padding: 6px 10px;
  margin-bottom: 8px;
  border-radius: 8px;
  background: var(--hac-surface);
  border: 1px solid var(--hac-border);
  font-size: 12px;
}
.hac-req-head { margin-bottom: 12px; }
.hac-req-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 4px; }
.hac-req-title { margin: 0; font-size: 18px; font-weight: 750; letter-spacing: -0.01em; }
.hac-proj-tag {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 99px;
  background: var(--hac-btn-bg);
  color: var(--hac-muted);
  border: 1px solid var(--hac-border);
}
.hac-sel-check {
  margin-left: auto;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.22);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 800;
  flex-shrink: 0;
}

/* Stack-Rank control */
.hac-rank-list { display: flex; flex-direction: column; gap: 7px; }
.hac-rank-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 11px;
  border-radius: 11px;
  border: 1px solid var(--hac-border);
  background: var(--hac-surface);
  cursor: grab;
  transition: transform 0.1s ease, opacity 0.12s ease;
}
.hac-rank-row.readonly { cursor: default; }
.hac-rank-row.dragging { opacity: 0.45; }
.hac-rank-num {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  color: #fff;
  font-weight: 800;
  font-size: 12.5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.hac-rank-info { flex: 1; min-width: 0; }
.hac-rank-label { font-weight: 650; font-size: 13.5px; }
.hac-rank-detail { font-size: 12px; color: var(--hac-muted); }
.hac-rank-btns { display: flex; gap: 4px; flex-shrink: 0; }

/* Budget / Allocation Split control */
.hac-alloc-wrap { display: flex; flex-direction: column; gap: 10px; }
.hac-alloc-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 7px 11px;
  border-radius: 10px;
  font-size: 12.5px;
  font-weight: 650;
}
.hac-alloc-summary.ok { background: rgba(29, 158, 117, 0.14); color: #1D9E75; }
.hac-alloc-summary.warn { background: rgba(186, 117, 23, 0.16); color: #BA7517; }
.hac-alloc-list { display: flex; flex-direction: column; gap: 10px; }
.hac-alloc-row { display: flex; flex-direction: column; gap: 3px; }
.hac-alloc-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; }
.hac-alloc-dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; margin-right: 6px; }
.hac-alloc-label { font-weight: 650; }
.hac-alloc-detail { font-size: 12px; color: var(--hac-muted); }
.hac-alloc-val { font-weight: 700; font-variant-numeric: tabular-nums; }

/* Record top bar, select, export & history */
.hac-rec-top-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.hac-rec-right-tools { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.hac-select {
  padding: 5px 9px;
  border-radius: 9px;
  border: 1px solid var(--hac-border);
  background: var(--hac-bg);
  color: var(--hac-fg);
  font-size: 12px;
}
.hac-export-box {
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--hac-border);
  background: var(--hac-surface);
}
.hac-export-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; font-size: 12.5px; }
.hac-export-ta {
  width: 100%;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  padding: 8px;
  border-radius: 8px;
  border: 1px solid var(--hac-border);
  background: var(--hac-bg);
  color: var(--hac-fg);
  resize: vertical;
}
.hac-rec-history { font-size: 11.5px; color: var(--hac-muted); margin-top: 3px; font-style: italic; }

/* Looks live preview */
.hac-preview-wrap {
  padding: 12px;
  border-radius: 14px;
  border: 1px solid var(--hac-border);
  background: var(--hac-bg);
}
.hac-preview-label {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--hac-muted);
  margin-bottom: 8px;
}
.hac-req-ctx { margin: 0; font-size: 12.5px; color: var(--hac-muted); }
.hac-decisions-list { display: flex; flex-direction: column; gap: 16px; }
.hac-decision {
  padding: 16px;
  border: 1px solid var(--hac-border);
  border-radius: 16px;
  background: var(--hac-bg);
}
.hac-decision-head { margin-bottom: 14px; }
.hac-decision-prompt { font-weight: 700; font-size: 15px; margin-bottom: 3px; }
.hac-door-line { font-size: 12.5px; font-weight: 600; margin-bottom: 3px; }
.hac-door-line.twoway { color: #1D9E75; }
.hac-door-line.oneway { color: #C0392B; }
.hac-rec-line { font-size: 12.5px; color: var(--hac-fg); margin-bottom: 2px; }
.hac-guard-note { font-size: 12px; color: var(--hac-muted); margin-top: 6px; }
.hac-decision-detail { margin: 6px 0 0; font-size: 12px; color: var(--hac-muted); }

/* Signature HAC Option Cards: vibrant colored top banner + crisp summary & dot meters underneath */
.hac-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(215px, 1fr));
  gap: 14px;
}
.hac-opt-col {
  display: flex;
  flex-direction: column;
  gap: 7px;
  cursor: pointer;
}
.hac-opt-col.readonly { cursor: default; }
.hac-opt-banner {
  border-radius: 14px;
  padding: 13px 14px;
  border: 1.5px solid transparent;
  transition: transform 0.1s ease, box-shadow 0.12s ease;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.hac-opt-col:not(.readonly):hover .hac-opt-banner { transform: translateY(-1.5px); }
.hac-opt-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.hac-icon-box {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: #222220;
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.hac-opt-label {
  font-weight: 700;
  font-size: 14.5px;
  line-height: 1.25;
}
.hac-badges { display: flex; flex-wrap: wrap; gap: 5px; }
.hac-pill-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 9px;
  border-radius: 99px;
  letter-spacing: 0.01em;
}
.hac-opt-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0 2px;
}
.hac-opt-summary {
  font-size: 13px;
  color: var(--hac-fg);
  line-height: 1.35;
}
.hac-opt-detail {
  font-size: 12px;
  color: var(--hac-muted);
  line-height: 1.45;
  padding-top: 4px;
  border-top: 1px solid var(--hac-border);
}
.hac-more-btn {
  align-self: flex-start;
  background: transparent;
  border: none;
  padding: 0;
  color: var(--hac-muted);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: underline;
}
.hac-meters {
  display: flex;
  flex-wrap: wrap;
  gap: 5px 14px;
  margin-top: 1px;
}
.hac-meter {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--hac-muted);
}
.hac-pips { display: inline-flex; gap: 3px; }
.hac-dot-pip { width: 10px; height: 6px; border-radius: 99px; display: inline-block; }

/* Signature HAC Switches: toggle on left with white checkmark */
.hac-switches { display: flex; flex-direction: column; gap: 11px; }
.hac-switch-row {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  cursor: pointer;
}
.hac-switch {
  width: 40px;
  height: 22px;
  border-radius: 99px;
  border: none;
  background: var(--hac-pip-empty);
  position: relative;
  cursor: pointer;
  flex-shrink: 0;
  margin-top: 2px;
  transition: background 0.15s ease;
}
.hac-switch-knob {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  color: #1D9E75;
  font-size: 11px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  position: absolute;
  top: 2px;
  left: 2px;
  transition: transform 0.15s ease;
  box-shadow: 0 1px 2px rgba(0,0,0,0.2);
}
.hac-switch.on .hac-switch-knob { transform: translateX(18px); }
.hac-switch-label { font-weight: 650; font-size: 13.5px; }
.hac-switch-detail { font-size: 12px; color: var(--hac-muted); }
.hac-switch-rec { font-size: 12px; color: var(--hac-fg); margin-top: 1px; }

/* Signature HAC Slider */
.hac-range-wrap { display: flex; flex-direction: column; gap: 8px; padding: 6px 0; }
.hac-slider-track-wrap { position: relative; height: 18px; display: flex; align-items: center; }
.hac-slider-fill {
  position: absolute;
  left: 0;
  height: 6px;
  border-radius: 99px;
  pointer-events: none;
}
.hac-slider { width: 100%; cursor: pointer; position: relative; z-index: 2; accent-color: #667199; }
.hac-marker {
  position: absolute;
  top: 2px;
  width: 3px;
  height: 14px;
  border-radius: 2px;
  pointer-events: none;
  transform: translateX(-50%);
}
.hac-range-ends {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--hac-muted);
}
.hac-arrows { opacity: 0.7; }
.hac-range-stepper {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 2px;
}
.hac-range-readout { font-size: 14.5px; font-weight: 700; min-width: 60px; text-align: center; }
.hac-step-btns { display: flex; gap: 6px; }
.hac-mini-btn {
  width: 32px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid var(--hac-border);
  background: var(--hac-btn-bg);
  color: var(--hac-fg);
  font-weight: 700;
  font-size: 15px;
  cursor: pointer;
}

/* Signature HAC Dial */
.hac-dial-wrap { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.hac-dial-svg { cursor: pointer; touch-action: none; user-select: none; }

/* Signature HAC 5x5 Pastel Map 2x2 */
.hac-map-wrap { display: flex; flex-direction: column; gap: 6px; max-width: 260px; }
.hac-map-y-label, .hac-map-x-label { font-size: 12px; color: var(--hac-muted); }
.hac-map-readout { font-size: 13.5px; font-weight: 700; }
.hac-map-box {
  position: relative;
  width: 240px;
  height: 240px;
  cursor: crosshair;
  touch-action: none;
}
.hac-map-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  grid-template-rows: repeat(5, 1fr);
  gap: 5px;
  width: 100%;
  height: 100%;
}
.hac-map-cell { border-radius: 7px; }
.hac-map-dot {
  position: absolute;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 3px solid #fff;
  box-shadow: 0 2px 6px rgba(0,0,0,0.28);
  transform: translate(-50%, -50%);
  pointer-events: none;
}
.hac-map-pick {
  position: absolute;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 2px dashed;
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.hac-status-row { margin-top: 10px; }
.hac-status-pill {
  display: inline-block;
  font-size: 11.5px;
  font-weight: 600;
  padding: 2px 9px;
  border-radius: 99px;
}
.hac-status-pill.muted { background: var(--hac-btn-bg); color: var(--hac-fg); }

.hac-action-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.hac-pill-btn {
  padding: 7px 13px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: var(--hac-btn-bg);
  color: var(--hac-fg);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
}
.hac-pill-btn:hover { border-color: var(--hac-border); }
.hac-pill-btn.active { border-color: #534AB7; color: #534AB7; font-weight: 700; }
.hac-pill-btn.danger { color: #E24B4A; }
.hac-primary-btn {
  padding: 8px 18px;
  border-radius: 10px;
  border: none;
  color: #fff;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
}
.hac-primary-btn.small { padding: 5px 11px; font-size: 12px; }
.hac-primary-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.hac-input {
  width: 100%;
  margin-top: 8px;
  padding: 7px 10px;
  border-radius: 9px;
  border: 1px solid var(--hac-border);
  background: var(--hac-bg);
  color: var(--hac-fg);
  font-size: 12.5px;
}
.hac-submit-bar {
  margin-top: 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.hac-submit-hint { font-size: 12px; color: var(--hac-muted); }
.hac-confirmed-bar {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--hac-surface);
  border: 1px solid var(--hac-border);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
  font-weight: 600;
}
.hac-fb-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.hac-fb-label { font-size: 11.5px; font-weight: 400; color: var(--hac-muted); }
.hac-fb-btn {
  background: var(--hac-bg);
  border: 1px solid var(--hac-border);
  border-radius: 6px;
  padding: 2px 7px;
  cursor: pointer;
  font-size: 12.5px;
}
.hac-fb-btn.active { border-color: #534AB7; background: rgba(83,74,183,0.12); }
.hac-fb-reasons { display: flex; flex-wrap: wrap; gap: 4px; width: 100%; margin-top: 4px; }

.hac-chip {
  padding: 4px 10px;
  border-radius: 99px;
  border: 1px solid var(--hac-border);
  background: var(--hac-bg);
  color: var(--hac-fg);
  font-size: 11.5px;
  cursor: pointer;
}
.hac-chip.active { background: #534AB7; border-color: #534AB7; color: #fff; font-weight: 600; }

.hac-rec-toolbar { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; }
.hac-filter-row { display: flex; flex-wrap: wrap; gap: 4px; }
.hac-rec-list { display: flex; flex-direction: column; gap: 8px; }
.hac-rec-item {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--hac-border);
  background: var(--hac-surface);
}
.hac-rec-item.faded { opacity: 0.6; }
.hac-rec-top { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--hac-muted); }
.hac-rec-id { font-family: monospace; font-weight: 700; }
.hac-rec-title { font-weight: 600; color: var(--hac-fg); }
.hac-rec-status { margin-left: auto; text-transform: capitalize; }
.hac-rec-prompt { font-weight: 650; margin-top: 3px; }
.hac-rec-val { font-size: 12.5px; margin-top: 2px; }
.hac-rec-note { font-size: 11.5px; color: var(--hac-muted); margin-top: 2px; }
.hac-rec-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px; }
.hac-edit-panel {
  margin-top: 10px;
  padding: 14px;
  border-radius: 14px;
  border: 1px solid var(--hac-border);
  background: var(--hac-bg);
}
.hac-rec-footer { margin-top: 12px; text-align: right; }
.hac-clear-ask { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; font-size: 12.5px; }

.hac-look-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; }
.hac-look-card {
  position: relative;
  padding: 10px;
  border-radius: 12px;
  border: 1.5px solid var(--hac-border);
  background: var(--hac-surface);
  cursor: pointer;
}
.hac-look-dots { display: flex; gap: 4px; margin-bottom: 6px; }
.hac-dot { width: 12px; height: 12px; border-radius: 50%; display: inline-block; }
.hac-look-name { font-weight: 650; font-size: 12.5px; }
.hac-del-x {
  position: absolute;
  top: 4px;
  right: 6px;
  background: transparent;
  border: none;
  color: var(--hac-muted);
  cursor: pointer;
  font-size: 14px;
}
.hac-look-editor {
  padding: 12px;
  border-radius: 12px;
  border: 1px solid var(--hac-border);
  background: var(--hac-surface);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.hac-slot-row { display: flex; flex-wrap: wrap; gap: 4px; }
.hac-swatches { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.hac-swatch { width: 22px; height: 22px; border-radius: 6px; border: 1px solid rgba(128,128,128,0.4); cursor: pointer; }

.hac-settings-list { display: flex; flex-direction: column; gap: 8px; }
.hac-setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 12px;
  border-radius: 12px;
  border: 1px solid var(--hac-border);
  background: var(--hac-surface);
}
.hac-setting-title { font-weight: 650; font-size: 13px; }
.hac-setting-sub { font-size: 12px; color: var(--hac-muted); }
.hac-seg { display: flex; gap: 4px; }
.hac-muted { color: var(--hac-muted); }
.hac-empty {
  padding: 20px;
  text-align: center;
  color: var(--hac-muted);
  border: 1px dashed var(--hac-border);
  border-radius: 12px;
  font-size: 12.5px;
}
`

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>HumanAgentCollab</title>
  <style>${css}</style>
</head>
<body>
  <div id="app"></div>
  <script>${js.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>
`

fs.writeFileSync(outHtml, html, 'utf8')
console.log(`Built ${outHtml} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`)
