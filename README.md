# HumanAgentCollab (HAC)

**See and click an AI agent's questions instead of reading and typing.**

HumanAgentCollab works as a mod for **Claude Code** and as a standalone MCP App plugin for **Google Antigravity**. When the agent needs a decision from you, it shows the question as cards, a slider, a dial, switches, a map, a ranking or a split of a budget. You answer with a click, and HAC keeps a record of who decided what.

<img src="docs/images/hac-cards.png" alt="Four option cards with effort, cost and risk meters, the risky option and Claude's pick marked, and how sure Claude is of it" width="556">

**See it in a two-minute demo:**

https://github.com/user-attachments/assets/d2be3441-eb04-493d-9e34-f72a6bc46034

## What it does

- **Shows the options next to each other**, with the effort, cost and risk of each. Claude marks the one it would pick and says how sure it is: low, medium or high. All of these are Claude's own estimates.
- **Fits the answer to the question.** "How much" is a slider or a dial, yes or no is a switch, and a balance between two things is a point on a map. Priorities are a list you put in order, and a budget is split until it adds up.
- **Asks differently when there is no way back.** When Claude marks a decision as hard to undo, nothing is selected in advance and there is no "Decide for me" or "Park for later" button. The same goes when the answer Claude would go with is an option it marked as risky.
- **Keeps track of who decided**, you or Claude. You can reopen an old decision and change it.
- **Draws Claude's own questions too.** When Claude asks a multiple-choice question with its built-in question box, HAC shows it as cards. You can turn this off under Settings.

## Examples

The pictures on this page use a made-up example, a pilot of a new service. The cards and controls in them are drawn with HAC's own code or redrawn to match it, by [docs/images/make-images.ts](docs/images/make-images.ts).

**How much, yes or no, and where between two trade-offs.** Switches, a slider, a dial and a map:

<img src="docs/images/hac-four-controls.png" alt="Four questions about the same pilot: switches for what is included from day one, a slider for how long the pilot runs, a dial for how much an assistant may do alone, and a map between speed and polish" width="868">

**What comes first, and who gets how much.** A ranking you reorder with ↑ and ↓, and a budget split that counts only when it adds up:

<img src="docs/images/hac-rank-allocate.png" alt="Two questions about the same pilot: a ranking of what to improve first, with up and down buttons, and 40 hours split between three kinds of work, with a line for each and a check that it adds up" width="868">

**A decision that is hard to undo.** Nothing is chosen in advance, and the buttons that let Claude decide or park the question are gone:

<img src="docs/images/hac-one-way.png" alt="A one-way door question about who receives an announcement email, with nothing selected and no Decide for me or Park for later button" width="556">

## Install

### Claude Code

You need Claude Code 2.1.339 or later. Type this in a Claude Code session:

```
/plugin install hac --marketplace amirelion/humanagentcollab
```

Or run this in your terminal:

```bash
claude plugin install hac --marketplace amirelion/humanagentcollab
```

Then start a new session and try it:

> Ask me three questions about planning a team offsite, using visual controls.

### Google Antigravity

Requires **Node.js 18+** (`node` on your `PATH`). No build step is needed; the server and UI are pre-bundled under [`antigravity/`](antigravity/README.md):

```bash
git clone https://github.com/amirelion/humanagentcollab.git
cp -R humanagentcollab/antigravity ~/.gemini/config/plugins/hac
```

Antigravity picks up `~/.gemini/config/plugins/hac` automatically. On your first decision, choose **Yes, and always allow** when prompted for `hac_hac/decide`. Then try it:

> Ask me three questions about planning a team offsite, using visual controls.

## Update

**Claude Code:** run these in your terminal, then start a new session. Your decisions, looks and settings are kept.

```bash
claude plugin marketplace update humanagentcollab
claude plugin update hac@humanagentcollab
```

**Google Antigravity:** run these where you cloned the repository:

```bash
git -C humanagentcollab pull
cp -R humanagentcollab/antigravity/. ~/.gemini/config/plugins/hac/
```

The [changelog](CHANGELOG.md) says what is new.

## Use

### In Claude Code

Claude uses HAC by itself when it has options for you to choose from. These commands change how it behaves:

| Command | What it does |
|---|---|
| `/hac` | Opens the panel: current question, record, looks and settings |
| `/hac off` and `/hac on` | Turns HAC off or on |
| `/hac record` | Shows the decisions made in this project |
| `/hac export` | Copies this project's decisions as a Markdown log |
| `/hac looks` | Changes the colors |
| `/hac text minimal`, `standard` or `full` | Sets how much text the cards show |
| `/hac tone 1` to `5` | Sets how playful the questions are, from plain to comedy |

Claude can also ask you to **rank** priorities (move items with ↑ and ↓) or to **allocate** a budget or 100% between things (it counts only when the parts add up). When a choice is hard to undo or Claude's pick is risky, you can note the assumption you are betting on; it is kept with the decision and in the exported log.

### In Google Antigravity

Antigravity uses HAC automatically whenever it has concrete options, trade-offs, priorities or allocations for you to decide. You can open the full 4-tab panel (**Decide**, **Record**, **Looks**, **Settings**) in three places:

- **Inline in chat**, whenever the agent calls `decide`
- **Side pane**, via the **`+` menu → HAC** (changing a past decision here can also notify the active conversation)
- **Left sidebar**, via **HAC** for a full-screen view across projects

You can also ask in plain language: *"Show my HAC decision record"*, *"Export my decisions as Markdown"*, *"Set HAC tone to 4"*, *"Set HAC text to minimal"*, *"Create a warm sunset look for HAC"*, or *"Turn HAC off"*.

The [guide](docs/guide.md) covers the controls, [the settings](docs/guide.md#settings) (tone included), the record, making your own look, [using HAC in Google Antigravity](docs/guide.md#using-hac-in-google-antigravity), and using HAC when you write from a phone.

## What it stores, and where

- **On your computer:** your settings, your looks, your decisions with their notes and assumptions, the paths of the folders they belong to, and your feedback. In Claude Code they are kept in `~/.claude/plugins/store/` in a file starting with `hac_`. In Antigravity they are kept in the plugin's local data directory (`${PLUGIN_DATA}/hac-store.json`).
- **What Claude sees:** your answers, notes and assumptions, recent decisions in the project, a short summary of how you tend to decide (for example, how often you follow its pick), and the reasons you gave when you disliked how a question was asked. These become part of your conversation with Claude. You can turn the summary off under Settings.
- **Nothing else is sent.** HAC has no server, analytics or tracking.
- **How much:** in Claude Code, all records together are kept under about 3 MB. In Antigravity, the limit is 300 decisions. Past the limit, the oldest decisions are trimmed, and parked ones and each project's newest 20 are kept.
- **If you rename or move a project folder:** in Claude Code its decisions stay under the old name until you press **Move here** under **Other folders' records** on the Record tab.

## Turn it off or remove it

In Claude Code, `/hac off` pauses it. To remove it:

```
/plugin uninstall hac
```

In Antigravity, toggle **HAC** off on its plugin page (**Plugins → Installed → HAC**), or remove `~/.gemini/config/plugins/hac` to uninstall it.

To erase one project's decisions, press **Clear this project's record** on the Record tab. For a folder that no longer exists, use **Other folders' records** on the same tab. To erase everything HAC saved, delete the file starting with `hac_` in the folder above.

In Antigravity, the button at the bottom of the Record tab clears the project you have selected, or every project when none is. It asks first. To erase everything, settings and looks included, delete the files starting with `hac-store` in the plugin's data directory.

## Known limits

- It works best in the Claude desktop app, on a Mac, where it was built and tested. Windows and VS Code have not been tried by hand yet.
- In the terminal and on the phone or web, some or all questions appear in Claude's standard question box.
- In a run where nobody can see questions, such as `claude -p` or a script, HAC steps aside and Claude states its options in plain text.
- The Claude Code mod runs in Claude Code; for **Google Antigravity** (and other MCP Apps hosts), see the standalone MCP App plugin in [antigravity/](antigravity/README.md).
- It relies on parts of Claude Code that can change, so an update may break it for a while.

## Support

This is a personal project, maintained when I have time. [Report a problem or suggest an idea](https://github.com/amirelion/humanagentcollab/issues), and see [how to contribute](CONTRIBUTING.md).

## The thinking behind it

HAC puts ideas from two pattern libraries into practice: the [agent design patterns library](https://www.thinkbigleaders.com/resources/agent-patterns/) by Think Big Leaders, and [Shape of AI](https://www.shapeof.ai/) by Emily Campbell.

## License

[MIT](LICENSE). The icons are from [Lucide](https://lucide.dev) (ISC license, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).

HumanAgentCollab is an independent project, not an official Anthropic one.
