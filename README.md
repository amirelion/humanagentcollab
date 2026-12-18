# HumanAgentCollab (HAC)

**See and click an AI agent's questions instead of reading and typing.**

HumanAgentCollab is an add-on (a "mod") for Claude Code. When Claude needs a decision from you, it shows the question as cards, a slider, a dial, switches or a map. You answer with a click, and HAC keeps a record of who decided what.

<img src="docs/images/hac-cards.png" alt="Four option cards with effort, cost and risk meters, the risky option marked, and Claude's pick marked with how sure it is" width="556">

**See it in a one-minute demo:**

<a href="https://github.com/amirelion/humanagentcollab/releases/download/hac--v0.2.0/hac-demo.mp4"><img src="docs/images/hac-demo-poster.jpg" alt="Play the demo video: HumanAgentCollab, open source for Claude Code. Did you decide, or did you just say yes?" width="640"></a>

## What it does

- **Shows the options next to each other**, with the effort, cost and risk of each. Claude marks the one it would pick and says how sure it is.
- **Fits the answer to the question.** "How much" is a slider or a dial, yes or no is a switch, and a balance between two things is a point on a map.
- **Asks differently when there is no way back.** When Claude marks a decision as hard to undo, nothing is selected in advance and there is no "Decide for me" or "Park for later" button. The same goes when the answer Claude would go with is an option it marked as risky.
- **Keeps track of who decided**, you or Claude. You can reopen an old decision and change it.
- **Draws Claude's own questions too.** When Claude asks a multiple-choice question with its built-in question box, HAC shows it as cards. You can turn this off under Settings.

## Examples

The pictures on this page use a made-up example, a pilot of a new service. The cards and controls in them are drawn by HAC's own code, with [docs/images/make-images.ts](docs/images/make-images.ts).

**How much, yes or no, and where between two trade-offs.** Switches, a slider, a dial and a map:

<img src="docs/images/hac-four-controls.png" alt="Four questions about the same pilot: switches for what is included from day one, a slider for how long the pilot runs, a dial for how much an assistant may do alone, and a map between speed and polish" width="868">

**A decision that is hard to undo.** Nothing is chosen in advance, and the buttons that let Claude decide or park the question are gone:

<img src="docs/images/hac-one-way.png" alt="A one-way door question about who receives an announcement email, with nothing selected and no Decide for me or Park for later button" width="556">

## Install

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

## Use

Claude uses HAC by itself when it has options for you to choose from. These commands change how it behaves:

| Command | What it does |
|---|---|
| `/hac` | Opens the panel: current question, record, looks and settings |
| `/hac off` and `/hac on` | Turns HAC off or on |
| `/hac record` | Shows the decisions made in this project |
| `/hac looks` | Changes the colors |
| `/hac text minimal`, `standard` or `full` | Sets how much text the cards show |
| `/hac tone 1` to `5` | Sets how playful the questions are, from plain to comedy |

The [guide](docs/guide.md) covers the controls, the record, making your own look, and using HAC when you write from a phone.

## What it stores, and where

- **On your computer:** your settings, your looks, your decisions with their notes, and your feedback. They are kept in Claude Code's plugin storage, `~/.claude/plugins/store/`, in a file whose name starts with `hac_`.
- **What Claude sees:** your answers and notes, recent decisions in the project, a short summary of how you tend to decide (for example, how often you follow its pick), and the reasons you gave when you disliked how a question was asked. These become part of your conversation with Claude. You can turn the summary off under Settings.
- **Nothing else is sent.** HAC has no server, analytics or tracking.
- **How much:** all records together are kept under about 3 MB. Past that, the oldest decisions are trimmed, and parked ones and each project's newest 20 are kept.

## Turn it off or remove it

`/hac off` pauses it. To remove it:

```
/plugin uninstall hac
```

To erase one project's decisions, press **Clear this project's record** on the Record tab. To erase everything HAC saved, delete the file starting with `hac_` in the folder above.

## Known limits

- It works best in the Claude desktop app, on a Mac, where it was built and tested. Windows and VS Code have not been tried by hand yet.
- In the terminal and on the phone or web, some or all questions appear in Claude's standard question box.
- In a run where nobody can see questions, such as `claude -p` or a script, HAC steps aside and Claude states its options in plain text.
- It only works with Claude Code, not with other AI agents.
- It relies on parts of Claude Code that can change, so an update may break it for a while.

## Support

This is a personal project, maintained when I have time. [Report a problem or suggest an idea](https://github.com/amirelion/humanagentcollab/issues), and see [how to contribute](CONTRIBUTING.md).

## The thinking behind it

HAC puts ideas from two pattern libraries into practice: the [agent design patterns library](https://www.thinkbigleaders.com/resources/agent-patterns/) by Think Big Leaders, and [Shape of AI](https://www.shapeof.ai/) by Emily Campbell.

## License

[MIT](LICENSE). The icons are from [Lucide](https://lucide.dev) (ISC license, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).

HumanAgentCollab is an independent project, not an official Anthropic one.
