# HumanAgentCollab (HAC) for Google Antigravity

A standalone **MCP App** ([SEP-1865](https://github.com/modelcontextprotocol/ext-apps)) port of HumanAgentCollab for **Google Antigravity** (and compatible MCP Apps hosts).

This folder installs on its own, separately from the Claude Code mod at the root of the repository. The code that reads a question, puts an answer in words and counts habits is the mod's own (`hooks/model.ts`), and is built into the files here.

## What is included

- **7 visual decision controls:**
  - **Cards** (single or multi-select, Lucide icons, effort/cost/risk 1–5 dot meters, agent pick + confidence, risky & usual badges, expandable details, keyboard `1–6` / `Enter` shortcuts)
  - **Switches** (yes/no toggles with agent suggestions)
  - **Slider** (smooth range with `−`/`+` buttons, pick & usual markers)
  - **Dial** (draggable semicircular gauge with step ticks)
  - **2×2 Map** (draggable 5×5 pastel quadrant trade-off grid)
  - **Stack-Rank (`rank`)** (drag-and-drop or up/down priority ordering)
  - **Budget / Allocation Split (`allocate`)** (bucket sliders with live remaining/rebalance bar)
- **One-way door guard & pre-mortem:** Hard-to-undo decisions (or risky picks) start unselected, hide *Decide for me* and *Park for later*, and offer an optional assumption/revisit trigger field.
- **Multi-conversation isolation:** Each inline decision stays pinned to its own conversation and request ID so concurrent threads never bleed into each other.
- **Full 4-tab panel (inline, side pane `+` → HAC, and left sidebar):**
  - **Decide** — answer active decisions with a click
  - **Record** — per-project filter, status filters, search, full-visual **Change** reopening (with history), 👍/👎 feedback, and one-click **Export Markdown** Decision Log
  - **Looks** — Colorful (default), Light, Dark, plus custom look editor with a **live preview card** and 18 swatches
  - **Settings** — On/Off, card text density (`minimal` / `standard` / `full`), prompt tone (`1–5`), and habits toggle

## Install in Antigravity

Requires **Node.js 18+** (`node` on your `PATH`). No build step or `npm install` is needed because `server/bundle.mjs` and `ui/app.html` are pre-bundled.

```bash
git clone https://github.com/amirelion/humanagentcollab.git
cp -R humanagentcollab/antigravity ~/.gemini/config/plugins/hac
```

Antigravity automatically discovers `~/.gemini/config/plugins/hac`. On the first decision, approve the `hac_hac/decide` MCP tool with **Yes, and always allow**.

Then try it:

> Ask me three questions about planning a team offsite, using visual controls.

## Your data

Everything is in `${PLUGIN_DATA}/hac-store.json`. The record holds 300 decisions; past that the oldest go first, but parked ones and each project's newest 20 stay. If the file can't be read, HAC starts a new one and keeps the old one next to it as `hac-store.damaged-….json`, so you can repair it. **Clear all records** deletes those copies too; clearing one project does not.

## Rebuild from source (for contributors)

Work in a clone of the whole repository, as the source here uses `hooks/model.ts`. After a change to either, rebuild and commit `server/bundle.mjs` and `ui/app.html`: a check on each pull request fails when they don't match their source. Requires [Bun](https://bun.sh) 1.3.11, as another version can build different files:

```bash
cd antigravity
bun install
bun run build
```

Then run the tests, which use the built server (Node.js 22.18+). They share their cases with the mod's tests, in `tests/cases.ts`:

```bash
npm test
```

## Difference from the Claude Code mod

In Claude Code, a native mod can block a tool call mid-turn while waiting for a click. In Antigravity, calling `decide` renders the interactive MCP App inline and finishes the turn; when you click **Choose**, HAC persists your answer locally (in `${PLUGIN_DATA}/hac-store.json`) and sends your structured decision back into the chat via `app.sendMessage()` to resume the agent.
