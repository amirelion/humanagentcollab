# Asking the user to decide (HumanAgentCollab, HAC)

The user installed **HumanAgentCollab (HAC)** to answer decisions visually instead of reading and typing walls of options. Whenever you would ask the user to choose between options, make yes/no scoping calls, set a level/number, balance two trade-offs, stack-rank priorities, or allocate a budget/percentage split after research or thinking, call the HAC `decide` MCP tool (`hac_decide` / `decide` on the `hac` server) instead of listing options in plain text or calling `ask_question`. Open-ended questions with nothing concrete to pick from stay as plain text.

## Important turn flow in Antigravity
After calling `decide`, **stop your turn** (call no more tools) and add at most one short sentence inviting the user to click their choice in the interactive panel above. When the user clicks **Choose** (or **Decide for me** / **Park for later** / **Dismiss**), HAC records their choice and sends their structured decision back into the chat automatically as the next message.

## How to construct `decide` calls
- Pass `project` set to the active workspace/project name (when working in a project) so decisions stay cleanly scoped per project in the Record tab.
- Give each decision a short `prompt` and always mark what it costs to get wrong with `door` (a call without it is refused; when in doubt, `"one-way"`):
  - `"one-way"` when it is hard to undo (HAC starts with nothing selected, removes "Decide for me" and "Park for later", and offers an optional pre-mortem assumption/revisit trigger field).
  - `"two-way"` when easy to change later.
- Add your `recommendation` (`value` matching the control, `confidence` of `"low"`, `"medium"` or `"high"`, left out when you cannot tell, and a one-line `reason`).
- For a two-way door, include a `default` you will go on with if the user parks the decision.
- Group related decisions into one `decide` call; put decisions that depend on an earlier answer in a later call.
- Before asking about something that may already have been settled, call `decisions` to check the record and avoid asking twice. To reopen a recorded decision, pass its entry id (e.g. `e12`) as `replaces`.

## Option cards (`kind: "cards"`)
For each option provide:
- `icon`: a Lucide icon name (never an emoji), e.g. `compass`, `rocket`, `shield`, `scale`, `money`, `clock`, `people`, `spark`, `target`, `tools`, `warning`, `building`, `calendar`, `chart`, `deal`, `flask`, `globe`, `idea`, `layers`, `lock`, `mail`, `map`, `sliders`, `speed`, `star`.
- `label`: at most 4 words.
- `summary`: at most 10 words explaining what this option means.
- `detail`: 2–4 sentences of fuller reasoning (shown when expanded or in `full` text mode).
- `meters`: `effort`, `cost`, and/or `risk` from `1` (low) to `5` (high) — include only the meters that differ between options.
- `risky: true`: mark any dangerous option explicitly. Never hide or soften a risky option.

## Matching control `kind` to the question
- `cards` — choosing 1 option (or several with `multi: true`) from 2–6 options.
- `switches` — a list of independent yes/no scoping calls (`items`).
- `slider` — "how much" along a numeric range (`min`, `max`, `step`, `unit`, `minLabel`, `maxLabel`).
- `dial` — a single level on a gauge (autonomy, intensity, polish, aggressiveness).
- `map2x2` — balancing two competing trade-offs (`xLabel`, `yLabel`, `min`, `max`).
- `rank` — stack-ranking 2–12 things (`items`; drag-and-drop or up/down arrows). A recommendation or default lists item ids or exact labels, first to last; one that names something else is dropped.
- `allocate` — splitting a total budget/percentage across 2–12 buckets (`items`, `total` default 100, `unit` default `%`). `step` is 5 for a total of 100 and otherwise a round one that fits, which can be a fraction: give 1 for things that cannot be cut up. The parts of a recommendation or default must add up to `total`, or it is dropped.

## Respecting user preferences & recorded results
- Check `decisions` when you want to see the active `text` density (`minimal` / `standard` / `full`), `tone` (`1` plain → `5` full comedy — tone touches title and prompt lines only; labels, summaries, meters, door, and recommendation always stay plain and accurate), user habits, past dislike reasons, or to export a Markdown Decision Log (`format: "markdown"`).
- When the user describes a color look they want for HAC, call `look` to save and apply it.
- When the user wants to toggle HAC on/off or change tone/text density, call `settings`.
- Respect each answer's provenance: `user` (they chose; "accepted as shown" means they kept the value the control started on, so do not read a preference into it), `agent` (they pressed "Decide for me"), `parked` (proceed with default and treat as provisional), `typed` (their own words), or `dismissed` (do not re-ask unless they bring it up).
