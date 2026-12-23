# Guide to HumanAgentCollab (HAC)

The details behind the [README](../README.md).

## Everyday use

- Claude calls the `decide` tool whenever it would otherwise list options in text. For each decision it has to say whether it is hard to undo; a call that leaves that out is sent back. Its built-in question box is drawn as cards too. That box has no such label, so HAC says that Claude did not say.
- `/hac` opens the panel (Decide, Record, Looks, Settings). `/hac on` and `/hac off` switch the mod. `/hac text minimal|standard|full` sets how much each card says, and `/hac tone 1-5` sets how playful Claude's wording is.
- Under every question: Choose, Decide for me, Park for later, Add a note, Something else, Dismiss. A question that is hard to undo (a one-way door) starts with nothing chosen (a ranking starts in the order it was listed) and has no Decide for me or Park: the pick is yours. The same goes for a question whose recommended or default answer is an option marked risky: Claude can't choose it for you, or go on with it while the question is parked.
- When Claude asks several decisions together, **Something else** and **Add a note** sit under each one and belong to it alone. A typed answer waits with your other picks until **Confirm choices**; picking an option afterwards replaces it. Decide, Park and Dismiss cover only what you have not answered yet, and then read "the rest".
- Those same questions (hard to undo, or with a risky pick or default) also ask **What assumption are we betting on? (optional)**. What you write goes to Claude with your answer and is kept on the record, so you can look at the choice again if it turns out wrong.
- A slider, dial, map, ranking, split or set of switches can start on a value. If you press Choose without setting anything, the record says you **accepted it as shown**, not that you chose it. Claude is told the same, and it does not count toward your habits.
- Claude's confidence in its pick (low, medium or high) and the effort, cost and risk meters are its own estimates. Nothing checks them against how a decision turns out. Where Claude gives no confidence, none is shown.
- When Claude's own question box answers itself because you were away, the answer is kept as parked, so it reads as provisional.

## Controls

- **cards**: options to pick from (one or several).
- **switches**: a list of yes/no calls.
- **slider**: how much, on a scale. On the desktop app drag or click along the line, or use − and ＋; elsewhere press a stop.
- **dial**: one level on a gauge. On the desktop app turn it: drag the knob, click along the arc, or take the colored face and turn it; − and ＋ work too. Elsewhere press a stop.
- **map2x2**: a point between two trade-offs. On the desktop app drag the point, or press anywhere on the map; elsewhere press a cell.
- **rank**: a list to put in order of priority. Press ↑ and ↓ beside an item to move it; it works the same on the desktop app and in the terminal. A ranking that is hard to undo starts in the order the items were listed, and says so. Choose accepts that order as it stands, so check it first.
- **allocate**: a budget, or 100%, to split between things. Press − and ＋ beside each one, or on the desktop app drag its line. A line below says how much is remaining or over, and **Rebalance** scales the parts to the total, keeping their proportions. The last press takes or gives only what is missing. Choose works once the parts add up to the total exactly. A split that is hard to undo starts at zero.

## Settings

`/hac settings` opens the Settings tab of the panel. A setting is saved as soon as you press it, and it holds for every session and project on your computer. Settings change how HAC asks you, never what Claude is allowed to do: they give Claude no extra permissions. No setting makes HAC choose in advance when Claude marks a decision as hard to undo.

| Setting | Choices (default first) | What it changes |
|---|---|---|
| HAC | On, Off | Off puts Claude back to plain questions: HAC's tools are hidden and Claude's own question box shows as usual. Nothing new is recorded, and the record you have is kept. Same as `/hac off` and `/hac on`. |
| Take over Claude's built-in questions | On, Off | On: when Claude uses its own question box for a choice between options, HAC draws it as cards. Off: you see Claude Code's own box. HAC records the answer to such a question either way. |
| Where questions appear | Side panel, In the chat, Both | Where a question is drawn: in the HAC panel beside the chat, under Claude's message in the conversation, or in both places. |
| Text | Standard, Minimal, Full | How much each option says before you open it. Minimal: the icon, the label and the badges, with a More button for the rest. Standard: also a one-line summary and the effort, cost and risk meters. Full: also Claude's full reasoning for each option. Same as `/hac text minimal`, `standard` or `full`. |
| Tone | 3, from 1 to 5 | How Claude words the title and the question. 1, To the point: no jokes. 2, Dry: at most a wry word. 3, Light: friendly, with a little warmth. 4, Playful: a light touch of humor. 5, Full comedy: a joke in the title or the question is welcome. Same as `/hac tone 1` to `5`. |
| Learn my patterns | On, Off | On: HAC counts how you decide, such as how often you follow Claude's pick or take the lowest-risk option, and where you usually set a slider. After 8 decisions, a card can mark "your usual way" when it differs from Claude's pick, and Claude gets a short summary of these habits. It is told to use the summary to order the options and set defaults, never to skip asking. Off: nothing is counted, nothing is marked and no summary is sent. |

Tone is only for the wording of the title and the question. At every level, even 5, Claude is told to keep the option names, summaries, meters, its pick and the one-way warning plain and accurate, and never to leave out or soften a risky option.

Two more settings live elsewhere: the colors are on the Looks tab (see [Looks](#looks)), and `/hac phone auto`, `on` or `off` decides when questions go to Claude's standard box instead (see [On the phone](#on-the-phone-and-when-the-panel-is-away)).

## Looks

The **Looks** tab (`/hac looks`) has the looks: Light, Dark and Colorful (the default), then any look of your own. A look sets the colors of the cards and badges; the page behind them follows the app. The one you pick stays for every session.

To make your own: tell Claude the look you want and it saves one for you, or press **＋ New look from this one**. With a look of your own selected you can set each part (card, text, outline, the three badges, the option colors) by swatch or by typing `#RRGGBB`, rename it, or delete it. Changes are saved as you make them.

## The record

`/hac record` lists what was decided in this project. **Change** reopens a decision with its options; saving tells Claude to rework what depended on it. Parked decisions show as a button above the prompt.

An answer Claude later reopened is greyed and says which one replaced it. **Remove** takes a test or outdated answer off the record, after asking: Claude stops seeing it, and the answer stops counting toward your habits. Removed answers wait under the Removed filter, where **Bring back** restores them.

**Export Markdown** copies the decisions the current filter shows as a Markdown log: a table (ID, date, decision, choice, by, door, status), then the notes, the assumptions and the earlier answers. Where nothing can be copied, the log is shown to select by hand. `/hac export` does the same for the whole project, and prints the log when it can't copy it or when you write from the phone. You can also ask Claude for it: "give me my HAC decisions as Markdown". A long record may not fit in what Claude can read at once; the log then says how many it holds, and `/hac export` gives all of them. Removed answers are never in the log.

A record belongs to a project folder, and the Record tab says which. In a git repository, its worktrees and subfolders share the repository's record. Sessions started without a folder share one record. Settings, looks and records are shared by every session: a change made in one is kept when another saves.

**Clear this project's record**, at the bottom of the Record tab, deletes every decision on record for this project, with its likes and dislikes, after asking. It cannot be undone.

**Other folders' records**, below it, lists the records kept for every other folder, with how many decisions each holds and when the latest was made. A folder that is renamed, moved or deleted leaves its record there: HAC finds a record by the folder's full path, so the renamed folder starts empty.

- **Move here** brings a record into the current project with its likes and dislikes, after asking. If the project has decisions already, the two are put together by date and the ones brought in get new ids. The old record is then gone.
- **Clear** deletes it, after asking, as **Clear this project's record** does for this one.

When a project has no record and another folder with the same name has one, the Record tab offers to bring it over. HAC never moves a record by itself, as two projects can share a name. A record from HAC 0.3.3 or before shows only the folder's name until that folder is used again; later ones show the full path.

All records together are kept under about 3 MB, as Claude Code gives a mod 4 MB of storage in all. Past that, the oldest decisions are trimmed: removed ones first, then replaced ones, then the rest. Parked decisions and each project's newest 20 are kept.

## Feedback

Under an answered question, and on every entry of the Record tab, 👍 and 👎 say how well HAC asked. A 👎 offers reasons to tick (too much text, too little, wrong control, unclear options, tone off). `/hac feedback` shows the counts and the last dislikes, across your projects. Claude is told the tallies and adjusts how it asks; when it reads the detail, it sees only this project's.

## On the phone, and when the panel is away

The phone app and the web show nothing a mod draws when they view a session that runs on your computer: only Claude's standard question reaches them. So HAC steps aside there. After a message sent from the phone, the mod hands Claude a ready-made standard question (each option with a line of description, the risky one and Claude's pick marked), Claude asks it, and the answer is saved to the record under the original decision. Back at the computer, the first message typed there brings the panel back.

- `/hac phone on` always uses the standard box; `/hac phone off` never does; `/hac phone auto` (the default) follows where the last message came from.
- When the app's screen is away for a moment, the mod waits seven seconds and then asks in the standard box: cards as their labels, switches as a tick list, a slider or dial as a few stops (or type a number), the 2x2 map as its four corners, a ranking as a numbered list where you type the order (`2, 1, 3`, or the names) or take a ready-made one, a split as a few ready-made ones or your own (`50 / 30 / 20`). An order that leaves something out, or a split that misses the total, goes to Claude as your own words. The standard box has no field for an assumption. A decision that is hard to undo goes to Claude's own question instead, which shows a line of description under each option.
- The desktop app shows a session's panels only while that conversation is open and in front; a question already on screen keeps waiting when you look away.
- Dismissing a question is final: it is recorded as dismissed and not put to you again in another box.

## When nobody is watching

In a run where nobody can see a question, such as `claude -p` or a script, HAC steps aside on its first question: Claude is told to state its options in plain text and stop, and HAC's tools are hidden for the rest of that run. If an app connects to the session later, HAC comes back.

## Using HAC in Google Antigravity

The Antigravity plugin under [`antigravity/`](../antigravity/README.md) runs HAC as an MCP App (SEP-1865) with the same visual language, one-way door guardrails, Looks, Settings and persistent Record.

- **First-time tool approval:** The first time Antigravity calls `hac_hac/decide`, select **Yes, and always allow** so visual decision cards render automatically without prompting again.
- **Three places to view HAC:** Inline in the conversation when a question is asked, in the side pane (**`+` → HAC**), or full-page from the left sidebar (**HAC**).
- **The same controls:** Antigravity HAC draws the same seven controls. Two work a little differently there:
  - **rank**: drag rows, or press ↑ and ↓.
  - **allocate**: split a budget or 100% across buckets with a live remaining/over-budget bar and a one-click **Rebalance** button.
- **One-way door pre-mortem:** Hard-to-undo decisions include an optional assumption / revisit trigger field stored alongside the entry.
- **Record extras:** Filter by project or status, click **Change** on any entry to reopen its original visual control (keeping revision history), and click **Export Markdown** to copy a formatted decision log.
- **Looks & keyboard shortcuts:** The **Looks** tab includes a live preview card as you edit swatches. On single-card questions, keys `1` to `6` pick an option and `Enter` submits.
- **How turns differ from Claude Code:** In Antigravity, calling `decide` renders the interactive panel and ends the turn. Clicking **Choose** saves the answer to `${PLUGIN_DATA}/hac-store.json` and sends your structured choice back into the conversation automatically to continue. Each inline panel stays pinned to its own conversation's request ID so multiple open threads stay isolated.
