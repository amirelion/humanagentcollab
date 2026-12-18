# Changelog

## 0.2.0 - 2026-12-18

The first version under the name HumanAgentCollab.

- Five visual controls: cards, switches, slider, dial and map.
- Decisions that are hard to undo have nothing selected in advance.
- A record of decisions for each project, where you can reopen and change them.
- Light, Dark and Colorful looks, and looks of your own.
- Cards show summaries and the effort, cost and risk meters from the start.
- MIT license.
- A question whose recommended or default answer is a risky option has no "Decide for me" or "Park for later" for it.
- In a run where nobody can see questions (`claude -p`, scripts), HAC steps aside and Claude states its options in plain text.
- "Clear this project's record" on the Record tab, and a size limit that trims the oldest decisions when all records pass about 3 MB.
- The `decisions` tool reports only this project's feedback.
- Status text uses the theme's colors, and faded options stay readable.
