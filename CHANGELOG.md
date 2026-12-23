# Changelog

## 0.3.4 - 2026-12-23

- Renaming or moving a project folder no longer leaves its decisions out of reach. The Record tab now lists **Other folders' records**: move one into the current project, or clear it, also when its folder is gone ([#15](https://github.com/amirelion/humanagentcollab/issues/15)).
- Each record now keeps its folder's full path, so two folders with the same name can be told apart.

## 0.3.3 - 2026-12-23

- Changed: Claude's confidence in its pick is now low, medium or high, shown above the options. It used to be a percentage, which read like a measurement ([#14](https://github.com/amirelion/humanagentcollab/issues/14)).
- Fixed: when Claude gave no confidence, HAC showed 50%. It now shows none.
- Both also in HAC for Google Antigravity, now 1.1.3. Decisions already on record keep their number, read as below 50 low, below 80 medium, else high.

## 0.3.2 - 2026-12-23

- HAC for Google Antigravity is 1.1.2. It now reads questions with the same code as the Claude Code mod ([#16](https://github.com/amirelion/humanagentcollab/issues/16)). Fixed there:
  - a split whose parts miss the total could be recorded with **Decide for me**, and a ranking that named something else was shown as the agent's pick;
  - a small or uneven total, such as 30 hours between 4 things, could not be split evenly;
  - an answer whose replacement was removed still read as replaced.
- The Claude Code mod works as in 0.3.1.

## 0.3.1 - 2026-12-23

- Fixed: with several decisions in one question, **Something else** wrote the same text to all of them and replaced the picks already made. It now answers one decision, as does **Add a note**, and Decide, Park and Dismiss leave what you answered alone ([#9](https://github.com/amirelion/humanagentcollab/issues/9)).
- The record now tells a value you set from one you accepted as shown, by pressing Choose without touching the control. Accepted values no longer count toward where you usually set a slider ([#10](https://github.com/amirelion/humanagentcollab/issues/10)).
- Changed: Claude must say for every decision whether it is hard to undo. HAC used to take a missing label for "easy to change later", which quietly dropped the guard; now the call is refused and Claude adds it. Questions from Claude's built-in box, which has no such label, say so ([#8](https://github.com/amirelion/humanagentcollab/issues/8)).
- Fixed: some recorded text (titles, questions, notes, typed answers, the names of switches and ranked items) reached Claude without quotes. All of it is now quoted, on one line ([#11](https://github.com/amirelion/humanagentcollab/issues/11)).
- HAC for Google Antigravity is 1.1.1, with the same changes. It already kept typed answers and notes in a group apart.

## 0.3.0 - 2026-12-19

- HAC for Google Antigravity: a separate plugin, in [antigravity/](antigravity/README.md), with the same controls, record and looks.
- Two more visual controls: rank, to put things in order, and allocate, to split a budget or 100%.
- Export the decision record as a Markdown log: `/hac export`, a button on the Record tab, or ask Claude.
- A question that is hard to undo, or whose pick is risky, has an optional field for the assumption you are betting on. It is kept on the record.
- Fixed: quick presses on a slider, a dial, switches or several cards could count as one.
- Fixed: switches, or a choice of several cards, that were dismissed or answered in words could not be given an answer from the Record tab.
- Fixed: an answer whose replacement was removed still read as replaced to Claude, and reopening it again left two answers standing.
- Fixed: the Record tab showed dates in UTC, not in your own time zone.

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
