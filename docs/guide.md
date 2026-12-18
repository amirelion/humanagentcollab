# Guide to HumanAgentCollab (HAC)

The details behind the [README](../README.md).

## Everyday use

- Claude calls the `decide` tool whenever it would otherwise list options in text. Its built-in question box is drawn as cards too.
- `/hac` opens the panel (Decide, Record, Looks, Settings). `/hac on` and `/hac off` switch the mod. `/hac text minimal|standard|full` sets how much each card says, and `/hac tone 1-5` sets how playful Claude's wording is.
- Under every question: Choose, Decide for me, Park for later, Add a note, Something else, Dismiss. A question that is hard to undo (a one-way door) starts with nothing chosen and has no Decide for me or Park: the pick is yours. The same goes for a question whose recommended or default answer is an option marked risky: Claude can't choose it for you, or go on with it while the question is parked.
- When Claude's own question box answers itself because you were away, the answer is kept as parked, so it reads as provisional.

## Controls

- **cards**: options to pick from (one or several).
- **switches**: a list of yes/no calls.
- **slider**: how much, on a scale. On the desktop app drag or click along the line, or use − and ＋; elsewhere press a stop.
- **dial**: one level on a gauge. On the desktop app turn it: drag the knob, click along the arc, or take the colored face and turn it; − and ＋ work too. Elsewhere press a stop.
- **map2x2**: a point between two trade-offs. On the desktop app drag the point, or press anywhere on the map; elsewhere press a cell.

## Looks

The **Looks** tab (`/hac looks`) has the looks: Light, Dark and Colorful (the default), then any look of your own. A look sets the colors of the cards and badges; the page behind them follows the app. The one you pick stays for every session.

To make your own: tell Claude the look you want and it saves one for you, or press **＋ New look from this one**. With a look of your own selected you can set each part (card, text, outline, the three badges, the option colors) by swatch or by typing `#RRGGBB`, rename it, or delete it. Changes are saved as you make them.

## The record

`/hac record` lists what was decided in this project. **Change** reopens a decision with its options; saving tells Claude to rework what depended on it. Parked decisions show as a button above the prompt.

An answer Claude later reopened is greyed and says which one replaced it. **Remove** takes a test or outdated answer off the record, after asking: Claude stops seeing it, and the answer stops counting toward your habits. Removed answers wait under the Removed filter, where **Bring back** restores them.

A record belongs to a project folder, and the Record tab says which. In a git repository, its worktrees and subfolders share the repository's record. Sessions started without a folder share one record. Settings, looks and records are shared by every session: a change made in one is kept when another saves.

**Clear this project's record**, at the bottom of the Record tab, deletes every decision on record for this project, with its likes and dislikes, after asking. It cannot be undone.

All records together are kept under about 3 MB, as Claude Code gives a mod 4 MB of storage in all. Past that, the oldest decisions are trimmed: removed ones first, then replaced ones, then the rest. Parked decisions and each project's newest 20 are kept.

## Feedback

Under an answered question, and on every entry of the Record tab, 👍 and 👎 say how well HAC asked. A 👎 offers reasons to tick (too much text, too little, wrong control, unclear options, tone off). `/hac feedback` shows the counts and the last dislikes, across your projects. Claude is told the tallies and adjusts how it asks; when it reads the detail, it sees only this project's.

## On the phone, and when the panel is away

The phone app and the web show nothing a mod draws when they view a session that runs on your computer: only Claude's standard question reaches them. So HAC steps aside there. After a message sent from the phone, the mod hands Claude a ready-made standard question (each option with a line of description, the risky one and Claude's pick marked), Claude asks it, and the answer is saved to the record under the original decision. Back at the computer, the first message typed there brings the panel back.

- `/hac phone on` always uses the standard box; `/hac phone off` never does; `/hac phone auto` (the default) follows where the last message came from.
- When the app's screen is away for a moment, the mod waits seven seconds and then asks in the standard box: cards as their labels, switches as a tick list, a slider or dial as a few stops (or type a number), the 2x2 map as its four corners. A decision that is hard to undo goes to Claude's own question instead, which shows a line of description under each option.
- The desktop app shows a session's panels only while that conversation is open and in front; a question already on screen keeps waiting when you look away.
- Dismissing a question is final: it is recorded as dismissed and not put to you again in another box.

## When nobody is watching

In a run where nobody can see a question, such as `claude -p` or a script, HAC steps aside on its first question: Claude is told to state its options in plain text and stop, and HAC's tools are hidden for the rest of that run. If an app connects to the session later, HAC comes back.
