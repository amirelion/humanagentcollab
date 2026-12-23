---
name: hac
description: "Manage HumanAgentCollab (HAC) visual decision controls: open the HAC panel, inspect or export the per-project decision record and habits, customize looks, change card text density or tone (1-5), or turn HAC on/off."
---

# HumanAgentCollab (HAC) Controls

Use the `hac` MCP server tools to manage the user's visual decision workspace:

- **Open panel / tabs:** Call `open_hac` (optionally with `tab`: `"decide"`, `"record"`, `"looks"`, or `"settings"`). The user can also open HAC anytime from the side pane **`+` menu → HAC** or the left sidebar.
- **Ask visual decisions:** Call `decide` with `cards`, `switches`, `slider`, `dial`, `map2x2`, `rank`, or `allocate` controls, each with a `door` (`"one-way"` when hard to undo, `"two-way"` when easy to change), passing `project` when in a named workspace, and stop your turn so the user can click their choice.
- **Check or export decision record:** Call `decisions` (with optional `project`, `query`, `status`, `limit`, `feedback: true`, or `format: "markdown"` for an executive Markdown Decision Log).
- **Create or switch custom looks:** Call `look` with `name`, optional `base` (`light` | `dark` | `colorful`), and `#RRGGBB` colors (or `card: "accent"` for colorful cards).
- **Change settings:** Call `settings` to toggle `enabled` (on/off), set `text` (`minimal` | `standard` | `full`), set `tone` (`1`–`5`), switch `look`, or toggle `patterns`.
